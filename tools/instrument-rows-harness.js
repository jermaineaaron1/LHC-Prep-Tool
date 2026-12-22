'use strict';
// Regression harness: instrument chord rows -- each player's own row of
// chords over a line of the words (2026-12-22).
//
// WHY THIS EXISTS
// The operator: "what if the guitar chords, piano chords and bass notes are
// all different, how we all write our own chords? and what if one instrument
// has more chords or notes in a beat more than the other instrument?" Asked,
// they chose rows on the song sheet. A row is kept with the song's chord
// cards, one an instrument a line; each device shows the rows it chooses,
// and a guitar's capo turns the chords into the shapes to play.
//
// So this checks, by running the shipped code:
//   1. the stored rows: what is kept, and that a book of rows alone is kept;
//   2. the lines a row goes over, named so a row stays on its words;
//   3. what a line shows: the rows chosen, in order, a capo's shapes, the bass
//      of a line's chords;
//   4. the song view: the device's choice, the room made over a line (a
//      border that adds to the line, never a new line among the words), the
//      save -- only the lines changed, in the words' key, other instruments
//      and other devices left alone;
//   5. the wiring.
//
// USAGE
//   node tools/instrument-rows-harness.js [path/to/file.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };
function sliceFrom(startRe) {
  const i = LINES.findIndex(l => startRe.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fnSrc = (name, indent) => sliceFrom(new RegExp('^' + (indent == null ? '  ' : indent) + 'function ' + name + '\\s*\\('));
const fnOrStub = (name, indent) => fnSrc(name, indent) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: there are no instrument rows');
  check('ABSENT: the rows', /function rowsFor\(rows, ln, show, capo\)/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

// The engine, run as the page runs it.
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const G = { window: {}, Math, Float32Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt };
vm.createContext(G);
vm.runInContext(PRE, G);
try { vm.runInContext(ENGINE, G); } catch (e) { console.log('  the engine did not run: ' + e.message); }
const C = G.window.lhcChords || {};

// A song: a verse whose first words come twice, a chorus, a line of chords alone.
const WORDS = ['[Verse 1]', 'A       D       A', 'Amazing grace how sweet the sound', 'Amazing grace how sweet the sound',
  'E          A/C#', 'That saved a wretch like me', '[Chorus]', 'D   A', 'My chains are gone', 'A  D  E'];
const ROWS = T(() => C.rowsOf(WORDS));

section('1. the stored rows');
{
  const b = T(() => C.book({ rows: [
    { inst: 'bass', at: 'x', text: 'A   C#\t D  ', by: 'Ada' }, { inst: 'bass', at: 'x', text: 'B' }, { inst: 'drums', at: 'x', text: 'A' },
    { inst: 'keys', at: 'y', text: '   ' }, { inst: 'keys', at: '', text: 'A' }, null, 'x', { inst: 'guitar', at: 'z', text: 'G\nC' }
  ] }).rows);
  check('a row kept: its instrument offered, its line, chords in it; a tab four spaces, the end trimmed, a line break a space', T(() => b.map(r => [r.inst, r.at, r.text, r.by])), [['bass', 'x', 'A   C#     D', 'Ada'], ['guitar', 'z', 'G C', '']]);
  check('...one an instrument a line: the first', T(() => b.filter(r => r.at === 'x').length), 1);
  check('a card put in over the book as stored keeps the rows', T(() => C.put({ rows: [{ inst: 'bass', at: 'x', text: 'A' }] }, 'cards', { id: 'c1', chord: 'A', notes: [57] }).rows.length), 1);
  check('...and a card taken out too', T(() => C.drop({ rows: [{ inst: 'bass', at: 'x', text: 'A' }], cards: [{ id: 'c1', chord: 'A' }] }, 'cards', 'c1').rows.length), 1);
  check('a book of rows alone is not empty: a save keeps it', [T(() => C.bookEmpty(C.book({ rows: [{ inst: 'bass', at: 'x', text: 'A' }] }))), T(() => C.bookEmpty(C.book({})))], [false, true]);
  check('the instruments, and what they are called', [T(() => C.INSTS), T(() => C.INST_WORDS.bass)], [['keys', 'guitar', 'bass'], 'Bass']);
}

section('2. the lines a row goes over');
{
  const L = T(() => C.wordLines(ROWS)) || [];
  check('every line of words, and a line of chords alone', T(() => L.map(l => l.line)), [
    'verse 1#1|amazinggracehowsweetthesound#1', 'verse 1#1|amazinggracehowsweetthesound#2', 'verse 1#1|thatsavedawretchlikeme#1',
    'chorus#1|mychainsaregone#1', 'chorus#1|~1']);
  check('...each with its row and the chord line over it (none: -1)', T(() => L.map(l => [l.row, l.chordRow])), [[2, 1], [3, -1], [5, 4], [8, 7], [9, 9]]);
  check('...the chords over it, and its words', T(() => [L[0].chords, L[1].chords, L[2].words]), ['A       D       A', '', 'That saved a wretch like me']);
  check('a section sung again starts its count again', T(() => C.wordLines(C.rowsOf(['[Chorus]', 'Go', '[Verse]', 'x', '[Chorus]', 'Go'])).map(l => l.line)), ['chorus#1|go#1', 'verse#1|x#1', 'chorus#2|go#1']);
  check('a line\'s name holds when a line is added before it in another section', T(() => C.wordLines(C.rowsOf(['[Intro]', 'New words', '[Verse 1]', 'A', 'Amazing grace'])).filter(l => l.section === 'verse 1')[0].line), 'verse 1#1|amazinggrace#1');
}

section('3. what a line shows');
{
  const L = T(() => C.wordLines(ROWS)) || [];
  const rows = T(() => C.normRows([
    { inst: 'bass', at: L[0].line, text: 'A   C#  D' }, { inst: 'keys', at: L[0].line, text: 'A Asus A' }, { inst: 'guitar', at: L[2].line, text: 'E   A' }
  ]));
  check('the rows chosen, keys then guitar then bass', T(() => C.rowsFor(rows, L[0], ['bass', 'keys'], 0).map(r => r.inst)), ['keys', 'bass']);
  check('...only those chosen', T(() => C.rowsFor(rows, L[0], ['guitar'], 0).length), 0);
  check('a guitar with a capo: the shapes of the song\'s chords where no guitar row is written', T(() => C.rowsFor(rows, L[0], ['guitar'], 2).map(r => [r.text, r.capo, r.auto])), [['A       D       A', 2, true]]);
  check('...of its own row where one is', T(() => C.rowsFor(rows, L[2], ['guitar'], 2).map(r => [r.text, r.auto])), [['E   A', false]]);
  check('...nothing over a line with no chords at all', T(() => C.rowsFor(rows, L[1], ['guitar'], 3).length), 0);
  check('the bass of a line\'s chords: the slash bass, else the root, never touching', T(() => C.bassOf('A    F#m/C#   D  |  E/G#  x2')), 'A    C#       D     G#');
  check('...what is not a chord left out (N.C., a bar line)', T(() => C.bassOf('Am7/G  C   N.C. |')), 'G      C');
  check('...and chords close together', T(() => C.bassOf('F#m7 Bb')), 'F#   Bb');
}

// ---- the song view, run with what it reads stood in ----
const FNS = ['_sbmIrPrefs', '_sbmIrPut', '_sbmIrH', '_sbmIrPlanOf', '_sbmIrRoom', 'sbmIrSave', 'sbmIrFill', '_sbmIrDirty', '_sbmIrChipHtml', '_sbmIrPickHtml'];
const VARS = [(SRC.match(/  var _SBM_IR_KEY = [^\n]*/) || ['var _SBM_IR_KEY = "", _sbmIrMem = null;'])[0], (SRC.match(/  var _SBM_IR_ICON = [^\n]*/) || ['var _SBM_IR_ICON = {};'])[0], 'var _sbmIrEd = null;'];
function env() {
  const store = {};
  const e = {
    window: {}, Math, JSON, String, Number, Object, Array, isFinite, parseInt, Date, Promise, RegExp, console,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    stored: { rows: [] }, toasts: [], renders: 0, closed: 0, opened: 0,
  };
  e.window.lhcChords = C;
  vm.createContext(e);
  vm.runInContext(`
    var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    function _shift(n, k) { var m = /^([A-G])(#|b)?/.exec(n); if (!m) return n; var pc = NAMES.indexOf(m[1]) + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); return NAMES[((pc + k) % 12 + 12) % 12] + n.slice(m[0].length); }
    // a chord line moved as the page moves one: each chord and its bass, the columns kept where they fit
    function sbTransposeChordLine(t, k) { return String(t).replace(/\\S+/g, function(w) { return w.split('/').map(function(p) { return _shift(p, k); }).join('/'); }); }
    function _ccL() { return window.lhcChords; }
    function _ccBook() { return _ccL().book(stored); }
    function _ccMe() { return 'Ada'; }
    function _ccOrd(n) { return n + 'th'; }
    function _ccSteps() { return 2; }
    function _ccRows() { return _ccL().rowsOf(SONG); }
    function _sbBaseSongId() { return 'lib1'; }
    function _sbmCardSong() { return { id: 's1' }; }
    function _sbmSong() { return { id: 's1', title: 'Amazing Grace' }; }
    function _sbSungKey() { return 'B'; }
    function _sbmRender() { renders++; }
    function _sbmCloseSheet() { closed++; }
    function sbmInstRows() { opened++; }
    function showToast(m) { toasts.push(m); }
    function _ccWrite(base, change, kept) { var b = change(stored); stored = JSON.parse(JSON.stringify(b)); return kept(_ccL().book(stored)) ? Promise.resolve(stored) : Promise.reject(new Error('not kept')); }
    var _blocks = [];
    function _sbmXpBlocks() { return _blocks; }
    var document = { querySelector: function() { return null; } };
  ` + VARS.join('\n') + '\n' + FNS.map(n => fnOrStub(n)).join('\n'), e);
  return e;
}
const R = (e, code) => T(() => vm.runInContext(code, e));

section('4. the song view');
{
  const e = env();
  e.SONG = WORDS;
  check('nothing chosen on a device: no rows, no capo', R(e, 'JSON.stringify(_sbmIrPrefs())'), '{"show":[],"capo":0}');
  R(e, `localStorage.setItem(_SBM_IR_KEY, JSON.stringify({ show: ['bass', 'drums', 'bass', 'keys'], capo: 12 }))`);
  check('what a device keeps: instruments offered once each, a capo up to the 9th fret', R(e, 'JSON.stringify(_sbmIrPrefs())'), '{"show":["bass","keys"],"capo":0}');
  // the lines as the card has them: section, chord, words...
  const mk = (cls) => `{ classList: { contains: function(c) { return c === '${cls}'; } }, style: {} }`;
  R(e, `_blocks = [${['wo-lyrics-section-header', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-lyric-line', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-section-header', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-chord-line'].map(mk).join(',')}];
    var LY = { classList: { contains: function() { return false; } }, closest: function() { return { card: 1 }; } };`);
  const L = T(() => C.wordLines(ROWS)) || [];
  R(e, `stored = { rows: [{ inst: 'bass', at: '${L[0].line}', text: 'A   C#  D' }, { inst: 'keys', at: '${L[1].line}', text: 'D' }, { inst: 'keys', at: '${L[0].line}', text: 'A Asus' }] };`);
  R(e, '_sbmIrRoom(LY)');
  check('room over a line for each of its rows: on its chord line, else on its words', R(e, '_blocks.map(function(b) { return b.style.borderTop || ""; })'), ['', '36px solid transparent', '', '18px solid transparent', '', '', '', '', '', '']);
  check('...the border adding to the line, not eating it (a chord line has a fixed height)', R(e, '[_blocks[1].style.boxSizing, _blocks[3].style.boxSizing, _blocks[4].style.boxSizing || ""]'), ['content-box', 'content-box', '']);
  check('...a line of words with rows and no chords keeps its room for a break', R(e, '[_blocks[3].__sbmIrRoom, _blocks[1].__sbmIrRoom]'), [18, 0]);
  check('...each row in the key sung (two steps up)', R(e, 'LY.__sbmIr[0].rows.map(function(r) { return r.inst + ":" + r.shown; })'), ['keys:B Bsus', 'bass:B   D#  E']);
  R(e, `localStorage.setItem(_SBM_IR_KEY, JSON.stringify({ show: [], capo: 0 })); _sbmIrMem = null; _sbmIrRoom(LY);`);
  check('nothing chosen: every room taken off again', R(e, '_blocks.filter(function(b) { return b.style.borderTop; }).length'), 0);
  R(e, `localStorage.setItem(_SBM_IR_KEY, JSON.stringify({ show: ['guitar'], capo: 2 })); _sbmIrMem = null; _sbmIrRoom(LY);`);
  check('a capo of 2 sung two steps up: the shapes are the song\'s own chords', R(e, 'LY.__sbmIr.map(function(P) { return P.rows[0].shown; })'), ['A       D       A', 'E          A/C#', 'D   A', 'A  D  E']);
  check('Lyrics Only: no rows', R(e, '_sbmIrPlanOf({ classList: { contains: function(c) { return c === "sbm-lyrics--nochords"; } }, closest: function() { return {}; } })'), null);
  // writing a row
  R(e, `_sbmIrEd = { inst: 'bass', base: 'lib1', steps: 2, lines: [
      { line: '${L[0].line}', chords: 'B       E       B', init: 'B   D#  E', val: 'B   D#  E  F#' },
      { line: '${L[2].line}', chords: 'F#         B/D#', init: '', val: '' },
      { line: '${L[3].line}', chords: 'E   B', init: 'E', val: '' } ] };
    stored = { rows: [{ inst: 'bass', at: '${L[0].line}', text: 'A   C#  D' }, { inst: 'bass', at: '${L[3].line}', text: 'D' }, { inst: 'keys', at: '${L[0].line}', text: 'A Asus' }, { inst: 'bass', at: 'other-device', text: 'G' }] };`);
  check('a row typed: not saved yet', R(e, '_sbmIrDirty()'), true);
  R(e, 'sbmIrFill(1)');
  check('the bass of the line\'s chords, to change', R(e, '_sbmIrEd.lines[1].val'), 'F#         D#');
  R(e, '__done = null; sbmIrSave().then(function(v) { __done = v; });');
  return Promise.resolve().then(() => new Promise(r => setImmediate(r))).then(() => {
    check('saved: the lines changed, in the words\' own key (two steps down)', R(e, 'stored.rows.filter(function(r) { return r.inst === "bass"; }).map(function(r) { return (r.at.split("|")[1] || r.at) + "=" + r.text; })'),
      ['other-device=G', 'amazinggracehowsweetthesound#1=A   C#  D  E', 'thatsavedawretchlikeme#1=E         C#']);
    check('...a line emptied loses its row; the keys row and another device\'s row are left as they were', R(e, '[stored.rows.some(function(r) { return r.at === "' + L[3].line + '"; }), stored.rows.filter(function(r) { return r.inst === "keys"; }).length]'), [false, 1]);
    check('...who wrote it', R(e, 'stored.rows.filter(function(r) { return r.at === "' + L[2].line + '"; })[0].by'), 'Ada');
    check('...the row then shows on this device, the sheet closes, the song drawn again', R(e, '[_sbmIrPrefs().show.indexOf("bass") > -1, closed, renders > 0, __done]'), [true, 1, true, true]);
    check('...nothing left unsaved', R(e, '_sbmIrDirty()'), false);
    const chip = R(e, '_sbmIrChipHtml()') || '';
    check('the controls card says what shows', [/sbv-ir__n--guitar">Guitar · capo 2/.test(chip), /sbv-ir__n--bass">Bass/.test(chip)], [true, true]);
    const pick = R(e, '_sbmIrPickHtml({ id: "s1" })') || '';
    check('the choice: each instrument, how many lines are written, the capo, a way to write one', [/WO\.sbmIrToggle\('bass'\)/.test(pick), /3 lines written/.test(pick), /<option value="2" selected>Fret 2<\/option>/.test(pick), /WO\.sbmInstRowEdit\('keys'\)/.test(pick)], [true, true, true, true]);
    wiring();
  });
}

function wiring() {
  section('5. the wiring');
  const fit = fnSrc('_sbmFitChordPairs') || '';
  check('room made before the lines are fitted, the rows placed after', /lys\.forEach\(_sbmIrRoom\);\s*lys\.forEach\(_sbmFitChordPairsIn\);\s*lys\.forEach\(_sbmIrPlace\);/.test(fit), true);
  check('a line of words with rows and no chords, broken in two, keeps room over its second half', /\(offs\.length && lyr\.__sbmIrRoom\) \? lyr\.__sbmIrRoom : 0\);/.test(fnSrc('_sbvWrap') || ''), true);
  check('the card\'s watcher leaves the rows\' layer alone', /t\.closest\('canvas\.sbm-marks'\) \|\| t\.closest\('\.sbm-ir'\)/.test(SRC), true);
  check('another device\'s rows are drawn', /_ccDecorate\(\);\s*_sbmMarksQueue\(\);/.test(fnSrc('_ccAdopt') || ''), true);
  const place = fnSrc('_sbmIrPlace') || '';
  check('the rows on a layer of the card, never among the words', [/card\.appendChild\(layer\)/.test(place), /ly\.appendChild|ly\.insertBefore/.test(place)], [true, false]);
  check('...redrawn only when it changes', /if \(layer\.__html !== html\) \{ layer\.innerHTML = html; layer\.__html = html; \}/.test(place), true);
  check('...a chord over the spaces before a broken line\'s next row goes with that row\'s word', /if \(col < brk\[k\] && !\/\\S\/\.test\(text\.slice\(col, brk\[k\]\)\)\) \{ at = brk\[k\]; break; \}/.test(place), true);
  check('the layer takes no taps (the words keep their double-tap and hold)', /\.sbm-ir \{[^}]*pointer-events: none;/.test(SRC), true);
  check('the controls card offers it with the chords shown, not in Choir', /\(on && vk !== 'choir' \? _sbmIrChipHtml\(\) : ''\)/.test(fnSrc('_sbvControlsHtml') || ''), true);
  check('More offers it', /'Instrument rows — your own chords for keys, guitar or bass', 'WO\.sbmInstRows\(\)'/.test(SRC), true);
  check('the page can reach it', /sbmInstRows: sbmInstRows, sbmIrToggle: sbmIrToggle, sbmIrCapo: sbmIrCapo, sbmInstRowEdit: sbmInstRowEdit/.test(SRC), true);
  const edit = fnSrc('sbmInstRowEdit') || '';
  check('the editor: unsaved chords asked about on close; wide on a desk', [/_sbmAskUnsaved\(\{ title: 'Save this row\?'/.test(edit), /bd\.classList\.add\('cc-sheet', 'cc-wide'\)/.test(edit)], [true, true]);
  check('...set in one fixed-width face, so a chord typed over a word is over it', /\.ir-ed__sc \{[^}]*font: 15px\/1\.5 'Roboto Mono'/.test(SRC), true);
  const eng = ENGINE.slice(ENGINE.indexOf('// ---- instrument chord rows'));
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(eng.slice(0, eng.indexOf('// ---- a written-out passage')) + FNS.map(n => fnSrc(n) || '').join('') + place), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
