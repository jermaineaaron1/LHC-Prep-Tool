'use strict';
// Regression harness: notes chosen on the sheet music with a box, then taken
// out, changed, transposed, or copied somewhere else; a chord name or a word
// typed on the page, and in the songbook; a part's alternatives (2026-12-24).
//
// WHY THIS EXISTS
// The operator, a loop drawn round a run on the page of a song written out in
// full: "I want to be able to select a range of notes (lasso over) once
// selected I want to be able to delete them or edit them or copy and paste
// them to another bar or in between bars". A bar put in between two moves
// everything after it -- words, chord names, signs -- and a paste puts notes
// where others are; done wrongly it quietly ruins a page somebody will play
// from, and it is saved for everyone who sings the song.
//
// The same day: "I want a standard box lasso ... if the user drags back
// smaller, the box will become smaller too", "transpose up and down the stave
// the selected notes, transpose the chord symbols as well", "edit the chord
// symbols and lyrics and make sure the changes reflect in the songbook in all
// views", and "keep an alternative line for each of the sections". What is
// typed goes into the words a congregation reads off the wall: a wrong line of
// this puts somebody else's word there.
//
// So this checks, by running the shipped code on an invented song:
//   1. which notes, names and words a box on the music holds;
//   2. where a tap on it falls: a beat, or between two bars;
//   3. notes put in at a beat, in place of what was there or with it;
//   4. bars put in and taken out, and all that goes with them -- and with
//      notes that are copied: their words, names and signs;
//   5. the page: choosing, copying, Undo, another key, the keys;
//   6. a mouse, a finger, two fingers;
//   7. what is saved, where, and what is never written over;
//   8. transposed: by the button, by pulling them, the names with them;
//   9. typed on the notes, written in the songbook's lines;
//  10. typed on the page: the field, the songbook, Undo, a save refused;
//  11. a part's alternatives;
//  12. leaving it with notes not saved, and the rest of the wiring.
//
// USAGE
//   node tools/sheet-music-lasso-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: the sheet music is only read');
  check('ABSENT: the names and words in a box', /function saysIn\(/.test(SRC), false);
  check('ABSENT: what is typed written in the songbook', /function passBack\(/.test(SRC), false);
  check('ABSENT: a part\'s alternatives', /function altUse\(/.test(SRC), false);
  check('ABSENT: bars put in between two', /op\.k === 'insbars'/.test(SRC), false);
  check('ABSENT: choosing on the page', /function _ccLsDown\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));
const base = { window: {}, console, Math, JSON, Object, Array, String, Number, isFinite, parseInt, parseFloat, RegExp, Int32Array, Uint8Array, Float64Array };
vm.createContext(base);
vm.runInContext(PRE + '\n' + ENGINE, base);
const L = base.window.lhcChords;
const T = (f) => { try { return J(f()); } catch (e) { return 'threw: ' + e.message; } };

// ---- an invented part: four bars of 4/4, a low note a bar held through it,
// a tune in crotchets over it
const TUNE = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 72, 71, 67, 65, 62];
const N = (s) => s.map(x => { const m = /^([lr])(\d+)@([\d.]+)\/([\d.]+)$/.exec(x); return { h: m[1], m: +m[2], s: +m[3], d: +m[4] }; });
const show = (p, a, z) => p.notes.filter(n => n.s >= (a || 0) && n.s < (z == null ? 1e9 : z)).map(n => n.h + n.m + '@' + Math.round(n.s * 100) / 100 + '/' + Math.round(n.d * 100) / 100).join(' ');
const P = (o) => L.normPass(Object.assign({
  id: 'v', name: 'Verse (bars 1\u20134)', at: 'verse 1#1', meter: '4/4', bpm: 90, bars: 4, step: 0,
  notes: TUNE.map((m, i) => ({ m, s: i * 4, d: 4, h: 'r' })).concat([41, 36, 41, 36].map((m, i) => ({ m, s: i * 16, d: 16, h: 'l' }))),
  words: 'One by one the lanterns glow ,'.split(' ').slice(0, 6).map((w, i) => ({ t: i * 8, w })),
  over: [{ t: 0, w: 'F' }, { t: 16, w: 'C' }, { t: 32, w: 'F' }, { t: 48, w: 'C7' }],
  dyn: [{ t: 0, w: 'p' }, { t: 24, w: '<', e: 40 }, { t: 48, w: 'f' }], marks: [{ t: 32, k: 'roll' }]
}, o || {}));
const PICK = { pick: 4, notes: P().notes.filter(n => n.s >= 12), words: [], over: [], dyn: [], marks: [] };
// how it stands on a page: two lines of two bars. A crotchet is 20 across
const U = 4;
const geoOf = (p, per) => {
  const bar = L.passBar(p.meter), sys = [], heads = [], at = [], n = per || 2;
  for (let j = 0; j * n < p.bars; j++) {
    const b0 = j * n, b1 = Math.min(p.bars, b0 + n), top = 40 + j * 200, r = top + 50, l = r + 80, x = (t) => 60 + (t - b0 * bar) * 5 + (Math.floor((t - b0 * bar) / bar)) * 20;
    sys.push({ x0: 10, x1: 60 + (b1 - b0) * (bar * 5 + 20), r, l, top, foot: l + 40, t1: b1 * bar, b0, nb: b1 - b0, bars: Array.from({ length: b1 - b0 }, (_, k) => 60 + (k + 1) * (bar * 5 + 20) - 17) });
    const ts = {};
    p.notes.forEach((k, i) => { if (k.s < b0 * bar || k.s >= b1 * bar) return; ts[k.s] = x(k.s); heads.push({ i, t: k.s, sys: j, h: k.h, x: x(k.s), y: k.h === 'r' ? r - (k.m - 60) * 1.5 : l - (k.m - 40) }); });
    at.push(Object.keys(ts).map(Number).sort((a, b) => a - b).map(t => ({ t, x: ts[t] })));
  }
  // the names over them, and the words between the staves
  const where = (t) => { const j = sys.findIndex((S, q) => t < S.t1); return { sys: j, x: 60 + (t - j * n * bar) * 5 + Math.floor((t - j * n * bar) / bar) * 20 }; };
  sys.forEach((S, j) => { S.o = S.top + 10; S.w = S.r + 40; S.slots = []; });
  const marks = { over: (p.over || []).filter(k => k.w).map(k => { const a = where(k.t); return { t: k.t, sys: a.sys, x: a.x - 4, x1: a.x - 4 + 7 * k.w.length, w: k.w }; }) };
  // the rests the engine says are drawn, over the staff's middle
  const rests = T(() => L.passAbc(p, p.step || 0, 'C', { slot: 0 }).rests.map(q => { const a = where(q.t), S = sys[a.sys], y = (q.h === 'r' ? S.r : S.l) - 4 * U; return Object.assign({}, q, { sys: a.sys, x0: a.x - 4, x1: a.x + 4, y0: y - 7.5, y1: y + 7.5 }); }));
  return { u: U, W: 500, y0: 0, H: 240 * sys.length, sys, heads, rests: Array.isArray(rests) ? rests : [], at, marks, words: (p.words || []).map(k => Object.assign({ t: k.t, w: 0 }, where(k.t))) };
};
const names = (p, is) => is.map(i => p.notes[i].h + p.notes[i].m + '@' + p.notes[i].s).join(' ');

section('1. which notes, names and words a box on the music holds');
{
  const p = P(), g = geoOf(p), x = (t) => 60 + t * 5 + (t >= 16 ? 20 : 0), box = (a, b, c, d, by) => names(p, T(() => L.staffBox(g, a, b, c, d, by)));
  check('from corner to corner, whichever corner it is begun at', [box(x(3), 60, x(9), 100), box(x(9), 100, x(3), 60), box(x(3), 100, x(9), 60)], ['r62@4 r64@8', 'r62@4 r64@8', 'r62@4 r64@8']);
  check('smaller again, fewer', [box(x(3), 60, x(13), 100), box(x(3), 60, x(5), 100)], ['r62@4 r64@8 r65@12', 'r62@4']);
  check('a head its edge just misses is in it', [box(x(4) + 2, 60, x(9), 100, 3), box(x(4) + 5, 60, x(9), 100, 3), box(x(4) + 2, 60, x(9), 100)], ['r62@4 r64@8', 'r64@8', 'r64@8']);
  check('both hands, over a bar line', box(x(14), 40, x(21), 175), 'l36@16 r67@16 r65@20');
  check('nothing in it, nothing chosen', T(() => L.staffBox(g, 300, 5, 320, 20, 3)), []);
  const tied = geoOf(p); tied.heads.push(Object.assign({}, tied.heads.find(h => h.t === 4), { x: x(4) + 3 }));
  check('a note drawn twice (tied over a bar line) is one', names(p, T(() => L.staffBox(tied, x(4) - 5, 60, x(4) + 6, 100))), 'r62@4');
  const says = (l) => (l || []).map(s => s.k + '@' + s.t).join(' '), at = (a, b, near) => { const s = T(() => L.sayAt(g, p, a, b, near)); return s && s.k + '@' + s.t; };
  check('a chord name, a word, under the pointer', [at(x(16), 46), at(x(8), 130), at(x(8), 90)], ['over@16', 'word@8', null]);
  check('...as wide as it is written; a finger need not be so near', [at(x(0) + 14, 130), at(x(0) + 24, 130), at(x(4) - 1, 130, true)], ['word@0', null, 'word@0']);
  check('those in a box, in order', [says(T(() => L.saysIn(g, p, x(40), 60, x(0) - 9, 36))), says(T(() => L.saysIn(g, p, x(6), 120, x(26), 140)))], ['over@0 over@16', 'word@8 word@16 word@24']);
  check('...whichever corner it began at', says(T(() => L.saysIn(g, p, x(20), 140, x(0) - 9, 36))), 'over@0 word@0 word@8 over@16 word@16');
  check('...names and words together too', says(T(() => L.saysIn(g, p, x(0) - 9, 36, x(20), 140))), 'over@0 word@0 word@8 over@16 word@16');
  check('the handle: left of the first of them, half way down', T(() => { const k = L.gripAt(g, L.staffBox(g, x(3), 60, x(9), 180)); return [Math.round(k.x), k.sys, k.y > 80 && k.y < 90]; }), [Math.round(x(4)) - 26, 0, true]);
  check('...of nothing, none', T(() => L.gripAt(g, [])), null);
}

section('2. where a tap on it falls');
{
  const p = P(), g = geoOf(p), y = 90, at = (px, py, near, q) => { const a = T(() => L.readAt(q ? q.g : g, q ? q.p : p, px, py, near)); return a && [a.sys, a.b != null ? 'line ' + a.b : a.t]; };
  check('the bars of a line, from its own lines', T(() => L.readBars(g, p, 1)), { b0: 2, xs: [46, 143, 243] });
  check('on a note, its own place', at(80, 88), [0, 4]);
  check('...one set aside from its chord, still the chord\'s', (() => { const q = geoOf(p); q.heads.find(h => h.t === 4 && h.h === 'r').x += 8; return at(88.6, 87, false, { g: q, p }); })(), [0, 4]);
  check('between two notes, the half beat there', at(91, 140), [0, 6]);
  check('on a bar line, between its bars', [at(143, y), at(148, 170)], [[0, 'line 1'], [0, 'line 1']]);
  check('...a finger need not be so near', [at(154, 60, true), at(154, 60, false)], [[0, 'line 1'], [0, 16]]);
  check('before the first bar, and after the last', [at(43, y), at(243, 300)], [[0, 'line 0'], [1, 'line 4']]);
  check('the end of a line of music is the start of the next', [at(243, y), at(44, 300)], [[0, 'line 2'], [1, 'line 2']]);
  check('off the music: nowhere', [at(80, -20), at(80, 900)], [null, null]);
  const rest = P({ notes: TUNE.slice(0, 4).map((m, i) => ({ m, s: i * 4, d: 4, h: 'r' })), bars: 2 }), rg = geoOf(rest); rg.at[0].push({ t: 16, x: 205 });
  check('a bar with nothing in it: its rest, drawn in the middle, stands at its start', [at(160, y, false, { g: rg, p: rest }), at(205, y, false, { g: rg, p: rest })], [[0, 16], [0, 26]]);
  const six = P({ meter: '12/8', bars: 1, words: [], over: [], dyn: [], marks: [], notes: N(['r60@0/6', 'r62@6/6', 'r64@12/6', 'r65@18/6']) }), sg = geoOf(six, 1);
  check('in twelve eight, the quavers', T(() => L.readPlaces(sg, six, 0, 0)).map(q => q.t), [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]);
  const pk = P(PICK), pg = geoOf(pk);
  check('nothing goes in before a pickup', [T(() => L.readPlaces(pg, pk, 0, 0)).map(q => q.t), at(pg.at[0][0].x - 14, y, false, { g: pg, p: pk })[1]], [[12, 14], 12]);
  check('a place is drawn where it was tapped', [T(() => L.readX(g, p, { t: 6 })), T(() => L.readX(g, p, { b: 2, sys: 0 })), T(() => L.readX(g, p, { b: 2, sys: 1 })), T(() => L.readX(g, p, { b: 9 }))], [{ sys: 0, x: 90 }, { sys: 0, x: 243 }, { sys: 1, x: 46 }, null]);
}

section('3. notes put in at a beat');
{
  const p = P(), run = N(['r72@0/2', 'r74@2/2', 'r76@4/4']), op = (o) => T(() => L.passOp(p, Object.assign({ k: 'paste', notes: run, marks: [] }, o)));
  const over = op({ s: 20, over: true });
  check('in place of what that hand had there, as long as they last', show(over.p, 16, 32), 'l36@16/16 r67@16/4 r72@20/2 r74@22/2 r76@24/4 r62@28/4');
  check('...the other hand, the words and the names as they were', [over.p.words, over.p.over, over.p.bars], [p.words, p.over, 4]);
  check('...and they are the notes chosen', names(over.p, over.sels), 'r72@20 r74@22 r76@24');
  check('with the notes there', show(op({ s: 20 }).p, 16, 32), 'l36@16/16 r67@16/4 r65@20/4 r72@20/2 r74@22/2 r64@24/4 r76@24/4 r62@28/4');
  const held = T(() => L.passOp(P({ notes: N(['r60@0/16', 'l41@0/16']) }), { k: 'paste', s: 8, notes: run, over: true }).p);
  check('a note held into them ends where they begin, in that hand only', show(held), 'l41@0/16 r60@0/8 r72@8/2 r74@10/2 r76@12/4');
  check('a chord\'s roll goes with it', T(() => L.passOp(P({ notes: P().notes.filter(n => n.h === 'r') }), { k: 'paste', s: 32, notes: run, over: true }).p.marks), []);
  check('...not while something of it is left', op({ s: 32, over: true }).p.marks, [{ t: 32, k: 'roll' }]);
  check('both hands copied, both hands\' places', show(T(() => L.passOp(p, { k: 'paste', s: 16, notes: N(['r72@0/8', 'l48@0/8']), over: true }).p), 16, 32), 'l48@16/8 r72@16/8 r64@24/4 r62@28/4');
  check('past the last bar: more bars', [op({ s: 60, over: true }).p.bars, show(op({ s: 60, over: true }).p, 60)], [5, 'r72@60/2 r74@62/2 r76@64/4']);
  check('whether there is anything there to put them in place of', [T(() => L.passBusy(p, 20, run)), T(() => L.passBusy(P({ notes: N(['l41@0/16']) }), 20, run)), T(() => L.passBusy(P({ notes: N(['r60@0/24']) }), 20, run)), T(() => L.passBusy(P({ notes: N(['r60@0/20']) }), 20, run))], [true, false, true, false]);
  const three = N(['r72@0/' + 4 / 3]); three.push({ h: 'r', m: 74, s: 4 / 3, d: 4 / 3 }, { h: 'r', m: 76, s: 8 / 3, d: 4 / 3 });
  check('a triplet goes to the start of its beat', T(() => L.passOp(p, { k: 'paste', s: 22, notes: three, over: true }).p.notes.filter(n => n.h === 'r' && n.s >= 20 && n.s < 24).map(n => [n.m, Math.round(n.s * 3)])), [[72, 60], [74, 64], [76, 68]]);
}

section('4. bars put in and taken out');
{
  const p = P(), run = N(['r72@0/4', 'r74@4/4']), ins = T(() => L.passOp(p, { k: 'insbars', b: 1, n: 1, off: 4, notes: run, marks: [{ t: 0, k: 'hold' }] }));
  check('a bar between two, the notes standing in it as they stood in theirs', [ins.p.bars, show(ins.p, 16, 32), names(ins.p, ins.sels)], [5, 'r72@20/4 r74@24/4', 'r72@20 r74@24']);
  check('...everything before it where it was, everything after it a bar later', [show(ins.p, 0, 16), show(ins.p, 32)], [show(p, 0, 16), p.notes.filter(n => n.s >= 16).map(n => n.h + n.m + '@' + (n.s + 16) + '/' + n.d).join(' ')]);
  check('...the words and the chord names with their notes', [ins.p.words.map(x => x.t), ins.p.over.map(x => x.t)], [[0, 8, 32, 40, 48, 56], [0, 32, 48, 64]]);
  check('...how it is played: a swell over the line grows with it', T(() => L.passOp(p, { k: 'insbars', b: 2, n: 1 }).p.dyn), [{ t: 0, w: 'p' }, { t: 24, w: '<', e: 56 }, { t: 64, w: 'f' }]);
  check('...one that begins after it is as long as it was', ins.p.dyn, [{ t: 0, w: 'p' }, { t: 40, w: '<', e: 56 }, { t: 64, w: 'f' }]);
  check('...rolls and pauses, its own too', ins.p.marks, [{ t: 20, k: 'hold' }, { t: 48, k: 'roll' }]);
  const held = T(() => L.passOp(P({ notes: [{ m: 61, s: 12, d: 8, h: 'r', r: 1, g: [59] }] }), { k: 'insbars', b: 1, n: 1 }).p.notes);
  check('a note held over the line is struck again after it: nothing is lost', held, [{ m: 61, s: 12, d: 4, h: 'r', r: 1, g: [59] }, { m: 61, s: 32, d: 4, h: 'r', r: 1 }]);
  check('before the first, after the last', [T(() => L.passOp(p, { k: 'insbars', b: 0, n: 1 }).p.over[0].t), T(() => L.passOp(p, { k: 'insbars', b: 4, n: 2 }).p.bars), show(T(() => L.passOp(p, { k: 'insbars', b: 4, n: 1 }).p)) === show(p)], [16, 6, true]);
  check('never before a pickup', T(() => L.passOp(P(PICK), { k: 'insbars', b: 0, n: 1, notes: run }).p.notes.slice(0, 2).map(n => n.s)), [12, 16]);
  check('no more than a part can have', T(() => { const r = L.passOp(P({ bars: 64 }), { k: 'insbars', b: 1, n: 1 }); return [r.full, r.p.bars]; }), [true, 64]);
  check('how many bars they need', [L.passRoom('4/4', 4, run), L.passRoom('4/4', 12, run), L.passRoom('12/8', 0, N(['r60@0/24'])), L.passRoom('4/4', 0, N(['r60@0/33']))], [1, 2, 1, 3]);
  const del = T(() => L.passOp(p, { k: 'delbars', b: 1, n: 1 }));
  check('a bar taken out: its notes and words gone, what follows closed up', [del.p.bars, show(del.p, 0, 16), show(del.p, 16, 32), del.p.words.map(x => x.t + x.w), del.p.over.map(x => x.t + x.w)], [3, show(p, 0, 16), 'l41@16/16 r60@16/4 r64@20/4 r67@24/4 r72@28/4', ['0One', '8by', '16lanterns', '24glow'], ['0F', '16F', '32C7']]);
  check('...a swell that ran into it ends where it was; its roll moves up', [del.p.dyn, del.p.marks], [[{ t: 0, w: 'p' }, { t: 16, w: '<', e: 24 }, { t: 32, w: 'f' }], [{ t: 16, k: 'roll' }]]);
  check('...one wholly in it goes', T(() => L.passOp(P({ dyn: [{ t: 18, w: '<', e: 30 }, { t: 20, w: 'mf' }] }), { k: 'delbars', b: 1, n: 1 }).p.dyn || []), []);
  check('...a note held into it ends at the line', show(T(() => L.passOp(P({ notes: N(['r60@8/16', 'r62@32/4']) }), { k: 'delbars', b: 1, n: 1 }).p)), 'r60@8/8 r62@16/4');
  check('put in and taken out again: as it was', T(() => JSON.stringify(L.passOp(L.passOp(p, { k: 'insbars', b: 2, n: 2, notes: run }).p, { k: 'delbars', b: 2, n: 2 }).p) === JSON.stringify(p)), true);
  check('one bar is always left, and a pickup\'s', T(() => [L.passOp(p, { k: 'delbars', b: 0, n: 4 }).last, L.passOp(P(Object.assign({}, PICK, { bars: 2, notes: N(['r60@12/4', 'r62@16/4']) })), { k: 'delbars', b: 1, n: 1 }).last, L.passOp(p, { k: 'delbars', b: 0, n: 3 }).p.bars]), [true, true, 1]);
  check('what is known by its moment goes with the bars', [T(() => L.passShift([{ t: 0 }, { t: 16, w: 'x' }], { k: 'insbars', b: 1, n: 2 }, 16)), T(() => L.passShift([{ t: 0 }, { t: 16 }, { t: 40 }], { k: 'delbars', b: 1, n: 1 }, 16)), T(() => L.passShift(null, { k: 'insbars', b: 1, n: 2 }, 16))], [[{ t: 0 }, { t: 48, w: 'x' }], [{ t: 0 }, { t: 24 }], []]);
}

// ---- the page's own functions, over a small songbook of two parts: a verse
// of four chords' worth of bars in F, and a last chorus kept in G
const CH = { F: [41, 57, 60, 65], Bb: [46, 58, 62, 65], C: [48, 60, 64, 67], Dm: [50, 57, 62, 65], Gm: [43, 58, 62, 67], C7: [48, 58, 64, 67], G: [43, 59, 62, 67], D: [50, 57, 62, 66] };
const chords = (seq) => [].concat(...seq.map(([t, c]) => CH[c].map((m, i) => ({ m, s: t, d: 8, h: i ? 'r' : 'l' }))));
const sung = (s) => s.split(' ').map(x => { const i = x.indexOf(':'); return { t: +x.slice(0, i), w: x.slice(i + 1) }; });
const SHEET = ['[Verse 1]', 'F       Bb   C         F', 'Morning star above the hill', 'Dm         Gm        C7      F', 'Bright and still the lantern burns', '[Chorus]', 'G      D       G', 'Shine upon the water'];
const VERSE = { id: 'v', name: 'Verse (bars 1\u20134)', at: 'verse 1#1', meter: '4/4', bpm: 90, bars: 4, step: 0, when: 'w0', by: 'Ada', notes: chords([[0, 'F'], [8, 'Bb'], [16, 'C'], [24, 'F'], [32, 'Dm'], [40, 'Gm'], [48, 'C7'], [56, 'F']]),
  words: sung('0:Mor- 4:ning 8:star 12:a- 16:bove 20:the 24:hill 32:bright 36:and 40:still 44:the 48:lan- 52:tern 56:burns'), over: [{ t: 0, w: 'F' }, { t: 8, w: 'Bbmaj7' }, { t: 16, w: 'C' }, { t: 40, w: 'Gm9' }] };
const CHORUS = { id: 'c', name: 'Chorus', at: 'chorus#1', meter: '4/4', bpm: 90, bars: 2, step: 0, key: 'G', when: 'w0', notes: chords([[0, 'G'], [8, 'D'], [16, 'G']]).concat([{ m: 70, s: 28, d: 4, h: 'r', r: -1 }]), words: sung('0:Shine 8:up- 10:on 14:the 16:wa- 20:ter') };
const LS = [...new Set((SRC.match(/^  function _ccLs\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))];
const MORE = [...new Set((SRC.match(/^  function _cc(?:Say|Alt)\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))];
const FNS = ['_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccLsRepHtml', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccScName', '_ccScHtml', '_ccScWords', '_ccScSize', '_ccL', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccPsShown', '_ccPsKeyOf', '_ccScParts', '_ccPsSecs', '_ccOrd', '_ccScLive', '_ccScBars', '_ccGuard', '_ccDirty', '_ccPsMain', '_ccStCount', '_ccStLenOf', '_ccPsWhose', '_ccStTap', '_ccOnKey', '_ccOnClick', '_ccPrDown', '_ccStGhostHtml', '_ccStNote', '_ccStRest', '_ccPsLen'].concat(LS, MORE);
const VARS = ['_ccLiveMem', '_ccLsP', '_CC_LENS', '_CC_LS_TOOLS'].map(n => LINES.find(x => new RegExp('^  var ' + n + '\\b').test(x)) || '').join('\n');
const PAGE_FNS = FNS.map(fnOrStub).join('\n');
let PAGE = null;
const canon = (v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, k) => (v[k] === undefined || (o[k] = canon(v[k])), o), {}) : Array.isArray(v) ? v.map(canon) : v;
function env(o) {
  o = o || {};
  const e = Object.assign(Object.create(null), {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, Error, console, Int32Array, Uint8Array, Float64Array,
    timers: [], setTimeout: (f) => e.timers.push(f), clearTimeout() {}, setInterval: () => 1, clearInterval() {}, geoOf, J, frames: [], requestAnimationFrame: (f) => e.frames.push(f), cancelAnimationFrame() { e.frames.length = 0; }, isFinite,
    sheet: SHEET, main: [L.normPass(VERSE), L.normPass(CHORUS)], own: o.own || {}, touch: false, toasts: [], heard: [], played: [], asked: [], answer: o.answer || 'save', writes: [], refuse: '', editor: null, closed: 0, painted: 0, mounts: 0, listen: {}
  });
  const el = (tag) => ({ tagName: String(tag).toUpperCase(), style: {}, attrs: {}, on: {}, className: '', innerHTML: '', value: '', isConnected: false, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(k, f) { this.on[k] = f; }, focus() { this.focused = true; }, select() {}, remove() { this.isConnected = false; e.put = e.put.filter(x => x !== this); } });
  e.put = []; e.opts = []; e.names1 = [];
  e.window = { lhcJsonSame: (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b)), customPrompt: (q, m, v) => { e.asked.push(q); return Promise.resolve(e.name == null ? v : e.name); }, lhcAskDelete: () => Promise.resolve(e.yes !== false), lhcChords: L, addEventListener: (k, f) => { e.listen[k] = f; }, removeEventListener: (k) => { delete e.listen[k]; } };
  e.foot = { innerHTML: '', offsetHeight: 60, querySelector: () => null, getBoundingClientRect: () => ({ top: 700, bottom: 760 }) };
  e.sh = { scrollTop: 0, scrollLeft: 0, getBoundingClientRect: () => ({ top: 0, bottom: 760, left: 0, right: 500 }), querySelector: (s) => /cc-ls/.test(s) ? e.foot : null };
  e.root = { contains: () => true, querySelector: (s) => s === '[data-ls]' ? (e.R('!!_ccLsOn()') === true ? e.foot : null) : null, closest: () => e.sh };
  e.document = { activeElement: null, createElement: el, body: { appendChild: (x) => { x.isConnected = true; e.put.push(x); } }, getElementById: (id) => id === 'ccRoot' ? e.root : null, querySelector: () => null };
  e.phOf = (id) => {
    const g = { innerHTML: '' }, lay = { innerHTML: '' }, box = { appendChild: (x) => { x.isConnected = true; if (x.className === 'cc-ls-adds') { ph.adds = x; x.remove = () => { ph.adds = null; }; } else e.put.push(x); } }, ov = { getAttribute: (k) => k === 'width' ? ph.__map.W : ph.__map.H, getBoundingClientRect: () => ({ left: 0, top: -e.sh.scrollTop, width: ph.__map.W, height: ph.__map.H }) };
    const ph = { __pid: id + ':', isConnected: true, line: g, get lay() { return lay.innerHTML; }, focus() { e.focused = id; }, classList: { toggle(k, on) { ph[k] = on; } }, querySelector: (s) => s === '.cc-ls-draw' ? g : s === '[data-ls-lay]' ? lay : s === '.cc-st' ? box : s === '.cc-ls-adds' ? ph.adds || null : ov, closest: (s) => /sbm-sheet/.test(s) ? e.sh : /cc-ls-in|^button/.test(s) ? null : ph };
    return ph;
  };
  vm.createContext(e);
  (PAGE = PAGE || new vm.Script(VARS + `
    var _ccS = { sid: 's1', base: 's1', view: 'score', named: {}, scHeld: {} }, _ccNow = '', _ccIns = null, _ccTimers = [], _ccStClip = null;
    function _ccBook() { return { cards: [], seqs: [], pass: main.map(function(p) { return own[p.id] && !_ccS.main ? Object.assign({}, own[p.id], { own: true }) : p; }) }; }
    function _sbBaseSongId(s) { return s.id; } function _ccLib() { return { id: 's1', lyrics: libText, display_style: { bookPass: { order_1: own } } }; } var libText = sheet.join('\\n'), SONG = { id: 's1', title: 'Lantern', customLyrics: libText }, mayWrite = true, texts = [];
    function _sbmLinesOf() { return sheet && sheet.slice(); } function _ccWordsOf(c) { return c; } function _sbEditMayWrite() { return mayWrite; } function _sbSetCopyWords(s, t) { SONG.customLyrics = t; sheet = t.split('\\n'); texts.push(t); _ccLiveMem = null; }
    function _ccPsMainHas(b, id) { return main.some(function(p) { return p.id === id; }); } function _ccOwnTag() { return ''; } function _ccOwnTgHtml() { return ''; } function _ccPsSpeedHtml() { return ''; } function _ascBtn() { return ''; } function _ccNamesBtn() { return ''; } function _ccSeeHtml() { return ''; } function _ccScPlayWords() { return 'Play'; } var _ccScSzMem = 0;
    function _ccSongOf() { return SONG; } function _ccSteps() { return 0; } function _ccShown(c) { return c; }
    function _ccSheetOf() { var r = _ccL().rowsOf(sheet); return { rows: r, spots: _ccL().spots(r) }; } function _ccSpotsOf() { return _ccSheetOf().spots; }
    function _ccPsKeyName() { return 'F'; } function _ccPsWhere(p) { return p.at; } function _ccMe() { return 'Ben'; } function _ccBookId() { return 'order_1'; }
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    function _ccPaint() { painted++; if (_ccS.view === 'score') { _ccScMount(root); foot.innerHTML = _ccLsHtml(); } } function _ccStop() { _ccNow = ''; } function _sbmTouchUI() { return !!touch; } function _ccMarkNow() {} function _ccPsLight() {} function _ccScPlaySay() {} function _ascStop() { scrolling = false; } var scrolling = true;
    function _ccScMount() { mounts++; _ccScLive(_ccSongOf()).pass.forEach(function(p) { var ph = _ccS.scHeld[p.id] = _ccS.scHeld[p.id] || phOf(p.id); ph.__map = geoOf(p); ph.__A = { p: p, read: true }; ph.adds = null; _ccStReadPaint(ph); }); }
    function _ccStReadPaint(ph) { ph.querySelector('[data-ls-lay]').innerHTML = _ccLsLayHtml(ph, ph.__map, ph.__A.p); _ccLsAdds(ph); }
    function _ccPsHear(ms) { heard.push(ms.slice()); } function _ccCtx() { return { currentTime: 0 }; } function _ccPsSound(ctx, p, st, o) { played.push([p.notes.length, o.from]); return 1; }
    function showToast(m, t, o) { toasts.push(m); opts.push(o || {}); }
    function _sbmAskUnsaved(q) { asked.push(q.title); return Promise.resolve(answer); } function _sbmCloseSheet() { closed++; }
    function _ccPsEdit(id) { editor = id; _ccS.view = 'pedit'; _ccS.pd = { p: _ccLiveOne(_ccSongOf(), id) }; } function _ccStChoose(D, is) { D.is = is; }
    function _ccStDown() { return false; } function _ccPsKey() { return false; } function _ccStMoment() { return null; } function _ccPsSave() { saved = 'pedit'; } function _ccSeqSave() {} function _ccSaveCard() { saved = 'card'; } var saved = '';
    function _ccOwnWrite(b, f, kept) { return Promise.resolve().then(function() { var m = f(Object.assign({}, own)); if (refuse) throw new Error(refuse); writes.push('book'); own = J(m); if (!kept(Object.keys(own).map(function(k) { return own[k]; }).filter(function(x) { return x.id; }), own)) throw new Error('not kept'); }); }
    function _ccWrite(b, f, kept) { return Promise.resolve().then(function() { var n = f({ cards: [], seqs: [], pass: main }); if (refuse) throw new Error(refuse); writes.push('main'); main = J(n.pass); if (!kept(n)) throw new Error('not kept'); }); }
  ` + PAGE_FNS)).runInContext(e);
  e.R = (code) => { try { return vm.runInContext(code, e); } catch (x) { return 'threw: ' + x.message; } };
  e.act = (act, v, d) => e.R('_ccLsAct(' + JSON.stringify(act) + ', { getAttribute: function(a) { return a === "data-v" ? ' + JSON.stringify(v == null ? null : v) + ' : ' + JSON.stringify(d == null ? null : d) + '; } })');
  e.ph = (id) => e.R('_ccS.scHeld').v ? e.R('_ccS.scHeld')[id] : null;
  e.press = (id, pts, how) => {
    const q = Object.assign({ pointerId: 1, pointerType: 'mouse', button: 0, preventDefault() {} }, how || {}), at = (p) => Object.assign({}, q, { clientX: p.x, clientY: p.y - e.sh.scrollTop });
    e.ev = Object.assign(at(pts[0]), { target: { closest: (s) => /cc-ls-in|^button/.test(s) ? null : e.ph(id) } }); const took = e.R('_ccLsDown(ev)');
    e.seen = [];
    pts.slice(1).forEach(p => { e.ev = at(p); if (e.listen.pointermove) e.R('_ccLsMove(ev)'); e.drawn = e.frames.length; e.frame(); const b = e.put.find(x => /cc-ls-box/.test(x.className)); e.seen.push([b ? b.style.width + ' ' + b.style.height : '', (e.ph(id).line.innerHTML.match(/cc-ls-sel/g) || []).length]); });
    e.line = e.ph(id).line.innerHTML; e.over = e.put.map(x => x.className + ' ' + x.innerHTML.replace(/<[^>]+>/g, '|')); if (q.hold) return took;
    e.ev = at(pts[pts.length - 1]); if (e.listen.pointerup) e.R('_ccLsUp(ev)');
    return took;
  };
  e.frame = () => { const l = e.frames.splice(0); l.forEach(f => f()); };
  e.field = () => e.put.find(x => /cc-ls-in/.test(x.className));
  e.type = (v, k, m) => { const f = e.field(); if (!f) return 'no field'; f.value = v; e.kv = Object.assign({ key: k || 'Enter', target: f, n: 0, preventDefault() { this.n++; }, stopPropagation() {} }, m || {}); e.R('_ccOnKey(kv)'); return e.kv.n; };
  e.saysOf = (id, k, t) => { const s = L.saysIn(e.ph(id).__map, e.part(id), -1e9, -1e9, 1e9, 1e9).find(x => x.k === k && x.t === t); return { x: (s.x0 + s.x1) / 2, y: s.y }; };
  e.alt = (act, id, alt) => { e.bt = { getAttribute: (a) => a === 'data-id' ? id : a === 'data-alt' ? alt || '' : null }; return e.R('_ccAltAct(' + JSON.stringify(act) + ', bt)'); };
  e.lines = (a, z) => e.R('sheet').slice(a, z);
  e.nm = (id) => (e.part(id).over || []).map(k => k.t + ':' + k.w).join(' ');
  e.wd = (id) => (e.part(id).words || []).map(k => k.t + ':' + k.w).join(' ');
  e.part = (id) => e.R('_ccScLive(_ccSongOf())').pass.find(p => p.id === id);
  e.heads = (id, f) => e.ph(id).__map.heads.filter(f);
  e.round = (id, f, how) => { const h = e.heads(id, f), x = h.map(k => k.x), y = h.map(k => k.y); return e.press(id, [{ x: Math.min(...x) - 8, y: Math.min(...y) - 8 }, { x: Math.max(...x) + 8, y: Math.max(...y) + 8 }], how); };
  e.said = () => e.foot.innerHTML.replace(/<svg[^]*?<\/svg>|<option[^]*?<\/option>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  e.sel = () => { const E = e.R('_ccS.ls'); return E.id ? E.id + ' ' + names(e.part(E.id), J(E.is)) : ''; };
  e.key = (k, m) => { e.kv = Object.assign({ key: k, target: { tagName: 'DIV' }, n: 0, preventDefault() { this.n++; }, stopPropagation() {} }, m || {}); e.R('_ccOnKey(kv)'); return e.kv.n; };
  if (!o.off) { e.R('_ccScMount()'); e.act('ls-on'); }
  return e;
}
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const bar2 = (k) => k.h === 'r' && k.t >= 16 && k.t < 24;

(async function() {
section('4b. what goes with notes copied');
{
  const p = P({ marks: [{ t: 32, k: 'roll' }, { t: 16, k: 'hold' }] }), pick = (f) => p.notes.map((n, i) => f(n) ? i : -1).filter(i => i > -1), clip = (f, q) => T(() => L.passClip(q || p, q ? q.notes.map((n, i) => f(n) ? i : -1).filter(i => i > -1) : pick(f)));
  const two = clip(n => n.s >= 16 && n.s < 32);
  check('a bar: its words, told from its first note', two.words, [{ t: 0, w: 'one' }, { t: 8, w: 'the' }]);
  check('...the chord name over it, its pause, and a swell as far as it goes', [two.over, two.marks, two.dyn], [[{ t: 0, w: 'C' }], [{ t: 0, k: 'hold' }], [{ t: 8, w: '<', e: 16 }]]);
  check('...and where in its bar it began', [two.off, two.bar, clip(n => n.s >= 20 && n.s < 28 && n.h === 'r').off], [0, 16, 4]);
  check('the tune alone brings its words', clip(n => n.h === 'r' && n.s >= 16 && n.s < 32).words, [{ t: 0, w: 'one' }, { t: 8, w: 'the' }]);
  check('...the left hand alone does not', clip(n => n.h === 'l' && n.s === 16).words, []);
  check('...nor the notes after a word the word before them', clip(n => n.s >= 20 && n.s < 24 && n.h === 'r').words, []);
  check('...nor one over a rest further on', clip(n => n.s === 0, P({ notes: N(['r60@0/4', 'r62@32/4']), words: [{ t: 0, w: 'One' }, { t: 12, w: 'by' }] })).words, [{ t: 0, w: 'One' }]);
  check('a word held on over a note that is copied comes', clip(n => n.h === 'r', P({ notes: N(['r60@0/12', 'l41@0/16']), words: [{ t: 0, w: 'One' }, { t: 4, w: 'by' }] })).words, [{ t: 0, w: 'One' }, { t: 4, w: 'by' }]);
  check('a name of the notes\' own is copied, one taken off is not', clip(n => n.s < 16, P({ over: [{ t: 0, w: 'F', x: 'Dm' }, { t: 8, w: '', x: 'C' }] })).over, [{ t: 0, w: 'F' }]);
  const ins = T(() => L.passOp(p, { k: 'insbars', b: 3, n: 1, off: 0, clip: L.passClip(p, pick(n => n.s >= 16 && n.s < 32)), notes: two.notes, marks: two.marks }).p);
  check('in a new bar all of it goes in', [ins.words.filter(x => x.t >= 48), ins.over.map(x => x.t + x.w), ins.dyn.map(x => x.t + x.w + (x.e || ''))], [[{ t: 48, w: 'one' }, { t: 56, w: 'the' }], ['0F', '16C', '32F', '48C', '64C7'], ['0p', '24<40', '56<64', '64f']]);
  const run = N(['r72@0/4', 'r74@4/4']), ws = [{ t: 0, w: 'Shine' }, { t: 4, w: 'on' }], put = (o, q) => T(() => L.passOp(q || p, Object.assign({ k: 'paste', s: 16, notes: run, words: ws, over: true }, o)).p.words.map(x => x.t + x.w));
  check('on a beat where something is sung already, its own words stay', put({}), ['0One', '8by', '16one', '24the', '32lanterns', '40glow']);
  check('...where nothing is, they come', put({ s: 48 }).slice(-2), ['48Shine', '52on']);
  check('...with notes kept there too', put({ s: 48, over: false }).slice(-2), ['48Shine', '52on']);
}

section('5. the page');
{
  const O = env({ off: true });
  O.R('_ccScMount()');
  check('until Select is pressed a press on the music is not taken', [O.press('v', [{ x: 60, y: 60 }, { x: 160, y: 140 }]), O.R('_ccScLive(_ccSongOf()) === _ccLive(_ccSongOf())'), O.R('_ccLsHtml()')], [false, true, '']);
  const E = env();
  check('Select: it says what to do, and the page stops scrolling by itself', [/Drag a box over the notes you want/.test(E.R('_ccLsHtml()')), E.R('scrolling')], [true, false]);
  E.round('v', bar2);
  check('a line drawn round notes chooses them', E.sel(), 'v r60@16 r64@16 r67@16');
  check('...said, with the bar as the page numbers it', /\|3 notes\|Verse, bar 2\|/.test(E.said()));
  check('...lit on the music', (E.ph('v').lay.match(/cc-ls-sel/g) || []).length, 3);
  check('...without a sound', E.heard, []);
  E.round('v', k => k.h === 'l' && k.t === 16, { shiftKey: true });
  check('another drawn with Shift is added', E.sel(), 'v l48@16 r60@16 r64@16 r67@16');
  const h = E.heads('v', k => k.t === 24 && k.h === 'l')[0];
  E.press('v', [h]); check('a tap adds a note, heard', [E.sel(), J(E.heard)], ['v l48@16 r60@16 r64@16 r67@16 l41@24', [[41]]]);
  E.press('v', [h]); check('...a second lets it go', E.sel(), 'v l48@16 r60@16 r64@16 r67@16');
  E.press('v', [{ x: 75, y: 30 }]); check('a tap beside the notes lets them all go', E.sel(), '');
  E.round('v', bar2); E.press('c', [E.heads('c', k => k.t === 8 && k.h === 'l')[0]]);
  check('one part at a time', E.sel(), 'c l50@8');
  check('...numbered on from the parts before it', /\|1 note\|Chorus, bar 5\|/.test(E.said()));
  E.act('ls-bar'); check('Whole bar', E.sel(), 'c l43@0 r59@0 r62@0 r67@0 l50@8 r57@8 r62@8 r66@8');

  E.round('v', bar2); E.act('ls-del');
  check('Delete: a draft of that part alone, everything else as it was', [show(E.part('v'), 16, 24), E.part('v').words.length, E.R('_ccLive(_ccSongOf()).pass[0].notes.length'), E.R('_ccDirty()')], ['l48@16/8', 14, 32, true]);
  check('...Save is there', /ls-save/.test(E.foot.innerHTML));
  E.act('ls-undo'); check('Undo: as it was, and nothing to save', [show(E.part('v')) === show(L.normPass(VERSE)), E.R('_ccDirty()'), /ls-save/.test(E.foot.innerHTML)], [true, false, false]);
  E.act('ls-redo'); check('...Redo', show(E.part('v'), 16, 24), 'l48@16/8'); E.act('ls-undo');

  E.round('v', bar2); const was = E.mounts;
  E.act('ls-mv', 'v', '1'); check('up a line: in the key, still chosen', [E.sel(), J(E.heard.slice(-1))], ['v r62@16 r65@16 r69@16', [[62, 65, 69]]]);
  check('...the music drawn again where it is, not the whole page', [E.mounts - was, E.R('painted')], [1, 1]);
  E.act('ls-mv', 'm', '12'); check('up an octave', E.sel(), 'v r74@16 r77@16 r81@16');
  E.act('ls-mv', 's', '1'); check('later by a quaver', E.sel(), 'v r74@18 r77@18 r81@18');
  E.act('ls-hand', 'l'); check('to the other hand', E.sel(), 'v l74@18 l77@18 l81@18');
  E.R('_ccLsInput("ls-len", { value: "4." }, { type: "input" })'); check('its length: once, when it is chosen', show(E.part('v'), 18, 19), 'l74@18/8 l77@18/8 l81@18/8');
  E.R('_ccLsInput("ls-len", { value: "4." }, { type: "change" })'); check('...a dotted crotchet', show(E.part('v'), 18, 19), 'l74@18/6 l77@18/6 l81@18/6');
  for (let i = 0; i < 5; i++) E.act('ls-undo');
  check('one Undo each', [show(E.part('v')) === show(L.normPass(VERSE)), E.R('_ccS.ls.hist.length')], [true, 0]);
  E.round('v', k => k.t >= 16 && k.t < 32); E.act('ls-barx');
  check('Remove bar: gone altogether, with its words', [E.part('v').bars, E.part('v').words.map(x => x.w).join(' ')], [3, 'Mor- ning star a- bright and still the lan- tern burns']);
  E.act('ls-undo');
  E.round('v', bar2); E.act('ls-hear'); check('heard by themselves', J(E.played), [[3, 16]]);
}
{
  const E = env();
  E.round('v', k => k.h === 'r' && k.t >= 24 && k.t < 32); E.act('ls-copy');
  check('copied, with what is sung to them: it asks where they go', [/3 notes and their words copied/.test(E.said()), /tap the bar line/.test(E.said()), E.sel(), E.R('_ccDirty()')], [true, true, '', false]);
  E.press('v', [E.heads('v', k => k.t === 40)[0]]);
  check('a tap says the bar and the beat, and that notes are there', [/\|Bar 3, beat 3\|Verse/.test(E.said()), /there are notes there already \u00b7 its own words stay/.test(E.said()), /cc-ls-at"/.test(E.ph('v').lay)], [true, true, true]);
  E.act('ls-lay', 'over'); check('in their place', [show(E.part('v'), 40, 48), E.sel()], ['l43@40/8 r57@40/8 r60@40/8 r65@40/8', 'v r57@40 r60@40 r65@40']);
  E.act('ls-undo'); E.act('ls-put'); E.press('v', [E.heads('v', k => k.t === 40)[0]]); E.act('ls-lay', 'add');
  check('...or both kept', show(E.part('v'), 40, 48), 'l43@40/8 r57@40/8 r58@40/8 r60@40/8 r62@40/8 r65@40/8 r67@40/8');
  E.act('ls-undo'); E.act('ls-put');
  const line = E.ph('v').__map.sys[0].bars[0]; E.press('v', [{ x: line, y: 60 }]);
  check('a tap on a bar line: between the two', [/\|Between bars 1 and 2\|/.test(E.said()), /Put them in a new bar/.test(E.said()), /cc-ls-at is-line/.test(E.ph('v').lay)], [true, true, true]);
  E.act('ls-lay', 'bar');
  check('...in a bar of their own, on the beat they came from', [E.part('v').bars, show(E.part('v'), 16, 32), E.part('v').words.slice(4, 6), E.part('v').over.filter(k => k.t === 24)], [5, 'r57@24/8 r60@24/8 r65@24/8', [{ t: 24, w: 'hill' }, { t: 32, w: 'bove' }], [{ t: 24, w: 'F' }]]);
  check('...the parts after it numbered on from there', E.R('_ccLsBarNo("c", 0)'), 6);
  E.act('ls-put'); E.press('c', [{ x: E.ph('c').__map.sys[0].bars[1], y: 60 }]); check('after the last', /\|After bar 7\|Chorus\|/.test(E.said()));
  E.act('ls-none'); check('Cancel: back to choosing', /Drag a box over the notes/.test(E.said()));
  E.act('ls-put'); E.press('c', [{ x: 75, y: -200 }]); check('a tap off the music chooses nowhere', E.R('_ccS.ls.at'), null); E.act('ls-none');
  const K = env(); K.press('c', [K.heads('c', k => k.t === 28)[0]]); K.act('ls-copy'); K.press('v', [K.heads('v', k => k.t === 0 && k.h === 'r')[0]]); K.act('ls-lay', 'over');
  check('put into another key it sounds the same and is spelt afresh', [K.part('v').notes.filter(n => n.m === 70 && n.s === 0), K.part('c').notes.filter(n => n.m === 70).map(n => n.r)], [[{ m: 70, s: 0, d: 4, h: 'r' }], [-1]]);
  K.act('ls-undo'); K.act('ls-put'); K.press('c', [K.heads('c', k => k.t === 0 && k.h === 'r')[0]]); K.act('ls-lay', 'over');
  check('...in its own it is as it was written', K.part('c').notes.filter(n => n.m === 70 && n.s === 0).map(n => n.r), [-1]);
  const X = env(); X.round('v', bar2); X.act('ls-cut'); check('Cut: gone from there, ready to go in', [show(X.part('v'), 16, 24), /3 notes and their words copied/.test(X.said()), X.part('v').words.length], ['l48@16/8', true, 14]);
}
{
  const E = env();
  E.round('v', bar2);
  check('the keys: a note up, and the page\'s own way with the key stopped', [E.key('ArrowUp'), E.sel()], [1, 'v r62@16 r65@16 r69@16']);
  check('...Shift, an octave; along, a bar', [E.key('ArrowDown', { shiftKey: true }), E.key('ArrowRight', { shiftKey: true }), E.sel()], [1, 1, 'v r50@32 r53@32 r57@32']);
  check('...Undo', [E.key('z', { ctrlKey: true }), E.key('z', { ctrlKey: true }), E.key('z', { ctrlKey: true }), show(E.part('v')) === show(L.normPass(VERSE))], [1, 1, 1, true]);
  E.round('v', bar2); E.key('c', { ctrlKey: true }); E.press('v', [E.heads('v', k => k.t === 0)[0]]); E.key('v', { ctrlKey: true });
  check('...Copy and Paste', show(E.part('v'), 0, 8), 'l41@0/8 r60@0/8 r64@0/8 r67@0/8');
  check('...Delete', [E.key('Delete'), show(E.part('v'), 0, 8)], [1, 'l41@0/8']);
  E.round('v', bar2); check('...all of the part', [E.key('a', { metaKey: true }), J(E.R('_ccS.ls.is')).length], [1, 29]);
  check('Escape lets the notes go, then is the page\'s', [E.key('Escape'), E.sel(), E.key('Escape')], [1, '', 0]);
  E.act('ls-put'); check('...and first of all a paste begun', [E.key('Escape'), E.R('_ccS.ls.put'), E.R('_ccDirty()')], [1, false, true]);
  E.round('v', bar2); check('a key in a field is the field\'s', E.key('Delete', { target: { tagName: 'SELECT' } }), 0);
  check('...one with nothing chosen is nobody\'s', (E.key('Escape'), E.key('ArrowUp')), 0);
}

section('6. a mouse, a finger, two fingers');
{
  const E = env();
  const h0 = E.heads('v', k => k.t === 16 && k.h === 'r')[0], w = (n) => ({ x: h0.x - 10 + n, y: h0.y + 20 });
  E.press('v', [{ x: h0.x - 10, y: h0.y - 60 }, w(20), w(90), w(20), w(4)]);
  const wide = E.seen.map(s => parseFloat(s[0])), many = E.seen.map(s => s[1]);
  check('pulled out the box grows, and the notes in it are lit; pulled back it is smaller, with fewer', [wide, many[1] > many[0], many[2] === many[0], many[3] < many[0], many[0] > 0], [[20, 90, 20, 4], true, true, true, true]);
  check('...let go, nothing of it is left', [E.put.length, E.ph('v').line.innerHTML, E.R('_ccLsP')], [0, '', null]);
  E.press('v', [{ x: 130, y: 60 }, { x: 180, y: 110 }], { hold: true }); for (let i = 0; i < 5; i++) { E.ev = { pointerId: 1, clientX: 181 + i, clientY: 110 }; E.R('_ccLsMove(ev)'); }
  check('however often the pointer is heard from, it is drawn once a frame', E.frames.length, 1);
  E.ev = { pointerId: 1, clientX: 60, clientY: 60 - 0 }; E.R('_ccLsUp(ev)'); check('...and what is chosen is where it was let go, drawn yet or not', E.sel().split(' ').slice(1).every(n => /@(0|4|8|12)$/.test(n)));
  E.R('_ccLsChoose(_ccS.ls, "", [])');
  E.press('v', [{ x: 60, y: 40 }, { x: 170, y: 140 }], { pointerType: 'touch', pointerId: 4 }); check('a finger draws at once', E.sel() !== '');
  E.R('_ccS.scHeld').c.querySelector('[data-ls-lay]').innerHTML = 'left'; const mounts0 = E.R('mounts'); E.round('v', bar2); check('choosing draws the marks again, not the music', E.R('mounts'), mounts0);
  E.press('v', [{ x: 130, y: 60 }, { x: 180, y: 110 }], { hold: true }); check('a box begun: what was chosen before goes dark', /cc-ls-sel/.test(E.ph('v').lay), false); check('Escape lets go of a box half drawn', [E.key('Escape') > 0, E.R('_ccLsP'), E.put.length], [true, null, 0]);
  E.R('_ccLsChoose(_ccS.ls, "", [])');
  const shake = (f) => { const h = E.heads('v', f)[0]; E.press('v', [{ x: h.x, y: h.y }, { x: h.x + 4, y: h.y + 3 }], { pointerType: 'touch' }); };
  shake(k => k.t === 0 && k.h === 'l'); shake(k => k.t === 8 && k.h === 'l'); check('...one that only trembles taps', E.sel(), 'v l41@0 l46@8');
  E.R('_ccLsChoose(_ccS.ls, "", [])'); E.sh.scrollTop = 300;
  const fin = (n, id, x, y) => { E.ev = { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, preventDefault() {}, type: n, target: { closest: (s) => /cc-ls-in/.test(s) ? null : E.ph('v') } }; return E.R(n === 'pointerdown' ? '_ccLsDown(ev)' : n === 'pointermove' ? '_ccLsMove(ev)' : '_ccLsUp(ev)'); };
  fin('pointerdown', 1, 100, 200); fin('pointermove', 1, 130, 230); fin('pointerdown', 2, 200, 210); fin('pointermove', 1, 130, 250); fin('pointermove', 2, 200, 230); fin('pointerup', 1, 130, 250);
  check('two fingers move the page and choose nothing', [E.sh.scrollTop, E.sel(), E.R('_ccLsP')], [280, '', null]);
  fin('pointerdown', 1, 60, 10); fin('pointermove', 1, 200, 200); E.frame(); fin('pointercancel', 1, 200, 200); check('a box the device takes away is no box', [E.sel(), E.put.length], ['', 0]);
  E.ev = { pointerId: 9, pointerType: 'mouse', button: 2, clientX: 80, clientY: 90, target: { closest: (s) => /cc-ls-in/.test(s) ? null : E.ph('v') } }; check('the other button draws nothing', E.R('_ccLsDown(ev)'), false);
  E.sh.scrollTop = 0; E.press('v', [{ x: 300, y: 5 }, { x: 340, y: 20 }]); check('a box over nothing says so', /No notes in there/.test(E.toasts.slice(-1)[0]));
  E.foot.getBoundingClientRect = () => ({ top: 240, bottom: 300 }); E.sh.scrollTop = 0; E.round('v', k => k.sys === 1 && k.h === 'l'); check('notes the foot would cover are brought up over it', E.sh.scrollTop > 0);
}

section('7. what is saved, and where');
{
  const E = env({ own: { c: L.normPass(Object.assign({}, CHORUS)) } });
  E.round('v', bar2); E.act('ls-del'); E.press('c', [E.heads('c', k => k.t === 28)[0]]); E.act('ls-del');
  E.act('ls-save'); await tick();
  check('asked once, for the part that is everybody\'s; both kept with one press', [J(E.asked), J(E.writes), Object.keys(E.R('own')).sort()], [['Save these notes where?'], ['book'], ['c', 'v']]);
  check('...the master copy as it was', show(E.R('main')[0]) === show(L.normPass(VERSE)));
  check('...and the page goes on, with nothing to save', [E.R('!!_ccLsOn()'), E.R('_ccDirty()'), show(E.part('v'), 16, 24), E.part('v').own], [true, false, 'l48@16/8', true]);
  const Y = env({ own: { c: L.normPass(Object.assign({}, CHORUS)) } }); Y.press('c', [Y.heads('c', k => k.t === 28)[0]]); Y.act('ls-del'); Y.act('ls-save'); await tick();
  check('one that is the songbook\'s own alone: nothing to ask', [J(Y.asked), J(Y.writes)], [[], ['book']]);
  const M = env({ answer: 'discard', own: { c: L.normPass(Object.assign({}, CHORUS)) } });
  M.round('v', bar2); M.act('ls-del'); M.press('c', [M.heads('c', k => k.t === 28)[0]]); M.act('ls-del'); M.act('ls-save'); await tick();
  check('to the master copy: the songbook\'s own part stays the songbook\'s', [J(M.writes), Object.keys(M.R('own')), show(M.R('main')[0], 16, 24), M.R('main')[1].notes.length], [['book', 'main'], ['c'], 'l48@16/8', 13]);
  const K = env({ answer: 'keep' }); K.round('v', bar2); K.act('ls-del'); K.act('ls-save'); await tick();
  check('asked and not answered: nothing is saved, nothing is lost', [J(K.writes), K.R('_ccDirty()'), show(K.part('v'), 16, 24)], [[], true, 'l48@16/8']);

  const I = env({ answer: 'discard' });
  I.round('v', k => k.h === 'r' && k.t >= 24 && k.t < 32); I.act('ls-copy'); I.press('v', [{ x: I.ph('v').__map.sys[0].bars[0], y: 60 }]); I.act('ls-lay', 'bar'); I.act('ls-save'); await tick();
  check('a bar put in: the songsheet\'s own chord names go on with their notes', I.R('main')[0].over.map(k => k.t + ':' + k.w + (k.x != null ? '(' + k.x + ')' : '')).filter(k => /maj7|m9/.test(k)), ['8:Bbmaj7', '56:Gm9']);
  check('...and are shown as they were before it was saved', I.part('v').over.map(k => k.t + ':' + k.w).join(' '), '0:F 8:Bb 24:F 32:C 40:F 48:Dm 56:Gm 64:C7 72:F');
  const keep = (o, words) => { const W = env(); W.o = o; W.words2 = words; return W.R('var live = _ccLive(_ccSongOf()), was = live.pass[0], r = _ccL().passOp(was, { k: "insbars", b: 1, n: 1 }).p; if (words2) r = _ccL().passOp(r, { k: "word", t: 16, w: "Sing" }).p; var sh = function(l) { return _ccL().passShift(l, { k: "insbars", b: 1, n: 1 }, 16); }; _ccLiveKeep(Object.assign({ tie: { bars: r.bars, live: sh(was.over), had: sh(live.tie.v.had), d: 0 } }, o), r, _ccSongOf()).over.filter(function(k) { return k.x != null; }).length'); };
  check('a name that would move is held where it was seen', keep({ ls: true }) > 0);
  const emptied = env(); check('...in the editor too, notes gone from under it', emptied.R('var live = _ccLive(_ccSongOf()), was = live.pass[0], r = _ccL().passOp(was, { k: "dels", is: was.notes.map(function(n, i) { return n.s < 16 ? i : -1; }).filter(function(i) { return i > -1; }) }).p, out = _ccLiveKeep({ tie: { bars: 4, live: was.over, had: live.tie.v.had, d: 0 } }, r, _ccSongOf()); main = [Object.assign({}, out, { when: "w1" }), main[1]]; _ccLiveMem = null; _ccLive(_ccSongOf()).pass[0].over.map(function(k) { return k.t + ":" + k.w; }).join(" ") === was.over.map(function(k) { return k.t + ":" + k.w; }).join(" ")'));
  check('...on the page even when words came with the notes', keep({ ls: true }, true) > 0);
  check('...but not once words are typed under the notes: the names go where the words say', keep({}, true), 0);

  const C = env(); C.round('v', bar2); C.act('ls-del'); C.main = [Object.assign({}, C.main[0], { when: 'w9' }), C.main[1]]; C.answer = 'discard'; C.act('ls-save'); await tick();
  check('changed on another device meanwhile: said, and not written over', [J(C.writes), /changed on another device/.test(C.toasts.slice(-1)[0]), C.R('_ccDirty()'), show(C.part('v'), 16, 24)], [[], true, true, 'l48@16/8']);
  C.act('ls-save'); await tick(); check('...saved again, knowing: kept', [J(C.writes), show(C.R('main')[0], 16, 24)], [['main'], 'l48@16/8']);
  const D = env(); D.round('v', bar2); D.act('ls-del'); D.own = { v: L.normPass(Object.assign({}, VERSE, { when: 'w5' })) }; D.act('ls-save'); await tick();
  check('...or made this songbook\'s own there', [J(D.writes), /changed on another device/.test(D.toasts.slice(-1)[0])], [[], true]);
  const Z = env(); Z.round('v', bar2); Z.act('ls-del'); Z.refuse = 'no connection'; Z.act('ls-save'); await tick();
  check('refused: said, and still there to save', [/Could not save: no connection/.test(Z.toasts.slice(-1)[0]), Z.R('_ccDirty()'), Z.R('_ccS.ls.busy'), /ls-save/.test(Z.foot.innerHTML)], [true, true, false, true]);
  Z.refuse = ''; Z.act('ls-save'); await tick(); check('...then it is', J(Z.writes), ['book']);
  const N0 = env(); N0.round('c', k => true); N0.act('ls-bar'); N0.key('a', { ctrlKey: true }); N0.act('ls-del'); N0.act('ls-save'); await tick();
  check('a part with no notes left is not saved', [J(N0.writes), J(N0.asked), /has no notes left/.test(N0.toasts.slice(-1)[0])], [[], [], true]);
  const Q = env(); Q.round('v', bar2); Q.main = [L.normPass(Object.assign({}, VERSE, { when: 'w7', notes: VERSE.notes.slice(1) })), Q.main[1]]; Q.R('_ccScMount(); _ccLsShow()');
  check('another device\'s notes, nothing changed here: taken, what was chosen let go', [Q.sel(), Q.part('v').notes.length], ['', 31]);
  Q.round('v', bar2); Q.act('ls-del'); check('...and changed from there', Q.part('v').notes.length, 28);
  const T1 = env({ own: { c: Object.assign(L.normPass(Object.assign({}, CHORUS)), {}) } }); T1.R('_ccS.main = true; _ccLiveMem = null'); T1.round('v', bar2); T1.act('ls-del'); T1.act('ls-save'); await tick();
  check('looking at the master copy, it is the master copy\'s, unasked', [J(T1.asked), J(T1.writes)], [[], ['main']]);
}

section('8. transposed');
{
  const p = P({ over: [{ t: 0, w: 'F' }, { t: 16, w: 'C' }, { t: 24, w: '/E' }, { t: 32, w: 'F' }] }), K = L.passKey('F'), pick = (f) => p.notes.map((n, i) => f(n) ? i : -1).filter(i => i > -1), up = (f, dm, q) => T(() => L.passOp(q || p, { k: 'moves', is: q ? q.notes.map((n, i) => f(n) ? i : -1).filter(i => i > -1) : pick(f), K, dm, names: true }).p), nm = (q) => (q.over || []).map(k => k.t + k.w).join(' ');
  check('a bar up a tone, its chord names with it', [show(up(n => n.s >= 16 && n.s < 32, 2), 16, 24), nm(up(n => n.s >= 16 && n.s < 32, 2))], ['l38@16/16 r69@16/4 r67@20/4', '0F 16D 24/F# 32F']);
  check('...down a half step', nm(up(n => n.s >= 16 && n.s < 32, -1)), '0F 16B 24/Eb 32F');
  check('the tune alone: the names stay, they are the left hand\'s too', nm(up(n => n.h === 'r', 2)), '0F 16C 24/F# 32F');
  check('an octave: the same chords', nm(up(n => true, 12)), nm(p));
  check('as far as there are notes, and no further: nothing goes', [nm(up(n => true, 10, P({ notes: N(['l41@0/16', 'r100@0/16']) }))), show(up(n => true, 10, P({ notes: N(['l41@0/16', 'r100@0/16']) })))], ['0F 16C 32F 48C7', 'l41@0/16 r100@0/16']);
  check('a name over a rest between them goes too', nm(up(n => true, 2, P({ notes: N(['r60@0/4', 'r62@20/4']), over: [{ t: 0, w: 'F' }, { t: 16, w: 'C' }, { t: 40, w: 'C' }] }))), '0G 16D 40C');
  const E = env(), all2 = (k) => k.t >= 16 && k.t < 24, ms = () => E.part('v').notes.filter(n => n.s === 16).map(n => n.m).join();
  E.round('v', all2); const was = ms(), nm0 = E.nm('v'); check('a count beside the buttons, nought to begin with', /\|Transpose\|0\|/.test(E.said()));
  E.heard = []; E.act('ls-tr', null, 1); E.act('ls-tr', null, 1);
  check('two presses: a tone, the name with it, said and heard', [ms(), E.nm('v').split(' ')[2], /\|Transpose\|\+2\|/.test(E.said()), E.heard.length, E.sel().split(' ').length], [was.split(',').map(m => +m + 2).join(), '16:D', true, 2, 5]);
  E.act('ls-undo'); E.act('ls-undo'); check('...Undo, a press at a time', [ms(), E.nm('v')], [was, nm0]);
  E.round('v', all2); check('Alt with the arrows does the same', [E.key('ArrowDown', { altKey: true }) > 0, ms()], [true, was.split(',').map(m => m - 1).join()]); E.act('ls-undo');
  // pulled: a line and a bit is a tone
  E.round('v', all2); const h = E.heads('v', k => k.t === 16 && k.h === 'r')[1], to = (dy) => [{ x: h.x, y: h.y }, { x: h.x + 2, y: h.y - dy / 2 }, { x: h.x + 30, y: h.y - dy }];
  E.press('v', to(U * 7 / 6), { hold: true });
  check('one of them pulled up: how far, and the chord it makes, as it goes', [/cc-ls-tip \|Up 2 half steps\|\|C \u2192 D\|/.test(E.over.join()), (E.ph('v').line.innerHTML.match(/cc-ls-ghost/g) || []).length, ms()], [true, 4, was]);
  E.ev = { pointerId: 1, clientX: h.x + 30, clientY: h.y - U * 7 / 6 }; E.R('_ccLsUp(ev)'); check('...let go: there', [ms(), E.nm('v').split(' ')[2], E.put.length], [was.split(',').map(m => +m + 2).join(), '16:D', 0]);
  E.act('ls-undo'); E.round('v', all2); E.press('v', [{ x: h.x, y: h.y }, { x: h.x, y: h.y - 20 }, { x: h.x + 1, y: h.y }]); check('...pulled and put back: as it was, still chosen, no Undo made of it', [ms(), E.sel().split(' ').length, E.R('_ccS.ls.hist.length')], [was, 5, 0]);
  const g = L.gripAt(E.ph('v').__map, J(E.R('_ccS.ls.is'))); E.press('v', [{ x: g.x, y: g.y }, { x: g.x, y: g.y + U * 7 / 6 }]); check('the handle pulls them too, down', ms(), was.split(',').map(m => m - 2).join());
  E.act('ls-undo'); E.round('v', all2); E.press('v', [{ x: h.x, y: h.y }, { x: h.x, y: h.y - 30 }], { hold: true }); E.key('Escape'); check('Escape while they are pulled: as they were', [ms(), E.put.length, E.R('_ccLsP')], [was, 0, null]);
  E.R('_ccLsChoose(_ccS.ls, "", [])'); E.press('v', [{ x: h.x, y: h.y }, { x: h.x + 30, y: h.y - 30 }]); check('a note not chosen is not pulled: it is a box', [ms(), E.R('_ccS.ls.hist.length'), E.seen[0][0]], [was, 0, '30px 30px']);
  E.round('v', all2); const hov = (x, y) => { E.ev = { pointerType: 'mouse', clientX: x, clientY: y }; E.R('_ccLsOver(_ccS.scHeld.v, ev)'); return [!!E.ph('v')['is-grab'], !!E.ph('v')['is-say']]; }, sy = E.saysOf('v', 'over', 0);
  check('the pointer says what can be pulled, and what can be typed on', [hov(h.x, h.y), hov(sy.x, sy.y), hov(300, 5)], [[true, false], [false, true], [false, false]]);
  const top = env(); top.main = [L.normPass(Object.assign({}, VERSE, { notes: VERSE.notes.concat([{ m: 108, s: 62, d: 2, h: 'r' }]) })), top.main[1]]; top.R('_ccLiveMem = null; _ccScMount()'); top.round('v', k => k.t === 62); top.act('ls-tr', null, 1);
  check('one at the top of the keyboard says so, and is no change', [/cannot go any further/.test(top.toasts.slice(-1)[0]), top.R('_ccDirty()'), top.R('_ccS.ls.fut.length')], [true, false, 0]);
}

section('9. typed on the notes, written in the songbook');
{
  // what the songbook's lines are after typing on a part: each [kind, moment, what]
  const typed = (list, o) => {
    o = o || {}; const E = env(); if (o.sheet) { E.sheet = o.sheet; E.R('libText = sheet.join("\\n"); _ccLiveMem = null'); } if (o.pass) E.main = o.pass.map(x => L.normPass(x)); E.R('_ccLiveMem = null; _ccS.scHeld = {}; _ccScMount()');
    list.forEach(x => { E.op = x.k ? x : { k: x[0], t: x[1], w: x[2] }; E.R('_ccLsDo(' + JSON.stringify(o.id || 'v') + ', op)'); });
    const r = T(() => E.R('_ccSayPlan(SONG, [Object.assign({ id: ' + JSON.stringify(o.id || 'v') + ' }, _ccLsPart(' + JSON.stringify(o.id || 'v') + '))])'));
    return r && typeof r === 'object' ? { l: r.after == null ? null : r.after.split('\n'), did: r.did.map(k => (k.from || '-') + '>' + (k.to || '-')).join(' '), left: r.left.map(k => (k.from || '-') + '>' + (k.to || '-')).join(' '), why: r.why } : r;
  };
  const S = SHEET, was = (r, i) => r && r.l && r.l.map((x, k) => x === S[k] ? '' : k + ':' + x).filter(Boolean);
  check('nothing typed: nothing to write', [typed([]), typed([{ k: 'dels', is: [0, 1] }]), typed([{ k: 'insbars', b: 1, n: 1 }]), typed([{ k: 'delbars', b: 1, n: 1 }])], [null, null, null, null]);
  let r = typed([['over', 8, 'Gm7']]); check('a chord name: that chord, those after it where they were', [was(r), r.did, r.left], [['1:F       Gm7  C         F'], 'Bb>Gm7', '']);
  r = typed([['over', 8, 'Bbmaj7sus2']]); check('...a long one pushes the next along', was(r), ['1:F       Bbmaj7sus2 C         F']);
  check('...taken out', was(typed([['over', 8, '']])), ['1:F            C         F']);
  check('...two in a line, and one in another', was(typed([['over', 0, 'Dm'], ['over', 24, 'Am'], ['over', 48, 'C']])), ['1:Dm      Bb   C         Am', '3:Dm         Gm        C       F']);
  check('...the only chords of a line all gone: the line goes with them', typed(['0', '8', '16', '24'].map(t => ['over', +t, ''])).l, S.filter((x, i) => i !== 1));
  check('a name put in where there is none: over the letter sung there', [was(typed([['over', 4, 'Am']])), was(typed([['over', 20, 'Am']]))], [['1:F  Am   Bb   C         F'], ['1:F       Bb   C     Am  F']]);
  check('...after the last word of a line, past its end', was(typed([['over', 60, 'Gm']])), ['3:Dm         Gm        C7      F     Gm']);
  const bare = ['[Verse 1]', S[2], S[3], S[4], S[5], S[6], S[7]]; r = typed([['over', 8, 'Bb']], { sheet: bare }); check('...over a line that has none: a line of chords for it', r.l && r.l.slice(0, 4), ['[Verse 1]', '        Bb', S[2], S[3]]);
  r = typed([['word', 8, 'light']]); check('a word: that word, its line\'s chords kept over theirs', [was(r), r.did], [['1:F       Bb    C         F', '2:Morning light above the hill'], 'star>light']);
  check('...a shorter one', was(typed([['word', 8, 'sun']])), ['1:F       Bb  C         F', '2:Morning sun above the hill']);
  check('...one sung in two pieces, changed in one', was(typed([['word', 12, 'be-'], ['word', 16, 'low']])), ['2:Morning star below the hill']);
  check('only sung longer, or cut in other places: the same word', [typed([['word', 0, 'Mo-'], ['word', 2, 'o-'], ['word', 4, 'rning']]).l, typed([['word', 0, 'Morn-'], ['word', 4, 'ing']]).l].map(l => l && l.join() === S.join()), [true, true]);
  check('...with the next word changed as well, only that one', was(typed([['word', 0, 'Mo-'], ['word', 2, 'o-'], ['word', 4, 'rning'], ['word', 8, 'suns']])), ['2:Morning suns above the hill']);
  check('...and one its dash was left off', typed([['word', 0, 'Morn'], ['word', 4, 'ing']]).l.join() === S.join());
  check('a comma, a capital', [was(typed([['word', 24, 'hill,']])), was(typed([['word', 8, 'Star']]))], [['2:Morning star above the hill,'], ['2:Morning Star above the hill']]);
  check('what the songbook has round a word stays', typed([['word', 24, 'vale']], { sheet: S.map((x, i) => i === 2 ? 'Morning star above the \u201chill\u201d;' : x) }).l[2], 'Morning star above the \u201cvale\u201d;');
  check('a word taken out, a word put in', [was(typed([['word', 20, '']])), was(typed([['word', 28, 'again']]))], [['1:F       Bb   C     F', '2:Morning star above hill'], ['2:Morning star above the hill again']]);
  check('...two for one, one for two', [was(typed([['word', 8, 'light shines']])).slice(-1), was(typed([['word', 20, ''], ['word', 24, 'us']])).slice(-1)], [['2:Morning light shines above the hill'], ['2:Morning star above us']]);
  // bars of the notes' own
  const E = env(); E.round('v', bar2); E.act('ls-copy'); E.press('v', [{ x: E.ph('v').__map.sys[1].bars[1], y: 300 }]); E.act('ls-lay', 'bar'); const at = E.part('v').words.filter(k => k.t >= 64).map(k => k.t);
  E.op = { k: 'word', t: at[0], w: 'low' }; E.R('_ccLsDo("v", op)'); E.op = { k: 'over', t: 64, w: 'E' }; E.R('_ccLsDo("v", op)'); r = J(E.R('_ccSayPlan(SONG, [Object.assign({ id: "v" }, _ccLsPart("v"))])'));
  check('a line sung once more in the notes than in the songbook: typed there, it stays in the notes', [r.after === r.before, r.did.length, r.left.length > 0], [true, 0, true]);
  E.op = { k: 'word', t: 8, w: 'light' }; E.R('_ccLsDo("v", op)'); r = J(E.R('_ccSayPlan(SONG, [Object.assign({ id: "v" }, _ccLsPart("v"))])')); check('...and the one it was copied from can still be changed', [r.after.split('\n')[2], r.did.length], ['Morning light above the hill', 1]);
  const TW = ['[Chorus]', 'G      D', 'Glory, glory', 'G      D', 'Glory, glory'], tw = (id, o) => Object.assign({}, CHORUS, { id, notes: chords([[0, 'G'], [8, 'D'], [16, 'G'], [24, 'D']]), words: sung('0:Glo- 4:ry, 8:glo- 12:ry 16:Glo- 20:ry, 24:glo- 28:ry') }, o);
  check('a line sung twice: only the one typed on', typed([['word', 24, 'high'], ['word', 28, 'er']], { id: 'c', sheet: TW, pass: [tw('c')] }).l.slice(1), ['G      D', 'Glory, glory', 'G      D', 'Glory, high er']);
  const half = { bars: 1, notes: chords([[0, 'G'], [8, 'D']]), words: sung('0:Glo- 4:ry, 8:glo- 12:ry') };
  check('...in two parts, one after the other', [typed([['over', 8, 'Em']], { id: 'd', sheet: TW, pass: [tw('c', half), tw('d', half)] }).l.slice(1), typed([['word', 8, 'ho-'], ['word', 12, 'ly']], { id: 'c', sheet: TW, pass: [tw('c', half), tw('d', half)] }).l.slice(1)], [['G      D', 'Glory, glory', 'G      Em', 'Glory, glory'], ['G      D', 'Glory, holy', 'G      D', 'Glory, glory']]);
  const echo = Object.assign({}, VERSE, { words: VERSE.words.concat(sung('28:(shi- 30:ning)')) }); r = typed([['word', 28, '(glow-'], ['word', 30, 'ing)']], { pass: [echo, CHORUS] }); check('a second voice\'s words the songbook has not: the notes\' own', [r.l.join() === S.join(), r.left], [true, '(shining)>(glowing)']);
  r = typed([['over', 8, 'N.C.']]); check('a name that is no chord is not put in a line of chords', [r.l.join() === S.join(), r.left], [true, 'Bb>N.C']);
  const GO = ['[Chorus]', 'G', 'Go']; r = typed([['word', 0, 'A']], { id: 'c', sheet: GO, pass: [tw('c', { bars: 1, notes: chords([[0, 'G']]), words: sung('0:Go') })] });
  check('a line that would no longer read as words is left alone, and said', [r.l, r.did, /no longer read/.test(r.why)], [GO, '', true]);
  check('put back as it was: nothing to write', typed([['over', 8, 'Gm'], ['over', 8, 'Bb'], ['word', 8, 'sun'], ['word', 8, 'star']]), null);
}

section('10. typed on the page');
{
  const tap = (E, id, k, t) => E.press(id, [E.saysOf(id, k, t)]);
  const E = env({ answer: 'save' }); tap(E, 'v', 'over', 8);
  check('a chord name tapped: a field over it, holding it', [E.field().value, E.field().focused, /cc-ls-in--over/.test(E.field().className)], ['Bb', true, true]);
  check('what is typed is not taken for the page\'s keys', [E.type('Gm', 'c', { ctrlKey: true }), E.type('Gm', 'Delete')], [0, 0]);
  check('...Enter keeps it: on the page, not saved yet', [E.type('Gm7'), E.field(), E.nm('v').split(' ')[1], E.R('_ccDirty()'), E.R('texts.length')], [1, undefined, '8:Gm7', true, 0]);
  tap(E, 'v', 'word', 8); check('a word tapped', E.field().value, 'star'); E.type('sun', 'Escape'); check('...Escape leaves it as it was', [E.field(), E.part('v').words[2].w], [undefined, 'star']);
  tap(E, 'v', 'word', 8); E.type('light', 'Tab'); E.timers.splice(0).forEach(f => f()); check('...Tab keeps it and goes on to the next', [E.part('v').words[2].w, E.field() && E.field().value], ['light', 'a-']); E.type('a-', 'Tab', { shiftKey: true }); E.timers.splice(0).forEach(f => f()); check('...and Shift with it back', E.field().value, 'light'); E.type('light');
  tap(E, 'v', 'over', 0); E.type('hello'); check('not a chord: said, and the field stays', [/starts with its letter/.test(E.toasts.slice(-1)[0]), !!E.field(), E.nm('v').split(' ')[0]], [true, true, '0:F']); E.type('', 'Escape');
  E.act('ls-save'); await tick();
  check('saved: in the songbook\'s own words, once', [E.R('texts.length'), E.lines(1, 3), J(E.writes)], [1, ['F       Gm7   C         F', 'Morning light above the hill'], ['book']]);
  check('...the notes follow the songbook there: no name of their own is kept', [E.own.v.over.filter(k => k.t === 8), E.nm('v').split(' ')[1], E.own.v.words[2].w, /Morning light/.test(E.own.v.said)], [[{ t: 8, w: 'Gm7' }], '8:Gm7', 'light', true]);
  check('...said, with its Undo', [E.toasts.slice(-1)[0], E.opts.slice(-1)[0].action], ['Saved. In the songbook too: B\u266d \u2192 Gm7, \u201cstar\u201d \u2192 \u201clight\u201d.', 'Undo in the songbook']);
  E.opts.slice(-1)[0].onAction(); check('...which puts the songbook back, the notes with it', [E.lines(0, 9).join() === SHEET.join(), E.nm('v').split(' ')[1], E.part('v').words[2].w], [true, '8:Bb', 'star']);
  const U = env(); tap(U, 'v', 'over', 8); U.type('Gm'); U.act('ls-save'); await tick(); U.R('_sbSetCopyWords(SONG, "Something else")'); U.opts.slice(-2)[0]; U.opts.filter(o => o.onAction).pop().onAction(); check('...not over words changed since', [U.lines(0, 1), /changed since/.test(U.toasts.slice(-1)[0])], [['Something else'], true]);
  const F = env(); tap(F, 'v', 'over', 8); F.type('Gm'); F.refuse = 'no connection'; F.act('ls-save'); await tick();
  check('the notes refused: the songbook has its words back, and it is all still there to save', [F.lines(0, 9).join() === SHEET.join(), F.R('_ccDirty()'), F.nm('v').split(' ')[1]], [true, true, '8:Gm']);
  F.refuse = ''; F.act('ls-save'); await tick(); check('...then it is', [F.lines(1, 2), J(F.writes)], [['F       Gm   C         F'], ['book']]);
  const Lk = env(); tap(Lk, 'v', 'over', 8); Lk.type('Gm'); Lk.R('mayWrite = false'); Lk.act('ls-save'); await tick(); check('somebody else has the song open to edit: nothing is saved, nothing is lost', [Lk.R('texts.length'), J(Lk.writes), Lk.R('_ccDirty()')], [0, [], true]);
  const M = env(); M.R('_ccS.main = true; _ccLiveMem = null; _ccScMount()'); M.op = { k: 'word', t: 8, w: 'light' }; M.R('_ccLsDo("v", op)'); M.act('ls-save'); await tick(); check('typed on the master copy, no songbook is changed', [M.R('texts.length'), J(M.writes)], [0, ['main']]);
  const Fm = env(); Fm.R('_sbmLinesOf = function() { return null; }'); tap(Fm, 'v', 'over', 8); Fm.type('Gm'); Fm.act('ls-save'); await tick(); check('words reworked as formatted text: kept in the notes, and said', [Fm.R('texts.length'), /Only in the notes: B\u266d \u2192 Gm, because/.test(Fm.toasts.slice(-1)[0]), J(Fm.own.v.over.filter(k => k.t === 8))], [0, true, [{ t: 8, w: 'Gm', x: 'Bb' }]]);
  const B = env(), s0 = B.saysOf('v', 'over', 0), s1 = B.saysOf('v', 'over', 16); B.press('v', [{ x: s0.x - 20, y: s0.y - 5 }, { x: s1.x + 20, y: s1.y + 5 }]); check('a box over names alone opens the first of them', B.field() && B.field().value, 'F');
  B.field().value = 'Dm'; B.press('v', [{ x: 75, y: 20 }]); check('...a press elsewhere keeps what is in it', [B.field(), B.nm('v').split(' ')[0]], [undefined, '0:Dm']); B.act('ls-undo');
  B.R('_ccLsChoose(_ccS.ls, "", [])'); B.round('c', k => k.t === 28); B.act('ls-say', 'over'); check('Chord name, on a note with none', [B.field().value, B.field().placeholder], ['', 'Chord']); const sel = B.sel(); B.type('Am'); check('...put in, the note still chosen', [B.nm('c').split(' ').slice(-1)[0], B.sel()], ['28:Am', sel]);
  B.act('ls-say', 'word'); check('Word, on the same', B.field().value, ''); B.field().value = 'now'; B.act('ls-save'); await tick(); check('Save keeps a word still being typed', B.lines(6, 8), ['G      D       G     Am', 'Shine upon the water now']);
  const TR = env(); TR.round('v', k => k.t >= 16 && k.t < 24); TR.act('ls-tr', null, 2); TR.act('ls-save'); await tick(); check('transposed, its chords are the songbook\'s chords too', TR.lines(1, 2), ['F       Bb   D         F']);
  const PS = env(); PS.round('c', k => k.t < 8); PS.act('ls-copy'); PS.press('v', [PS.heads('v', k => k.t === 32)[0]]); PS.act('ls-lay', 'over'); PS.act('ls-save'); await tick(); check('notes pasted, and their words left where there are others: nothing typed, nothing written', PS.R('texts.length'), 0);
}

section('11. a part\'s alternatives');
{
  const m0 = { v: L.normPass(Object.assign({}, VERSE, { when: 'w1' })), c: L.normPass(CHORUS) }, o = (id, name) => ({ id, name, by: 'Ben', when: 'w9' }), quiet = L.normPass(Object.assign({}, VERSE, { notes: VERSE.notes.slice(0, 6), bars: 2 }));
  const m1 = T(() => L.altKeep(m0, 'v', quiet, o('a1', 'Quiet'))), said = (m, id) => { const a = L.altsOf(m, id || 'v'); return (a.now || '-') + ': ' + a.list.map(x => x.id + ' ' + x.name + ' ' + x.p.bars).join(', '); };
  check('one kept: beside the parts, which are as they were', [said(m1), JSON.stringify(m1.v) === JSON.stringify(m0.v), said(m1, 'c')], ['-: a1 Quiet 2', true, '-: ']);
  check('...a copy of the app from before reads past it', T(() => L.passOwn({ b: m1 }, 'b').map(p => p.id)), ['v', 'c']);
  const m2 = T(() => L.altUse(m1, 'v', 'a1', o('a2', 'As it was')));
  check('put in use: the one that was steps back into its place', [said(m2), m2.v.bars, m2.v.id, m2.v.when], ['Quiet: a2 As it was 4', 2, 'v', 'w9']);
  const m3 = T(() => L.altUse(m2, 'v', 'a2', o('a3', 'x'))); check('...and back again, by its name, note for note', [said(m3), JSON.stringify(m3.v.notes) === JSON.stringify(m0.v.notes)], ['As it was: a3 Quiet 2', true]);
  const m4 = T(() => L.altUse(T(() => L.altKeep(m0, 'c', m0.c, o('b1', 'One'))), 'c', 'b1', o('b2', 'Two'))); check('several, each part\'s its own', [said(T(() => L.altKeep(m4, 'v', quiet, o('a1', 'Quiet')))), said(m4, 'c')], ['-: a1 Quiet 2', 'One: b2 Two 2']);
  const bare = { c: m0.c }, m5 = T(() => L.altUse(T(() => L.altKeep(bare, 'v', quiet, o('a1', 'Quiet'))), 'v', 'a1', o('a2', 'x'))); check('from the master copy\'s: that needs no keeping', [said(m5), m5.v.bars], ['Quiet: ', 2]);
  const m6 = T(() => L.altMain(m5, 'v', o('a4', 'x'))); check('back to the master copy: this songbook\'s is kept', [said(m6), m6.v === undefined], ['-: a4 Quiet 2', true]);
  check('one not there any more, or a thirteenth: not done', [T(() => L.altUse(m1, 'v', 'zz', o('q', 'q'))), T(() => L.altKeep(Array.from({ length: 12 }).reduce((m, _, i) => L.altKeep(m, 'v', quiet, o('k' + i, 'n')), m0), 'v', quiet, o('q', 'q')))], [null, null]);
  check('renamed; the one in use too; deleted', [said(T(() => L.altName(m1, 'v', 'a1', 'Soft'))), said(T(() => L.altName(m1, 'v', '', 'Full'))), said(T(() => L.altDel(m1, 'v', 'a1'))), T(() => L.altDel(m1, 'v', 'a1'))['~alts']], ['-: a1 Soft 2', 'Full: a1 Quiet 2', '-: ', undefined]);

  const O = env({ off: true }); O.R('_ccScMount()'); check('nothing kept, only being read: nothing about it on the page', O.R('_ccAltBtn(_ccScLive(SONG).pass[0])'), '');
  const E = env({ own: { v: L.normPass(Object.assign({}, VERSE, { when: 'w1' })) } }), btn = (id) => String(E.R('_ccAltBtn(_ccScLive(SONG).pass.filter(function(p) { return p.id === "' + id + '"; })[0])')).replace(/<[^>]+>/g, ''), panel = () => String(E.R('_ccAltHtml(_ccScLive(SONG).pass[0], "Verse (bars 1\u20134)")')), kept = (id) => said(E.own, id);
  check('choosing notes: each part says it can be kept', [btn('v'), btn('c')], ['Keep as an alternative', 'Keep as an alternative']);
  E.alt('alt-open', 'v'); check('its panel: the one in use, the master copy, and how to keep it', [/Alternatives for Verse</.test(panel()), /This songbook\u2019s own/.test(panel()), /data-alt="~main">Use this/.test(panel()), /alt-keep/.test(panel())], [true, true, true, true]);
  E.name = 'Full & bright'; E.alt('alt-keep', 'v'); await tick();
  check('kept, by the name given', [J(E.asked), kept('v').replace(/a\w+ /, ''), btn('v'), /Full &amp; bright<\/b>/.test(panel())], [['Keep as an alternative'], '-: Full & bright 4', '1 alternative', true]);
  check('...as it is stored, not with the names it shows today', [J(L.altsOf(E.own, 'v').list[0].p.over), E.nm('v').split(' ').length], [J(E.own.v.over), 8]);
  E.round('v', k => k.t >= 32); E.act('ls-barx'); E.answer = 'save'; E.asked = []; const id1 = L.altsOf(E.own, 'v').list[0].id; E.alt('alt-use', 'v', id1); await tick(); await tick(); await tick();
  check('notes not saved are asked about first, then it is put in use', [J(E.asked), kept('v').replace(/\ba\w+ (?=As)/, ''), E.part('v').bars, E.part('v').notes.length], [['Save these notes?'], 'Full & bright: As it was, ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' 2', 4, 32]);
  E.R('_ccS.altSee = ' + JSON.stringify(L.altsOf(E.own, 'v').list[0].id)); const see = T(() => E.R('_ccAltShown(SONG, "v", _ccS.altSee)')); check('one is looked at in its place, with the songbook\'s chords, and nothing changes', [see.bars, (see.over || []).map(k => k.t + k.w).join(' '), E.part('v').bars, /data-sc-music="alt~v~/.test(panel())], [2, '0F 8Bb 16C 24F', 4, true]);
  E.press('v', [{ x: 1, y: 1 }]); E.ev = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 80, clientY: 90, preventDefault() {}, target: { closest: (s) => /cc-ls-in/.test(s) ? null : Object.assign(E.ph('v'), { __pid: 'alt~v~x:' }) } }; check('...nor are its notes chosen', E.R('_ccLsDown(ev)'), false); E.ph('v').__pid = 'v:';
  E.played = []; E.alt('alt-hear', 'v', E.R('_ccS.altSee')); check('...and heard', E.played.map(x => x[0]), [see.notes.length]);
  E.own = Object.assign({}, E.own, { v: Object.assign({}, E.own.v, { when: 'w77', notes: E.own.v.notes.slice(0, 20) }) }); E.alt('alt-use', 'v', '~main'); await tick(); await tick(); check('what another device saved meanwhile is what is kept', [L.altsOf(E.own, 'v').list[0].p.notes.length, E.own.v], [20, undefined]);
  E.yes = false; const n0 = L.altsOf(E.own, 'v').list.length; E.alt('alt-del', 'v', L.altsOf(E.own, 'v').list[0].id); await tick(); E.yes = true; const n1 = L.altsOf(E.own, 'v').list.length; E.alt('alt-del', 'v', L.altsOf(E.own, 'v').list[0].id); await tick(); check('deleted only when that is meant', [n0, n1, L.altsOf(E.own, 'v').list.length], [2, 2, 1]);
  E.refuse = 'no connection'; const b4 = kept('v'); E.alt('alt-use', 'v', L.altsOf(E.own, 'v').list[0].id); await tick(); check('refused: said, and as it was', [/Could not do it: no connection/.test(E.toasts.slice(-1)[0]), kept('v')], [true, b4]);
  E.R('_ccS.main = true'); check('looking at the master copy: none of it', [btn('v'), panel()], ['', '']);
  check('a part is named with the bars it has now', T(() => ['_ccScName("Ending (bars 87\u201396)", { bars: 10 }, 82)', '_ccScName("Tag (bar 5)", { bars: 1 }, 4)', '_ccScName("Verse 2", { bars: 8 }, 4)', '_ccScName("Intro (bars 1\u20133)", { bars: 4, pick: 4 }, 0)'].map(c => E.R(c))), ['Ending (bars 83\u201392)', 'Tag (bar 5)', 'Verse 2', 'Intro (bars 1\u20133)']);
}

section('12. an empty bar');
{
  const p = P(), g = geoOf(p), ln = (geo, q) => T(() => L.barLines(geo, q)).map(k => k.b + '@' + k.sys + ':' + Math.round(k.x) + (k.start ? ' start' : ''));
  check('every bar line once: the end of a line of music is the start of the next', ln(g, p), ['0@0:10 start', '1@0:143', '2@0:243', '3@1:143', '4@1:243']);
  check('nothing before a pickup', ln(geoOf(P(PICK)), P(PICK))[0].slice(0, 2), '1@');
  const e2 = T(() => L.passOp(p, { k: 'insbars', b: 2, n: 1 }).p), eg = geoOf(e2);
  check('a bar with nothing in it at the start of a line has its own place there', [T(() => L.readBars(eg, e2, 1)), ln(eg, e2).length], [{ b0: 2, xs: [54, 143, 243] }, 6]);
  const none = P({ bars: 2, notes: N(['r60@0/4']), words: [], over: [], dyn: [], marks: [] }), ng = geoOf(none, 1); check('...and a line of nothing else', T(() => L.readBars(ng, none, 1)).b0, 1);
  const at = (x, y, q, geo) => { const a = T(() => L.barAt(geo || g, q || p, x, y)); return a && a.b; };
  check('the bar at a place', [at(100, 90), at(200, 150), at(100, 290), at(20, 90), at(300, 90), at(100, 900)], [0, 1, 2, null, null, null]);
  check('nothing struck in it, nor held into it', T(() => [L.barBare(e2, 2), L.barBare(e2, 1), L.barBare(P({ notes: N(['r60@0/20']) }), 1), L.barBare(P({ notes: N(['r60@0/16']) }), 1)]), [true, false, false, true]);

  const plus = (E, id) => { const a = E.ph(id || 'v').adds; return a ? (a.innerHTML.match(/<button[^>]*>/g) || []).map(b => ({ b: +/data-b="(\d+)"/.exec(b)[1], id: /data-id="([^"]*)"/.exec(b)[1], say: /title="([^"]*)"/.exec(b)[1], at: /left:([\d.]+)%;top:([\d.]+)%/.exec(b).slice(1).map(Number) })) : null; };
  const add = (E, id, b) => { E.bt = { getAttribute: (a) => a === 'data-id' ? id : a === 'data-b' ? String(b) : null }; E.R('_ccLsAct("ls-add", bt)'); }, fresh = (E) => E.R('_ccS.ls.added = 0');
  const O = env({ off: true }); O.R('_ccScMount()'); check('only read, the page has no +', plus(O), null);
  O.R('_ccS.scParts = true; _ccScMount()'); check('Edit parts: one on every bar line, saying where', plus(O).map(k => k.say), ['Add an empty bar before bar 1', 'Add an empty bar between bars 1 and 2', 'Add an empty bar between bars 2 and 3', 'Add an empty bar between bars 3 and 4', 'Add an empty bar after bar 4']);
  const T0 = O.ph('v').__map; check('...on the line itself, in the middle of the upper staff', plus(O)[1].at, [+(T0.sys[0].bars[0] / T0.W * 100).toFixed(3), +((T0.sys[0].r - 4 * U) / T0.H * 100).toFixed(3)]);
  check('...numbered on from the parts before', (O.ph('c').__bar0 = 4, O.ph('c').adds = null, O.R('_ccLsAdds(_ccS.scHeld.c)'), plus(O, 'c').map(k => k.say.slice(17))), ['before bar 5', 'between bars 5 and 6', 'after bar 6']);
  O.ph('v').__pid = 'alt~v~x:'; O.R('_ccLsAdds(_ccS.scHeld.v)'); check('...not on an alternative only looked at', plus(O), null); O.ph('v').__pid = 'v:';
  add(O, 'v', 2); check('pressed: Select comes on by itself, the bar is in, and what it is is said', [O.R('!!_ccLsOn()'), O.part('v').bars, J(O.R('_ccS.ls.bar')), /\|Bar 3 is empty\|Verse\|/.test(O.said()), /Write in it\|Remove bar/.test(O.said()), O.R('scrolling')], [true, 5, { id: 'v', b: 2 }, true, true, false]);
  check('...everything after it a bar later, names and words with it', [O.nm('v'), O.wd('v').split(' ').slice(7, 9).join(' ')], ['0:F 8:Bb 16:C 24:F 48:Dm 56:Gm 64:C7 72:F', '48:bright 52:and']);
  check('...marked on the page, and not saved yet', [/<rect class="cc-ls-bar" x="54"/.test(O.ph('v').lay), O.R('_ccDirty()'), J(O.writes)], [true, true, []]);
  add(O, 'v', 2); check('pressed twice in one go: one bar', O.part('v').bars, 5); fresh(O); add(O, 'v', 5); check('...a press later: another, at the end', [O.part('v').bars, J(O.R('_ccS.ls.bar'))], [6, { id: 'v', b: 5 }]);
  O.act('ls-undo'); O.act('ls-undo'); check('Undo, a bar at a time', [O.part('v').bars, O.nm('v'), O.R('_ccDirty()'), O.R('_ccS.ls.bar')], [4, '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F', false, null]);
  const Fu = env({ off: true }); Fu.main = [L.normPass(Object.assign({}, VERSE, { bars: 64 })), Fu.main[1]]; Fu.R('_ccS.scParts = true; _ccLiveMem = null; _ccScMount()'); add(Fu, 'v', 1); check('no room for one more: said, and the page is only read again', [/64 bars at the most/.test(Fu.toasts[0]), Fu.R('_ccLsOn()')], [true, null]);

  const E = env(); check('Select has them too', plus(E).length, 5);
  add(E, 'v', 1); const g1 = E.ph('v').__map, mid = { x: 200, y: 150 };
  E.press('v', [mid]); check('tapped again, it is let go', [E.R('_ccS.ls.bar'), /Drag a box/.test(E.said())], [null, true]);
  E.press('v', [mid]); check('an empty bar tapped is chosen', J(E.R('_ccS.ls.bar')), { id: 'v', b: 1 });
  E.press('v', [{ x: 126, y: 150 }]); check('...and one with notes in it', J(E.R('_ccS.ls.bar')), { id: 'v', b: 0 });
  E.press('v', [mid]); check('Escape lets it go', [E.key('Escape') > 0, E.R('_ccS.ls.bar'), E.part('v').bars], [true, null, 5]);
  E.press('v', [mid]); check('Delete takes it out again', [E.key('Delete') > 0, E.part('v').bars, E.nm('v')], [true, 4, '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F']);
  E.act('ls-undo'); E.round('v', k => k.t < 16); E.act('ls-copy'); check('while copied notes wait for their place, a bar line is that place: no +', plus(E), null);
  E.key('Escape'); check('...then they are back', plus(E).length, 6);
  E.press('v', [mid]); check('with notes copied, they can go in it', /\|Write in it\|Paste 8 notes here\|Remove bar\|More/.test(E.said()), true); E.key('v', { ctrlKey: true });
  check('...by Ctrl+V: in that bar, where they stood in theirs, with their words', [show(E.part('v'), 16, 32), E.wd('v').split(' ').slice(4, 7).join(' '), E.sel().split(' ').length, E.part('v').bars], [show(E.part('v'), 0, 16).replace(/@(\d+)/g, (a, n) => '@' + (+n + 16)), '16:Mor- 20:ning 24:star', 9, 5]);
  E.act('ls-undo'); E.round('v', k => k.t < 40); E.act('ls-copy'); E.key('Escape'); E.press('v', [mid]); E.act('ls-barp'); check('more than fits in it: asked before they go over the notes after it', [show(E.part('v'), 16, 32), /there are notes there already/.test(E.said()), /Paste in their place\|Keep both/.test(E.said())], ['', true, true]);
  const Wn = env({ answer: 'save' }); add(Wn, 'v', 2); Wn.act('ls-barw'); check('Write in it: on the page, the bar still marked', [Wn.R('_ccS.ls.tool'), J(Wn.R('_ccS.ls.bar')), J(Wn.asked)], ['write', { id: 'v', b: 2 }, []]); Wn.act('ls-barm'); await tick(); await tick(); await tick();
  check('More: saved first, then the editor at that bar, ready to write', [J(Wn.asked), Wn.own.v && Wn.own.v.bars, Wn.editor, Wn.R('_ccS.pd.tool'), Wn.R('_ccS.pd.cur'), Wn.R('_ccS.pdTo'), Wn.R('_ccS.scBack')], [['Save these notes?', 'Save these notes where?'], 5, 'v', 'write', 32, 32, 'v']);
  check('...the songbook\'s own words and chords are as they were', [Wn.R('texts.length'), Wn.R('sheet').join() === SHEET.join()], [0, true]);
  const Sv = env({ answer: 'save' }); add(Sv, 'v', 2); Sv.act('ls-save'); await tick(); await tick(); check('saved: every chord name where it was seen', Sv.nm('v'), '0:F 8:Bb 16:C 24:F 48:Dm 56:Gm 64:C7 72:F');

  // something typed, and a button pressed straight away
  const Ty = env({ answer: 'keep' }), open = (t) => { Ty.press('v', [Ty.saysOf('v', 'over', t)]); return Ty.field(); }, btn = { closest: (s) => s === 'button' ? btn : null, disabled: false, getAttribute: (a) => a === 'data-cc-act' ? 'ls-on' : null };
  let f = open(8); f.value = 'Gm7'; Ty.ev = { pointerId: 1, pointerType: 'mouse', button: 0, target: btn, preventDefault() {} };
  check('what is typed counts as not saved', Ty.R('_ccDirty()'), true);
  check('a press on a button leaves the field alone: the row under it is not drawn again', [Ty.R('_ccLsDown(ev)'), Ty.field() === f], [false, true]);
  Ty.ck = { target: { closest: () => btn } }; Ty.R('_ccOnClick(ck)'); await tick(); check('...its click keeps it, then does what it is for', [Ty.field(), Ty.nm('v').split(' ')[1], J(Ty.asked)], [undefined, '8:Gm7', ['Save these notes?']]);
  f = open(0); f.value = 'hello'; Ty.asked = []; Ty.R('_ccOnClick(ck)'); check('...not while what is typed cannot be kept', [Ty.field() === f, J(Ty.asked)], [true, []]);
  f.value = 'F6'; Ty.timers.length = 0; f.on.blur(); check('left, it is kept a moment later', [Ty.field() === f, (Ty.timers.splice(0).forEach(x => x()), Ty.field()), Ty.nm('v').split(' ')[0]], [true, undefined, '0:F6']);
  f = open(16); f.value = 'C9'; f.on.blur(); Ty.document.activeElement = f; Ty.timers.splice(0).forEach(x => x()); check('...unless it has the cursor again', Ty.field() === f, true);
}

section('13. written, sung and rubbed out on the page');
{
  const p = P(), g = geoOf(p), x = (t) => 60 + (t % 32) * 5 + (t % 32 >= 16 ? 20 : 0), wr = (px, py, fine, q) => { const a = T(() => L.writeAt(q ? q.g : g, q ? q.p : p, px, py, fine)); return a && a.h + a.step + '@' + a.t; };
  check('a line or a space, on the staff nearer to it', [wr(x(4), 90), wr(x(4), 90 - 4 * U), wr(x(4), 90 - 5 * U), wr(x(4), 170), wr(x(4), 170 - 7 * U)], ['r28@4', 'r32@4', 'r33@4', 'l16@4', 'l23@4']);
  check('...as far above and below as is written', [wr(x(4), 90 - 24 * U), wr(x(4), 208)], ['r49@4', 'l7@4']);
  check('across, where something is struck, else the half beat there', [wr(x(4) + 4, 80), wr(x(6) + 1, 80), wr(x(20) - 3, 80), wr(x(6) + 4, 80)], ['r31@4', 'r31@6', 'r31@20', 'r31@8']);
  check('...as near together as the note is short', [wr(x(6) - 3, 80, 1), wr(x(6) - 3, 80)], ['r31@5', 'r31@6']);
  const bare = T(() => L.passOp(p, { k: 'insbars', b: 1, n: 1 }).p), bg = { g: geoOf(bare), p: bare }; check('in a bar with nothing in it', wr(x(16) - 1, 80, 0, bg), 'r31@16');
  check('off the music: nowhere', [wr(20, 80), wr(x(4), -80)], [null, null]);
  const sing = (px, q) => { const a = T(() => L.singAt(q ? q.g : g, q ? q.p : p, px, 130)); return a && a.t; };
  check('a word goes to the note nearest', [sing(x(4) + 6), sing(x(6) + 3), sing(x(30))], [4, 8, 28]);
  check('...of the left hand, where it is alone; in an empty bar, to a place in it', [(() => { const q = P({ words: [], notes: N(['l41@0/8', 'l43@8/8', 'r60@16/16']) }); return sing(x(9), { g: geoOf(q), p: q }); })(), sing(x(16) - 4, bg)], [8, 16]);
  check('...the tune\'s, not what the left hand has under it', T(() => [L.singNext(P({ words: [], notes: N(['r60@0/4', 'l43@4/4', 'r62@8/8']) }), 0, 1), L.singNext(P({ words: [], notes: N(['l41@0/8', 'l43@8/8', 'r60@16/16']) }), 0, 1)]), [8, 8]);
  check('the next note, and the one before', T(() => [L.singNext(p, 4, 1), L.singNext(p, 4, -1), L.singNext(p, 0, -1), L.singNext(p, 1000, 1)]), [8, 0, null, null]);

  const cl = T(() => L.passOp(p, { k: 'clear', b: 1 })); check('a bar emptied, and left there: its notes, words, names and signs', [cl.p.bars, show(cl.p, 16, 32), cl.p.words.filter(w => w.t >= 16 && w.t < 32), cl.p.over.filter(w => w.t >= 16 && w.t < 32), cl.sels], [4, '', [], [], []]);
  check('...the rest where it was', [show(cl.p, 0, 16), show(cl.p, 32), cl.p.words], [show(p, 0, 16), show(p, 32), p.words.filter(w => w.t < 16 || w.t >= 32)]);
  check('...the last one too', T(() => [L.passOp(p, { k: 'clear', b: 3 }).p.bars, show(L.passOp(p, { k: 'clear', b: 3 }).p, 48)]), [4, '']);
  check('...a note held into it ends there', show(T(() => L.passOp(P({ notes: N(['r60@8/16', 'r62@32/4']) }), { k: 'clear', b: 1 }).p)), 'r60@8/8 r62@32/4');
  check('several words and names taken out at once', T(() => { const q = L.passOp(p, { k: 'unsay', words: [0, 8], over: [0] }).p; return [q.words.length - p.words.length, q.over.map(k => k.t).indexOf(0), show(q) === show(p)]; }), [-2, -1, true]);
  const W = (o, op) => T(() => { const q = L.passOp(P(Object.assign({ words: [{ t: 4, w: 'King,' }], over: [{ t: 4, w: 'G' }] }, o)), Object.assign({ k: 'word', t: 4, to: 16, names: true }, op)).p; return (q.words || []).map(k => k.t + k.w).join(' ') + ' | ' + (q.over || []).map(k => k.t + k.w).join(' '); }), rest = { notes: N(['r60@0/4', 'r62@16/4']) };
  check('a word moved takes its chord name with it, when nothing is played where it was', [W(rest), W({}), W(Object.assign({ over: [{ t: 4, w: 'G' }, { t: 16, w: 'C' }] }, rest)), W(rest, { names: false })], ['16King, | 16G', '16King, | 4G', '16King, | 4G 16C', '16King, | 4G']);

  // the page
  const X = (t) => 60 + (t % 32) * 5 + (t % 32 >= 16 ? 20 : 0), Yr = 90, press = (E, id, t, y, how) => E.press(id, [{ x: X(t), y: y + Math.floor(t / 32) * 200 }], how), tools = (h) => (h.match(/data-cc-act="ls-tool" data-v="\w+" aria-pressed="\w+"/g) || []).map(k => k.replace(/^.*data-v="(\w+)" aria-pressed="(\w+)"/, '$1 $2')).join(', '), draw = (E, id) => E.ph(id || 'v').line.innerHTML;
  const O = env({ off: true }); O.R('_ccScMount()'); check('only read: no tools', O.R('_ccLsHtml()'), '');
  O.R('_ccS.scParts = true'); check('Edit parts: the four of them along the foot, before anything is pressed', tools(O.R('_ccLsHtml()')), 'choose false, write false, words false, erase false');
  O.R('_ccS.mark = { id: "v", t: 0 }'); check('...giving way to See the notes', O.R('_ccLsHtml()'), ''); O.R('_ccS.mark = null');
  O.act('ls-tool', 'write'); check('one pressed: what a press does from then on', [O.R('_ccS.ls.tool'), tools(O.R('_ccLsHtml()')), O.R('scrolling')], ['write', 'choose false, write true, words false, erase false', false]);

  const T0 = env(); T0.round('v', k => k.t === 16); const c0 = T0.sel(); T0.act('ls-tool', 'write'); check('notes chosen are let go for it', [!!c0, T0.sel(), /Tap a line or space/.test(T0.said())], [true, '', true]);
  const E = env(); E.act('ls-tool', 'write'); check('Write: how long, dotted, a triplet, a sign', E.said().replace(/\|/g, ' ').replace(/ +/g, ' ').replace(/ Done $/, '').slice(1), 'Choose Write Lyrics Erase Tap a line or space to write a note. Semibreve Minim Crotchet Quaver Semiquaver Dotted Triplet Rest \u266d \u266e \u266f');
  const n0 = E.part('v').notes.length; E.heard = [];
  E.press('v', [{ x: X(4), y: Yr - 6 * U }], { hold: true }); check('pressed: the note shown there, and what it is', [/cc-st-gh/.test(draw(E)), />B\u266d?4 \u00b7 crotchet</.test(draw(E)), E.part('v').notes.length], [true, true, n0]); E.R('_ccLsUp(ev)');
  check('...let go: written, and heard', [show(E.part('v'), 4, 5), J(E.heard).length, E.R('_ccDirty()')], ['r70@4/4', 1, true]);
  E.act('ls-undo'); check('...Undo', [E.part('v').notes.length, E.R('_ccDirty()'), E.R('_ccS.ls.tool')], [n0, false, 'write']);
  E.act('ls-wlen', '2'); E.act('ls-wdot'); press(E, 'v', 4, Yr - 4 * U); check('as long as was asked', show(E.part('v'), 4, 5), 'r67@4/3'); E.act('ls-undo');
  press(E, 'v', 8, Yr - 9 * U); check('...or as long as the chord it joins', E.part('v').notes.filter(n => n.s === 8 && n.m === 76)[0].d, 8); E.act('ls-undo');
  E.act('ls-wdot'); E.act('ls-walt', '1'); press(E, 'v', 4, Yr - 4 * U); check('with a sign: until it is let go of', [show(E.part('v'), 4, 5), (E.act('ls-undo'), E.act('ls-walt', '1'), E.R('_ccS.ls.alt'))], ['r68@4/2', null]);
  E.act('ls-wtri'); press(E, 'v', 4, Yr - 4 * U); check('a triplet\'s', E.part('v').notes.filter(n => n.s === 4)[0].d, 4 / 3); E.act('ls-undo'); E.act('ls-wtri');
  E.act('ls-wdot'); E.act('ls-wtri'); E.act('ls-wtri'); check('...and no longer dotted once it was one', E.R('_ccS.ls.dot'), false);
  { const Z = env(); Z.main = [L.normPass(Object.assign({}, VERSE, { meter: '6/8', bars: 6 })), Z.main[1]]; Z.R('_ccLiveMem = null; _ccS.scHeld = {}; _ccScMount()'); Z.act('ls-tool', 'write'); Z.act('ls-wlen', '2'); Z.R('_ccS.ls.tri = true'); Z.press('v', [{ x: X(4), y: Yr - 4 * U }]); check('...never in 6/8, whose quavers are in threes', Z.part('v').notes.filter(n => n.s === 4).map(n => n.d), [2]); }
  E.heard = []; press(E, 'v', 8, E.heads('v', k => k.t === 8 && k.h === 'r')[0].y); check('on a note there already: it is heard, and nothing is written', [J(E.heard).length, E.part('v').notes.length, E.R('_ccDirty()')], [1, n0, false]);
  E.act('ls-walt', '1'); press(E, 'v', 8, E.heads('v', k => k.t === 8 && k.h === 'r')[0].y); check('...nor with a sharp chosen for the next', [E.part('v').notes.length, E.R('_ccDirty()')], [n0, false]); E.act('ls-walt', '1');
  E.press('v', [{ x: X(4), y: Yr }, { x: X(12), y: Yr - 6 * U }], { pointerType: 'touch' }); check('a finger pulled along aims: written where it is let go', [show(E.part('v'), 12, 13), E.part('v').notes.filter(n => n.s === 4).length], ['r70@12/2', 0]); E.act('ls-undo');
  const fin = (k, id, cx, cy) => { E.ev = { pointerId: id, pointerType: 'touch', button: 0, clientX: cx, clientY: cy, preventDefault() {}, target: { closest: (s) => /cc-ls-in|^button/.test(s) ? null : E.ph('v') } }; E.R('_ccLs' + k + '(ev)'); };
  fin('Down', 1, X(4), 80); fin('Down', 2, X(8), 90); fin('Up', 2, X(8), 90); fin('Up', 1, X(4), 80); check('two fingers move the page, and write nothing', [E.part('v').notes.length, draw(E)], [n0, '']);
  E.ev = { pointerType: 'mouse', clientX: X(4), clientY: Yr - 6 * U, target: null }; E.R('_ccLsOver(_ccS.scHeld.v, ev)'); const seen = /crotchet|quaver/.test(draw(E)); E.R('_ccLsOut(_ccS.scHeld.v)'); check('the mouse over the music shows the note, and takes it along', [seen, draw(E)], [true, '']);
  const Pn = env({ off: true }); Pn.R('_ccS.scParts = true; _ccScMount()'); Pn.act('ls-tool', 'write'); const pa = Pn.painted; press(Pn, 'v', 4, Yr); const pb = Pn.painted; check('a note written draws its own part again, not the page', [pb - pa, Pn.part('v').notes.length], [0, n0 + 1]);

  // rubbed out
  const R1 = env(); R1.act('ls-tool', 'erase'); check('no + while rubbing out or writing the lyrics', [R1.ph('v').adds, (R1.act('ls-tool', 'words'), R1.ph('v').adds), (R1.act('ls-tool', 'write'), !!R1.ph('v').adds)], [null, null, true]); R1.act('ls-tool', 'erase');
  const hd = R1.heads('v', k => k.t === 16 && k.h === 'r')[0]; R1.press('v', [{ x: hd.x, y: hd.y }]); check('a note', [R1.part('v').notes.length, R1.part('v').notes.some(n => n.s === 16 && n.m === 60)], [n0 - 1, false]); R1.act('ls-undo');
  R1.press('v', [R1.saysOf('v', 'word', 8)]); check('a word', [R1.wd('v').split(' ')[2], R1.part('v').notes.length], ['12:a-', n0]); R1.press('v', [R1.saysOf('v', 'over', 16)]); check('a chord name', R1.nm('v').split(' ')[2], '24:F');
  R1.act('ls-undo'); R1.act('ls-undo'); R1.round('v', k => k.t >= 16 && k.t < 32); check('a box: every note in it, the words left', [show(R1.part('v'), 16, 32), R1.wd('v').split(' ').length], ['', 14]); check('...none of them the right hand\'s, or the left\'s', R1.part('v').notes.filter(n => n.s >= 16 && n.s < 32).length, 0); R1.act('ls-undo');
  const w0 = R1.saysOf('v', 'word', 0), w1 = R1.saysOf('v', 'word', 12); R1.press('v', [{ x: w0.x - 25, y: w0.y - 6 }, { x: w1.x + 20, y: w1.y + 6 }]); check('...round words alone, those, in one Undo', [R1.wd('v').split(' ')[0], (R1.act('ls-undo'), R1.wd('v').split(' ')[0])], ['16:bove', '0:Mor-']);
  R1.ev = { pointerType: 'mouse', clientX: hd.x, clientY: hd.y, target: null }; R1.R('_ccLsOver(_ccS.scHeld.v, ev)'); check('what would go is marked under the mouse', /<ellipse class="cc-ls-rub"/.test(draw(R1)), true);
  check('Escape: back to choosing', [R1.key('Escape') > 0, R1.R('_ccS.ls.tool')], [true, 'choose']);

  // the lyrics
  const S1 = env(); S1.act('ls-tool', 'words'); press(S1, 'v', 28, 60); check('a note pressed: the word sung to it, wherever on it', [S1.field().value, S1.field().attrs.enterkeyhint, S1.R('_ccS.ls.say.t')], ['', 'next', 24].map((v, i) => i ? v : S1.field().value));
  S1.type('', 'Escape'); S1.press('v', [{ x: X(8) + 4, y: 60 }]); check('...the one there already', [S1.field().value, /\|Word\|Bar 1, beat 3\. End it with a dash/.test(S1.said()), /Next note\|Remove this word/.test(S1.said())], ['star', true, true]);
  S1.type('sun'); S1.timers.splice(0).forEach(f => f()); check('Enter keeps it and goes on to the next note', [S1.wd('v').split(' ')[2], S1.field() && S1.field().value], ['8:sun', 'a-']);
  S1.type('a-'); S1.timers.splice(0).forEach(f => f()); check('...left as it is, on all the same', S1.field() && S1.field().value, 'bove'); S1.act('ls-next'); S1.timers.splice(0).forEach(f => f()); check('...by its button too', S1.field() && S1.field().value, 'the');
  { const h0 = S1.ph('v').__map; S1.type('', 'Escape'); S1.press('v', [{ x: X(20), y: 60 }], { hold: true }); S1.ph('v').__map = Object.assign({}, h0, { at: h0.at.map(r => r.map(k => Object.assign({}, k, { x: k.x + 24 }))) }); S1.R('_ccLsUp(ev)'); check('the note pressed is the one it was on when it was pressed, though the music is drawn again under it', S1.R('_ccS.ls.say.t'), 20); S1.ph('v').__map = h0; S1.type('', 'Escape'); press(S1, 'v', 20, 60); }
  S1.act('ls-unsay'); check('Remove this word', [S1.field(), S1.wd('v').indexOf('20:the'), S1.part('v').notes.length], [undefined, -1, n0]);
  S1.press('v', [S1.saysOf('v', 'word', 8)]); S1.act('ls-unsay'); press(S1, 'v', 4, 60); S1.type('ning'); S1.timers.splice(0).forEach(f => f()); check('the next note, though nothing is sung to it yet', S1.field() && [S1.field().value, S1.R('_ccS.ls.say.t')], ['', 8]); S1.type('', 'Escape'); const a12 = S1.saysOf('v', 'word', 12); S1.press('v', [a12, { x: X(8) + 3, y: a12.y }], { hold: true }); check('a word pulled along: where it would go', />a-</.test(draw(S1)), true); S1.R('_ccLsUp(ev)'); check('...let go, sung there', S1.wd('v').split(' ').slice(0, 4).join(' '), '0:Mor- 4:ning 8:a- 16:bove');

  { const Q = env(); Q.act('ls-tool', 'words'); const sh = Q.ph('v').closest('.sbm-sheet'), y0 = sh.scrollTop = 300, w = Q.saysOf('v', 'word', 8);
    const go = (k, y) => { Q.ev = { pointerId: 1, pointerType: 'touch', button: 0, clientX: X(16) + 20, clientY: y, preventDefault() {}, target: { closest: (s) => /cc-ls-in|^button/.test(s) ? null : Q.ph('v') } }; Q.R('_ccLs' + k + '(ev)'); }; go('Down', -240); go('Move', -260); go('Move', -275); go('Up', -275); check('one finger moves the page while the lyrics are written', [sh.scrollTop, Q.field(), Q.wd('v') === Q.wd('v')], [y0 + 35, undefined, true]);
    Q.press('v', [w, { x: X(12), y: w.y + 14 }], { pointerType: 'touch' }); check('...or, begun on a word, takes that along', [sh.scrollTop, Q.wd('v').split(' ')[2]], [y0 + 35, '12:star']);
    const said = (touch, tool) => { Q.touch = touch; Q.act('ls-tool', tool); return /Two fingers move the page/.test(Q.said()); }; check('with the others two do, and it is said', [said(true, 'write'), said(true, 'erase'), said(true, 'choose'), said(true, 'words'), said(false, 'write')], [true, true, true, false, false]); }

  // what the songbook is told
  const after = async (f) => { const Z = env(); await f(Z); Z.act('ls-save'); await tick(); await tick(); return Z; };
  const Z1 = await after(Z => { Z.act('ls-tool', 'erase'); Z.press('v', [Z.saysOf('v', 'word', 8)]); }); check('a word rubbed out is taken out of the songbook, and said', [Z1.lines(2, 3).map(l => l.replace(/ +/g, ' ')), /\u201cstar\u201d/.test(Z1.toasts.slice(-1)[0])], [['Morning above the hill'], true]);
  const Z2 = await after(Z => { Z.act('ls-tool', 'words'); const a = Z.saysOf('v', 'word', 24); Z.press('v', [a, { x: X(28), y: a.y }]); }); check('one moved is the same word: the songbook is as it was', [Z2.R('texts.length'), Z2.R('sheet').join() === SHEET.join()], [0, true]);
  const Z3 = await after(Z => { Z.op = { k: 'insbars', b: 2, n: 1 }; Z.R('_ccLsDo("v", op)'); Z.op = { k: 'word', t: 24, to: 32, names: true }; Z.R('_ccLsDo("v", op)'); Z.op = { k: 'delbars', b: 2, n: 1 }; Z.R('_ccLsDo("v", op)'); }); check('...and the bar it was moved to taken out: still', [Z3.wd('v').indexOf('hill'), Z3.R('texts.length')], [-1, 0]);
  const Z4 = await after(Z => { Z.press('v', [{ x: X(16) + 20, y: 60 }]); Z.act('ls-bare'); }); check('a bar emptied leaves the songbook\'s words alone', [Z4.part('v').bars, Z4.part('v').notes.filter(n => n.s >= 16 && n.s < 32).length, Z4.R('texts.length')], [4, 0, 0]);

  // a bar, whatever is in it
  const B = env(); B.press('v', [{ x: X(16) + 20, y: 60 }]); check('a tap between the notes chooses the bar', [J(B.R('_ccS.ls.bar')), B.said().replace(/^.*Erase\|/, '').replace(/\|Done\|$/, '')], [{ id: 'v', b: 1 }, 'Bar 2|Verse, 8 notes|Copy bar|Choose its notes|Empty it|Remove bar|More\u2026']);
  B.act('ls-barn'); check('Choose its notes', B.sel().split(' ').length, 9); B.act('ls-none'); B.press('v', [{ x: X(16) + 20, y: 60 }]); B.key('Delete'); check('Delete: the whole bar, with everything in it', [B.part('v').bars, B.wd('v').split(' ').slice(3, 5).join(' '), B.nm('v')], [3, '12:a- 16:bright', '0:F 8:Bb 16:Dm 24:Gm 32:C7 40:F']);
  B.act('ls-undo'); B.press('v', [{ x: X(16) + 20, y: 60 }]); B.act('ls-barc'); check('Copy bar: it waits for its place', [B.R('_ccS.ls.put'), B.R('_ccStClip.notes.length'), B.R('_ccStClip.words.length')], [true, 8, 3]);
  const Pk = env(); Pk.main = [L.normPass(Object.assign({}, VERSE, { pick: 4, notes: VERSE.notes.filter(n => n.s >= 16).concat([{ m: 60, s: 12, d: 4, h: 'r' }]), words: [], over: [] })), Pk.main[1]]; Pk.R('_ccLiveMem = null; _ccS.scHeld = {}; _ccScMount()'); check('a songbook\'s chord with no note of its own is never put before the pickup, which would be lost', [Pk.part('v').over[0].t >= 12, Pk.R('_ccLsPart("v").p.pick')], [true, 4]); const pb0 = L.barAt(Pk.ph('v').__map, Pk.part('v'), 136, 100); Pk.press('v', [{ x: 136, y: 100 }]); const pk = [pb0 && pb0.b, Pk.R('_ccS.ls.bar')]; Pk.press('v', [{ x: X(16) + 20, y: 60 }]); check('a pickup is no bar to take out; the one after it is', [pk, J(Pk.R('_ccS.ls.bar'))], [[0, null], { id: 'v', b: 1 }]);
}

section('14. rests');
{
  const Q = P({ meter: '12/8', bars: 2, words: [], over: [], notes: N(['l43@0/4', 'l42@8/4', 'l40@16/4', 'l38@22/2', 'r67@0/16', 'r71@0/16', 'r62@24/24']) });
  const A = T(() => L.passAbc(Q, 0, 'G', { slot: 0 })), rs = (h, a) => (a || A).rests.filter(q => q.h === h), say = (q) => q.t + '/' + q.d + ' of ' + q.a + '-' + q.z + ' ' + q.is.map(i => Q.notes[i].h + Q.notes[i].m).join('+');
  check('every rest drawn, the silence it is of, and what sounded before it', T(() => rs('l').slice(0, 4).map(say)), ['4/2 of 4-8 l43', '6/2 of 4-8 l43', '12/4 of 12-16 l42', '20/2 of 20-22 l40']);
  check('...a chord\'s, both its notes; and to the end of the part', T(() => [rs('r').map(say), say(rs('l').slice(-1)[0])]), [['16/2 of 16-24 r67+r71', '18/6 of 16-24 r67+r71'], '24/24 of 24-48 l38']);
  check('...each where it stands in the text', T(() => A.rests.every(q => /[zx]/.test(A.abc.slice(q.c, q.c + 1)) || A.abc.charAt(q.c0) === 'z')), true);
  const two = P({ bars: 1, words: [], over: [], notes: N(['r72@0/16', 'r60@4/4']) }), tri = P({ bars: 1, words: [], over: [], notes: [{ m: 60, s: 0, d: 4 / 3, h: 'r' }, { m: 62, s: 8 / 3, d: 4 / 3, h: 'r' }] });
  check('a second voice\'s are not drawn, so not here; a triplet\'s are', T(() => [L.passAbc(two, 0, 'C', { slot: 0 }).rests.filter(q => q.h === 'r').length, L.passAbc(tri, 0, 'C', { slot: 0 }).rests.filter(q => q.h === 'r')[0].t.toFixed(2)]), [0, '1.33']);

  const hold = (l, p) => T(() => L.restHold(p || Q, l).map(q => q.is.map(i => (p || Q).notes[i].m).join('+') + '>' + q.to)), l = rs('l'), r = rs('r');
  check('taken out, the note before is held on to the next', hold([l[0]]), ['43>8']);
  check('...once for a silence written as two rests, or for several', [hold([l[0], l[1]]), hold(l.slice(0, 4))], [['43>8'], ['43>8', '42>16', '40>22']]);
  check('...to the bar line at the most, all of a chord', hold([r[1]]), ['67+71>24']);
  { const V = P({ bars: 2, words: [], over: [], notes: N(['r60@0/4', 'r62@20/4']) }), v = T(() => L.passAbc(V, 0, 'C', { slot: 0 }).rests.filter(q => q.h === 'r')); check('...never over it, though the silence goes on', [T(() => v[0].z), hold([v[0]], V)], [20, ['60>16']]); }
  check('a rest its bar begins with has no note before it', [hold([l.slice(-1)[0]]), hold(T(() => L.passAbc(P({ bars: 2, words: [], over: [], notes: N(['r60@0/12', 'r62@20/4']) }), 0, 'C', { slot: 0 }).rests.filter(q => q.t === 16)), P({ bars: 2, words: [], over: [], notes: N(['r60@0/12', 'r62@20/4']) }))], [[], []]);
  check('...nor has one of music since changed', hold([l[0]], P(Object.assign({}, Q, { notes: N(['l43@0/6', 'l42@8/4']) }))), []);
  const op = (p, o) => T(() => L.passOp(p, o).p), held = op(Q, { k: 'hold', l: T(() => L.restHold(Q, l.slice(0, 4))) });
  check('done: longer, and nothing else', [show(held, 0, 24), T(() => rs('l', L.passAbc(held, 0, 'G', { slot: 0 })).length)], ['l43@0/8 r67@0/16 r71@0/16 l42@8/8 l40@16/6 l38@22/2', 1]);
  check('...a triplet\'s third', T(() => { const a = L.passAbc(tri, 0, 'C', { slot: 0 }).rests.filter(q => q.h === 'r')[0]; return L.passOp(tri, { k: 'hold', l: L.restHold(tri, [a]) }).p.notes[0].d.toFixed(3); }), '2.667');

  check('a rest written: what is struck in it goes, what is held into it stops', [show(op(Q, { k: 'rest', s: 8, d: 4, h: 'l' }), 0, 24), show(op(Q, { k: 'rest', s: 8, d: 4, h: 'r' }), 0, 24)], ['l43@0/4 r67@0/16 r71@0/16 l40@16/4 l38@22/2', 'l43@0/4 r67@0/8 r71@0/8 l42@8/4 l40@16/4 l38@22/2']);
  check('...as long as it is: two notes in it, both; one that begins as it ends, not', [show(op(Q, { k: 'rest', s: 0, d: 12, h: 'l' }), 0, 24), show(op(Q, { k: 'rest', s: 0, d: 8, h: 'l' }), 0, 24)], ['r67@0/16 r71@0/16 l40@16/4 l38@22/2', 'r67@0/16 r71@0/16 l42@8/4 l40@16/4 l38@22/2']);
  check('...a rolled chord\'s roll goes with it, a pause stays', T(() => L.passOp(P(Object.assign({}, Q, { marks: [{ t: 0, k: 'roll' }, { t: 0, k: 'hold' }, { t: 24, k: 'roll' }] })), { k: 'rest', s: 0, d: 4, h: 'r' }).p.marks.map(k => k.t + k.k).sort()), ['0hold', '0roll', '24roll']);
  check('...with the other hand\'s gone too', T(() => { const a = L.passOp(P(Object.assign({}, Q, { marks: [{ t: 0, k: 'roll' }] })), { k: 'rest', s: 0, d: 4, h: 'r' }).p; return L.passOp(a, { k: 'rest', s: 0, d: 4, h: 'l' }).p.marks.length; }), 0);
  check('silent already, or not', T(() => [L.passQuiet(Q, 4, 4, 'l'), L.passQuiet(Q, 4, 5, 'l'), L.passQuiet(Q, 2, 2, 'l'), L.passQuiet(Q, 4, 4, 'r')]), [true, false, false, false]);

  const g = { rests: [{ t: 4, x0: 100, x1: 108, y0: 50, y1: 66 }, { t: 6, x0: 122, x1: 130, y0: 50, y1: 66 }] }, hit = (x, y, near) => T(() => { const q = L.restAt(g, x, y, near); return q && q.t; });
  check('the one at a point, and a little round it; a finger\'s, more', [hit(104, 58), hit(111, 58), hit(114, 58), hit(113, 58, true), hit(118, 58, true), hit(104, 80, true), hit(116, 58, true), hit(114, 58, true)], [4, 4, null, 4, 6, null, 6, 4]);
  check('those with their middle in a box', T(() => [L.restsIn(g, 90, 40, 126.5, 70).map(q => q.t), L.restsIn(g, 118, 70, 90, 40).map(q => q.t)]), [[4, 6], [4]]);

  // the page: the verse with room in it
  const R14 = N(['r60@0/4', 'r64@0/4', 'l48@0/16', 'r62@8/4', 'r65@16/8', 'l50@16/4', 'l52@24/8', 'r64@32/16', 'l48@32/16', 'l48@48/16', 'r60@52/12']), E = env(); E.main = [L.normPass(Object.assign({}, VERSE, { notes: R14 })), E.main[1]]; E.R('_ccLiveMem = null; _ccS.ls.parts = {}; _ccS.scHeld = {}; _ccScMount()');
  const rest = (h, t) => { const q = E.ph('v').__map.rests.find(k => k.h === h && k.t === t); return { x: (q.x0 + q.x1) / 2, y: (q.y0 + q.y1) / 2 }; }, words = E.wd('v');
  E.act('ls-tool', 'erase'); check('Erase says so', /Tap a note, rest, word, chord name or repeat sign/.test(E.said()), true);
  E.heard = []; E.press('v', [rest('r', 4)]); check('a rest pressed: the chord before it held on', [show(E.part('v'), 0, 16), E.R('_ccDirty()'), E.wd('v') === words, E.toasts.length], ['l48@0/16 r60@0/8 r64@0/8 r62@8/4', true, true, 0]);
  E.act('ls-undo'); check('...one Undo', [show(E.part('v'), 0, 16), E.R('_ccDirty()')], ['l48@0/16 r60@0/4 r64@0/4 r62@8/4', false]);
  E.press('v', [rest('r', 48)]); check('one its bar begins with: said, and nothing changed', [/Nothing is played before that rest/.test(E.toasts.slice(-1)[0]), E.R('_ccDirty()')], [true, false]);
  const b1 = rest('r', 4), b2 = rest('r', 12); E.toasts.length = 0; E.press('v', [{ x: b1.x - 9, y: b1.y - 12 }, { x: b1.x + 9, y: b1.y + 12 }]); check('a box round it alone does the same', [show(E.part('v'), 0, 16), E.toasts.length], ['l48@0/16 r60@0/8 r64@0/8 r62@8/4', 0]); E.act('ls-undo');
  E.press('v', [{ x: b1.x - 9, y: b1.y - 40 }, { x: b2.x + 9, y: b2.y + 40 }]); check('...round notes too, those go, as ever', show(E.part('v'), 0, 16), 'l48@0/16 r60@0/4 r64@0/4'); E.act('ls-undo');
  E.ev = { pointerType: 'mouse', clientX: b1.x, clientY: b1.y, target: null }; E.R('_ccLsOver(_ccS.scHeld.v, ev)'); check('under the mouse it is marked, as tall as it is', T(() => +/class="cc-ls-rub"[^>]* height="([\d.]+)"/.exec(E.ph('v').line.innerHTML)[1]), 23);

  E.act('ls-tool', 'write'); E.act('ls-wrest'); check('Write, Rest: how long, and no sign', [E.R('_ccS.ls.rest'), /Tap a beat, or a note, to put a rest there/.test(E.said()), /\u266d/.test(E.said()), (E.foot.innerHTML.match(/viewBox="-10 -18 20 36"/g) || []).length], [true, true, false, 5]);
  const at = (t, y) => ({ x: 60 + (t % 32) * 5 + (t % 32 >= 16 ? 20 : 0), y: y + Math.floor(t / 32) * 200 });
  E.heard = []; E.press('v', [at(20, 75)], { hold: true }); check('it is shown, and named', />crotchet rest</.test(E.ph('v').line.innerHTML), true); E.R('_ccLsUp(ev)'); check('...let go: the note held there stops, and nothing is heard', [show(E.part('v'), 16, 32), J(E.heard)], ['l50@16/4 r65@16/4 l52@24/8', []]); E.act('ls-undo');
  E.act('ls-wlen', '2'); const nh = E.heads('v', k => k.t === 8 && k.h === 'r')[0]; E.press('v', [{ x: nh.x, y: nh.y }]); check('on a note: a rest in its place, however short', show(E.part('v'), 0, 16), 'l48@0/16 r60@0/4 r64@0/4'); E.act('ls-undo');
  { const Z = env(); Z.main = [L.normPass(Object.assign({}, VERSE, { notes: N(['r46@8/4', 'l48@0/16']) })), Z.main[1]]; Z.R('_ccLiveMem = null; _ccS.ls.parts = {}; _ccS.scHeld = {}; _ccScMount()'); Z.act('ls-tool', 'write'); Z.act('ls-wrest'); const lo = Z.heads('v', k => k.t === 8)[0]; Z.press('v', [{ x: lo.x, y: lo.y }]); check('...in its own hand, though it stands by the other\'s staff', show(Z.part('v')), 'l48@0/16'); }
  E.act('ls-wlen', '8'); E.act('ls-wdot'); E.press('v', [at(24, 160)]); check('...a dotted one, over the bar line and the note after it', show(E.part('v'), 16, 48), 'l50@16/4 r65@16/8 r64@32/16'); E.act('ls-undo'); E.act('ls-wdot'); E.act('ls-wlen', '4');
  E.toasts.length = 0; E.press('v', [rest('l', 20)]); check('where that hand is silent already: said, and no change', [E.toasts.slice(-1)[0], E.R('_ccDirty()')], ['The left hand plays nothing there already', false]);
  E.act('ls-wrest'); E.press('v', [at(20, 160)]); check('Rest let go of: notes again', E.part('v').notes.filter(n => n.s === 20 && n.h === 'l').length, 1); E.act('ls-undo');
  E.act('ls-tool', 'erase'); E.press('v', [rest('r', 4)]); E.act('ls-save'); await tick(); await tick(); check('saved, the songbook\'s own words and chords are as they were', [E.R('texts.length'), show(E.part('v'), 0, 8), E.writes.length > 0], [0, 'l48@0/16 r60@0/8 r64@0/8', true]);
}

section('14b. a repeat');
{
  // "Add the grace notes, crescendos and repeat signs to the scan too": read
  // off a sheet they are put right by hand here, as everything else is
  const E = env(), signs = () => (E.part('v').rep || []).map(x => x.k + x.t / 16 + (x.e ? '-' + x.e / 16 + x.w : '')).join(' '), pick = (v) => { const m = /<select class="cc-in" data-cc-in="ls-rep" data-b="(\d+)" data-n="(\d+)"/.exec(E.foot.innerHTML) || []; E.t = { value: v, getAttribute: (a) => a === 'data-b' ? m[1] : a === 'data-n' ? m[2] : null }; E.R('_ccLsInput("ls-rep", t, { type: "change" })'); };
  E.press('v', [{ x: 238, y: 75 }]); check('a bar chosen: the repeats there are to put round it', [J(E.R('_ccS.ls.bar')), (E.foot.innerHTML.match(/<option value="\w+">[^<]*/g) || []).map(q => q.split('>')[1])], [{ id: 'v', b: 1 }, ['Repeat this bar', 'Begin a repeat here', 'End a repeat here', '1st ending', '2nd ending', '3rd ending']]);
  pick('from'); check('begun there: one Undo, not saved yet, the bar still chosen', [signs(), E.R('_ccS.ls.hist.length'), E.R('_ccDirty()'), J(E.R('_ccS.ls.bar'))], ['from1', 1, true, { id: 'v', b: 1 }]);
  check('...and now it can be taken off', /<option value="off">Take the repeat signs off/.test(E.foot.innerHTML));
  E.R('_ccLsInput("ls-rep", t, { type: "input" })'); check('done when it is chosen, not twice', E.R('_ccS.ls.hist.length'), 1);
  pick('off'); check('taken off', signs(), ''); E.act('ls-undo'); check('...undone', signs(), 'from1'); E.act('ls-undo');
  E.round('v', k => k.t < 32); const was = E.sel(); check('notes in two bars chosen: those bars', [/data-b="0" data-n="2"/.test(E.foot.innerHTML), /Repeat these bars/.test(E.foot.innerHTML)], [true, true]);
  pick('both'); check('...the signs round them, the notes still chosen', [signs(), E.sel() === was && !!was], ['from0 back2', true]);
  // the wall of a song is not told: its words and chords are the songbook's
  check('nothing of the songbook\u2019s words is changed by it', E.R('texts.length'), 0);
  E.act('ls-tool', 'erase'); const g = E.ph('v').__map, x = L.barBoxes(g, E.part('v')).find(q => q.b === 1).x1; E.press('v', [{ x: x - 2, y: g.sys[0].r - 2 }]);
  check('Erase on a sign takes that one', signs(), 'from0'); E.act('ls-undo'); check('...one Undo', signs(), 'from0 back2');
  E.press('v', [{ x: 5, y: 75 }]); check('elsewhere it takes nothing', signs(), 'from0 back2');
  E.act('ls-save'); await tick(); await tick(); check('saved with the part', [E.writes.length, signs()], [1, 'from0 back2']);
}

section('15. leaving it, and the wiring');
{
  const E = env({ answer: 'keep' }); E.round('v', bar2); E.act('ls-del');
  E.act('ls-on'); await tick(); check('Done with notes not saved asks; Keep editing stays', [J(E.asked), E.R('!!_ccLsOn()')], [['Save these notes?'], true]);
  E.answer = 'discard'; E.R('_ccGuard(_sbmCloseSheet)'); await tick(); check('Discard: closed, the notes as they were', [E.closed, E.R('_ccS.ls'), E.R('_ccDirty()')], [1, null, false]);
  const S = env({ answer: 'save' }); S.round('v', bar2); S.act('ls-del'); S.R('_ccGuard(_sbmCloseSheet)'); await tick(); await tick();
  check('Save: kept first, then closed', [J(S.writes), S.closed], [['book'], 1]);
  const F = env({ answer: 'save' }); F.refuse = 'x'; F.round('v', bar2); F.act('ls-del'); F.R('_ccGuard(_sbmCloseSheet)'); await tick(); await tick(); check('...refused: it stays open', F.closed, 0);
  const U = env(); U.R('_ccGuard(_sbmCloseSheet)'); check('nothing to save: closed at once', [U.closed, J(U.asked)], [1, []]);
  const P1 = env({ off: true }); P1.R('_ccS.view = "pedit"; _ccS.draft = { dirty: true }; _ccGuard(_sbmCloseSheet)'); await tick(); check('the editor\'s own notes are saved its way, and it is not closed over them', [P1.R('saved'), P1.closed], ['pedit', 0]);
  const G = env(); G.round('v', bar2); G.act('ls-more'); check('More: the editor, with the same notes chosen', [G.editor, J(G.R('_ccS.pd.is')), G.R('_ccS.pd.tool'), G.R('_ccS.scBack')], ['v', G.R('_ccLiveOne(_ccSongOf(), "v")').notes.map((n, i) => bar2({ h: n.h, t: n.s }) ? i : -1).filter(i => i > -1), 'select', 'v']);

  const html = fnSrc('_ccScHtml') || '', click = fnSrc('_ccOnClick') || '', input = fnSrc('_ccOnInput') || '', tap = fnSrc('_ccStTap') || '';
  check('Select is by Play, and its bar along the foot', [/_ccScPlayWords\(\) \+ '<\/span><\/button>' \+ \(ps\.length \? tg\('ls-on', !!_ccLsOn\(\)/.test(html), /\(_ccLsHtml\(\) \|\| _ccSeeHtml\(song, live\)\)/.test(html)], [true, true]);
  check('the page is drawn, played and numbered from the drafts', [/live = _ccScLive\(song\), parts/.test(html), /ps = _ccScLive\(song\)\.pass, held/.test(fnSrc('_ccScMount') || ''), /ps = _ccScLive\(song\)\.pass, sp/.test(fnSrc('_ccScPlay') || '')], [true, true, true]);
  check('its buttons, its field, and away from it with notes not saved', [/if \(act\.indexOf\('ls-'\) === 0\) \{ _ccLsAct\(act, b\); return; \}/.test(click), /if \(k\.indexOf\('ls-'\) === 0\) \{ _ccLsInput\(k, t, e\); return; \}/.test(input), /if \(_ccLsOn\(\) && _ccDirty\(\) && \/\^\(back\|pass-\(main\|sedit\|new\|open\|score\)\)\$\/\.test\(act\)\) \{\s*_ccGuard\(/.test(click)], [true, true, true]);
  check('a press on the music is the box\'s, not a note\'s name', [/!A\.read \|\| \(!ph\.__own && _ccLsOn\(\)\) \|\| \(e\.target && e\.target\.closest && e\.target\.closest\('\.cc-ls-add'\)\)\) return;/.test(tap), /if \(_ccLsDown\(e\) \|\| _ccStDown\(e\)\) return;/.test(fnSrc('_ccPrDown') || '')], [true, true]);
  const dr = fnSrc('_ccStDraw') || '';
  check('a part drawn again keeps its room, and the page its place', [/var tall = ph\.offsetHeight; if \(tall\) ph\.style\.minHeight = tall \+ 'px';\s*ph\.innerHTML = /.test(dr), (dr.match(/if \(tall\) ph\.style\.minHeight = '';/g) || []).length, /\.cc-score \.sbm-sheet \{ overflow-anchor: none; \}/.test(SRC)], [true, 2, true]);
  check('a button on the page does not take the cursor from what is typed', /root\.addEventListener\('mousedown', function\(e\) \{ var E = _ccLsOn\(\); if \(E && E\.say && [^}]*closest\('button'\)\) e\.preventDefault\(\); \}\);/.test(fnSrc('_ccOpenSheet') || ''));
  check('the editor goes to the bar it was opened at', /else if \(_ccS && _ccS\.pdTo != null\) \{ var to = _ccS\.pdTo; _ccS\.pdTo = null; _ccStSight\(ph, to\); \}/.test(dr));
  check('...nothing of the drawing library\'s turns red under it', /selectTypes: false/.test(fnSrc('_ccStDraw') || ''));
  check('Escape on the page asks before it closes over notes not saved', [/if \(_ccDirty\(\)\) _ccGuard\(_sbmCloseSheet\); else _sbmCloseSheet\(\);/.test(fnSrc('_sbFsKeyHandler') || ''), /if \(!_ccLsEsc\(\)\) _ccFs\(false\);/.test(fnSrc('_ccFsBind') || ''), /_ccGuard\(_sbmCloseSheet\);/.test(fnSrc('_ccOpenSheet') || '')], [true, true, true]);
  check('a finger on the music draws, and does not scroll', /\.cc-ls-on \.cc-ps-music--read \{ cursor: crosshair; touch-action: none;/.test(SRC) && /classList\.toggle\('cc-ls-on', !!_ccLsOn\(\)\)/.test(fnSrc('_ccPaint') || ''));
  check('gone to another page, it is put away', /S\.mark = null; S\.ls = null;/.test(fnSrc('_ccScOpen') || ''));
  check('the editor\'s Copy can go in here, and here in the editor', /_ccStClip = Object\.assign\(L\.passClip\(D\.p, is\), \{ key: _ccPsKeyOf\(D\.p, _ccSongOf\(S\.sid\), D\.p\.step\) \}\);/.test(fnSrc('_ccStDo') || '') && /delete q\.r; return q; \}\), marks: _ccStClip\.marks, words: _ccStClip\.words \}/.test(fnSrc('_ccStDo') || ''));
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})();
