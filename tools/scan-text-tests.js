'use strict';
// Tests for the scanner's text handling: the parts that run on every scan and
// have no business getting a different answer twice.
//
// WHY THIS EXISTS
// The other two scan tools talk to the network. scan-eval runs sheets through
// production and scan-audit checks them against what is printed on the page --
// both need an API key, both cost Gemini calls, both are slow, and both give
// slightly different answers each run because the model does. None of that is
// true of the code in here. Joining a split syllable, wrapping a long line,
// deciding whether a row is chords or words, working a key out from a chord
// set: all of it is arithmetic on strings, and arithmetic can be pinned down
// exactly.
//
// So this runs offline, in about a second, and belongs with the other repo
// checks rather than with the scanning tools.
//
// HOW IT WORKS
// The functions are lifted out of route.ts and compiled by the project's own
// TypeScript. Nothing is reimplemented here: a test that carries its own copy
// of the thing it tests passes happily while the real code rots. If an anchor
// stops matching, this fails loudly rather than quietly testing nothing.
//
// WHAT IS COVERED
//   1. the pipeline loses no letter and no chord, over 1000 generated verses
//   2. the faults that have actually bitten, kept as named cases
//   3. isChordLine tells chords from lyrics, including the awkward real ones
//   4. a suggested chord is checked against the key it claims
//   5. a key is worked out from a chord set, or honestly refused
//
// USAGE
//   node tools/scan-text-tests.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
// The route to read, so a mutation runner can point this at a broken copy.
// scan-field-contract used to ignore the file it was handed and read its own
// hardcoded path, which made every mutation aimed at it a guaranteed pass --
// see the note in tools/mutation-test.js. Taking the argument is the fix.
const ROUTE = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, 'app/api/parse-song-sheet/route.ts');
const SRC = fs.readFileSync(ROUTE, 'utf8');
// Resolved by name, not by path: a git worktree has no node_modules of its
// own and finds the checkout's by walking up, which an absolute path defeats.
const ts = require('typescript');

// route.ts is stored CRLF; a function ends at the first close-brace in column 0.
const CLOSE = SRC.includes('\r\n') ? '\r\n}' : '\n}';

function grab(start, end) {
  const a = SRC.indexOf(start);
  if (a < 0) throw new Error('anchor missing from route.ts: ' + start + '\n(has the function been renamed? fix the anchor rather than deleting the test)');
  const b = SRC.indexOf(end, a);
  if (b < 0) throw new Error('no end found for: ' + start);
  return SRC.slice(a, b + end.length);
}

const PARTS = [
  grab('const CHORD_ACCIDENTAL', "CHORD_ONE + ')*$');"),
  grab('const NEARLY_A_CHORD', CLOSE),          // carries isChordLine with it
  grab('const PITCH:', '};'),
  grab('const MAJOR_STEPS', '];'),
  grab('const MINOR_STEPS', '];'),
  grab('function chordRoot(', CLOSE),
  grab('function outOfKeyChords(', CLOSE),
  grab('const PITCH_NAMES', '];'),
  grab('function inferKeyFromChords(', CLOSE),
  grab('const STANDALONE_AFTER_DASH', ']);'),
  grab('const KEEP_HYPHEN', ']);'),
  grab('function hyphenRanges(', CLOSE),
  grab('function shiftChordLine(', CLOSE),
  grab('function joinSyllables(', CLOSE),
  grab('function tokensOf(', CLOSE),
  grab('function render(', CLOSE),
  grab('const ENDS_A_LINE', CLOSE),             // carries keepsPrintedLines
  grab('function absorbOrphanChords(', CLOSE),
  grab('function mergeBrokenLines(', CLOSE),
  grab('const MAX_WORDS', ';'),
  grab('function breakAfter(', CLOSE),
  grab('function reflowLines(', CLOSE),
  grab('function tidy(', CLOSE),
];

const js = ts.transpileModule(PARTS.join('\n\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;

const mod = { exports: {} };
new Function('module', 'exports', js +
  '\nmodule.exports = { isChordLine, CHORD_TOKEN, joinSyllables, mergeBrokenLines, reflowLines, tidy, outOfKeyChords, inferKeyFromChords, keepsPrintedLines, absorbOrphanChords };'
)(mod, mod.exports);

const { isChordLine, CHORD_TOKEN, joinSyllables, mergeBrokenLines, reflowLines, tidy,
        outOfKeyChords, inferKeyFromChords, keepsPrintedLines,
        absorbOrphanChords } = mod.exports;

// The two pipelines exactly as the route runs them. Which one a scan takes is
// keepsPrintedLines' decision, and section 6 holds both halves of it.
const run = (t) => tidy(reflowLines(joinSyllables(mergeBrokenLines(joinSyllables(t)))));
const runPrinted = (t) =>
  tidy(joinSyllables(mergeBrokenLines(absorbOrphanChords(joinSyllables(t)), true)));

let failures = 0;
const ok = (name) => console.log('  ok    ' + name);
const bad = (name, detail) => { failures++; console.log('  FAIL  ' + name); if (detail) console.log('        ' + detail); };
const is = (name, got, want) => (got === want ? ok(name) : bad(name, 'wanted ' + JSON.stringify(want) + ', got ' + JSON.stringify(got)));
const has = (name, hay, needle) => (String(hay).includes(needle) ? ok(name) : bad(name, 'wanted ' + JSON.stringify(needle) + ' in ' + JSON.stringify(hay)));

// ── 1. nothing is lost ─────────────────────────────────────────────────────
// Words are the wrong unit: joining a split syllable changes the word count on
// purpose. Letters are not. No letter of a lyric may vanish or swap places, and
// no chord may be dropped, welded to its neighbour or mangled.
console.log('');
console.log('the pipeline loses no letter and no chord');

const WORDS = ['grace', 'lead', 'eth', 'me', 'O', 'blessed', 'thought', 'holy', 'praise',
  'Lord', 'God', 'sing', 'my', 'soul', 'the', 'of', 'and', 'to', 'with', 'joy', 'peace'];
const CHORDS = ['C', 'G', 'Am', 'F', 'D7', 'Em', 'Bm', 'G/B', 'Csus4', 'Fmaj7', 'A', 'Dm', 'E7'];
let seed = 20260822;                                    // fixed, so a failure reproduces
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = (a) => a[Math.floor(rnd() * a.length)];

function makeVerse() {
  const lines = ['[Verse ' + (1 + Math.floor(rnd() * 3)) + ']'];
  for (let i = 0, n = 2 + Math.floor(rnd() * 4); i < n; i++) {
    let lyric = '';
    const cols = [];
    for (let w = 0, wc = 3 + Math.floor(rnd() * 12); w < wc; w++) {
      if (rnd() < 0.18) cols.push(lyric.length);
      lyric += (rnd() < 0.15 ? pick(WORDS) + ' - ' + pick(WORDS) : pick(WORDS));
      if (rnd() < 0.12) lyric += ',';
      lyric += ' ';
    }
    lyric = lyric.replace(/\s+$/, '');
    if (cols.length) {
      let cl = '';
      for (const c of cols) {
        if (c > cl.length) cl += ' '.repeat(c - cl.length);
        else if (cl.length) cl += ' ';                  // two chords must never touch
        cl += pick(CHORDS);
      }
      lines.push(cl);
    }
    lines.push(lyric);
  }
  return lines.join('\n');
}

const lettersOf = (t) => t.split(/\r?\n/)
  .filter((l) => l.trim() && !isChordLine(l) && !/^\[.*\]$/.test(l.trim()))
  .join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
const chordsOf = (t) => (t.split(/\r?\n/).filter(isChordLine).join(' ').match(/\S+/g) || []);

let lost = 0;
const N = 1000;
for (let i = 0; i < N; i++) {
  const src = makeVerse();
  const out = run(src);
  const sameLetters = lettersOf(src) === lettersOf(out);
  const sameChords = chordsOf(src).sort().join('|') === chordsOf(out).sort().join('|');
  if (!sameLetters || !sameChords) {
    lost++;
    if (lost === 1) {
      console.log('        first failing verse (seed ' + 20260822 + ', case ' + i + '):');
      console.log('        IN  ' + JSON.stringify(src));
      console.log('        OUT ' + JSON.stringify(out));
    }
  }
}
if (lost) bad(N - lost + '/' + N + ' verses survived intact');
else ok(N + '/' + N + ' verses kept every letter and every chord');

// ── 2. the faults that actually bit ────────────────────────────────────────
console.log('');
console.log('regressions, each one a bug that shipped once');
has('a punctuation dash is not a syllable join', run('Holy - Holy - Holy'), 'Holy - Holy - Holy');
has('a spaced syllable hyphen joins', run('He lead - eth me'), 'He leadeth me');
has('a tight syllable hyphen joins too', run('He lead-eth me'), 'He leadeth me');
has('a hyphen split across a line ending joins', run('Grace un-\nknown! And love beyond'), 'unknown!');
has('a real compound keeps its hyphen', run('A well-known hymn we sing'), 'well-known');
has('a compound survives a line-break merge', run('A well-\nknown hymn we sing'), 'well-known');
has('two chords are never welded', run('Am F\nlead - eth me now'), 'Am F');
has('a chord above a section header survives', run('G\n[BRIDGE]\nPray'), 'G');
has('a direction on a chord line keeps it a chord line', run('E7 (x2)\nthis is the day'), 'E7 (x2)');
is('a comma still ends a line', run('He leadeth me,\nO blessed thought'), 'He leadeth me,\nO blessed thought');
is('a full stop still ends a line', run('with my soul.\nIt is well'), 'with my soul.\nIt is well');
is('a one-word fragment rejoins even with a comma', run('O,\nthe bliss of this glorious thought'), 'O, the bliss of this glorious thought');
is('a mid-phrase break is closed up', run('and did my\nSovereign die?'), 'and did my Sovereign die?');
is('nothing merges across a section header',
   run('and did my\n\n[Verse 2]\nWas it for crimes'), 'and did my\n\n[Verse 2]\nWas it for crimes');

// ── 3. chords or words ─────────────────────────────────────────────────────
console.log('');
console.log('a chord line is told from a lyric line');
for (const tok of ['Ab', 'Ab/G', '/G', '/F#', 'Db-Ab', 'C-G', 'Bbm', 'G7', 'Csus4', 'F#m7b5', 'A♭'])
  (CHORD_TOKEN.test(tok) ? ok : (n) => bad(n))('accepts ' + tok);
for (const tok of ['A-men', 'well-known', 'Amazing', 'the', 'Sa-vior', '-G', 'G/', 'Hallelujah'])
  (!CHORD_TOKEN.test(tok) ? ok : (n) => bad(n))('rejects ' + tok);

is('a misread chord does not cost the whole line',
   isChordLine('Bbn     Eb Ab (Cm)Db  Ab/Eb   Ab'), true);
is('a handwritten dash and bracket line reads as chords',
   isChordLine('Ab      Db-Ab       Eb      Ab      (Cm)'), true);
is('a split slash bass reads as chords', isChordLine('        (Fm)            Ab   /G  Fm'), true);
is('"A men" is lyrics', isChordLine('A men'), false);
is('"Do Re Mi" is lyrics', isChordLine('Do Re Mi'), false);
is('"Be still my soul" is lyrics', isChordLine('Be still my soul'), false);
is('a lyric opening on a capital A is lyrics', isChordLine('Alas! and did my Savior bleed,'), false);
is('a genuine chord row is chords', isChordLine('C G A B'), true);

// ── 4. a suggested chord must belong to the key it claims ──────────────────
console.log('');
console.log('suggested chords are checked against their key');
const outOf = (text, key) => outOfKeyChords(text, key).sort().join(',');
is('diatonic in G passes', outOf('G        Am   Bm  C\nHe leadeth me O bless', 'G'), '');
is('a V7 at the cadence is fine', outOf('G     D7    G\nend of the verse', 'G'), '');
is('slash chords judged on both halves', outOf('G/B   C/E   D\nover the bass line', 'G'), '');
is('a borrowed Eb is caught', outOf('G     Eb    C\nthis one is wrong', 'G'), 'Eb');
is('a bad bass note is caught', outOf('C     F/Ab  G\nthe bass is out', 'C'), 'F/Ab');
is('minor keys use the minor scale', outOf('Am    Dm    E7   F\nin the minor', 'Am'), '');
is('flat keys work', outOf('Bb    Eb    F7   Gm\nflat key', 'Bb'), '');
is('an unknown key judges nothing', outOf('G     Eb    C\ncannot judge', null), '');
is('lyrics are never mistaken for chords here',
   outOf('[Verse 1]\nA mighty fortress is our God', 'G'), '');

// ── 5. working the key out from the chords ─────────────────────────────────
console.log('');
console.log('a key is deduced, or honestly refused');
is('the Alas chord set reads as A-flat',
   inferKeyFromChords('Ab      Db  Eb      Ab\nAlas and did my Savior bleed\nBbm   Eb  Ab  Cm  Db  Ab/Eb  Ab\nsacred head for sinners such as I'), 'Ab');
is('He Leadeth Me reads as C',
   inferKeyFromChords('C   G7  C   F   C\nHe leadeth me O blessed thought\nC   Am  G7  C\ntis Gods hand that leadeth me'), 'C');
is('a plain three-chord song in G', inferKeyFromChords('G  C  D  G\nsome words here to anchor it'), 'G');
is('two chords is not enough to tell', inferKeyFromChords('C   G\nnot enough information'), null);
is('a chord set fitting no key is refused', inferKeyFromChords('Ab  Db  E  Bbm  Cm\nimpossible set'), null);
is('an ambiguous pair is settled by the closing chord',
   inferKeyFromChords('F  Bb  C  Dm  Gm  F\na line of words beneath them'), 'F');

// -- 6. whose line breaks are these? ---------------------------------------
// From the operator (2026-11-30), scanning a "Salt and Light" chord sheet:
// "I find a few misalignments". Six printed verse lines came back as four of
// nine words with every chord over the wrong syllable, because the sheet
// carries no punctuation at all -- so no line read as finished, all six merged
// into one, and reflowLines cut the weld at the word cap.
//
// SHEET is that verse exactly as the PDF's own text layer prints it, columns
// and all: Consolas at 5.35pt a character, so the chord columns below are the
// page's, not a guess.
console.log('');
console.log('a printed sheet keeps the line breaks somebody chose');

const SHEET = [
  '[Verse]',
  'D                            C2',
  'You make me want to be like You',
  '                      Bm',
  'Your holiness I will pursue',
  'C2                   D',
  'I want the heart of Jesus',
  'D                            C2',
  'Show me the meaning of Your grace',
  '                            Bm',
  'I want to give the world a taste',
  'C2              D',
  'Of the love of Jesus',
].join('\n');

is('a sheet with no staff keeps its printed lines', runPrinted(SHEET), SHEET);
is('...and the old path is what destroyed it',
   runPrinted(SHEET) === run(SHEET), false);

// The specific damage, named, so a regression says which thing came back.
const welded = run(SHEET);
is('the old path welded two lyric lines into one',
   /like You Your holiness/.test(welded), true);
is('the fix leaves "like You" ending its line',
   /like You\n/.test(runPrinted(SHEET)), true);
is('the old path stranded a word on the wrong line',
   /of Jesus Show\n/.test(welded), true);
is('the fix keeps every printed line',
   runPrinted(SHEET).split('\n').length, SHEET.split('\n').length);
is('the fix keeps the chord columns where the page put them',
   runPrinted(SHEET).includes('C2                   D\nI want the heart of Jesus'), true);

// A chorus of three-word lines is the case a word cap cannot rescue: merging
// "Make me salt" into "Make me light" is well inside ten words, so only
// owning the line breaks keeps them apart.
const CHORUS = ['D     A', 'Make me salt', '      Bm', 'Make me light'].join('\n');
is('two short lines each keep their own chord line', runPrinted(CHORUS), CHORUS);
is('...which the old path merged', run(CHORUS) === CHORUS, false);

// The one break on a printed page its author did not choose.
has('a word the page broke in half still closes up',
    runPrinted('Grace un-\nknown! And love beyond'), 'unknown!');
is('a dash used as punctuation is not a broken word',
   runPrinted('Holy -\nHoly - Holy'), 'Holy -\nHoly - Holy');
is('a line with no punctuation is left alone, not merged',
   runPrinted('Your holiness I will pursue\nI want the heart of Jesus'),
   'Your holiness I will pursue\nI want the heart of Jesus');

// A score still gets the old treatment: that is what it is for.
is('a score still has its fragments gathered up',
   run('and did my\nSovereign die?'), 'and did my Sovereign die?');
is('a score fragment is NOT gathered on the printed path',
   runPrinted('and did my\nSovereign die?'), 'and did my\nSovereign die?');

// Which path a scan takes.
is('no staff means the page owns its line breaks', keepsPrintedLines(false), true);
is('a staff with notes means the music does', keepsPrintedLines(true), false);
is('an unanswered notation field keeps the old behaviour',
   keepsPrintedLines(undefined), false);
is('...and so does a null one', keepsPrintedLines(null), false);

// -- 6b. a chord stranded on its own line ----------------------------------
// From the operator (2026-11-30), after the printed-lines fix went live:
// "fix the orphaned chord line too". The sheet prints "Bm  G" over "Make me
// light"; the scan returned Bm above the words and G on a line below them,
// twice in the chorus.
console.log('');
console.log('a chord with no words under it goes back on the line above');

// Exactly what the live scan returned, repeat mark and instrumental included.
const STRANDED = [
  '[Chorus]',
  'D              A',
  'Make me salt',
  '               Bm',
  'Make me light',
  'G',
  '',
  '(Verse)',
  '',
  '[Outro]',
  'D A Bm G D A Bm G',
].join('\n');

has('the stranded chord rejoins the line above it',
    runPrinted(STRANDED), '               Bm G\nMake me light');
is('...and is not left under the words', /^G$/m.test(runPrinted(STRANDED)), false);
is('the repeat mark two lines down is not read as this chord\u2019s lyric',
   runPrinted(STRANDED).includes('(Verse)'), true);
has('the instrumental section is left exactly as it is',
    runPrinted(STRANDED), '[Outro]\nD A Bm G D A Bm G');

is('an orphan whose own column is clear keeps it',
   absorbOrphanChords('Bm\nMake me light\n          G'), 'Bm        G\nMake me light');
is('an orphan whose column would reverse the order is appended instead',
   absorbOrphanChords('               Bm\nMake me light\nG'),
   '               Bm G\nMake me light');
is('an orphan over words with no chord line becomes that chord line',
   absorbOrphanChords('Make me light\n     G'), '     G\nMake me light');
is('a chord line with a lyric under it is not an orphan',
   absorbOrphanChords('D     A\nMake me salt'), 'D     A\nMake me salt');
is('a chord row under a section header is not an orphan',
   absorbOrphanChords('[Outro]\nD A Bm G'), '[Outro]\nD A Bm G');
// A blank line ends the block, so a row standing alone after one is a real
// instrumental, not a chord that fell off the line above.
is('an instrumental row standing alone after a blank line is left alone',
   absorbOrphanChords('Make me light\n\nD A Bm G'), 'Make me light\n\nD A Bm G');
is('two chords never weld when the orphan is appended',
   /BmG/.test(absorbOrphanChords('               Bm\nMake me light\nG')), false);

// -- 7. the wiring, and the prompt that has to agree with it ---------------
// Everything above runs the real functions. Which ONE the route picks is a
// line inside the POST handler that cannot be lifted, so it is read -- and
// read as a STATEMENT, never a word, because the comment right above it names
// both keepsPrintedLines and reflowLines (the trap from gotcha 82).
console.log('');
console.log('the route is wired to the decision, and the prompt agrees');

const PICK = (() => {
  const END = 'mergeBrokenLines(prepared))));';
  const i = SRC.indexOf('const printedLines =');
  const j = SRC.indexOf(END, i);
  if (i < 0 || j < 0) return '';
  return SRC.slice(i, j + END.length);
})();
// An empty slice would make every check below pass or fail for the wrong
// reason, so say so rather than report on nothing.
is('the call site was found at all', PICK.length > 0, true);

is('the route picks its pipeline from the notation field',
   PICK.includes('const printedLines = keepsPrintedLines(result.hasMusicNotation);'), true);
// Not just that the decision was made -- that it is what chooses. A mutation
// replacing this condition with `false` left every other check in this section
// green while the route reflowed every sheet.
const cond = (PICK.split('let joined =')[1] || '').split('?')[0].trim();
is('the pipeline is chosen by that decision, not by a constant', cond, 'printedLines');

const branches = PICK.split('?')[1] || '';
const printedBranch = branches.split(':')[0] || '';
const scoreBranch = branches.split(':')[1] || '';
is('the printed branch does not reflow', /reflowLines/.test(printedBranch), false);
is('the printed branch asks the merge for printed lines only',
   /mergeBrokenLines\(prepared, true\)/.test(printedBranch), true);
is('the orphan pass runs before the paths part, and before the merge',
   /const prepared = absorbOrphanChords\(joinSyllables\(lyricsText\)\);/.test(PICK), true);
is('the score branch still reflows', /reflowLines/.test(scoreBranch), true);

// The model was being told the page is always wrong, with the chord-sheet
// exception buried as the third sub-bullet -- so it re-wrapped a sheet whose
// breaks it had read correctly.
is('the prompt no longer says line breaks never follow the page',
   /LINE BREAKS FOLLOW THE MUSIC, NOT THE PAGE/.test(SRC), false);
is('the no-staff rule comes before the staff rule',
   SRC.indexOf('NO STAFF') < SRC.indexOf('A STAFF WITH NOTES ON IT'), true);
is('the no-staff rule is stated, not implied',
   /one printed line in, one line out/.test(SRC), true);
is('an unpunctuated sheet is named as normal',
   /without punctuation is normal/.test(SRC), true);
// Two things on that sheet the prompt had never named, so both vanished.
is('an instrumental row is asked for', /\[Intro\]/.test(SRC), true);
// A chord printed past the last word of a line, carried down to the head of
// the NEXT chord row. Not fixable after the fact: "G    D    A" over "I am not
// ashamed" is a perfectly ordinary chord line, and telling the extra chord
// from a real one would mean knowing the song. The prompt is the only lever.
is('a chord past the last word is told to stay on its own row',
   /A CHORD PAST THE LAST WORD STAYS ON ITS OWN CHORD ROW:/.test(SRC), true);
is('...with the wrong answer shown as well as the right one',
   /is wrong twice over/.test(SRC), true);
// The first version of this rule ended "Count the chords on each printed row
// and return that many on that row", and the very next live scan came back
// with every chord row collapsed to bare names -- "D C2" for a row the page
// spaces thirty characters apart. Three earlier scans had kept their columns,
// so the sentence did it: it reframed the job as counting. The rule now says
// what it decides and what it must not disturb.
is('the rule says it decides the row and nothing else',
   /This rule decides WHICH ROW a chord belongs on, and nothing else/.test(SRC), true);
is('...and forbids a row of bare chord names',
   /of bare chord names with single spaces/.test(SRC), true);
is('...naming the column as what places a chord',
   /places a chord by the COLUMN it starts in/.test(SRC), true);
is('the counting sentence that caused it is gone',
   /the chords on each printed row and return that many/.test(SRC), false);
is('a repeat mark is asked for as printed', /"\(Chorus\)", "\(Verse\)"/.test(SRC), true);

console.log('');
console.log('================================');
console.log(failures ? failures + ' failure(s)' : 'scan text handling holds');
process.exit(failures ? 1 : 0);
