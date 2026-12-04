// POST /api/parse-liturgy
//
// A liturgy the church wrote in its own document -- a PDF, an Excel sheet,
// an old Word (.doc) file, or a .docx the browser could not make sense of --
// read by Gemini into an order of worship: its sections in order, and in each
// the parts (liturgy, reading, song, text) with the words of each part as
// slides. The Liturgy Library's service page shows the result for checking
// and keeps it as a ready liturgy (service_liturgies) that later services load
// in the Liturgy Builder. This route never writes to the database.
//
// From the operator (2026-11-14): "users can upload their liturgy that is
// organised in their own document and use that as base for future year's
// liturgies ... converted to be used in the Liturgy Builder and LCD". A
// .docx is converted in the browser exactly as written; this route is for
// the rest.
//
// Requires GEMINI_API_KEY (Vercel only). Takes { url } of a file this app
// uploaded (isOwnStorage), as parse-lectionary does.
//
// Or { paras }: a PDF's paragraphs, read in the browser from its text layer
// exactly as printed (2026-12-04, gotcha 131). Then the AI is asked for the
// OUTLINE only -- which paragraph is each heading, where each part begins and
// ends, which paragraphs are stage directions -- by number, and writes none of
// the words back. The 2nd Advent PDF (7 pages, about 10,000 characters) had
// the AI write every word, which ran past the time a page can wait the day
// the lighter model was busy; an outline is a few hundred characters. Nothing
// is fetched for it, so the storage check does not apply.

import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { isOwnStorage } from '../_lib/isOwnStorage';
import { withBusyRetry, AiBusyError, settingLadder, reasonOf } from '../_lib/aiRetry';

// The lighter flash-lite first; when it is busy, flash. Both are Google's
// version-free aliases, as parse-lectionary uses, so a retired dated model
// never breaks this route. Lite leads on measurement, as in parse-song-sheet:
// a busy flash took about ten seconds just to say no (live, 2026-11-14), time
// a whole liturgy needs for writing, and copying words is well within lite.
const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-latest'];

// Asked with as little thinking as each model takes: none (Gemini 2.5's
// budget), then the least (the newer models' level), then the model's own
// default. Copying words needs no reasoning, and thinking first costs most of
// the time a whole liturgy has. Lite refused the first with only
// "400 INVALID_ARGUMENT" (2026-11-14); each refusal is quick.
const THINKING: Array<{ thinkingBudget?: number; thinkingLevel?: ThinkingLevel } | null> = [
  { thinkingBudget: 0 },
  { thinkingLevel: ThinkingLevel.MINIMAL },
  null,
];

export const runtime = 'nodejs';
// A whole liturgy is a lot of words to write back. 60s is allowed on every
// plan and is what the other document routes use.
export const maxDuration = 60;
// The platform kills the function at maxDuration and answers with an HTML
// page ("FUNCTION_INVOCATION_TIMEOUT"), which the review window can only call
// "the reader did not answer (status 504)" -- what the Good Friday 2025 PDF
// got on 2026-11-14. So the route keeps its own deadline inside it, every
// call to Google is cut off when it comes, and the answer is a sentence.
const DEADLINE_MS = 54000;
// No try starts with less than this left: too little to write a liturgy in.
const MIN_TRY_MS = 8000;
// The most one try at an OUTLINE may take. The outline is short: the lighter
// model wrote the 2nd Advent PDF's (172 paragraphs) in 3-4s, five times out of
// five (measured 2026-12-04). That day the main model wrote about 20 tokens a
// second and never finished it, at any thinking setting, so the whole minute
// went on one try, and the lighter model -- busy a moment before, free a
// moment after -- was never asked again. A try that runs past this goes on to
// the other model and round again (cutOffIsBusy), as a busy answer does.
const OUTLINE_TRY_MS = 15000;
// ...and as many rounds as the time allows, the waits short: the lighter
// model's "high demand" comes and goes within seconds.
const OUTLINE_RETRY = { cutOffIsBusy: true, rounds: 6, waits: [1500, 2500, 4000] };

const LITURGY_SCHEMA = {
  type: Type.OBJECT,
  description: 'A church service liturgy (order of worship), section by section, in the order of the document.',
  properties: {
    title: { type: Type.STRING, nullable: true, description: 'The name of the service as the document gives it, e.g. "Good Friday Service 2024". Null if it gives none.' },
    sections: {
      type: Type.ARRAY,
      description: 'The sections of the service in order: each heading of the order of worship (Invocation, Confession, Prayer of the Day, Sermon, Benediction...).',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'The section heading as printed, without its number and without who leads it (put that in leader).' },
          leader: { type: Type.STRING, nullable: true, description: 'Who leads this part if the heading says so, e.g. "Pastor Justin". Null if not stated.' },
          parts: {
            type: Type.ARRAY,
            description: 'What happens in this section, in order.',
            items: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING, enum: ['liturgy', 'reading', 'song', 'text'], description: 'liturgy: words said or sung by leader and people (prayers, responses, creeds, blessings). reading: a Bible reading. song: a hymn or song. text: anything else to show (a notice, an instruction to the congregation).' },
                title: { type: Type.STRING, description: 'For a reading, the scripture reference (e.g. "John 18:1-19:42"). For a song, its title only. Otherwise a short name for the part, usually the section heading.' },
                slides: {
                  type: Type.ARRAY,
                  description: 'The words of a liturgy or text part, split into projector slides of at most about 6 short lines, breaking where the document breaks a paragraph. Empty for a reading or a song.',
                  items: { type: Type.STRING },
                },
              },
              required: ['kind', 'title', 'slides'],
            },
          },
        },
        required: ['title', 'parts'],
      },
    },
  },
  required: ['sections'],
};

const PROMPT =
  'This document is a church service liturgy: the order of worship for one service, with the words the leader and the ' +
  'congregation say. Turn it into its sections, in the order they appear. Copy the words of each prayer, response, creed and ' +
  'blessing EXACTLY as printed -- same wording, spelling and punctuation -- and keep the speaker markers at the start of lines ' +
  'as printed (for example "L:", "P:", "C:", "A:", "All:"); write "Congregation (C):" as "C:". Split long passages into slides of ' +
  'at most about six short lines, breaking where the document starts a new paragraph or a new speaker. For a Bible reading give ' +
  'only its reference as the title and no slides. For a hymn or song give only its title (without the hymn number) and no slides. ' +
  'Leave out page numbers, headers and footers, the church name, the date, and stage directions such as "(Please stand)". ' +
  'Do not invent anything that is not in the document.';

// The outline of a PDF's paragraphs: numbers only, never the words.
const OUTLINE_SCHEMA = {
  type: Type.OBJECT,
  description: 'The outline of a church service liturgy whose numbered paragraphs are given: headings, parts and stage directions, by paragraph number. No words are copied.',
  properties: {
    title: { type: Type.STRING, nullable: true, description: 'The name of the service as the document gives it, e.g. "2nd Advent Liturgy". Null if it gives none.' },
    sections: {
      type: Type.ARRAY,
      description: 'The sections of the service in order: each heading of the order of worship (Invocation, Confession, Prayer of the Day, Sermon, Benediction...).',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'The section heading, in ordinary capitals ("Gathering", not "GATHERING"), without its number and without who leads it (put that in leader).' },
          leader: { type: Type.STRING, nullable: true, description: 'Who leads this part if the heading says so, e.g. "Pastor Justin". Null if not stated.' },
          at: { type: Type.INTEGER, nullable: true, description: 'The number of the paragraph that IS this heading. Null when the section has no heading paragraph of its own.' },
          parts: {
            type: Type.ARRAY,
            description: 'What happens in this section, in order.',
            items: {
              type: Type.OBJECT,
              properties: {
                kind: { type: Type.STRING, enum: ['liturgy', 'reading', 'song', 'text'], description: 'liturgy: words said or sung by leader and people (prayers, responses, creeds, blessings). reading: a Bible reading. song: a hymn or song. text: anything else to show on the screen.' },
                title: { type: Type.STRING, description: 'For a reading, its reference written as Book Chapter:Verses, e.g. "Isaiah 11:1-10", "Psalm 72:1-7, 18-19". For a song, its title only, without the hymn number. Otherwise a short name for the part, usually its heading.' },
                from: { type: Type.INTEGER, description: 'The number of the first paragraph of its words. For a reading or a song, the paragraph that names it.' },
                to: { type: Type.INTEGER, description: 'The number of the last paragraph of its words. For a song whose words are printed, the last of them.' },
              },
              required: ['kind', 'title', 'from', 'to'],
            },
          },
        },
        required: ['title', 'parts'],
      },
    },
    omit: {
      type: Type.ARRAY,
      description: 'The numbers of every paragraph that is not words for the congregation\'s screen.',
      items: { type: Type.INTEGER },
    },
  },
  required: ['sections', 'omit'],
};

const OUTLINE_PROMPT =
  'Above are the numbered paragraphs of a church service liturgy -- the order of worship for one service -- read from a PDF ' +
  'exactly as printed. A mark in brackets says how a paragraph is set: [B] bold, [I] italic, [BI] bold italic; headings are often ' +
  'in capitals, rubrics and instructions in italics, the congregation\'s lines in bold. The words are already exact: do NOT copy, ' +
  'retype or return any of them. Return only the outline, by paragraph number. sections: each heading of the order of worship, in ' +
  'order, with "at", the number of the paragraph that is the heading. parts: what happens in each section, in order, each with its ' +
  'kind, a short title, and "from" and "to", the first and last paragraph of its words -- not its heading. A part whose heading is a ' +
  'paragraph of its own starts after it, and that heading paragraph goes in omit. omit: every paragraph that is not words for the ' +
  'screen -- stage directions (Stand, Sit, Kneel), instructions and explanations for the leader or the congregation, a part\'s own ' +
  'heading, page numbers, headers and footers, the church name, the date, and the document\'s title. Every paragraph should be a ' +
  'section heading, inside a part, or in omit.';

// The most a page's paragraphs may be: a long service is about 400 of them
// and 40,000 characters. Anything far past that is not a liturgy.
const MAX_PARAS = 2000;
const MAX_PARA_CHARS = 200000;

function extFromUrl(url: string): string {
  const clean = url.split('?')[0].split('#')[0];
  const m = clean.match(/\.([a-zA-Z0-9]+)$/);
  return m ? m[1].toLowerCase() : '';
}

// The words of an old Word 97-2003 (.doc) file. No library here reads the
// format, so the runs of readable text are pulled out of the file -- as
// UTF-16 (how Word keeps most text) and as single bytes (how it keeps plain
// English) -- and the longer reading is kept. Rough: stray fragments from the
// file's other parts can come with it. The model is told so, and the result is
// checked by a person before it is kept.
function legacyDocText(buf: Buffer): string {
  const ok = (c: number) => c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || (c >= 160 && c < 256) ||
    (c >= 0x2010 && c <= 0x2027);
  const keep = (run: string) => (run.match(/[A-Za-z]/g) || []).length >= 6;
  const tidy = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const wide: string[] = [];
  let cur = '';
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const c = buf[i] | (buf[i + 1] << 8);
    if (ok(c)) cur += String.fromCharCode(c === 13 ? 10 : c);
    else { if (cur.length >= 12 && keep(cur)) wide.push(cur); cur = ''; }
  }
  if (cur.length >= 12 && keep(cur)) wide.push(cur);
  const narrow: string[] = [];
  cur = '';
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || c === 0x91 || c === 0x92 || c === 0x93 || c === 0x94 || c === 0x96 || c === 0x97) {
      cur += c === 13 ? '\n' : c === 0x91 || c === 0x92 ? "'" : c === 0x93 || c === 0x94 ? '"' : c === 0x96 || c === 0x97 ? '-' : String.fromCharCode(c);
    } else { if (cur.length >= 12 && keep(cur)) narrow.push(cur); cur = ''; }
  }
  if (cur.length >= 12 && keep(cur)) narrow.push(cur);
  const a = tidy(wide.join('\n')), b = tidy(narrow.join('\n'));
  return a.length >= b.length ? a : b;
}

type Part = { kind: string; title: string; slides: string[] };
type Section = { title: string; leader?: string | null; parts: Part[] };
type OutlinePart = { kind?: string; title?: string; from?: number; to?: number };
type OutlineSection = { title?: string; leader?: string | null; at?: number | null; parts?: OutlinePart[] };

export async function POST(req: NextRequest) {
  // Ours, inside the platform's 60s: what is left of it is handed to each
  // try, so the person always gets an answer in words (gotcha 101).
  const t0 = Date.now();
  const left = () => DEADLINE_MS - (Date.now() - t0);
  try {
    const body = await req.json();
    const url = body && body.url;
    const paras: unknown = body && body.paras;
    const outline = Array.isArray(paras);
    if (outline) {
      const list = paras as unknown[];
      const total = list.reduce((n: number, p) => n + (typeof p === 'string' ? p.length : 0), 0);
      if (!list.length || list.length > MAX_PARAS || total > MAX_PARA_CHARS || !list.every((p) => typeof p === 'string')) {
        return NextResponse.json({ error: 'paras must be a list of at most ' + MAX_PARAS + ' paragraphs of text.' }, { status: 400 });
      }
    } else if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'url is required' }, { status: 400 });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Reading liturgies with AI is not set up on this server (missing GEMINI_API_KEY).' }, { status: 500 });
    }
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (outline) {
      const list = paras as string[];
      parts.push({ text: 'Paragraphs:\n\n' + list.map((p, i) => (i + 1) + '. ' + String(p).replace(/\s+/g, ' ').trim()).join('\n') });
      parts.push({ text: OUTLINE_PROMPT });
    } else {
      // Before the extension, which constrains nothing (see _lib/isOwnStorage).
      if (!isOwnStorage(url)) {
        return NextResponse.json({ error: 'That file is not one this app uploaded. Upload it to the Liturgy Library and try again.' }, { status: 400 });
      }
      const ext = extFromUrl(url);
      if (!['pdf', 'doc', 'docx', 'xls', 'xlsx'].includes(ext)) {
        return NextResponse.json({ error: `A .${ext || '?'} file cannot be read as a liturgy. PDF, Word and Excel can.` }, { status: 415 });
      }
      const fileRes = await fetch(url);
      if (!fileRes.ok) {
        return NextResponse.json({ error: `The file could not be downloaded (status ${fileRes.status}).` }, { status: 502 });
      }
      const buf = Buffer.from(await fileRes.arrayBuffer());

      if (ext === 'pdf') {
        parts.push({ inlineData: { mimeType: 'application/pdf', data: buf.toString('base64') } });
      } else if (ext === 'docx') {
        const mammoth = await import('mammoth');
        const { value: text } = await mammoth.extractRawText({ buffer: buf });
        if (!text || !text.trim()) return NextResponse.json({ error: 'No words could be read from this Word document.' }, { status: 502 });
        parts.push({ text: `Document contents:\n\n${text}` });
      } else if (ext === 'doc') {
        const text = legacyDocText(buf);
        if (text.length < 40) {
          return NextResponse.json({ error: 'No words could be read from this old Word (.doc) file. Open it in Word, save it as .docx, and upload that.' }, { status: 502 });
        }
        parts.push({ text: 'The text below was pulled out of an old Word (.doc) file and may include stray fragments of the file\'s ' +
          'formatting information or other characters. Ignore anything that is not part of the service.\n\nDocument contents:\n\n' + text });
      } else {
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(buf, { type: 'buffer' });
        const text = workbook.SheetNames.map((name) => `Sheet "${name}":\n${XLSX.utils.sheet_to_csv(workbook.Sheets[name])}`).join('\n\n');
        if (!text.trim()) return NextResponse.json({ error: 'No words could be read from this spreadsheet.' }, { status: 502 });
        parts.push({ text: `Spreadsheet contents (each row a line, cells separated by commas):\n\n${text}` });
      }
      parts.push({ text: PROMPT });
    }

    // ONE attempt per ask: the SDK's own retry (5 tries, waits growing from
    // 1s) spent the whole time budget on the first model -- the live reader's
    // busy answer on 2026-11-14 listed only gemini-flash-latest, the lighter
    // model never asked. withBusyRetry decides when to ask again, and whom.
    const ai = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 1 } } });
    // One try: cut off when the deadline comes, or for an outline after
    // OUTLINE_TRY_MS (Math.max: never an instant abort), and written to the
    // log -- which model, which setting, how long, what came of it -- so a
    // failure can be pinned down from Vercel's logs.
    const tryMs = outline ? OUTLINE_TRY_MS : DEADLINE_MS;
    const ask = async (model: string, thinking: (typeof THINKING)[number]) => {
      const at = Date.now();
      const how = thinking ? JSON.stringify(thinking) : 'default thinking';
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: outline ? OUTLINE_SCHEMA : LITURGY_SCHEMA,
            ...(thinking ? { thinkingConfig: thinking } : {}),
            abortSignal: AbortSignal.timeout(Math.max(1000, Math.min(left(), tryMs))),
          },
        });
        console.log('parse-liturgy try:', model, how, (Date.now() - at) + 'ms', 'answered');
        return res;
      } catch (err: unknown) {
        console.log('parse-liturgy try:', model, how, (Date.now() - at) + 'ms', reasonOf(err));
        throw err;
      }
    };
    // Each model with the least thinking it takes (a refusal is asked again
    // with the next setting, remembered for the next round); when one is busy,
    // the next, and round both again after a moment (_lib/aiRetry). No try
    // starts with less than MIN_TRY_MS of the deadline left.
    const ladder = settingLadder(THINKING);
    let response;
    try {
      ({ value: response } = await withBusyRetry(GEMINI_MODELS, (model) => ladder(model, (thinking) => ask(model, thinking)),
        { budgetMs: left() - MIN_TRY_MS, ...(outline ? OUTLINE_RETRY : {}) }));
    } catch (err: unknown) {
      if (err instanceof AiBusyError) {
        // What each model said, word for word, so "busy" can be told apart
        // from a free-tier key turned away or a backup model this key lacks.
        console.warn('parse-liturgy: every try was turned away:', err.reasons.join(' | '));
        if (err.slow && outline) {
          return NextResponse.json({
            error: 'Marking the sections of this liturgy took longer than the page can wait. Press Try again in a minute.',
            slow: true, reasons: err.reasons,
          }, { status: 504 });
        }
        if (err.slow) {
          // Cut off while it was writing: the document is long for one go.
          return NextResponse.json({
            error: 'Reading this liturgy took longer than the page can wait (about a minute). A long service sometimes does. ' +
              'Press Try again; if it keeps happening and you have it as a Word .docx, upload that -- a .docx is read as written, without AI.',
            slow: true, reasons: err.reasons,
          }, { status: 504 });
        }
        return NextResponse.json({ error: 'Google’s AI is busy just now. Wait a minute, then press Try again.', busy: true, reasons: err.reasons }, { status: 503 });
      }
      throw err;
    }
    const raw = response.text;
    if (!raw) return NextResponse.json({ error: 'The AI did not return a liturgy.' }, { status: 502 });
    if (outline) {
      // Numbers only, each checked against the paragraphs given: the words
      // are put together in the browser, from the paragraphs themselves.
      let got: { title?: string | null; sections?: OutlineSection[]; omit?: unknown[] };
      try { got = JSON.parse(raw); } catch {
        return NextResponse.json({ error: 'The AI returned something that could not be read.' }, { status: 502 });
      }
      const n = (paras as string[]).length;
      const num = (v: unknown) => { const k = Math.round(Number(v)); return k >= 1 && k <= n ? k : null; };
      const kinds = ['liturgy', 'reading', 'song', 'text'];
      const sections = (got.sections || []).map((s) => ({
        title: String(s.title || '').replace(/\s+/g, ' ').trim(),
        leader: s.leader ? String(s.leader).trim() : null,
        at: num(s.at),
        parts: (s.parts || []).map((p) => ({
          kind: kinds.includes(String(p.kind)) ? String(p.kind) : 'liturgy',
          title: String(p.title || '').replace(/\s+/g, ' ').trim(),
          from: num(p.from), to: num(p.to),
        })).filter((p) => p.from || p.to),
      })).filter((s) => s.title || s.parts.length);
      if (!sections.length) {
        return NextResponse.json({ error: 'No order of worship could be found in this document.' }, { status: 422 });
      }
      const omit = (Array.isArray(got.omit) ? got.omit : []).map(num).filter((k): k is number => k !== null);
      return NextResponse.json({ outline: true, title: got.title ? String(got.title).trim() : null, sections, omit });
    }
    let parsed: { title?: string | null; sections?: Section[] };
    try { parsed = JSON.parse(raw); } catch {
      return NextResponse.json({ error: 'The AI returned something that could not be read.' }, { status: 502 });
    }
    const kinds = ['liturgy', 'reading', 'song', 'text'];
    const sections = (parsed.sections || []).map((s) => ({
      title: String(s.title || '').replace(/\s+/g, ' ').trim(),
      leader: s.leader ? String(s.leader).trim() : null,
      parts: (s.parts || []).map((p) => ({
        kind: kinds.includes(String(p.kind)) ? String(p.kind) : 'liturgy',
        title: String(p.title || '').replace(/\s+/g, ' ').trim(),
        slides: (Array.isArray(p.slides) ? p.slides : []).map((t) => String(t || '').replace(/\r\n?/g, '\n').trim()).filter(Boolean),
      })).filter((p) => p.title || p.slides.length),
    })).filter((s) => s.title || s.parts.length);
    if (!sections.length) {
      return NextResponse.json({ error: 'No order of worship could be found in this document.' }, { status: 422 });
    }
    return NextResponse.json({ title: parsed.title ? String(parsed.title).trim() : null, sections });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: 'The liturgy could not be read: ' + msg }, { status: 500 });
  }
}
