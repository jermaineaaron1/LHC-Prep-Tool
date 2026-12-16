'use strict';
// Harness: pasting into the Lyrics & Chords editor on a phone, and the
// Songbook's Song List dragged (gotchas 175, 176).
//
// WHY THIS EXISTS
// The operator (2026-12-15): copying and pasting in the editor on a phone was
// "very troublesome as the cursor point keeps moving and the header (e.g.
// Refrain, Chorus, Verse) goes out of place ... sometimes the user has to
// double space from where he is to make the paste land nicely". Measured in
// the code: a paste ignored the text a phone had highlighted, landed a block
// in the middle of a line ("strains[CHORUS]"), and a line broken by a phone's
// keyboard kept the class of the line it came from -- typed under [CHORUS] it
// looked like a heading -- and lost its line break when it was read back.
// And on the Song List: "drag & hold reorder", where only a mouse could drag.
//
// The pure parts are RUN here over a small DOM with text nodes; the browser
// parts (the selection, pointer events) were driven in the read-only preview
// and are held here by their source.
//
// USAGE
//   node tools/editor-paste-list-drag-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8');
const LF = SRC.replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function fnAt(name, indent) {
  const re = new RegExp('^' + indent + 'function ' + name.replace(/\$/g, '\\$') + '\\s*\\(');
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
const top = n => fnAt(n, '');
const mod = n => fnAt(n, '  ');

const NEED = ['_lyrLineText', '_lyrReadText', '_lyrPasteTidy', '_lyrTagOf', '_lyrPastePlace', '_lyrLineClass', '_lyrSectionType'];
const missing = NEED.filter(n => !top(n));
if (EXPECT_BROKEN) {
  if (missing.length) { console.log('--expect-broken: ' + missing.join(', ') + ' missing, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the paste functions are present.'); process.exit(1);
}
if (missing.length) { console.log('FAIL  missing: ' + missing.join(', ')); process.exit(1); }

// The real section-tag reading and chord detector, as the page has them.
const names = LINES.find(l => /^var _LHC_SECTION_NAMES\b/.test(l)) || '';
const namesBlock = (() => {
  const i = LINES.findIndex(l => /^var _LHC_SECTION_NAMES\b/.test(l));
  if (i < 0) return '';
  const out = [];
  for (let k = i; k < LINES.length; k++) { out.push(LINES[k]); if (/;\s*$/.test(LINES[k])) break; }
  return out.join('\n');
})();
const chordLines = ['CHORD_TOKEN_RE', 'CHORD_NOTES', 'FLAT_TO_SHARP'].map(n => (LINES.find(l => new RegExp('^(var|const) ' + n + '\\b').test(l)) || ''));
const F = new Function('window', [
  namesBlock, chordLines.join('\n'),
  top('lhcChordAscii'), top('isChordToken'), top('isChordLineGlobal'),
  top('lhcSectionTag'),
  ...NEED.map(top),
  'return { place: _lyrPastePlace, tidy: _lyrPasteTidy, read: _lyrReadText, line: _lyrLineText, cls: _lyrLineClass };'
].join('\n'))({});
check('the page\'s own section reading is here', !!namesBlock && !!top('lhcSectionTag'));

// ------------------------------------------------------------------ DOM
function T(data) { return { nodeType: 3, data, nodeName: '#text', childNodes: [] }; }
function E(tag, ...kids) { return { nodeType: 1, nodeName: tag, childNodes: kids.map(k => typeof k === 'string' ? T(k) : k) }; }
const BR = () => E('BR');

console.log('\n1. Reading the editor: a line break inside a line is a line');
check('one line a block', F.read(E('DIV', E('DIV', 'G   D'), E('DIV', 'Glory')), false), 'G   D\nGlory');
check('a blank line (the placeholder <br>) is an empty line', F.read(E('DIV', E('DIV', 'a'), E('DIV', BR()), E('DIV', 'b')), false), 'a\n\nb');
check('a <br> inside a line -- a phone\'s Enter -- is a line of its own', F.read(E('DIV', E('DIV', 'First line', BR(), 'here')), false), 'First line\nhere');
check('a line ending in a <br> is one line, not two', F.read(E('DIV', E('DIV', 'abc', BR())), false), 'abc');
check('  unless the cursor is just after it (a cut there)', F.line(E('DIV', 'abc', BR()), true), 'abc\n');
check('  but never for an empty line\'s placeholder', F.line(E('DIV', BR()), true), '');
check('blocks the browser nests are lines too', F.read(E('DIV', E('DIV', E('DIV', 'a'), E('DIV', BR()), E('DIV', 'b'))), false), 'a\n\nb');
check('words after a nested block start a line', F.line(E('DIV', E('DIV', 'a'), 'b'), false), 'a\nb');

console.log('\n2. A paste: tidied');
const t1 = F.tidy('Chorus:\r\nD\u00a0\u00a0\u00a0\u00a0A\r\nGlo\u200b-ria\r\n\r\n\r\nIn excelsis\r\n');
check('a block: line endings, no-break and zero-width spaces, blank lines', t1, { text: '[Chorus]\nD    A\nGlo-ria\n\nIn excelsis', block: true });
check('a tab goes to the next column of four (a chord row keeps its grid)', F.tidy('G\tD\nwords').text, 'G   D\nwords');
check('a heading inside a paste gets its blank line', F.tidy('words one\n[Chorus]\nwords two').text, 'words one\n\n[Chorus]\nwords two');
check('one word pasted is words, "Bridge" in "London " included', F.tidy('Bridge'), { text: 'Bridge', block: false });
check('  but a bracketed heading on its own is a block', F.tidy('[Chorus]').block, true);
check('trailing spaces kept on one word ("word ")', F.tidy('word ').text, 'word ');

console.log('\n3. A paste: placed');
const song = '[Verse 1]\nG        D\nFirst line here\nC        G\nSecond line here\n\n[Verse 2]\nG\nThird line';
const endOf = s => song.indexOf(s) + s.length;
let r = F.place(song, endOf('Second line here'), endOf('Second line here'), 'Chorus:\nD     A\nGlo - ria\n');
check('a block at the end of a line starts a line of its own, a heading with a blank line above it',
  r.text, '[Verse 1]\nG        D\nFirst line here\nC        G\nSecond line here\n\n[Chorus]\nD     A\nGlo - ria\n\n[Verse 2]\nG\nThird line');
check('  the cursor at the end of what was pasted', r.text.slice(0, r.caret).split('\n').pop(), 'Glo - ria');
r = F.place(song, song.indexOf('Third'), song.indexOf('Third') + 5, 'Fourth');
check('a word pasted over a selected word replaces it', r.text.endsWith('\nFourth line'), true);
check('  the cursor after it', r.text.slice(0, r.caret).split('\n').pop(), 'Fourth');
r = F.place('Fourth line', 6, 6, '\n[Bridge]\nNew words');
check('a block in the middle of a line: the words after the cursor go to the next line, without their space',
  r.text, 'Fourth\n\n[Bridge]\nNew words\nline');
r = F.place('abc\n   \ndef', 6, 6, 'x\ny');
check('spaces alone around the cursor go', r.text, 'abc\nx\ny\ndef');
r = F.place('', 0, 0, '[Verse 1]\nwords');
check('the first heading of a song has no blank line above it', r.text, '[Verse 1]\nwords');
r = F.place('words\n[Chorus]\nmore', 5, 5, 'line two\nline three');
check('a heading straight after the paste gets its blank line', r.text, 'words\nline two\nline three\n\n[Chorus]\nmore');
r = F.place('G   D\nwords', 2, 2, 'x\ny');
check('chords after the cursor keep their spaces (their places)', r.text.split('\n').slice(-2), ['  D', 'words']);
check('nothing to paste is no change', F.place('abc', 1, 1, ''), null);

console.log('\n4. A line\'s look follows its words while typed');
check('a heading', F.cls('[Chorus]'), 'editor-section-header chorus');
check('  written with a colon', F.cls('Verse 2:'), 'editor-section-header verse');
check('a chord line', F.cls('G    D/F#   Em'), 'editor-chord-line');
check('words typed on the line split off a heading are words', F.cls('Glory typed here'), 'editor-lyric-line');
check('an empty line', F.cls('   '), 'editor-lyric-line editor-empty-line');
check('"Am I not still the same" stays words', F.cls('Am I not still the same'), 'editor-lyric-line');

console.log('\n5. Wired where a paste arrives');
const setup = top('setupPasteHandler') || '';
check('the paste event places through _lyrPasteInsert, the selection included',
  /_lyrPasteInsert\(_h \|\| text, _lyrSelOffsets\(richEditor\)\)/.test(setup));   // _h: a chart's HTML, gotcha 182
check('  and lets a clipboard with no plain text reach the browser', /if \(!text\) return;\s*e\.preventDefault\(\);/.test(setup));
check('a keyboard\'s paste that arrives as input is caught (beforeinput)',
  /addEventListener\('beforeinput'/.test(setup) && /t !== 'insertFromPaste' && data\.indexOf\('\\n'\) < 0/.test(setup));
check('the editor keeps its whole selection when it loses the focus', /richEditor\._savedSel = selNow;/.test(setup));
const btn = top('lyricsEditorPaste') || '';
check('the Paste button pastes over the selection kept', /richEditor\._savedSel/.test(btn) && /_lyrPasteInsert\(text, sel\)/.test(btn));
const ins = top('_lyrPasteInsert') || '';
check('a paste keeps the editor where it was and the cursor in sight', /ed\.scrollTop = st;/.test(ins) && /_lyrRevealCaret\(ed\)/.test(ins));
check('  the cursor put back by line and column', /_lyrCaretAtLine\(ed, r\.text, r\.caret\)/.test(ins));
check('every line is given its look as it is typed', /_lyrReclass\(richEditor\);/.test(top('onRichEditorInput') || ''));
check('the old reading of a line by its textContent is gone',
  !/child\.querySelector\('br'\) && !text\.trim\(\)/.test(top('getPlainTextFromRichEditor') || ''));

console.log('\n6. The Song List, dragged');
const side = mod('_sbmSideHtml') || '', idx = mod('_sbmIndexHtml') || '';
check('the desk\'s rows are no longer the browser\'s drag', !/draggable="true" onclick="WO\.sbmSelectSong/.test(side) && /data-sbm-ld=/.test(side));
check('the phone\'s rows can be held', /data-sbm-ld=/.test(idx) && /Hold a song, then drag it to move it/.test(idx));
check('  not while ticking a medley or in Reorder', /\(_sbmReorder \|\| pick \|\| blank\) \? '' : ' data-sbm-ld=/.test(idx));
const down = mod('_sbmLDDown') || '', move = mod('_sbmLDMove') || '', end = mod('_sbmLDEnd') || '', bind = mod('_sbmLDBind') || '';
check('a finger holds first; a mouse drags at once', /_sbmLD\.mouse\) \{\s*_sbmLD\.timer = setTimeout/.test(down.replace('!_sbmLD.mouse', '_sbmLD.mouse')) || /if \(!_sbmLD\.mouse\) \{\s*_sbmLD\.timer = setTimeout\(/.test(down));
check('  a finger that moves first is scrolling, and is let go', /if \(!d\.mouse && moved > 10\) _sbmLDEnd\(false\);/.test(move));
check('the page does not scroll under a lifted song (a blocking touchmove on the list only)',
  /addEventListener\('touchmove', function\(e\) \{ if \(_sbmLD && _sbmLD\.on && e\.cancelable\) e\.preventDefault\(\); \}, \{ passive: false \}\)/.test(bind));
check('a song moves only within its section, and a medley as one (_sbReorderSongs)',
  /d\.ok = !!\(a && b && _sbmSameSection\(a, b\)\);/.test(mod('_sbmLDPlace') || '') && /_sbReorderSongs\(d\.id, d\.over\.getAttribute\('data-sbm-ld'\)\)/.test(end));
check('  another section says so', /if \(!d\.ok\) _sbmOtherSectionToast\(\);/.test(end));
check('the click a drag ends in is swallowed', /_sbmLDSup = Date\.now\(\);/.test(end) && /Date\.now\(\) - _sbmLDSup < 600/.test(bind));
check('no redraw lands while a song is held', /if \(_sbmLD && _sbmLD\.on\) \{ _sbmLD\.renderAfter = true; return; \}/.test(mod('_sbmRender') || ''));
check('the list is bound after every draw', /_sbmLDBind\(root\);/.test(mod('_sbmRender') || ''));
check('Escape puts it back', /e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); _sbmLDEnd\(false\);/.test(mod('_sbmLDKey') || ''));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
