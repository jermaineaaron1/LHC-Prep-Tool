// The pictures a shared link shows (gotcha 148), as element trees for
// next/og (Satori): plain { type, props } objects, which Satori takes as it
// takes React elements, so the harness can walk them without React.
//
//   liturgyCard   the Liturgy Book's first page: ORDER OF WORSHIP, the
//                 service, its date and day, and every section numbered --
//                 two columns, or one with its parts where the height allows
//   songbookCard  the songbook open at its first song (or the one the link
//                 names): its chords over its words in the key sung, on a
//                 white sheet, and the rest of the songs under it, each with
//                 its key
//   tracksCard    practice tracks (gotcha 167): a big play button and the
//                 tracks, numbered, each with its song, take and length
//   appCard       the app's own card, for every other link and for an order
//                 that could not be read
//
// Satori cannot say what did not fit, so every list is cut here to what the
// height has room for (linesFor / rowsThatFit) and ends in "+ n more". It
// also wants display:flex on any div holding more than one child: el() sets
// it unless told otherwise.

import { LiturgyModel, SongbookModel, Target, linesFor, rowsThatFit, plain, altarHex } from './linkPreview';
import { TracksModel } from './trackLinks';

export type El = { type: string; props: { [k: string]: any } };
type Kid = El | string | null | undefined | false;

export function el(type: string, style: { [k: string]: any }, kids?: Kid | Kid[], extra?: { [k: string]: any }): El {
  const list = (Array.isArray(kids) ? kids : [kids]).filter((k) => k !== null && k !== undefined && k !== false && k !== '') as (El | string)[];
  const st = Object.assign({}, style);
  if (type === 'div' && !st.display) st.display = 'flex';
  return { type, props: Object.assign({ style: st, children: list.length === 1 ? list[0] : list }, extra || {}) };
}

// Every text in a card, in order: for the harness, and for alt text checks.
export function textsOf(e: Kid | Kid[]): string[] {
  const out: string[] = [];
  const walk = (k: any) => {
    if (k === null || k === undefined || k === false) return;
    if (typeof k === 'string') { out.push(k); return; }
    if (Array.isArray(k)) { k.forEach(walk); return; }
    if (k.props) walk(k.props.children);
  };
  walk(e);
  return out;
}

// How wide a face's letters are on average, in ems: a little wide on
// purpose (a row cut by the page's edge is worse than a gap), wider for
// capitals -- a liturgy names "CONFESSION OF SINS" as often as not.
export function emOf(text: string, base: number): number {
  const t = plain(text);
  if (!t) return base;
  const up = (t.match(/[A-Z]/g) || []).length / t.length;
  return base + 0.2 * up;
}

const SERIF = 'Tinos';
const SANS = 'Lato';
const DISPLAY = 'Playfair Display';
const MONO = 'Roboto Mono';

const INK = '#1f2933', GREEN = '#14532d', GOLD = '#b88e2f', GREY = '#6b7280', RULE = 'rgb(176,166,140)';

// ---------------------------------------------------------------- pieces
// WhatsApp Web shows the square about 275px a side, a quarter of its size, so
// every word is set large: 36px on the card is 9px in the chat.
//
// The scale: the width's on an upright card, the height's on a wide one (a
// landscape card is as wide as a square and half as tall).
function scaleOf(W: number, H: number): { wide: boolean; u: (n: number) => number } {
  const wide = W > H * 1.4;
  const k = wide ? H / 760 : W / 1080;
  return { wide, u: (n: number) => Math.round(n * k) };
}
// A row of dots from a name to what is beside it, as a contents page has.
// Satori draws no dotted border, so the dots are a repeated gradient.
function leader(u: (n: number) => number, color: string, fontPx: number): El {
  return el('div', { flexGrow: 1, minWidth: u(20), height: u(5), marginLeft: u(10), marginRight: u(12), marginBottom: Math.round(fontPx * 0.26),
    backgroundImage: 'radial-gradient(circle, ' + color + ' 0%, ' + color + ' 40%, transparent 55%)',
    backgroundSize: u(12) + 'px ' + u(5) + 'px', backgroundRepeat: 'repeat-x' });
}
function noteIcon(size: number, color: string): El {
  return el('svg', {}, [
    el('path', {}, null, { d: 'M9 4.5l11-2.5v13.2a3.3 3.3 0 1 1-2-3V6.9L11 8.5v9.2a3.3 3.3 0 1 1-2-3V4.5z', fill: color }),
  ], { width: size, height: size, viewBox: '0 0 24 24' });
}

// ---------------------------------------------------------------- the liturgy
// The Liturgy Book's first page, whole, on a parchment desk, under a bookmark
// in the day's altar colour (white drawn as gold). Every section by the number
// the pages after give it: in one column, each with its parts beside it,
// where the height has room for all of them; else in two (three on a wide
// card), down one and then the next; else as many as fit, and how many more.
// Under them, how many songs and the Gospel.
export function liturgyCard(m: LiturgyModel, W: number, H: number, opts: { rose?: string } = {}): El {
  const { wide, u } = scaleOf(W, H);
  const INSET = u(28), PADT = u(50), PADX = u(56);
  const inner = W - 2 * INSET - 2 * PADX;
  const kickF = u(26), titleF = u(76), subF = u(34), rowF = u(36), partF = u(28), footF = u(30), moreF = u(28);
  const subText = [m.date, m.occasion].filter(Boolean).join('  ·  ');
  const titleLines = Math.min(2, linesFor(m.service, inner - u(80), titleF, emOf(m.service, 0.5)));
  const head = PADT + kickF * 1.3 + u(10) + titleLines * titleF * 1.08 + (subText ? u(8) + subF * 1.3 : 0) + u(20) + u(3) + u(10);
  const gospel = m.readings.filter((r) => /^gospel/i.test(r))[0] || m.readings[0] || '';
  const songsText = m.songs ? m.songs + (m.songs === 1 ? ' song' : ' songs') : '';
  const foot = songsText || gospel ? u(40) + footF * 1.3 + u(16) : u(40);
  const room = H - 2 * INSET - head - foot;

  const n = m.sections.length, ROW = u(64), MORE = u(10) + moreF * 1.3;
  const one = n * ROW <= room;
  const cols = one ? 1 : wide ? 3 : 2;
  const per = Math.ceil(n / cols);
  let cap = per, rowH = ROW;
  if (per * ROW > room) cap = Math.max(1, Math.floor((room - MORE) / ROW));
  else rowH = Math.min(u(one ? 84 : 104), Math.floor(room / Math.max(1, per)));
  const shown = m.sections.slice(0, cap * cols), left = n - shown.length;
  const GAP = u(40), colW = Math.floor((inner - GAP * (cols - 1)) / cols);
  // In columns, a section's parts go under its name when the rows are tall
  // enough for a second line (an upright card taller than a square).
  const under = !one && rowH >= u(92);
  // A part that only says the section's name again ("Absolution" under
  // Absolution) is left out.
  const key = (t: string) => plain(t).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const partsOf = (s: LiturgyModel['sections'][number]) => s.parts.filter((t) => key(t) !== key(s.title)).join('  ·  ');

  const row = (s: LiturgyModel['sections'][number]) => el('div', { flexDirection: 'row', alignItems: 'center', height: rowH, borderBottom: u(1.5) + 'px solid ' + RULE }, [
    el('div', { width: u(62), flexShrink: 0, fontFamily: SERIF, fontWeight: 700, fontSize: rowF, color: GREEN }, s.num + '.'),
    under ? el('div', { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0 }, [
      el('div', { display: 'block', lineClamp: 1, fontFamily: SERIF, fontWeight: 700, fontSize: rowF, lineHeight: 1.2, color: INK }, s.title),
      el('div', { display: 'block', lineClamp: 1, marginTop: u(2), fontFamily: SERIF, fontStyle: 'italic', fontSize: partF, lineHeight: 1.25, color: GREY }, partsOf(s) || ' '),
    ]) : el('div', { display: 'block', lineClamp: 1, flexGrow: 1, flexShrink: 1, fontFamily: SERIF, fontWeight: 700, fontSize: rowF, color: INK }, s.title),
    one && partsOf(s) ? el('div', { display: 'block', lineClamp: 1, flexShrink: 1, maxWidth: Math.round(colW * 0.46), marginLeft: u(20),
      fontFamily: SERIF, fontStyle: 'italic', fontSize: partF, color: GREY, textAlign: 'right' }, partsOf(s)) : null,
  ]);
  const columns: El[] = [];
  for (let c = 0; c < cols; c++) {
    const list = shown.slice(c * cap, (c + 1) * cap);
    if (list.length) columns.push(el('div', { flexDirection: 'column', width: colW }, list.map(row)));
  }

  return el('div', { width: W, height: H, position: 'relative', fontFamily: SERIF, color: INK,
    backgroundImage: 'linear-gradient(170deg, #f5efe1 0%, #ece2cd 55%, #e3d6b9 100%)' }, [
    el('div', { position: 'absolute', left: INSET, top: INSET, right: INSET, bottom: INSET, flexDirection: 'column',
      backgroundColor: '#ffffff', borderRadius: u(12), border: '1px solid #e2d6bb',
      boxShadow: '0 ' + u(6) + 'px ' + u(10) + 'px rgba(80,58,18,0.22)', padding: PADT + 'px ' + PADX + 'px 0' }, [
      // The bookmark, hanging from the top of the page.
      el('svg', { position: 'absolute', top: 0, right: u(56) }, [
        el('path', {}, null, { d: 'M0 0H44V118L22 100L0 118Z', fill: altarHex(m.color) }),
      ], { width: u(52), height: u(130), viewBox: '0 0 44 118', preserveAspectRatio: 'none' }),
      el('div', { fontFamily: SANS, fontWeight: 900, fontSize: kickF, lineHeight: 1.3, letterSpacing: u(7), color: GOLD }, 'ORDER OF WORSHIP'),
      el('div', { display: 'block', lineClamp: 2, marginTop: u(10), paddingRight: u(80), fontFamily: SERIF, fontWeight: 700, fontSize: titleF, lineHeight: 1.08, color: INK }, m.service),
      subText ? el('div', { display: 'block', lineClamp: 1, marginTop: u(8), fontFamily: SERIF, fontStyle: 'italic', fontSize: subF, lineHeight: 1.3, color: GREY }, subText) : null,
      el('div', { height: u(3), marginTop: u(20), marginBottom: u(10), backgroundColor: '#c9a24a' }),
      columns.length ? el('div', { flexDirection: 'row', justifyContent: 'space-between' }, columns)
        : el('div', { fontStyle: 'italic', fontSize: rowF, color: GREY, marginTop: u(20) }, 'No sections yet'),
      left > 0 ? el('div', { marginTop: u(10), fontFamily: SERIF, fontStyle: 'italic', fontSize: moreF, lineHeight: 1.3, color: '#8a7a55' },
        '+ ' + left + ' more ' + (left === 1 ? 'section' : 'sections') + ' in the book') : null,
      songsText || gospel ? el('div', { position: 'absolute', left: PADX, right: PADX, bottom: u(40), flexDirection: 'row', justifyContent: 'space-between',
        fontFamily: SERIF, fontStyle: 'italic', fontSize: footF, lineHeight: 1.3, color: '#6b5b3a' }, [
        el('div', {}, songsText),
        gospel ? el('div', { display: 'block', lineClamp: 1, maxWidth: Math.round(inner * (songsText ? 0.7 : 1)), textAlign: 'right' }, gospel) : null,
      ]) : null,
    ]),
  ]);
}

// ---------------------------------------------------------------- the songbook
// The songbook open at its first song (or the one the link names): its
// chords over its words, in the key it is sung in, on a white sheet, as the
// Songbook shows them -- so it reads as the book with every song's chords in
// it. Then the other songs in sung order, each with its key. A song with no
// words to show opens nothing: the sheet is the book's contents instead.
type Line = { tag?: string; chords?: string; words?: string; h: number };
export function songbookCard(m: SongbookModel, W: number, H: number, opts: { rose?: string } = {}): El {
  const { wide, u } = scaleOf(W, H);
  const PADX = u(48), NAVY = '#0b1730', GOLDL = '#f2d27a';
  const op = m.opening && m.opening.blocks.length ? m.opening : null;
  const titleF = u(50), subF = u(30);
  const headH = u(40) + Math.max(u(48), titleF * 1.25) + (m.sub ? u(8) + subF * 1.3 : 0);
  const BOTTOM = u(32), SHEET_TOP = u(26), LIST_TOP = u(18);
  const ROWH = u(54), rowF = u(34), MOREH = u(4) + u(28) * 1.3;
  const avail = H - headH - BOTTOM;

  // Where the sheet and the list go: one above the other, or side by side on
  // a wide card.
  const sheetW = wide ? Math.round((W - 2 * PADX - u(30)) * 0.56) : W - 2 * u(36);
  const listW = wide ? W - 2 * PADX - u(30) - sheetW : W - 2 * PADX;
  const SPAD = u(30), CHROME = u(24) + u(52) + u(24);
  // Room for the next line to show under the fade when there is more of the
  // song than the sheet holds: the page goes on.
  const PEEK = u(40);
  const others = m.songs.map((s, i) => ({ s, i })).filter((x) => !op || x.i !== op.num - 1);

  // The opening song's lines, each with its height at a font size.
  const lineOf = (fontPx: number): Line[] => {
    const out: Line[] = [];
    if (!op) return out;
    const tagH = u(14) + u(24) * 1.3 + u(8) + u(10);
    op.blocks.forEach((b, j) => {
      if (b.section) out.push({ tag: b.section, h: tagH });
      else if (j) out.push({ tag: '', h: u(18) });
      b.pairs.forEach((p) => out.push({ chords: p.chords, words: p.words, h: (p.chords ? fontPx * 1.12 : 0) + fontPx * 1.2 + u(6) }));
    });
    return out;
  };
  // How many lines a height holds: never ending on a section's name.
  const take = (lines: Line[], room: number, upTo: number): number => {
    let used = 0, k = 0, pairs = 0;
    while (k < lines.length && pairs < upTo) {
      const l = lines[k];
      const need = l.tag !== undefined ? l.h + (lines[k + 1] ? lines[k + 1].h : 0) : l.h;
      if (used + need > room) break;
      used += l.h; k++;
      if (l.tag === undefined) pairs++;
    }
    while (k && lines[k - 1].tag !== undefined) k--;
    return k;
  };
  const heightOf = (lines: Line[], k: number) => lines.slice(0, k).reduce((a, l) => a + l.h, 0);
  // The chords' face is a grid (gotcha 38): set as large as the longest line
  // shown allows, never under 22px.
  const fit = (lines: Line[]) => {
    const most = lines.reduce((a, l) => Math.max(a, (l.chords || '').length, (l.words || '').length), 1);
    return Math.max(u(22), Math.min(u(33), Math.floor((sheetW - 2 * SPAD) / (most * 0.61))));
  };

  let fontPx = u(33), lines = lineOf(fontPx), shownLines = 0, listRows = 0, sheetH = 0;
  if (op) {
    const sheetRoom = wide ? avail - SHEET_TOP : 0;
    for (let pass = 0; pass < 2; pass++) {
      if (wide) {
        shownLines = take(lines, sheetRoom - CHROME - PEEK, 99);
      } else {
        // Four lines of words first; the songs under them; then more lines
        // if every song is listed and there is room left.
        const base = Math.max(1, take(lines, avail, 4));
        const listRoom = avail - SHEET_TOP - CHROME - heightOf(lines, base) - PEEK - LIST_TOP;
        listRows = rowsThatFit(others.map(() => ROWH), listRoom, MOREH);
        shownLines = base;
        if (listRows === others.length) {
          const spare = listRoom - listRows * ROWH;
          shownLines = take(lines, heightOf(lines, base) + spare, 99);
        }
      }
      const next = fit(lines.slice(0, Math.max(1, shownLines)));
      if (next === fontPx) break;
      fontPx = next;
      lines = lineOf(fontPx);
    }
    sheetH = wide ? avail - SHEET_TOP : CHROME + heightOf(lines, shownLines) + (shownLines < lines.length ? PEEK : 0);
    if (wide) listRows = rowsThatFit(others.map(() => ROWH), avail - SHEET_TOP, MOREH);
  } else {
    sheetH = avail - SHEET_TOP;
  }

  // A song in the list: its number, its name, dots and its key. A medley is
  // marked where it starts.
  const listRow = (x: { s: SongbookModel['songs'][number]; i: number }, dark: boolean, w: number) => el('div', { flexDirection: 'row', alignItems: 'flex-end', height: ROWH }, [
    el('div', { width: u(50), flexShrink: 0, fontFamily: SANS, fontWeight: 900, fontSize: u(32), color: dark ? '#9b7a22' : GOLDL }, String(x.i + 1)),
    el('div', { display: 'block', lineClamp: 1, flexShrink: 1, maxWidth: Math.round(w * 0.72), fontFamily: SANS, fontWeight: 700, fontSize: rowF, color: dark ? NAVY : '#ffffff' }, x.s.title),
    x.s.medley === 'start' ? el('div', { flexShrink: 0, marginLeft: u(12), marginBottom: Math.round(rowF * 0.18), padding: u(2) + 'px ' + u(10) + 'px', borderRadius: u(6),
      border: u(2) + 'px solid ' + (dark ? '#9b7a22' : GOLDL), fontFamily: SANS, fontWeight: 900, fontSize: u(16), letterSpacing: u(2), color: dark ? '#9b7a22' : GOLDL }, 'MEDLEY') : null,
    leader(u, dark ? 'rgba(11,23,48,0.35)' : 'rgba(255,255,255,0.25)', rowF),
    el('div', { minWidth: u(64), flexShrink: 0, justifyContent: 'flex-end', fontFamily: MONO, fontWeight: 700, fontSize: rowF, color: dark ? '#04756f' : '#f0cf72' }, x.s.key || ''),
  ]);

  // The sheet: the opening song's page, or the book's contents.
  let sheetKids: (El | null)[];
  if (op) {
    // One line more than it holds, cut off under the fade.
    const sheetLines = lines.slice(0, shownLines + 1);
    sheetKids = [
      el('div', { flexDirection: 'row', alignItems: 'center', height: u(52) }, [
        el('div', { width: u(52), height: u(52), flexShrink: 0, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
          backgroundColor: NAVY, color: GOLDL, fontFamily: SANS, fontWeight: 900, fontSize: u(op.num > 9 ? 22 : 26) }, String(op.num)),
        el('div', { display: 'block', lineClamp: 1, flexGrow: 1, flexShrink: 1, marginLeft: u(16), fontFamily: SANS, fontWeight: 900, fontSize: u(38), color: NAVY }, op.title),
        op.key ? el('div', { flexDirection: 'row', alignItems: 'center', flexShrink: 0, marginLeft: u(12), padding: u(6) + 'px ' + u(16) + 'px', borderRadius: u(10), backgroundColor: NAVY }, [
          el('div', { fontFamily: SANS, fontWeight: 900, fontSize: u(16), letterSpacing: u(3), color: '#9fb0c8', marginRight: u(10) }, 'KEY'),
          el('div', { fontFamily: MONO, fontWeight: 700, fontSize: u(34), color: GOLDL }, op.key),
        ]) : null,
      ]),
      el('div', { flexDirection: 'column' }, sheetLines.map((l) => l.tag !== undefined
        ? (l.tag ? el('div', { alignSelf: 'flex-start', marginTop: u(14), marginBottom: u(10), padding: u(4) + 'px ' + u(14) + 'px', border: u(2) + 'px solid #d4a853', borderRadius: u(6),
          fontFamily: SERIF, fontWeight: 700, fontSize: u(24), lineHeight: 1.3, letterSpacing: u(2), color: '#7f5d20' }, l.tag.toUpperCase()) : el('div', { height: l.h }))
        : el('div', { flexDirection: 'column', marginBottom: u(6) }, [
          l.chords ? el('div', { whiteSpace: 'pre', fontFamily: MONO, fontWeight: 700, fontSize: fontPx, lineHeight: 1.12, color: '#04756f' }, l.chords) : null,
          el('div', { whiteSpace: 'pre', fontFamily: MONO, fontWeight: 700, fontSize: fontPx, lineHeight: 1.2, color: '#111111' }, l.words || ' '),
        ]))),
      // More of it in the book: the sheet fades out at its foot.
      shownLines < lines.length ? el('div', { position: 'absolute', left: 0, right: 0, bottom: 0, height: u(24) + PEEK, backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.2) 0%, #ffffff 75%)' }) : null,
    ];
  } else {
    // The book's contents on the sheet.
    const n = rowsThatFit(m.songs.map(() => ROWH), sheetH - u(24) - u(48) - u(14), MOREH);
    const cl = m.songs.length - n;
    sheetKids = [
      el('div', { fontFamily: SANS, fontWeight: 900, fontSize: u(24), letterSpacing: u(6), color: '#9b7a22', marginBottom: u(14) }, 'CONTENTS'),
      el('div', { flexDirection: 'column' }, m.songs.length
        ? m.songs.slice(0, n).map((s, i) => listRow({ s, i }, true, sheetW - 2 * SPAD))
          .concat(cl > 0 ? [el('div', { marginTop: u(4), fontStyle: 'italic', fontSize: u(28), color: GREY }, '+ ' + cl + ' more ' + (cl === 1 ? 'song' : 'songs') + ', each with its chords')] : [])
        : [el('div', { fontStyle: 'italic', fontSize: u(30), color: GREY }, 'No songs in it yet')]),
    ];
  }
  const sheet = el('div', { position: 'relative', width: sheetW, height: sheetH, flexShrink: 0 }, [
    el('div', { position: 'absolute', left: u(14), right: u(-6), top: u(-10), bottom: u(10), borderRadius: u(14), backgroundColor: '#e9e3d4', transform: 'rotate(1.6deg)' }),
    el('div', { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: u(14), backgroundColor: '#ffffff', flexDirection: 'column',
      padding: u(24) + 'px ' + SPAD + 'px', overflow: 'hidden' }, sheetKids),
  ]);

  const restLeft = others.length - listRows;
  const list = op && others.length ? el('div', { flexDirection: 'column', width: listW }, others.slice(0, listRows).map((x) => listRow(x, false, listW))
    .concat(restLeft > 0 ? [el('div', { marginTop: u(4), fontStyle: 'italic', fontSize: u(28), lineHeight: 1.3, color: '#cbd5e1' },
      '+ ' + restLeft + ' more ' + (restLeft === 1 ? 'song' : 'songs') + ', each with its chords')] : [])) : null;

  return el('div', { width: W, height: H, position: 'relative', flexDirection: 'column', overflow: 'hidden', fontFamily: SANS, color: '#ffffff',
    backgroundImage: 'linear-gradient(165deg, #0b1730 0%, #13294f 55%, #0c1b38 100%)' }, [
    el('div', { flexDirection: 'row', alignItems: 'center', padding: u(40) + 'px ' + PADX + 'px 0' }, [
      el('div', { flexDirection: 'row', alignItems: 'center', flexShrink: 0, height: u(48), padding: '0 ' + u(20) + 'px', borderRadius: 999, backgroundColor: '#d4af37', color: NAVY,
        fontFamily: SANS, fontWeight: 900, fontSize: u(24), letterSpacing: u(4) }, [
        noteIcon(u(26), NAVY),
        el('div', { marginLeft: u(8) }, 'SONGBOOK'),
      ]),
      el('div', { display: 'block', lineClamp: 1, flexShrink: 1, marginLeft: u(20), fontFamily: DISPLAY, fontWeight: 700, fontSize: titleF, lineHeight: 1.25, color: '#ffffff' }, m.title),
    ]),
    m.sub ? el('div', { display: 'block', lineClamp: 1, padding: u(8) + 'px ' + PADX + 'px 0', fontSize: subF, lineHeight: 1.3, color: '#cbd5e1' }, m.sub) : null,
    wide
      ? el('div', { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', margin: SHEET_TOP + 'px ' + PADX + 'px 0' }, [sheet, list])
      : el('div', { flexDirection: 'column', margin: SHEET_TOP + 'px ' + u(36) + 'px 0' }, [sheet,
        list ? el('div', { marginTop: LIST_TOP, padding: '0 ' + (PADX - u(36)) + 'px' }, list) : null]),
  ]);
}

// ---------------------------------------------------------------- the app
export function appCard(W: number, H: number, opts: { rose?: string; target?: Target } = {}): El {
  const k = W / 1080, u = (n: number) => Math.round(n * k);
  const t = opts.target;
  const what = !t || t.kind === 'app' ? '' : t.kind === 'liturgy' ? 'An order of worship' : 'A songbook';
  const chip = (s: string) => el('div', { margin: u(7), padding: u(10) + 'px ' + u(20) + 'px', borderRadius: 999,
    border: u(2) + 'px solid rgba(20,83,45,0.35)', fontFamily: SANS, fontWeight: 700, fontSize: u(24), color: GREEN, backgroundColor: 'rgba(255,255,255,0.55)' }, s);
  return el('div', { width: W, height: H, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: u(60),
    backgroundImage: 'linear-gradient(170deg, #f5efe1 0%, #ece2cd 55%, #e3d6b9 100%)', fontFamily: SERIF, color: INK }, [
    opts.rose ? el('img', { width: u(200), height: u(200) }, null, { src: opts.rose, width: u(200), height: u(200) }) : null,
    el('div', { marginTop: u(28), fontFamily: DISPLAY, fontWeight: 700, fontSize: u(76), color: GREEN, textAlign: 'center' }, 'LHC Worship Prep'),
    el('div', { marginTop: u(8), fontFamily: SERIF, fontStyle: 'italic', fontSize: u(34), color: '#6b5b3a' }, 'Luther House Chapel'),
    el('div', { width: u(220), height: 2, marginTop: u(30), backgroundColor: '#c9a24a' }),
    what ? el('div', { marginTop: u(28), fontFamily: SANS, fontWeight: 900, fontSize: u(30), letterSpacing: u(2), color: GOLD }, what.toUpperCase()) : null,
    el('div', { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: u(28), maxWidth: u(900) },
      ['Songs & Songbooks', 'Worship Roster', 'Orders of Worship', 'Liturgy Library'].map(chip)),
  ]);
}

// ---------------------------------------------------------------- practice tracks
// A practice track's link, or a playlist of them (gotcha 167): the operator
// asked that WhatsApp's picture show "the playback tracks". The Songbook's
// green, a big play button as Practice Tracks has, and the tracks under it on
// a white card, numbered, each its song, its take and its length, a video
// marked. What matters is in the middle, for an app that cuts a tall picture
// to a square.
function playIcon(size: number, color: string): El {
  return el('svg', {}, [el('path', {}, null, { d: 'M8 5.5v13l11-6.5z', fill: color })], { width: size, height: size, viewBox: '0 0 24 24' });
}
function videoIcon(size: number, color: string): El {
  return el('svg', {}, [el('path', {}, null, { d: 'M3 6.5C3 5.7 3.7 5 4.5 5h10c.8 0 1.5.7 1.5 1.5v11c0 .8-.7 1.5-1.5 1.5h-10C3.7 19 3 18.3 3 17.5zM17 10l4-2.5v9L17 14z', fill: color })], { width: size, height: size, viewBox: '0 0 24 24' });
}
function micIcon(size: number, color: string): El {
  return el('svg', {}, [el('path', {}, null, { d: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11h2a5 5 0 0 0 10 0h2a7 7 0 0 1-6 6.9V21h-2v-2.1A7 7 0 0 1 5 11z', fill: color })], { width: size, height: size, viewBox: '0 0 24 24' });
}
export function tracksCard(m: TracksModel, W: number, H: number, opts: { rose?: string } = {}): El {
  const k = W / 1080, u = (n: number) => Math.round(n * k);
  const low = H < 800;
  const PAD = u(56), DISC = u(low ? 96 : 150), TITLE = u(low ? 54 : 74), BOOK = u(low ? 26 : 32);
  // A songbook's every recording (/p/<book>) lists its songs, each with how
  // many recordings; a link to takes lists the takes.
  const list = m.songs ? m.songs.map((x) => ({ song: x.song, take: x.n + ' recording' + (x.n === 1 ? '' : 's'), dur: x.dur, video: x.video })) : m.tracks;
  const one = !m.songs && (m.kind === 't' || m.tracks.length === 1);
  const title = one ? 'Practice ' + (m.tracks[0] && m.tracks[0].video ? 'video' : 'track') : 'Practice tracks';
  const sub = one && m.tracks[0] ? m.tracks[0].song : m.book;
  const head = u(42) + u(18) + DISC + u(26) + TITLE * 1.1 + (sub ? u(10) + BOOK * 1.3 : 0) + u(34);
  const FOOT = u(low ? 84 : 112);
  const ROWF = u(32), SUBF = u(24), ROWPAD = u(16);
  const rowH = ROWF * 1.2 + u(4) + SUBF * 1.3 + ROWPAD * 2 + u(2);
  const room = H - PAD * 2 - head - FOOT - u(28);
  const n = rowsThatFit(list.map(() => rowH), room, SUBF * 1.4 + u(18));
  const left = list.length - n;
  const more = m.songs ? (left === 1 ? ' more song' : ' more songs') : (left === 1 ? ' more track' : ' more tracks');
  const row = (t: { song: string; take: string; dur: string; video: boolean }, i: number) => el('div', {
    flexDirection: 'row', alignItems: 'center', padding: ROWPAD + 'px ' + u(26) + 'px',
    borderTop: i ? u(2) + 'px solid #e7efe9' : 'none',
  }, [
    el('div', { width: u(50), height: u(50), borderRadius: 999, backgroundColor: '#14532d', color: '#fff', alignItems: 'center', justifyContent: 'center', fontFamily: SANS, fontWeight: 900, fontSize: u(24), flexShrink: 0 }, String(i + 1)),
    el('div', { flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0, marginLeft: u(20), marginRight: u(16) }, [
      el('div', { display: 'block', lineClamp: 1, fontFamily: SERIF, fontWeight: 700, fontSize: ROWF, lineHeight: 1.2, color: INK }, t.song),
      el('div', { display: 'block', lineClamp: 1, marginTop: u(4), fontFamily: SANS, fontSize: SUBF, lineHeight: 1.3, color: GREY }, [t.take, t.dur].filter(Boolean).join('  ·  ')),
    ]),
    el('div', { width: u(56), height: u(56), borderRadius: 999, backgroundColor: t.video ? '#ede9fe' : '#dcfce7', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
      t.video ? videoIcon(u(30), '#6d28d9') : micIcon(u(30), '#15803d')),
  ]);
  return el('div', { width: W, height: H, flexDirection: 'column', padding: PAD,
    backgroundImage: 'linear-gradient(165deg, #0f3d2e 0%, #14532d 55%, #166534 100%)', fontFamily: SANS, color: '#fff' }, [
    el('div', { flexDirection: 'row', alignItems: 'center', height: u(42) }, [
      opts.rose ? el('img', { width: u(42), height: u(42), marginRight: u(14) }, null, { src: opts.rose, width: u(42), height: u(42) }) : null,
      el('div', { fontFamily: SANS, fontWeight: 900, fontSize: u(24), letterSpacing: u(3), color: '#bbf7d0' }, 'LHC WORSHIP PREP  ·  SONGBOOK'),
    ]),
    el('div', { flexDirection: 'column', alignItems: 'center', marginTop: u(18) }, [
      el('div', { width: DISC, height: DISC, borderRadius: 999, backgroundColor: '#22c55e', alignItems: 'center', justifyContent: 'center',
        boxShadow: '0 ' + u(10) + 'px ' + u(30) + 'px rgba(0,0,0,0.35)' }, [playIcon(Math.round(DISC * 0.56), '#fff')]),
      el('div', { marginTop: u(26), fontFamily: DISPLAY, fontWeight: 700, fontSize: TITLE, lineHeight: 1.1, color: '#fff', textAlign: 'center' }, title),
      sub ? el('div', { display: 'block', lineClamp: 1, marginTop: u(10), fontFamily: SERIF, fontStyle: 'italic', fontSize: BOOK, lineHeight: 1.3, color: '#dcfce7', textAlign: 'center', maxWidth: W - PAD * 2 }, sub) : null,
    ]),
    el('div', { flexDirection: 'column', marginTop: u(34), backgroundColor: '#fff', borderRadius: u(28), overflow: 'hidden',
      boxShadow: '0 ' + u(12) + 'px ' + u(36) + 'px rgba(0,0,0,0.3)' },
      list.slice(0, n).map(row).concat(left > 0 ? [el('div', { padding: u(12) + 'px ' + u(26) + 'px ' + u(18) + 'px', fontFamily: SANS, fontStyle: 'italic', fontSize: SUBF, color: GREY, borderTop: u(2) + 'px solid #e7efe9' }, '+ ' + left + more)] : [])),
    el('div', { flexGrow: 1 }),
    el('div', { flexDirection: 'row', justifyContent: 'center' }, [
      el('div', { flexDirection: 'row', alignItems: 'center', padding: u(16) + 'px ' + u(34) + 'px', borderRadius: 999, backgroundColor: '#fff', color: '#14532d', fontFamily: SANS, fontWeight: 900, fontSize: u(28) }, [
        playIcon(u(30), '#14532d'),
        el('div', { marginLeft: u(10) }, one ? 'Tap to play it in the Songbook' : 'Tap to play them in the Songbook'),
      ]),
    ]),
  ]);
}
