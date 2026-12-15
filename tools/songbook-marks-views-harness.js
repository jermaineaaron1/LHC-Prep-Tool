'use strict';
// Harness for the drawn remarks across the Songbook's two words views
// (2026-12-15, gotcha 160). The operator, with two screenshots of "O Come
// All Ye Faithful": drawings made in Chords + Lyrics were not in Lyrics --
// "The Chords + Lyrics and Lyrics only part doesn't match in their changes
// in terms of annotations".
//
// Every one of the song's seven strokes was kept against a CHORD
// (l:51/w:2, the "Dm C G C" line over "Jesus, to thee be all glory giv'n"):
// a stroke drawn in the chords' row is nearest a chord. Lyrics keeps the
// chord lines in the card but hides them, so their tokens measure nothing
// and the strokes were not drawn. A chord not shown now stands in at the
// letter it sits over (_sbmChordStandIn), as big as it is drawn where it
// shows; the same holds for Choir with the chords off. Nothing stored
// changes.
//
// The real anchor code is RUN -- _sbmMarkBox, _sbmMarkFrame,
// _sbmMarkTokensAt, _sbmMarkChoose, _sbmMarkAnchorFor, _sbmStampAnchors,
// _sbvChordSpans, _sbvFitPlace, _sbmTextPx -- over a small DOM that lays
// out text: each text node knows where each of its letters is, a hidden
// element measures nothing (as display: none does), and a range or a tree
// walker reads them as a browser's do. Both views are built from the same
// lines of the song as that service sings it (in F), and the strokes are
// the ones stored for it.
//
// USAGE
//   node tools/songbook-marks-views-harness.js
//   node tools/songbook-marks-views-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

// where each function of the page's modules starts: one pass, the first of a name
const AT = {};
lines.forEach((l, i) => { const m = /^  function ([\w$]+)\s*\(/.exec(l); if (m && !(m[1] in AT)) AT[m[1]] = i; });
function extractFn(name) {
  const startIdx = (name in AT) ? AT[name] : -1;
  if (startIdx < 0) throw new Error('function not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces while extracting: ' + name);
}
const FN = {};
const fn = n => (n in FN) ? FN[n] : (FN[n] = (() => { try { return extractFn(n); } catch (e) { return ''; } })());

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) { try { f(); } catch (e) { check(label, false, 'threw: ' + e.message); } }
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 0.01 : tol);

// ------------------------------------------------------------ a DOM that lays out text
//
// Letters are 0.6 of their font size wide, in every face: the canvas the
// app measures with (_sbmTextPx) is given the same rule, so what is
// measured and what is laid out agree, as they do in a browser.
const CW = 0.6;
const ZERO = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
function R(left, top, width, height) { return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }; }

function Text(v) { this.nodeType = 3; this.nodeValue = String(v); this.parentNode = null; this.__rects = null; }
Object.defineProperty(Text.prototype, 'textContent', { get() { return this.nodeValue; } });

function parseSel(sel) {
  return sel.split(',').map(part => part.trim().split(/\s+/).map(comp => {
    const m = /^([a-z]+)?(#[\w-]+)?((?:\.[\w-]+)*)(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i.exec(comp);
    if (!m) throw new Error('unsupported selector: ' + comp);
    return { tag: m[1] ? m[1].toUpperCase() : null, id: m[2] ? m[2].slice(1) : null, cls: m[3] ? m[3].slice(1).split('.') : [], attr: m[4] || null, val: m[5] };
  }));
}
function El(tag, cls, attrs) {
  this.nodeType = 1; this.tagName = (tag || 'div').toUpperCase(); this.childNodes = []; this.parentNode = null;
  this._attrs = Object.assign({}, attrs || {}); this.style = {}; this.__rect = null; this.__fs = null; this.__hidden = false;
  const set = new Set(String(cls || '').split(/\s+/).filter(Boolean));
  this.classList = { contains: c => set.has(c), add: c => set.add(c), remove: c => set.delete(c), toggle: (c, on) => { const w = arguments.length > 1 ? !!on : !set.has(c); if (w) set.add(c); else set.delete(c); return w; }, _set: set };
}
El.prototype.getAttribute = function(n) { return Object.prototype.hasOwnProperty.call(this._attrs, n) ? this._attrs[n] : null; };
El.prototype.setAttribute = function(n, v) { this._attrs[n] = String(v); };
El.prototype.hasAttribute = function(n) { return Object.prototype.hasOwnProperty.call(this._attrs, n); };
El.prototype.appendChild = function(c) { c.parentNode = this; this.childNodes.push(c); return c; };
Object.defineProperty(El.prototype, 'children', { get() { return this.childNodes.filter(c => c.nodeType === 1); } });
Object.defineProperty(El.prototype, 'nextElementSibling', { get() { if (!this.parentNode) return null; const s = this.parentNode.children, i = s.indexOf(this); return s[i + 1] || null; } });
Object.defineProperty(El.prototype, 'previousElementSibling', { get() { if (!this.parentNode) return null; const s = this.parentNode.children, i = s.indexOf(this); return i > 0 ? s[i - 1] : null; } });
Object.defineProperty(El.prototype, 'textContent', { get() { return this.childNodes.map(c => c.textContent).join(''); } });
Object.defineProperty(El.prototype, 'innerHTML', {
  get() { return ''; },
  // Enough of HTML for what the app writes into a chord line: text and
  // spans with a class and a column, entities decoded.
  set(html) {
    this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = [];
    const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const re = /<span([^>]*)>([^<]*)<\/span>|([^<]+)/g; let m;
    while ((m = re.exec(String(html)))) {
      if (m[3] != null) { this.appendChild(new Text(dec(m[3]))); continue; }
      const attrs = {}, ar = /([\w-]+)="([^"]*)"/g; let a, cls = '';
      while ((a = ar.exec(m[1]))) { if (a[1] === 'class') cls = a[2]; else attrs[a[1]] = a[2]; }
      const sp = new El('span', cls, attrs); sp.appendChild(new Text(dec(m[2]))); this.appendChild(sp);
    }
  }
});
El.prototype._matches = function(c) {
  if (c.tag && this.tagName !== c.tag) return false;
  if (c.id && this.getAttribute('id') !== c.id) return false;
  for (const k of c.cls) if (!this.classList.contains(k)) return false;
  if (c.attr) { if (c.val === undefined) { if (!this.hasAttribute(c.attr)) return false; } else if (this.getAttribute(c.attr) !== c.val) return false; }
  return true;
};
El.prototype._matchesChain = function(chain) {
  if (!this._matches(chain[chain.length - 1])) return false;
  let i = chain.length - 2, n = this.parentNode;
  while (i >= 0 && n && n.nodeType === 1) { if (n._matches(chain[i])) i--; n = n.parentNode; }
  return i < 0;
};
El.prototype._all = function() { const out = []; (function walk(n) { n.childNodes.forEach(c => { if (c.nodeType === 1) { out.push(c); walk(c); } }); })(this); return out; };
El.prototype.querySelectorAll = function(sel) { const chains = parseSel(sel); return this._all().filter(n => chains.some(ch => n._matchesChain(ch))); };
El.prototype.querySelector = function(sel) { return this.querySelectorAll(sel)[0] || null; };
El.prototype.closest = function(sel) { const chains = parseSel(sel); let n = this; while (n && n.nodeType === 1) { if (chains.some(ch => n._matchesChain(ch))) return n; n = n.parentNode; } return null; };
El.prototype.contains = function(o) { while (o) { if (o === this) return true; o = o.parentNode; } return false; };
function hiddenUp(n) { while (n) { if (n.nodeType === 1 && (n.__hidden || n.style.display === 'none')) return true; n = n.parentNode; } return false; }
El.prototype.getBoundingClientRect = function() {
  if (hiddenUp(this)) return ZERO;
  if (this.__rect) return this.__rect;
  // else the box round what it holds
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  (function walk(n) {
    n.childNodes.forEach(c => {
      if (c.nodeType === 3) (c.__rects || []).forEach(q => { if (q && q.height > 0) { l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } });
      else if (!hiddenUp(c)) { if (c.__rect) { l = Math.min(l, c.__rect.left); t = Math.min(t, c.__rect.top); r = Math.max(r, c.__rect.right); b = Math.max(b, c.__rect.bottom); } else walk(c); }
    });
  })(this);
  return l === Infinity ? ZERO : R(l, t, r - l, b - t);
};
Object.defineProperty(El.prototype, 'offsetParent', { get() { return hiddenUp(this) ? null : (this.parentNode || {}); } });
Object.defineProperty(El.prototype, 'offsetWidth', { get() { return this.__ow != null ? this.__ow : this.getBoundingClientRect().width; } });
Object.defineProperty(El.prototype, 'clientWidth', { get() { return this.getBoundingClientRect().width; } });

function Range() { this.n = null; this.a = 0; this.b = 0; }
Range.prototype.setStart = function(n, o) { this.n = n; this.a = o; };
Range.prototype.setEnd = function(n, o) { this.b = o; };
Range.prototype._rects = function() {
  if (!this.n || hiddenUp(this.n.parentNode)) return [];
  return (this.n.__rects || []).slice(this.a, this.b).filter(q => q && q.height > 0);
};
Range.prototype.getBoundingClientRect = function() {
  const q = this._rects(); if (!q.length) return ZERO;
  const l = Math.min(...q.map(x => x.left)), t = Math.min(...q.map(x => x.top)), r = Math.max(...q.map(x => x.right)), b = Math.max(...q.map(x => x.bottom));
  return R(l, t, r - l, b - t);
};
Range.prototype.getClientRects = function() { const q = this._rects(); return q.length ? [this.getBoundingClientRect()] : []; };

function makeDocument() {
  return {
    createElement: tag => {
      if (tag === 'canvas') return { getContext: () => ({ font: '', measureText(t) { const px = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 16])[1]); return { width: String(t).length * px * CW }; } }) };
      return new El(tag, '');
    },
    createRange: () => new Range(),
    createTreeWalker: (root) => {
      const list = []; (function walk(n) { n.childNodes.forEach(c => { if (c.nodeType === 3) list.push(c); else walk(c); }); })(root);
      let i = -1; return { nextNode: () => (++i < list.length ? list[i] : null) };
    }
  };
}
// The stylesheet's one rule that matters here: a chord's span is set at
// 13px wherever it is (#sbmRoot .sbv-serif .sbv-ch), its line hidden or not.
function getComputedStyle(el) {
  if (el.classList && el.classList.contains('sbv-ch') && el.closest && el.closest('.sbv-serif')) return { fontSize: '13px', fontStyle: 'normal', fontWeight: '700', fontFamily: 'Poppins', letterSpacing: 'normal' };
  let n = el; while (n && n.__fs == null) n = n.parentNode;
  return { fontSize: (n ? n.__fs : 16) + 'px', fontStyle: 'normal', fontWeight: '700', fontFamily: 'serif', letterSpacing: 'normal' };
}

// A text node with each letter placed: from x0, cw apart, at top; with
// breaks (the offsets a row starts at), the rows after the first are rowH
// lower and indented.
function T(text, x0, top, cw, h, breaks, indent) {
  const t = new Text(text); t.__rects = [];
  let row = 0, rowStart = 0;
  for (let i = 0; i < text.length; i++) {
    if (breaks && breaks[row] === i) { row++; rowStart = i; }
    const x = x0 + (row ? (indent || 0) : 0) + (i - rowStart) * cw;
    t.__rects.push(R(x, top + row * h, cw, h));
  }
  return t;
}

// ------------------------------------------------------------ the app's own code
const NAMES = ['_sbmKeyParts', '_sbmMarkBaseEl', '_sbmTokenRects', '_sbmChordTokens', '_sbmMarkRow', '_sbmCardScale', '_sbmMarkBox',
  '_sbmChordStandIn', '_sbmChordCols', '_sbmCharRect', '_sbmStandInRel', '_sbmMarkFrame', '_sbmLinkFrame', '_sbmMarkOrigin',
  '_sbmMarkUnits', '_sbmMarkFromLocal', '_sbmMarkPoint', '_sbmMarkBoxes', '_sbmMarkNearest', '_sbmMarkTokensAt', '_sbmMarkGap',
  '_sbmMarkTokenNear', '_sbmMarkChoose', '_sbmMarkRinged', '_sbmMarkAnchorFor', '_sbmMarkBBox', '_sbmMarkClosed', '_sbmMarkLinkEnds',
  '_sbmBoxesNear', '_sbmBoxUnion', '_sbmMarkAlong', '_sbmStampAnchors', '_sbmTextPx', '_sbvChordSpans', '_sbvFitPlace'];
const missing = NAMES.filter(n => !fn(n));
check('the anchor code is all there, the stand-in for a chord not shown included', !missing.length, 'missing: ' + missing.join(', '));
const BODY = NAMES.map(fn).join('\n');
const LOG = [];
const A = new Function('document', 'getComputedStyle', 'NodeFilter', 'LOG',
  'var _sbmFitCtx = null;\n' +
  'function escapeHtml(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\'/g, "&#39;"); }\n' +
  'function _sbvWrap(l, c) { LOG.push("wrap " + l.textContent + (c ? " over chords" : "")); }\n' +
  'function _sbvPlace() { LOG.push("place"); }\n' +
  'function _sbmMarkFrac() { return [0, 0]; }\n' +
  BODY + '\nreturn { ' + NAMES.filter(n => fn(n)).map(n => n + ': ' + n).join(', ') + ' };')(makeDocument(), getComputedStyle, { SHOW_TEXT: 4 }, LOG);

// ------------------------------------------------------------ the song, as the service sings it
// The copy's lines 46 to 67, in F (the copy sings two steps down from G).
const SONG = [
  '[Verse 3]',
  'F             C', 'Yea, Lord, we greet Thee,',
  'F               C', 'Born this happy morning,',
  'Dm        C           G     C', "Jesus, to thee be all glory giv'n",
  '',
  'F           Bb F', 'Word of the Father, ',
  'Dm     Bb       C', 'now in flesh appearing;',
  '[Chorus]',
  '',
  '  F', 'O come, let us adore Him,',
  '  F            Dm    C', 'O come, let us adore Him,',
  '  Bb         Gm  C    Bb', 'O come, let us adore Him,',
  'F  C       F', 'Christ the Lord.',
  '[Intro]',
  'F  Bb  C  F',
  '[Ending]'
];
const BASE = 46;   // the copy's line 46 is this card's block 0
const kindOf = (t, i) => /^\[.*\]$/.test(t.trim()) ? 'head' : !t.trim() ? 'empty' : /^[\sA-G#bmsudi0-9/]+$/.test(t) && /[A-G]/.test(t) ? 'chord' : 'lyric';
const KINDS = SONG.map(kindOf);
const L = i => i - BASE;   // a stored line index, as this card counts it

// Layout: card at (100, 40); the words start at x 120. A lyric line is
// 19.5px (its letters 11.7 wide, its row 24 tall); a chord, 13px (7.8 wide)
// on a 17px row over its words' letters; a heading 22 tall, a blank 12.
const X0 = 120, LYR = 19.5, CHD = 13, CWL = LYR * CW, CWC = CHD * CW;
function card(mode, opts) {
  opts = opts || {};
  const nochords = mode === 'lyrics';
  const c = new El('div', 'sbm-card sbm-card--words'), ly = new El('div', 'sbm-lyrics sbv-serif' + (nochords ? ' sbm-lyrics--nochords' : ''), { id: 'sbmLyrics' });
  c.appendChild(ly); ly.__fs = 16;
  let y = 50;
  SONG.forEach((t, i) => {
    const k = KINDS[i];
    if (k === 'head') { const e = new El('div', 'wo-lyrics-section-header'); e.__fs = 9.5; e.appendChild(T(t, X0, y, 9.5 * CW, 22)); e.__rect = R(X0, y, 560, 22); ly.appendChild(e); y += 22 + 5; return; }
    if (k === 'empty') { const e = new El('div', 'wo-lyrics-empty-line'); e.__rect = R(X0, y, 560, 12); ly.appendChild(e); y += 12; return; }
    if (k === 'chord') {
      const e = new El('div', 'wo-lyrics-chord-line'); ly.appendChild(e);
      if (nochords) {
        // as the card is rendered: one text node; hidden. Its own size is
        // not a chord's -- only its spans are set as Chords + Lyrics sets them.
        e.__hidden = true; e.__fs = 16; e.appendChild(new Text(t)); return;
      }
      // Chords + Lyrics: each chord a span over the letter its column names
      e.__fs = 0; e.__rect = R(X0, y, 560, 17);
      let at = 0, m; const re = /\S+/g;
      while ((m = re.exec(t))) {
        if (m.index > at) { const sp = new Text(t.slice(at, m.index)); sp.__rects = []; e.appendChild(sp); }
        const s = new El('span', 'sbv-ch', { 'data-col': String(m.index) }); s.__fs = CHD;
        s.appendChild(T(m[0], X0 + m.index * CWL, y, CWC, 17)); e.appendChild(s);
        at = m.index + m[0].length;
      }
      if (at < t.length) { const sp = new Text(t.slice(at)); sp.__rects = []; e.appendChild(sp); }
      y += 17; return;
    }
    const e = new El('div', 'wo-lyrics-lyric-line'); e.__fs = LYR;
    const br = (opts.breaks || {})[i];
    const rows = br ? br.length + 1 : 1;
    e.appendChild(T(t, X0, y, CWL, 24, br, 0.8 * LYR)); e.__rect = R(X0, y, 560, 24 * rows);
    if (br) e.__sbvOffs = br.slice();
    ly.appendChild(e); y += 24 * rows + (nochords ? 4 : 2);
  });
  c.__rect = R(100, 40, 600, y - 40 + 20);
  if (opts.scale) { c.__ow = c.__rect.width / opts.scale; }
  A._sbmStampAnchors(c);
  // as _sbmRender does: the lines fitted before the drawings are painted.
  // (Chords + Lyrics is laid out above as _sbvPlace would, chord over letter.)
  if (nochords && !opts.noFit && A._sbvFitPlace) A._sbvFitPlace(ly);
  return c;
}
// the letter of block i at column col, as laid out in that card
const letter = (c, i, col) => { const el = c.querySelector('.sbm-lyrics').children[i]; return el.childNodes[0].__rects[col]; };
const mid = b => [b.x + b.w / 2, b.y + b.h / 2];
const cardXY = (c, q) => [q.left - c.__rect.left, q.top - c.__rect.top];

// ------------------------------------------------------------ 1. the card is counted the same in both views
console.log('\n1. One count of the lines in both views');
let BOTH, LYRICS;
run('the two cards', () => { BOTH = card('both'); LYRICS = card('lyrics'); });
if (BOTH && LYRICS) {
  const anchors = c => c.querySelector('.sbm-lyrics').children.map(e => e.getAttribute('data-anchor'));
  check('every block keeps its anchor in both views, the hidden chord lines too', JSON.stringify(anchors(BOTH)) === JSON.stringify(anchors(LYRICS)) && anchors(BOTH)[5] === 'l:5');
  check('the Lyrics view really hides the chord lines (they measure nothing)', LYRICS.querySelector('.wo-lyrics-chord-line').getBoundingClientRect().height === 0);
}

// ------------------------------------------------------------ 2. the stored strokes, drawn in both views
console.log('\n2. The drawings stored for this song, in Chords + Lyrics and in Lyrics');
// The seven strokes stored for "O Come All Ye Faithful" (2026-12-14), as
// their anchors and the ends of their points: every one on a chord.
const STROKES = [
  { anchor: 'l:51/w:2@gmxnab3b1hi7i', points: [[-15.2066, -7.1227], [5.3929, 7.8914]] },
  { anchor: 'l:51/w:2@gmxnab3b1hi7i', points: [[-9.2625, 8.5575], [1.396, -7.7376]] },
  { anchor: 'l:60/w:0>l:65/w:5@gmxnab4hlaoe3', points: [[0.0666, -0.0045], [0.9258, 0.0851]] },
  { anchor: 'l:60/w:0@gmxnab4hlaoe3', points: [[5.7256, 16.5143], [18.3079, -3.1456]] },
  { anchor: 'l:39/w:2@gmxnabafy83ps', points: [[15.2549, -2.0799], [22.1704, 3.3798]] }
];
// this card holds lines 46 to 67, so line 39's group is in the chorus above it, not here
const here = a => a.replace(/l:(\d+)/g, (_, n) => 'l:' + L(+n));
if (BOTH && LYRICS && A._sbmMarkFrame) {
  const SHOWN = STROKES.filter(s => !/l:39/.test(s.anchor));
  SHOWN.forEach(s => {
    const k = here(s.anchor);
    check('drawn in Chords + Lyrics: ' + s.anchor, !!A._sbmMarkFrame(BOTH, k));
    check('...and in Lyrics, where it was not', !!A._sbmMarkFrame(LYRICS, k));
  });
  // the chord the X over verse 3 is kept against: G over "glory" (column 22)
  const kb = here('l:51/w:2'), bB = A._sbmMarkFrame(BOTH, kb), bL = A._sbmMarkFrame(LYRICS, kb);
  if (bB && bL) {
    const gB = letter(BOTH, L(52), 22), gL = letter(LYRICS, L(52), 22);
    check('in Chords + Lyrics the chord is where it is drawn: over the g of "glory"', near(bB.x, gB.left - 100) && near(bB.w, CWC), JSON.stringify(bB));
    check('in Lyrics it stands in at that g: the same letter, as far along', near(bL.x, gL.left - 100), JSON.stringify(bL));
    check('...its centre on the row of "Jesus, to thee be all glory giv\'n"', (() => { const c = mid(bL), [, top] = cardXY(LYRICS, gL); return c[1] > top && c[1] < top + 24; })(), JSON.stringify(bL));
    check('...as wide as the chord is drawn, and the same size of em: the drawing keeps its size', near(bL.w, bB.w) && near(bL.em, bB.em), JSON.stringify([bL.w, bB.w, bL.em, bB.em]));
    check('...a token, so the drawing is kept about its centre as before', bL.kind === 'token');
    // the group's two strokes, through the real painter's arithmetic
    const draw = (b, s) => s.points.map(f => A._sbmMarkFromLocal(b, f, 'w'));
    const p1B = draw(bB, SHOWN[0]), p2B = draw(bB, SHOWN[1]), p1L = draw(bL, SHOWN[0]), p2L = draw(bL, SHOWN[1]);
    const shift = [p1L[0][0] - p1B[0][0], p1L[0][1] - p1B[0][1]];
    const same = [p1B, p2B].every((ps, j) => ps.every((q, i) => { const r = [p1L, p2L][j][i]; return near(r[0] - q[0], shift[0]) && near(r[1] - q[1], shift[1]); }));
    check('the X\'s two strokes come together in Lyrics, the same shape and size, only moved', same);
    check('...moved across by nothing: the letter is the chord\'s', near(shift[0], 0, 0.5));
  }
  // the chorus X: from the F over "O come" to "Him,"
  const lk = here('l:60/w:0>l:65/w:5'), fL = A._sbmMarkFrame(LYRICS, lk);
  if (fL) {
    const o = letter(LYRICS, L(61), 2), him = letter(LYRICS, L(65), 21);
    check('the chorus X runs from the "c" of "O come" (the F was over it)', near(fL.P[0], o.left - 100 + CWC / 2) && fL.P[1] > o.top - 40 && fL.P[1] < o.top - 40 + 24);
    check('...to "Him," on the third line', fL.Q[1] > him.top - 40 && fL.Q[1] < him.top - 40 + 24);
  }
  // a word stays a word
  const wB = A._sbmMarkFrame(BOTH, here('l:65/w:5')), wL = A._sbmMarkFrame(LYRICS, here('l:65/w:5'));
  const himB = letter(BOTH, L(65), 21), himL = letter(LYRICS, L(65), 21);
  check('a stroke on a word is on that word in both views ("Him,")', !!wB && !!wL && near(wB.x, himB.left - 100) && near(wL.x, himL.left - 100) && near(wB.w, 4 * CWL) && near(wL.w, 4 * CWL));
}

// ------------------------------------------------------------ 3. what a chord not shown stands in for
console.log('\n3. A chord not shown: where it stands in');
if (LYRICS && A._sbmMarkBox) {
  const tok = (k) => A._sbmMarkBox(LYRICS, k);
  // the F over "Word of the Father, " at column 0, and the C over "now in flesh" (column 16)
  const f = tok('l:' + L(54) + '/w:0'), cc = tok('l:' + L(56) + '/w:2');
  check('a chord at the start of a line: at its first letter', !!f && near(f.x, letter(LYRICS, L(55), 0).left - 100));
  check('a chord over a later word: at the letter its column names', !!cc && near(cc.x, letter(LYRICS, L(57), 16).left - 100));
  check('the second F over "Word of the Father, ", past "Fa" -- column 15, the a', (() => { const b = tok('l:' + L(54) + '/w:2'); return !!b && near(b.x, letter(LYRICS, L(55), 15).left - 100); })());
  check('a chord line\'s own box stands in as the words under it', (() => { const b = tok('l:' + L(51)); const w = LYRICS.querySelector('.sbm-lyrics').children[L(52)].__rect; return !!b && b.kind === 'box' && near(b.y, w.top - 40); })());
  check('a chord over no words (an intro\'s chords, a heading under them) is not drawn, as its chords are not', tok('l:' + (SONG.length - 2) + '/w:1') === null);
  check('a chord token past the line\'s chords is nothing to stand in for', tok('l:' + L(51) + '/w:9') === null);
}
run('a chord past the words\' end keeps its distance in letters', () => {
  const save = SONG.slice();
  SONG.splice(5, 2, 'Dm        C           G     C        F', "Jesus, to thee be all glory");
  KINDS.splice(0, KINDS.length, ...SONG.map(kindOf));
  const c = card('lyrics'), b = A._sbmMarkBox(c, 'l:5/w:4');
  const last = letter(c, 6, "Jesus, to thee be all glory".length - 1);
  SONG.splice(0, SONG.length, ...save); KINDS.splice(0, KINDS.length, ...SONG.map(kindOf));
  check('a chord past the words\' end keeps its distance in letters', !!b && near(b.x, last.right - 100 + (37 - 27) * CWL), JSON.stringify(b));
});
run('a chord over the spaces before a broken line\'s next row', () => {
  // "Jesus, to thee be all glory giv'n" broken before "glory" (22): the G at
  // column 22 is that row's first word; a chord at 21 (the space before it)
  // is that word's too, as _sbvPlace places it
  const save = SONG[5];
  SONG[5] = 'Dm        C          G      C';
  const c = card('lyrics', { breaks: { 6: [22] } }), b = A._sbmMarkBox(c, 'l:5/w:2');
  SONG[5] = save;
  const g = letter(c, 6, 22);
  check('a chord over the spaces before a break stands in at the next row\'s first word', !!b && near(b.x, g.left - 100) && near(b.y, g.top - 40), JSON.stringify([b, g]));
});
run('a card drawn larger than its layout (Book Mode\'s zoom)', () => {
  const c = card('lyrics', { scale: 1.5 }), b = A._sbmMarkBox(c, 'l:' + L(51) + '/w:2');
  check('a card drawn 1.5 times its layout: the chord stands in 1.5 times as wide', !!b && near(b.w, CWC * 1.5) && near(b.em, CHD * 1.5), JSON.stringify(b));
});
run('a visible chord is never stood in for', () => {
  const b = A._sbmMarkBox(BOTH, 'l:' + L(51) + '/w:2'), sp = BOTH.querySelector('.sbm-lyrics').children[L(51)].querySelectorAll('.sbv-ch')[2];
  const r = sp.childNodes[0].__rects[0];
  check('in Chords + Lyrics the chord\'s own box is used, exactly', !!b && near(b.x, r.left - 100) && near(b.y, r.top - 40) && b.h === 17);
});

// ------------------------------------------------------------ 4. drawn in Lyrics, shown in Chords + Lyrics
console.log('\n4. Drawn in Lyrics: kept on a word, so Chords + Lyrics shows it there');
if (BOTH && LYRICS && A._sbmMarkAnchorFor) {
  const tokText = (c, key) => {
    const kp = A._sbmKeyParts(key).ends[0], base = A._sbmMarkBaseEl(c, kp.base), m = /^w:(\d+)$/.exec(kp.sub);
    return base && m ? (base.textContent.match(/\S+/g) || [])[+m[1]] : null;
  };
  // a ring round "glory" in Lyrics
  const g = letter(LYRICS, L(52), 22), [gx, gy] = cardXY(LYRICS, g);
  const ring = []; for (let a = 0; a < 24; a++) ring.push([gx + 30 + 40 * Math.cos(a / 24 * 2 * Math.PI), gy + 12 + 16 * Math.sin(a / 24 * 2 * Math.PI)]);
  const res = A._sbmMarkAnchorFor(LYRICS, ring, null);
  const key = res && res.key.replace(/@g.*$/, '');
  check('a ring round "glory" drawn in Lyrics is kept on the word, never on the hidden chord', !!key && /^l:\d+\/w:\d+$/.test(key) && LYRICS.querySelector('.sbm-lyrics').children[+/l:(\d+)/.exec(key)[1]].classList.contains('wo-lyrics-lyric-line'), String(res && res.key));
  check('..."glory" itself', tokText(LYRICS, key) === 'glory', tokText(LYRICS, key));
  const inB = key ? A._sbmMarkFrame(BOTH, key) : null, gB = letter(BOTH, L(52), 22);
  check('...and Chords + Lyrics draws it on "glory" too', !!inB && tokText(BOTH, key) === 'glory' && near(inB.x, gB.left - 100));
  // a tick just above a word, where the chord row would be in Chords + Lyrics
  const choose = A._sbmMarkChoose(LYRICS, gx + 6, gy - 3);
  check('a mark just above a line in Lyrics goes to a word, not to the chord line hidden there', /^l:\d+\/w:\d+$/.test(String(choose)) && LYRICS.querySelector('.sbm-lyrics').children[+/l:(\d+)/.exec(choose)[1]].classList.contains('wo-lyrics-lyric-line'), String(choose));
}

// ------------------------------------------------------------ 5. the hidden chord lines keep their spans
console.log('\n5. Lyrics gives a hidden chord line its spans, so the chord is measured as drawn');
run('_sbvFitPlace, chords off', () => {
  const c = card('lyrics', { noFit: true }), ly = c.querySelector('.sbm-lyrics'), cl = ly.children[L(51)], before = cl.textContent;
  LOG.length = 0;
  A._sbvFitPlace(ly);
  const spans = cl.querySelectorAll('.sbv-ch');
  check('a hidden chord line is given a span a chord', spans.length === 4 && spans[2].textContent === 'G' && spans[2].getAttribute('data-col') === '22');
  check('...and says what it always said (the drawings count its tokens)', cl.textContent === before);
  check('...its words are broken without its chords, and nothing is placed', LOG.length > 0 && LOG.every(l => /^wrap /.test(l) && !/over chords/.test(l)), JSON.stringify(LOG.slice(0, 3)));
  const b = A._sbmMarkBox(c, 'l:' + L(51) + '/w:2');
  check('...so the stand-in is the chord\'s size (13px), not the hidden line\'s (16px)', !!b && near(b.w, CWC) && near(b.em, CHD), JSON.stringify(b));
  A._sbvFitPlace(ly);
  check('...once: a second pass changes nothing', cl.querySelectorAll('.sbv-ch').length === 4 && cl.textContent === before);
});

// ------------------------------------------------------------ 6. Choir with the chords off
console.log('\n6. Choir with the chords off: the same rule');
// A moment: the chord row (a desk) or the chords riding on the words (a
// phone) over the lead line; the score's words and chord row share one
// fixed-width face (16px, letters 9.6 wide).
const VLT = 16, CWV = VLT * CW;
function moment(opts) {
  const c = new El('div', 'sbm-card sbm-card--words'), sc = new El('div', 'sbm-score' + (opts.off ? ' sbv-choir-noch' : '')), sys = new El('div', 'vl-sys', { 'data-anchor': 's:Verse 1|2' }), lns = new El('div', 'vl-sys-lines');
  c.appendChild(sc); sc.appendChild(sys); sys.appendChild(lns); sc.__fs = VLT;
  const words = 'Said the night wind to the little lamb', chords = 'G        D          Em';
  let y = 60;
  if (!opts.inline) {
    const row = new El('div', 'vl-chords'), who = new El('span', 'vl-who vl-who--chord'), ct = new El('span', 'vl-chord-text');
    row.appendChild(who); row.appendChild(ct); lns.appendChild(row);
    ct.appendChild(T(chords, 200, y, CWV, 21)); ct.__fs = VLT;
    if (opts.off) row.__hidden = true; else y += 21;
  }
  const ln = new El('div', 'vl-ln vl-ln--both' + (opts.inline ? ' vl-ln--inl' : ''), { 'data-part': 'both' });
  const who = new El('span', 'vl-who'); who.appendChild(T('All', 150, y, CWV, 21)); ln.appendChild(who);
  const w = new El('span', 'vl-words'); ln.appendChild(w); lns.appendChild(ln);
  if (opts.inline) {
    // chips: "G" on Said, "D Em" on wind -- the second chip holds two
    const plan = [['Said', 'G'], ['the', ''], ['night', ''], ['wind', 'D Em'], ['to', ''], ['the', '']];
    let x = 200;
    plan.forEach(([wd, ch], i) => {
      const vw = new El('span', 'vl-w');
      if (ch) { const chip = new El('span', 'vl-w__c'); chip.__fs = VLT * 0.8; chip.appendChild(T(ch, x, y - 13, VLT * 0.8 * CW, 13)); if (opts.off) chip.__hidden = true; vw.appendChild(chip); }
      vw.appendChild(T(wd, x, y, CWV, 21)); w.appendChild(vw);
      x += wd.length * CWV;
      if (i < plan.length - 1) { w.appendChild(T(' ', x, y, CWV, 21)); x += CWV; }
    });
  } else w.appendChild(T(words, 200, y, CWV, 21));
  if (opts.filtered) ln.__hidden = true;
  ln.__rect = R(150, y, 500, 21); sys.__rect = R(140, 50, 520, 60); c.__rect = R(100, 40, 600, 100);
  return c;
}
if (A._sbmMarkBox) {
  const on = moment({}), off = moment({ off: true });
  const bOn = A._sbmMarkBox(on, 's:Verse 1|2/c:1'), bOff = A._sbmMarkBox(off, 's:Verse 1|2/c:1');
  check('a desk, chords on: the D is drawn where it is, in the chord row', !!bOn && near(bOn.x, 200 + 9 * CWV - 100) && near(bOn.y, 60 - 40));
  check('a desk, chords off: the D stands in at the "w" of "wind" under it', !!bOff && near(bOff.x, bOn.x) && near(bOff.y, 60 - 40) && near(bOff.w, bOn.w), JSON.stringify(bOff));
  const pOn = moment({ inline: true }), pOff = moment({ inline: true, off: true });
  const iOn = A._sbmMarkBox(pOn, 's:Verse 1|2/c:2'), iOff = A._sbmMarkBox(pOff, 's:Verse 1|2/c:2');
  check('a phone, chords on: the Em rides on "wind", after the D', !!iOn && iOn.w > 0);
  check('a phone, chords off: the Em stands in where it rode -- "wind", a "D " along', !!iOff && near(iOff.x, iOn.x) && near(iOff.w, iOn.w) && iOff.y > iOn.y, JSON.stringify([iOn, iOff]));
  check('...its centre on the words\' row', !!iOff && (() => { const c = mid(iOff); return c[1] > 60 - 40 && c[1] < 60 - 40 + 21; })());
  check('a part filtered out: its chords\' strokes go with its words', A._sbmMarkBox(moment({ off: true, filtered: true }), 's:Verse 1|2/c:1') === null);
  check('...with the chords on as well, as before', A._sbmMarkBox(moment({ filtered: true, inline: true }), 's:Verse 1|2/c:1') === null);
}

// ------------------------------------------------------------ 7. the wiring
console.log('\n7. The wiring');
const box = fn('_sbmMarkBox');
check('a chord token that measures nothing is stood in for', /if \(cs\[ck\]\) return rel\(cs\[ck\]\.rect, cs\[ck\]\.el, 'token'\) \|\| _sbmChordStandIn\(card, base, sub, key\);/.test(box));
check('...a lyric line\'s word too (a chord line\'s tokens are "words"), never a part\'s word', /rel\(ws\[wk\]\.rect, ws\[wk\]\.el, 'token'\) \|\| \(wm\[1\] == null \? _sbmChordStandIn\(card, base, sub, key\) : null\)/.test(box));
check('the Lyrics view\'s fit gives a hidden chord line its spans', /if \(!chordsOn\) \{ _sbvChordSpans\(el\); return; \}/.test(fn('_sbvFitPlace')));
check('the anchors are still read the same way in every view: nothing stored is rewritten', !/song_marks/.test(fn('_sbmChordStandIn')) && !/\.update\(|\.upsert\(/.test(fn('_sbmChordStandIn')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, got none)'); process.exit(1);
}
process.exit(fail ? 1 : 0);
