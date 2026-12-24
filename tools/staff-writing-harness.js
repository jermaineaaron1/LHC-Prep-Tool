'use strict';
// Regression harness: a written-out passage written straight on the staff
// (2026-12-23).
//
// WHY THIS EXISTS
// The operator, an arrow drawn to the staves over the note grid: "would be
// good if I can write out the notes directly on the staff instead of putting
// it in the grid". A click on a line or space writes a note there; a note is
// clicked to change it, or dragged. abcjs only draws the music, so where a
// click is comes from the drawing: a voice of invisible rests gives every
// beat a place across the page, the staves' heights give the lines.
//
// So this checks, by running the shipped code:
//   1. the note on a line: the key's own, the sign in force in the bar, a
//      sign given, and a spelling that is kept (F sharp, never G flat);
//   2. the music drawn to be written on: a slot for every place, so many
//      bars a line, every notehead known, the reading page's music unchanged;
//   3. where a point is: the staff, the line, the beat, the count under it;
//   4. writing: a note, a chord joined, a note there already chosen, a drag,
//      a line up or down, a sign, the length buttons, Undo's steps;
//   5. the gestures: a mouse, a finger's tap, held to aim, a swipe left alone;
//   6. what the drawing is read for, and the wiring.
//
// USAGE
//   node tools/staff-writing-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: the staff cannot be written on');
  check('ABSENT: the note on a line', /function passOnStaff\(p, K, h, step, t, alt, skip\)/.test(SRC), false);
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
const pass = (notes, o) => C.normPass(Object.assign({ meter: '4/4', bars: 2, notes: notes || [] }, o || {}));
// lines and spaces: middle C 28; the treble staff E30 G32 B34 D36 F38; the bass G18 B20 D22 F24 A26
const E4 = 30, F4 = 31, B4 = 34, C5 = 35, D5 = 36, F5 = 38, G2 = 18;

section('1. the note on a line');
{
  const F = T(() => C.passKey('F')), D = T(() => C.passKey('D')), Cc = T(() => C.passKey('C'));
  check('middle C, the treble staff\'s bottom line, the bass staff\'s', T(() => [C.passStep(60, Cc), C.passStep(64, Cc), C.passStep(43, Cc)]), [28, 30, 18]);
  const on = (p, K, h, step, t, alt, skip) => T(() => { const q = C.passOnStaff(p, K, h, step, t, alt, skip); return q && [q.m, q.r]; });
  check('the key\'s own note: B flat on the middle line in F, F sharp on the top line in D', [on(pass(), F, 'r', B4, 0), on(pass(), D, 'r', F5, 0)], [[70, 0], [78, 0]]);
  check('a sign given: a sharp, a natural, a flat', [on(pass(), F, 'r', F5, 0, 1), on(pass(), F, 'r', B4, 0, 0), on(pass(), Cc, 'r', B4, 0, -1)], [[78, 1], [71, 1], [70, -1]]);
  const p = pass([{ m: 78, s: 0, d: 2, h: 'r', r: 1 }]);
  check('a sign holds to the end of its bar, on its line, for its hand', [on(p, F, 'r', F5, 4), on(p, F, 'r', F4, 4), on(p, F, 'l', F5, 4)], [[78, 1], [65, 0], [77, 0]]);
  check('...and no further: the next bar is the key\'s again, and nothing before it', [on(p, F, 'r', F5, 16), on(pass([{ m: 78, s: 4, d: 2, h: 'r', r: 1 }]), F, 'r', F5, 0)], [[77, 0], [77, 0]]);
  check('...the last one given counts', on(pass([{ m: 78, s: 0, d: 2, h: 'r', r: 1 }, { m: 77, s: 4, d: 2, h: 'r' }]), F, 'r', F5, 8), [77, 0]);
  check('...a note being moved does not go by itself', on(p, F, 'r', F5, 4, null, 0), [77, 0]);
  check('off the keyboard there is no note', on(pass(), Cc, 'l', 4, 0), null);
  check('the spelling written is kept: F sharp in F, not the G flat the key leans to', T(() => [C.passName(78, F, 1), C.passName(78, F), C.passName(70, F)]), ['F#5', 'Gb5', 'Bb4']);
  check('...on the note as it is stored; nothing where there is none', T(() => J(pass([{ m: 78, s: 0, d: 2, h: 'r', r: 1 }, { m: 60, s: 0, d: 2, r: 9 }, { m: 62, s: 0, d: 2, r: 0 }]).notes).map(n => n.r === undefined ? '-' : n.r)), ['-', '-', 1]);
  check('...drawn so, and in another key raised still', T(() => { const n = { meter: '4/4', bars: 1, notes: [{ m: 78, s: 0, d: 4, h: 'r', r: 1 }] }; return [C.passAbc(n, 0, 'F').abc, C.passAbc(n, 2, 'G').abc].map(a => /\n([\^_=]*[a-g]4) /.exec(a)[1]); }), ['^f4', '^g4']);
  check('...in a chord too, each its own', /\n\[\^FA\]4 /.test(T(() => C.passAbc({ meter: '4/4', bars: 1, notes: [{ m: 69, s: 0, d: 4, h: 'r' }, { m: 66, s: 0, d: 4, h: 'r', r: 1 }] }, 0, 'F').abc) || ''), true);
}

section('2. the music drawn to be written on');
{
  const P = { meter: '4/4', bpm: 80, bars: 4, notes: [{ m: 72, s: 12, d: 8, h: 'r' }, { m: 76, s: 12, d: 8, h: 'r' }, { m: 48, s: 32, d: 4, h: 'l' }] };
  const A = T(() => C.passAbc(P, 0, 'C', { slot: 2, per: 2 })), R = T(() => C.passAbc(P, 0, 'C'));
  const abc = (A && A.abc) || '';
  check('a place for every 8th of every bar, each found in the text', T(() => [A.slots.length, A.slots.every(q => abc.charAt(q.c) === 'x'), A.slots[8].t, A.slots[31].t]), [32, true, 16, 62]);
  check('...on a staff of its own, last, never one with the notes', [/%%score \{R1 \| L1\} S$/m.test(abc), /\nV:S clef=none\nx2 x2 /.test(abc), A && A.voices], [true, true, 2]);
  check('two bars a line, in every voice', T(() => abc.split('V:').slice(1).map(v => v.split('\n').filter(l => /\|/.test(l)).length)), [2, 2, 2]);
  check('no tempo over it (a high note would push past it); the lines full width', [/^Q:/m.test(abc), /^%%stretchlast 1$/m.test(abc)], [false, true]);
  check('every notehead known by its note, line and beat; one tied on marked so', T(() => A.segs.map(g => [g.t, g.d, g.cont, g.h, g.ns.map(n => n.i + ':' + n.step)])), [[12, 4, false, 'r', ['0:35', '1:37']], [16, 4, true, 'r', ['0:35', '1:37']], [32, 4, false, 'l', ['2:21']]]);
  check('...where it stands in the text', T(() => A.segs.map(g => abc.slice(g.c, g.c + 2))), ['[c', '[c', 'C,']);
  check('the reading page\'s music is as it was: a tempo, one line, no third staff', [/^Q:1\/4=80$/m.test((R && R.abc) || ''), /V:S/.test((R && R.abc) || ''), R && R.slots === undefined], [true, false, true]);
  check('a bar the places do not divide ends in a short one (9/8 in quarters)', T(() => { const a = C.passAbc({ meter: '9/8', bars: 2, notes: [] }, 0, 'C', { slot: 4, per: 1 }); return a.slots.map(q => q.t); }), [0, 4, 8, 12, 16, 18, 22, 26, 30, 34]);
  check('the count under it: 4/4 in 16ths, 6/8 in 8ths, bar 2 from 1 again', T(() => [[0, 1, 2, 3, 4].map(t => C.passCount('4/4', t)).join(' '), [0, 2, 4, 6, 10].map(t => C.passCount('6/8', t)).join(' '), C.passCount('4/4', 16)]), ['1 e & a 2', '1 2 3 4 6', '1']);
  check('four bars a line on a desk, two in 16ths, one on a phone', T(() => [C.passPer('4/4', 2, 750), C.passPer('4/4', 1, 750), C.passPer('4/4', 2, 255)]), [4, 2, 1]);
  check('a length as a picture: a dotted half, an 8th, a 16th', T(() => [12, 2, 1].map(d => { const b = C.passBase(d); return b.b + (b.dot ? '.' : ''); })), ['8.', '2', '1']);
}

// A drawing: two lines of music, two bars... a step 4 units, staves 80 apart.
const U = 4;
const geoOf = (heads) => ({ u: U, W: 400, H: 500, y0: 0, heads: heads || [], byTick: {}, sys: [
  { r: 100, l: 180, b: 230, x0: 5, x1: 390, slots: [0, 2, 4, 6].map((t, i) => ({ t: t, x: 60 + i * 40 })) },
  { r: 350, l: 430, b: 480, x0: 5, x1: 390, slots: [16, 18, 20, 22].map((t, i) => ({ t: t, x: 60 + i * 40 })) }] });
const yOf = (h, step, sys) => (h === 'r' ? 100 : 180) + (sys ? 250 : 0) - (step - (h === 'r' ? 28 : 16)) * U;

section('3. where a point is');
{
  const g = geoOf(), at = (x, y) => T(() => { const a = C.staffAt(g, x, y); return a && (a.label ? 'count ' + a.t : [a.h, a.step, a.t, a.sys]); });
  check('a line, a space, the nearest beat', [at(62, yOf('r', B4)), at(95, yOf('r', C5) + 1), at(130, yOf('l', G2))], [['r', B4, 0, 0], ['r', C5, 2, 0], ['l', G2, 4, 0]]);
  check('between the staves: the nearer one\'s ledger lines', [at(60, yOf('r', 28)), at(60, yOf('l', 28))], [['r', 28, 0, 0], ['l', 28, 0, 0]]);
  check('the second line of music', at(180, yOf('r', F5, 1)), ['r', F5, 22, 1]);
  check('the count under the staff is not a note', at(100, 229), 'count 2');
  check('over the clef, or off the music, there is nothing', [at(20, yOf('r', B4)), at(60, 900)], [null, null]);
  const g2 = geoOf([{ i: 4, x: 60, y: yOf('r', B4), h: 'r', sys: 0 }]);
  const hit = (x, y, near) => T(() => C.staffHit(g2, x, y, near));
  check('a mouse on the note: that note; on the line next to it, not', [hit(63, yOf('r', B4) + 2), hit(60, yOf('r', C5)), hit(75, yOf('r', B4))], [4, -1, -1]);
  check('...a finger need not be so exact', hit(68, yOf('r', B4) + 6, true), 4);
  check('the place given back is on the line and the beat, for the note drawn there', T(() => { const a = C.staffAt(g, 64, yOf('r', B4) + 1); return [a.x, a.y]; }), [60, yOf('r', B4)]);
}

section('4. the changes');
{
  const K = T(() => C.passKey('F'));
  const op = (p, o) => T(() => { const r = C.passOp(p, o); const n = r.p.notes[r.sel]; return n ? [n.m, n.s, n.d, n.h, n.r === undefined ? 0 : n.r] : 'none'; });
  const p = pass([{ m: 78, s: 0, d: 4, h: 'r', r: 1 }, { m: 72, s: 8, d: 4, h: 'r' }]);
  check('put on a line: its spelling with it', op(pass(), { k: 'add', m: 78, s: 4, d: 2, h: 'r', r: 1 }), [78, 4, 2, 'r', 1]);
  check('moved to another line, beat and hand; its old sign gone', op(p, { k: 'put', i: 0, m: 53, r: 0, s: 6, h: 'l' }), [53, 6, 4, 'l', 0]);
  check('...where it lands on the same note, that one gives way', T(() => C.passOp(p, { k: 'put', i: 0, m: 72, r: 0, s: 8 }).p.notes.length), 1);
  check('moved a semitone on the grid: spelt afresh; an octave: as it was', [op(p, { k: 'move', i: 0, dm: 1, ds: 0 }), op(p, { k: 'move', i: 0, dm: 12, ds: 0 })], [[79, 0, 4, 'r', 0], [90, 0, 4, 'r', 1]]);
  check('a chord is joined at its own length; nothing struck, none', T(() => [C.passJoin(p, 'r', 0), C.passJoin(p, 'l', 0), C.passJoin(p, 'r', 2)]), [4, 0, 0]);
  void K;
}

// ---- the editor, run with what it reads stood in ----
const FNS = ['_ccPsLenName', '_ccPsLen', '_ccPsDo', '_ccPsUndo', '_ccPsAct', '_ccPsKey', '_ccPsEl', '_ccPsSegHtml', '_ccPsSpeedHtml', '_ccPsFootHtml',
  '_ccStPref', '_ccStPut', '_ccStNote', '_ccStGhost', '_ccStGhostHtml', '_ccStAt', '_ccStWould', '_ccStMoved', '_ccStDown', '_ccStMove', '_ccStUp', '_ccStPick', '_ccStWrite', '_ccStDrop',
  '_ccStStep', '_ccStSign', '_ccStBarHtml', '_ccStEditHtml', '_ccStGeo', '_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccPsShown', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName'];
const VARS = [(SRC.match(/  var _CC_LENS = [^\n]*/) || ['var _CC_LENS = [];'])[0], (SRC.match(/  var _CC_ST_KEY = [^\n]*/) || ['var _CC_ST_KEY = "", _ccStMem = "", _ccStD = null;'])[0], 'var _ccIns = null; function _ccNamesBtn() { return ""; } function _ccInsBtn() { return ""; } function _ccPsOrnHtml() { return ""; } function _ccStSlidesHtml() { return ""; }'];
function env() {
  const store = {};
  const e = {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, console,
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    navigator: {}, painted: 0, heard: [], timers: [], on: {}, focused: 0,
  };
  e.window = { lhcChords: C, addEventListener: (t, f) => { e.on[t] = f; }, removeEventListener: (t) => { delete e.on[t]; } };
  vm.createContext(e);
  vm.runInContext(`
    var _ccS = null, _ccNow = '';
    function _ccL() { return window.lhcChords; }
    function _ccSongOf() { return { id: 's1' }; }
    function _ccSteps() { return 0; }
    function _ccPaint() { painted++; }
    function _ccPsRedraw() { painted++; }
    function _ccPsHear(ms) { heard.push(ms.join('+')); }
    function _ccPsPlay() {}
    function _ccStop() {}
    function showToast() {}
    function setTimeout(f, ms) { timers.push({ f: f, ms: ms }); return timers.length; }
    function clearTimeout(i) { if (timers[i - 1]) timers[i - 1].f = null; }
  var ticks = 0; function setInterval() { return ++ticks; } function clearInterval() {}
    var document = { querySelector: function() { return null; } };
    var GH = { innerHTML: '' };
    // the music on the screen: a picture as large as its units, at the corner
    var PH = { __geo: null, focus: function() { focused++; }, closest: function(q) { return q === '[data-ps-music]' ? PH : null; },
      querySelector: function(q) { return q === '.cc-st-gh' ? GH : q === '.cc-st-ov' ? { getBoundingClientRect: function() { return { left: 0, top: 0, width: 400, height: 500 }; } } : null; } };
  ` + VARS.join('\n') + '\n' + FNS.map(n => fnOrStub(n)).join('\n'), e);
  return e;
}
const E = env();
const R = (code) => T(() => vm.runInContext(code, E));
const start = (notes, o) => {
  E.P0 = J(pass(notes, { meter: '4/4', bars: 2 })); E.OPT = o || {};
  R(`_ccS = { view: 'pedit', draft: { dirty: false }, pd: Object.assign({ p: P0, sel: -1, cur: 0, len: 2, dot: false, grid: 2, hand: 'auto', hist: [], fut: [], on: 'staff', K: _ccL().passKey('F'), pick: false }, OPT) }; _ccStD = null; heard.length = 0; timers.length = 0; GH.innerHTML = '';`);
  E.GEO = geoOf(); heads();
};
// the noteheads where the passage's notes are, as a redraw would leave them
const heads = () => {
  const ns = R('JSON.parse(JSON.stringify(_ccS.pd.p.notes))'), K = C.passKey('F'), g = geoOf();
  g.heads = ns.map((n, i) => { const sys = n.s >= 16 ? 1 : 0, q = g.sys[sys].slots.find(q => q.t === n.s); return q ? { i: i, x: q.x, y: yOf(n.h, C.passStep(n.m, K, n.r), sys), h: n.h, sys: sys } : null; }).filter(Boolean);
  E.GEO = g; R('PH.__geo = GEO');
};
const notes = () => R('_ccS.pd.p.notes.map(function(n) { return n.m + "@" + n.s + "x" + n.d + n.h + (n.r ? "r" + n.r : ""); })');
const ev = (type, h, step, t, kind, dy) => {
  const sys = t >= 16 ? 1 : 0, q = geoOf().sys[sys].slots.find(q => q.t === t);
  E.EV = { type: type, clientX: q.x, clientY: (h === 'n' ? 229 : yOf(h, step, sys)) + (dy || 0), pointerId: 1, pointerType: kind || 'mouse', button: 0, target: null, preventDefault: () => {} };
  if (type === 'pointerdown') return R('EV.target = PH; _ccStDown(EV)');
  if (E.on[type === 'pointercancel' ? 'pointercancel' : type]) E.on[type](E.EV);
};
const click = (h, step, t, kind) => { ev('pointerdown', h, step, t, kind); ev('pointerup', h, step, t, kind); heads(); };

section('5. writing on it');
{
  check('the staff is where a passage is written unless a device chose the grid', R('_ccStPref()'), 'staff');
  start([]);
  click('r', B4, 2);
  check('a click on the middle line at "1 &" writes the key\'s B flat there, an 8th, chosen, heard', [notes(), R('[_ccS.pd.sel, _ccS.pd.cur, _ccS.pd.pick, _ccS.draft.dirty]'), E.heard[0]], [['70@2x2r'], [0, 2, false, true], '70']);
  R(`_ccS.pd.len = 4;`);
  click('r', D5, 2);
  check('a note over one joins its chord, at the chord\'s length', notes(), ['70@2x2r', '74@2x2r']);
  click('r', D5, 4);
  check('...elsewhere the length chosen', notes()[2], '74@4x4r');
  click('r', D5, 4);
  check('a click on a note chooses it, and writes nothing', [notes().length, R('[_ccS.pd.sel, _ccS.pd.pick]')], [3, [2, true]]);
  click('l', G2, 0);
  check('the bass staff is the left hand', notes()[0], '43@0x4l');
  start([], { len: 16 });
  click('r', D5, 22);
  check('never past the last bar: the note is as long as the room', notes(), ['74@22x10r']);
  // the lengths: the next note's, or the note pressed
  start([{ m: 74, s: 0, d: 2, h: 'r' }]);
  const act = (a, v, k) => { E.B = { getAttribute: (n) => (n === (k || 'data-v') ? String(v) : null) }; R(`_ccPsAct('${a}', B)`); heads(); };
  R('_ccS.pd.sel = 0;');
  act('ps-len', 8);
  check('a length chosen after writing is the next note\'s', [notes()[0], R('_ccS.pd.len')], ['74@0x2r', 8]);
  click('r', D5, 0);
  act('ps-len', 4);
  check('...but a note pressed takes it, the next note\'s left alone', [notes()[0], R('_ccS.pd.len')], ['74@0x4r', 8]);
  R('_ccS.pd.pick = true;'); act('ps-dot', '');
  check('...and a dot', notes()[0], '74@0x6r');
  const bar = R('_ccStBarHtml(_ccS.pd, false)') || '';
  check('the buttons say whose they are, a picture each', [/>This note</.test(bar), /data-v="4" aria-pressed="true"/.test(bar), (bar.match(/class="cc-st-pic"/g) || []).length, />D5</.test(bar)], [true, true, 5, true]);
  R('_ccS.pd.sel = -1;');
  check('...the next note\'s when none is pressed', />Next note</.test(R('_ccStBarHtml(_ccS.pd, false)') || ''), true);
  // lines, signs
  start([{ m: 77, s: 0, d: 2, h: 'r' }], { sel: 0, pick: true });
  act('ps-sign', 1);
  check('a sharp on the note chosen: F sharp, spelt so', notes(), ['78@0x2rr1']);
  act('ps-mv', 1, 'data-dm');
  check('up is a line or space, in the key', notes(), ['79@0x2r']);
  R('_ccS.pd.sel = 0;'); act('ps-mv', -1, 'data-dm'); R('_ccS.pd.sel = 0;'); act('ps-sign', 0);
  check('...and down; its own natural is no change', [notes(), R('_ccS.pd.hist.length')], [['77@0x2r'], 3]);
  E.KEY = { key: 'ArrowUp', target: { tagName: 'DIV' }, preventDefault: () => {} };
  R('_ccS.pd.sel = 0; _ccPsKey(KEY)');
  check('the arrow keys too; on the grid a semitone', [notes(), (R(`_ccS.pd.on = 'grid'; _ccS.pd.sel = 0; _ccPsKey(KEY)`), notes())], [['79@0x2r'], ['80@0x2r']]);
  act('ps-on', 'grid');
  check('the staff or the grid, kept on the device', [R('_ccStPref()'), (act('ps-on', 'staff'), R('_ccStPref()'))], ['grid', 'staff']);
}

section('6. the gestures');
{
  start([{ m: 74, s: 0, d: 2, h: 'r' }]);
  ev('pointerdown', 'r', D5, 0); ev('pointermove', 'r', C5, 2); ev('pointermove', 'r', B4, 4);
  const gh = R('GH.innerHTML') || '';
  check('a note dragged: shown and named where it would land', [/Bb4 · 8th/.test(gh), /<ellipse/.test(gh), notes()], [true, true, ['74@0x2r']]);
  ev('pointerup', 'r', B4, 4); heads();
  check('...let go, moved there in one step', [notes(), R('_ccS.pd.hist.length')], [['70@4x2r'], 1]);
  check('...heard as it went; a line off, going to another beat, it keeps its own', E.heard.slice(0, 2), ['74', '70']);
  start([{ m: 78, s: 0, d: 2, h: 'r', r: 1 }]);
  ev('pointerdown', 'r', F5, 0); ev('pointermove', 'r', F5, 4); ev('pointerup', 'r', F5, 4);
  check('dragged along its own line it keeps its sign', notes(), ['78@4x2rr1']);
  start([{ m: 74, s: 0, d: 2, h: 'r' }]);
  ev('pointerdown', 'r', D5, 0); ev('pointermove', 'l', 24, 0); ev('pointerup', 'l', 24, 0);
  check('dragged to the other staff it is the other hand\'s', notes(), ['53@0x2l']);
  start([]);
  click('n', 0, 6);
  check('a click on the count moves the line, and writes nothing', [notes(), R('_ccS.pd.cur')], [[], 6]);
  // a finger
  start([]);
  ev('pointerdown', 'r', D5, 0, 'touch');
  check('a finger down writes nothing yet', notes(), []);
  ev('pointerup', 'r', D5, 0, 'touch'); heads();
  check('...a tap writes', notes(), ['74@0x2r']);
  start([]);
  ev('pointerdown', 'r', D5, 0, 'touch');
  E.timers.filter(t => t.f && t.ms < 500).forEach(t => t.f());
  check('held, it aims: the note is shown and heard', [R('_ccStD.held'), /D5 · 8th/.test(R('GH.innerHTML')), E.heard[0]], [true, true, '74']);
  ev('pointermove', 'r', F5, 2, 'touch'); ev('pointerup', 'r', F5, 2, 'touch');
  check('...and is written where it is let go', notes(), ['77@2x2r']);
  start([]);
  ev('pointerdown', 'r', D5, 0, 'touch'); ev('pointermove', 'r', D5, 0, 'touch', 30); ev('pointerup', 'r', D5, 0, 'touch', 30);
  check('a swipe is a scroll: nothing written, the hold let go', [notes(), E.timers.every(t => !t.f)], [[], true]);
  start([]);
  ev('pointerdown', 'r', D5, 0, 'touch'); ev('pointercancel', 'r', D5, 0, 'touch');
  check('...nor when the browser takes the finger', notes(), []);
  start([], { on: 'grid' });
  check('on the grid the staff is not written on', ev('pointerdown', 'r', D5, 0), false);
}

section('7. read off the drawing');
{
  check('abcjs starts the first thing after a bar line at the space before it: still found', R(`[_ccPsEl({ 9: 'a' }, { c: 10, c0: 10 }), _ccPsEl({ 8: 'b' }, { c: 10, c0: 10 }), _ccPsEl({ 10: 'c', 9: 'a' }, { c: 10, c0: 10 })]`), ['a', 'b', 'c']);
  // one line of two bars, a note after the bar line, its slots' staff third
  const A = T(() => C.passAbc({ meter: '4/4', bars: 2, notes: [{ m: 72, s: 16, d: 4, h: 'r' }] }, 0, 'C', { slot: 4, per: 4 }));
  const removed = [], sg = A.segs[0], attrs = {};
  const n = (c, x, type) => ({ el_type: type || 'note', startChar: c, abselem: { x: x, elemset: ['head'], notePositions: type ? null : [{ x: x + 4.9, y: 0 }] } });
  E.A = A; A.k = 2; A.p = { meter: '4/4', bars: 2 };
  E.TUNE = { lines: [{ staff: [{ voices: [[n(sg.c - 1, 200)]] }, { voices: [[]] }, { voices: [A.slots.map((q, i) => n(i === 4 ? q.c - 1 : q.c, 40 + i * 40)).concat([n(A.slots[4].c - 2, 190, 'bar')])] }] }],
    engraver: { staffgroups: [{ startx: 10, w: 380, staffs: [{ absoluteY: 60 }, { absoluteY: 131 }, { absoluteY: 202 }] }] } };
  E.BOX = { querySelector: () => ({ getAttribute: (k) => (k === 'width' ? '400' : '260'), setAttribute: (k, v) => { attrs[k] = v; }, querySelectorAll: (q) => [{ remove: () => removed.push(q.slice(0, 12)) }] }), removeAttribute: () => {} };
  const g = R('_ccStGeo(BOX, TUNE, A)');
  check('every place across, the bar line none', T(() => g.sys[0].slots.map(q => q.t)), [0, 4, 8, 12, 16, 20, 24, 28]);
  check('the note stands in line with its beat, on its line', T(() => [g.heads.length, g.heads[0].i, +(g.heads[0].x).toFixed(1), g.heads[0].y === 60 - 7 * 3.875]), [1, 0, 204.9, true]);
  check('the places\' own staff is taken out of the picture', [removed.includes('.abcjs-v2'), removed.length], [true, 2]);
  check('the first staff always as far down, whatever is over it', T(() => [g.y0, attrs.viewBox]), [-32, '0 -32 400 292']);
  check('lit as it plays, by its moment', T(() => g.byTick[16]), ['head']);

  section('8. the wiring');
  const mount = fnSrc('_ccPsMusicMount') || '', draw = fnSrc('_ccPsDraw') || '', edit = fnSrc('_ccPsEditHtml') || '', bind = fnSrc('_ccStBind') || '';
  check('the staff is what is written on unless the grid is chosen', [/on: _ccStPref\(\), tool: was && p\.notes\.length \? 'select' : 'write', many: null, K: K, pick: false/.test(fnSrc('_ccPsEdit') || ''), /if \(st\) return html \+ _ccStEditHtml\(D, touch\);/.test(edit)], [true, true]);
  check('a press on the sheet goes to the staff first', /if \(_ccLsDown\(e\) \|\| _ccStDown\(e\)\) return;/.test(fnSrc('_ccPrDown') || ''), true);
  check('a note written is drawn at once', /if \(st && ph\.__abc && window\.ABCJS\) \{ _ccPsDraw\(ph, A\); return; \}/.test(mount), true);
  check('...the same music only has its marks drawn again', /ph\.__A = A; if \(st\) _ccStPaint\(ph\); else _ccStReadPaint\(ph\); return;/.test(mount), true);
  check('no connection the first time: the grid offered', /data-cc-act="ps-on" data-v="grid">Write on the note grid/.test(draw), true);
  check('a finger aiming does not scroll the sheet: listened for before the touch', /addEventListener\('touchmove'[^\n]*_ccStD\.held[^\n]*passive: false/.test(bind), true);
  check('the tools stay over the staff, and one height, so it never moves between two clicks', [/\.cc-st-bar \{ position: sticky;/.test(SRC), /\.cc-st-bar \.cc-ps-sel \{ box-sizing: border-box; height: 48px;/.test(SRC)], [true, true]);
  check('the layer over the music takes no taps', /\.cc-st-ov \{[^}]*pointer-events: none;/.test(SRC), true);
  const ed = R(`_ccStEditHtml(_ccS.pd, false)`) || '';
  check('the staff\'s page: the staff, a bar more, a chord, a roll, a hold, Save', ['data-ps-music', 'ps-bars', 'ps-chord', 'data-v="roll"', 'data-v="hold"', 'ps-save'].every(x => ed.indexOf(x) > -1), true);
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(FNS.map(f => fnSrc(f) || '').join('') + bind), false);
}
console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
