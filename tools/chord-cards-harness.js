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
check('nothing stored is an empty book', L(() => C.book(null)), { cards: [], seqs: [] });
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
    function _ccPlayNotes(n, k, s) { ctx.played.push(k); }
    function _ccCustomise(tok) { ctx.wrote.push(tok.chord); }
    ${fnOrStub('_ccOnClick')}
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
