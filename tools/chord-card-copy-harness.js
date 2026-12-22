'use strict';
// Regression harness: a chord's tailored notes travel when it is copied
// (2026-12-22).
//
// WHY THIS EXISTS
// The operator: "when copying and pasting a chord from an earlier part with an
// already tailored (adjusted) chord, copying that chord will retain its notes
// and when transposed, those notes will be transposed as well". Asked, both
// ways to copy, and the notes moving with the song's key (as cards already do).
// A card is made for one place (a spot: section, words, which chord), so a
// chord copied to another place came back plain.
//
// So this checks, by running the shipped code:
//   1. the engine: a card copied to a new place keeps its notes, frets, key,
//      style, rhythm and words; which pasted chords take which copied card;
//   2. the card: Copy these notes, Paste them on another of the same chord --
//      the card already there takes them in place, else a new one; Undo;
//   3. the words: a copy in the Songbook's Lyrics & Chords editor remembers
//      the copied chords' cards (in the words' key, whatever key is shown); a
//      paste of what was copied marks it; Save gives each pasted chord a copy;
//   4. the wiring: the editor's copy, cut and paste, the Songbook's save.
//
// USAGE
//   node tools/chord-card-copy-harness.js [path/to/file.html] [--expect-broken]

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
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };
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
const fnOrStub = (name, indent) => fnSrc(name, indent) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: a copied chord does not keep its notes');
  check('ABSENT: the card copy', /function cardCopy\(src, o\)/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

// The engine, run as the page runs it.
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const G = { window: {}, Math, Float32Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt };
vm.createContext(G);
vm.runInContext(PRE, G);
try { vm.runInContext(ENGINE, G); } catch (e) { console.log('  the engine did not run: ' + e.message); }
const C = G.window.lhcChords;
const J = (x) => JSON.parse(JSON.stringify(x));

// A song: Verse 1, then the Chorus; one tailored Em on Verse 1's first line.
const WORDS = ['[Verse 1]', 'Em      C    B7', 'Come and see the newborn King', '', '[Chorus]', 'G       D', 'Glory in the highest'];
const SPOT = 'verse 1#1|comeandseethenewbornking#1/0';
const EM = { id: 'cc1', chord: 'Em', at: SPOT, all: false, inst: 'keys', notes: [40, 52, 55, 59, 64], frets: [0, 2, 2, 0, 0, 0], step: 0, style: 'up',
  rhy: { len: 2, hits: [0, 2], stac: false }, memo: 'Bass on the low E', by: 'Ada', when: '2026-12-20T10:00:00Z' };

section('1. the engine');
const cp = T(() => J(C.cardCopy(EM, { at: 'chorus#1|x#1/0', chord: 'Em', by: 'Ben', when: '2026-12-22T09:00:00Z', id: 'cc2' })));
check('a card copied to another place keeps its notes, frets, key, style, rhythm and words', cp && [cp.notes, cp.frets, cp.step, cp.style, cp.rhy && cp.rhy.hits, cp.memo],
  [[40, 52, 55, 59, 64], [0, 2, 2, 0, 0, 0], 0, 'up', [0, 2], 'Bass on the low E']);
check('...with its own id, place, chord and maker; for that place only', cp && [cp.id, cp.at, cp.all, cp.chord, cp.by, cp.when], ['cc2', 'chorus#1|x#1/0', false, 'Em', 'Ben', '2026-12-22T09:00:00Z']);
check('...and a key written at another key keeps that key, so it moves with the song as the first does', T(() => { const a = C.cardCopy(Object.assign({}, EM, { step: 2, notes: [42, 54, 57, 61, 66] }), { at: 'p' }); return [a.step, C.cardNotes(a, 2, 'keys').join(), C.cardNotes(a, 0, 'keys').join()]; }),
  [2, '42,54,57,61,66', '40,52,55,59,64']);
check('...with no place, it is every such chord; a new id each time', T(() => { const a = C.cardCopy(EM, {}), b = C.cardCopy(EM, {}); return [a.all, a.at, a.id !== b.id && a.id !== EM.id]; }), [true, '', true]);
check('...a renamed card\'s old name does not travel', T(() => 'was' in C.cardCopy(Object.assign({}, EM, { was: 'E-' }), { at: 'p' })), false);
const sp = (lines) => C.spots(C.rowsOf(lines));
const PASTED = WORDS.concat(['', '[Chorus]', 'Em      C    B7', 'Come and see the newborn King']);
const item = { chord: 'Em', line: 'Em      C    B7', k: 0, card: EM };
const pm = (before, after, items) => T(() => C.pasteMatches(sp(before), sp(after), C.rowsOf(after), items).map(m => [m.spot.split('|')[0] + '/' + m.spot.split('/').pop(), m.chord, m.card.id]));
check('a pasted line: its tailored chord at its new place takes the copied card', pm(WORDS, PASTED, [item]), [['chorus#2/0', 'Em', 'cc1']]);
check('...the place it was copied from is not new, and takes nothing', pm(WORDS, WORDS, [item]), []);
check('...a chord of another name on the pasted row takes nothing', pm(WORDS, PASTED, [Object.assign({}, item, { chord: 'G' })]), []);
const two = [item, { chord: 'C', line: 'Em      C    B7', k: 1, card: Object.assign({}, EM, { id: 'cc9', chord: 'C' }) }];
check('...several copied: each pasted chord the one of its row and place', pm(WORDS, PASTED, two), [['chorus#2/0', 'Em', 'cc1'], ['chorus#2/1', 'C', 'cc9']]);
const TYPED = WORDS.concat(['', '[Chorus]', 'Em    G', 'A new line typed']);
check('...several copied: a row nothing was copied from takes nothing (a chord typed is not a paste)', pm(WORDS, TYPED, two), []);
check('...one chord copied goes on that chord wherever it was pasted', pm(WORDS, TYPED, [item]), [['chorus#2/0', 'Em', 'cc1']]);
check('...nothing copied, nothing taken', pm(WORDS, PASTED, []), []);

section('2. the card: Copy these notes, Paste them');
// The card's own functions over a stand-in card view and store.
const cardEnv = (o) => T(() => new Function('C', 'o', `
  var W = { toasts: [], writes: 0, painted: 0, book: o.book };
  var _ccS = o.S, _ccClip = o.clip || null;
  function _ccL() { return C; }
  function _ccShown(c, s) { return c; }
  function _ccSteps() { return 0; }
  function _ccSongOf() { return { id: 'sid' }; }
  function _ccSpotsOf() { return []; }
  function _ccFind() { return o.here || null; }
  function _ccWhere() { return 'Verse 1 · first chord'; }
  function _ccMe() { return 'Ben'; }
  function _ccPaint() { W.painted++; }
  function _ccBook() { return C.book(W.book); }
  function _ccCardNow() { var b = C.book(W.book); return { card: o.S.cardId ? b.cards.filter(function(c) { return c.id === o.S.cardId; })[0] : C.cardFor(b.cards, o.S.spot, o.S.chord), book: b }; }
  function _ccWrite(base, change, kept) { W.writes++; W.book = change(W.book); return kept(C.book(W.book)) ? Promise.resolve(W.book) : Promise.reject(new Error('not kept')); }
  function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function showToast(m, t, opts) { W.toasts.push({ m: m, opts: opts }); }
  ${fnOrStub('_ccClipFor')}
  ${fnOrStub('_ccClipHtml')}
  ${fnOrStub('_ccCopyCard')}
  ${fnOrStub('_ccPasteCard')}
  return { W: W, copy: _ccCopyCard, paste: _ccPasteCard, html: function(card, has) { return _ccClipHtml(card, has, _ccS.chord, 0); }, clip: function() { return _ccClip; }, setClip: function(c) { _ccClip = c; } };`)(C, o));
const settle = () => new Promise(r => setTimeout(r, 0));
(async () => {
  const B = { cards: [EM] };
  const k1 = cardEnv({ book: J(B), S: { sid: 'sid', base: 'song', spot: SPOT, chord: 'Em', cardId: '' }, here: { line: {}, tok: {} } });
  check('a card with notes offers Copy these notes; nothing copied, no Paste', T(() => { const h = k1.html(EM, true); return [/data-cc-act="cc-copy"/.test(h), /cc-paste/.test(h)]; }), [true, false]);
  T(() => k1.copy());
  check('Copy remembers the card, where it was, and says so', T(() => { const c = k1.clip(); return [c.from, c.items.length, c.items[0].card.id, c.items[0].where, /Copied the notes of Em/.test(k1.W.toasts[0].m)]; }), ['card', 1, 'cc1', 'Verse 1 · first chord', true]);
  check('...on the card it came from, Paste is not offered, but what was copied is said', T(() => { const h = k1.html(EM, true); return [/cc-paste/.test(h), /Copied: the notes of Em\. Paste them on another Em\./.test(h)]; }), [false, true]);
  const clip = k1.clip();
  const OTHER = 'chorus#2|comeandseethenewbornking#1/0';
  const k2 = cardEnv({ book: J(B), S: { sid: 'sid', base: 'song', spot: OTHER, chord: 'Em', cardId: '' }, clip: clip });
  check('another Em with no card of its own offers Paste, naming where the notes came from', T(() => (k2.html(null, false).match(/data-cc-act="cc-paste">[^]*?Paste the notes copied from Em \(Verse 1 · first chord\)/) || []).length), 1);
  check('...a G does not', T(() => /cc-paste/.test(cardEnv({ book: J(B), S: { sid: 'sid', base: 'song', spot: OTHER, chord: 'G', cardId: '' }, clip: clip }).html(null, false))), false);
  T(() => k2.paste()); await settle(); await settle();
  const made = k2.W.book.cards.filter(c => c.at === OTHER)[0];
  check('Paste: a card for this Em, with the copied notes, frets, key and style; the first left as it was', made && [made.notes, made.frets, made.step, made.style, made.by, k2.W.book.cards.length, k2.W.book.cards.filter(c => c.id === 'cc1')[0].at], [[40, 52, 55, 59, 64], [0, 2, 2, 0, 0, 0], 0, 'up', 'Ben', 2, SPOT]);
  check('...said, with an Undo, and the card shown', [/This Em now has the copied notes/.test((k2.W.toasts[0] || {}).m), ((k2.W.toasts[0] || {}).opts || {}).action, k2.W.painted > 0], [true, 'Undo', true]);
  T(() => k2.W.toasts[0].opts.onAction()); await settle(); await settle();
  check('...Undo takes the new card off again', k2.W.book.cards.map(c => c.id), ['cc1']);
  // An Em with a card of its own already: it takes the notes, keeping its id (its recordings).
  const OWN = { id: 'cc7', chord: 'Em', at: OTHER, all: false, inst: 'keys', notes: [52, 55, 59], frets: null, step: 0, style: 'block', memo: '', by: 'Cy', when: '2026-12-21T00:00:00Z' };
  const k3 = cardEnv({ book: { cards: [EM, OWN] }, S: { sid: 'sid', base: 'song', spot: OTHER, chord: 'Em', cardId: 'cc7' }, clip: clip });
  T(() => k3.paste()); await settle(); await settle();
  check('an Em with a card of its own takes the notes in place, keeping its id (its recordings stay with it)', T(() => { const c = k3.W.book.cards.filter(x => x.at === OTHER); return [c.length, c[0].id, c[0].notes, c[0].style]; }), [1, 'cc7', [40, 52, 55, 59, 64], 'up']);
  T(() => k3.W.toasts[0].opts.onAction()); await settle(); await settle();
  check('...Undo puts its own notes back', T(() => k3.W.book.cards.filter(x => x.id === 'cc7')[0].notes), [52, 55, 59]);

  section('3. the words: copied in the editor, pasted, saved');
  const wordsEnv = (o) => T(() => new Function('C', 'o', `
    var W = { toasts: [], writes: 0, book: o.book };
    var _ccClip = o.clip || null, _sbEditingSid = o.editing === undefined ? 'sid' : o.editing, currentLyricsMode = o.mode || '__sb__';
    var _sbLyrOpened = { sid: 'sid', steps: o.steps || 0 };
    var songOrderSections = [o.song];
    function _ccL() { return C; }
    function _ccShown(c, s) { return c; }
    function _ccSteps() { return o.steps || 0; }
    function _sbBaseSongId(s) { return 'song'; }
    function _ccBook() { return C.book(W.book); }
    function _ccMe() { return 'Ben'; }
    function _ccRows(song) { return C.rowsOf(String(song.lyrics || '').split('\\n')); }
    function _ccWrite(base, change, kept) { W.writes++; W.book = change(W.book); return kept(C.book(W.book)) ? Promise.resolve(W.book) : Promise.reject(new Error('not kept')); }
    function showToast(m, t, opts) { W.toasts.push(m); }
    ${fnOrStub('sbTransposeToken')}
    ${fnOrStub('sbTransposeChordLine')}
    ${fnOrStub('_ccOrd')}
    ${fnOrStub('_ccWhere')}
    ${fnOrStub('ccClipTake')}
    ${fnOrStub('_ccClipNorm')}
    ${fnOrStub('ccClipPasted')}
    ${fnOrStub('_ccClipLand')}
    return { W: W, take: ccClipTake, pasted: ccClipPasted, land: _ccClipLand, clip: function() { return _ccClip; } };`)(C, o));
  const ED = WORDS.join('\n');
  const at = (s) => ED.indexOf(s);
  const song = { id: 'sid', lyrics: ED };
  const w1 = wordsEnv({ book: J(B), song: song });
  T(() => w1.take({ text: ED, start: at('Em'), end: at('Come and see') + 'Come and see the newborn King'.length, clip: 'Em      C    B7\nCome and see the newborn King' }));
  check('a copy of a line and its chords remembers the tailored chord in it, with its card and where it was', T(() => { const c = w1.clip(); return [c.from, c.items.map(i => [i.chord, i.line, i.k, i.card.id]), /Verse 1/.test(c.items[0].where)]; }),
    ['words', [['Em', 'Em      C    B7', 0, 'cc1']], true]);
  const w1b = wordsEnv({ book: J(B), song: song });
  T(() => w1b.take({ text: ED, start: at('Come and see'), end: at('Come and see') + 4, clip: 'Em\nCome' }));
  check('...a copy of the words alone under it (the editor copies the chords over them too) does the same', T(() => w1b.clip().items.map(i => i.card.id)), ['cc1']);
  const w1c = wordsEnv({ book: J(B), song: song });
  T(() => w1c.take({ text: ED, start: at('Glory'), end: at('Glory') + 5, clip: 'Glory' }));
  check('...a copy with no tailored chord in it remembers nothing', T(() => w1c.clip()), null);
  // The editor shows the song up two (the key sung): its chords are read back into the words' key.
  const SHOWN = WORDS.map(l => C.rowsOf([l])[0].kind === 'chord' || /^Em|^G /.test(l) ? l.replace('Em', 'F#m').replace(/\bC\b/, 'D').replace('B7', 'C#7').replace(/^G /, 'A ').replace(/ D$/, ' E') : l).join('\n');
  const w2 = wordsEnv({ book: J(B), song: song, steps: 2 });
  T(() => w2.take({ text: SHOWN, start: SHOWN.indexOf('F#m'), end: SHOWN.indexOf('Come and see') + 4, clip: 'x' }));
  check('...shown in another key, the copied chord is remembered in the words\' key, with its card', T(() => w2.clip().items.map(i => [i.chord, i.line, i.card.id])), [['Em', 'Em      C    B7', 'cc1']]);
  check('not in the Songbook\'s editor, nothing is remembered', T(() => { const w = wordsEnv({ book: J(B), song: song, mode: 'edit' }); w.take({ text: ED, start: 0, end: ED.length, clip: ED }); return w.clip(); }), null);
  // Pasted, then saved.
  const clipText = 'Em      C    B7\nCome and see the newborn King';
  T(() => w1.pasted('Something else'));
  check('a paste of something else does not count as the copy pasted', T(() => w1.clip().used), false);
  T(() => w1.pasted(clipText.replace(/\n/g, '\r\n') + '   \n'));
  check('a paste of what was copied does (line endings and trailing spaces aside)', T(() => w1.clip().used), 'sid');
  song.lyrics = PASTED.join('\n');
  T(() => w1.land(song, WORDS)); await settle(); await settle();
  const landed = w1.W.book.cards.filter(c => c.id !== 'cc1');
  check('saved: the pasted Em has a card at its new place with the copied notes, key and style', landed.map(c => [c.at.split('|')[0], c.chord, c.notes.join(), c.step, c.style, c.by]), [['chorus#2', 'Em', '40,52,55,59,64', 0, 'up', 'Ben']]);
  check('...said', /The pasted chord keeps its notes: Em/.test(w1.W.toasts.join(' ')));
  check('...and the paste is used: saving again adds nothing', T(() => { w1.land(song, WORDS); return [w1.clip().used, w1.W.writes]; }), [false, 1]);
  const w3 = wordsEnv({ book: { cards: [EM, Object.assign({}, EM, { id: 'cc5', at: 'chorus#2|comeandseethenewbornking#1/0', notes: [52, 55, 59] })] }, song: { id: 'sid', lyrics: PASTED.join('\n') } });
  T(() => w3.take({ text: ED, start: at('Em'), end: at('Glory'), clip: clipText })); T(() => w3.pasted(clipText));
  T(() => w3.land({ id: 'sid', lyrics: PASTED.join('\n') }, WORDS)); await settle();
  check('a place that already has a card made for it keeps it', [w3.W.writes, w3.W.book.cards.length], [0, 2]);
  const w4 = wordsEnv({ book: J(B), song: { id: 'sid', lyrics: ED } });
  T(() => w4.take({ text: ED, start: at('Em'), end: at('Glory'), clip: clipText })); T(() => w4.pasted(clipText));
  T(() => w4.land({ id: 'other', lyrics: PASTED.join('\n') }, WORDS)); await settle();
  check('another song\'s save does not take this paste', w4.W.writes, 0);

  section('4. the wiring');
  const ed = SRC;
  check('the editor\'s copy and cut tell the cards what was copied, before the cut takes it out', [
    /richEditor\.addEventListener\('copy', function\(e\) \{\s*if \(!e\.clipboardData\) return;\s*var sel = window\.getSelection\(\);\s*var result = buildPairedText\(sel\);\s*_lyrClipTell\(result \? result\.text : String\(sel \|\| ''\)\);/.test(ed),
    /richEditor\.addEventListener\('cut', function\(e\) \{\s*if \(!e\.clipboardData\) return;\s*var sel = window\.getSelection\(\);\s*var result = buildPairedText\(sel\);\s*_lyrClipTell\(result \? result\.text : String\(sel \|\| ''\)\);/.test(ed),
    /WO\.ccClipTake\(\{ text: _lyrReadText\(richEditor, false\), start: at\.start, end: at\.end, clip: clip \}\);/.test(ed)], [true, true, true]);
  check('...every paste tells them what went in', /function _lyrPasteInsert\(raw, sel\) \{[^]*?if \(window\.WO && WO\.ccClipPasted\) \{ try \{ WO\.ccClipPasted\(raw\); \} catch \(e\) \{\} \}/.test(ed));
  check('the Songbook\'s save hands the words as they were to the cards, after it saves', /var beforeLines = _sbmLinesOf\(song\) \|\| String\(song\.lyrics \|\| ''\)\.split\('\\n'\);\s*_sbSetCopyWords\(song, lyrics\);[^]*?_ccClipLand\(song, beforeLines\);/.test(fnSrc('sbSaveLyricsFromModal') || ''));
  check('the card\'s Copy and Paste buttons are handled', /else if \(act === 'cc-copy'\) _ccCopyCard\(\);\s*else if \(act === 'cc-paste'\) _ccPasteCard\(\);/.test(ed));
  check('...and shown on the card, under Change how it is played', /\(card \? 'Change how it is played' : 'Write how this ' \+ escapeHtml\(shown\) \+ ' is played'\) \+ '<\/button>';\s*html \+= _ccClipHtml\(card, hasKeys \|\| hasGt, shown, steps\);/.test(ed));
  check('the editor reaches the cards through WO', /ccClipTake: ccClipTake, ccClipPasted: ccClipPasted/.test(ed));

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
