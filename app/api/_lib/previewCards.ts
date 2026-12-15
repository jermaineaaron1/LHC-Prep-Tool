// The pictures a shared link shows (gotcha 148), as element trees for
// next/og (Satori): plain { type, props } objects, which Satori takes as it
// takes React elements, so the harness can walk them without React.
//
//   liturgyCard   the Liturgy Book's first page: ORDER OF WORSHIP, the
//                 service, its date and day, and the numbered overview
//   songbookCard  navy and gold, the songs in sung order each with its key,
//                 under a chord sheet's chords
//   tracksCard    practice tracks (gotcha 167): a big play button and the
//                 tracks, numbered, each with its song, take and length
//   appCard       the app's own card, for every other link and for an order
//                 that could not be read
//
// Satori cannot say what did not fit, so every list is cut here to what the
// height has room for (linesFor / rowsThatFit) and ends in "+ n more". It
// also wants display:flex on any div holding more than one child: el() sets
// it unless told otherwise.

import { LiturgyModel, SongbookModel, Target, linesFor, rowsThatFit, plain, sungKey } from './linkPreview';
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

// ---------------------------------------------------------------- icons
function bookIcon(size: number, color: string): El {
  return el('svg', {}, [
    el('path', {}, null, { d: 'M2 5.5C2 4.7 2.7 4 3.5 4H10c1.1 0 2 .9 2 2v14c0-1.1-.9-2-2-2H3.5C2.7 18 2 17.3 2 16.5v-11z', fill: color }),
    el('path', {}, null, { d: 'M22 5.5C22 4.7 21.3 4 20.5 4H14c-1.1 0-2 .9-2 2v14c0-1.1.9-2 2-2h6.5c.8 0 1.5-.7 1.5-1.5v-11z', fill: color, opacity: 0.75 }),
  ], { width: size, height: size, viewBox: '0 0 24 24' });
}
function noteIcon(size: number, color: string): El {
  return el('svg', {}, [
    el('path', {}, null, { d: 'M9 4.5l11-2.5v13.2a3.3 3.3 0 1 1-2-3V6.9L11 8.5v9.2a3.3 3.3 0 1 1-2-3V4.5z', fill: color }),
  ], { width: size, height: size, viewBox: '0 0 24 24' });
}
function arrowIcon(size: number, color: string): El {
  return el('svg', {}, [
    el('path', {}, null, { d: 'M4 11h12.2l-4.6-4.6L13 5l7 7-7 7-1.4-1.4 4.6-4.6H4z', fill: color }),
  ], { width: size, height: size, viewBox: '0 0 24 24' });
}

// ---------------------------------------------------------------- the liturgy
// The Liturgy Book's first page, on a parchment desk, under a bookmark in
// the day's altar colour. What matters -- the service, its date and the
// overview -- is in the middle of the picture: an app that cuts a tall
// picture to a square in its middle keeps it.
export function liturgyCard(m: LiturgyModel, W: number, H: number, opts: { rose?: string } = {}): El {
  const k = W / 1080, u = (n: number) => Math.round(n * k);
  const TOP = u(112), FOOT = u(104), SIDE = u(44), PADX = u(64), PADT = u(52), PADB = u(30);
  const inner = W - 2 * SIDE - 2 * PADX;
  const ribbon = m.color ? m.color : GOLD;

  const titleF = u(H < 800 ? 50 : 58), subF = u(28), rowF = u(27), partF = u(25);
  const subText = [m.date, m.occasion].filter(Boolean).join('  ·  ');
  const titleLines = Math.min(2, linesFor(m.service, inner - u(70), titleF, emOf(m.service, 0.52)));
  const subLines = subText ? Math.min(2, linesFor(subText, inner, subF, 0.46)) : 0;
  const head = u(22) * 1.3 + u(12) + titleLines * titleF * 1.12 + (subLines ? u(10) + subLines * subF * 1.3 : 0) +
    u(22) + 2 + u(18) + u(34) * 1.25 + u(10) + 1;
  const room = H - TOP - FOOT - PADT - PADB - head;

  const NUMW = u(58), nameW = Math.round((inner - NUMW) * 0.44), partsW = inner - NUMW - nameW - u(18);
  const rowPad = u(11) * 2 + u(1.5);
  // A part on one line each, three at most (the third says how many more);
  // a section of one part lets it take two.
  const plan = m.sections.map((s) => {
    const shown = s.parts.length > 3 ? s.parts.slice(0, 2) : s.parts.slice();
    const more = s.parts.length - shown.length;
    const single = shown.length === 1 && !more;
    const pl = !shown.length ? 1 : single ? Math.min(2, linesFor(shown[0], partsW, partF, emOf(shown[0], 0.48))) : shown.length + (more ? 1 : 0);
    const nl = Math.min(2, linesFor(s.title, nameW - u(18), rowF, emOf(s.title, 0.53)));
    return { s, shown, more, single, h: Math.max(nl * rowF * 1.25, pl * partF * 1.28) + rowPad };
  });
  const moreH = u(24) * 1.3 + u(14);
  const n = rowsThatFit(plan.map((p) => p.h), room, moreH);
  const left = m.sections.length - n;

  const row = (p: typeof plan[number]) => el('div', { flexDirection: 'row', alignItems: 'flex-start', padding: u(11) + 'px 0', borderBottom: u(1.5) + 'px solid ' + RULE }, [
    el('div', { width: NUMW, fontFamily: SERIF, fontWeight: 700, fontSize: rowF, lineHeight: 1.25, color: GREEN }, p.s.num + '.'),
    el('div', { width: nameW, paddingRight: u(18), fontFamily: SERIF, fontWeight: 700, fontSize: rowF, lineHeight: 1.25, color: INK, display: 'block', lineClamp: 2 }, p.s.title),
    el('div', { flexDirection: 'column', width: partsW, fontFamily: SERIF, fontSize: partF, lineHeight: 1.28, color: INK },
      !p.shown.length ? [el('div', { fontStyle: 'italic', color: '#9ca3af' }, 'Empty')] :
        p.shown.map((t) => el('div', { display: 'block', lineClamp: p.single ? 2 : 1 }, t))
          .concat(p.more ? [el('div', { fontStyle: 'italic', color: GREY }, '+ ' + p.more + ' more')] : [])),
  ]);

  const counts = [m.sections.length + (m.sections.length === 1 ? ' section' : ' sections'),
    m.songs ? m.songs + (m.songs === 1 ? ' song' : ' songs') : '',
    m.readings.length ? m.readings.length + (m.readings.length === 1 ? ' reading' : ' readings') : ''].filter(Boolean).join('  ·  ');

  return el('div', { width: W, height: H, flexDirection: 'column', fontFamily: SERIF, color: INK,
    backgroundImage: 'linear-gradient(170deg, #f5efe1 0%, #ece2cd 55%, #e3d6b9 100%)' }, [
    // The book's spine: who it is from, and what it is.
    el('div', { height: TOP, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: '0 ' + u(52) + 'px' }, [
      el('div', { flexDirection: 'row', alignItems: 'center' }, [
        opts.rose ? el('img', { width: u(62), height: u(62), marginRight: u(16) }, null, { src: opts.rose, width: u(62), height: u(62) }) : null,
        el('div', { flexDirection: 'column' }, [
          el('div', { fontFamily: SANS, fontWeight: 900, fontSize: u(21), letterSpacing: u(4.5), color: GREEN }, 'LHC WORSHIP PREP'),
          el('div', { fontFamily: SERIF, fontStyle: 'italic', fontSize: u(20), color: '#6b5b3a', marginTop: u(2) }, 'Luther House Chapel'),
        ]),
      ]),
      el('div', { flexDirection: 'row', alignItems: 'center', backgroundColor: GREEN, color: '#f6e7b8', borderRadius: 999,
        padding: u(11) + 'px ' + u(22) + 'px', fontFamily: SANS, fontWeight: 900, fontSize: u(20), letterSpacing: u(3.5) }, [
        bookIcon(u(26), '#f6e7b8'),
        el('div', { marginLeft: u(10) }, m.view === 'builder' ? 'LITURGY BUILDER' : 'LITURGY BOOK'),
      ]),
    ]),
    // The page.
    el('div', { flexGrow: 1, flexDirection: 'column', position: 'relative', overflow: 'hidden', margin: '0 ' + SIDE + 'px',
      backgroundColor: '#ffffff', borderRadius: u(10), border: '1px solid #e2d6bb',
      boxShadow: '0 ' + u(8) + 'px ' + u(12) + 'px rgba(80,58,18,0.25)', padding: PADT + 'px ' + PADX + 'px ' + PADB + 'px' }, [
      // A bookmark in the day's colour, hanging from the top of the page.
      el('svg', { position: 'absolute', top: 0, right: u(64) }, [
        el('path', {}, null, { d: 'M0 0H44V118L22 100L0 118Z', fill: ribbon }),
      ], { width: u(44), height: u(118), viewBox: '0 0 44 118' }),
      el('div', { fontFamily: SANS, fontWeight: 700, fontSize: u(22), letterSpacing: u(6), color: GOLD, lineHeight: 1.3 }, 'ORDER OF WORSHIP'),
      el('div', { display: 'block', lineClamp: 2, marginTop: u(12), paddingRight: u(70), fontFamily: SERIF, fontWeight: 700, fontSize: titleF, lineHeight: 1.12, color: INK }, m.service),
      subText ? el('div', { display: 'block', lineClamp: 2, marginTop: u(10), fontFamily: SERIF, fontStyle: 'italic', fontSize: subF, lineHeight: 1.3, color: GREY }, subText) : null,
      el('div', { height: 2, marginTop: u(22), backgroundColor: '#c9a24a' }),
      el('div', { marginTop: u(18), fontFamily: SERIF, fontWeight: 700, fontSize: u(34), lineHeight: 1.25, color: GREEN }, 'Overview'),
      el('div', { height: 1, marginTop: u(10), backgroundColor: RULE }),
      el('div', { flexDirection: 'column' }, plan.slice(0, n).map(row).concat(left > 0 ? [
        el('div', { marginTop: u(14), fontFamily: SERIF, fontStyle: 'italic', fontSize: u(24), lineHeight: 1.3, color: '#8a7a55' },
          '+ ' + left + ' more ' + (left === 1 ? 'section' : 'sections') + ' in the book'),
      ] : [])),
    ]),
    // The way in.
    el('div', { height: FOOT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: '0 ' + u(52) + 'px' }, [
      el('div', { flexDirection: 'row', alignItems: 'center', backgroundColor: GREEN, color: '#ffffff', borderRadius: 999,
        padding: u(12) + 'px ' + u(24) + 'px', fontFamily: SANS, fontWeight: 900, fontSize: u(23) }, [
        el('div', { marginRight: u(10) }, m.view === 'builder' ? 'Open in the Liturgy Builder' : 'Open the Liturgy Book'),
        arrowIcon(u(26), '#ffffff'),
      ]),
      el('div', { fontFamily: SANS, fontWeight: 700, fontSize: u(20), color: '#6b5b3a' }, counts),
    ]),
  ]);
}

// ---------------------------------------------------------------- the songbook
// The chords of a song in its key, for the chord sheet across the card:
// I, V, vi and IV of the first song's key (G when it has none).
// A flat key's chords are written with flats, as its players write them
// (F's IV is Bb, not A#).
const FLAT_KEYS = /^(F|Bb|Eb|Ab|Db|Gb|Cb|Dm|Gm|Cm|Fm|Bbm|Ebm|Abm)$/;
const AS_FLAT: { [k: string]: string } = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb' };
export function progressionOf(key: string): string[] {
  const k = String(key || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  const root = (k.match(/^[A-G][#b]?/) || ['G'])[0];
  const minor = /^[A-G][#b]?m(?!aj)/.test(k);
  const flat = FLAT_KEYS.test(root + (minor ? 'm' : ''));
  const sp = (c: string) => flat ? c.replace(/^[A-G]#/, (r) => AS_FLAT[r] || r) : c;
  if (minor) return [root + 'm', sp(sungKey(root, 8)), sp(sungKey(root, 3)), sp(sungKey(root, 10))];
  return [root, sp(sungKey(root, 7)), sp(sungKey(root, 9)) + 'm', sp(sungKey(root, 5))];
}

export function songbookCard(m: SongbookModel, W: number, H: number, opts: { rose?: string } = {}): El {
  const k = W / 1080, u = (n: number) => Math.round(n * k);
  const PADX = u(56), FOOT = u(176);
  const titleF = u(H < 800 ? 50 : 58);
  const titleLines = Math.min(2, linesFor(m.title, W - 2 * PADX, titleF, emOf(m.title, 0.55)));
  const lead = m.focus ? 'Opens at “' + m.focus + '”' : m.songs.length + (m.songs.length === 1 ? ' song' : ' songs') + ', in the order they are sung';
  const head = u(52) + u(44) + u(24) + titleLines * titleF * 1.12 + (m.sub ? u(10) + u(26) * 1.3 : 0) + u(14) + u(24) * 1.3 + u(26);
  const room = H - head - FOOT - u(12);
  const ROWH = u(86), GAP = u(10), moreH = u(22) * 1.3 + u(6);
  // A row shows its section's name only where the section changes.
  const heights = m.songs.map(() => ROWH + GAP);
  const n = rowsThatFit(heights, room, moreH);
  const left = m.songs.length - n;
  const chords = progressionOf((m.songs[0] && m.songs[0].key) || 'G');

  const row = (s: SongbookModel['songs'][number], i: number) => {
    const sec = !m.standalone && s.section && (i === 0 || m.songs[i - 1].section !== s.section) ? s.section : '';
    const tag = s.medley ? 'Medley' : '';
    return el('div', { flexDirection: 'row', alignItems: 'center', height: ROWH, marginBottom: GAP, padding: '0 ' + u(18) + 'px',
      borderRadius: u(16), backgroundColor: s.focus ? 'rgba(242,210,122,0.16)' : 'rgba(255,255,255,0.06)',
      border: (s.focus ? u(3) : 1) + 'px solid ' + (s.focus ? '#f2d27a' : 'rgba(255,255,255,0.10)') }, [
      el('div', { width: u(48), height: u(48), borderRadius: 999, alignItems: 'center', justifyContent: 'center',
        backgroundColor: '#d4af37', color: '#0b1730', fontFamily: SANS, fontWeight: 900, fontSize: u(22) }, String(i + 1)),
      el('div', { flexGrow: 1, flexShrink: 1, flexDirection: 'column', marginLeft: u(18), marginRight: u(14), overflow: 'hidden' }, [
        el('div', { display: 'block', lineClamp: 1, fontFamily: SANS, fontWeight: 700, fontSize: u(29), lineHeight: 1.2, color: '#ffffff' }, s.title),
        sec || tag ? el('div', { flexDirection: 'row', marginTop: u(3), fontFamily: SANS, fontSize: u(19), color: '#9fb0c8', letterSpacing: u(0.5) }, [
          tag ? el('div', { color: '#f2d27a', fontWeight: 700, marginRight: sec ? u(10) : 0 }, tag) : null,
          sec ? el('div', { display: 'block', lineClamp: 1 }, sec) : null,
        ]) : null,
      ]),
      el('div', { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: u(104), height: u(66),
        padding: '0 ' + u(12) + 'px', borderRadius: u(12), border: u(2) + 'px solid rgba(242,210,122,0.55)', backgroundColor: 'rgba(11,23,48,0.55)' }, [
        el('div', { fontFamily: SANS, fontWeight: 900, fontSize: u(13), letterSpacing: u(3), color: '#9fb0c8' }, 'KEY'),
        el('div', { fontFamily: MONO, fontWeight: 700, fontSize: u(30), lineHeight: 1.05, color: '#f2d27a' }, s.key || '–'),
      ]),
    ]);
  };

  // A chord sheet's two rows, faint, across the head of the card.
  // Two rows only, at the top right, clear of the title under them.
  const sheet = el('div', { position: 'absolute', top: u(4), right: u(-96), flexDirection: 'column' },
    [0, 1].map((r) => el('div', { flexDirection: 'column', marginBottom: u(6) }, [
      el('div', { flexDirection: 'row', fontFamily: MONO, fontWeight: 700, fontSize: u(26), color: 'rgba(94,234,212,0.20)' },
        chords.map((c, j) => el('div', { width: u(118) }, chords[(j + r) % 4]))),
      el('div', { flexDirection: 'row', marginTop: u(6) }, [u(150), u(90), u(170), u(60)].map((w, j) =>
        el('div', { width: w, height: u(10), marginRight: u(16), borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.07)' }))),
    ])));

  return el('div', { width: W, height: H, flexDirection: 'column', position: 'relative', overflow: 'hidden', color: '#ffffff', fontFamily: SANS,
    backgroundImage: 'linear-gradient(165deg, #0b1730 0%, #13294f 55%, #0c1b38 100%)' }, [
    sheet,
    el('div', { flexDirection: 'column', padding: u(52) + 'px ' + PADX + 'px 0' }, [
      el('div', { flexDirection: 'row', alignItems: 'center' }, [
        el('div', { flexDirection: 'row', alignItems: 'center', height: u(44), padding: '0 ' + u(20) + 'px', borderRadius: 999,
          backgroundColor: '#d4af37', color: '#0b1730', fontFamily: SANS, fontWeight: 900, fontSize: u(21), letterSpacing: u(4) }, [
          noteIcon(u(24), '#0b1730'),
          el('div', { marginLeft: u(8) }, 'SONGBOOK'),
        ]),
        el('div', { marginLeft: u(18), fontFamily: SANS, fontWeight: 700, fontSize: u(20), letterSpacing: u(2.5), color: '#cbd5e1' }, 'SONGS  ·  KEYS  ·  CHORDS'),
      ]),
      el('div', { display: 'block', lineClamp: 2, marginTop: u(24), fontFamily: DISPLAY, fontWeight: 700, fontSize: titleF, lineHeight: 1.12, color: '#ffffff' }, m.title),
      m.sub ? el('div', { display: 'block', lineClamp: 1, marginTop: u(10), fontSize: u(26), lineHeight: 1.3, color: '#cbd5e1' }, m.sub) : null,
      el('div', { marginTop: u(14), fontWeight: 700, fontSize: u(24), lineHeight: 1.3, color: '#f2d27a' }, lead),
    ]),
    el('div', { flexDirection: 'column', marginTop: u(26), padding: '0 ' + u(40) + 'px' },
      m.songs.length ? m.songs.slice(0, n).map(row).concat(left > 0 ? [
        el('div', { marginTop: u(2), paddingLeft: u(18), fontStyle: 'italic', fontSize: u(22), lineHeight: 1.3, color: '#cbd5e1' },
          '+ ' + left + ' more ' + (left === 1 ? 'song' : 'songs') + ' in the book'),
      ] : []) : [el('div', { fontStyle: 'italic', fontSize: u(26), color: '#cbd5e1', paddingLeft: u(18) }, 'No songs in it yet')]),
    // The foot: a line of chords over a line of words, as every page inside is.
    el('div', { position: 'absolute', left: 0, right: 0, bottom: 0, height: FOOT, flexDirection: 'row', alignItems: 'center',
      justifyContent: 'space-between', padding: '0 ' + PADX + 'px', borderTop: u(2) + 'px solid rgba(212,175,55,0.45)',
      backgroundColor: 'rgba(5,12,28,0.55)' }, [
      el('div', { flexDirection: 'column' }, [
        el('div', { flexDirection: 'row', fontFamily: MONO, fontWeight: 700, fontSize: u(24), color: '#5eead4' },
          chords.map((c, j) => el('div', { width: j === 0 ? u(150) : u(120) }, c))),
        el('div', { marginTop: u(2), fontFamily: SANS, fontWeight: 900, fontSize: u(30), color: '#ffffff' }, 'Open the Songbook'),
        el('div', { marginTop: u(4), fontFamily: SANS, fontSize: u(20), color: '#9fb0c8' }, 'Every song, in its key, with its chords'),
      ]),
      el('div', { flexDirection: 'row', alignItems: 'center' }, [
        opts.rose ? el('img', { width: u(64), height: u(64), marginRight: u(18), opacity: 0.95 }, null, { src: opts.rose, width: u(64), height: u(64) }) : null,
        el('div', { width: u(92), height: u(92), borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: '#d4af37' }, [
          noteIcon(u(52), '#0b1730'),
        ]),
      ]),
    ]),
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
  const one = m.kind === 't' || m.tracks.length === 1;
  const title = one ? 'Practice ' + (m.tracks[0] && m.tracks[0].video ? 'video' : 'track') : 'Practice tracks';
  const sub = one && m.tracks[0] ? m.tracks[0].song : m.book;
  const head = u(42) + u(18) + DISC + u(26) + TITLE * 1.1 + (sub ? u(10) + BOOK * 1.3 : 0) + u(34);
  const FOOT = u(low ? 84 : 112);
  const ROWF = u(32), SUBF = u(24), ROWPAD = u(16);
  const rowH = ROWF * 1.2 + u(4) + SUBF * 1.3 + ROWPAD * 2 + u(2);
  const room = H - PAD * 2 - head - FOOT - u(28);
  const n = rowsThatFit(m.tracks.map(() => rowH), room, SUBF * 1.4 + u(18));
  const left = m.tracks.length - n;
  const row = (t: TracksModel['tracks'][number], i: number) => el('div', {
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
      m.tracks.slice(0, n).map(row).concat(left > 0 ? [el('div', { padding: u(12) + 'px ' + u(26) + 'px ' + u(18) + 'px', fontFamily: SANS, fontStyle: 'italic', fontSize: SUBF, color: GREY, borderTop: u(2) + 'px solid #e7efe9' }, '+ ' + left + ' more track' + (left === 1 ? '' : 's'))] : [])),
    el('div', { flexGrow: 1 }),
    el('div', { flexDirection: 'row', justifyContent: 'center' }, [
      el('div', { flexDirection: 'row', alignItems: 'center', padding: u(16) + 'px ' + u(34) + 'px', borderRadius: 999, backgroundColor: '#fff', color: '#14532d', fontFamily: SANS, fontWeight: 900, fontSize: u(28) }, [
        playIcon(u(30), '#14532d'),
        el('div', { marginLeft: u(10) }, one ? 'Tap to play it in the Songbook' : 'Tap to play them in the Songbook'),
      ]),
    ]),
  ]);
}
