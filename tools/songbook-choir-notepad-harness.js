'use strict';
// Harness for the part labels people type over a choir line (gotcha 67).
//
// WHY THIS EXISTS
// From the operator (2026-11-06): recognise the part labels people type
// ("Vocals 1, 2, 3, Men, Women, Melody, etc."). It was written for Book
// Mode's choir notepad, which went with Book Mode on 2026-12-27; the choir
// pad and the parts editor read their labels by the same rule:
//   - a label is read whichever way it is typed: [Melody], W:, Women:,
//     Melody:, Vocals 2:, a name only this song uses -- and words that only
//     look like a label ("Lord: have mercy") stay words;
//   - the parser files each line under its part, one spelling a lane;
//   - a line everyone sings that opens like a label is written [All].
//
// USAGE
//   node tools/songbook-choir-notepad-harness.js                 # ../Index.html
//   node tools/songbook-choir-notepad-harness.js path/to/file.html
//   node tools/songbook-choir-notepad-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the change
// (`git show 86f18cf:Index.html > x`).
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
const top = name => { const m = SRC.match(new RegExp('\\nfunction ' + name + '\\([^)]*\\) \\{[^]*?\\n\\}')); return m ? m[0] : ''; };

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (detail ? '\n       ' + String(detail).slice(0, 600) : '')); }
}
const J = JSON.stringify;

// ---------------------------------------------------------------------------
// The sliced source: the voice-lines module and the pads' [All] rule.
// ---------------------------------------------------------------------------
const vStart = SRC.indexOf('\nwindow.lhcVoiceLines = {');
const vEnd = vStart < 0 ? -1 : SRC.indexOf('\n};', vStart);
let V = null;
try { V = new Function('var window = {};\n' + SRC.slice(vStart, vEnd + 3) + '\nreturn window.lhcVoiceLines;')(); } catch (e) { V = null; }

if (!V || typeof V.labelOf !== 'function') {
  if (EXPECT_BROKEN) { console.log('--expect-broken: no typed part labels, as expected.'); process.exit(0); }
  console.log('FAIL the voice-lines module has no labelOf');
  process.exit(1);
}
if (EXPECT_BROKEN) { console.log('\nBUT --expect-broken was given and typed part labels are read.'); process.exit(1); }

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const PAD = ['_sbmAllPrefix'];
const missing = PAD.filter(n => !fn(n));
check('every function this needs is in the source', !missing.length, missing.join(', '));
const P = new Function('window', 'escapeHtml', PAD.map(fn).join('\n') +
  '\nreturn { allPrefix: _sbmAllPrefix };')({ lhcVoiceLines: V }, esc);

// ---------------------------------------------------------------------------
console.log('\nA part label, typed any way a person types it');
const L = (t, parts) => { const r = V.labelOf(t, parts); return r ? r.part : null; };
check('Melody: is the Melody', L('Melody: It came upon') === 'Melody' && V.labelOf('Melody: x').len === 8);
check('Vocals 1:, Vocals 2:, Vocals 3: are three parts', J(['Vocals 1: a', 'Vocals 2: a', 'Vocals 3: a'].map(t => L(t))) === J(['Vocals 1', 'Vocals 2', 'Vocals 3']));
check('...typed in lower case, given capitals', L('vocals 2: a') === 'Vocals 2' && L('lead vocals: a') === 'Lead Vocals');
check('Women: and Men: are the two lanes, as W: and M: are', J(['Women: a', 'Men : a', 'W: a', 'M:a', 'women: a'].map(t => L(t))) === J(['women', 'men', 'women', 'men', 'women']));
check('All:, Everyone:, Unison: and B: are everybody', J(['All: a', 'Everyone: a', 'Unison: a', 'B: a', 'Both: a'].map(t => L(t))) === J(['both', 'both', 'both', 'both', 'both']));
check('the names a choir calls its parts', J(['Soprano: a', 'Alto 2: a', 'Tenors: a', 'Descant: a', 'Lead: a', 'Solo: a', '1st Part: a', 'Harmony: a', 'Women 2: a', 'Choir: a'].map(t => L(t))) ===
  J(['Soprano', 'Alto 2', 'Tenors', 'Descant', 'Lead', 'Solo', '1st Part', 'Harmony', 'Women 2', 'Choir']));
check('[Kids Choir] in brackets is that part, as it always was', L('[Kids Choir] a') === 'Kids Choir' && L('[All] a') === 'both' && L('[Women]: a') === 'women');
check('a name only this song uses is read with a colon when the song has it', L('Kids Choir: a') === null && L('Kids Choir: a', ['Kids Choir']) === 'Kids Choir');
check('...spelt as the song spells it', L('kids choir: a', ['Kids Choir']) === 'Kids Choir' && L('VOCALS 2: a', ['Vocals 2']) === 'Vocals 2');
check('words that only look like a label stay words', J(['Lord: have mercy', '10:30 at the door', 'Glory to God', 'Verse 1: x', 'Said he: go'].map(t => L(t))) === J([null, null, null, null, null]));

console.log('\nThe parser reads them');
const rows1 = V.parseVoiceText('[Verse]\nMelody: It came upon\nVocals 2: the midnight clear\n\nMen: That glorious song');
check('each line its part, the lines that touch one moment', J(rows1.map(r => [r.part, r.text, r.sortOrder, r.section])) ===
  J([['Melody', 'It came upon', 0, 'Verse'], ['Vocals 2', 'the midnight clear', 0, 'Verse'], ['men', 'That glorious song', 1, 'Verse']]));
check('"vocals 1:" after "Vocals 1:" is the same lane, not a new one', J(V.lanes(V.parseVoiceText('Vocals 1: a\n\nvocals 1: b'))) === J(['Vocals 1']));
check('the forms the editors write read as they always did', J(V.parseVoiceText('W: a\nM: ~b\n\n[Descant] c\n\n4  M: d').map(r => [r.part, r.text, !!r.sustained])) ===
  J([['women', 'a', false], ['men', 'b', true], ['Descant', 'c', false], ['men', 'd', false]]));
const lead = [{ part: 'both', text: 'Lead: me on', section: '', sortOrder: 0, sustained: false }];
check('a line everyone sings that opens like a label is written [All] and read back as everyone\'s',
  /^\[All\] Lead: me on$/.test(V.toVoiceText(lead)) && J(V.parseVoiceText(V.toVoiceText(lead)).map(r => [r.part, r.text])) === J([['both', 'Lead: me on']]) &&
  P.allPrefix('Melody: la') === '[All] ' && P.allPrefix('3 kings came') === '[All] ' && P.allPrefix('Glory') === '');

// Overview Edit is the choir pad now (gotcha 91), with a reader of its own.
check('Overview Edit reads the song\'s own part names too', /return _sbmPadSaveSong\(base, sid, t, colours, openSig, \{ parts: parts,/.test(SRC) && /var isChord = _sbmIsChord\(\), parts = V\.lanes\(rows\)/.test(SRC));
check('...and its save hands them to the parser', /var split = o\.read \? o\.read\(fullText, _sbmIsChord\(\), o\.parts\) : _sbmPadSplit\(fullText, _sbmIsChord\(\), o\.parts\);\n    var parsed = V\.parseVoiceText\(split\.text, \{ parts: split\.known \|\| o\.parts \}\);/.test(fn('_sbmPadSaveSong')));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
