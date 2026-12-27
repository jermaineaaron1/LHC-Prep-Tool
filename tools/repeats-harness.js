'use strict';
// Regression harness: repeat signs and their endings in written-out notes
// (2026-12-27).
//
// WHY THIS EXISTS
// The operator, of a songsheet scanned into notes: "Add the grace notes,
// crescendos and repeat signs to the scan too". A repeat is the one sign that
// changes what comes next: drawn and not played, the band turns the page while
// the app goes on; played and not drawn, nobody knows why it went back. And a
// bar put in before one, or taken out of it, must not leave it a bar off.
//
// So this checks, by running the shipped code:
//   1. what is kept: signs on bar lines, nothing else;
//   2. the order the bars are played in, endings and all;
//   3. the notes sounded, in time, each time round;
//   4. the music written: the signs in it, and every note still found in it;
//   5. bars put in and taken out, signs put round bars and taken off;
//   6. the drawing: which bar a line begins with, the brackets, a sign pressed;
//   7. played: lit each time round.
// The page's own buttons are tools/sheet-music-lasso-harness.js's; reading
// them off a sheet is tools/songsheet-read-harness.js's.
//
// USAGE
//   node tools/repeats-harness.js [path/to/file.html] [--expect-broken]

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
function done() { console.log('\n' + passes + ' passed, ' + failures + ' failed'); process.exit(failures ? 1 : 0); }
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
const fnSrc = (name) => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: a repeat is nothing');
  check('nothing says what order bars are played in', /function passOrder\(/.test(SRC), false);
  done();
}

const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const PRE = [sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;'].concat(['lhcChordAscii', 'isChordToken', 'isChordLineGlobal'].map(n => sliceFrom(new RegExp('^function ' + n + '\\s*\\(')) || '')).join('\n');
const G = { window: {}, console };
vm.createContext(G); vm.runInContext(PRE, G); vm.runInContext(ENGINE, G);
const L = G.window.lhcChords, J = (x) => JSON.parse(JSON.stringify(x));

// Bars of four crotchets, each bar a note of its own: bar 0 is C, 1 is D...
const NOTE = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76], bar = (n) => n * 16;
const from = (t) => ({ t: bar(t), k: 'from' }), back = (t, n) => Object.assign({ t: bar(t), k: 'back' }, n ? { n } : null), end = (a, z, w) => ({ t: bar(a), e: bar(z), k: 'end', w });
const P = (bars, rep, o) => {
  const notes = [];
  for (let b = 0; b < bars; b++) for (let k = 0; k < 4; k++) if (!(o && o.pick && !b && k < 3) && !(o && o.gap === b && k === 3)) notes.push({ m: NOTE[b], s: bar(b) + k * 4, d: 4, h: 'r' });
  return J(L.normPass(Object.assign({ id: 'p', name: 'Verse', at: 'v#1', meter: '4/4', bpm: 120, bars, notes, marks: [], step: 0, rep }, o)));
};
const signs = (p) => (p.rep || []).map(x => x.k + x.t / 16 + (x.e ? '-' + x.e / 16 + ' ' + x.w : '') + (x.n ? 'x' + x.n : '')).join(', ');
const way = (p, at) => T(() => L.passOrder(p, at)).map(q => q.a / 16 + '-' + q.b / 16 + (q.n > 1 ? ' (' + q.n + ')' : '')).join(' ');
const TWO = [from(1), end(3, 4, '1.'), back(4), end(4, 5, '2.')];

section('1. what is kept');
check('the signs, in the order they stand', signs(P(6, [end(4, 5, '2.'), back(4), from(1), end(3, 4, '1.')])), 'from1, end3-4 1., back4, end4-5 2.');
check('nothing off a bar line, past the end, or that is no sign', signs(P(4, [{ t: 5, k: 'from' }, back(9), from(4), back(0), { t: 16, k: 'go' }, null, { k: 'back' }])), '');
check('each once', signs(P(4, [from(1), from(1), back(3), back(3)])), 'from1, back3');
check('a bracket is as long as there are bars, and says which time', signs(P(4, [end(2, 9, ' 1. <b>'), end(3, 4, ''), end(1, 1, '1.')])), 'end2-4 1.');
check('three times, when it says so; twice is what it is', signs(P(4, [back(2, 3), back(4, 2)])), 'back2x3, back4');
check('a part with none says nothing of them', 'rep' in P(4), false);
check('it is still there after the book is read again', signs(J(L.book({ cards: [], pass: [P(6, TWO)] })).pass[0]), signs(P(6, TWO)));

section('2. the order the bars are played in');
check('none: straight through, in one', way(P(4)), '0-4');
check('back to the start', way(P(4, [back(2)])), '0-2 0-2 (2) 2-4');
check('back to where it begins', way(P(6, [from(2), back(4)])), '0-4 2-4 (2) 4-6');
check('three times', way(P(4, [from(0), back(2, 3)])), '0-2 0-2 (2) 0-2 (3) 2-4');
check('a first and a second ending', way(P(6, TWO)), '0-4 1-3 (2) 4-5 (2) 5-6');
check('one ending for two times, another for the third', way(P(5, [from(0), end(2, 3, '1, 2.'), back(3), end(3, 4, '3.')])), '0-3 0-3 (2) 0-2 (3) 3-4 (3) 4-5');
check('...said as 1-2', way(P(5, [from(0), end(2, 3, '1-2.'), back(3), end(3, 4, '3.')])), '0-3 0-3 (2) 0-2 (3) 3-4 (3) 4-5');
check('three endings, each its own way back', way(P(5, [from(0), end(1, 2, '1.'), back(2), end(2, 3, '2.'), back(3), end(3, 4, '3.')])), '0-2 0-1 (2) 2-3 (2) 0-1 (3) 3-4 (3) 4-5');
check('one after another', way(P(6, [from(0), back(2), from(2), back(4)])), '0-2 0-2 (2) 2-4 2-4 (2) 4-6');
check('a second that does not say where it begins, begins after the first', way(P(6, [back(2), back(4)])), '0-2 0-2 (2) 2-4 2-4 (2) 4-6');
check('begun in the middle: the rest of that time, then again', way(P(6, [from(1), back(4)]), 36), '2.25-4 1-4 (2) 4-6');
check('begun in the second ending: on, not back', way(P(6, TWO), 64), '4-5 (2) 5-6');
check('a sign that only begins one is not played', way(P(4, [from(2)])), '0-4');
check('signs that make no sense do not go on for ever', T(() => L.passOrder(P(3, [from(0), end(0, 3, '9.'), back(3)])).length < 40));
check('back to an upbeat: struck in the last beat, where that is silent', way(P(4, [back(3)], { pick: 4, gap: 2 })), '0.75-2.75 0.75-3 (2) 3-4');
check('...after it, where it is not', way(P(4, [back(3)], { pick: 4 })), '0.75-3 0.75-3 (2) 3-4');

section('3. sounded, each time round');
{
  const p = P(6, TWO), ev = T(() => L.passEvents(p, 0)), heads = ev.filter((e, i) => i % 4 === 0);
  check('every bar in its order, two seconds each', heads.map(e => e.m + '@' + e.at), ['60@0', '62@2', '64@4', '65@6', '62@8', '64@10', '67@12', '69@14']);
  check('how long it all takes', T(() => L.passSecs(p)), 16);
  check('...as it always was without any', [T(() => L.passSecs(P(6))), T(() => L.passEvents(P(6), 0)).length], [12, 24]);
  const held = P(4, [back(2)], { notes: [{ m: 60, s: 0, d: 16, h: 'r' }, { m: 62, s: 16, d: 32, h: 'r' }, { m: 64, s: 48, d: 16, h: 'r' }] });
  check('held over the way back, it stops there; on the last time it goes on', T(() => L.passEvents(held, 0)).filter(e => e.m === 62).map(e => [e.at, e.len]), [[2, 2], [6, 2]]);
  const g = P(4, [back(2)]); g.notes[4].g = [61]; g.notes.push({ m: 48, s: 0, d: 16, h: 'l' }, { m: 52, s: 0, d: 16, h: 'l' }); g.marks = [{ t: 0, k: 'roll' }];
  const e2 = T(() => L.passEvents(L.normPass(g), 0));
  check('its grace notes and its rolled chords too, both times', [e2.filter(e => e.gr).map(e => e.at.toFixed(3)), e2.filter(e => e.m === 52).map(e => e.at.toFixed(3))], [['1.925', '5.925'], ['0.035', '4.035']]);
  check('twice as fast, half as long', T(() => L.passSecs(p, { speed: 2 })), 8);
  check('from the middle of it', [T(() => L.passSecs(p, { from: 32 })), T(() => L.passEvents(p, 0, { from: 32 }))[0].m], [12, 64]);
}

section('4. written as music');
{
  const p = P(6, TWO), A = T(() => L.passAbc(p, 0, 'C', { slot: 0, per: 2 })), body = A.abc.split('\n').filter(l => /\|/.test(l) && !/^%%/.test(l));
  check('its signs at their bar lines, on every staff alike', body.map(l => (l.match(/:?\|[:\]]?|::/g) || []).join(' ')), ['|: |', '| :|', '| |]', '|: |', '| :|', '| |]', '|: |', '| :|', '| |]']);
  check('one that opens a line of music comes after its clef', T(() => L.passAbc(P(4, [from(2), back(4)]), 0, 'C', { slot: 0, per: 2 })).abc.split('\n').filter(l => /^\|: /.test(l)).length, 3);
  check('...and one at the very start', /V:R1[^\n]*\n\|: C4/.test(T(() => L.passAbc(P(2, [from(0), back(2)]), 0, 'C', { slot: 0, per: 2 })).abc));
  check('ending there, it ends with the sign and not the last bar line', [/:\|\n/.test(T(() => L.passAbc(P(2, [back(2)]), 0, 'C', { slot: 0, per: 2 })).abc), /\|\]/.test(T(() => L.passAbc(P(2, [back(2)]), 0, 'C', { slot: 0, per: 2 })).abc)], [true, false]);
  check('one ends where the next begins', /::/.test(T(() => L.passAbc(P(4, [from(0), back(2), from(2), back(4)]), 0, 'C', { slot: 0, per: 4 })).abc));
  const at = (q) => A.abc.slice(q.c).match(/^[\^_=]?[A-Ga-g][,']*4/) ? 1 : 0;
  check('every note is still found where it is said to be in the text', [A.marks.length, A.marks.map(at).reduce((a, b) => a + b, 0)], [24, 24]);
  check('with no signs, the text is what it was', T(() => L.passAbc(P(2), 0, 'C', { slot: 0, per: 2 })).abc.split('\n').filter(l => /C4/.test(l)), ['C4 C4 C4 C4 | D4 D4 D4 D4 |]']);
}

section('5. bars put in and out, signs put on and off');
{
  const p = P(6, TWO), go = (op, q) => { const r = T(() => L.passOp(q || p, op).p); return r.bars ? signs(r) : r; };
  check('a bar put in before it: all of it a bar later', go({ k: 'insbars', b: 0, n: 1 }), 'from2, end4-5 1., back5, end5-6 2.');
  check('put in inside it: it is longer', go({ k: 'insbars', b: 2, n: 1 }), 'from1, end4-5 1., back5, end5-6 2.');
  check('put in at its start: before it. At its end: after it', [go({ k: 'insbars', b: 1, n: 1 }, P(4, [from(1), back(3)])), go({ k: 'insbars', b: 3, n: 1 }, P(4, [from(1), back(3)]))], ['from2, back4', 'from1, back3']);
  check('its first bar taken out: it begins with the next', go({ k: 'delbars', b: 1, n: 1 }), 'from1, end2-3 1., back3, end3-4 2.');
  check('an ending taken out takes its bracket', go({ k: 'delbars', b: 4, n: 1 }), 'from1, end3-4 1., back4');
  check('all of it taken out: nothing left of it', go({ k: 'delbars', b: 1, n: 2 }, P(4, [from(1), back(3)])), '');
  check('begun before the bar line: it all goes a bar on', go({ k: 'pick', n: 4 }), 'from2, end4-5 1., back5, end5-6 2.');
  check('put round bars', go({ k: 'rep', b: 1, n: 3, v: 'both' }, P(6)), 'from1, back4');
  check('...again, a bar longer: the old ones are not left inside it', go({ k: 'rep', b: 1, n: 4, v: 'both' }, P(6, [from(1), back(4)])), 'from1, back5');
  check('one sign at a time', [go({ k: 'rep', b: 2, n: 1, v: 'from' }, P(6)), go({ k: 'rep', b: 2, n: 1, v: 'back' }, P(6))], ['from2', 'back3']);
  check('a first ending goes back by itself; the second does not', [go({ k: 'rep', b: 3, n: 1, v: '1' }, P(6, [from(1)])), go({ k: 'rep', b: 4, n: 1, v: '2' }, P(6, [from(1), end(3, 4, '1.'), back(4)]))], ['from1, end3-4 1., back4', 'from1, end3-4 1., back4, end4-5 2.']);
  const two = P(9, TWO.concat([from(6), back(8)]));
  check('taken off from any bar of it, all of it goes, and the next one stays', [go({ k: 'rep', b: 2, n: 1, v: 'off' }, two), go({ k: 'rep', b: 4, n: 1, v: 'off' }, two), go({ k: 'rep', b: 7, n: 1, v: 'off' }, two), go({ k: 'rep', b: 0, n: 1, v: 'off' }, two)], ['from6, back8', 'from6, back8', signs(p), signs(two)]);
  check('one that has no beginning said is known from the start', T(() => L.repOf(P(4, [back(3)]), bar(1), bar(2)).length), 1);
  check('one sign alone', go({ k: 'rep', x: { k: 'end', t: bar(3) } }), 'from1, back4, end4-5 2.');
  check('the notes chosen stay chosen', T(() => J(L.passOp(p, { k: 'rep', is: [4, 5], b: 1, n: 1, v: 'back' }).sels)), [4, 5]);
}

section('6. on the drawing');
const U = 3.875;
// two lines of music, three bars in each
const geo = () => ({ u: U, W: 400, sys: [0, 1].map(j => ({ r: 100 + j * 200, l: 170 + j * 200, top: 40 + j * 200, foot: 180 + j * 200, x0: 10, x1: 390, bars: [150, 270, 390], b0: j * 3, nb: 3, t1: bar(3 + j * 3), v: 48 + j * 200 })), at: [0, 1].map(j => [0, 1, 2].map(k => ({ t: bar(j * 3 + k), x: [54, 164, 284][k] }))) });
{
  const p = P(6, [from(1), end(2, 4, '1.'), back(4), end(4, 5, '2.')]), g = geo(), E = T(() => J(L.repEnds(g, p)));
  check('a bracket over the end of a line goes on in the next: its number once, shut where it goes back', E.map(q => [q.w, q.sys, q.x0, q.x1, q.on, q.off]), [['1.', 0, 273, 387, true, false], ['1.', 1, 43, 147, false, true], ['2.', 1, 153, 267, true, false]]);
  const at = (x, y, near) => { const q = T(() => L.repAt(g, p, x, y, near)); return q && q.k ? q.k + q.t / 16 : q; };
  check('a sign pressed, a bracket pressed; elsewhere, none', [at(151, 100), at(152, 330), at(330, 48), at(210, 100), at(151, 20)], ['from1', 'back4', 'end2', null, null]);
  check('a finger has more room', [at(163, 100), at(163, 100, true)], [null, 'from1']);
  check('a part with none has none to press', T(() => L.repAt(g, P(6), 151, 100)), null);
}
{
  // measured off the drawing: abcjs's own shapes, stood in for
  const Q = P(4, [from(2), end(3, 4, '1.'), back(4)], { notes: [{ m: 60, s: 0, d: 4, h: 'r' }, { m: 62, s: 32, d: 4, h: 'r' }] }), A = T(() => L.passAbc(Q, 0, 'C', { slot: 0, per: 2 }));
  const env = { lhc: L, Math, String, parseFloat, Array, Object, document: {} }; vm.createContext(env);
  vm.runInContext('function _ccL() { return lhc; }\n' + ['_ccStGeo', '_ccStReach', '_ccPsEl'].map(fnOrStub).join('\n'), env);
  const n = (c, x) => ({ el_type: 'note', startChar: c, abselem: { x, w: 8, top: 8, bottom: 0, elemset: [], notePositions: [{ x: x + 4.9, y: 0 }] } }), bl = (x, type) => ({ el_type: 'bar', type: type || 'bar_thin', abselem: { x } });
  const staffs = (r) => [{ voices: [r] }, { voices: [[]] }];
  env.TUNE = { lines: [{ staff: staffs([n(A.segs[0].c, 60), bl(200), bl(390)]) }, { staff: staffs([bl(50, 'bar_left_repeat'), n(A.segs[1].c, 80), bl(220), bl(390, 'bar_right_repeat')]) }], engraver: { staffgroups: [0, 300].map(y => ({ startx: 10, w: 380, staffs: [{ absoluteY: 80 + y }, { absoluteY: 180 + y }, { absoluteY: 260 + y }] })) } };
  env.BOX = { querySelector: () => ({ getAttribute: (k) => (k === 'width' ? '400' : '600'), setAttribute() {}, querySelectorAll: () => [] }), removeAttribute() {} };
  A.k = 1; A.read = true; A.p = Q; env.A = A;
  const g = T(() => vm.runInContext('_ccStGeo(BOX, TUNE, A)', env));
  check('the sign that opens a line of music is not a bar line: its bars are still counted right', T(() => g.sys.map(S => [S.b0, S.nb])), [[0, 2], [2, 2]]);
  check('room over a line for its brackets, and only where there are any', T(() => g.sys.map(S => S.v != null)), [false, true]);
  check('...over the notes and the names, inside what is drawn', T(() => g.sys[1].v < g.sys[1].r - 11 * U && g.sys[1].v > g.sys[1].top), true);
}
{
  const env = { lhc: L, escapeHtml: (s) => String(s).replace(/</g, '&lt;') }; vm.createContext(env);
  vm.runInContext('function _ccL() { return lhc; } function _ccStNote() { return ""; }\n' + fnOrStub('_ccStMarksHtml'), env);
  env.g = Object.assign(geo(), { words: [], heads: [] }); env.p = P(6, [from(1), end(2, 4, '1.'), back(4), end(4, 5, '2.')]);
  const html = T(() => vm.runInContext('_ccStMarksHtml(g, p)', env)), paths = html.match(/<path class="cc-st-en" d="[^"]*"/g) || [];
  check('drawn: a hook where each begins, one where it shuts, its number by it', [paths.length, paths.map(q => (q.match(/V/g) || []).length), html.match(/class="cc-st-ew"[^>]*>[^<]*/g).map(q => q.split('>')[1])], [3, [1, 1, 1], ['1.', '2.']]);
}

section('7. played');
{
  const timers = [], lit = [], started = [], env = { lhc: L, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, Math, Object, console }; vm.createContext(env);
  env.ctx = { currentTime: 10, createBufferSource: () => ({ connect() {}, start: (t) => started.push(t), stop() {}, playbackRate: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }), createGain: () => ({ connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } }) };
  vm.runInContext('var _ccVoices = [], _ccTimers = [], _ccNow = "", _ccOut = {}, lit = []; function _ccL() { return lhc; } function _ccBuf() { return {}; } function _ccMarkNow() {} function _ccPsLight(t) { lit.push(t); } function _ccPrFollow() {}\n' + fnOrStub('_ccPsSound'), env);
  env.p = P(6, TWO); const last = T(() => vm.runInContext('_ccPsSound(ctx, p, 0, {}, "x", 10)', env));
  timers.sort((a, b) => a.ms - b.ms).forEach(t => t.f());
  check('every note of every time is sounded', [started.length, last], [32, 16]);
  check('and lit as it is struck, the second time too', J(env.lit).filter((t, i) => i % 4 === 0).map(t => t / 16), [0, 1, 2, 3, 1, 2, 4, 5]);
}
done();
