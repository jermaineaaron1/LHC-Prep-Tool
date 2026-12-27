'use strict';
// Regression harness: notes chosen on the staff, several at once, and the
// whole song written out on one page (2026-12-24).
//
// WHY THIS EXISTS
// The operator, "how to move / select notes" written over the staff: "Need to
// be able to select an existing note in the staff and allow to move / relocate
// it to another bar (able to select multiple notes) and also change the beat
// (minim, semiquaver, crotchet, etc.)". A click already chose a note, one at a
// time, and nothing on the screen said so. And: "The notes in the app doesn't
// match the PDF notation for piano parts. I want the entire song to be written
// out." It was, section by section; the button beside it began a new passage
// from the plain chords, and that is what was being looked at.
//
// So this checks, by running the shipped code:
//   1. the engine: notes in a box, grown to a chord, a bar, all; moved
//      together and back again over hundreds of passages; their lengths;
//      into threes and straight again; the other hand; taken out; pasted;
//   2. choosing with a mouse, a finger and the keys, and what is done then;
//   3. the buttons;  4. the whole song: its order, its gaps, played through
//      without a seam, and the way to it before a new one is begun;
//   5. the words between the staves kept on their own line.
//
// USAGE
//   node tools/staff-select-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: one note at a time, no page of the whole song');
  check('ABSENT: notes in a box', /function staffBox\(geo, x0, y0, x1, y1\)/.test(SRC), false);
  check('ABSENT: the whole song', /function _ccScParts\(song, book\)/.test(SRC), false);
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
const t3 = 4 / 3, A = C.passKey('A'), CK = C.passKey('C');
const P = (ns, o) => C.normPass(Object.assign({ meter: '4/4', bars: 2, notes: ns.map(n => ({ m: n[0], s: n[1], d: n[2], h: n[3] || 'r', r: n[4] || undefined })) }, o || {}));
const S = (p) => p.notes.map(n => n.m + '@' + +n.s.toFixed(2) + 'x' + +n.d.toFixed(2) + n.h + (n.r ? 'r' + n.r : '') + (n.g ? 'g' + n.g : ''));
const op = (p, o) => T(() => { const r = C.passOp(p, o); return Object.assign({ n: S(r.p) }, r); });

section('1. several at once');
{
  const geo = { heads: [{ i: 0, x: 10, y: 10 }, { i: 1, x: 50, y: 20 }, { i: 1, x: 90, y: 20 }, { i: 2, x: 50, y: 80 }] };
  check('the notes inside a box, whichever corner it began at; one tied over a line once', T(() => [J(C.staffBox(geo, 100, 40, 40, 0)), J(C.staffBox(geo, 0, 0, 200, 200)), J(C.staffBox(geo, 60, 0, 80, 200))]), [[1], [0, 1, 2], []]);
  const p = P([[72, 0, 4], [76, 0, 4], [48, 0, 16, 'l'], [74, 8, 4], [72, 16, 4], [48, 20, 4, 'l']]);
  check('grown to all struck with them, to their bars, to all', T(() => ['chord', 'bar', 'all'].map(h => J(C.passGrow(p, [1], h)).map(i => p.notes[i].m + '@' + p.notes[i].s).join(' '))), ['48@0 72@0 76@0', '48@0 72@0 76@0 74@8', '48@0 72@0 76@0 74@8 72@16 48@20']);

  // moved
  const a = op(p, { k: 'moves', is: [1, 2, 3], K: CK, ds: 16 });
  check('moved a bar on, together; they are still the ones chosen', [a.n, J(a.sels || []).map(i => a.n[i])], [['48@0x16l', '72@16x4r', '76@16x4r', '48@20x4l', '74@24x4r'], ['72@16x4r', '76@16x4r', '74@24x4r']]);
  check('...one landing on a note already there takes its place, at its own length', op(P([[72, 0, 12], [72, 16, 4], [76, 16, 4]]), { k: 'moves', is: [1, 2], K: CK, ds: -16 }).n, ['72@0x4r', '76@0x4r']);
  check('a line up, each in the key; a sharp of its own is let go off its line, kept an octave up', T(() => [
    op(P([[73, 0, 4], [69, 0, 4]]), { k: 'moves', is: [0, 1], K: A, dv: 1 }).n,
    op(P([[77, 0, 4, 'r', -1], [69, 0, 4]]), { k: 'moves', is: [0, 1], K: A, dv: 1 }).n,
    op(P([[77, 0, 4, 'r', -1], [69, 0, 4]]), { k: 'moves', is: [0, 1], K: A, dv: 7 }).n]), [['71@0x4r', '74@0x4r'], ['71@0x4r', '80@0x4r'], ['81@0x4r', '89@0x4rr-1']]);
  check('off the keyboard none of them moves up; in time they still do', op(P([[107, 0, 4], [72, 0, 4]]), { k: 'moves', is: [0, 1], K: CK, dm: 12, ds: 4 }).n, ['72@4x4r', '107@4x4r']);
  check('not before the passage begins: the first stops there, the rest as far from it', [op(P([[72, 4, 4], [74, 8, 4]]), { k: 'moves', is: [0, 1], K: CK, ds: -16 }).n, op(P([[72, 14, 2], [74, 16, 4]], { pick: 2 }), { k: 'moves', is: [0, 1], K: CK, ds: -4 }).n], [['72@0x4r', '74@4x4r'], ['72@14x2r', '74@16x4r']]);
  check('a bar past the last is a bar more', T(() => { const r = op(P([[72, 16, 4], [74, 20, 4]]), { k: 'moves', is: [0, 1], K: CK, ds: 16 }); return [r.n, r.p.bars]; }), [['72@32x4r', '74@36x4r'], 3]);
  check('a triplet goes by whole beats, or it could not be written', op(P([[72, 0, t3], [74, t3, t3], [76, 2 * t3, t3]]), { k: 'moves', is: [0, 1, 2], K: CK, ds: 5 }).n, ['72@4x1.33r', '74@5.33x1.33r', '76@6.67x1.33r']);
  check('onto the other staff, their grace notes with them', T(() => { const q = P([[60, 0, 4], [64, 0, 4]]); q.notes[0].g = [59]; return op(q, { k: 'moves', is: [0, 1], K: CK, dv: -7, h: 'l' }).n; }), ['48@0x4lg47', '52@0x4l']);
  const rolled = P([[60, 0, 4, 'l'], [64, 0, 4], [67, 0, 4]], { marks: [{ t: 0, k: 'roll' }] });
  check('a roll goes with its chord when all of it goes, and stays when some does', T(() => [[0, 1, 2], [1, 2]].map(is => J(op(rolled, { k: 'moves', is: is, K: CK, ds: 8 }).p.marks))), [[{ t: 8, k: 'roll' }], [{ t: 0, k: 'roll' }]]);
  // there and back again
  let seed = 7; const R = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 65536) % n; };
  const bad = []; let tried = 0;
  for (let i = 0; i < 400; i++) {
    const ns = []; for (let k = 0; k < 3 + R(9); k++) ns.push([50 + R(35), 2 * R(16), 1 + R(8), R(2) ? 'r' : 'l']);
    const q = P(ns, { bars: 4 }), is = q.notes.map((n, j) => j).filter(() => R(2)); if (!is.length) continue;
    const ds = 2 * (1 + R(12)), x = C.passOp(q, { k: 'moves', is: is, K: CK, ds: ds }), rest = q.notes.filter((n, j) => !is.includes(j)), clash = is.some(j => rest.some(n => n.m === q.notes[j].m && n.s === q.notes[j].s + ds));
    if (x.sels.length !== is.length || x.sels.some((j, n) => x.p.notes[j].s !== q.notes[is[n]].s + ds || x.p.notes[j].m !== q.notes[is[n]].m)) bad.push('moved ' + i);
    if (clash) continue; tried++;
    if (JSON.stringify(S(C.passOp(x.p, { k: 'moves', is: x.sels, K: CK, ds: -ds }).p)) !== JSON.stringify(S(q))) bad.push('back ' + i);
  }
  check('some of the notes of ' + (tried > 200 ? 'hundreds of' : 'few') + ' passages moved on, and back: the very passage', bad, []);

  // lengths
  const L4 = P([[72, 0, 4], [74, 4, 6], [76, 10, 2], [77, 12, 4]]);
  check('a minim, every one; dotted, each by half of its own', [op(L4, { k: 'lens', is: [0, 1], b: 8, dot: false }).n.slice(0, 2), op(L4, { k: 'lens', is: [0, 2], dot: true }).n], [['72@0x8r', '74@4x8r'], ['72@0x6r', '74@4x6r', '76@10x3r', '77@12x4r']]);
  check('...undotted; a semiquaver has no dot', [op(L4, { k: 'lens', is: [1], dot: false }).n[1], op(L4, { k: 'lens', is: [0], b: 1, dot: true }).n[0]], ['74@4x4r', '72@0x1r']);
  const q8 = P([[72, 0, 2], [60, 0, 2, 'l'], [74, 2, 2], [76, 4, 2], [77, 8, 2], [76, 10, 2], [74, 12, 2]]);
  const tri = op(q8, { k: 'lens', is: [0, 1, 2, 3, 4, 5, 6], tri: true });
  check('three quavers and three more made triplets: each three in one beat, a hand under them with them', [tri.n, tri.sels && tri.sels.length], [['60@0x1.33l', '72@0x1.33r', '74@1.33x1.33r', '76@2.67x1.33r', '77@8x1.33r', '76@9.33x1.33r', '74@10.67x1.33r'], 7]);
  check('...and it can be written: threes on the staff', T(() => /\(3:2:3c2d2e2 z4 \(3:2:3f2e2d2/.test(C.passAbc(tri.p, 0, 'C').abc)), true);
  check('...straight again: quavers one after another', T(() => op(tri.p, { k: 'lens', is: tri.sels, tri: false }).n), ['60@0x2l', '72@0x2r', '74@2x2r', '76@4x2r', '77@8x2r', '76@10x2r', '74@12x2r']);
  check('...two threes side by side, straight again: six in a row, none on another', op(P([0, t3, 2 * t3, 4, 4 + t3, 4 + 2 * t3].map((s, i) => [72 + i, s, t3])), { k: 'lens', is: [0, 1, 2, 3, 4, 5], tri: false }).n, [0, 2, 4, 6, 8, 10].map((s, i) => (72 + i) + '@' + s + 'x2r'));
  check('a triplet given a minim is a plain one', op(P([[72, 0, t3]]), { k: 'lens', is: [0], b: 8 }).n, ['72@0x8r']);
  check('crotchets made triplets: three over two beats', op(P([[72, 0, 4], [74, 4, 4], [76, 8, 4]]), { k: 'lens', is: [0, 1, 2], tri: true }).n, ['72@0x2.67r', '74@2.67x2.67r', '76@5.33x2.67r']);

  // hands, out, pasted
  check('to the other hand at the same pitch; taken out, their roll with them', T(() => [op(rolled, { k: 'hands', is: [1, 2], h: 'l' }).n, op(rolled, { k: 'dels', is: [0, 1, 2] }).p.marks.length, op(rolled, { k: 'dels', is: [0] }).p.marks.length, op(rolled, { k: 'dels', is: [0] }).n]), [['60@0x4l', '64@0x4l', '67@0x4l'], 0, 1, ['64@0x4r', '67@0x4r']]);
  const paste = op(P([[72, 16, 4]]), { k: 'paste', s: 16, notes: [{ m: 72, s: 0, d: 2, h: 'r' }, { m: 76, s: 4, d: 2, h: 'r' }], marks: [{ t: 0, k: 'hold' }] });
  check('pasted at the line, in place of the same note there, and chosen', [paste.n, J(paste.sels), J(paste.p.marks)], [['72@16x2r', '76@20x2r'], [0, 1], [{ t: 16, k: 'hold' }]]);
  check('a triplet is pasted from the beat', op(P([[60, 0, 4]]), { k: 'paste', s: 6, notes: [{ m: 72, s: 0, d: t3, h: 'r' }, { m: 74, s: t3, d: t3, h: 'r' }] }).n, ['60@0x4r', '72@4x1.33r', '74@5.33x1.33r']);
  check('one change to one note answers as it did', T(() => { const r = C.passOp(p, { k: 'len', i: 1, d: 8 }); return [r.sel, 'sels' in r]; }), [1, false]);
}

// ---- the editor, run with what it reads stood in ----
const FNS = ['_ccPsLenName', '_ccPsLen', '_ccPsDo', '_ccPsUndo', '_ccPsAct', '_ccPsKey', '_ccPsSegHtml', '_ccPsSpeedHtml', '_ccPsFootHtml', '_ccStPref', '_ccStPut', '_ccStNote', '_ccStGhost', '_ccStGhostHtml', '_ccStAt', '_ccStWould', '_ccStMoved',
  '_ccStDown', '_ccStMove', '_ccStUp', '_ccStPick', '_ccStWrite', '_ccStDrop', '_ccStStep', '_ccStSign', '_ccStBarHtml', '_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccPsShown', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv',
  '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccStWords', '_ccStWordsHtml', '_ccStWordOf', '_ccStPaint',
  '_ccPsSecs', '_ccPsWhere', '_ccPsMine', '_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccPsSecName', '_ccPsCardHtml', '_ccPsOpen', '_ccScLive', '_ccLsOn', '_ccLsHtml', '_ccLsToolsHtml', '_ccPsMain', '_ccPsLeave', '_ccPsSave', '_ccPsWhose', '_ccOwnTag', '_ccOwnTgHtml', '_ccPsPlay', '_ccPsSound', '_ccScParts', '_ccScWords', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccScOpen', '_ccScHtml', '_ccScSize', '_ccScPlayWords', '_ccSeeHtml', '_ccScArt', '_ccScPlay', '_ccScStripHtml', '_ccScBtnHtml'];
const line = (re, or) => (SRC.match(re) || [or])[0];
const VARS = [line(/  var _CC_LENS = [^\n]*/, 'var _CC_LENS = [];'), line(/  var _CC_LS_TOOLS = [^\n]*/, 'var _CC_LS_TOOLS = [];'), line(/  var _CC_ST_KEY = [^\n]*/, 'var _CC_ST_KEY = "", _ccStMem = "", _ccStD = null;'), line(/  var _ccStClip = [^\n]*/, 'var _ccStClip = null;'), line(/  var _CC_SC_KEY = [^\n]*/, 'var _CC_SC_KEY = "", _ccScSzMem = null;'), line(/  var _CC_CLEF = [^\n]*/, 'var _CC_CLEF = "";'), 'var _ccLiveMem = null;'].join('\n');
const U = 4;
const geoOf = () => ({ u: U, W: 400, H: 500, y0: 0, heads: [], byTick: {}, sys: [
  { r: 100, l: 180, b: 230, x0: 5, x1: 390, slots: [0, 2, 4, 6].map((t, i) => ({ t: t, x: 60 + i * 40 })) },
  { r: 350, l: 430, b: 480, x0: 5, x1: 390, slots: [16, 18, 20, 22].map((t, i) => ({ t: t, x: 60 + i * 40 })) }] });
const yOf = (h, step, sys) => (h === 'r' ? 100 : 180) + (sys ? 250 : 0) - (step - (h === 'r' ? 28 : 16)) * U;
function env() {
  const e = {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, console,
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    localStorage: { getItem: () => null, setItem: () => {} }, navigator: {}, painted: 0, heard: [], toasts: [], timers: [], started: [], lit: [], on: {}, book: { cards: [], seqs: [], pass: [], rows: [] }, now: 10, cleared: 0,
  };
  e.window = { lhcChords: C, addEventListener: (t, f) => { e.on[t] = f; }, removeEventListener: (t) => { delete e.on[t]; } };
  e._asc = null;
  vm.createContext(e);
  vm.runInContext(`
    var _ccS = null, _ccNow = '', _ccIns = null, _ccVoices = [], _ccTimers = [], _ccOut = {}, asked = 'discard';
    function _ccL() { return window.lhcChords; }
    function _ccSongOf() { return { id: 's1', title: 'A Song' }; }
    function _sbBaseSongId(s) { return s.id; }
    function _ccSteps() { return 0; }
    function _ccSpotsOf() { return [{ section: 'intro', run: 1, secName: 'Intro', tokens: [{ chord: 'A' }] }, { section: 'verse 1', run: 1, secName: 'Verse 1', tokens: [] }, { section: 'chorus', run: 1, secName: 'Chorus', tokens: [] }, { section: 'chorus', run: 2, secName: 'Chorus', tokens: [] }]; }
    function _ccOrd(n) { return n === 2 ? '2nd' : n + 'th'; }
    function _ccLib() { return null; } function _ccSheetOf() { return { rows: [], spots: _ccSpotsOf() }; } function _ccPsKeyName() { return 'F'; } function _ccShown(c) { return c; }
    function _ccBook() { return book; }
    function _ccMe() { return 'Ada'; } function _ccBookId() { return ''; } function _ccOwnHere() { return []; } function _ccPsMainHas() { return false; }
    function _ccWrite(base, change, kept) { book = change(book); return kept(book) ? Promise.resolve(book) : Promise.reject(new Error('no')); }
    function _sbmAskUnsaved() { return Promise.resolve(asked); }
    function _ccDirty() { return !!(_ccS && _ccS.draft && _ccS.draft.dirty); }
    function _ccPaint() { painted++; }
    function _ccPsRedraw() { painted++; }
    function _ccPsHear(ms) { heard.push(ms.join('+')); }
    function _ccStop() { _ccNow = ''; }
    function _ccMarkNow() {}
    function _ccPsLight(t, on) { lit.push(on && on.id); }
    function _ccPrFollow() {}
    function _ccBuf() { return {}; }
    function _ccCtx() { return { get currentTime() { return now; }, createBufferSource: function() { return { connect: function() {}, start: function(t) { started.push(+t.toFixed(3)); }, stop: function() {} }; },
      createGain: function() { return { connect: function() {}, gain: { setValueAtTime: function() {}, linearRampToValueAtTime: function() {} } }; } }; }
    function _ccNamesBtn() { return ''; } function _ccInsBtn() { return ''; } function _ccPsOrnHtml() { return ''; } function _ccInsHtml() { return 'INS'; } function _ccInsTall() { return false; }
    function _ccNames() { return false; } function _ccStNamesHtml() { return ''; } function _ccStSlidesHtml() { return ''; }
    function showToast(m) { toasts.push(m); }
    function setTimeout(f, ms) { timers.push({ f: f, ms: ms, at: now }); return timers.length; }
    function clearTimeout(i) { if (timers[i - 1]) timers[i - 1].f = null; }
    function setInterval() { return 77; } function clearInterval(i) { if (i === 77) cleared++; }
    var document = { querySelector: function() { return null; } };
    var GH = { innerHTML: '' }, OV = { innerHTML: '', getBoundingClientRect: function() { return { left: 0, top: 0, width: 400, height: 500 }; } }, SHEET = null, BAR = { getBoundingClientRect: function() { return { bottom: 60 }; } };
    function _ccStOv() { return OV; }
    var PH = { __geo: null, focus: function() {}, closest: function(q) { return q === '[data-ps-music]' ? PH : q === '.sbm-sheet' ? SHEET : null; },
      querySelector: function(q) { return q === '.cc-st-gh' ? GH : q === '.cc-st-ov' ? OV : null; } };
  ` + VARS + '\n' + FNS.concat([...new Set((SRC.match(/^  function _cc(?:Say|Alt)\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))].concat(['_ccScName', '_ccScBars'])).map(n => fnOrStub(n)).join('\n'), e);
  return e;
}
const E = env();
const R = (code) => T(() => vm.runInContext(code, E));
const heads = () => {
  if (!R('!!(_ccS && _ccS.pd)')) return;
  const ns = R('JSON.parse(JSON.stringify(_ccS.pd.p.notes))'), g = geoOf();
  g.heads = ns.map((n, i) => { const sys = n.s >= 16 ? 1 : 0, q = g.sys[sys].slots.find(q => Math.abs(q.t - n.s) < 0.01); return q ? { i: i, t: n.s, x: q.x, y: yOf(n.h, C.passStep(n.m, CK, n.r), sys), h: n.h, sys: sys } : null; }).filter(Boolean);
  E.GEO = g; R('PH.__geo = GEO');
};
const start = (ns, o) => {
  E.P0 = J(P(ns)); E.OPT = o || {};
  R(`_ccS = { view: 'pedit', base: 's1', sid: 's1', draft: { dirty: false }, pd: Object.assign({ p: P0, sel: -1, cur: 0, len: 2, dot: false, grid: 2, hand: 'auto', hist: [], fut: [], on: 'staff', tool: 'select', K: _ccL().passKey('C'), pick: false }, OPT) }; _ccStD = null; _ccStClip = null; heard.length = 0; timers.length = 0; toasts.length = 0; GH.innerHTML = '';`);
  heads();
};
const notes = () => S({ notes: R('JSON.parse(JSON.stringify(_ccS.pd.p.notes))') });
const chosen = () => { const n = notes(); return J(R('_ccStChosen(_ccS.pd)')).map(i => n[i]); };
// a pointer at a place: h 'n' the count, 'x' a point of the paper [x, y]
const ev = (type, h, step, t, kind, k) => {
  const sys = t >= 16 ? 1 : 0, q = h === 'x' ? { x: step } : geoOf().sys[sys].slots.find(q => q.t === t);
  E.EV = Object.assign({ type: type, clientX: q.x, clientY: h === 'x' ? t : h === 'n' ? (sys ? 479 : 229) : yOf(h, step, sys), pointerId: 1, pointerType: kind || 'mouse', button: 0, target: null, preventDefault: () => {} }, k || {});
  if (type === 'pointerdown') return R('EV.target = PH; _ccStDown(EV)');
  if (E.on[type]) E.on[type](E.EV);
};
const click = (h, step, t, kind, k) => { ev('pointerdown', h, step, t, kind, k); ev('pointerup', h, step, t, kind, k); heads(); };
const drag = (a, b, kind, k) => { ev('pointerdown', a[0], a[1], a[2], kind, k); if (kind === 'touch') E.timers.filter(t => t.f && t.ms < 500).forEach(t => t.f()); ev('pointermove', a[0], a[1] + (a[0] === 'x' ? 20 : 0), a[2] + (a[0] === 'x' ? 20 : 0), kind, k); ev('pointermove', b[0], b[1], b[2], kind, k); };
const drop = (b, kind) => { ev('pointerup', b[0], b[1], b[2], kind); heads(); };
const act = (a, at) => { E.B = { getAttribute: (n) => (at && n in at ? String(at[n]) : null) }; R(`_ccPsAct('${a}', B)`); heads(); };
const key = (k, o) => { let took = 0; E.KEY = Object.assign({ key: k, target: { tagName: 'DIV' }, preventDefault: () => { took++; }, stopPropagation: () => {} }, o || {}); const r = R('_ccPsKey(KEY)'); heads(); return [r, took]; };
// the lines: C5 35, D5 36, E5 37, G4 32, C4 28, C3 21
const C5 = 35, D5 = 36, E5 = 37;
const FOUR = [[72, 0, 4], [76, 0, 4], [74, 4, 4], [48, 0, 8, 'l']];

section('2. choosing, with a mouse, a finger and the keys');
{
  start(FOUR);
  click('r', C5, 0);
  check('a click chooses a note and writes none; it is heard', [chosen(), notes().length, R('[_ccS.pd.sel > -1, _ccS.pd.pick]'), E.heard], [['72@0x4r'], 4, [true, true], ['72']]);
  click('r', D5, 4, 'mouse', { shiftKey: true });
  check('Shift adds one, and again takes it away', [chosen(), (click('r', C5, 0, 'mouse', { ctrlKey: true }), chosen())], [['72@0x4r', '74@4x4r'], ['74@4x4r']]);
  click('r', C5, 6);
  check('a click on the paper lets them go, writes nothing, and brings the line there', [chosen(), notes().length, R('_ccS.pd.cur')], [[], 4, 6]);
  // twice: the whole chord
  click('r', C5, 0); click('r', C5, 0);
  check('a double-click: all struck with it, both hands', chosen(), ['48@0x8l', '72@0x4r', '76@0x4r']);
  click('n', 0, 4);
  check('the count pressed: what is struck there', [chosen(), R('_ccS.pd.cur')], [['74@4x4r'], 4]);
  // a box
  start(FOUR);
  drag(['x', 40, 40], ['x', 110, 100]);
  check('a box drawn: shown as it grows, the notes in it ringed', [/cc-st-box/.test(R('GH.innerHTML')), (R('GH.innerHTML').match(/cc-st-hov/g) || []).length, R('_ccStD.edge')], [true, 2, 77]);
  drop(['x', 110, 100]);
  check('...let go: those are chosen, nothing changed, the timer stopped', [chosen(), notes().length, R('_ccS.pd.hist.length'), E.cleared > 0], [['72@0x4r', '76@0x4r'], 4, 0, true]);
  check('...from the very edge of the paper too', T(() => { start(FOUR); drag(['x', 2, 4], ['x', 390, 300]); drop(['x', 390, 300]); return chosen().length; }), 4);
  drag(['x', 40, 40], ['x', 110, 100]);
  // moved
  start([[72, 0, 4], [76, 0, 4], [74, 4, 4], [60, 6, 2]]);
  R('_ccStChoose(_ccS.pd, [0, 1, 2])');
  drag(['r', C5, 0], ['r', C5 + 1, 16]);
  check('one of them dragged, all of them follow: drawn where they would land, and where that is said', [(R('GH.innerHTML').match(/cc-st-land/g) || []).length, />3 notes · bar 2, on 1</.test(R('GH.innerHTML')), notes()[0]], [3, true, '72@0x4r']);
  drop(['r', C5 + 1, 16]);
  check('...let go in the next bar: there, on their own lines though the hand was a line off; one Undo', [notes(), chosen().length, R('_ccS.pd.hist.length')], [['60@6x2r', '72@16x4r', '76@16x4r', '74@20x4r'], 3, 1]);
  act('ps-undo');
  check('...undone', notes().slice(0, 2), ['72@0x4r', '76@0x4r']);
  R('_ccStChoose(_ccS.pd, [0, 1])');
  drag(['r', C5, 0], ['r', C5 + 2, 0]); drop(['r', C5 + 2, 0]);
  check('up two lines and spaces, together', notes().slice(0, 2), ['76@0x4r', '79@0x4r']);
  start([[72, 0, 4], [76, 0, 4]]); R('_ccStChoose(_ccS.pd, [0, 1])');
  drag(['r', C5, 0], ['l', 21, 0]); drop(['l', 21, 0]);
  check('all one hand\'s, taken to the other staff', notes(), ['48@0x4l', '52@0x4l']);
  start(FOUR); R('_ccStChoose(_ccS.pd, [0, 1, 2])');
  drag(['r', C5, 0], ['l', 21, 2]); drop(['l', 21, 2]);
  check('...both hands\' stay on theirs, and only go along', notes(), ['48@2x8l', '72@2x4r', '76@2x4r', '74@4x4r']);
  start(FOUR); R('_ccStChoose(_ccS.pd, [1, 2])');
  drag(['r', D5, 4], ['r', D5, 6]); drop(['r', D5, 6]);
  check('a note not among them dragged goes alone', notes(), ['48@0x8l', '72@0x4r', '76@0x4r', '74@6x4r']);
  // writing, with Shift
  start(FOUR, { tool: 'write' });
  click('r', C5, 0); click('r', D5, 4, 'mouse', { shiftKey: true });
  check('writing, Shift+click chooses several as well', [chosen(), notes().length], [['72@0x4r', '74@4x4r'], 4]);
  click('r', C5, 6);
  check('...and a click on the paper still writes', notes().length, 5);
  // a finger
  start(FOUR);
  click('r', C5, 0, 'touch'); click('r', D5, 4, 'touch');
  check('a finger: each tap adds one, a tap on it again takes it away', [chosen(), (click('r', C5, 0, 'touch'), chosen())], [['72@0x4r', '74@4x4r'], ['74@4x4r']]);
  click('r', C5, 6, 'touch');
  check('...a tap on the paper keeps them, and moves the line', [chosen(), R('_ccS.pd.cur')], [['74@4x4r'], 6]);
  drag(['x', 40, 40], ['x', 110, 100], 'touch');
  check('held on the paper, then drawn: a box', /cc-st-box/.test(R('GH.innerHTML')), true);
  drop(['x', 110, 100], 'touch');
  check('...and those in it chosen', chosen(), ['72@0x4r', '76@0x4r']);
  start(FOUR);
  ev('pointerdown', 'x', 40, 40, 'touch'); ev('pointermove', 'x', 40, 90, 'touch'); ev('pointermove', 'x', 110, 100, 'touch'); ev('pointerup', 'x', 110, 100, 'touch');
  check('...a swipe is still a scroll', chosen(), []);

  // the keys
  start([[72, 0, 4], [76, 0, 4], [74, 4, 4]]);
  check('Ctrl+A: every note; the browser does not take it', [key('a', { ctrlKey: true }), chosen().length], [[true, 1], 3]);
  key('ArrowRight', { shiftKey: true });
  check('Shift+right: a bar on', notes(), ['72@16x4r', '76@16x4r', '74@20x4r']);
  key('ArrowLeft'); key('ArrowUp');
  check('the arrows: a beat\'s place earlier, a line up; still chosen', [notes(), chosen().length], [['74@14x4r', '77@14x4r', '76@18x4r'], 3]);
  key('ArrowDown', { shiftKey: true });
  check('Shift+down: an octave', notes(), ['62@14x4r', '65@14x4r', '64@18x4r']);
  key('c', { ctrlKey: true });
  check('Ctrl+C: copied, and how to put them', [/^3 notes copied: press the count/.test(E.toasts[0] || ''), notes().length], [true, 3]);
  R('_ccS.pd.cur = 0;'); key('v', { ctrlKey: true });
  check('Ctrl+V: in at the line, and they are the ones chosen', [notes(), chosen()], [['62@0x4r', '65@0x4r', '64@4x4r', '62@14x4r', '65@14x4r', '64@18x4r'], ['62@0x4r', '65@0x4r', '64@4x4r']]);
  key('Delete');
  check('Delete: they are out, nothing chosen', [notes().length, chosen()], [3, []]);
  R('_ccStChoose(_ccS.pd, [0, 1])'); key('x', { ctrlKey: true });
  check('Ctrl+X: copied and out', [notes(), R('_ccStClip.notes.length')], [['64@18x4r'], 2]);
  R('_ccS.pd.p = _ccL().normPass({ meter: "4/4", bars: 2, notes: [{ m: 60, s: 0, d: 4 }, { m: 62, s: 0, d: 4 }] }); _ccStChoose(_ccS.pd, [0, 1])');
  check('Escape lets them go and does not close the page', [key('Escape'), chosen()], [[true, 1], []]);
  check('nothing chosen, Ctrl+C is the browser\'s', key('c', { ctrlKey: true }), [false, 0]);
  R('_ccStChoose(_ccS.pd, [0, 1])'); act('ps-len', { 'data-v': 8 });
  R('_ccS.pd.p = _ccL().normPass(_ccS.pd.p)');
  check('a passage changed under them: they are let go, not other notes in their places', chosen(), []);
}

section('3. the buttons');
{
  start([[72, 0, 4], [76, 0, 4], [74, 4, 6]]); R('_ccStChoose(_ccS.pd, [0, 1, 2])');
  const bar = R('_ccStBarHtml(_ccS.pd, false)') || '';
  check('over the staff: whose the lengths are, how many, the one they share lit', [/>These notes</.test(bar), /data-cc-act="ps-len" data-v="4" aria-pressed="true"/.test(bar), />3 notes</.test(bar)], [true, true, true]);
  start([[72, 0, 4], [76, 0, 8]]); R('_ccStChoose(_ccS.pd, [0, 1])');
  check('...a crotchet and a minim: neither', /data-cc-act="ps-len"[^>]*aria-pressed="true"/.test(R('_ccStBarHtml(_ccS.pd, false)')), false);
  check('each length by both its names', T(() => ['semibreve', 'minim', 'crotchet', 'quaver', 'semiquaver'].filter(w => bar.includes('<small>' + w + '</small>')).length), 5);
  check('Write and Select, the one in hand lit', [/data-cc-act="ps-tool" data-v="select" aria-pressed="true"/.test(bar), /data-cc-act="ps-tool" data-v="write" aria-pressed="false"/.test(bar)], [true, true]);
  act('ps-len', { 'data-v': 2 });
  check('a quaver: all of them, one Undo, still chosen', [notes(), R('_ccS.pd.hist.length'), chosen().length], [['72@0x2r', '76@0x2r'], 1, 2]);
  act('ps-dot'); check('dotted', notes(), ['72@0x3r', '76@0x3r']);
  act('ps-dot'); check('...and not', notes(), ['72@0x2r', '76@0x2r']);
  start([[72, 0, 2], [74, 2, 2], [76, 4, 2]]); R('_ccStChoose(_ccS.pd, [0, 1, 2])');
  act('ps-tri');
  check('Triplet: the three in one beat, and the places between the beats are for threes', [notes(), R('[_ccS.pd.tri, +_ccS.pd.grid.toFixed(2)]')], [['72@0x1.33r', '74@1.33x1.33r', '76@2.67x1.33r'], [true, 1.33]]);
  act('ps-mv', { 'data-ds': 1 });
  check('...later: a whole beat', notes()[0], '72@4x1.33r');
  start([[72, 0, 4], [76, 0, 4]]); R('_ccStChoose(_ccS.pd, [0, 1])');
  act('ps-tobar', { 'data-d': 1 }); act('ps-mv', { 'data-dm': -1 });
  check('Next bar, and down a line', notes(), ['71@16x4r', '74@16x4r']);
  act('ps-tohand', { 'data-v': 'l' }); check('Left hand', notes(), ['71@16x4l', '74@16x4l']);
  act('ps-del'); check('the bin', notes(), []);
  start([[72, 0, 4], [76, 2, 4], [79, 16, 4]]); R('_ccStChoose(_ccS.pd, [0])');
  const one = R('_ccStBarHtml(_ccS.pd, false)') || '';
  check('one chosen: its name, its sign, and the same row', [/<b>C5<\/b>/.test(one), /data-cc-act="ps-sign"/.test(one), /data-cc-act="ps-tobar" data-d="1"/.test(one), /data-cc-act="ps-copy"/.test(one), /data-cc-act="ps-paste"/.test(one)], [true, true, true, true, false]);
  act('ps-grow', { 'data-v': 'bar' }); check('Choose: Bar', chosen(), ['72@0x4r', '76@2x4r']);
  act('ps-grow', { 'data-v': 'none' }); check('...and none', chosen(), []);
  const tip = R('_ccStBarHtml(_ccS.pd, false)') || '';
  check('none chosen: how to, said', [/Click a note to choose it · drag a box round several · Shift\+click adds one/.test(tip), /data-cc-act="ps-grow" data-v="all"/.test(tip)], [true, true]);
  act('ps-len', { 'data-v': 8 });
  check('...a length pressed then says to choose first, and changes nothing', [E.toasts, R('_ccS.pd.len')], [['Choose the notes first, then their length'], 2]);
  act('ps-tool', { 'data-v': 'write' }); check('Write again: a press writes', [R('_ccS.pd.tool'), (click('r', D5, 6), notes().length)], ['write', 4]);
  check('a passage already written opens to be chosen from, a new one to be written', /tool: was && p\.notes\.length \? 'select' : 'write'/.test(fnSrc('_ccPsEdit') || ''), true);
  // over a note
  start(FOUR); R('_ccStHover(PH, 1)');
  check('a note under the mouse is ringed, and what a press does is said', [/cc-st-hov/.test(R('GH.innerHTML')), /C5 · click to choose, drag to move/.test(R('GH.innerHTML')), (R('_ccStChoose(_ccS.pd, [1, 2]); _ccStHover(PH, 1)'), /drag to move all 2/.test(R('GH.innerHTML')))], [true, true, true]);
  R('_ccStPaint(PH)');
  check('those chosen are ringed on the music', (R('OV.innerHTML').match(/class="cc-st-sel"/g) || []).length, 2);
  // the sheet scrolls under a drag
  start(FOUR); R(`SHEET = { scrollTop: 100, getBoundingClientRect: function() { return { top: 0, bottom: 400 }; }, querySelector: function() { return BAR; } };`);
  drag(['r', C5, 0], ['x', 200, 395]); R('_ccStEdge()');
  const down = R('SHEET.scrollTop'); ev('pointermove', 'x', 200, 70); R('_ccStEdge()'); const up = R('SHEET.scrollTop'); ev('pointermove', 'x', 200, 200); R('_ccStEdge()');
  check('held at the foot or the top the sheet scrolls, and not between', [down > 100, up < down, R('SHEET.scrollTop') === up], [true, true, true]);
  ev('pointerup', 'x', 200, 200); R('SHEET = null');
  check('the staff keeps the keys after a button is pressed', /stf\.focus\(\{ preventScroll: true \}\)/.test(fnSrc('_ccPaint') || ''), true);
  check('one press on another of several chosen, and only it is', T(() => { start(FOUR); R('_ccStChoose(_ccS.pd, [1, 2])'); click('r', E5, 0); return chosen(); }), ['76@0x4r']);
}

section('4. the whole song');
{
  const mk = (id, name, at, bars, o) => C.normPass(Object.assign({ id: id, name: name, at: at, meter: '4/4', bpm: 60, bars: bars, step: 0, notes: [{ m: 60, s: o && o.pick ? 14 : 0, d: 2 }, { m: 64, s: bars * 16 - 4, d: 4 }] }, o || {}));
  E.book.pass = [mk('c2', 'Chorus, the last time', 'chorus#2', 2), mk('co', 'Coda', 'coda#1', 1), mk('in', 'Intro', 'intro#1', 2, { pick: 2 }), mk('v1', '', 'verse 1#1', 1)];
  R(`_ccS = { view: 'card', base: 's1', sid: 's1', scHeld: { 'in': { id: 'in' }, v1: { id: 'v1' }, c2: { id: 'c2' }, co: { id: 'co' } } };`);
  check('in the order it is sung, not the order written; a part with none says so; one of no section last', R(`_ccScParts(_ccSongOf(), _ccBook()).map(function(x) { return x.p ? x.p.id + ':' + x.name : 'none:' + x.name; })`), ['in:Intro', 'v1:Verse 1', 'none:Chorus', 'c2:Chorus, the last time', 'co:Coda']);
  check('how much is written: a pickup is no bar', R('_ccScWords(_ccBook().pass)'), '4 parts, 5 bars');
  R(`_ccScOpen()`);
  // its headings and their buttons are behind Edit parts (sheet-music-view-harness)
  R('_ccS.scParts = true');
  const pg = R('_ccScHtml()') || '';
  check('its page: Play it all, a way to each part, each one\'s music, to change it, to play on from it', [/data-cc-run="score" data-cc-act="pass-sall"/.test(pg), (pg.match(/<option value="\d">/g) || []).length, (pg.match(/data-sc-music="/g) || []).length, /data-cc-act="pass-sedit" data-id="v1"/.test(pg), /data-cc-act="pass-sfrom" data-id="c2"/.test(pg)], [true, 5, 4, true, true]);
  check('...the part not written, and the way to write it', [/<b>Chorus<\/b><small>Not written out yet<\/small>/.test(pg), /data-cc-act="pass-new" data-at="chorus#1"/.test(pg)], [true, true]);
  // played: a second a beat
  const run = () => { let n = 0; for (;;) { const t = E.timers.map((x, i) => ({ x, i, due: x.at + x.ms / 1000 })).filter(o => o.x.f).sort((a, b) => a.due - b.due || a.i - b.i)[0]; if (!t || n++ > 200) return n; E.now = Math.max(E.now, t.due); const f = t.x.f; t.x.f = null; f(); } };
  R('timers.length = 0; started.length = 0; lit.length = 0; now = 10; _ccScPlay()'); run();
  // intro: its pickup half a beat, 2 bars in all less the lead; then each on the last's heels
  const t0 = 10.1, lens = [0.5 + 4, 4, 8, 4], begins = lens.reduce((a, l, i) => a.concat(a[i] + l), [t0]);
  check('played through: each part begins as the one before it ends, to the thousandth', J(E.started), [t0, begins[1] - 1, begins[1], begins[2] - 1, begins[2], begins[3] - 1, begins[3], begins[4] - 1].map(x => +x.toFixed(3)));
  check('...each lit in its own music; over, it stops', [E.lit.filter(Boolean).filter((x, i, a) => a.indexOf(x) === i), R('_ccNow')], [['in', 'v1', 'c2', 'co'], '']);
  check('...put on the clock ahead of its time, not at it', T(() => { R(`timers.length = 0; started.length = 0; now = 10; _ccScPlay('c2')`); return [E.started.length, E.timers.some(x => Math.abs(x.ms - 6100) < 1)]; }), [2, true]);
  R('timers.length = 0; started.length = 0; now = 10; _ccS.pspeed = 0.5; _ccScPlay()'); run();
  check('at half speed, twice as long', +(E.started[2] - 10.1).toFixed(2), 9);
  // changed from the page, and back to it
  R(`_ccS.pspeed = 1; _ccS.scBack = 'v1'; _ccS.view = 'pedit'; _ccS.pass = book.pass[3]; _ccS.draft = { dirty: false }; _ccS.pd = { p: book.pass[3], isNew: false }; _ccPsLeave()`);
  check('left after a look: back on the page, at that part', R('[_ccS.view, _ccS.scTo, _ccS.scBack]'), ['score', 'v1', '']);
  check('...kept music is let go when the sheet is closed, and drawn again only when it changed', [/_ccS\.scHeld = null/.test(fnSrc('_ccClosed') || ''), /if \(ph\.__abc === A\.abc && [^\n]*_ccStReadPaint\(ph\); return; \}/.test(fnSrc('_ccScMount') || '')], [true, true]);
  // said where it was missed
  const here = { line: { section: 'intro', run: 1, secName: 'Intro' } }; E.HERE = here;
  const strip = R('_ccScStripHtml(book, _ccPsMine(book, HERE), _ccPsSecName(HERE))') || '';
  check('a chord\'s card says the part is written out in full, first, with the way to it', [/<b>Intro is written out in full<\/b>/.test(strip), /pass-see" data-id="in" data-spot="">See the notes/.test(strip), /pass-score">The whole song/.test(strip), /_ccRenHtml\(\) \+ _ccScStripHtml\(now\.book, _ccPsMine\(now\.book, here\), _ccPsSecName\(here\), S\.spot\)/.test(fnSrc('_ccCardHtml') || '')], [true, true, true, true]);
  const card = R('_ccPsCardHtml(book, HERE)') || '';
  check('...and beginning a new one is called that', [/Write out the notes for/.test(card), /Start another for Intro, from its chords/.test(card)], [false, true]);
  E.HERE2 = { line: { section: 'chorus', run: 1, secName: 'Chorus' } };
  check('a part with none is still offered', [/Write out the notes for Chorus</.test(R('_ccPsCardHtml(book, HERE2)') || ''), /<b>This song has written-out notes<\/b>/.test(R('_ccScStripHtml(book, _ccPsMine(book, HERE2), "Chorus")') || '')], [true, true]);
  const edit = fnSrc('_ccPsEditHtml') || '';
  check('a new one begun beside notes already there says so, and opens them', [/there = D\.isNew && p\.at \? _ccBook\(S\.base\)\.pass\.filter/.test(edit), /is already written out<\/b>/.test(edit), /data-cc-act="pass-have"/.test(edit)], [true, true, true]);
  R(`_ccS = { view: 'pedit', base: 's1', sid: 's1', draft: { dirty: false }, pd: { p: book.pass[0], isNew: true } };`);
  act('pass-have', { 'data-id': 'in' });
}
Promise.resolve().then(() => {
  check('...straight to them when nothing was typed', R('[_ccS.view, _ccS.pass && _ccS.pass.id, _ccS.pd]'), ['pass', 'in', null]);
  check('on the song itself: a button when it has any, none when it has not', [/onclick="WO\.sbmScore\(\)"/.test(R('_ccScBtnHtml(_ccSongOf())') || ''), R('(function() { var b = book; book = { pass: [] }; var h = _ccScBtnHtml(_ccSongOf()) + _ccScStripHtml(book); book = b; return h; })()')], [true, '']);
  check('...in the controls, in More, and exported', [/_ccScBtnHtml\(song\) \+ '<\/div>';/.test(fnSrc('_sbvControlsHtml') || ''), /\['fa-music', 'Sheet music[^\n]*WO\.sbmScore\(\)/.test(SRC), /sbmScore: sbmScore/.test(SRC)], [true, true, true]);

  section('5. the words between the staves');
  // a line whose height does not come back the same after being written out
  start([[72, 0, 4], [74, 16, 4]]);
  R(`_ccS.pd.p.words = [{ t: 0, w: 'Glo-' }, { t: 16, w: 'ria' }]; GEO.sys[0].w = 135.0455; GEO.sys[1].w = 1022.897; PH.__geo = GEO;
    var WG = { innerHTML: '', querySelectorAll: function() { var out = []; WG.innerHTML.replace(/data-wt="([^"]*)" x="([^"]*)" y="([^"]*)"/g, function(a, t, x, y) { out.push({ getAttribute: function(k) { return { 'data-wt': t, x: x, y: y }[k]; }, getComputedTextLength: function() { return 20; } }); }); return out; }, insertAdjacentHTML: function() {} };
    PH.querySelector = function(q) { return q === '.cc-st-ws' ? WG : q === '.cc-st-gh' ? GH : OV; };`);
  const ys = () => (R('WG.innerHTML').match(/ y="[^"]*"/g) || []).join('');
  R('_ccStWords(PH)'); const first = ys(); R('_ccStWords(PH)');
  check('drawn again they stay on their own lines (one lost a hair in the writing, and all its words went to the first)', [(1022.897 + 4) - 4 === 1022.897, ys() === first, J(R('PH.__geo.words.map(function(k) { return k.sys; })'))], [false, true, [0, 1]]);

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
});
