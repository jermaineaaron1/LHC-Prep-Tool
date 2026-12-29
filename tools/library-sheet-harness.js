'use strict';
// Regression harness: the Sheet tab in the song library (2026-12-29).
//
// WHY THIS EXISTS
// The operator, an arrow drawn between Chords and YouTube marked "sheet":
// "I want to be able to view the editable notes sheet in the song library,
// allow to edit notes just like in songbook". Until then the written-out
// notes could only be reached from a songbook, so a song added in the
// library had none and nobody could see the ones it had.
//
// The whole of it rests on one thing: the library song IS the master copy,
// so the page opens with no songbook in hand. That is what already sends
// every save to the master copy (_ccPsWhose) and what leaves a songbook's
// words alone (_ccSayPlan is null while S.main). If any of that slips, the
// library would quietly write into whichever songbook was open last.
//
// So this runs the shipped code and checks:
//   1. the song being looked at may be the library's own;
//   2. the master copy's parts, whatever songbook is open behind;
//   3. the card, with notes and without;
//   4. the page: master-copy mode, and the stack over the preview;
//   5. the scan, asked for the song it is handed;
//   6. which of the two is drawn again, and which page opens;
//   7. the songsheet kept with the library song;
//   8. the library's own side -- the tab, the mode, the globals, the look.
//
// USAGE
//   node tools/library-sheet-harness.js [path/to/file.html] [--expect-broken]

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
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }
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
const fnSrc = (name) => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));
const body = (name) => fnSrc(name) || '';
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: the song library has no Sheet tab');
  check('no tab', /id="lyricsPreviewSheetBtn"/.test(SRC), false);
  check('no way in', /libSheetHtml: libSheetHtml/.test(SRC), false);
  done();
}

// ---- a sandbox with just enough app around it ----
const NEED = ['_ccSongOf', '_ccBook', 'libSheetHtml', 'libScore', 'libScan', '_libAttach', '_ccBack', '_ccScoreHere', '_sbvShHtml', '_libLeaveFs', '_ccScOpen'];
const box = { console, Promise, JSON, Object, Array, String, Number, Math, setTimeout };
box.window = box;
vm.createContext(box);
vm.runInContext(`
  var _ccS = null, _ccLibSong = null, songs = {}, HERE = 'order_1', BOOKOPEN = true;
  var opened = 0, libOpened = 0, redrawn = 0, libRedrawn = 0, scanned = null, fsLeft = 0, closedSheet = 0;
  var SHEET = null, SCANWIN = null, CLASSES = {}, LIVEASK = [], WROTE = null, DOCSTOLD = null;
  var PASS = [{ id: 'p1' }, { id: 'p2' }];
  function _ccL() { return { passOwn: function(all, here) { return all && here && all[here] ? (all[here].list || []) : []; },
                             passOnly: function() { return false; },
                             passHere: function(main, own) { return own; },
                             book: function(b) { return { pass: ((b || {}).pass || []).slice(), cards: [], seqs: [], rows: [] }; } }; }
  function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function _ccLib(b) { return songs[b] || null; }
  function _ccBookId() { return HERE; }
  function _sbmBookNow() { return HERE; }
  function _sbmBookOpen() { return BOOKOPEN; }
  function _sbBaseSongId(s) { return s && s.songId ? String(s.songId) : String((s && s.id) || '').split('--')[0]; }
  function _sbmSongs() { if (!BOOKOPEN) throw new Error('no order open'); return [{ id: 'wo-song-1', songId: 's1' }]; }
  function _ccLive(song, alt, master) { LIVEASK.push(!!master); return { pass: PASS.slice(), spots: {}, tie: {} }; }
  function _ccScParts(song, live) { return (live.pass || []).map(function(p) { return { p: p, name: 'Part ' + p.id }; }); }
  function _ccScBars(ps) { var o = {}; ps.forEach(function(p, i) { o[p.id] = i * 8; }); return o; }
  function _ccScName(name) { return name; }
  function _sbvShSet() { return {}; }
  function _ccStop() { opened++; }
  function _ccOpenSheet() { SHEET = { id: 'sbmSheet' }; }
  function _sbmCloseSheet() { closedSheet++; SHEET = null; }
  function sbmScore() { opened = opened; libOpened = libOpened; SHEET = { id: 'sbmSheet' }; BOOKSCORE++; }
  var BOOKSCORE = 0;
  function sbmScan(i, from) { scanned = from ? from.id : 'front'; SCANWIN = { id: 'sbmScan' }; }
  function _sbmRender() { redrawn++; }
  function showToast(m) {}
  var SBQ_SONGS = { updateFields: function(id, patch) { WROTE = { id: id, patch: patch }; STORED[id] = JSON.parse(JSON.stringify(patch.attachments)); return Promise.resolve(); } };
  window.SBQ_SONGS = SBQ_SONGS;
  // the row as it is stored, apart from this device's own copy, so reading it
  // first and reading it back both mean something (gotcha 236)
  var STORED = {};
  window._supabase = { from: function() { return { select: function() { return { eq: function(c, id) { return { maybeSingle: function() {
    return Promise.resolve({ data: { attachments: (STORED[id] || []).slice() } });
  } }; } }; } }; } };
  window.lpSheetRedraw = function() { libRedrawn++; };
  window.lpExitFullscreen = function() { fsLeft++; };
  window.lpSongDocsChanged = function(id, docs) { DOCSTOLD = { id: id, n: docs.length }; };
  var document = { body: { classList: { add: function(c) { CLASSES[c] = true; }, remove: function(c) { delete CLASSES[c]; }, contains: function(c) { return !!CLASSES[c]; } } },
                   getElementById: function(id) { return id === 'sbmSheet' ? SHEET : id === 'sbmScan' ? SCANWIN : null; },
                   querySelector: function() { return null; } };
` + NEED.map(fnOrStub).join('\n'), box);
const A = (code) => { try { return vm.runInContext(code, box); } catch (e) { return 'threw: ' + e.message; } };
const J = (code) => JSON.parse(JSON.stringify(A(code)));

section('1. the song being looked at');
A('songs = { s1: { id: "s1", title: "Hymn", display_style: { chordBook: { pass: PASS } } } }; _ccLibSong = null;');
check('a songbook copy, as it always was', J('_ccSongOf("wo-song-1")'), { id: 'wo-song-1', songId: 's1' });
check('nothing for an id nobody has', A('_ccSongOf("nope")'), null);
A('_ccLibSong = { id: "s1", title: "Hymn" };');
check('the library song, by its own id', J('_ccSongOf("s1")'), { id: 's1', title: 'Hymn' });
check('and the songbook copy still, with the library one held', J('_ccSongOf("wo-song-1")'), { id: 'wo-song-1', songId: 's1' });
A('BOOKOPEN = false;');
check('found with no order open at all, which _sbmSongs would refuse', J('_ccSongOf("s1")'), { id: 's1', title: 'Hymn' });
A('BOOKOPEN = true;');

section('2. the master copy, whatever songbook is open behind');
A('songs.s1.display_style.bookPass = { order_1: { list: [{ id: "own1" }] } }; _ccS = null;');
check('a songbook open: its own parts stand in', J('_ccBook("s1").pass.map(function(p) { return p.id; })'), ['own1']);
check('asked for the master copy: the song\u2019s own, untouched', J('_ccBook("s1", true).pass.map(function(p) { return p.id; })'), ['p1', 'p2']);
A('_ccS = { main: true, base: "s1" };');
check('and the page in master-copy mode, as before', J('_ccBook("s1").pass.map(function(p) { return p.id; })'), ['p1', 'p2']);
A('_ccS = null;');

section('3. the card');
A('LIVEASK = []; _ccLibSong = null;');
const card = A('libSheetHtml({ id: "s1", title: "Hymn" })');
check('the notes are asked for as the master copy\u2019s', J('LIVEASK'), [true]);
check('the card is drawn, with a part each', [/class="lp-sheet cc"/.test(card), (card.match(/data-sh-m="/g) || []).length], [true, 2]);
check('and it says whose they are', /The master copy/.test(card));
check('the page and the scan are a press away', [/WO\.libScore\(\)/.test(card), /WO\.libScan\(\)/.test(card)], [true, true]);
check('never the songbook\u2019s own choices', [/sbvShDefault/.test(card), /sbmScore/.test(card), /id="sbmWordsCard"/.test(card)], [false, false, false]);
check('the song is held for everything that follows', A('_ccLibSong && _ccLibSong.id'), 's1');
A('songs.s2 = { id: "s2", title: "New", display_style: {} };');
const none = A('libSheetHtml({ id: "s2", title: "New" })');
check('with none written out, the way to get some', [/lp-sheet--none/.test(none), /WO\.libScan\(\)/.test(none), /WO\.libScore\(\)/.test(none)], [true, true, true]);
check('and nothing is handed back for no song at all', [A('libSheetHtml(null)'), A('_ccLibSong')], ['', null]);

section('4. the page');
A('_ccLibSong = { id: "s1", title: "Hymn" }; CLASSES = {}; SHEET = null; opened = 0; fsLeft = 0; _ccS = null; libScore();');
check('it opens in master-copy mode, on the library song', J('_ccS'), { view: 'score', sid: 's1', base: 's1', spot: '', chord: '', cardId: '', main: true, lib: true, named: {}, draft: null, pd: null, pass: null, scBack: '', scTo: '', scKeep: null, scCur: null, mark: null, ls: null, pspeed: 1, toTop: true });
check('the preview\u2019s own full screen is left first', A('fsLeft'), 1);
check('and the library goes under it', A('document.body.classList.contains("lhc-libsheet")'), true);
check('nothing at all with no song held', (A('_ccLibSong = null; CLASSES = {}; libScore(); document.body.classList.contains("lhc-libsheet")')), false);

section('5. the scan');
A('_ccLibSong = { id: "s1", title: "Hymn" }; CLASSES = {}; SCANWIN = null; scanned = null; fsLeft = 0; libScan();');
check('it is for the song held, not a songbook\u2019s', A('scanned'), 's1');
check('the library goes under the scan window too', A('document.body.classList.contains("lhc-libsheet")'), true);
check('taken after the window is really there: sbmScan ends any scan first, which takes the class off again',
  /sbmScan\(null, song\);\s*\r?\n\s*if \(document\.getElementById\('sbmScan'\)\) document\.body\.classList\.add\('lhc-libsheet'\);/.test(body('libScan')));
check('and the scan window is not opened for nobody', A('_ccLibSong = null; SCANWIN = null; scanned = null; libScan(); scanned'), null);

section('6. which of the two is drawn again, and which page opens');
A('BOOKOPEN = true; HERE = "order_1"; redrawn = 0; libRedrawn = 0; BOOKSCORE = 0; CLASSES = {}; _ccLibSong = { id: "s1" }; _ccBack(); _ccScoreHere();');
check('a songbook: the song view, and its own page', [A('redrawn'), A('libRedrawn'), A('BOOKSCORE'), A('document.body.classList.contains("lhc-libsheet")')], [1, 0, 1, false]);
A('BOOKOPEN = false; HERE = ""; redrawn = 0; libRedrawn = 0; BOOKSCORE = 0; CLASSES = {}; _ccBack(); _ccScoreHere();');
check('the library: its Sheet tab, and the library\u2019s page', [A('redrawn'), A('libRedrawn'), A('BOOKSCORE'), A('document.body.classList.contains("lhc-libsheet")')], [0, 1, 0, true]);
A('BOOKOPEN = true; HERE = "order_1";');

section('7. the song library\u2019s own side');
const SHEETBTN = /<button id="lyricsPreviewSheetBtn"[\s\S]{0,400}?switchLyricsPreviewMode\('sheet'\)/;
check('the tab is there', SHEETBTN.test(SRC));
check('right after Chords, where the operator drew it',
  SRC.indexOf('id="lyricsPreviewChordsBtn"') < SRC.indexOf('id="lyricsPreviewSheetBtn"') &&
  SRC.indexOf('id="lyricsPreviewSheetBtn"') < SRC.indexOf('id="lyricsPreviewYoutubeBtn"'));
const SW = (() => { const i = SRC.indexOf('function switchLyricsPreviewMode(mode) {'); const j = SRC.indexOf('\n}', i); return i < 0 ? '' : SRC.slice(i, j); })();
check('the slice of the mode switch was found', SW.length > 200);
check('the tab is marked when it is the one showing', /_shBtn\.classList\.toggle\('lhc-pill-button-active', mode === 'sheet'\)/.test(SW));
check('Edit says notes and opens the notes page there', /mode === 'sheet'\s*\?[\s\S]{0,120}Edit notes/.test(SW) && /_edBtn\.onclick = mode === 'sheet'[\s\S]{0,140}WO\.libScore\(\)/.test(SW));
check('and goes back to the lyrics editor everywhere else', /:\s*function\(\) \{ lyricsPreviewToggleInlineEdit\(true\); \}/.test(SW));
const RLP = (() => { const i = SRC.indexOf('function renderLyricsPreviewContent() {'); return i < 0 ? '' : SRC.slice(i, i + 9000); })();
check('the Sheet tab draws the card and mounts the music', /currentLyricsPreviewMode === 'sheet'\)[\s\S]{0,320}WO\.libSheetHtml\(currentLyricsPreviewSong\)[\s\S]{0,160}WO\.libSheetMount\(\)/.test(RLP));
check('the three the module reaches back through', ['lpSheetRedraw', 'lpExitFullscreen', 'lpSongDocsChanged'].every(n => new RegExp('window\\.' + n + ' = function').test(SRC)));
check('it comes out of the preview\u2019s own full screen, native or fallback',
  /lyrics-preview-fullscreen[\s\S]{0,160}_lpRestoreFromFullscreen\(\)[\s\S]{0,200}document\.fullscreenElement/.test(SRC));
check('drawn again only while the Sheet tab is the one showing', /currentLyricsPreviewMode !== 'sheet' \|\| !currentLyricsPreviewSong\) return;/.test(SRC));
check('the four ways in are out of the module', ['libSheetHtml', 'libSheetMount', 'libScore', 'libScan'].every(n => new RegExp('\\b' + n + ': ' + n + '\\b').test(SRC)));
check('the library goes under the page and its scan window, which are 3790 and 3795',
  /body\.lhc-libsheet #lyricsPreviewModal \{ z-index: 3700 !important; \}/.test(SRC));
// A rule written beside the ones it belongs with can land inside an @media
// block and then style one width only (gotcha 114). Brace depth from the
// top of its own <style> says which.
check('and that rule is at the top level, not inside a phone block', (() => {
  const i = SRC.indexOf('body.lhc-libsheet #lyricsPreviewModal');
  if (i < 0) return 'not found';
  const style = SRC.lastIndexOf('<style', i);
  if (style < 0) return 'no style block';
  let depth = 0;
  for (const ch of SRC.slice(SRC.indexOf('>', style) + 1, i)) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  return depth;
})(), 0);
check('the card keeps its own block, which the shared .cc would otherwise make a flex column', /\.lp-sheet\.cc \{ display: block;/.test(SRC));
check('the scan window gives the stack back only when no sheet of ours is open',
  /if \(!document\.getElementById\('sbmSheet'\)\) document\.body\.classList\.remove\('lhc-libsheet'\);/.test(body('_sscanEnd')));
check('and closing the page gives it back too', /document\.body\.classList\.remove\('lhc-libsheet'\);/.test(body('_ccClosed')));

// Awaited, so it comes last: the attach reads the row, writes it and reads it
// back (gotcha 236), and this file is otherwise synchronous.
(async () => {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  section('8. the songsheet kept with the library song');
  A('songs.s1.attachments = []; STORED.s1 = [{ url: "old", name: "Before" }]; WROTE = null; DOCSTOLD = null;');
  A('_libAttach("s1", [{ url: "u1", name: "Sheet.pdf", storagePath: "p/1", mimeType: "application/pdf" }]);');
  await wait(20);
  check('written through updateFields, so nothing else in the row is touched', J('WROTE && WROTE.patch.attachments.map(function(a) { return a.name; })'), ['Before', 'Sheet.pdf']);
  check('the one it is for', A('WROTE && WROTE.id'), 's1');
  // this device's cached list is not what is written: another device's
  // document would be dropped and one it removed put back (gotcha 181)
  check('the documents come from the row, not from this device\u2019s copy', A('songs.s1.attachments.map(function(a) { return a.name; })'), ['Before', 'Sheet.pdf']);
  check('and the library page is told, once the row is seen to hold it', J('DOCSTOLD'), { id: 's1', n: 2 });
  A('await0 = null;');
  done();
})();
