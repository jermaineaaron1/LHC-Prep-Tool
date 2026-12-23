'use strict';
// Regression harness: triplets, pickups and the signs of a staff in a
// written-out passage (2026-12-24).
//
// WHY THIS EXISTS
// The operator, with a piano songsheet to copy into the app: "how do I write
// grace notes and triplets in the sheet". A passage was counted in whole
// sixteenths, so a triplet could not be kept at all. Its notes now stand on
// thirds; one float a hair away from another is a note nobody can find, a bar
// a hair too long is a bar more. Copying the sheet found two more: its music
// begins with a pickup, and an F sharp after an F natural in the hand's other
// voice was drawn with no sharp -- a pianist reads an F natural.
//
// So this checks, by running the shipped code:
//   1. time: a triplet's places kept exactly, anything else put on a sixteenth;
//   2. the music: read back as a musician reads it -- threes counted, ties
//      joined, signs lasting to the bar line for both voices -- it is the very
//      notes written, over hundreds of passages;
//   3. the signs, one by one;  4. a pickup;  5. the places to write on;
//   6. changes;  7. the buttons;  8. a chord's own bracket.
//
// USAGE
//   node tools/triplets-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: no triplets, no pickup, a sign each voice for itself');
  check('ABSENT: a triplet\'s place', /function passT\(x\)/.test(SRC), false);
  check('ABSENT: the button', /data-cc-act="ps-tri"/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const G = { window: {}, Math, Float32Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt, NaN };
vm.createContext(G);
vm.runInContext(PRE, G);
T(() => vm.runInContext(ENGINE, G));
const C = G.window.lhcChords;
if (!C || !C.passT) { check('the engine loads, with triplets in it', false); console.log('\n' + passes + ' passed, ' + failures + ' failed'); process.exit(1); }

const t3 = 4 / 3;
const N = (list) => list.map(x => ({ m: x[0], s: x[1], d: x[2], h: x[3] || 'r' }));
const P = (list, o) => C.normPass(Object.assign({ meter: '4/4', bars: 1, bpm: 60, notes: N(list) }, o || {}));
const voices = (A) => { const out = {}; let v = ''; A.abc.split('\n').forEach(l => { const m = /^V:(\w+)/.exec(l); if (m) { v = m[1]; out[v] = ''; } else if (v && !/^w:/.test(l)) out[v] += l + ' '; }); Object.keys(out).forEach(k => { out[k] = out[k].replace(/\s+/g, ' ').trim(); }); return out; };
const abc = (p, key, o) => voices(C.passAbc(p, 0, key || 'C', o));

// ---- a musician reading it back ----
const NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, ALT = { '^': 1, '^^': 2, '_': -1, '__': -2, '=': 0 };
function readBack(p, key, o) {
  const A = C.passAbc(p, 0, key, o), V = voices(A), K = A.key, bar = C.passBar(p.meter) * 3, wrong = [], heads = { r: [], l: [] }, signs = { r: [], l: [] };
  const line = (s) => { const m = /^([_^=]*)([A-Ga-g])([,']*)/.exec(s), up = /[a-g]/.test(m[2]), oct = (up ? 5 : 4) + (m[3].match(/'/g) || []).length - (m[3].match(/,/g) || []).length; return { sign: m[1], L: m[2].toUpperCase(), oct, key: m[2].toUpperCase() + oct }; };
  Object.keys(V).forEach(v => {
    if (o && v === 'S' ? false : !/^[RLS]/.test(v)) return;
    const h = v[0] === 'R' ? 'r' : v[0] === 'L' ? 'l' : '';
    let k = C.passLead(p) * 3, left = 0, wide = 0, last = null;
    const re = /\(3:2:(\d)|\{([^}]*)\}|![^!]*!|(\[[^\]]*\]|[_^=]*[A-Ga-g][,']*|[zx])(\d*(?:\/2)?)(-?)|\|\]?|\s+|(.)/g; let m;
    while ((m = re.exec(V[v]))) {
      if (m[6]) { wrong.push(v + ' cannot be read: ' + m[6]); break; }
      if (m[1]) { if (left) wrong.push(v + ' a three inside a three'); left = +m[1]; wide = 0; continue; }
      if (m[2]) { m[2].replace(/^\//, '').replace(/\d/g, ' ').trim().split(/\s+/).forEach(g => { const q = line(g); if (h && q.sign) signs[h].push({ k: k - 0.5, key: q.key, alt: ALT[q.sign] }); }); continue; }
      if (m[0][0] === '|') { if (k % bar) wrong.push(v + ' a bar line off its beat, at ' + k / 3); continue; }
      if (!m[3]) continue;
      if (h && /\//.test(m[4])) wrong.push(v + ' a note in halves');
      const len = /\//.test(m[4]) ? parseInt(m[4], 10) / 2 : +(m[4] || 1), w = left ? len * 2 : len * 3;
      if (!left && k % 3) wrong.push(v + ' off a sixteenth outside a three');
      if (/^[zx]$/.test(m[3])) { last = null; if (left && m[3] === 'x') wrong.push(v + ' a rest nobody sees in a three (abcjs cannot draw it)'); }
      else if (h) {
        const ns = (m[3][0] === '[' ? m[3].slice(1, -1).match(/[_^=]*[A-Ga-g][,']*/g) : [m[3]]).map(line);
        const e = { k, w, ns, tie: !!m[5], from: last && last.tie ? last : null };
        ns.forEach(q => { if (q.sign) signs[h].push({ k, key: q.key, alt: ALT[q.sign], own: true }); });
        heads[h].push(e); last = e;
      }
      k += w;
      if (left) { wide += w; left--; if (!left && [6, 12, 24].indexOf(wide) < 0) wrong.push(v + ' a three that is not whole: ' + wide); }
    }
    if (left) wrong.push(v + ' a three not finished');
    if (k !== bar * p.bars) wrong.push(v + ' ends at ' + k / 3);
  });
  const got = [];
  ['r', 'l'].forEach(h => {
    signs[h].sort((a, b) => a.k - b.k);
    heads[h].forEach(e => {
      e.ms = e.ns.map(q => {
        let alt = K.sig[q.L] || 0; const from = Math.floor(e.k / bar) * bar;
        signs[h].forEach(s => { if (s.key === q.key && s.k >= from - 0.5 && s.k < e.k) alt = s.alt; });
        if (q.sign) alt = ALT[q.sign];
        else if (!e.from && signs[h].some(s => s.key === q.key && s.k === e.k && s.alt !== alt)) wrong.push(h + ' two of one line struck together, one sign, at ' + e.k / 3);
        return 12 * (q.oct + 1) + NAT[q.L] + alt;
      });
    });
    heads[h].forEach(e => {
      if (e.from) { if (e.from.ms.join() !== e.ms.join()) wrong.push(h + ' tied to another note at ' + e.k / 3); return; }
      let w = e.w, x = e; for (;;) { const nx = heads[h].find(y => y.from === x); if (!nx) break; w += nx.w; x = nx; }
      e.ms.forEach(q => got.push([q, e.k, w, h].join(':')));
    });
  });
  const want = p.notes.map(n => [n.m, C.passK(n.s), C.passK(n.s + n.d) - C.passK(n.s), n.h].join(':'));
  return { wrong, same: got.sort().join(' ') === want.sort().join(' '), got, want, V };
}

section('1. time');
{
  check('a triplet\'s places and lengths are kept, exactly', T(() => P([[60, 0, t3], [62, t3, t3], [64, 2 * t3, t3]]).notes.map(n => [n.s === [0, 4 / 3, 8 / 3][n.m / 2 - 30], +(n.d * 3).toFixed(9)])), [[true, 4], [true, 4], [true, 4]]);
  check('however it was reached, the same place is the same number', T(() => [C.passT(1.3333), C.passT(4 - 8 / 3), C.passT(0.1 + 0.2 + 1.0333)].every(x => x === C.passT(t3))), true);
  check('no such place: the nearest sixteenth', T(() => [C.passT(1 / 3), C.passT(5 / 3), C.passT(7 / 3), C.passT(2.4)]), [0, 2, 2, 2]);
  check('whole sixteenths are as they were', T(() => P([[60, 3, 5], [62, 9, 7]]).notes.map(n => [n.s, n.d])), [[3, 5], [9, 7]]);
  check('twelve in a bar fill it, and no more', T(() => { const a = []; for (let i = 0; i < 12; i++) a.push([60 + i, i * t3, t3]); const p = P(a); return [p.bars, C.passOp(p, { k: 'mark', t: 0, mk: 'roll' }).p.bars, C.passEnd(p.notes[11])]; }), [1, 1, 16]);
  check('played: three as long as two', T(() => C.passEvents(P([[60, 0, t3], [62, t3, t3], [64, 2 * t3, t3], [65, 4, 4]]), 0, {}).map(e => +e.at.toFixed(4))), [0, 0.3333, 0.6667, 1]);
  check('a word and a roll may stand on one', T(() => { const p = P([[60, 0, t3], [64, t3, t3]], { words: [{ t: t3, w: 'la' }], marks: [{ t: t3, k: 'roll' }] }); return [p.words[0].t === p.notes[1].s, p.marks[0].t === p.notes[1].s]; }), [true, true]);
}

section('2. the music, read back');
{
  const r1 = (list, o) => abc(P(list, o)).R1;
  check('three 8ths in a beat', r1([[72, 0, t3], [71, t3, t3], [69, 2 * t3, t3], [67, 4, 12]]), '(3:2:3c2B2A2 G12 |]');
  check('three quarters over two beats', r1([[72, 0, 2 * t3], [71, 2 * t3, 2 * t3], [69, 4 * t3, 2 * t3], [67, 8, 8]]), '(3:2:3c4B4A4 G8 |]');
  check('a quarter and an 8th; a rest that begins one', r1([[72, 0, 2 * t3], [71, 2 * t3, t3], [69, 4 + t3, t3], [67, 4 + 2 * t3, t3]]), '(3:2:2c4B2 (3:2:3z2 A2G2 z8 |]');
  check('three 16ths in half a beat, straight after', r1([[72, 0, t3 / 2], [71, t3 / 2, t3 / 2], [69, t3, t3 / 2], [67, 2, 2]]), '(3:2:3cBA G2 z4 z8 |]');
  check('three against two in one hand: a voice each', T(() => { const v = abc(P([[72, 0, t3], [71, t3, t3], [69, 2 * t3, t3], [60, 0, 2], [62, 2, 2]])); return [v.R1, v.R2]; }), ['(3:2:3c2B2A2 z4 z8 |]', 'C2D2 x4 x8 |]']);
  check('in 6/8 only the 16ths are in threes', T(() => abc(P([[72, 0, t3 / 2], [71, t3 / 2, t3 / 2], [69, t3, t3 / 2], [67, 2, 4]], { meter: '6/8' })).R1), '(3:2:3cBA G4 z6 |]');
  check('...an 8th triplet there crosses from one half beat to the next, tied', T(() => abc(P([[72, 0, t3], [71, t3, t3], [69, 2 * t3, t3], [67, 4, 8]], { meter: '6/8' })).R1), '(3:2:2c2B- (3:2:2BA2 G8 |]');
  check('three quarters are never written over a bar line', T(() => abc(P([[72, 8, 2 * t3], [71, 16, 4]], { meter: '3/4', bars: 2 })).R1), 'z4 z4 (3:2:2c4 z2 | z4 B4 z4 |]');
  check('an odd sixteenth in a triplet\'s half beat goes to a voice of its own', T(() => { const v = abc(P([[72, 2, t3 / 2], [71, 3, 1]])); return [v.R1, v.R2]; }), ['z2 (3:2:2c z2 z4 z8 |]', 'x3 B x4 x8 |]']);
  check('a grace note and a roll come before the three', T(() => { const p = P([[72, 0, t3], [76, 0, t3], [71, t3, t3], [69, 2 * t3, t3]], { marks: [{ t: 0, k: 'roll' }] }); p.notes[0].g = [71]; return abc(p).R1; }), '{/B2}!arpeggio!(3:2:3[ce]2=B2A2 z4 z8 |]');
  check('where each is in the text: past the signs, and where they begin', T(() => { const A = C.passAbc(P([[72, 0, t3], [71, t3, t3], [69, 2 * t3, t3]]), 0, 'C', { slot: t3, per: 1 }); return A.segs.map(g => [A.abc.slice(g.c, g.c + 2), A.abc.slice(g.c0, g.c0 + 2), g.t === C.passT(g.t)]); }), [['c2', '(3', true], ['B2', 'B2', true], ['A2', 'A2', true]]);

  // passages made up of every kind of beat, two voices and two hands
  let seed = 11; const R = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor(seed / 65536) % n; };
  const BEATS = [[[0, 4]], [[0, 2], [2, 2]], [[0, 3], [3, 1]], [[0, 1], [1, 1], [2, 2]], [[0, t3], [t3, t3], [2 * t3, t3]], [[0, 2 * t3], [2 * t3, t3]], [[t3, t3], [2 * t3, t3]], [[0, t3], [t3, 2 * t3]], [[0, t3 / 2], [t3 / 2, t3 / 2], [t3, t3 / 2], [2, 2]], [], [[2, 2]]];
  const TWO = [[[0, 2 * t3], [2 * t3, 2 * t3], [4 * t3, 2 * t3]], [[0, 8]], [[0, 6], [6, 2]], [[2 * t3, t3 + 4]], [[0, 2 * t3], [2 * t3, 4 * t3]]];
  const stream = (bar, bars, lo, hi, h, out, have) => { for (let t = 0; t < bar * bars;) { const two = t % bar + 8 <= bar && !R(4), kind = two ? TWO[R(TWO.length)] : BEATS[R(BEATS.length)]; kind.forEach(b => { for (let j = 0; j < 1 + R(2); j++) { const m = lo + R(hi - lo), s = C.passT(t + b[0]); if (have[m + ':' + s]) continue; have[m + ':' + s] = 1; out.push({ m, s, d: b[1], h }); } }); t += two ? 8 : 4; } };
  const KEYS = ['C', 'A', 'Eb', 'F#m', 'Dm', 'B', 'Ab'], bad = []; let three = 0, slots = 0;
  for (let i = 0; i < 400; i++) {
    const meter = ['4/4', '3/4', '2/4'][R(3)], bar = C.passBar(meter), bars = 1 + R(3), notes = [], have = {};
    stream(bar, bars, 66, 80, 'r', notes, have); if (R(2)) stream(bar, bars, 62, 74, 'r', notes, have); stream(bar, bars, 40, 60, 'l', notes, have);
    if (!notes.length) continue;
    notes.forEach(n => { if (!R(25)) n.g = [n.m + 1 + R(2)]; });
    const words = notes.filter(() => !R(5)).map(n => ({ t: n.s, w: 'la' }));
    const p = C.normPass({ meter, bars, notes, words, bpm: 80 }), key = KEYS[R(KEYS.length)], o = R(3) ? { slot: [4, 2, 1, t3, t3 / 2, 0][R(6)], per: [1, 2, 4][R(3)], words: !!R(2) } : null;
    const q = T(() => readBack(p, key, o));
    if (typeof q === 'string' || q.wrong.length || !q.same) { if (bad.length < 2) bad.push(typeof q === 'string' ? q : [meter, key, q.wrong.slice(0, 3), q.got.filter(x => q.want.indexOf(x) < 0).slice(0, 4), q.want.filter(x => q.got.indexOf(x) < 0).slice(0, 4), Object.values(q.V).join(' / ').slice(0, 300)]); else bad.push(1); }
    else if (/\(3:2/.test(q.V.R1 + (q.V.R2 || '') + q.V.L1)) three++;
    if (o && o.slot) slots++;
  }
  check('400 passages: every note, its place, its length, its sign, every bar whole', bad, []);
  check('...most with threes in them, and most to be written on', [three > 300, slots > 180], [true, true]);
}

section('3. a sign is the staff\'s, for both voices');
{
  // bar 2 of the songsheet: an F natural held under, an F sharp struck later
  const two = P([[76, 0, 4], [65, 0, 8], [69, 0, 8], [74, 4, 4], [66, 12, 2], [62, 12, 2]]);
  check('an F sharp after an F natural in the other voice has its sharp', T(() => abc(two, 'A').R1), 'e4 d4 z4 [D^F]2 z2 |]');
  check('...and the bar line lets it go', T(() => abc(P([[65, 0, 8], [76, 0, 4], [66, 16, 4]], { bars: 2 }), 'A').R1), 'e4 z4 z8 | F4 z4 z8 |]');
  check('the same sign again in the bar is not given twice', T(() => abc(P([[65, 0, 4], [65, 4, 4]]), 'A').R1), '=F4 F4 z8 |]');
  check('one of a line made something else at once: both say what they are', T(() => abc(P([[65, 0, 4], [66, 0, 8]]), 'A')).R1.slice(0, 3) + T(() => abc(P([[65, 0, 4], [66, 0, 8]]), 'A')).R2.slice(0, 3), '^F8=F4');
  check('held over the bar line, its sign is given again there', T(() => abc(P([[65, 12, 8]], { bars: 2 }), 'A').R1), 'z8 z4 =F4- | =F4 z4 z8 |]');
  check('the other hand\'s staff is its own', T(() => abc(P([[65, 0, 4, 'l'], [66, 4, 4, 'r']]), 'A').R1), 'z4 F4 z8 |]');
  check('after a grace note on the line, the next has its sign', T(() => { const p = P([[69, 0, 4], [66, 4, 4]]); p.notes[0].g = [65]; return abc(p, 'A').R1; }), '{/=F2}A4 ^F4 z8 |]');
}

section('4. a pickup');
{
  const p = P([[69, 14, 1], [71, 15, 1], [72, 16, 16], [48, 16, 16, 'l']], { bars: 2, pick: 2 });
  check('its bar is only as long as it is, a rest for the hand that waits', T(() => { const v = abc(p); return [v.R1, v.L1]; }), ['AB | c16 |]', 'z2 | C,16 |]']);
  check('it is played from its first note', T(() => [+C.passEvents(p, 0, {})[0].at.toFixed(3), +C.passSecs(p).toFixed(3)]), [0, 4.5]);
  check('the bars are counted from the bar line', T(() => [C.passBarsText(p), C.passBarsText(P([[60, 0, 4]]))]), ['1 bar and a pickup', '1 bar']);
  check('a line of music has as many bars, and the pickup besides', T(() => C.passAbc(P([[69, 14, 2], [60, 16, 4]], { bars: 5, pick: 2 }), 0, 'C', { slot: 4, per: 2 }).abc.split('\n').filter(l => /\|/.test(l) && !/score/.test(l)).slice(0, 2).map(l => l.split('|').length - 1)), [3, 2]);
  check('something before it in its bar: a whole bar', T(() => [P([[69, 4, 2], [60, 16, 4]], { bars: 2, pick: 2 }).pick, P([[60, 16, 4]], { bars: 2, pick: 2, words: [{ t: 0, w: 'O' }] }).pick]), [null, null]);
  const base = P([[60, 0, 4], [62, 4, 4]], { bars: 1, words: [{ t: 4, w: 'la' }], marks: [{ t: 0, k: 'hold' }] });
  const on = T(() => C.passOp(base, { k: 'pick', n: 4 }).p);
  check('asked for: a bar put before, everything with it', T(() => [on.pick, on.bars, on.notes.map(n => n.s), on.words[0].t, on.marks[0].t]), [4, 2, [16, 20], 20, 16]);
  check('...taken off again, as it was', T(() => { const q = C.passOp(on, { k: 'pick', n: 0 }).p; return JSON.stringify(q) === JSON.stringify(base); }), true);
  check('never shorter than the notes in it; written in, it stays a bar', T(() => { const a = C.passOp(on, { k: 'add', m: 67, s: 12, d: 4, h: 'r' }).p; const b = C.passOp(a, { k: 'pick', n: 2 }).p, c = C.passOp(a, { k: 'pick', n: 0 }).p; return [b.pick, c.pick, c.bars, c.notes[0].s]; }), [4, null, 2, 12]);
  check('another time: it keeps to its bar line', T(() => { const a = C.passOp(on, { k: 'add', m: 67, s: 12, d: 4, h: 'r' }).p, q = C.passOp(a, { k: 'meter', meter: '3/4' }).p; return [q.meter, q.pick, q.notes.map(n => n.s)]; }), ['3/4', 4, [8, 12, 16]]);
  check('filled in from the chords: from the first beat', T(() => C.passOp(on, { k: 'fill', notes: N([[60, 0, 4]]), words: [], bars: 2 }).p.pick || 0), 0);
  check('a bar taken off never takes the bar after it', T(() => C.passOp(on, { k: 'bars', n: 1 }).p.bars), 2);
}

section('5. the places to write on');
{
  const slots = (p, slot) => C.passAbc(p, 0, 'C', { slot, per: 1 }).slots.map(q => +q.t.toFixed(2));
  check('three to a beat', T(() => slots(P([[60, 0, 4]], { meter: '2/4' }), t3)), [0, 1.33, 2.67, 4, 5.33, 6.67]);
  check('each at its place in the text', T(() => { const A = C.passAbc(P([[60, 0, 4]], { meter: '2/4' }), 0, 'C', { slot: t3, per: 1 }); return A.slots.map(q => A.abc.slice(q.c, q.c + 1)).join(''); }), '(zz(zz');
  check('from the pickup on', T(() => slots(P([[69, 6, 2]], { meter: '2/4', bars: 2, pick: 2 }), 2)), [6, 8, 10, 12, 14]);
  check('each bar\'s places are its own, though the beats do not divide it', T(() => C.passAbc(P([[60, 0, 4]], { meter: '9/8', bars: 2 }), 0, 'C', { slot: 4, per: 1 }).slots.map(q => q.t)), [0, 4, 8, 12, 16, 18, 22, 26, 30, 34]);
  check('a word on a triplet among sixteenths: the bars still whole', T(() => readBack(P([[60, 0, t3], [62, t3, t3], [64, 2 * t3, t3]], { words: [{ t: t3, w: 'la' }] }), 'C', { slot: 1, per: 1, words: true }).wrong), []);
  check('counted 1 la li', T(() => [0, t3, 2 * t3, 4, 2].map(t => C.passCount('4/4', C.passT(t))).join(' ')), '1 la li 2 &');
  check('the finest place in it, so the lines have room', T(() => [C.passGrain(P([[60, 0, t3]])), C.passGrain(P([[60, 0, t3 / 2]])), C.passGrain(P([[60, 0, 2]]))].map(x => +x.toFixed(3))), [1.333, 0.667, 2]);
}

section('6. changes');
{
  const op = (p, o) => { const r = C.passOp(p, o); return r.p.notes.map(n => [n.m, C.passK(n.s), C.passK(n.d)].join(':')).join(' ') + (r.sel > -1 ? ' *' + r.p.notes[r.sel].m : ''); };
  const p = P([[60, 0, 2], [62, 2, 2], [67, 8, 4]]);
  check('written at a triplet\'s place', T(() => op(p, { k: 'add', m: 64, s: 4 + t3, d: t3, h: 'r' })), '60:0:6 62:6:6 64:16:4 67:24:12 *64');
  check('an 8th made one of a triplet goes to the nearest place of it', T(() => [op(p, { k: 'len', i: 0, d: t3, snap: true }), op(p, { k: 'len', i: 1, d: t3, snap: true })]), ['60:0:4 62:6:6 67:24:12 *60', '60:0:6 62:4:4 67:24:12 *62']);
  check('...and straight again, to an 8th\'s', T(() => op(P([[62, 2 * t3, t3]]), { k: 'len', i: 0, d: 2, snap: true })), '62:6:6 *62');
  check('...never onto the same note', T(() => op(P([[62, t3, t3], [62, 2, 2]]), { k: 'len', i: 1, d: t3, snap: true })), '62:4:4 62:6:4 *62');
  check('another length leaves it where it is', T(() => op(p, { k: 'len', i: 1, d: 4 })), '60:0:6 62:6:12 67:24:12 *62');
  check('moved from one place to the next', T(() => op(P([[62, t3, t3]]), { k: 'move', i: 0, ds: t3 })), '62:8:4 *62');
  check('as short as a 16th of three, no shorter', T(() => op(p, { k: 'len', i: 0, d: 0.1 })), '60:0:2 62:6:6 67:24:12 *60');
}

section('7. the buttons');
{
  const FNS = ['_ccPsLen', '_ccPsTri', '_ccPsStep', '_ccPsLenName', '_ccPsDo', '_ccPsUndo', '_ccPsAct', '_ccPsKey', '_ccPrSnap', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccPsShown', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName', '_ccPsInput'];
  const E = { Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, RegExp, console, C, toasts: [], painted: 0 };
  vm.createContext(E);
  vm.runInContext(`var window = { lhcChords: C }, _ccIns = null, document = { querySelector: function() { return null; } };
    var _ccS = { view: 'pedit', draft: {}, pd: null };
    function _ccL() { return C; } function _ccPsRedraw() { painted++; } function _ccSongOf() { return {}; } function _ccSteps() { return 0; } function _ccStop() {} function showToast(m) { toasts.push(m); }
    function _ccPsFillNow() { return null; } function _ccPsFilled() { return null; } function _ccStWordOf() { return ''; } var _ccNow = '';
    ` + FNS.map(fnOrStub).join('\n'), E);
  const R = (code) => { try { return vm.runInContext(code, E); } catch (e) { return 'threw: ' + e.message; } };
  const act = (a, at) => R(`_ccPsAct('${a}', { getAttribute: function(k) { return (${JSON.stringify(at || {})})[k] || null; } })`);
  const open = (list, o) => { E.START = P(list, o); R(`_ccS.pd = { p: START, sel: -1, cur: 0, len: 2, dot: false, tri: false, grid: 2, hist: [], fut: [], on: 'staff', pick: false, fills: {} }; toasts.length = 0;`); };
  const st = () => R('[_ccS.pd.tri, +_ccS.pd.grid.toFixed(3), _ccS.pd.len, +_ccPsLen(_ccS.pd).toFixed(3)].join(" ")');
  open([[60, 0, 4]]);
  act('ps-tri'); check('Triplet: the length, and the places to put it', st(), 'true 1.333 2 1.333');
  act('ps-len', { 'data-v': '4' }); const q4 = st(); act('ps-len', { 'data-v': '1' });
  check('a quarter of three stands on the same places; a 16th on finer ones', [q4, st()], ['true 1.333 4 2.667', 'true 0.667 1 0.667']);
  act('ps-len', { 'data-v': '8' }); check('a half is no triplet: straight, on the beats as they were', st(), 'false 2 8 8');
  act('ps-grid', { 'data-v': 'tri' }); check('chosen as the beats, the length goes with it', st(), 'true 1.333 2 1.333');
  act('ps-dot'); check('dotted is not a triplet', st() + ' ' + R('_ccS.pd.dot'), 'false 2 2 3 true');
  act('ps-tri'); act('ps-grid', { 'data-v': '1' }); check('other beats: straight', [st(), R('_ccS.pd.dot')], ['false 1 2 2', false]);
  open([[60, 0, 2], [62, 2, 2]]); R('_ccS.pd.sel = 1; _ccS.pd.pick = true;'); act('ps-tri');
  const one = R('var x = _ccS.pd.p.notes[_ccS.pd.sel]; [x.m, C.passK(x.s), C.passK(x.d)].join(":")');
  check('a note pressed is made one of a triplet, the places for the rest there', [one, st()], ['62:4:4', 'true 1.333 2 1.333']);
  R('_ccPsUndo(true)'); check('...one step to undo', R('_ccS.pd.p.notes.map(function(n) { return n.s + ":" + n.d; }).join(" ")'), '0:2 2:2');
  open([[62, t3, t3], [64, 8, 4]]); R('_ccS.pd.sel = 0; _ccS.pd.cur = 0;');
  act('ps-mv', { 'data-ds': '1' }); const mv = R('C.passK(_ccS.pd.p.notes[_ccS.pd.sel].s)'); R('_ccS.pd.sel = 1;'); act('ps-mv', { 'data-ds': '1' });
  check('Later: a triplet\'s note by its own places, whatever the beats; any other by the beats', [mv, R('_ccS.pd.p.notes[_ccS.pd.sel].s')], [8, 10]);
  check('its name', ['Triplet 8th', 'Triplet quarter', 'Triplet 16th', 'Dotted 8th'], [t3, 2 * t3, t3 / 2, 3].map(d => R('_ccPsLenName(' + d + ')')));
  open([[60, 0, 2]], { meter: '6/8' }); act('ps-tri');
  check('in 6/8 there is none to choose', [st(), R('_ccPsTriBtn(_ccS.pd, false)'), /ps-tri/.test((open([[60, 0, 2]]), R('_ccPsTriBtn(_ccS.pd, true)')))], ['false 2 2 2', '', true]);
  check('on the note grid a press falls on its place', T(() => [0.1, 1.4, 2.6, 2.7, 5.3].map(x => +R(`_ccPrSnap(${x}, { grid: 4 / 3 })`).toFixed(3))), [0, 1.333, 1.333, 2.667, 4]);
  check('...and straight ones where they did', [2.9, 3.1, 7.99].map(x => R(`_ccPrSnap(${x}, { grid: 2 })`)), [2, 2, 6]);
  open([[60, 0, 4]]);
  check('the pickups there are', T(() => R('_ccPsPicks(_ccS.pd.p)').slice(0, 5).map(x => x.join(' '))), ['0 On beat 1', '2 Pickup: \u00bd beat', '4 Pickup: 1 beat', '6 Pickup: 1\u00bd beats', '8 Pickup: 2 beats']);
  R(`_ccPsInput('ps-pick', { value: '4' }, { type: 'change' })`);
  check('one chosen: the line stands at its beginning', [R('_ccS.pd.p.pick'), R('_ccS.pd.cur'), R('_ccPsBarAt(_ccS.pd)')], [4, 12, 'in the pickup']);
  R('_ccS.pd.cur = 16;'); check('...bar 1 after its line', R('_ccPsBarAt(_ccS.pd)'), 'at bar 1');
  R(`_ccS.pd.p = C.passOp(_ccS.pd.p, { k: 'add', m: 67, s: 12, d: 4, h: 'r' }).p; _ccPsInput('ps-pick', { value: '2' }, { type: 'change' })`);
  check('as long as the notes in it, and said so', [R('_ccS.pd.p.pick'), E.toasts.length], [4, 1]);
}

section('8. a chord\'s own bracket, and the wiring');
{
  check('D2(#4) keeps the bracket it opened; one round a chord goes', T(() => ['D2(#4)', 'D2(#4', '(D/F#)', 'E(sus4),', 'Bm7(b5)/F', '(A)', 'D6(9)|'].map(C.clean)), ['D2(#4)', 'D2(#4)', 'D/F#', 'E(sus4)', 'Bm7(b5)/F', 'A', 'D6(9)']);
  const bar = fnSrc('_ccStBarHtml') || '', edit = fnSrc('_ccPsEditHtml') || '';
  check('the button on the staff and on the grid, the beats, the pickup', [/_ccPsTriBtn\(D, B\.tri\)/.test(bar), /_ccPsTriBtn\(D, D\.tri\)/.test(edit), (edit.match(/\['tri', 'Triplets?'\]/g) || []).length, /data-cc-in="ps-pick"/.test(edit)], [true, true, 2, true]);
  check('the bars numbered from the bar line', [/q\.t \/ bar \+ \(D\.p\.pick \? 0 : 1\)/.test(fnSrc('_ccStPaint') || ''), /p\.pick \? j \|\| 'Pickup' : j \+ 1/.test(fnSrc('_ccPrHtml') || '')], [true, true]);
  check('a passage opened with a pickup has its line there', /cur: L\.passLead\(p\)/.test(fnSrc('_ccPsEdit') || ''), true);
}
console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
