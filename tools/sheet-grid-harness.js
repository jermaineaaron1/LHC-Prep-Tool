'use strict';
// Reading a chord sheet straight out of the file, instead of asking a model.
//
// WHY THIS EXISTS
// Four pull requests in one day each fixed one way the scan mangled the
// operator's "Salt and Light" chord sheet. Two were arithmetic in the route
// and cannot regress. Two were PROMPT rules -- and one of those fixed the
// chord it was aimed at while collapsing every chord column in the song,
// which no offline check could see, because a check can hold a rule's
// presence and never its effect.
//
// A PDF with a real text layer, or a Word document, does not need a model for
// the words and chords at all: the characters and the COLUMN each chord sits
// in are written down in the file. Arithmetic over that is exact and the same
// every time. The model still reads the title, artist, key and themes, which
// is what it is good at.
//
// WHAT MAKES THIS TESTABLE
// tools/fixtures/salt-and-light.pdfjs.json is a REAL pdf.js capture of the
// operator's own PDF, taken from the live app. Not a model of pdf.js output:
// pdf.js hands back runs rather than words, draws one space 17.59pt wide
// against a 5.344pt character advance, splits "You" into "Y" + "ou", wobbles
// the baseline 0.92pt inside one line, and emits items out of y order. Every
// one of those broke a first draft written against pdfplumber's tidier output.
//
// The expected grid below was measured INDEPENDENTLY, with pdfplumber over the
// same PDF, before any of this was written -- so the fixture and the
// expectation come from two different readers that happen to agree.
//
// USAGE
//   node tools/sheet-grid-harness.js                 # ../Index.html
//   node tools/sheet-grid-harness.js path/to/file.html
//   node tools/sheet-grid-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');

// Slice the real functions out, never a copy of them: a test carrying its own
// copy passes happily while the shipped code rots.
// Index.html is CRLF; an end marker written with a bare \n silently matches
// nothing, which is the trap the project's own note about sed and CRLF warns
// of -- it fails far from the edit and looks like a missing function.
const NL = SRC.includes('\r\n') ? '\r\n' : '\n';
const CLOSE = NL + '}';
const endOf = (name) => NL + 'window.' + name + ' = ' + name + ';';

function grab(start, endMark) {
  const i = SRC.indexOf(start);
  if (i < 0) throw new Error('anchor missing: ' + start);
  const j = SRC.indexOf(endMark, i);
  if (j < 0) throw new Error('end missing for: ' + start);
  return SRC.slice(i, j + endMark.length);
}

const PARTS = [
  grab('var CHORD_TOKEN_RE =', ';'),
  grab('var _LHC_SECTION_NAMES = {', '};'),
  grab('function lhcSectionTag(', endOf('lhcSectionTag')),
  grab('function lhcNormaliseSectionTags(', endOf('lhcNormaliseSectionTags')),
  grab('function lhcSheetGrid(', endOf('lhcSheetGrid')),
  grab('function lhcSheetFromDocx(', endOf('lhcSheetFromDocx')),
  grab('function lhcSheetUsable(', endOf('lhcSheetUsable')),
  grab('function lhcSheetTidy(', endOf('lhcSheetTidy')),
  grab('function lhcChordAscii(', endOf('lhcChordAscii')),
  grab("var _asmSourceKind = 'photo';", CLOSE),   // carries _asmSourceSaid
  grab('function isChordToken(', CLOSE),
  grab('function isChordLineGlobal(', CLOSE),
];

const api = new Function('window', PARTS.join('\n\n') +
  '\n;return { lhcSheetGrid, lhcSheetFromDocx, lhcSheetUsable, lhcSheetTidy,' +
  ' lhcSectionTag, isChordLineGlobal, _asmSourceSaid };')({});
const { lhcSheetGrid, lhcSheetFromDocx, lhcSheetUsable, lhcSheetTidy, isChordLineGlobal } = api;
// _asmSourceSaid reads a module-level var, so it is called through a wrapper
// that sets it -- the same way the page does before the form opens.
// `window` is a parameter because the sliced block ends in window.* exports.
const saidFor = (kind) => new Function('window', 'k', PARTS.join('\n\n') +
  '\n;_asmSourceKind = k; return _asmSourceSaid();')({}, kind);

let failures = 0;
const ok = (n) => console.log('  ok    ' + n);
const bad = (n, d) => { failures++; console.log('  FAIL  ' + n); if (d) console.log('        ' + d); };
const is = (n, got, want) => (got === want ? ok(n)
  : bad(n, 'wanted ' + JSON.stringify(want) + ', got ' + JSON.stringify(got)));
const has = (n, hay, needle) => (String(hay).includes(needle) ? ok(n)
  : bad(n, 'wanted ' + JSON.stringify(needle) + ' in ' + JSON.stringify(String(hay).slice(0, 400))));

// ── 1. the real capture, against an independently measured grid ────────────
console.log('');
console.log('a real pdf.js capture becomes the page’s own character grid');

const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'salt-and-light.pdfjs.json'), 'utf8'));
const grid = lhcSheetGrid(FX.items);

is('the character advance is the page’s own', grid.charWidth, 5.34);
is('a space 17.59pt wide did not vote on it', grid.charWidth < 8, true);

// Measured with pdfplumber, before any of this existed: Consolas at 5.35pt a
// character, D at column 0, C2 at column 29 (one more here, because the title
// sits 1 character left of the body and lhcSheetTidy strips that indent).
const g = grid.lines;
has('the verse keeps its six printed lines, 1 of 6', g.join('\n'), ' You make me want to be like You\n');
has('2 of 6', g.join('\n'), ' Your holiness I will pursue\n');
has('3 of 6', g.join('\n'), ' I  want the heart of Jesus\n');
has('4 of 6', g.join('\n'), ' Show me the meaning of Your grace\n');
has('5 of 6', g.join('\n'), ' I want to give the world a taste\n');
has('6 of 6', g.join('\n'), ' Of the love of Jesus\n');

has('a chord row keeps the column the page gives it',
    g.join('\n'), ' D                            C2\n You make me want to be like You');
has('...and so does the one the model kept getting wrong',
    g.join('\n'), '             A            Bm  G\n Reveal Your glory in my life');
has('a word the PDF split in two is joined with nothing between',
    g.join('\n'), 'Of the love of Jesus');
is('"You" is never returned as "Y ou"', /Y ou/.test(g.join('\n')), false);

has('the instrumental rows survive', g.join('\n'), 'Intro: D A Bm G D A Bm G');
has('the repeat marks survive', g.join('\n'), '(Verse)');
is('a blank line marks each section break', g.filter(l => l === '').length >= 5, true);
is('the items being out of y order did not scramble the page',
   g.indexOf(' Verse:') < g.indexOf(' Chorus:') && g.indexOf(' Chorus:') < g.indexOf(' Bridge:'), true);

// ── 2. is the read trustworthy? ────────────────────────────────────────────
console.log('');
console.log('a read is offered only when it can be trusted');

is('the real sheet is usable', lhcSheetUsable(grid, isChordLineGlobal).ok, true);
is('an empty document is not', lhcSheetUsable({ lines: [] }, isChordLineGlobal).ok, false);
is('...and says why', lhcSheetUsable({ lines: [] }, isChordLineGlobal).why,
   'there is almost no text in the file');
is('a page of words with no chords is not offered',
   lhcSheetUsable({ lines: ['Amazing grace how sweet the sound', 'That saved a wretch like me',
                            'I once was lost but now am found', 'Was blind but now I see'] },
                  isChordLineGlobal).why, 'no chord rows could be found');
is('a page of chords with no words is not offered',
   lhcSheetUsable({ lines: ['D A Bm G', 'C G Am F', 'D A Bm G', 'C G Am F'] },
                  isChordLineGlobal).why, 'no words could be found, only chords');
// Two columns: the model reads the left column down and then the right, where
// a straight grid read interleaves them.
is('a two-column page is left to the model',
   lhcSheetUsable({ lines: [
     'D            A              D            A',
     'Amazing grace how sweet     Through many dangers',
     'G            D              G            D',
     'That saved a wretch like    Twas grace that brought',
     'A            D              A            D',
     'I once was lost but now     And grace will lead me'] }, isChordLineGlobal).why,
   'the page looks like two columns');

// ── 3. presentation ────────────────────────────────────────────────────────
console.log('');
console.log('what lands in the editor');

const tidy = lhcSheetTidy(grid.lines, { title: 'Salt and Light', artist: 'Jami Smith', capo: 'Capo2' });

is('the title is not left in the lyrics', /^Salt and Light$/m.test(tidy), false);
is('nor the artist', /^Jami Smith$/m.test(tidy), false);
is('nor the capo, which has its own field', /Capo2/.test(tidy), false);
// ...and still not when the model failed to read the capo, which is the only
// case the "looks like a capo" rule is there for. Asserting it with the capo
// in `meta` proves nothing: the name match drops it first.
is('the capo goes even when the model did not report one',
   /Capo2/.test(lhcSheetTidy(grid.lines, { title: 'Salt and Light', artist: 'Jami Smith' })), false);
is('the page’s left margin is stripped', /^ You make me want/m.test(tidy), false);
has('...so the chord column is measured from the words',
    tidy, 'D                            C2\nYou make me want to be like You');
has('"Verse:" becomes a section tag', tidy, '[Verse]');
has('...and "Chorus:" too', tidy, '[Chorus]');
has('...and "Bridge:"', tidy, '[Bridge]');
has('an instrumental label is split from its chord row', tidy, '[Intro]\nD A Bm G D A Bm G');
has('...at the end as well', tidy, '[Outro]\nD A Bm G D A Bm G');
has('a repeat mark is left exactly as the page prints it', tidy, '(Verse)');
is('no line keeps a trailing space', /[ \t]+\n/.test(tidy), false);
is('never two blank lines together', /\n\n\n/.test(tidy), false);
is('and none at the top', /^\n/.test(tidy), false);
has('a section tag always has a blank line before it', tidy, 'Of the love of Jesus\n\n[Chorus]');
is('the lyrics still start with the first sung line',
   tidy.split('\n')[0], '[Intro]');

// ── 4. Word ────────────────────────────────────────────────────────────────
console.log('');
console.log('a Word document reads the same way');

const docx = lhcSheetFromDocx([
  { text: 'Salt and Light' }, { text: 'Jami Smith' }, { text: '' },
  { text: 'Verse:' },
  { text: 'D                            C2' },
  { text: 'You make me want to be like You' },
  { text: 'line one\nline two' },
]);
is('a paragraph holding a line break becomes two lines', docx.lines.length, 8);
has('the spacing Word stored is kept', docx.lines.join('\n'),
    'D                            C2');
const dtidy = lhcSheetTidy(docx.lines, { title: 'Salt and Light', artist: 'Jami Smith' });
has('and it tidies by the same rules', dtidy, '[Verse]\nD                            C2');

// ── 5. the awkward ones ────────────────────────────────────────────────────
console.log('');
console.log('the awkward ones');

is('nothing in, nothing out', lhcSheetGrid([]).lines.length, 0);
is('items with no text are skipped, not counted as lines',
   lhcSheetGrid([['', 10, 100, 0, 1], ['', 10, 90, 0, 1]]).lines.length, 0);
is('a page whose every item is whitespace yields no grid',
   lhcSheetGrid([[' ', 10, 100, 8], ['  ', 10, 90, 16]]).charWidth, 0);
// "Chorus: Holy holy holy" is somebody singing, not a section plus chords.
const sung = lhcSheetTidy(['Chorus: Holy holy holy', 'Lord God Almighty'], {});
has('a colon line whose tail is words stays a lyric', sung, 'Chorus: Holy holy holy');
is('...and is not turned into a section', /\[Chorus\]/.test(sung), false);
// A title repeated inside the song is a lyric, not furniture.
const rep = lhcSheetTidy(
  ['Salt and Light', '', '[Verse]', 'Make me salt', '', '[Chorus]', 'Salt and Light'],
  { title: 'Salt and Light' });
is('the title is dropped at the top', rep.indexOf('Salt and Light'), rep.lastIndexOf('Salt and Light'));
has('...but kept where it is sung', rep, '[Chorus]\nSalt and Light');

// ── 6. the banner names what it was actually given ────────────────────────
// "Scanned from your photo" was written when a photograph was the only thing
// the scan took. On a PDF it now sits beside "straight out of the file" and
// reads as plainly wrong.
console.log('');
console.log('the banner says what was scanned');

is('a PDF is called a PDF', saidFor('pdf'), 'Scanned from your PDF.');
is('a Word document is called one', saidFor('docx'), 'Read from your Word document.');
is('a photograph is still a photograph', saidFor('photo'), 'Scanned from your photo.');
is('a mixed set claims neither', saidFor('mixed'), 'Scanned from the pages you gave.');
is('an unknown kind falls back to the old wording', saidFor('wat'), 'Scanned from your photo.');

console.log('');
console.log('================================');
if (EXPECT_BROKEN) {
  console.log(failures ? 'expected broken: ' + failures + ' failure(s)' : 'EXPECTED BROKEN BUT PASSED');
  process.exit(failures ? 0 : 1);
}
console.log(failures ? failures + ' failure(s)' : 'the sheet reader holds');
process.exit(failures ? 1 : 0);
