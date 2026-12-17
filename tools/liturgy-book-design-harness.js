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
//   8. Floating pictures and shapes (gotcha 147): read checked, placed in
//      widths of the column, pinned to a part (a section's heading, the head
//      when it has gone), moved and sized by their handles, pinned again where
//      they are dropped; a page never cut through the line one starts beside;
//      Word anchors each to its paragraph, a Word shape or a picture.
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
// The fixture is what master wrote before the double rule after the overview
// (gotcha 149), which is the one difference an order with no design has --
// written again on 2026-12-18 in Times New Roman 14pt on 277/240 (it was
// Georgia 13.5 on 300; gotcha 195), the font, the size, the spacing and the
// overview's number column (wider for the larger numbers) its only changes.
const OV_RULE = '<w:p><w:pPr><w:pBdr><w:top w:val="double" w:sz="24" w:space="1" w:color="B88E2F"/></w:pBdr><w:spacing w:before="200" w:after="0"/></w:pPr></w:p>';
FIX.xml = FIX.xml.replace('</w:tbl><w:p><w:r><w:br w:type="page"/></w:r></w:p>', '</w:tbl>' + OV_RULE + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>');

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
const VARS = ['_LDOC_FONTS', '_LDOC_EL', '_LDOC_BASE', '_LDOC_SP', '_LDOC_BD', '_LDOC_MAR', '_LDOC_PB', '_LDOC_THEMES', '_LDOC_FL', '_LDOC_FL_ADD', '_LDOC_PAL', '_LDOC_CNAMES'];
const LBD = ['_lbdHtmlLines', '_lbdLineText', '_lbdLineRoles', '_lbdSpkWrap', '_lbdVerseMarks', '_lbdColCss', '_lbdSlideLinesHtml', '_lbdSlidesDoc',
  '_lbdSlideHtml', '_lbdRichClean', '_lbdRichOf', '_lbdRichStyle', '_lbdRichTrim', '_lbdOvLabel'];
const LDOC = ['_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocDesign', '_ldocPicsOf', '_ldocSlides', '_ldocVars', '_ldocFontKeys', '_ldocXf',
  '_ldocOvLabel', '_ldocEsc', '_ldocHeadHtml', '_ldocOvHtml', '_ldocFrameHtml', '_ldocBgHtml', '_ldocSwHtml', '_ldocPicHtml', '_ldocBrkHtml',
  '_ldocToolsHtml', '_ldocPartHtml', '_ldocBodyHtml', '_ldocPrintHtml', '_ldocCuts', '_ldocLinesNorm', '_ldocSetText', '_ldocPicSpots',
  '_ldocFr', '_ldocFloatsOf', '_ldocFloatPlace', '_ldocFloatInner', '_ldocFloatHtml', '_ldocFloatsHtml', '_ldocFlDrag', '_ldocFloatPage',
  '_ldocFlText', '_ldocFlEnd', '_ldocFlTextCss', '_ldocFlTextHtml', '_ldocFlHandles', '_ldocFlZ', '_ldocFlSelHtml', '_ldocColourName'];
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
  check('nothing chosen is the export\'s look: Times, the green headings, the gold kicker, Times New Roman 14 on 1.33 lines (gotcha 195), normal margins, the overview on a page of its own',
    D0.st.title.f === 'times' && D0.st.title.s === 26 && D0.st.head.c === '#14532d' && D0.st.kicker.c === '#b88e2f' && D0.st.kicker.cap === true &&
    D0.st.words.s === 14 && D0.sp.line === 1.33 && D0.sp.mar === 'normal' && D0.ov === 'page' && D0.foot === true && D0.bd.page.k === 'none' &&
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
    /--ld-line:1\.33;--ld-para:6pt;--ld-part:8pt;--ld-sec:16pt;/.test(v) && /--ld-mx:120px;--ld-mt:112px;--ld-mb:112px;/.test(v) &&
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
    /var W = 794, H = 1123, cw = W - 2 \* mar\[0\], ch = H - mar\[1\] - mar\[2\]/.test(fn('_ldocPages')) && /_ldocCuts\(_ldocBlocksOf\(flow\)\.concat\(/.test(fn('_ldocPages')) &&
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
  check('...and a floating picture or shape there (gotcha 147)', (ed.match(/data-ldoc="fl"/g) || []).length === 3 && !/data-ldoc="fl"/.test(pr));
  check('the book on the screen draws through the same renderer, with the head, the design\'s properties and its frame and picture behind',
    /_ldocBodyHtml\(m, D, pics, \{ edit: true, live: true, fl: fl \}\)/.test(fn('renderLiturgyBookLive')) &&
    /style="' \+ _ldocVars\(D\) \+ '">' \+\s*_ldocBgHtml\(D\) \+ _ldocFrameHtml\(D\) \+ '<div class="ldoc-in">' \+ _ldocHeadHtml\(m, D, fl\.h\)/.test(fn('renderLiturgyBookLive')) &&
    /var fl = _ldocFloatsHtml\(m, _ldocFloatsOf\(tpl\), \{ edit: true, sel: _ldocFlSel \}\);/.test(fn('renderLiturgyBookLive')));
}

// ------------------------------------------------------------ 6. Word
console.log('\n6. Word: an order with no design exports exactly what it did; a design comes with it');
const docxNames = ['_lbdX', '_lbdDocxRun', '_lbdDocxP', '_lbdVerseRuns', '_lbdExportCol', '_lbdDocxXml', '_lbdDocxStyles', '_lbdSpeakerCol', '_lbdDocxPt',
  '_lbdOvLabel', '_lbdDocxLines', '_lbdDocxOvCols', '_lbdDocxOvScale', '_lbdDocxOv', '_lbdDocxKeeps', '_ldocHex', '_ldocDocxR', '_ldocDocxDrawing', '_ldocDocxSpec',
  '_ldocFont', '_ldocColour', '_ldocNum', '_ldocUrl', '_ldocDesign', '_ldocPicsOf', '_ldocDocxPic', '_ldocDocxFloat', '_ldocFr', '_ldocFloatsOf', '_ldocFloatPlace', '_ldocFlText', '_ldocDocxFlText'];
const docxMissing = docxNames.filter(n => !fn(n));
let W = null;
try {
  if (docxMissing.length) throw new Error('missing: ' + docxMissing.join(', '));
  W = new Function([extractVar('_LBD_GEORGIA_B'), extractVar('_LDOC_PGB')].concat(VARS.map(extractVar), docxNames.map(fn)).join('\n') +
    '\nreturn { xml: _lbdDocxXml, sty: _lbdDocxStyles, spec: _ldocDocxSpec, design: _ldocDesign };')();
} catch (e) { check('the Word document\'s functions are in the page', false, String(e && e.message || e)); }
if (W) {
  check('with no design: the document, its styles and the one without the overview are byte for byte what master wrote (with the double rule after the overview)',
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
check('the builder\'s Undo carries the design, its pictures, the page\'s formatting and the floating objects (by value), and puts them back',
  /doc: JSON\.stringify\(\{ d: \(o\.template && o\.template\.docDesign\) \|\| null, p: \(o\.template && o\.template\.docPics\) \|\| null, t: \(o\.template && o\.template\.docText\) \|\| null,\s*f: \(o\.template && o\.template\.docFloats\) \|\| null \}\)/.test(fn('_lbdSnapshot')) &&
  /\[\['docDesign', 'd'\], \['docPics', 'p'\], \['docText', 't'\], \['docFloats', 'f'\]\]\.forEach/.test(fn('_lbdRestore')));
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


// ------------------------------------------------------------ 8. floating objects
console.log('\n8. Pictures and shapes float over the page, pinned to what they lie beside (gotcha 147)');
if (L) {
  const F = L._ldocFloatsOf({ docFloats: [
    { id: 'b1', k: 'rect', at: 'p:i1', sec: 's1', x: 0.1, y: 0.05, w: 0.5, h: 0.2 },
    { id: 'p1', k: 'pic', url: 'https://x.test/a.png', at: 's:s2', x: 9, y: -99, w: 0, h: 99, op: 7, lw: 99, line: 'red;x', z: 'middle' },
    { id: 'p2', k: 'pic', url: 'javascript:alert(1)' }, { id: 'q', k: 'star' }, { k: 'rect' }, null, 'x',
    { id: 'l1', k: 'line', at: 'h', w: 0.5, h: 0.3, dir: 'd2', ls: 'dashed', lw: 0, line: '' },
    { id: 'g1', k: 'oval', at: 'p:gone', sec: 's2' }, { id: 'g2', k: 'round', at: 'p:gone2', sec: 'gone' }, { id: 'g3', k: 'rect', at: 'q:x' } ] });
  check('a kind not offered, a picture not from an https address, an object without an id: dropped', F.map(f => f.id).join() === 'b1,p1,l1,g1,g2,g3', F.map(f => f.id).join());
  const [b1, p1, l1, , , g3] = F;
  check('a box: where and how big it was put, filled and bordered in the export\'s colours, behind the words, free to stretch',
    b1.x === 0.1 && b1.y === 0.05 && b1.w === 0.5 && b1.h === 0.2 && b1.fill === '#f7efdc' && b1.line === '#b88e2f' && b1.lw === 1.5 && b1.z === 'back' && b1.keep === false, JSON.stringify(b1));
  check('...a picture held on the page (place, size, see-through, border), never filled, in front, kept to its shape; a colour that is not one is the default',
    p1.x === 1.3 && p1.y === -3 && p1.w === 0.02 && p1.h === 3 && p1.op === 1 && p1.lw === 12 && p1.line === '#b88e2f' && p1.fill === '' && p1.z === 'front' && p1.keep === true, JSON.stringify(p1));
  check('...a line is never invisible: half a pixel at least, always a colour', l1.lw === 0.5 && l1.line === '#b88e2f' && l1.dir === 'd2' && l1.ls === 'dashed' && l1.fill === '');
  check('...pinned to something not offered, it is pinned to the head', g3.at === 'h');
  const m8 = { sections: [{ id: 's1', parts: [{ id: 'i1' }, { id: 'so1' }] }, { id: 's2', parts: [] }] };
  const pl = L._ldocFloatPlace(m8, F);
  check('each is drawn in what it is pinned to -- a part, a section\'s heading, the head -- a part gone, in its section\'s heading, its section gone too, in the head',
    pl['p:s1|i1'][0].id === 'b1' && pl['s:s2'].map(f => f.id).join() === 'p1,g1' && pl.h.map(f => f.id).join() === 'l1,g2,g3',
    JSON.stringify(Object.keys(pl).map(k => k + '=' + pl[k].map(f => f.id))));
  check('...a part found in the section that has it when its own no longer does',
    (L._ldocFloatPlace(m8, L._ldocFloatsOf({ docFloats: [{ id: 'm', k: 'rect', at: 'p:so1', sec: 's2' }] }))['p:s1|so1'] || []).length === 1);
  const hb = L._ldocFloatHtml(b1, {});
  check('placed in widths of what holds it: left, margin-top, width and padding-top all per cent of its width; on paper no handles',
    /style="left:10%;margin-top:5%;width:50%;padding-top:20%"/.test(hb) && /class="ldoc-fl ldoc-fl--rect ldoc-fl--back"/.test(hb) && /aria-hidden="true"/.test(hb) && !/ldoc-flh/.test(hb), hb);
  check('...a box filled and bordered, a rounded box\'s corners round at any size, a circle a circle',
    /background:#f7efdc;border:1.5px solid #b88e2f;border-radius:0/.test(hb) &&
    /border-radius:6%\/15%/.test(L._ldocFloatHtml(L._ldocFloatsOf({ docFloats: [{ id: 'r', k: 'round', w: 0.5, h: 0.2, r: 0.03 }] })[0], {})) &&
    /border-radius:50%/.test(L._ldocFloatHtml(L._ldocFloatsOf({ docFloats: [{ id: 'o', k: 'oval' }] })[0], {})));
  const hl = L._ldocFloatHtml(l1, {});
  check('a line is a border turned to its angle, corner to corner (up to the right: from the bottom left, turned up)',
    /left:0%;top:100%;width:116.619%;border-top:0.5px dashed #b88e2f;/.test(hl) && /rotate\(-30.96deg\)/.test(hl), hl);
  const hp = L._ldocFloatHtml(p1, { edit: true, sel: true });
  check('in the book: picked, with its handles -- a picture kept to its shape, its corners only',
    /class="ldoc-fl ldoc-fl--pic ldoc-fl--front is-sel"/.test(hp) && (hp.match(/class="ldoc-flh /g) || []).length === 4 && /<img src="https:\/\/x\.test\/a\.png"/.test(hp) && /title="Picture: drag it/.test(hp));
  check('...a shape free to stretch has eight; a line two, at its ends (the handles are the picked one\'s frame, gotcha 150)', (L._ldocFloatHtml(b1, { edit: true, sel: true }).match(/ldoc-flh--/g) || []).length === 8 &&
    /ldoc-flh--sw[\s\S]*ldoc-flh--ne/.test(L._ldocFloatHtml(l1, { edit: true, sel: true })) && (L._ldocFloatHtml(l1, { edit: true, sel: true }).match(/ldoc-flh--/g) || []).length === 2 &&
    !/ldoc-flh/.test(L._ldocFloatHtml(b1, { edit: true })));
  const hx = L._ldocFloatHtml(L._ldocFloatsOf({ docFloats: [{ id: '"><b onclick=x>', k: 'rect', x: '0.5;position:fixed', fill: 'red;}', line: '#abc' }] })[0], { edit: true });
  check('nothing from the template is written in unchecked: the id escaped, a number a number, a colour a colour, a picture\'s address one',
    /data-fl="&quot;&gt;&lt;b onclick=x&gt;"/.test(hx) && !/position:fixed|red;/.test(hx) && /left:50%/.test(hx) && /border:1.5px solid #abc/.test(hx) &&
    L._ldocFloatsOf({ docFloats: [{ id: 'x', k: 'pic', url: 'https://x.test/a.png" onerror="y' }] }).length === 0, hx);

  const f0 = { x: 0.2, y: 0.1, w: 0.4, h: 0.2 }, near = (a, b) => Math.abs(a - b) < 1e-9;
  const mv = L._ldocFlDrag(f0, 'move', 0.1, -0.05, {});
  check('moved: across and up as far as it went, its size as it was', near(mv.x, 0.3) && near(mv.y, 0.05) && mv.w === 0.4 && mv.h === 0.2, JSON.stringify(mv));
  const se = L._ldocFlDrag(f0, 'se', 0.1, 0.05, {}), nw = L._ldocFlDrag(f0, 'nw', 0.1, 0.05, {});
  check('a corner sizes it, the corner across where it was', se.x === 0.2 && se.y === 0.1 && near(se.w, 0.5) && near(se.h, 0.25) &&
    near(nw.x, 0.3) && near(nw.y, 0.15) && near(nw.w, 0.3) && near(nw.h, 0.15), JSON.stringify([se, nw]));
  const e1 = L._ldocFlDrag(f0, 'e', 0.2, 0.3, {}), n1 = L._ldocFlDrag(f0, 'n', 0.3, -0.1, {});
  check('a side sizes it one way only', near(e1.w, 0.6) && e1.h === 0.2 && e1.y === 0.1 && n1.w === 0.4 && near(n1.h, 0.3) && near(n1.y, 0) && n1.x === 0.2, JSON.stringify([e1, n1]));
  const k1 = L._ldocFlDrag(f0, 'se', 0.2, 0, { keep: true }), k2 = L._ldocFlDrag(f0, 'nw', -0.2, 0, { keep: true });
  check('...a corner kept to the shape grows both ways as one, the corner across still where it was',
    near(k1.w, 0.6) && near(k1.h, 0.3) && k1.x === 0.2 && k1.y === 0.1 && near(k2.w, 0.6) && near(k2.h, 0.3) && near(k2.x, 0) && near(k2.y, 0), JSON.stringify([k1, k2]));
  const tiny = L._ldocFlDrag(f0, 'w', 5, 0, {}), thin = L._ldocFlDrag({ x: 0, y: 0, w: 0.5, h: 0.02 }, 's', 0, -1, { line: true });
  check('a side never passes the side across: a fiftieth of the column at least (a line\'s height less)',
    tiny.w === 0.02 && near(tiny.x, 0.58) && thin.h === 0.005, JSON.stringify([tiny, thin]));
  const far = L._ldocFlDrag(f0, 'move', 9, 99, {});
  check('...and nothing is lost off the page: held a little past the column, and below', far.x === 1.3 && far.y === 12);

  const bb = (t, h, o) => Object.assign({ t, b: t + h }, o || {});
  const fc1 = L._ldocCuts([bb(0, 400), bb(400, 400), bb(800, 100), bb(900, 100), bb(850, 300, { fl: true })], 1000, 1000);
  check('an object that does not fit goes over to the next page, the page ending above the line it starts beside, never through it',
    JSON.stringify(fc1) === '[[0,800],[800,1000]]', JSON.stringify(fc1));
  const fc2 = L._ldocCuts([bb(0, 300), bb(300, 300), bb(600, 300), bb(650, 300, { fl: true })], 1000, 900);
  check('...one that fits changes nothing', JSON.stringify(fc2) === '[[0,900]]', JSON.stringify(fc2));
  const fc3 = L._ldocCuts([bb(0, 300), bb(300, 300), bb(600, 300), bb(800, 600, { fl: true })], 1000, 900);
  check('...the flow ends where its words do: an object hanging past them makes no page of its own', JSON.stringify(fc3) === '[[0,600],[600,900]]', JSON.stringify(fc3));
  const fc4 = L._ldocCuts([bb(0, 300), bb(300, 300), bb(100, 2500, { fl: true })], 1000, 600);
  check('an object taller than a page is drawn whole on its page, cut by the page\'s edge: it never cuts the words', JSON.stringify(fc4) === '[[0,600]]', JSON.stringify(fc4));
  const fc5 = L._ldocCuts([bb(0, 950), bb(20, 990, { fl: true })], 1000, 950);
  check('...nor does one that would leave a page empty', JSON.stringify(fc5) === '[[0,950]]', JSON.stringify(fc5));
  check('an object is drawn on the page its top falls on', L._ldocFloatPage([[0, 800], [800, 1600]], 799) === 0 && L._ldocFloatPage([[0, 800], [800, 1600]], 800) === 1 &&
    L._ldocFloatPage([[0, 800], [800, 1600]], -40) === 0 && L._ldocFloatPage([[0, 800], [800, 1600]], 5000) === 1);

  const fmodel = {
    service: 'S', date: '', occasion: '', notes: '', live: false, design: null, pics: [],
    floats: [{ id: 'fh', k: 'rect', at: 'h' }, { id: 'fs', k: 'oval', at: 's:s2' }, { id: 'fp', k: 'line', at: 'p:i1', sec: 's1' }],
    sections: [{ num: 1, title: 'Gathering', notes: '', id: 's1', parts: [
        { kind: 'Liturgy', title: 'Invocation', id: 'i1', type: 'liturgy', paras: [], slides: [{ content: 'L: In the Name', richHtml: null }] },
        { kind: 'Liturgy', title: 'Kyrie', id: 'k1', type: 'liturgy', paras: [], slides: [{ content: 'Lord, have mercy', richHtml: null }] }] },
      { num: 2, title: 'The Word', notes: '', id: 's2', parts: [] }] };
  const fh = L._ldocPrintHtml(fmodel).html, s2 = fh.indexOf('data-sec="s2"');
  check('on paper: the head\'s in the head, a section\'s in its heading, a part\'s in the part -- none in the overview, none with handles, a screen\'s place in the stack or a tip',
    fh.indexOf('data-fl="fh"') > fh.indexOf('<header') && fh.indexOf('data-fl="fh"') < fh.indexOf('</header>') &&
    fh.indexOf('data-fl="fs"') > fh.indexOf('<h2', s2) && fh.indexOf('data-fl="fs"') < fh.indexOf('</h2>', s2) &&
    fh.indexOf('data-fl="fp"') > fh.indexOf('data-part="i1"') && fh.indexOf('data-fl="fp"') < fh.indexOf('data-part="k1"') &&
    fh.indexOf('ldoc-ov') < fh.indexOf('data-fl="fs"') && fh.slice(fh.indexOf('<div class="ldoc-ov">'), fh.indexOf('</table>')).indexOf('data-fl') < 0 && !/ldoc-flh/.test(fh) &&
    !/class="ldoc-fl [^"]*"[^>]*z-index/.test(fh) && !/title="[^"]*drag it/.test(fh), fh.slice(0, 400));
  check('the pages: every object measured where it lies, cut round as a block, taken out of the flow and drawn whole on the page its top falls on, behind the words or in front',
    /fls\.forEach\(function\(f\) \{\s*f\.pg = _ldocFloatPage\(cuts, f\.t\);/.test(fn('_ldocPages')) && /mine\(true\) \+\s*'<div class="ldoc-pg-clip"/.test(fn('_ldocPages')) &&
    /'<\/div><\/div>' \+ mine\(false\) \+/.test(fn('_ldocPages')) && /keep: false, force: false, fl: true/.test(fn('_ldocPages')) &&
    /var html = flow\.innerHTML;/.test(fn('_ldocPages')) && fn('_ldocPages').indexOf('var html = flow.innerHTML;') > fn('_ldocPages').indexOf('f.html = f.el.outerHTML;'));

  // Dropped: pinned again to what it now lies beside.
  const lvl = n => { const l = lines.find(x => new RegExp('^  var ' + n + ' = ').test(x)); return l ? l.trim() : ''; };
  let AF = null;
  try { AF = new Function('$', [lvl('_LDOC_FL_ANCHORS'), fn('_ldocFlKeyOf'), fn('_ldocFlAnchorAt'),
    "function _ldocFlHost() { var b = $('lb2Body'); return b ? { kind: 'book', body: b, anchors: _LDOC_FL_ANCHORS, zoom: 1 } : null; }"].join('\n') + '\nreturn _ldocFlAnchorAt;'); } catch (e) { AF = null; }
  if (AF) {
    const sec1 = { getAttribute: () => 's1' };
    const mkA = (cls, top, attrs, sec) => ({ classList: { contains: c => cls.split(' ').includes(c) }, getBoundingClientRect: () => ({ top, width: 600 }),
      getAttribute: k => (attrs || {})[k] || null, closest: q => (q === '.ldoc-sec' ? sec : null) });
    const cands = [mkA('ldoc-head', 100, {}, null), mkA('ldoc-h ldoc-b', 300, {}, sec1), mkA('ldoc-part', 360, { 'data-part': 'i1' }, sec1), mkA('ldoc-part', 600, { 'data-part': 'k1' }, sec1)];
    const at = AF(() => ({ querySelectorAll: () => cands })), el = top => ({ getBoundingClientRect: () => ({ top }) });
    const r1 = at(el(500)), r2 = at(el(50)), r3 = at(el(320)), r4 = at(el(900));
    check('dropped, an object is pinned to the last part or heading whose top is above its own, as far below it as it lies',
      r1.at === 'p:i1' && r1.sec === 's1' && Math.abs(r1.y - 0.2333) < 1e-4 && r2.at === 'h' && Math.abs(r2.y + 0.0833) < 1e-4 && r3.at === 's:s1' && r3.y === 0.0333 &&
      r4.at === 'p:k1' && r4.y === 0.5, JSON.stringify([r1, r2, r3, r4]));
  } else check('the drop\'s functions are in the page', false);
  let UP = null;
  try {
    UP = new Function('st', 'var _ldocFlD = null;' +
      'function _ldocFlStop() { _ldocFlD = null; st.stopped = (st.stopped || 0) + 1; }' +
      'function _ldocFlAnchorAt() { return st.re; }' +
      'function _ldocFloatsCommit(fn) { var r = fn(st.fs); st.commits = (st.commits || 0) + (r === false ? 0 : 1); return r !== false; }' +
      fn('_ldocFlUp') + '\nreturn function(d) { _ldocFlD = d; _ldocFlUp(); };');
  } catch (e) { UP = null; }
  if (UP) {
    const st1 = { fs: [{ id: 'a', k: 'rect', at: 'p:i1', sec: 's1', x: 0.1, y: 0.1, w: 0.3, h: 0.1 }], re: { at: 'p:k1', sec: 's1', y: 0.02 } };
    UP(st1)({ id: 'a', mode: 'move', el: {}, g: { x: 0.4, y: 0.9, w: 0.3, h: 0.1 } });
    const st2 = { fs: [{ id: 'a', k: 'rect', at: 'p:i1', sec: 's1', x: 0.1, y: 0.1, w: 0.3, h: 0.1 }], re: { at: 'p:k1', sec: 's1', y: 0.02 } };
    UP(st2)({ id: 'a', mode: 'se', el: {}, g: { x: 0.1, y: 0.1, w: 0.5, h: 0.3 } });
    const st3 = { fs: [{ id: 'a', k: 'rect', at: 'h', x: 0.1, y: 0.1, w: 0.3, h: 0.1 }] };
    UP(st3)({ id: 'a', mode: 'move', el: {}, g: null });
    check('let go after a move: one Undo step, pinned again to what it lies beside, as far below it as it lies',
      st1.commits === 1 && st1.fs[0].at === 'p:k1' && st1.fs[0].y === 0.02 && st1.fs[0].x === 0.4 && st1.stopped === 1, JSON.stringify(st1.fs[0]));
    check('...after sizing it stays pinned where it was; a press that never moved it changes nothing',
      st2.commits === 1 && st2.fs[0].at === 'p:i1' && st2.fs[0].w === 0.5 && st2.fs[0].h === 0.3 && !st3.commits && st3.stopped === 1, JSON.stringify(st2.fs[0]));
  } else check('the drop is in the page', false);
  check('in the book: a press on an object picks it before anything else hears it (a finger\'s first tap only picks it), a press elsewhere lets it go; the keys move the one picked',
    /body\.addEventListener\('pointerdown', _ldocFlDown, true\);/.test(fn('_lb2Bind')) && /_ldocFlKeyBind\(\);/.test(fn('_lb2Bind')) && /document\.addEventListener\('keydown', _ldocFlKey, true\);/.test(fn('_ldocFlKeyBind')) &&
    /if \(!was && e\.pointerType && e\.pointerType !== 'mouse'\) return;/.test(fn('_ldocFlDown')) && /if \(_ldocFlSel && !_ldocFlD && !onBar\) _ldocFlSelect\(''\);/.test(fn('_ldocFlDown')) && /t === bd && \(e\.clientX >= br\.left \+ bd\.clientLeft \+ bd\.clientWidth/.test(fn('_ldocFlDown')) &&
    /aw: Math\.max\(1, \(\(anc && anc\.offsetWidth\) \|\| 1\) \* \(h\.zoom \|\| 1\)\)/.test(fn('_ldocFlDown')) && /zoom: _lb2Zoom \|\| 1/.test(fn('_ldocFlHost')));
  check('...closing the book lets go of it and of its bar; a word selected to format takes over from it',
    /_ldocFlStop\(\);\s*_ldocFlSel = '';/.test(fn('closeLiturgyBook')) && /if \(on && _ldocFlSel\) _ldocFlSelect\(''\);/.test(fn('_ldocFmtShow')));
  check('the model the PDF and Word are made from carries the floating objects; a Word document with only those is designed, their pictures read',
    /floats: Array\.isArray\(tpl\.docFloats\) \? tpl\.docFloats : \[\],/.test(fn('_lbdExportModel')) && /floats: Array\.isArray\(tpl\.docFloats\) \? tpl\.docFloats : \[\],/.test(fn('_woLibExportModel')) &&
    /\(Array\.isArray\(m\.floats\) && m\.floats\.length\)/.test(fn('_lbdExportDocx')) && /_ldocFloatsOf\(\{ docFloats: m\.floats \}\)\.forEach\(function\(f\) \{ if \(f\.k === 'pic'/.test(fn('_ldocDocxImages')));
}
if (W) {
  const mf = Object.assign({}, FIX.model, { floats: [
    { id: 'f1', k: 'rect', at: 's:s1', x: 0.1, y: 0.05, w: 0.5, h: 0.2, fill: '#ffeecc', line: '#123456', lw: 2, ls: 'dashed', op: 0.5 },
    { id: 'f2', k: 'pic', url: 'https://x.test/a.png', at: 'p:i1', sec: 's1', x: 0.5, y: 0, w: 0.3, h: 0.15 },
    { id: 'f3', k: 'line', at: 'h', x: 0, y: 0.1, w: 1, h: 0.02, dir: 'h' },
    { id: 'f4', k: 'line', at: 'p:t1', sec: '?', w: 0.4, h: 0.2, dir: 'd2', z: 'front' },
    { id: 'f5', k: 'round', at: 'p:b1', sec: 's4', w: 0.4, h: 0.1, r: 0.03 }] });
  const imgs = { 'https://x.test/a.png': { data: 'A', ext: 'png', w: 1000, h: 500 } };
  const Xf = W.spec(mf, W.design({}), imgs), xf = W.xml(mf, Xf), CW = (11906 - 2 * 1247) * 635;
  const anchors = xf.match(/<wp:anchor [\s\S]*?<\/wp:anchor>/g) || [];
  check('Word: each floating object an anchored drawing -- five, every docPr id its own',
    anchors.length === 5 && (() => { const ids = (xf.match(/<wp:docPr id="(\d+)"/g) || []).map(x => x.replace(/\D/g, '')); return ids.length === new Set(ids).size; })(), anchors.length);
  const order = anchors.every(a => /^<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="\d+" behindDoc="[01]" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"\/><wp:positionH relativeFrom="column"><wp:posOffset>-?\d+<\/wp:posOffset><\/wp:positionH><wp:positionV relativeFrom="(paragraph|margin)"><wp:posOffset>-?\d+<\/wp:posOffset><\/wp:positionV><wp:extent cx="\d+" cy="\d+"\/><wp:effectExtent l="0" t="0" r="0" b="0"\/><wp:wrapNone\/><wp:docPr id="\d+" name="[^"]+"\/><wp:cNvGraphicFramePr\/><a:graphic /.test(a));
  const shapes = (xf.match(/<wps:wsp>[\s\S]*?<\/wps:wsp>/g) || []).every(w => /^<wps:wsp><wps:cNvSpPr\/><wps:spPr><a:xfrm( flipV="1")?><a:off x="0" y="0"\/><a:ext cx="\d+" cy="\d+"\/><\/a:xfrm><a:prstGeom prst="\w+"><a:avLst>(<a:gd [^>]*\/>)?<\/a:avLst><\/a:prstGeom>(<a:noFill\/>|<a:solidFill>[\s\S]*?<\/a:solidFill>)<a:ln[\s\S]*?<\/a:ln><\/wps:spPr><wps:bodyPr\/><\/wps:wsp>$/.test(w));
  check('...each in the order Word\'s schema demands: the anchor\'s place, size, wrapping, name, then the shape -- its frame, geometry, fill, line, body',
    order && shapes && (xf.match(/<wps:wsp>/g) || []).length === 4, anchors.map(a => a.slice(0, 120)).join(' || '));
  const wf = (() => { const st = [], re = /<(\/?)([A-Za-z][\w]*:[\w]+|[A-Za-z]\w*)((?:\s+[\w:]+="[^"]*")*)\s*(\/?)>/g, ns = [[]]; let mm, bad = '';
    const body = xf.replace(/^<\?xml[^>]*\?>/, '');
    while ((mm = re.exec(body)) && !bad) { const [, close, name, attrs, self] = mm; if (close) { if (st.pop() !== name) bad = 'closes ' + name; ns.pop(); continue; }
      const here = (attrs.match(/xmlns:(\w+)=/g) || []).map(x => x.slice(6, -1)), known = ns.flat().concat(here);
      const pre = [name].concat((attrs.match(/\s([\w]+):[\w]+=/g) || []).map(x => x.trim().split(':')[0] + ':x')).map(x => x.indexOf(':') > 0 ? x.split(':')[0] : '').filter(x => x && x !== 'xmlns' && x !== 'xml');
      const miss = pre.find(x => known.indexOf(x) < 0); if (miss) bad = 'prefix ' + miss + ' on ' + name; if (!self) { st.push(name); ns.push(here); } }
    return bad || (st.length ? 'unclosed ' + st.join(',') : ''); })();
  check('...the document well formed, every prefix declared (the Word shapes\' among them)', !wf && /xmlns:wps="http:\/\/schemas\.microsoft\.com\/office\/word\/2010\/wordprocessingShape"/.test(xf.slice(0, 700)), wf);
  const a1 = anchors.find(a => /prst="rect"/.test(a)) || '', s1h = xf.indexOf('>Gathering<', xf.indexOf('</w:tbl>'));
  check('...a box behind the words, in its section heading\'s paragraph, where it was put in widths of the column; filled, half see-through, a dashed border',
    /behindDoc="1"/.test(a1) && new RegExp('<wp:posOffset>' + Math.round(0.1 * CW) + '</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>' + Math.round(0.05 * CW) + '<').test(a1) &&
    new RegExp('<wp:extent cx="' + Math.round(0.5 * CW) + '" cy="' + Math.round(0.2 * CW) + '"').test(a1) &&
    /<a:solidFill><a:srgbClr val="FFEECC"><a:alpha val="50000"\/><\/a:srgbClr><\/a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="123456"><\/a:srgbClr><\/a:solidFill><a:prstDash val="dash"\/><\/a:ln>/.test(a1) &&
    xf.indexOf(a1) > s1h && xf.lastIndexOf('<w:p>', xf.indexOf(a1)) === xf.lastIndexOf('<w:p>', s1h), a1.slice(0, 400));
  const a2 = anchors.find(a => /r:embed/.test(a)) || '';
  check('...a picture in front, in its part\'s first paragraph, its file one of the document\'s', /behindDoc="0"/.test(a2) && /<a:blip r:embed="rIdImg1">/.test(a2) && Xf.media.length === 1 &&
    xf.indexOf(a2) > xf.indexOf('>Invocation<', xf.indexOf('</w:tbl>')) && xf.indexOf(a2) < xf.indexOf('In the Name of the Father'));
  const a3 = anchors.find(a => /relativeFrom="margin"/.test(a)) || '';
  check('...the head\'s from the top margin, in the first words; a line across is a line with no height, through the middle of its box',
    !!a3 && /prst="line"/.test(a3) && new RegExp('<wp:positionV relativeFrom="margin"><wp:posOffset>' + Math.round(0.11 * CW) + '<').test(a3) && /cy="0"/.test(a3) &&
    xf.indexOf(a3) > xf.indexOf('LbdKicker') && xf.indexOf(a3) < xf.indexOf('w:val="Title"'), a3.slice(0, 300));
  const a4 = anchors.find(a => /flipV="1"/.test(a)) || '', a5 = anchors.find(a => /roundRect/.test(a)) || '';
  check('...a line up to the right is turned over; a part with no heading carries its own in its first words; a rounded box\'s corners as on the page',
    !!a4 && /behindDoc="0"/.test(a4) && xf.indexOf(a4) > xf.indexOf('>Sending<', xf.indexOf('</w:tbl>')) && xf.indexOf(a4) < xf.indexOf('>Blessing<', xf.indexOf('</w:tbl>')) &&
    /<a:gd name="adj" fmla="val 30000"\/>/.test(a5), [a4.slice(0, 160), a5.slice(0, 160)].join(' || '));
  check('...the plain document is still byte for byte what master wrote (with the double rule after the overview)', W.xml(FIX.model) === FIX.xml && FIX.xml.indexOf(OV_RULE) > 0);
}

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
