'use strict';
// Harness for a song in two columns in the printed liturgy (gotcha 195),
// from the operator on 2026-12-18, on a screenshot of the Liturgy Book with
// "2 Col" written beside a song's Lyrics / Chords: "I want the liturgy print
// outs - PDF and word to be able to choose a 2 column mode and make the view
// in the liturgy builder as well as the liturgy book will show 2 col. And
// make sure the 2 column fits all the lyrics and/or chords and lyrics into 1
// page as much as possible. If it's too small (like it goes below Times New
// Roman - 11) then make it 2 pages or 3 depending how long the song is. Make
// sure the exported fonts are Times New Roman 14 instead of 16 by default.
// And reduce the spacings in between line 1 point lesser". Asked, they chose
// the choice kept with the order, and 14pt for the Songbook too.
//
//   1. The columns: a song's lines go in as units, a column broken between
//      stanzas first, the last page's two columns made even.
//   2. The size: where it stands at 85% of its size or more; else a page of
//      its own at the largest size down to 11pt; else the fewest pages that
//      hold it at 11pt or more; never below 11pt while that holds it.
//   3. The choice is the order's (template.docDesign.c2): read checked, one
//      Builder step to switch, a switch on the book's song bar and in the
//      Builder, every song at once from the book's More.
//   4. The pages: a song in two columns laid out into rows of two columns at
//      the size chosen, a row a page, every line kept, in order.
//   5. The plain PDF: two columns side by side, nothing drawn over anything,
//      a long song over two pages, never below 11pt.
//   6. Word: a section of two columns of its own, the section before it
//      ending on its heading, the one after it continuous; a song the book
//      shows with chords gets its chords, on tab stops over their letters.
//   7. Times New Roman 14 and a point less between lines, in every export.
//   8. The wiring and the look.
//
// USAGE
//   node tools/liturgy-two-col-harness.js
//   node tools/liturgy-two-col-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name) {
  const re = new RegExp('^  function ' + name + '\\s*\\('), startIdx = lines.findIndex(l => re.test(l));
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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
function extractVar(name) {
  const re = new RegExp('^  var ' + name + ' = '), startIdx = lines.findIndex(l => re.test(l));
  if (startIdx < 0) return '';
  let depth = 0, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) { if (ch === '{' || ch === '[') depth++; else if (ch === '}' || ch === ']') depth--; }
    if (depth === 0 && /;\s*$/.test(lines[i])) return out.join('\n');
  }
  return '';
}
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const J = x => JSON.stringify(x);

// The column functions, sliced from the page.
const COLS = ['_ldocColH', '_ldocColFill', '_ldocColSplit', '_ldocColPlan', '_ldocColSizes', '_ldocColChoose'];
const colVars = (extractVar('_LDOC_2C_FLOOR') || '').trim();
let C = null;
try {
  if (!colVars || COLS.some(n => !fn(n))) throw new Error('missing: ' + COLS.filter(n => !fn(n)).join(', ') + (colVars ? '' : ' _LDOC_2C_FLOOR'));
  C = new Function(colVars + '\n' + COLS.map(fn).join('\n') + '\nreturn {' + COLS.join(',') + ', FLOOR: _LDOC_2C_FLOOR, GAP: _LDOC_2C_GAP };')();
} catch (e) { check('the column functions are in the page', false, String(e && e.message || e)); }

// A song as units at a size: stanzas of `n` lines, each line s x 1.33 high,
// a stanza's first line 6pt below the last of the one before.
const song = (stanzas, s) => {
  const u = [];
  stanzas.forEach((n, i) => { for (let k = 0; k < n; k++) u.push({ h: Math.round(s * 1.33 * 100) / 100, gap: u.length && !k ? 6 : 0, stz: u.length > 0 && !k }); });
  return u;
};

// ------------------------------------------------------------ 1. the columns
console.log('\n1. The columns: between stanzas first, the last page made even');
if (C) {
  const four = song([4, 4, 4, 4], 14);
  const at = C._ldocColSplit(four, 0, 1000), h1 = C._ldocColH(four, 0, at), h2 = C._ldocColH(four, at, four.length);
  check('four stanzas of four, room to spare: two and two, the second column opening on a stanza', at === 8 && four[at].stz && Math.abs(h1 - h2) < 0.01, J({ at, h1, h2 }));
  const odd = song([6, 2, 2, 6], 14), at2 = C._ldocColSplit(odd, 0, 1000);
  check('...a column a little taller rather than a stanza parted (6+2 | 2+6, never 7 | 1+2+6)', at2 === 8 && odd[at2].stz, J({ at: at2 }));
  const one = song([12], 14), at3 = C._ldocColSplit(one, 0, 1000);
  check('...one long stanza is parted at a line, the left column the taller', at3 === 6 && C._ldocColH(one, 0, at3) >= C._ldocColH(one, at3, 12), J({ at: at3 }));
  check('...and when the two columns cannot hold it, nothing (-1)', C._ldocColSplit(song([20, 20], 14), 0, 200) === -1);
  const fill = C._ldocColFill(song([5, 5, 5], 14), 0, 9 * 14 * 1.33 + 6);
  check('a full column is broken between stanzas when it is half full by then, not after the last line that fits', fill === 5, J({ fill }));
  const fill2 = C._ldocColFill(song([1, 9], 14), 0, 6 * 14 * 1.33 + 6);
  check('...a stanza break that would leave it less than half full is passed over for the last line that fits', fill2 === 6, J({ fill2 }));
  const p1 = C._ldocColPlan(song([4, 4, 4], 14), 600, 700, 1);
  check('a song that fits one page: one page, two columns', !!p1 && p1.pages === 1 && p1.cols.length === 2, J(p1));
  const big = song([8, 8, 8, 8, 8, 8, 8, 8], 14), p2 = C._ldocColPlan(big, 400, 700, 3);
  const firstFull = p2 && C._ldocColH(big, p2.cols[0][0], p2.cols[0][1]) <= 400 && C._ldocColH(big, p2.cols[1][0], p2.cols[1][1]) <= 400;
  const lastEven = p2 && Math.abs(C._ldocColH(big, p2.cols[p2.cols.length - 2][0], p2.cols[p2.cols.length - 2][1]) - C._ldocColH(big, p2.cols[p2.cols.length - 1][0], p2.cols[p2.cols.length - 1][1])) < 40;
  const all = p2 && p2.cols.every((c, i) => !i || c[0] === p2.cols[i - 1][1]) && p2.cols[0][0] === 0 && p2.cols[p2.cols.length - 1][1] === big.length;
  check('a long one over pages: the first page under its heading, every line once and in order, the last page\'s columns even',
    !!p2 && p2.pages === 2 && firstFull && lastEven && all, J(p2));
  check('...no more pages than asked: nothing (null); `force` lays it out anyway', C._ldocColPlan(big, 200, 300, 2) === null && C._ldocColPlan(big, 200, 300, Infinity, true).pages >= 3);
  check('the sizes tried: its own, half a point a step, to 11pt; one already 11 or less, just that',
    J(C._ldocColSizes(14)) === J([14, 13.5, 13, 12.5, 12, 11.5, 11]) && J(C._ldocColSizes(12.25)) === J([12.25, 11.75, 11.25, 11]) && J(C._ldocColSizes(10)) === J([10]) && C.FLOOR === 11);
}

// ------------------------------------------------------------ 2. the size
console.log('\n2. The size: one page as far as 11pt allows, then two, then three');
if (C) {
  const at = st => s => song(st, s);
  const H = 700, PAGE = H - 40;
  const short = C._ldocColChoose(at([4, 4]), 14, 300, PAGE, H);
  check('a short song where it stands, at 14pt', short.size === 14 && short.plan.pages === 1 && !short.fresh, J({ size: short.size, fresh: short.fresh }));
  // Two columns of 16 lines at 14pt stand 304pt: too tall for 280, not at 12.5pt.
  const squeeze = C._ldocColChoose(at([8, 8, 8, 8]), 14, 280, PAGE, H);
  check('...a little long for the room left: a little smaller where it stands (85% of its size at the least)', !squeeze.fresh && squeeze.size < 14 && squeeze.size >= 11.9, J({ size: squeeze.size, fresh: squeeze.fresh }));
  const fresh = C._ldocColChoose(at([8, 8, 8, 8]), 14, 250, PAGE, H);
  check('...too long for that even at 85% (12pt needs 261pt, 250 left): a page of its own, at 14pt when the page holds it', fresh.fresh && fresh.size === 14 && fresh.plan.pages === 1, J({ size: fresh.size, fresh: fresh.fresh }));
  const lines = n => Array.from({ length: n }, () => 4);
  const tall = C._ldocColChoose(at(lines(18)), 14, 120, PAGE, H), tallH = Math.max(...tall.plan.cols.map(c => C._ldocColH(song(lines(18), tall.size), c[0], c[1])));
  check('a song a page holds only smaller: on one page at the largest size that does, 11pt at the least', tall.plan.pages === 1 && tall.size < 14 && tall.size >= 11 && tallH <= PAGE + 0.01,
    J({ size: tall.size, pages: tall.plan.pages, h: tallH }));
  const two = C._ldocColChoose(at(lines(40)), 14, 120, PAGE, H);
  check('...one too long for a page even at 11pt: two pages, at the largest size that holds it in two (not 11pt when 14pt does)',
    two.plan.pages === 2 && two.size >= 11 && C._ldocColPlan(song(lines(40), 11), PAGE, H, 1) === null && C._ldocColPlan(song(lines(40), two.size + 0.5), PAGE, H, 2) === null || (two.plan.pages === 2 && two.size === 14),
    J({ size: two.size, pages: two.plan.pages }));
  const three = C._ldocColChoose(at(lines(50)), 14, 120, PAGE, H);
  check('...longer still: three pages, never below 11pt', three.plan.pages === 3 && three.size >= 11, J({ size: three.size, pages: three.plan.pages }));
  const huge = C._ldocColChoose(at(lines(400)), 14, 120, PAGE, H);
  check('...a song no eight pages hold: 11pt, as many pages as it takes, every line laid out', huge.size === 11 && huge.plan.pages > 8 && huge.plan.cols[huge.plan.cols.length - 1][1] === 1600, J({ size: huge.size, pages: huge.plan.pages }));
  check('room not known (Word): a page of its own, and said so', C._ldocColChoose(at([4]), 14, null, PAGE, H).fresh === true);
}

// ------------------------------------------------------------ 3. the choice
console.log('\n3. The choice is the order\'s: kept with its design, switched in one step');
const VARS = ['_LDOC_FONTS', '_LDOC_EL', '_LDOC_BASE', '_LDOC_SP', '_LDOC_BD', '_LDOC_MAR', '_LDOC_PB'];
let L = null;
try {
  L = new Function(VARS.map(extractVar).join('\n') + '\n' + ['_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocDesign'].map(fn).join('\n') +
    '\nreturn { design: _ldocDesign, BASE: _LDOC_BASE, SP: _LDOC_SP };')();
} catch (e) { check('the design\'s functions are in the page', false, String(e && e.message || e)); }
if (L) {
  check('nothing chosen: no song in two columns', J(L.design({}).c2) === '[]');
  const d = L.design({ docDesign: { c2: ['so1', 'so1', 3, '', 'x'.repeat(201), 'so2', null] } });
  check('the songs kept: their ids, each once, nothing that is not one', J(d.c2) === J(['so1', 'so2']), J(d.c2));
}
{
  const src = ['_lbdSongIs2c', 'lb2SongTwoCol', '_lb2SongIds', '_lb2AllTwoCol', 'lb2ToggleTwoCol'].map(fn);
  if (src.some(s => !s)) check('the switch is in the page', false);
  else {
    const T = new Function('o', 'var currentOrderData = o.order, songOrderSections = o.songs, toasts = o.toasts;' +
      'function _lbdSong(id) { return songOrderSections.filter(function(s) { return s.id === id; })[0] || null; }' +
      'function showToast(m) { toasts.push(m); }' +
      'function _ldocCommit(f) { var tpl = currentOrderData.template, cur = JSON.parse(JSON.stringify(tpl.docDesign || {})); if (f(cur) === false) return false;' +
      '  if (JSON.stringify(cur) === JSON.stringify(tpl.docDesign || {})) return false; o.steps++; if (Object.keys(cur).length) tpl.docDesign = cur; else delete tpl.docDesign; return true; }' +
      src.join('\n') + '\nreturn { one: lb2SongTwoCol, all: lb2ToggleTwoCol, is: _lbdSongIs2c };');
    const o = { order: { template: { docDesign: { theme: 'classic' } } }, songs: [{ id: 'a', title: 'Joy' }, { id: 'b', title: 'Noel' }, { id: 'pg', itemType: 'blank' }], toasts: [], steps: 0 };
    const S = T(o);
    S.one('a');
    const afterOn = J(o.order.template.docDesign);
    S.one('a');
    check('a song switched on: its id in the order\'s design, the rest of the design kept; switched off: gone, one step each, said',
      afterOn === J({ theme: 'classic', c2: ['a'] }) && J(o.order.template.docDesign) === J({ theme: 'classic' }) && o.steps === 2 && o.toasts.length === 2, afterOn + ' / ' + J(o.order.template.docDesign));
    S.all();
    const allOn = J(o.order.template.docDesign.c2);
    S.all();
    check('More > every song: all the songs (not a blank page) in two columns, then every one back in one', allOn === J(['a', 'b']) && !o.order.template.docDesign.c2, allOn);
    S.one('nope');
    check('...a song not in the order changes nothing', o.steps === 4);
  }
}
{
  const bar = fn('_lb2SongBarHtml');
  if (!bar) check('the book\'s song bar is in the page', false);
  else {
    const B = new Function('_sbSongHasChoir', 'escapeJsArg', bar + '\nreturn _lb2SongBarHtml;')(s => !!s.choir, v => String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
    const on = B({ id: "o'1" }, 'lyrics', true), off = B({ id: 'o2' }, 'chords', false), ch = B({ id: 'o3', choir: true }, 'choir', true);
    check('the book\'s song bar: "2 Col" beside Lyrics / Chords, pressed when the song is in two columns',
      /class="lb2-song-2c is-on" aria-pressed="true"/.test(on) && /class="lb2-song-2c" aria-pressed="false"/.test(off) && /onclick="WO\.lb2SongTwoCol\('o\\'1'\)"/.test(on) &&
      on.indexOf('lb2-song-seg') < on.indexOf('lb2-song-2c') && on.indexOf('lb2-song-2c') < on.indexOf('lb2-song-open'), on.slice(0, 600));
    check('...not for the choir score: it says to choose Lyrics or Chords', / disabled/.test(ch) && /Two columns are for the words/.test(ch) && !/ disabled/.test(off));
  }
}

// ------------------------------------------------------------ 4. the pages
console.log('\n4. The pages: rows of two columns at the size chosen, a row a page, every line kept');
// A small DOM with a layout: a box of lines stacked down at its width and
// size; a line wider than the width takes two rows.
function stubDom() {
  let seq = 0;
  function el(cls, text) {
    const e = { id: ++seq, cls: new Set(String(cls || '').split(/\s+/).filter(Boolean)), text: text || '', children: [], parentNode: null, styles: {}, hidden: false };
    e.classList = { contains: c => e.cls.has(c), add: c => e.cls.add(c), remove: c => e.cls.delete(c), toggle: (c, on) => (on ? e.cls.add(c) : e.cls.delete(c)) };
    e.style = { setProperty: (k, v) => { e.styles[k] = v; }, removeProperty: k => { delete e.styles[k]; }, getPropertyValue: k => e.styles[k] || '' };
    Object.defineProperty(e.style, 'width', { get: () => e.styles.width || '', set: v => { e.styles.width = v; } });
    Object.defineProperty(e.style, 'marginTop', { get: () => e.styles.marginTop || '', set: v => { e.styles.marginTop = v; } });
    e.appendChild = c => {
      if (c.isFrag) { c.children.slice().forEach(k => e.appendChild(k)); c.children = []; return c; }
      if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
      c.parentNode = e; e.children.push(c); return c;
    };
    Object.defineProperty(e, 'innerHTML', { set: () => { e.children.forEach(k => { k.parentNode = null; }); e.children = []; } });
    Object.defineProperty(e, 'className', { get: () => Array.from(e.cls).join(' '), set: v => { e.cls = new Set(String(v).split(/\s+/).filter(Boolean)); } });
    Object.defineProperty(e, 'nextElementSibling', { get: () => { const p = e.parentNode; return p ? p.children[p.children.indexOf(e) + 1] || null : null; } });
    Object.defineProperty(e, 'firstElementChild', { get: () => e.children[0] || null });
    return e;
  }
  return { el, frag: () => { const f = el(''); f.isFrag = true; return f; } };
}
// Heights: a line s x 1.33pt (in px, x 4/3), its letters 0.5em wide; a
// verse's name 0.85 of that; an empty line 8px; a chord line hidden (Lyrics).
function layoutOf(box, top0) {
  const s = parseFloat(box.styles['--ld-words-s']) || 14, w = parseFloat(box.styles.width) || 600;
  const px = s * 4 / 3, lh = px * 1.33;
  const H = e => {
    if (e.hidden) return 0;
    if (e.classList.contains('wo-lyrics-empty-line')) return 8;
    if (e.classList.contains('wo-lyrics-section-header')) return lh * 0.85;
    return e.text.length * px * 0.5 > w ? 2 * lh : lh;
  };
  const map = new Map();
  let y = top0;
  box.children.forEach(k => { const h = H(k); map.set(k, { top: y, bottom: y + h, height: h, width: h ? w : 0 }); y += h; });
  return map;
}
{
  const need = ['_ldoc2cItems', '_ldoc2cUnits', '_ldoc2cFitPairs', '_ldoc2cSong', '_ldocCuts', '_ldocBlocksOf'];
  const src = need.map(fn);
  if (!C || src.some(s => !s)) check('the pages\' two-column layout is in the page', false, need.filter(n => !fn(n)).join(', '));
  else {
    const run = (stanzas, opts) => {
      opts = opts || {};
      const D = stubDom(), BOX_TOP = opts.top || 300;
      const flow = D.el('ldoc'), box = D.el('lb2-song-lyrics lb2-song-lyrics--nochords');
      stanzas.forEach((n, i) => {
        if (i) box.appendChild(D.el('wo-lyrics-empty-line'));
        box.appendChild(D.el('wo-lyrics-section-header', '[Verse ' + (i + 1) + ']'));
        for (let k = 0; k < n; k++) { box.appendChild(D.el('wo-lyrics-chord-line', 'G  C')).hidden = true; box.appendChild(D.el('wo-lyrics-lyric-line', 'v' + (i + 1) + ' line ' + (k + 1) + (opts.wide ? ' and a good many more words to wrap' : ''))); }
      });
      // what is above: the part's heading (kept with it), a paragraph before
      const above = [{ t: BOX_TOP - 300, b: BOX_TOP - 40, keep: false, force: false }, { t: BOX_TOP - 40, b: BOX_TOP, keep: true, force: false }];
      flow.getBoundingClientRect = () => ({ top: 0 });
      flow.querySelectorAll = () => above.map(a => ({ getBoundingClientRect: () => ({ top: a.t, bottom: a.b }), classList: { contains: c => (c === 'ldoc-keep' && a.keep) || (c === 'ldoc-force' && a.force) } }));
      box.getBoundingClientRect = () => ({ top: BOX_TOP });
      const lines = () => box.children.filter(k => !k.isFrag);
      // every element measured where it stands in the box, flat
      const rect = e => { const m = layoutOf(box, BOX_TOP); return m.get(e) || { top: 0, bottom: 0, height: 0, width: 0 }; };
      const walk = e => { e.getBoundingClientRect = () => rect(e); e.children.forEach(walk); };
      walk(box);
      const doc = { createElement: () => D.el(''), createDocumentFragment: D.frag };
      const S = new Function('document', 'console', '_sbvFitPlace', 'var _LDOC_BLOCKS = ".ldoc-b";\n' + colVars + '\n' + COLS.map(fn).join('\n') + '\n' + src.join('\n') + '\nreturn _ldoc2cSong;')(doc, console, () => {});
      const D0 = { st: { words: { s: 14 }, label: { s: 12 } } };
      const pick = S(flow, box, D0, opts.ch || 1000, 680);
      const rows = box.children.filter(k => k.classList.contains('ldoc-2c'));
      const brks = box.children.filter(k => k.classList.contains('ldoc-pbreak') && k.classList.contains('ldoc-force'));
      const order = [];
      rows.forEach(r => r.children.forEach(col => col.children.forEach(u => u.children.forEach(e => { if (e.classList.contains('wo-lyrics-lyric-line')) order.push(e.text); }))));
      return { pick, rows, brks, order, box, lines };
    };
    const a = run([4, 4, 4]);
    const want = []; [4, 4, 4].forEach((n, i) => { for (let k = 0; k < n; k++) want.push('v' + (i + 1) + ' line ' + (k + 1)); });
    check('a short song where it stands: one row of two columns at 14pt, every line once and in order, the empty lines gone',
      !!a.pick && a.pick.size === 14 && a.rows.length === 1 && a.rows[0].children.length === 2 && a.brks.length === 0 && J(a.order) === J(want) &&
      !a.box.children.some(k => k.classList.contains('wo-lyrics-empty-line')) && a.box.styles['--ld-words-s'] === '14pt' && !a.box.styles.width && a.box.classList.contains('is-laid'),
      J({ size: a.pick && a.pick.size, rows: a.rows.length, order: a.order.length }));
    const units = a.rows[0].children.map(col => col.children.length);
    const gaps = a.rows[0].children.map(col => col.children.map(u => u.styles.marginTop || '0'));
    check('...each column\'s units the lines measured, the room between them where it was, none at a column\'s top',
      units.reduce((x, y) => x + y, 0) === 12 && gaps.every(g => g[0] === '0') && gaps.some(g => g.some(m => m !== '0')) &&
      a.rows[0].children[0].children[0].children[0].classList.contains('wo-lyrics-section-header'), J({ units, gaps }));
    const b = run([8, 8, 8, 8, 8, 8, 8], { ch: 700 });
    check('a song a page holds only smaller: one row, smaller than 14pt, 11pt at the least, the verse\'s names smaller with it',
      !!b.pick && b.rows.length === 1 && b.pick.size < 14 && b.pick.size >= 11 && parseFloat(b.box.styles['--ld-label-s']) < 12, J({ size: b.pick && b.pick.size, rows: b.rows.length, label: b.box.styles['--ld-label-s'] }));
    const c = run([8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8], { ch: 700 });
    const cwant = []; for (let i = 0; i < 12; i++) for (let k = 0; k < 8; k++) cwant.push('v' + (i + 1) + ' line ' + (k + 1));
    check('a song no page holds at 11pt: two rows, a page break between them, every line once and in order, 11pt or more',
      !!c.pick && c.rows.length >= 2 && c.brks.length === c.rows.length - 1 && J(c.order) === J(cwant) && c.pick.size >= 11, J({ size: c.pick && c.pick.size, rows: c.rows.length, brks: c.brks.length }));
    const d = run([3], {});
    check('...one stanza alone is still laid out (two columns of it)', !!d.pick && d.rows.length === 1);
  }
}

// ------------------------------------------------------------ 4b. chords in a column, and the page's window
console.log('\n4b. Chords in a column: one size, each over its letter; a row of chords alone goes on to a second; a page where its break is');
{
  const fit = fn('_ldoc2cFitPairs'), rowsFn = fn('_ldoc2cChordRows');
  check('a chord line and its words in a column are set as the song view sets them, every line one size (_sbvFitPlace), never the grid set smaller to fit its row',
    !!fit && /_sbvFitPlace\(box\)/.test(fit) && !/_sbmFitChordPairsIn/.test(fit) && /classList\.add\('ldoc-chpl'\)/.test(fit) && /removeProperty\('--sbm-fit'\)/.test(fit));
  check('...and its rows of chords with no words under them are kept to the column',
    !!fit && /if \(!\(nx && nx\.classList\.contains\('wo-lyrics-lyric-line'\)\)\) _ldoc2cChordRows\(cl, cl\.clientWidth \|\| avail\);/.test(fit));
  if (!rowsFn) check('a row of chords is kept to its column by _ldoc2cChordRows', false);
  else {
    const R = new Function(rowsFn + '\nreturn _ldoc2cChordRows;')();
    const mk = (lefts, w, lh) => {
      const sps = lefts.map(l => ({ style: { left: l + 'px', top: '' }, offsetWidth: w, offsetHeight: lh }));
      const st = { height: '9px', removeProperty(k) { delete this[k]; } };
      return { sps, cl: { style: st, querySelectorAll: () => sps } };
    };
    const a = mk([0, 30, 60, 90, 120], 20, 20), n = R(a.cl, 100);
    const got = J([n, a.sps.map(s => s.style.left), a.sps.map(s => s.style.top), a.cl.style.height]);
    check('a row of chords wider than its column goes on to a second row, in order, the second starting at the column\'s edge',
      got === J([2, ['0px', '30px', '60px', '0px', '30px'], ['', '', '', '20px', '20px'], '40px']), got);
    const b = mk([0, 30, 60], 20, 20), nb = R(b.cl, 100);
    const gotb = J([nb, b.sps.map(s => s.style.left), b.cl.style.height || null]);
    check('...one that fits stays where its columns put it, one row, its height its own again',
      gotb === J([1, ['0px', '30px', '60px'], null]), gotb);
    const c = mk([150], 20, 20); R(c.cl, 100);
    check('...a chord alone past the edge is brought in to it, never a first row left empty',
      c.sps[0].style.left === '80px' && c.sps[0].style.top === '' && !c.cl.style.height, J([c.sps[0].style.left, c.sps[0].style.top, c.cl.style.height]));
    const d = mk([0, 10], 30, 20); R(d.cl, 100);
    check('...two that would touch are kept apart', parseFloat(d.sps[1].style.left) >= 30 + 7, d.sps[1].style.left);
  }
  check('on paper the words under chords are the song\'s face at its size, the chords that size, bold, over their letters',
    /\.ldoc \.ldoc-songw \.lb2-song-lyrics\.ldoc-chpl:not\(\.lb2-song-lyrics--nochords\) \.wo-lyrics-lyric-line \{\s*font-family: var\(--ld-words-f, 'Times New Roman', Times, serif\); font-size: var\(--ld-words-s, 14pt\);/.test(SRC) &&
    /\.ldoc \.lb2-song-lyrics\.ldoc-chpl \.sbv-ch \{ position: absolute; top: 0; left: 0; font: 700 var\(--ld-words-s, 14pt\)\/1\.2 var\(--ld-words-f, 'Times New Roman', Times, serif\);/.test(SRC) &&
    /\.ldoc \.lb2-song-lyrics\.ldoc-chpl \.sbv-brk \{ display: block; height: 0; \}/.test(SRC));
  check('a page\'s window and the flow its breaks were measured on hold their first margin inside them (flow-root): no page is set lower than its break',
    /\.ldoc\.ldoc--print \{ display: flow-root; \}/.test(SRC));
}

// ------------------------------------------------------------ 5. the plain PDF
console.log('\n5. The plain PDF: two columns side by side, nothing over anything, never below 11pt');
{
  const need = ['_lbdPdfText', '_lbdVerseRuns', '_lbdExportCol', '_lbdExportPdf', '_lbdSpeakerCol', '_lbdOvLabel'].map(fn);
  if (!C || need.some(s => !s)) check('the plain PDF is laid out by its own functions', false);
  else {
    const em = (ch, f, st) => {
      let e = /[A-Z]/.test(ch) ? 0.72 : /[a-z]/.test(ch) ? 0.5 : /[0-9]/.test(ch) ? 0.5 : ch === ' ' ? 0.25 : 0.35;
      if (/bold/.test(st)) e *= 1.07;
      if (f === 'helvetica') e *= 1.12;
      return e;
    };
    const W = 595.28, H = 841.89, Lm = 64, R = W - 64;
    const runPdf = model => {
      const draws = [];
      function Doc() {
        const d = this;
        d.pages = 1; d.page = 1; d.f = 'times'; d.st = 'normal'; d.sz = 16;
        d.internal = { pageSize: { getWidth: () => W, getHeight: () => H } };
        d.setProperties = () => {}; d.setTextColor = () => {}; d.setDrawColor = () => {}; d.setLineWidth = () => {}; d.line = () => {};
        d.setFont = (f, st) => { d.f = f; d.st = st || 'normal'; };
        d.setFontSize = s => { d.sz = s; };
        d.getTextWidth = t => String(t).split('').reduce((a, ch) => a + em(ch, d.f, d.st), 0) * d.sz;
        d.text = (t, x, y) => { draws.push({ page: d.page, t: String(t), x, y, size: d.sz, w: d.getTextWidth(String(t)) }); };
        d.addPage = () => { d.pages++; d.page = d.pages; };
        d.getNumberOfPages = () => d.pages; d.setPage = n => { d.page = n; }; d.output = () => 'blob';
      }
      new Function('window', 'showToast', colVars + '\n' + COLS.map(fn).join('\n') + '\n' + need.join('\n') + '\nreturn _lbdExportPdf;')({ jspdf: { jsPDF: Doc } }, () => {})(model);
      return draws;
    };
    const box = d => ({ page: d.page, t: d.t, x0: d.x, x1: d.x + d.w, top: d.y - 0.75 * d.size, bot: d.y + 0.25 * d.size });
    const clashes = ds => {
      const bs = ds.filter(d => /\S/.test(d.t)).map(box), out = [];
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        if (a.page === b.page && a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.top < b.bot - 0.01 && b.top < a.bot - 0.01) out.push(a.t + '/' + b.t);
      }
      return out;
    };
    const paras = (n, per) => Array.from({ length: n }, (_, i) => ({ label: 'Verse ' + (i + 1), lines: Array.from({ length: per }, (_, k) => ({ who: '', people: false, indent: false, text: 'w' + (i + 1) + 'x' + (k + 1) + ' sing we now of Christmas' })) }));
    const model = (n, per, two) => ({ service: 'S', date: '', occasion: '', notes: '', overview: false, design: two ? { c2: ['s1'] } : null,
      sections: [{ num: 1, title: 'Hymn', notes: '', parts: [{ kind: 'Song', title: 'Noel', meta: 'Key G', notes: '', paras: paras(n, per), id: 's1', type: 'song' }] }] });
    const ds = runPdf(model(4, 4, true)), words = ds.filter(d => /^w\d+x\d+$/.test(d.t));
    const xs = Array.from(new Set(words.map(d => Math.round(d.x))));
    check('a song in two columns: its words start at two places across, the second past the middle of the page', xs.length === 2 && xs[0] === Lm && xs[1] > (Lm + R) / 2 - 5, J(xs));
    check('...every line drawn once, at 14pt, nothing over anything, its heading over it', words.length === 16 && words.every(d => d.size === 14) && clashes(ds).length === 0 &&
      ds.some(d => d.t === 'Noel' && d.y < Math.min(...words.map(w => w.y))), J({ n: words.length, cl: clashes(ds).slice(0, 3) }));
    const one = runPdf(model(4, 4, false)).filter(d => /^w\d+x\d+$/.test(d.t));
    check('...one not in two columns is as it was: one column', Array.from(new Set(one.map(d => Math.round(d.x)))).length === 1);
    const long = runPdf(model(12, 8, true)), lw = long.filter(d => /^w\d+x\d+$/.test(d.t)), lp = Array.from(new Set(lw.map(d => d.page)));
    const sz = lw.length ? lw[0].size : 0;
    check('a long song: two columns on each of its pages, never below 11pt, every line once, nothing over anything',
      lw.length === 96 && lp.length >= 2 && sz >= 11 && lw.every(d => d.size === sz) && lp.every(p => Array.from(new Set(lw.filter(d => d.page === p).map(d => Math.round(d.x)))).length === 2) && clashes(long).length === 0,
      J({ n: lw.length, pages: lp, size: sz, cl: clashes(long).slice(0, 3) }));
    const mid = runPdf(model(6, 8, true)), mw = mid.filter(d => /^w\d+x\d+$/.test(d.t));
    check('...one a page holds smaller: one page, smaller than 14pt', Array.from(new Set(mw.map(d => d.page))).length === 1 && mw[0].size <= 14 && mw[0].size >= 11, J({ size: mw[0] && mw[0].size, pages: Array.from(new Set(mw.map(d => d.page))) }));
  }
}

// ------------------------------------------------------------ 6. Word
console.log('\n6. Word: a section of two columns of its own; a song with its chords on tab stops');
{
  const need = ['_lbdX', '_lbdDocxRun', '_lbdDocxP', '_lbdVerseRuns', '_lbdExportCol', '_lbdDocxXml', '_lbdSpeakerCol', '_lbdDocxPt', '_lbdOvLabel', '_lbdDocxLines',
    '_lbdDocxOvCols', '_lbdDocxOvScale', '_lbdDocxOv', '_lbdDocxKeeps', '_lbdDocxSongLines', '_lbdDocxSongUnits', '_sbWordCharW', '_sbWordToks', '_sbWordLay', '_sbWordChordLay',
    '_sbWordChordRow', '_sbWordSplitPair', '_sbWordSplitChords', '_lbdPassing', '_lbdDocxSongRows'];
  const missing = need.filter(n => !fn(n));
  if (!C || missing.length) check('Word\'s functions are in the page', false, missing.join(', '));
  else {
    const Wd = new Function([extractVar('_LBD_GEORGIA_B'), extractVar('_SB_TIMES'), extractVar('_SB_TIMES_B'), colVars].concat(COLS.map(fn), need.map(fn)).join('\n') +
      '\nreturn { xml: _lbdDocxXml, lines: _lbdDocxSongLines };')();
    const paras = (n, per) => Array.from({ length: n }, (_, i) => ({ label: 'Verse ' + (i + 1), lines: Array.from({ length: per }, (_, k) => ({ who: '', people: false, indent: false, text: 'Sing ' + (i + 1) + '.' + (k + 1) })) }));
    const songP = (id, n, per, more) => Object.assign({ kind: 'Song', title: 'Noel', meta: 'Key G', notes: '', paras: paras(n, per), id, type: 'song' }, more || {});
    const X = { c2: ['s1'], mar: 1247, line: 319, wordsPt: 14 };
    const model = parts => ({ service: 'S', date: '', occasion: '', notes: '', overview: false, sections: [{ num: 1, title: 'Hymns', notes: '', parts }] });
    const x = Wd.xml(model([{ kind: 'Liturgy', title: 'Invocation', notes: '', paras: [{ label: '', lines: [{ who: 'L', people: false, indent: true, text: 'In the Name' }] }], id: 'l1', type: 'liturgy' }, songP('s1', 4, 4)]), X);
    const sects = x.match(/<w:sectPr>[\s\S]*?<\/w:sectPr>/g) || [];
    const kinds = sects.map(s => (/<w:type w:val="(\w+)"\/>/.exec(s) || [, 'none'])[1] + '/' + (/w:num="(\d)"/.exec(s) || [, '1'])[1]);
    check('a song in two columns: the section before it ends on its heading, its words a continuous section of two columns, the rest continuous after it',
      J(kinds) === J(['nextPage/1', 'continuous/2', 'continuous/1']), J(kinds));
    const headP = (x.match(/<w:p>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g) || []).filter(p => /w:val="Heading2"/.test(p) && /Noel/.test(p))[0] || '';
    check('...the first ends on the song\'s heading (no empty paragraph for it), the second on its last line',
      /<w:sectPr>/.test(headP) && /Noel/.test(headP) && /Sing 4\.4<\/w:t><\/w:r><\/w:p>/.test(x.slice(0, x.indexOf('continuous/>') + 1) || x) &&
      /<w:sectPr>(?:(?!<\/w:sectPr>)[\s\S])*?w:num="2"[\s\S]*?<\/w:sectPr><\/w:pPr><w:r><w:rPr><w:sz w:val="\d+"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">Sing 4\.4</.test(x), headP.slice(0, 300));
    check('...every section on A4 with the page\'s margins and footer, the columns 1cm apart with a line between',
      sects.every(s => /<w:footerReference w:type="default" r:id="rId2"\/><w:type w:val="\w+"\/><w:pgSz w:w="11906" w:h="16838"\/><w:pgMar w:top="1247"/.test(s)) &&
      /<w:cols w:num="2" w:space="567" w:sep="1"\/><\/w:sectPr>/.test(x));
    const SEQ = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'pBdr', 'shd', 'tabs', 'spacing', 'ind', 'jc', 'outlineLvl', 'rPr', 'sectPr'];
    const kidsOf = body => { const out = []; let depth = 0; const re = /<(\/?)w:([A-Za-z]+)[^>]*?(\/?)>/g; let mm; while ((mm = re.exec(body))) { if (mm[1]) { depth--; continue; } if (!depth) out.push(mm[2]); if (!mm[3]) depth++; } return out; };
    const badPpr = (x.match(/<w:pPr>[\s\S]*?<\/w:pPr>(?=<w:r>|<\/w:p>)/g) || []).filter(p => { const k = kidsOf(p.slice(7, -8)).map(t => SEQ.indexOf(t)); return k.some(i => i < 0) || k.some((v, i) => i && v < k[i - 1]); });
    const SECT = ['headerReference', 'footerReference', 'type', 'pgSz', 'pgMar', 'pgBorders', 'cols'];
    const badSect = sects.filter(s => { const k = kidsOf(s.slice(10, -11)).map(t => SECT.indexOf(t)); return k.some(i => i < 0) || k.some((v, i) => i && v < k[i - 1]); });
    check('...every paragraph\'s settings, and every section\'s, in the order Word\'s schema demands', badPpr.length === 0 && badSect.length === 0, badPpr.slice(0, 2).concat(badSect.slice(0, 2)).join(' | '));
    const keeps = ['1.1', '1.2', '1.3', '1.4'].map(t => new RegExp('<w:keepNext\\/>(?:(?!<w:p>)[\\s\\S])*?Sing ' + t.replace('.', '\\.') + '<').test(x));
    check('...a stanza kept together in its column (each line but its last kept with the next), its verse\'s name with it', J(keeps) === J([true, true, true, false]) &&
      /<w:pStyle w:val="LbdLabel"\/><\/w:pPr><w:r><w:rPr><w:sz w:val="\d+"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">Verse 1</.test(x), J(keeps));
    const sz = +(/<w:t xml:space="preserve">Sing 1\.1</.exec(x) ? (/<w:sz w:val="(\d+)"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">Sing 1\.1</.exec(x) || [])[1] : 0);
    check('...a short song at 14pt (28 half points), where it stands (no page break)', sz === 28 && !/pageBreakBefore/.test(x), 'size ' + sz);
    const lx = Wd.xml(model([{ kind: 'Liturgy', title: 'Invocation', notes: '', paras: [{ label: '', lines: [{ who: 'L', people: false, indent: true, text: 'In the Name' }] }], id: 'l1', type: 'liturgy' }, songP('s1', 14, 8)]), X);
    const lsz = +((/<w:sz w:val="(\d+)"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">Sing 1\.1</.exec(lx) || [])[1] || 0);
    check('a long one: smaller, never below 11pt (22), and on a page of its own', lsz < 28 && lsz >= 22 && /<w:pStyle w:val="Heading2"\/><w:pageBreakBefore\/>/.test(lx), 'size ' + lsz);
    const fx = Wd.xml(model([songP('s1', 14, 8)]), X);
    check('...the first part of its section: the page break before the section\'s heading, so the heading goes with it',
      /<w:pStyle w:val="Heading1"\/><w:pageBreakBefore\/>/.test(fx) && !/<w:pStyle w:val="Heading2"\/><w:pageBreakBefore\/>/.test(fx));
    const ox = Wd.xml(model([songP('s9', 4, 4)]), X);
    check('a song not in two columns is as it was: no section of its own', !/w:num="2"/.test(ox) && (ox.match(/<w:sectPr>/g) || []).length === 1 && !/<w:type /.test(ox));
    const chords = [{ k: 'sec', t: 'Verse 1' }, { k: 'chord', t: 'G     C', under: 'Joy to the world' }, { k: 'words', t: 'Joy to the world' }, { k: 'blank', t: '' }, { k: 'sec', t: 'Chorus' }, { k: 'words', t: 'And heaven and nature sing' }];
    const L2 = Wd.lines({ chords });
    check('a song the book shows with chords: its lines as Word writes them -- a verse\'s name, a chord line over its words, a stanza\'s end',
      J(L2.map(l => l.k + (l.end ? '.' : ''))) === J(['label', 'chord', 'cw.', 'label', 'words.']), J(L2));
    const cx = Wd.xml(model([songP('s9', 1, 1, { chords })]), X);
    const cp = (/<w:p><w:pPr><w:pStyle w:val="LbdBody"\/><w:keepNext\/><w:tabs>[\s\S]*?<\/w:p>/.exec(cx) || [''])[0];
    check('...the chords each on a tab stop over its letter, bold in the chord colour, single spaced, kept with their words',
      /<w:tab w:val="left" w:pos="\d+"\/><\/w:tabs><w:spacing w:after="0" w:line="240" w:lineRule="auto"\/>/.test(cp) &&
      /<w:b\/><w:color w:val="04756F"\/><w:sz w:val="28"\/>[\s\S]*?>G</.test(cp) && /<w:tab\/><\/w:r><w:r><w:rPr><w:b\/><w:color w:val="04756F"\/>/.test(cp) && />C</.test(cp) &&
      /Joy to the world/.test(cx.slice(cx.indexOf(cp) + cp.length, cx.indexOf(cp) + cp.length + 400)), cp.slice(0, 400));
    const nx = Wd.xml(model([songP('s9', 1, 1, { chords: null })]), null);
    check('...shown as Lyrics (no chord lines handed in), the words alone as before', !/04756F/.test(nx) && /Sing 1\.1/.test(nx));
  }
}
{
  const cl = fn('_lbdSongChordLines');
  if (!cl) check('a song\'s chord lines are read from the page', false);
  else {
    const mkNode = (cls, text) => ({ nodeType: 1, classList: { contains: c => cls.split(' ').indexOf(c) >= 0 }, textContent: text });
    const html = [mkNode('wo-lyrics-section-header verse', '[Verse 1]'), mkNode('wo-lyrics-chord-line', 'G    C   '), mkNode('wo-lyrics-lyric-line', 'Joy to the world'), mkNode('wo-lyrics-empty-line', '')];
    const doc = { createElement: () => { const d = {}; Object.defineProperty(d, 'innerHTML', { set: () => { html.forEach((n, i) => { n.nextSibling = html[i + 1] || null; }); d.firstChild = html[0]; } }); return d; } };
    const R = new Function('document', '_sbmLyricsSource', '_sbmStepsOf', '_sbTransposeHtml', cl + '\nreturn _lbdSongChordLines;')(doc, () => '<div>x</div>', () => 0, h => h);
    check('a song\'s chord lines, read as the book draws them (the key sung): a verse\'s name without its brackets, its chords, its words, its gaps',
      J(R({})) === J([{ k: 'sec', t: 'Verse 1' }, { k: 'chord', t: 'G    C' }, { k: 'words', t: 'Joy to the world' }, { k: 'blank', t: '' }]), J(R({})));
  }
}

// ------------------------------------------------------------ 6b. chords in rows, and a passing chord
console.log('\n6b. Chords: a long line cut into rows, each row\'s chords over its own words; a chord after the last word in brackets');
{
  const need = ['_sbWordCharW', '_sbWordToks', '_sbWordLay', '_sbWordChordLay', '_sbWordChordRow', '_sbWordSplitPair', '_sbWordSplitChords', '_lbdPassing', '_lbdDocxSongRows'];
  const missing = need.filter(n => !fn(n));
  if (missing.length) check('the rows and the passing chord are worked out in the page', false, missing.join(', '));
  else {
    const R = new Function([extractVar('_SB_TIMES'), extractVar('_SB_TIMES_B')].concat(need.map(fn)).join('\n') +
      '\nreturn { pass: _lbdPassing, rows: _lbdDocxSongRows, lay: _sbWordChordLay, toks: _sbWordToks };')();
    check('a chord past the last word is set straight after it, in brackets; one over the last word is not',
      R.pass('         A        Esus A', 'and in great humility:') === '         A        Esus (A)' &&
      R.pass('A   D               Esus A', 'Thy kingly crown') === 'A   D' + ' '.repeat(12) + '(Esus A)' &&
      R.pass('      A     Esus A', 'Thy holy nativity:') === '      A     Esus A',
      J([R.pass('         A        Esus A', 'and in great humility:'), R.pass('A   D               Esus A', 'Thy kingly crown'), R.pass('      A     Esus A', 'Thy holy nativity:')]));
    check('...never twice in brackets, and a chord line over no words left as it is',
      R.pass('G          (A)', 'Glory') === 'G' + ' '.repeat(5) + '(A)' && R.pass('D   A   Bm   G', null) === 'D   A   Bm   G',
      J([R.pass('G          (A)', 'Glory'), R.pass('D   A   Bm   G', null)]));
    // Which word each chord is played on: the word its column falls in, or
    // the next one after the spaces; past the end, '(after)'.
    const onWords = (ct, wt) => R.toks(ct).map(k => {
      const words = R.toks(wt), c = k.s, inW = words.find(w => c >= w.s && c < w.e) || words.find(w => w.s >= c);
      return ct.slice(k.s, k.e) + '@' + (inW ? wt.slice(inW.s, inW.e) : '(after)');
    });
    const ct = 'A           D       C#            F#m         Esus', wt = 'but in Bethlehem’s home was there found no room for';
    const rows = R.rows([{ k: 'chord', t: ct }, { k: 'cw', t: wt, end: true }], 14, 221);
    const got = [], cw = [];
    rows.forEach((r, i) => { if (r.k === 'chord') got.push(...onWords(r.t, rows[i + 1].t)); else cw.push(r); });
    check('a line too long for its column cut into rows at a word, every chord still over the word it was over (no stacking)',
      cw.length >= 2 && J(got) === J(onWords(ct, wt)) && cw.map(r => r.t).join(' ') === wt, J({ rows: rows.map(r => r.k + ':' + r.t), got, want: onWords(ct, wt) }));
    check('...every chord row fits the column, the rows after the first marked as carried on, the stanza\'s end on the last',
      rows.filter(r => r.k === 'chord').every(r => R.lay(r.t, r.under, 14).end <= 221) && cw.slice(1).every(r => r.cont) && !cw[0].cont &&
      cw.filter(r => r.end).length === 1 && cw[cw.length - 1].end, J(rows));
    const intro = R.rows([{ k: 'chord', t: 'D   A   Bm   G   D   A   Bm   G   D   A   Bm   G   D   A   Bm   G   D   A' }, { k: 'label', t: 'Verse 1' }], 14, 221);
    check('...a row of chords over no words too long for the column cut into rows, in order',
      intro.filter(r => r.k === 'chord').length >= 2 && intro.filter(r => r.k === 'chord').every(r => R.lay(r.t, null, 14).end <= 221) &&
      intro.filter(r => r.k === 'chord').map(r => r.t.trim().split(/\s+/).join(' ')).join(' ') === 'D A Bm G D A Bm G D A Bm G D A Bm G D A', J(intro));
  }
  const xs = fn('_lbdDocxXml');
  check('Word writes a song\'s rows, two columns and one: fitted at each size, and at the words\' size in one column',
    /memo\[z\] = _lbdDocxSongUnits\(_lbdDocxSongRows\(lines, z, colW2\), z, colW2, lm\)/.test(xs) && /lines: _lbdDocxSongRows\(lines, pick\.size, colW2\)/.test(xs) &&
    /\{ lines: _lbdDocxSongRows\(_lbdDocxSongLines\(p\), BODY, fullW\), z: BODY, fresh: false \}/.test(xs));
  const pg = fn('_ldocPages'), pin = fn('_ldocPassingIn');
  check('the printed pages set a passing chord in brackets too, before the columns are laid out',
    /_ldocPassingIn\(flow\);[^\n]*\n[^\n]*_ldoc2cFitPairs\);\s*_ldoc2cLayout\(flow, D, ch, cw\);/.test(pg) && /now = _lbdPassing\(was, ly\.textContent\)/.test(pin) &&
    /if \(now !== was\) \{ if \(cl\.__pass == null\) cl\.__pass = was; cl\.textContent = now; \}/.test(pin));
}

// ------------------------------------------------------------ 6c. the book on the screen
console.log('\n6c. The book on the screen: every line one size, a long one carried on with its chords, as on paper');
{
  const fit = fn('_lb2FitChords'), ed = fn('_lb2EditStart'), pg = fn('_ldocPages');
  check('the book places every song shown with chords as the pages do (one size, rows, chords over letters), passing chords in brackets',
    /_ldocPassingIn\(body\);/.test(fit) && /if \(ly\.closest && ly\.closest\('\.ldoc'\)\) \{ _ldoc2cFitPairs\(ly\); _lb2WatchChords\(ly\); \} else _sbmFitChordPairsIn\(ly\);/.test(fit), fit.slice(0, 300));
  check('...never under words being typed on', /if \(ly\.classList\.contains\('is-editing'\) \|\| ly\.getAttribute\('contenteditable'\) === 'true'\) return;/.test(fit));
  check('...and the placing taken off before the words are typed on, so only the stored words can be saved', /function _lb2EditStart\(box, song, x, y\) \{\s*_ldocUnplace\(box\);/.test(ed));
  check('on paper a song in one column is placed the same way', /querySelectorAll\('\.ldoc-songw:not\(\.is-2col\) > \.lb2-song-lyrics:not\(\.lb2-song-lyrics--nochords\)'\), _ldoc2cFitPairs\)/.test(pg));
  const un = fn('_ldocUnplace');
  if (!un) check('_ldocUnplace is in the page', false);
  else {
    const U = new Function(un + '\nreturn _ldocUnplace;')();
    const gone = [];
    const brk = () => { const e = { parentNode: { removeChild: x => gone.push(x) } }; return e; };
    const cls = on => { const s = new Set(on); return { contains: c => s.has(c), remove: c => s.delete(c), has: c => s.has(c) }; };
    const cl = { textContent: 'D   G    (A)', __pass: 'D   G         A', __sbvT: 'x', style: { height: '40px', removeProperty(k) { delete this[k]; } } };
    const ly = { normalized: false, __sbvBrk: 'a', __sbvOffs: [4], querySelectorAll: () => [brk(), brk()], normalize() { this.normalized = true; } };
    const box = { classList: cls(['lb2-song-lyrics', 'ldoc-chpl']), querySelectorAll: q => /chord/.test(q) ? [cl] : [ly] };
    U(box);
    check('the placing taken off: the chord line\'s own text back (the brackets out), its height its own, the breaks gone',
      cl.textContent === 'D   G         A' && cl.__pass == null && !cl.style.height && gone.length === 2 && ly.normalized && !ly.__sbvOffs && !box.classList.has('ldoc-chpl'),
      JSON.stringify({ t: cl.textContent, h: cl.style.height, gone: gone.length }));
  }
  const pl = fn('_sbvPlace');
  check('a chord is placed in the line\'s own pixels under the book\'s zoom (measured on the screen, divided by the zoom)',
    /var zk = cl\.offsetWidth \? cr\.width \/ cl\.offsetWidth : 1;/.test(pl) && /x = \(b\.left - cr\.left\) \/ zk; y = first \? \(b\.top - first\.top\) \/ zk : 0;/.test(pl) &&
    /end \? \(end\.right - cr\.left\) \/ zk : null/.test(pl));
  const lay = fn('_sbvLayout');
  if (pl && lay) {
    // A line under a 200% zoom: on the screen twice its own pixels. Its
    // letters 5px each in its own pixels, so 10px on the screen.
    const P = new Function('_sbmTextPx', '_sbvTextEnd', '_sbvCharBox', lay + '\n' + pl + '\nreturn _sbvPlace;')(
      () => 0, () => ({ right: 100 + 80, top: 50, len: 8 }), (el, i) => ({ left: 100 + 10 * i, top: 50 }));
    const sp = { getAttribute: () => '4', offsetWidth: 10, style: {} };
    const cl = { querySelectorAll: () => [sp], getBoundingClientRect: () => ({ left: 100, width: 200 }), offsetWidth: 100 };
    P(cl, { textContent: 'abcdefgh', __sbvOffs: [] });
    check('...run: a chord over the 5th letter of a line zoomed to 200% is set 20px in (its own pixels), not 40', sp.style.left === '20px', sp.style.left);
  }
}

// ------------------------------------------------------------ 6d. never a clash
console.log('\n6d. Never a clash: the words break only where they were placed, and a song is placed again at a new width');
{
  check('a placed line never wraps by itself (white-space: pre): it breaks only where its chords were set for it',
    /\.lb2-song-lyrics\.ldoc-chpl:not\(\.lb2-song-lyrics--nochords\) \.wo-lyrics-lyric-line \{[^}]*white-space: pre; overflow-wrap: normal;/.test(SRC));
  const fp = fn('_ldoc2cFitPairs');
  if (!fp) check('_ldoc2cFitPairs is in the page', false);
  else {
    let placed = 0;
    const F = new Function('_sbvFitPlace', '_ldoc2cChordRows', fp + '\nreturn _ldoc2cFitPairs;')(() => { placed++; }, () => 0);
    const mk = w => { const set = new Set(['lb2-song-lyrics']); return { clientWidth: w, classList: { contains: c => set.has(c), add: c => set.add(c) }, querySelectorAll: () => [], has: c => set.has(c) }; };
    const hidden = mk(0), shown = mk(500);
    F(hidden); F(shown);
    check('a song with no width yet (not on the screen) is left as it is -- placed, a chord line has no size and its chords would not show',
      !hidden.has('ldoc-chpl') && shown.has('ldoc-chpl') && placed === 1, JSON.stringify({ hidden: hidden.has('ldoc-chpl'), placed }));
  }
  const wc = fn('_lb2WatchChords'), vars = lines.find(l => /^  var _lb2ChRO = null, _lb2ChRedo = \[\], _lb2ChT = 0;/.test(l));
  if (!wc || !vars) check('the book watches its songs\' widths', false);
  else {
    let cb = null; const seen = [], redone = [];
    function RO(f) { cb = f; this.observe = el => seen.push(el); this.disconnect = () => {}; }
    const W = new Function('ResizeObserver', '_ldoc2cFitPairs', 'setTimeout', 'clearTimeout', vars + '\n' + wc + '\nreturn _lb2WatchChords;')(
      RO, b => redone.push(b), f => f(), () => {});
    const attrs = {};
    const box = { clientWidth: 600, isConnected: true, classList: { contains: () => false }, getAttribute: k => attrs[k] || null };
    W(box);
    cb([{ target: box }]);
    const same = redone.length;
    box.clientWidth = 520; cb([{ target: box }]);
    const after = redone.length;
    attrs.contenteditable = 'true'; box.clientWidth = 480; cb([{ target: box }]);
    check('a song is watched, and placed again when its width changes -- not when it does not, never under words being typed on',
      seen[0] === box && same === 0 && after === 1 && redone.length === 1, JSON.stringify({ same, after, total: redone.length }));
  }
  check('a resize with a zoom chosen places the songs again (the zoom is left as chosen)', /if \(_lb2ZoomChosen\(\)\) \{ _lb2FitChords\(\); return; \}/.test(fn('openLiturgyBook')));
}

// ------------------------------------------------------------ 7. the sizes
console.log('\n7. Times New Roman 14 and a point less between lines, in every export');
if (L) check('the liturgy\'s design: its words, speakers, people\'s lines and overview 14pt, on 1.33', [L.BASE.words.s, L.BASE.spk.s, L.BASE.ppl.s, L.BASE.ov.s, L.BASE.words.f, L.SP.line].join() === '14,14,14,14,times,1.33');
check('...the page\'s own fallback the same', /\.ldoc \{ position: relative;[^}]*font-size: var\(--ld-words-s, 14pt\); line-height: var\(--ld-line, 1\.33\);/.test(SRC));
check('the plain PDF: Times 14 on 18.6, a note on 16, a verse\'s name on 15',
  /var BODY = 14, LEAD = 18\.6, NOTE_LEAD = 16, LABL = 15,/.test(fn('_lbdExportPdf')) && (fn('_lbdExportPdf').match(/var lead = NOTE_LEAD, lns/g) || []).length === 2 && /var ll = Math\.round\(LABL \* sc \* 100\) \/ 100/.test(fn('_lbdExportPdf')));
check('the plain Word document: Times New Roman 14 (28 half points) on 277, no Georgia for its words',
  /<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"\/>' \+\s*'<w:color w:val="1F2933"\/><w:sz w:val="28"\/><w:szCs w:val="28"\/>'/.test(fn('_lbdDocxStyles')) &&
  /w:line="' \+ \(\(X && X\.line\) \|\| 277\) \+ '"/.test(fn('_lbdDocxStyles')) && /var P = _lbdDocxP, Rn = _lbdDocxRun, body = '', BODY = 14;/.test(fn('_lbdDocxXml')) &&
  /sz = Math\.round\(28 \* sc\), C = _lbdDocxOvCols\(m, 14 \* sc\)/.test(fn('_lbdDocxOv')));
check('the Songbook\'s print: Times New Roman 14 on 1.73, kept as v 3; yesterday\'s 16pt on 1.8 read as today\'s',
  /var _SB_FONT_DEFAULT = \{ family: "'Times New Roman',serif", size: '1\.1667rem', lineHeight: '1\.73', padding: '34px 50px 50px', v: 3 \};/.test(SRC) &&
  /was2\(s\.size, \['1\.333rem'\]\)/.test(fn('_sbFontSettingsFrom')) && /was2\(String\(s\.lineHeight\), \['1\.8'\]\)/.test(fn('_sbFontSettingsFrom')) && /function _sbPrintPt\(\) \{ return Math\.round\(parseFloat\(_sbFontSettings\.size\) \* 12 \* 2\) \/ 2 \|\| 14; \}/.test(SRC));
check('the Songbook in Word: 14pt, its floor, a point less after a line (words under chords 3pt, words alone 1pt)',
  /_SB_FIT_SIZES = \[28\];/.test(SRC) && /after: l\.k === 'chord' \? 0 : 3 \}/.test(fn('_sbWordFace')) && /before: 0, after: 1 \}; \}/.test(fn('_sbWordFace')) &&
  /st\('SbLine', 'Words under chords', '<w:spacing w:after="60" w:line="240" w:lineRule="auto"\/>', '<w:color w:val="111111"\/>' \+ sz\(28\)\)/.test(fn('_sbDocxStyles')) &&
  /st\('SbWords', 'Song words', '<w:spacing w:after="20"\/>', sz\(28\)\)/.test(fn('_sbDocxStyles')));

// ------------------------------------------------------------ 8. the wiring
console.log('\n8. The wiring and the look');
check('the pages lay songs in two columns out after the overview is fitted, before the cut', /_ldocFitOverview\(flow, D, ch\);\s*_ldocPassingIn\(flow\);[^\n]*\n[^\n]*_ldoc2cFitPairs\);\s*_ldoc2cLayout\(flow, D, ch, cw\);/.test(fn('_ldocPages')));
check('...every song so set, from the order\'s words or its stored paragraphs', /flow\.querySelectorAll\('\.ldoc-songw\.is-2col > \.lb2-song-lyrics, \.ldoc-sw\.is-2col'\)/.test(fn('_ldoc2cLayout')));
const PH = fn('_ldocPartHtml');
check('a song in two columns says so on the page: in the book, on paper, from the stored order (not its choir score)',
  /var e = p\.entry, two = \(D\.c2 \|\| \[\]\)\.indexOf\(p\.id\) >= 0;/.test(PH) && /h \+= _lb2SongBarHtml\(song, _sView, two\);/.test(PH) &&
  /'<div class="lb2-song-content-ro ldoc-songw' \+ \(two && _sView !== 'choir' \? ' is-2col' : ''\)/.test(PH) && /'<div class="ldoc-songw' \+ \(two && v !== 'choir' \? ' is-2col' : ''\)/.test(PH) &&
  /h \+= _ldocSwHtml\(p\.paras, two\);/.test(PH));
const SH = fn('_lbdSongHtml');
check('the Builder: its song in two columns shows so, with a "2 Col" of its own on its line', /var two = _lbdSongIs2c\(s\.id\), words = _lbdView === 'document' \? _lbdSongWordsHtml\(s, two\) : '';/.test(SH) &&
  /data-act="song-2col" aria-pressed="' \+ two \+ '"/.test(SH) && /case 'song-2col': lb2SongTwoCol\(c\.song\); break;/.test(fn('_lbdOnClick')) && /'<div class="lbw-sw' \+ \(two \? ' is-2col' : ''\) \+ '"/.test(fn('_lbdSongWordsHtml')));
check('the plain PDF and Word read which songs from the order (template.docDesign.c2)',
  /var c2 = m\.design && Array\.isArray\(m\.design\.c2\)/.test(fn('_lbdExportPdf')) && /if \(isTwo\(p\)\) \{ paintTwoCol\(p\); return; \}/.test(fn('_lbdExportPdf')) &&
  /X\.c2 = \(D\.c2 \|\| \[\]\)\.slice\(\);/.test(fn('_ldocDocxSpec')) && /chords: _lb2SongViewOf\(s\) === 'chords' \? _lbdSongChordLines\(s\) : null/.test(fn('_lbdExportModel')));
check('WO hands the book its switch', /lb2SongTwoCol: lb2SongTwoCol,/.test(SRC) && !/_lb2TwoCol/.test(SRC));
check('on the screen the words run down two columns (the book, the Builder), a verse whole in its column where it can be',
  /\.ldoc--edit \.ldoc-songw\.is-2col > \.lb2-song-lyrics, \.lbw-sw\.is-2col \{ column-count: 2; column-gap: 26px;/.test(SRC) &&
  /\.ldoc--edit \.ldoc-songw\.is-2col > \.lb2-song-lyrics > \*, \.lbw-sw\.is-2col > \* \{ break-inside: avoid;/.test(SRC));
check('...a chord line and its words fit their column, not the whole width', /if \(parseInt\(lcs\.columnCount, 10\) > 1\) avail = \(avail - \(parseFloat\(lcs\.columnGap\) \|\| 0\)\) \/ 2;/.test(fn('_sbmFitChordPairsIn')));
check('on paper, a row of two columns 26px apart with a faint line between, each line where it was measured',
  /\.ldoc \.ldoc-2c \{ position: relative; display: flex; align-items: flex-start; gap: 26px; \}/.test(SRC) && /\.ldoc \.ldoc-2c-u > :first-child \{ margin-top: 0 !important; \}/.test(SRC));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) { console.log(fail > 0 ? 'expected broken: OK' : 'expected broken, but everything passed'); process.exit(fail > 0 ? 0 : 1); }
process.exit(fail ? 1 : 0);
