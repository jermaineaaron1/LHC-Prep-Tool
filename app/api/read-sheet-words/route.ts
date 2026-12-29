// POST /api/read-sheet-words
//
// The words printed on a songsheet that is a picture: sung syllables, chord
// names, and "rall." -- never the notes. The songsheet scanner (the
// Songbook's Files / Links, public/songsheet-reader.js) reads the notes
// itself, in the browser; a PDF from a notation program has its words in the
// file, exactly. A photograph or a scan has them only as ink, and that is
// what this asks Gemini for: a picture of each line of music, cut and
// levelled by the reader, and back come its rows of text, each piece with
// how far across it stands. Which note a syllable belongs to is worked out in
// the browser, by the notes.
//
// Gemini was tried at the notes themselves (2026-12-26): the free model got
// 4 of 25 of a plain line, the better ones 17, and are out of quota for this
// key. At the words it is right, and quick.
//
// Requires GEMINI_API_KEY (Vercel only). Takes { lines: [base64 JPEG] }, up
// to six; nothing is stored, and nothing is fetched.

import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { withBusyRetry, AiBusyError, settingLadder, reasonOf } from '../_lib/aiRetry';
import { linesOf } from '../_lib/sheetWords';

const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
// The least thinking each model takes, as parse-liturgy asks.
const THINKING: Array<{ thinkingBudget?: number; thinkingLevel?: ThinkingLevel } | null> = [
  { thinkingBudget: 0 },
  { thinkingLevel: ThinkingLevel.MINIMAL },
  null,
];

export const runtime = 'nodejs';
export const maxDuration = 60;
const DEADLINE_MS = 54000;
const MIN_TRY_MS = 6000;
// Four lines take three to five seconds; a try that runs long is a slow
// model, not a long answer.
const TRY_MS = 18000;
const MAX_LINES = 6;
const MAX_BYTES = 4_000_000;

const ROW = {
  type: Type.OBJECT,
  properties: {
    kind: { type: Type.STRING, enum: ['lyrics', 'chords', 'playing', 'title'] },
    y: { type: Type.INTEGER },
    verse: { type: Type.STRING },
    pieces: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { w: { type: Type.STRING }, x: { type: Type.INTEGER } },
        required: ['w', 'x'],
        propertyOrdering: ['w', 'x'],
      },
    },
  },
  required: ['kind', 'y', 'pieces'],
  propertyOrdering: ['kind', 'y', 'verse', 'pieces'],
};
const SCHEMA = {
  type: Type.OBJECT,
  properties: {
    lines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { n: { type: Type.INTEGER }, rows: { type: Type.ARRAY, items: ROW } },
        required: ['n', 'rows'],
        propertyOrdering: ['n', 'rows'],
      },
    },
  },
  required: ['lines'],
};

const PROMPT = [
  'Each picture is one line of printed music, cut from a songsheet. Read the TEXT on it, not the notes.',
  'Answer one entry in lines for every picture, in the order given, n its number counted from 1.',
  'In each, give every row of text separately, from top to bottom.',
  'kind is lyrics for a row of sung words, chords for a row of PRINTED chord names (never handwritten ones), playing for instructions such as rall., a tempo, mf, To Coda, D.S. al Coda, D.C. al Fine, Fine, and for the number in a bracket over the music (1., 2.).',
  'kind is title for the NAME OF A SONG printed as a heading over the music, in larger letters than the words sung. Give it only where it is a heading: never a composer or author, never a page number, never a line of the words. A hymnal opened flat is photographed two pages at once, and the facing page is another hymn: its heading tells us where it begins.',
  'y is how far down the picture the row is, 0 the top edge and 1000 the bottom edge.',
  'For each row list its pieces from left to right: w is the text exactly as printed, x is where its middle is across the picture, 0 the left edge and 1000 the right edge.',
  'In lyrics every syllable is a piece of its own; one that is followed by a printed hyphen keeps it (glo-).',
  'Leave out the long lines after a word, bar numbers, page numbers and part names; verse numbers go in verse.',
  'Ignore handwriting and watermarks. A picture with no text on it has no rows.',
].join(' ');

export async function POST(req: NextRequest) {
  const t0 = Date.now();
  const left = () => DEADLINE_MS - (Date.now() - t0);
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'The server is not set up to read words from pictures (no AI key).' }, { status: 500 });
    let body: { lines?: unknown };
    try { body = await req.json(); } catch { return NextResponse.json({ error: 'Nothing was sent to read.' }, { status: 400 }); }
    const lines = Array.isArray(body.lines) ? body.lines : [];
    if (!lines.length || lines.length > MAX_LINES || !lines.every((l) => typeof l === 'string' && /^[A-Za-z0-9+/]+=*$/.test(l))) {
      return NextResponse.json({ error: 'Send between one and six lines of music, as pictures.' }, { status: 400 });
    }
    const pics = lines as string[];
    if (pics.reduce((a, l) => a + l.length, 0) > MAX_BYTES) return NextResponse.json({ error: 'Those pictures are too large to read in one go.' }, { status: 413 });

    const ai = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } });
    const parts = pics.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } }) as { inlineData: { mimeType: string; data: string } } | { text: string });
    parts.push({ text: PROMPT });
    const ladder = settingLadder(THINKING);
    const ask = async (model: string, thinking: (typeof THINKING)[number]) => {
      const at = Date.now();
      const how = thinking ? JSON.stringify(thinking) : 'default thinking';
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema: SCHEMA,
            ...(thinking ? { thinkingConfig: thinking } : {}),
            abortSignal: AbortSignal.timeout(Math.max(1000, Math.min(left(), TRY_MS))),
          },
        });
        console.log('read-sheet-words try:', model, how, (Date.now() - at) + 'ms', 'answered');
        return res;
      } catch (err: unknown) {
        console.log('read-sheet-words try:', model, how, (Date.now() - at) + 'ms', reasonOf(err));
        throw err;
      }
    };
    let text = '';
    try {
      const { value } = await withBusyRetry(GEMINI_MODELS, (model) => ladder(model, (thinking) => ask(model, thinking)),
        { budgetMs: left() - MIN_TRY_MS, cutOffIsBusy: true, rounds: 4, waits: [2000, 4000, 8000] });
      text = value.text || '';
    } catch (err: unknown) {
      if (err instanceof AiBusyError) {
        console.warn('read-sheet-words: every try was turned away:', err.reasons.join(' | '));
        return NextResponse.json({ error: 'Google’s AI is busy just now.', busy: true, reasons: err.reasons }, { status: 503 });
      }
      throw err;
    }
    let raw: unknown = null;
    try { raw = JSON.parse(text); } catch { return NextResponse.json({ error: 'The words came back in a form that could not be read.' }, { status: 502 }); }
    return NextResponse.json({ lines: linesOf(raw, pics.length) });
  } catch (err: unknown) {
    console.error('read-sheet-words failed:', reasonOf(err));
    return NextResponse.json({ error: 'The words could not be read: ' + reasonOf(err) }, { status: 500 });
  }
}
