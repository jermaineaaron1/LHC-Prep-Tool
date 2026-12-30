'use strict';
// Regression harness: the songsheet reader and the words' route (2026-12-26).
//
// WHY THIS EXISTS
// The operator: "Where they have a songsheet and they send it to this scanning
// function and it will write out the music notations and also the lyrics".
//
// A note read wrongly is played wrongly by whoever trusts the page, and
// nothing about it looks wrong. The reader also runs in a worker, where a
// mistake shows only on somebody's phone: a name used twice in it broke every
// scan there while every test of it in Node was green.
//
// So this checks, by running the shipped code:
//   1. the reader over a page of music drawn here -- an invented tune, two
//      hands, sharps, beams, words, chord names -- note for note;
//   2. the same through its desk, as a worker runs it, a blank page and words
//      that come later included;
//   3. how what was read is laid out in the song's own sections;
//   4. grace notes, swells, repeats with their endings and the way back by
//      D.C. and D.S. (2026-12-27), over a second page drawn here;
//   5. the words of a picture, whose places are given badly: found by their
//      ink, and no line's picture cut through what is written (2026-12-27);
//   6. what the words' route makes of an answer.
// How well it reads real sheets is measured apart, against two songs written
// out by hand; those are somebody's, and are not in this repository.
//
// USAGE
//   node tools/songsheet-read-harness.js [--reader=path] [--words=path] [--bail]
// --bail stops at the first check that fails: all that the mutations ask of it.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const READER = (args.find(a => a.startsWith('--reader=')) || '').slice(9) || path.join(__dirname, '..', 'public', 'songsheet-reader.js');
const WORDS = (args.find(a => a.startsWith('--words=')) || '').slice(8) || path.join(__dirname, '..', 'app', 'api', '_lib', 'sheetWords.ts');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); if (process.argv.includes('--bail')) process.exit(1); }
}
function section(t) { console.log('\n' + t); }
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }

// ---- a page of music, drawn here ----
// Lines, heads, stems and beams by hand; the signs by the reader's own
// outlines (abcjs's). The tune is nobody's.
const RSRC = fs.readFileSync(READER, 'utf8');
function readerIn(scope) {
  // as a script runs: its own names, and what is there to be seen
  const mod = { exports: {} };
  new Function('module', 'self', 'WorkerGlobalScope', RSRC).call(scope, mod, scope, scope && scope.__wgs);
  return mod.exports;
}
const R = readerIn({});
const S = 20, W = 1500;
function page(H) {
  const g = new Uint8Array(W * H).fill(255), k = S / 16;
  const dot = (x, y, v) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const c = 255 - Math.round(Math.min(1, v) * 255), i = y * W + x; if (c < g[i]) g[i] = c; };
  const box = (x0, y0, x1, y1) => { for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) dot(x, y, 1); };
  const glyph = (n, x, y) => { const r = R.raster(n, k); for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (r.a[j * r.w + i] > 0.05) dot(x + r.ox + i, y + r.oy + j, r.a[j * r.w + i]); };
  const row = (st, p) => st + 4 * S - p * S / 2;
  const head = (x, y, hollow) => {
    const a = 0.66 * S, b = 0.44 * S, q = 0.36, c = Math.cos(q), s = Math.sin(q);
    for (let j = -S; j <= S; j++) for (let i = -1.2 * S; i <= 1.2 * S; i++) {
      const u = i * c - j * s, v = i * s + j * c; if (u * u / a / a + v * v / b / b > 1) continue;
      if (hollow && u * u / (0.84 * a) / (0.84 * a) + v * v / (0.5 * b) / (0.5 * b) < 1) continue;
      dot(x + i, y + j, 1);
    }
  };
  return { g, H, dot, box, glyph, row, head };
}
// voices: a staff's notes { x, p: [steps from the bottom line], d (sixteenths),
// acc, beam: to the next } ...
function staff(P, st, clef, key, notes, x0, x1, time) {
  for (let l = 0; l < 5; l++) P.box(x0, st + l * S - 1, x1, st + l * S + 1);
  P.glyph(clef, x0 + 40, P.row(st, 0));
  const off = clef === 'F' ? -2 : 0; let x = x0 + 88;
  [8, 5].slice(0, key).forEach((p) => { P.glyph('sharp', x, P.row(st, p + off)); x += 20; });
  // 'tight': the signature set hard against the clef, as a worn hymnal has
  // it, where the clef's own matched width can overshoot onto it.
  if (time) { const tx = time === 'tight' ? x0 + 70 : x + 26; P.glyph('d4', tx, P.row(st, 0)); P.glyph('d4', tx, P.row(st, 0) + 2 * S); }
  notes.forEach((n, i) => {
    const up = n.up != null ? n.up : (n.p[0] + n.p[n.p.length - 1]) / 2 < 4, ys = n.p.map((p) => P.row(st, p));
    ys.forEach((y, j) => {
      P.head(n.x, y, n.d >= 8);
      for (let q = -2; q >= n.p[j]; q -= 2) P.box(n.x - 1.05 * S, P.row(st, q) - 1, n.x + 1.05 * S, P.row(st, q) + 1);
      for (let q = 10; q <= n.p[j]; q += 2) P.box(n.x - 1.05 * S, P.row(st, q) - 1, n.x + 1.05 * S, P.row(st, q) + 1);
    });
    if (n.acc) P.glyph(n.acc, n.x - 1.5 * S, ys[ys.length - 1]);
    if (n.d >= 16) return;
    const lo = Math.max.apply(null, ys), hi = Math.min.apply(null, ys), sx = n.x + (up ? 0.6 : -0.6) * S, tip = up ? hi - 3.4 * S : lo + 3.4 * S;
    n.sx = sx; n.tip = tip;
    const mate = notes[i - 1];
    const end = mate && mate.beam ? mate.tip : tip; n.tip = end;
    P.box(sx - 1.2, Math.min(up ? lo : hi, end), sx + 1.2, Math.max(up ? lo : hi, end));
    if (mate && mate.beam) P.box(mate.sx - 1, up ? end : end - 0.5 * S, sx + 1, up ? end + 0.5 * S : end);
    if (n.d === 2 && !n.beam && !(mate && mate.beam)) P.glyph(up ? 'u1' : 'v1', sx, end);
  });
}
const N = (x, p, d, more) => Object.assign({ x, p: [].concat(p), d }, more);
function sheet(blot) {
  const P = page(1240), x0 = 90, x1 = 1410;
  // line one: two bars. In D: steps from the bottom line, E4 is 0
  const a = 130, b = a + 260;
  staff(P, a, 'G', 2, [N(330, [-1], 4), N(450, [0], 4), N(570, [1, 3], 8), N(850, [4], 2, { beam: true, up: false }), N(935, [5], 2, { up: false }), N(1050, [6], 4), N(1190, [4], 8, { acc: 'sharp' })], x0, x1, true);
  staff(P, b, 'F', 2, [N(330, [0, 4], 8, { up: true }), N(570, [-1, 3], 8), N(850, [2], 8), N(1190, [1], 8)], x0, x1, true);
  // line two: two bars, the last a whole one held on from the one before
  const c = 810, d = c + 260;
  staff(P, c, 'G', 2, [N(290, [3], 4), N(380, [2], 4), N(470, [1], 4), N(560, [0], 4), N(740, [-1, 1], 8), N(1090, [-1], 8)], x0, x1);
  staff(P, d, 'F', 2, [N(290, [3], 8), N(470, [1], 8), N(740, [5], 4), N(910, [4], 4), N(1090, [2], 8)], x0, x1);
  [[a, b, 770], [c, d, 650]].forEach((q) => {
    P.box(x0, q[0], x0 + 3, q[1] + 4 * S); P.box(q[2] - 1.5, q[0], q[2] + 1.5, q[1] + 4 * S); P.box(x1 - 3, q[0], x1, q[1] + 4 * S);
  });
  // a letter that looks a little like a whole note, in the last bar
  if (blot) { const y = P.row(c, 5); for (let j = -10; j <= 10; j++) for (let i = -17; i <= 17; i++) if (i * i / 256 + j * j / 81 <= 1 && i * i / 16 + j * j / 36 > 1) P.dot(1270 + i, y + j, 1); }
  const text = [], say = (s, x, y, h, it) => text.push({ s, x: x - s.length * 0.22 * h, y, w: s.length * 0.44 * h, h, it: !!it });
  [['Bright', 330], ['is', 450], ['the', 570], ['mor-', 850], ['ning', 935], ['ov-', 1050], ['er', 1190]].forEach((w) => say(w[0], w[1], a + 4 * S + 70, 30));
  [['Come', 290], ['and', 380], ['walk', 470], ['with', 560], ['me', 740], ['home', 1090]].forEach((w) => say(w[0], w[1], c + 4 * S + 70, 30));
  [['D', 330, a], ['F#m7', 850, a], ['A/C#', 290, c], ['G', 740, c]].forEach((w) => say(w[0], w[1], w[2] - 50, 34));
  say('rall.', 1090, c - 96, 28, true);
  return { g: P.g, h: P.H, text };
}
const SHEET = sheet();
const flat = (p) => p.notes.map((n) => [n.m, n.s, n.d, n.h].join(':')).sort((q, z) => +q.split(':')[1] - z.split(':')[1] || +q.split(':')[0] - z.split(':')[0]);

section('1. a page of music is read');
const pg = R.page(SHEET.g.slice(), W, SHEET.h);
check('two lines of music, two staves each', pg.systems.map((y) => y.staves.length), [2, 2]);
check('the two staves are one player\u2019s', pg.systems.every((y) => y.staves[0].paired && y.staves[1].paired));
check('two bars a line', pg.systems.map((y) => y.bars.length), [2, 2]);
check('a treble and a bass clef', pg.systems[0].staves.map((s) => s.clef.t).join(''), 'GF');
check('two sharps', pg.systems.map((y) => y.staves.map((s) => s.signs.n).join()).join(' '), '2,2 2,2');
pg.text = SHEET.text;
const D = R.score([pg]); R.text(D, [pg]);
const bar = (i) => D.bars[i].notes.map(n => n.st + ':' + n.m + '@' + n.at / 6 + '+' + n.d / 6).join(' ');
check('bar 1: crotchets, a third, the left hand\u2019s two chords', bar(0), '0:62@0+4 0:64@4+4 0:66@8+8 0:69@8+8 1:43@0+8 1:50@0+8 1:42@8+8 1:49@8+8');
check('bar 2: two quavers beamed, and a sharp that is not the key\u2019s', bar(1), '0:71@0+2 0:73@2+2 0:74@4+4 0:72@8+8 1:47@0+8 1:45@8+8');
check('bar 3', bar(2), '0:69@0+4 0:67@4+4 0:66@8+4 0:64@12+4 1:49@0+8 1:45@8+8');
check('bar 4: a third on a short line under the staff', bar(3), '0:62@0+8 0:66@0+8 0:62@8+8 1:52@0+4 1:50@4+4 1:47@8+8');
check('4/4 worked out from it all', D.bars.map(b => b.meter).join(), '4/4,4/4,4/4,4/4');
check('every word on its note', D.sys.map(y => y.rows.map(r => r.words.map(w => w.w + '@' + w.t / 6).join(' ')).join('|')), ['Bright@0 is@4 the@8 mor-@0 ning@2 ov-@4 er@8', 'Come@0 and@4 walk@8 with@12 me@0 home@8']);
check('the chord names over it', D.sys.map(y => y.names.map(n => n.w + '@' + n.t / 6).join(' ')), ['D@0 F#m7@0', 'A/C#@0 G@0']);
check('and how it is played', D.sys.map(y => y.played.map(n => n.w + '@' + n.t / 6).join(' ')), ['', 'rall.@8']);

{
  const B = sheet(true), last = (words) => { const g = R.page(B.g.slice(), W, B.h, words), d = R.score([g]); return d.bars[3].notes.filter(n => n.st === 0).map(n => n.m).join(' '); };
  const at = [{ s: 'fine', x: 1245, y: 840, w: 60, h: 60 }];
  check('a blot that looks a little like a note is one, for all it knows', last(null) !== '62 66 62');
  check('unless the file says that letters stand there', last(at), '62 66 62');
  check('a plain note under a word is a note all the same', last(at.concat([{ s: 'me', x: 1070, y: 920, w: 60, h: 60 }])), '62 66 62');
}

section('2. at its desk, as a worker runs it');
{
  function WGS() {}
  const out = {}, scope = new WGS(); scope.__wgs = WGS; scope.postMessage = (m, t) => { out[m.id] = m; out.moved = (t || []).length; };
  readerIn(scope);
  check('it is listening', typeof scope.onmessage, 'function');
  const ask = (q) => { scope.onmessage({ data: q }); const a = out[q.id]; return a && (a.err || a.ok); };
  check('and says so', ask({ id: 1, act: 'hello' }), {});
  const blank = ask({ id: 2, act: 'page', gray: new Uint8Array(400 * 400).fill(255).buffer, w: 400, h: 400 });
  check('a page with no music on it is no lines, and no trouble', [blank.lines, blank.crops], [0, []]);
  const a = ask({ id: 3, act: 'page', gray: SHEET.g.slice().buffer, w: W, h: SHEET.h, text: null });
  check('a page of it, read: a picture a line, handed over and not copied', [a.lines, a.words, a.crops.length, out.moved, a.crops.every(c => c.g.length === c.w * c.h)], [2, false, 2, 2, true]);
  const O = { part: 'piano', key: 'D', secs: [], words: '' };
  const one = ask({ id: 4, act: 'write', o: O });
  check('written out with no words yet', [one.parts.length, one.parts[0].name, one.parts[0].notes.length, one.parts[0].words.length], [1, 'Whole sheet', 26, 0]);
  // the words of a photograph come later, their places only roughly right:
  // squeezed to three quarters of the way across
  const c0 = a.crops[0].w, c1 = a.crops[1].w;
  const rows = [['Bright', 330], ['is', 450], ['the', 570], ['mor-', 850], ['ning', 935], ['ov-', 1050], ['er', 1190]].map(w => ({ w: w[0], x: Math.round((w[1] - 60) / 1380 * 1000 * 0.78) }));
  const rows2 = [['Come', 290], ['and', 380], ['walk', 470], ['with', 560], ['me', 740], ['home', 1090]].map(w => ({ w: w[0], x: Math.round((w[1] - 60) / 1380 * 1000 * 0.78) }));
  ask({ id: 5, act: 'words', page: 1, rows: [[{ kind: 'lyrics', y: 520, pieces: rows }], [{ kind: 'lyrics', y: 520, pieces: rows2 }]] });
  const two = ask({ id: 6, act: 'write', o: O });
  check('words that come afterwards go under it, stretched onto the notes', two.parts[0].words.map(w => w.w + '@' + w.t).join(' '), 'Bright@0 is@4 the@8 mor-@16 ning@18 ov-@20 er@24 Come@32 and@36 walk@40 with@44 me@48 home@56');
  check('a step it does not know is said, not lost', /not a step/.test(ask({ id: 7, act: 'sing' })));
}

section('3. laid out in the song\u2019s own sections');
{
  const secs = [{ at: 'verse 1#1', name: 'Verse 1', text: 'Bright is the morning over' }, { at: 'chorus#1', name: 'Chorus', text: 'Come and walk with me home' }, { at: 'verse 2#1', name: 'Verse 2', text: 'Nothing like it anywhere at all' }, { at: 'chorus#2', name: 'Chorus (2)', text: 'Come and walk with me, home' }];
  const r = R.parts(D, { part: 'piano', key: 'D', secs, words: 'Bright is the morning over' });
  check('each by its words; one the sheet does not have is left out; one sung again is written again', r.parts.map(p => [p.name, p.at, p.from, p.to, p.bars].join('|')), ['Verse 1|verse 1#1|1|2|2', 'Chorus|chorus#1|3|4|2', 'Chorus (2)|chorus#2|3|4|2']);
  check('each from its own first bar', r.parts.map(p => p.words[0].w + '@' + p.words[0].t + ' ' + p.over.map(k => k.w + '@' + k.t).join(' ')), ['Bright@0 D@0 F#m7@16', 'Come@0 A/C#@0 G@16', 'Come@0 A/C#@0 G@16']);
  check('both hands, right and left', flat(r.parts[1]).slice(0, 3), ['49:0:8:l', '69:0:4:r', '67:4:4:r']);
  check('a sign that is not the key\u2019s goes with its note', r.parts[0].notes.filter(n => n.r).map(n => [n.m, n.r]), [[72, 1]]);
  check('how it is played, over the staff', r.parts[1].dyn, [{ t: 24, w: 'rall.', u: 1 }]);
  check('in the song\u2019s key it needs none of its own', [r.key, r.step, r.parts[0].key || ''], ['D', 0, '']);
  const up = R.parts(D, { part: 'piano', key: 'C', secs, words: '' });
  check('a sheet in another key than the song: how far, so it is shown in the one sung', [up.step, up.parts[0].step], [2, 2]);
  check('the tune alone when that is what is wanted', R.parts(D, { part: 'tune', key: 'D', secs }).parts[0].notes.every(n => n.h === 'r'));
  check('the lines of the sheet each came from', r.parts.map(p => p.lines.map(l => ({ t: l.t, l: l.l }))), [[{ t: 0, l: 0 }], [{ t: 0, l: 1 }], [{ t: 0, l: 1 }]]);
  check('and where on it their bars are', r.parts.every(p => p.lines[0].x.length === p.bars + 1 && p.lines[0].x.every((v, i, a) => !i || v > a[i - 1])));
  check('and the sheet line by line, its bars where they are on it', r.lines.map(l => [l.from, l.to, l.bars.length, l.bars.every(b => b.b > b.a)]), [[1, 2, 2, true], [3, 4, 2, true]]);
  check('nothing in it was hard to read', [r.doubts, r.parts.map(p => p.chk.length)], [0, [0, 0, 0]]);
  // a bar that does not add up
  const D2 = R.score([pg]); D2.bars[1].staves[0].r.c = 3;
  check('one that was is marked, in its part and on its line', [R.parts(D2, { part: 'piano', key: 'D', secs: [] }).parts[0].chk, R.parts(D2, { part: 'piano', key: 'D', secs: [] }).lines[0].bars.map(b => b.bad)], [[{ t: 16 }], [false, true]]);
  check('no key said by the song: the sheet\u2019s own is kept', R.parts(D, { part: 'piano', key: '', secs: [] }).parts[0].key, 'D');
  check('keys by name', ['Eb', 'F#m', 'G# / Ab', 'C', ''].map(k => { const q = R.signsOf(k); return q ? q.n + (q.minor ? 'm' : '') : null; }), ['-3', '3m', '-4', '0', null]);
}
// A hymn: the first words are sung before the first bar line
{
  const D3 = R.score([pg]), first = D3.bars[0]; first.off = 48; first.len = 48; first.no = 0; first.notes = first.notes.filter(n => n.t >= 48).map(n => { n.t -= 48; return n; });
  D3.sys[0].rows = [{ no: '1', words: [{ w: 'O', B: first, t: 0 }, { w: 'morn-', B: D3.bars[1], t: 0 }, { w: 'ing', B: D3.bars[1], t: 24 }, { w: 'glow', B: D3.bars[1], t: 48 }] }, { no: '2', words: [{ w: 'And', B: first, t: 0 }, { w: 'eve-', B: D3.bars[1], t: 0 }, { w: 'ning', B: D3.bars[1], t: 24 }, { w: 'too', B: D3.bars[1], t: 48 }] }];
  D3.sys[0].names = []; D3.sys[0].played = []; D3.sys[1].rows = []; D3.sys[1].names = []; D3.sys[1].played = [];
  const r = R.parts(D3, { part: 'piano', key: 'D', secs: [{ at: 'verse 1#1', name: 'Verse 1', text: 'O morning glow' }, { at: 'verse 2#1', name: 'Verse 2', text: 'And evening too' }], words: '' });
  check('two verses to one tune are two parts, each with its words', r.parts.map(p => [p.name, p.words.map(w => w.w).join(' ')]), [['Verse 1', 'O morn- ing glow'], ['Verse 2', 'And eve- ning too']]);
  check('the note before the first bar line is theirs, and no intro', r.parts.map(p => [p.from, p.pick]), [[0, 8], [0, 8]]);
}

// a line, straight, as thick as a printed one
const line = (P, xa, ya, xb, yb, w) => { const n = Math.ceil(Math.hypot(xb - xa, yb - ya)), h = (w || 2) / 2; for (let i = 0; i <= n; i++) { const x = xa + (xb - xa) * i / n, y = ya + (yb - ya) * i / n; for (let j = -Math.ceil(h); j <= Math.ceil(h); j++) P.dot(x, y + j, Math.max(0, Math.min(1, h + .5 - Math.abs(Math.round(y) + j - y)))); } };
const upright = (P, x, ya, yb, w) => P.box(x - (w || 2) / 2, Math.min(ya, yb), x + (w || 2) / 2, Math.max(ya, yb));
const blob = (P, x, y, a, b, q) => { const c = Math.cos(q || 0), s = Math.sin(q || 0); for (let j = -S; j <= S; j++) for (let i = -S; i <= S; i++) { const u = i * c - j * s, v = i * s + j * c; if (u * u / a / a + v * v / b / b <= 1) P.dot(x + i, y + j, 1); } };
// a grace note: a small head, its stem up from the right, a flag, a stroke
const grace = (P, st, x, p, flag) => { const y = P.row(st, p), sx = x + .34 * S; blob(P, x, y, .41 * S, .28 * S, .36); upright(P, sx, y - 2.2 * S, y); if (flag) { line(P, sx, y - 2.2 * S, sx + .5 * S, y - 1.4 * S, 3); line(P, x - .3 * S, y - .9 * S, sx + .5 * S, y - 1.7 * S); } };
const repeat = (P, x, tops, way) => tops.forEach((st) => { const y0 = tops[0], y1 = tops[1] + 4 * S; P.box(way < 0 ? x - 9 : x, y0, way < 0 ? x : x + 9, y1); upright(P, x + (way < 0 ? -17 : 17), y0, y1); [3, 5].forEach((p) => blob(P, x + (way < 0 ? -30 : 30), P.row(st, p), 4, 4)); });
const ending = (P, xa, xb, y, shut) => { line(P, xa, y, xb, y); upright(P, xa, y, y + 1.6 * S); if (shut) upright(P, xb, y, y + 1.6 * S); };
function sheet2(o) {
  const P = page(1240), x0 = 90, x1 = 1410, a = 170, b = a + 270, c = 830, d = c + 270, text = [];
  const q = (xs, ps) => xs.map((x, i) => N(x, [ps[i]], 4)), h = (xs, ps) => xs.map((x, i) => N(x, [ps[i]], 8, { up: false }));
  staff(P, a, 'G', 2, (o.up ? [N(440, [1], 2)] : q([320, 375, 430, 485], [1, 2, 3, 4])).concat(q([620, 710, 800, 890], [5, 4, 3, 2]), q([1040, 1130, 1220, 1310], [3, 1, 2, 0])), x0, x1, true);
  staff(P, b, 'F', 2, (o.up ? [N(440, [5], 2)] : h([320, 430], [5, 6])).concat(h([620, 800], [7, 6]), h([1040, 1220], [5, 4])), x0, x1, true);
  staff(P, c, 'G', 2, q([290, 360, 430, 500], [2, 3, 4, 5]).concat(q([640, 740, 840, 930], [6, 5, 4, 3]), h([1090, 1250], [4, 5])), x0, x1);
  staff(P, d, 'F', 2, h([290, 430], [5, 4]).concat(h([640, 840], [6, 7]), h([1090, 1250], [5, 6])), x0, x1);
  [[a, b, [980]], [c, d, [560, 1000]]].forEach((L) => { P.box(x0, L[0], x0 + 3, L[1] + 4 * S); L[2].forEach((x) => P.box(x - 1.5, L[0], x + 1.5, L[1] + 4 * S)); });
  P.box(x1 - 3, c, x1, d + 4 * S);
  const say = (s, x, y, hh, it) => text.push({ s, x: x - s.length * 0.22 * hh, y, w: s.length * 0.44 * hh, h: hh, it: !!it });
  if (o.repeat) { repeat(P, 540, [a, b], 1); repeat(P, x1, [a, b], -1); ending(P, 985, 1405, a - 70, true); say('1.', 1003, a - 52, 24); if (!o.lone) { ending(P, x0 + 100, 552, c - 70, true); say('2.', 208, c - 52, 24); } }
  else { P.box(538.5, a, 541.5, b + 4 * S); P.box(x1 - 3, a, x1, b + 4 * S); }
  if (o.grace) { grace(P, c, 705, 6, true); grace(P, c, 785, 6); grace(P, c, 808, 5); }
  if (o.swell) { line(P, 640, c + 175, 930, c + 162); line(P, 640, c + 175, 930, c + 188); line(P, 1090, c + 162, 1330, c + 175); line(P, 1090, c + 188, 1330, c + 175); }
  (o.words || []).forEach((w) => say(w[0], w[1], (w[2] ? c : a) + 4 * S + 60 + (w[3] || 0) * 34, 28));
  (o.said || []).forEach((w) => say(w[0], w[1], w[2] - 60, 26, true));
  if (o.draw) o.draw(P, { a, b, c, d });
  return { g: P.g, h: P.H, text };
}
// (one picture is read once, whatever words are put under it: as the desk does)
const READ = {};
const scored = (o) => { const Q = sheet2(o), k = [o.repeat, o.grace, o.swell, o.lone, o.up, o.draw].join(), g = READ[k] = READ[k] || R.page(Q.g.slice(), W, Q.h, null); g.text = Q.text; const D = R.score([g]); R.text(D, [g]); D.pg = [g]; return D; };

section('4. grace notes, swells, and what is played again');
{
  const rh = (p) => p.notes.filter(n => n.h === 'r').map(n => n.m).join(' '), O = { part: 'piano', key: 'D', secs: [] }, signs = (p) => (p.rep || []).map(x => x.k + x.t / 16 + (x.e ? '-' + x.e / 16 + ' ' + x.w : '')).join(', ');
  let D = scored({ repeat: true, grace: true, swell: true }), r = R.parts(D, O, D.pg), p = r.parts[0];
  check('its grace notes go with the note they lead to, and are no notes of the bar', p.notes.filter(n => n.g).map(n => [n.m, n.s, n.g.join()]), [[73, 68, '74'], [71, 72, '74,73']]);
  check('the bar they are in still adds up', p.notes.filter(n => n.h === 'r' && n.s >= 64 && n.s < 80).map(n => n.s + '+' + n.d).join(' '), '64+4 68+4 72+4 76+4');
  check('growing, and dying away: from when to when', p.dyn, [{ t: 64, w: '<', e: 76 }, { t: 80, w: '>', e: 92 }]);
  check('a repeat nobody sings other words to is kept as it is signed, with its two endings', [signs(p), p.bars, r.reps], ['from1, back3, end2-3 1., end3-4 2.', 6, 1]);
  check('nothing about it was hard to read', r.doubts, 0);
  check('line by line too', r.lines.map(l => signs(l.p)), ['from1, back3, end2-3 1.', 'end0-1 2.']);
  D = scored({ repeat: true, lone: true }); r = R.parts(D, O, D.pg);
  check('a first ending with no second one marked is still played again without it', signs(r.parts[0]), 'from1, back3, end2-3 1.');
  D = scored({ up: true }); r = R.parts(D, O, D.pg);
  check('one quaver before the first bar line is an upbeat, and the bars are counted after it', [r.parts[0].pick, r.parts[0].from, r.parts[0].notes[0].s, r.lines[1].from], [2, 0, 14, 3]);
  D = scored({}); r = R.parts(D, O, D.pg);
  check('a page with none of it has none', [r.reps, r.go, r.parts[0].rep || 0, r.parts[0].dyn.length, r.parts[0].notes.filter(n => n.g).length, D.sys.map(y => y.hairs.length + y.ends.length).join()], [0, '', 0, 0, 0, '0,0']);
  // two verses under the repeat, the second going on by the second ending
  const V = [['1. One', 610, 0, 0], ['lit-', 710, 0, 0], ['tle', 800, 0, 0], ['lamp', 890, 0, 0], ['a-', 1040, 0, 0], ['light', 1130, 0, 0], ['2. Two', 610, 0, 1], ['big', 710, 0, 1], ['bells', 800, 0, 1], ['ring', 890, 0, 1], ['far', 290, 1, 0], ['a-', 360, 1, 0], ['way', 430, 1, 0], ['Home', 640, 1, 0], ['we', 740, 1, 0], ['go', 840, 1, 0]];
  D = scored({ repeat: true, words: V });
  r = R.parts(D, { part: 'piano', key: 'D', secs: [{ at: 'verse 1#1', name: 'Verse 1', text: 'One little lamp alight' }, { at: 'verse 2#1', name: 'Verse 2', text: 'Two big bells ring far away' }, { at: 'end#1', name: 'Ending', text: 'Home we go' }], words: 'little alight away' }, D.pg);
  check('other words the second time: written out, each time with its own words and ending', r.parts.map(q => [q.name, rh(q), q.words.map(w => w.w).join(' '), signs(q)]), [['Intro', '66 67 69 71', '', ''], ['Verse 1', '73 71 69 67 69 66 67 64', 'One lit- tle lamp a- light', ''], ['Verse 2', '73 71 69 67 67 69 71 73', 'Two big bells ring far a- way', ''], ['Ending', '74 73 71 69 71 73', 'Home we go', '']]);
  check('and each bar of it is found on the sheet again', r.parts.map(q => q.lines.map(l => l.t + ':' + l.l + ':' + (l.x.length - 1)).join(' ')), ['0:0:1', '0:0:2', '0:0:1 16:1:1', '0:1:2']);
  check('the same place on it both times', r.parts[1].lines[0].x.slice(0, 2), r.parts[2].lines[0].x);
  { const w = R.parts(D, O, D.pg).parts[0]; check('...with no sections to lay it out by as well: neither verse is lost', [w.bars, signs(w), w.words.map(k => k.w).join(' ')], [7, '', 'One lit- tle lamp a- light Two big bells ring far a- way Home we go']); }
  // one line of words: the songbook has it once, or has both times written out
  const U = [['Sing', 610, 0, 0], ['it', 710, 0, 0], ['out', 800, 0, 0], ['now', 890, 0, 0], ['loud', 1040, 0, 0], ['clear', 290, 1, 0], ['Home', 640, 1, 0], ['we', 740, 1, 0], ['go', 840, 1, 0]], sung = (t) => { const q = scored({ repeat: true, words: U }); return R.parts(q, { part: 'piano', key: 'D', secs: [{ at: 'chorus#1', name: 'Chorus', text: t }, { at: 'end#1', name: 'Ending', text: 'Home we go' }], words: '' }, q.pg).parts.filter(x => x.name === 'Chorus').map(x => [x.bars, signs(x)]); };
  check('the same words each time and once in the songbook: signed', sung('Sing it out now loud'), [[3, 'from0, back2, end1-2 1., end2-3 2.']]);
  check('the songbook has both times: written out', sung('Sing it out now loud Sing it out now clear'), [[4, '']]);
  D = scored({ said: [['Fine', 940, 170], ['D.C. al Fine', 1330, 830]] }); r = R.parts(D, O, D.pg);
  check('D.C. al Fine: from the start again, as far as Fine', [r.go, r.parts[0].bars, rh(r.parts[0]).split(' ').slice(-8).join(' ')], ['D.C. al Fine', 8, '66 67 69 71 73 71 69 67']);
  check('...which is not said to the player any more', r.parts[0].dyn.length, 0);
  D = scored({ said: [['To Coda', 930, 170], ['D.S. al Coda', 950, 830]], draw: (P, y) => { P.glyph('segno', 560, y.a - 1.6 * S); P.glyph('coda', 1040, y.c - 1.6 * S); } }); r = R.parts(D, O, D.pg);
  check('D.S. al Coda: back to the sign, off at To Coda, on from the Coda', [r.go, r.parts[0].bars, rh(r.parts[0]).split(' ').slice(-6).join(' ')], ['D.S. al Coda', 7, '73 71 69 67 71 73']);
}

section('5. the words of a picture');
// Whoever reads the words of a picture (the AI) says well what they are and
// badly where: measured over two hundred lines, a note's width out and more,
// here one way and there the other, and rows a staff too high or too low.
// Half the words of a scanned sheet stood under the wrong note.
{
  // letters as ink: as wide as such letters are, a gap after each
  const inked = (P, s, x, base, u) => { const w = (c) => /[iljt.,'!|]/.test(c) ? .55 : /[frs-]/.test(c) ? .75 : /[mwMW]/.test(c) ? 1.6 : /[A-Z]/.test(c) ? 1.35 : 1, all = s.split('').reduce((a, c) => a + w(c) * u, 0); let at = x - all / 2; s.split('').forEach((c) => { const b = w(c) * u; if (c === '-') P.box(at + 2, base - .35 * S, at + b - 2, base - .22 * S); else if (/[.,']/.test(c)) P.box(at + 2, base - 3, at + 5, base); else P.box(at + 1, base - (/[A-Zbdfhklt#/0-9]/.test(c) ? 1.05 : .7) * S * Math.max(1, u / 13), at + b - 1 - Math.max(1, u / 6), base); at += b; }); };
  // (the first verse's hyphens are part of their words, the others stand between them)
  const dash = (P, x, base) => P.box(x - 5, base - .35 * S, x + 5, base - .2 * S);
  const A = 170, C = 830, one = [['Morn-', 320], ['ing', 375], ['has', 430], ['come', 485], ['and', 620], ['all', 710], ['the', 800], ['world', 890], ['is', 1040], ['a-', 1130], ['wake', 1220], ['now', 1310]], two = [['Eve-', 320], ['ning', 375], ['falls', 430], ['so', 485], ['rest', 620], ['you', 710], ['qui-', 800], ['et', 890], ['by', 1040], ['the', 1130], ['wa-', 1220], ['ter', 1310]];
  const low = [['Glo-', 290], ['ry,', 360], ['glo-', 430], ['ry,', 500], ['sing', 640], ['it', 740], ['till', 840], ['the', 930], ['day', 1090], ['oh', 1345]], big = [['Ho-', 290], ['ly', 1090]], names = [['D', 320], ['Bm', 620], ['F#m7', 800], ['A/C#', 1040]];
  const draw = (P) => { one.forEach(w => inked(P, w[0], w[1], A + 4 * S + 60, 10)); two.forEach((w, i) => { inked(P, w[0].replace(/-$/, ''), w[1], A + 4 * S + 98, 10); if (/-$/.test(w[0])) dash(P, (w[1] + two[i + 1][1]) / 2, A + 4 * S + 98); }); low.forEach((w, i) => { inked(P, w[0].replace(/-$/, ''), w[1], C + 4 * S + 60, 15); if (/-$/.test(w[0])) dash(P, (w[1] + low[i + 1][1]) / 2 + 2, C + 4 * S + 60); }); big.forEach(w => inked(P, w[0].replace(/-$/, ''), w[1], C + 4 * S + 112, 22)); for (let x = 370; x < 1050; x += 75) dash(P, x, C + 4 * S + 108); names.forEach(w => inked(P, w[0], w[1], A - 50, 13)); inked(P, 'To Coda', 1240, 686, 11); inked(P, 'rall.', 372, 686, 11); };
  const Q = sheet2({ draw }), d = R.desk(), r = d({ act: 'page', gray: Q.g.slice().buffer, w: W, h: Q.h, text: null });
  // no line's picture cuts through anything, and what stands over the second is in it
  const dark = (c, y) => { let n = 0; for (let x = 0; x < c.w; x++) if (c.g[y * c.w + x] < 128) n++; return n; }, first = (c) => { let y = 0, n = 0; while (y < c.h && !dark(c, y)) y++; while (y + n < c.h && dark(c, y + n)) n++; return [y, n]; };
  check('the two pictures are parted where nothing is written', [dark(r.crops[0], r.crops[0].h - 1), dark(r.crops[1], 0)], [0, 0]);
  check('...so \u201cTo Coda\u201d, high over the second line, is whole, and in its picture', first(r.crops[1])[0] > 3 && first(r.crops[1])[1] >= 15 && first(r.crops[1])[1] <= 19);
  // told in the wrong place: squeezed, bent, as if they were rows lower, and
  // each row by something of its own, or what is found would mend the rest
  const off = (x) => { const q = (x - 60) / 1380; return Math.round(1000 * (.9 * q + .05 + .022 * Math.sin(q * 11))); }, row = (kind, y, L, more) => Object.assign({ kind, y, pieces: L.map(w => ({ w: w[0], x: off(w[1]) + (kind === 'chords' ? 55 : L === big ? -40 : L === joined ? 60 : 0) })) }, more);
  const joined = [['Glo-ry,', 325], ['glo-ry,', 465]].concat(low.slice(4));
  d({ act: 'words', page: 0, rows: [[row('chords', 210, names), row('lyrics', 560, one, { verse: '1' }), row('lyrics', 640, two, { verse: '2' })], [{ kind: 'playing', y: 260, pieces: [{ w: 'rall.', x: 220 }] }, row('lyrics', 700, joined, { verse: '1' }), row('lyrics', 780, big, { verse: '2' })]] });
  const w = d({ act: 'write', o: { part: 'piano', key: 'D', secs: [{ at: 'v#1', name: 'Verse 1', text: 'Morning has come and all the world is awake now' }, { at: 'v#2', name: 'Verse 2', text: 'Evening falls so rest you quiet by the water' }], words: '' } });
  const say = (p) => p.words.map(k => k.w + '@' + k.t).join(' '), at = (L, t) => L.map((k, i) => k[0] + '@' + t[i]).join(' '), beats = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44];
  check('every word of both verses under its own note', w.parts.slice(0, 2).map(say).map((t, i) => t.split(' ').slice(0, 12).join(' ')), [at(one, beats), at(two, beats)]);
  check('\u201cGlo-ry\u201d told as one word is two, each on its note', say(w.parts[0]).split(' ').slice(12, 16).join(' '), 'Glo-@48 ry,@52 glo-@56 ry,@60');
  check('one word in large letters, held over two bars with dashes', say(w.parts[1]).split(' ').slice(12).join(' '), 'Ho-@48 ly@80');
  check('how it is played, told better than the words are, is not moved as they were', w.parts[0].dyn.filter(k => /^r/.test(k.w)).map(k => k.w + '@' + k.t).join(' '), 'rall.@52');
  check('a word with no note of its own is kept, on its beat', /oh@9[02]$/.test(say(w.parts[0])));
  check('the chord names over the notes they stand over', w.parts[0].over.map(k => k.w + '@' + k.t).join(' '), 'D@0 Bm@16 F#m7@24 A/C#@32');
  // a word that is not on the sheet; another time, one that was not told
  const told = (L) => { d({ act: 'words', page: 0, rows: [[row('lyrics', 560, L)], []] }); return d({ act: 'write', o: { part: 'piano', key: 'D', secs: [], words: '' } }).parts[0].words.filter(k => k.w !== 'nowhere').map(k => k.w + '@' + k.t).join(' '); };
  check('one word too many: the others stay where they are', told(one.slice(0, 3).concat([['nowhere', 455]], one.slice(3))), at(one, beats));
  check('one left out: likewise', told(one.slice(0, 6).concat(one.slice(7))), at(one.slice(0, 6).concat(one.slice(7)), beats.slice(0, 6).concat(beats.slice(7))));
}

// ---- 7. two pages in one photo, and what writing the words are in ----
// A hymnal opened flat is photographed two pages at once, and the facing page
// is another hymn. Nothing may be read across the fold, and the song kept is
// the one whose title is the song's (2026-12-29).
section('7. two pages photographed at once');
// The drawn sheet side by side with itself, with a fold between: the left
// half is page 22 and the right page 23. Only as much of each as the checks
// need -- reading it is the slowest thing in this file, and it is read once.
// One line of music on the left and two on the right, both pages level, as a
// book lies open: so the top staff of each page is the other's neighbour (a
// staff must not be carried over the fold onto it) and the left page's last
// line is followed by one ABOVE it (its picture must not be cut to that).
function spread(gap, pw, hl, hr) {
  const A = sheet(), w2 = pw * 2 + gap, h2 = Math.max(hl, hr), g = new Uint8Array(w2 * h2).fill(255);
  for (let y = 0; y < h2; y++) for (let x = 0; x < pw; x++) {
    if (y < hl) g[y * w2 + x] = A.g[y * W + x];
    if (y < hr) g[y * w2 + x + pw + gap] = A.g[y * W + x];
  }
  return { g, w: w2, h: h2 };
}
const TWO = spread(220, 1000, 700, 1240);
const PG2 = R.page(TWO.g.slice(), TWO.w, TWO.h), P2 = PG2.P;   // one read, not two: it is the slowest thing here
check('the fold is found', P2.cut > 0, true);
const toP = (x) => x * P2.w / TWO.w;   // the composite's own pixels, in the levelled picture's
check('...between the two pages', P2.cut > toP(950) && P2.cut < toP(1320), true);
check('the staves of each page, and none of the other\u2019s', [P2.staves.filter((q) => !q.side).length, P2.staves.filter((q) => q.side === 1).length], [2, 4]);
check('no staff runs across the fold', P2.staves.every((q) => (q.side ? q.x0 >= P2.cut : q.x1 <= P2.cut)), true);
check('one line of music on the left, two on the right', PG2.systems.map((y) => y.staves.length), [2, 2, 2]);
check('the left page first, then the right', PG2.systems.map((y) => y.side), [0, 1, 1]);
check('each line keeps to its own page', PG2.systems.every((y) => (y.side ? y.x0 >= P2.cut : y.x1 <= P2.cut)), true);
// Each line's picture is cut half way to the line above and below. Taken
// from the other page, the line "below" the left page's last is the right
// page's first, which lies ABOVE it: the picture is a sliver, or nothing.
check('and each line\u2019s picture holds its own staves', PG2.systems.map((y, i) => {
  const c = R.crop(PG2, i), st = y.staves.map((q) => q.T.st.mid);
  return c.h > 0 && c.w > 0 && c.y0 < Math.min.apply(null, st) - 2 * R.S && c.y0 + c.h > Math.max.apply(null, st) + 2 * R.S;
}), [true, true, true]);
// one page alone is never split (pg is the drawn sheet, read in section 1)
check('one page is not split', pg.P.cut, -1);
check('nor is a page with a short last line', (() => {
  const A = sheet(), g = A.g.slice();
  for (let y = 700; y < A.h; y++) for (let x = 900; x < W; x++) g[y * W + x] = 255;
  return R.open(g, W, A.h).cut;
})(), -1);

section('7b. the fold itself');
const ANY = (s) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s[i] === '#' ? 1 : 0; return a; };
const band = (n, c) => new Array(n).fill(c).join('');
// 40 columns of staff, a 40-column fold, 40 more: a spread
check('a wide band inside the music, music on both sides', R.gutter(ANY(band(40, '#') + band(40, '.') + band(40, '#')), 120), 60);
// the blank edges of a photograph are not folds
check('the blank left edge is not one', R.gutter(ANY(band(5, '#') + band(60, '.') + band(120, '#')), 185), -1);
check('nor a thin gap', R.gutter(ANY(band(40, '#') + band(2, '.') + band(40, '#')), 82), -1);
check('nor one with little on one side of it', R.gutter(ANY(band(80, '#') + band(40, '.') + band(6, '#')), 126), -1);
check('the band that splits best, not the widest', R.gutter(ANY(band(4, '#') + band(50, '.') + band(60, '#') + band(30, '.') + band(60, '#')), 204), 129);

section('7c. the writing a row of words is in');
check('English is kept', R.chinese([{ s: 'Oh' }, { s: 'Lord' }, { s: 'my' }, { s: 'God,' }]), false);
check('Chinese is not', R.chinese([{ s: '\u4e3b' }, { s: '\u554a,' }, { s: '\u6211' }, { s: '\u795e!' }]), true);
check('nor Japanese or Korean', [R.chinese([{ s: '\u3042\u308a\u304c\u3068\u3046' }]), R.chinese([{ s: '\uac10\uc0ac' }])], [true, true]);
check('a verse number before Chinese counts as Chinese', R.chinese([{ s: '1.' }, { s: '\u4e3b' }, { s: '\u554a' }, { s: '\u6211' }]), true);
check('a word with one Chinese mark in it is still English', R.chinese([{ s: 'Lord' }, { s: 'God' }, { s: '\u4e3b' }]), false);
check('nothing is nothing', R.chinese([]), false);

section('7d. which lines are this song\u2019s');
const sysOf = (n) => { const L = []; for (let i = 0; i < n; i++) L.push({ staves: [] }); return L; };
const pageWith = (titles) => ({ systems: sysOf(titles.length), read: titles.map((t) => (t ? [{ kind: 'title', y: 20, pieces: t.split(' ').map((w, i) => ({ w, x: 100 + i * 60 })) }] : [])) });
check('a title over a line begins a song', R.titleOf(pageWith(['How Great Thou Art'])[0] || pageWith(['How Great Thou Art']), 0), 'How Great Thou Art');
check('a line with no title has none', R.titleOf(pageWith(['', '']), 1), '');
check('a word or two is not a title', R.titleOf(pageWith(['a']), 0), '');
{
  const pg = pageWith(['How Great Thou Art', '', '', '', '', 'For the Beauty of the Earth', '', '']);
  check('the song asked for is kept, the other left', (() => { R.songs([pg], 'How Great Thou Art'); return pg.systems.map((y) => !!y.other); })(),
    [false, false, false, false, false, true, true, true]);
  check('...and how many lines were left out', R.songs([pg], 'How Great Thou Art'), 3);
}
{
  const pg = pageWith(['', '', '', '', '', 'For the Beauty of the Earth', '', '']);
  check('with no title on the first, the first run is kept', (() => { R.songs([pg], 'How Great Thou Art'); return pg.systems.map((y) => !!y.other); })(),
    [false, false, false, false, false, true, true, true]);
}
{
  const pg = pageWith(['For the Beauty of the Earth', '', 'How Great Thou Art', '']);
  check('the song may come second', (() => { R.songs([pg], 'How Great Thou Art'); return pg.systems.map((y) => !!y.other); })(),
    [true, true, false, false]);
}
{
  const pg = pageWith(['How Great Thou Art', '', '', '']);
  check('one song: nothing is left out', [R.songs([pg], 'How Great Thou Art'), pg.systems.some((y) => y.other)], [0, false]);
}
{
  const pg = pageWith(['How Great Thou Art', 'How Great Thou Art', '']);
  check('the same title again is a running head, not a new song', R.songs([pg], 'How Great Thou Art'), 0);
}
{
  const pg = { systems: sysOf(3), text: [{ s: 'Another Song', x: 10, y: 10, h: 40 }] };
  check('a PDF of its own words is left whole', [R.songs([pg], 'How Great Thou Art'), pg.systems.some((y) => y.other)], [0, false]);
}

section('7e. a sheet with two songs on it and the words twice over');
// The drawn sheet, read at its desk, with a title printed over its second
// line and each line's words given again in Chinese under them.
{
  function WGS2() {}
  const got = {}, scope = new WGS2(); scope.__wgs = WGS2; scope.postMessage = (m) => { got[m.id] = m; };
  readerIn(scope);
  const ask = (q) => { scope.onmessage({ data: q }); const a = got[q.id]; return a && (a.err || a.ok); };
  const p0 = ask({ id: 1, act: 'page', gray: SHEET.g.slice().buffer, w: W, h: SHEET.h, text: null });
  const en = (L) => L.map((w) => ({ w: w[0], x: Math.round((w[1] - 60) / 1380 * 1000 * 0.78) }));
  const zh = (L) => L.map((w, i) => ({ w: w, x: 120 + i * 90 }));
  // (whoever reads a picture says well what the words are and badly where:
  //  a title may be given the same row as the words sung)
  const say = (t, x) => ({ kind: 'title', y: 500, pieces: t.split(' ').map((w, i) => ({ w, x: x + i * 70 })) });
  ask({ id: 2, act: 'words', page: 0, rows: [
    [{ kind: 'lyrics', y: 520, pieces: en([['Bright', 330], ['is', 450], ['the', 570], ['mor-', 850], ['ning', 935], ['ov-', 1050], ['er', 1190]]) },
     { kind: 'lyrics', y: 640, pieces: zh(['\u660e', '\u4eae', '\u7684', '\u65e9', '\u6668', '\u5728', '\u4e0a']) }],
    [say('Another Song Entirely', 300),
     { kind: 'lyrics', y: 520, pieces: en([['Come', 290], ['and', 380], ['walk', 470], ['with', 560], ['me', 740], ['home', 1090]]) },
     { kind: 'lyrics', y: 640, pieces: zh(['\u4f86', '\u8207', '\u6211', '\u540c', '\u884c', '\u56de', '\u5bb6']) }]] });
  const O = { part: 'piano', key: 'D', secs: [], words: '', title: 'Bright Is The Morning' };
  const one = ask({ id: 3, act: 'write', o: O });
  check('the sheet is shown line by line, the other song\u2019s too', [p0.lines, one.lines.length], [2, 2]);
  check('...and it says how many lines were another song', one.other, 1);
  check('nothing is read from the other song\u2019s line', [!!one.lines[0].p, !!one.lines[1].p], [true, false]);
  check('nor are its notes written out', one.parts.length === 1 && one.parts[0].lines.length === 1);
  check('the line a part was read from is numbered among them all', one.parts[0].lines[0].l, 0);
  check('the words are the English, never the Chinese', one.parts[0].words.map((w) => w.w).join(' '), 'Bright is the mor- ning ov- er');
  check('one row of words under the notes, not two', one.verses, 1);
  // asked for the other song instead, it is that one that is written out
  const two = ask({ id: 4, act: 'write', o: Object.assign({}, O, { title: 'Another Song Entirely' }) });
  check('the song asked for is the one written out', [!!two.lines[0].p, !!two.lines[1].p, two.other], [false, true, 1]);
  check('...and its line is numbered 1, not 0', two.parts[0].lines[0].l, 1);
  check('the title over its music is not sung with it', two.parts[0].words.map((w) => w.w).join(' '), 'Come and walk with me home');
  check('nor is its Chinese row a verse of its own', two.verses, 1);
}

section('7f. a PDF of its own words, with the Chinese under them');
{
  // pg and SHEET.text are section 1's; score() and text() are read-only over
  // the picture, so they can be run again with more words on the page.
  // Why a PDF needs no CJK test of its own: a row with no two letters
  // together is not words and is dropped already.
  const zh = '\u660e\u4eae\u7684\u65e9\u6668'.split('').map((c, i) => ({ s: c, x: 330 + i * 90, y: 350, w: 30, h: 30 }));
  pg.text = SHEET.text.concat(zh); pg.read = null;
  const D2 = R.score([pg]); R.text(D2, [pg]);
  check('the Chinese row is not one of the rows sung', D2.sys[0].rows.length, 1);
  check('...and the English one still is', D2.sys[0].rows[0].T.map((t) => t.s).join(' '), 'Bright is the mor ning ov er');
  pg.text = SHEET.text;
}

section('6. what the words\u2019 route makes of an answer');
{
  let ts = null; try { ts = require('typescript'); } catch (e) { try { ts = require(path.join(__dirname, '..', '..', '..', '..', 'node_modules', 'typescript')); } catch (e2) {} }
  const m = { exports: {} };
  if (ts) new Function('module', 'exports', ts.transpileModule(fs.readFileSync(WORDS, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText)(m, m.exports);
  const f = m.exports.linesOf || (() => 'typescript is needed');
  const row = (w, o) => Object.assign({ kind: 'lyrics', y: 500, pieces: [{ w, x: 100 }] }, o);
  check('a list a line, by its number, whatever order they come in', f({ lines: [{ n: 2, rows: [row('two')] }, { n: 1, rows: [row('one')] }] }, 3).map(l => l.map(r => r.pieces[0].w).join()), ['one', 'two', '']);
  check('one with no number is where it stands; one past the end is nobody\u2019s', f({ lines: [{ rows: [row('a')] }, { n: 9, rows: [row('b')] }] }, 2).map(l => l.length), [1, 0]);
  check('places kept on the picture, empty pieces left out, no row without one', f({ lines: [{ n: 1, rows: [row('x', { y: 4000, pieces: [{ w: ' ', x: 5 }, { w: 'in', x: -20 }, { w: 'out', x: 5000 }, { w: 'odd' }] }), row('', {}), { kind: 'chords', y: 10, pieces: [{ w: 'Am', x: 3 }] }] }] }, 1), [[{ kind: 'lyrics', y: 1000, pieces: [{ w: 'in', x: 0 }, { w: 'out', x: 1000 }] }, { kind: 'chords', y: 10, pieces: [{ w: 'Am', x: 3 }] }]]);
  check('nothing sensible: nothing, never an error', [f(null, 2), f({ lines: 'no' }, 1), f({ lines: [null, { n: 1, rows: 7 }] }, 1)], [[[], []], [[]], [[]]]);
  check('a title over the music comes back as one, not as words that are sung', f({ lines: [{ n: 1, rows: [{ kind: 'title', y: 20, pieces: [{ w: 'Another', x: 300 }, { w: 'Song', x: 400 }] }, row('sung')] }] }, 1)[0].map(r => r.kind), ['title', 'lyrics']);
  check('a kind it does not know is words that are sung', f({ lines: [{ n: 1, rows: [row('x', { kind: 'heading' })] }] }, 1)[0][0].kind, 'lyrics');
  const route = fs.readFileSync(path.join(__dirname, '..', 'app', 'api', 'read-sheet-words', 'route.ts'), 'utf8');
  check('and the route asks for a title, naming a facing page', /kind is title for the NAME OF A SONG/.test(route) && /facing page is another hymn/.test(route));
  check('the route exports nothing a route may not', (route.match(/^export (?:async )?(?:const|function) (\w+)/gm) || []).map(x => x.split(' ').pop()).sort().join(), 'POST,maxDuration,runtime');
  check('it takes no address to fetch, and stores nothing', /\bfetch\(|supabase|\burl\b/i.test(route.replace(/^\s*\/\/.*$/gm, '')), false);
}

// ---- 8. a leaning page: the staves disagree on where the bar line is ----
// A hymnal photographed at any angle leans, so the same bar line sits at a
// different x in the treble and the bass -- measured 5 to 17px apart on one
// real page. Bar lines drawn INSIDE each staff, as a hymn prints them, so
// nothing runs through the gap for the reader to lean on.
function leaning(off, stem, brace) {
  const P = page(700), x0 = 90, x1 = 1410, a = 150, b = a + 270;
  const q = (xs, ps) => xs.map((x, i) => N(x, [ps[i]], 4));
  staff(P, a, 'G', 2, q([300, 390, 480], [1, 2, 3]).concat(q([700, 790, 880], [4, 3, 2]), q([1100, 1190, 1280], [3, 2, 1])), x0, x1, true);
  staff(P, b, 'F', 2, q([300, 480], [5, 6]).concat(q([700, 880], [7, 6]), q([1100, 1280], [5, 4])), x0, x1, true);
  P.box(x0, a, x0 + 3, b + 4 * S);
  // the two interior bar lines, each drawn only within its own staff, the
  // lower staff's shifted left by `off`. With `brace` each runs on into the
  // gap as a piano score's does -- which is why only the side facing OUT of
  // the system may be asked whether the ink carries on past the staff.
  [610, 1010].forEach((x) => {
    P.box(x - 1.5, a, x + 1.5, a + 4 * S + (brace ? 1.6 * S : 0));
    P.box(x - off - 1.5, b - (brace ? 1.6 * S : 0), x - off + 1.5, b + 4 * S);
  });
  // two things that fill a staff's height and are NOT bar lines, at the same
  // column in both staves, so only their shape can tell them apart:
  // a chord from the bottom line to the top, as wide as its noteheads
  [[820, a], [820 - off, b]].forEach((q) => {
    P.head(q[0], P.row(q[1], 0)); P.head(q[0], P.row(q[1], 8));
    P.box(q[0] - 1.2, P.row(q[1], 8), q[0] + 1.2, P.row(q[1], 0));
  });
  // and a thin stem across the staff with a notehead on ONE side of it
  [[1150, a], [1150 - off, b]].forEach((q) => {
    P.box(q[0] - 1.2, q[1], q[0] + 1.2, q[1] + 4 * S);
    P.head(q[0] - 0.62 * S, P.row(q[1], 1));
  });
  P.box(x1 - 3, a, x1, a + 4 * S); P.box(x1 - 3 - off, b, x1 - off, b + 4 * S);
  // a note at each staff's far edge whose stem crosses the whole staff and
  // carries on OUT of the system -- the top staff's up, the bass's down --
  // with its head beside the stem, as an engraver draws it
  if (stem) {
    P.head(970 - 0.6 * S, P.row(a, 0)); P.box(970 - 1.2, a - 1.5 * S, 970 + 1.2, P.row(a, 0));
    P.head(970 - off + 0.6 * S, P.row(b, 8)); P.box(970 - off - 1.2, P.row(b, 8), 970 - off + 1.2, b + 4 * S + 1.5 * S);
  }
  return { g: P.g, h: P.H };
}
const barsAt = (off, stem, brace) => {
  const Q = leaning(off, stem, brace), g = R.page(Q.g.slice(), W, Q.h, null);
  if (!g || !g.systems.length) return [];
  // the reader works in its own levelled pixels, so this comes back to the
  // page's own (as the two-page section's toP does)
  return (g.systems[0].bars || []).filter((q) => !q.open).map((q) => Math.round(q.x * W / g.P.w));
};
section('8. a leaning page: the staves disagree on the column');
const near = (got, want, tol) => want.every((x) => got.some((q) => Math.abs(q - x) <= (tol || 26)));
{
  const lv = barsAt(0);
  check('level: both interior bar lines are found', near(lv, [610, 1010]), true);
  const le = barsAt(16);
  check('leaning 16px: both are still found', near(le, [602, 1002]), true);
  check('...and no more than the bar lines drawn', le.length <= 3, true);
  const hard = barsAt(22);
  check('leaning 22px: still found', near(hard, [599, 999]), true);
  // a lone stem that fills the height must not be taken for one
  check('a chord that fills the staff is no bar line', le.some((q) => Math.abs(q - 812) <= 20), false);
  check('a stem with a notehead on one side of it is no bar line', le.some((q) => Math.abs(q - 1142) <= 20), false);
  const br = barsAt(16, false, true);
  check('a leaning bar line that runs on into the brace is found', near(br, [602, 1002]), true);
  const st = barsAt(16, true);
  check('a stem that crosses the staff and leaves it is no bar line', st.some((q) => Math.abs(q - 970) <= 20), false);
  check('...and the real bar lines are still found beside it', near(st, [602, 1002]), true);
}

// ---- 8b. what makes a column a bar line, column by column ----
// spikes() is handed the staff's own run of across() readings, so the shapes
// it has to tell apart can be written out exactly. (Drawn on a page they
// cannot: a run of ink wider than the lean overlaps its own copy in the
// other staff, and then the older same-column test passes it anyway.)
section('8b. what makes a column a bar line');
{
  const WD = 400, HT = 160, YT = 40, GP = 16;
  const blank = () => ({ d: new Float64Array(WD * HT), w: WD, h: HT, ink: 1 });
  const paintAbove = (P, x) => { for (let j = Math.round(YT - 0.95 * GP); j <= Math.round(YT - 0.08 * GP); j++) for (let i = x - 1; i <= x + 1; i++) P.d[j * WD + i] = 1; };
  const paintBelow = (P, x) => { for (let j = Math.round(YT + 4 * GP + 0.08 * GP); j <= Math.round(YT + 4 * GP + 0.95 * GP); j++) for (let i = x - 1; i <= x + 1; i++) P.d[j * WD + i] = 1; };
  const ST = { x0: 0, x1: WD - 1, at: () => ({ y: YT, g: GP }) };
  // a column profile: the floor everywhere, with the given runs laid over it
  const prof = (runs) => { const a = new Array(WD).fill(0.15); runs.forEach((q) => { for (let i = q[0]; i <= q[1]; i++) a[i] = q[2]; }); return a; };
  // a reader without it must fail these, not throw out of the whole run
  const at = (P, a, up, dn) => {
    try { return R.spikes(P || blank(), a, ST, 0, up === undefined ? true : up, dn === undefined ? true : dn).map((q) => q.x); }
    catch (e) { return 'spikes() threw: ' + e.message; }
  };
  const SPIKE = [[100, 104, 0.95], [102, 102, 1]];
  check('a narrow column with clear paper either side is a bar line', at(null, prof(SPIKE)), [102]);
  check('...as wide as a notehead, it is not', at(null, prof([[90, 114, 0.95], [102, 102, 1]])), []);
  check('...with ink on both sides, it is not', at(null, prof(SPIKE.concat([[92, 99, 0.6], [105, 112, 0.6]]))), []);
  check('...with ink on one side only, it is not', at(null, prof(SPIKE.concat([[92, 99, 0.6]]))), []);
  check('...with clear paper a space and a half out, it still is', at(null, prof(SPIKE.concat([[70, 80, 0.9]]))), [102]);
  const up = blank(); paintAbove(up, 102);
  check('ink carrying on above the top staff rules it out', at(up, prof(SPIKE), true, false), []);
  check('...but not when that side faces the staff above it', at(up, prof(SPIKE), false, true), [102]);
  const dn = blank(); paintBelow(dn, 102);
  check('ink carrying on below the bottom staff rules it out', at(dn, prof(SPIKE), false, true), []);
  check('...but not when that side faces the staff below it', at(dn, prof(SPIKE), true, false), [102]);
  check('a column that does not fill the staff is never one', at(null, prof([[100, 104, 0.88]])), []);
}

// ---- 8c. two voices a second apart, their heads side by side ----
// An engraver cannot stack two heads a second apart, so the upper voice's
// head goes LEFT and the lower one's RIGHT. The upper's stem rises from its
// head's right edge and the lower's falls from its head's left edge -- the
// same column -- so the two are read as one long stem with both heads
// stranded in its middle, and neither voice is read at all.
function twoVoice(gap, both, chord) {
  const P = page(620), x0 = 90, x1 = 1410, a = 200;
  const q = (xs, ps) => xs.map((x, i) => N(x, [ps[i]], 4));
  staff(P, a, 'G', 2, q([300, 400, 500], [1, 2, 3]).concat(q([1000, 1100, 1200], [3, 2, 1])), x0, x1, true);
  P.box(x0, a, x0 + 3, a + 4 * S); P.box(x1 - 3, a, x1, a + 4 * S);
  // the pair at x 700: upper head left, lower head right, `gap` steps apart
  const X = 700, up = P.row(a, 4), dn = P.row(a, 4 - gap);
  if (chord) {
    // ONE chord holding a second: on an up-stem the engraver displaces the
    // UPPER head to the stem's right, so the upper head is on the RIGHT --
    // the other way round from two voices, which is what tells them apart
    P.head(X, dn); P.head(X + 1.2 * S, up);
    P.box(X + 0.6 * S - 1.2, up - 3.4 * S, X + 0.6 * S + 1.2, dn);
  } else {
    P.head(X, up); P.head(X + 1.2 * S, dn);
    // The two stems share a column, so what is there to be read is ONE
    // stroke from the upper voice's tip to the lower voice's, with both
    // heads stranded in its middle -- which is what the photograph gives.
    if (both) P.box(X + 0.6 * S - 1.2, up - 3.4 * S, X + 0.6 * S + 1.2, dn + 3.4 * S);
    else P.box(X + 0.6 * S - 1.2, up - 3.4 * S, X + 0.6 * S + 1.2, dn + 0.9 * S);
  }
  return { g: P.g, h: P.H };
}
const voiced = (gap, both, chord) => {
  const Q = twoVoice(gap, both, chord), g = R.page(Q.g.slice(), W, Q.h, null);
  if (!g || !g.systems.length) return [];
  const st = g.systems[0].staves[0], T = st.T;
  return (st.cs || []).map((c) => Math.round(((c.hx === undefined ? c.heads[0].x : c.hx) + T.x0) * W / g.P.w));
};
section('8c. two voices a second apart');
{
  const near = (got, x) => got.some((q) => Math.abs(q - x) <= 26);
  const one = voiced(1, false);
  check('the other notes are read', [near(one, 300), near(one, 1200)], [true, true]);
  // only the upper voice's stem found: the stem it shares overshoots its head
  check('with only one stem found, the voice on it is still read', near(one, 707), true);
  // ONE chord holding a second is drawn the other way round, and stays one
  const ch = voiced(1, false, true);
  check('a single chord holding a second stays one chord', ch.filter((q) => Math.abs(q - 707) <= 30).length, 1);
  // The cut itself, handed the stem and heads the photograph gives: drawing
  // a pair whose heads overlap as much as the engraving's do makes one ink
  // blob, so the rule is asked directly. These are the numbers measured off
  // the hymnal (S is 16 there): heads 15px apart across, 9 down.
  const cut = (hs, y0, y1) => {
    const st = [{ x: 512, xa: 511, xb: 513, y0: y0 === undefined ? 109 : y0, y1: y1 === undefined ? 190 : y1 }];
    const hd = hs.map((h) => ({ x: h[0], y: h[1], p: h[2], t: 'f', s: 0.9 }));
    try { return R.unmerge(st, hd).map((q) => Math.round(q.y0) + '..' + Math.round(q.y1)); }
    catch (e) { return 'unmerge() threw: ' + e.message; }
  };
  check('the merged stem is cut at its two heads', cut([[503, 160, 2], [518, 169, 1]]), ['109..160', '169..190']);
  check('...and both halves are marked as a cut', (() => {
    try { return R.unmerge([{ x: 512, xa: 511, xb: 513, y0: 109, y1: 190 }],
      [{ x: 503, y: 160, p: 2, t: 'f', s: .9 }, { x: 518, y: 169, p: 1, t: 'f', s: .9 }]).every((q) => q.sp === 1); }
    catch (e) { return String(e.message); } })(), true);
  check('a head at the stem\u2019s own end leaves it alone', cut([[503, 115, 2], [518, 169, 1]]), ['109..190']);
  check('the upper head on the RIGHT is one chord\u2019s second, not two voices', cut([[518, 160, 2], [503, 169, 1]]), ['109..190']);
  check('heads too far apart to be side by side are left alone', cut([[503, 160, 2], [560, 169, 1]]), ['109..190']);
  check('heads more than a step or two apart are left alone', cut([[503, 130, 6], [518, 169, 1]]), ['109..190']);
  // short, but with a pair that would otherwise qualify: only the span says no
  check('a short stem is never cut', cut([[503, 160, 2], [518, 164, 1]], 140, 185), ['140..185']);
  // a head at an end, AND a pair in the middle: only the end says no
  check('a head at an end stops it even with a pair in the middle',
    cut([[503, 115, 4], [503, 160, 2], [518, 169, 1]]), ['109..190']);
  // the lower half 15px, under the 1.2 spaces a stem needs
  check('a half too short to be a stem stops it', cut([[503, 160, 2], [518, 175, 1]]), ['109..190']);
  check('one head alone leaves it alone', cut([[503, 160, 2]]), ['109..190']);
  // The cut has to REACH the chords: read from the source, since a drawn
  // pair makes one ink blob and there is nothing to cut end to end.
  check('chords() reads the stems through the cut', /\n  function chords\(T, st, hd, bars\) \{[\s\S]{0,120}unmerge\(st, hd\)\.forEach\(function \(s\) \{/.test(RSRC), true);

}

// ---- 9. the metre, line after line (gotcha 244) ----
// The operator, 2026-12-30: a hymnal's 4/4 came out 3/4 from its third line
// on, so the app played most of the hymn in the wrong metre. Two things did
// it: the clef's matched width overshot onto the printed signature, so the
// search began just past it; and a metre change with NOTHING printed cost a
// flat 3, which a line's own fit easily beat.
section('9. the metre holds across the lines');
{
  // four one-staff lines: the first prints 4/4 and fills it, the rest hold
  // only three quarters each, so 3/4 fits them better bar by bar.
  const P9 = page(1760), x0 = 90, x1 = 1410;
  const four = [N(170, [0], 4), N(260, [1], 4), N(350, [2], 4), N(440, [3], 4),
                N(610, [2], 4), N(700, [1], 4), N(790, [0], 4), N(880, [1], 4),
                N(1050, [2], 4), N(1140, [3], 4), N(1230, [2], 4), N(1320, [1], 4)];
  // the lines after it as missed notes leave them: the first bar fills four
  // quarters, the two after it hold only three. Nothing is printed on them,
  // so only the cost of changing metre keeps them with the line before -- and
  // that cost has to grow with the line, or three bars of evidence beat it.
  const three = [N(170, [0], 4), N(260, [1], 4), N(350, [2], 4), N(440, [3], 4),
                 N(610, [2], 4), N(760, [1], 4), N(910, [0], 4),
                 N(1050, [2], 4), N(1200, [3], 4), N(1350, [2], 4)];
  [130, 530, 930, 1330].forEach((st, i) => {
    staff(P9, st, 'G', 0, i ? three : four, x0, x1, i === 0);
    P9.box(x0, st, x0 + 3, st + 4 * S);
    P9.box(528.5, st, 531.5, st + 4 * S);
    P9.box(968.5, st, 971.5, st + 4 * S);
    P9.box(x1 - 3, st, x1, st + 4 * S);
  });
  const pg9 = R.page(P9.g.slice(), W, P9.H), D9 = R.score([pg9]);
  const metres = pg9.systems.map((sy) => sy.run && sy.run.meter);
  check('the first line reads the printed 4/4', (pg9.systems[0].run || {}).seen, '4/4');
  check('...and every line after it stays 4/4', metres.join(' '), metres.map(() => '4/4').join(' '));
  check('(there are four lines to hold)', pg9.systems.length, 4);
}

section('9b. the signature is looked for before the clef\'s matched end');
{
  // Measured on that hymnal: a bass staff's clef matched x 108-138 while its
  // printed signature stood at x 123 (S = 16) -- the clef's own width
  // overshot onto it, so a search beginning at the clef's end started PAST
  // the signature and missed every one. Without that reading, 9's cost rule
  // has nothing to hold on to and locks the page to whatever the bars vote
  // for, which was 3/4 throughout.
  // A drawn clef always matches cleanly, so no drawing reproduces the
  // overshoot (tried: a smeared clef, at three widths and three signature
  // positions -- old and new agreed on every one). What is pinned is the
  // back-off itself, which must be a space or more.
  const line = (RSRC.match(/var tx = Math\.round\(\(ks\.n[^;]*;/) || [''])[0];
  const back = (line.match(/- ([\d.]+) \* S\), tm = timesig/) || [])[1];
  check('a back-off is taken from the clef\'s end', !!back, true);
  check('...of a space or more', +back >= 1, true);
  const wide = (line.match(/tx \+ ([\d.]+) \* S/) || [])[1];
  check('...and the window still reaches as far past the clef as it did', +wide - +back >= 5.5, true);
}

done();
