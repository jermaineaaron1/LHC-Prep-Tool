'use strict';
// Harness for the Liturgy Builder's page laid out as the exported document
// (2026-12-11, gotcha 145). From the operator, with the builder and two pages
// of the PDF side by side: "I want to make the Liturgy Builder much more user
// friendly that resembles the format, spacing, padding, structure, layout of
// the exported PDF/Word output ... I want it to be editable and yet look the
// same ... retain the function of adding, drag and drop components, etc."
// Asked: a song's words shown, as the PDF; a live overview at the top; slide
// breaks a faint line named on hover; the tools on hover, or on the tapped
// section on a phone.
//
//   1. A slide's HTML cut into lines, its formatting kept on each (pure).
//   2. Who says each line: the export's own rule, line for line.
//   3. The lines as blocks: the column, the people's lines, the gaps.
//   4. Read back: the words, and the formatting, exactly as they were.
//   5. The cursor: every place in the words is the place it was.
//   6. The overview and a song's words, from the export's own model.
//   7. The page: the head, the hooks, the look.
//
// USAGE
//   node tools/builder-doc-look-harness.js
//   node tools/builder-doc-look-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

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
const varLine = n => { const l = lines.find(x => new RegExp('^  var ' + n + ' = ').test(x)); return l ? l.trim() : ''; };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

// ---- A small DOM, with text nodes, for the read-back and the cursor ----------
function decode(t) {
  return t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (x, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}
function mk(tag) {
  const n = { nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], attrs: {}, parentNode: null };
  n.style = { getPropertyValue: p => { const m = new RegExp('(?:^|;)\\s*' + p + '\\s*:\\s*([^;]+)').exec(n.attrs.style || ''); return m ? m[1].trim() : ''; } };
  return n;
}
function link(n) {
  n.childNodes.forEach((c, i) => {
    c.parentNode = n;
    c.nextSibling = n.childNodes[i + 1] || null;
    if (c.nodeType === 1) link(c);
  });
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
// The words before (node, off), counted as _lbdTextOf counts them.
function textUpTo(root, node, off) {
  let out = '', done = false;
  (function walk(n) {
    for (let i = 0; i < n.childNodes.length && !done; i++) {
      if (n === node && i === off) { done = true; return; }
      const c = n.childNodes[i];
      if (c.nodeType === 3) {
        if (c === node) { out += c.data.slice(0, off); done = true; return; }
        out += c.data;
      } else if (c.tagName === 'BR') out += '\n';
      else {
        if (/^(DIV|P|LI)$/.test(c.tagName) && out && out.charAt(out.length - 1) !== '\n') out += '\n';
        walk(c);
      }
    }
    if (n === node && off >= n.childNodes.length) done = true;
  })(root);
  return out.replace(/ /g, ' ');
}

// ---- The real functions --------------------------------------------------------
const NAMES = ['_lbdHtmlLines', '_lbdLineText', '_lbdLineRoles', '_lbdSpkWrap', '_lbdVerseMarks', '_lbdColCss', '_lbdSlideLinesHtml',
  '_lbdExportParas', '_lbdExportCol', '_lbdTextOf', '_lbdRichOf', '_lbdRichStyle', '_lbdRichTrim', '_lbdPosAt', '_lbdOvLabel'];
const missing = NAMES.filter(n => !fn(n));
let L = null;
try {
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const esc = "function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }" +
    "function _lbdEsc(s) { return escapeHtml(s == null ? '' : String(s)).replace(/\"/g, '&quot;').replace(/'/g, '&#39;'); }";
  const body = [esc, varLine('_LBD_SPK'), varLine('_LBD_SPK_PEOPLE'), varLine('_LBD_RICH_TAGS'), varLine('_LBD_RICH_CSS'), varLine('_LBD_RICH_MARK')]
    .concat(NAMES.map(fn)).join('\n') +
    '\nreturn { ' + NAMES.map(n => n + ': ' + n).join(', ') + ', SPK: _LBD_SPK, MARK: _LBD_RICH_MARK, esc: _lbdEsc };';
  L = new Function('isChordLineGlobal', body)(function(line) { return /^\s*([A-G][#b]?m?(7|sus4?)?\s*)+$/.test(line); });
} catch (e) {
  check('the line layout\'s functions are in the page', false, String(e && e.message || e));
}

function plainHtml(text) { return L.esc(text).replace(/\n/g, '<br>'); }
function laid(texts, verses) {
  const ls = texts.map(t => L._lbdHtmlLines(plainHtml(t)));
  const roles = L._lbdLineRoles(ls.map(x => x.map(L._lbdLineText).join('\n')));
  let col = false;
  roles.forEach(rs => rs.forEach(r => { if (r.indent) col = true; }));
  if (verses) col = false;
  return ls.map((x, i) => L._lbdSlideLinesHtml(x, roles[i], col, !!verses));
}

if (L) {
  // ---------------------------------------------------------------- 1
  console.log('\n1. A slide\'s HTML cut into lines, its formatting kept on each (pure)');
  check('plain words: a line a <br>', JSON.stringify(L._lbdHtmlLines('a<br>b<br><br>c')) === '["a","b","","c"]', JSON.stringify(L._lbdHtmlLines('a<br>b<br><br>c')));
  const fl = L._lbdHtmlLines('<b>x<br>y</b> z<br><span style="color: red">p<i>q<br>r</i></span>');
  check('formatting over a <br> is closed at the line\'s end and opened again on the next',
    JSON.stringify(fl) === JSON.stringify(['<b>x</b>', '<b>y</b> z', '<span style="color: red">p<i>q</i></span>', '<span style="color: red"><i>r</i></span>']), JSON.stringify(fl));
  check('nothing is one empty line', JSON.stringify(L._lbdHtmlLines('')) === '[""]');
  check('a line\'s words, its tags and entities read', L._lbdLineText('<b>C: Tom &amp; Jerry&#39;s &lt;3</b>') === "C: Tom & Jerry's <3");

  // ---------------------------------------------------------------- 2
  console.log('\n2. Who says each line: the export\'s own rule, line for line');
  const samples = [
    ['L: The Lord be with you.\nC: And also with you.', 'Lift up your hearts.', 'C: We lift them up to the Lord.\nLet us give thanks.'],
    ['Pastor: Let us confess our sins.\nCongregation: Most merciful God,\nwe confess that we are captive to sin', 'and cannot free ourselves.\n\nAmen.'],
    ['C :', 'The Lord be with you.', 'L: The peace of the Lord\nAll: Amen'],
    ['The Prayer of the Day', 'A: Stir up the wills of your faithful people', 'that they may bring forth fruit'],
    ['No speaker here.\n\n   \nStill none.'],
    ['C: We confess our sins', 'The Absolution\nP: God forgives you'],
  ];
  samples.forEach((texts, k) => {
    const want = [];
    L._lbdExportParas(texts).forEach(p => p.lines.forEach(ln => want.push([ln.who, ln.people, ln.indent].join('|'))));
    const got = [];
    L._lbdLineRoles(texts).forEach(rs => rs.forEach(r => { if (!r.blank) got.push([r.who, r.people, r.indent].join('|')); }));
    check('sample ' + (k + 1) + ': who, the people and the column agree with the export, line for line',
      JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want));
  });
  const r3 = L._lbdLineRoles(samples[0]);
  check('...a name carries into the next slide: the people\'s, bold, all the way', r3[2][1].people === true && r3[2][1].who === '' && r3[2][1].indent === true);
  const r4 = L._lbdLineRoles(['C: one', 'Its title\nL: two\nthree']);
  check('...a slide naming its own speakers starts afresh: its title line is nobody\'s',
    r4[1][0].people === false && r4[1][0].indent === false && r4[1][2].people === false && r4[1][2].indent === true, JSON.stringify(r4[1]));

  // ---------------------------------------------------------------- 3
  console.log('\n3. The lines as blocks: the column, the people\'s lines, the gaps');
  const h0 = laid(samples[0]);
  check('a spoken line: its name in a span of its own, the line in the column',
    h0[0].indexOf('<div class="lbw-ln is-col is-spk"><span class="lbw-spk">L: </span>The Lord be with you.</div>') === 0, h0[0]);
  check('...the people\'s line bold (is-ppl)', /<div class="lbw-ln is-col is-ppl is-spk"><span class="lbw-spk">C: <\/span>And also with you\.<\/div>$/.test(h0[0]), h0[0]);
  check('...a line carried on: in the column, no name of its own, bold for the people',
    h0[2] === '<div class="lbw-ln is-col is-ppl is-spk"><span class="lbw-spk">C: </span>We lift them up to the Lord.</div><div class="lbw-ln is-col is-ppl">Let us give thanks.</div>', h0[2]);
  check('...a part with a speaker keeps the column for every line, as the export (_lbdExportCol)', /^<div class="lbw-ln is-col">Lift up your hearts\.<\/div>$/.test(laid(['L: x', 'Lift up your hearts.'])[1]));
  check('a blank line is the narrow gap between paragraphs', laid(['a\n\nb'])[0] === '<div class="lbw-ln">a</div><div class="lbw-ln is-gap"><br></div><div class="lbw-ln">b</div>', laid(['a\n\nb'])[0]);
  const rd = laid(['[1] In the beginning was the Word, [2] and the Word', 'L: [3] Praise the Lord\nC: [4] O my soul'], true);
  check('a reading: its verse numbers small and raised, still as typed; the full width until a paragraph is spoken',
    rd[0] === '<div class="lbw-ln"><span class="lbw-vn">[1]</span> In the beginning was the Word, <span class="lbw-vn">[2]</span> and the Word</div>' &&
    /^<div class="lbw-ln is-col is-spk"><span class="lbw-spk">L: <\/span><span class="lbw-vn">\[3\]<\/span> Praise/.test(rd[1]), rd.join(' || '));
  check('a name inside formatting is put in its column inside it', L._lbdSpkWrap('<b>C: Amen</b>') === '<b><span class="lbw-spk">C: </span>Amen</b>');
  check('...a name split by formatting is left as typed (no column span, no outdent)', L._lbdSpkWrap('<b>C</b>: Amen') === null);
  const colCss = L._lbdColCss(13);
  check('the column: 34pt (2.5em) at least, the widest name and a gap, at most the page\'s share (30%, a phone 20%)',
    /^min\(var\(--lbw-colmax, 30%\), max\(2\.5em, 7\.36em\)\)$/.test(colCss) && /max\(2\.5em, 1\.64em\)/.test(L._lbdColCss(2)), colCss);

  // ---------------------------------------------------------------- 4
  console.log('\n4. Read back: the words, and the formatting, exactly as they were');
  const words = [
    'L: The Lord be with you.\nC: And also with you.',
    'Pastor: Let us pray.\n\nAll: Our Father, who art in heaven,\nhallowed be thy name,',
    '\nA line after a blank start',
    'Tom & Jerry <3 "quoted" it\'s\n\n\nthree blanks above',
    'C :',
    '[18] Verse one [19] verse two',
  ];
  let okText = true, okRich = true, bad = '';
  words.forEach(w => {
    laid([w], /\[18\]/.test(w)).forEach(h => {
      const t = parse(h);
      if (L._lbdTextOf(t) !== w) { okText = false; bad += JSON.stringify([w, L._lbdTextOf(t)]); }
      if (L.MARK.test(L._lbdRichOf(t))) { okRich = false; bad += ' rich:' + L._lbdRichOf(t); }
    });
  });
  check('a slide laid out reads back as the very words it holds (_lbdTextOf)', okText, bad);
  check('...and the layout is not formatting: the save keeps no rich HTML for it', okRich, bad);
  const rich = '<b>L: Bold</b> words<br><i>C: <span style="color: red">Amen</span></i><br><br>after';
  const rl = L._lbdHtmlLines(rich), rr = L._lbdLineRoles([rl.map(L._lbdLineText).join('\n')]);
  const rt = parse(L._lbdSlideLinesHtml(rl, rr[0], true, false));
  check('a formatted slide laid out reads back as its own formatting, tag for tag',
    L._lbdRichTrim(L._lbdRichOf(rt)) === rich, L._lbdRichTrim(L._lbdRichOf(rt)));
  check('...and its words', L._lbdTextOf(rt) === 'L: Bold words\nC: Amen\n\nafter', JSON.stringify(L._lbdTextOf(rt)));

  // ---------------------------------------------------------------- 5
  console.log('\n5. The cursor: every place in the words is the place it was');
  let okPos = true, why = '';
  words.concat(['a\nb']).forEach(w => {
    const t = parse(laid([w], /\[18\]/.test(w))[0]);
    for (let p = 0; p <= w.length; p++) {
      const at = L._lbdPosAt(t, p);
      const before = textUpTo(t, at.node, at.off);
      if (before !== w.slice(0, p)) { okPos = false; why = JSON.stringify({ w, p, before }); break; }
    }
  });
  check('_lbdPosAt: each place in the text is found where it is, a line\'s block counted as _lbdTextOf counts it', okPos, why);
  const bp = parse('a<br>b');
  check('...the old slides of <br>s as before', textUpTo(bp, L._lbdPosAt(bp, 2).node, L._lbdPosAt(bp, 2).off) === 'a\n');
  const end = L._lbdPosAt(parse(laid(['one\ntwo'])[0]), 99);
  check('...past the end: the end of the last line, not after its block', end.node.tagName === 'DIV' && end.node.attrs.class === 'lbw-ln' && end.off === end.node.childNodes.length);
  check('the cursor is put there by the same walk (_lbdPlaceCaret)', /var p = _lbdPosAt\(el, pos\), range = document\.createRange\(\);/.test(fn('_lbdPlaceCaret')));

  // ---------------------------------------------------------------- 6
  console.log('\n6. The overview and a song\'s words, from the export\'s own model');
  try {
    const ov = new Function('_woSectionList', '_lbdExportModel', '_lbdOvLabel', '_lbdEsc',
      fn('_lbdOvPartHtml') + fn('_lbdOvRowsHtml') + '\nreturn _lbdOvRowsHtml;')(
      () => [{ id: 'wo-section-0' }, { id: 'sec "b"' }],
      () => ({ sections: [
        { num: 1, title: 'Gathering', parts: [{ kind: 'Song', title: 'Joy to the World', id: 's1', type: 'song' }, { kind: 'Gospel Reading', title: 'Luke 2:1-20', verses: true, id: 'r1', type: 'scripture', slot: true }] },
        { num: 2, title: 'Sending', parts: [] } ] }),
      L._lbdOvLabel, L.esc)();
    check('a row a section: its number, its name, what is in it (the export\'s labels), and where it goes',
      /data-act="ov-go" data-ov-sec="wo-section-0"[^>]*><span class="lbw-ov-n">1\.<\/span><span class="lbw-ov-name">Gathering<\/span><\/button><span class="lbw-ov-parts" data-ov-parts="wo-section-0">/.test(ov) &&
      /data-ov-part="song:s1"[^>]*>[\s\S]*?<span class="lbw-ovp-t">Joy to the World<\/span><button type="button" class="lbw-ovp-del"[^>]*>[\s\S]*?<\/button><\/span>/.test(ov) &&
      /data-ov-part="item:r1"[^>]*><span class="lbw-ovp-t">Gospel Reading: Luke 2:1-20<\/span><button type="button" class="lbw-ovp-del"[^>]*>[\s\S]*?<\/button><\/span>/.test(ov) &&
      /data-ov-sec="sec &quot;b&quot;"/.test(ov) && /<span class="lbw-ov-n">2\.<\/span>/.test(ov), ov);
  } catch (e) { check('the overview\'s rows', false, String(e && e.message || e)); }
  check('the overview sits under the head, every redraw; a part renamed redraws its rows',
    /_lbdDocHeadHtml\(\) \+\r?\n\s*_lbdOverviewHtml\(list\) \+/.test(fn('lbdRender')) &&
    /if \(f === 'item-title'\) _lbdOvSoon\(\);/.test(fn('_lbdOnInput')) && /ol\.innerHTML = _lbdOvRowsHtml\(\);/.test(fn('_lbdOvSoon')));
  check('a row goes to its section; the overview folds, and the choice is kept',
    /case 'ov-go':\r?\n\s*var goli = _ovPtr !== 'mouse' \? btn\.closest\('li\[data-ov-li\]'\) : null;\r?\n\s*if \(goli && !goli\.classList\.contains\('is-ovsel'\)\) \{ _ovSelect\(goli\); _ovSelHint\('sec'\); break; \}\r?\n\s*_lbdGoTo\(btn\.getAttribute\('data-ov-sec'\)\);\r?\n\s*break;/.test(fn('_lbdOnClick')) &&
    /case 'ov-fold':\s*_lbdOvOn = !_lbdOvOn;\s*_lbdPrefs\(true\);/.test(fn('_lbdOnClick')) && /ov: _lbdOvOn/.test(fn('_lbdPrefs')));
  try {
    const sw = new Function('_lbdExportParas', '_lbdLibSong', '_lbdColCss', '_lbdEsc', fn('_lbdSongWordsOf') + fn('_lbdSongWordsHtml') + '\nreturn _lbdSongWordsHtml;')(
      L._lbdExportParas, () => null, L._lbdColCss, L.esc)({ songId: 'x', hasCustomLyrics: true, customLyrics: '[Verse 1]\nG    D\nJoy to the world\n\n[Chorus]\nAnd heaven and nature sing', lyrics: 'other' });
    check('a song\'s words: its sections as labels, its chords left out, its own words first (as the export)',
      /<div class="lbw-sw-label">Verse 1<\/div><div class="lbw-sw-p"><div class="lbw-ln">Joy to the world<\/div><\/div><div class="lbw-sw-label">Chorus<\/div>/.test(sw) && sw.indexOf('G    D') < 0 && sw.indexOf('other') < 0, sw);
  } catch (e) { check('a song\'s words', false, String(e && e.message || e)); }
  const ex = (SRC.match(/var words = (\(s\.hasCustomLyrics && s\.customLyrics\) \? s\.customLyrics : \(s\.lyrics \|\| s\.masterLyrics \|\| \(lib && lib\.lyrics\) \|\| ''\));/) || [])[1];
  check('...the same words the export prints', !!ex && fn('_lbdSongWordsOf').indexOf('return ' + ex + ';') > 0);
  check('...shown in Full text only, under the song\'s line, read only; the song keeps its grip and tools',
    /var two = _lbdSongIs2c\(s\.id\), words = _lbdView === 'document' \? _lbdSongWordsHtml\(s, two\) : '';/.test(fn('_lbdSongHtml')) &&
    /'<\/div>' \+ words \+ '<\/div>' \+\s*'<span class="lbw-tools">'/.test(fn('_lbdSongHtml')) && !/contenteditable/.test(fn('_lbdSongWordsHtml')));
  check('...its key and writer as the export: "Key X" first', /var kt = k \? 'Key ' \+ k : _lbdKeyText\(s\);/.test(fn('_lbdSongHtml')));

  // ---------------------------------------------------------------- 7
  console.log('\n7. The page: the head, the hooks, the look');
  const head = fn('_lbdDocHeadHtml');
  check('the head: ORDER OF WORSHIP, the service\'s name as the title, its date and occasion, a gold rule',
    /<div class="lbw-doc-kicker">Order of Worship<\/div>/.test(head) && /<h1 class="lbw-doc-title">' \+ _lbdEsc\(o\.orderName \|\| o\.title \|\| 'Order of Worship'\) \+ '<\/h1>/.test(head) &&
    /'<div class="lbw-doc-rule" aria-hidden="true"><\/div>'/.test(head));
  const item = fn('_lbdItemHtml');
  check('a part\'s slides are drawn by the layout, its column on the slides',
    /var lay = _lbdSlidesDoc\(it\);/.test(item) && /'<\/div><div class="lbw-slides" style="--lbw-col: ' \+ lay\.col \+ '">'/.test(item) && /\(lay\.html\[i\] \|\| ''\) \+ '<\/div><\/div>';/.test(item) && !/_lbdSlideHtml\(sl\) \+ '<\/div><\/div>'/.test(item));
  check('...a reading keeps the full width', /if \(verses\) col = false;/.test(fn('_lbdSlidesDoc')));
  check('words typed are set again once the cursor has gone, never under it',
    /var relay = f === 'slide' && !!_lbdTyping && _lbdTyping\.el === el && \(_lbdVal\(el\) !== _lbdTyping\.value \|\| el\.innerHTML !== _lbdTyping\.html\);/.test(fn('_lbdOnFocusOut')) &&
    /if \(relay\) setTimeout\(function\(\) \{ _lbdRelayItem\(c\.item\); \}, 0\);/.test(fn('_lbdOnFocusOut')) &&
    /if \(!ed \|\| ed === document\.activeElement/.test(fn('_lbdRelayItem')));
  check('...a blank line typed on is a line again at once', /_lbdLineTidy\(el\);/.test(fn('_lbdOnInput')) && /classList\.remove\('is-gap'\)/.test(fn('_lbdLineTidy')));
  check('Full text once on every device (docV 1), then its own choice',
    /if \(\(p\.view === 'outline' \|\| p\.view === 'document'\) && p\.docV === 1\) _lbdView = p\.view;/.test(fn('_lbdPrefs')) && /docV: 1/.test(fn('_lbdPrefs')));
  check('a phone\'s tapped section stays the one it is in until the page is really scrolled',
    /\{ _lbdSetCur\(c\.sec, _lbdElKey\(t, c\)\); _lbdTapY = window\.scrollY \|\| 0; \}/.test(fn('_lbdOnClick')) &&
    /if \(_lbdTapY != null && Math\.abs\(\(window\.scrollY \|\| 0\) - _lbdTapY\) < 60\) return;/.test(fn('_lbdOnScroll')));
  const css = (SRC.match(/<style id="lbw-doc-look-css">([\s\S]*?)<\/style>/) || [])[1] || '';
  check('the look: an A4 page in Times, the export\'s measures',
    /\.lbw-page \{\s*max-width: 794px;/.test(css) && /--lbw-doc: 'Times New Roman'/.test(css) && /\.lbw--xl \.lbw-page, \.lbw--lg \.lbw-page \{ padding: 61px 82px 53px; \}/.test(css));
  check('...who speaks in a column of its own, hanging; the people\'s lines bold; a gap 5px (3px under the export\'s, gotcha 178)',
    /\.lbw-ln\.is-col \{ padding-left: var\(--lbw-col, 45px\); \}/.test(css) && /\.lbw-ln\.is-spk \{ text-indent: calc\(-1 \* var\(--lbw-col, 45px\)\); \}/.test(css) &&
    /\.lbw-spk \{ display: inline-block; min-width: var\(--lbw-col, 45px\); text-indent: 0;/.test(css) && /\.lbw-ln\.is-ppl \{ font-weight: 700; \}/.test(css) && /\.lbw-ln\.is-gap \{ line-height: 5px; \}/.test(css));
  check('...a slide break a faint dotted line, named on hover, always on a phone',
    /\.lbw-page \.lbw-brk::after \{ border-top: 1px dotted/.test(css) && /\.lbw-page \.lbw-brk > span \{[^}]*opacity: 0;/.test(css) &&
    /\.lbw--sm \.lbw-page \.lbw-brk > span, \.lbw--sm \.lbw-page \.lbw-brk \.lbw-x \{ opacity: 1; \}/.test(css));
  check('...tools on hover, or on the section and part tapped (a phone hides the rest)',
    /\.lbw-page \.lbw-h \.lbw-tools \{ opacity: 0; \}/.test(css) &&
    /\.lbw--sm \.lbw-page \.lbw-sec:not\(\.is-current\) > \.lbw-h \.lbw-tools, \.lbw--sm \.lbw-page \.lbw-el:not\(\.is-current\) > \.lbw-tools \{ display: none; \}/.test(css));
  check('...notes under their heading in italics by a gold bar, never in a margin',
    /\.lbw-page \.lbw-note::before \{[^}]*background: var\(--lbw-d-gold\);/.test(css) && /\.lbw-page--notes \.lbw-sec \{ grid-template-areas: "h" "m" "b";/.test(css));
  check('...the overview\'s rows in the page\'s Times, not the app\'s button face', /\.lbw \.lbw-ov-row \{/.test(css) && /\.lbw \.lbw-ov-t \{/.test(css));
  check('...drawn after the builder\'s own sheet, so it is what shows', SRC.indexOf('<style id="lbw-doc-look-css">') > SRC.indexOf('\n.lbw-page {'));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) process.exit(fail > 0 ? 0 : 1);
process.exit(fail > 0 ? 1 : 0);
