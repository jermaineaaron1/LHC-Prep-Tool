'use strict';
// Regression harness: a whole phrase played in, in time (2026-12-24).
//
// WHY THIS EXISTS
// The operator, once one chord at a time could be played in: "I want the app
// to detect the notes and the rhythm and tempo, even grace notes and slides".
// A phrase is recorded, by a digital piano's own news or by the microphone,
// and written on the staff: which notes, how long, how fast. None of that can
// be judged by reading the code, so the playing is made here (strings struck,
// hammered and slid, a hand's unevenness, a room's noise) and the listener has
// to write it down.
//
// Its rules came from measuring, on made-up playing and on the one real guitar
// among the church's practice takes (not kept here): what a strike is, whole
// chords told from single strings by which overtones grow, a loud strike off
// the beat less likely than a quiet one, a phrase that may start on a pickup.
//
// So this checks, by running the shipped code:
//   1. the tempo and each note's place found from when notes were struck;
//   2. a guitar and a piano heard: lines, grace notes, slides, hammered notes,
//      strums, picking over ringing strings; a room's noise is no music;
//   3. a digital piano's keys, its pedal, a rolled chord;
//   4. what was played written as notes: lengths, hands, half and twice as
//      fast, a beat later, counted in with a device's delay;
//   5. grace notes and slides kept, moved, played, written as music;
//   6. the recording: ready, counting, listening, stopping by itself, written
//      in one step, written again another way, taken out, let go;
//   7. the wiring.
//
// USAGE
//   node tools/play-in-time-harness.js [path/to/file.html] [--expect-broken]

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
const J = (x) => JSON.parse(JSON.stringify(x));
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
const iife = (re) => { const m = re.exec(SRC); if (!m) return ''; const z = SRC.indexOf('\n})();', m.index); return SRC.slice(m.index, z + 6); };
const HEAR = iife(/window\.lhcHear = \(function[^\n]*\{/), CHORDS = iife(/window\.lhcChords = \(function\(\) \{/);
const G = { window: {}, Math, JSON, String, Number, Object, Array, Float32Array, Float64Array, Date, RegExp, isFinite, parseInt, parseFloat };
vm.createContext(G);
T(() => vm.runInContext('function isChordToken() { return false; } function lhcChordAscii(s) { return String(s).replace(/\\u266f/g, "#").replace(/\\u266d/g, "b"); }', G));
[CHORDS, HEAR].forEach(s => { try { vm.runInContext(s, G); } catch (e) { console.log('  did not run: ' + e.message); } });
const C = G.window.lhcChords || {}, H = G.window.lhcHear || {};

// ---- a player ----
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gs = () => rnd() + rnd() + rnd() + rnd() - 2;
const sr = 48000, SIN = new Float32Array(8192); for (let i = 0; i < 8192; i++) SIN[i] = Math.sin(6.2831853 * i / 8192);
// one string: its pitch from point to point, struck at t0, let go at t1
function string(x, kind, pts, t0, t1, g) {
  const beta = 0.12 + rnd() * 0.15, det = gs() * 0.04, N = [];
  for (let h = 1; h <= 16; h++) N.push({ a: (kind === 'guitar' ? Math.abs(Math.sin(Math.PI * h * beta)) / Math.pow(h, 1.05) : 1 / Math.pow(h, 1.25 + rnd() * 0.5)) * (0.7 + 0.6 * rnd()), p: rnd() * 8192, q: Math.sqrt(1 + (kind === 'guitar' ? 5e-5 : 2e-4) * h * h) * h, d: Math.exp(-1 / (sr * 1.7 / (1 + 0.35 * h))) });
  const F = pts.length > 1 ? 0 : 440 * Math.pow(2, (pts[0][1] + det - 69) / 12) * 8192 / sr, top = 6500 * 8192 / sr;
  let j = 0; const n0 = Math.round(t0 * sr), n1 = Math.min(x.length, Math.round((t1 + 0.05) * sr));
  for (let k = n0; k < n1; k++) {
    const t = k / sr; while (j + 1 < pts.length && pts[j + 1][0] <= t) j++;
    let f = F; if (!f) { const A = pts[j], Z = pts[j + 1], m = Z ? A[1] + (Z[1] - A[1]) * Math.max(0, (t - A[0]) / (Z[0] - A[0])) : A[1]; f = 440 * Math.pow(2, (m + det - 69) / 12) * 8192 / sr; }
    const e = (k < n0 + 120 ? (k - n0) / 120 : 1) * (t > t1 ? Math.max(0, 1 - (t - t1) / 0.05) : 1) * g;
    let v = 0; for (let i = 0; i < 16; i++) { const h = N[i], fh = f * h.q; if (fh > top) break; h.a *= h.d; h.p += fh; v += h.a * SIN[h.p & 8191]; }
    x[k] += v * e;
  }
  for (let k = 0; k < 700 && n0 + k < x.length; k++) x[n0 + k] += gs() * 0.35 * g * Math.exp(-k / 160);
}
function mic(x, noise) {
  const a = Math.exp(-2 * Math.PI * 110 / sr), o = new Float32Array(x.length); let y0 = 0, x0 = 0, lp = 0, pk = 0;
  for (const v of x) pk = Math.max(pk, Math.abs(v));
  for (let k = 0; k < x.length; k++) { const y = a * (y0 + x[k] - x0); x0 = x[k]; y0 = y; lp = 0.995 * lp + 0.005 * gs(); o[k] = (pk ? 0.5 * y / pk : 0) + noise * (gs() * 0.5 + lp * 6); }
  return o;
}
// tune: [[sixteenth, length, note or notes, 'grace' | 'slide' | 'hammer', grace]]
function played(kind, tune, bpm, o) {
  o = o || {}; const st = 60 / bpm / 4, last = tune[tune.length - 1], ev = tune.map(n => ({ t: 0.4 + n[0] * st + gs() * 0.012, d: n[1] * st, ms: [].concat(n[2]), k: n[3], g: n[4] }));
  const x = new Float64Array(Math.round((0.9 + (last[0] + last[1]) * st) * sr));
  ev.forEach((e, i) => {
    if (e.k === 'slide' || e.k === 'hammer') return;
    let z = i, end = e.t + e.d * 0.95; const pts = [[e.t, e.ms[0]]], g = o.even ? 0.8 : 0.65 + 0.35 * rnd();
    while (ev[z + 1] && (ev[z + 1].k === 'slide' || ev[z + 1].k === 'hammer')) { const n = ev[z + 1], w = n.k === 'slide' ? 0.05 : 0.0015; pts.push([n.t - w, ev[z].ms[0]], [n.t + w, n.ms[0]]); end = n.t + n.d * 0.95; z++; }
    if (e.k === 'grace') string(x, kind, [[e.t - 0.075, e.g]], e.t - 0.075, e.t + 0.004, g * 0.8);
    if (o.ring) end = 0.6 + (last[0] + last[1]) * st;
    if (e.ms.length > 1) e.ms.forEach((m, r) => { const a = e.t + (kind === 'guitar' ? r * 0.009 : 0); string(x, kind, [[a, m]], a, end, g * (0.65 + 0.4 * rnd())); });
    else string(x, kind, pts, e.t, end, g);
  });
  return mic(x, 0.004);
}
const show = (W) => !W ? null : W.notes.slice().sort((a, b) => a.s - b.s || a.m - b.m).map(n => n.s + ':' + (n.g ? n.g.join(',') + '>' : '') + (n.sl ? '/' : '') + n.m + 'x' + n.d);
const near = (a, b, p) => typeof a === 'number' && Math.abs(a / b - 1) < (p || 0.04);
const FOUR = { unit: 4, bar: 16, s0: 0 };

section('1. how fast, and where each note falls');
{
  const pats = [[0, 4, 8, 12], [0, 8], [0, 4, 8, 10, 12, 14], [0, 6, 8, 12], [0, 2, 4, 6, 8, 12], [0, 3, 4, 8, 11, 12], [0, 6, 8, 14], [0, 4, 8, 12, 14, 15]], six = [[0, 6], [0, 2, 4, 6], [0, 4, 6, 10], [0, 2, 4, 6, 8, 10]];
  const run = (n, unit, o) => { let right = 0; for (let q = 0; q < n; q++) {
    const bar = unit === 6 ? 12 : 16, bpm = unit === 6 ? 48 + rnd() * 36 : 64 + rnd() * 66, s = []; for (let b = 0; b < 4; b++) (unit === 6 ? six : pats)[Math.floor(rnd() * (unit === 6 ? six : pats).length)].forEach(p => s.push(b * bar + p));
    let t = 0, last = 0; const ph = rnd() * 6, ts = s.map(p => { for (let k = last; k < p; k++) t += 60 / bpm / unit * (1 + 0.03 * Math.sin(ph + k / 40)); last = p; return t + gs() * 0.02; });
    const W = T(() => H.timing(ts, Object.assign({ unit, bar, s0: 0 }, o ? { bpm: Math.round(bpm), at0: -0.06 } : {})));
    if (W && near(W.bpm, bpm, 0.05) && String(W.at) === String(s)) right++; } return right; };
  const a = run(16, 4), b = run(10, 6), c = run(10, 4, true);
  check('found from the playing alone, uneven and drifting as a person is: 14 in 16 at least (' + a + '), in 6/8 9 in 10 (' + b + ')', [a >= 14, b >= 9], [true, true]);
  check('counted in, though the device hears it late: all of them', c, 10);
  const ts = (s, st) => s.map(p => p * st);
  const bars = []; [0, 2, 4, 3, 7, 5, 1].forEach((p, b) => pats[p].forEach(x => bars.push(b * 16 + x)));
  const bent = (f) => { let t = 0, last = 0; return bars.map(p => { for (let k = last; k < p; k++) t += 0.17 * f(k / 112); last = p; return t; }); };
  check('followed as the player slows down by a quarter, speeds up, and sways', [k => 1 + 0.25 * k, k => 1 - 0.18 * k, k => 1 + 0.07 * Math.sin(k * 8)].map(f => String(T(() => H.timing(bent(f), FOUR).at)) === String(bars)), [true, true, true]);
  // when a real guitar was strummed, and how hard: quiet strokes a sixteenth
  // before the loud beats. Taken all alike, it is read half as fast again.
  const REAL = [[4.71, 0.46], [6.75, 0.08], [6.95, 0.21], [7.7, 0.18], [9.76, 0.07], [9.96, 0.23], [10.74, 0.24], [12.8, 0.08], [13, 0.21], [13.56, 0.1], [13.76, 0.2], [16, 0.16], [16.53, 0.07]];
  check('a real guitar\'s strum, 79 or 80 a minute: the loud strokes make the beat', T(() => { const W = H.written(REAL.map(q => ({ ms: [57], on: q[0], off: q[0] + 0.5, v: q[1] })), FOUR); return [Math.round(W.bpm / 2) * 2, W.notes.map(n => n.s)]; }), [80, [0, 11, 12, 16, 27, 28, 32, 43, 44, 47, 48, 60, 63]]);
  check('it goes in where the line is', T(() => J(H.timing(ts([0, 4, 8, 12, 16], 0.17), { unit: 4, bar: 16, s0: 8 }).at)), [8, 12, 16, 20, 24]);
  // measured on a real strum: a quiet stroke a sixteenth before the loud beat
  const S = [0, 1, 5, 16, 17, 21, 32, 33, 37], w = S.map(p => (p % 16 === 0 ? 0.35 : 1.2));
  const P = T(() => H.timing(ts(S, 0.1875), { unit: 4, bar: 16, s0: 0, w }));
  check('begun on a pickup: the loud ones on the beats, the first before it', [T(() => J(P.at)), near(P && P.bpm, 80)], [[-1, 0, 4, 15, 16, 20, 31, 32, 36], true]);
  check('one note, or none', [T(() => J(H.timing([1.2], FOUR).at)), T(() => H.timing([], FOUR))], [[0], null]);
}

section('2. heard');
{
  const LINE = [[0, 4, 65], [4, 2, 67], [6, 2, 69], [8, 8, 72, 'grace', 71], [16, 4, 65], [20, 4, 69, 'slide'], [24, 2, 67], [26, 2, 65], [28, 4, 64, 'hammer']];
  const want = ['0:65x4', '4:67x2', '6:69x2', '8:71>72x8', '16:65x4', '20:/69x4', '24:67x2', '26:65x2', '28:64x4'];
  const g = T(() => H.written(H.listen(played('guitar', LINE, 84), sr, {}), FOUR));
  check('a guitar\'s line: notes, lengths, a grace note, a slide, a note hammered', show(g), want);
  check('...how fast, and how many of each', [near(g && g.bpm, 84), g && g.grace, g && g.slides], [true, 1, 1]);
  const pl = LINE.map(n => (n[3] === 'slide' || n[3] === 'hammer' ? n.slice(0, 3) : n));
  check('a piano\'s', show(T(() => H.written(H.listen(played('piano', pl, 96), sr, {}), FOUR))), want.map(s => s.replace('/', '')));
  const slides = [[65, 69, 0.08], [60, 62, 0.14], [72, 67, 0.1], [55, 57, 0.2], [64, 71, 0.14], [52, 56, 0.08], [60, 65, 0.1]].filter(([a, b, d]) => {
    const x = new Float64Array(sr * 1.1); string(x, 'guitar', [[0.1, a], [0.5 - d / 2, a], [0.5 + d / 2, b]], 0.1, 1, 0.8); const r = T(() => H.listen(mic(x, 0.002), sr, {}));
    return !(r && r.length === 2 && r[0].ms[0] === a && !r[0].sl && r[1].ms[0] === b && r[1].sl); });
  check('slides up and down, near and far, quick and slow: two notes, not a strike in the middle', slides, []);
  const G1 = C.fretNotes ? C.fretNotes(C.guitarShape('G')) : [], Am = C.fretNotes ? C.fretNotes(C.guitarShape('Am')) : [];
  const st = T(() => H.written(H.listen(played('guitar', [[0, 4, G1], [4, 4, G1], [8, 2, G1], [10, 2, G1], [12, 4, G1], [16, 6, Am], [22, 2, Am], [24, 8, Am]], 88), sr, {}), FOUR));
  const at = (W) => { const o = {}; W && W.notes && W.notes.forEach(n => { (o[n.s] = o[n.s] || {})[n.m % 12] = 1; }); return Object.keys(o).map(s => s + ':' + Object.keys(o[s]).sort((a, b) => a - b).join(' ')); };
  check('strumming: each strum in its place, the whole chord every time', at(st), ['0:2 7 11', '4:2 7 11', '8:2 7 11', '10:2 7 11', '12:2 7 11', '16:0 4 9', '22:0 4 9', '24:0 4 9']);
  const pk = [48, 55, 60, 64, 60, 55, 60, 55], picked = T(() => H.listen(played('guitar', pk.map((m, i) => [i * 2, 2, m]), 80, { ring: true }), sr, {}));
  check('one string at a time over the rest still ringing: that string, not the chord (one in eight may miss)', T(() => { const ok = picked.filter((q, i) => q.ms.length === 1 && q.ms[0] % 12 === pk[i] % 12).length; return picked.length === 8 && ok >= 7 ? true : picked.map(q => q.ms); }), true);
  const quiet = mic(new Float64Array(sr * 1.5), 0.01);
  check('a room with nobody playing: nothing', T(() => H.listen(quiet, sr, {}).length), 0);
  const knock = played('guitar', LINE.slice(0, 3), 84), k0 = Math.round(0.12 * sr); for (let k = 0; k < 2400; k++) knock[k0 + k] += gs() * 0.03 * Math.exp(-k / 500);
  check('a knock before it begins is not its first note', T(() => H.listen(knock, sr, {})[0].ms[0]), 65);
}

section('3. a digital piano');
{
  const ev = (list) => [].concat.apply([], list.map(([m, a, d, v]) => [{ t: a, d: [0x90, m, v || 80] }, { t: a + d, d: [0x80, m, 0] }])).sort((p, q) => p.t - q.t);
  const K = T(() => J(H.keys(ev([[60, 0, 1], [64, 0.01, 1], [67, 0.02, 0.4], [72, 1, 0.5]]))));
  check('struck together is one chord, each key as long as it was held', K.map && K.map(q => [q.ms, q.on, q.offs.map(o => +o.toFixed(2)), q.roll]), [[[60, 64, 67], 0, [1, 1.01, 0.42], false], [[72], 1, [1.5], false]]);
  const R = T(() => J(H.keys(ev([[60, 0, 1], [64, 0.04, 1], [67, 0.08, 1], [72, 0.12, 1]]))));
  check('rolled, each on the last and all held: one chord, rolled', R.map && R.map(q => [q.ms.length, q.roll]), [[4, true]]);
  check('a run is not a chord', T(() => H.keys(ev([[60, 0, 0.1], [62, 0.1, 0.1], [64, 0.2, 0.1]])).length), 3);
  check('...nor a hand drawn down the keys', T(() => H.keys(ev([[60, 0, 0.035], [62, 0.04, 0.035], [64, 0.08, 0.035], [65, 0.12, 0.5]])).length), 4);
  const ped = [{ t: 0, d: [0xb0, 64, 127] }].concat(ev([[60, 0.1, 0.2], [64, 1, 0.2]]), [{ t: 2, d: [0xb0, 64, 0] }]).sort((a, b) => a.t - b.t);
  check('with the pedal down a key let go sounds on, until the pedal comes up', T(() => J(H.keys(ped).map(q => q.off))), [2, 2]);
  check('...struck again, the first ends there', T(() => J(H.keys([{ t: 0, d: [0xb0, 64, 127] }].concat(ev([[60, 0.1, 0.2], [60, 1, 0.2]]), [{ t: 2, d: [0xb0, 64, 0] }]).sort((a, b) => a.t - b.t)).map(q => q.off))), [1, 2]);
  check('how hard each was struck', T(() => { const q = H.keys(ev([[60, 0, 1, 127], [62, 1, 1, 32]])); return q[0].v > 3 * q[1].v; }), true);
}

section('4. written down');
{
  const q = 0.6, n = (m, at, d, x) => Object.assign({ ms: [].concat(m), on: at * q, off: (at + d) * q }, x);
  const W = (raw, o) => T(() => J(H.written(raw, Object.assign({}, FOUR, o))));
  const L4 = [n(60, 0, 0.9), n(62, 1, 0.9), n(64, 2, 0.4), n(65, 2.5, 0.4), n(67, 3, 0.95), n(60, 4, 3.9)];
  check('a short breath is only how it was played: each up to the next', show(W(L4)), ['0:60x4', '4:62x4', '8:64x2', '10:65x2', '12:67x4', '16:60x16']);
  check('let go long before the next: as long as it was held, a rest after', show(W([n(60, 0, 1), n(62, 4, 1), n(64, 5, 1), n(60, 6, 1)])), ['0:60x4', '16:62x4', '20:64x4', '24:60x4']);
  const gr = [n(60, 0, 0.9), n(64, 0.88, 0.1), n(65, 1, 0.9), n(67, 2, 0.9), n(69, 2.76, 0.1), n(71, 2.88, 0.1), n(72, 3, 0.9)];
  check('a note a moment before a longer one is its grace note; two are two', show(W(gr)), ['0:60x4', '4:64>65x4', '8:67x4', '12:69,71>72x4']);
  const fast = [0, 1, 2, 3, 4, 5, 6, 7].map(i => n(60 + i, i / 7, 0.13)).concat([n(72, 8 / 7, 2)]);
  check('...a quick run is a run, not grace notes', T(() => W(fast).grace), 0);
  check('...held on, it is no grace note', T(() => W([n(60, 0, 0.9), n(64, 0.88, 1.5, { up: 2 * q }), n(65, 1, 1.5), n(60, 3, 1)]).grace), 0);
  const both = W([n([41, 65], 0, 1.9), n(67, 1, 0.9), n([43, 69], 2, 1.9), n(65, 3, 0.9)]);
  check('two hands: each note on its own staff, each as long as its own', both.notes && both.notes.map(x => x.s + ':' + x.m + x.h + x.d), ['0:41l8', '0:65r4', '4:67r4', '8:43l8', '8:69r4', '12:65r4']);
  check('a line by itself keeps to one staff, though it goes under middle C', T(() => [...new Set(W([n(64, 0, 1), n(60, 1, 1), n(55, 2, 1), n(52, 3, 1), n(55, 4, 1), n(62, 5, 1)]).notes.map(x => x.h))]), ['r']);
  check('half as fast, and twice', [show(W(L4, { times: 0.5 })), Math.round(W(L4, { times: 0.5 }).bpm), show(W(L4, { times: 2 })).slice(0, 3), Math.round(W(L4, { times: 2 }).bpm)],
    [['0:60x2', '2:62x2', '4:64x1', '5:65x1', '6:67x2', '8:60x8'], 50, ['0:60x8', '8:62x8', '16:64x4'], 200]);
  check('a beat later; in from where the line is', [show(W(L4, { beat: 1 }))[0], show(W(L4, { s0: 8 }))[0]], ['4:60x4', '8:60x4']);
  check('counted in: a rest before it is kept, the tempo the count\'s', T(() => { const w = W(L4.map(x => Object.assign({}, x, { on: x.on + 1.2 + 0.07, off: x.off + 1.27 })), { bpm: 100, at0: 0 }); return [show(w)[0], near(w.bpm, 100)]; }), ['8:60x4', true]);
  check('nothing played: nothing', T(() => H.written([], FOUR)), null);
  check('a rolled chord is marked', T(() => W([n([60, 64, 67], 0, 1, { roll: true }), n(60, 1, 1)]).rolls), [0]);
}

section('5. grace notes and slides, kept and drawn');
{
  const P = { meter: '4/4', bpm: 60, bars: 1, step: 0, notes: [{ m: 65, s: 0, d: 4, h: 'r', g: [64] }, { m: 69, s: 4, d: 4, h: 'r', sl: 1 }, { m: 72, s: 8, d: 8, h: 'r', g: [69, 71] }, { m: 41, s: 0, d: 16, h: 'l' }] };
  const N = T(() => J(C.normPass(P)).notes);
  check('kept with the passage; nonsense is not', [N, T(() => J(C.normPass({ notes: [{ m: 60, s: 0, d: 4, g: ['x', 5, 61, 62, 63, 64, 65], sl: 0 }] }).notes[0]))],
    [[{ m: 41, s: 0, d: 16, h: 'l' }, { m: 65, s: 0, d: 4, h: 'r', g: [64] }, { m: 69, s: 4, d: 4, h: 'r', sl: 1 }, { m: 72, s: 8, d: 8, h: 'r', g: [69, 71] }], { m: 60, s: 0, d: 4, h: 'r', g: [61, 62, 63, 64] }]);
  const ev = T(() => J(C.passEvents(C.normPass(P), 2)));
  check('played in the key sung: a grace note just before the beat, the beat itself waiting for the first', ev.filter && ev.filter(e => e.s === 0).map(e => [e.m, +e.at.toFixed(3), !!e.gr]), [[66, 0, true], [43, 0.075, false], [67, 0.075, false]]);
  check('...two of them one after the other; a slide from the note before', [ev.filter && ev.filter(e => e.gr && e.s === 8).map(e => [e.m, +e.at.toFixed(3)]), T(() => ev.filter(e => e.s === 4)[0].from)], [[[71, 1.925], [73, 2]], 67]);
  check('a slide with nothing before it comes from under', T(() => [J(C.passSlide({ notes: [{ m: 60, s: 0, d: 4, h: 'r', sl: 1 }] }, 0)), C.passSlide(C.normPass({ notes: [{ m: 53, s: 0, d: 4, h: 'l' }, { m: 60, s: 4, d: 4, h: 'r', sl: 1 }] }), 1).i]), [{ i: -1, m: 58 }, -1]);
  const abc = T(() => C.passAbc(P, 0, 'F', { slot: 4 }).abc), r1 = (/V:R1[^\n]*\n([^\n]*)/.exec(abc) || [])[1];
  check('written as music: one crossed, two joined, every sign given', r1, '{/E2}F4 A4 {A2=B2}c8 |]');
  const again = T(() => C.passAbc({ meter: '4/4', bars: 1, notes: [{ m: 67, s: 0, d: 4, h: 'r', g: [66] }, { m: 66, s: 4, d: 4, h: 'r' }, { m: 65, s: 8, d: 8, h: 'r' }] }, 0, 'C', { slot: 4 }).abc);
  check('...and the note after on that line says its own again', (/V:R1[^\n]*\n([^\n]*)/.exec(again) || [])[1], '{/^F2}G4 ^F4 =F8 |]');
  const map = T(() => { const A = C.passAbc(P, 0, 'F', { slot: 4 }); return A.segs.filter(s => s.h === 'r').map(s => A.abc.charAt(s.c0) + A.abc.charAt(s.c)); });
  check('...each note still found where it is drawn', map, ['{F', 'AA', '{c']);
  const op = (o) => T(() => J(C.passOp(P, o)));
  check('on and off by hand', [op({ k: 'grace', i: 2, g: [67] }).p.notes[2].g, op({ k: 'grace', i: 1, g: null }).p.notes[1].g, op({ k: 'slide', i: 1 }).p.notes[1].sl, op({ k: 'slide', i: 2 }).p.notes[2].sl], [[67], undefined, 1, undefined].map(x => x === undefined ? null : x).map((x, i) => i === 1 || i === 3 ? undefined : x));
  check('a note moved takes its grace note with it', [op({ k: 'move', i: 1, dm: 12, ds: 0 }).p.notes[1].g, op({ k: 'put', i: 1, m: 67 }).p.notes[1].g], [[76], [66]]);
  const Q = { meter: '4/4', bpm: 80, bars: 2, marks: [{ t: 0, k: 'roll' }, { t: 24, k: 'hold' }], notes: [{ m: 41, s: 0, d: 8, h: 'l' }, { m: 43, s: 8, d: 8, h: 'l' }, { m: 60, s: 0, d: 8, h: 'r' }, { m: 62, s: 8, d: 8, h: 'r' }, { m: 64, s: 24, d: 8, h: 'r' }] };
  const tk = T(() => J(C.passOp(Q, { k: 'take', s: 4, end: 16, bpm: 92, rolls: [4], notes: [{ m: 65, s: 4, d: 4, h: 'r', sl: 1 }, { m: 67, s: 8, d: 8, h: 'r' }] }).p));
  check('a phrase goes in place of what its hand had there, no more; at its own tempo', [tk.notes && tk.notes.map(x => x.s + ':' + x.m + 'x' + x.d + x.h), tk.bpm, tk.marks], [['0:41x8l', '0:60x4r', '4:65x4r', '8:43x8l', '8:67x8r', '24:64x8r'], 92, [{ t: 0, k: 'roll' }, { t: 4, k: 'roll' }, { t: 24, k: 'hold' }]]);
  check('...counted in, the passage keeps its own; bars are added as it needs', T(() => { const p = C.passOp(Q, { k: 'take', s: 32, end: 64, notes: [{ m: 65, s: 48, d: 16, h: 'r' }] }).p; return [p.bpm, p.bars]; }), [80, 4]);
}

// ---- the recording ----
const FNS = ['_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName', '_ccPsLen', '_ccPsDo', '_ccPsBack', '_ccPsSig', '_ccPsShown', '_ccPsOrn', '_ccPsOrnHtml', '_ccStSlidesHtml', '_ccInsStop', '_ccInsPaint', '_ccInsTall', '_ccInsNames', '_ccInsHtml', '_ccInsPhraseHtml', '_ccInsClock', '_ccInsClick', '_ccInsRec', '_ccInsTapReady', '_ccInsTap', '_ccInsPlayed',
  '_ccInsHalt', '_ccInsEnd', '_ccInsListen', '_ccInsLay', '_ccInsPhrase', '_ccInsKey', '_ccInsMidi', '_ccInsMic', '_ccInsKnown', '_ccInsPut', '_ccInsTake', '_ccInsAct', '_ccInsOpen'];
const VARS = [/^  var _ccIns = null[^\n]*/m, /^  var _CC_TAP = [^\n]*/m].map(re => (SRC.match(re) || ['var _ccIns = null, _ccInsAuto = false;'])[0]);
const E = { Math, JSON, String, Number, Object, Array, Float32Array, isFinite, parseInt, parseFloat, Promise, RegExp, console, Error, escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  navigator: {}, NOW: 0, performance: { now: () => E.NOW }, Date: { now: () => E.NOW }, every: [], later: [], toasts: [], plays: [], clicks: [], painted: 0 };
E.window = { lhcChords: C, lhcHear: Object.assign({}, H), lhcVoiceRec: null, lhcRecAudio: null };
vm.createContext(E);
T(() => vm.runInContext(`
  var _ccS = null, _ccNow = '', _ccOut = null;
  function _ccL() { return window.lhcChords; } function _ccSongOf() { return null; } function _ccSteps() { return 0; } function _ccShown(c) { return c; }
  function _ccPaint() { painted++; if (_ccIns) ROW.innerHTML = _ccInsHtml(); } function _ccPsRedraw() { _ccPaint(); } function _ccStop() {}
  function _ccPsHear(ms) { plays.push('hear ' + ms); } function _ccPsPlay(p, s, o) { plays.push('from ' + o.from); } function _ccPsLenName() { return ''; } function _ccSpotsOf() { return []; }
  function _ccCtx() { return CTX; } function showToast(m) { toasts.push(m); }
  function setTimeout(f) { later.push(f); } function setInterval(f) { every.push(f); return every.length; } function clearInterval(i) { every[i - 1] = null; }
  var BEAT = { textContent: '', offsetWidth: 0, classList: { add: function() {}, remove: function() {} } }, ROW = { innerHTML: '', classList: { toggle: function() {} } };
  var document = { querySelector: function(q) { return /data-cc-beat/.test(q) ? BEAT : /data-cc-ins/.test(q) ? ROW : null; } };
` + VARS.join('\n') + '\n' + FNS.map(fnOrStub).join('\n'), E));
const R = (code) => T(() => vm.runInContext(code, E));

(async () => {
  section('6. played in');
  const tick = async (n) => { for (let i = 0; i < (n || 4); i++) await new Promise(r => setImmediate(r)); };
  const row = () => String(R('ROW.innerHTML') || '').replace(/<option[^>]*>[^<]*<\/option>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const notes = () => R('_ccS.pd.p.notes.map(function(n) { return n.s + ":" + (n.g ? n.g + ">" : "") + n.m + "x" + n.d + n.h; })');
  const fresh = (p, cur) => { E.P0 = J(C.normPass(p)); E.CUR = cur || 0; R(`_ccIns = null; _ccInsWhole = false; _ccInsCnt = false; every.length = 0; plays.length = 0; toasts.length = 0; clicks.length = 0; _ccS = { sid: 's', view: 'pedit', draft: {}, pd: { p: P0, sel: -1, pick: false, cur: CUR, wsel: null, len: 2, dot: false, hist: [], fut: [], flats: true, speed: 1, K: _ccL().passKey('F') } };`); };
  // time goes on: the clock of the page and of the sound together
  const pass = (ms) => { for (let k = 0; k < ms; k += 50) { E.NOW += 50; E.CTX.currentTime += 0.05; E.every.slice().forEach(f => f && f()); } };
  E.CTX = { currentTime: 0, sampleRate: 48000, destination: {}, createOscillator: () => ({ frequency: {}, connect() {}, start(t) { E.clicks.push([+t.toFixed(2), this.frequency.value > 1500]); }, stop() {} }), createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }) };
  const port = { name: 'Piano', state: 'connected', close() {} }; E.navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['a', port]]), onstatechange: null });
  const key = (m, on) => port.onmidimessage({ timeStamp: E.NOW, data: [on ? 0x90 : 0x80, m, on ? 80 : 0] });
  const play = (list) => { const ev = [].concat.apply([], list.map(([m, a, d]) => [[a, m, true], [a + d, m, false]])).sort((x, y) => x[0] - y[0]); let t = 0; ev.forEach(e => { const w = Math.round((e[0] - t) / 50) * 50; pass(w); t += w; key(e[1], e[2]); }); };
  const EMPTY = { meter: '4/4', bpm: 80, bars: 2, notes: [] };
  fresh(EMPTY);
  await R('_ccInsMidi()'); await tick();
  check('one at a time, or a whole phrase', [/One at a time/.test(row()), /A whole phrase/.test(row()), /ins-rec/.test(R('ROW.innerHTML'))], [true, true, false]);
  R(`_ccInsAct('ins-how', '1')`);
  check('a phrase: its tempo found or counted, Record; keys pressed meanwhile write nothing', [/ins-rec/.test(R('ROW.innerHTML')), /Find my tempo/.test(R('ROW.innerHTML')), /Count me in at 80/.test(R('ROW.innerHTML')), T(() => { key(60, true); key(60, false); return notes().length; })], [true, true, true, 0]);
  R(`_ccInsAct('ins-rec')`);
  check('listening: said, with a way to stop, and no count heard', [/Play\. It stops by itself/.test(row()), /ins-end/.test(R('ROW.innerHTML')), E.clicks.length], [true, true, 0]);
  // at 100 a minute: 600ms a beat
  pass(1000); play([[65, 0, 550], [69, 600, 250], [70, 900, 250], [72, 1200, 1100], [41, 0, 2300], [65, 2400, 1100]]);
  const during = notes().length; pass(2800); const waits = !!R('_ccIns.rec'); pass(400);
  check('...nothing is written until it is over; it stops by itself, three seconds after the last', [during, waits, R('_ccIns.rec')], [0, true, null]);
  const first = ['0:41x16l', '0:65x4r', '4:69x2r', '6:70x2r', '8:72x8r', '16:65x8r'];
  check('written: notes, rhythm and tempo', [notes(), R('_ccS.pd.p.bpm'), R('_ccS.pd.hist.length'), R('_ccS.pd.cur')], [first, 100, 1, 24]);
  check('...and said', /\u2669 = 100 \u00b7 5 notes/.test(row()), true);
  check('...chords, where they are chords', T(() => { vm.runInContext('_ccIns.take.w.chords = true', E); const t = String(R('_ccInsPhraseHtml(_ccIns, "", "", function() { return ""; }, function(q) { return q; })')).replace(/<[^>]+>/g, ''); vm.runInContext('_ccIns.take.w.chords = false', E); return /5 chords/.test(t); }), true);
  R(`_ccInsAct('ins-x', '0.5')`);
  const half = [notes(), R('_ccS.pd.p.bpm'), R('_ccS.pd.hist.length')]; R(`_ccInsAct('ins-x', '2')`);
  check('half as fast, then as it was: still one step to undo', [half, notes(), R('_ccS.pd.hist.length')], [[['0:41x8l', '0:65x2r', '2:69x1r', '3:70x1r', '4:72x4r', '8:65x4r'], 50, 1], first, 1]);
  R(`_ccInsAct('ins-beat', '1')`); const later = notes()[1]; R(`_ccInsAct('ins-beat', '-1')`); R(`_ccInsAct('ins-beat', '-1')`);
  check('a beat later, and back; no earlier than the start', [later, notes(), E.toasts.length], ['4:65x4r', first, 1]);
  R(`_ccInsAct('ins-play')`); check('heard from where it went in', E.plays.slice(-1), ['from 0']);
  R(`_ccPsDo({ k: 'del', i: 0 })`);
  check('changed since: its buttons are gone, or they would undo the change', /ins-x/.test(R('ROW.innerHTML')), false);
  fresh({ meter: '4/4', bpm: 80, bars: 2, notes: [{ m: 60, s: 0, d: 16, h: 'r' }] }, 16);
  await R('_ccInsMidi()'); await tick(); R(`_ccInsAct('ins-how', '1')`); R(`_ccInsAct('ins-rec')`); pass(500); play([[65, 0, 550], [67, 600, 550], [69, 1200, 550], [65, 1800, 550]]); pass(3400);
  const placed = notes(); R(`_ccInsAct('ins-out')`);
  check('in at the line, after what is there; taken out, all as it was, the line back', [placed, notes(), R('[_ccS.pd.p.bpm, _ccS.pd.cur, _ccS.pd.hist.length]')], [['0:60x16r', '16:65x4r', '20:67x4r', '24:69x4r', '28:65x4r'], ['0:60x16r'], [80, 16, 0]]);
  fresh(EMPTY); await R('_ccInsMidi()'); await tick(); R(`_ccInsAct('ins-how', '1')`); R(`_ccInsAct('ins-rec')`); pass(500); key(60, true); pass(4000); const held = !!R('_ccIns.rec'); key(60, false); pass(3200);
  check('a long note held is not the end', [held, R('_ccIns.rec'), notes().length], [true, null, 1]);
  // counted in
  fresh(EMPTY); await R('_ccInsMidi()'); await tick(); R(`_ccInsAct('ins-how', '1')`); E.CTX.currentTime = 10; R(`_ccInsCnt = true; _ccInsAct('ins-rec')`);
  check('counted in: a bar of clicks at the passage\'s tempo, the first higher', E.clicks.slice(0, 5), [[10.2, true], [10.95, false], [11.7, false], [12.45, false]]);
  const seen = []; for (let i = 0; i < 64; i++) { pass(50); const b = R('BEAT.textContent'); if (seen[seen.length - 1] !== b) seen.push(b); }
  check('...the count shown', seen.slice(0, 5), ['1', '2', '3', '4', '1']);
  E.NOW += 60; play([[65, 750, 700], [67, 1500, 700], [69, 2250, 700]]); pass(3600);
  check('...the beat it came in on is kept, and the passage\'s own tempo', [notes(), R('_ccS.pd.p.bpm'), /speed/.test(row())], [['4:65x4r', '8:67x4r', '12:69x4r'], 80, false]);
  check('...a piano, which hears nothing, is given the count all through', E.clicks.length > 6, true);
  // a pickup into the first bar
  fresh(EMPTY); R(`_ccIns = { view: 'pedit', k: 'midi', st: 'on' }; _ccIns.take = { raw: [], o: { unit: 4, bar: 16, s0: 0 }, at: 0, times: 1, beat: 0, sig: null };`);
  E.RAW = [[0.0, 0.3], [0.15, 1.2], [0.75, 1.2], [2.4, 0.3], [2.55, 1.2], [3.15, 1.2], [4.95, 1.2]].map(([t, v], i) => ({ ms: [60 + i], on: t, off: t + 0.14, v }));
  R('_ccIns.take.raw = RAW; _ccInsLay()');
  check('a pickup at the very start is given a bar to stand in', R('[_ccS.pd.p.notes[0].s, _ccS.pd.p.notes[1].s]'), [15, 16]);

  // the microphone: the samples as they came, what the count left out
  let got = null, taps = [], gone = 0; const track = { n: 0, stop() { this.n++; } };
  E.window.lhcRecAudio = { open: () => Promise.resolve({ getTracks: () => [track] }) };
  Object.assign(E.CTX, { createMediaStreamSource: () => ({ connect() {}, disconnect() { gone++; } }), createAnalyser: () => ({ getFloatTimeDomainData() {} }), audioWorklet: { addModule: u => { E.MOD = u; return Promise.resolve(); } } });
  E.AudioWorkletNode = function(c, n) { this.name = n; this.port = {}; this.connect = () => {}; this.disconnect = () => {}; taps.push(this); };
  E.URL = { createObjectURL: b => 'blob:' + b.parts[0].slice(0, 24), revokeObjectURL() {} }; E.Blob = function(p) { this.parts = p; };
  E.Worker = function(u) { this.postMessage = m => { got = m; setImmediate(() => this.onmessage({ data: E.HEARD })); }; this.terminate = () => { E.ENDED = (E.ENDED || 0) + 1; }; };
  const feed = (sec, v) => { for (let i = 0; i < sec * 48000 / 2048; i++) { taps[taps.length - 1].port.onmessage && taps[taps.length - 1].port.onmessage({ data: { t: E.CTX.currentTime, a: new Float32Array(2048).fill(v) } }); pass(50); } };
  fresh(EMPTY); await R('_ccInsMic()'); await tick(); R(`_ccInsAct('ins-how', '1')`); R(`_ccInsAct('ins-rec')`);
  check('the microphone: every sample taken on the sound\'s own thread', [taps.length && taps[0].name, E.MOD], ['lhc-tap', 'blob:registerProcessor(\'lhc-t']);
  E.HEARD = [0, 0.6, 1.2, 1.8].map((t, i) => ({ ms: [65 + i], on: t + 0.5, off: t + 1.05 }));
  feed(1, 0.2); const on = !!R('_ccIns.rec'); R(`_ccInsAct('ins-end')`);
  check('...stopped: working it out, said; the page stays awake', [on, /Working out the rhythm/.test(row()), !!got, got && got.x.length > 47000, got && got.sr], [true, true, true, true, 48000]);
  await tick(6);
  check('...then written, the helper let go, the recorder too', [notes(), R('_ccS.pd.p.bpm'), E.ENDED, gone > 0], [['0:65x4r', '4:66x4r', '8:67x4r', '12:68x4r'], 100, 1, true]);
  fresh(EMPTY); await R('_ccInsMic()'); await tick(); R(`_ccInsAct('ins-how', '1')`); E.CTX.currentTime = 20; R(`_ccInsCnt = true; _ccInsAct('ins-rec')`);
  feed(4, 0.2); R(`_ccInsAct('ins-end')`); const left = got.x.length / 48000; await tick(6);
  check('...counted in: the clicks are not the music', left < 4 * 48 / 47 - 2.9 && left > 0.5, true);
  E.HEARD = []; R(`_ccInsCnt = false; _ccInsAct('ins-rec')`); feed(0.3, 0.2); R(`_ccInsAct('ins-end')`); await tick(6);
  check('nothing came through: said, nothing written over', [/No notes came through/.test(row()), notes().length > 0], [true, true]);
  E.Worker = function() { throw new Error('not here'); }; E.HEARD = null; E.window.lhcHear.listen = () => [{ ms: [60], on: 0, off: 1 }, { ms: [62], on: 1, off: 2 }];
  fresh(EMPTY); await R('_ccInsMic()'); await tick(); R(`_ccInsAct('ins-how', '1')`); R(`_ccInsAct('ins-rec')`); feed(0.3, 0.2); R(`_ccInsAct('ins-end')`); await tick(); E.later.splice(0).forEach(f => f()); await tick(6);
  check('a browser with no such helper: worked out on the page', notes().length, 2);
  R(`_ccInsAct('ins-rec')`); const t = taps[taps.length - 1]; R('_ccInsStop()');
  check('closed in the middle: the microphone, the recorder and the clock let go', [track.n > 0, t.port.onmessage, R('_ccIns'), E.every.filter(Boolean).length], [true, null, null, 0]);

  section('7. by hand, and the wiring');
  fresh({ meter: '4/4', bars: 1, notes: [{ m: 65, s: 0, d: 4, h: 'r' }, { m: 69, s: 4, d: 4, h: 'r' }] });
  R(`_ccPsOrn('ps-grace', 0)`); check('with no note chosen: said', [E.toasts.length, notes()], [1, ['0:65x4r', '4:69x4r']]);
  R(`_ccS.pd.sel = 1; _ccPsOrn('ps-grace', 0)`); const g1 = notes()[1]; R(`_ccPsOrn('ps-gmv', -1)`); const g2 = notes()[1]; R(`_ccPsOrn('ps-grace', 0)`);
  check('a grace note: a step under, moved a step, taken out', [g1, g2, notes()[1]], ['4:67>69x4r', '4:65>69x4r', '4:69x4r']);
  R(`_ccPsOrn('ps-slide', 0)`); check('a slide, and its button shows it', [R('_ccS.pd.p.notes[1].sl'), /is-on" data-cc-act="ps-slide"/.test(R('_ccPsOrnHtml(_ccS.pd)'))], [1, true]);
  E.GEO = { heads: [{ i: 0, t: 0, sys: 0, x: 100, y: 60 }, { i: 1, t: 4, sys: 0, x: 200, y: 50, pre: 10 }] };
  check('drawn from the note before to the note, clear of its sign', R(`_ccStSlidesHtml(GEO, _ccS.pd.p)`), '<path class="cc-st-sl" d="M108 58.6L183 51.4"/>');
  check('in another key its grace note goes too', T(() => J(vm.runInContext(`_ccPsShown({ step: 0, notes: [{ m: 60, s: 0, d: 4, g: [59] }] }, 2).notes[0]`, E))), { m: 62, s: 0, d: 4, g: [61] });
  const has = (f, re) => re.test(fnSrc(f) || '');
  check('drawn where it is read and where it is written', [has('_ccStReadPaint', /_ccStSlidesHtml\(geo, A\.p\)/), has('_ccStPaint', /_ccStSlidesHtml\(geo, D\.p\)/)], [true, true]);
  check('a slide is heard as one', has('_ccPsSound', /playbackRate\.exponentialRampToValueAtTime\(1,/), true);
  check('its buttons, the tempo\'s choice, and the row that listens reach it', [/_ccInsAct\(act, b\.getAttribute\('data-v'\)\)/.test(SRC), /k === 'ins-cnt'\) \{ _ccInsCnt = t\.value === '1'; return; \}/.test(SRC), has('_ccPsAct', /act === 'ps-grace' \|\| act === 'ps-slide' \|\| act === 'ps-gmv'/), has('_ccInsMidi', /_ccInsKey\(I, e, key\)/)], [true, true, true, true]);
  check('nothing plays over a recording', has('_ccPsPlay', /_ccIns && _ccIns\.rec/), true);
  check('the listener runs by itself, away from the page', T(() => { const X = { Math, Float32Array, Float64Array, Object, Number, Array }; vm.createContext(X); return typeof vm.runInContext(H.src(), X).listen; }), 'function');
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(HEAR + FNS.map(f => fnSrc(f) || '').join('')), false);

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  if (EXPECT_BROKEN) { console.log(failures ? 'As expected on an older page: it fails.' : 'It passed where it should have failed.'); process.exit(failures ? 0 : 1); }
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('  the harness stopped: ' + (e && e.stack)); process.exit(1); });
