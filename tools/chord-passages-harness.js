'use strict';
// Regression harness: a written-out passage -- the exact notes of a passage,
// written on a note grid, shown as music and played as written (2026-12-22).
//
// WHY THIS EXISTS
// The operator, with a piano and voices score: "will it be possible to write
// the manuscript within the chord area and the system help to play out
// exactly how it's written?" -- keeping the chords and words the song's page.
// A chord card holds one chord's notes; a passage holds a run of them, each
// with its own start, length and hand, and the moments rolled or held.
//
// So this checks, by running the shipped code:
//   1. the stored passage: what is kept, the book that keeps it, and that a
//      book holding only passages is not thrown away on a save;
//   2. the timing: where each note falls, a held moment, a rolled one, the
//      key sung, playing from a place;
//   3. the music written from it (ABC, which abcjs draws): the staves, the
//      key and its signs, ties over a bar line, rests a beat at a time, notes
//      beamed within a beat, a second voice for overlapping notes;
//   4. the changes made on the grid, and Undo;
//   5. the sheet: the grid drawn where the notes are, the save, the playing,
//      a length chosen not changing the note just put in;
//   6. the wiring.
//
// USAGE
//   node tools/chord-passages-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: there are no written-out passages');
  check('ABSENT: the passage engine', /function passAbc\(p, steps, key, o\)/.test(SRC), false);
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
const J = (x) => JSON.parse(JSON.stringify(x));

// The intro the operator's score opens with, near enough: F major, 4/4,
// the right hand's tune over a held chord, a rolled chord and a pause.
const INTRO = {
  id: 'cp1', name: 'Intro', at: 'intro#1', meter: '4/4', bpm: 72, bars: 2, step: 0, by: 'Ada', when: 'x',
  notes: [
    { m: 77, s: 0, d: 2, h: 'r' }, { m: 77, s: 2, d: 2, h: 'r' }, { m: 76, s: 4, d: 4, h: 'r' },
    { m: 69, s: 0, d: 8, h: 'r' }, { m: 72, s: 0, d: 8, h: 'r' },
    { m: 41, s: 0, d: 8, h: 'l' }, { m: 48, s: 0, d: 8, h: 'l' },
    { m: 78, s: 8, d: 4, h: 'r' }, { m: 70, s: 12, d: 8, h: 'r' }
  ],
  marks: [{ t: 0, k: 'roll' }, { t: 12, k: 'hold' }]
};

section('1. the stored passage');
{
  const p = T(() => J(C.normPass({
    id: 'a', meter: '5/4', bpm: 999, bars: 1,
    notes: [{ m: 60, s: 0, d: 4 }, { m: 60, s: 0, d: 8, h: 'l' }, { m: 50, s: 4, d: 4 }, { m: 'x', s: 0, d: 1 }, { m: 10, s: 0, d: 1 }, { m: 62, s: 2, d: 0 }, { m: 64, s: 18, d: 4, h: 'r' }],
    marks: [{ t: 4, k: 'roll' }, { t: 4, k: 'roll' }, { t: 2, k: 'hold' }, { t: 1, k: 'spin' }, { t: 999, k: 'hold' }]
  })));
  check('a time it does not offer is 4/4; the tempo held to 240', [p.meter, p.bpm], ['4/4', 240]);
  check('a note at a place already taken, a pitch out of range, no length or no number is dropped', T(() => p.notes.map(n => [n.m, n.s, n.d])), [[60, 0, 4], [50, 4, 4], [64, 18, 4]]);
  check('a note with no hand: the left below middle C, the right from it', T(() => p.notes.map(n => n.h)), ['r', 'l', 'r']);
  check('the bars grow to hold every note', T(() => p.bars), 2);
  check('a mark twice, of no kind, or past the end is dropped; in order', T(() => p.marks), [{ t: 2, k: 'hold' }, { t: 4, k: 'roll' }]);
  check('the book keeps passages', T(() => C.book({ pass: [INTRO, { name: 'no id' }] }).pass.map(x => x.id)), ['cp1']);
  check('a passage put in over the book as stored leaves the cards', T(() => { const b = C.put({ cards: [{ id: 'c1', chord: 'F', notes: [53] }] }, 'pass', INTRO); return [b.cards.length, b.pass.length, b.pass[0].notes.length]; }), [1, 1, 9]);
  check('...put in again it replaces itself by its id', T(() => C.put({ pass: [INTRO] }, 'pass', Object.assign({}, INTRO, { name: 'Intro 2' })).pass.map(x => x.name)), ['Intro 2']);
  check('...and taken out, only it', T(() => C.drop({ pass: [INTRO, Object.assign({}, INTRO, { id: 'cp2' })] }, 'pass', 'cp1').pass.map(x => x.id)), ['cp2']);
  check('a book holding only a passage is not empty (a save keeps it)', [T(() => C.bookEmpty(C.book({ pass: [INTRO] }))), T(() => C.bookEmpty(C.book(null)))], [false, true]);
  check('a new passage\'s id', T(() => /^cp/.test(C.newId('pass'))), true);
}

section('2. the timing');
{
  check('a bar and the beat counted, in sixteenths: 4/4, 3/4, 6/8, 12/8', T(() => ['4/4', '3/4', '6/8', '12/8'].map(m => [C.passBar(m), C.passBeat(m)])), [[16, 4], [12, 4], [12, 6], [24, 6]]);
  const P = T(() => C.normPass(INTRO));
  const clk = T(() => C.passClock(P, 1));
  // 72 quarter notes a minute: a sixteenth is 60/72/4 s
  const spt = 60 / 72 / 4;
  check('steady at the tempo up to a pause', T(() => [clk(4), clk(12)].map(x => +x.toFixed(4))), [+(4 * spt).toFixed(4), +(12 * spt).toFixed(4)]);
  check('a held moment lasts 1.75 times its longest note, and the rest wait for it', T(() => +(clk(20) - clk(12)).toFixed(4)), +(8 * spt * 1.75).toFixed(4));
  check('half speed is twice as long', T(() => +(C.passClock(P, 0.5)(4)).toFixed(4)), +(8 * spt).toFixed(4));
  const ev = T(() => C.passEvents(P, 0, {}));
  check('a rolled moment: its notes from the lowest up, 35ms apart', T(() => ev.filter(e => e.s === 0).map(e => [e.m, +e.at.toFixed(3)])), [[41, 0], [48, 0.035], [69, 0.07], [72, 0.105], [77, 0.14]]);
  check('every note sounds, in order', T(() => ev.length), 9);
  check('in the key sung: up two steps from where it was written', T(() => C.passEvents(Object.assign({}, P, { step: 0 }), 2, {}).filter(e => e.s === 4).map(e => e.m)), [78]);
  check('...and a passage written two steps up, sung as written, comes back down', T(() => C.passEvents(Object.assign({}, P, { step: 2 }), 0, {}).filter(e => e.s === 4).map(e => e.m)), [74]);
  check('played from a place: what comes before it left out, time counted from there', T(() => { const e = C.passEvents(P, 0, { from: 8 }); return [e.length, +e[0].at.toFixed(3)]; }), [2, 0]);
  check('how long it plays', T(() => +C.passSecs(P).toFixed(3)), +(32 * spt + 8 * spt * 0.75).toFixed(3));
}

section('3. the music written from it');
{
  check('a key\'s signature: F, D, B flat, E flat minor, F sharp minor, none', T(() => ['F', 'D', 'Bb', 'Ebm7', 'F#m', ''].map(k => { const K = C.passKey(k); return [K.abc, K.fifths]; })), [['F', -1], ['D', 2], ['Bb', -2], ['Ebm', -6], ['F#m', 3], ['C', 0]]);
  check('a note spelt as its key has it: B flat in F, F sharp in D, D sharp in E', T(() => [[70, 'F'], [66, 'D'], [63, 'E']].map(x => { const s = C.passSpell(x[0], C.passKey(x[1])); return s.L + s.alt; })), ['B-1', 'F1', 'D1']);
  const A = T(() => C.passAbc(INTRO, 0, 'F'));
  const abc = (A && A.abc) || '';
  check('the head: time, sixteenths, the tempo, a piano\'s brace, the key', [/^M:4\/4$/m.test(abc), /^L:1\/16$/m.test(abc), /^Q:1\/4=72$/m.test(abc), /^%%score \{\(R1 R2\) \| L1\}$/m.test(abc), /^K:F$/m.test(abc)], [true, true, true, true, true]);
  check('the right hand treble, two voices stems up and down; the left bass', [/^V:R1 clef=treble stem=up$/m.test(abc), /^V:R2 clef=treble stem=down$/m.test(abc), /^V:L1 clef=bass$/m.test(abc)], [true, true, true]);
  const R1 = (abc.split('\n')[abc.split('\n').indexOf('V:R1 clef=treble stem=up') + 1] || '');
  check('the tune: two eighths beamed, a sign only where the key does not give it (G flat), the B flat by the key', R1.slice(0, 16), 'f2f2 e4 _g4 !fer');
  check('a pause on its note, and the note tied over the bar line', /!fermata!B4- \| B4/.test(R1), true);
  check('the rest of a bar a beat at a time, then the end', /\| B4 z4 z8 \|\]$/.test(R1), true);
  check('the held chord in a voice of its own, rolled; the left hand rolled too', [/!arpeggio!\[Ac\]8/.test(abc), /!arpeggio!\[F,,C,\]8/.test(abc)], [true, true]);
  check('where each struck note is in the text, by its moment', T(() => A.marks.filter(m => m.h === 'r' && m.t < 8).map(m => [abc.slice(m.c, m.c + 2), m.t])), [['f2', 0], ['f2', 2], ['e4', 4], ['[A', 0]]);
  check('...and which of the passage\'s notes it is', T(() => A.marks.filter(m => m.t === 0 && m.h === 'l')[0].idx.length), 2);
  const D2 = T(() => C.passAbc(INTRO, 2, 'G').abc) || '';
  check('in another key the signature and the notes move with it', [/^K:G$/m.test(D2), /g2g2 f4 /.test(D2)], [true, true]);
  // a sign in a bar holds to the bar's end; a bar line lets it go
  const acc = T(() => C.passAbc({ meter: '4/4', bars: 2, notes: [{ m: 66, s: 0, d: 4 }, { m: 66, s: 4, d: 4 }, { m: 65, s: 8, d: 4 }, { m: 66, s: 16, d: 4 }] }, 0, 'C').abc) || '';
  check('a sign once in a bar, put back by a natural, given again after the bar line', /\^F4 F4 =F4 z4 \| \^F4/.test(acc), true);
  check('...a sharp in the bar before is written again in the next', /\^F4 z4 z8 \| \^F4/.test(T(() => C.passAbc({ meter: '4/4', bars: 2, notes: [{ m: 66, s: 0, d: 4 }, { m: 66, s: 16, d: 4 }] }, 0, 'C').abc) || ''), true);
  const comp = T(() => C.passAbc({ meter: '12/8', bpm: 124, bars: 1, notes: [{ m: 72, s: 0, d: 2 }, { m: 74, s: 2, d: 2 }, { m: 76, s: 4, d: 2 }, { m: 77, s: 6, d: 6 }] }, 0, 'F').abc) || '';
  check('12/8: a dotted quarter\'s tempo, three eighths beamed, a rest a beat', [/^Q:3\/8=124$/m.test(comp), /c2d2e2 f6 z6 z6 \|\]/.test(comp)], [true, true]);
  check('rests as a score writes them', T(() => [C.passRests(6, 18, '12/8'), C.passRests(0, 24, '12/8'), C.passRests(2, 14, '4/4'), C.passRests(1, 11, '3/4')]), [[6, 6, 6], [24], [2, 4, 8], [3, 4, 4]]);
  check('a length as notes that can be written', T(() => [5, 7, 10, 20].map(d => C.passChunks(d))), [[4, 1], [6, 1], [8, 2], [16, 4]]);
  check('notes struck together of one length are a chord; one overlapping is another voice', T(() => C.passLayers([{ m: 60, s: 0, d: 4 }, { m: 64, s: 0, d: 4 }, { m: 67, s: 0, d: 8 }, { m: 62, s: 4, d: 4 }]).map(L => L.map(e => [e.s, e.ms.join('+')]))), [[[0, '67']], [[0, '60+64'], [4, '62']]]);
  check('an empty hand is a staff of rests', /V:L1 clef=bass\nz16 \|\]/.test(T(() => C.passAbc({ meter: '4/4', bars: 1, notes: [{ m: 72, s: 0, d: 16 }] }, 0, 'C').abc) || ''), true);
}

section('4. the changes made on the grid');
{
  const base = T(() => C.normPass({ meter: '4/4', bars: 2, notes: [{ m: 60, s: 0, d: 4, h: 'r' }] }));
  let r = T(() => C.passOp(base, { k: 'add', m: 64, s: 4, d: 2, h: '' }));
  check('a note put in: its hand by its pitch, chosen', T(() => [r.p.notes.length, r.p.notes[r.sel].m, r.p.notes[r.sel].h]), [2, 64, 'r']);
  check('a note put where one is takes its place', T(() => C.passOp(base, { k: 'add', m: 60, s: 0, d: 8 }).p.notes.map(n => n.d)), [8]);
  check('past the end the passage grows', T(() => C.passOp(base, { k: 'add', m: 60, s: 40, d: 4 }).p.bars), 3);
  r = T(() => C.passOp(base, { k: 'chord', s: 8, d: 4, ms: [41, 60, 65], hs: ['l', 'r', 'r'] }));
  check('a chord put in at one place, each note in its hand', T(() => r.p.notes.filter(n => n.s === 8).map(n => n.m + n.h)), ['41l', '60r', '65r']);
  check('a note moved up a step and on a beat', T(() => { const x = C.passOp(base, { k: 'move', i: 0, dm: 2, ds: 4 }); return [x.p.notes[x.sel].m, x.p.notes[x.sel].s]; }), [62, 4]);
  check('...never before the start, never past the keyboard', T(() => { const x = C.passOp(base, { k: 'move', i: 0, dm: 99, ds: -9 }); return [x.p.notes[0].m, x.p.notes[0].s]; }), [108, 0]);
  check('made longer, moved to the other hand, taken out', T(() => [C.passOp(base, { k: 'len', i: 0, d: 12 }).p.notes[0].d, C.passOp(base, { k: 'hand', i: 0, h: 'l' }).p.notes[0].h, C.passOp(base, { k: 'del', i: 0 }).p.notes.length]), [12, 'l', 0]);
  check('a roll put on a moment, and taken off again', T(() => { const a = C.passOp(base, { k: 'mark', t: 4, mk: 'roll' }).p; return [a.marks.length, C.passOp(a, { k: 'mark', t: 4, mk: 'roll' }).p.marks.length]; }), [1, 0]);
  check('a bar taken off takes its notes and shortens one over the line', T(() => { const a = C.normPass({ meter: '4/4', bars: 2, notes: [{ m: 60, s: 8, d: 16 }, { m: 62, s: 20, d: 4 }] }); const x = C.passOp(a, { k: 'bars', n: 1 }).p; return [x.bars, x.notes.map(n => [n.s, n.d])]; }), [1, [[8, 8]]]);
}

// ---- the sheet, run with what it reads stood in ----
const SHEET_FNS = ['_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccScParts', '_ccPsWhose', '_ccOwnTag', '_ccOwnTgHtml', '_ccPsSecs', '_ccPsWhere', '_ccPsKeyName', '_ccPsLenName', '_ccPsLen', '_ccPsShown', '_ccPrGeo', '_ccPrRange', '_ccPrNotesHtml', '_ccPrHtml',
  '_ccPsDo', '_ccPsUndo', '_ccPsMain', '_ccPsSave', '_ccPsAct', '_ccPsPlay', '_ccPsBookHtml', '_ccPsCardHtml', '_ccPsEditHtml', '_ccPsOrigHtml', '_ccPsOrigLine', '_ccPsOrigOn', '_ccPsScanNow', '_ccPsFootHtml', '_ccPsViewHtml', '_ccPsSpeedHtml', '_ccPsSegHtml', '_ccBlack', '_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName'];
const LENS = (SRC.match(/  var _CC_LENS = [^\n]*/) || ['var _CC_LENS = [];'])[0] + ' var _ccIns = null; function _ccNamesBtn() { return ""; } function _ccInsBtn() { return ""; } function _ccPsOrnHtml() { return ""; } function _ccStSlidesHtml() { return ""; }';
const PRVARS = (SRC.match(/  var CC_PR_LO = [^\n]*/) || ['var CC_PR_LO = 36, CC_PR_HI = 96;'])[0];
const SHEET = [LENS, PRVARS].concat(SHEET_FNS.concat([...new Set((SRC.match(/^  function _cc(?:Say|Alt)\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))].concat(['_ccScName', '_ccScBars'])).map(n => fnOrStub(n))).join('\n');
function sheetEnv() {
  const env = {
    window: { matchMedia: () => ({ matches: false }) }, Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp,
    console, escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    stored: { cards: [], seqs: [], pass: [] }, toasts: [], painted: 0, timers: [], started: [], heard: [],
  };
  env.window.lhcChords = C;
  env._asc = null;
  vm.createContext(env);
  vm.runInContext(`
    var _ccS = null, _ccNow = '', _ccVoices = [], _ccTimers = [], _ccOut = {}, _ccLiveMem = null;
    function _sbBaseSongId(s) { return s.id; } function _ccLib() { return null; } function _ccSheetOf() { return { rows: [], spots: _ccSpotsOf() }; }
    function _ccL() { return window.lhcChords; }
    function _ccSongOf() { return { id: 's1', title: 'Song' }; }
    function _ccSteps() { return 2; }
    function _ccSpotsOf() { return [{ section: 'intro', run: 1, secName: 'Intro', tokens: [{ chord: 'F' }] }, { section: 'verse 1', run: 1, secName: 'Verse 1', tokens: [] }]; }
    function _ccOrd(n) { return n + 'th'; }
    function _ccShown(c) { return c; }
    function _ccWordsOf(c) { return c; }
    function _ccMe() { return 'Ada'; }
    function _ccBookId() { return ''; } function _ccOwnHere() { return []; } function _ccPsMainHas() { return false; }
    function _sbSungKey() { return 'G'; }
    function _ccBook() { return _ccL().book(stored); }
    function _ccPaint() { painted++; }
    function _ccStop() { _ccNow = ''; }
    function _ccMarkNow() {}
    function _ccPsLight() {}
    function _ccPrFollow() {}
    function _ccPsHear(ms) { heard.push(ms); }
    function _ccPsRedraw() { _ccPaint(); }
    function _ccDirty() { return !!(_ccS && _ccS.draft && _ccS.draft.dirty); }
    function showToast(m) { toasts.push(m); }
    function setTimeout(f, ms) { timers.push(ms); return timers.length; }
    function _ccWrite(base, change, kept) { var b = change(stored); stored = JSON.parse(JSON.stringify(b)); return kept(_ccL().book(stored)) ? Promise.resolve(stored) : Promise.reject(new Error('not kept')); }
    function _ccCtx() { return { currentTime: 10, createBufferSource: function() { return { connect: function() {}, start: function(t) { started.push(t); }, stop: function() {} }; },
      createGain: function() { return { connect: function() {}, gain: { setValueAtTime: function() {}, linearRampToValueAtTime: function() {} } }; } }; }
    function _ccBuf() { return {}; }
  ` + SHEET, env);
  return env;
}

section('5. the sheet');
{
  const env = sheetEnv();
  const run = (code) => T(() => vm.runInContext(code, env));
  run(`_ccS = { base: 'lib1', sid: 's1', view: 'pedit', draft: { dirty: false }, pd: { p: _ccL().normPass({ id: 'cpX', meter: '4/4', bars: 2, step: 2, notes: [] }), isNew: true, sel: -1, cur: 0, len: 2, dot: false, grid: 2, hand: 'auto', hist: [], fut: [], music: true, speed: 1, flats: false, on: 'grid' } };`);
  run(`_ccPsDo({ k: 'add', m: 72, s: 0, d: 2, h: '' });`);
  check('a note put in on the grid: chosen, the line on it, not saved yet', run('[_ccS.pd.sel, _ccS.pd.cur, _ccS.draft.dirty, _ccS.pd.hist.length]'), [0, 0, true, 1]);
  run(`_ccPsAct('ps-len', { getAttribute: function(k) { return k === 'data-v' ? '8' : null; } });`);
  check('a length chosen is for the next note: the note just put in keeps its own', run('[_ccS.pd.len, _ccS.pd.p.notes[0].d]'), [8, 2]);
  run(`_ccPsAct('ps-dot', { getAttribute: function() { return null; } });`);
  check('...dotted, half as long again', run('_ccPsLen(_ccS.pd)'), 12);
  run(`_ccPsDo({ k: 'add', m: 76, s: 4, d: _ccPsLen(_ccS.pd), h: '' });`);
  run(`_ccPsUndo(true);`);
  check('Undo takes back the last change', run('_ccS.pd.p.notes.length'), 1);
  run(`_ccPsUndo(false);`);
  check('...and Redo puts it back', run('_ccS.pd.p.notes.map(function(n) { return n.m + ":" + n.d; })'), ['72:2', '76:12']);
  const grid = run('_ccPrHtml(_ccS.pd.p, _ccS.pd, "pedit", false)') || '';
  // desk: a row 15px, a sixteenth 16px; C2 to C7, so the top row is 96
  check('each note drawn where it is: its sixteenth across, its pitch down', [/data-pn="1"[^>]*style="left:65px;top:301px;width:190px;height:13px"/.test(grid), /data-pn="0"[^>]*style="left:1px;top:361px;width:30px/.test(grid)], [true, true]);
  check('...lit as it is played, by its moment', /data-cc-step="pedit:4"/.test(grid), true);
  check('the bars numbered, the line where Play from and a chord go', [(grid.match(/class="cc-pr-bar"/g) || []).length, /class="cc-pr-cur" style="left:64px"/.test(grid)], [2, true]);
  const ed = run('_ccPsEditHtml()') || '';
  if (!/data-cc-act/.test(ed)) console.log('   [ed] ' + String(ed).slice(0, 180));
  check('the editor: its sections, the tools, the music, Save', [/<option value="intro#1">Intro<\/option>/.test(ed), /data-cc-act="ps-chord"/.test(ed), /data-cc-act="ps-mark" data-v="roll"/.test(ed), /data-ps-music/.test(ed), /data-cc-act="ps-save"/.test(ed)], [true, true, true, true, true]);
  // the save
  run(`_ccS.pd.p.name = '';`);
  run(`__saved = null; _ccPsSave().then(function(id) { __saved = id; });`);
  return Promise.resolve().then(() => new Promise(r => setImmediate(r))).then(() => {
    check('saved into the book, named for... nothing: no section, so a plain name', run('[stored.pass.length, stored.pass[0].id, stored.pass[0].name, stored.pass[0].notes.length, stored.pass[0].step]'), [1, 'cpX', 'A written-out passage', 2, 2]);
    check('...the passage\'s page shown after', run('[_ccS.view, _ccS.pass && _ccS.pass.id, _ccS.pd]'), ['pass', 'cpX', null]);
    // the passage's page
    const vw = run('_ccPsViewHtml()') || '';
    check('its page: play it, the speed, music or the grid, change the notes', [/data-cc-act="ps-play"/.test(vw), /data-cc-in="ps-speed"/.test(vw), /data-cc-act="ps-mode" data-v="grid"/.test(vw), /data-cc-act="pass-edit"/.test(vw)], [true, true, true, true]);
    // playing: every note started in its time, the end let go
    run(`started.length = 0; timers.length = 0; _ccPsPlay(_ccS.pass, 2, { speed: 1 }, 'pass-cpX');`);
    check('played: each note started at its time from now', run('started.map(function(t) { return +(t - 10).toFixed(3); })'), [0.08, +(0.08 + 4 * 60 / 80 / 4).toFixed(3)]);
    check('...a light for each moment struck, and one at the end', run('timers.length'), 3);
    check('...and what is playing is the passage', run('_ccNow'), 'pass-cpX:go');
    // the book and the card list it
    const bk = run('_ccPsBookHtml(_ccBook(), _ccSongOf(), 2)') || '';
    check('the song\'s chord cards list it, with Play, and offer a new one', [/data-cc-act="pass-open" data-id="cpX"/.test(bk), /data-cc-run="pass-cpX" data-cc-act="pass-play"/.test(bk), /data-cc-act="pass-new"/.test(bk)], [true, true, true]);
    run(`stored.pass[0].at = 'intro#1';`);
    const cd = run('_ccPsCardHtml(_ccBook(), { line: { section: "intro", run: 1, secName: "Intro" } })') || '';
    check('a chord\'s card in the intro lists the intro\'s passage, and another is begun as another', [/data-cc-act="pass-open" data-id="cpX"/.test(cd), /data-cc-act="pass-new" data-at="intro#1"/.test(cd), /Start another for Intro, from its chords/.test(cd)], [true, true, true]);
    const cv = run('_ccPsCardHtml(_ccBook(), { line: { section: "verse 1", run: 1, secName: "Verse 1" } })') || '';
    check('...a card in another section does not list it, and offers to write its own', [/pass-open/.test(cv), /Write out the notes for Verse 1/.test(cv)], [false, true]);
    check('a passage moved to the key sung: two steps up, step noted', run('(function() { var q = _ccPsShown({ step: 0, notes: [{ m: 60 }] }, 2); return [q.notes[0].m, q.step]; })()'), [62, 2]);
    wiring();
  });
}

function wiring() {
  section('6. the wiring');
  const write = fnSrc('_ccWrite') || '', adopt = fnSrc('_ccAdopt') || '', paint = fnSrc('_ccPaint') || '', stop = fnSrc('_ccStop') || '';
  const click = fnSrc('_ccOnClick') || '', input = fnSrc('_ccOnInput') || '', key = fnSrc('_ccOnKey') || '', open = fnSrc('_ccOpenSheet') || '';
  check('a save and another device\'s book keep a book with only passages', [(write.match(/!_ccL\(\)\.bookEmpty\(/g) || []).length, /!_ccL\(\)\.bookEmpty\(b\)/.test(adopt)], [2, true]);
  check('the sheet draws a passage\'s page and its editor, wide', [/_ccS\.view === 'pass' \? _ccPsViewHtml\(\) : _ccS\.view === 'pedit' \? _ccPsEditHtml\(\)/.test(paint), /_ccS\.view === 'pass' \|\| _ccS\.view === 'pedit'/.test(paint)], [true, true]);
  check('...keeps the grid\'s scroll, then draws the music', [/pr2\.scrollLeft = prs\[0\]; pr2\.scrollTop = prs\[1\];/.test(paint), /_ccPsMount\(root\);/.test(paint)], [true, true]);
  check('Stop takes the light off the music and the grid', /_ccPsLight\(null\); _ccPrFollow\(null\);/.test(stop), true);
  check('the grid is pressed on: the sheet listens', /root\.addEventListener\('pointerdown', _ccPrDown\);/.test(open), true);
  check('a passage\'s buttons, fields and keys go to their own', [/if \(act\.indexOf\('pass-'\) === 0 \|\| act\.indexOf\('ps-'\) === 0\) \{ _ccPsAct\(act, b\); return; \}/.test(click), /if \(k\.indexOf\('ps-'\) === 0\) \{ _ccPsInput\(k, t, e\); return; \}/.test(input), /if \(_ccLsKey\(e\) \|\| _ccPsKey\(e\)\) return;/.test(key)], [true, true, true]);
  check('the sheet closed with notes not saved asks, and Save keeps the passage', /_ccGuard\(_sbmCloseSheet\);/.test(open) && /else if \(S\.view === 'pedit'\) _ccPsSave\(\);/.test(fnSrc('_ccGuard') || ''), true);
  check('the song\'s chord cards and a chord\'s card show passages', [/html \+= _ccPsBookHtml\(book, song, steps\);/.test(fnSrc('_ccBookHtml') || ''), /html \+= _ccPsCardHtml\(now\.book, here\);/.test(fnSrc('_ccCardHtml') || '')], [true, true]);
  const loader = fnSrc('_ccAbcjs') || '', draw = fnSrc('_ccPsDraw') || '', st = fnSrc('_ccStDraw') || '';
  check('the music drawer is a pinned version, and a failed load is tried again', [/abcjs@\d+\.\d+\.\d+\/dist\/abcjs-basic-min\.js/.test(SRC), /_ccAbcP = null;/.test(loader), /window\.lhcLoadLib\(_CC_ABCJS,/.test(loader)], [true, true, true]);
  check('...drawn in a box of its own (abcjs sizes the box it is given), the struck notes found by their place', [/<div class="cc-st"><div class="cc-ps-svg"><\/div>/.test(st), /AB\.renderAbc\(box, abc,/.test(st), /var E = _ccPsEl\(el, sg\);/.test(fnSrc('_ccStGeo') || '')], [true, true, true]);
  check('...and said, not left blank, when it cannot be fetched', /The music needs a connection the first time/.test(draw), true);
  check('the toggles are their own class, not In context\'s .cc-seg', [/\.cc-tg \{ display: inline-flex; flex-wrap: wrap;/.test(SRC), (SRC.match(/^\.cc-seg \{/gm) || []).length], [true, 1]);
  const eng = ENGINE.slice(ENGINE.indexOf('// ---- a written-out passage'));
  check('no regex lookbehind in the passage code (Safari before 16.4)', /\(\?<[=!]/.test(eng + SHEET), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}
