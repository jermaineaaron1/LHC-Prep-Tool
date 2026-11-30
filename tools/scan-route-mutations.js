'use strict';
// Proves the scan route's text checks can fail.
//
// WHY THIS IS NOT IN tools/mutation-test.js
// That tool mutates Index.html and nothing else -- its own header lists the
// four harnesses that read a file under app/api and says plainly that nothing
// exercises their assertions. scan-text-tests is one of them. Rather than give
// the shared tool a second source file and a second temp path, this runs the
// same idea over the one route it cares about: write a broken copy, run the
// harness against the copy, expect red.
//
// THE FIRST CASE IS THE TOOL TESTING ITSELF
// A harness that ignores the path it is handed and reads its own hardcoded one
// passes every mutation aimed at it. That has happened here before
// (scan-field-contract), so case 0 breaks the copy in a way that MUST be seen;
// if it is not, the run stops and says the harness is not reading the file,
// because every result after it would be worthless.
//
// A mutation that changes nothing is a failure too, not a skip: an anchor that
// has moved proves nothing, and passing quietly is the false comfort this
// exists to catch.
//
// USAGE
//   node tools/scan-route-mutations.js
//
// Exit code 0 = every mutation was caught, 1 = at least one went unnoticed.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ROUTE = path.join(ROOT, 'app/api/parse-song-sheet/route.ts');
const SRC = fs.readFileSync(ROUTE, 'utf8');
const TMP = path.join(os.tmpdir(), 'lhc-scan-route-' + process.pid + '.ts');

// Each anchor must match the RAW file, CRLF and comment alignment included.
// A near-miss mutates nothing and reports the harness as asleep, so every one
// of these was counted in the source before it was written down (gotcha 124).
const KEEPS_HEAD = 'function keepsPrintedLines(hasMusicNotation: unknown): boolean {\r\n' +
                   '  return hasMusicNotation === false;';
const MAY_MERGE = '      const mayMerge = printedOnly ? SPLIT_AT_LINE_END.test(left) : !finished;';
const SPLIT_RE = 'const SPLIT_AT_LINE_END = /[^\\s-]-$/;';
const PRINTED_BRANCH = '      ? tidy(joinSyllables(mergeBrokenLines(joinSyllables(lyricsText), true)))';
const PICK = '    let joined = printedLines';
const ONE_LINE_RULE = "      '    one printed line in, one line out. Never join two printed lines and',";

// [what is being broken, the edit]
const CASES = [
  // Case 0 is load-bearing: see the header. If this is missed, nothing below
  // means anything, because the harness is reading the real file.
  ['the decision is hardcoded off, so nothing keeps its printed lines',
    s => s.replace(KEEPS_HEAD, 'function keepsPrintedLines(hasMusicNotation: unknown): boolean {\r\n  return false;')],
  ['the decision is hardcoded on, so a score is treated as a printed sheet',
    s => s.replace(KEEPS_HEAD, 'function keepsPrintedLines(hasMusicNotation: unknown): boolean {\r\n  return true;')],
  ['a truthy notation field counts, so an unanswered one changes the path',
    s => s.replace(KEEPS_HEAD, 'function keepsPrintedLines(hasMusicNotation: unknown): boolean {\r\n  return !hasMusicNotation;')],
  // The merge condition itself: this is what welded six lines into one.
  ['the merge ignores whose line breaks they are',
    s => s.replace(MAY_MERGE, '      const mayMerge = !finished;')],
  ['the merge closes up every printed break, not just a broken word',
    s => s.replace(MAY_MERGE, '      const mayMerge = printedOnly ? true : !finished;')],
  ['a printed sheet never closes up a word the page broke in half',
    s => s.replace(MAY_MERGE, '      const mayMerge = printedOnly ? false : !finished;')],
  // Telling a syllable hyphen from a dash used as punctuation.
  ['any trailing dash reads as a word broken in half',
    s => s.replace(SPLIT_RE, 'const SPLIT_AT_LINE_END = /-$/;')],
  // The wiring, which the lifted functions cannot reach.
  ['the printed branch reflows anyway',
    s => s.replace(PRINTED_BRANCH,
      '      ? tidy(reflowLines(joinSyllables(mergeBrokenLines(joinSyllables(lyricsText), true))))')],
  ['the printed branch does not ask for printed lines',
    s => s.replace(PRINTED_BRANCH, '      ? tidy(joinSyllables(mergeBrokenLines(joinSyllables(lyricsText))))')],
  ['the route ignores the decision it just made',
    s => s.replace(PICK, '    let joined = false')],
  // The prompt half: the model has to be told the same thing as the code.
  ['the model is no longer told one printed line in, one line out',
    s => s.replace(ONE_LINE_RULE, "      '    the line breaks are yours to choose.',")],
];

let missed = 0;
let stale = 0;

console.log('');
console.log('mutating app/api/parse-song-sheet/route.ts; each case must be caught');
console.log('');

for (let i = 0; i < CASES.length; i++) {
  const [what, edit] = CASES[i];
  const mutant = edit(SRC);

  if (mutant === SRC) {
    stale++;
    console.log('  STALE ' + what);
    console.log('        the anchor did not match, so nothing was mutated');
    continue;
  }

  fs.writeFileSync(TMP, mutant);
  let caught;
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'scan-text-tests.js'), TMP],
      { stdio: 'pipe' });
    caught = false;
  } catch (e) {
    caught = true;
  }

  if (caught) {
    console.log('  ok    ' + what);
  } else {
    missed++;
    console.log('  MISSED ' + what);
    if (i === 0) {
      console.log('');
      console.log('        Case 0 went unnoticed, which means scan-text-tests is NOT');
      console.log('        reading the file it is handed. Every result below would be');
      console.log('        a false pass, so the run stops here.');
      try { fs.unlinkSync(TMP); } catch (e) {}
      process.exit(1);
    }
  }
}

try { fs.unlinkSync(TMP); } catch (e) {}

console.log('');
console.log('================================');
if (missed || stale) {
  console.log(CASES.length + ' cases: ' + missed + ' missed, ' + stale + ' stale');
  process.exit(1);
}
console.log(CASES.length + ' cases, all caught');
process.exit(0);
