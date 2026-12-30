'use strict';
// Regression harness: a passage starts filled in from the song's chords, its
// words between the staves (2026-12-23).
//
// WHY THIS EXISTS
// The operator, on an empty staff: "Can the chord notes already be pre-filled
// in the notation staff, and the user will edit, ammend from there", with
// "Lyrics" drawn between the staves. A new passage for a section is that
// section's chords now -- each card's own notes, as long as Play plays them,
// split between the hands -- and its words, each to be changed, moved, added
// or taken out.
//
// So this checks, by running the shipped code:
//   1. a section's chords in order, each with the words sung on it, whole;
//   2. those as notes and words: lengths, rhythms, hands, the words spread;
//   3. the words stored with the passage, and the changes to them;
//   4. the music with a row of words: room for them, bars a line, a point on
//      the row, a word pressed;
//   5. the editor: a new passage filled in, filled in again, emptied, one
//      Undo, and a passage of one's own never quietly replaced;
//   6. a word typed, gone on from, moved, taken out; the gestures on the row;
//   7. what the drawing is read for, the lines closed up, and the wiring.
//
// USAGE
//   node tools/staff-prefill-harness.js [path/to/file.html] [--expect-broken]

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
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: a passage starts empty');
  check('ABSENT: the chords filled in', /function passFill\(items, o\)/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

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

// An invented sheet: an intro of chords, a verse, the chorus twice.
const SHEET = [
  '[Intro]', 'F  C7/G', 'F  C', '',
  '[Verse 1]',
  '    F         Bb',
  'The morning came along the hill,',
  'And all the lamps were lit',
  '      C      /E',
  'Wonderful : quiet',
  '',
  '[Chorus]', 'F      C', 'Sing, oh sing', '[Chorus]', 'G', 'Again'
];
const rows = T(() => C.rowsOf(SHEET)), spots = T(() => C.spots(rows));
const fill = (at) => T(() => J(C.fillOf(rows, spots, at)));

section('1. a section\'s chords, each with its words');
{
  check('an intro: its chords in order, line after line', T(() => fill('intro#1').map(x => x.chord + '|' + x.text)), ['F|', 'C7/G|', 'F|', 'C|']);
  const v = fill('verse 1#1');
  check('words before a line\'s first chord come with it, the first time; a word is never cut', T(() => v.slice(0, 2).map(x => x.chord + '|' + x.text)), ['F|The morning', 'Bb|came along the hill,']);
  check('a line with no chords of its own is on the last chord, struck again', T(() => [v[2].chord, v[2].text, v[2].spot === v[1].spot]), ['Bb', 'And all the lamps were lit', true]);
  check('a chord over the middle of a word is played on the word, whole', T(() => v[3].chord + '|' + v[3].text), 'C|Wonderful :');
  check('a bass by itself is the chord before over it', T(() => [v[4].chord, v[4].over, v[4].text]), ['/E', 'C/E', 'quiet']);
  check('each time a section comes is its own', T(() => [fill('chorus#1').map(x => x.chord), fill('chorus#2').map(x => x.chord + '|' + x.text)]), [['F', 'C'], ['G|Again']]);
  check('no such section: nothing', fill('bridge#1'), []);
  const two = T(() => { const r = C.rowsOf(['[V]', 'F   C  G', 'Hallelujah come']); return J(C.fillOf(r, C.spots(r), 'v#1')).map(x => x.chord + '|' + x.text); });
  check('two chords on one word: the word is the first\'s', two, ['F|Hallelujah', 'C|', 'G|come']);
  const late = T(() => { const r = C.rowsOf(['[V]', 'F  C', 'Go', '     G', 'And so we go']); return J(C.fillOf(r, C.spots(r), 'v#1')).map(x => x.chord + '|' + x.text); });
  check('words before a later line\'s first chord are sung on the chord before', late, ['F|Go', 'C|And', 'G|so we go']);
  const bare = T(() => { const r = C.rowsOf(['[V]', 'First we wait', 'F', 'Then']); return J(C.fillOf(r, C.spots(r), 'v#1')).map(x => x.chord + '|' + x.text); });
  check('words before any chord at all: a rest', bare, ['|First we wait', 'F|Then']);
}

section('2. as notes and words');
{
  const F = [41, 57, 60, 65], play = (o) => C.playDefault(o);
  const f = (items, o) => T(() => J(C.passFill(items, o)));
  const n = (r) => T(() => r.notes.map(x => x.m + '@' + x.s + 'x' + x.d + x.h));
  const w = (r) => T(() => r.words.map(x => x.t + ':' + x.w));
  const a = f([{ notes: F, text: '' }, { notes: [36, 48, 58, 62, 65], text: '' }], { meter: '4/4', dflt: play({ beats: 1 }) });
  check('a chord a beat, the low notes the left hand\'s, the rest the right\'s, as its picture', n(a), ['41@0x4l', '57@0x4r', '60@0x4r', '65@0x4r', '36@4x4l', '48@4x4l', '58@4x4r', '62@4x4r', '65@4x4r']);
  check('...as many bars as they take', [a.bars, f([1, 2, 3, 4, 5].map(() => ({ notes: F })), { meter: '4/4', dflt: play({ beats: 1 }) }).bars], [1, 2]);
  check('struck twice, short: an 8th each, then a rest', n(f([{ notes: [60] }], { meter: '4/4', dflt: play({ beats: 2, times: 2, stac: true }) })), ['60@0x2r', '60@4x2r']);
  check('a card\'s own rhythm wins for its chord', n(f([{ notes: [60], rhy: { len: 3, hits: [0, 3] } }, { notes: [62] }], { meter: '4/4', dflt: play({ beats: 1 }) })), ['60@0x6r', '60@6x6r', '62@12x4r']);
  check('in 6/8 a beat is a dotted quarter', n(f([{ notes: [60] }, { notes: [62] }], { meter: '6/8', dflt: play({ beats: 1 }) })), ['60@0x6r', '62@6x6r']);
  const say = (text, beats, meter) => w(f([{ notes: F, text: text }], { meter: meter || '4/4', dflt: play({ beats: beats }) }));
  check('its words on its beats while there are enough', [say('one', 4), say('one two', 4), say('one two three', 4)], [['0:one'], ['0:one', '8:two'], ['0:one', '4:two', '8:three']]);
  check('...else its 8ths', say('a b c d e', 4), ['0:a', '2:b', '6:c', '8:d', '12:e']);
  check('...else a few together: none is lost', say('a b c d e', 1), ['0:a b', '2:c d e']);
  check('a sign by itself goes with the word before; one at the start, the next', [say('light : oh', 2), say('( oh', 2)], [['0:light:', '4:oh'], ['0:(oh']]);
  check('Chinese is sung a character at a time', say('\u5947\u5999\u6069', 4), ['0:\u5947', '4:\u5999', '8:\u6069']);
  const long = f(new Array(70).fill({ notes: [60], text: 'la' }), { meter: '4/4', dflt: play({ beats: 4 }) });
  check('past the last bar: left out, and said', [long.bars, long.cut, long.notes.length], [64, true, 64]);
  check('a chord nobody can read is a rest, its words kept', f([{ notes: [], text: 'hm' }], { meter: '4/4', dflt: play({ beats: 2 }) }), { notes: [], words: [{ t: 0, w: 'hm' }], bars: 1, cut: false });
}

section('3. the words kept, and changed');
{
  const P = (words, o) => T(() => J(C.normPass(Object.assign({ meter: '4/4', bars: 2, notes: [], words: words }, o || {}))));
  check('tidied, in order, one a moment, none past the end', P([{ t: 8, w: ' b  c ' }, { t: 0, w: 'a' }, { t: 0, w: 'x' }, { t: 4, w: '  ' }, { t: 32, w: 'z' }, null]).words, [{ t: 0, w: 'a' }, { t: 8, w: 'b c' }]);
  check('a passage with none is stored as it always was', 'words' in P([]), false);
  const op = (words, o) => T(() => ((C.passOp({ meter: '4/4', bars: 2, notes: [{ m: 60, s: 0, d: 4 }], words: words }, o).p.words) || []).map(x => x.t + ':' + x.w));
  const W = [{ t: 0, w: 'Sing' }, { t: 4, w: 'oh' }];
  check('one written, changed, taken out', [op(W, { k: 'word', t: 8, w: 'sing' }), op(W, { k: 'word', t: 4, w: 'ah' }), op(W, { k: 'word', t: 4, w: '' })], [['0:Sing', '4:oh', '8:sing'], ['0:Sing', '4:ah'], ['0:Sing']]);
  check('one moved; onto another, the two are sung together, in order', [op(W, { k: 'word', t: 4, to: 6 }), op(W, { k: 'word', t: 4, to: 0 }), op(W, { k: 'word', t: 0, to: 4 })], [['0:Sing', '6:oh'], ['0:Sing oh'], ['4:Sing oh']]);
  check('a note changed leaves them; fewer bars take theirs', [op(W, { k: 'add', m: 62, s: 4, d: 2, h: 'r' }), op([{ t: 0, w: 'a' }, { t: 20, w: 'b' }], { k: 'bars', n: 1 })], [['0:Sing', '4:oh'], ['0:a']]);
  const fl = T(() => J(C.passOp({ meter: '4/4', bars: 9, notes: [{ m: 60, s: 0, d: 4 }], words: W, marks: [{ t: 0, k: 'hold' }], name: 'Intro' }, { k: 'fill', notes: [{ m: 65, s: 4, d: 4, h: 'r' }], words: [{ t: 4, w: 'new' }], bars: 3 }).p));
  check('filled in: the notes, the words, the bars; its name stays', [fl.notes.length, fl.notes[0].m, fl.words, fl.bars, fl.marks, fl.name], [1, 65, [{ t: 4, w: 'new' }], 3, [], 'Intro']);
}

const U = 4, GEO = { u: U, W: 400, H: 300, y0: 0, heads: [], byTick: {}, sys: [{ r: 100, l: 200, b: 250, w: 146, x0: 5, x1: 390, slots: [0, 2, 4, 6].map((t, i) => ({ t: t, x: 60 + i * 40 })) }],
  words: [{ t: 0, x: 60, w: 30, sys: 0 }, { t: 4, x: 140, w: 20, sys: 0 }] };

section('4. the music with a row of words');
{
  const P = { meter: '4/4', bars: 2, notes: [{ m: 65, s: 0, d: 8, h: 'r' }], words: [{ t: 0, w: 'Sing' }, { t: 3, w: 'well-made day' }, { t: 16, w: 'oh' }] };
  const A = T(() => C.passAbc(P, 0, 'C', { slot: 2, per: 1 })), abc = (A && A.abc) || '';
  const S = abc.slice(abc.indexOf('V:S')).split('\n');
  check('a note where each word comes, the word its lyric; the line of music it is on', S.slice(1, 5), ['B2 x B x2 x2 x2 x2 x2 x2 | ', 'w: Singi wellimadeidayi', 'B2 x2 x2 x2 x2 x2 x2 x2 |]', 'w: ohi']);
  check('...no place to write a note between two of the beats asked for', T(() => A.slots.map(q => q.t).slice(0, 4)), [0, 2, 4, 6]);
  check('...each found in the text', T(() => A.words.map(q => abc.charAt(q.c) + q.t + q.w)), ['B0Sing', 'B3well-made day', 'B16oh']);
  check('the staves further apart for them, in the words\' own face', [/^%%sysstaffsep 035$/m.test(abc), /^%%vocalfont Georgia 9$/m.test(abc), A.row], [true, true, true]);
  check('...further still for low notes, the text as long as it was', T(() => [C.passSepTo(abc, 46.2).length === abc.length, /%%sysstaffsep 047\n/.test(C.passSepTo(abc, 46.2))]), [true, true]);
  const none = T(() => C.passAbc({ meter: '4/4', bars: 1, notes: [] }, 0, 'C', { slot: 2, per: 1 }));
  check('no words: as it was; an empty row when one is to be written', [none.row, /w:|vocalfont/.test(none.abc), T(() => C.passAbc({ meter: '4/4', bars: 1, notes: [] }, 0, 'C', { slot: 2, per: 1, words: true }).row)], [false, false, true]);
  const read = T(() => C.passAbc(P, 0, 'C', { slot: 0, per: 2 }));
  check('to be read: its tempo, no places to write', [/^Q:1\/4=80$/m.test(read.abc), read.slots.length, read.words.length], [true, 0, 3]);
  const many = (len) => new Array(8).fill(0).map((_, i) => ({ t: i * 2, w: 'x'.repeat(len) }));
  check('fewer bars a line for long words', T(() => [C.passPer('4/4', 2, 750), C.passPer('4/4', 2, 750, many(2)), C.passPer('4/4', 2, 750, many(6)), C.passPer('4/4', 2, 750, many(14))]), [4, 4, 2, 1]);
  const at = (x, y) => T(() => { const a = C.staffAt(GEO, x, y); return a.word ? 'word ' + a.t : a.label ? 'count' : a.h + a.step; });
  check('a point on the row is a word\'s; over and under it a note\'s', [at(98, 146), at(98, 139), at(98, 100), at(98, 170), at(98, 246)], ['word 2', 'word 2', 'r28', 'l24', 'count']);
  check('a word is pressed anywhere along it, the nearer of two', T(() => [C.wordHit(GEO, 72, 150), C.wordHit(GEO, 100, 146), C.wordHit(GEO, 132, 142), C.wordHit(GEO, 60, 120)]), [0, -1, 4, -1]);
}

// ---- the editor, run with what it reads stood in ----
const FNS = ['_ccPsLenName', '_ccPsLen', '_ccPsDo', '_ccPsUndo', '_ccPsAct', '_ccPsInput', '_ccPsKey', '_ccPsEl', '_ccPsSegHtml', '_ccPsSpeedHtml', '_ccPsFootHtml', '_ccPsSecs', '_ccPsWhere', '_ccPsShown',
  '_ccPsEdit', '_ccPsFilled', '_ccPsSig', '_ccPsFillNow', '_ccPsFill', '_ccPsFillHtml', '_ccPsEditHtml', '_ccPfLine', '_ccPsOrigHtml', '_ccPsOrigLine', '_ccPsOrigOn', '_ccPsScanNow', '_ccStPref', '_ccStPut', '_ccStNote', '_ccStGhost', '_ccStGhostHtml', '_ccStAt', '_ccStWould', '_ccStMoved', '_ccStDown', '_ccStMove', '_ccStUp',
  '_ccStPick', '_ccStWrite', '_ccStDrop', '_ccStBarHtml', '_ccStEditHtml', '_ccStGeo', '_ccStReach', '_ccStSep', '_ccStWordsHtml', '_ccStWords', '_ccStWordOf', '_ccStWord', '_ccStWordTo', '_ccStWordType', '_ccStWordNext', '_ccPsLight', '_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName'];
const VARS = [(SRC.match(/  var _CC_LENS = [^\n]*/) || ['var _CC_LENS = [];'])[0], (SRC.match(/  var _CC_ST_KEY = [^\n]*/) || ['var _CC_ST_KEY = "", _ccStMem = "", _ccStD = null;'])[0], 'var _ccPsLit = [];', 'var _ccIns = null; function _ccNamesBtn() { return ""; } function _ccInsBtn() { return ""; } function _ccPsOrnHtml() { return ""; } function _ccStSlidesHtml() { return ""; }'];
const E = {
  Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, console,
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  localStorage: { getItem: () => null, setItem: () => {} }, navigator: {}, painted: 0, toasts: [], timers: [], on: {},
  ROWS: rows, SPOTS: spots, PLAY: { bpm: 88, beats: 1, times: 1, stac: false },
};
E.window = { lhcChords: C, STATE: { songs: [{ id: 'lib1', timeSignature: '4/4' }] }, addEventListener: (t, f) => { E.on[t] = f; }, removeEventListener: (t) => { delete E.on[t]; } };
vm.createContext(E);
vm.runInContext(`
  var _ccS = { sid: 's1', base: 'lib1', view: 'book' }, _ccNow = '', _ccLiveMem = null;
  function _ccL() { return window.lhcChords; }
  function _ccSongOf() { return { id: 's1' }; }
  function _ccSteps() { return 0; }
  function _ccBook() { return { cards: [], pass: [] }; }
  function _ccMe() { return 'Ada'; }
  function _ccPlay() { return PLAY; }
  function _ccSheetOf() { return { rows: ROWS, spots: SPOTS }; }
  function _ccSpotsOf() { return SPOTS; }
  function _ccShown(c) { return c; }
  function _ccOrd(n) { return n + 'th'; }
  // the F is a card with notes of its own; the bass by itself has none
  function _ccItemFor(cards, t, steps, prefer) { return { notes: t.chord === 'F' ? [41, 57, 60, 65] : _ccL().voicing(t.chord), rhy: null, prefer: prefer }; }
  function _ccPsKeyName() { return 'F'; }
  function _ccPrGeo() { return { rh: 15 }; }
  function _ccPaint() { painted++; }
  function _ccPsRedraw() { painted++; }
  function _ccPsHear() {}
  function _ccPsPlay() {}
  function _ccStop() {}
  function showToast(m, t, o) { toasts.push({ m: m, undo: o && o.onAction }); }
  function setTimeout(f, ms) { timers.push({ f: f, ms: ms }); return timers.length; }
  function clearTimeout(i) { if (timers[i - 1]) timers[i - 1].f = null; }
  var ticks = 0; function setInterval() { return ++ticks; } function clearInterval() {}
  var ACTIVE = null, GH = { innerHTML: '' }, WS = { innerHTML: '', texts: [], box: '', querySelectorAll: function() { return this.texts; }, insertAdjacentHTML: function(w, h) { this.box = h; } };
  var PH = { __geo: null, focus: function() {}, closest: function(q) { return q === '[data-ps-music]' ? PH : null; },
    querySelector: function(q) { return q === '.cc-st-gh' ? GH : q === '.cc-st-ws' ? WS : q === '.cc-st-ov' ? { getBoundingClientRect: function() { return { left: 0, top: 0, width: 400, height: 300 }; } } : null; } };
  var document = { querySelector: function(q) { return /data-ps-music/.test(q) ? PH : null; }, get activeElement() { return ACTIVE; } };
` + VARS.join('\n') + '\n' + FNS.map(fnOrStub).join('\n'), E);
const R = (code) => T(() => vm.runInContext(code, E));
const words = () => R('(_ccS.pd.p.words || []).map(function(x) { return x.t + ":" + x.w; })');
const state = () => R('[_ccS.pd.p.notes.length, (_ccS.pd.p.words || []).length, _ccS.pd.p.bars, _ccPsFillNow(_ccS.pd)]');
const act = (a, v, k) => { E.B = { getAttribute: (n) => (n === (k || 'data-v') ? String(v) : null) }; return R(`_ccPsAct('${a}', B)`); };
const put = (k, v, type) => { E.TT = { value: v, getAttribute: () => k }; E.EE = { type: type || 'change' }; return R(`_ccPsInput('${k}', TT, EE)`); };

section('5. a passage filled in');
{
  R(`_ccPsEdit('', 'intro#1')`);
  check('a new one for a section is its chords, a beat each as Play has them, at its tempo', [state(), R('_ccS.pd.p.bpm'), R('_ccS.pd.p.notes.slice(0, 4).map(function(n) { return n.m; })')], [[R('_ccS.pd.p.notes.length'), 0, 1, 1], 88, [41, 57, 60, 65]]);
  check('...nothing to be saved yet, and nothing to undo', R('[_ccS.draft.dirty, _ccS.pd.hist.length, _ccS.pd.isNew]'), [false, 0, true]);
  R(`_ccPsEdit('', 'verse 1#1')`);
  check('a verse has its words', words().slice(0, 4), ['0:The', '2:morning', '4:came along', '6:the hill,']);
  check('...and a bass by itself is a chord over it, not silence', R('_ccS.pd.p.notes.filter(function(n) { return n.s === 16; }).length > 2'), true);
  check('the song\'s own time', (R(`window.STATE.songs[0].timeSignature = '3/4'; _ccPsEdit('', 'intro#1')`), R('_ccS.pd.p.meter')), '3/4');
  R(`window.STATE.songs[0].timeSignature = '4/4'; _ccPsEdit('', 'verse 1#1'); toasts.length = 0;`);
  act('ps-fill', 2);
  check('two beats each: again, one Undo, nothing to warn of', [R('[_ccS.pd.p.bars, _ccPsFillNow(_ccS.pd), _ccS.pd.hist.length, toasts.length]')], [[3, 2, 1, 0]]);
  R('_ccPsUndo(true)');
  check('...undone, the buttons say so', R('_ccPsFillNow(_ccS.pd)'), 1);
  R(`_ccPsDo({ k: 'add', m: 72, s: 2, d: 2, h: 'r' })`);
  check('a note of one\'s own: no longer as filled in', R('_ccPsFillNow(_ccS.pd)'), null);
  const mine = R('JSON.stringify(_ccS.pd.p)');
  act('ps-fill', 4);
  check('...filled in again, it is said, with the way back', [R('_ccPsFillNow(_ccS.pd)'), R('toasts[0].m'), (R('toasts[0].undo()'), R('JSON.stringify(_ccS.pd.p)') === mine)], [4, 'Filled in again from the chords', true]);
  act('ps-fill', 0);
  check('emptied: no notes, no words', state(), [0, 0, 4, 0]);
  put('ps-at', 'chorus#1');
  check('another part chosen for a staff nobody wrote on: filled in with that', [R('_ccS.pd.p.at'), words()], ['chorus#1', ['0:Sing,', '4:oh sing']].map((x, i) => i ? ['0:Sing,', '4:oh', '6:sing'] : x));
  R(`_ccPsDo({ k: 'add', m: 72, s: 2, d: 2, h: 'r' })`);
  const n0 = state();
  put('ps-at', 'intro#1');
  check('...never over notes of one\'s own', [R('_ccS.pd.p.at'), state()], ['intro#1', n0]);
  R(`_ccPsEdit('', 'chorus#1')`);
  put('ps-meter', '6/8');
  check('another time: filled in again in it, still as filled in', [R('_ccS.pd.p.notes.map(function(n) { return n.s; }).filter(function(x, i, a) { return a.indexOf(x) === i; })'), R('_ccPsFillNow(_ccS.pd)'), R('_ccS.pd.hist.length')], [[0, 6], 1, 1]);
  R(`_ccPsEdit('', '')`);
  check('for no one section: empty, and no choice of filling', [state(), /ps-fill/.test(R('_ccPsEditHtml()'))], [[0, 0, 4, 0], false]);
  R(`_ccPsEdit('', 'verse 1#1')`);
  const html = R('_ccPsEditHtml()') || '';
  check('the choice: beats each, the one it is; an empty staff', [(html.match(/data-cc-act="ps-fill"/g) || []).length, /is-on" data-cc-act="ps-fill" data-v="1"/.test(html), />Empty staff</.test(html)], [5, true, true]);
  R('_ccS.pd.isNew = false;');
  const old = R('_ccPsEditHtml()') || '';
  check('on one already saved it is under Change, out of the way', [old.indexOf('data-cc-act="ps-fill"') < old.indexOf('</details>'), old.indexOf('data-cc-act="ps-fill"') > 0], [true, true]);
}

section('6. a word');
{
  const start = (ws) => { E.WS0 = ws; R(`_ccPsEdit('', ''); _ccS.pd.p = _ccL().normPass({ meter: '4/4', bars: 1, notes: [{ m: 65, s: 0, d: 4, h: 'r' }], words: WS0 }); _ccStD = null; timers.length = 0; ACTIVE = null;`); E.GEO = J(GEO); R('PH.__geo = GEO'); };
  start([{ t: 0, w: 'Sing' }, { t: 4, w: 'oh' }]);
  const y = 146, ev = (type, x, yy, kind) => {
    E.EV = { type: type, clientX: x, clientY: yy == null ? y : yy, pointerId: 1, pointerType: kind || 'mouse', button: 0, preventDefault: () => {} };
    if (type === 'pointerdown') return R('EV.target = PH; _ccStDown(EV)');
    if (E.on[type]) return T(() => E.on[type](E.EV));
  };
  ev('pointerdown', 62); ev('pointerup', 62);
  check('pressed: chosen, its field ready to type in', R('[_ccS.pd.wsel, _ccS.wfocus, _ccS.pd.sel]'), [0, true, -1]);
  const bar = R('_ccStBarHtml(_ccS.pd, false)') || '';
  check('...in the bar, with Next, earlier, later and take out', [/data-cc-in="ps-word"[^>]* value="Sing"/.test(bar), /ps-wnext/.test(bar), (bar.match(/ps-wmv/g) || []).length, /ps-wdel/.test(bar)], [true, true, 2, true]);
  const p0 = E.painted;
  put('ps-word', 'Ring', 'input'); put('ps-word', 'Rings', 'input');
  check('typed: kept as it is typed, one Undo, the sheet not redrawn under the cursor', [words(), R('_ccS.pd.hist.length'), E.painted - p0, /Rings/.test(R('WS.innerHTML'))], [['0:Rings', '4:oh'], 1, 0, true]);
  put('ps-word', 'Rings', 'change');
  check('left: laid out a moment later, so a press on Save lands first', [E.timers.length, E.painted - p0, (T(() => E.timers[0].f()), E.painted - p0)], [1, 0, 1]);
  R('timers.length = 0'); put('ps-word', 'Rings', 'change'); E.ACT = { getAttribute: () => 'ps-word' }; R('ACTIVE = ACT'); T(() => E.timers[0].f());
  check('...not while the next one is being typed', E.painted - p0, 1);
  E.KEY = { key: 'Enter', target: { getAttribute: () => 'ps-word', tagName: 'INPUT' }, preventDefault: () => {}, stopPropagation: () => {} };
  R('_ccPsKey(KEY)');
  check('Enter goes on to the next word', R('[_ccS.pd.wsel, _ccS.wfocus]'), [4, true]);
  R('_ccPsKey(KEY)');
  check('...after the last, to the next beat, a new one', [R('_ccS.pd.wsel'), words()], [8, ['0:Rings', '4:oh']]);
  R('_ccPsKey(KEY)'); R('_ccPsKey(KEY)');
  check('...and stops at the end', R('_ccS.pd.wsel'), null);
  R('_ccS.pd.wsel = 4;'); act('ps-wmv', 1, 'data-d');
  check('later by a place, still chosen', [words(), R('_ccS.pd.wsel')], [['0:Rings', '6:oh'], 6]);
  act('ps-wdel', '');
  check('taken out', [words(), R('_ccS.pd.wsel')], [['0:Rings'], null]);
  R('_ccPsUndo(true)');
  check('...undone', words(), ['0:Rings', '6:oh']);
  // the row, by the pointer
  start([{ t: 0, w: 'Sing' }, { t: 4, w: 'oh' }]);
  ev('pointerdown', 140); ev('pointermove', 178, 170); 
  check('dragged: shown where it would go, though the pointer strays off the row', /is-word[\s\S]*>oh</.test(R('GH.innerHTML') || ''), true);
  ev('pointerup', 178);
  check('...let go, sung there', words(), ['0:Sing', '6:oh']);
  E.GEO.words = [{ t: 0, x: 60, w: 30, sys: 0 }];
  ev('pointerdown', 100); ev('pointerup', 100);
  check('an empty place on the row: a word begun there, nothing stored', [R('_ccS.pd.wsel'), words().length, R('_ccS.pd.p.notes.length')], [2, 2, 1]);
  start([{ t: 0, w: 'Sing' }]);
  ev('pointerdown', 62, y, 'touch'); ev('pointerup', 62, y, 'touch');
  check('a finger chooses it; the keyboard does not come up by itself', R('[_ccS.pd.wsel, _ccS.wfocus]'), [0, false]);
  ev('pointerdown', 60, 100 - 6 * U); ev('pointerup', 60, 100 - 6 * U);
  check('a note written lets it go', R('[_ccS.pd.wsel, _ccS.pd.p.notes.length]'), [null, 2]);
  R('_ccS.pd.cur = 4; _ccS.pd.sel = -1;'); act('ps-word', '');
  check('Add a word: at the line, its row there though there were none', R('[_ccS.pd.wsel, _ccS.pd.words]'), [4, true]);
}

section('7. read off the drawing');
{
  const P = { meter: '4/4', bars: 2, notes: [{ m: 57, s: 0, d: 4, h: 'r' }, { m: 62, s: 16, d: 4, h: 'l' }], words: [{ t: 0, w: 'Sing' }, { t: 16, w: 'oh' }] };
  const A = T(() => C.passAbc(P, 0, 'C', { slot: 4, per: 1 })); A.k = 2;
  const n = (c, x, top, bottom) => ({ el_type: 'note', startChar: c, abselem: { x: x, top: top, bottom: bottom, elemset: ['e' + c], notePositions: [{ x: x + 4.9, y: 0 }] } });
  const third = (from) => A.slots.slice(from, from + 4).map((q, i) => n(q.c, 40 + i * 40, 9, 0));
  E.A = A; E.A.read = false; A.p = P;
  E.TUNE = { lines: [{ staff: [{ voices: [[n(A.segs[0].c, 40, 8, -5)]] }, { voices: [[]] }, { voices: [third(0)] }] }, { staff: [{ voices: [[]] }, { voices: [[n(A.segs[1].c, 40, 18, 4)]] }, { voices: [third(4)] }] }],
    engraver: { staffgroups: [0, 300].map(y => ({ startx: 10, w: 380, staffs: [{ absoluteY: 80 + y }, { absoluteY: 180 + y }, { absoluteY: 260 + y }] })) } };
  const moved = [];
  E.BOX = { querySelector: () => ({ getAttribute: (k) => (k === 'width' ? '400' : '600'), setAttribute: () => {}, querySelectorAll: (q) => (/abcjs-l1$/.test(q) ? [{ setAttribute: (k, v) => moved.push(v) }] : []) }), removeAttribute: () => {} };
  const g = R('_ccStGeo(BOX, TUNE, A)'), u = 3.875;
  check('the words\' row is midway between the hands\' notes', T(() => [+(g.sys[0].w).toFixed(3), +(g.sys[1].w - g.sys[1].r).toFixed(3)]), [+((80 + 5 * u + 180 - 13 * u) / 2).toFixed(3), +((2 * u + 100 - 18 * u) / 2).toFixed(3)]);
  check('each word stands in line with its moment', T(() => g.words.map(k => [k.t, +k.x.toFixed(1), k.sys])), [[0, 44.9, 0], [16, 44.9, 1]]);
  const want = (260 - 7 * u + 8) + 17 * u;
  check('the lines closed up over the room the places left: the staff, its notes, its row alike', T(() => [+(g.sys[1].r).toFixed(2), moved, +(g.heads[1].y - g.sys[1].l + (22 + 7 - 16) * u).toFixed(2)]), [+want.toFixed(2), ['translate(0 ' + (want - 380) + ')'], T(() => +(g.heads[1].y - g.sys[1].l + (22 + 7 - 16) * u).toFixed(2))]);
  check('...the left hand\'s D on its own line there', T(() => +(g.sys[1].l - g.heads[1].y).toFixed(3)), +((29 - 16) * u).toFixed(3));
  check('low notes and high ones: the staves told to stand further apart', T(() => [+R('_ccStSep(TUNE)').toFixed(2), +R('_ccStSep({ lines: [{ staff: [{ voices: [[]] }, { voices: [[]] }] }] })').toFixed(2)]), [+(((18 + 2 + 5) * u - 31) * 0.75).toFixed(2), +(((13 + 2 + 5) * u - 31) * 0.75).toFixed(2)]);
  E.A.read = true;
  const r = R('_ccStGeo(BOX, TUNE, A)');
  check('only read: closer still, and nothing left under the last line', T(() => [r.sys[1].r < g.sys[1].r, r.y0, r.H < r.sys[1].l + 40]), [true, 0, true]);
  // a bar with nothing in it has no place of its own: counted off the bar lines
  const Q = { meter: '4/4', bars: 3, notes: [{ m: 60, s: 0, d: 4, h: 'r' }, { m: 62, s: 32, d: 4, h: 'r' }], words: [] }, A2 = T(() => C.passAbc(Q, 0, 'C', { slot: 0, per: 2 })), bl = (x) => ({ el_type: 'bar', abselem: { x: x } });
  A2.k = 2; A2.read = true; A2.p = Q; E.A2 = A2;
  E.TUNE2 = { lines: [{ staff: [{ voices: [[n(A2.segs[0].c, 40, 8, 0), bl(390)]] }, { voices: [[]] }] }, { staff: [{ voices: [[bl(150), n(A2.segs[1].c, 200, 8, 0), bl(390)], [bl(150), bl(390)]] }, { voices: [[]] }] }], engraver: E.TUNE.engraver };
  const g2 = R('_ccStGeo(BOX, TUNE2, A2)');
  check('each line knows the bar it begins with, one with nothing in it too', T(() => g2.sys.map(S => [S.b0, S.nb, S.t1])), [[0, 1, 16], [1, 2, 48]]);
  check('...so its lines are where they are drawn', T(() => C.readBars(g2, Q, 1)), { b0: 1, xs: [54, 150, 390] });
  // the rests: where each is drawn, and that something stands there
  { const Z = { meter: '4/4', bars: 1, notes: [{ m: 60, s: 0, d: 4, h: 'r' }], words: [] }, A3 = T(() => C.passAbc(Z, 0, 'C', { slot: 0, per: 1 })), z = (q, x) => ({ el_type: 'note', rest: { type: 'rest' }, startChar: q.c, abselem: { x: x, w: 7, top: 9, bottom: 5, elemset: [], notePositions: [] } }), of = (h) => A3.rests.filter(q => q.h === h);
    A3.k = 2; A3.read = true; A3.p = Z; E.A3 = A3; E.TUNE3 = { lines: [{ staff: [{ voices: [[n(A3.segs[0].c, 40, 8, 0), z(of('r')[0], 100), z(of('r')[1], 200), bl(390)]] }, { voices: [[z(of('l')[0], 190)]] }] }], engraver: E.TUNE.engraver };
    const g3 = T(() => R('_ccStGeo(BOX, TUNE3, A3)'));
    check('each rest where it is drawn, on its own staff', T(() => g3.rests.map(q => [q.h, q.t, q.d, q.x0, q.x1, +(q.y0 - (q.h === 'r' ? g3.sys[0].r : g3.sys[0].l)).toFixed(2), +(q.y1 - q.y0).toFixed(2)])), [['r', 4, 4, 100, 107, -34.88, 15.5], ['r', 8, 8, 200, 207, -34.88, 15.5], ['l', 0, 16, 190, 197, -34.88, 15.5]]);
    check('...a place across like a note\'s; not one a whole bar long, drawn in its middle', T(() => g3.at[0].map(q => [q.t, +q.x.toFixed(1)])), [[0, 44.9], [4, 104.9], [8, 204.9]]);
    const Y = { meter: '4/4', bars: 1, notes: [], words: [] }, A4 = T(() => C.passAbc(Y, 0, 'C', { slot: 0, per: 1 })), w = (h) => A4.rests.filter(q => q.h === h)[0]; A4.k = 2; A4.read = true; A4.p = Y; E.A4 = A4; E.TUNE4 = { lines: [{ staff: [{ voices: [[z(w('r'), 190), bl(390)]] }, { voices: [[z(w('l'), 190)]] }] }], engraver: E.TUNE.engraver };
    check('...an empty bar has two such, and no place by them', T(() => { const g4 = R('_ccStGeo(BOX, TUNE4, A4)'); return [g4.rests.length, g4.at[0].length]; }), [2, 0]); }
  E.A2.p = Object.assign({}, Q, { bars: 5 }); check('...and not when the count is not the part\'s', T(() => R('_ccStGeo(BOX, TUNE2, A2)').sys[1].b0), undefined);
  E.EL = { __byTick: { 0: [], 8: [] }, __sys: 1, querySelectorAll: () => [0, 4, 8].map(t => ({ t: t, getAttribute: () => String(t), classList: { add: () => lit.push(t), remove: () => {} } })) };
  const lit = []; E.lit = lit;
  R(`document.querySelector = function() { return EL; }; _ccPsLight(0)`);
  check('as it plays: the words until the next notes', lit, [0, 4]);

  section('8. the wiring');
  const mount = fnSrc('_ccPsMusicMount') || '', draw = fnSrc('_ccStDraw') || '', html = SRC;
  check('a passage with words is drawn with its row wherever it is shown', [/per: L\.passPer\([^;]*p\.words, p\.over\), words: !!\(st && D\.words\)/.test(mount), /A\.read = !st/.test(mount), /ph\.__geo = A\.read \? null : geo;/.test(draw)], [true, true, true]);
  check('...drawn again further apart only when the notes need it', /if \(sep > A\.sep\) tune = draw\(_ccL\(\)\.passSepTo\(A\.abc, sep\)\);/.test(draw), true);
  check('...a note tapped is still heard on the reading page', /addEventListener\('click', function\(e\) \{ _ccStTap\(ph, e\); \}\)/.test(fnSrc('_ccStBind') || ''), true);
  check('the field is focused once the sheet is drawn', /if \(S\.wfocus\) \{ S\.wfocus = false; var wi = root\.querySelector\('\.cc-st-win'\)/.test(fnSrc('_ccPsMount') || ''), true);
  check('16px on a phone at the least: no zoom when it is typed in', /\.cc-in \{[^}]*font-size: 16px/.test(html) || /\.cc-in[^{]*\{[^}]*font[^}]*16px/.test(html), true);
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(FNS.map(f => fnSrc(f) || '').join('') + (fnSrc('fillOf') || '') + (fnSrc('passFill') || '')), false);
}
console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
