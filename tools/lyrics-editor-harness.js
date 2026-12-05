'use strict';
// Regression harness for the Lyrics & Chords editor: the chords it
// recognises, the sheet it is drawn on, and the slide it promises.
//
// WHY THIS EXISTS
// The operator circled two chord lines in the Add Song editor that had
// not gone gold -- "A/C#" and "F#m", both written with the MUSIC SHARP
// SIGN -- and asked for the pad to read like the Songbook and the
// preview to read like the LCD.
//
// THE DANGEROUS DIRECTION
// A chord nobody can adjust is a nuisance. A chord that adjusts WRONGLY
// is worse: transposeChord reads "F<sharp>m" as the root F, so moving it up a
// semitone gave "G<sharp>m" -- a semitone out, in front of a band, with
// nothing on screen to say so. Detection and transposition must never
// disagree about what a chord is.
// And a preview that promises a slide the service will not keep is worse
// than no preview, so it is cut and drawn by the LCD's own functions
// rather than by a second copy of their rules.
//
// USAGE
//   node tools/lyrics-editor-harness.js                 # ../Index.html
//   node tools/lyrics-editor-harness.js path/to/file.html
//   node tools/lyrics-editor-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');
const { makeDocument, El } = require('./minidom.js');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

const results = [];
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  results.push(ok);
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok) {
    console.log('          got  ' + JSON.stringify(got));
    console.log('          want ' + JSON.stringify(want));
  }
}

function fnAt(name, indent) {
  const re = new RegExp('^' + indent + 'function ' + name + '\\s*\\(');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let k = i; k < lines.length; k++) {
    out.push(lines[k].replace(/\r$/, ''));
    for (const ch of lines[k]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('no close for ' + name);
}
const topFn = n => fnAt(n, '');
const modFn = n => fnAt(n, '  ');

const SHARP = '♯';
const FLAT = '♭';

let asciiSrc;
try {
  asciiSrc = topFn('lhcChordAscii');
} catch (e) {
  if (EXPECT_BROKEN) {
    console.log('--expect-broken: ' + e.message + ', as expected.');
    process.exit(0);
  }
  throw e;
}
if (EXPECT_BROKEN) {
  console.log('\nBUT --expect-broken was given and the chord normaliser is present.');
  process.exit(1);
}

// ── 1. a chord written with the musical signs ──────────────────────────
console.log('\na chord is a chord however its sharp is written');
const lineRe = lines.find(l => /^var CHORD_TOKEN_RE = /.test(l)).replace(/\r$/, '');
const notesRe = lines.find(l => /^(var|const) CHORD_NOTES\b/.test(l));
const flatsRe = lines.find(l => /^(var|const) FLAT_TO_SHARP\b/.test(l));
check('the chord constants are still at the top level', !!(notesRe && flatsRe), true);

const chord = new Function('window', [
  lineRe, (notesRe || '').replace(/\r$/, ''), (flatsRe || '').replace(/\r$/, ''),
  asciiSrc, topFn('isChordToken'), topFn('isChordLineGlobal'),
  topFn('transposeChord'), topFn('transposeLine'),
  'return { ascii: lhcChordAscii, tok: isChordToken, line: isChordLineGlobal, up: transposeLine, one: transposeChord };'
].join('\n'))({});

check('the sharp sign reads as #', chord.ascii('F' + SHARP + 'm'), 'F#m');
check('  and the flat sign as b', chord.ascii('B' + FLAT), 'Bb');
check('  nothing at all does not throw', chord.ascii(null), '');
// The two the operator circled.
check('"A/C' + SHARP + '" is a chord token', chord.tok('A/C' + SHARP), true);
check('"F' + SHARP + 'm" is a chord token', chord.tok('F' + SHARP + 'm'), true);
check('a line of them is a chord line',
  chord.line('A/C' + SHARP + '  -  D  -  E'), true);
check('  and so is one on its own', chord.line('F' + SHARP + 'm'), true);
// The dashes were the obvious suspect and were never the problem.
check('dashes between chords never mattered',
  chord.line('A/C#  -  D  -  E'), true);
// What must NOT become a chord line, now that more tokens qualify.
check('"You are the Great I Am" is still a lyric',
  chord.line('You are the Great I Am'), false);
check('  and so is "Am I not still the same"',
  chord.line('Am I not still the same'), false);
check('  and so is any ordinary line', chord.line('Glory to God'), false);

console.log('\nand it moves to the right place');
// The silent one: read raw, "F<sharp>m" has the root F, so up a semitone gave
// "G<sharp>m" -- a semitone sharp of the truth with nothing to show for it.
check('F' + SHARP + 'm up a semitone is Gm', chord.up('F' + SHARP + 'm', 1), 'Gm');
check('  not G' + SHARP + 'm', chord.up('F' + SHARP + 'm', 1) === 'G' + SHARP + 'm', false);
check('A/C' + SHARP + ' up a semitone is A#/D',
  chord.up('A/C' + SHARP + '  -  D  -  E', 1), 'A#/D  -  D#  -  F');
check('the ASCII spelling is unchanged by all this',
  chord.up('F#m    D    A    E', 1), 'Gm    D#    A#    F');
// Reached directly: through transposeLine the normalisation there used to
// mask this one, so the mutation that took it out of transposeChord went
// uncaught. One chord, one call.
check('transposeChord itself reads the sign', chord.one('F' + SHARP + 'm', 1), 'Gm');
check('  and a slash chord\'s bass with it', chord.one('C' + SHARP, 2), 'D#');
check('nought semitones moves nothing',
  chord.up('F' + SHARP + 'm', 0), 'F' + SHARP + 'm');
// Spacing is the chord sheet's grid (gotcha 38): it must survive.
check('the spacing of a chord line is kept exactly',
  chord.up('A/C' + SHARP + '  -  D  -  E', 1).indexOf('A#/D  -  D#'), 0);

// ── 2. the pad ─────────────────────────────────────────────────────────
console.log('\nthe pad is the Songbook\'s sheet, whichever way in');
// --sb was doing two jobs: the look, and hiding the preview. The song
// form wants the first without losing the second.
check('the look lives on --sheet', /\.lyrics-editor-modal--sheet \.lyrics-rich-editor/.test(SRC), true);
check('  and no look rule is left on --sb',
  /\.lyrics-editor-modal--sb \.lyrics-rich-editor/.test(SRC), false);
check('--sb still hides the preview, which only the Songbook wants',
  /\.lyrics-editor-modal--sb \.lyrics-editor-right/.test(SRC), true);
const openEd = topFn('openLyricsEditor');
check('the song form takes the look',
  /classList\.add\('lyrics-editor-modal--sheet'\)/.test(openEd), true);
check('  and does not take the hiding',
  /classList\.remove\('lyrics-editor-modal--sb'\)/.test(openEd), true);
// The Songbook's own opener: the editor lent to the Library's windows
// (lhcLyricsLend) takes both too, and comes earlier in the page.
const sbOpenAt = SRC.indexOf('function sbOpenLyricsEditor(');
const sbOpen = sbOpenAt < 0 ? '' : SRC.slice(sbOpenAt).slice(SRC.slice(sbOpenAt).indexOf("modal.classList.add('lyrics-editor-modal--sb');"));
check('the Songbook takes both',
  /--sb'\);[\s\S]{0,120}--sheet'\);/.test(sbOpen), true);

// ── 3. the preview ─────────────────────────────────────────────────────
console.log('\nand the preview is the wall, not a second opinion');
const fromLcd = topFn('_lyrSlidesFromLcd');
check('the slides are cut by the LCD\'s own splitter',
  /WO\.parseLyricsIntoSlides/.test(fromLcd), true);
// Nothing asserted that the preview actually ASKS it; the checks only read
// the function's own source, so cutting the call out went unnoticed.
check('  and the preview actually asks it',
  /var fromLcd = _lyrSlidesFromLcd\(text, getSectionType\);/.test(topFn('updateLyricsLivePreview')), true);
check('  and the editor falls back rather than showing nothing',
  /return null;/.test(fromLcd), true);
const render = topFn('renderCurrentSlide');
check('the words are drawn by the projector\'s own renderer',
  /WO\.projectionHtml\(words\)/.test(render), true);
// It returns escaped HTML; escaping it again would show the markup.
check('  and are not escaped twice',
  /esc\(slide\.lines\.join/.test(render), false);
check('the projection\'s own markup carries them',
  /wo-preview-content|wo-preview-inner/.test(render), true);
// A heading is never projected (gotcha 73), so it is not in the slide.
const screen = render.slice(render.indexOf('wo-preview-content'));
check('no heading is drawn inside the slide', /slide-header/.test(screen), false);
check('  though it is still emitted above it',
  /slide-header/.test(render), true);
// Both have to be lent out, or the preview silently keeps its own rules.
check('the LCD exports its splitter',
  /\n    parseLyricsIntoSlides: parseLyricsIntoSlides,/.test(SRC), true);
check('  and its renderer', /\n    projectionHtml: _projectionHtml,/.test(SRC), true);
// Measured in the browser: the preview's HTML came back byte-identical to
// WO.projectionHtml for the same slide, with "(2x)" gone and chords gone.
check('the preview screen can hold a long word without clipping it',
  /\.lyr-preview-screen \.wo-preview-inner \{[^}]*max-width: 100%/.test(SRC), true);
check('  and wraps it rather than running off the edge',
  /\.lyr-preview-screen \.wo-preview-inner \{[^}]*overflow-wrap: break-word/.test(SRC), true);

console.log('\na section typed with a colon is a section');
// The operator circled "Verse:" in the editor while the outline still read
// "Add a section marker like [Verse 1]". The old test ended at the digits, so
// a trailing colon made it an ordinary lyric line and nothing was remembered.
const namesLine = lines.findIndex(l => /^var _LHC_SECTION_NAMES = /.test(l));
check('the list of section names is at the top level', namesLine >= 0, true);
let namesSrc = '', depth = 0;
for (let k = namesLine; k < lines.length; k++) {
  namesSrc += lines[k].replace(/\r$/, '') + '\n';
  for (const ch of lines[k]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  if (depth === 0 && namesSrc.trim()) break;
}
const sec = new Function('window', [
  namesSrc, topFn('lhcSectionTag'), topFn('lhcNormaliseSectionTags'),
  'return { tag: lhcSectionTag, norm: lhcNormaliseSectionTags };'
].join('\n'))({});

// The two forms the operator wrote, and the ones beside them.
check('"Verse:" is a section', sec.tag('Verse:'), '[Verse]');
check('"Verse :" is the same section', sec.tag('Verse :'), '[Verse]');
check('a number is kept', sec.tag('VERSE 2 :'), '[Verse 2]');
check('a bare name still works', sec.tag('Verse 1'), '[Verse 1]');
check('brackets are left alone', sec.tag('[Verse 1]'), '[Verse 1]');
check('  and tidied', sec.tag('[ Chorus ]'), '[Chorus]');
check('the spelling is the app\'s own', sec.tag('prechorus 2:'), '[Pre-Chorus 2]');
check('  however it is written', sec.tag('Pre Chorus'), '[Pre-Chorus]');

console.log('\nand everything else is still sung');
// The colon has to END the line, or a sung line is swallowed.
check('"Chorus: Holy holy" is a lyric', sec.tag('Chorus: Holy holy'), null);
check('a line of words is a lyric', sec.tag('You make me want to be like You'), null);
check('  even a short one', sec.tag('Jesus'), null);
check('  and two words that are not a section', sec.tag('Holy Spirit'), null);
check('a chord row is not a section', sec.tag('D        C2'), null);
// The choir score's own labels belong to another reading (gotcha 67).
check('a choir part label is not a section', sec.tag('Melody:'), null);
check('  nor a speaker', sec.tag('All:'), null);
check('nothing at all is not a section', sec.tag(''), null);
check('  nor null', sec.tag(null), null);

console.log('\nthe words are rewritten only where a tag is');
check('a whole text is normalised',
  sec.norm('Verse :\nD        C2\nYou make me want\n\nchorus:\nI am not ashamed'),
  '[Verse]\nD        C2\nYou make me want\n\n[Chorus]\nI am not ashamed');
// A chord row's spacing IS the grid it is read by (gotcha 38).
// Indented, because that is the shape a chord row has -- the chords sit
// over the words. A row with nothing to trim proves nothing about trimming.
check('a chord row keeps its spacing exactly',
  sec.norm('    D        C2  '), '    D        C2  ');
check('blank lines are kept', sec.norm('a\n\nb'), 'a\n\nb');
check('CRLF text stays CRLF', sec.norm('Verse:\r\nwords'), '[Verse]\r\nwords');
check('nothing at all does not throw', sec.norm(null), '');

console.log('\nand the editor keeps the tag');
// Drawn as it will be SAVED, so nothing changes shape under the operator.
const padRender = SRC.slice(SRC.indexOf('function renderRichEditor'));
check('the pad draws the normalised tag',
  /var tag = lhcSectionTag\(trimmed\);/.test(padRender), true);
// Scoped to THIS editor and the importer, which is what was unified. A dozen
// other readers of the same word list live elsewhere in the file (the
// songbook, the LCD, print) and are NOT folded in: they all understand
// brackets, and the save below gives them brackets, so the colon form only
// ever has to be understood here.
check('  and the editor keeps no word list of its own',
  /function isSectionHeaderNoBrackets\(line\) \{\s*return !!lhcSectionTag\(line\);\s*\}/.test(SRC), true);
check('  both copies of it', (SRC.match(/return !!lhcSectionTag\(line\);/g) || []).length, 2);
check('the document importer reads sections the same way',
  /function toSectionHeader\(line\) \{\s*return lhcSectionTag\(line\);\s*\}/.test(SRC), true);
check('  and its extra words were kept, not dropped',
  /hook: 'Hook', turn: 'Turn', breakdown: 'Breakdown'/.test(SRC), true);
const outline = topFn('_lyricsParseSections');
check('the outline counts them, so it appears as you type',
  /lhcSectionTag\(line\)/.test(outline), true);
// The one place both ways out of this editor pass through.
const saveEd = topFn('saveLyricsEditor');
check('the save is what makes it stick',
  /lhcNormaliseSectionTags\(textarea\.value\)/.test(saveEd), true);
check('  and the pad is left holding what was saved',
  /textarea\.value = lyrics;/.test(saveEd), true);

console.log('\nthe editor opens holding the song\'s words');
// A mutation that removed "textarea.value = lyrics" from openLyricsEditor
// went uncaught: the editor would open EMPTY on a song that has words, and
// the next Save would write that emptiness over the song. Run, not matched.
// The six things it calls are stubbed -- each is checked where it lives --
// but every assignment in the function itself is the real one.
const openEditor = (function () {
  const body = topFn('openLyricsEditor');
  const make = new Function('document', 'songData', 'stubs', [
    'var currentLyricsMode, currentSlideIndex, originalLyrics,',
    '    currentTransposeSemitones, lyricsHistory, lyricsHistoryIndex;',
    'var _lyricsRenderOutline = stubs.outline, _lyricsSetEditorState = stubs.state,',
    '    renderRichEditor = stubs.render, lhcCaretToStart = stubs.caret,',
    '    updateLyricsLivePreview = stubs.preview, renderLyricsEditorDocs = stubs.docs;',
    body,
    'return function (mode) {',
    '  openLyricsEditor(mode);',
    '  return { mode: currentLyricsMode, slide: currentSlideIndex,',
    '           original: originalLyrics, steps: currentTransposeSemitones,',
    '           history: lyricsHistory, historyIndex: lyricsHistoryIndex };',
    '};'
  ].join('\n'));

  return function (lyrics, opts) {
    opts = opts || {};
    const doc = makeDocument();
    const seen = { outline: null, rendered: null, caretOn: null, focused: false, docsFor: null };
    function el(id, tag) {
      const n = new El(tag || 'div', '');
      n.setAttribute('id', id);
      n.value = '';
      n.focus = function () { seen.focused = true; };
      doc.root.appendChild(n);
      return n;
    }
    const modal = el('lyricsEditorModal');
    if (opts.wasSongbook) modal.classList.add('lyrics-editor-modal--sb');
    const ta = el('lyricsEditorTextarea', 'textarea');
    const rich = el('lyricsRichEditor');
    const key = el('transposeKey', 'select');
    key.value = 'F#';                         // left over from the song before
    const titleEl = el('lyricsEditorSongTitle');
    const src = el('newSongTitle', 'input');
    src.value = '  Angels (Glory to God)  ';

    const stubs = {
      outline: function (t) { seen.outline = t; },
      state: function () {},
      render: function (t) { seen.rendered = t; },
      caret: function (n) { seen.caretOn = n; },
      preview: function () {},
      docs: function (m) { seen.docsFor = m; }
    };
    const data = { new: Object.prototype.hasOwnProperty.call(opts, 'noLyrics') ? {} : { lyrics: lyrics } };
    const state = make(doc, data, stubs)('new');
    return { state: state, seen: seen, ta: ta, rich: rich, key: key,
             modal: modal, title: titleEl };
  };
})();

const WORDS = '[Verse]\nD        C2\nYou make me want to be like You';
const op = openEditor(WORDS);

check('the textarea is handed the song\'s words', op.ta.value, WORDS);
check('  and the pad is drawn from the same words', op.seen.rendered, WORDS);
check('  and so is the outline', op.seen.outline, WORDS);
// Undo must start from what is on screen, or one press restores another song.
check('undo starts from those words', op.state.history, [WORDS]);
check('  at the first step', op.state.historyIndex, 0);
// Without the reset, opening song B after transposing song A moves B's
// chords from A's baseline.
check('the transposition starts again', op.state.steps, 0);
check('  with no baseline from the song before', op.state.original, '');
check('  and the key picker cleared', op.key.value, '');
check('the slide preview starts at the first slide', op.state.slide, 0);
// gotcha 63: an editor opens on the FIRST character, not the last.
check('the cursor goes to the start', op.seen.caretOn === op.rich, true);
check('the song\'s name is shown, trimmed', op.title.textContent, 'Angels (Glory to God)');
check('the docs panel is told which song', op.seen.docsFor, 'new');
// gotcha 90: the look is the Songbook's, the hiding is not.
check('it takes the sheet look', op.modal.classList.contains('lyrics-editor-modal--sheet'), true);
const reopened = openEditor(WORDS, { wasSongbook: true });
check('  and drops the Songbook\'s hiding when it is reused',
  reopened.modal.classList.contains('lyrics-editor-modal--sb'), false);
// A new song has no words at all; it must open empty, not "undefined".
const blank = openEditor(null, { noLyrics: true });
check('a song with no words opens empty', blank.ta.value, '');
check('  and undo starts from empty', blank.state.history, ['']);

const passed = results.filter(Boolean).length;
console.log('\n' + '='.repeat(58));
console.log(passed + '/' + results.length + ' checks passed');
process.exit(passed === results.length ? 0 : 1);
