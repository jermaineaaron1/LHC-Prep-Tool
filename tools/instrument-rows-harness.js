'use strict';
// Regression harness: instrument parts -- each player's own chords for a
// line of the words, one part at a time (2026-12-22).
//
// WHY THIS EXISTS
// The operator: "what if the guitar chords, piano chords and bass notes are
// all different, how we all write our own chords?" They chose chords on the
// song sheet (#665, rows stacked over the song's chords). The same day:
// "adding so much instrument chords would confuse other instrumentalist ...
// allow for a separate view. The vocalist can look at the lyrics only if
// they choose. And if either a vocalist or instrumentalist removes a part
// (lyric or chord) then it will be reflected in the other views as well.
// Eg. vocalist remove verse 2 of a song or repeats a line, then the
// instrumentalists should be able to get it too." And: "show the instrument
// rows in print and Word too".
//
// So a device shows ONE part -- the song's chords, or the keys', the
// guitar's or the bass's in their place -- the words everyone's, and print
// and Word set out the part chosen. This checks, by running the shipped code:
//   1. the stored rows: what is kept, and that a book of rows alone is kept;
//   2. the lines a row goes over, named so a row stays on its words;
//   3. which row a line takes: its own, the same words in the same section
//      (a line repeated, a section sung again), the same words anywhere; a
//      verse taken out takes its rows with it; a part's lines;
//   4. the song view: the part chosen, the song's chords hidden where the
//      part has its own, room over words that had none, the save;
//   5. print and Word: the part's chords in place of the song's, every line
//      of the song keeping its own anchor for the drawings;
//   6. the wiring.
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
  section('negative control: there are no instrument parts');
  check('ABSENT: a part\'s lines', /function partLines\(rows, book, part, capo\)/.test(SRC), false);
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
// (Words of a public-domain hymn, and invented ones.)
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
  check('the instruments, the parts, and what they are called', [T(() => C.INSTS), T(() => C.PARTS), T(() => C.INST_WORDS.bass)], [['keys', 'guitar', 'bass'], ['song', 'keys', 'guitar', 'bass'], 'Bass']);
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

section('3. which row a line takes; a part\'s lines');
{
  const L = T(() => C.wordLines(ROWS)) || [];
  const book = T(() => C.normRows([
    { inst: 'keys', at: 'verse 1#1|amazinggracehowsweetthesound#1', text: 'Amaj7   D' },
    { inst: 'keys', at: 'chorus#1|mychainsaregone#1', text: 'Dsus2 A' },
    { inst: 'keys', at: 'chorus#1|~1', text: 'A Asus4 D E' },
    { inst: 'bass', at: 'verse 1#1|thatsavedawretchlikeme#1', text: 'E          C#' }
  ]));
  const at = (lines, i) => T(() => C.wordLines(C.rowsOf(lines))[i]);
  check('its own row', T(() => C.rowFor(book, L[0], 'keys')), { text: 'Amaj7   D', from: 'line', at: 'verse 1#1|amazinggracehowsweetthesound#1' });
  check('a line repeated in its section takes the row of the same words there', T(() => C.rowFor(book, L[1], 'keys').text + ' / ' + C.rowFor(book, L[1], 'keys').from), 'Amaj7   D / section');
  check('...another instrument\'s row is not taken', T(() => C.rowFor(book, L[1], 'guitar')), null);
  const again = ['[Verse 1]', 'A       D       A', 'Amazing grace how sweet the sound', '[Chorus]', 'D   A', 'My chains are gone', 'A  D  E',
    '[Verse 2]', 'Twas grace that taught', '[Chorus]', 'D   A', 'My chains are gone', 'My chains are gone', 'A  D  E'];
  const AL = T(() => C.wordLines(C.rowsOf(again))) || [];
  const chorus2 = AL.filter(l => l.section === 'chorus' && l.run === 2);
  check('the chorus sung again takes the chorus\'s rows: its words, and its line of chords alone', T(() => chorus2.map(l => { const r = C.rowFor(book, l, 'keys'); return r ? r.text + ':' + r.from : null; })), ['Dsus2 A:section', 'Dsus2 A:section', 'A Asus4 D E:section']);
  check('the same words in another section take the row written for them', T(() => { const l = at(['[Bridge]', 'My chains are gone'], 0); const r = C.rowFor(book, l, 'keys'); return r.text + ':' + r.from; }), 'Dsus2 A:song');
  check('...a line of chords alone in another section takes nothing (its place is not its words)', T(() => C.rowFor(book, at(['[Bridge]', 'A  D  E'], 0), 'keys')), null);
  check('a verse taken out: its rows show nowhere', T(() => C.wordLines(C.rowsOf(['[Chorus]', 'D   A', 'My chains are gone'])).some(l => { const r = C.rowFor(book, l, 'bass'); return !!r; })), false);
  check('a line\'s words changed: its row is not taken', T(() => C.rowFor(book, at(['[Verse 1]', 'Amazing grace, so sweet the sound'], 0), 'keys')), null);
  check('the keys part: only the lines with keys chords', T(() => C.partLines(ROWS, book, 'keys', 0).map(p => [p.row, p.chordRow, p.text, p.auto])), [[2, 1, 'Amaj7   D', false], [3, -1, 'Amaj7   D', false], [8, 7, 'Dsus2 A', false], [9, 9, 'A Asus4 D E', false]]);
  check('the song part: nothing of its own', T(() => C.partLines(ROWS, book, 'song', 0)), []);
  check('the bass part: its row where written, else the bass of the song\'s chords (worked out)', T(() => C.partLines(ROWS, book, 'bass', 0).map(p => [p.row, p.text, p.auto])), [[2, 'A       D       A', true], [5, 'E          C#', false], [8, 'D   A', true], [9, 'A  D  E', true]]);
  check('the guitar with no capo: its rows only', T(() => C.partLines(ROWS, book, 'guitar', 0)), []);
  check('...with a capo: the shapes of the song\'s chords where none is written, the capo noted', T(() => C.partLines(ROWS, book, 'guitar', 2).map(p => [p.text, p.capo, p.auto])), [['A       D       A', 2, true], ['E          A/C#', 2, true], ['D   A', 2, true], ['A  D  E', 2, true]]);
  check('the bass of a line\'s chords: the slash bass, else the root, never touching', T(() => C.bassOf('A    F#m/C#   D  |  E/G#  x2')), 'A    C#       D     G#');
  check('...a bass note alone is that note', T(() => C.bassOf('D           Asus7       /G D/F#')), 'D           A           G  F#');
  check('...what is not a chord left out (N.C., a bar line)', T(() => C.bassOf('Am7/G  C   N.C. |')), 'G      C');
  check('...and chords close together', T(() => C.bassOf('F#m7 Bb')), 'F#   Bb');
}

// ---- the song view, print and Word, run with what they read stood in ----
const FNS = ['_sbmIrPrefs', '_sbmIrPut', '_sbmIrH', '_sbmIrPlanOf', '_sbmIrRoom', 'sbmIrSave', 'sbmIrFill', '_sbmIrDirty', '_sbmIrChipHtml', '_sbmIrPickHtml', '_sbmIrPartName', '_sbPartInto', '_sbPrintViewOf', '_sbPrintPart', '_sbPrintPartHtml'];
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
    // a chord line moved: each chord and its bass, the spaces between kept (a stand-in)
    function sbTransposeChordLine(t, k) { return String(t).replace(/\\S+/g, function(w) { return w.split('/').map(function(p) { return _shift(p, k); }).join('/'); }); }
    function _ccL() { return window.lhcChords; }
    function _ccBook() { return _ccL().book(stored); }
    function _ccMe() { return 'Ada'; }
    function _sbvScaleNow() { return 1; }   // the songbook's own size (full screen may be larger)
    function _ccOrd(n) { return n + 'th'; }
    function _ccSteps() { return 2; }
    function _ccRows() { return _ccL().rowsOf(SONG); }
    function _sbmLinesOf() { return SONG; }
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
    // a block of the words, as much of an element as these read and write
    function El(cls, text) { this.className = cls || ''; this.textContent = text || ''; this.attrs = {}; this.style = {}; this.children = []; var self = this;
      this.classList = { contains: function(c) { return (' ' + self.className + ' ').indexOf(' ' + c + ' ') > -1; },
        toggle: function(c, on) { var has = this.contains(c); if (on && !has) self.className += ' ' + c; if (!on && has) self.className = (' ' + self.className + ' ').replace(' ' + c + ' ', ' ').trim(); } }; }
    El.prototype.setAttribute = function(k, v) { this.attrs[k] = String(v); };
    El.prototype.getAttribute = function(k) { return k in this.attrs ? this.attrs[k] : null; };
    El.prototype.insertBefore = function(n, at) { var i = this.children.indexOf(at); this.children.splice(i < 0 ? this.children.length : i, 0, n); };
    var document = { querySelector: function() { return null; }, getElementById: function() { return null; }, createElement: function() { return new El(); } };
  ` + VARS.join('\n') + '\n' + FNS.map(n => fnOrStub(n)).join('\n'), e);
  return e;
}
const R = (e, code) => T(() => vm.runInContext(code, e));

section('4. the song view');
{
  const e = env();
  e.SONG = WORDS;
  check('nothing chosen on a device: the song\'s chords, no capo', R(e, 'JSON.stringify(_sbmIrPrefs())'), '{"part":"song","capo":0}');
  R(e, `localStorage.setItem(_SBM_IR_KEY, JSON.stringify({ show: ['drums', 'bass', 'keys'], capo: 12 })); _sbmIrMem = null;`);
  check('a device that chose rows before (#665): the first of them, keys then guitar then bass; a capo up to the 9th fret', R(e, 'JSON.stringify(_sbmIrPrefs())'), '{"part":"keys","capo":0}');
  R(e, `localStorage.setItem(_SBM_IR_KEY, JSON.stringify({ part: 'drums', capo: 3 })); _sbmIrMem = null;`);
  check('...a part not offered is the song\'s chords', R(e, 'JSON.stringify(_sbmIrPrefs())'), '{"part":"song","capo":3}');
  // the lines as the card has them: section, chord, words...
  const kinds = ['wo-lyrics-section-header', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-lyric-line', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-section-header', 'wo-lyrics-chord-line', 'wo-lyrics-lyric-line', 'wo-lyrics-chord-line'];
  R(e, `_blocks = [${kinds.map(k => 'new El("' + k + '")').join(',')}];
    var LY = { classList: { contains: function() { return false; } }, closest: function() { return { card: 1 }; } };`);
  const L = T(() => C.wordLines(ROWS)) || [];
  R(e, `stored = { rows: [{ inst: 'keys', at: '${L[0].line}', text: 'A Asus' }, { inst: 'bass', at: '${L[2].line}', text: 'E   C#' }] };
    _sbmIrPut({ part: 'keys', capo: 0 }); _sbmIrRoom(LY);`);
  check('the keys part: the song\'s chords hidden over the line it has its own for', R(e, '_blocks.map(function(b, i) { return b.classList.contains("sbm-ir-hide") ? i : -1; }).filter(function(i) { return i > -1; })'), [1]);
  check('...room over the repeated line, which had no chords and takes the keys\' (a border, adding to the line)', R(e, '[_blocks[3].style.borderTop, _blocks[3].style.boxSizing, _blocks[3].__sbmIrRoom, _blocks[1].style.borderTop || ""]'), ['18px solid transparent', 'content-box', 18, '']);
  check('...each line in the key sung (two steps up), over its chord line or its words', R(e, 'LY.__sbmIr.map(function(P) { return P.inst + ":" + P.shown + ":" + (P.host === P.cl ? "chords" : "words"); })'), ['keys:B Bsus:chords', 'keys:B Bsus:words']);
  R(e, `_sbmIrPut({ part: 'bass', capo: 0 }); _sbmIrRoom(LY);`);
  check('the bass part: every chord line covered, by its own row or the bass of the chords', R(e, '_blocks.map(function(b, i) { return b.classList.contains("sbm-ir-hide") ? i : -1; }).filter(function(i) { return i > -1; })'), [1, 4, 7, 9]);
  check('...the room over the repeated line taken off again', R(e, '[_blocks[3].style.borderTop, _blocks[3].__sbmIrRoom]'), ['', 0]);
  check('...worked out where none is written', R(e, 'LY.__sbmIr.map(function(P) { return P.auto; })'), [true, false, true, true]);
  R(e, `_sbmIrPut({ part: 'song', capo: 0 }); _sbmIrRoom(LY);`);
  check('the song\'s chords: nothing hidden, no room', R(e, '[_blocks.filter(function(b) { return b.classList.contains("sbm-ir-hide") || b.style.borderTop; }).length, LY.__sbmIr]'), [0, null]);
  R(e, `_sbmIrPut({ part: 'guitar', capo: 2 }); _sbmIrRoom(LY);`);
  check('a capo of 2 sung two steps up: the shapes are the song\'s own chords', R(e, 'LY.__sbmIr.map(function(P) { return P.shown; })'), ['A       D       A', 'E          A/C#', 'D   A', 'A  D  E']);
  check('Lyrics Only: no part', R(e, '_sbmIrPlanOf({ classList: { contains: function(c) { return c === "sbm-lyrics--nochords"; } }, closest: function() { return {}; } })'), null);
  const chip = R(e, '_sbmIrChipHtml()') || '';
  check('the controls card: Song, Keys, Guitar (capo noted), Bass, the one shown pressed, and a pen to write', [/sbv-ir__p--song[^"]*" aria-pressed="false"/.test(chip), /sbv-ir__p--guitar is-on" aria-pressed="true"/.test(chip), /Guitar · capo 2/.test(chip), /WO\.sbmIrPart\('bass'\)/.test(chip), /WO\.sbmInstRows\(\)/.test(chip)], [true, true, true, true, true]);
  // writing a part
  R(e, `_sbmIrPut({ part: 'song', capo: 0 });
    _sbmIrEd = { inst: 'bass', base: 'lib1', steps: 2, lines: [
      { line: '${L[0].line}', chords: 'B       E       B', init: 'B   D#  E', val: 'B   D#  E  F#' },
      { line: '${L[2].line}', chords: 'F#         B/D#', init: '', val: '' },
      { line: '${L[3].line}', chords: 'E   B', init: 'E', val: '' } ] };
    stored = { rows: [{ inst: 'bass', at: '${L[0].line}', text: 'A   C#  D' }, { inst: 'bass', at: '${L[3].line}', text: 'D' }, { inst: 'keys', at: '${L[0].line}', text: 'A Asus' }, { inst: 'bass', at: 'other-device', text: 'G' }] };`);
  check('chords typed: not saved yet', R(e, '_sbmIrDirty()'), true);
  R(e, 'sbmIrFill(1)');
  check('the bass of the line\'s chords, to change', R(e, '_sbmIrEd.lines[1].val'), 'F#         D#');
  R(e, '__done = null; sbmIrSave().then(function(v) { __done = v; });');
  return Promise.resolve().then(() => new Promise(r => setImmediate(r))).then(() => {
    check('saved: the lines changed, in the words\' own key (two steps down)', R(e, 'stored.rows.filter(function(r) { return r.inst === "bass"; }).map(function(r) { return (r.at.split("|")[1] || r.at) + "=" + r.text; })'),
      ['other-device=G', 'amazinggracehowsweetthesound#1=A   C#  D  E', 'thatsavedawretchlikeme#1=E         C#']);
    check('...a line emptied loses its row; the keys row and another device\'s row are left as they were', R(e, '[stored.rows.some(function(r) { return r.at === "' + L[3].line + '"; }), stored.rows.filter(function(r) { return r.inst === "keys"; }).length]'), [false, 1]);
    check('...who wrote it', R(e, 'stored.rows.filter(function(r) { return r.at === "' + L[2].line + '"; })[0].by'), 'Ada');
    check('...this device then shows that part, the sheet closes, the song drawn again', R(e, '[_sbmIrPrefs().part, closed, renders > 0, __done]'), ['bass', 1, true, true]);
    check('...nothing left unsaved', R(e, '_sbmIrDirty()'), false);
    const pick = R(e, '_sbmIrPickHtml({ id: "s1" })') || '';
    check('the choice: each part, how many lines are written, the capo, a way to write one', [/WO\.sbmIrPart\('song'\)/.test(pick), /ir__opt--bass is-on/.test(pick), /3 lines written/.test(pick), /<option value="0" selected>None<\/option>/.test(pick), /WO\.sbmInstRowEdit\('keys'\)/.test(pick)], [true, true, true, true, true]);
    check('...it says the words are everyone\'s, and that a line sung again takes its chords', /The words are everyone\u2019s: a verse taken out, or a line sung twice, in Edit changes every part/.test(pick), true);
    paper(e);
  });
}

function paper(e) {
  section('5. print and Word');
  e.SONG = WORDS;
  const L = T(() => C.wordLines(ROWS)) || [];
  // the words as the song view draws them: a block a line, each anchored
  const box = () => R(e, `(function() { var rows = _ccL().rowsOf(SONG), b = new El(); b.children = SONG.map(function(t, i) { var k = rows[i].kind === 'section' ? 'wo-lyrics-section-header' : rows[i].kind === 'chord' ? 'wo-lyrics-chord-line' : 'wo-lyrics-lyric-line'; var el = new El(k, t); el.setAttribute('data-anchor', 'l:' + i); return el; }); return b; })()`);
  R(e, `stored = { rows: [{ inst: 'keys', at: '${L[0].line}', text: 'Amaj7   D' }] }; _sbmIrPut({ part: 'song', capo: 0 });`);
  e.BOX = box();
  R(e, `_sbPartInto(BOX, { id: 's1' }, 'keys', 2)`);
  check('the keys part: its chords in place of the song\'s, in the key sung', R(e, 'BOX.children[1].textContent'), 'Bmaj7   E');
  check('...a chord line put in over the repeated line, with no anchor; every line of the song keeping its own', R(e, 'BOX.children.map(function(c) { return c.getAttribute("data-anchor") + (c.getAttribute("data-ir") ? "*" : ""); })'),
    ['l:0', 'l:1*', 'l:2', '*', 'l:3', 'l:4', 'l:5', 'l:6', 'l:7', 'l:8', 'l:9']);
  check('...the line put in a chord line, over the words it is for', R(e, '[BOX.children[3].className, BOX.children[3].textContent, BOX.children[4].textContent]'), ['wo-lyrics-chord-line', 'Bmaj7   E', 'Amazing grace how sweet the sound']);
  check('...the lines it has nothing for keep the song\'s chords', R(e, 'BOX.children[5].textContent'), 'E          A/C#');
  e.BOX = box();
  R(e, `_sbPartInto(BOX, { id: 's1' }, 'bass', 0)`);
  check('the bass part: the bass of every chord line', R(e, '[1, 4, 7, 9].map(function(i) { return BOX.children[i].textContent; })'), ['A       D       A', 'E          C#', 'D   A', 'A  D  E']);
  e.BOX = box();
  R(e, `_sbPartInto(BOX, { id: 's1' }, '', 0); _sbPartInto(BOX, { id: 's1' }, 'song', 0)`);
  check('the song\'s chords: nothing changed', R(e, 'BOX.children.length + ":" + BOX.children[1].textContent'), '10:A       D       A');
  e.BOX = box();
  R(e, `BOX.children.pop(); _sbPartInto(BOX, { id: 's1' }, 'keys', 0)`);
  check('words that are not a line a block: the song\'s chords printed', R(e, 'BOX.children[1].textContent'), 'A       D       A');
  check('print\'s choice keeps the part chosen, and only a part offered', [R(e, 'JSON.stringify(_sbPrintViewOf({ v: "cols", ch: true, part: "guitar" }))'), R(e, 'JSON.stringify(_sbPrintViewOf({ part: "drums" }))')], ['{"v":"cols","ch":true,"part":"guitar"}', '{"v":"words","ch":true}']);
  R(e, `_sbmIrPut({ part: 'bass', capo: 0 });`);
  check('the part printed: as chosen for print, else as this device shows the song; the song\'s chords none', [R(e, '_sbPrintPart({ part: "keys" })'), R(e, '_sbPrintPart({})'), R(e, '_sbPrintPart({ part: "song" })')], ['keys', 'bass', '']);
  const row = R(e, '_sbPrintPartHtml({ part: "guitar" }, function(on, act, icon, label) { return "[" + (on ? "*" : "") + label + "|" + act + "]"; })') || '';
  check('the print window\'s Part row: Song, Keys, Guitar, Bass, the one chosen pressed', /\[Song\|WO\.sbPrintSetPart\('song'\)\]\[Keys\|WO\.sbPrintSetPart\('keys'\)\]\[\*Guitar\|WO\.sbPrintSetPart\('guitar'\)\]\[Bass\|WO\.sbPrintSetPart\('bass'\)\]/.test(row), true);
  wiring();
}

function wiring() {
  section('6. the wiring');
  const fit = fnSrc('_sbmFitChordPairs') || '';
  check('the part made room for before the lines are fitted, its chords placed after', /lys\.forEach\(_sbmIrRoom\);\s*lys\.forEach\(_sbmFitChordPairsIn\);\s*lys\.forEach\(_sbmIrPlace\);/.test(fit), true);
  check('a line of words with room and no chords, broken in two, keeps room over its second half', /\(offs\.length && lyr\.__sbmIrRoom\) \? lyr\.__sbmIrRoom : 0\);/.test(fnSrc('_sbvWrap') || ''), true);
  check('the card\'s watcher leaves the part\'s layer alone', /t\.closest\('canvas\.sbm-marks'\) \|\| t\.closest\('\.sbm-ir'\)/.test(SRC), true);
  check('another device\'s chords are drawn', /_ccDecorate\(\);\s*_sbmMarksQueue\(\);/.test(fnSrc('_ccAdopt') || ''), true);
  const place = fnSrc('_sbmIrPlace') || '';
  check('the part on a layer of the card, never among the words', [/card\.appendChild\(layer\)/.test(place), /ly\.appendChild|ly\.insertBefore/.test(place)], [true, false]);
  check('...redrawn only when it changes', /if \(layer\.__html !== html\) \{ layer\.innerHTML = html; layer\.__html = html; \}/.test(place), true);
  check('...a chord over the spaces before a broken line\'s next row goes with that row\'s word', /if \(col < brk\[k\] && !\/\\S\/\.test\(text\.slice\(col, brk\[k\]\)\)\) \{ at = brk\[k\]; break; \}/.test(place), true);
  check('the song\'s chords where the part has its own: hidden, still laid out', [/\.wo-lyrics-chord-line\.sbm-ir-hide \{ color: transparent !important; \}/.test(SRC), /\.wo-lyrics-chord-line\.sbm-ir-hide \* \{ visibility: hidden !important; \}/.test(SRC)], [true, true]);
  check('...a tap there opens no chord card for a chord not shown', /block\.classList\.contains\('sbm-ir-hide'\)\) return null;/.test(fnSrc('_ccHit') || ''), true);
  check('the layer takes no taps (the words keep their double-tap and hold)', /\.sbm-ir \{[^}]*pointer-events: none;/.test(SRC), true);
  check('the controls card offers it with the chords shown, not in Choir', /\(on && vk !== 'choir' && !sheet \? _sbmIrChipHtml\(\) : ''\)/.test(fnSrc('_sbvControlsHtml') || ''), true);
  check('More offers it', /'Instrument parts — the song as the keys, guitar or bass play it', 'WO\.sbmInstRows\(\)'/.test(SRC), true);
  check('the page can reach it', [/sbmInstRows: sbmInstRows, sbmIrPart: sbmIrPart, sbmIrCapo: sbmIrCapo, sbmInstRowEdit: sbmInstRowEdit/.test(SRC), /sbPrintSetPart: sbPrintSetPart/.test(SRC)], [true, true]);
  const edit = fnSrc('sbmInstRowEdit') || '';
  check('the editor: unsaved chords asked about on close; wide on a desk; what a line takes now shown greyed', [/_sbmAskUnsaved\(\{ title: 'Save these chords\?'/.test(edit), /bd\.classList\.add\('cc-sheet', 'cc-wide'\)/.test(edit), /var r = L\.rowFor\(book\.rows, ln, inst\), own = r && r\.from === 'line'/.test(edit)], [true, true, true]);
  check('...set in one fixed-width face, so a chord typed over a word is over it', /\.ir-ed__sc \{[^}]*font: 15px\/1\.5 'Roboto Mono'/.test(SRC), true);
  // print and Word
  check('the words for paper take the part', /if \(part\) _sbPartInto\(box, song, part, steps\);/.test(fnSrc('_sbBkLyricsHtml') || ''), true);
  const build = fnSrc('_sbPrintBuildAndOpen') || '';
  check('print: the part\'s chords with chords shown, never the song\'s own A4 page then', [/var _part = \(_plan\.words && _plan\.chords\) \? _sbPrintPart\(_pv\) : '';/.test(build), /var _asPage = !_part && /.test(build), /var lyricsEl  = _part \? null : \$\('sbLyrics-' \+ song\.id\);/.test(build), /_sbPrintText\(song, _part\)/.test(build), /_sbPrintLineMap\(song, _sbSrcTxt, _part\)/.test(build)], [true, true, true, true, true]);
  check('...the drawings found by each block\'s own anchor, a line the part put in counted for no block', /var da = el\.getAttribute\('data-anchor'\), am = \/\^l:\(\\d\+\)\$\/\.exec\(da \|\| ''\), i = am \? \+am\[1\] : \(da === '' \? -1 : k\);/.test(fnSrc('_sbPrintLineMap') || ''), true);
  check('Word: the part\'s chords with chords shown, a line the part put in anchored to nothing', [/_sbBkLyricsHtml\(s, plan\.chords \? _sbPrintPart\(pv\) : ''\)/.test(fnSrc('_sbWordModel') || ''), /a = da != null \? \(da \|\| null\) : 'l:' \+ i;/.test(fnSrc('_sbWordBlocksOf') || '')], [true, true]);
  check('the print window\'s line says which part prints', /_sbmIrPartName\(_pp, _sbmIrPrefs\(\)\.capo\) \+ ' part'/.test(fnSrc('_sbPrintPaint') || ''), true);
  const eng = ENGINE.slice(ENGINE.indexOf('// ---- instrument chord rows'));
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(eng.slice(0, eng.indexOf('// ---- a written-out passage')) + FNS.map(n => fnSrc(n) || '').join('') + place), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
