'use strict';
// Harness for gotcha 150 (2026-12-11). From the operator, on the Liturgy
// Book's objects: "allow previously added objects to be modified, selectable
// and removable ... resemble that of canva, don't give technical names for
// the colour, just give the colour and a rough name in simple english ... the
// shapes sitting infront of the text ... or behind them so that the text is
// full readable while sitting inside the shape like it's own housing ...
// move back or move forward"; and of the builder: "allow the builder to be
// styled - font, size, colour, borderlines, shapes, add text in shapes,
// arrows, pictures. Including the overview page. The content and the header".
//
//   1. Colours by name, never a code.
//   2. An object read checked: its words, their look, a line's ends, its place.
//   3. The stack: forward, backward, to the front and back, across the words.
//   4. Which object a press picks: the one on top; a line only near its stroke.
//   5. What an object is called, and how it is drawn: words in a shape,
//      a line's ends, its place on the screen, the frame of the one picked.
//   6. Word: the words in a shape as a text box, a line's ends, the stack.
//   7. Words typed in a shape: kept, or an empty text box taken away.
//   8. The builder: where its objects are drawn, which page is in hand.
//   9. The wiring: the builder's render, its ribbon, the panel, the bar.
//  10. An object under the words reached: the card beside a tap, Alt+click,
//      Elements' list, and tints that never cover it (gotcha 151).
//
// USAGE
//   node tools/objects-canva-harness.js
//   node tools/objects-canva-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

// Where each function and var starts, found once: the page is 160,000 lines.
const FN_AT = {}, VAR_AT = {};
lines.forEach((l, i) => {
  let m = /^  function ([A-Za-z0-9_$]+)\s*\(/.exec(l);
  if (m && !(m[1] in FN_AT)) FN_AT[m[1]] = i;
  m = /^  var ([A-Za-z0-9_$]+) = /.exec(l);
  if (m && !(m[1] in VAR_AT)) VAR_AT[m[1]] = i;
});
function extractFn(name) {
  const startIdx = name in FN_AT ? FN_AT[name] : -1;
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
const FN_MEMO = {};
const fn = n => { if (!(n in FN_MEMO)) { try { FN_MEMO[n] = extractFn(n); } catch (e) { FN_MEMO[n] = ''; } } return FN_MEMO[n]; };
function extractVar(name) {
  const startIdx = name in VAR_AT ? VAR_AT[name] : -1;
  if (startIdx < 0) return '';
  let depth = 0, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) { if (ch === '{' || ch === '[') depth++; else if (ch === '}' || ch === ']') depth--; }
    if (depth === 0 && /;\s*$/.test(lines[i])) return out.join('\n');
  }
  return '';
}

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) {
  try { f(); } catch (e) { check(label, false, String(e && e.stack || e)); }
}
function build(names, vars, tail, params, argv) {
  const missing = names.filter(n => !fn(n)).concat((vars || []).filter(v => !extractVar(v)));
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const esc = "function _lbdEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;'); }";
  return new Function(...(params || []), [esc].concat((vars || []).map(extractVar), names.map(fn)).join('\n') + '\n' + tail)(...(argv || []));
}

const BASE = ['_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocFr', '_ldocFlText', '_ldocFloatsOf', '_ldocEsc'];
const BVARS = ['_LDOC_FONTS', '_LDOC_FL', '_LDOC_FL_ADD', '_LDOC_PAL', '_LDOC_CNAMES'];

// ------------------------------------------------------------ 1. colours
console.log('\n1. Colours by name, never a code');
run('colour names', () => {
  const C = build(['_ldocColour', '_ldocColourName'], ['_LDOC_PAL', '_LDOC_CNAMES'], 'return { name: _ldocColourName, PAL: _LDOC_PAL };');
  check('every colour offered is called by its own name, a word or two of plain English with no code in it',
    C.PAL.length >= 24 && C.PAL.every(p => C.name(p[0]) === p[1] && /^[A-Z][a-z]+( [a-z]+)?$/.test(p[1])), JSON.stringify(C.PAL.filter(p => C.name(p[0]) !== p[1])));
  check('no two colours offered share a name', new Set(C.PAL.map(p => p[1])).size === C.PAL.length);
  check('a colour written in capitals or short is the same colour', C.name('#DBEAFE') === 'Light blue' && C.name('#fff') === 'White' && C.name('#000') === 'Black');
  check('a colour picked from anywhere is called by the nearest name: a red, a cream, a navy, a pale blue',
    C.name('#ba1c1e') === 'Red' && C.name('#f8efdb') === 'Cream' && C.name('#1f3b8c') === 'Navy' && C.name('#dde9fc') === 'Light blue',
    [C.name('#ba1c1e'), C.name('#f8efdb'), C.name('#1f3b8c'), C.name('#dde9fc')].join());
  check('what is no colour has no name', C.name('') === '' && C.name('red') === '' && C.name(null) === '');
});
check('the colour windows name each swatch by its name, the one chosen by its name, and show no code',
  /title="' \+ p\[1\] \+ '" aria-label="' \+ p\[1\] \+ '"/.test(fn('_ldocColourPop')) && /nm = c \? _ldocColourName\(c\)/.test(fn('_ldocColourPop')) &&
  !/'#' \+|>' \+ c \+ '</.test(fn('_ldocColourPop')));
check('the Design panel\'s swatches and the words\' colour menu are named too',
  /_ldocColourName\(/.test(fn('_ldocSwatches')) && /label: _ldocColourName\(c\)/.test(SRC));

// ------------------------------------------------------------ 2. read checked
console.log('\n2. An object read checked: its words, their look, its ends, its place');
let F = null;
try { F = build(BASE, BVARS, 'return _ldocFloatsOf;'); } catch (e) { check('the reader is in the page', false, String(e.message)); }
if (F) {
  const fs0 = F({ docFloats: [
    { id: 'a', k: 'rect', t: 'Welcome\r\nhome  \u0007', tf: 'lora', ts: 200, tc: 'blue', ta: 'right', tv: 'bottom', tb: 1, ti: 0, a1: 'arrow' },
    { id: 'bad', k: 'star' },
    { id: 'b', k: 'line', a1: 'arrow', a2: 'dot', t: 'not here' },
    { id: 'c', k: 'pic', url: 'https://x.test/a.png', t: 'nor here' },
    { id: 'd', k: 'oval', ts: 1, ta: 'justify', tv: 'side', a2: 'arrow' }
  ] });
  const a = fs0[0], b = fs0[1], c = fs0[2], d = fs0[3];
  check('a shape\'s words are kept with their lines, the control characters and the spaces at the end taken off', a.t === 'Welcome\nhome');
  check('their look is kept: font, size held to 6-72pt, a colour only when it is one, line-up and place in the shape, bold and italic',
    a.tf === 'lora' && a.ts === 72 && a.tc === '#1f2933' && a.ta === 'right' && a.tv === 'bottom' && a.tb === true && a.ti === false &&
    d.ts === 6 && d.ta === 'center' && d.tv === 'middle' && d.tf === '', JSON.stringify([a, d]));
  check('a line has its two ends; nothing else has ends', b.a1 === 'arrow' && b.a2 === 'dot' && a.a1 === '' && d.a2 === '');
  check('a line and a picture hold no words', b.t === '' && c.t === '');
  check('each object knows its place in the stack, counted after those dropped', fs0.map(f => f.o).join() === '0,1,2,3' && fs0.length === 4);
  check('words longer than 800 letters are cut', F({ docFloats: [{ id: 'x', k: 'rect', t: 'w'.repeat(900) }] })[0].t.length === 800);
}

// ------------------------------------------------------------ 3. the stack
console.log('\n3. The stack: forward, backward, to the front and back, across the words');
let R = null;
try { R = build(['_ldocFlRestack'], [], 'return _ldocFlRestack;'); } catch (e) { check('the stack is in the page', false, String(e.message)); }
if (R) {
  const S = () => [{ id: 'b1', k: 'rect', z: 'back' }, { id: 'f1', k: 'rect', z: 'front' }, { id: 'b2', k: 'rect', z: 'back' }];
  const ord = r => r.fs.map(f => f.id + ':' + f.z).join(' ');
  let r = R(S(), 'b1', 'forward');
  check('Forward on the lowest behind the words passes the next one, still behind them', r && ord(r) === 'b2:back b1:back f1:front' && r.crossed === '', r && ord(r));
  r = R(S(), 'b2', 'forward');
  check('Forward on the top one behind the words brings it in front of them, and says so', r && ord(r) === 'b1:back b2:front f1:front' && r.crossed === 'front', r && ord(r));
  r = R(S(), 'f1', 'backward');
  check('Backward on the lowest in front of the words takes it behind them, and says so', r && ord(r) === 'b1:back b2:back f1:back' && r.crossed === 'back', r && ord(r));
  r = R(S(), 'b1', 'front');
  check('To front puts it over everything', r && ord(r) === 'b2:back f1:front b1:front' && r.crossed === 'front', r && ord(r));
  r = R(S(), 'f1', 'back');
  check('To back puts it under everything', r && ord(r) === 'f1:back b1:back b2:back' && r.crossed === 'back', r && ord(r));
  r = R(S(), 'f1', 'behind');
  check('Behind the words puts it just behind them, over the others there', r && ord(r) === 'b1:back b2:back f1:back', r && ord(r));
  r = R(S(), 'b1', 'infront');
  check('In front of the words puts it just in front of them, under the others there', r && ord(r) === 'b2:back b1:front f1:front', r && ord(r));
  check('nothing to do is nothing: Forward on the top, Backward on the bottom, Behind when behind, In front when in front, an object not there',
    R(S(), 'f1', 'forward') === null && R(S(), 'b1', 'backward') === null && R(S(), 'b1', 'behind') === null &&
    R(S(), 'f1', 'infront') === null && R(S(), 'zz', 'front') === null && R(S(), 'b1', 'sideways') === null);
  const ov = (a, b) => !(a === 'b1' && b === 'b2');
  r = R(S(), 'b1', 'forward', ov);
  check('Forward steps past an object it does not touch, as Canva\'s does, to the next it does (here the words)', r && ord(r) === 'b2:back b1:front f1:front' && r.crossed === 'front', r && ord(r));
  const s0 = S(), keep = JSON.stringify(s0);
  R(s0, 'b1', 'front');
  check('the list it was given is not changed', JSON.stringify(s0) === keep);
  r = R([{ id: 'p', k: 'pic' }, { id: 's', k: 'rect' }], 's', 'front');
  check('a picture with no layer is in front of the words, a shape behind them', r && ord(r) === 'p:front s:front' && r.crossed === 'front', r && ord(r));
}
check('the Position window offers Forward, Backward, To front, To back, Behind and In front of the words, greyed where nothing would change, and the layers top first with the words among them',
  /mv\('forward'[^)]*'Forward', top\)/.test(fn('_ldocPosPop')) && /mv\('backward'[^)]*'Backward', bot\)/.test(fn('_ldocPosPop')) &&
  /data-v="behind"/.test(fn('_ldocPosPop')) && /data-v="infront"/.test(fn('_ldocPosPop')) &&
  /The words of the liturgy/.test(fn('_ldocPosPop')) && /x\.z === 'front'; \}\)\.reverse\(\)/.test(fn('_ldocPosPop')));
check('a move asks whether two objects touch before stepping past them', /_ldocFlRestack\(fs, id, how, _ldocFlOverlap\)/.test(fn('_ldocFlRestackDo')));

// ------------------------------------------------------------ 4. picking
console.log('\n4. Which object a press picks');
run('picking', () => {
  const P = build(['_ldocFlSegDist', '_ldocFlPick'], [], 'return _ldocFlPick;');
  const box = (id, z, l, t, r, b, extra) => Object.assign({ id: id, z: z, r: { left: l, top: t, right: r, bottom: b } }, extra || {});
  const cands = [box('back', -1000, 0, 0, 200, 100), box('front', 11, 50, 50, 150, 150), box('ln', 12, 0, 200, 200, 210, { dir: 'h', lw: 2 })];
  check('where two overlap, the one on top', P(cands, 100, 75) === 'front');
  check('where only the one behind is, that one', P(cands, 20, 20) === 'back');
  check('a line only near its stroke: on it yes, at its box\'s edge 5px off still, 20px off no', P(cands, 100, 205) === 'ln' && P(cands, 100, 210) === 'ln' && P(cands, 100, 230) === '');
  check('away from everything, nothing', P(cands, 400, 400) === '' && P([], 1, 1) === '');
  const d = [box('d', 1, 0, 0, 100, 100, { dir: 'd1', lw: 2 })];
  check('a slanting line along its slant, not across its whole box', P(d, 50, 50) === 'd' && P(d, 90, 10) === '');
});
check('a press goes to an object in front first, to the words over one behind, and to one behind only where no word is (or with Alt)',
  /var front = _ldocFlPick\(cands\.filter\(function\(c\) \{ return c\.z > 0; \}\), x, y\);\s*if \(front\) return front;\s*if \(!deep && _ldocOnText\(t, x, y\)\) return '';\s*return _ldocFlPick\(cands\.filter\(function\(c\) \{ return c\.z <= 0; \}\), x, y\);/.test(fn('_ldocFlHitAt')));

// ------------------------------------------------------------ 5. names and drawing
console.log('\n5. What an object is called, and how it is drawn');
let D = null;
try {
  D = build(BASE.concat(['_ldocFlKind', '_ldocFlName', '_ldocFlEnd', '_ldocFlTextCss', '_ldocFlTextHtml', '_ldocFlHandles', '_ldocFlZ', '_ldocFlSelHtml', '_ldocFloatInner', '_ldocFloatHtml']), BVARS,
    'return { of: _ldocFloatsOf, kind: _ldocFlKind, name: _ldocFlName, html: _ldocFloatHtml, inner: _ldocFloatInner, z: _ldocFlZ, text: _ldocFlTextHtml, end: _ldocFlEnd };');
} catch (e) { check('the drawing is in the page', false, String(e.message)); }
if (D) {
  const fs1 = D.of({ docFloats: [{ id: 'r1', k: 'rect' }, { id: 't1', k: 'rect', fill: '', line: '' }, { id: 'r2', k: 'rect', z: 'front' },
    { id: 'a1', k: 'line', a2: 'arrow' }, { id: 'l1', k: 'line' }, { id: 'w1', k: 'round', t: 'Please stand for the Gospel reading today' }] });
  check('a box with no fill and no border is a text box; a line with an arrow\'s head is an arrow',
    fs1.map(D.kind).join() === 'rect,text,rect,arrow,line,round', fs1.map(D.kind).join());
  check('each is named in plain words, counted by its kind: Box 1, Text box 1, Box 2, Arrow 1, Line 1',
    fs1.slice(0, 5).map(f => D.name(f, fs1)).join() === 'Box 1,Text box 1,Box 2,Arrow 1,Line 1', fs1.map(f => D.name(f, fs1)).join());
  check('an object with words is named by them, cut short when long', D.name(fs1[5], fs1) === '\u201cPlease stand for the Gosp\u2026\u201d', D.name(fs1[5], fs1));
  const sh = D.of({ docFloats: [{ id: 's', k: 'rect', t: 'A & <b>\nB', tb: true, ta: 'left', tv: 'top', ts: 18, tc: '#7f1d1d', tf: 'lora' }] })[0];
  const th = D.text(sh);
  check('the words in a shape are drawn in it, made safe, a line a line, in their font, size, colour, weight, line-up and place',
    /class="ldoc-fl-t ldoc-fl-t--top"/.test(th) && /A &amp; &lt;b&gt;<br>B/.test(th) && /text-align:left;/.test(th) &&
    /font-size:18pt;color:#7f1d1d;font-weight:700;font-style:normal;/.test(th) && /font-family:/.test(th), th);
  check('a shape with no words draws none, unless it is being typed in; a line and a picture never',
    D.text(Object.assign({}, sh, { t: '' })) === '' && /ldoc-fl-tx/.test(D.text(Object.assign({}, sh, { t: '' }), true)) &&
    D.text(Object.assign({}, sh, { k: 'line' }), true) === '' && D.text(Object.assign({}, sh, { k: 'pic' }), true) === '');
  check('the words are drawn after the shape, so the fill never covers them', /ldoc-fl-in[\s\S]*ldoc-fl-t /.test(D.inner(sh)));
  const ar = fs1[3];
  const ai = D.inner(Object.assign({}, ar, { a1: 'dot' }));
  check('a line\'s ends: an arrow\'s head at the far end, a dot at the near one, in the line\'s colour and on the line',
    /<i class="ldoc-fl-end" style="right:0;border-left:9px solid #b88e2f/.test(ai) && /<i class="ldoc-fl-end ldoc-fl-end--dot" style="left:/.test(ai) &&
    /ldoc-fl-ln[^>]*>[\s\S]*ldoc-fl-end[\s\S]*<\/div><\/div>$/.test(ai), ai);
  check('a plain line has no ends', !/ldoc-fl-end/.test(D.inner(fs1[4])));
  check('on the screen, behind the words is below nought in order, in front above it in order',
    D.z({ z: 'back', o: 0 }) === -1000 && D.z({ z: 'back', o: 3 }) === -997 && D.z({ z: 'front', o: 0 }) === 10 && D.z({ z: 'front', o: 4 }) === 14 &&
    D.z({ z: 'back', o: 5000 }) === -1);
  const e0 = D.html(fs1[0], { edit: true }), e1 = D.html(fs1[0], { edit: true, sel: true }), p0 = D.html(fs1[0], {});
  check('an object on the screen carries its place in the stack; on paper it does not', /z-index:-1000"/.test(e0) && !/z-index/.test(p0) && /data-o="0"/.test(e0));
  check('the one picked has a frame of its own, with its handles, outside it -- so it is held in place in the stack while it is moved',
    /<div class="ldoc-flsel ldoc-flsel--rect" data-flsel="r1"/.test(e1) && /data-h="nw"/.test(e1.slice(e1.indexOf('<div class="ldoc-flsel'))) &&
    !/data-h=/.test(e1.slice(0, e1.indexOf('<div class="ldoc-flsel'))) && !/ldoc-flsel/.test(e0) && !/ldoc-flsel/.test(D.html(fs1[0], { sel: true })));
  check('a text box with nothing in it yet is marked so it can still be seen and picked', /ldoc-fl--empty/.test(D.html(fs1[1], { edit: true })) && !/ldoc-fl--empty/.test(e0));
  check('it says how to type in a shape, not in a line', /double-tap it to type in it/.test(e0) && !/double-tap/.test(D.html(fs1[4], { edit: true })));
}
check('the frame is over everything on the page, and the tools over the frame', /\.ldoc-flsel \{[^}]*z-index: 3000/.test(SRC) && /\.ldoc--edit \.ldoc-tools \{[^}]*z-index: 3200/.test(SRC));
check('on paper the objects of a page are drawn in the order of the stack', /\.sort\(function\(a, b\) \{ return a\.o - b\.o; \}\)/.test(fn('_ldocPages')));

// ------------------------------------------------------------ 6. Word
console.log('\n6. Word: words in a shape, a line\'s ends, the stack');
let X = null;
try {
  X = build(BASE.concat(['_lbdX', '_ldocHex', '_ldocDocxPic', '_ldocDocxFlText', '_ldocDocxFloat']), BVARS,
    'return { of: _ldocFloatsOf, fl: _ldocDocxFloat, FONTS: _LDOC_FONTS };');
} catch (e) { check('the Word functions are in the page', false, String(e.message)); }
if (X) {
  const [s, l, p, b2] = X.of({ docFloats: [
    { id: 's', k: 'rect', t: 'Bread & wine\nGiven for you', tb: true, ti: true, ta: 'right', tv: 'bottom', ts: 16, tc: '#14532d', tf: 'lora', z: 'front' },
    { id: 'l', k: 'line', a1: 'dot', a2: 'arrow', ls: 'dashed', z: 'front' },
    { id: 'p', k: 'rect', z: 'back' },
    { id: 'q', k: 'rect', z: 'back' }
  ] });
  const sx = X.fl(s, 6000000, 'paragraph', 7, () => null, { font: 'Georgia' });
  check('a shape\'s words go in a Word text box, after its look and before how it holds them, as the schema has it',
    /<\/wps:spPr><wps:txbx><w:txbxContent>[\s\S]*<\/w:txbxContent><\/wps:txbx><wps:bodyPr lIns="57150" tIns="57150" rIns="57150" bIns="57150" anchor="b"\/><\/wps:wsp>/.test(sx), sx);
  const lora = X.FONTS.filter(f => f.k === 'lora')[0];
  check('a line of words a paragraph, lined up as chosen, each run in its font, bold, italic, colour and size, in the schema\'s order',
    (sx.match(/<w:p>/g) || []).length === 2 && /<w:pPr><w:spacing w:before="0" w:after="0"\/><w:jc w:val="right"\/><\/w:pPr>/.test(sx) &&
    new RegExp('<w:rPr><w:rFonts w:ascii="' + lora.w + '"[^>]*/><w:b/><w:i/><w:color w:val="14532D"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>').test(sx) &&
    /<w:t xml:space="preserve">Bread &amp; wine<\/w:t>/.test(sx), sx);
  const sx2 = X.fl(Object.assign({}, s, { tf: '', tv: 'middle' }), 6000000, 'paragraph', 7, () => null, { font: 'Georgia' });
  check('words in no font of their own take the document\'s; in the middle is centred', /w:ascii="Georgia"/.test(sx2) && /anchor="ctr"/.test(sx2));
  check('a shape with no words has no text box', /<wps:bodyPr\/><\/wps:wsp>/.test(X.fl(p, 6000000, 'paragraph', 8, () => null, {})) && !/txbx/.test(X.fl(p, 6000000, 'paragraph', 8, () => null, {})));
  const lx = X.fl(l, 6000000, 'paragraph', 9, () => null, {});
  check('a line\'s ends are Word\'s own, after its dash and inside its outline: a dot at the start, an arrow at the end',
    /<a:prstDash val="dash"\/><a:headEnd type="oval"\/><a:tailEnd type="triangle"\/><\/a:ln>/.test(lx), lx);
  const rh = f => +(/relativeHeight="(\d+)"/.exec(X.fl(f, 6000000, 'paragraph', 1, () => null, {})) || [0, -1])[1];
  check('the stack is Word\'s: each object above the one before it, everything in front above everything behind',
    rh(p) < rh(b2) && rh(b2) < rh(s) && rh(s) < rh(l) && /behindDoc="1"/.test(X.fl(p, 6000000, 'paragraph', 1, () => null, {})), [rh(p), rh(b2), rh(s), rh(l)].join());
}
check('the Word export hands the objects the document\'s font', /\{ font: \(_ldocFont\(S\.words\.f\) \|\| _LDOC_FONTS\[0\]\)\.w \}/.test(SRC));

// ------------------------------------------------------------ 7. typing
console.log('\n7. Words typed in a shape');
run('typing ends', () => {
  const made = [];
  const T = build(['_ldocFlText', '_ldocFlTyDetach', '_ldocFlKind', '_ldocFlTypeEnd'], ['_LDOC_TY_EVTS'],
    'var _ldocFlTy = null;\n' +
    'return { set: function(t) { _ldocFlTy = t; }, end: _ldocFlTypeEnd, ty: function() { return _ldocFlTy; } };',
    ['_lbdTextOf', '_ldocFlFind', '_ldocFlRemove', '_ldocFlSet', '_ldocFlRedraw', '_ldocFlBarSync', 'document', '_ldocFlTyEvt', '_ldocFlTyBlur'],
    [b => b.text, id => made.find(m => m.id === id), (id, q) => made.push({ removed: id, quiet: q }), (id, p) => { made.push({ set: id, p: p }); return true; },
      id => made.push({ redraw: id }), () => {}, { activeElement: null }, () => {}, () => {}]);
  const box = () => ({ text: '', attrs: { contenteditable: 'true' }, removeAttribute(a) { delete this.attrs[a]; }, removeEventListener() {}, blur() { this.blurred = true; } });
  const el = () => ({ cls: new Set(['is-typing']), classList: { remove(c) { this.o.cls.delete(c); } } });
  const mkEl = () => { const e = el(); e.classList.o = e; return e; };
  made.push({ id: 'tb', k: 'rect', fill: '', line: '', lw: 0, t: '' });
  let b = box(), e = mkEl();
  T.set({ id: 'tb', box: b, el: e, was: '', patch: {} });
  T.end(true);
  check('a text box left with nothing typed in it is taken away, quietly', made.some(m => m.removed === 'tb' && m.quiet === true) && T.ty() === null);
  check('the words box gives up the cursor and the typing look, or the book would not draw again under it', !('contenteditable' in b.attrs) && !e.cls.has('is-typing'));
  made.length = 0;
  made.push({ id: 'bx', k: 'rect', fill: '#f7efdc', line: '', lw: 0, t: '' });
  b = box(); b.text = 'Hello\r\nthere  '; e = mkEl();
  T.set({ id: 'bx', box: b, el: e, was: '', patch: { tb: true } });
  T.end(true);
  const st = made.find(m => m.set === 'bx');
  check('words typed are kept, with the look chosen while typing, in one change', st && st.p.t === 'Hello\nthere' && st.p.tb === true, JSON.stringify(made));
  made.length = 0;
  made.push({ id: 'bx', k: 'rect', fill: '#f7efdc', line: '', lw: 0, t: 'Kept' });
  b = box(); b.text = 'Changed'; e = mkEl();
  T.set({ id: 'bx', box: b, el: e, was: 'Kept', patch: {} });
  T.end(false);
  check('Escape keeps the words it had: nothing is changed, the shape is drawn again', !made.some(m => m.set) && made.some(m => m.redraw === 'bx'));
});
check('Escape and Ctrl+Enter end the typing; a paste is plain words; the keys typed never reach the page\'s own',
  /e\.stopPropagation\(\)/.test(fn('_ldocFlTyEvt')) && /'Escape'/.test(fn('_ldocFlTyEvt')) && /'Enter' && \(e\.ctrlKey \|\| e\.metaKey\)/.test(fn('_ldocFlTyEvt')) &&
  /getData\('text'\)/.test(fn('_ldocFlTyEvt')) && /document\.execCommand\('insertText', false, tx\)/.test(fn('_ldocFlTyEvt')));
check('a redraw while words are typed holds them and types on where they were, in the book and the builder',
  /tyKeep = _ldocFlTyHold\(\)/.test(fn('renderLiturgyBookLive')) && /_ldocFlTyResume\(tyKeep\)/.test(fn('renderLiturgyBookLive')) &&
  /var tyKeep = _ldocFlTyHold\(\);/.test(fn('lbdRender')) && /_ldocFlTyResume\(tyKeep\);/.test(fn('lbdRender')));
check('a text box added is typed in at once', /if \(k === 'text'\) \{ setTimeout\(function\(\) \{ _ldocFlScrollTo\(f\.id\); _ldocFlTypeStart\(f\.id\); \}, 80\); return; \}/.test(fn('_ldocFlAdd')));
check('the new text box and arrow', /arrow: \{ k: 'line'[^}]*a2: 'arrow'/.test(extractVar('_LDOC_FL_NEW')) && /text: \{ k: 'rect'[^}]*fill: ''[^}]*line: ''[^}]*z: 'front'/.test(extractVar('_LDOC_FL_NEW')));

// ------------------------------------------------------------ 8. the builder
console.log('\n8. The builder: where its objects are drawn, which page is in hand');
run('anchors', () => {
  const A = build(['_lbdCssId', '_lbdFlAnchor'], [], 'return _lbdFlAnchor;');
  const asked = [];
  const sec = { querySelector: q => { asked.push('sec ' + q); return 'part'; } };
  const page = { querySelector: q => { asked.push(q); return /lbw-sec\[data-sec="s\\"1"\]$/.test(q) ? sec : 'x'; } };
  A(page, 'h'); A(page, 's:s"1'); A(page, 'p:s"1|i1'); const none = A(page, 'zz');
  check('the head is the column of the page\'s head, a section its heading, a part its own box in its section, anything else nothing',
    asked[0] === '.lbw-dochead-main' && asked[1] === '.lbw-sec[data-sec="s\\"1"] > .lbw-h' && asked[2] === '.lbw-sec[data-sec="s\\"1"]' &&
    asked[3] === 'sec .lbw-el[data-item="i1"], .lbw-el[data-song="i1"]' && none === null, JSON.stringify(asked));
});
run('host', () => {
  const H = build(['_ldocFlHost'], ['_LDOC_FL_ANCHORS', '_LBD_FL_ANCHORS'],
    'return _ldocFlHost;',
    ['_lb2Open', '_lbdIsActive', '$', 'document', '_lb2Zoom', '_lb2Locked', 'lb2Undo', 'lbdUndo'],
    [() => G.book, () => G.builder, id => ({ id: id }), { querySelector: q => (G.page ? { q: q } : null) }, 1.25, false, 'U2', 'U1']);
  var G = { book: true, builder: true, page: true };
  let h = H();
  check('with the book open, the book: its words, its zoom, its window, its Undo', h.kind === 'book' && h.body.id === 'lb2Body' && h.zoom === 1.25 && h.mount.id === 'liturgyBookModal' && h.undo === 'U2');
  G.book = false; h = H();
  check('else the builder\'s page, at its own size, with the builder\'s Undo and its places', h.kind === 'builder' && h.body.q === '#woLiturgyBuilder .lbw-page' && h.zoom === 1 && h.undo === 'U1' && /lbw-dochead-main/.test(h.anchors));
  G.builder = false; h = H();
  check('neither: nothing', h === null);
});
check('a part in the builder is found by its item or its song, a heading by its section', extractVar('_LBD_FL_ANCHORS').trim() === "var _LBD_FL_ANCHORS = '.lbw-dochead-main, .lbw-sec > .lbw-h, .lbw-el[data-item], .lbw-el[data-song]';");
check('what a builder\'s place is called in the book\'s keys: the head, a heading, a part',
  /if \(a\.classList\.contains\('lbw-dochead-main'\)\) return \{ at: 'h', sec: '' \};/.test(fn('_ldocFlKeyOf')) &&
  /if \(a\.classList\.contains\('lbw-h'\)\) return \{ at: 's:' \+ sid, sec: sid \};/.test(fn('_ldocFlKeyOf')) &&
  /a\.closest\('\.lbw-sec'\)/.test(fn('_ldocFlKeyOf')));

// ------------------------------------------------------------ 9. the wiring
console.log('\n9. The wiring');
const R0 = fn('lbdRender');
check('the builder draws the design\'s page picture and border behind its head, and its objects after the page is drawn',
  // _lbdMarkParts sits between these two since gotcha 193, so the gap is
  // bounded rather than whitespace-only: what matters is that the objects
  // are mounted once the page is drawn.
  /_lbdDesignBackHtml\(\) \+\s*_lbdDocHeadHtml\(\)/.test(R0) &&
  /_lbdBindHeads\(host\);[\s\S]{0,80}?_lbdFlMount\(\);/.test(R0));
check('the builder does not draw itself again under an object being dragged', /if \(_ldocFlD && _ldocFlD\.g\) return;/.test(R0));
check('the builder takes presses for its objects first, before its own, and swallows the click a drag ends in',
  /addEventListener\('pointerdown', _ldocFlDown, true\)/.test(fn('_lbdBind')) && /addEventListener\('click', _ldocFlEatClick, true\)/.test(fn('_lbdBind')) &&
  /_ldocFlKeyBind\(\)/.test(fn('_lbdBind')));
check('the book does the same', /addEventListener\('click', _ldocFlEatClick, true\)/.test(fn('_lb2Bind')) && /_ldocFlKeyBind\(\);/.test(fn('_lb2Bind')));
check('the keys are bound once, for both', /if \(_ldocFlKeyOn\) return;/.test(fn('_ldocFlKeyBind')) && /document\.addEventListener\('keydown', _ldocFlKey, true\)/.test(fn('_ldocFlKeyBind')));
check('the keys: Delete takes the picked one away, Escape lets it go, arrows move it, Ctrl+] and [ move it forward and back, Ctrl+D copies it',
  /'Delete' \|\| e\.key === 'Backspace'/.test(fn('_ldocFlKey')) && /'Escape'/.test(fn('_ldocFlKey')) && /ArrowUp/.test(fn('_ldocFlKey')) &&
  /var up = e\.key === '\]' \|\| e\.code === 'BracketRight';\s*_ldocFlRestackDo\(f\.id, up \? \(e\.altKey \|\| e\.shiftKey \? 'front' : 'forward'\) : \(e\.altKey \|\| e\.shiftKey \? 'back' : 'backward'\)\)/.test(fn('_ldocFlKey')) && /_ldocFlDup/.test(fn('_ldocFlKey')));
check('a deleted object can be put back', /'Undo'/.test(fn('_ldocFlRemove')));
check('the ribbon has Design and Elements, and More offers both', /b\('design'/.test(SRC) && /b\('elements'/.test(SRC) &&
  /Design: fonts, sizes, colours, borders/.test(SRC) && /Add an element: text box, shape, arrow, picture/.test(SRC));
check('they do what they say', /'design': lbdDesign\(\)|case 'design':[\s\S]{0,40}lbdDesign\(\)/.test(fn('_lbdOnClick')) && /_lbdElementsMenu\(btn\)/.test(fn('_lbdOnClick')));
check('Elements adds where the cursor is, everything there is to add', /_ldocFlMenuItems\(where\)/.test(fn('_lbdElementsMenu')) && /_LDOC_FL_ADD\.map/.test(fn('_ldocFlMenuItems')) && /_ldocFlHere\(\)/.test(fn('_lbdElementsMenu')));
check('the panel opens over the builder too, and the page follows its sliders',
  /ldp--page/.test(fn('_ldocPanelOpen')) && /lbw-design-on/.test(fn('_ldocPanelOpen')) &&
  /document\.querySelector\('#woLiturgyBuilder \.lbw-page'\)/.test(SRC) && /page\.setAttribute\('data-ld', '1'\)/.test(SRC));
check('the builder\'s page is its own stack, so an object behind its words is never behind the page', /\.lbw \.lbw-page \{[^}]*position: relative;[^}]*isolation: isolate/.test(SRC));
check('the builder\'s head carries the design\'s logo where it puts it', /lbw-doc-logo/.test(fn('_lbdDocHeadHtml')) && /lbw-logo--' \+ lp/.test(fn('_lbdDocHeadHtml')));
check('the bar is white, its buttons dark and named in words', /\.ldoc-fmt\.ldoc-flbar button \{[^}]*color: #1f2933/.test(SRC) &&
  ['Position', 'Transparency', 'Copy', 'Delete', 'Done', 'Border colour', 'Add text', 'Text style'].every(w => fn('_ldocFlBarSync').indexOf("'" + w + "'") >= 0));
// The pop-up's styles at the top of their sheet, never inside a phone's
// @media (gotcha 114): what is open before .ldoc-pop { in its <style>.
(function() {
  const i = SRC.indexOf('\n.ldoc-pop {'), s = SRC.lastIndexOf('<style', i);
  let d = 0; for (let k = SRC.indexOf('>', s) + 1; k < i; k++) { if (SRC[k] === '{') d++; else if (SRC[k] === '}') d--; }
  check('the pop-up\'s styles are at the top of their sheet, for every screen', i > 0 && d === 0, 'depth ' + d);
})();
check('a pop-up closes when the window changes size', /window\.addEventListener\('resize', _ldocPopClose\)/.test(fn('_ldocPop')) && /window\.removeEventListener\('resize', _ldocPopClose\)/.test(fn('_ldocPopClose')));

// ------------------------------------------------------------ 10. reaching an object under the words
console.log('\n10. An object under the words can always be reached (gotcha 151)');
let K = null;
try {
  K = build(BASE.concat(['_ldocFlKind', '_ldocFlName', '_ldocFlIcon', '_ldocFlLayers', '_ldocFlMenuItems', '_ldocFlHintHtml', '_ldocFlPick', '_ldocFlSegDist', '_ldocFlUnder', '_ldocFlHitAt']), BVARS.concat(['_LDOC_FL_SKIP']),
    'var currentOrderData = { template: TPL };\nfunction _ldocTpl() { return currentOrderData.template; }\nfunction _ldocFlFind(id) { return _ldocFloatsOf(_ldocTpl()).filter(function(f) { return f.id === id; })[0] || null; }\n' +
    'return { layers: _ldocFlLayers, icon: _ldocFlIcon, menu: _ldocFlMenuItems, hint: _ldocFlHintHtml, under: _ldocFlUnder, hit: _ldocFlHitAt, of: _ldocFloatsOf, tpl: TPL };',
    ['TPL', '_ldocFlAdd', '_ldocFlPickGo', '_ldocOnText'],
    [{ docFloats: [{ id: 'b1', k: 'rect', z: 'back' }, { id: 'f1', k: 'oval', z: 'front' }, { id: 'b2', k: 'oval', z: 'back' }, { id: 't1', k: 'rect', fill: '', line: '', z: 'front', t: 'Stand' }] },
      () => {}, id => { K.picked = id; }, () => true]);
} catch (e) { check('the ways to an object are in the page', false, String(e.message)); }
if (K) {
  const fs = K.of(K.tpl);
  check('every object top first: in front of the words from the top, then behind them from the top', K.layers(fs).map(f => f.id).join() === 't1,f1,b2,b1');
  check('an object\'s icon is its kind\'s, as Elements shows it', K.icon(fs[0]) === 'fa-regular fa-square' && K.icon(fs[1]) === 'fa-regular fa-circle' && K.icon(fs[3]) === 'fa-solid fa-font');
  const items = K.menu({ at: 'h', sec: '' });
  const labels = items.map(i => i === '-' ? '-' : (i.disabled ? '[off] ' : '') + i.label);
  check('Elements: what can be added, then every object already on the page to pick, top first, those behind the words said so',
    labels.join('|') === 'Picture|Text box|Box|Rounded box|Circle|Line|Arrow|-|[off] On the page: pick one to change or delete it|\u201cStand\u201d|Circle 1|Circle 2 (behind the words)|Box 1 (behind the words)', labels.join('|'));
  items[items.length - 1].run();
  check('picking one from the list picks that object', K.picked === 'b1');
  const K0 = build(BASE.concat(['_ldocFlKind', '_ldocFlName', '_ldocFlIcon', '_ldocFlLayers', '_ldocFlMenuItems']), BVARS,
    'var currentOrderData = { template: {} };\nfunction _ldocTpl() { return currentOrderData.template; }\nreturn _ldocFlMenuItems;', ['_ldocFlAdd', '_ldocFlPickGo'], [() => {}, () => {}]);
  check('with nothing on the page, Elements is what can be added, and nothing more', K0({ at: 'h' }).length === 7);
  const hh = K.hint(fs, [fs[2], fs[0]]);
  check('the card says what is behind the words, each by its name and icon, with Change it, top first',
    /Behind these words/.test(hh) && /data-flhint="b2"[\s\S]*Circle 2[\s\S]*Change it[\s\S]*data-flhint="b1"[\s\S]*Box 1/.test(hh) && /fa-regular fa-circle/.test(hh) && /Alt\+click/.test(hh), hh);
  const esc = K.hint(K.of({ docFloats: [{ id: 'x"<', k: 'rect', t: '<b>Hi</b>' }] }), K.of({ docFloats: [{ id: 'x"<', k: 'rect', t: '<b>Hi</b>' }] }));
  check('...made safe', !/<b>Hi/.test(esc) && /data-flhint="x&quot;&lt;"/.test(esc), esc);
  // _ldocFlUnder: the objects behind the words under a point, top first.
  const mk = (id, z, l, t, r, b) => ({ getAttribute: () => id, style: { zIndex: String(z) }, getBoundingClientRect: () => ({ left: l, top: t, right: r, bottom: b }) });
  const host = { body: { querySelectorAll: () => [mk('b1', -1000, 0, 0, 100, 100), mk('b2', -998, 50, 50, 150, 150), mk('f1', 11, 0, 0, 200, 200), mk('t1', 12, 300, 300, 310, 310)] } };
  const word = { closest: () => null };
  check('under a press on words: the objects behind them there, top first; never one in front, never one away from it',
    K.under(host, word, 60, 60).join() === 'b2,b1' && K.under(host, word, 20, 20).join() === 'b1' && K.under(host, word, 400, 400).join() === '');
  check('never under a button or a tool', K.under(host, { closest: () => ({}) }, 60, 60).length === 0);
  check('a press on a word picks the object in front of it, but not one behind it ...', K.hit(host, word, 60, 60) === 'f1' &&
    K.hit({ body: { querySelectorAll: () => [mk('b1', -1000, 0, 0, 100, 100)] } }, word, 20, 20) === '');
  check('... unless Alt (or Ctrl, Cmd) is held: then the one behind it', K.hit({ body: { querySelectorAll: () => [mk('b1', -1000, 0, 0, 100, 100)] } }, word, 20, 20, true) === 'b1');
}
check('the press reaches under the words with Alt, Ctrl or Cmd held',
  /_ldocFlHitAt\(h, t, e\.clientX, e\.clientY, !!\(e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\)\)/.test(fn('_ldocFlDown')));
check('a press on words notes what lies under them; a new press forgets it and closes the card',
  /var under = !h\.locked && !onBar \? _ldocFlUnder\(h, t, e\.clientX, e\.clientY\) : \[\];\s*if \(under\.length\) _ldocFlPend = \{ ids: under, x: e\.clientX, y: e\.clientY, at: Date\.now\(\) \};/.test(fn('_ldocFlDown')) &&
  /if \(e\.button > 0\) return;\s*_ldocFlHintHide\(\);\s*_ldocFlPend = null;/.test(fn('_ldocFlDown')));
run('the card comes only after a tap', () => {
  const shown = [], timers = [];
  const E = build(['_ldocFlEatClick'], [], 'var _ldocFlEat = 0;\nreturn { click: _ldocFlEatClick, set: function(p) { _ldocFlPend = p; }, pend: function() { return _ldocFlPend; } };',
    ['_ldocFlHintShow', 'setTimeout', '_ldocFlPend'], [(ids, x, y) => shown.push([ids.join(), x, y]), f => { timers.push(f); }, null]);
  const now = Date.now(), ev = (x, y) => ({ clientX: x, clientY: y, stopPropagation() {}, preventDefault() {} });
  E.set({ ids: ['b1'], x: 100, y: 100, at: now });
  E.click(ev(103, 102)); timers.forEach(f => f()); timers.length = 0;
  check('a tap where it was pressed: the card, beside it', shown.length === 1 && shown[0][0] === 'b1' && shown[0][1] === 103 && E.pend() === null);
  E.set({ ids: ['b1'], x: 100, y: 100, at: now });
  E.click(ev(160, 100)); timers.forEach(f => f());
  check('a drag (the words selected) or a scroll: no card', shown.length === 1);
  E.set({ ids: ['b1'], x: 100, y: 100, at: now - 5000 });
  E.click(ev(100, 100)); timers.forEach(f => f());
  check('a press held long: no card', shown.length === 1);
});
check('the card picks the object pressed, goes by itself, stays while pointed at, outlines the object pointed at, and goes with a key, a scroll, the book',
  /_ldocFlPickGo\(id\)/.test(fn('_ldocFlHintShow')) && /_ldocFlHintT = setTimeout\(_ldocFlHintHide, 6000\)/.test(fn('_ldocFlHintShow')) &&
  /'mouseover', function\(e\) \{ clearTimeout\(_ldocFlHintT\);/.test(fn('_ldocFlHintShow')) && /_ldocFlHintMark\(b \? b\.getAttribute\('data-flhint'\) : ''\)/.test(fn('_ldocFlHintShow')) &&
  /window\.addEventListener\('scroll', _ldocFlHintHide, true\)/.test(fn('_ldocFlHintShow')) && /if \(_ldocFlHintEl && !\/\^\(Alt\|Control\|Meta\|Shift\)\$\/\.test\(e\.key\)\) _ldocFlHintHide\(\);/.test(fn('_ldocFlKey')) &&
  /_ldocFlHintHide\(\);/.test(fn('closeLiturgyBook')));
check('no card over an object already picked, or a book that is locked', /if \(!h \|\| h\.locked \|\| !currentOrderData \|\| _ldocFlSel\) return;/.test(fn('_ldocFlHintShow')));
check('both Elements menus list the objects on the page', /_lbdOpenMenu\(anchor, 'Elements', _ldocFlMenuItems\(where\)\)/.test(fn('_lbdElementsMenu')) &&
  (SRC.match(/_lbdOpenMenu\(b, 'Elements', _ldocFlMenuItems\(where\)\)/g) || []).length === 1 && !/'Add an element', _LDOC_FL_ADD\.map/.test(SRC));
// The tints of words pointed at or typed in: see-through, or an object behind them disappears.
const alpha = sel => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{[^}]*background: ([^;]+);').exec(SRC); return m ? m[1] : ''; };
check('the book\'s words pointed at or typed in are tinted, never covered', /^rgba\(.*, 0\.0\d\)$/.test(alpha('.ldoc--edit .ldoc-slide:hover')) && /^rgba\(.*, 0\.0\d\)$/.test(alpha('.ldoc--edit .ldoc-slide:focus')),
  alpha('.ldoc--edit .ldoc-slide:hover') + ' / ' + alpha('.ldoc--edit .ldoc-slide:focus'));
check('so are the builder\'s, on a page with objects', /^rgba\(.*, 0\.0\d\)$/.test(alpha('.lbw-page.has-fl .lbw-text:hover')) && /^rgba\(.*, 0\.0\d\)$/.test(alpha('.lbw-page.has-fl .lbw-text:focus')) &&
  /^(transparent|rgba\(.*, 0\.0\d\))$/.test(alpha('.lbw-page.has-fl .lbw-el.is-current')));
check('the card\'s styles are at the top of their sheet, for every screen', (function() {
  const i = SRC.indexOf('\n.ldoc-flhint {'), s = SRC.lastIndexOf('<style', i);
  let d = 0; for (let k = SRC.indexOf('>', s) + 1; k < i; k++) { if (SRC[k] === '{') d++; else if (SRC[k] === '}') d--; }
  return i > 0 && d === 0;
})());

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) { if (fail === 0) { console.log('Expected failures, got none'); process.exit(1); } process.exit(0); }
process.exit(fail ? 1 : 0);
