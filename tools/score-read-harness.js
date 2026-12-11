'use strict';
// Reading an engraved score (chords over a staff, verses stacked under it)
// out of its PDF text layer -- lhcScoreRead.
//
// WHY THIS EXISTS
// The operator scanned a Musicnotes piano/vocal PDF of a Christmas song
// (2026-12-10). It has a text layer, so the scanner's exact reader
// (lhcSheetGrid) took it for a chord sheet and set the page out character by
// character: the copyright notice and "Authorized for use by" as lines of the
// song, bar numbers on lines of their own, two verses interleaved line by
// line, every word broken into syllables ("can - dle - light"), and F#m printed
// "F m" -- the sharps are drawn, not written, so the text layer has a hole
// where each one was. "It's all over the place."
//
// WHAT THIS CHECKS
// The score here is INVENTED -- words, tune and title -- and built item by
// item in the shape pdf.js 3.11.174 hands back for that file, measured from
// it: a chord centred over its note, a syllable centred under it, a 3.9pt
// hole where a sharp was, "m7 Dmaj7" arriving as one item, a "6" over a "9"
// as two small items beside a "D", "-" items between syllables, a verse
// number glued to its first word ("1. Lamps"), the second verse's number in
// brackets where its pickup is printed elsewhere, a syllable every verse
// sings set BETWEEN the verse rows, endings "1." / "2." over the chords,
// "To Coda", "D.S. al Coda" and "Coda" over their systems, bar numbers,
// expression marks, a cover page, copyright and footer lines. No copyrighted
// words are in this repository: the real capture stays on the machine it was
// taken on, and this was checked against it there (every one of its 124
// chords placed; 111 exactly over their syllable).
//
// USAGE
//   node tools/score-read-harness.js                 # ../Index.html
//   node tools/score-read-harness.js path/to/file.html
//   node tools/score-read-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const NL = SRC.includes('\r\n') ? '\r\n' : '\n';

let pass = 0, fail = 0;
const failures = [];
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; failures.push(name + '\n      got:  ' + JSON.stringify(got) + '\n      want: ' + JSON.stringify(want)); }
}
function finish() {
  for (const f of failures) console.log('  FAIL ' + f);
  console.log((fail ? 'FAILED' : 'ok') + ' -- ' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) process.exit(fail ? 0 : 1);
  process.exit(fail ? 1 : 0);
}

function grab(start, endMark) {
  const i = SRC.indexOf(start);
  if (i < 0) throw new Error('anchor missing: ' + start);
  const j = SRC.indexOf(endMark, i);
  if (j < 0) throw new Error('end missing for: ' + start);
  return SRC.slice(i, j + endMark.length);
}

// The chord detector and the slide splitter are loaded on their own, so a
// file without the score reader still runs the checks that do not need it.
let base = {};
try {
  base = new Function('window', [
    grab('var CHORD_TOKEN_RE =', ';'),
    grab('function lhcChordAscii(', NL + 'window.lhcChordAscii = lhcChordAscii;'),
    grab('function isChordToken(', NL + '}'),
    grab('function isChordLineGlobal(', NL + '}'),
    grab('  function parseLyricsIntoSlides(text) {', NL + '    return slides;' + NL + '  }'),
  ].join('\n\n') + '\n;return { isChordLineGlobal, parseLyricsIntoSlides };')({});
} catch (e) { fail++; failures.push('the chord detector or slide splitter could not be loaded: ' + e.message); finish(); }
let api = null;
try {
  api = new Function('window', [
    grab('var CHORD_TOKEN_RE =', ';'),
    grab('function lhcChordAscii(', NL + 'window.lhcChordAscii = lhcChordAscii;'),
    grab('function isChordToken(', NL + '}'),
    grab('function isChordLineGlobal(', NL + '}'),
    grab('var _LHC_SC_GAP =', NL + 'window.lhcScoreRead = lhcScoreRead;'),
  ].join('\n\n') +
    '\n;return { lhcScoreRead, _lhcScChordToks, _lhcScSpell, _lhcScSyllables, _lhcScAttach, _lhcScLayout,' +
    ' _lhcScBreak, _lhcScWords, _lhcScRender, _lhcScPickupAt, _lhcScIsChord,' +
    ' _lhcScLabel: typeof _lhcScLabel === \'function\' ? _lhcScLabel : () => ({ list: null }) };')({});
} catch (e) {
  fail++; failures.push('the score reader could not be loaded: ' + e.message);
}
const { isChordLineGlobal, parseLyricsIntoSlides } = base;
const lhcScoreRead = api ? api.lhcScoreRead : null;

// The Songbook's transposer lives inside the WO module: cut out by its braces.
function grabFn(start) {
  const i = SRC.indexOf(start);
  if (i < 0) throw new Error('anchor missing: ' + start);
  let d = 0, j = SRC.indexOf('{', i);
  for (; j < SRC.length; j++) { if (SRC[j] === '{') d++; else if (SRC[j] === '}' && --d === 0) break; }
  return SRC.slice(i, j + 1);
}
let xp = null;
try {
  xp = new Function('window', [
    grab('var CHORD_NOTES =', ';'),
    grab('var FLAT_TO_SHARP =', ';'),
    grab('function lhcChordAscii(', NL + 'window.lhcChordAscii = lhcChordAscii;'),
    grab('function transposeChord(', NL + '}'),
    grab('function transposeLine(', NL + '}'),
    grabFn('  function sbTransposeToken('),
  ].join('\n\n') + '\n;return { transposeLine, sbTransposeToken };')({});
} catch (e) { fail++; failures.push('the transposers could not be loaded: ' + e.message); }

// ---------------------------------------------------------------------------
// The invented score, built the way pdf.js reports the real one.
// ---------------------------------------------------------------------------
const CH = 9.12, CW = 4.56;               // lyric / chord size; width a character
const W = s => s.length * CW;
const it = (str, x, y, h, w) => ({ str, transform: [h || CH, 0, 0, h || CH, x, y], width: w == null ? W(str) : w, height: h || CH, fontName: 'f' });
const HOLE = 3.9;                          // a sharp's width, measured

// A chord centred on cx, its accidentals dropped the way the file drops them.
// Engraved chords are not set exactly over their note: in the real file a
// chord's centre is up to 6.5pt from its syllable's, so each one here is moved
// by up to 6pt either way, the same for every run.
function chord(out, name, cx, y) {
  cx += ((Math.round(cx) * 7 + name.length * 3) % 11 - 5) * 1.2;
  if (name === 'D6(9)') {                  // "D", with a small 6 over a small 9
    const x = cx - W('D') / 2;
    out.push(it('D', x, y));
    out.push(it('6', x + W('D') + 0.6, y + 4, 8.3, 4.1));
    out.push(it('9', x + W('D') + 0.6, y - 2.7, 8.3, 4.1));
    return;
  }
  let pieces;
  let m;
  if ((m = /^([A-G])#(.*)$/.exec(name))) pieces = [m[1], m[2]];              // F#m7 -> F | m7
  else if ((m = /^(.*\()[#b](.*)$/.exec(name))) pieces = [m[1], m[2]];       // D2(#4) -> D2( | 4)
  else pieces = [name];
  pieces = pieces.map(p => p.replace(/\/([A-G])#/, '/$1'));                  // D/F# -> D/F
  if (pieces.length === 2 && !pieces[1]) pieces = [pieces[0]];
  const total = pieces.reduce((n, p) => n + W(p), 0) + (pieces.length - 1) * HOLE;
  let x = cx - total / 2;
  pieces.forEach((p, i) => {
    if (i) { out.push(it(' ', x, y, CH, HOLE)); x += HOLE; }
    out.push(it(p, x, y));
    x += W(p);
  });
}
// "C#m7 Dmaj7" as pdf.js gave it: "C", a hole, then "m7 Dmaj7" as one item.
function chordPair(out, cx, y) {
  cx -= 4.5;
  const x = cx - (W('C') + HOLE + W('m7')) / 2;
  out.push(it('C', x, y));
  out.push(it(' ', x + W('C'), y, CH, HOLE));
  out.push(it('m7 Dmaj7', x + W('C') + HOLE, y));
}
// A syllable whose LETTERS are centred on cx (a comma does not move it).
function syl(out, text, cx, y, glue) {
  const core = text.replace(/[^A-Za-z]+$/, '');
  const x = cx - W(core) / 2 - W(glue || '');
  out.push(it((glue || '') + text, x, y));
  return { x: x + W(glue || ''), end: x + W((glue || '') + text) };
}
function hyphen(out, a, b, y) { out.push(it('-', (a.end + b.x) / 2 - 1.5, y, CH, 3.0)); }
function footer(out) {
  out.push(it('Authorized for use by: Ada Example', 408, 6.2, 10));
  out.push(it('Compliments of example.com', 480, 2.4, 9.71));
}
function bar(out, n, y) { out.push(it(String(n), 57.8, y - 8, 7.32)); }

function buildScore() {
  const pages = [[], [], [], []];
  // Page 0: the cover. No chords, so none of it is a song.
  let p = pages[0];
  p.push(it('Lantern Hill', 236, 702, 17.6));
  p.push(it('by', 301, 664, 10.5));
  p.push(it('ADA EXAMPLE', 251, 632, 10.5));
  p.push(it('\u00a9 Copyright 2026 Example Music. All Rights Reserved.', 182, 309, 7.9));
  p.push(it('NOTICE: Purchasers of this musical file are entitled to use it for their personal enjoyment.', 72, 112, 8.6));
  footer(p);

  // Page 1: title, the intro, the verses' first systems.
  p = pages[1];
  p.push(it('Lantern Hill', 219, 718, 21.96));
  p.push(it('Words and Music by', 461, 698, 10.08));
  p.push(it('Gently = 72', 120, 641, 10.08));
  // System 1: the intro, chords only.
  [['A', 110], ['E/G#', 190], ['F#m7', 270], ['D', 350], ['E', 430]].forEach(c => chord(p, c[0], c[1], 623));
  bar(p, 1, 623);
  p.push(it('rit.', 129, 560, 10.08));
  // System 2: two chords before the pickup (the rest of the intro), then the
  // verses begin. Verse 2's row starts later: its pickup is printed elsewhere.
  [['D/F#', 110], ['Esus', 180], ['E', 330], ['A', 400], ['E/G#', 440], ['F#m', 490], ['D', 530]].forEach(c => chord(p, c[0], c[1], 487));
  bar(p, 3, 487);
  p.push(it('a tempo', 389, 473, 10.08));
  syl(p, 'Lamps', 330, 424, '1. ');
  syl(p, 'are', 365, 424);
  syl(p, 'lit', 400, 424);
  syl(p, 'on', 462, 424);
  let a = syl(p, 'Lan', 490, 424), b = syl(p, 'tern', 530, 424);
  hyphen(p, a, b, 424);
  p.push(it('(2.)', 372, 413.3));
  syl(p, 'lit', 400, 413.3);
  syl(p, 'for', 462, 413.3);
  syl(p, 'the', 490, 413.3);
  a = syl(p, 'trav', 530, 413.3);
  p.push(it('-', a.end + 6, 413.3, CH, 3.0));               // the word goes on next system
  // System 3.
  [['Esus', 110], ['E', 150], ['Bm7', 260]].forEach(c => chord(p, c[0], c[1], 267));
  chordPair(p, 300, 267);                                      // C#m7 on a syllable, Dmaj7 held
  [['Esus', 380], ['E', 420], ['A', 460], ['D6(9)', 500], ['E', 540]].forEach(c => chord(p, c[0], c[1], 267));
  bar(p, 6, 267);
  syl(p, 'Hill,', 110, 206.4);
  syl(p, 'the', 260, 206.4);
  syl(p, 'night', 300, 206.4);
  syl(p, 'is', 380, 206.4);
  syl(p, 'long', 420, 206.4);
  syl(p, 'and', 460, 206.4);
  syl(p, 'cold.', 500, 206.4);
  a = syl(p, 'el', 110, 195.5); b = syl(p, 'ler,', 150, 195.5);
  hyphen(p, a, b, 195.5);
  syl(p, 'a', 260, 195.5);
  syl(p, 'light', 300, 195.5);
  syl(p, 'for', 380, 195.5);
  syl(p, 'young', 420, 195.5);
  syl(p, 'and', 460, 195.5);
  syl(p, 'old.', 500, 195.5);
  p.push(it('Copyright 2026 Example Music', 199, 47.6, 7.32));
  footer(p);

  // Page 2: the verses' last system, with the chorus's pickup set between
  // the verse rows; then the chorus, with "To Coda" over its first system
  // and the two endings over its second.
  p = pages[2];
  [['A', 110], ['D', 200], ['Bm7', 260], ['Bm7/A', 285], ['E/G#', 310], ['A', 400], ['A/C#', 440], ['D', 500], ['E', 530]].forEach(c => chord(p, c[0], c[1], 742));
  bar(p, 9, 742);
  syl(p, 'We', 110, 686.5);
  syl(p, 'watch', 200, 686.5);
  a = syl(p, 'un', 260, 686.5); b = syl(p, 'til', 310, 686.5);
  hyphen(p, a, b, 686.5);
  syl(p, 'the', 360, 686.5);
  syl(p, 'dawn.', 400, 686.5);
  syl(p, 'O', 500, 681);                                       // between the rows: everyone
  syl(p, 'The', 110, 675.5);
  a = syl(p, 'o', 200, 675.5); b = syl(p, 'pen', 230, 675.5);
  hyphen(p, a, b, 675.5);
  syl(p, 'door', 260, 675.5);
  syl(p, 'calls', 310, 675.5);
  syl(p, 'us', 360, 675.5);
  syl(p, 'home.', 400, 675.5);
  p.push(it('To Coda', 480, 580, 10.08));
  [['D/F#', 110], ['D2(#4)', 160], ['A', 220], ['E/G#', 270], ['D', 340], ['E', 380], ['F#m', 430]].forEach(c => chord(p, c[0], c[1], 572));
  bar(p, 12, 572);
  syl(p, 'Shine', 110, 514);
  syl(p, 'on,', 220, 514);
  syl(p, 'the', 300, 514);
  a = syl(p, 'morn', 340, 514); b = syl(p, 'ing', 380, 514);
  hyphen(p, a, b, 514);
  syl(p, 'comes,', 430, 514);
  p.push(it('1.', 250, 412.5));
  p.push(it('2.', 420, 412.5));
  [['Bm7', 110], ['E', 150], ['D', 200], ['F#m', 265], ['D', 300], ['E/G#', 330], ['E', 380], ['Asus', 440], ['A', 480]].forEach(c => chord(p, c[0], c[1], 403));
  bar(p, 15, 403);
  syl(p, 'shine', 110, 345);
  syl(p, 'on,', 150, 345);
  syl(p, 'lead', 200, 345);
  syl(p, 'us', 230, 345);
  syl(p, 'home.', 265, 345);
  syl(p, 'Lamps', 380, 345, '2. ');                           // the next verse's pickup
  syl(p, 'are', 405, 345);
  syl(p, 'home.', 440, 345);                                   // the second ending
  footer(p);

  // Page 3: a third verse, a D.S. back to the chorus, and the coda.
  p = pages[3];
  p.push(it('D.S. al Coda', 470, 756, 10.08));
  [['Bm7', 110], ['Esus', 150], ['E', 200], ['A', 260], ['D', 320], ['E', 420], ['A', 480], ['D', 520]].forEach(c => chord(p, c[0], c[1], 742));
  bar(p, 18, 742);
  syl(p, 'Lamps', 200, 686.5);
  syl(p, 'are', 230, 686.5);
  syl(p, 'lit', 260, 686.5);
  // "a-gain," arrives as ONE item: two syllables of one word.
  p.push(it('a-gain,', 320 - W('a-') - W('gain') / 2, 686.5));
  syl(p, 'the', 380, 686.5);
  syl(p, 'night', 420, 686.5);
  syl(p, 'is', 450, 686.5);
  syl(p, 'past.', 480, 686.5);
  syl(p, 'O', 520, 686.5);
  p.push(it('Coda', 62, 586, 11));
  [['E7sus/B', 110], ['Dmaj7', 160], ['E', 200], ['Amaj7/C#', 250], ['Bm7(b5)/F', 310], ['A', 360], ['D', 400], ['E', 440]].forEach(c => chord(p, c[0], c[1], 572));
  bar(p, 21, 572);
  syl(p, 'lead', 110, 514);
  syl(p, 'us', 160, 514);
  syl(p, 'home.', 250, 514);
  p.push(it('ten.', 466, 450, 8.3));
  footer(p);
  return pages;
}

if (api) {
// ---------------------------------------------------------------------------
// 1. The whole chart, as it is sung.
// ---------------------------------------------------------------------------
const score = lhcScoreRead(buildScore(), {});
check('the invented score is read as a score', score.ok, true);
check('its key is worked out as A (the accidentals were missing)', [score.key, score.acc], [9, '#']);

const WANT = [
  "[Intro]",
  "A   E/G#   F#m7   D   E",
  "D/F#   Esus",
  "",
  "[Verse 1]",
  "E         A   E/G#    F#m D   Esus  E",
  "Lamps are lit      on Lantern Hill,",
  "Bm7 C#m7  Dmaj7 Esus E    A   D6(9) E",
  "the night       is   long and cold.",
  "A  D     Bm7 Bm7/A E/G#     A     A/C#",
  "We watch until          the dawn.",
  "",
  "[Chorus]",
  "D E D/F#  D2(#4) A   E/G#     D   E   F#m",
  "O   Shine        on,      the morning comes,",
  "Bm7   E   D       F#m   D E/G#",
  "shine on, lead us home.",
  "",
  "[Verse 2]",
  "E         A   E/G#     F#m D   Esus E",
  "Lamps are lit      for the traveller,",
  "Bm7 C#m7  Dmaj7 Esus E     A   D6(9) E",
  "a   light       for  young and old.",
  "A   D    Bm7  Bm7/A E/G#     A     A/C#",
  "The open door       calls us home.",
  "",
  "[Chorus]",
  "D E D/F#  D2(#4) A   E/G#     D   E   F#m",
  "O   Shine        on,      the morning comes,",
  "Bm7   E   D       Asus  A",
  "shine on, lead us home.",
  "",
  "[Verse 3]",
  "Bm7   Esus",
  "E         A    D",
  "Lamps are lit again,",
  "    E        A",
  "the night is past.",
  "",
  "[Chorus]",
  "D E D/F#  D2(#4) A   E/G#     D   E   F#m",
  "O   Shine        on,      the morning comes,",
  "",
  "[Coda]",
  "E7sus/B Dmaj7 E Amaj7/C#",
  "lead    us      home.",
  "Bm7(b5)/F   A   D   E",
];
check('the chart', score.lines, WANT);

// What has to be true of it, said one at a time so a change says what broke.
const text = score.lines.join('\n');
check('the sections come in the order they are sung',
  score.lines.filter(l => /^\[.+\]$/.test(l)),
  ['[Intro]', '[Verse 1]', '[Chorus]', '[Verse 2]', '[Chorus]', '[Verse 3]', '[Chorus]', '[Coda]']);
check('no page furniture reaches the chart',
  /Authorized|Compliments|Copyright|NOTICE|Words and Music|Gently|rit\.|a tempo|ten\.|To Coda|D\.S\.|ADA EXAMPLE|\bby\b/.test(text) ||
  score.lines.includes('Lantern Hill'), false);
check('no bar number or verse number is left on a line',
  score.lines.some(l => /^\s*\d+\s*$/.test(l) || /\b[12]\.\s/.test(l) || /\(2\.\)/.test(l)), false);
check('no syllable is left broken by a hyphen', /\w\s*-\s+\w|\w\s+-\s*\w/.test(text), false);
check('every chord line reads as chords, every lyric line as words',
  score.lines.filter(l => l.trim() && !/^\[/.test(l)).map(l => isChordLineGlobal(l)),
  score.lines.filter(l => l.trim() && !/^\[/.test(l)).map(l => /^[A-G]/.test(l.trim()) && !/[a-z]{3,}/.test(l.replace(/sus|maj|dim|aug|add/g, ''))));

// ---------------------------------------------------------------------------
// 2. The rules, one at a time, on the reader's own pieces.
// ---------------------------------------------------------------------------
const { _lhcScChordToks, _lhcScSpell, _lhcScSyllables, _lhcScAttach, _lhcScLayout, _lhcScBreak,
  _lhcScWords, _lhcScRender, _lhcScPickupAt } = api;
const row = toks => ({ h: CH, toks: toks.map(t => ({ s: t[0], x: t[1], w: t[2] == null ? W(t[0]) : t[2] })) });

// A sharp-sized hole joins a root to what follows; a chord's width does not.
check('a hole between a root and its suffix is a missing accidental',
  _lhcScChordToks(row([['F', 252.48, 5.06], ['m7', 261.48, 11.75]])).map(t => t.s), ['F\u0001m7']);
check('a hole after "(" and before a number is one too',
  _lhcScChordToks(row([['D2(', 119.64, 14.31], ['4)', 137.76, 7.59]])).map(t => t.s), ['D2(\u00014)']);
check('the space between two chords is not (C#m then E7sus/B, 5.9pt apart)',
  _lhcScChordToks(row([['C', 355, 6.1], ['m', 365, 7.1], ['E7sus/B', 378, 31.1]])).map(t => t.s), ['C\u0001m', 'E7sus/B']);
check('a wide gap is never a hole',
  _lhcScChordToks(row([['F', 100, 5.06], ['m7', 115, 11.75]])).map(t => t.s), ['F', 'm7']);

const spell = (names, hint) => { const cs = names.map(n => ({ name: n.replace(/\?/g, '\u0001') })); _lhcScSpell(cs, hint); return cs.map(c => c.name); };
check('a root\'s hole takes the accidental that keeps the song in one key',
  spell(['A', 'E', 'F?m7', 'D', 'C?m', 'Bm7']), ['A', 'E', 'F#m7', 'D', 'C#m', 'Bm7']);
check('...and a flat in a flat key',
  spell(['Bb', 'F', 'Gm', 'E?', 'A?/C', 'Cm7']), ['Bb', 'F', 'Gm', 'Eb', 'Ab/C', 'Cm7']);
check('a hole before 4 is a sharp, before 5 in a minor seventh a flat',
  spell(['D2(?4)', 'Bm7(?5)/F', 'F?m']), ['D2(#4)', 'Bm7(b5)/F', 'F#m']);
check('a slash bass is spelt as the chord tone it is',
  spell(['F?m', 'D/F', 'A/C', 'E/G', 'E7/G', 'A2/C', 'Amaj7/C']), ['F#m', 'D/F#', 'A/C#', 'E/G#', 'E7/G#', 'A2/C#', 'Amaj7/C#']);
check('...and a bass that is the third of a minor chord, or a seventh, stays natural',
  spell(['F?m', 'C?m/E', 'F?m/E', 'C?m/B', 'E/D', 'Dm2/F', 'E7sus/B']), ['F#m', 'C#m/E', 'F#m/E', 'C#m/B', 'E/D', 'Dm2/F', 'E7sus/B']);
check('a file that writes its sharps is left alone: D/F there means D/F',
  spell(['A', 'F#m', 'D/F', 'E']), ['A', 'F#m', 'D/F', 'E']);
check('the key the model read settles which accidental a hole takes',
  spell(['C?', 'G?m', 'F'], 'Db'), ['Cb', 'Gbm', 'F']);

const syls = _lhcScSyllables(row([['1.', 300], ['Night\u2019s', 312], ['Can', 400], ['-', 425], ['dle', 440], ['-', 455], ['light', 465], ['glow-ing', 490], ['_', 540], ['(2.)', 550], ['shin', 570], ['-ing', 600]]));
check('a verse number is a label on the word after it, never a word; "-" and "-ing" join, "glow-ing" is two syllables',
  syls.map(s => [s.t, s.label ? s.label.n : 0, s.join]),
  [['Night\u2019s', 1, false], ['Can', 0, true], ['dle', 0, true], ['light', 0, false], ['glow', 0, true], ['ing', 0, false], ['shin', 2, true], ['ing', 0, false]]);

// Chord to syllable, centre to centre.
const ev = [
  { c: true, name: 'E', x: 100, w: 6, k: 0 },          // before any word: lead
  { s: { t: 'lamp', x: 120, w: 18.2, join: false }, x: 120, k: 0 },
  { c: true, name: 'A', x: 126, w: 6.6, k: 0 },        // centre 129.3 ~ lamp 129.1
  { c: true, name: 'E/G#', x: 150, w: 15, k: 0 },      // nobody under it: held
  { s: { t: 'on', x: 180, w: 9, join: false }, x: 180, k: 0 },
  { s: { t: 'Lant', x: 200, w: 18, join: true }, x: 200, k: 1 },
  { c: true, name: 'F#m', x: 203, w: 12, k: 1 },
];
const att = _lhcScAttach(ev);
check('a chord whose centre is over a syllable\'s is sung on it; one over nothing changes while the note before is held',
  [att.lead.map(c => c.name), att.syls.map(s => [s.t, s.on, s.after.map(c => c.name)])],
  [['E'], [['lamp', ['A'], ['E/G#']], ['on', [], []], ['Lant', ['F#m'], []]]]);

// Layout: on a syllable starts over it; held goes over the gap and the next
// word moves along; inside a word there is nowhere to move to.
const S = (t, on, after, join) => ({ t, on: on || [], after: (after || []).map(n => ({ name: n, k: 0 })), join: !!join });
const lay = ws => { const l = _lhcScLayout(_lhcScWords(ws)); return [l.chord, l.lyric]; };
check('a chord on a syllable starts over it',
  lay([S('the'), S('night', ['C#m7']), S('is', ['Esus'])]), ['    C#m7  Esus', 'the night is']);
check('a chord on a held note sits over the gap, and the next word moves along',
  lay([S('lamp', ['A'], ['E/G#']), S('on'), S('Lan', ['F#m'], [], true), S('tern')]), ['A    E/G#    F#m', 'lamp      on Lantern']);
check('a long chord on a short word moves the next word clear of it',
  lay([S('hold', ['E7sus/B']), S('the'), S('flame', ['Dmaj7'])]), ['E7sus/B     Dmaj7', 'hold    the flame']);
check('...but a chord that only reaches the space before the next word does not',
  lay([S('by', ['C#m']), S('the'), S('door', ['F#m'])]), ['C#m    F#m', 'by the door']);
check('two chords never touch',
  lay([S('up', ['D6'], [], true), S('on', ['C#m7'])]), ['D6 C#m7', 'upon']);
check('more than three chords after the last word go to a line of their own',
  (function() { const l = _lhcScLayout(_lhcScWords([S('me.', ['F#m'], ['D', 'E', 'A', 'E'])])); return [l.chord, l.tail.length]; })(), ['F#m', 4]);

// Lines where the sentences break, halved when too long.
const words = s => _lhcScWords(s.split(' ').map(w => S(w)));
const lines = s => _lhcScBreak(words(s)).map(l => l.map(w => w.text).join(' '));
check('a full stop ends a line; a comma once the line has some length',
  lines('O light of evening, how gentle, warm and kind. Come and gather'),
  ['O light of evening,', 'how gentle, warm and kind.', 'Come and gather']);
check('a line still too long is halved at the word nearest its middle',
  lines('There is a lamp upon the hill that shines for all who wait,'),
  ['There is a lamp upon the hill', 'that shines for all who wait,']);

// A verse of more than four lines is two slides, broken at a sentence end.
const eight = 'One two three four, five six seven eight, nine ten eleven twelve, ten nine eight seven. Six five four three, two one two one, one two three four, five six seven eight.';
const render = _lhcScRender({ syls: eight.split(' ').map(w => S(w)), lead: [] }, false);
check('a long verse is two slides of four lines, broken where a sentence ends', [render.indexOf(''), render.length], [4, 9]);
check('...and a verse of four lines is one', _lhcScRender({ syls: 'A b c, d e f. G h i, j k l.'.split(' ').map(w => S(w)), lead: [] }, false).indexOf(''), -1);

check('the words after a verse\'s last full stop are its pickup into the chorus',
  _lhcScPickupAt(['the', 'rose.', 'O'].map(w => S(w))), 2);
check('...but a long tail is not a pickup',
  _lhcScPickupAt(['the', 'rose.', 'and', 'then', 'we', 'sing', 'on'].map(w => S(w))), -1);

// ---------------------------------------------------------------------------
// 3. Not a score: a chord sheet keeps the exact grid read.
// ---------------------------------------------------------------------------
const salt = require(path.join(__dirname, 'fixtures', 'salt-and-light.pdfjs.json'));
check('a chord sheet with no sizes is not read as a score',
  lhcScoreRead([salt.items], {}).ok, false);
check('a chord sheet with sizes is not read as a score either: its words sit a line under their chords',
  lhcScoreRead([salt.items.map(a => ({ str: a[0], transform: [9, 0, 0, 9, a[1], a[2]], width: a[3], height: 9 }))], {}).ok, false);
check('nothing to read is not a score', lhcScoreRead([], {}).ok, false);

}

// ---------------------------------------------------------------------------
// 4. The slides close up the room a chart opens between words.
// ---------------------------------------------------------------------------
const slides = parseLyricsIntoSlides('[Verse 1]\nE     A    E/G#\nLamps are lit      on Lantern\nA spaced   line   with no chords over it\n\nD6(9)\nold      and      cold.');
check('a line under chords is closed up on the slide; spacing in a line with none over it stays',
  slides.map(s => s.lines), [['Lamps are lit on Lantern', 'A spaced   line   with no chords over it'], ['old and cold.']]);

// ---------------------------------------------------------------------------
// 6. A hymnal's engraving: the real text layer of a public-domain hymn
// (words 1864, tune 1876), as pdf.js 3.11.174 read the church's copy.
// ---------------------------------------------------------------------------
// It prints a chord's sharp RAISED, in a symbol font whose text is "m" ("F",
// then an "m" 5pt up and 2.4pt right of it); its refrain is a stack of two
// rows labelled "1-3." and "4." -- the verses each is sung after; and it
// writes "/G" for the chord before it over a G. Read as it first was: F and
// C where the page has F# and C#, the key C, the refrain as "Verse 5" and
// "Verse 6", a stray "13." and the /G gone.
if (api) {
  const hymn = require(path.join(__dirname, 'fixtures', 'hymn-score.pdfjs.json'));
  const pages = hymn.pages.map(items => items.map(a => ({ str: a[0], transform: [a[4], 0, 0, a[4], a[1], a[2]], width: a[3], height: a[4], fontName: a[5] })));
  const h = lhcScoreRead(pages, {});
  check('the hymn is read as a score', [h.ok, h.why], [true, '']);
  check('its key is D, now its sharps are read', [h.key, h.acc], [2, '#']);
  const HW = [
    '[Verse 1]',
    '           D         A7             Bm',
    'Thou didst leave Thy throne and Thy kingly',
    'F#              A         D         A',
    'crown when Thou camest to earth for me;',
    '       D           C#',
    'but in Bethlehem’s home was there',
    'F#m      Esus         A      Esus A',
    'found no room for Thy holy nativity:',
    '',
    '  D',
    'O come to my heart,',
    '     Asus7  /G       D/F#',
    'Lord Jesus, there is room',
    '      D/A   A   D',
    'in my heart for Thee.',
    '',
    '[Verse 2]',
    '         D      A7            Bm     F#',
    'Heaven’s arches rang when the angels sang,',
    '   A            D       A',
    'proclaiming Thy royal degree;',
    '       D     C#               F#m     Esus',
    'but in lowly birth Thou didst come to earth,',
    '       A       Esus A',
    'and in great humility:',
    '',
    '  D',
    'O come to my heart,',
    '     Asus7  /G       D/F#',
    'Lord Jesus, there is room',
    '      D/A   A   D',
    'in my heart for Thee.',
    '',
    '[Verse 3]',
    '     D         A7',
    'Thou camest, O Lord,',
    '         Bm     F#',
    'with the living Word that',
    '       A       D      A',
    'should set Thy people free;',
    '',
    '         D       C#',
    'but with mocking scorn,',
    '         F#m      Esus',
    'and with crown of thorn,',
    '     A            Esus A',
    'they bore Thee to Calvary:',
    '',
    '  D',
    'O come to my heart,',
    '     Asus7  /G       D/F#',
    'Lord Jesus, there is room',
    '      D/A   A   D',
    'in my heart for Thee.',
    '',
    '[Verse 4]',
    '         D             A7',
    'When the heavens shall ring,',
    '        Bm     F#',
    'and the angels sing,',
    '       A         D    A',
    'at Thy coming to victory,',
    '',
    '        D             C#',
    'let Thy voice call me home,',
    '        F#m           Esus',
    'saying, “Yet there is room,',
    '         A          Esus     A',
    'there is room at My side for thee.”',
    '',
    '   D',
    'My heart shall rejoice,',
    '     Asus7  /G',
    'Lord Jesus, when Thou',
    'D/F#       D/A A       D',
    'comest and callest for me!',
  ];
  check('the hymn\'s chart', h.lines, HW);
  const ht = h.lines.join('\n');
  check('four verses, the refrain inside each', h.lines.filter(l => /^\[/.test(l)), ['[Verse 1]', '[Verse 2]', '[Verse 3]', '[Verse 4]']);
  check('verses 1 to 3 end in their refrain, verse 4 in its own',
    [ht.split('O come to my heart').length - 1, ht.split('My heart shall rejoice').length - 1, ht.indexOf('My heart shall rejoice') > ht.indexOf('[Verse 4]')], [3, 1, true]);
  check('no verse number is left as words ("1-3." once came out "13.")', /\b1\s*-?\s*3\.|\b13\.|\b4\. /.test(ht), false);
  const chordsOf = h.lines.filter(l => l.trim() && !/^\[/.test(l) && isChordLineGlobal(l)).join(' ').split(/\s+/).filter(Boolean);
  check('the raised sharps are read: F#, C#, F#m, D/F# -- never F or C alone',
    [['F#', 'C#', 'F#m', 'D/F#'].every(c => chordsOf.includes(c)), chordsOf.includes('F'), chordsOf.includes('C')], [true, false, false]);
  check('"/G" is kept as the page prints it', chordsOf.filter(c => c === '/G').length, 4);
  check('every slide fits the wall: four lines at most',
    parseLyricsIntoSlides(h.lines.join('\n')).map(sl => sl.lines.length).filter(n => n > 4), []);

  // The rules on their own.
  const crow = (toks, hh) => ({ h: hh || 13.2, toks: toks.map(t => ({ s: t[0], x: t[1], w: t[2], acc: !!t[3] })) });
  check('a raised accidental goes onto the root before it, and the suffix after it joins on',
    api._lhcScChordToks(crow([['F', 66.9, 7.0], ['\u0001', 76.3, 3.7, 1], ['m', 80.0, 10.4]])).map(t => t.s), ['F\u0001m']);
  check('...and onto a bass',
    api._lhcScChordToks(crow([['D/F', 311.8, 20.9], ['\u0001', 335.5, 3.7, 1], ['D/A', 374.7, 20]])).map(t => t.s), ['D/F\u0001', 'D/A']);
  check('...but not onto a chord it is nowhere near',
    api._lhcScChordToks(crow([['D', 142.6, 9.3], ['\u0001', 170, 3.7, 1]])).map(t => t.s), ['D']);
  const sp = (names, hint) => { const cs = names.map(n => ({ name: n })); api._lhcScSpell(cs, hint); return cs.map(c => c.name); };
  check('a bass with an accidental printed on it is the chord tone it is, never a flat by the number rule',
    sp(['D', 'A7', 'Bm', 'F\u0001', 'D/F\u0001', 'C\u0001']), ['D', 'A7', 'Bm', 'F#', 'D/F#', 'C#']);
  check('"/G" is a chord token; "/" alone or "/H" are not',
    ['/G', '/F#', '/', '/H', 'G/'].map(api._lhcScIsChord), [true, true, false, false, false]);
  check('"1-3." is verses 1 to 3, "1,2." verses 1 and 2, "4." verse 4',
    [api._lhcScLabel('1', '-3', false).list, api._lhcScLabel('1', ',2', false).list, api._lhcScLabel('4', '', false).list], [[1, 2, 3], [1, 2], [4]]);
}

// Slide breaks at a hymn's clauses, and at a comma only when nothing better comes.
if (api) {
  const S2 = t => ({ t, on: [], after: [], join: false });
  const slidesOf = text => { const out = api._lhcScRender({ syls: text.split(' ').map(S2), lead: [] }, false); return out.join('|'); };
  check('a hymn\'s lines end at ; and : -- the slide breaks there',
    slidesOf('Thou camest, O Lord, with the living Word that should set Thy people free; but with mocking scorn, and with crown of thorn, they bore Thee to Calvary:'),
    'Thou camest, O Lord,|with the living Word that|should set Thy people free;||but with mocking scorn,|and with crown of thorn,|they bore Thee to Calvary:');
  check('six lines with only commas are two slides, not one of six',
    slidesOf('When the heavens shall ring, and the angels sing, at Thy coming to victory, let Thy voice call me home, saying, Yet there is room, there is room at My side for thee.').split('||').length, 2);
}

// "/G" moves with the key, in the song library's transposer and the Songbook's.
if (xp) {
  check('transposeLine moves a bass alone with the rest',
    xp.transposeLine('D           Asus7       /G D/F#', 2), 'E           Bsus7       /A E/G#');
  check('the Songbook\'s transposer does too, up and down',
    [xp.sbTransposeToken('/G', 2), xp.sbTransposeToken('/G', -2), xp.sbTransposeToken('(/G)', 1), xp.sbTransposeToken('/', 2)], ['/A', '/F', '(/G#)', '/']);
}

// ---------------------------------------------------------------------------
// 5. Wired in where PDFs are read.
// ---------------------------------------------------------------------------
const body = name => { const i = SRC.indexOf('function ' + name + '('); return i < 0 ? '' : SRC.slice(i, SRC.indexOf(NL + '}', i)); };
check('the scanner tries a PDF as a score first', /window\.lhcScoreRead\(items, \{\}\)/.test(body('_asReadPdf')), true);
check('...keeping the page items, to read again with the key the model read',
  /m\.sheet\.score && m\.items && info\.key/.test(body('_asExactRead')) && /lhcScoreRead\(m\.items, \{ key: info\.key \}\)/.test(body('_asExactRead')), true);
check('the banner says when the file was read as a score', /__exactScore = !!out\.body\.__exactLyrics && _asExactIsScore\(\)/.test(SRC), true);
check('the Lyrics editor\'s Parse reads a score the same way', /window\.lhcScoreRead\(items, \{ key: key \}\)/.test(body('_lyrPdfLines')), true);

finish();
