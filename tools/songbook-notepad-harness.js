'use strict';
// Harness for words typed on where they are: how the lines are read back,
// and what is stored for them (CLAUDE.md gotchas 65 and 111).
//
// WHY THIS EXISTS
// It was the Songbook's notepad (2026-11-06), typed on over the song's own
// sheet. That went with the A4 pages and Book Mode on 2026-12-27; the Liturgy
// Book's words, typed on in place, are read and stored by the same two
// functions:
//   - the lines are read back from what was typed: a block a line, an empty
//     block an empty line, a line break a line -- not the browser's own
//     trailing break -- and buttons and strips are not words;
//   - a line left as it was is stored exactly as it was, though it was shown
//     in another key, and a chord line changed goes back into the copy's own.
//
// USAGE
//   node tools/songbook-notepad-harness.js                 # ../Index.html
//   node tools/songbook-notepad-harness.js path/to/file.html
//   node tools/songbook-notepad-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the change
// (`git show b4bf738:Index.html > x`).
//
// Exit code 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const fn = name => { const m = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}')); return m ? m[0] : ''; };

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (detail ? '\n       ' + String(detail).slice(0, 400) : '')); }
}

// A stand-in DOM: elements and text nodes, linked as siblings.
function txt(d) { return { nodeType: 3, data: d }; }
function el(tag, cls, kids) {
  const e = { nodeType: 1, tagName: tag.toUpperCase(), classList: { contains: c => (cls || '').split(' ').indexOf(c) > -1 } };
  const list = kids || [];
  list.forEach((k, i) => { k.nextSibling = list[i + 1] || null; k.parentNode = e; });
  e.firstChild = list[0] || null;
  return e;
}

console.log('The lines, read back from what was typed');
const linesSrc = fn('_sbNpLines');
if (linesSrc) {
  const L = new Function(linesSrc + '\nreturn _sbNpLines(arguments[0]);');
  const sheet = el('div', 'sbm-lyrics', [
    el('div', 'wo-lyrics-section-header verse', [txt('[Verse]')]),
    el('div', 'sbm-inst', [el('span', '', [txt('Intro')]), el('button', '', [txt('Playback 0')])]),
    el('div', 'wo-lyrics-chord-line', [txt('C   G')]),
    el('div', 'wo-lyrics-lyric-line', [txt('Amazing grace')]),
    el('div', 'wo-lyrics-empty-line', []),
    el('div', 'wo-lyrics-lyric-line', [el('br')]),
    el('div', 'wo-lyrics-lyric-line', [txt('How sweet'), el('br'), txt('the sound')]),
    el('div', 'wo-lyrics-lyric-line', [txt('That saved'), el('br'), el('br')]),
    txt('\n'),
    el('div', 'wo-lyrics-lyric-line', [txt('a wretch'), el('div', '', [txt('like me')])]),
    el('div', 'wo-lyrics-lyric-line', [txt('I once' + String.fromCharCode(160) + 'was lost')]),
  ]);
  const got = L(sheet);
  const want = ['[Verse]', 'C   G', 'Amazing grace', '', '', 'How sweet', 'the sound', 'That saved', '', 'a wretch', 'like me', 'I once was lost'];
  check('a block is a line, an empty block an empty line (not two: its own break is not one)', JSON.stringify(got.slice(0, 5)) === JSON.stringify(want.slice(0, 5)), JSON.stringify(got));
  check('...a line break inside a block starts the next line, Shift+Enter at a line\'s end an empty one', JSON.stringify(got.slice(5, 9)) === JSON.stringify(want.slice(5, 9)), JSON.stringify(got));
  check('...a block split by Enter is two lines, and a non-breaking space a space', JSON.stringify(got.slice(9)) === JSON.stringify(want.slice(9)), JSON.stringify(got));
  check('...and the instrument strips, their buttons and the markup\'s spacing are not words', got.indexOf('Intro') < 0 && got.join('|').indexOf('Playback') < 0 && got.length === want.length);
} else check('_sbNpLines exists', false);

console.log('\nWhat is stored for what was typed');
const mapSrc = fn('_sbNpMap');
if (mapSrc) {
  const isChord = (l) => /^[\sA-G#bmsu0-9|]*$/.test(l) && /[A-G]/.test(l);
  const M = (shown, stored, typed, steps) => new Function('isChordLineGlobal', 'sbTransposeChordLine', mapSrc + '\nreturn _sbNpMap.apply(null, arguments[2]);')(
    isChord, (t, d) => t + '@' + d, [shown, stored, typed, steps]);
  const shown = ['[Verse]', 'E   A', 'Amazing grace', 'F#  B', 'How sweet'];
  const stored = ['[Verse]', 'D   G', 'Amazing grace', 'E   A', 'How sweet'];
  check('a line left as it was is stored as it was, though shown in another key',
    JSON.stringify(M(shown, stored, shown.slice(), 2)) === JSON.stringify(stored));
  check('a lyric line changed is kept as typed',
    JSON.stringify(M(shown, stored, ['[Verse]', 'E   A', 'Amazing grace!', 'F#  B', 'How sweet'], 2)) === JSON.stringify(['[Verse]', 'D   G', 'Amazing grace!', 'E   A', 'How sweet']));
  check('a chord line changed is put back into the copy\'s own key; the others are untouched',
    JSON.stringify(M(shown, stored, ['[Verse]', 'E   Bm', 'Amazing grace', 'F#  B', 'How sweet'], 2)) === JSON.stringify(['[Verse]', 'E   Bm@-2', 'Amazing grace', 'E   A', 'How sweet']));
  check('a line added is added, in its place',
    JSON.stringify(M(shown, stored, ['[Verse]', 'E   A', 'Amazing grace', 'A new line', 'F#  B', 'How sweet'], 2)) === JSON.stringify(['[Verse]', 'D   G', 'Amazing grace', 'A new line', 'E   A', 'How sweet']));
  check('a line taken out is gone, and only it',
    JSON.stringify(M(shown, stored, ['[Verse]', 'E   A', 'F#  B', 'How sweet'], 2)) === JSON.stringify(['[Verse]', 'D   G', 'E   A', 'How sweet']));
  check('in the song\'s own key, a chord line is kept as typed', JSON.stringify(M(['C'], ['C'], ['Dm'], 0)) === JSON.stringify(['Dm']));
} else check('_sbNpMap exists', false);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(failed ? 1 : 0);
