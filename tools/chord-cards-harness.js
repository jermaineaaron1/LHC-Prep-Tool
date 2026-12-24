'use strict';
// Regression harness: chord cards -- how a chord is played, heard and
// recorded (gotcha 174).
//
// WHY THIS EXISTS
// The operator (2026-12-15), on a chord sheet marked up with F-A-C-F drawn
// beside the F at "say," and G-D-Bb beside a Gm: "capture the exact chord
// arrangements, voicings, and styles. I even want to hear how the chord
// sounds like ... add more chords and then fill in the notes per chord and
// also record themselves playing that chord and also the sequence of the
// chords for better context." Asked, they chose a card for ONE spot on the
// sheet (with "every F in this song"), entry on a keyboard AND a guitar,
// cards shared by every service and moving with the key sung, and both a
// line's chords played in order and sequences of their own.
//
// So this checks, by running the shipped code:
//   1. the engine (window.lhcChords): chord names read into notes, the
//      plain voicing (F is F2 A3 C4 F4), guitar shapes, the same chord
//      however it is spelt, shapes and notes moved with the key;
//   2. where a chord is: a spot's key holds when lines are added elsewhere
//      or the key changes, and moves on when its own words change; the
//      rows are read as the song view reads them (formatLyricsWithHighlights);
//   3. which card a chord takes: its own spot's, else the newest "every";
//   4. the stored book: what is kept, and a write that leaves another
//      device's cards where they are;
//   5. the sound: notes that are finite, as loud as each other, die away,
//      and sound the same every time;
//   6. the songbook: one tap opens the card a moment later, a second tap
//      (the double-tap that edits) and a hold do not; the draft kept as the
//      key it was written in; the save read back; a take named by its card;
//      in the card, a chord over its words, its line and its section,
//      one tap hears a chord there and a double tap writes it;
//   7. the wiring: the tap bound, the sheet's chords marked after a render,
//      closing forgets it, More offers it, another device's cards taken in
//      quietly (never the banner), the styles.
//
// USAGE
//   node tools/chord-cards-harness.js
//   node tools/chord-cards-harness.js path/to/file.html
//   node tools/chord-cards-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: pointed at source from before
// chord cards it asserts they are ABSENT.
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
function tryRun(fn) { try { return fn(); } catch (e) { return false; } }

function sliceFrom(startRe) {
  const i = LINES.findIndex(l => startRe.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fnSrc = (name, indent) => sliceFrom(new RegExp('^' + (indent == null ? '  ' : indent) + 'function ' + name + '\\s*\\('));
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

// ---------------------------------------------------------------- the engine
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '',
  fnSrc('isChordToken', '') || '',
  fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const ENGINE = (() => {
  const i = SRC.indexOf('window.lhcChords = (function() {');
  if (i < 0) return null;
  const j = SRC.indexOf('\n})();', i);
  return j < 0 ? null : SRC.slice(i, j + 6);
})();
const G = { window: {}, Math, Float32Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt };
vm.createContext(G);
vm.runInContext(PRE, G);
if (ENGINE) { try { vm.runInContext(ENGINE, G); } catch (e) { console.log('  the engine did not run: ' + e.message); } }
const C = G.window.lhcChords || null;
const has = !!C;
const L = (fn) => (has ? tryRun(fn) : false);

if (EXPECT_BROKEN) {
  section('negative control: chord cards are absent');
  check('ABSENT: window.lhcChords', has, false);
  check('ABSENT: the songbook\'s chord card sheet', /function sbmChordBook\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

section('1. the engine: names, notes, shapes');
const iv = (n) => L(() => { const t = C.tones(n); return t ? t.iv.join(',') : null; });
check('F is 0 4 7', iv('F'), '0,4,7');
check('Gm, G- and Gmin are minor', [iv('Gm'), iv('G-'), iv('Gmin')], ['0,3,7', '0,3,7', '0,3,7']);
check('Cmaj7, CM7 and CΔ are a major seventh', [iv('Cmaj7'), iv('CM7'), iv('CΔ')], ['0,4,7,11', '0,4,7,11', '0,4,7,11']);
check('Cmaj alone is a major triad, not a seventh', iv('Cmaj'), '0,4,7');
check('mM7 is minor with a major seventh', iv('CmM7'), '0,3,7,11');
check('m7b5 and ø are half-diminished', [iv('Dm7b5'), iv('Dø')], ['0,3,6,10', '0,3,6,10']);
check('dim7 and o7', [iv('Cdim7'), iv('Co7')], ['0,3,6,9', '0,3,6,9']);
check('sus, sus2, sus4, 7sus4', [iv('Asus'), iv('Asus2'), iv('Asus4'), iv('A7sus4')], ['0,5,7', '0,2,7', '0,5,7', '0,5,7,10']);
check('add9, (add9) and 2 keep the third; 4 is sus4', [iv('Cadd9'), iv('C(add9)'), iv('C2'), iv('E4')], ['0,2,4,7', '0,2,4,7', '0,2,4,7', '0,5,7']);
check('6/9 is not a slash chord', iv('C6/9'), '0,2,4,7,9');
check('9, 11 and 13 carry their seventh', [iv('C9'), iv('Cmaj9'), iv('Cm9')], ['0,2,4,7,10', '0,2,4,7,11', '0,2,3,7,10']);
check('alterations: 7b9, 7#9, b5, #5, 5', [iv('C7b9'), iv('E7#9'), iv('C7b5'), iv('C7#5'), iv('C5')], ['0,1,4,7,10', '0,3,4,7,10', '0,4,6,10', '0,4,8,10', '0,7']);
check('the music signs are read as # and b', L(() => C.tones('F♯m').rootPc), 6);
check('a name it cannot read is null, not a guess', [iv('Xyz'), iv('Cfoo'), L(() => C.tones('C/X'))], [null, null, null]);

const nm = (a) => (a || []).map(n => C.noteName(n, false)).join(' ');
check('the plain F is the one drawn on the sheet: F2 A3 C4 F4', L(() => C.voicing('F')), [41, 57, 60, 65]);
check('a slash chord has its bass at the bottom: D/F# from F#2', L(() => nm(C.voicing('D/F#'))), 'F#2 A3 D4 F#4');
check('a big chord leaves out the fifth and the eleventh: G13', L(() => nm(C.voicing('G13'))), 'G2 G3 A3 B3 E4 F4');
check('a chord it cannot read has no plain sound', L(() => C.voicing('Xyz')), []);
check('note names in flats where the chord reads in flats', L(() => [C.flatsFor('Gm'), C.flatsFor('Bb'), C.flatsFor('F'), C.flatsFor('E'), C.flatsFor('F#m')]), [true, true, true, false, false]);
check('a note named with its octave', L(() => [C.noteName(60, false), C.noteName(58, true), C.noteName(58, false)]), ['C4', 'Bb3', 'A#3']);
check('the same chord however it is spelt', L(() => [C.same('A#', 'Bb'), C.same('Gm', 'G-'), C.same('Cmaj7', 'CM7'), C.same('(F)', 'F')]), [true, true, true, true]);
check('...but not another chord, or another bass', L(() => [C.same('F', 'F/A'), C.same('F', 'Fm'), C.same('F', 'G')]), [false, false, false]);

check('guitar: the open shapes worship guitarists play', L(() => [C.guitarShape('G'), C.guitarShape('Am7'), C.guitarShape('Dsus2')]),
  [[3, 2, 0, 0, 0, 3], [-1, 0, 2, 0, 1, 0], [-1, -1, 0, 2, 3, 0]]);
check('guitar: open slash shapes (D/F#, C/E, G/B)', L(() => [C.guitarShape('D/F#'), C.guitarShape('C/E'), C.guitarShape('G/B')]),
  [[2, -1, 0, 2, 3, 2], [0, 3, 2, 0, 1, 0], [-1, 2, 0, 0, 0, 3]]);
check('guitar: a barre otherwise, the lower of the E and A shapes (Gm at 3, Bbsus4 at 1)', L(() => [C.guitarShape('Gm'), C.guitarShape('Bbsus4')]),
  [[3, 5, 5, 3, 3, 3], [-1, 1, 3, 3, 4, 1]]);
check('guitar: every shape it gives sounds the chord it names', L(() => ['C', 'D', 'E', 'G', 'A', 'Am', 'Em', 'Dm', 'F', 'Gm', 'Bb', 'Eb', 'F#m', 'C#m', 'Bm', 'Ab', 'E7', 'Cmaj7', 'Fmaj7', 'Asus4', 'Csus2', 'Dm7b5', 'D/F#', 'Am/G', 'A/C#'].every(n => {
  const t = C.tones(n), notes = C.fretNotes(C.guitarShape(n)), pcs = Array.from(new Set(notes.map(m => m % 12))).sort((a, b) => a - b);
  const want = Array.from(new Set(t.pcs)).sort((a, b) => a - b), bass = t.bassPc != null ? t.bassPc : t.rootPc;
  return pcs.every(p => want.indexOf(p) > -1 || p === bass) && notes[0] % 12 === bass;
})));
check('guitar: no shape for a slash chord it has no open shape for', L(() => C.guitarShape('E/G#')), null);
check('the notes of a shape, low to high', L(() => nm(C.fretNotes([1, 3, 3, 2, 1, 1]))), 'F2 C3 F3 A3 C4 F4');
check('a shape moved up the neck with the key', L(() => C.shiftFrets([1, 3, 3, 2, 1, 1], 2)), [3, 5, 5, 4, 3, 3]);
check('...below the nut it goes up an octave, the muted strings muted', L(() => C.shiftFrets([0, 2, 2, 1, 0, -1], -1)), [11, 13, 13, 12, 11, -1]);
check('...and back again exactly', L(() => C.shiftFrets(C.shiftFrets([0, 2, 2, 1, 0, 0], 1), -1)), [0, 2, 2, 1, 0, 0]);
check('notes moved with the key, kept on the keyboard', L(() => [C.shiftNotes([41, 57], 2), C.shiftNotes([20], -2)]), [[43, 59], [30]]);

section('2. a card in the key sung');
const keysCard = { chord: 'F', step: 0, inst: 'keys', notes: [41, 57, 60, 65], frets: null };
check('a card written in F, sung two up: G2 B3 D4 G4', L(() => nm(C.cardNotes(keysCard, 2))), 'G2 B3 D4 G4');
check('a card written while the service sang +2, read in the song\'s own key', L(() => C.cardNotes({ step: 2, notes: [43, 59] }, 0)), [41, 57]);
const both = { inst: 'keys', step: 0, notes: [41, 57, 60], frets: [1, 3, 3, 2, 1, 1] };
check('a card with both: the keys asked for, and the guitar', L(() => [C.cardNotes(both, 0, 'keys'), C.cardNotes(both, 0, 'guitar').length]), [[41, 57, 60], 6]);
check('a card with only frets answers for the keys with them', L(() => C.cardNotes({ inst: 'guitar', step: 0, notes: [], frets: [3, 5, 5, 3, 3, 3] }, 0, 'keys').length), 6);
check('the guitar shape shown in the key sung', L(() => C.cardFrets({ frets: [1, 3, 3, 2, 1, 1], step: 0 }, 2)), [3, 5, 5, 4, 3, 3]);

section('3. where a chord is on the sheet');
const SHEET = [
  '[Verse 1]',
  'F                    Bb                  C             F',
  'Long time ago in Bethlehem, so the Holy Bible say,',
  'F            Bb       F         C        F',
  "Mary's boy child Jesus Christ, was born on Christmas Day",
  '',
  '[Chorus]',
  'F       Bb   C',
  'Hark, now hear',
  'F       Bb   C',
  'Hark, now hear',
  'G   D',
  '',
  '[Chorus]',
  'F       Bb   C',
  'Hark, now hear'
];
const isLine = (G.isChordLineGlobal || null);
const spotsOf = (lines) => C.spots(C.rowsOf(lines, isLine));
const S0 = L(() => spotsOf(SHEET)) || [];
const say = S0[0] && S0[0].tokens[3];
check('the F at "say," is the 4th chord of that line of Verse 1', say && say.spot, 'verse 1#1|longtimeagoinbethlehemsotheholybiblesay#1/3');
check('...its section as written, for the card to say', S0[0] && S0[0].secName, 'Verse 1');
check('the same words twice in a section are #1 and #2', L(() => [S0[2].line, S0[3].line]), ['chorus#1|harknowhear#1', 'chorus#1|harknowhear#2']);
check('a chord line with no words under it is the section\'s first such line', L(() => S0[4].line), 'chorus#1|~1');
check('a section sung again is its 2nd time', L(() => S0[5].line), 'chorus#2|harknowhear#1');
const moved = SHEET.slice(0, 1).concat(['F', 'An intro line added above'], SHEET.slice(1));
check('the spot holds when a line is added elsewhere', L(() => spotsOf(moved).some(s => s.tokens.some(t => t.spot === say.spot))), true);
check('...and when the key is changed (the chords move, the words do not)', L(() => spotsOf(SHEET.map((l, i) => i === 1 ? 'G                    C                   D             G' : l))[0].tokens[3].spot), say && say.spot);
check('...and moves on when its own words change', L(() => spotsOf(SHEET.map((l, i) => i === 2 ? 'Long time ago in Nazareth' : l))[0].tokens[3].spot === say.spot), false);
check('words in other scripts make a key too', L(() => C.wordsKey('主啊，我要赞美')), '主啊我要赞美');
check('only chords count: a bar mark is not the 1st chord, and the F is still the 4th', L(() => { const tk = spotsOf(SHEET.map((l, i) => i === 1 ? '| F            Bb                  C             F' : l))[0].tokens; return [tk.length, tk[0].chord, tk[3].chord, tk[3].spot]; }), [4, 'F', 'F', say && say.spot]);
// The rows are the song view's: formatLyricsWithHighlights, run here.
const FMT = fnSrc('formatLyricsWithHighlights');
const fmtKinds = (() => {
  if (!FMT) return null;
  const ctx = { escapeHtml: s => String(s), isChordLineGlobal: G.isChordLineGlobal };
  vm.createContext(ctx);
  vm.runInContext(FMT, ctx);
  const html = ctx.formatLyricsWithHighlights(SHEET.join('\n').concat('\nChorus\nIntro 2'));
  return (html.match(/class="wo-lyrics-([a-z]+)-(?:header|line)/g) || []).map(m => /section/.test(m) ? 'section' : /chord/.test(m) ? 'chord' : /empty/.test(m) ? 'empty' : 'lyric')   // 'empty-line' holds the word lyric (gotcha 66);
})();
section('3b. a chord over the words it is played on');
// A sheet whose chords sit over the right letters: a chord line made from its columns.
const at = (pairs) => pairs.reduce((ln, p) => ln.padEnd(p[0]) + p[1], '');
const CTX = ['[Verse 1]', at([[0, 'F'], [17, 'Bb'], [35, 'C'], [46, 'F']]), 'Long time ago in Bethlehem, so the Holy Bible say,',
  at([[0, 'F'], [17, 'Bb'], [35, 'F'], [43, 'C'], [53, 'F']]), "Mary's boy child Jesus Christ, was born on Christmas Day", '',
  '[Chorus]', at([[0, 'F'], [10, 'Bb'], [14, 'C']]), 'Hark, now hear', at([[0, 'F'], [10, 'Bb'], [14, 'C']]), 'Hark, now hear', 'G   D', '',
  '[Chorus]', at([[0, 'F'], [10, 'Bb'], [14, 'C']]), 'Hark, now hear', '', '[Bridge]', 'Peace on the earth', at([[0, 'G'], [11, 'D']]), 'Joy to the world'];
const SC = L(() => spotsOf(CTX)) || [];
const segs = (toks, words) => L(() => C.segments(toks, words).map(g => (g.t > -1 ? '[' + g.chord + ']' : '') + g.text + (g.join ? '~' : '')));
check('a line is cut where each chord comes', segs(SC[0] && SC[0].tokens, CTX[2]), ['[F]Long time ago in ', '[Bb]Bethlehem, so the ', '[C]Holy Bible ', '[F]say,']);
check('...each piece carries its chord\'s spot', L(() => C.segments(SC[0].tokens, CTX[2])[3].spot), say && say.spot);
check('words before the first chord are a piece with no chord', segs([{ t: 0, col: 9, chord: 'G', spot: 'x' }], 'While by the sheep'), ['While by ', '[G]the sheep']);
check('a chord in the middle of a word: the word runs on', segs([{ t: 0, col: 0, chord: 'C', spot: 'a' }, { t: 1, col: 4, chord: 'G', spot: 'b' }], 'Bethlehem'), ['[C]Beth~', '[G]lehem']);
check('a chord past the end of the words has none', segs([{ t: 0, col: 0, chord: 'C', spot: 'a' }, { t: 1, col: 12, chord: 'G', spot: 'b' }], 'Hark now'), ['[C]Hark now', '[G]']);
check('a chord line with no words is its chords alone', segs([{ t: 0, col: 0, chord: 'G', spot: 'a' }, { t: 1, col: 4, chord: 'D', spot: 'b' }], ''), ['[G]', '[D]']);
check('the line\'s indent is not words', segs([{ t: 0, col: 4, chord: 'G', spot: 'a' }], '    Glory to God'), ['[G]Glory to God']);
check('words with no chords over them are one piece', segs([], 'Peace on the earth'), ['Peace on the earth']);
check('the rows are read as the song view reads them, line for line', L(() => C.rowsOf(SHEET.concat(['Chorus', 'Intro 2']), isLine).map(r => r.kind)), fmtKinds);

section('4. which card a chord takes');
const cSpot = { id: 'a', chord: 'F', at: say && say.spot, all: false, when: '2026-12-15T10:00:00Z' };
const cAll = { id: 'b', chord: 'F', at: '', all: true, when: '2026-12-15T09:00:00Z' };
const cAll2 = { id: 'c', chord: 'F', at: 'elsewhere', all: true, when: '2026-12-15T11:00:00Z' };
check('its own spot\'s card first', L(() => C.cardFor([cAll, cSpot], say.spot, 'F').id), 'a');
check('else the newest card for every such chord', L(() => C.cardFor([cAll, cSpot, cAll2], S0[0].tokens[0].spot, 'F').id), 'c');
check('a chord with only a spot card elsewhere has none', L(() => C.cardFor([cSpot], S0[0].tokens[0].spot, 'F')), null);
check('the spot\'s chord changed on the sheet: its card no longer applies there', L(() => C.cardFor([cSpot], say.spot, 'Dm')), null);
check('an "every" card answers however the chord is spelt', L(() => C.cardFor([{ id: 'd', chord: 'Bb', all: true, at: '' }], 'x', 'A#').id), 'd');

section('5. the stored book');
const B = L(() => C.book({ cards: [
  { id: 'ok', chord: '(F)', notes: [65, 41, 41, 'x', 200, 57], frets: [1, 3, 3, 2, 1], style: 'shout', step: 99 },
  { id: '', chord: 'F' }, { id: 'n', chord: '' }, 'junk'
], seqs: [{ id: 's', steps: [{ c: 'F' }, { c: '' }, null], bpm: 1000, beats: 0 }, { id: 't' }] }));
check('a card kept: its chord cleaned, notes sorted and deduped, bad ones dropped', B && [B.cards.length, B.cards[0].chord, B.cards[0].notes], [1, 'F', [41, 57, 65]]);
check('...a shape that is not six strings dropped, an unknown style made plain, the step held', B && [B.cards[0].frets, B.cards[0].style, B.cards[0].step], [null, 'block', 24]);
check('a sequence kept with its empty steps dropped and its speed held', B && [B.seqs.length, B.seqs[0].steps.length, B.seqs[0].bpm, B.seqs[0].beats], [1, 1, 240, 1]);
check('nothing stored is an empty book', L(() => C.book(null)), { cards: [], seqs: [], pass: [], rows: [] });
const other = { cards: [{ id: 'theirs', chord: 'C', when: '1' }], seqs: [] };
check('a card put in over the book as stored leaves another device\'s card', L(() => C.put(other, 'cards', { id: 'mine', chord: 'F' }).cards.map(c => c.id)), ['theirs', 'mine']);
check('a card put in again replaces it by its id', L(() => C.put(C.put(other, 'cards', { id: 'mine', chord: 'F', memo: 'a' }), 'cards', { id: 'mine', chord: 'F', memo: 'b' }).cards.map(c => c.memo)), ['', 'b']);
check('a card taken out takes out only that one', L(() => C.drop(C.put(other, 'cards', { id: 'mine', chord: 'F' }), 'cards', 'mine').cards.map(c => c.id)), ['theirs']);
check('a take\'s tag: a card\'s, a sequence\'s, and read back', L(() => [C.takeKey('cards', 'cc1'), C.takeKey('seqs', 'cs2'), C.takeOf('cc:cc1 (voicing)'), C.takeOf('cs:cs2 (voicing)')]),
  ['cc:cc1 (voicing)', 'cs:cs2 (voicing)', { kind: 'cards', id: 'cc1' }, { kind: 'seqs', id: 'cs2' }]);
check('...and nobody else\'s section takes read as one', L(() => [C.takeOf('Intro (instruments)'), C.takeOf('Verse 1'), C.takeOf('')]), [null, null, null]);

section('6. the sound');
check('a chord played together, up, down, strummed', L(() => [C.pattern(3, 'block'), C.pattern(3, 'up'), C.pattern(3, 'down'), C.pattern(3, 'strum'), C.pattern(3, 'strumup')]),
  [[0, 0.006, 0.012], [0, 0.16, 0.32], [0.32, 0.16, 0], [0, 0.03, 0.06], [0.06, 0.03, 0]]);
check('a chord\'s length: 2 beats at 80 is 1.5 seconds', L(() => [C.chordSecs(80, 2), C.chordSecs(120, 4)]), [1.5, 2]);
const stat = (a) => { let pk = 0, ok = true, early = 0, late = 0; for (let i = 0; i < a.length; i++) { const v = a[i]; if (!isFinite(v)) ok = false; pk = Math.max(pk, Math.abs(v)); if (i < 4800) early += v * v; else if (i > a.length - 9600 && i < a.length - 4800) late += v * v; } return { ok, pk: Math.round(pk * 1000) / 1000, dies: late < early * 0.5 }; };
check('a piano note: finite, as loud as any other, dying away (a low one slower)', L(() => [stat(C.piano(41, 48000, 2.4)), stat(C.piano(84, 48000, 2.4))]), [{ ok: true, pk: 0.28, dies: true }, { ok: true, pk: 0.28, dies: true }]);
check('a plucked string: the same', L(() => [stat(C.guitar(40, 48000, 2.4)), stat(C.guitar(64, 48000, 2.4))]), [{ ok: true, pk: 0.28, dies: true }, { ok: true, pk: 0.28, dies: true }]);
check('the same note sounds the same every time', L(() => { const a = C.guitar(52, 44100, 0.5), b = C.guitar(52, 44100, 0.5); return a.length === b.length && a.every((v, i) => v === b[i]); }), true);
check('...and ends in silence, not a click', L(() => { const a = C.piano(60, 44100, 1); return Math.abs(a[a.length - 1]) < 1e-6; }), true);

section('7. the songbook');
// The tap: one opens the card a moment later; a second, a hold, a selection do not.
const tapEnv = () => {
  const ctx = { opened: [], timers: [], now: 1000 };
  const src = [fnOrStub('_ccClick')].join('\n');
  const run = new Function('ctx', `
    var _sbmDraw = null, _sbNp = null, _sbmPageView = false, _sbmDblAt = 0, _ccTapT = 0, _ccTapAt = 0, _ccHeldAt = 0;
    var Date = { now: function() { return ctx.now; } };
    var window = { getSelection: function() { return { isCollapsed: !ctx.sel, toString: function() { return ctx.sel || ''; } }; } };
    function setTimeout(f, ms) { ctx.timers.push({ f: f, at: ctx.now + ms }); return ctx.timers.length; }
    function clearTimeout(t) { if (t && ctx.timers[t - 1]) ctx.timers[t - 1].dead = true; }
    function _ccHit(e) { return e.chord ? { spot: 's', chord: e.chord } : null; }
    function _ccOpenSpot(h) { ctx.opened.push(h.chord); }
    ${src}
    ctx.click = _ccClick;
    ctx.held = function() { _ccHeldAt = ctx.now; };
    ctx.edited = function() { _sbmDblAt = ctx.now; };
    ctx.tick = function(ms) { ctx.now += ms; ctx.timers.forEach(function(t) { if (!t.dead && !t.done && t.at <= ctx.now) { t.done = true; t.f(); } }); };
  `);
  run(ctx);
  return ctx;
};
check('one tap on a chord opens its card a moment later', L(() => { const t = tapEnv(); t.click({ chord: 'F' }); const before = t.opened.length; t.tick(400); return [before, t.opened]; }), [0, ['F']]);
check('a second tap (the double-tap that edits the words) opens nothing', L(() => { const t = tapEnv(); t.click({ chord: 'F' }); t.tick(200); t.edited(); t.click({ chord: 'F' }); t.tick(600); return t.opened; }), []);
check('a hold that drew or picked a line is no tap', L(() => { const t = tapEnv(); t.held(); t.tick(100); t.click({ chord: 'F' }); t.tick(600); return t.opened; }), []);
check('a tap that ends a selection is no tap', L(() => { const t = tapEnv(); t.sel = 'boy child'; t.click({ chord: 'F' }); t.tick(600); return t.opened; }), []);
check('two taps close together open nothing, even with no edit after them', L(() => { const t = tapEnv(); t.click({ chord: 'F' }); t.tick(250); t.click({ chord: 'Bb' }); t.tick(600); return t.opened; }), []);
check('a tap off any chord opens nothing', L(() => { const t = tapEnv(); t.click({}); t.tick(600); return t.opened; }), []);

// The card's In context: a line and its section, each chord over its words.
const ctxEnv = () => new Function('C', `
  function _ccL() { return C; }
  function _ccShown(c, s) { return c; }
  function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  ${fnOrStub('_ccLyricOf')}
  ${fnOrStub('_ccLineHtml')}
  ${fnOrStub('_ccSecHtml')}
  return { line: _ccLineHtml, sec: _ccSecHtml };`)(C);
const ROWS = L(() => C.rowsOf(CTX, isLine)) || [];
const SHEET2 = { rows: ROWS, spots: L(() => C.spots(ROWS)) || [] };
const lnOf = (html) => (html.match(/<div class="cc-ln[^]*?<\/div>/g) || []).map(d => (/is-this/.test(d) ? '>' : '') + (/cc-ln--plain/.test(d) ? '=' : '') +
  d.replace(/<button[^>]*>([^<]*)<\/button>/g, '[$1]').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ''));
const steps = (html) => (html.match(/data-cc-step="([^"]*)"/g) || []).map(m => m.slice(14, -1));
const oo = (extra) => Object.assign({ cards: [], steps: 0, here: say && say.spot, step: g => 'sec:' + g.t }, extra || {});
const lineHtml = L(() => ctxEnv().line(SC[0], CTX[2], oo({ cls: 'cc-ln--one', step: g => 'line:' + g.t }))) || '';
check('the line: its chords over its words', lnOf(lineHtml), ['[F]Long time ago in [Bb]Bethlehem, so the [C]Holy Bible [F]say,']);
check('...each chord a button that names its spot, the chord the card is for marked', L(() => [(lineHtml.match(/data-cc-act="chip"/g) || []).length, /class="cc-sc is-here" data-cc-act="chip" data-spot="verse 1#1\|longtimeagoinbethlehemsotheholybiblesay#1\/3"/.test(lineHtml)]), [4, true]);
check('...lit by its place in the line as it plays', steps(lineHtml), ['line:0', 'line:1', 'line:2', 'line:3']);
const secHtml = L(() => ctxEnv().sec(SHEET2, SC[0], oo({ step: g => 'sec:' + g.spot.slice(-1) }))) || '';
check('the section: every line of it, the line itself marked', lnOf(secHtml), ['>[F]Long time ago in [Bb]Bethlehem, so the [C]Holy Bible [F]say,', "[F]Mary's boy child [Bb]Jesus Christ, was [F]born on [C]Christmas [F]Day"]);
check('...not the next section\'s', /Hark/.test(secHtml), false);
const ch1 = L(() => ctxEnv().sec(SHEET2, SC[3], oo())) || '';
check('a section sung twice shows only the time the line is in, chords alone where there are no words', lnOf(ch1), ['[F]Hark, now [Bb]hear[C]', '>[F]Hark, now [Bb]hear[C]', '[G][D]']);
const brS = L(() => SHEET2.spots.filter(s => s.section === 'bridge')[0]);
check('words with no chords over them are shown as words, no button', lnOf(L(() => ctxEnv().sec(SHEET2, brS, oo())) || ''), ['=Peace on the earth', '>[G]Joy to the [D]world']);
check('a chord\'s name is escaped', /&lt;b/.test(L(() => ctxEnv().line({ tokens: [{ t: 0, col: 0, chord: '<b>', spot: 's' }] }, 'x', oo())) || ''), true);

// One tap on a chord there hears it; a second on the same chord writes it.
const chipEnv = () => {
  const ctx = { now: 5000, played: [], wrote: [], timers: [] };
  const run = new Function('ctx', `
    var _ccS = { sid: 'x', base: 'b', spot: 'here' }, _ccChipAt = null, _ccTimers = [], _ccNow = '', S = _ccS;
    var Date = { now: function() { return ctx.now; } };
    var window = {};
    var root = { contains: function() { return true; } };
    var document = { getElementById: function() { return root; } };
    function setTimeout(f) { ctx.timers.push(f); return ctx.timers.length; }
    function _ccL() { return {}; }
    function _ccSongOf() { return {}; }
    function _ccSteps() { return 0; }
    function _ccSpotsOf() { return []; }
    function _ccFind(spots, sp) { return sp ? { tok: { spot: sp, chord: sp.toUpperCase() } } : null; }
    function _ccBook() { return { cards: [] }; }
    function _ccItemFor(cards, tok) { return { notes: [1], kind: 'piano', style: 'block', label: tok.chord }; }
    function _ccView() { return 'chips'; }
    function _ccPlayNotes(n, k, s) { ctx.played.push(k); }
    function _ccCustomise(tok) { ctx.wrote.push(tok.chord); }
    ${fnOrStub('_ccOnClick')}
    ${fnOrStub('_ccLsOn')}
    ctx.tap = function(spot) {
      var cls = { list: [], add: function(c) { this.list.push(c); }, remove: function() {}, contains: function() { return false; } };
      var b = { disabled: false, classList: cls, getAttribute: function(k) { return k === 'data-cc-act' ? 'chip' : k === 'data-spot' ? spot : ''; } };
      b.closest = function() { return b; };
      _ccOnClick({ target: b });
      ctx.lit = cls.list.indexOf('is-now') > -1;
    };`);
  run(ctx);
  return ctx;
};
check('one tap on a chord in the card hears it, lit as it sounds', L(() => { const t = chipEnv(); t.tap('g'); return [t.played.length, t.wrote, t.lit]; }), [1, [], true]);
check('a second tap on the same chord writes how it is played', L(() => { const t = chipEnv(); t.tap('g'); t.now += 300; t.tap('g'); return [t.played.length, t.wrote]; }), [1, ['G']]);
check('...not a tap on another chord', L(() => { const t = chipEnv(); t.tap('g'); t.now += 200; t.tap('d7'); return [t.played.length, t.wrote]; }), [2, []]);
check('...nor a second tap a while later', L(() => { const t = chipEnv(); t.tap('g'); t.now += 700; t.tap('g'); return [t.played.length, t.wrote]; }), [2, []]);
const custom = L(() => new Function(`
  var _ccS = { view: 'card', sid: 'x', base: 'b', spot: 'old', chord: 'G', cardId: 'k1' }, _ccChipAt = { spot: 'old' }, log = [];
  function _ccStop() { log.push('stop'); }
  function _ccEditStart() { log.push('edit:' + _ccS.chord + '@' + _ccS.spot + (_ccS.cardId ? '#' + _ccS.cardId : '') + (_ccS.toTop ? ' top' : '')); }
  ${fnOrStub('_ccCustomise')}
  _ccCustomise({ spot: 'verse 1#1|x#1/2', chord: 'D7' });
  return log.concat([_ccChipAt === null]);`)());
check('writing it: the sound stops, the card is that chord at its spot, opened at the top', custom, ['stop', 'edit:D7@verse 1#1|x#1/2 top', true]);

// The draft: what is kept, and in which key.
const draftEnv = (D, steps, was) => {
  const run = new Function('D', 'steps', 'was', 'C', `
    var _ccS = { sid: 'x', base: 'b', spot: 'verse 1#1|w#1/3', chord: 'F', draft: D };
    function _ccL() { return C; }
    function _ccSongOf() { return {}; }
    function _ccSteps() { return steps; }
    function _ccCardNow() { return { card: was }; }
    function _ccMe() { return 'Ada'; }
    ${fnOrStub('_ccKeep')}
    ${fnOrStub('_ccCardFromDraft')}
    return _ccCardFromDraft();`);
  return run(D, steps, was, C);
};
const D0 = () => ({ tab: 'keys', notes: [43, 59, 62, 67], frets: [3, 5, 5, 4, 3, 3], keysOn: false, gtOn: false, style: 'up', memo: ' let it ring ', all: false });
check('written in the key sung (+2): kept with its step, the chord as the words have it', L(() => { const c = draftEnv(D0(), 2, null); return [c.chord, c.step, c.notes, c.at, c.by, c.memo]; }), ['F', 2, [43, 59, 62, 67], 'verse 1#1|w#1/3', 'Ada', 'let it ring']);
check('only the tab showing is kept when the other was never touched', L(() => { const c = draftEnv(D0(), 0, null); return [c.notes.length, c.frets]; }), [4, null]);
check('...both, when the guitar was touched', L(() => { const d = D0(); d.gtOn = true; const c = draftEnv(d, 0, null); return [c.notes.length, c.frets]; }), [4, [3, 5, 5, 4, 3, 3]]);
check('...the guitar alone, saved from its tab with the keys left alone', L(() => { const d = D0(); d.tab = 'guitar'; const c = draftEnv(d, 0, null); return [c.inst, c.notes, c.frets]; }), ['guitar', [], [3, 5, 5, 4, 3, 3]]);
check('a card written again keeps its id and its chord', L(() => { const c = draftEnv(D0(), 0, { id: 'cc9', chord: 'F', at: 'old' }); return [c.id, c.chord]; }), ['cc9', 'F']);
check('"every F" is kept as asked', L(() => { const d = D0(); d.all = true; return draftEnv(d, 0, null).all; }), true);

// The save: over the book as stored now, then read back.
const writeEnv = async (stored, change, kept, readBack) => {
  const ctx = { stored: JSON.parse(JSON.stringify(stored)), wrote: null, lib: { id: 'b', display_style: { recInstruments: 4 } } };
  const run = new Function('ctx', 'C', `
    var STATE = { songs: [ctx.lib] }, window = { _supabase: { from: function() { return { select: function() { return { eq: function() { return { maybeSingle: function() {
      return Promise.resolve(ctx.readBack ? ctx.readBack(ctx) : { data: { cb: ctx.wrote ? ctx.wrote.chordBook : null } }); } }; } }; } }; } } };
    function _ccL() { return C; }
    function _ccLib() { return ctx.lib; }
    function _ccDecorate() {}
    function setTimeout(f) { f(); }
    function _sbRecDsWrite(base, change) { var ds = JSON.parse(JSON.stringify(ctx.stored)); change(ds); ctx.wrote = ds; return Promise.resolve(); }
    ${fnOrStub('_ccWrite')}
    return _ccWrite;`);
  ctx.readBack = readBack;
  const w = run(ctx, C);
  try { await w('b', change, kept); ctx.ok = true; } catch (e) { ctx.ok = false; ctx.err = e.message; }
  return ctx;
};

(async () => {
  const theirs = { recInstruments: 3, chordBook: { cards: [{ id: 'theirs', chord: 'C', when: '1' }], seqs: [] } };
  const mine = { id: 'mine', chord: 'F', when: '2' };
  const w1 = has ? await writeEnv(theirs, b => C.put(b, 'cards', mine), b => b.cards.some(c => c.id === 'mine')) : {};
  check('a save is laid over the book as stored: another device\'s card stays', w1.wrote && w1.wrote.chordBook.cards.map(c => c.id), ['theirs', 'mine']);
  check('...and the rest of display_style with it', w1.wrote && w1.wrote.recInstruments, 3);
  check('...read back, then this device holds what is stored', [w1.ok, w1.lib && w1.lib.display_style.chordBook && w1.lib.display_style.chordBook.cards.length], [true, 2]);
  const w2 = has ? await writeEnv(theirs, b => C.put(b, 'cards', mine), b => b.cards.some(c => c.id === 'mine'), () => ({ data: { cb: theirs.chordBook } })) : {};
  check('a save the database did not keep is an error, not a success', [w2.ok, w2.err], [false, 'the database did not keep it']);
  const w3 = has ? await writeEnv(theirs, b => C.drop(b, 'cards', 'theirs'), b => !b.cards.length) : {};
  check('the last card taken out leaves no empty book behind', w3.wrote && ('chordBook' in w3.wrote), false);

  // A take named by its card, in Practice Tracks and the save's own word.
  const where = (sec, cards) => L(() => new Function('C', 'cards', `
    function _ccL() { return C; }
    function _sbBaseSongId() { return 'b'; }
    function _ccBook() { return C.book({ cards: cards, seqs: [{ id: 'q1', name: 'Into the chorus', steps: [{ c: 'C' }] }] }); }
    function _ccSteps() { return 2; }
    function _ccShown(c, s) { return s ? C.SHARP[(C.parse(c).rootPc + s) % 12] + C.parse(c).suffix : c; }
    ${fnOrStub('_ccTakeWhere')}
    return _ccTakeWhere;`)(C, cards)(sec, { id: 'x' }));
  check('a card\'s take is "Chord card: G" (written in F, sung two up)', where('cc:k1 (voicing)', [{ id: 'k1', chord: 'F' }]), 'Chord card: G');
  check('a sequence\'s take by its name', where('cs:q1 (voicing)', []), 'Sequence: Into the chorus');
  check('a card since deleted is still a chord card', where('cc:gone (voicing)', []), 'Chord card');
  check('any other take is not one', where('Verse 1', []), '');

  section('7b. playing along, rhythm and renaming (2026-12-18)');
  // The operator (2026-12-18): the editor wide enough for every octave; a
  // chord renamed, the sheet following; the chords drawn side by side on
  // a keyboard or a guitar to play along with; the tempo, staccato, how
  // many times a chord is struck and on which beats. Asked: a rename is
  // this songbook's, and the rhythm is the playing section's with a card's
  // own over it.
  check('times spread over the beats: twice in 4 beats is 1 and 3', L(() => C.evenHits(4, 2)), [0, 4]);
  check('...three times in 2 beats is 1, 1& and 2&', L(() => C.evenHits(2, 3)), [0, 1, 3]);
  check('...never past the chord\'s length', L(() => C.evenHits(1, 4)), [0, 1]);
  check('a rhythm is held to its length, its strikes in order, each once', L(() => C.normRhy({ len: 2, hits: [3, 1, 1, 9, -1, 'x'], stac: 1 })), { len: 2, hits: [1, 3], stac: true });
  check('...with no strikes it is struck on its first beat', L(() => C.normRhy({ len: 3, hits: [] }).hits), [0]);
  check('...nothing, or a list, is no rhythm of its own', L(() => [C.normRhy(null), C.normRhy([1, 2])]), [null, null]);
  check('the playing section\'s rhythm: its beats, times and sound', L(() => C.playDefault({ beats: 4, times: 2, stac: true })), { len: 4, hits: [0, 4], stac: true });
  const tl = L(() => C.timeline([{ len: 2, hits: [0], stac: false }, { len: 2, hits: [0, 2], stac: true }, null], 60));
  check('at 60 bpm a held chord sounds until the next strike', tl && tl.hits[0], { i: 0, t: 0, hold: 2, stac: false });
  check('...a short one stops after a moment, struck on each beat asked', tl && tl.hits.slice(1, 3), [{ i: 1, t: 2, hold: 0.32, stac: true }, { i: 1, t: 3, hold: 0.32, stac: true }]);
  check('...a chord with none takes the default, and the run\'s last strike rings on', tl && [tl.hits[3].i, tl.hits[3].t, tl.hits[3].hold], [2, 4, null]);
  check('...each chord starts where the one before ended', tl && [tl.starts, tl.total], [[0, 2, 4], 6]);
  check('the tempo moves every strike', L(() => C.timeline([{ len: 4, hits: [0, 4] }], 120).hits.map(h => h.t)), [0, 1]);
  check('a rhythm in words', L(() => C.rhyWords({ len: 4, hits: [0, 3, 4], stac: true })), 'short (staccato), 3 times in 4 beats, on 1, 2& and 3');
  check('...the beats named 1 & 2 &', L(() => [0, 1, 2, 3].map(C.beatName)), ['1', '&', '2', '&']);

  const kc = L(() => C.book({ cards: [{ id: 'r', chord: 'G/B', was: 'G', at: 'v#1|w#1/1', rhy: { len: 4, hits: [4, 0], stac: true } }, { id: 's', chord: 'D', was: 'D', all: true }] }).cards);
  check('a card keeps its own rhythm, read again', kc && kc[0].rhy, { len: 4, hits: [0, 4], stac: true });
  check('...and the name it had before it was renamed, but not its own name again', kc && [kc[0].was, 'was' in kc[1], 'rhy' in kc[1]], ['G', false, false]);
  check('a renamed card still answers its old name, where another service still sings it', L(() => [C.cardFor(kc, 'v#1|w#1/1', 'G').id, C.cardFor(kc, 'v#1|w#1/1', 'G/B').id, C.cardFor([kc[0]], 'v#1|w#1/1', 'Am')]), ['r', 'r', null]);

  check('a chord renamed keeps the next one in its column', L(() => C.renameIn('D                      G           Bm', [23], 'G/B')), 'D                      G/B         Bm');
  check('...a shorter name leaves the next where it was', L(() => C.renameIn('Bbmaj7  C', [0], 'Bb')), 'Bb      C');
  check('...a name with no room moves the rest on, one space always left', L(() => C.renameIn('G C', [0], 'G/B')), 'G/B C');
  check('...brackets round a chord stay', L(() => C.renameIn('(F)  C', [0], 'F/A')), '(F/A) C');
  check('...every one asked, on one line', L(() => C.renameIn('D   D   D', [0, 4, 8], 'D2')), 'D2  D2  D2');

  // What a rename changes on the sheet.
  const sayCtx = SC[0] && SC[0].tokens[3] && SC[0].tokens[3].spot;
  const planOf = (lines, shown, spot, chord, all, name) => L(() => new Function('C', 'lines', 'shown', 'isLine', `
    function _ccL() { return C; }
    function _sbmLinesOf() { return lines; }
    function _ccSpotsOf() { return C.spots(C.rowsOf(shown, isLine)); }
    ${fnOrStub('_ccFind')}
    ${fnOrStub('_ccRenPlan')}
    return _ccRenPlan({}, { spot: ${JSON.stringify(spot)}, chord: ${JSON.stringify(chord)} }, ${JSON.stringify(name)}, ${!!all});`)(C, lines, shown, isLine));
  const p1 = planOf(CTX, CTX, sayCtx, 'F', false, 'F/A');
  check('only this F: that chord renamed, the line\'s others where they were', p1 && [p1.n, p1.after.split('\n')[1]], [1, at([[0, 'F'], [17, 'Bb'], [35, 'C'], [46, 'F/A']])]);
  const p2 = planOf(CTX, CTX, sayCtx, 'F', true, 'F/A');
  check('every F in the song: all eight, and nothing else', p2 && [p2.n, (p2.after.match(/(^|\s)F(?=\s|$)/gm) || []).length, (p2.after.match(/Bb/g) || []).length], [8, 0, (CTX.join('\n').match(/Bb/g) || []).length]);
  const kinds = L(() => C.rowsOf(CTX, isLine).map(r => r.kind)) || [];
  check('...every line that is not chords untouched', p2 && p2.after.split('\n').filter((l, i) => kinds[i] !== 'chord'), CTX.filter((l, i) => kinds[i] !== 'chord'));
  check('a name that would make the line read as words is refused', !!(planOf(CTX, CTX, sayCtx, 'F', false, 'hello there') || {}).error);
  const p3 = planOf(null, CTX, sayCtx, 'F', false, 'F/A');
  check('words kept as formatted text cannot be told apart: refused, not guessed', p3 && /formatted text/.test(p3.error || ''));
  const p4 = planOf(null, CTX, '', 'Bbmaj9', true, 'Bbmaj7');
  check('a chord not on this sheet: only its card takes the name', p4 && [p4.n, p4.after], [0, null]);

  // The rename itself: the cards first, then the words; Undo.
  const renEnv = (S, book, fail) => {
    const ctx = { order: [], toasts: [], book: JSON.parse(JSON.stringify(book)), fail: !!fail, song: { id: 'sid', customLyrics: CTX.join('\n') }, S: S };
    const fns = new Function('C', 'ctx', 'isLine', 'isChordToken', `
      var _ccS = ctx.S;
      function _ccL() { return C; }
      function _ccSongOf() { return ctx.song; }
      function _ccSteps() { return 0; }
      function _ccShown(c) { return c; }
      function _ccWordsOf(c) { return c; }
      function _sbmLinesOf(song) { return song.customLyrics.split('\\n'); }
      function _ccSpotsOf(song) { return C.spots(C.rowsOf(song.customLyrics.split('\\n'), isLine)); }
      function _sbEditMayWrite() { return true; }
      function _ccMe() { return 'Ada'; }
      function _ccPaint() {}
      function _ccBook() { return C.book(ctx.book); }
      function _ccCardNow() { var b = C.book(ctx.book), c = _ccS.cardId ? b.cards.filter(function(x) { return x.id === _ccS.cardId; })[0] : C.cardFor(b.cards, _ccS.spot, _ccS.chord); return { book: b, card: c || null }; }
      function _sbSetCopyWords(song, w) { ctx.order.push('words'); song.customLyrics = w; }
      function _ccWrite(base, change, kept) {
        ctx.order.push('cards');
        if (ctx.fail) return Promise.reject(new Error('refused'));
        var b = C.book(JSON.parse(JSON.stringify(change(ctx.book))));
        if (!kept(b)) return Promise.reject(new Error('not kept'));
        ctx.book = b; return Promise.resolve(b);
      }
      function showToast(m, t, o) { ctx.toasts.push({ m: m, type: t, o: o }); }
      ${fnOrStub('_ccFind')}
      ${fnOrStub('_ccRenPlan')}
      ${fnOrStub('_ccRename')}
      ${fnOrStub('_ccRenameUndo')}
      return _ccRename;`)(C, ctx, isLine, G.isChordToken);
    ctx.rename = fns;
    return ctx;
  };
  const tick = () => new Promise(r => setTimeout(r, 0));
  const SS = (all, v, extra) => Object.assign({ sid: 'sid', base: 'b', spot: sayCtx, chord: 'F', cardId: '', ren: { v: v || 'F/A', all: !!all } }, extra || {});
  if (has) {
    const r1 = renEnv(SS(false), { cards: [{ id: 'k', chord: 'F', at: sayCtx, all: false, notes: [45, 53, 57, 60] }] });
    await r1.rename();
    const k1 = r1.book.cards.filter(c => c.id === 'k')[0];
    check('only this F, its own card: the card first, then the words', r1.order, ['cards', 'words']);
    check('...the card takes the new name and keeps the old for the services that still sing it', k1 && [k1.chord, k1.was], ['F/A', 'F']);
    check('...the sheet has it, the card stays open on it, and Undo is offered', [r1.song.customLyrics.split('\n')[1], r1.S.chord, r1.S.ren, r1.toasts[0] && r1.toasts[0].m, r1.toasts[0] && r1.toasts[0].o && r1.toasts[0].o.action],
      [at([[0, 'F'], [17, 'Bb'], [35, 'C'], [46, 'F/A']]), 'F/A', null, 'F is now F/A in this songbook', 'Undo']);
    r1.toasts[0].o.onAction(); await tick(); await tick();
    const k1b = r1.book.cards.filter(c => c.id === 'k')[0];
    check('Undo: the words and the card back as they were', [r1.song.customLyrics, k1b && k1b.chord, k1b && ('was' in k1b), r1.S.chord], [CTX.join('\n'), 'F', false, 'F']);

    const r2 = renEnv(SS(false), { cards: [{ id: 'e', chord: 'F', all: true, notes: [41, 57, 60, 65] }] });
    await r2.rename();
    const copy = r2.book.cards.filter(c => c.id !== 'e')[0], e2 = r2.book.cards.filter(c => c.id === 'e')[0];
    check('only this F when its card is every F\'s: that card stays every F\'s, and this one gets a copy', [e2 && e2.chord, copy && copy.chord, copy && copy.at, copy && copy.all, copy && copy.notes, r2.S.cardId === (copy && copy.id)],
      ['F', 'F/A', sayCtx, false, [41, 57, 60, 65], true]);

    const r3 = renEnv(SS(true), { cards: [{ id: 'e', chord: 'F', all: true }, { id: 'k', chord: 'F', at: 'chorus#1|harknowhear#1/0' }, { id: 'b', chord: 'Bb', all: true }] });
    await r3.rename();
    check('every F: every F card renamed, each keeping its old name; another chord\'s card left', r3.book.cards.map(c => c.id + ':' + c.chord + ':' + (c.was || '')), ['e:F/A:F', 'k:F/A:F', 'b:Bb:']);
    check('...and the toast counts them', r3.toasts[0] && r3.toasts[0].m, 'F is now F/A (8 chords) in this songbook');

    const r4 = renEnv(SS(false), { cards: [{ id: 'k', chord: 'F', at: sayCtx }] }, true);
    await r4.rename();
    check('the card write refused: the words are not touched', [r4.order, r4.song.customLyrics === CTX.join('\n'), /Could not rename it/.test(r4.toasts[0] && r4.toasts[0].m)], [['cards'], true, true]);

    const r5 = renEnv(SS(false), { cards: [] });
    await r5.rename();
    r5.song.customLyrics += '\nA line typed since';
    r5.toasts[0].o.onAction(); await tick();
    check('Undo after the words changed since: they are left, and it says so', [/A line typed since$/.test(r5.song.customLyrics), /changed since/.test(r5.toasts[1] && r5.toasts[1].m)], [true, true]);

    const r6 = renEnv(SS(false, 'hello'), { cards: [{ id: 'k', chord: 'F', at: sayCtx }] });
    await r6.rename();
    check('a name that is no chord is refused, nothing written', [r6.order, /not a chord name/.test(r6.toasts[0] && r6.toasts[0].m)], [[], true]);
  }

  // Heard as drawn; each in its rhythm.
  const itemOf = L(() => new Function('C', `
    function _ccL() { return C; }
    function _ccShown(c) { return c; }
    ${fnOrStub('_ccDiagOf')}
    ${fnOrStub('_ccItemOfCard')}
    return _ccItemOfCard;`)(C));
  const cardB = { id: 'x', chord: 'F', inst: 'keys', notes: [41, 57, 60, 65], frets: [1, 3, 3, 2, 1, 1], step: 0, style: 'up', rhy: { len: 2, hits: [0, 1], stac: true } };
  check('drawn as a guitar: heard as its guitar shape', L(() => { const i = itemOf(cardB, 'F', 0, 'guitar'); return [i.kind, i.notes]; }), ['guitar', L(() => C.fretNotes([1, 3, 3, 2, 1, 1]))]);
  check('drawn as a keyboard: heard as its keys', L(() => { const i = itemOf(cardB, 'F', 0, 'keys'); return [i.kind, i.notes]; }), ['piano', [41, 57, 60, 65]]);
  check('...by name: as its card says, in its own rhythm', L(() => { const i = itemOf(cardB, 'F', 0, ''); return [i.kind, i.style, i.rhy]; }), ['piano', 'up', { len: 2, hits: [0, 1], stac: true }]);
  check('a chord with no card drawn as a guitar: its plain shape', L(() => itemOf(null, 'G', 0, 'guitar').kind), 'guitar');

  const runOf = (items, opt) => L(() => {
    const ctx = { sounds: [], timers: [] };
    new Function('C', 'ctx', 'items', 'opt', `
      var _ccTimers = [], _ccNow = '';
      function _ccL() { return C; }
      function _ccCtx() { return { currentTime: 10 }; }
      function _ccStop() {}
      function _ccSound(n, k, s, t, h, st) { ctx.sounds.push([n[0], k, Math.round((t - 10.06) * 1000) / 1000, h, !!st]); }
      function _ccMarkNow() {}
      function _ccPulse() {}
      function setTimeout(f, ms) { ctx.timers.push(ms); return 1; }
      ${fnOrStub('_ccRun')}
      _ccRun(items, opt, 'line');`)(C, ctx, items, opt);
    return ctx.sounds;
  });
  check('played in order: each chord struck as the playing section says, a card\'s own rhythm over it',
    runOf([{ notes: [1], kind: 'piano' }, { notes: [2], kind: 'guitar', rhy: { len: 1, hits: [0, 1], stac: true } }], { bpm: 60, dflt: L(() => C.playDefault({ beats: 2, times: 2 })) }),
    [[1, 'piano', 0, 1, false], [1, 'piano', 1, 1, false], [2, 'guitar', 2, 0.32, true], [2, 'guitar', 2.5, 0.32, true]]);
  check('...the tempo asked', runOf([{ notes: [1], kind: 'piano' }, { notes: [2], kind: 'piano' }], { bpm: 120, dflt: L(() => C.playDefault({ beats: 2 })) }).map(s => s[2]), [0, 1]);

  // The chords drawn to play along with.
  const tileFns = L(() => new Function('C', `
    function _ccL() { return C; }
    function _ccShown(c, s) { return c; }
    function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    ${fnOrStub('_ccBlack')}
    ${fnOrStub('_ccKeysHtml')}
    ${fnOrStub('_ccHandsHtml')}
    ${fnOrStub('_ccGuitarHtml')}
    ${fnOrStub('_ccFretBase')}
    ${fnOrStub('_ccDiagOf')}
    ${fnOrStub('_ccTileRange')}
    ${fnOrStub('_ccTileHtml')}
    ${fnOrStub('_ccWordAt')}
    ${fnOrStub('_ccLyricOf')}
    ${fnOrStub('_ccLineHtml')}
    return { line: _ccLineHtml, word: _ccWordAt, range: _ccTileRange, black: _ccBlack };`)(C));
  const oo2 = (view) => ({ cards: [], steps: 0, here: sayCtx, view: view, step: g => 'line:' + g.t, cls: 'cc-ln--one' });
  const kHtml = L(() => tileFns.line(SC[0], CTX[2], oo2('keys'))) || '';
  const tiles = (html) => (html.match(/<button type="button" class="cc-dg[^>]*>/g) || []);
  check('drawn on a keyboard: a picture for each chord of the line, under it', [tiles(kHtml).length, /<\/div><div class="cc-dgrow">/.test(kHtml), (kHtml.match(/class="cc-kb"/g) || []).length], [4, true, 4]);
  check('...lit as the chips are while it plays, a tap on one opening it large', L(() => tiles(kHtml).map(b => /data-cc-act="big" data-spot="[^"]+"/.test(b) && (b.match(/data-cc-step="([^"]*)"/) || [])[1])), ['line:0', 'line:1', 'line:2', 'line:3']);
  check('...each named with the word it is played on', L(() => (kHtml.match(/class="cc-dg__w">([^<]*)</g) || []).map(m => m.slice(17, -1))), ['Long', 'Bethlehem', 'Holy', 'say']);
  const gHtml = L(() => tileFns.line(SC[0], CTX[2], oo2('guitar'))) || '';
  check('drawn on a guitar: a chord box for each', (gHtml.match(/class="cc-gb"/g) || []).length, 4);
  check('by name: no pictures', /cc-dgrow/.test(L(() => tileFns.line(SC[0], CTX[2], oo2('chips'))) || 'cc-dgrow'), false);
  check('a chord with no guitar shape says so, rather than drawing nothing', /No guitar shape yet/.test(L(() => tileFns.line({ tokens: [{ t: 0, col: 0, chord: 'Xq', spot: 's' }] }, 'x', oo2('guitar'))) || ''));
  check('the word: the whole of a word the chord falls in', L(() => tileFns.word('Thou didst leave Thy throne', 'Thou didst leave Thy throne'.indexOf('rone'))), 'throne');
  check('...the next word, when it falls between two; none past the end', L(() => [tileFns.word('Hark, now hear', 5), tileFns.word('Hark now', 12)]), ['now', '']);
  check('a small keyboard round a chord: white keys at its ends, ten at least, every note on it', L(() => [[41, 57, 60, 65], [60, 64, 67]].map(ns => {
    const r = tileFns.range(ns); let w = 0; for (let m = r[0]; m <= r[1]; m++) if (!tileFns.black(m)) w++;
    return !tileFns.black(r[0]) && !tileFns.black(r[1]) && w >= 10 && ns.every(n => n >= r[0] && n <= r[1]);
  })), [true, true]);

  // This device's playing settings.
  const playEnv = (stored, oldTempo) => L(() => new Function('stored', 'oldTempo', `
    var mem = {}; if (stored) mem.lhc_cc_play = stored; if (oldTempo) mem.lhc_cc_tempo = oldTempo;
    var localStorage = { getItem: function(k) { return k in mem ? mem[k] : null; }, setItem: function(k, v) { mem[k] = String(v); } };
    var _CC_TEMPI = { slow: { bpm: 60, beats: 2, label: 'Slow' }, medium: { bpm: 80, beats: 2, label: 'Medium' }, fast: { bpm: 104, beats: 2, label: 'Fast' } };
    ${fnOrStub('_ccTempo')}
    var _ccPlayMem = null, _ccViewMem = '';
    ${fnOrStub('_ccPlay')}
    ${fnOrStub('_ccPlaySet')}
    ${fnOrStub('_ccView')}
    ${fnOrStub('_ccViewSet')}
    return { play: _ccPlay, set: _ccPlaySet, view: _ccView, setView: _ccViewSet, mem: mem };`)(stored, oldTempo));
  check('playing: 80 bpm, 2 beats a chord, once, held, to start', L(() => playEnv().play()), { bpm: 80, beats: 2, stac: false, times: 1 });
  check('...the speed chosen before (Slow) carried over', L(() => playEnv(null, 'slow').play().bpm), 60);
  check('...a change kept on the device, held to what can be played', L(() => { const e = playEnv(); e.set({ bpm: 400, times: 9, stac: true }); return [e.play(), JSON.parse(e.mem.lhc_cc_play).bpm]; }), [{ bpm: 240, beats: 2, stac: true, times: 4 }, 240]);
  check('the chords shown by name until a keyboard or guitar is chosen, kept on the device', L(() => { const e = playEnv(); const a = e.view(); e.setView('guitar'); const b = e.view(); e.setView('banjo'); return [a, b, e.view(), e.mem.lhc_cc_view]; }), ['chips', 'guitar', 'chips', 'chips']);

  // The editor keeps a card's rhythm and the name it was renamed from.
  check('a card written with a rhythm of its own keeps it, and the name it had', L(() => { const d = D0(); d.rhyOn = true; d.rhy = { len: 4, hits: [6, 0], stac: true }; const c = draftEnv(d, 0, { id: 'k', chord: 'G/B', was: 'G' }); return [c.rhy, c.was, c.chord]; }),
    [{ len: 4, hits: [0, 6], stac: true }, 'G', 'G/B']);
  check('..."like the other chords" keeps none', L(() => { const d = D0(); d.rhyOn = false; d.rhy = { len: 4, hits: [0] }; return draftEnv(d, 0, null).rhy; }), null);

  // The wiring.
  const paint = fnSrc('_ccPaint') || '', card2 = fnSrc('_ccCardHtml') || '', edit2 = fnSrc('_ccEditHtml') || '', book2 = fnSrc('_ccBookHtml') || '', seq2 = fnSrc('_ccSeqHtml') || '', click2 = fnSrc('_ccOnClick') || '';
  check('the sheet is wide in the editor, on a card (its keyboard C2 to C6), and with the chords drawn', /if \(bd\) bd\.classList\.toggle\('cc-wide', _ccS\.view === 'edit' \|\| _ccS\.view === 'card' \|\| _ccS\.view === 'pass' \|\| _ccS\.view === 'pedit' \|\| _ccS\.view === 'score' \|\| _ccView\(\) !== 'chips'\);/.test(paint));
  const css2 = (SRC.match(/<style id="cc-css">[^]*?<\/style>/) || [''])[0];
  check('...its width on a desk, past the songbook sheet\'s own 460px, every octave of the keyboard in it',
    /@media \(min-width: 821px\) \{\s*\.cc-sheet\.cc-wide \.sbm-sheet \{ width: min\(1100px, calc\(100vw - 32px\)\); max-width: none; \}\s*\.cc-sheet\.cc-wide \.cc-kb\.is-edit \{ min-width: calc\(var\(--cc-w\) \* 26px\); \}/.test(css2) &&
    SRC.indexOf('width: min(460px, 92vw)') > -1 && SRC.indexOf('width: min(460px, 92vw)') < SRC.indexOf('<style id="cc-css">'));
  check('...the hint to scroll the keyboard only where it does not fit', /\.cc-sheet\.cc-wide \.cc-hint__narrow \{ display: none; \}/.test(css2) && /<span class="cc-hint__narrow"> Scroll sideways/.test(edit2));
  check('the card and the editor each have the rename, its panel under their head', /_ccRenBtn\(\) \+ '<div class="cc-where">'[^]*?_ccRenHtml\(\) \+ _ccScStripHtml\(/.test(card2) && /_ccRenBtn\(\) \+ '<div class="cc-where">'[^]*?_ccRenHtml\(\) \+/.test(edit2));
  check('In context and the song\'s chords offer the pictures and the playing settings', /_ccViewHtml\(\) \+/.test(card2) && /_ccPlayHtml\(\) \+ '<\/div>';/.test(card2) && /_ccViewHtml\(\);/.test(book2) && /html \+= _ccPlayHtml\(\) \+ '<\/div>';/.test(book2));
  check('...a sequence too', /html \+= _ccViewHtml\(\);/.test(seq2) && /'data-cc-act="big" data-seq="' \+ i \+ '"'/.test(seq2));
  check('a line or a section is played at the tempo and rhythm chosen, heard as drawn', /_ccRun\(toks\.map\(function\(t\) \{ return _ccItemFor\(cards, t, steps, pv\); \}\), _ccPlayOpt\(\), b\.getAttribute\('data-cc-run'\)\);/.test(click2));
  check('...a sequence at its own speed', /_ccRun\(_ccSeqItems\(q0, _ccView\(\)\), _ccSeqOpt\(q0\)/.test(click2) && /_ccRun\(_ccSeqItems\(S\.seq, _ccView\(\)\), _ccSeqOpt\(S\.seq\), 'seq'\);/.test(click2));
  check('the editor asks a card\'s rhythm', /html \+= _ccRhyHtml\(D\);/.test(edit2));
  check('Enter renames; Escape puts the panel away without closing the card', /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); _ccRename\(\); return; \}/.test(fnSrc('_ccOnKey') || '') && /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\);/.test(fnSrc('_ccOnKey') || ''));
  check('the pulse and the pictures\' lift stop for reduced motion', /prefers-reduced-motion[^]*?\.cc-dg\.is-hit, \.cc-sc\.is-hit, \.cc-chip\.is-hit, \.cc-step\.is-hit \{ animation: none; \}/.test(css2));

  section('7c. the card\'s keyboard C2 to C6, bigger pictures, a chord large (2026-12-18)');
  // The operator (2026-12-18), the card's keyboard marked "C2 to C6", the
  // pictures "make bigger by 10px", and "tapping on individual opens a big
  // card" -- nearly the whole screen, closed by X, Back or a tap outside,
  // for the guitar too.
  const fullRange = L(() => new Function('C', `function _ccL() { return C; }\n${fnOrStub('_ccFullRange')}\nreturn _ccFullRange;`)(C));
  check('the card\'s keyboard is C2 to C6 whatever the chord', L(() => [fullRange([41, 57, 60, 65]), fullRange([60, 64, 67]), fullRange([])]), [[36, 84], [36, 84], [36, 84]]);
  check('...wider only for a note past it, to the C beyond', L(() => fullRange([30, 90])), [24, 96]);

  const bigEnv = (opts) => {
    const o = opts || {};
    const ctx = { played: [], hist: [], wrote: [], win: [], doc: [], els: {}, stopped: 0, hstate: null };
    const mk = () => {
      const e = { attrs: {}, innerHTML: '', on: {}, removed: false,
        setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; },
        addEventListener(tp, f) { this.on[tp] = f; },
        querySelector(sel) { return sel === '.ccb__card' ? { focus() {} } : null; },
        remove() { this.removed = true; if (ctx.els[this.id] === this) delete ctx.els[this.id]; } };
      return e;
    };
    const tiles = (o.toks || []).map((tk, i) => ({
      attrs: Object.assign(o.seq ? { 'data-seq': String(i) } : { 'data-spot': tk.spot }), isConnected: true, focus() {},
      getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k]; },
      querySelector(sel) { return sel === '.cc-dg__w' ? { textContent: (o.words || [])[i] || '' } : null; },
      closest(sel) { return sel === '.cc-dgrow' ? row : null; }
    }));
    const row = { querySelectorAll() { return tiles; } };
    const history = { get state() { return ctx.hstate; }, pushState(s) { ctx.hstate = s; ctx.hist.push('push'); }, back() { ctx.hist.push('back'); ctx.hstate = null; } };
    const window = { history: history, addEventListener(tp) { ctx.win.push('+' + tp); }, removeEventListener(tp) { ctx.win.push('-' + tp); } };
    const document = {
      createElement() { return mk(); }, getElementById(id) { return ctx.els[id] || null; },
      body: { appendChild(e) { ctx.els[e.id] = e; } },
      addEventListener(tp) { ctx.doc.push('+' + tp); }, removeEventListener(tp) { ctx.doc.push('-' + tp); }
    };
    const fns = new Function('C', 'ctx', 'o', 'window', 'document', 'history', 'SPOTS', `
      var _ccS = { sid: 's', base: 'b', seq: o.seqObj || null };
      function _ccL() { return C; }
      function _ccSongOf() { return {}; }
      function _ccSteps() { return 0; }
      function _ccShown(c) { return c; }
      function _ccBook() { return C.book({ cards: o.cards || [] }); }
      function _ccSpotsOf() { return SPOTS; }
      function _ccSheetOf() { return { rows: o.rows || [], spots: SPOTS }; }
      function _ccView() { return o.view || 'keys'; }
      function _ccPlayNotes(n, k, s) { ctx.played.push([k, s, n.length > 0]); }
      function _ccCustomise(tok) { ctx.wrote.push(tok); }
      function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
      ${fnOrStub('_ccFind')}
      ${fnOrStub('_ccBlack')}
      ${fnOrStub('_ccKeysHtml')}
      ${fnOrStub('_ccHandsHtml')}
      ${fnOrStub('_ccKeysRange')}
      ${fnOrStub('_ccGuitarHtml')}
      ${fnOrStub('_ccFretBase')}
      ${fnOrStub('_ccDiagOf')}
      var _ccBigS = null, _ccBigTouch = null;
      ${fnOrStub('_ccLyricOf')}
      ${fnOrStub('_ccWordAt')}
      ${fnOrStub('_ccOrd')}
      ${fnOrStub('_ccBigSong')}
      ${fnOrStub('_ccBigLineHtml')}
      ${fnOrStub('_ccBigItem')}
      ${fnOrStub('_ccBigData')}
      ${fnOrStub('_ccBigOpen')}
      ${fnOrStub('_ccBigPaint')}
      ${fnOrStub('_ccBigPlay')}
      ${fnOrStub('_ccBigStep')}
      ${fnOrStub('_ccBigClick')}
      ${fnOrStub('_ccBigKey')}
      ${fnOrStub('_ccBigSwipe')}
      ${fnOrStub('_ccBigPop')}
      ${fnOrStub('_ccBigClose')}
      return { open: _ccBigOpen, click: _ccBigClick, key: _ccBigKey, swipe: _ccBigSwipe, pop: _ccBigPop, close: _ccBigClose, state: function() { return _ccBigS; } };`)(C, ctx, o, window, document, history, o.spots || []);
    Object.assign(ctx, fns, { tiles: tiles });
    ctx.box = () => ctx.els.ccBig || null;
    ctx.html = () => (ctx.box() || {}).innerHTML || '';
    ctx.btn = (act, v) => ({ disabled: false, getAttribute(k) { return k === 'data-ccb' ? act : k === 'data-v' ? v : null; }, closest() { return this; } });
    ctx.ev = (key) => ({ key: key, preventDefault() {}, stopImmediatePropagation() { ctx.stopped++; } });
    return ctx;
  };
  const line1 = (SC[0] && SC[0].tokens) || [];
  // Every chord of the song, line after line (2026-12-18: "the next button
  // also allows to play the subsequent line chords - all the way to the end").
  const ALL = SC.reduce((n, s) => n + s.tokens.length, 0);
  const B1 = L(() => bigEnv({ toks: line1, spots: SC, rows: C.rowsOf(CTX, isLine), words: ['Long', 'Bethlehem', 'Holy', 'say'] }));
  if (B1) {
    B1.open(B1.tiles[1]);
    check('a tap on a picture opens it large, at that chord of the whole song, and sounds it', L(() => [!!B1.box(), B1.state().items.length, B1.state().i, B1.played]), [true, ALL, 1, [['piano', 'block', true]]]);
    check('...named large, with the word it is played on, its section and its place in the song', L(() => [/<div class="ccb__name">Bb<\/div>/.test(B1.html()), new RegExp('on \u201cBethlehem\u201d \u00b7 Verse 1 \u00b7 2 of ' + ALL).test(B1.html())]), [true, true]);
    check('...the line it is played in, its word marked', L(() => (B1.html().match(/<div class="ccb__line">[^]*?<\/div>/) || [''])[0]), '<div class="ccb__line">Long time ago in <b>Bethlehem,</b> so the Holy Bible say,</div>');
    check('...a keyboard round its notes, Play, one note at a time, and the way to write it', L(() => [/class="cc-kb"/.test(B1.html()), /data-ccb="play"/.test(B1.html()), /data-ccb="arp"/.test(B1.html()), /Write how this Bb is played/.test(B1.html())]), [true, true, true, true]);
    check('...a history entry of its own, so the device\'s Back closes it', L(() => [B1.hist, B1.hstate, B1.win.indexOf('+popstate') > -1]), [['push'], { ccBig: true }, true]);
    B1.click({ target: B1.btn('next') });
    check('the next chord: its name, its place, its sound', L(() => [/<div class="ccb__name">C<\/div>/.test(B1.html()), new RegExp('3 of ' + ALL).test(B1.html()), B1.played.length]), [true, true, 2]);
    B1.key(B1.ev('ArrowRight'));
    check('...the arrow keys too; on a line\'s last chord the next arrow says it goes on to the next line', L(() => [B1.state().i, B1.played.length, /class="ccb__nav is-across" data-ccb="next" aria-label="The next chord, on the next line"/.test(B1.html()), /data-ccb="next"[^>]*disabled/.test(B1.html())]), [3, 3, true, false]);
    B1.key(B1.ev('ArrowRight'));
    check('...and on it goes into the next line, said, its words shown', L(() => [B1.state().i, /<span class="ccb__lnnew">Next line<\/span>/.test(B1.html()), /on \u201cMary's\u201d/.test(B1.html()), /<b>Mary's<\/b> boy child/.test(B1.html())]), [4, true, true, true]);
    B1.swipe({ type: 'touchstart', changedTouches: [{ clientX: 100, clientY: 300 }] }); B1.swipe({ type: 'touchend', changedTouches: [{ clientX: 320, clientY: 310 }] });
    check('...and a swipe: right to left is the next, left to right the one before', L(() => [B1.state().i, /ccb__lnnew/.test(B1.html())]), [3, false]);
    B1.click({ target: B1.btn('tab', 'guitar') });
    check('the guitar: its chord box, the strings named, heard as a guitar', L(() => [/class="cc-gb"/.test(B1.html()), /<div class="ccb__str"/.test(B1.html()), B1.played[B1.played.length - 1][0]]), [true, true, 'guitar']);
    B1.open(B1.tiles[0]);
    check('opened again while open: no second history entry', B1.hist, ['push']);
    const stop0 = B1.stopped;
    B1.key(B1.ev('Escape'));
    check('Escape closes it, and only it (the card under it stays)', L(() => [B1.box(), B1.stopped === stop0 + 1, B1.hist, B1.win.indexOf('-popstate') > -1, B1.doc.indexOf('-keydown') > -1]), [null, true, ['push', 'back'], true, true]);
  }
  const B2 = L(() => bigEnv({ toks: line1, spots: SC, rows: C.rowsOf(CTX, isLine) }));
  if (B2) {
    B2.open(B2.tiles[0]); B2.pop();
    check('the device\'s Back closes it, and goes back no further', L(() => [B2.box(), B2.hist]), [null, ['push']]);
    B2.open(B2.tiles[0]); B2.click({ target: B2.box() });
    check('a tap outside it closes it', L(() => [B2.box(), B2.hist.slice(-1)[0]]), [null, 'back']);
    B2.open(B2.tiles[0]); B2.click({ target: B2.btn('close') });
    check('...and its X', B2.box(), null);
    B2.open(B2.tiles[2]); B2.click({ target: B2.btn('write') });
    check('Write how it is played: it closes and the editor opens on that chord', L(() => [B2.box(), B2.wrote]), [null, [{ spot: line1[2].spot, chord: 'C' }]]);
    // To the song's last chord, and no further.
    B2.open(B2.tiles[0]);
    for (let k = 0; k < ALL + 3; k++) B2.key(B2.ev('ArrowRight'));
    check('all the way to the end of the song, the last chord in the Bridge, and no further', L(() => [B2.state().i, new RegExp(ALL + ' of ' + ALL).test(B2.html()), /Bridge/.test(B2.html()), /data-ccb="next"[^>]*disabled/.test(B2.html())]), [ALL - 1, true, true, true]);
    B2.close();
  }
  const B3 = L(() => bigEnv({ toks: [{ t: 0, col: 0, chord: 'Xq', spot: 'nope' }], spots: [{ row: 0, line: 'x', tokens: [{ t: 0, col: 0, chord: 'Xq', spot: 'nope' }] }], view: 'guitar' }));
  if (B3) { B3.open(B3.tiles[0]); check('a chord with no guitar shape says so', /No guitar shape for Xq yet/.test(B3.html())); }
  const B4 = L(() => bigEnv({ toks: [{}, {}], seq: true, seqObj: { steps: [{ c: 'G', card: '' }, { c: 'D', card: '' }] } }));
  if (B4) {
    B4.open(B4.tiles[1]);
    check('a sequence\'s chord: its step, no way to write a spot it does not have', L(() => [/step 2 \u00b7 2 of 2/.test(B4.html()), /data-ccb="write"/.test(B4.html())]), [true, false]);
  }

  // The wiring.
  const card3 = fnSrc('_ccCardHtml') || '', click3 = fnSrc('_ccOnClick') || '', book3 = fnSrc('_ccBookHtml') || '', line3 = fnSrc('_ccLineHtml') || '';
  check('the card\'s keyboard, and a plain chord\'s, are C2 to C6', /var r = _ccFullRange\(keysN\);/.test(card3) && /pr = _ccFullRange\(plain\)/.test(card3));
  check('a picture in the line, the song\'s sections and a sequence opens the chord large', /'data-cc-act="big" data-spot="' \+ escapeHtml\(sg\.spot\) \+ '"'/.test(line3) && /'data-cc-act="big" data-spot="' \+ escapeHtml\(t\.spot\) \+ '"'/.test(book3) && /else if \(act === 'big'\) _ccBigOpen\(b\);/.test(click3));
  check('closing the card closes the chord large over it', /function _ccClosed\(\) \{\s*_ccFs\(false\);\s*_ccBigClose\(\);/.test(fnSrc('_ccClosed') || ''));
  const css3 = (SRC.match(/<style id="cc-css">[^]*?<\/style>/) || [''])[0];
  check('the pictures a quarter bigger (2026-12-22), then the keys 15% wider and the words 15% bigger: 313px wide, the keyboard 110px tall, the name 37px, the words 20 and 23px, the guitar boxes 27px', /\.cc \.cc-dg \{[^}]*gap: 8px; width: 313px; padding: 16px 12px;/.test(css3) && /\.cc-dg \.cc-kbwrap--read \.cc-kb \{ height: 110px; min-width: 0; \}/.test(css3) && /\.cc-dg__n \{ font: 700 37px\/1/.test(css3) && /\.cc-dg__notes \{ font-size: 20px;/.test(css3) && /font: italic 23px\/1\.2/.test(css3) && /--cc-gw: 27px; --cc-gh: 27px;/.test(css3));
  check('...and on a phone, two a row (it was three), the keyboard 96px, the name 32px: room for the names on the keys', /\.cc \.cc-dg \{ width: calc\(\(100% - 10px\) \/ 2\); padding: 10px 5px; \}/.test(css3) && /\.cc-dg \.cc-kbwrap--read \.cc-kb \{ height: 96px; \}/.test(css3) && /  \.cc-dg__n \{ font-size: 32px; \}\s*\.cc-dg__notes \{ font-size: 16px; \}\s*\.cc-dg__w \{ font-size: 18px; \}/.test(css3));

  // 2026-12-22: the note names bold on the keys, and which hand plays which
  // note -- "The chords (up to 4 notes) on the higher octave should be right
  // hand while the bass note(s) much lower is the left".
  console.log('\n7d. which hand plays which note, the names on the keys (2026-12-22)');
  const HD = (ns) => L(() => { const h = C.hands(ns); return [h.left, h.right]; });
  check('a card of six notes: the bass two to the left hand, the four on top to the right (the operator\'s F)', HD([41, 48, 57, 60, 65, 69]), [[41, 48], [57, 60, 65, 69]]);
  check('...the right hand at most four notes, all within an octave of the highest', HD([43, 46, 48, 55, 58, 60, 70]), [[43, 46, 48, 55], [58, 60, 70]]);
  check('...four, though more lie within the octave', HD([40, 60, 62, 64, 67, 69, 71]), [[40, 60, 62], [64, 67, 69, 71]]);
  check('a plain chord: its bass to the left hand, the chord to the right', L(() => ['C', 'G', 'E', 'Bb'].map(n => { const v = C.voicing(n), h = C.hands(v); return [h.left.length, h.right.length, h.left[0] === v[0]]; })), [[1, 3, true], [1, 3, true], [1, 3, true], [1, 3, true]]);
  check('...one whose bass is within the octave still gives the bass to the left hand', HD([51, 55, 58, 63]), [[51], [55, 58, 63]]);
  check('one note, or two close together, are the right hand\'s; each note once, low to high', [HD([60]), HD([64, 60]), HD([60, 60, 64, 67])], [[[], [60]], [[], [60, 64]], [[60], [64, 67]]]);
  check('nothing to play, nothing to split', HD([]), [[], []]);
  const kbFns = L(() => new Function('C', `
    function _ccL() { return C; }
    function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    ${fnOrStub('_ccBlack')}
    ${fnOrStub('_ccKeysHtml')}
    ${fnOrStub('_ccHandsHtml')}
    ${fnOrStub('_ccTileRange')}
    ${fnOrStub('_ccTileHtml')}
    return { keys: _ccKeysHtml, hands: _ccHandsHtml, tile: _ccTileHtml };`)(C));
  const keyOf = (html, m) => (html.match(new RegExp('<span class="cc-k [^"]*" data-m="' + m + '"[^>]*><span class="cc-k__n">([^<]*)</span>')) || []);
  const kH = L(() => kbFns.keys([41, 48, 57, 60, 65, 69], 40, 72, false, false, { hands: true, bare: true })) || '';
  check('a small picture: each key played marked for its hand, named without its octave', L(() => [41, 48, 57, 60, 65, 69].map(m => { const k = keyOf(kH, m); return [/is-on is-lh/.test(k[0] || '') ? 'L' : /is-on is-rh/.test(k[0] || '') ? 'R' : '?', k[1]]; })),
    [['L', 'F'], ['L', 'C'], ['R', 'A'], ['R', 'C'], ['R', 'F'], ['R', 'A']]);
  check('...a black key too, and a key not played says nothing of a hand', L(() => { const h = kbFns.keys([46, 58, 62, 65], 40, 72, true, false, { hands: true, bare: true }); return [/is-on is-lh/.test(keyOf(h, 46)[0] || ''), keyOf(h, 46)[1], /is-lh|is-rh/.test(keyOf(h, 47)[0] || 'x')]; }), [true, 'Bb', false]);
  check('the card\'s own keyboard to write on marks no hands, and names keep their octave', L(() => { const h = kbFns.keys([41, 57], 40, 72, false, true, { hands: true, bare: true }); return [/is-lh|is-rh/.test(h), /aria-label="F2"/.test(h)]; }), [false, true]);
  check('without being asked, a keyboard is as it was', L(() => { const h = kbFns.keys([41, 57], 40, 72, false, false); return [/is-lh|is-rh/.test(h), /<span class="cc-k__n">F2<\/span>/.test(h)]; }), [false, true]);
  const hl = L(() => kbFns.hands([41, 48, 57, 60, 65, 69], false, true)) || '';
  check('under it: "Left hand" and its notes, then "Right hand" and its, low to high', hl.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 'Left hand F C Right hand A C F A');
  check('...each a chip in its hand\'s colour', [/<span class="cc-hand cc-hand--l">Left hand<\/span>/.test(hl), /<span class="cc-hand cc-hand--r">Right hand<\/span>/.test(hl)], [true, true]);
  check('...no left hand line when the left hand has nothing', L(() => /Left hand/.test(kbFns.hands([60, 64], false, true))), false);
  const tile = L(() => kbFns.tile({ shown: 'F', card: true, frets: null, notes: [41, 48, 57, 60, 65, 69] }, 'keys', 'line:0', '', 'Long')) || '';
  check('a picture of the line: the hands on its keys and under them', [/is-on is-lh/.test(tile), /is-on is-rh/.test(tile), /<span class="cc-dg__notes"><span class="cc-hands">/.test(tile)], [true, true, true]);
  check('...a guitar picture keeps its notes as a list (hands are for the keys)', L(() => /cc-hands/.test(kbFns.tile({ shown: 'C', card: false, frets: [-1, 3, 2, 0, 1, 0], notes: [] }, 'guitar', 'x', '', ''))), false);
  if (B1) { B1.open(B1.tiles[1]); check('the chord large: its keys by hand, and the hands under them', L(() => [/is-on is-rh/.test(B1.html()), /class="cc-hand cc-hand--r">Right hand</.test(B1.html()), /Low to high/.test(B1.html())]), [true, true, false]); }
  check('the card\'s own Keys and its plain chord: the same hands', /_ccKeysHtml\(keysN, r\[0\], r\[1\], flats, false, \{ hands: true \}\) \+ '<\/div>' \+ _ccNotesLine\(keysN, flats, true\)/.test(SRC) && /_ccKeysHtml\(plain, pr\[0\], pr\[1\], flats, false, \{ hands: true \}\) \+ '<\/div>' \+ _ccNotesLine\(plain, flats, true\)/.test(SRC));
  check('the left hand blue, the right the card\'s teal; the names bold on the small pictures, only on the keys played',
    [/\.cc-k--w\.is-on\.is-lh \{ background: #bcd4ff; border-color: #2f5fb3; \}/.test(css3), /\.cc-k--b\.is-on\.is-lh \{ background: #2f5fb3; \}/.test(css3),
     /\.cc-dg \.cc-k:not\(\.is-on\) \.cc-k__n \{ display: none; \}/.test(css3), /\.cc-dg \.cc-k__n \{ bottom: 5px; font-size: 14px; font-weight: 800;/.test(css3), !/\.cc-dg \.cc-k__n \{ display: none; \}/.test(css3)],
    [true, true, true, true, true]);
  check('a black key played names itself in white, whichever hand', /\.cc-k--b\.is-on \.cc-k__n, \.cc-k--b\.is-on\.is-lh \.cc-k__n \{ color: #fff; \}/.test(css3));
  check('...and on a small picture or the chord large, just under the key in its hand\'s colour, 13px (19.5px large)', /\.cc-dg \.cc-k--b \.cc-k__n \{ top: calc\(100% \+ 3px\); bottom: auto;[^}]*font-size: 13px;/.test(css3) && /\.ccb \.cc-k--b \.cc-k__n \{ top: calc\(100% \+ 6px\); bottom: auto;[^}]*font-size: clamp\(12px, 1\.84vw, 19\.5px\);/.test(css3) && /\.cc-dg \.cc-k--b\.is-on \.cc-k__n, \.ccb \.cc-k--b\.is-on \.cc-k__n \{ color: #04756f; \}\s*\.cc-dg \.cc-k--b\.is-on\.is-lh \.cc-k__n, \.ccb \.cc-k--b\.is-on\.is-lh \.cc-k__n \{ color: #1d4690; \}/.test(css3));
  check('the chord large\'s black keys 15% wider, placed by the same share', /\.ccb \.cc-kb \{ --cc-bw: \.69; \}/.test(css3) && /\.cc-k--b \{ width: calc\(var\(--cc-bw, 0\.6\) \* 100% \/ var\(--cc-w\)\);/.test(SRC) && /' - var\(--cc-bw, 0\.6\) \* 50% \/ ' \+ W \+ '\)"><span class="cc-k__n">/.test(SRC));
  check('...the names on its keys and the notes under it 15% bigger', /\.ccb \.cc-k__n \{ bottom: 10px; font-size: clamp\(11\.5px, 1\.84vw, 19\.5px\); \}/.test(css3) && /\.ccb__notes \{[^}]*font-size: clamp\(21px, 3vw, 30px\);/.test(css3));
  check('a chord of the sheet goes on through the whole song; a sequence\'s through its own steps', /var all = el\.getAttribute && el\.getAttribute\('data-spot'\) \? _ccBigSong\(el\.getAttribute\('data-spot'\)\) : null;/.test(fnSrc('_ccBigOpen') || '') && /closest\('\.cc-dgrow'\)/.test(fnSrc('_ccBigOpen') || ''));
  check('the chord large is nearly the whole screen, over the card', /\.ccb \{ position: fixed; inset: 0; z-index: 3900;/.test(css3) && /width: min\(1320px, 100%\); min-height: min\(88vh, 100%\);/.test(css3) && /\.sbm-sheet-backdrop \{\s*position: fixed; inset: 0; z-index: 3790;/.test(SRC));
  check('the chord large 0.68 on a desk or a tablet (a fifth, then 15% more, smaller), by a transform (every browser alike); a phone keeps the whole screen', /@media \(min-width: 821px\) \{ \.ccb__card \{ transform: scale\(\.68\); \} \}/.test(css3) && !/\.ccb__card \{[^}]*\bzoom:/.test(css3));
  check('...centred by auto margins, so a tall one scrolls from its top on a phone', /\.ccb__card > \.ccb__head \{ margin-top: auto; \}/.test(css3) && !/\.ccb__card \{[^}]*justify-content: center/.test(css3));

  section('8. the wiring');
  const bind = fnSrc('_sbmDblBind') || '';
  check('one tap on the words goes to the chord card', /root\.addEventListener\('click', function\(e\) \{ _ccClick\(e\); \}\);/.test(bind));
  check('a hold that fired is noted, so its lift is no tap', /var held = _sbmHoldEnd\(true\);\s*if \(held\) _ccHeldAt = Date\.now\(\);/.test(bind));
  check('the sheet\'s chords are marked after every render', /: head \+ html;\s*setTimeout\(_ccDecorate, 30\);/.test(fnSrc('_sbmRender') || ''));
  check('closing the sheet any way forgets the card and stops the sound', /if \(el && el\.__cc\) _ccClosed\(\);/.test(SRC) && /function _ccClosed\(\) \{[^]*?_ccStop\(\);[^]*?_ccS = null;/.test(fnSrc('_ccClosed') || ''));
  check('More offers the chord cards', /rows\.push\(\['fa-guitar', 'Chord cards[^']*', 'WO\.sbmChordBook\(\)'/.test(fnSrc('sbmMore') || ''));
  check('...exported', /sbmChordBook: sbmChordBook/.test(SRC));
  check('Practice Tracks names a chord\'s take by its card', /if \(rec\.section && _ccL\(\)\.takeOf\(rec\.section\)\) return _ccTakeWhere\(rec\.section, song\);/.test(fnSrc('_sbmTakeWhere') || ''));
  check('the recorder\'s "Take saved" names it too', /showToast\('Take saved \\u2014 ' \+ \(R\.secName \? R\.secName\(section\)/.test(SRC) && /R\.secName = function\(sec\)/.test(fnSrc('_sbRecHooks') || ''));
  check('a take is recorded by the line and section recorder, under its tag', /R\.toggleSection\(rec, _ccL\(\)\.takeKey\(kind, id\), 'instrumental', label\);/.test(fnSrc('_ccRecord') || ''));
  const fp = fnSrc('_sbmLiveFingerprint') || '', chk = fnSrc('_sbmLiveCheck') || '', diff = fnSrc('_sbmLiveDiff') || '';
  check('another device\'s cards: read with the songs and hashed apart', /chordBook:display_style->chordBook/.test(fp) && /chords: _sbmHash\(_ccLiveOf\(d\)\)/.test(fp));
  check('...taken in quietly, never the change banner', /fp\.chords !== L\.seen\.chords\) \{[^]*?_ccAdopt\(fp\.chordRows\);/.test(chk) && !/chords/.test(diff));
  check('a write goes through the fresh read of display_style', /return _sbRecDsWrite\(base, function\(ds\)/.test(fnSrc('_ccWrite') || ''));
  const css = (SRC.match(/<style id="cc-css">[^]*?<\/style>/) || [''])[0];
  check('the styles: a chord with a card is underlined, dotted', /\.sbv-ch\.cc-has,[^{]*\.cc-mk \{ text-decoration: underline dotted/.test(css));
  check('...a serif chord takes a tap a little beyond its letters', /\.sbv-ch::before \{ content: ''; position: absolute; inset: -4px -6px; \}/.test(css));
  check('...the recording pulse stops for reduced motion', /prefers-reduced-motion[^]*?\.cc-mic\.is-recording \{ animation: none; \}/.test(css));
  const cardH = fnSrc('_ccCardHtml') || '';
  check('the card shows its line and its section through them', /_ccLineHtml\(here\.line, _ccLyricOf\(sheet\.rows, here\.line\.row\)/.test(cardH) && /_ccSecHtml\(sheet, here\.line,/.test(cardH));
  check('...the section lit in the order it plays', /secToks\.forEach\(function\(t, k\) \{ secIdx\[t\.spot\] = k; \}\);/.test(cardH) && /'sec:' \+ \(sg\.spot in secIdx/.test(cardH));
  check('...and says how to use them', /Tap a chord to hear it · double-tap it to write how it is played/.test(cardH));
  check('the book\'s chords take the same taps', /class="cc-chip cc-chip--tap[^]*?data-cc-act="chip" data-spot="' \+ escapeHtml\(t\.spot\)/.test(fnSrc('_ccBookHtml') || ''));
  check('Shift and Enter on a chord writes it', /e\.key === 'Enter' && e\.shiftKey && t && t\.getAttribute && t\.getAttribute\('data-cc-act'\) === 'chip'[^]*?_ccCustomise\(f\.tok\);/.test(fnSrc('_ccOnKey') || ''));
  check('a view opened from further down opens at its top', /sheet\.scrollTop = _ccS\.toTop \? 0 : top;\s*_ccS\.toTop = false;/.test(fnSrc('_ccPaint') || ''));
  check('the editor says which chord and where', /'<div class="cc-head cc-head--edit"><div class="cc-name">' \+ escapeHtml\(shown\)[^]*?_ccWhere\(f0\)/.test(fnSrc('_ccEditHtml') || ''));
  check('the card is taller: 94% of a phone, the screen less 32px on a desk', /\.cc-sheet \.sbm-sheet \{ max-width: 640px; margin: 0 auto; max-height: 94vh; max-height: 94dvh; \}/.test(css) &&
    /@media \(min-width: 821px\) \{ \.cc-sheet \.sbm-sheet \{ max-height: calc\(100vh - 32px\); max-height: calc\(100dvh - 32px\); \} \}/.test(css));
  check('...beating the sheet\'s own 84vh, which comes first', SRC.indexOf('max-height: 84vh; border-radius: 18px;') > -1 && SRC.indexOf('max-height: 84vh; border-radius: 18px;') < SRC.indexOf('<style id="cc-css">'));
  check('a chord over its words keeps the words\' spaces and wraps between chords', /\.cc-ln \{ display: flex; flex-wrap: wrap;/.test(css) && /\.cc-sw \{ white-space: pre-wrap; \}/.test(css));
  check('...a chord there takes a double tap without the page zooming', /\.cc \.cc-sc \{[^}]*touch-action: manipulation;/.test(css));
  check('no regex lookbehind in the engine (Safari before 16.4)', ENGINE && !/\(\?<[=!]/.test(ENGINE));

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
