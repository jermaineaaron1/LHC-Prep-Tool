'use strict';
// Harness for drawings kept inside the page (2026-12-28, gotcha 233).
//
// WHY THIS EXISTS
// The operator (2026-12-28), a printed page with "hold" cut to "hol" at its
// edge: "I noticed that in the printing the (and also in mobile devices) the
// annotations goes out of bounds. That's because the desktop has more canvas
// to write on, but they don't know if it's out of bounds or not". A computer
// has a wide empty space beside the words, and people write in it: a bracket
// beside four lines and a name next to it. On paper in two columns 41 of one
// song's 44 strokes were off the page or over the next column.
//   - one rule (_sbmMarksInto) brings a page's drawings inside it: the song
//     view, the printed pages and Word all use it;
//   - while drawing on a computer, lines show where a phone and the page end;
//   - the bar's button says "Full Screen", in purple.
//
// The rule is RUN here, by hand cases and over pages made up at random, and
// the printed page's step over a small document of its own.
//
// USAGE
//   node tools/drawing-bounds-harness.js [Index.html] [--expect-broken]
//
// --expect-broken is the negative control, for source from before
// (`git show d7eb665:Index.html > x`).

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const lines = SRC.split('\n'), AT = {};
lines.forEach((l, i) => { const m = l.startsWith('  function ') && /^ {2}function (\w+)\s*\(/.exec(l); if (m && AT[m[1]] == null) AT[m[1]] = i; });
function fn(name) {
  const s = AT[name]; if (s == null) return '';
  let d = 0, on = false; const out = [];
  for (let i = s; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i].replace(/'(?:[^'\\]|\\.)*'/g, "''")) { if (ch === '{') { d++; on = true; } else if (ch === '}') d--; }
    if (on && d === 0) return out.join('\n');
  }
  return '';
}
let pass = 0, fail = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('  ok    ' + label); } else { fail++; console.log('  FAIL  ' + label + '\n          got  ' + JSON.stringify(got) + '\n          want ' + JSON.stringify(want)); }
}
const section = t => console.log('\n' + t);
const NEED = ['_sbmMarkBBox', '_sbmInkRows', '_sbmMarksInto', '_sbmMarkPen', '_sbmInkBeside', '_sbPgInk', '_sbPgInkJs', '_sbPgBinds', '_sbPgTies', '_sbmEdges', '_sbmEdgePaint', '_sbmPastOf', '_ldocColFill', '_ldocColSplit', '_ldocColH', '_ldocColPlan'];
const gone = NEED.filter(n => !fn(n));
if (gone.length) {
  if (EXPECT_BROKEN) { console.log('--expect-broken: nothing keeps a drawing inside the page, as expected.'); process.exit(0); }
  console.log('FAIL not in the source: ' + gone.join(', ')); process.exit(1);
}
if (EXPECT_BROKEN) { console.log('BUT --expect-broken was given and drawings are kept inside.'); process.exit(1); }

const L = new Function(NEED.map(fn).join('\n') + '\nreturn { into: _sbmMarksInto, pen: _sbmMarkPen, bbox: _sbmMarkBBox, edges: _sbmEdges, past: _sbmPastOf, ink: _sbPgInk, js: _sbPgInkJs, binds: _sbPgBinds, ties: _sbPgTies, fill: _ldocColFill, split: _ldocColSplit, plan: _ldocColPlan };')();
const r1 = v => Math.round(v * 10) / 10, box = s => L.bbox(s.pts || s).map(r1), box2 = list => L.bbox([].concat.apply([], list.map(s => s.pts || s))).map(r1);
// a letter, a bracket, a ring, as strokes
const letter = (x, y, w, h) => [[x, y], [x + w, y + h / 2], [x, y + h]];
const word = (x, y, n, h) => Array.from({ length: n }, (_, i) => letter(x + i * 20, y, 14, h || 24));
const bracket = (x, y0, y1) => [[x, y0], [x + 16, y0 + 12], [x + 18, (y0 + y1) / 2], [x + 14, y1 - 10], [x - 2, y1]];
const ring = (x0, y0, x1, y1) => [[x0, (y0 + y1) / 2], [(x0 + x1) / 2, y0], [x1, (y0 + y1) / 2], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2]];
const ROWS = [[20, 160, 100, 124], [20, 180, 140, 164], [20, 120, 180, 204], [20, 170, 220, 244]];   // four lines of words
const o = rows => ({ tall: 70, rows: () => rows || ROWS });
const PH = [6, 340];   // a phone's card

section('1. What was written beside the words comes in up to them, and is made smaller only if it must');
check('all of it inside already: nothing changes', L.into([{ a: { x: 100, y: 112 }, pts: word(200, 100, 3) }], 6, 340, o()), null);
{
  const far = word(500, 100, 3), a = L.into([{ a: { x: 140, y: 112 }, pts: far }], 6, 340, o())[0];
  check('room for it: it comes in as big as it was, no further than it has to', [box2(a), a.map(s => s.k)], [[286, 100, 340, 124], [1, 1, 1]]);
  const wide = word(500, 100, 12), b = L.into([{ a: { x: 140, y: 112 }, pts: wide }], 6, 340, o())[0];
  check('not room enough: up to the words, and smaller by what is still over', [box2(b)[0], box2(b)[2], r1(b[0].k * 100)], [168, 340, r1(17200 / 234)]);
  check('...each line of writing about its own middle, its shape kept', [r1((box2(b)[1] + box2(b)[3]) / 2), Math.abs((box2(b)[3] - box2(b)[1]) / 24 - b[0].k) < 0.01], [112, true]);
  const huge = word(500, 100, 60), c = L.into([{ a: { x: 140, y: 112 }, pts: huge }], 6, 340, o())[0];
  check('never under three tenths while the page can hold that: then over the words, not off the page', [L.into([{ a: { x: 140, y: 112 }, pts: word(500, 100, 40) }], 6, 340, o())[0][0].k, box2(L.into([{ a: { x: 140, y: 112 }, pts: word(500, 100, 40) }], 6, 340, o())[0])[2]], [0.3, 340]);
  check('...and smaller still on a page too narrow for even that', [box2(c)[0] >= 5.9, box2(c)[2] <= 340.1, c[0].k < 0.3], [true, true, true]);
}
{
  const a = L.into([{ a: { x: 200, y: 112 }, pts: word(-120, 100, 3) }], 60, 600, o([[180, 300, 100, 124]]))[0];
  check('off the left, the same the other way', [box2(a)[0], a[0].k], [60, 1]);
  const b = L.into([{ a: { x: 200, y: 112 }, pts: word(-300, 100, 12) }], 60, 600, o([[180, 300, 100, 124]]))[0];
  check('...up to the words on its right', [box2(b)[0], box2(b)[2], b[0].k < 1], [60, 172, true]);
}
check('the words of other lines are no matter', box2(L.into([{ a: { x: 100, y: 192 }, pts: word(500, 182, 12, 20) }], 6, 340, o())[0])[0], 128);
check('nor words outside the edges: the next column\'s', box2(L.into([{ a: { x: 100, y: 112 }, pts: word(560, 100, 12) }], 6, 340, o(ROWS.concat([[400, 520, 100, 124]])))[0])[0], 168);

section('2. A bracket still holds its lines, and a tall h is only a letter');
{
  const pts = [bracket(400, 95, 250)].concat(word(440, 110, 9), word(440, 190, 7)), a = L.into([{ a: { x: 30, y: 112, to: [30, 232] }, pts }], 6, 340, o())[0];
  const br = box(a[0]), one = box2(a.slice(1, 10)), two = box2(a.slice(10));
  check('the bracket is as tall as it was, beside the longest line', [br[1], br[3], br[0] >= 187.9], [95, 250, true]);
  check('...what is written next to it still next to it, inside the page', [one[0] > br[2], one[2] <= 340, one[2] - one[0] < 174], [true, true, true]);
  check('...and each of its lines still beside the words it was beside', [r1((one[1] + one[3]) / 2), r1((two[1] + two[3]) / 2)], [122, 202]);
  const h = [[[500, 60], [505, 135]]].concat(word(520, 95, 5, 40)), b = L.into([{ a: { x: 140, y: 112 }, pts: h.concat(word(640, 95, 8, 40)) }], 6, 340, o())[0];
  check('a tall letter goes smaller with its word', Math.abs((box(b[0])[3] - box(b[0])[1]) / 75 - b[0].k) < 0.01 && b[0].k < 1);
}

section('3. What is drawn over the words stays on them');
{
  const a = L.into([{ a: { x: 300, y: 112 }, pts: [ring(250, 80, 500, 150)] }], 6, 340, o())[0][0];
  check('a ring keeps its height and its near side; its far side comes in', [box(a), a.k], [[250, 80, 340, 150], 1]);
  const arrow = [[60, 112], [420, 170], [150, 232]], b = L.into([{ a: { x: 60, y: 112, to: [150, 232] }, pts: [arrow] }], 6, 340, o())[0][0];
  check('an arrow still runs from the one word to the other, its bend brought in', [b.pts[0], b.pts[2], b.pts[1][0], b.pts[1][1]], [[60, 112], [150, 232], 340, 170]);
  const c = L.into([{ a: { x: 100, y: 112 }, pts: [ring(80, 95, 150, 130)].concat(word(420, 100, 6)) }], 6, 340, o())[0];
  check('a ring inside is left as it is when the writing with it is moved', [box(c[0]), c[1].k <= 1 && box2(c.slice(1))[2] <= 340 && box2(c.slice(1))[0] >= 158], [[80, 95, 150, 130], true]);
}

section('4. Drawings side by side keep out of each other\'s way');
{
  const g = [{ a: { x: 100, y: 112 }, pts: [bracket(420, 95, 250)] }, { a: { x: 160, y: 152 }, pts: word(450, 140, 9) }], a = L.into(g, 6, 340, o());
  check('two that both run off come in together, as they stand, no smaller than the two of them need', [box(a[0][0])[2] < box2(a[1])[0], box2(a[1])[2] <= 340, a[0][0].k === a[1][0].k, Math.round(a[1][0].k * 100)], [true, true, true, 74]);
  const held = [{ a: { x: 160, y: 152 }, pts: [[[200, 135], [214, 150], [200, 168]]] }, { a: { x: 160, y: 152 }, pts: word(500, 140, 4) }], b = L.into(held, 6, 340, o());
  check('one in its place is gone round, and stays', [box(b[0][0]), box2(b[1])[0] >= 214, box2(b[1])[2]], [[200, 135, 214, 168], true, 340]);
  const inWay = [{ a: { x: 160, y: 152 }, pts: [[[300, 135], [314, 150], [300, 168]]] }, { a: { x: 160, y: 152 }, pts: word(500, 140, 6) }], c = L.into(inWay, 6, 340, o());
  check('one in the way, with room behind it, comes in with the other', [box(c[0][0])[2] < 300, box(c[0][0])[2] < box2(c[1])[0], c[1][0].k > 0.45], [true, true, true]);
  const byWords = [{ a: { x: 160, y: 152 }, pts: [[[186, 135], [200, 150], [186, 168]]] }, { a: { x: 160, y: 152 }, pts: word(500, 140, 24) }], d = L.into(byWords, 6, 240, o());
  check('...but not one that stands by the words: moving it makes no room', box(d[0][0]), [186, 135, 200, 168]);
}

section('5. Pages made up at random');
{
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, N = 4000;
  let out = 0, shape = 0, over = 0, big = 0;
  for (let i = 0; i < N; i++) {
    const R = 200 + rnd() * 600, W = R + rnd() * 900, rows = Array.from({ length: 6 }, (_, k) => [20, 20 + rnd() * (R - 60), 100 + k * 40, 124 + k * 40]);
    const G = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => {
      const y = 90 + rnd() * 240, x = rnd() * W, a = { x: 20 + rnd() * (R - 60), y: y + 10 };
      const kind = Math.floor(rnd() * 4), pts = kind === 0 ? word(x, y, 1 + Math.floor(rnd() * 14)) : kind === 1 ? [bracket(x, y, y + 60 + rnd() * 160)] : kind === 2 ? [ring(a.x - rnd() * 300, y - 20, a.x + rnd() * 500, y + 40)] : word(x - 300, y, 5).concat([bracket(x, y, y + 90)]);
      return { a, pts };
    });
    const got = L.into(G, 6, R, o(rows));
    if (!got) { if (G.some(g => g.pts.some(p => { const b = L.bbox(p); return b[0] < 5.4 || b[2] > R + 0.6; }))) out++; continue; }
    got.forEach((g, gi) => g.forEach((s, si) => {
      const b = L.bbox(s.pts), was = L.bbox(G[gi].pts[si]);
      if (!(b[0] >= 5.4 && b[2] <= R + 0.6)) out++;
      if (s.pts.length !== G[gi].pts[si].length || s.pts.some(q => !isFinite(q[0]) || !isFinite(q[1]))) shape++;
      if (b[3] - b[1] > was[3] - was[1] + 0.01) over++;
      if (!(s.k > 0 && s.k <= 1)) big++;
    }));
  }
  check(N + ' pages: every stroke inside, whole, no taller and no bigger than it was drawn', [out, shape, over, big], [0, 0, 0, 0]);
}
check('the pen is finer on what is made smaller, never a hair, never thicker', [L.pen(4, 1), L.pen(4, 0.5), L.pen(4, 0.1), L.pen(2, 0.3), L.pen(1, 0.3), L.pen('7', 0.5), L.pen(undefined, 1)], [4, 2, 1.6, 1.2, 1, 3.5, 4]);

section('6. The song view: every drawing of a card, links too');
{
  const painted = [], cv = { style: {}, getContext: () => ({ setTransform() {}, clearRect() {} }) }, card = { clientWidth: 346, clientHeight: 900, querySelector: s => s === 'canvas.sbm-marks' ? cv : null };
  const boxes = { tok: { kind: 'token', x: 90, y: 100, w: 20, h: 24 }, 'a>b': { kind: 'link', P: [30, 112], Q: [30, 232], L: 120, cos: 0, sin: 1 } };
  const marks = [{ id: 1, anchor: 'tok', tool: 'w', width: 4, points: [[18, 0], [40, 0.4]] }, { id: 2, anchor: 'a>b', tool: 'w', width: 4, points: [[0, -4], [1, -4.2]] }, { id: 3, anchor: 'tok', tool: 'w', width: 4, points: [[-0.5, 0], [0.5, 0]] }];
  const paint = new Function('window', '_sbmCardSong', '_sbBaseSongId', '_sbmGlowDraw', '_sbmMarksOf', '_sbmCardScale', '_sbmDraw', '_sbmMarkFrame', '_sbmMarkFromLocal', '_sbmMarkOrigin', '_sbmInkBeside', '_sbmMarkMine', '_sbmMarkStroke',
    [fn('_sbmMarkBBox'), fn('_sbmMarksInto'), fn('_sbmMarkPen'), fn('_sbmMarksPaint')].join('\n') + '\n_sbmMarksPaint(arguments[13]);');
  paint({ devicePixelRatio: 1 }, () => null, () => '', () => {}, () => marks, () => 1, null, (c, k) => boxes[k], (b, f) => b.kind === 'link' ? [b.P[0] - f[1] * b.L, b.P[1] + f[0] * b.L] : [b.x + b.w / 2 + f[0] * b.w, b.y + b.h / 2 + f[1] * b.w],
    b => [b.x + b.w / 2, b.y + b.h / 2], () => o(), () => true, (g, pts, c, w) => painted.push({ pts, w }), card);
  check('nothing painted past the card\'s edge, a drawing between two words included', painted.map(p => { const b = L.bbox(p.pts); return b[0] >= 5.9 && b[2] <= 340.1; }), [true, true, true]);
  check('...a mark on its word where it was; the pen finer on the smaller', [box(painted[2]), painted[2].w, painted[0].w < 4], [[90, 112, 110, 112], 4, true]);
  check('...and the rubber finds them where they are', cv.__laid.map(l => l.pts === painted[cv.__laid.indexOf(l)].pts), [true, true, true]);
}

// ---- a printed page, as a small document ----
class El {
  constructor(tag, cls, rect, attrs) { this.tagName = tag; this.cls = (cls || '').split(' ').filter(Boolean); this.rect = rect; this.at = attrs || {}; this.kids = []; this.parentNode = null; this.classList = { contains: c => this.cls.includes(c) }; this.style = {}; }
  add(...k) { k.forEach(c => { c.parentNode = this; this.kids.push(c); }); return this; }
  removeChild(c) { this.kids = this.kids.filter(k => k !== c); c.parentNode = null; }
  getAttribute(k) { return this.at[k] == null ? null : this.at[k]; }
  setAttribute(k, v) { this.at[k] = String(v); }
  getBoundingClientRect() { const [l, t, w, h] = this.rect || [0, 0, 0, 0]; return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }; }
  is(sel) { sel = sel.trim(); if (sel === '.sp-2c > div') return !!this.parentNode && this.parentNode.cls.includes('sp-2c'); const m = /^\[([\w-]+)="(.*)"\]$/.exec(sel); if (m) return this.at[m[1]] === m[2]; return sel[0] === '.' ? this.cls.includes(sel.slice(1)) : this.tagName === sel; }
  all() { return this.kids.reduce((a, k) => a.concat(k, k.all()), []); }
  querySelectorAll(sel) { return this.all().filter(e => sel.split(',').some(s => e.is(s))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { for (let e = this; e; e = e.parentNode) if (e.is(sel)) return e; return null; }
  contains(x) { for (; x; x = x.parentNode) if (x === this) return true; return false; }
  get previousElementSibling() { const k = this.parentNode.kids, i = k.indexOf(this); return k[i - 1] || null; }
  get nextElementSibling() { const k = this.parentNode.kids, i = k.indexOf(this); return k[i + 1] || null; }
}
// A song on a page 794 wide, in two columns, a word 10 wide and a square svg on it.
function page() {
  const song = new El('div', 'sp-song', [0, 0, 794, 1123]), wrap = new El('div', 'sp-lyrics-wrap', [0, 0, 794, 900]), row = new El('div', 'sp-2c', [50, 100, 694, 600]);
  const A = new El('div', '', [50, 100, 333, 600]), B = new El('div', '', [411, 100, 333, 600]);
  song.add(wrap.add(row.add(A, B)));
  const tok = (col, x, y, id) => { const t = new El('span', 'sb-mark-tok', [x, y, 10, 20], id ? { 'data-mk': id, 'data-mk-o': 'c' } : {}); col.add(t); return t; };
  const on = (t, k, pts, w) => { const s = new El('svg', 'sb-mark-svg sb-mark-svg--sq', [t.rect[0], t.rect[1] + 5, 10, 10], { 'data-k': k }); s.add(new El('polyline', '', null, { points: pts, 'stroke-width': w || '4' })); t.add(s); return s; };
  const link = (host, k, a, b, pts, d) => { const s = new El('svg', 'sb-mark-svg sb-mark-link', host.rect, { 'data-k': k, 'data-a': a, 'data-b': b }); if (d) s.at['data-d'] = d; s.add(new El('polyline', '', null, { 'data-pts': pts, points: '', 'stroke-width': '4' })); host.add(s); return s; };
  const doc = { querySelectorAll: s => [song].filter(e => e.is(s)), defaultView: { getComputedStyle: () => ({ fontSize: '18.67px' }) }, createTreeWalker: () => ({ nextNode: () => null }), createRange: () => ({}) };
  song.ownerDocument = wrap.ownerDocument = doc;
  // where a stroke is on the page, from its own points
  const px = s => { const p = s.kids[0], r = s.rect, h = s.parentNode.rect; return p.at.points.split(' ').map(t => t.split(',').map(Number)).map(q => s.cls.includes('sb-mark-link') ? [h[0] + q[0], h[1] + q[1]] : [r[0] + q[0] * r[2], r[1] + q[1] * r[3]]); };
  return { song, wrap, A, B, tok, on, link, doc, px };
}
section('7. The printed page');
{
  const p = page(), right = p.on(p.tok(p.B, 640, 200), 'k1', '6,0.5 28,0.5'), right2 = p.on(p.B.kids[0], 'k1', '30,0 60,1');
  const left = p.on(p.tok(p.A, 300, 300), 'k2', '4,0.5 20,0.5'), fine = p.on(p.tok(p.A, 100, 400), 'k3', '-0.5,0.5 2,0.5');
  L.ink(p.doc);
  const b = L.bbox(p.px(right).concat(p.px(right2))), l = L.bbox(p.px(left)), f = L.bbox(p.px(fine));
  check('the right column\'s inside the paper, 18 from its edge', [b[2] <= 776.1, b[0] >= 397], [true, true]);
  check('the left column\'s short of the right one\'s words', [r1(l[2]), l[0] > 100], [397, true]);
  check('both strokes of a drawing by the one scale', [right.kids[0].at['stroke-width'] === right2.kids[0].at['stroke-width'], +right.kids[0].at['stroke-width'] < 4], [true, true]);
  check('one that fits is where it was, its pen as it was', [f.map(r1), fine.kids[0].at['stroke-width']], [[95, 410, 120, 410], '4']);
  const once = [right, right2, left, fine].map(s => s.kids[0].at.points + s.kids[0].at['stroke-width']);
  L.ink(p.doc); L.ink(p.doc);
  check('done again it comes out the same: from the stroke\'s own points', [right, right2, left, fine].map(s => s.kids[0].at.points + s.kids[0].at['stroke-width']), once);
  const q = page(), qr = q.on(q.tok(q.B, 640, 200), 'k1', '6,0.5 28,0.5');
  new Function('document', L.js())(q.doc);
  check('the page sent to the printer carries the same step, whole in itself', [L.bbox(q.px(qr))[2] <= 776.1, /<\/script/i.test(L.js())], [true, false]);
}
{
  const p = page(); p.tok(p.A, 60, 200, 'm1'); p.tok(p.A, 60, 500, 'm2'); p.tok(p.B, 420, 150, 'm3'); p.tok(p.B, 430, 150, 'm4');
  const br = p.link(p.wrap, 'l1', 'm1', 'm2', '0,-1.4 0.5,-1.5 1,-1.4'), lost = p.link(p.wrap, 'l2', 'm1', 'gone', '0,0 1,0');
  const arrow = p.link(p.wrap, 'l3', 'm1', 'm3', '0,0 0.5,0.1 1,0', '0,900'), split = p.link(p.wrap, 'l4', 'm2', 'm3', '0,-1 0.5,-1.1 1,-1', '0,400');
  L.ink(p.doc);
  const b = L.bbox(p.px(br)), a = p.px(arrow), s = L.bbox(p.px(split));
  check('a bracket kept between two lines: as tall as they are apart, inside its column', [r1(b[1]), r1(b[3]), b[2] <= 397.1], [210, 510, true]);
  check('one with an end that did not print is taken out', p.wrap.kids.includes(lost), false);
  check('an arrow from one column to the other runs between its words', [a[0].map(r1), a[2].map(r1)], [[65, 210], [425, 160]]);
  check('a bracket whose lines are in two columns goes beside those in the first, down to its foot', [r1(s[1]), r1(s[3]), s[2] <= 397.1], [510, 700, true]);
}
{
  const parts = [0, 1, 2, 3, 4].map(i => { const el = new El('div', '', [50, 100 + i * 60, 333, 58]); return { el, gap: i === 1 ? 14 : 0 }; }), song = new El('div', 'sp-song', [0, 0, 794, 1123]);
  parts.forEach(p => song.add(p.el));
  const svg = (host, k, rect) => { const s = new El('svg', 'sb-mark-svg', [0, 0, 1, 1], { 'data-k': k }); s.add(new El('polyline', '', rect)); host.add(s); };
  svg(parts[1].el, 'box', [40, 165, 200, 3]); svg(parts[2].el, 'box', [40, 300, 200, 45]); svg(parts[4].el, 'word', [60, 345, 30, 20]);
  check('a drawing holds the lines all its strokes go down, not one it grazes', L.binds(song, parts), [[1, 3, false]]);
  L.ties(song, parts);
  check('...no column ends between them', parts.map(p => !!p.tie), [false, false, true, true, false]);
  parts[0].el.add(new El('span', '', [50, 100, 10, 20], { 'data-mk': 'x' })); parts[4].el.add(new El('span', '', [60, 340, 10, 20], { 'data-mk': 'y' }));
  const l = new El('svg', 'sb-mark-svg sb-mark-link', [0, 0, 1, 1], { 'data-a': 'x', 'data-b': 'y' }); song.add(l);
  check('one kept between two words holds from the one to the other, and the way between is noted', [L.binds(song, parts)[0], l.at['data-d']], [[0, 4, true], '10,240']);
}
{
  const u = (h, stz, tie) => ({ h, stz: !!stz, gap: stz ? 14 : 0, tie: !!tie });
  const eight = t => [u(100, 1), u(100), u(100), u(100), u(100, 1), u(100, 0, t), u(100, 0, t), u(100, 0, t)];
  check('a column ends before a drawing\'s lines, though a stanza starts among them', [L.fill([u(100, 1), u(100), u(100), u(100, 1, 1), u(100, 0, 1), u(100)], 0, 420), L.fill([u(100, 1), u(100), u(100), u(100, 1), u(100), u(100)], 0, 420)], [2, 3]);
  check('...and where there is no such place, at the stanza', L.fill([u(100, 1), u(100, 0, 1), u(100, 0, 1), u(100, 1, 1), u(100, 0, 1), u(100, 0, 1)], 0, 420), 3);
  check('two even columns part where no drawing is', [L.split([u(100, 1), u(100), u(100, 0, 1), u(100, 0, 1), u(100), u(100)], 0, 900), L.split([u(100, 1), u(100), u(100), u(100), u(100), u(100)], 0, 900)], [4, 3]);
  check('with no drawing nothing about the columns changes', JSON.stringify(L.plan(eight(false), 450, 450, 9)) === JSON.stringify(L.plan(eight(false).map(x => ({ h: x.h, stz: x.stz, gap: x.gap })), 450, 450, 9)));
  const cols = fn('_sbPgCols'), song = fn('_sbPgSong');
  check('never a page more for a drawing: in columns, and on whole pages', [/if \(bare\.pages < plan\.pages\) plan = bare;/.test(cols), /if \(less\.length < cuts\.length\) cuts = less;/.test(song)], [true, true]);
}
check('each stroke carries the name of the drawing it is part of', ['_sbMarkPrintLink', '_sbMarksInjectScore', '_sbMarksInjectLyrics'].map(n => /_sbMarkPut\(/.test(fn(n))).concat(/setAttribute\('data-k', String\(m\.anchor/.test(fn('_sbMarkPut'))), [true, true, true, true]);
check('the pages in the window and the printed page both take the step', [/_sbPgInk\(doc\);/.test(fn('_sbPgLay')), /_sbPgInkJs\(\) \+ 'window\.print\(\)/.test(fn('_sbPgPaper'))], [true, true]);

section('8. While drawing on a computer, where a phone and the page end');
{
  const desk = { W: 1052, left: 27, n: 1, cw: 1000, gap: 0, em: 22, k: 0.757, page: 726 }, e = L.edges(desk)[0];
  check('a phone\'s edge, and the page\'s, from where the words start', [Math.round(e.phone), Math.round(e.page), e.l, e.end], [390, 986, 27, 1052]);
  check('a card as narrow as a phone has none', L.edges({ W: 346, left: 17, n: 1, cw: 312, gap: 0, em: 19.5, k: 0.85, page: 726 }), []);
  check('a page wider than the card is not drawn', L.edges(Object.assign({}, desk, { W: 700 }))[0].page, 0);
  check('two columns, an edge in each, and no page\'s', L.edges(Object.assign({}, desk, { n: 2, cw: 480, gap: 31 })).map(q => [Math.round(q.phone), q.page]), [[390, 0], [901, 0]]);
  check('the paper\'s narrower column, when it is the nearer', Math.round(L.edges(Object.assign({}, desk, { em: 40, k: 1 }))[0].phone), 374);
  const E = [e], rows = [[27, 300, 100, 124], [27, 600, 200, 224]];
  check('writing past the page', L.past(E, [900, 100, 1000, 124], rows), 'page');
  check('...past a phone\'s edge, in the empty space', L.past(E, [500, 100, 560, 124], rows), 'phone');
  check('...over long words, which it goes with: nothing said', L.past(E, [500, 200, 560, 224], rows), '');
  check('...this side of both: nothing', [L.past(E, [320, 100, 380, 124], rows), L.past([], [900, 100, 1000, 124], rows)], ['', '']);
  check('in the second column, by its own edge', L.past([{ l: 27, end: 538, phone: 390, page: 0 }, { l: 538, end: 1052, phone: 901, page: 0 }], [700, 100, 760, 124], [[538, 690, 100, 124]]), '');
}
{
  const card = { kids: [], get firstElementChild() { return this.kids[0] || null; }, appendChild(c) { this.kids.push(c); } };
  const D = { createElement: () => { const el = { className: '', setAttribute() {}, get nextElementSibling() { return null; }, remove() { card.kids = []; } }; el.classList = { contains: c => el.className === c }; return el; } };
  const run = draw => new Function('document', '_sbmDraw', '_sbmEdgesOf', fn('_sbmEdgePaint') + '\n_sbmEdgePaint(arguments[3]);')(D, draw, () => [{ l: 27, end: 1052, phone: 390, page: 986 }], card);
  run(null); const before = card.kids.length;
  run({}); const html = card.kids[0] ? card.kids[0].innerHTML : '';
  check('the lines come with the pen, each saying what ends there', [before, card.kids.length, /left:390px;width:596px/.test(html), /Phones and 2 columns end here/.test(html), /is-tight" style="left:986px/.test(html), /The page ends here/.test(html)], [0, 1, true, true, true, true]);
  run({}); check('...one set of them, however often the card is painted', card.kids.length, 1);
  run(null); check('...and go when it is put away', card.kids.length, 0);
}
check('every paint of the drawings looks, Done takes them off, and their coming is no change to the words', [/_sbmEdgePaint\(c\); _sbmMarksPaint\(c\);/.test(fn('_sbmMarksPaintAll')), /_sbmEdgePaint\(c\)/.test(fn('_sbmDrawEnd')), /t\.closest\('\.sbm-ir, \.sbm-pg, \.sbm-edge'\)/.test(SRC)], [true, true, true]);
check('a stroke past an edge says so where it lands, and for longer', [/_sbmGlowShow\(live\.card, hit\.key, _sbmPast\(live\.card, pts\)\)/.test(fn('_sbmDrawUp')), /if \(text && G\.past\) text \+= .* _SBM_PAST\[G\.past\]/.test(fn('_sbmGlowDraw')),
  new Function(fn('_sbmGlowAge') + '\nvar n = Date.now(); return [_sbmGlowAge({ at: n - 1000, past: "page" }), _sbmGlowAge({ at: n - 3000, past: "page" }) >= 1500, _sbmGlowAge({ at: n - 1000 }) >= 1000];')()], [true, true, [0, true, true]]);
check('the lines take no press and lie under the pen', /\.sbm-edge \{ position: absolute; inset: 0; pointer-events: none; z-index: 3;/.test(SRC));

section('9. The Full Screen button');
{
  const bar = new Function('escapeHtml', '_sbmOrderBook', '_sbmInboxBadge', '_sbSaveSay', fn('_sbmTopBar') + '\nreturn _sbmTopBar("Service", {}, []);')(x => x, () => true, () => '', '');
  check('says so in words, and opens it', /<button class="sbm-btn sbm-top__fs" onclick="WO\.sbmFullScreen\(\)"[^>]*><i class="fa-solid fa-expand"><\/i><span>Full Screen<\/span><\/button>/.test(bar));
  check('...the words not the kind a narrow bar hides', /class="lbl">Full Screen/.test(bar), false);
  check('...bright purple, white on it', /\.sbm-top \.sbm-top__fs \{[^}]*background: #9333ea;[^}]*color: #fff;/.test(SRC));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
