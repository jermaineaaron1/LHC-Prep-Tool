'use strict';
// Regression harness: notes chosen on the sheet music with a line drawn round
// them, then taken out, changed, or copied somewhere else (2026-12-24).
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
// So this checks, by running the shipped code on an invented song:
//   1. which notes a line drawn on the music holds;
//   2. where a tap on it falls: a beat, or between two bars;
//   3. notes put in at a beat, in place of what was there or with it;
//   4. bars put in and taken out, and all that goes with them -- and with
//      notes that are copied: their words, names and signs;
//   5. the page: choosing, copying, Undo, another key, the keys;
//   6. a mouse, a finger, two fingers;
//   7. what is saved, where, and what is never written over;
//   8. leaving it with notes not saved, and the rest of the wiring.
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
  check('ABSENT: the notes in a line drawn round them', /function lassoIn\(/.test(SRC), false);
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
    sys.push({ x0: 10, x1: 60 + (b1 - b0) * (bar * 5 + 20), r, l, top, foot: l + 40, t1: b1 * bar, bars: Array.from({ length: b1 - b0 }, (_, k) => 60 + (k + 1) * (bar * 5 + 20) - 17) });
    const ts = {};
    p.notes.forEach((k, i) => { if (k.s < b0 * bar || k.s >= b1 * bar) return; ts[k.s] = x(k.s); heads.push({ i, t: k.s, sys: j, h: k.h, x: x(k.s), y: k.h === 'r' ? r - (k.m - 60) * 1.5 : l - (k.m - 40) }); });
    at.push(Object.keys(ts).map(Number).sort((a, b) => a - b).map(t => ({ t, x: ts[t] })));
  }
  return { u: U, W: 500, y0: 0, H: 240 * sys.length, sys, heads, at };
};
const circle = (cx, cy, rx, ry, n) => Array.from({ length: n || 24 }, (_, i) => ({ x: cx + rx * Math.cos(i / (n || 24) * 2 * Math.PI), y: cy + ry * Math.sin(i / (n || 24) * 2 * Math.PI) }));
const names = (p, is) => is.map(i => p.notes[i].h + p.notes[i].m + '@' + p.notes[i].s).join(' ');

section('1. which notes a line drawn on the music holds');
{
  const p = P(), g = geoOf(p), x = (t) => 60 + t * 5 + (t >= 16 ? 20 : 0);
  check('a loop round two notes', names(p, T(() => L.lassoIn(g, circle(x(6), 88, 24, 22)))), 'r62@4 r64@8');
  check('...drawn the other way round, or not quite closed', [names(p, T(() => L.lassoIn(g, circle(x(6), 88, 24, 22).reverse()))), names(p, T(() => L.lassoIn(g, circle(x(6), 88, 24, 22).slice(0, 22))))], ['r62@4 r64@8', 'r62@4 r64@8']);
  check('...its corners are not in it', names(p, T(() => L.lassoIn(g, circle(x(2), 80, 14, 9)))), '');
  check('pulled from corner to corner: the box between', names(p, T(() => L.lassoIn(g, [{ x: x(3), y: 60 }, { x: x(8), y: 80 }, { x: x(13), y: 100 }]))), 'r62@4 r64@8 r65@12');
  check('...along a line of notes: those it runs over', names(p, T(() => L.lassoIn(g, [{ x: x(0) - 5, y: 85 }, { x: x(6), y: 86 }, { x: x(8) + 5, y: 85 }]))), 'r60@0 r62@4 r64@8');
  check('both hands, over a bar line, down to the next line of music', names(p, T(() => L.lassoIn(g, [{ x: x(28) - 10, y: 50 }, { x: x(28) + 20, y: 50 }, { x: x(28) + 20, y: 400 }, { x: 20, y: 400 }, { x: 20, y: 200 }, { x: x(28) - 10, y: 200 }]))), 'r62@28 ' + names(p, p.notes.map((n, i) => i).filter(i => p.notes[i].s >= 32)));
  check('nothing in it, nothing chosen', T(() => L.lassoIn(g, circle(300, 20, 10, 9))), []);
  const tied = geoOf(p); tied.heads.push(Object.assign({}, tied.heads[1], { x: tied.heads[1].x + 3 }));
  check('a note drawn twice (tied over a bar line) is one', T(() => L.lassoIn(tied, circle(x(4), 87, 12, 12))), [p.notes.findIndex(n => n.m === 62 && n.s === 4)]);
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
const FNS = ['_ccL', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccPsShown', '_ccPsKeyOf', '_ccScParts', '_ccPsSecs', '_ccOrd', '_ccScLive', '_ccScBars', '_ccGuard', '_ccDirty', '_ccPsMain', '_ccStCount', '_ccStLenOf', '_ccPsWhose', '_ccStTap', '_ccOnKey', '_ccPrDown'].concat(LS);
const VARS = ['_ccLiveMem', '_ccLsP', '_CC_LENS'].map(n => LINES.find(x => new RegExp('^  var ' + n + '\\b').test(x)) || '').join('\n');
const PAGE_FNS = FNS.map(fnOrStub).join('\n');
function env(o) {
  o = o || {};
  const e = Object.assign(Object.create(null), {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, Error, console, Int32Array, Uint8Array, Float64Array,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, geoOf, J,
    sheet: SHEET, main: [L.normPass(VERSE), L.normPass(CHORUS)], own: o.own || {}, toasts: [], heard: [], played: [], asked: [], answer: o.answer || 'save', writes: [], refuse: '', editor: null, closed: 0, painted: 0, mounts: 0, listen: {}
  });
  e.window = { lhcChords: L, addEventListener: (k, f) => { e.listen[k] = f; }, removeEventListener: (k) => { delete e.listen[k]; } };
  e.foot = { innerHTML: '', offsetHeight: 60, querySelector: () => null, getBoundingClientRect: () => ({ top: 700, bottom: 760 }) };
  e.sh = { scrollTop: 0, scrollLeft: 0, getBoundingClientRect: () => ({ top: 0, bottom: 760 }), querySelector: (s) => /cc-ls/.test(s) ? e.foot : null };
  e.root = { querySelector: (s) => s === '[data-ls]' ? (e.R('!!_ccLsOn()') === true ? e.foot : null) : null, closest: () => e.sh };
  e.document = { activeElement: null, body: {}, getElementById: (id) => id === 'ccRoot' ? e.root : null, querySelector: () => null };
  e.phOf = (id) => {
    const g = { innerHTML: '' }, ov = { getBoundingClientRect: () => ({ left: 0, top: -e.sh.scrollTop, width: ph.__map.W, height: ph.__map.H }) };
    const ph = { __pid: id + ':', isConnected: true, line: g, focus() { e.focused = id; }, querySelector: (s) => s === '.cc-ls-draw' ? g : ov, closest: (s) => /sbm-sheet/.test(s) ? e.sh : ph };
    return ph;
  };
  vm.createContext(e);
  vm.runInContext(VARS + `
    var _ccS = { sid: 's1', base: 's1', view: 'score', named: {}, scHeld: {} }, _ccNow = '', _ccIns = null, _ccTimers = [], _ccStClip = null;
    function _ccBook() { return { cards: [], seqs: [], pass: main.map(function(p) { return own[p.id] && !_ccS.main ? Object.assign({}, own[p.id], { own: true }) : p; }) }; }
    function _sbBaseSongId(s) { return s.id; } function _ccLib() { return { id: 's1', lyrics: sheet.join('\\n') }; }
    function _ccSongOf() { return { id: 's1', title: 'Lantern' }; } function _ccSteps() { return 0; } function _ccShown(c) { return c; }
    function _ccSheetOf() { var r = _ccL().rowsOf(sheet); return { rows: r, spots: _ccL().spots(r) }; } function _ccSpotsOf() { return _ccSheetOf().spots; }
    function _ccPsKeyName() { return 'F'; } function _ccPsWhere(p) { return p.at; } function _ccMe() { return 'Ben'; } function _ccBookId() { return 'order_1'; }
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    function _ccPaint() { painted++; if (_ccS.view === 'score') _ccScMount(root); } function _ccStop() { _ccNow = ''; } function _ccMarkNow() {} function _ccPsLight() {} function _ccScPlaySay() {} function _ascStop() { scrolling = false; } var scrolling = true;
    function _ccScMount() { mounts++; _ccScLive(_ccSongOf()).pass.forEach(function(p) { var ph = _ccS.scHeld[p.id] = _ccS.scHeld[p.id] || phOf(p.id); ph.__map = geoOf(p); ph.__A = { p: p, read: true }; _ccStReadPaint(ph); }); }
    function _ccStReadPaint(ph) { ph.lay = _ccLsLayHtml(ph, ph.__map, ph.__A.p); }
    function _ccPsHear(ms) { heard.push(ms.slice()); } function _ccCtx() { return { currentTime: 0 }; } function _ccPsSound(ctx, p, st, o) { played.push([p.notes.length, o.from]); return 1; }
    function showToast(m, t) { toasts.push(m); }
    function _sbmAskUnsaved(q) { asked.push(q.title); return Promise.resolve(answer); } function _sbmCloseSheet() { closed++; }
    function _ccPsEdit(id) { editor = id; _ccS.view = 'pedit'; _ccS.pd = { p: _ccLiveOne(_ccSongOf(), id) }; } function _ccStChoose(D, is) { D.is = is; }
    function _ccStDown() { return false; } function _ccPsKey() { return false; } function _ccStMoment() { return null; } function _ccPsSave() { saved = 'pedit'; } function _ccSeqSave() {} function _ccSaveCard() { saved = 'card'; } var saved = '';
    function _ccOwnWrite(b, f, kept) { return Promise.resolve().then(function() { var m = f(Object.assign({}, own)); if (refuse) throw new Error(refuse); writes.push('book'); own = J(m); if (!kept(Object.keys(own).map(function(k) { return own[k]; }))) throw new Error('not kept'); }); }
    function _ccWrite(b, f, kept) { return Promise.resolve().then(function() { var n = f({ cards: [], seqs: [], pass: main }); if (refuse) throw new Error(refuse); writes.push('main'); main = J(n.pass); if (!kept(n)) throw new Error('not kept'); }); }
  ` + PAGE_FNS, e);
  e.R = (code) => { try { return vm.runInContext(code, e); } catch (x) { return 'threw: ' + x.message; } };
  e.act = (act, v, d) => e.R('_ccLsAct(' + JSON.stringify(act) + ', { getAttribute: function(a) { return a === "data-v" ? ' + JSON.stringify(v == null ? null : v) + ' : ' + JSON.stringify(d == null ? null : d) + '; } })');
  e.ph = (id) => e.R('_ccS.scHeld').v ? e.R('_ccS.scHeld')[id] : null;
  e.press = (id, pts, how) => {
    const q = Object.assign({ pointerId: 1, pointerType: 'mouse', button: 0, preventDefault() {} }, how || {}), at = (p) => Object.assign({}, q, { clientX: p.x, clientY: p.y - e.sh.scrollTop });
    e.ev = Object.assign(at(pts[0]), { target: { closest: () => e.ph(id) } }); const took = e.R('_ccLsDown(ev)');
    pts.slice(1).forEach(p => { e.ev = at(p); if (e.listen.pointermove) e.R('_ccLsMove(ev)'); });
    e.line = e.ph(id).line.innerHTML; e.ev = at(pts[pts.length - 1]); if (e.listen.pointerup) e.R('_ccLsUp(ev)');
    return took;
  };
  e.part = (id) => e.R('_ccScLive(_ccSongOf())').pass.find(p => p.id === id);
  e.heads = (id, f) => e.ph(id).__map.heads.filter(f);
  e.round = (id, f, how) => { const h = e.heads(id, f), x = h.map(k => k.x), y = h.map(k => k.y); return e.press(id, [{ x: Math.min(...x) - 8, y: Math.min(...y) - 8 }, { x: Math.max(...x) + 8, y: Math.min(...y) - 8 }, { x: Math.max(...x) + 8, y: Math.max(...y) + 8 }, { x: Math.min(...x) - 8, y: Math.max(...y) + 8 }], how); };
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
  check('Select: it says what to do, and the page stops scrolling by itself', [/Draw round the notes you want/.test(E.R('_ccLsHtml()')), E.R('scrolling')], [true, false]);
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
  E.act('ls-none'); check('Cancel: back to choosing', /Draw round the notes/.test(E.said()));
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
  E.press('v', [{ x: 130, y: 60 }, { x: 180, y: 60 }, { x: 180, y: 110 }, { x: 130, y: 110 }]);
  check('the line is drawn as it goes, the notes in it lit', [/<path class="cc-ls-loop"/.test(E.line), (E.line.match(/cc-ls-sel/g) || []).length > 0, E.ph('v').line.innerHTML], [true, true, '']);
  E.R('_ccLsChoose(_ccS.ls, "", [])');
  E.press('v', [{ x: 60, y: 60 }, { x: 150, y: 140 }, { x: 160, y: 60 }], { pointerType: 'touch', pointerId: 4 }); check('a finger draws at once', E.sel() !== '');
  E.R('_ccLsChoose(_ccS.ls, "", [])');
  const shake = (f) => { const h = E.heads('v', f)[0]; E.press('v', [{ x: h.x, y: h.y }, { x: h.x + 4, y: h.y + 3 }], { pointerType: 'touch' }); };
  shake(k => k.t === 0 && k.h === 'l'); shake(k => k.t === 8 && k.h === 'l'); check('...one that only trembles taps', E.sel(), 'v l41@0 l46@8');
  E.R('_ccLsChoose(_ccS.ls, "", [])'); E.sh.scrollTop = 300;
  const fin = (n, id, x, y) => { E.ev = { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, preventDefault() {}, type: n, target: { closest: () => E.ph('v') } }; return E.R(n === 'pointerdown' ? '_ccLsDown(ev)' : n === 'pointermove' ? '_ccLsMove(ev)' : '_ccLsUp(ev)'); };
  fin('pointerdown', 1, 100, 200); fin('pointermove', 1, 130, 230); fin('pointerdown', 2, 200, 210); fin('pointermove', 1, 130, 250); fin('pointermove', 2, 200, 230); fin('pointerup', 1, 130, 250);
  check('two fingers move the page and choose nothing', [E.sh.scrollTop, E.sel(), E.R('_ccLsP')], [280, '', null]);
  fin('pointerdown', 1, 60, 10); fin('pointermove', 1, 200, 200); fin('pointercancel', 1, 200, 200); check('a line the device takes away is no line', E.sel(), '');
  E.ev = { pointerId: 9, pointerType: 'mouse', button: 2, clientX: 80, clientY: 90, target: { closest: () => E.ph('v') } }; check('the other button draws nothing', E.R('_ccLsDown(ev)'), false);
  E.sh.scrollTop = 0; E.press('v', [{ x: 300, y: 5 }, { x: 340, y: 5 }, { x: 340, y: 30 }, { x: 300, y: 30 }]); check('a line round nothing says so', /No notes in there/.test(E.toasts.slice(-1)[0]));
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

section('8. leaving it, and the wiring');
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
  check('a press on the music is the line\'s, not a note\'s name', [/!A\.read \|\| _ccLsOn\(\)\) return;/.test(tap), /if \(_ccLsDown\(e\) \|\| _ccStDown\(e\)\) return;/.test(fnSrc('_ccPrDown') || '')], [true, true]);
  check('...nothing of the drawing library\'s turns red under it', /selectTypes: false/.test(fnSrc('_ccStDraw') || ''));
  check('Escape on the page asks before it closes over notes not saved', [/if \(_ccDirty\(\)\) _ccGuard\(_sbmCloseSheet\); else _sbmCloseSheet\(\);/.test(fnSrc('_sbFsKeyHandler') || ''), /if \(!_ccLsEsc\(\)\) _ccFs\(false\);/.test(fnSrc('_ccFsBind') || ''), /_ccGuard\(_sbmCloseSheet\);/.test(fnSrc('_ccOpenSheet') || '')], [true, true, true]);
  check('a finger on the music draws, and does not scroll', /\.cc-ls-on \.cc-ps-music--read \{ cursor: crosshair; touch-action: none;/.test(SRC) && /classList\.toggle\('cc-ls-on', !!_ccLsOn\(\)\)/.test(fnSrc('_ccPaint') || ''));
  check('gone to another page, it is put away', /S\.mark = null; S\.ls = null;/.test(fnSrc('_ccScOpen') || ''));
  check('the editor\'s Copy can go in here, and here in the editor', /_ccStClip = Object\.assign\(L\.passClip\(D\.p, is\), \{ key: _ccPsKeyOf\(D\.p, _ccSongOf\(S\.sid\), D\.p\.step\) \}\);/.test(fnSrc('_ccStDo') || '') && /delete q\.r; return q; \}\), marks: _ccStClip\.marks, words: _ccStClip\.words \}/.test(fnSrc('_ccStDo') || ''));
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})();
