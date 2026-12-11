'use strict';
// Harness for the Liturgy Book's design (gotcha 146), from the operator on
// 2026-12-11: "please also make the liturgy book, full screen, PDF all match
// this format as well. Also allow designing of font size and colour and
// style just like word doc or google docs. Borderlines, add pictures,
// spacings, etc so that users can give a full design makeover". Asked, they
// chose: the book flowing like the PDF (a new page only where they put a
// page break); styles for the whole document AND words formatted where they
// are selected; pictures between parts, a logo, a picture behind the page
// and a border round it; one PDF, from the designed page.
//
//   1. The design is read from the order checked (anybody can write the
//      template): the export's own look where nothing was chosen.
//   2. Every style reaches the page as a custom property, and nothing else
//      does: no value from the template is written into the page unchecked.
//   3. Words formatted in the book are the PAGE's (template.docText), kept
//      only while they are still those words; the LCD's slide never changes.
//   4. The pages: a page ends before what does not fit, never straight
//      after a heading; a page break starts one.
//   5. One renderer: the book on the screen and the printed pages, the
//      overview, pictures where they were put, the tools only on the screen.
//   6. Word: an order with no design exports exactly what it did; one with a
//      design carries its fonts, colours, margins, border and pictures, every
//      setting in the order Word's schema demands.
//   7. The wiring: Undo carries the design, the PDF everywhere is the page's,
//      with the plain PDF when the page cannot be drawn.
//
// USAGE
//   node tools/liturgy-book-design-harness.js
//   node tools/liturgy-book-design-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'ldoc-docx-plain.json'), 'utf8'));

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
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
// A var that may run over several lines (the tables of fonts and themes).
function extractVar(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  var ' + name + ' = ').test(l));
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

// ---- A small DOM, with text nodes, for the formatting read back -------------
function decode(t) {
  return t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}
function mk(tag) {
  const n = { nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], attrs: {}, parentNode: null };
  n.getAttribute = k => (k in n.attrs ? n.attrs[k] : null);
  n.style = { getPropertyValue: p => { const m = new RegExp('(?:^|;)\\s*' + p + '\\s*:\\s*([^;]+)').exec(n.attrs.style || ''); return m ? m[1].trim() : ''; } };
  return n;
}
function link(n) {
  n.childNodes.forEach((c, i) => { c.parentNode = n; c.nextSibling = n.childNodes[i + 1] || null; if (c.nodeType === 1) link(c); });
  n.firstChild = n.childNodes[0] || null;
  n.lastChild = n.childNodes[n.childNodes.length - 1] || null;
  return n;
}
function parse(html) {
  const root = mk('div'), stack = [root], re = /<br\s*\/?>|<(\/?)([a-z0-9]+)([^>]*)>|[^<]+/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (/^<br/i.test(m[0])) top.childNodes.push(mk('br'));
    else if (m[2]) {
      if (m[1]) stack.pop();
      else {
        const el = mk(m[2]);
        const a = /class="([^"]*)"/.exec(m[3]), s = /style="([^"]*)"/.exec(m[3]);
        if (a) el.attrs.class = a[1];
        if (s) el.attrs.style = s[1];
        top.childNodes.push(el);
        stack.push(el);
      }
    } else top.childNodes.push({ nodeType: 3, data: decode(m[0]) });
  }
  return link(root);
}
const fakeDocument = { createElement: () => ({ set innerHTML(h) { this.content = parse(h); } }) };

// ---- The real functions ----------------------------------------------------------
const VARS = ['_LDOC_FONTS', '_LDOC_EL', '_LDOC_BASE', '_LDOC_SP', '_LDOC_BD', '_LDOC_MAR', '_LDOC_PB', '_LDOC_THEMES'];
const LBD = ['_lbdHtmlLines', '_lbdLineText', '_lbdLineRoles', '_lbdSpkWrap', '_lbdVerseMarks', '_lbdColCss', '_lbdSlideLinesHtml', '_lbdSlidesDoc',
  '_lbdSlideHtml', '_lbdRichClean', '_lbdRichOf', '_lbdRichStyle', '_lbdRichTrim', '_lbdOvLabel'];
const LDOC = ['_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocDesign', '_ldocPicsOf', '_ldocSlides', '_ldocVars', '_ldocFontKeys', '_ldocXf',
  '_ldocOvLabel', '_ldocEsc', '_ldocHeadHtml', '_ldocOvHtml', '_ldocFrameHtml', '_ldocBgHtml', '_ldocSwHtml', '_ldocPicHtml', '_ldocBrkHtml',
  '_ldocToolsHtml', '_ldocPartHtml', '_ldocBodyHtml', '_ldocPrintHtml', '_ldocCuts', '_ldocLinesNorm', '_ldocSetText', '_ldocPicSpots'];
const missing = VARS.filter(n => !extractVar(n)).concat(LBD.concat(LDOC).filter(n => !fn(n)));
let L = null;
try {
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const esc = "function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }" +
    "function _lbdEsc(s) { return escapeHtml(s == null ? '' : String(s)).replace(/\"/g, '&quot;').replace(/'/g, '&#39;'); }";
  const lv = n => { const l = lines.find(x => new RegExp('^  var ' + n + ' = ').test(x)); return l ? l.trim() : ''; };
  const body = [esc, lv('_LBD_SPK'), lv('_LBD_SPK_PEOPLE'), lv('_LBD_RICH_TAGS'), lv('_LBD_RICH_CSS'), lv('_LBD_RICH_MARK')]
    .concat(VARS.map(extractVar), LBD.map(fn), LDOC.map(fn)).join('\n') +
    '\nfunction _ldocTpl() { if (!currentOrderData.template) currentOrderData.template = {}; return currentOrderData.template; }' +
    '\nreturn { ' + LDOC.map(n => n + ': ' + n).join(', ') + ', BASE: _LDOC_BASE, EL: _LDOC_EL, THEMES: _LDOC_THEMES, setOrder: function(o) { currentOrderData = o; } };';
  L = new Function('document', 'isChordLineGlobal', '_lb2SongViewOf', '_lb2SongBarHtml', '_lb2SongWordsHtml', '_sbChoirBodyHtml',
    'var currentOrderData = null;\n' + body)(
    fakeDocument, () => false, () => 'lyrics', (s, v) => '<div class="lb2-song-bar">' + v + '</div>', (s, v) => '<div class="lb2-song-lyrics">' + s.title + ' as ' + v + '</div>', () => '');
} catch (e) {
  check('the design\'s functions are in the page', false, String(e && e.message || e));
}

// ------------------------------------------------------------ 1. the design read
console.log('\n1. The design is read checked, from the export\'s own look');
if (L) {
  const D0 = L._ldocDesign({});
  check('nothing chosen is the export\'s look: Times, the green headings, the gold kicker, 1.4 lines, normal margins, the overview on a page of its own',
    D0.st.title.f === 'times' && D0.st.title.s === 26 && D0.st.head.c === '#14532d' && D0.st.kicker.c === '#b88e2f' && D0.st.kicker.cap === true &&
    D0.st.words.s === 13.5 && D0.sp.line === 1.4 && D0.sp.mar === 'normal' && D0.ov === 'page' && D0.foot === true && D0.bd.page.k === 'none' &&
    D0.logo === null && D0.bg === null && D0.brk.length === 0, JSON.stringify(D0.st.title));
  check('...every element the panel offers has its look', L.EL.every(e => D0.st[e.k] && typeof D0.st[e.k].s === 'number'));
  const bad = L._ldocDesign({ docDesign: {
    st: { title: { f: 'comic', s: 900, c: 'red;}body{display:none', al: 'justify', b: 0 }, words: { f: 'lora', s: '15', c: '#AbC' }, head: 'x' },
    sp: { line: 9, para: -4, part: 'x', sec: 20, mar: 'huge' },
    bd: { page: { k: 'zigzag', w: 99, c: '#123456' }, head: { on: 0 } },
    logo: { url: 'javascript:alert(1)' }, bg: { url: 'http://x.test/a.png' }, ov: 'sideways', brk: ['s:a', 'x:b', 3, 'p:c'], foot: false } });
  check('an unknown font, a size out of range, a colour that is not one, an alignment not offered: each the export\'s own',
    bad.st.title.f === 'times' && bad.st.title.s === 72 && bad.st.title.c === '#1f2933' && bad.st.title.al === 'left' && bad.st.title.b === false &&
    bad.st.words.f === 'lora' && bad.st.words.s === 15 && bad.st.words.c === '#abc' && bad.st.head.f === 'times', JSON.stringify([bad.st.title, bad.st.words]));
  check('...spacing held between its limits, a margin not offered normal, a border not offered none, its width at most 6',
    bad.sp.line === 2.6 && bad.sp.para === 0 && bad.sp.part === 8 && bad.sp.sec === 20 && bad.sp.mar === 'normal' &&
    bad.bd.page.k === 'none' && bad.bd.page.w === 6 && bad.bd.page.c === '#123456' && bad.bd.head.on === false, JSON.stringify([bad.sp, bad.bd.page]));
  check('...a picture only from an https address (no javascript:, no http), page breaks only by part or section, the footer off when asked',
    bad.logo === null && bad.bg === null && bad.ov === 'page' && JSON.stringify(bad.brk) === '["s:a","p:c"]' && bad.foot === false);
  const pics = L._ldocPicsOf({ docPics: [{ id: 'a', url: 'https://x.test/a.png', w: 400, al: 'top', cap: 'x'.repeat(400) }, { id: 'b', url: 'data:image/png;base64,AA' }, { url: 'https://x.test/c.png' }, null] });
  check('pictures between parts: only with an id and an https address; width 10-100%; caption at most 300',
    pics.length === 1 && pics[0].w === 100 && pics[0].al === 'center' && pics[0].cap.length === 300, JSON.stringify(pics));
  const th = L.THEMES.map(t => L._ldocDesign({ docDesign: { theme: t.k, st: t.st, bd: t.bd } }));
  check('every theme reads back whole: its fonts are in the list and its colours are colours',
    th.every(D => L.EL.every(e => L._ldocFont(D.st[e.k].f) && /^#[0-9a-f]{3,6}$/.test(D.st[e.k].c))) && th[4].st.title.al === 'center' && th[4].bd.page.k === 'double');
}

// ------------------------------------------------------------ 2. the custom properties
console.log('\n2. Every style reaches the page as a custom property, and nothing else does');
if (L) {
  const v = L._ldocVars(L._ldocDesign({ docDesign: { st: { title: { f: 'playfair', c: '#7f1d1d', s: 30, al: 'center' } }, sp: { mar: 'wide' }, bd: { head: { on: false } } } }));
  check('each element\'s font, size, colour, weight, slant, underline, capitals and alignment',
    L.EL.every(e => ['f', 's', 'c', 'w', 'i', 'u', 't', 'a', 'j'].every(k => v.indexOf('--ld-' + e.k + '-' + k + ':') >= 0)) &&
    /--ld-title-f:'Playfair Display', Georgia, serif;--ld-title-s:30pt;--ld-title-c:#7f1d1d;--ld-title-w:700;/.test(v) && /--ld-title-a:center;--ld-title-j:center;/.test(v), v.slice(0, 200));
  check('...the spacing, the margins, the lines (one off is transparent) and the logo\'s place',
    /--ld-line:1\.4;--ld-para:6pt;--ld-part:8pt;--ld-sec:16pt;/.test(v) && /--ld-mx:120px;--ld-mt:112px;--ld-mb:112px;/.test(v) &&
    /--ld-hb:transparent;--ld-rule:#b88e2f;/.test(v) && /--ld-logo-al:center;/.test(v));
  const evil = L._ldocVars(L._ldocDesign({ docDesign: { st: { words: { f: '"/><script>', c: '#fff"/><script>', s: '1e3;x' } }, sp: { line: '2;}' } } }));
  check('a template written to break out writes nothing of its own: no quote, no angle bracket, no brace',
    !/["<>{}]/.test(evil) && /--ld-words-c:#1f2933;/.test(evil) && /--ld-words-s:72pt;/.test(evil) && /--ld-line:2;/.test(evil), evil.slice(0, 160));
  check('the stylesheet reads nothing but the properties: the words\' and the headings\' rules go through them',
    has(/<style id="ldoc-css">/) && has(/\.ldoc \.ldoc-title \{[^}]*font-family: var\(--ld-title-f\); font-size: var\(--ld-title-s\); color: var\(--ld-title-c\);/) &&
    has(/\.ldoc \.ldoc-words, \.ldoc \.ldoc-sw \{ margin: 0; font-family: var\(--ld-words-f\);/));
  check('the web fonts the design uses are asked for, and those words were given on the page too',
    JSON.stringify(L._ldocFontKeys(L._ldocDesign({ docDesign: { st: { title: { f: 'cinzel' }, words: { f: 'lora' }, note: { f: 'arial' } } } }))) === '["cinzel","lora"]' &&
    JSON.stringify(L._ldocFontKeys(L._ldocXf(L._ldocDesign({}), '<span style="font-family: \'EB Garamond\', Garamond, Georgia, serif">x</span> Lato'))) === '["garamond"]');
}

// ------------------------------------------------------------ 3. words formatted for the page
console.log('\n3. Words formatted in the book are the page\'s, never the LCD\'s');
if (L) {
  const it = { id: 'lit1', itemType: 'liturgy', slides: [{ content: 'L: The Lord be with you', richHtml: null }, { content: 'C: And also with you', richHtml: '<b>C: And also with you</b>' }] };
  const s1 = L._ldocSlides(it, { 'lit1#0': { t: 'L: The Lord be with you', h: 'L: The <span style="color: #b91c1c">Lord</span> be with you' }, 'lit1#1': { t: 'C: And also', h: '<i>stale</i>' } });
  check('a slide formatted in the book draws its formatting while its words are those words; changed since (in the LCD, say), the LCD\'s own',
    /color: #b91c1c/.test(s1[0].richHtml) && s1[1].richHtml === '<b>C: And also with you</b>' && s1[0].content === 'L: The Lord be with you');
  check('...a text part with no slides is its text', JSON.stringify(L._ldocSlides({ id: 't', itemType: 'content', content: { text: 'Hi' } }, null)) === '[{"content":"Hi","richHtml":null}]');
  const order = { template: {}, allItems: [it, { id: 'gone-not' }] };
  L.setOrder(order);
  const plain = L._ldocSetText(it, 0, 'L: The Lord be with you', 'L: The Lord be with you');
  check('words typed with no formatting of their own keep nothing for the page', plain === false && !order.template.docText);
  const red = 'L: The <span style="color: rgb(185, 28, 28)">Lord</span> be with you';
  const ch1 = L._ldocSetText(it, 0, 'L: The Lord be with you', red);
  check('words given a colour are kept for the page, with the words they were given to -- and the slide the LCD reads is as it was',
    ch1 === true && order.template.docText['lit1#0'].t === 'L: The Lord be with you' && /color: rgb\(185, 28, 28\)/.test(order.template.docText['lit1#0'].h) &&
    it.slides[0].richHtml === null && it.slides[0].content === 'L: The Lord be with you', JSON.stringify(order.template.docText));
  check('...the same again changes nothing', L._ldocSetText(it, 0, 'L: The Lord be with you', red) === false);
  check('...formatting the LCD already has is not kept twice', L._ldocSetText(it, 1, 'C: And also with you', '<b>C: And also with you</b>') === false && !order.template.docText['lit1#1']);
  check('...a script or an unknown tag never survives: the formatting is read again as the slide\'s own is',
    L._ldocSetText(it, 1, 'C: And also with you', '<u>C: And also</u><script>x()</script><img src=x onerror=y> with you') === true &&
    !/script|img|onerror/.test(order.template.docText['lit1#1'].h) && /<u>C: And also<\/u>/.test(order.template.docText['lit1#1'].h), order.template.docText['lit1#1'] && order.template.docText['lit1#1'].h);
  order.template.docText['old#0'] = { t: 'x', h: '<b>x</b>' };
  L._ldocSetText(it, 0, 'L: The Lord be with you', '');
  check('formatting taken off lets go of it; a part taken out of the order lets go of its words; the last one gone, none kept',
    !order.template.docText['lit1#0'] && !order.template.docText['old#0'] && !!order.template.docText['lit1#1']);
  L._ldocSetText(it, 1, 'C: And also with you', '');
  check('...and with nothing left the key goes', !('docText' in order.template));
  check('the book keeps a slide\'s words and its page formatting in ONE Undo step, and the formatting never through the LCD\'s _lbdSetSlide',
    /if \(docHtml != null && _ldocSetText\(item, slideIdx, newContent, docHtml\)\) changed = true;/.test(fn('lb2SaveSlideEdit')) &&
    /ok = _lbdChange\(function\(\) \{/.test(fn('lb2SaveSlideEdit')) && /_lbdSetSlide\(item, slideIdx, newContent\);/.test(fn('lb2SaveSlideEdit')) &&
    /var text = _lbdTextOf\(el\)\.replace\(\/\\n\+\$\/, ''\), html = _lbdRichTrim\(_lbdRichOf\(el\)\);/.test(fn('lb2SaveSlideEl')));
}

// ------------------------------------------------------------ 4. the pages
console.log('\n4. A page ends before what does not fit, never straight after a heading');
if (L) {
  const b = (t, h, o) => Object.assign({ t, b: t + h }, o || {});
  const c1 = L._ldocCuts([b(0, 100), b(100, 100), b(200, 100)], 1000, 300);
  check('everything on one page is one page', JSON.stringify(c1) === '[[0,300]]', JSON.stringify(c1));
  const c2 = L._ldocCuts([b(0, 400), b(400, 400), b(800, 400), b(1200, 400)], 1000, 1600);
  check('a block that does not fit goes over whole', JSON.stringify(c2) === '[[0,800],[800,1600]]', JSON.stringify(c2));
  const c3 = L._ldocCuts([b(0, 400), b(400, 400), b(800, 30, { keep: true }), b(830, 400)], 1000, 1230);
  check('a heading at a page\'s foot goes over with what it heads', JSON.stringify(c3) === '[[0,800],[800,1230]]', JSON.stringify(c3));
  const c4 = L._ldocCuts([b(0, 100), b(100, 0, { force: true }), b(100, 100)], 1000, 200);
  check('a page break starts a new page', JSON.stringify(c4) === '[[0,100],[100,200]]', JSON.stringify(c4));
  const c5 = L._ldocCuts([b(0, 2500)], 1000, 2500);
  check('a picture taller than a page is cut where each page ends', JSON.stringify(c5) === '[[0,1000],[1000,2000],[2000,2500]]', JSON.stringify(c5));
  const c6 = L._ldocCuts([b(0, 30, { keep: true }), b(30, 30, { keep: true }), b(60, 2000)], 1000, 2060);
  check('...headings over a block taller than a page stay with it, never a page of headings alone',
    c6.length === 3 && c6[0][0] === 0 && c6[0][1] === 1000, JSON.stringify(c6));
  check('nothing to cut is one page; no page height, the whole', JSON.stringify(L._ldocCuts([], 1000, 0)) === '[[0,0]]' && JSON.stringify(L._ldocCuts([b(0, 50)], 0, 50)) === '[[0,50]]');
  check('the pages are A4 at 96 dpi, the flow laid out at the width between the margins, cut by those blocks',
    /var W = 794, H = 1123, cw = W - 2 \* mar\[0\], ch = H - mar\[1\] - mar\[2\]/.test(fn('_ldocPages')) && /_ldocCuts\(_ldocBlocksOf\(flow\), ch, total\)/.test(fn('_ldocPages')) &&
    /margin-top:' \+ \(-c\[0\]\) \+ 'px/.test(fn('_ldocPages')));
}

// ------------------------------------------------------------ 5. one renderer
console.log('\n5. One renderer: the book on the screen and the printed pages');
if (L) {
  const model = {
    service: 'Christmas Eve <b>&</b>', date: 'Thursday, 24 December 2026', occasion: 'Christmas Eve', notes: 'Candles', live: false,
    design: { brk: ['s:s2'] }, pics: [{ id: 'pA', url: 'https://x.test/a.png', sec: 's1', after: 'i1', cap: 'The crib' }, { id: 'pB', url: 'https://x.test/b.png', sec: 's1', after: 'gone' }, { id: 'pC', url: 'https://x.test/c.png', sec: 'nowhere' }],
    sections: [
      { num: 1, title: 'Gathering', notes: '', id: 's1', parts: [
        { kind: 'Liturgy', title: 'Invocation', id: 'i1', type: 'liturgy', paras: [], slides: [{ content: 'L: In the Name\nC: Amen.', richHtml: null }] },
        { kind: 'Song', title: 'Silent Night', id: 'so1', type: 'song', paras: [{ label: 'Verse 1', lines: [] }, { label: '', lines: [{ who: '', text: 'Silent night' }] }] } ] },
      { num: 2, title: 'The Word', notes: 'Sit', id: 's2', parts: [] } ] };
  const P = L._ldocPrintHtml(model), h = P.html;
  check('the head, then the overview with every section, then the overview\'s own page',
    /<h1 class="ldoc-title">Christmas Eve &lt;b&gt;&amp;&lt;\/b&gt;<\/h1>/.test(h) && /<div class="ldoc-ov">/.test(h) && h.indexOf('ldoc-ov-name">The Word<') > 0 &&
    h.indexOf('ldoc-pbreak ldoc-force') > h.indexOf('ldoc-ov') && h.indexOf('ldoc-pbreak ldoc-force') < h.indexOf('class="ldoc-sec"'));
  check('...the overview running on, or left out, as chosen',
    !/ldoc-force"><\/div><div class="ldoc-note/.test(L._ldocPrintHtml(Object.assign({}, model, { design: { ov: 'flow' } })).html) &&
    L._ldocPrintHtml(Object.assign({}, model, { design: { ov: 'flow' } })).html.indexOf('ldoc-ov') > 0 &&
    L._ldocPrintHtml(Object.assign({}, model, { design: { ov: 'off' } })).html.indexOf('ldoc-ov') < 0);
  const pa = h.indexOf('data-pic="pA"'), inv = h.indexOf('data-part="i1"'), so = h.indexOf('data-part="so1"'), pb = h.indexOf('data-pic="pB"'), s2 = h.indexOf('data-sec="s2"'), pc = h.indexOf('data-pic="pC"');
  check('a picture goes after the part it was put after; one whose part has gone at its section\'s end; one whose section has gone at the end',
    inv > 0 && pa > inv && pa < so && pb > so && pb < s2 && pc > s2, [inv, pa, so, pb, s2, pc].join());
  check('...with its caption', /<figcaption>The crib<\/figcaption>/.test(h));
  const fm = Object.assign({}, model, { sections: [{ num: 1, title: 'G', notes: '', id: 's1', parts: [
    { kind: 'Liturgy', title: 'Invocation', id: 'i1', type: 'liturgy', paras: [], slides: [{ content: 'In the Name', richHtml: '<span style="font-family: \'Lora\', Georgia, serif">In</span> the Name' }] }] }] });
  check('a web font given to words on the page is fetched for the pages and the PDF as well as the design\'s own',
    L._ldocFontKeys(L._ldocPrintHtml(fm).D).indexOf('lora') >= 0 && L._ldocFontKeys(L._ldocPrintHtml(model).D).indexOf('lora') < 0);
  check('a page break chosen before a section is drawn there', h.lastIndexOf('ldoc-pbreak ldoc-force', s2 + 200) > s2);
  check('the printed page carries none of the book\'s tools: nothing to type on, no picture or page-break buttons, no song bar',
    !/contenteditable|data-ldoc|ldoc-tools|ldoc-pic-tools|lb2-song-bar|lb2-idx/.test(h));
  check('the words are set as the export sets them (a line a block, the speaker in its column), a song from its words',
    /<div class="ldoc-words" style="--lbw-col: [^"]+"><div class="ldoc-slide"><div class="lbw-ln[^"]* is-spk"><span class="lbw-spk">L: <\/span>In the Name<\/div>/.test(h) && /<div class="ldoc-sw-label ldoc-b ldoc-keep">Verse 1<\/div>/.test(h), h.slice(h.indexOf('ldoc-words'), h.indexOf('ldoc-words') + 300));
  const live = Object.assign({}, model, { live: true, sections: [{ num: 1, title: 'G', notes: '', id: 's1', parts: [
    { kind: 'Song', title: 'Silent Night', id: 'so1', type: 'song', entry: { id: 'so1', title: 'Silent Night' }, paras: [] },
    { kind: 'Liturgy', title: 'Invocation', id: 'i"1', type: 'liturgy', paras: [], slides: [{ content: 'L: In the Name', richHtml: null }] }] }] });
  const D = L._ldocDesign({});
  const ed = L._ldocBodyHtml(live, D, [], { edit: true, live: true }), pr = L._ldocBodyHtml(live, D, [], { edit: false, live: true });
  check('in the book a slide is typed on where it is, named for its part and place, and kept on leaving it',
    /<div class="lb2-slide-edit ldoc-slide" contenteditable="true" spellcheck="true" data-item-id="i&quot;1" data-slide-idx="0" onblur="WO\.lb2SaveSlideEl\(this\)">/.test(ed), ed.slice(0, 300));
  check('...a song is drawn as this device\'s Songbook shows it, with its bar (Lyrics, Chords, Choir) in the book and without it on paper',
    /lb2-song-bar">lyrics/.test(ed) && /Silent Night as lyrics/.test(ed) && !/lb2-song-bar/.test(pr) && /Silent Night as lyrics/.test(pr));
  check('...every part and section offers a picture and a page break there; a part\'s id on the page is the contents\' link to it',
    (ed.match(/data-ldoc="pic"/g) || []).length === 3 && (ed.match(/data-ldoc="brk"/g) || []).length === 3 && /id="lb2Page-so1--s1"/.test(ed) && /id="lb2Page-i1"/.test(ed));
  check('the book on the screen draws through the same renderer, with the head, the design\'s properties and its frame and picture behind',
    /_ldocBodyHtml\(m, D, pics, \{ edit: true, live: true \}\)/.test(fn('renderLiturgyBookLive')) &&
    /style="' \+ _ldocVars\(D\) \+ '">' \+\s*_ldocBgHtml\(D\) \+ _ldocFrameHtml\(D\) \+ '<div class="ldoc-in">' \+ _ldocHeadHtml\(m, D\)/.test(fn('renderLiturgyBookLive')));
}

// ------------------------------------------------------------ 6. Word
console.log('\n6. Word: an order with no design exports exactly what it did; a design comes with it');
const docxNames = ['_lbdX', '_lbdDocxRun', '_lbdDocxP', '_lbdVerseRuns', '_lbdExportCol', '_lbdDocxXml', '_lbdDocxStyles', '_lbdSpeakerCol', '_lbdDocxPt',
  '_lbdOvLabel', '_lbdDocxLines', '_lbdDocxOvCols', '_lbdDocxOvScale', '_lbdDocxOv', '_lbdDocxKeeps', '_ldocHex', '_ldocDocxR', '_ldocDocxDrawing', '_ldocDocxSpec',
  '_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocDesign', '_ldocPicsOf'];
const docxMissing = docxNames.filter(n => !fn(n));
let W = null;
try {
  if (docxMissing.length) throw new Error('missing: ' + docxMissing.join(', '));
  W = new Function([extractVar('_LBD_GEORGIA_B'), extractVar('_LDOC_PGB')].concat(VARS.map(extractVar), docxNames.map(fn)).join('\n') +
    '\nreturn { xml: _lbdDocxXml, sty: _lbdDocxStyles, spec: _ldocDocxSpec, design: _ldocDesign };')();
} catch (e) { check('the Word document\'s functions are in the page', false, String(e && e.message || e)); }
if (W) {
  check('with no design: the document, its styles and the one without the overview are byte for byte what master wrote',
    W.xml(FIX.model) === FIX.xml && W.sty() === FIX.sty && W.xml(Object.assign({}, FIX.model, { overview: false })) === FIX.xmlNoOv);
  const m = Object.assign({}, FIX.model, {
    design: { st: { title: { f: 'playfair', c: '#7f1d1d', al: 'center' }, words: { f: 'lora', s: 12 }, spk: { c: '#1e3a8a' } }, sp: { mar: 'wide', line: 1.6 },
      bd: { page: { k: 'double', c: '#9a7b1f' }, head: { on: false } }, logo: { url: 'https://x.test/logo.png', pos: 'top', h: 60 },
      bg: { url: 'https://x.test/bg.jpg', mode: 'mark', op: 0.1 }, brk: ['s:s2', 'p:t1'], foot: false },
    pics: [{ id: 'pA', url: 'https://x.test/a.png', sec: 's1', after: 'i1', w: 50, al: 'left', cap: 'The crib' }, { id: 'pZ', url: 'https://x.test/z.png', sec: 'gone' }] });
  const D = W.design({ docDesign: m.design });
  const imgs = { 'https://x.test/logo.png': { data: 'L', ext: 'png', w: 400, h: 200 }, 'https://x.test/bg.jpg': { data: 'B', ext: 'jpeg', w: 800, h: 800 },
    'https://x.test/a.png': { data: 'A', ext: 'png', w: 1000, h: 500 }, 'https://x.test/z.png': { data: 'Z', ext: 'png', w: 100, h: 100 } };
  const X = W.spec(m, D, imgs), xml = W.xml(m, X), sty = W.sty(X);
  const kids = body => { const out = []; let depth = 0; const re = /<(\/?)w:([A-Za-z]+)[^>]*?(\/?)>/g; let mm; while ((mm = re.exec(body))) { if (mm[1]) { depth--; continue; } if (!depth) out.push(mm[2]); if (!mm[3]) depth++; } return out; };
  const PPR = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
  const RPR = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
  const SECT = ['headerReference', 'footerReference', 'footnotePr', 'endnotePr', 'type', 'pgSz', 'pgMar', 'paperSrc', 'pgBorders', 'lnNumType', 'pgNumType', 'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings', 'sectPrChange'];
  const badOrder = (text, tag, seq) => { const bad = []; const re = new RegExp('<w:' + tag + '>([\\s\\S]*?)</w:' + tag + '>', 'g'); let mm; while ((mm = re.exec(text))) { const k = kids(mm[1]), at = k.map(x => seq.indexOf(x)); if (at.some(i => i < 0) || at.some((v, i) => i && v < at[i - 1])) bad.push(tag + ':' + k.join(',')); } return bad; };
  const bad = badOrder(xml, 'pPr', PPR).concat(badOrder(sty, 'pPr', PPR), badOrder(xml, 'rPr', RPR), badOrder(sty, 'rPr', RPR), badOrder(xml, 'sectPr', SECT));
  check('designed: every paragraph\'s, run\'s and the section\'s settings in the order Word\'s schema demands', bad.length === 0, bad.join(' | '));
  check('...the styles carry the design\'s fonts, sizes, colours and alignment, and the line spacing',
    /w:styleId="Title"><w:name w:val="Title"\/>[\s\S]*?<w:jc w:val="center"\/>[\s\S]*?<w:rFonts w:ascii="Playfair Display"[^>]*\/><w:b\/><w:color w:val="7F1D1D"\/>/.test(sty) &&
    /<w:rPrDefault><w:rPr><w:rFonts w:ascii="Lora" w:hAnsi="Lora" w:eastAsia="Lora" w:cs="Lora"\/><w:color w:val="1F2933"\/><w:sz w:val="24"\/>/.test(sty) &&
    /w:line="384"/.test(sty), sty.slice(0, 600));
  check('...a section heading\'s line taken off is off; the speakers in the design\'s colour',
    !/w:styleId="Heading1">[\s\S]*?<w:pBdr>[\s\S]*?w:styleId="Heading2"/.test(sty) && /<w:color w:val="1E3A8A"\/><\/w:rPr><w:t xml:space="preserve">L:<\/w:t>/.test(xml));
  check('...the margins wide, a double border round the page after the margins, no footer when it is off',
    /<w:pgMar w:top="1800" w:right="1800" w:bottom="1800" w:left="1800"/.test(xml) && /w:gutter="0"\/><w:pgBorders w:offsetFrom="page"><w:top w:val="double"[^>]*w:color="9A7B1F"\/>/.test(xml) &&
    !/footerReference/.test(xml) && /<w:headerReference w:type="default" r:id="rIdHdr"\/>/.test(xml), (xml.match(/<w:sectPr>[\s\S]*<\/w:sectPr>/) || [''])[0]);
  check('...the logo over the title, the picture after the part it was put after (half the width, to the left, its caption under it), the one whose section has gone at the end',
    xml.indexOf('r:embed="rIdImg1"') > 0 && xml.indexOf('r:embed="rIdImg1"') < xml.indexOf('LbdKicker') &&
    xml.indexOf('r:embed="rIdImg2"') > xml.indexOf('In the Name of the Father') && xml.indexOf('r:embed="rIdImg2"') < xml.indexOf('O Come All Ye Faithful</w:t>', xml.indexOf('</w:tbl>')) &&
    /<w:t xml:space="preserve">The crib<\/w:t>/.test(xml) && xml.indexOf('r:embed="rIdImg3"') > xml.indexOf('Merry Christmas') && X.media.length === 3,
    JSON.stringify(X.media.map(x => x.file)));
  check('...pictures in the text sized from the page\'s width between the margins, keeping their shape',
    (() => { const at = xml.indexOf('r:embed="rIdImg2"'), ex = /<wp:extent cx="(\d+)" cy="(\d+)"\/>/.exec(xml.slice(xml.lastIndexOf('<wp:inline', at), at));
      return !!ex && Math.abs(+ex[1] / +ex[2] - 2) < 0.01 && Math.abs(+ex[1] - (11906 - 3600) * 635 / 2) < 2; })());
  // Well formed: every tag closed in order, and every prefix declared on the
  // element that roots it (Word refuses the whole file otherwise).
  const wellFormed = (text, rootNs) => {
    const stack = [], re = /<(\/?)([A-Za-z][\w]*:[\w]+|[A-Za-z]\w*)((?:\s+[\w:]+="[^"]*")*)\s*(\/?)>/g, ns = [rootNs || []];
    let m, bad = '';
    const body = text.replace(/^<\?xml[^>]*\?>/, '');
    while ((m = re.exec(body)) && !bad) {
      const [all, close, name, attrs, self] = m;
      if (close) { if (stack.pop() !== name) bad = 'closes ' + name; ns.pop(); continue; }
      const here = (attrs.match(/xmlns:(\w+)=/g) || []).map(x => x.slice(6, -1));
      const known = ns.flat().concat(here);
      const pre = [name].concat((attrs.match(/\s([\w]+):[\w]+=/g) || []).map(x => x.trim().split(':')[0] + ':x')).map(x => x.indexOf(':') > 0 ? x.split(':')[0] : '').filter(x => x && x !== 'xmlns' && x !== 'xml');
      const miss = pre.find(x => known.indexOf(x) < 0);
      if (miss) bad = 'prefix ' + miss + ' on ' + name;
      if (!self) { stack.push(name); ns.push(here); }
    }
    return bad || (stack.length ? 'unclosed ' + stack.join(',') : '');
  };
  const wfDoc = wellFormed(xml), wfHdr = wellFormed(X.hdrXml, ['w', 'r', 'wp']), wfSty = wellFormed(sty);
  check('...the designed document, its styles and its header are well formed, every prefix declared where it is used',
    !wfDoc && !wfHdr && !wfSty && /xmlns:wp="http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/wordprocessingDrawing"/.test(xml.slice(0, 600)), [wfDoc, wfHdr, wfSty].join(' | '));
  check('...the picture behind the page anchored in the header, behind the words, faded as chosen',
    /behindDoc="1"/.test(X.hdrXml) && /<a:alphaModFix amt="10000"\/>/.test(X.hdrXml) && X.hdrMedia.file === 'media/page.jpeg');
  check('...a page break chosen before a section and a part is a page break in Word',
    (xml.match(/<w:br w:type="page"\/>/g) || []).length === (FIX.xml.match(/<w:br w:type="page"\/>/g) || []).length + 2 && xml.lastIndexOf('<w:br w:type="page"/>', xml.indexOf('>The Word<', xml.indexOf('</w:tbl>'))) > xml.indexOf('Luke 2:1-20</w:t>') - 4000 &&
    xml.lastIndexOf('<w:br w:type="page"/>', xml.indexOf('>The Word<', xml.indexOf('</w:tbl>'))) > xml.indexOf('O come, all ye faithful'), (xml.match(/<w:br w:type="page"\/>/g) || []).length + ' ' + xml.indexOf('<w:br w:type="page"/>') + ' ' + xml.indexOf('>The Word<', xml.indexOf('</w:tbl>')));
  check('a design with the overview left out leaves it out of Word too; the images are read before the zip is made',
    /mm = X && D\.ov === 'off' \? Object\.assign\(\{\}, m, \{ overview: false \}\) : m/.test(fn('_lbdExportDocx')) &&
    /return \(designed \? _ldocDocxImages\(m, D\) : Promise\.resolve\(\{\}\)\)\.then\(function\(imgs\) \{/.test(fn('_lbdExportDocx')) &&
    /'<Override PartName="\/word\/header1\.xml"/.test(fn('_lbdExportDocx')));
}

// ------------------------------------------------------------ 7. the wiring
console.log('\n7. Undo carries the design; the PDF everywhere is the page\'s');
check('the builder\'s Undo carries the design, its pictures and the page\'s formatting (by value), and puts them back',
  /doc: JSON\.stringify\(\{ d: \(o\.template && o\.template\.docDesign\) \|\| null, p: \(o\.template && o\.template\.docPics\) \|\| null, t: \(o\.template && o\.template\.docText\) \|\| null \}\)/.test(fn('_lbdSnapshot')) &&
  /\[\['docDesign', 'd'\], \['docPics', 'p'\], \['docText', 't'\]\]\.forEach/.test(fn('_lbdRestore')));
check('every design change is one Undo step through the builder\'s own (_lbdChange); nothing changed, no step',
  /return _lbdChange\(function\(\) \{\s*if \(fn\(cur\) === false\) return false;\s*if \(JSON\.stringify\(cur\) === JSON\.stringify\(tpl\.docDesign \|\| \{\}\)\) return false;/.test(fn('_ldocCommit')) &&
  /return _lbdChange\(function\(\) \{\s*if \(fn\(cur\) === false\) return false;/.test(fn('_ldocPicsCommit')));
check('the model the PDF and Word are made from carries the design, the part ids and the slides as the page has them',
  /design: tpl\.docDesign \|\| null, pics: Array\.isArray\(tpl\.docPics\) \? tpl\.docPics : \[\], live: true,/.test(fn('_lbdExportModel')) &&
  /slides: _ldocSlides\(it, dt\)/.test(fn('_lbdExportModel')) && /design: tpl\.docDesign \|\| null, pics: Array\.isArray\(tpl\.docPics\) \? tpl\.docPics : \[\], live: false,/.test(fn('_woLibExportModel')));
check('the builder\'s Export PDF, the book\'s PDF / Print and the service page\'s PDF are the designed page, the plain PDF when it cannot be drawn',
  /_ldocOut\('pdf', m\);/.test(fn('lbdExport')) && /return _ldocPdfBlob\(m\)\.then\(hand, function\(err\) \{/.test(fn('_woLibPdf')) && /var doc = _lbdExportPdf\(m\);/.test(fn('_woLibPdf')) &&
  /_lbdExportPdf\(m\)/.test(fn('_ldocOut')));
check('the book\'s header has Design beside WhatsApp, and PDF / Print opens its menu (Download, Print, Preview, Word)',
  has(/<button class="lb2-tool-btn lb2-tool-btn--design" onclick="WO\.lb2Design\(\)"/) && has(/onclick="WO\.lb2PrintPDF\(this\)"/) &&
  /'Download the PDF'/.test(fn('lb2PrintPDF')) && /'Preview the pages', icon: 'fa-regular fa-file-lines', run: ldocPreview/.test(fn('lb2PrintPDF')) && /lbdExport\('docx'\)/.test(fn('lb2PrintPDF')));
check('the builder\'s page takes the design\'s fonts and colours when the order has one',
  /aria-label="Order of worship"' \+ _ldocBuilderAttr\(\) \+ '>/.test(fn('lbdRender')) && /return ' data-ld="1" style="' \+ _ldocVars\(D\) \+ '"';/.test(fn('_ldocBuilderAttr')));
check('closing the book or going full screen closes the Design panel; the format bar is the book\'s own',
  /ldocPanelClose\(\);\s*ldocPreviewClose\(\);/.test(fn('closeLiturgyBook')) && /_lb2FullscreenActive = !!on;\s*ldocPanelClose\(\);/.test(fn('_lb2SetFullscreen')) &&
  /body\.addEventListener\('click', _ldocOnClick\);/.test(fn('_lb2Bind')) && /The printed liturgy only: LCD Projection keeps its own/.test(fn('_ldocFmtBar')));

// ---------------------------------------------------------------------------
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) {
    console.log('--expect-broken: nothing failed, so this source already has the fix (or the harness has no teeth)');
    process.exit(1);
  }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);
