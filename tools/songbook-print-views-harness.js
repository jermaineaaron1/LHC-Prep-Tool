'use strict';
// Harness: the Songbook's print chooses how the songs are set out, and
// exports the same to Word (gotcha 186).
//
// WHY THIS EXISTS
// The operator (2026-12-16), on the LHC Caroling 2026 songbook: "Allow to
// export word doc. And allow the user to select which view to print (choir,
// chords, 2 col)". The print window printed every song's words, in the
// song's own column setting, AND the choir pages of every song with parts;
// nothing chose. Now it has the song view's two controls -- View (Words,
// Choir, 2 Col) and Chords (Chords + Lyrics, Lyrics Only) -- kept on the
// device, and a Word button that writes the same choice as a .docx.
//
// What is RUN here, against stand-ins: the stored choice (_sbPrintViewOf),
// what each song prints as (_sbPrintPlan, _sbPrintWhat), the window's
// controls (_sbPrintViewHtml, _sbPrintPaint, sbPrintSetView/Chords), the
// choir parts read first (_sbPrintLinesReady), the Word lines
// (_sbWordBlocksOf over the real formatLyricsWithHighlights, _sbWordLines,
// _sbWordChoirOf, _sbWordMonoSize), the model (_sbWordModel), the document
// and its styles (_sbDocxXml, _sbDocxStyles: well formed, the schema's
// order, 2 Col as balanced sections), the package (_sbWordZip) and the
// button (sbExportWord). The print window's wiring is held by its source.
//
// USAGE
//   node tools/songbook-print-views-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function fn(name) {
  const re = new RegExp('^\\s*function ' + name + '\\s*\\(');
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
function need(name) { const s = fn(name); if (!s) { console.log('FAIL  ' + name + ' is missing'); process.exit(1); } return s; }

if (EXPECT_BROKEN) {
  if (!fn('_sbPrintPlan') && !fn('sbExportWord')) { console.log('--expect-broken: the print view and Word export are missing, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the print view is present.'); process.exit(1);
}

// ---- a small DOM for the Word walker: flat blocks, as formatLyricsWithHighlights writes them ----
const decode = s => String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function Box() { this.children = []; this._h = ''; }
Object.defineProperty(Box.prototype, 'innerHTML', {
  get() { return this._h; },
  set(v) {
    this._h = String(v == null ? '' : v); this.children = [];
    const re = /<(div|p)\b([^>]*)>([\s\S]*?)<\/\1>/g; let m;
    while ((m = re.exec(this._h))) {
      const cls = ((/class="([^"]*)"/.exec(m[2]) || [])[1] || '').split(/\s+/).filter(Boolean), inner = m[3];
      this.children.push({ classList: { contains: c => cls.indexOf(c) > -1 }, innerHTML: inner, textContent: decode(inner) });
    }
  }
});
Object.defineProperty(Box.prototype, 'textContent', { get() { return decode(this._h); } });
const documentStub = { createElement: () => new Box() };

const escapeHtml = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const CHORD_TOK = /^(?:[A-G][#b]?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\/[A-G][#b]?)?|\||-)$/;
const isChordLineGlobal = (line) => { const t = String(line || '').trim().split(/\s+/).filter(Boolean); return t.length > 0 && t.every(x => CHORD_TOK.test(x)); };

// ---- the pure work ----
const PURE = ['_sbPrintViewOf', '_sbPrintPlan', '_sbPrintWhat', '_sbPrintViewHtml', '_sbWordLines', '_sbWordChoirOf', '_sbWordMonoSize',
  '_sbIsPadFurniture', '_sbWordBlocksOf', '_sbWordTextBlocks', '_lbdX', '_lbdDocxRun', '_sbDocxXml', '_sbDocxStyles', '_sbWordName', 'formatLyricsWithHighlights'];
const lib = new Function('document', 'escapeHtml', 'isChordLineGlobal', 'sbExtractLyricsText',
  PURE.map(need).join('\n') + '\nreturn {' + PURE.map(n => n + ':' + n).join(',') + '};')(documentStub, escapeHtml, isChordLineGlobal, () => '');

// ===== 1. the choice =====
console.log('\n1. The choice, kept on the device');
check('nothing stored is Words with chords', lib._sbPrintViewOf(null), { v: 'words', ch: true });
check('a stored choice is read back', lib._sbPrintViewOf('{"v":"choir","ch":false}'), { v: 'choir', ch: false });
check('2 Col is read back, chords on unless said off', lib._sbPrintViewOf({ v: 'cols' }), { v: 'cols', ch: true });
check('a view it does not know is Words', lib._sbPrintViewOf('{"v":"book","ch":true}'), { v: 'words', ch: true });
check('junk is Words with chords', lib._sbPrintViewOf('{not json'), { v: 'words', ch: true });

console.log('\n2. What each song prints as');
const pl = lib._sbPrintPlan;
check('Choir, a song with parts: the score', pl({ v: 'choir', ch: true }, true), { choir: true, words: false, cols: false, chords: true, fell: false });
check('Choir, a song with none: its words, said so', pl({ v: 'choir', ch: false }, false), { choir: false, words: true, cols: false, chords: false, fell: true });
check('2 Col: the words in two columns, a choir song too', pl({ v: 'cols', ch: true }, true), { choir: false, words: true, cols: true, chords: true, fell: false });
check('Words, Lyrics Only', pl({ v: 'words', ch: false }, true), { choir: false, words: true, cols: false, chords: false, fell: false });
check('the song\'s line in the window',
  [pl({ v: 'choir', ch: true }, true), pl({ v: 'choir', ch: false }, true), pl({ v: 'choir', ch: true }, false), pl({ v: 'cols', ch: false }, false), null].map(lib._sbPrintWhat),
  ['Choir parts, with chords', 'Choir parts', 'Chords + Lyrics (no choir parts)', 'Lyrics, two columns', 'Notes content']);
const vh = lib._sbPrintViewHtml({ v: 'choir', ch: true }, 4, 7);
check('the window: three views and two chord choices, one of each pressed',
  [(vh.match(/aria-pressed="true"/g) || []).length, (vh.match(/<button/g) || []).length, /WO\.sbPrintSetView\('cols'\)/.test(vh), /WO\.sbPrintSetChords\(false\)/.test(vh)], [2, 5, true, true]);
check('...Choir says how many songs have parts', /4 of 7 songs have choir parts here; the rest print their words\./.test(vh));
check('...and when none has, or all have',
  [/No song in this songbook has choir parts yet/.test(lib._sbPrintViewHtml({ v: 'choir', ch: true }, 0, 3)), /Every song prints its choir parts\./.test(lib._sbPrintViewHtml({ v: 'choir', ch: true }, 3, 3)), /<p/.test(lib._sbPrintViewHtml({ v: 'words', ch: true }, 3, 3))],
  [true, true, false]);

// ===== 3. the Word lines =====
console.log('\n3. The words for Word');
const blocks = [
  { k: 'blank' }, { k: 'sec', t: 'Verse 1' }, { k: 'chord', t: 'G      C   G ' }, { k: 'words', t: 'Amazing  grace,\thow sweet' },
  { k: 'blank' }, { k: 'blank' }, { k: 'words', t: '   That saved a wretch' }, { k: 'sec', t: '' }, { k: 'blank' }
];
const on = lib._sbWordLines(blocks, true), off = lib._sbWordLines(blocks, false);
check('chords on: the chord line keeps its spaces, the words theirs; a tab four spaces',
  on.map(l => l.k + ':' + l.t), ['sec:Verse 1', 'chord:G      C   G', 'words:Amazing  grace,    how sweet', 'blank:', 'words:   That saved a wretch']);
check('chords off: no chord line, the words without indent, the room made for a chord folded',
  off.map(l => l.k + ':' + l.t), ['sec:Verse 1', 'words:Amazing grace, how sweet', 'blank:', 'words:That saved a wretch']);
check('a run of gaps is one, none at either end', [on[0].k, on[on.length - 1].k, on.filter(l => l.k === 'blank').length], ['sec', 'words', 1]);

const html = lib.formatLyricsWithHighlights('[Chorus]\nG        D\nAm I not still here\n\nEm   C\nLa la la');
const wb = lib._sbWordBlocksOf(html);
check('the song view\'s blocks read by their classes: a heading, chords, words, a gap',
  wb.map(b => b.k + ':' + b.t), ['sec:Chorus', 'chord:G        D', 'words:Am I not still here', 'blank:', 'chord:Em   C', 'words:La la la']);
check('...a line drawn as words stays words, though "Am" is a chord\'s name',
  lib._sbWordBlocksOf('<div class="wo-lyrics-lyric-line">Am C G</div><div class="x">Am C G</div>').map(b => b.k), ['words', 'chord']);
check('..."No lyrics available" is no line', lib._sbWordBlocksOf(lib.formatLyricsWithHighlights('')), []);
check('a notes page: a paragraph a line', lib._sbWordTextBlocks('<div>One</div><p>Two<br>Three</p>').map(b => b.t).filter(Boolean), ['One', 'Two', 'Three']);

const R = { lines: ['[Verse 1]', '[Women]', 'G     C', 'Silent words', '', '[Men]', 'other words'],
  info: [{ kind: 'sec', name: 'Verse 1' }, { kind: 'part', part: 'women' }, { kind: 'chord', tg: true }, { kind: 'words', tg: true }, { kind: 'blank' }, { kind: 'part', part: 'men' }, { kind: 'words' }] };
check('the choir pad\'s lines as kinds, sung-together marked, the part by its label',
  lib._sbWordChoirOf(R, p => p.toUpperCase()).map(l => l.k + ':' + l.t + (l.tg ? '|' : '')),
  ['sec:Verse 1', 'part:WOMEN', 'chord:G     C|', 'words:Silent words|', 'blank:', 'part:MEN', 'words:other words']);

const ms = lib._sbWordMonoSize;
const ln = n => [{ k: 'words', t: 'x'.repeat(n) }];
check('a chord sheet\'s size: 11pt when its longest line fits, smaller when not, never under 7pt; two columns narrower',
  [ms(ln(40), false), ms(ln(90), false), ms(ln(400), false), ms(ln(40), true), ms([], false)], [22, 17, 14, 18, 22]);

// ===== 4. the model =====
console.log('\n4. What goes in the document');
let ticks = { 0: true, 1: false, 2: true, 3: true };
const songs = [
  { id: 'a', title: 'Alpha', artist: 'Ann', lyrics: '[Verse 1]\nG   C\nAlpha words' },
  { id: 'b', title: 'Beta', lyrics: 'Beta words' },
  { id: 'n', itemType: 'blank', title: 'Notes', richContent: '<div>Bring candles</div>' },
  { id: 'c', title: 'Gamma', lyrics: 'Gamma words', choir: true }
];
const modelEnv = (pv, choirLines) => new Function('ctx', need('_sbPrintPlan') + '\n' + need('_sbWordLines') + '\n' + need('_sbWordModel') +
  '\nvar currentOrderData = ctx.order, songOrderSections = ctx.songs, $ = ctx.$, _sbmSongs = ctx.list, _sbSongHasChoir = ctx.has,' +
  ' _sbWordChoirLines = ctx.choir, _sbWordBlocksOf = ctx.blocks, _sbWordTextBlocks = ctx.text, _sbBkLyricsHtml = function(s) { return s.lyrics; },' +
  ' _sbSungKey = ctx.key, _sbmSectionLabel = ctx.sec, sbGetLiturgicalDay = ctx.day;\nreturn _sbWordModel(ctx.pv);')({
  order: { orderName: 'LHC Caroling', serviceDate: 'Dec 24' }, songs, pv,
  $: id => { const m = /^sbp-lyrics-(\d+)$/.exec(id); return m ? { checked: !!ticks[m[1]] } : (id === 'sbLyrics-n' ? null : null); },
  list: () => songs.filter(s => s.itemType !== 'blank'), has: s => !!s.choir,
  choir: choirLines, blocks: h => String(h).split('\n').map(t => ({ k: isChordLineGlobal(t) ? 'chord' : (/^\[/.test(t) ? 'sec' : 'words'), t: t.replace(/^\[|\]$/g, '') })),
  text: h => [{ k: 'words', t: String(h).replace(/<[^>]+>/g, '') }], key: s => s.id === 'a' ? 'D' : '', sec: s => s.id === 'a' ? 'Gathering' : '', day: () => 'Christmas Eve'
});
const m1 = modelEnv({ v: 'choir', ch: true }, s => s.id === 'c' ? [{ k: 'part', t: 'ALL' }, { k: 'words', t: 'Gamma choir' }] : null);
check('the songs ticked, each by its number in the song list; the notes page after the song before it',
  m1.songs.map(s => (s.num || '-') + ' ' + s.title + ' ' + s.mode), ['1 Alpha words', '- Notes notes', '3 Gamma choir']);
check('...its title and day, and each song\'s details', [m1.title, m1.sub, m1.songs[0].meta], ['LHC Caroling', 'Christmas Eve  ·  Dec 24', 'by Ann  ·  Key D  ·  Gathering']);
check('...a song with parts its choir lines, one without its words with chords', [m1.songs[2].lines.map(l => l.t), m1.songs[0].lines.map(l => l.k)], [['ALL', 'Gamma choir'], ['sec', 'chord', 'words']]);
const m2 = modelEnv({ v: 'choir', ch: false }, () => null);
check('Choir with the parts not to hand: its words, not nothing', m2.songs.map(s => s.title + ' ' + s.mode), ['Alpha words', 'Notes notes', 'Gamma words']);
check('...Lyrics Only leaves the chords out', m2.songs[0].lines.map(l => l.k), ['sec', 'words']);
ticks = { 0: true, 1: true, 2: false, 3: true };
const m3 = modelEnv({ v: 'cols', ch: true }, () => null);
check('2 Col: every song with words in two columns; an unticked notes page left out',
  m3.songs.map(s => s.title + ':' + s.cols), ['Alpha:true', 'Beta:true', 'Gamma:true']);

// ===== 5. the document =====
console.log('\n5. The Word document');
const wellFormed = (text) => {
  const stack = [], re = /<(\/?)([A-Za-z][\w]*:[\w]+|[A-Za-z]\w*)((?:\s+[\w:]+="[^"]*")*)\s*(\/?)>/g, ns = [[]];
  let m, bad = '';
  const body = text.replace(/^<\?xml[^>]*\?>/, '');
  while ((m = re.exec(body)) && !bad) {
    const [, close, name, attrs, self] = m;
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
const model = { title: 'Book & "Co" <1>', sub: 'Christmas Eve', kicker: 'Worship Songbook', songs: [
  { num: 1, title: 'One', meta: 'Key G', mode: 'words', cols: false, chords: true, lines: [{ k: 'sec', t: 'Verse 1' }, { k: 'chord', t: 'G    C' }, { k: 'words', t: 'Words here' }, { k: 'blank', t: '' }, { k: 'words', t: 'More' }] },
  { num: 2, title: 'Two', meta: '', mode: 'words', cols: true, chords: true, lines: [{ k: 'chord', t: 'D' }, { k: 'words', t: 'Two words' }] },
  { num: 0, title: 'Notes', meta: '', mode: 'notes', cols: false, chords: false, lines: [{ k: 'words', t: 'Bring candles' }] },
  { num: 3, title: 'Three', meta: '', mode: 'choir', cols: false, chords: true, lines: [{ k: 'part', t: 'Women', tg: true }, { k: 'chord', t: 'G', tg: true }, { k: 'words', t: 'Sing', tg: true }] },
  { num: 4, title: 'Four', meta: '', mode: 'words', cols: false, chords: false, lines: [{ k: 'words', t: 'Plain words' }] },
  { num: 5, title: 'Empty', meta: '', mode: 'words', cols: true, chords: true, lines: [], empty: 'No words yet.' }
] };
const xml = lib._sbDocxXml(model), sty = lib._sbDocxStyles();
check('well formed, every prefix declared', [wellFormed(xml), wellFormed(sty)], ['', '']);
const paras = xml.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
const styleOf = p => (/<w:pStyle w:val="(\w+)"\/>/.exec(p) || [])[1];
const textOf = p => p.replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
check('a front page: the book\'s name, escaped, then the songs numbered -- not the notes page',
  [textOf(paras[1]), paras.filter(p => styleOf(p) === 'SbList').map(textOf)],
  ['Book & "Co" <1>', ['1.\tOne  ·  Key G', '2.\tTwo', '3.\tThree', '4.\tFour', '5.\tEmpty']]);
check('each song a heading of its own, in order', paras.filter(p => styleOf(p) === 'Heading1').map(textOf), ['1.  One', '2.  Two', 'Notes', '3.  Three', '4.  Four', '5.  Empty']);
// The sections: every paragraph that ends one, and the body's own.
const sects = [];
paras.forEach(p => { const s = /<w:sectPr>[\s\S]*?<\/w:sectPr>/.exec(p); if (s) sects.push({ s: s[0], last: textOf(p) }); });
const tail = /<w:sectPr>(?:(?!<w:sectPr>)[\s\S])*?<\/w:sectPr><\/w:body>/.exec(xml);
const kinds = sects.map(x => (/<w:type w:val="(\w+)"\/>/.exec(x.s) || [])[1] + '/' + (/w:num="(\d)"/.exec(x.s) || [])[1]);
check('each song starts a page; 2 Col a continuous section of two columns, balanced by a continuous one after it',
  kinds.concat(tail ? [(/<w:type w:val="(\w+)"\/>/.exec(tail[0]) || [])[1] + '/' + (/w:num="(\d)"/.exec(tail[0]) || [])[1]] : []),
  ['nextPage/1', 'nextPage/1', 'nextPage/1', 'continuous/2', 'continuous/1', 'nextPage/1', 'nextPage/1', 'nextPage/1', 'nextPage/1', 'continuous/2', 'continuous/1']);
check('...the front page ends where the first song begins, the two-column one after its heading',
  [sects[0].last, sects[2].last, sects[3].last], ['5.\tEmpty', '2.  Two', 'Two words']);
check('every section on A4 with the footer', sects.every(x => /<w:footerReference w:type="default" r:id="rId2"\/><w:type[^>]*\/><w:pgSz w:w="11906" w:h="16838"\/><w:pgMar /.test(x.s)) && !!tail && /xmlns:r=/.test(xml.slice(0, 400)));
check('a paragraph\'s settings in the schema\'s order: its style, the sung-together bar, the section',
  paras.every(p => { const pp = (/<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p) || [])[1] || ''; const a = pp.indexOf('w:pStyle'), b = pp.indexOf('<w:pBdr'), c = pp.indexOf('<w:sectPr'); return a === 1 && (b < 0 || b > a) && (c < 0 || (c > a && c > b)); }));
const one = paras.filter(p => /Words here|G    C/.test(p)), four = paras.find(p => /Plain words/.test(p));
check('chords and the words under them fixed width, sized to fit; words alone in the song face',
  [one.map(styleOf), one.every(p => /<w:sz w:val="22"\/>/.test(p)), styleOf(four), /<w:sz /.test(four)], [['SbChord', 'SbLine'], true, 'SbWords', false]);
const three = paras.filter(p => /7C3AED/.test(p)).map(styleOf);
check('a choir\'s part, chords and words sung together carry the bar', three, ['SbPart', 'SbChord', 'SbLine']);
check('a song with no words says so', paras.some(p => /No words yet\./.test(p) && /<w:i\/>/.test(p)));
const used = Array.from(new Set((xml.match(/<w:pStyle w:val="(\w+)"\/>/g) || []).map(x => /val="(\w+)"/.exec(x)[1])));
check('every style it uses is defined', used.filter(u => sty.indexOf('w:styleId="' + u + '"') < 0), []);
check('the styles\' settings in the schema\'s order (keepNext, pBdr, tabs, spacing, ind, outlineLvl)',
  (sty.match(/<w:pPr>[\s\S]*?<\/w:pPr>/g) || []).every(p => {
    const order = ['keepNext', 'keepLines', 'pBdr', 'tabs', 'spacing', 'ind', 'jc', 'outlineLvl'].map(t => p.indexOf('<w:' + t)).filter(i => i > -1);
    return order.every((v, i) => !i || v > order[i - 1]);
  }));
check('the chord lines\' face is Courier New, the songbook\'s chord colour', /w:styleId="SbChord"[\s\S]*?Courier New[\s\S]*?04756F/.test(sty));
check('the file\'s name', lib._sbWordName('LHC Caroling: 2026'), 'LHC Caroling- 2026 - Songbook.docx');

// ===== 6. the window, and the buttons =====
console.log('\n6. The window and its buttons');
const store = {};
const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const els = {};
const $ = id => els[id] || null;
for (let i = 0; i < 4; i++) { els['sbp-what-' + i] = { textContent: '' }; els['sbp-lyrics-' + i] = { checked: i !== 1 }; }
els.sbPrintView = { innerHTML: '' };
const win = new Function('ctx', ['_SB_PRINT_VIEW_KEY_DECL', '_sbPrintViewOf', '_sbPrintView', '_sbPrintViewSave', '_sbPrintPlan', '_sbPrintWhat', '_sbPrintViewHtml', '_sbPrintPaint', 'sbPrintSetView', 'sbPrintSetChords', '_sbPrintLinesReady']
  .map(n => n === '_SB_PRINT_VIEW_KEY_DECL' ? "var _SB_PRINT_VIEW_KEY = 'lhc_sb_print_view'; var _sbPrintMem = null;" : need(n)).join('\n') +
  '\nvar localStorage = ctx.ls, $ = ctx.$, songOrderSections = ctx.songs, _sbSongHasChoir = ctx.has, _sbBaseSongId = function(s) { return s.id; }, _sbLinesReady = ctx.ready;' +
  '\nreturn { paint: _sbPrintPaint, view: sbPrintSetView, chords: sbPrintSetChords, ready: _sbPrintLinesReady, get: _sbPrintView };');
const asked = [];
const W = win({ ls, $, songs, has: s => !!s.choir, ready: b => { asked.push(b); return b === 'c' ? Promise.reject(new Error('unread')) : Promise.resolve([]); } });
W.paint();
check('opened: each song\'s line says what it prints as, the notes page its content',
  [0, 1, 2, 3].map(i => els['sbp-what-' + i].textContent), ['📝 Chords + Lyrics', '📝 Chords + Lyrics', '📝 Notes content', '📝 Chords + Lyrics']);
W.view('choir');
check('Choir chosen: kept on the device, the lines and the count redrawn',
  [store.lhc_sb_print_view, els['sbp-what-3'].textContent, els['sbp-what-0'].textContent, /1 of 3 songs have choir parts here/.test(els.sbPrintView.innerHTML)],
  ['{"v":"choir","ch":true}', '👥 Choir parts, with chords', '📝 Chords + Lyrics (no choir parts)', true]);
W.chords(false);
check('Lyrics Only chosen: kept with the view', [store.lhc_sb_print_view, els['sbp-what-3'].textContent], ['{"v":"choir","ch":false}', '👥 Choir parts']);

let readyDone = false;
W.ready(W.get()).then(() => { readyDone = true; });
setTimeout(() => {
  check('the choir parts of the ticked songs that print them are read first, a failed read not stopping the rest', [asked, readyDone], [['c'], true]);
  asked.length = 0;
  W.view('cols');
  W.ready(W.get()).then(() => {
    check('...and none read when Choir is not chosen', asked, []);
    part7();
  });
}, 10);

function part7() {
  // ---- the package ----
  const files = {};
  function FakeZip() {}
  FakeZip.prototype.file = function(n, d) { files[n] = d; return this; };
  FakeZip.prototype.generateAsync = function(o) { return Promise.resolve({ blob: true, type: o.mimeType }); };
  const zipFn = new Function('ctx', need('_lbdX') + '\n' + need('_lbdDocxRun') + '\n' + need('_sbWordZip') +
    '\nvar window = { JSZip: ctx.Z }, _sbDocxXml = function() { return "<doc/>"; }, _sbDocxStyles = function() { return "<sty/>"; };\nreturn _sbWordZip(ctx.m);');
  zipFn({ Z: FakeZip, m: { title: 'LHC & Co' } }).then(b => {
    check('the package: its parts, the footer, the title escaped, a Word type',
      [Object.keys(files).sort(), /footer1\.xml/.test(files['word/_rels/document.xml.rels']) && /rId2/.test(files['word/_rels/document.xml.rels']),
        /LHC &amp; Co  ·  Page/.test(files['word/footer1.xml']), /<dc:title>LHC &amp; Co - Songbook<\/dc:title>/.test(files['docProps/core.xml']), b.type],
      [['[Content_Types].xml', '_rels/.rels', 'docProps/core.xml', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/footer1.xml', 'word/styles.xml'], true, true, true,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
    part8();
  });
}

function part8() {
  // ---- the Word button ----
  const run = (o) => {
    const log = [];
    const f = new Function('ctx', need('sbExportWord') +
      '\nvar window = ctx.window, songOrderSections = ctx.songs, $ = ctx.$, showToast = ctx.toast, sbClosePrintModal = ctx.close,' +
      ' _sbPrintView = function() { return { v: "choir", ch: true }; }, _sbPrintLinesReady = ctx.ready, _sbWordModel = ctx.model,' +
      ' _sbWordZip = ctx.zip, _sbWordName = function(t) { return t + ".docx"; }, _lbdDownload = ctx.dl;\nreturn sbExportWord();');
    const r = f({ window: o.window || { JSZip: function() {} }, songs, $: o.$,
      toast: (m, k) => log.push('toast:' + k + ':' + m), close: () => log.push('close'),
      ready: (pv) => { log.push('ready:' + pv.v); return Promise.resolve(); },
      model: (pv) => { log.push('model:' + pv.v); return { title: 'Book' }; },
      zip: () => { log.push('zip'); return Promise.resolve('BLOB'); }, dl: (b, n) => log.push('download:' + b + ':' + n) });
    return { log, r };
  };
  const a = run({ window: {}, $: id => ({ checked: true }) });
  check('the Word maker not loaded: said, the window left open', a.log.length === 1 && /error:The Word maker has not loaded/.test(a.log[0]));
  const b = run({ $: () => ({ checked: false }) });
  check('nothing ticked: said, the window left open', b.log, ['toast:warning:Tick at least one song to put in the Word document']);
  const c = run({ $: () => ({ checked: true }) });
  c.r.then(() => {
    check('ticked: the window shut, the choir parts read, the model, the file, downloaded and said',
      c.log, ['close', 'toast:info:Making the Word document…', 'ready:choir', 'model:choir', 'zip', 'download:BLOB:Book.docx', 'toast:success:Downloaded Book.docx']);
    part9();
  });
}

function part9() {
  // ===== 7. the print window: its wiring =====
  console.log('\n7. The print window follows the choice');
  const build = need('_sbPrintBuildAndOpen'), gen = need('sbGeneratePrint'), open = need('sbOpenPrintModal'), measure = need('_sbEnsurePrintMeasureCss');
  check('the choice is read, or handed in', /var _pv = opts\.view \? _sbPrintViewOf\(opts\.view\) : _sbPrintView\(\);/.test(build));
  check('each song planned by it, a choir song with no score falling back to its words',
    /var _plan = \(song\.itemType === 'blank'\) \? null : _sbPrintPlan\(_pv, _sbSongHasChoir\(song\)\);/.test(build) &&
    /if \(_plan && _plan\.choir && !_prChoir\) _plan = _sbPrintPlan\(\{ v: 'words', ch: _plan\.chords \}, false\);/.test(build) &&
    /var includeLyrics = _plan \? \(_take && _plan\.words\) : _take;/.test(build));
  check('the words in two columns by the choice, the chords hidden for Lyrics Only',
    /'<div class="sp-lyrics-wrap' \+ \(_plan\.cols \? ' sp-lyrics-wrap--two-col' : ''\) \+ \(_plan\.chords \? '' : ' sp-lyrics-wrap--nochords'\)/.test(build));
  check('the song\'s own page breaks and old drawings only when laid out as its page is',
    /var _asPage = !!_plan && _plan\.words && _plan\.chords && _plan\.cols === \(song\.sbLyricsColumns === 2\);/.test(build) &&
    /\(includeLyrics && _sbSrcTxt && _asPage\) \? _sbComputePageStarts\(/.test(build) && /if \(includeLyrics && _asPage\) \{\s*var liveSvg/.test(build));
  check('Choir: the score in place of the words, under the song\'s head, its chords hidden for Lyrics Only',
    /if \(!_plan\.choir\) songPages \+= _songDiv\.outerHTML;/.test(build) &&
    /songPages \+= '<div class="sp-song">' \+ _sbChoirCss\(song\) \+ _printSongHeader \+\s*'<div class="sb-choir' \+ \(_plan\.chords \? '' : ' sb-choir--noch'\) \+ '">' \+ _prChoir/.test(build) &&
    !/_sbChoirHeadHtml\(song, false\) \+ _prChoir/.test(build));
  check('...the score\'s chords hidden in the print window', /'\.sb-choir--noch \.vl-chords,\.sb-choir--noch \.vl-w__c,\.sb-choir--noch \.vl-who--chord\{display:none!important;\}'/.test(build));
  check('Lyrics Only\'s rules outrank the chord grid\'s (two classes), and run the pieces together',
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-chord-token,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-leading-chunk,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-lyric-chunk,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-inline-lyric\{display:inline;/.test(measure) &&
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-inline-chord,[^']*\{display:none;\}'/.test(measure) &&
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.print-lyric-line\{white-space:normal;\}'/.test(measure));
  check('a song with no page view drawn prints its words in the key sung', /: _sbPrintText\(song\);/.test(build) && !/: \(song\.lyrics \|\| ''\);/.test(build));
  check('Print reads the choir parts first and hands on the choice',
    /var pv = _sbPrintView\(\);/.test(gen) && /Promise\.all\(\[withMarks \? _sbMarksPrefetch\(bases\) : Promise\.resolve\(\), _sbPrintLinesReady\(pv\)\]\)/.test(gen) &&
    (gen.match(/_sbPrintBuildAndOpen\([^)]*view: pv \}\)/g) || []).length === 2);
  check('the window draws the choice and each song\'s line when it opens',
    /id="sbp-what-' \+ idx \+ '"/.test(open) && /\n\s*_sbPrintPaint\(\);\n\s*modal\.style\.display = 'flex';/.test(open));
  const modal = (/<div id="sbPrintModal"[\s\S]*?<!-- ====/.exec(LF) || [''])[0];
  check('the window: its name, the place for the choice, a Word button before Print',
    /Print, PDF or Word<\/h3>/.test(modal) && /<div id="sbPrintView" class="sbpv"><\/div>/.test(modal) && /onclick="WO\.sbExportWord\(\)"[\s\S]*onclick="WO\.sbGeneratePrint\(\)"/.test(modal));
  check('its styles at the top level, before it', /<style id="sb-print-view-css">[\s\S]*?\.sbpv__seg button\[aria-pressed="true"\]\{background:#14532d;color:#fff;\}[\s\S]*?<\/style>\n\s*<div id="sbPrintModal"/.test(LF));
  check('More names it', /\['fa-file-pdf', 'Print, PDF or Word \\u2014 as Words, Choir or 2 Col', 'WO\.sbmCloseSheet\(\);WO\.sbSavePDF\(\)'/.test(LF));
  check('the buttons are reachable', /sbPrintSetView: sbPrintSetView,/.test(LF) && /sbPrintSetChords: sbPrintSetChords,/.test(LF) && /sbExportWord: sbExportWord,/.test(LF));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
