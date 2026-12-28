'use strict';
// Harness: the Songbook's print chooses how the songs are set out, and
// exports the same to Word (gotcha 187).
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
// what each song prints as (_sbPrintPlan, _sbPrintWhat), each song in its
// own views, more than one at a time (_sbPrintPlans, sbPrintSongView), the window's
// controls (_sbPrintViewHtml, _sbPrintPaint, sbPrintSetView/Chords), the
// choir parts read first (_sbPrintLinesReady), the Word lines
// (_sbWordBlocksOf over the real formatLyricsWithHighlights, _sbWordLines,
// _sbWordChoirOf, _sbWordChordLay), the model (_sbWordModel), the document
// and its styles (_sbDocxXml, _sbDocxStyles: well formed, the schema's
// order, 2 Col as balanced sections), the package (_sbWordZip) and the
// button (sbExportWord). The print window's wiring is held by its source.
//
// Then (the same day: "also make sure the annotations are there") the
// drawn remarks, in every view and in Word. RUN: where Word sets each line
// and letter (_sbWordLay, _sbWordFace, _sbWordLaid, measured in Word 365),
// each anchor found among the lines (_sbWordAt, a chord not shown standing
// in at its letters), each stroke's points (_sbWordPts), the drawing's XML
// (_sbWordInk) and the song's drawings fitted and placed (_sbWordInks,
// _sbDocxXml); and in the print, each song view block's printed lines
// (_sbPrintLineMap, _sbPrintLineAt) and a hidden chord's stand-in, over a
// small DOM with text nodes (_sbMarkPrintStandIn, _sbMarkPrintScoreStand,
// _sbMarkPrintLineEl).
//
// Then (2026-12-17, the operator sending back the songbook set out by hand:
// "keep songs in one page ... Shrink the font if need be, but not too much
// ... a medley ... keep them close together ... spacing for those lyrics
// without chords") one page a song. RUN: a chord line and its words cut to
// fit at a word (_sbWordSplitPair, _sbWordSplitChords, _sbWordChordRow), the
// room over chordless words and the anchors of rows a cut made
// (_sbWordPrep, _sbWordAt), Word's spacing between lines (the larger of
// after and before, _sbWordLaid, measured in Word 365), the columns and
// pages (_sbWordUnits, _sbWordStack, _sbWordColsFill, _sbWordColsHU,
// _sbWordFlow), the choice (_sbWordFit, _sbWordHeadH), the contents' size
// (_sbWordListSize), and the document: sizes, room lines, a medley run on
// and boxed (_sbDocxXml).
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
function need(name) {
  if (/^_SBM?_/.test(name)) { const g = LINES.find(l => new RegExp('^\\s*var ' + name + ' = ').test(l)); if (!g) { console.log('FAIL  ' + name + ' is missing'); process.exit(1); } return g; }
  const s = fn(name); if (!s) { console.log('FAIL  ' + name + ' is missing'); process.exit(1); } return s;
}

if (EXPECT_BROKEN) {
  if (!fn('_sbPrintPlans') || !fn('sbPrintSongView') || !fn('_sbFontSettingsFrom')) { console.log('--expect-broken: each song\'s own views, or the Times New Roman default, are missing, as expected.'); process.exit(0); }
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
      this.children.push({ classList: { contains: c => cls.indexOf(c) > -1 }, innerHTML: inner, textContent: decode(inner), cloneNode() { return this; }, getAttribute() { return null; } });
    }
  }
});
Object.defineProperty(Box.prototype, 'textContent', { get() { return decode(this._h); } });
const documentStub = { createElement: () => new Box() };

const escapeHtml = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const CHORD_TOK = /^(?:[A-G][#b]?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\/[A-G][#b]?)?|\||-)$/;
const isChordLineGlobal = (line) => { const t = String(line || '').trim().split(/\s+/).filter(Boolean); return t.length > 0 && t.every(x => CHORD_TOK.test(x)); };

// ---- the pure work ----
const PURE = ['_sbPrintViewOf', '_sbPrintPlan', '_sbPrintWhat', '_sbPrintViewHtml', '_SB_PV_ORDER', '_sbPrintViewsOf', '_sbPrintSongViews', '_sbPrintPlans',
  '_sbPrintPlanViews', '_sbPrintViewToggle', '_sbPrintViewName', '_sbPrintWhatOf', '_sbPrintSongViewsHtml', '_sbPrintSongsOf', '_sbPrintSongsPut', '_sbWordFold', '_sbWordLines', '_sbWordChoirOf',
  '_SB_PAGE_H', '_sbWordChordRow', '_sbWordSplitPair', '_sbWordSplitChords', '_sbWordPrep', '_sbWordHeadH', '_sbWordUnits', '_sbWordStack', '_sbWordColsFill', '_sbWordColsHU', '_sbWordFlow', '_sbWordFit', '_sbWordListSize',
  '_sbIsPadFurniture', '_sbWordBlocksOf', '_sbWordTextBlocks', '_lbdX', '_lbdDocxRun', '_sbDocxXml', '_sbDocxStyles', '_sbWordName', 'formatLyricsWithHighlights',
  '_SB_TIMES', '_SB_TIMES_B', '_sbWordUnder', '_sbWordChordLay', '_sbWordCharW', '_sbWordLay', '_sbWordFace', '_sbWordLaid', '_sbWordToks', '_sbWordTokBox', '_sbWordTok', '_sbWordStand', '_sbWordBoxOf',
  '_sbWordAt', '_sbWordPts', '_sbWordInk', '_sbWordInks', '_sbmKeyParts', '_sbmMarkBBox', '_sbmMarksInto', '_sbmMarkPen', '_sbPrintLineAt', '_SB_FONT_DEFAULT', '_sbFontSettingsFrom',
  '_SBM_IR_ICON', '_sbmIrPartName', '_sbPrintPart', '_sbPrintPartHtml', '_sbPrintPt', '_sbPrintSizeHtml'];
// the instrument parts (gotcha 208), as this device would have them: the song's chords
const PART_STUBS = "var _sbFontSettings = { size: '1.1667rem' };\nfunction _sbmIrPrefs() { return { part: 'song', capo: 0 }; }\nfunction _ccL() { return { INST_WORDS: { keys: 'Keys', guitar: 'Guitar', bass: 'Bass' } }; }\n";
const lib = new Function('document', 'escapeHtml', 'isChordLineGlobal', 'sbExtractLyricsText',
  PART_STUBS + PURE.map(need).join('\n') + '\nreturn {' + PURE.filter(n => n.charAt(1) !== 'S').map(n => n + ':' + n).join(',') + '};')(documentStub, escapeHtml, isChordLineGlobal, () => '');

// ===== 1. the choice =====
console.log('\n1. The choice, kept on the device');
check('nothing stored is Words with chords', lib._sbPrintViewOf(null), { v: 'words', ch: true });
check('a stored choice is read back', lib._sbPrintViewOf('{"v":"choir","ch":false}'), { v: 'choir', ch: false });
check('2 Col is read back, chords on unless said off', lib._sbPrintViewOf({ v: 'cols' }), { v: 'cols', ch: true });
check('a view it does not know is Words', lib._sbPrintViewOf('{"v":"book","ch":true}'), { v: 'words', ch: true });
check('junk is Words with chords', lib._sbPrintViewOf('{not json'), { v: 'words', ch: true });

// ===== 1b. the page font (the operator, 2026-12-17) =====
console.log('\n1b. The page font: Times New Roman 14pt unless the songbook chose another (16pt for a day, 2026-12-17; gotcha 195)');
const fs0 = lib._sbFontSettingsFrom, TNR = { family: "'Times New Roman',serif", size: '1.1667rem', lineHeight: '1.73', padding: '34px 50px 50px', v: 3 };
check('nothing kept: Times New Roman at 14pt on 1.73 -- a point less between lines than 1.8 --, the margins as they were', fs0(null), TNR);
check('kept on 2026-12-17 with that day\'s defaults, 16pt on 1.8 (v 2): read as today\'s', fs0({ family: "'Times New Roman',serif", size: '1.333rem', lineHeight: '1.8', padding: '34px 50px 50px', v: 2 }), TNR);
check('kept before with the defaults of its day -- as every songbook that kept one had: read as the default',
  fs0({ size: '1.25rem', family: 'Georgia,serif', padding: '34px 50px 50px', lineHeight: '1.8' }), TNR);
check('...the older defaults too (25 Dec\'s)', fs0({ size: '1.05rem', family: 'Georgia,serif', lineHeight: '1.9' }), TNR);
check('kept before, a choice of its own: kept', fs0({ family: 'Lato,sans-serif', size: '1.2rem', lineHeight: '2.3', padding: '20px 28px 32px' }),
  { family: 'Lato,sans-serif', size: '1.2rem', lineHeight: '2.3', padding: '20px 28px 32px', v: 3 });
check('chosen since (v 2, v 3): kept as it is, Georgia and the panel\'s presets included',
  [fs0({ family: 'Georgia,serif', size: '1.05rem', lineHeight: '1.9', padding: '24px 36px 40px', v: 2 }), fs0({ family: 'Georgia,serif', size: '1.333rem', lineHeight: '1.8', padding: '24px 36px 40px', v: 3 })],
  [{ family: 'Georgia,serif', size: '1.05rem', lineHeight: '1.9', padding: '24px 36px 40px', v: 3 }, { family: 'Georgia,serif', size: '1.333rem', lineHeight: '1.8', padding: '24px 36px 40px', v: 3 }]);
check('14pt as the panel\'s own pt box counts it', Math.round(parseFloat(fs0(null).size) * 12 * 10) / 10, 14);
check('junk is the default', [fs0('Georgia'), fs0([])], [TNR, TNR]);
const loadFs = need('sbLoadFontSettings');
// The loader, run: the songbook before had Lato; this one kept nothing, then the old default.
const runLoad = tpl => new Function('currentOrderData', 'document', 'sbApplySongFontOverrides',
  need('_SB_FONT_DEFAULT') + '\n' + need('_sbFontSettingsFrom') + '\nvar _sbFontSettings = { family: "Lato,sans-serif", size: "1.2rem", lineHeight: "2.3", padding: "0", v: 3 };\n' + loadFs + '\nsbLoadFontSettings(); return _sbFontSettings;')(
  { template: tpl }, { querySelectorAll: () => [], getElementById: () => null }, () => {});
check('the songbook starts on it, and a songbook opened reads its own through it, never the last one\'s',
  [/^\s*var _sbFontSettings = _sbFontSettingsFrom\(null\);$/m.test(LF), runLoad({}), runLoad({ sbFontSettings: { family: 'Georgia,serif', size: '1.25rem' } }), /Georgia/.test(loadFs)],
  [true, TNR, TNR, false]);
check('the print reads it, page ends and all: one set of styles', /\.sp-lyrics-wrap\{position:relative;font-family:' \+ _sbFontSettings\.family \+ ';font-size:' \+ _sbFontSettings\.size/.test(need('_sbEnsurePrintMeasureCss')) &&
  (LF.match(/_sbEnsurePrintMeasureCss\(\)/g) || []).length === 2 && /_sbEnsurePrintMeasureCss\(\)/.test(need('_sbPrintBuild')));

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
check('the window: three views, two chord choices, (chords shown) four parts and the size\'s two steps, one of each choice pressed',
  [(vh.match(/aria-pressed="true"/g) || []).length, (vh.match(/<button/g) || []).length, /WO\.sbPrintSetView\('cols'\)/.test(vh), /WO\.sbPrintSetChords\(false\)/.test(vh)], [3, 11, true, true]);
check('...Choir says how many songs have parts', /4 of 7 songs have choir parts here; the rest print their words\./.test(vh));
check('...and when none has, or all have; Words says each song can have its own',
  [/No song in this songbook has choir parts yet/.test(lib._sbPrintViewHtml({ v: 'choir', ch: true }, 0, 3)), /Every song prints its choir parts\./.test(lib._sbPrintViewHtml({ v: 'choir', ch: true }, 3, 3)),
    /Or choose each song's own views below, more than one if you like\./.test(lib._sbPrintViewHtml({ v: 'words', ch: true }, 3, 3))],
  [true, true, true]);
check('whose chords print: a Part row with chords shown (Song, Keys, Guitar, Bass), none for Lyrics Only (gotcha 208)',
  [/aria-label="Whose chords print"/.test(lib._sbPrintViewHtml({ v: 'words', ch: true }, 0, 3)), /WO\.sbPrintSetPart\('bass'\)/.test(lib._sbPrintViewHtml({ v: 'words', ch: true }, 0, 3)),
    /Whose chords print/.test(lib._sbPrintViewHtml({ v: 'words', ch: false }, 0, 3))], [true, true, false]);
const vm = lib._sbPrintViewHtml({ v: 'choir', ch: false }, 1, 3, true);
check('songs with views of their own: no view pressed for all of them, said so, the chord choice still pressed',
  [(vm.match(/aria-pressed="true"/g) || []).length, /WO\.sbPrintSetChords\(false\)"><i class="fa-solid fa-file-lines"/.test(vm) && /aria-pressed="true" onclick="WO\.sbPrintSetChords\(false\)"/.test(vm),
    /Each song prints as chosen below\. Choose a view here to set every song to it\./.test(vm), />All songs</.test(vm)], [1, true, true, true]);

console.log('\n2b. Each song its own views, more than one at a time');
check('a song\'s views: known ones, once each, in the order they print', [lib._sbPrintViewsOf(['cols', 'words', 'book', 'words']), lib._sbPrintViewsOf('words'), lib._sbPrintViewsOf(null)], [['words', 'cols'], [], []]);
check('its own views, else the one chosen for all',
  [lib._sbPrintSongViews({ v: 'choir', ch: true }, { a: ['cols', 'choir'] }, 'a'), lib._sbPrintSongViews({ v: 'choir', ch: true }, { a: ['cols'] }, 'b'),
    lib._sbPrintSongViews({ v: 'cols' }, { b: [] }, 'b'), lib._sbPrintSongViews(null, null, 'a')], [['choir', 'cols'], ['choir'], ['cols'], ['words']]);
const W_ = { choir: false, words: true, cols: false, chords: true, fell: false }, C_ = { choir: true, words: false, cols: false, chords: true, fell: false }, T_ = { choir: false, words: true, cols: true, chords: true, fell: false };
check('each view what it prints: words, then the choir parts, then two columns', lib._sbPrintPlans(['cols', 'choir', 'words'], true, true), [W_, C_, T_]);
check('...Choir on a song with no parts is its words, once, said so',
  [lib._sbPrintPlans(['words', 'choir'], true, false), lib._sbPrintPlans(['choir', 'cols'], false, false)],
  [[Object.assign({}, W_, { fell: true })], [Object.assign({}, W_, { chords: false, fell: true }), Object.assign({}, T_, { chords: false })]]);
check('...none is its words', lib._sbPrintPlans([], true, true), [W_]);
check('back to the buttons it presses', [lib._sbPrintPlanViews(lib._sbPrintPlans(['choir'], true, false)), lib._sbPrintPlanViews(lib._sbPrintPlans(['cols', 'choir'], true, true))], [['words'], ['choir', 'cols']]);
check('a view pressed or let go, never the last one',
  [lib._sbPrintViewToggle(['words'], 'choir'), lib._sbPrintViewToggle(['cols'], 'words'), lib._sbPrintViewToggle(['words', 'cols'], 'words'), lib._sbPrintViewToggle(['words'], 'words')],
  [['words', 'choir'], ['words', 'cols'], ['cols'], null]);
check('the song\'s line, one view or several',
  [lib._sbPrintWhatOf([C_]), lib._sbPrintWhatOf([W_, C_]), lib._sbPrintWhatOf(lib._sbPrintPlans(['choir', 'cols'], false, false)), lib._sbPrintWhatOf([null])],
  ['Choir parts, with chords', 'Words + choir parts, with chords', 'Words + two columns, lyrics only (no choir parts)', 'Notes content']);
check('a view\'s name on its pages', [W_, C_, T_].map(lib._sbPrintViewName), ['Words', 'Choir parts', 'Two columns']);
const sv = lib._sbPrintSongViewsHtml(2, ['words', 'cols'], false);
check('a song\'s three buttons: the views pressed, Choir off where it has no parts, each saying which song',
  [(sv.match(/<button/g) || []).length, (sv.match(/aria-pressed="true"/g) || []).length, /aria-pressed="false" disabled title="No choir parts in this songbook" onclick="WO\.sbPrintSongView\(2, 'choir'\)"/.test(sv),
    /onclick="WO\.sbPrintSongView\(2, 'cols'\)"/.test(sv), /disabled/.test(lib._sbPrintSongViewsHtml(0, ['words'], true))], [3, 2, true, true, false]);
check('...the song\'s place only ever a number', /sbPrintSongView\(NaN, 'words'\)/.test(lib._sbPrintSongViewsHtml('1)x', [], true)));
check('every songbook\'s choices read back, junk left out',
  [lib._sbPrintSongsOf('{"b1":{"a":["cols","junk"],"z":["x"]},"b2":[1],"b3":"no","b4":{}}'), lib._sbPrintSongsOf('{nope'), lib._sbPrintSongsOf(null)], [{ b1: { a: ['cols'] } }, {}, {}]);
const put = lib._sbPrintSongsPut({ b1: { a: ['words'] }, b2: { c: ['cols'] } }, 'b1', { a: ['choir', 'words'], d: [] });
check('one songbook\'s kept as the newest, a song with none left out; none at all drops the book',
  [Object.keys(put), put.b1, Object.keys(lib._sbPrintSongsPut(put, 'b2', {}))], [['b2', 'b1'], { a: ['words', 'choir'] }, ['b1']]);
const many = {}; for (let i = 0; i < 25; i++) many['book' + i] = { s: ['cols'] };
const kept = Object.keys(lib._sbPrintSongsPut(many, 'new', { s: ['words'] }));
check('...twenty songbooks kept, the oldest let go', [kept.length, kept[0], kept[19]], [20, 'book6', 'new']);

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

check('a line keeps its anchor and its place among its block\'s words and chords',
  lib._sbWordLines([{ k: 'chord', t: 'G  C', a: 'l:4', t0: 0 }, { k: 'words', t: 'Two words', a: 'l:4', t0: 2 }, { k: 'part', t: 'MEN', a: 's:V|1' }, { k: 'words', t: 'Held', a: 's:V|1', p: 'men', held: true }], true)
    .map(l => [l.k, l.a, l.t0 || 0, l.p || '', !!l.held]),
  [['chord', 'l:4', 0, '', false], ['words', 'l:4', 2, '', false], ['part', 's:V|1', 0, '', false], ['words', 's:V|1', 0, 'men', true]]);
const fold = lib._sbWordFold('   Amazing   grace,  ');
check('words alone folded: no indent, one space for a run, each letter\'s new place kept',
  [fold.t, fold.m[3], fold.m[9], fold.m[10], fold.m[12], fold.m[13]], ['Amazing grace,', 0, 6, 7, 8, 8]);
const st = lib._sbWordLines([{ k: 'chord', t: '   G     C', a: 'l:1', t0: 0 }, { k: 'words', t: '   Amazing   grace', a: 'l:2', t0: 0 },
  { k: 'chord', t: 'D', a: 'l:3' }, { k: 'blank', t: '' }, { k: 'words', t: 'Not under it', a: 'l:5' }], false);
check('chords off: a chord line left out is kept on the words straight under it, with where their letters went',
  [st.length, st[0].st, st[0].cm[9], st[2].st || null], [3, { a: 'l:1', t: '   G     C', t0: 0 }, 6, null]);
check('the song view\'s blocks carry their anchors: the block\'s place, and a pair\'s words after its chords',
  lib._sbWordBlocksOf('<div class="wo-lyrics-section-header">[Verse 1]</div><div class="wo-lyrics-chord-line">G  C</div><div class="wo-lyrics-lyric-line">Amazing grace</div>')
    .map(b => b.k + ' ' + b.a + ' ' + (b.t0 || 0)), ['sec l:0 0', 'chord l:1 0', 'words l:2 0']);
check('...and the choir pad\'s lines their moment, part and words as the score has them',
  lib._sbWordChoirOf(R, p => p.toUpperCase(), [{ a: 's:Verse 1|1' }, { a: 's:Verse 1|1' }, { a: 's:Verse 1|1' }, { a: 's:Verse 1|1', p: 'women', text: 'Silent', held: true }])
    .slice(1, 4).map(l => [l.k, l.a, l.p || '', l.t, !!l.held]),
  [['part', 's:Verse 1|1', '', 'WOMEN', false], ['chord', 's:Verse 1|1', '', 'G     C', false], ['words', 's:Verse 1|1', 'women', 'Silent', true]]);

const CL = lib._sbWordChordLay, xs = l => l.stops.map(st => +st.x.toFixed(3));
check('a chord over the letter its column names, as Word lays out the words under it (Times New Roman\'s widths, at 1pt)',
  [xs(CL('G   C', 'Amazing', 1)), xs(CL('G  C', 'ab', 1)), xs(CL('A   D', null, 1)), xs(CL('Gmaj7 C', 'abcdefg', 1)), CL('Gmaj7 C', 'abcdefg', 1).stops.map(st => [st.s, st.e])],
  [[0, 2.388], [0, 1.444], [0, 2], [0, 3.194], [[0, 5], [6, 7]]]);
check('...the chords in Times New Roman Bold, a letter\'s box where its chord is', [+CL('C', 'x', 10).w[0].toFixed(3), lib._sbWordUnder([{ k: 'chord' }, { k: 'words', t: 'w' }], 0), lib._sbWordUnder([{ k: 'chord' }, { k: 'sec', t: 'V' }], 0)], [7.22, 'w', null]);

// ===== 3b. where Word sets the drawings =====
console.log('\n3b. The drawings in Word: where each line, letter and stroke goes');
const near = (a, b) => Math.abs(a - b) < 0.01;
const lay = lib._sbWordLay('ab cd', 10, true, 1000), wrapd = lib._sbWordLay('aaaa bbbb', 10, true, 50);
check('fixed width: every letter 0.6 of the size along, on one line', [lay.x.map(v => +v.toFixed(3)), lay.li, lay.lines], [[0, 6.001, 12.002, 18.003, 24.004], [0, 0, 0, 0, 0], 1]);
check('...a word that would pass the column\'s end starts the next line', [wrapd.lines, wrapd.li[5], wrapd.x[5], wrapd.li[3]], [2, 1, 0, 0]);
check('Times New Roman by its own widths, read from times.ttf and timesbd.ttf; a letter it has not, the width of an average one',
  [lib._sbWordCharW('W', false), lib._sbWordCharW('i', false), lib._sbWordCharW('a', false), lib._sbWordCharW(' ', false), lib._sbWordCharW('☃', false), lib._sbWordCharW('W', true), lib._sbWordCharW('m', false, true), lib._sbWordCharW('#', false, true)], [0.944, 0.278, 0.444, 0.25, 0.5, 0.6001, 0.833, 0.5]);
const fCh = lib._sbWordFace({ k: 'chord' }, { chords: true }, 22), fW = lib._sbWordFace({ k: 'words' }, { chords: false }, 0), fS = lib._sbWordFace({ k: 'sec' }, {}, 22);
check('the faces, as measured in Word: a chord sheet in Times New Roman single spaced, the chords bold; words alone 14pt at 1.15 (18.51pt apart, the baseline 13.07pt down) and 1pt after (gotcha 195); the section heading',
  [fCh.mono, fCh.bold, fCh.size, near(fCh.lh, 12.6489), near(fCh.asc, 10.2696), fCh.after, fW.mono, fW.size, Math.abs(fW.lh - 18.5134) < 0.01, Math.abs(fW.asc - 13.0704) < 0.01, fW.after, fS.before, near(fS.h, 12.5627), fS.after],
  [false, true, 11, true, true, 0, false, 14, true, true, 1, 10, true, 3]);
const song = { chords: true, lines: [{ k: 'sec', t: 'Verse 1', a: 'l:0' }, { k: 'chord', t: 'G   C', a: 'l:1', t0: 0 }, { k: 'words', t: 'Amazing grace', a: 'l:2', t0: 0 }, { k: 'blank', t: '' }, { k: 'words', t: 'how sweet', a: 'l:4', t0: 0 }] };
const laid = lib._sbWordLaid(song, 22, 481.9);
check('each line\'s top: a line\'s height and the space after it (3pt under words with chords, a point less since 2026-12-18), the space before the next',
  laid.map(L => +L.top.toFixed(2)), [0, 15.56, 28.21, 43.86, 53.86]);
const at = e => lib._sbWordAt(laid, lib._sbmKeyParts(e).ends[0], 481.9);
const c1 = at('l:1/w:1'), w1 = at('l:2/w:1'), bx = at('l:2');
check('a chord: its letters\' box, on its tab stop over its letter, its centre half way down its letters',
  [c1.kind, c1.j, near(c1.x, 26.268), near(c1.w, 7.942), near(c1.cy, 21.8872)], ['token', 1, true, true, true]);
check('a word: the k-th word of its line; a line alone its box; a line not there nothing',
  [w1.j, near(w1.x, 43.076), near(w1.w, 23.815), bx.kind, near(bx.y, 28.2116), bx.bw, at('l:9/w:0'), at('l:2/w:7')], [2, true, true, 'box', true, 481.9, null, null]);
const t0song = { chords: true, lines: [{ k: 'chord', t: 'G', a: 'l:3', t0: 0 }, { k: 'words', t: 'Two words', a: 'l:3', t0: 1 }] };
check('...a block of two lines counts its chords first, then its words',
  lib._sbWordAt(lib._sbWordLaid(t0song, 22, 481.9), { base: 'l:3', sub: 'w:2' }, 481.9).j, 1);
const offL = lib._sbWordLines([{ k: 'sec', t: 'Verse 1' }, { k: 'chord', t: '   G     C               D', a: 'l:1', t0: 0 }, { k: 'words', t: '   Amazing   grace', a: 'l:2', t0: 0 }], false);
const offLaid = lib._sbWordLaid({ chords: false, lines: offL }, 0, 481.9);
const sC = lib._sbWordAt(offLaid, { base: 'l:1', sub: 'w:1' }, 481.9), sD = lib._sbWordAt(offLaid, { base: 'l:1', sub: 'w:2' }, 481.9);
const gw = t => t.split('').reduce((a, ch) => a + lib._sbWordCharW(ch, false) * 14, 0);
check('Lyrics Only: a chord not shown stands in at the letter it is played over, where folding put it, as wide as the chord',
  [sC.kind, sC.j, near(sC.x, gw('Amazin')), near(sC.w, 7)], ['token', 1, true, true]);
check('...one past the words\' end at its distance in letters', near(sD.x, gw('Amazing grace') + 7 * 7), true);
const choirLines = [{ k: 'sec', t: 'Verse 1' }, { k: 'part', t: 'WOMEN', a: 's:Verse 1|1' }, { k: 'chord', t: 'G    C', a: 's:Verse 1|1' },
  { k: 'words', t: 'Silent night', a: 's:Verse 1|1', p: 'women' }, { k: 'words', t: 'Holy night', a: 's:Verse 1|1', p: 'men' }];
const cLaid = lib._sbWordLaid({ chords: true, lines: choirLines }, 22, 481.9);
const sat = e => lib._sbWordAt(cLaid, lib._sbmKeyParts(e).ends[0], 481.9);
check('the score: a moment\'s chord, a part\'s word, a part\'s words, the moment',
  [sat('s:Verse 1|1/c:1').j, sat('s:Verse 1|1/w:men:1').j, near(sat('s:Verse 1|1/w:men:1').x, 24.75), sat('s:Verse 1|1/t:men').kind, sat('s:Verse 1|1/t:men').j, sat('s:Verse 1|1').j, sat('s:Verse 2|1')],
  [2, 4, true, 'box', 4, 3, null]);
const cOff = lib._sbWordLaid({ chords: false, lines: lib._sbWordLines(choirLines, false) }, 0, 481.9);
const so = lib._sbWordAt(cOff, { base: 's:Verse 1|1', sub: 'c:1' }, 481.9);
check('...its chords hidden: the chord stands in on the words under the chord row', [so.kind, cOff[so.j].l.p, near(so.x, gw('Silen'))], ['token', 'women', true]);
const P = lib._sbWordPts, T = { kind: 'token', cx: 10, cy: 20, w: 4, em: 12, x: 8, y: 14 };
check('a stroke\'s points: in widths of its token from its centre; widths across and ems down; ems from a box; fractions of a box',
  [P({ tool: 'w', points: [[1, -2]] }, T), P({ tool: 'em', points: [[1, -2]] }, T), P({ tool: 'w', points: [[1, 2]] }, { kind: 'box', x: 5, y: 7, em: 10 }), P({ tool: 'pen', points: [[0.5, 0.5]] }, { kind: 'box', x: 0, y: 0, bw: 100, bh: 50 })],
  [[[14, 12]], [[14, -4]], [[15, 27]], [[50, 25]]]);
check('...between two ends, along the line from the one to the other; two ends in one place nothing',
  [P({ points: [[0.5, 0.2]] }, { kind: 'token', cx: 0, cy: 0 }, { kind: 'token', cx: 10, cy: 0 }), P({ points: [[0.5, 0]] }, T, T)], [[[5, 2]], null]);
const ink = lib._sbWordInk([[10, 20], [30, 40]], { width: 4, colour: '#2563eb' }, 15, 7);
const num = (re) => +((re.exec(ink) || [])[1]);
check('a stroke as a Word drawing: from the column\'s left and its paragraph\'s top, its box, its path, its pen',
  [num(/<wp:positionH relativeFrom="column"><wp:posOffset>(-?\d+)/), num(/<wp:positionV relativeFrom="paragraph"><wp:posOffset>(-?\d+)/), num(/<wp:extent cx="(\d+)"/),
    /<a:moveTo><a:pt x="31750" y="31750"\/><\/a:moveTo><a:lnTo><a:pt x="285750" y="285750"\/><\/a:lnTo>/.test(ink), num(/<a:ln w="(\d+)"/), /<a:srgbClr val="2563EB"><a:alpha val="92000"\/>/.test(ink), /<wp:wrapNone\/>/.test(ink), /relativeHeight="251660007"/.test(ink), /<wp:docPr id="7" /.test(ink)],
  [95250, 31750, 317500, true, 38100, true, true, true, true]);
const inkY = lib._sbWordInk([[1, 1]], { width: 4, colour: '#eab308' }, 0, 8), inkBad = lib._sbWordInk([[1, 1], [2, 2]], { colour: 'red;x' }, 0, 9);
check('...a highlighter more see-through, a colour not a colour the default, a dot still a mark',
  [/val="EAB308"><a:alpha val="75000"/.test(inkY), /<a:lnTo>/.test(inkY), /val="111827"/.test(inkBad)], [true, true, true]);
const wrapDoc = x => '<w:document xmlns:w="w" xmlns:wp="p" xmlns:a="a" xmlns:wps="s"><w:p>' + x + '</w:p></w:document>';
const ctr = { n: 0 };
const inks = lib._sbWordInks(Object.assign({}, song, { marks: [
  { anchor: 'l:2/w:1', tool: 'w', width: 4, points: [[-0.5, 0], [0.5, 0]] },
  { anchor: 'l:1/w:0', tool: 'w', width: 4, points: [[0, -30]] },
  { anchor: 'l:1/w:0>l:2/w:1@gx', tool: 'w', width: 4, points: [[0, 0], [1, 0]] },
  { anchor: 'l:4/w:0@gz', tool: 'w', width: 4, points: [[0, 0], [40, 0]] },
  { anchor: 'l:4/w:0@gz', tool: 'w', width: 4, points: [[1, 0], [2, 0]] },
  { anchor: 'l:9/w:0', tool: 'w', width: 4, points: [[0, 0]] }
] }), 22, 481.9, ctr);
const xOf = s => (s.match(/<a:pt x="(\d+)"/g) || []).map(v => +/(\d+)/.exec(v)[1]);
const posOf = s => (s.match(/relativeFrom="column"><wp:posOffset>(-?\d+)/g) || []).map(v => +/(-?\d+)$/.exec(v)[1]);
check('the song\'s drawings, each in the paragraph of what it is on; one far off the song, or on nothing, left out',
  [Object.keys(inks.at).map(Number), (inks.at[2].match(/<w:drawing>/g) || []).length, (inks.at[1].match(/<w:drawing>/g) || []).length, ctr.n], [[1, 2, 4], 1, 1, 4]);
const zr = posOf(inks.at[4]).map((p, i) => p + Math.max.apply(null, xOf(inks.at[4].split('</w:drawing>')[i])));
check('...what was written beside the words brought inside the page, every stroke of the drawing by one scale',
  [zr.every(r => r <= (481.9 + 42 + 2) * 12700), zr[0] > 400 * 12700], [true, true]);
const tall = lib._sbWordInks(Object.assign({}, song, { marks: [{ anchor: 'l:1/w:0', tool: 'w', width: 4, points: [[0, -0.2], [0, 3]] }] }), 22, 481.9, { n: 0 });
const huge = lib._sbWordInks({ chords: true, lines: Array.from({ length: 60 }, (x, i) => ({ k: 'words', t: 'Line ' + i, a: 'l:' + i })),
  marks: [{ anchor: 'l:0/w:0', tool: 'w', width: 4, points: [[0, 0], [0, 120]] }] }, 22, 481.9, { n: 0 });
check('the lines a drawing spans kept on one page, so it is not cut at a page\'s end; not when they are most of a page',
  [Object.keys(tall.keep).map(Number), Object.keys(huge.keep).length], [[1, 2], 0]);

// ===== 3c. one page a song (the operator, 2026-12-17) =====
console.log('\n3c. One page a song: cut to fit, room to pencil, 16pt down to 14pt, two columns, medleys');
const CR = lib._sbWordChordRow;
check('a chord line from its chords and their columns, a space at least between two',
  [CR([{ c: 0, t: 'G' }, { c: 4, t: 'C' }]), CR([{ c: 2, t: 'Gmaj7' }, { c: 3, t: 'D' }]), CR([])], ['G   C', '  Gmaj7 D', '']);
const SP = lib._sbWordSplitPair, wide = (t, z) => lib._sbWordLay(t, z, false, 1e9, false).end;
// the words and where each chord stands over them, read back from rows
const overWord = rows => { const out = []; rows.forEach(r => lib._sbWordToks(r[0]).forEach(k => { const w = r[1]; let i = Math.min(k.s, w.length); while (i > 0 && w.charAt(i - 1) !== ' ') i--; out.push(r[0].slice(k.s, k.e) + '@' + (w.slice(i).split(' ')[0] || '-')); })); return out; };
const pairC = 'G      D       Em          C         G', pairW = 'Joy to the world the Lord is come let earth receive';
const rows = SP(pairC, pairW, 14, 200);
check('a pair too wide is cut at words into rows that each fit -- the words all there, in order',
  [rows.length > 1, rows.every(r => wide(r[1], 14) <= 200.01 && (!r[0].trim() || lib._sbWordChordLay(r[0], r[1], 14).end <= 200.01)), rows.map(r => r[1]).join(' ')],
  [true, true, pairW]);
check('...every chord still over the word it was over', overWord(rows), overWord([[pairC, pairW]]));
const two = SP('A                 D', 'And the whole world send back the song', 14, 226.8);
check('...two rows as even as they can be, not one word left alone', [two.length, two.map(r => r[1])], [2, ['And the whole world', 'send back the song']]);
check('a pair that fits is one row; a word wider than the column is left whole',
  [SP('G  C', 'short words', 14, 226.8), SP('', 'Supercalifragilisticexpialidocious', 30, 100).length], [[['G  C', 'short words']], 1]);
const ch = lib._sbWordSplitChords('| E A | E | A B7 | E | A | B7 | E | A | E | A B7 | E |', 16, 150);
check('chords over no words cut into rows that fit, every chord kept',
  [ch.length > 1, ch.every(r => lib._sbWordChordLay(r, null, 16).end <= 150.01), ch.join(' ').split(/\s+/).join(' ')],
  [true, true, '| E A | E | A B7 | E | A | B7 | E | A | E | A B7 | E |']);
const prepIn = [{ k: 'sec', t: 'Verse 1', a: 'l:0' }, { k: 'chord', t: 'G      D       Em          C         G', a: 'l:1' }, { k: 'words', t: pairW, a: 'l:2' },
  { k: 'blank', t: '' }, { k: 'words', t: 'A line with no chords', a: 'l:4' }, { k: 'part', t: 'ALL', tg: true }, { k: 'words', t: 'Sung together', tg: true }];
const pr = lib._sbWordPrep(prepIn, true, 14, 201.5, 1);
check('with chords: the pair cut into rows -- the rows after the first marked, each its anchor and its tokens counted on (t0)',
  pr.filter(l => l.a === 'l:1' || l.a === 'l:2').map(l => l.k + (l.cont ? '+' : '') + ':' + (l.t0 || 0)),
  (() => { const o = []; let nc = 0, nw = 0; rows.forEach((r, i) => { o.push('chord' + (i ? '+' : '') + ':' + nc, 'words' + (i ? '+' : '') + ':' + nw); nc += lib._sbWordToks(r[0]).length; nw += lib._sbWordToks(r[1]).length; }); return o; })());
check('...an empty chord line, room to pencil one in, over words with none -- after a part\'s name, sung together with it',
  pr.filter(l => l.room).map(l => [l.k, l.t, l.room, l.tg]), [['chord', '', 1, false], ['chord', '', 1, true]]);
check('...half a line of room when asked; none at all without chords, and words alone untouched',
  [lib._sbWordPrep(prepIn, true, 14, 201.5, 0.5).filter(l => l.room).map(l => l.room), lib._sbWordPrep(prepIn, false, 14, 201.5, 1).length], [[0.5, 0.5], prepIn.length]);
const contNo = lib._sbWordPrep([{ k: 'chord', t: 'A', a: 'l:0' }, { k: 'words', t: 'And the whole world send back the song', a: 'l:1' }], true, 14, 228.3, 1);
check('...a row a cut made with no chords over it has no chord line', contNo.map(l => l.k + (l.cont ? '+' : '')), ['chord', 'words', 'words+']);
check('a room line set at its share of the size', [lib._sbWordFace({ k: 'chord', room: 0.5 }, { chords: true }, 28).size, lib._sbWordFace({ k: 'chord', room: 1 }, { chords: true }, 28).size], [7, 14]);
const prLaid = lib._sbWordLaid({ chords: true, lines: pr }, 28, 201.5);
const lastW = pr.reduce((a, l, i) => (l.a === 'l:2' ? i : a), -1);
check('a drawing on a word of a row a cut made is found on that row',
  lib._sbWordAt(prLaid, { base: 'l:2', sub: 'w:' + (lib._sbWordToks(pairW).length - 1) }, 201.5).j, lastW);
const cutChoir = lib._sbWordPrep([{ k: 'chord', t: 'G      D       Em          C         G', a: 's:V|1' }, { k: 'words', t: pairW, a: 's:V|1', p: 'all' }], true, 14, 201.5, 1);
const ccLaid = lib._sbWordLaid({ chords: true, lines: cutChoir }, 28, 201.5);
check('...a score\'s last chord, and its part\'s last word, on the rows they went to',
  [lib._sbWordAt(ccLaid, { base: 's:V|1', sub: 'c:4' }, 201.5).j, lib._sbWordAt(ccLaid, { base: 's:V|1', sub: 'w:all:' + (lib._sbWordToks(pairW).length - 1) }, 201.5).j],
  [cutChoir.reduce((a, l, i) => (l.k === 'chord' && l.t.trim() ? i : a), -1), cutChoir.length - 1]);
const gapLaid = lib._sbWordLaid({ chords: true, lines: [{ k: 'sec', t: 'Verse 1' }, { k: 'part', t: 'WOMEN' }] }, 32, 481.9);
check('Word leaves the larger of a line\'s space after and the next one\'s before, not both (a section 3pt after, a part 4pt before: 4pt)',
  +(gapLaid[1].top - gapLaid[0].h).toFixed(2), 4);
check('a column filled with units: the larger space between two, a unit\'s own space kept at a column\'s top',
  [lib._sbWordStack(0, 0, { b: 10, h: 20, after: 3 }), lib._sbWordStack(30, 3, { b: 10, h: 20 }), lib._sbWordStack(30, 4, { b: 0, h: 20 })], [30, 60, 54]);
const U = n => Array.from({ length: n }, () => ({ b: 0, h: 50, after: 4 }));
check('two columns: whether units go in, how high they stand balanced',
  [lib._sbWordColsFill(U(6), 160), lib._sbWordColsFill(U(7), 160), +lib._sbWordColsHU(U(6), 400).toFixed(1), lib._sbWordColsHU(U(9), 100) > 100], [true, false, 158, true]);
check('poured into pages: how many, and how high the last stands -- one column, then two balanced',
  [lib._sbWordFlow(U(10), 300, 600, 1), lib._sbWordFlow(U(3), 300, 600, 1), lib._sbWordFlow(U(9), 300, 600, 2)].map(f => [f.pages, +f.last.toFixed(1)]),
  [[2, 266], [1, 158], [1, 266]]);
const Fit = lib._sbWordFit, verse = n => Array.from({ length: n }, (x, i) => [{ k: 'chord', t: 'G     C     D', a: 'l:' + (2 * i) }, { k: 'words', t: 'Amazing grace how sweet the sound', a: 'l:' + (2 * i + 1) }]).flat();
const fsg = (n, o) => Fit(Object.assign({ num: 1, title: 'Song', meta: 'Key G', mode: 'words', chords: true, cols: false, lines: verse(n) }, o || {}));
const sh = (f) => [f.hp, f.cols, f.room, f.pages, f.auto];
check('a song that fits one page is set at 14pt, as chosen (16pt for a day; gotcha 195)', sh(fsg(8)), [28, false, 1, 1, false]);
check('...one a little long at 14pt too, its floor: never smaller', [fsg(18).hp < 32, fsg(18).hp >= 28, fsg(18).pages, fsg(18).cols], [true, true, 1, false]);
check('...one too long for one column at 14pt goes into two -- words chosen as one column', [sh(fsg(28)).slice(1, 5), fsg(28).fits], [[true, 1, 1, true], true]);
check('...a choir score never: it keeps its column and takes the fewest pages', [fsg(28, { mode: 'choir' }).cols, fsg(28, { mode: 'choir' }).pages], [false, 2]);
check('...one that fits no page in either: the fewest pages -- two columns -- at 14pt (its lines too wide for a column at 16pt, not at 15pt)',
  [sh(fsg(90)), lib._sbWordPrep(verse(1), true, 16, 226.8, 1).length, lib._sbWordPrep(verse(1), true, 15, 226.8, 1).length], [[28, true, 1, 3, true], 3, 2]);
const roomy = n => Array.from({ length: n }, (x, i) => ({ k: 'words', t: 'A line of words with no chords', a: 'l:' + i }));
const fr = Fit({ num: 1, title: 'R', meta: '', mode: 'words', chords: true, cols: false, lines: roomy(14) });
const fr2 = Fit({ num: 1, title: 'R', meta: '', mode: 'words', chords: true, cols: false, lines: roomy(40) });
check('chordless words: a line\'s room over each where it fits, half a line where only that does', [[fr.room, fr.cols, fr.fits], [fr2.room, fr2.fits]], [[1, false, true], [0.5, true]]);
check('a notes page is left as it is', [Fit({ mode: 'notes', title: 'N', lines: [{ k: 'words', t: 'x' }] }).hp], [0]);
const frc = Fit({ num: 1, title: 'R', meta: '', mode: 'choir', chords: true, cols: false, lines: roomy(20) });
check('...a choir score, which keeps its column: half a line of room when a whole line would not fit', [frc.room, frc.cols, frc.fits], [0.5, false, true]);
const f6 = Fit({ num: 1, title: 'S', meta: '', mode: 'words', chords: true, cols: true, lines: verse(6) });
check('in two columns at 14pt no line is cut: lines too wide at 16pt fit at 14pt', [f6.hp, f6.cont, f6.fits, lib._sbWordPrep(verse(6), true, 16, 226.8, 1).filter(l => l.cont).length], [28, 0, true, 6]);
const longPair = Array.from({ length: 10 }, (x, i) => [{ k: 'chord', t: 'G' + ' '.repeat(50) + 'C', a: 'l:' + (2 * i) }, { k: 'words', t: 'Long words to cut when the type is large enough to need it ok', a: 'l:' + (2 * i + 1) }]).flat();
const fc = Fit({ num: 1, title: 'C', meta: '', mode: 'words', chords: true, cols: true, lines: longPair });
check('in two columns, a size smaller rather than many lines cut: no more than two cuts more than the fewest', [fc.cont <= Math.min.apply(null, [32, 31, 30, 29, 28].map(hp => lib._sbWordPrep(longPair, true, hp / 2, 226.8, 1).filter(l => l.cont).length)) + 2], [true]);
check('a heading\'s height as Word sets it: a line of name, a line of details 59.75pt; a long name two lines',
  [+lib._sbWordHeadH({ num: 3, title: 'It Came Upon A Midnight Clear', meta: 'Key E' }).toFixed(2), lib._sbWordHeadH({ num: 3, title: 'x '.repeat(40), meta: '' }) > 52], [59.75, true]);
check('the print window says how Word sets songs out', /<b>Word<\/b> gives a document to edit: the songs and their drawings, each song on one page where it can be, in Times New Roman 14pt\./.test(LF));
check('the contents at 24pt, smaller while it would run past the first page, 12pt at the least',
  [lib._sbWordListSize(['1. One', '2. Two'], 80), lib._sbWordListSize(Array.from({ length: 30 }, (x, i) => (i + 1) + '. A song'), 80) < 48, lib._sbWordListSize(Array.from({ length: 400 }, () => 'x'), 80)],
  [48, true, 24]);

// ===== 4. the model =====
console.log('\n4. What goes in the document');
let ticks = { 0: true, 1: false, 2: true, 3: true };
const songs = [
  { id: 'a', title: 'Alpha', artist: 'Ann', lyrics: '[Verse 1]\nG   C\nAlpha words' },
  { id: 'b', title: 'Beta', lyrics: 'Beta words' },
  { id: 'n', itemType: 'blank', title: 'Notes', richContent: '<div>Bring candles</div>' },
  { id: 'c', title: 'Gamma', lyrics: 'Gamma words', choir: true }
];
const modelEnv = (pv, choirLines, withMarks, pvSongs) => new Function('ctx', ['_sbPrintPlan', '_sbPrintViewOf', '_SB_PV_ORDER', '_sbPrintViewsOf', '_sbPrintSongViews', '_sbPrintPlans'].map(need).join('\n') + '\n' + need('_sbWordFold') + '\n' + need('_sbWordLines') + '\n' + need('_sbWordModel') +
  '\nvar currentOrderData = ctx.order, songOrderSections = ctx.songs, $ = ctx.$, _sbmSongs = ctx.list, _sbSongHasChoir = ctx.has,' +
  ' _sbWordChoirLines = ctx.choir, _sbWordBlocksOf = ctx.blocks, _sbWordTextBlocks = ctx.text, _sbBkLyricsHtml = function(s) { return s.lyrics; }, _sbPrintPart = function() { return ""; },' +
  ' _sbSungKey = ctx.key, _sbmSectionLabel = ctx.sec, sbGetLiturgicalDay = ctx.day, _sbBaseSongId = function(s) { return s.id; }, _sbmMarksOf = ctx.marks;' +
  '\nreturn _sbWordModel(ctx.pv, ctx.withMarks, ctx.pvSongs);')({ withMarks, pvSongs,
  marks: id => [{ anchor: 'l:1/w:0', id: id + 'L' }, { anchor: 's:Verse 1|1/c:0', id: id + 'S' }, { anchor: 'l:2>l:3', id: id + 'K' }],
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
check('...no drawings unless asked for', m1.songs.filter(s => s.mode !== 'notes').every(s => Array.isArray(s.marks) && !s.marks.length));
const mk = modelEnv({ v: 'choir', ch: true }, s => s.id === 'c' ? [{ k: 'part', t: 'ALL' }, { k: 'words', t: 'Gamma choir' }] : null, true);
check('...asked for: the words\' drawings on a song set out as words, the score\'s on one set out as its choir parts',
  mk.songs.filter(s => s.mode !== 'notes').map(s => s.title + ' ' + s.marks.map(x => x.id).join(',')), ['Alpha aL,aK', 'Gamma cS']);
const m2 = modelEnv({ v: 'choir', ch: false }, () => null);
check('Choir with the parts not to hand: its words, not nothing', m2.songs.map(s => s.title + ' ' + s.mode), ['Alpha words', 'Notes notes', 'Gamma words']);
check('...Lyrics Only leaves the chords out', m2.songs[0].lines.map(l => l.k), ['sec', 'words']);
ticks = { 0: true, 1: true, 2: false, 3: true };
const m3 = modelEnv({ v: 'cols', ch: true }, () => null);
check('2 Col: every song with words in two columns; an unticked notes page left out',
  m3.songs.map(s => s.title + ':' + s.cols), ['Alpha:true', 'Beta:true', 'Gamma:true']);
ticks = { 0: true, 1: true, 2: true, 3: true };
const gam = s => s.id === 'c' ? [{ k: 'part', t: 'ALL' }, { k: 'words', t: 'Gamma choir' }] : null;
const m4 = modelEnv({ v: 'choir', ch: true }, gam, true, { a: ['words', 'cols'], c: ['words', 'choir'] });
check('each song once for each of its own views, the rest as chosen for all; listed once, each named',
  m4.songs.map(s => (s.num || '-') + ' ' + s.title + ' ' + s.mode + (s.cols ? '/2' : '') + (s.part ? ' [' + s.part + ']' : '') + (s.again ? ' again' : '')),
  ['1 Alpha words [Words]', '1 Alpha words/2 [Two columns] again', '2 Beta words', '- Notes notes', '3 Gamma words [Words]', '3 Gamma choir [Choir parts] again']);
check('...each with the drawings of what it is set out as', m4.songs.filter(s => s.mode !== 'notes').map(s => s.marks.map(x => x.id).join(',')), ['aL,aK', 'aL,aK', 'bL,bK', 'cL,cK', 'cS']);
const m5 = modelEnv({ v: 'words', ch: true }, () => null, false, { c: ['words', 'choir'] });
check('...Choir with the parts not to hand: its words once, not twice, and not named',
  m5.songs.map(s => s.title + ' ' + s.mode + (s.part ? ' [' + s.part + ']' : '')), ['Alpha words', 'Beta words', 'Notes notes', 'Gamma words']);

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
  { num: 3, title: 'Three', meta: '', mode: 'choir', cols: false, chords: true, lines: [{ k: 'part', t: 'Women', tg: true }, { k: 'chord', t: 'G   C', tg: true }, { k: 'words', t: 'Sing out', tg: true }] },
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
const pprOrder = p => { const pp = (/<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p) || [])[1] || ''; const at = ['<w:pStyle', '<w:keepNext', '<w:pBdr', '<w:tabs>', '<w:spacing', '<w:rPr>', '<w:sectPr'].map(t => pp.indexOf(t)).filter(i => i > -1); return pp.indexOf('<w:pStyle') === 0 && at.every((v, i) => !i || v > at[i - 1]); };
check('a paragraph\'s settings in the schema\'s order: its style, kept with the next, the sung-together bar, its tab stops, its spacing, its mark\'s size, the section',
  paras.every(pprOrder) && paras.some(p => /<w:pBdr>[\s\S]*<\/w:pBdr><w:tabs>/.test(p)));
const one = [paras.find(p => styleOf(p) === 'SbChord'), paras.find(p => /Words here/.test(p))], four = paras.find(p => /Plain words/.test(p));
const runsOf = p => (p.match(/<w:r>[\s\S]*?<\/w:r>/g) || []).map(r => (/<w:tab\/>/.test(r) ? '\t' : '') + ((/<w:t[^>]*>([^<]*)</.exec(r) || [])[1] || ''));
check('a chord line: each chord on a tab stop over its letter in the words under it -- C over the space after "Words", 37.3pt in -- the words under it at 14pt; words alone in the song face',
  [one.map(styleOf), runsOf(one[0]), (/<w:tabs>(.*?)<\/w:tabs>/.exec(one[0]) || [])[1], one.every(p => /<w:sz w:val="28"\/>/.test(p)), styleOf(four), /<w:sz /.test(four)],
  [['SbChord', 'SbLine'], ['G', '\t', 'C'], '<w:tab w:val="left" w:pos="746"/>', true, 'SbWords', false]);
const three = paras.filter(p => /7C3AED/.test(p)).map(styleOf);
check('a choir\'s part, chords and words sung together carry the bar', three, ['SbPart', 'SbChord', 'SbLine']);
check('a song with no words says so', paras.some(p => /No words yet\./.test(p) && /<w:i\/>/.test(p)));
const twoX = lib._sbDocxXml({ title: 'T', songs: [
  { num: 1, title: 'One', meta: '', mode: 'words', cols: false, chords: true, part: 'Words', lines: [{ k: 'words', t: 'Words here' }] },
  { num: 1, title: 'One', meta: '', mode: 'choir', cols: false, chords: true, part: 'Choir parts', again: true, lines: [{ k: 'words', t: 'Sing' }] },
  { num: 2, title: 'Two', meta: '', mode: 'words', cols: false, chords: true, lines: [{ k: 'words', t: 'Two words' }] }] });
const twoP = twoX.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
check('a song in two views: listed once at the front, a heading for each naming its view',
  [twoP.filter(p => styleOf(p) === 'SbList').map(textOf), twoP.filter(p => styleOf(p) === 'Heading1').map(textOf), wellFormed(twoX)],
  [['1.\tOne', '2.\tTwo'], ['1.  One  ·  Words', '1.  One  ·  Choir parts', '2.  Two'], '']);
const used = Array.from(new Set((xml.match(/<w:pStyle w:val="(\w+)"\/>/g) || []).map(x => /val="(\w+)"/.exec(x)[1])));
check('every style it uses is defined', used.filter(u => sty.indexOf('w:styleId="' + u + '"') < 0), []);
check('the styles\' settings in the schema\'s order (keepNext, pBdr, tabs, spacing, ind, outlineLvl)',
  (sty.match(/<w:pPr>[\s\S]*?<\/w:pPr>/g) || []).every(p => {
    const order = ['keepNext', 'keepLines', 'pBdr', 'tabs', 'spacing', 'ind', 'jc', 'outlineLvl'].map(t => p.indexOf('<w:' + t)).filter(i => i > -1);
    return order.every((v, i) => !i || v > order[i - 1]);
  }));
check('no Courier New or Arial left in it: the chords Times New Roman Bold in the songbook\'s chord colour, the words under them Times New Roman',
  [/Courier|Arial/.test(sty + xml), /w:styleId="SbChord"[^]*?<w:rPr><w:b\/><w:color w:val="04756F"\/><w:sz w:val="28"\/>/.test(sty), /w:styleId="SbLine"[^]*?<w:rPr><w:color w:val="111111"\/><w:sz w:val="28"\/>/.test(sty)], [false, true, true]);
check('the document is in Times New Roman, the song words 14pt; no Georgia left in it',
  [/<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"\/>/.test(sty),
   /w:styleId="SbWords"[\s\S]*?<w:sz w:val="28"\/><w:szCs w:val="28"\/><\/w:rPr><\/w:style>/.test(sty), /Georgia/.test(sty + xml)], [true, true, false]);
check('the file\'s name', lib._sbWordName('LHC Caroling: 2026'), 'LHC Caroling- 2026 - Songbook.docx');
check('a stroke\'s drawing XML well formed', wellFormed(wrapDoc(ink)), '');
const inkModel = { title: 'Ink', sub: '', kicker: 'Worship Songbook', songs: [
  { num: 1, title: 'One', meta: '', mode: 'words', cols: false, chords: true, lines: song.lines, marks: [{ anchor: 'l:2/w:1', tool: 'w', width: 4, colour: '#dc2626', points: [[-0.5, 0], [0.5, 0]] }] },
  { num: 2, title: 'Two', meta: '', mode: 'words', cols: false, chords: true, lines: song.lines, marks: [{ anchor: 'l:4/w:0', tool: 'w', width: 4, points: [[0, 0], [1, 0]] }] }] };
const ix = lib._sbDocxXml(inkModel), ipar = ix.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
const grace = ipar.filter(p => /Amazing grace/.test(p)), sweet = ipar.filter(p => /how sweet/.test(p));
check('Word with drawings: well formed, the drawing namespaces declared on the document',
  [wellFormed(ix), /<w:document [^>]*xmlns:wp="http:\/\/schemas\.openxmlformats\.org\/drawingml\/2006\/wordprocessingDrawing"[^>]*xmlns:a="[^"]+"[^>]*xmlns:wps="http:\/\/schemas\.microsoft\.com\/office\/word\/2010\/wordprocessingShape"/.test(ix)], ['', true]);
check('...each drawing in the paragraph of the line it is on, before its words; every drawing\'s id its own',
  [/<w:drawing>[\s\S]*DC2626[\s\S]*<\/w:drawing><\/w:r><w:r>[\s\S]*Amazing grace/.test(grace[0]), /<w:drawing>/.test(grace[1]), /<w:drawing>/.test(sweet[1]), /<w:drawing>/.test(sweet[0]),
    (ix.match(/<wp:docPr id="(\d+)"/g) || []).map(v => /(\d+)/.exec(v)[1])], [true, false, true, false, ['1', '2']]);
const keepX = lib._sbDocxXml({ title: 'K', songs: [{ num: 1, title: 'K', mode: 'words', chords: true, lines: song.lines,
  marks: [{ anchor: 'l:1/w:0', tool: 'w', width: 4, points: [[0, -0.2], [0, 3]] }] }] });
const kp = (keepX.match(/<w:p>[\s\S]*?<\/w:p>/g) || []).filter(p => /SbChord|SbLine|SbGap/.test(p)).map(p => /<w:keepNext\/>/.test(p));
check('...those lines kept with the next, straight after their style', [kp, (keepX.match(/<w:pStyle w:val="\w+"\/><w:keepNext\/>/g) || []).length], [[true, true, false, false, false], 2]);
check('...a held note in italics', /<w:i\/>[\s\S]*Held/.test(lib._sbDocxXml({ title: 'H', songs: [{ num: 1, title: 'H', mode: 'choir', chords: false, lines: [{ k: 'words', t: 'Held', held: true }] }] })));

// the document, set out to fit (2026-12-17)
const medSong = (num, n, med, o) => Object.assign({ num: num, title: 'Song ' + num, meta: 'Key G', mode: 'words', cols: false, chords: true, med: med || '', lines: verse(n) }, o || {});
const mx = lib._sbDocxXml({ title: 'Medley', songs: [medSong(1, 3, ''), medSong(2, 4, 'm1'), medSong(3, 3, 'm1'), medSong(4, 30, 'm1'), medSong(5, 3, '')] });
const mp = mx.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
const msects = []; mp.forEach(p => { const x = /<w:sectPr>[\s\S]*?<\/w:sectPr>/.exec(p); if (x) msects.push((/<w:type w:val="(\w+)"\/>/.exec(x[0]) || [])[1] + ':' + textOf(p).slice(0, 12)); });
check('a medley\'s next song runs on under the one before when the whole of it fits; one too long for the rest of the page starts a page',
  [wellFormed(mx), msects.map(x => x.split(':')[0]), (/<w:type w:val="(\w+)"\/>(?:(?!<w:sectPr>)[\s\S])*<\/w:body>/.exec(mx) || [])[1]],
  ['', ['nextPage', 'nextPage', 'nextPage', 'continuous', 'nextPage', 'continuous', 'continuous'], 'nextPage']);
const h3 = mp.find(p => /Song 3/.test(p) && styleOf(p) === 'Heading1');
check('...after a gap, kept whole so Word moves it on if it would not fit after all',
  [/<w:spacing w:before="560"\/>/.test(h3), (() => { const i = mp.indexOf(h3); const run = mp.slice(i + 2, mp.findIndex((p, k) => k > i && /Song 4/.test(p) && styleOf(p) === 'Heading1')); return run.slice(0, -1).every(p => /<w:keepNext\/>/.test(p)) && !/<w:keepNext\/>/.test(run[run.length - 1]); })()],
  [true, true]);
const lst = mp.filter(p => styleOf(p) === 'SbList');
check('the contents: 24pt, and a medley\'s songs in one box',
  [lst.every(p => /<w:sz w:val="48"\/>/.test(p)), lst.map(p => /<w:pBdr><w:top w:val="single"[^>]*\/><w:left [^>]*\/><w:bottom [^>]*\/><w:right [^>]*\/><\/w:pBdr>/.test(p))],
  [true, [false, true, true, true, false]]);
// A medley's song in two columns running on: its heading ends the section
// before its columns, after the gap that runs it on (gotcha 195: no song
// is shrunk now, so this is the paragraph that has both).
const m2x = lib._sbDocxXml({ title: 'M2', songs: [medSong(1, 3, 'm2'), medSong(2, 3, 'm2', { cols: true, meta: '' })] });
const m2p = m2x.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
check('a medley\'s song in two columns that runs on: its heading carries the gap, then the section break, in the schema\'s order',
  [m2p.some(p => /<w:spacing w:before="560"\/><w:sectPr>/.test(p)), m2p.every(pprOrder), wellFormed(m2x)], [true, true, '']);
const rx = lib._sbDocxXml({ title: 'Room', songs: [medSong(1, 0, '', { lines: roomy(40) }), medSong(2, 17, '')] });
const rp = rx.match(/<w:p>[\s\S]*?<\/w:p>/g) || [];
const rooms = rp.filter(p => styleOf(p) === 'SbChord' && !/<w:t /.test(p));
check('room over chordless words: an empty chord line, sized by its paragraph mark (half a line here, to fit the page)',
  [rooms.length, rooms.every(p => /<w:pPr><w:pStyle w:val="SbChord"\/><w:rPr><w:sz w:val="14"\/><w:szCs w:val="14"\/><\/w:rPr><\/w:pPr><\/w:p>/.test(p))], [40, true]);
const sized = rp.filter(p => /Amazing grace/.test(p));
check('a song at 14pt, never smaller: its words and chords at 14pt, their paragraph marks the style\'s own (gotcha 195)', [sized.length, sized.every(p => /<w:sz w:val="28"\/>/.test(p) && !/<w:rPr><w:sz w:val="\d+"\/><w:szCs w:val="\d+"\/><\/w:rPr><\/w:pPr>/.test(p))], [17, true]);
check('...the document still well formed, its paragraphs in the schema\'s order', [wellFormed(rx), rp.every(pprOrder), mp.every(pprOrder)], ['', true, true]);

// ===== 6. the window, and the buttons =====
console.log('\n6. The window and its buttons');
const store = {};
const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const els = {};
const $ = id => els[id] || null;
for (let i = 0; i < 4; i++) { els['sbp-what-' + i] = { textContent: '' }; els['sbp-lyrics-' + i] = { checked: i !== 1 }; els['sbp-views-' + i] = { innerHTML: '', className: '' }; }
els.sbPrintView = { innerHTML: '' };
const win = new Function('ctx', ['_SB_PRINT_VIEW_KEY_DECL', '_sbPrintViewOf', '_sbPrintView', '_sbPrintViewSave', '_sbPrintPlan', '_sbPrintWhat', '_sbPrintViewHtml', '_sbPrintPaint', 'sbPrintSetView', 'sbPrintSetChords', '_sbPrintLinesReady',
  '_SB_PV_ORDER', '_sbPrintViewsOf', '_sbPrintSongViews', '_sbPrintPlans', '_sbPrintPlanViews', '_sbPrintViewToggle', '_sbPrintWhatOf', '_sbPrintSongViewsHtml', '_sbPrintSongsOf', '_sbPrintSongsPut',
  '_SB_PRINT_SONGS_KEY', '_sbPrintSongsAll', '_sbPrintSongs', '_sbPrintSongsSave', 'sbPrintSongView', '_SBM_IR_ICON', '_sbmIrPartName', '_sbPrintPart', '_sbPrintPartHtml', '_sbPrintPt', '_sbPrintSizeHtml']
  .map(n => n === '_SB_PRINT_VIEW_KEY_DECL' ? "var _SB_PRINT_VIEW_KEY = 'lhc_sb_print_view'; var _sbPrintMem = null; var _sbPrintSongsMem = null;" : need(n)).join('\n') + '\n' + PART_STUBS +
  '\nvar localStorage = ctx.ls, $ = ctx.$, songOrderSections = ctx.songs, _sbSongHasChoir = ctx.has, _sbBaseSongId = function(s) { return s.id; }, _sbLinesReady = ctx.ready,' +
  ' _sbmBookNow = function() { return ctx.book.id; }, showToast = ctx.toast, _sbPpQueue = function() { ctx.laid.n++; };' +
  '\nreturn { paint: _sbPrintPaint, view: sbPrintSetView, chords: sbPrintSetChords, ready: _sbPrintLinesReady, get: _sbPrintView, song: sbPrintSongView, songs: _sbPrintSongs };');
const asked = [], book = { id: 'B1' }, toasts = [], laidOut = { n: 0 };
const W = win({ ls, $, songs, book, laid: laidOut, toast: (m, k) => toasts.push(k + ':' + m), has: s => !!s.choir, ready: b => { asked.push(b); return b === 'c' ? Promise.reject(new Error('unread')) : Promise.resolve([]); } });
W.paint();
check('opened: each song\'s line says what it prints as, the notes page its content',
  [0, 1, 2, 3].map(i => els['sbp-what-' + i].textContent), ['📝 Chords + Lyrics', '📝 Chords + Lyrics', '📝 Notes content', '📝 Chords + Lyrics']);
check('...each song its buttons, Words pressed; an unticked song\'s faded; Choir only for a song with parts; none for the notes page',
  [(els['sbp-views-0'].innerHTML.match(/aria-pressed="true"[^>]*>(?:<[^>]+>)*Words/g) || []).length, els['sbp-views-0'].className, els['sbp-views-1'].className,
    /disabled/.test(els['sbp-views-0'].innerHTML), /disabled/.test(els['sbp-views-3'].innerHTML), els['sbp-views-2'].innerHTML], [1, 'sbpv-song', 'sbpv-song is-off', true, false, '']);
check('...the size of the words, 14 pt, with a step either way', [/<b aria-live="polite">14 pt<\/b>/.test(els.sbPrintView.innerHTML), (els.sbPrintView.innerHTML.match(/WO\.sbPrintSize\(/g) || []).length], [true, 2]);
const laid0 = laidOut.n;
W.view('choir');
check('a choice made: the pages laid out again', laidOut.n > laid0, true);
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
    part6b();
  });
}, 10);

function part6b() {
  console.log('\n6b. Each song its own views');
  W.view('words'); W.chords(true);
  const own = () => JSON.parse(store.lhc_sb_print_songs || '{}');
  const pressed = i => (els['sbp-views-' + i].innerHTML.match(/aria-pressed="true"[^>]*>(?:<[^>]+>)*([\w ]+)</g) || []).map(x => /([\w ]+)<$/.exec(x)[1]);
  W.song(3, 'choir');
  check('Choir pressed on one song: kept for this songbook, its line and buttons say so, nothing pressed for all of them (the chords and the part are)',
    [own(), els['sbp-what-3'].textContent, pressed(3), (els.sbPrintView.innerHTML.match(/aria-pressed="true"/g) || []).length, /Each song prints as chosen below/.test(els.sbPrintView.innerHTML)],
    [{ B1: { c: ['words', 'choir'] } }, '👥 Words + choir parts, with chords', ['Words', 'Choir'], 2, true]);
  W.song(3, 'words');
  check('...Words let go: its choir parts alone', [own().B1.c, pressed(3)], [['choir'], ['Choir']]);
  W.song(3, 'choir');
  check('...its last view not let go: said, nothing changed', [own().B1.c, toasts.slice(-1)], [['choir'], ['info:A song prints in one view at least. Untick it to leave it out.']]);
  W.song(0, 'choir');
  check('Choir on a song with no parts does nothing', own().B1.a, undefined);
  W.song(0, 'cols'); const twoCol = own().B1.a; W.song(0, 'cols');
  check('2 Col pressed and let go: back to the view for all, nothing kept for it', [twoCol, own().B1.a], [['words', 'cols'], undefined]);
  W.song(1, 'words');
  check('a view pressed on an unticked song ticks it, its views as they were', [els['sbp-lyrics-1'].checked, own().B1.b, els['sbp-views-1'].className], [true, undefined, 'sbpv-song']);
  els['sbp-lyrics-1'].checked = false;
  asked.length = 0;
  return W.ready(W.get(), W.songs()).then(() => {
    check('the choir parts read for a song whose own views have them', asked, ['c']);
    book.id = 'B2'; W.paint();
    check('another songbook: none of the first\'s, which is kept', [W.songs(), Object.keys(own())], [{}, ['B1']]);
    W.song(0, 'cols');
    check('...its own kept beside it', Object.keys(own()), ['B1', 'B2']);
    book.id = 'B1'; W.view('cols');
    check('a view chosen for all lets go of every song\'s own here, not another songbook\'s', [own(), pressed(3), pressed(0)], [{ B2: { a: ['words', 'cols'] } }, ['2 Col'], ['2 Col']]);
    asked.length = 0;
    return W.ready(W.get(), W.songs());
  }).then(() => {
    check('...and no choir parts read for it', asked, []);
    part7();
  });
}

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
      ' _sbPrintView = function() { return { v: "choir", ch: true }; }, _sbPrintSongs = function() { return ctx.own; }, _sbPrintLinesReady = ctx.ready, _sbWordModel = ctx.model,' +
      ' _sbWordZip = ctx.zip, _sbWordName = function(t) { return t + ".docx"; }, _lbdDownload = ctx.dl,' +
      ' localStorage = ctx.ls, _sbMarksPrefetch = ctx.prefetch, _sbBaseSongId = function(s) { return s.id; };\nreturn sbExportWord();');
    const r = f({ window: o.window || { JSZip: function() {} }, songs, $: o.$, own: o.own || {}, ls: { setItem: (k, v) => log.push('kept:' + k + '=' + v) },
      toast: (m, k) => log.push('toast:' + k + ':' + m), close: () => log.push('close'),
      ready: (pv, own) => { log.push('ready:' + pv.v + (own && Object.keys(own).length ? ':' + JSON.stringify(own) : '')); return Promise.resolve(); },
      prefetch: (b) => { log.push('marks:' + b.join(',')); return o.prefetchFails ? Promise.reject(new Error('offline')) : Promise.resolve(); },
      model: (pv, wm, own) => { log.push('model:' + pv.v + ':' + !!wm + (own && Object.keys(own).length ? ':' + JSON.stringify(own) : '')); return { title: 'Book' }; },
      zip: () => { log.push('zip'); return Promise.resolve('BLOB'); }, dl: (b, n) => log.push('download:' + b + ':' + n) });
    return { log, r };
  };
  const a = run({ window: {}, $: id => ({ checked: true }) });
  check('the Word maker not loaded: said, the window left open', a.log.length === 1 && /error:The Word maker has not loaded/.test(a.log[0]));
  const b = run({ $: () => ({ checked: false }) });
  check('nothing ticked: said, the window left open', b.log, ['toast:warning:Tick at least one song to put in the Word document']);
  const c = run({ $: () => ({ checked: true }) });
  c.r.then(() => {
    check('ticked: the box kept, the window shut, the choir parts and drawings read, the model, the file, downloaded and said',
      c.log, ['kept:lhc_sb_print_marks=1', 'close', 'toast:info:Making the Word document…', 'ready:choir', 'marks:a,b,c', 'model:choir:true', 'zip', 'download:BLOB:Book.docx', 'toast:success:Downloaded Book.docx']);
    const d = run({ $: id => ({ checked: id !== 'sbp-marks' }) });
    const e = run({ $: () => ({ checked: true }), prefetchFails: true });
    return Promise.all([d.r, e.r]).then(() => {
      check('...the drawings\' box unticked: none read, none drawn', [d.log.indexOf('kept:lhc_sb_print_marks=0') > -1, d.log.some(x => /^marks:/.test(x)), d.log.indexOf('model:choir:false') > -1], [true, false, true]);
      check('...a read of the drawings that fails still makes the document', [e.log.indexOf('download:BLOB:Book.docx') > -1, e.log.some(x => /error/.test(x))], [true, false]);
      const g = run({ $: () => ({ checked: true }), own: { a: ['cols'] } });
      return g.r.then(() => {
        check('...each song\'s own views handed to the choir parts\' read and the document', [g.log.indexOf('ready:choir:{"a":["cols"]}') > -1, g.log.indexOf('model:choir:true:{"a":["cols"]}') > -1], [true, true]);
        part9();
      });
    });
  });
}

function part9() {
  // ===== 7. the print window: its wiring =====
  console.log('\n7. The print window follows the choice');
  const build = need('_sbPrintBuild'), gen = need('sbGeneratePrint'), open = need('sbOpenPrintModal'), measure = need('_sbEnsurePrintMeasureCss');
  check('the choice and each song\'s own views are read, or handed in',
    /var _pv = opts\.view \? _sbPrintViewOf\(opts\.view\) : _sbPrintView\(\);/.test(build) && /var _pvSongs = opts\.songs \|\| _sbPrintSongs\(\);/.test(build));
  check('each song set out once for each of its views, a choir view with no score its words, never twice the same',
    /var _plans0 = opts\.plan \? \[opts\.plan\] : _sbPrintPlans\(_sbPrintSongViews\(_pv, _pvSongs, song\.id\), _pv\.ch, _sbSongHasChoir\(song\)\);/.test(build) &&
    /\(_take \? _plans0 : _plans0\.slice\(0, 1\)\)\.forEach\(/.test(build) &&
    /if \(p\.choir && !ch\) p = _sbPrintPlan\(\{ v: 'words', ch: p\.chords \}, false\);/.test(build) &&
    /if \(_views\.some\(function\(q\) \{ return q\.plan\.choir === p\.choir && q\.plan\.cols === p\.cols; \}\)\) return;/.test(build) &&
    /_views\.forEach\(function\(_V, _vi\) \{\s*var _plan = _V\.plan, _prChoir = _V\.choir, _last = _vi === _views\.length - 1;\s*var includeLyrics = _take && _plan\.words;/.test(build));
  check('...each view\'s pages named when there are several; the song\'s pictures once, with its last view',
    /\(_views\.length > 1 \? '<div class="sp-artist">' \+ _sbPrintViewName\(_plan\) \+ '<\/div>' : ''\)/.test(build) && /if \(_last\) sbLinksArr2\.forEach\(/.test(build) &&
    /var sbLinksArr2 = Array\.isArray\(song\.sbLinks\) \? song\.sbLinks : \[\];\s*_views\.forEach/.test(build));
  check('the words in two columns by the choice, the chords hidden for Lyrics Only',
    /'<div class="sp-lyrics-wrap' \+ \(_plan\.cols \? ' sp-lyrics-wrap--two-col' : ''\) \+ \(_plan\.chords \? '' : ' sp-lyrics-wrap--nochords'\)/.test(build));
  check('page ends moved by hand go on the song\'s own words in one column, never an instrument part\'s; the old page drawings are laid on nothing',
    /var _own = \(_plan\.words && !_plan\.cols && !_part && Array\.isArray\(sbPageBreakLines\[song\.id\]\)\) \? sbPageBreakLines\[song\.id\] : null;/.test(build) &&
    /' data-own="' \+ _own\.map\(Number\)\.join\(','\)/.test(build) && !/liveSvg|song\.annotations/.test(build));
  check('Choir: the score in place of the words, under the song\'s head, its chords hidden for Lyrics Only',
    /if \(!_plan\.choir\) songPages \+= _songDiv\.innerHTML;/.test(build) &&
    /songPages \+= _tag \+ '>' \+ _sbChoirCss\(song\) \+ _printSongHeader \+\s*'<div class="sb-choir' \+ \(_plan\.chords \? '' : ' sb-choir--noch'\) \+ '">' \+ _prChoir/.test(build) &&
    !/_sbChoirHeadHtml\(song, false\) \+ _prChoir/.test(build));
  check('...the score\'s chords hidden in the print', /'\.sb-choir--noch \.vl-chords,\.sb-choir--noch \.vl-w__c,\.sb-choir--noch \.vl-who--chord\{display:none!important;\}'/.test(build));
  check('Lyrics Only\'s rules outrank the chord grid\'s (two classes), and run the pieces together',
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-chord-token,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-leading-chunk,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-lyric-chunk,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-inline-lyric\{display:inline;/.test(measure) &&
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.wo-inline-chord,[^']*\{display:none;\}'/.test(measure) &&
    /'\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords,\.sp-lyrics-wrap\.sp-lyrics-wrap--nochords \.print-lyric-line\{white-space:normal;\}'/.test(measure));
  check('a song prints its words in the key sung', /_sbSrcTxt = _sbPrintText\(song, _part\);/.test(build) && !/song\.lyrics \|\| ''/.test(build));
  const draw = need('_sbPpDraw');
  check('the pages read the drawings and the choir parts first, and are made from the choice and each song\'s own',
    /pv = _sbPrintView\(\), pvSongs = _sbPrintSongs\(\);/.test(draw) && /Promise\.all\(\[_sbPpDocs\(\), marks \? _sbMarksPrefetch\(bases\)\.catch\(function\(\) \{\}\) : null, _sbPrintLinesReady\(pv, pvSongs\)\]\)/.test(draw) &&
    /_sbPrintBuild\(got\[0\], \{ marks: marks, view: pv, songs: pvSongs \}\)/.test(draw));
  check('Print sends the very pages the window shows, laid out first when they are not', /var ready = _sbPp\.fresh \? Promise\.resolve\(true\) : _sbPpDraw\(\);/.test(gen) && /_sbPgSend\(win, doc\);/.test(gen));
  check('the window draws the choice, each song\'s buttons and its line when it opens; ticking a song redraws them',
    /id="sbp-what-' \+ idx \+ '"/.test(open) && /class="sbpv-song" id="sbp-views-' \+ idx \+ '"/.test(open) && /onchange="WO\.sbPrintTick\(\)"/.test(open) &&
    /\n\s*modal\.style\.display = 'flex';/.test(open) && /\n\s*_sbPrintPaint\(\);\n\s*\}\s*$/.test(open));
  const modal = (/<div id="sbPrintModal"[\s\S]*?<!-- ====/.exec(LF) || [''])[0];
  check('the window: its name, the place for the choice, a Word button before Print',
    /Print, PDF or Word<\/h3>/.test(modal) && /<div id="sbPrintView" class="sbpv"><\/div>/.test(modal) && /onclick="WO\.sbExportWord\(\)"[\s\S]*onclick="WO\.sbGeneratePrint\(\)"/.test(modal));
  check('its styles at the top level, before it, a song\'s buttons too', /<style id="sb-print-view-css">[\s\S]*?\.sbpv__seg button\[aria-pressed="true"\]\{background:#14532d;color:#fff;\}[\s\S]*?\.sbpv-song button\[aria-pressed="true"\]\{background:#14532d;color:#fff;\}[\s\S]*?\.sbpv-song button:disabled\{[\s\S]*?<\/style>\n\s*<div id="sbPrintModal"/.test(LF));
  check('More names it', /\['fa-file-pdf', 'Print, PDF or Word \\u2014 as Words, Choir or 2 Col', 'WO\.sbmCloseSheet\(\);WO\.sbSavePDF\(\)'/.test(LF));
  check('an open window redrawn when the songbook learns which songs have choir parts',
    /var pm = \(typeof \$ === 'function'\) \? \$\('sbPrintModal'\) : null;\s*if \(pm && pm\.style\.display === 'flex' && typeof _sbPrintPaint === 'function'\) _sbPrintPaint\(\);/.test(need('_sbChoirMapChanged')));
  check('the buttons are reachable', /sbPrintSetView: sbPrintSetView,/.test(LF) && /sbPrintSongView: sbPrintSongView,/.test(LF) && /sbPrintTick: sbPrintTick,/.test(LF) &&
    /sbPrintSetChords: sbPrintSetChords,/.test(LF) && /sbExportWord: sbExportWord,/.test(LF));


  // ===== 7b. the print's drawings =====
  console.log('\n7b. The print\'s drawings: each block\'s lines, a hidden chord\'s stand-in');
  // A song view block's printed lines, read as the print reads them.
  const blkHtml = '<div class="wo-lyrics-section-header">Verse 1</div><div class="sb-a4-marker">x</div>' +
    '<div class="wo-lyrics-chord-pair">G   C|Silent night</div><div class="wo-lyrics-lyric-line">Holy night</div>';
  const mapOf = src => new Function('document', 'ctx', need('_sbIsPadFurniture') + '\n' + need('_sbPrintLineMap') +
    '\nvar _sbBkLyricsHtml = function() { return ctx.html; }, sbExtractLyricsText = ctx.extract;\nreturn _sbPrintLineMap({}, ctx.src);')(
    { createElement: () => { const b = new Box(); b.appendChild = function(c) { this.children.push(c); return c; }; return b; } },
    { html: blkHtml, src, extract: el => el.children.filter(c => !c.classList.contains('sb-a4-marker')).map(c => c.classList.contains('wo-lyrics-chord-pair') ? c.textContent.replace('|', '\n') : c.textContent).join('\n') });
  const map = mapOf('Verse 1\nG   C\nSilent night\nHoly night');
  check('each block\'s printed lines and the words or chords on each; a page marker none',
    map, [{ start: 0, toks: [2] }, null, { start: 1, toks: [2, 2] }, { start: 3, toks: [2] }]);
  check('...none when the print\'s text is not the song view\'s', mapOf('Verse 1\nSomething else'), null);
  const LA = (m, b, sub) => lib._sbPrintLineAt(m, { base: b, sub });
  check('a drawing\'s anchor as a printed line: the line holding its k-th word or chord; as it was with no map',
    [LA(map, 'l:2', 'w:1'), LA(map, 'l:2', 'w:3'), LA(map, 'l:2', 'w:4'), LA(map, 'l:2', ''), LA(map, 'l:1', 'w:0'), LA(null, 'l:2', 'w:3')],
    [{ i: 1, sub: 'w:1' }, { i: 2, sub: 'w:1' }, null, { i: 1, sub: '' }, null, { i: 2, sub: 'w:3' }]);

  // A small DOM with text nodes, for the stand-ins.
  class TNode { constructor(t) { this.nodeType = 3; this.nodeValue = String(t); this.parentNode = null; } get textContent() { return this.nodeValue; } }
  class ENode {
    constructor(tag, cls, attrs) {
      this.nodeType = 1; this.tagName = tag; this.cls = String(cls || '').split(/\s+/).filter(Boolean); this.attrs = attrs || {}; this.childNodes = []; this.parentNode = null; this.style = { cssText: '' };
      const me = this; this.classList = { contains: c => me.cls.indexOf(c) > -1, add: c => { if (me.cls.indexOf(c) < 0) me.cls.push(c); } };
    }
    get className() { return this.cls.join(' '); } set className(v) { this.cls = String(v).split(/\s+/).filter(Boolean); }
    get children() { return this.childNodes.filter(n => n.nodeType === 1); }
    get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
    getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
    appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.push(n); return n; }
    removeChild(n) { const i = this.childNodes.indexOf(n); if (i > -1) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
    insertBefore(n, ref) { if (!ref) return this.appendChild(n); if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); return n; }
    get nextElementSibling() { const p = this.parentNode; if (!p) return null; const k = p.children; return k[k.indexOf(this) + 1] || null; }
    matches(sel) {
      return sel.split(',').some(alt => {
        const parts = alt.trim().match(/\.[\w-]+|\[[\w-]+="[^"]*"\]/g) || [];
        return parts.length > 0 && parts.every(p => { if (p[0] === '.') return this.classList.contains(p.slice(1)); const m = /\[([\w-]+)="([^"]*)"\]/.exec(p); return this.getAttribute(m[1]) === m[2]; });
      });
    }
    closest(sel) { let e = this; while (e && e.nodeType === 1) { if (e.matches(sel)) return e; e = e.parentNode; } return null; }
    querySelectorAll(sel) { const out = []; const walk = e => e.children.forEach(c => { if (c.matches(sel)) out.push(c); walk(c); }); walk(this); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const H = (tag, cls, kids, attrs) => { const e = new ENode(tag, cls, attrs); (kids || []).forEach(k => e.appendChild(typeof k === 'string' ? new TNode(k) : k)); return e; };
  const textsIn = root => { const out = []; const walk = e => e.childNodes.forEach(n => (n.nodeType === 3 ? out.push(n) : walk(n))); walk(root); return out; };
  const miniDoc = {
    createElement: tag => new ENode(tag),
    createTreeWalker: root => { const all = textsIn(root); let i = -1; return { nextNode: () => all[++i] || null }; },
    createRange: () => {
      const r = { n: null, o: 0, setStart(n, o) { r.n = n; r.o = o; }, collapse() {},
        insertNode(x) { const t = r.n, p = t.parentNode, rest = new TNode(t.nodeValue.slice(r.o)); t.nodeValue = t.nodeValue.slice(0, r.o);
          p.insertBefore(x, p.childNodes[p.childNodes.indexOf(t) + 1] || null); if (rest.nodeValue) p.insertBefore(rest, p.childNodes[p.childNodes.indexOf(x) + 1] || null); } };
      return r;
    }
  };
  const pr = new Function('document', 'NodeFilter', need('_sbWordToks') + '\n' + need('_sbmTokenCount') + '\n' + need('_sbMarkPrintStandIn') + '\n' +
    need('_sbMarkPrintScoreStand') + '\n' + need('_sbMarkPrintLineEl') + '\nreturn { lyr: _sbMarkPrintStandIn, score: _sbMarkPrintScoreStand, line: _sbMarkPrintLineEl };')(miniDoc, { SHOW_TEXT: 4 });
  const tk = (c, l) => H('span', 'wo-chord-token', [H('span', 'wo-inline-chord', [c]), H('span', 'wo-inline-lyric', [l])]);
  const t1 = tk('G', 'Silent '), t2 = tk('Am7', 'night'), t3 = tk('C', '');
  const pairEl = H('div', 'print-pair', [t1, t2, t3], { 'data-src': '1', 'data-src-n': '2' });
  const wrapEl = H('div', 'sp-lyrics-wrap sp-lyrics-wrap--nochords', [H('div', 'print-section-header', ['Verse 1'], { 'data-src': '0', 'data-src-n': '1' }), pairEl]);
  const songEl = H('div', 'sp-song', [wrapEl]);
  const hit = pr.line(songEl, 1, 'w:1');
  check('Lyrics Only: a drawing on a chord stands in at the start of the syllable it is played over, as wide as the chord',
    [!!hit && hit.el.parentNode === t2, hit && hit.el.className, hit && /width:1\.50em/.test(hit.el.style.cssText) && /position:absolute;left:0;top:0/.test(hit.el.style.cssText), hit && hit.shift],
    [true, 'sb-mark-tok sb-mark-stand', true, [0, 1]]);
  check('...a chord over no words, or one the line has not, stands in for nothing; a line alone is its block',
    [pr.line(songEl, 1, 'w:2'), pr.line(songEl, 1, 'w:5'), pr.line(songEl, 1, '').el === pairEl, pr.line(songEl, 1, '').shift], [null, null, true, [0, 2]]);
  const score = (words) => {
    const ct = H('span', 'vl-chord-text', ['C      Bb   F']);
    const row = H('div', 'vl-chords', [H('span', 'vl-who vl-who--chord', ['']), ct]);
    const ln = H('div', 'vl-ln', words ? [H('span', 'vl-who', ['MELODY']), words] : [H('span', 'vl-who', ['MELODY'])]);
    H('div', 'vl-sys', [row, ln]);
    return { ct, words };
  };
  const S1 = score(H('span', 'vl-words', ['For God ', H('span', 'vl-w__c', ['Bb']), 'to write His story']));
  const sp1 = pr.score(S1.ct, 1);
  check('Choir with its chords hidden: the chord stands in at its column in the words under the chord row, a chord riding on them not counted',
    [S1.words.childNodes[0].nodeValue, S1.words.childNodes[1].className, S1.words.childNodes[2].nodeValue, !!sp1 && sp1.parentNode === S1.words.childNodes[1], sp1 && /width:1\.20em/.test(sp1.style.cssText)],
    ['For God', 'sb-mark-anch', ' ', true, true]);
  const S2 = score(H('span', 'vl-words', ['For God ', H('span', 'vl-w__c', ['Bb']), 'to write His story']));
  pr.score(S2.ct, 2);
  check('...past a chord riding on the words', textsIn(S2.words).map(t => t.nodeValue), ['For God ', 'Bb', 'to w', 'rite His story']);
  check('...a chord the row has not, or no words under it, nothing', [pr.score(score(H('span', 'vl-words', ['Words'])).ct, 5), pr.score(score(null).ct, 0)], [null, null]);
  const build2 = need('_sbPrintBuild'), inj = need('_sbMarksInjectLyrics'), injS = need('_sbMarksInjectScore'), scoreEl = need('_sbMarkPrintScoreEl');
  check('the print places every song\'s drawings by the song view\'s blocks, a formatted song\'s too',
    /var _prMap = \(_prMarks && includeLyrics\) \? _sbPrintLineMap\(song, _sbSrcTxt, _part\) : null;/.test(build2) &&
    /if \(_prMarks && includeLyrics && \(_prMap \|\| !song\.richLyrics\)\) _sbMarksInjectLyrics\(_songDiv, _sbBaseSongId\(song\), song\.versionId, _prMap\);/.test(build2) &&
    /var at = _sbPrintLineAt\(map, x\);/.test(inj));
  check('...and the score\'s, standing in for its chords when they are hidden',
    /_sbMarksInjectScore\(_prChoir, _sbBaseSongId\(song\), song\.versionId, !_plan\.chords\)/.test(build2) && /_sbMarkPrintScoreEl\(sys, x\.sub, noCh\)/.test(injS) &&
    /if \(m\[1\] === 'c' && noCh\) \{ var hid = sys\.querySelector\('\.vl-chord-text'\); return _sbMarkPrintScoreStand\(hid, parseInt\(m\[2\], 10\)\); \}/.test(scoreEl));

  // The operator (2026-12-20): Print, PDF or Word where the top bar had Page view.
  const top = need('_sbmTopBar');
  check('the songbook\'s top bar opens Print, PDF or Word where Page view was, which is gone',
    [/<button class="sbm-btn sbm-btn--ghost sbm-top__print" onclick="WO\.sbSavePDF\(\)"[^>]*><i class="fa-solid fa-file-pdf"><\/i><span class="lbl">PDF \/ Word<\/span><\/button>/.test(top),
     /sbmPageView/.test(top), top.indexOf('sbm-top__print') < top.indexOf('sbOpenPlaylist'),
     /sbmPageView|'Page view/.test(LINES.join('\n'))],
    [true, false, true, false]);
  // The operator (2026-12-20): a phone has no top bar, so PDF / Word goes at the top of More.
  const more = need('sbmMore'), sheet = need('_sbmSheet');
  const sheetRun = new Function('made', 'escapeHtml', 'function _sbmCloseSheet() {}\nvar document = { createElement: function() { var el = { addEventListener: function() {} }; made.push(el); return el; }, body: { appendChild: function() {} } };\n' + sheet + '\nreturn _sbmSheet;');
  const made = [], mk = sheetRun(made, s => String(s));
  mk('More', '<p>rows</p>', '<button class="sbm-sheet__pdf">PDF / Word</button>');
  const headHtml = (made[0].innerHTML.match(/<div class="sbm-sheet__head">([\s\S]*?)<\/div><p>/) || [])[1] || '';
  check('a sheet\'s head takes a button before its close, and its close stays the head\'s first .sbm-btn (the chord card finds it so)',
    [headHtml.indexOf('sbm-sheet__pdf') > headHtml.indexOf('sbm-sheet__title'), headHtml.indexOf('sbm-sheet__pdf') < headHtml.indexOf('aria-label="Close"'),
     (headHtml.match(/class="sbm-btn"/) || []).length === 1 && /<button class="sbm-btn"[^>]*aria-label="Close"/.test(headHtml)],
    [true, true, true]);
  mk('Song List', '<p>rows</p>');
  check('...and a sheet asked for nothing more has nothing more', /<div class="sbm-sheet__title">Song List<\/div><button class="sbm-btn"/.test(made[1].innerHTML));
  check('More, on a phone only, opens Print, PDF or Word from its head',
    /var pdf = _sbmWideNow\(\) \? '' : '<button type="button" class="sbm-sheet__pdf" onclick="WO\.sbmCloseSheet\(\);WO\.sbSavePDF\(\)"[^>]*><i class="fa-solid fa-file-pdf"[^>]*><\/i>PDF \/ Word<\/button>';/.test(more) &&
    /_sbmSheet\('More', html \+ '<\/div>', pdf\);/.test(more));
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
