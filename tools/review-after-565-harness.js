'use strict';
// Harness for the review of #556-#565 (2026-12-05). The fixes it holds:
//
//   1. Undo puts a song's WORDS back. The Builder's snapshot kept songs by
//      reference with only their places copied, so Undo after Show
//      liturgy's Save (_woLibPad) -- or after a liturgy gave a waiting copy
//      its printed verses (_svlApply) -- put the sections back and left the
//      new words. A step's words now ride with its snapshot (wd), and go
//      back only while they are still the step's: words changed since, in a
//      Songbook or on another device, are somebody's later work.
//   2. Remove from this service gives a copy back the words the liturgy
//      took from it: Use's snapshot records them (_svlApply), and
//      _svlUnuse puts them back while the copy still has the liturgy's.
//   3. A document's section the order no longer has names no section
//      (_svlKeepsId): by its place alone it was the new liturgy's k-th.
//   4. A waiting medley goes into the liturgy's place as one (_svlApply):
//      one song placed alone dropped out of it, and the medley fell apart.
//
// The PDF fixes of the same review are in liturgy-pdf-convert-harness.js
// (section 4f).
//
// USAGE
//   node tools/review-after-565-harness.js
//   node tools/review-after-565-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extract(name, indent) {
  const re = new RegExp('^' + indent + 'function ' + name + '\\s*\\(');
  const startIdx = lines.findIndex(l => re.test(l));
  if (startIdx < 0) throw new Error('function not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces while extracting: ' + name);
}
const fn = n => { try { return extract(n, '  '); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const safe = f => { try { return f(); } catch (e) { return undefined; } };

// ── 1. Undo and Redo put a song's words back ───────────────────────────────
console.log('\n1. Undo and Redo put a song\'s words back');
function builder(songs) {
  const env = { order: { id: 'o1', type: 'special', sectionLayout: [], allItems: [], clearedSections: [], template: {} },
    songs, commits: 0, saves: 0, follow: [], orig: {}, toasts: [] };
  const names = ['_lbdWordsOf', '_lbdWordsKey', '_lbdWordsDelta', '_lbdPutWords', '_woWordsFollow', '_lbdWordsSaved',
    '_lbdSnapshot', '_lbdRestore', '_lbdPushUndo', '_lbdChange', 'lbdUndo', 'lbdRedo'];
  const missing = names.filter(n => !fn(n));
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const body =
    'var currentOrderData = env.order, currentOrderType = "special", songOrderSections = env.songs;\n' +
    'var _woSongsTakenOutOfSections = {}, _lbdUndoStack = [], _lbdRedoStack = [];\n' +
    'var songOriginalLyrics = env.orig, songOriginalRichLyrics = {}, _sbCanonicalText = {};\n' +
    'function _lbdFlushTyping() {} function _lbdIsActive() { return true; } function snapshotCurrentState() {} function _lbdBannerGone() {}\n' +
    'function _woEnsureLayout() {} function _lbdCommit() { env.commits++; } function showToast(m) { env.toasts.push(m); }\n' +
    'function _sbSlidesFollow(s, before) { env.follow.push(s.id + ":" + before + ">" + s.lyrics); }\n' +
    'function sbAutoSave() { env.saves++; } function _sbmLiveSend() {} function _sbmBookOpen() { return false; } function renderSongbookLive() {}\n' +
    names.map(fn).join('\n') +
    '\nreturn { change: _lbdChange, undo: lbdUndo, redo: lbdRedo, songs: function() { return songOrderSections; } };';
  return Object.assign(env, { B: new Function('env', body)(env) });
}
try {
  const A = { id: 'a', title: 'Hymn', lyrics: 'L1', customLyrics: '', hasCustomLyrics: false, richLyrics: null, serviceSections: ['s1'], sectionId: 's1' };
  const B2 = { id: 'b', title: 'Other', lyrics: 'B1', customLyrics: '', hasCustomLyrics: false, serviceSections: ['s1'], sectionId: 's1' };
  const E = builder([A, B2]);
  E.B.change(function() { A.lyrics = 'L2'; A.customLyrics = 'L2'; A.hasCustomLyrics = true; A.richLyrics = '<b>L2</b>'; A.serviceSections = ['s2']; A.sectionId = 's2'; });
  E.B.undo();
  check('Undo after a step that changed a song\'s words puts the words back, as well as its place',
    A.lyrics === 'L1' && A.customLyrics === '' && A.hasCustomLyrics === false && A.richLyrics === null && A.sectionId === 's1',
    JSON.stringify(A));
  check('...its LCD slides follow and the Songbook\'s baseline is the words put back', E.follow.indexOf('a:L2>L1') !== -1 && E.orig.a === 'L1', JSON.stringify(E.follow));
  check('...the Songbook hears of it, and the song not changed is left alone', E.saves === 1 && !E.follow.some(f => /^b:/.test(f)));
  E.B.redo();
  check('Redo puts the step\'s words on again', A.lyrics === 'L2' && A.customLyrics === 'L2' && A.hasCustomLyrics === true && A.richLyrics === '<b>L2</b>' && A.sectionId === 's2', JSON.stringify(A));
  E.B.undo();
  check('...and Undo takes them off again', A.lyrics === 'L1' && A.sectionId === 's1');
  E.B.redo();
  A.lyrics = 'L4'; A.customLyrics = 'L4';
  const saves = E.saves;
  E.B.undo();
  check('words changed since the step -- in a Songbook, on another device -- are not undone; the place still is',
    A.lyrics === 'L4' && A.customLyrics === 'L4' && A.sectionId === 's1' && E.saves === saves, JSON.stringify(A));
  E.B.change(function() { B2.serviceSections = ['s3']; B2.sectionId = 's3'; });
  const s2 = E.saves, f2 = E.follow.length;
  E.B.undo();
  check('a step that changed no words leaves every song\'s words alone', B2.lyrics === 'B1' && B2.sectionId === 's1' && E.saves === s2 && E.follow.length === f2);
  const C = { id: 'c', title: 'Plain', lyrics: 'C1', serviceSections: [], sectionId: '' };
  const E2 = builder([C]);
  E2.B.change(function() { C.lyrics = 'C2'; C.customLyrics = 'C2'; C.hasCustomLyrics = true; C.richLyrics = '<i>C2</i>'; });
  E2.B.undo();
  check('a field the song did not have before is taken off again, not left empty',
    C.lyrics === 'C1' && !('customLyrics' in C) && !('richLyrics' in C) && !('hasCustomLyrics' in C), JSON.stringify(C));
} catch (e) { check('the Builder\'s Undo runs', false, e.stack); }

// ── 2. Remove gives back the words the liturgy took ────────────────────────
console.log('\n2. Remove from this service gives back the words the liturgy took');
const FULL = '[Verse 1]\nThou didst leave Thy throne\n\n[Verse 2]\nHeaven\'s arches rang\n\n[Verse 3]\nFoxes found rest\n\n[Verse 4]\nThou camest, O Lord';
const TWO = '[Verse 1]\nD    A7\nThou didst leave Thy throne\n\n[Verse 4]\nThou camest, O Lord';
try {
  const unuse = new Function(fn('_svlUnuse') + '\nreturn _svlUnuse;')();
  const snap = JSON.parse(JSON.stringify({ type: 'traditional', layout: [], cleared: [], items: [], svcNotes: '', medleys: [], svl: null,
    songs: [{ id: 'h', ss: [], sid: '', words: { lyrics: FULL, customLyrics: '', hasCustomLyrics: false, richLyrics: '<b>full</b>', customRichLyrics: undefined }, given: TWO },
            { id: 'k', ss: [], sid: '', words: { lyrics: FULL, customLyrics: FULL, hasCustomLyrics: true }, given: TWO },
            { id: 'p', ss: ['s9'], sid: 's9' }] }));
  const h = { id: 'h', lyrics: TWO, customLyrics: TWO, hasCustomLyrics: true, customRichLyrics: '<i>x</i>', serviceSections: ['doc4'], sectionId: 'doc4' };
  const k = { id: 'k', lyrics: 'edited', customLyrics: 'edited', hasCustomLyrics: true, serviceSections: ['doc4'], sectionId: 'doc4' };
  const p = { id: 'p', lyrics: 'P words', serviceSections: ['s1'], sectionId: 's1' };
  const o = { type: 'special', template: {}, allItems: [] };
  unuse(o, [h, k, p], snap, []);
  check('a copy the liturgy gave its printed verses gets its own words back, and waits again',
    h.lyrics === FULL && h.customLyrics === '' && h.hasCustomLyrics === false && h.richLyrics === '<b>full</b>' && !('customRichLyrics' in h) && h.serviceSections.length === 0,
    JSON.stringify(h));
  check('...one whose words were changed since keeps them', k.lyrics === 'edited' && k.customLyrics === 'edited' && k.serviceSections.length === 0);
  check('...and a song the liturgy never touched keeps its words, back in its place', p.lyrics === 'P words' && p.sectionId === 's9');
  check('Remove in the Builder: the slides and baselines follow a copy given its words back',
    /songOrderSections = _svlUnuse\(currentOrderData, songOrderSections, b\.snap, svl\.use\.songs \|\| \[\]\);\s+\/\/[^\n]*\n\s+songOrderSections\.forEach\(function\(sg\) \{ if \(sg && sg\.id in lyr && sg\.lyrics !== lyr\[sg\.id\]\) _woWordsFollow\(sg, lyr\[sg\.id\]\); \}\);/.test(fn('_woLibUnuse')));
} catch (e) { check('Remove runs', false, e.stack); }

// ── 3, 4. A liturgy coming in: stale sections, waiting medleys, Remove's record
const OLD6 = [
  { id: 'wo-section-doc0', title: 'Gathering', serviceSectionId: '' }, { id: 'wo-section-doc1', title: 'Word', serviceSectionId: '' },
  { id: 'wo-section-doc2', title: 'Meal', serviceSectionId: '' }];
const NEW6 = { sectionLayout: [
  { id: 'wo-section-doc0', title: 'Invocation', serviceSectionId: '' }, { id: 'wo-section-doc1', title: 'Brief Order for Confession and Forgiveness', serviceSectionId: '' },
  { id: 'wo-section-doc2', title: 'Pronouncement of Forgiveness', serviceSectionId: '' }, { id: 'wo-section-doc3', title: 'Advent Wreath Liturgy', serviceSectionId: '' },
  { id: 'wo-section-doc4', title: 'Thou Didst Leave Thy Throne', serviceSectionId: '' }, { id: 'wo-section-doc6', title: 'Sending', serviceSectionId: '' }],
  items: [], songs: [{ songId: 'LH', title: 'Thou Didst Leave Thy Throne', sections: ['wo-section-doc4'], customLyrics: TWO }] };
function runApply(orderLayout, songs, d, opt) {
  opt = opt || {};
  const order = { id: 'o6', type: 'special', sectionLayout: orderLayout, allItems: songs.map(x => ({ id: x.id, itemType: 'song' })), template: {} };
  const env = { order, songs, toasts: [], refreshed: [], medleys: opt.medleys || [], useSnap: opt.useSnap || null,
    lib: { LH: { id: 'LH', title: 'Thou Didst Leave Thy Throne', lyrics: FULL }, LM: { id: 'LM', title: 'Chorus', lyrics: 'Glory' } } };
  const body =
    'var currentOrderData = env.order, currentOrderType = "special", songOrderSections = env.songs, orderStructures = { traditional: [] };\n' +
    'var _svlUse = "", _svlOpen = "", _lbdUndoStack = [], LiturgyModule;\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout.map(function(s) { return { id: s.id, title: s.title, serviceSectionId: s.serviceSectionId }; }); }\n' +
    'function _svlUseSnap() { return env.useSnap ? JSON.parse(JSON.stringify(env.useSnap)) : {}; }\n' +
    'function _lbdChange(f) { return f() !== false; }\n' +
    'function _lbdPfx() { return "o6__"; } var _u = 0; function _lbdUid() { return String(++_u); }\n' +
    'function _lbdLibSong(id) { return env.lib[id] || null; }\n' +
    'function _woNewSongEntry(lib, sec) { return { id: "new-" + lib.id, songId: lib.id, title: lib.title, lyrics: lib.lyrics, masterLyrics: lib.lyrics, customLyrics: "", sectionId: sec, serviceSections: [sec] }; }\n' +
    'function _woMedleyOf(id) { for (var i = 0; i < env.medleys.length; i++) if (env.medleys[i].songs.indexOf(id) !== -1) return { medley: env.medleys[i] }; return null; }\n' +
    'function _lbdSortSongsByService() {}\n' +
    'function _svlSuppInto() { return { items: [], from: [] }; }\n' +
    'function _lbdCloseSheet() {} function _woUndoOpts() { return {}; }\n' +
    'function showToast(m) { env.toasts.push(m); }\n' +
    'function _lbdFillReadings() { return Promise.resolve(0); }\n' +
    'function _sbProjectionWords(t) { return String(t || ""); }\n' +
    'function refreshSongSlidesInOrder(id, words) { env.refreshed.push(id); }\n' +
    ['_svlKeepsId', '_svlOwnWords', '_svlSongSec', '_svlTradPlace', '_svlNotesMerge', '_svlApply'].map(fn).join('\n') + '\nreturn _svlApply;';
  new Function('env', body)(env)(d, { kind: 'saved', id: 'svl6', title: '2nd Advent Liturgy' }, true, true, { special: true, fromType: 'special' });
  return env;
}
const s = (env, id) => env.songs.filter(x => x.id === id)[0] || {};

console.log('\n3. A document\'s section the order no longer has');
try {
  const keeps = new Function(fn('_svlKeepsId') + '\nreturn _svlKeepsId;')();
  check('a document\'s section id the order no longer has is not "the same section" of the new liturgy',
    keeps('wo-section-doc3', undefined, [{ id: 'wo-section-doc3', title: 'Advent Wreath Liturgy' }]) === false);
  check('...a template\'s id still is, by id alone', keeps('wo-section-3', undefined, [{ id: 'wo-section-3', title: 'Entrance Hymn' }]) === true);
  const env = runApply(JSON.parse(JSON.stringify(OLD6)), [
    { id: 'Z', songId: 'LZ', title: 'Stale', serviceSections: ['wo-section-doc3'], sectionId: 'wo-section-doc3' }], JSON.parse(JSON.stringify(NEW6)));
  check('...so a song pointing at a section gone from the order is not filed in the new liturgy\'s Advent Wreath Liturgy',
    JSON.stringify(s(env, 'Z').serviceSections) === '[]', JSON.stringify(s(env, 'Z')));
} catch (e) { check('a stale section runs', false, e.stack); }

console.log('\n4. A waiting medley, and what Remove will need');
try {
  const env = runApply(JSON.parse(JSON.stringify(OLD6)), [
    { id: 'H', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: [], sectionId: '', lyrics: FULL, customLyrics: '', masterLyrics: FULL, richLyrics: '<b>Thou</b>' },
    { id: 'M', songId: 'LM', title: 'Chorus', serviceSections: [], sectionId: '', lyrics: 'Glory' }], JSON.parse(JSON.stringify(NEW6)),
    { medleys: [{ id: 'md1', songs: ['H', 'M'] }], useSnap: { songs: [{ id: 'H', ss: [], sid: '' }, { id: 'M', ss: [], sid: '' }] } });
  check('a waiting medley goes into the liturgy\'s place as one, the song it does not name with it',
    JSON.stringify(s(env, 'H').serviceSections) === '["wo-section-doc4"]' && JSON.stringify(s(env, 'M').serviceSections) === '["wo-section-doc4"]',
    JSON.stringify(env.songs.map(x => x.id + ':' + (x.serviceSections || []).join('+'))));
  check('...only the song the liturgy prints takes its verses', s(env, 'H').customLyrics === TWO && s(env, 'M').lyrics === 'Glory');
  check('...the toast counts both, and says none still waits', /and its 2 songs/.test(env.toasts[0] || '') && !/still waiting/.test(env.toasts[0] || ''), env.toasts[0]);
  const rec = ((((env.order.template || {}).useBefore || {}).snap || {}).songs || []).filter(r => r.id === 'H')[0] || {};
  check('Use notes what the copy had, and what it was given, for Remove',
    !!rec.words && rec.words.lyrics === FULL && rec.words.richLyrics === '<b>Thou</b>' && rec.given === TWO, JSON.stringify(rec));
  const solo = runApply(JSON.parse(JSON.stringify(OLD6)), [
    { id: 'H', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: [], sectionId: '', lyrics: FULL, masterLyrics: FULL }], JSON.parse(JSON.stringify(NEW6)));
  check('a waiting song in no medley is placed alone, as before', JSON.stringify(s(solo, 'H').serviceSections) === '["wo-section-doc4"]');
} catch (e) { check('a waiting medley runs', false, e.stack); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(fail ? 1 : 0);
