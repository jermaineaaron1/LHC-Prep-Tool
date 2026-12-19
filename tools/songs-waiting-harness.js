'use strict';
// Harness for songs that wait for the liturgy (2026-12-04). From the
// operator:
//
//   "as the worship team awaits for the confirmed liturgy, the worship team
//    can start working on the songs at least. Take Christmas day for
//    example, I've added 2 songs but I'm not sure where exactly can that be
//    fitted in until I get the confirmed liturgy"
//
// So a song can be added to a service, or moved, with its place Not decided
// yet: an ordinary entry in no section. The Songbook lists it last as "Not
// decided yet", the Builder keeps it at the foot of the page under Songs
// waiting for a section, a liturgy loaded or used leaves it waiting (and
// says so), and the service notes the team typed are kept when a liturgy
// comes in.
//
// USAGE
//   node tools/songs-waiting-harness.js
//   node tools/songs-waiting-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function finish() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
    console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
  }
  process.exit(fail ? 1 : 0);
}
process.on('uncaughtException', e => { check('no unexpected error', false, e && e.stack); finish(); });

const SECS = [
  { id: 'wo-section-3', title: 'Entrance Hymn', serviceSectionId: 'preparation' },
  { id: 'wo-section-9', title: 'Hymn of Response', serviceSectionId: 'response' }
];
// The order's songs, and the functions that read them, as one world.
function world(songs) {
  const W = { songs: songs, toasts: [], changes: 0, secs: SECS.slice(), taken: {} };
  const body = [
    'var songOrderSections = W.songs, _woSongsTakenOutOfSections = W.taken, currentOrderData = { id: "o1" };',
    'function _woSectionList() { return W.secs; }',
    'function _lbdSecTitle(id) { return (W.secs.filter(function(x) { return x.id === id; })[0] || {}).title || id; }',
    'function _woSongsChange(f) { W.changes++; return f() !== false; }',
    'function _woNewSongEntry(lib, sec) { return { id: "e-" + lib.id, songId: lib.id, title: lib.title, serviceSections: [sec], sectionId: sec }; }',
    'function _woSongCopy(e, sec) { return { id: e.id + "-copy", songId: e.songId, title: e.title, serviceSections: [sec], sectionId: sec }; }',
    'function _lbdChange(f) { W.changes++; return f() !== false; }',
    'function _lbdSetCur() {} function _lbdReveal() {} function _lbdCssId(x) { return x; }',
    'function _lbdSong(id) { return songOrderSections.filter(function(s) { return s && s.id === id; })[0] || null; }',
    'function _woMedleyOf(id) { var m = W.medley; if (!m) return null; var k = m.indexOf(id); return k < 0 ? null : { medley: { songs: m }, at: k, n: m.length }; }',
    'function showToast(m, t, o) { W.toasts.push({ m: m, o: o }); }',
    'function lbdUndo() { W.undid = true; }',
    // Where it stands among the section's other parts (gotcha 154): run in
    // section-part-order-harness.
    'function _lbdMixAdd() { return false; }',
    'var _SBM_WAIT = "__wait__";',
    ['_woSongSectionIds', '_woSongCopyIn', '_woWaitCopy', '_woAddSongWaiting', '_woSongsWait',
     '_lbdPlaceSong', '_lbdUnplaceSong', '_lbdSortSongsByService', '_lbdAddSong', 'lbdWaitSong'].map(fn).join('\n'),
    // Missing (the source before this change), each says so on its own check.
    'var none = function() { return "missing"; };',
    'return { add: typeof _woAddSongWaiting === "function" ? _woAddSongWaiting : none, place: _lbdAddSong,',
    '  wait: typeof lbdWaitSong === "function" ? lbdWaitSong : none };'
  ].join('\n');
  Object.assign(W, new Function('W', body)(W));
  W.where = () => W.songs.map(s => s.title + '@' + (s.serviceSections || []).join('|')).join(', ');
  return W;
}
const S = (id, title, sec, songId) => ({ id, title, songId: songId || id, serviceSections: sec ? [sec] : [], sectionId: sec || '' });

// ------------------------------------------------------------ 1. adding one that waits
console.log('\n1. A song added with its place Not decided yet');
let W = world([S('a', "Mary's Boy Child", 'wo-section-3')]);
let e = W.add({ id: 'jw', title: 'Jesus What a Wonderful Child' });
check('it goes into the order in no section, through the one change the order is saved by',
  !!e && W.songs.length === 2 && JSON.stringify(e.serviceSections) === '[]' && e.sectionId === '' && W.changes === 1, W.where());
e = W.add({ id: 'a', title: "Mary's Boy Child" });
check('...a song the service already sings is not added again, and the toast says where it is',
  e === null && W.songs.length === 2 && /already in this service, in Entrance Hymn/.test((W.toasts.pop() || {}).m || ''), W.toasts.map(t => t.m).join(' | '));
e = W.add({ id: 'jw', title: 'Jesus What a Wonderful Child' });
check('...nor one already waiting', e === null && W.songs.length === 2 && /waiting for a section/.test((W.toasts.pop() || {}).m || ''));

// ------------------------------------------------------------ 2. placing it later
console.log('\n2. Placed later, the waiting copy is the one placed');
W = world([S('a', 'Joy to the World', 'wo-section-3'), S('a2', 'Joy to the World', '', 'a')]);
let r = W.place('wo-section-9', { id: 'a', title: 'Joy to the World' }, null);
check('a song sung in one section with a copy waiting: adding it to another places the waiting copy, no third',
  W.songs.length === 2 && r && r.id === 'a2' && JSON.stringify(W.songs.filter(s => s.id === 'a2')[0].serviceSections) === '["wo-section-9"]', W.where());

// ------------------------------------------------------------ 3. moving one to wait
console.log('\n3. Not decided yet, from a song\'s menu in the Builder');
W = world([S('a', 'Come, Now', 'wo-section-3'), S('b', 'We Praise You', 'wo-section-3'), S('c', 'Unto Thee', 'wo-section-9')]);
W.medley = ['a', 'b'];
W.wait('a');
check('the song and its medley leave their section and wait, last, each marked as taken out on purpose',
  W.where() === 'Unto Thee@wo-section-9, Come, Now@, We Praise You@' && W.taken.a && W.taken.b, W.where());
check('...one step, its toast with an Undo', W.changes === 1 && /The medley waits for a section/.test(W.toasts[0].m) && W.toasts[0].o && W.toasts[0].o.action === 'Undo');
check('the menu offers it first under Move to section',
  has(/\{ label: 'Not decided yet \(waits for the liturgy\)', icon: 'fa-solid fa-hourglass-half', run: function\(\) \{ lbdWaitSong\(s\.id\); \} \}, '-'\r?\n\s*\]\.concat\(_lbdMoveSub\(c\.sec,/));

// ------------------------------------------------------------ 4. the service notes
console.log('\n4. The service notes when a liturgy comes in');
let merge = null;
try { merge = new Function(fn('_svlNotesMerge') + '\nreturn _svlNotesMerge;')(); } catch (x) {}
const M = (a, b, c) => merge ? merge(a, b, c) : '?';
check('no notes yet: the liturgy\'s', M('', '', 'Liturgy note') === 'Liturgy note');
check('notes the team typed stay, the liturgy\'s after them', M('Bring candles', '', 'Liturgy note') === 'Bring candles\n\nLiturgy note', JSON.stringify(M('Bring candles', '', 'Liturgy note')));
check('...untouched when the liturgy has none', M('  Bring candles  ', '', '') === '  Bring candles  ');
check('...and not twice when they already hold the liturgy\'s', M('Bring candles\n\nLiturgy note', '', 'Liturgy note') === 'Bring candles\n\nLiturgy note');
check('a liturgy loaded over another: the last one\'s notes go, the team\'s stay',
  M('Old liturgy', 'Old liturgy', 'New liturgy') === 'New liturgy' && M('Bring candles\n\nOld liturgy', 'Old liturgy', 'New liturgy') === 'Bring candles\n\nNew liturgy',
  JSON.stringify(M('Bring candles\n\nOld liturgy', 'Old liturgy', 'New liturgy')));

// ------------------------------------------------------------ 5. a liturgy loaded over waiting songs
console.log('\n5. A liturgy loaded over songs that wait');
let L = null, lErr = '';
try {
  const order = {
    id: 'o1', type: 'traditional',
    sectionLayout: [{ id: 'wo-section-3', title: 'Entrance Hymn', serviceSectionId: 'preparation' }],
    allItems: [], template: { serviceNotes: 'Bring candles' }
  };
  const songs = [
    S('a', "Mary's Boy Child", 'wo-section-3'),
    S('jw', 'Jesus What a Wonderful Child', ''),
    { id: 'blank1', itemType: 'blank', serviceSections: [], sectionId: '' }
  ];
  const d = { sectionLayout: [{ id: 'wo-section-3', title: 'Entrance Hymn', serviceSectionId: 'preparation' },
                              { id: 'wo-section-11', title: 'Offertory', serviceSectionId: 'offering' }],
              items: [], songs: [], serviceNotes: 'Christmas liturgy note' };
  const env = { currentOrderData: order, currentOrderType: 'traditional', songOrderSections: songs, toasts: [], orderStructures: { traditional: [] } };
  const body =
    'var currentOrderData = env.currentOrderData, currentOrderType = env.currentOrderType, songOrderSections = env.songOrderSections, orderStructures = env.orderStructures;\n' +
    'var _svlUse = "", _svlOpen = "", _lbdUndoStack = [], LiturgyModule;\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout.map(function(s) { return { id: s.id, title: s.title, serviceSectionId: s.serviceSectionId }; }); }\n' +
    'function _svlUseSnap() { return {}; } function _lbdChange(f) { return f() !== false; }\n' +
    'function _lbdPfx() { return "o1__"; } var _u = 0; function _lbdUid() { return String(++_u); }\n' +
    'function _lbdLibSong() { return null; } function _woNewSongEntry() { return {}; } function _lbdSortSongsByService() {}\n' +
    'function _svlSuppInto() { return { items: [], from: [] }; } function _lbdCloseSheet() {} function _woUndoOpts() { return {}; }\n' +
    'function showToast(m) { env.toasts.push(m); } function _lbdFillReadings() { return Promise.resolve(0); }\n' +
    ['_svlKeepsId', '_svlOwnWords', '_svlSongSec', '_svlTradPlace', '_svlNotesMerge', '_svlApply'].map(fn).join('\n') + '\nreturn _svlApply;';
  new Function('env', body)(env)(d, { kind: 'saved', id: 'svl1', title: 'Christmas Day' }, false, true, {});
  L = { songs, order, toasts: env.toasts };
} catch (x) { lErr = x.message; }
check('the waiting song still waits; the placed one keeps its section',
  !!L && JSON.stringify(L.songs[1].serviceSections) === '[]' && JSON.stringify(L.songs[0].serviceSections) === '["wo-section-3"]', lErr);
check('...the toast says one song is still waiting (a blank page is not a song)',
  !!L && /\. 1 song is still waiting for a section, at the foot of the page: choose where it is sung/.test(L.toasts[0] || ''), L && L.toasts[0]);
check('...and the service notes the team typed stay, the liturgy\'s after them, remembered for the next load',
  !!L && L.order.template.serviceNotes === 'Bring candles\n\nChristmas liturgy note' && L.order.template.serviceNotesFrom === 'Christmas liturgy note',
  L && JSON.stringify(L.order.template.serviceNotes));

// ------------------------------------------------------------ 6. the Songbook's Add a song
console.log('\n6. The Songbook\'s Add a song: Not decided yet');
function sbWorld(cur, secs) {
  const B = { sheet: null, added: [], toasts: [], sel: '' };
  const body = [
    'var _SBM_WAIT = "__wait__", _sbmSid = null, _sbmIndexOpen = true, songOriginalLyrics = {}, songOriginalRichLyrics = {}, sbTransposeSteps = {};',
    'var document = { getElementById: function(id) { if (id === "sbmAddSec") return { value: B.sel }; if (id === "sbmAddQ") return { value: B.q || "" };',
    '  if (id === "newSongTitle") return B.titleEl; return null; } };',
    'var localStorage = { setItem: function() {} }, currentOrderData = B.order = { id: "o1" }, window = B.win = {};',
    'function openNewSongFromWO() { B.formOpened = true; } function _sbmBookOpen() { return !B.closed; }',
    'function setTimeout() {} function _sbFoldPhone() { return true; }',
    'function escapeHtml(t) { return String(t); } function escapeJsArg(t) { return String(t); }',
    'function _sbmOrderBook() { return true; } function _sbmCanAdd() { return true; } var _sbStandaloneId = null; function _sbmSong() { return B.cur; }',
    'function _woSectionList() { return B.secs; }',
    'function _woSongFirstSec(s) { return (s.serviceSections || [])[0] || ""; }',
    'function _sbmSheet(t, h) { B.sheet = h; } function sbmAddSongFilter() {}',
    'function _lbdLibSong(id) { return { id: id, title: "Song " + id }; }',
    'function _woAddSongWaiting(l) { B.added.push(["wait", l.id]); return { id: "w-" + l.id }; }',
    'function _woAddSongToSection(sec, l) { B.added.push([sec, l.id]); return { id: "s-" + l.id }; }',
    'function formatLyricsWithHighlights() { return ""; } function _sbArrSeedMarks() {} function _sbmCloseSheet() { B.sheetClosed = true; } function renderSongbookLive() {}',
    'function _lbdSecTitle(id) { return id; } function showToast(m) { B.toasts.push(m); }',
    fn('sbmAddSong'), fn('sbmAddSongPick'), fn('_sbmAddPicked'), fn('sbmNewSong'),
    'var none = function() { B.missing = true; };',
    'return { open: sbmAddSong, pick: sbmAddSongPick, newSong: typeof sbmNewSong === "function" ? sbmNewSong : none };'
  ].join('\n');
  B.cur = cur; B.secs = secs;
  Object.assign(B, new Function('B', body)(B));
  return B;
}
let B = sbWorld(S('x', 'Waiting one', ''), SECS);
B.open();
check('Sung in offers Not decided yet first, chosen when the song in front is waiting',
  !!B.sheet && /<select id="sbmAddSec"[^>]*><option value="__wait__" selected>Not decided yet \(waits for the liturgy\)<\/option><option value="wo-section-3">/.test(B.sheet), B.sheet && B.sheet.slice(0, 300));
B = sbWorld(S('x', 'Placed', 'wo-section-9'), SECS); B.open();
check('...the section of the song in front otherwise', /<option value="wo-section-9" selected>/.test(B.sheet || '') && !/__wait__" selected/.test(B.sheet || ''));
B = sbWorld(null, []); B.open();
check('...and an order with no sections yet can still take songs, waiting', /<option value="__wait__" selected>/.test(B.sheet || ''), B.sheet);
B = sbWorld(null, SECS); B.sel = '__wait__'; B.pick('jw');
check('picked with Not decided yet, the song waits, and the toast says the Builder places it',
  JSON.stringify(B.added) === '[["wait","jw"]]' && /Its place is not decided yet/.test(B.toasts[0] || ''), JSON.stringify(B.added));
B = sbWorld(null, SECS); B.sel = 'wo-section-3'; B.pick('jw');
check('...picked with a section, it goes into that section as before', JSON.stringify(B.added) === '[["wo-section-3","jw"]]');
check('the search disables, while waiting, a song the service has anywhere',
  /var here = !!\(o && \((?:book \|\| )?wait \|\| _woSongCopyIn\(s\.id, secId, list\)\)\);/.test(fn('sbmAddSongFilter')));

// ------------------------------------------------------------ 6b. Add New Song
// From the operator, the same day, on a screenshot of this sheet: "add a
// button that says 'Add New Song' and it will direct the user to the add
// song modal ... without having to exit the songbook page".
console.log('\n6b. The Songbook\'s Add a song: Add New Song');
B = sbWorld(null, SECS); B.open();
check('the sheet has Add New Song under the search, opening the library\'s form',
  /<button type="button" class="sbm-add__new" onclick="WO\.sbmNewSong\(\)">[^]*Add New Song<small>/.test(B.sheet || '') &&
  (B.sheet || '').indexOf('sbmAddQ') < (B.sheet || '').indexOf('sbm-add__new') && (B.sheet || '').indexOf('sbm-add__new') < (B.sheet || '').indexOf('sbmAddList'),
  (B.sheet || '').slice(-400));
B = sbWorld(null, SECS); B.sel = 'wo-section-9'; B.q = 'O Holy Night';
B.titleEl = { value: '', fired: 0, dispatchEvent: function() { this.fired++; } };
B.newSong();
check('Add New Song closes the sheet, opens the Add Song form, its title what was searched for',
  !B.missing && B.sheetClosed && B.formOpened && B.titleEl.value === 'O Holy Night' && B.titleEl.fired === 1 && typeof B.win._lhcNewSongThen === 'function');
if (typeof B.win._lhcNewSongThen === 'function') B.win._lhcNewSongThen('ohn');
check('...saved, the song goes into the section Sung in said, and is shown', JSON.stringify(B.added) === '[["wo-section-9","ohn"]]' && /to wo-section-9/.test(B.toasts[0] || ''), JSON.stringify(B.added));
B = sbWorld(null, SECS); B.sel = '__wait__'; B.titleEl = null; B.newSong();
if (typeof B.win._lhcNewSongThen === 'function') B.win._lhcNewSongThen('ohn');
check('...or waits, when Sung in said Not decided yet', JSON.stringify(B.added) === '[["wait","ohn"]]', JSON.stringify(B.added));
B = sbWorld(null, SECS); B.sel = 'wo-section-3'; B.titleEl = null; B.newSong(); B.closed = true;
if (typeof B.win._lhcNewSongThen === 'function') B.win._lhcNewSongThen('ohn');
check('...saved after the Songbook was closed, it goes only into the library, and the toast says so',
  B.added.length === 0 && /The song is in the library/.test(B.toasts[0] || ''), JSON.stringify(B.toasts));
B = sbWorld(null, SECS); B.sel = 'wo-section-3'; B.titleEl = null; B.newSong(); B.order.id = 'o2';
if (typeof B.win._lhcNewSongThen === 'function') B.win._lhcNewSongThen('ohn');
check('...nor into another service opened meanwhile', B.added.length === 0);
check('a search that finds nothing offers it as a new song, titled with the search, and the module exports it',
  /'<span class="sbm-add__t">Add “' \+ escapeHtml\(String\(\(document\.getElementById\('sbmAddQ'\) \|\| \{\}\)\.value \|\| ''\)\.trim\(\)\) \+ '” as a new song'/.test(fn('sbmAddSongFilter')) &&
  has(/sbmAddSongPick: sbmAddSongPick, sbmNewSong: sbmNewSong,/));
check('a cancelled form adds nothing: closing it forgets the hand-over, a save takes it first',
  has(/if \(modalId === 'addSongModal'\) window\._lhcNewSongThen = null;/) && has(/var _then = window\._lhcNewSongThen;\r?\n\s*window\._lhcNewSongThen = null;/));

// ------------------------------------------------------------ 7. where the Songbook says it is
console.log('\n7. The Songbook says Not decided yet');
const place = (sec, standalone) => { try { return new Function('sec', 'standalone',
  'var _sbStandaloneId = standalone ? "sb1" : null, currentOrderData = { id: "o1" };\n' +
  'function _sbmSectionLabel(s) { return sec; }\n' + fn('_sbmPlaceLabel') + '\nreturn _sbmPlaceLabel({ id: "x" });')(sec, standalone); } catch (x) { return '?'; } };
check('a song in a section: its section', place('1. Entrance Hymn', false) === '1. Entrance Hymn');
check('...a song waiting: Not decided yet', place('', false) === 'Not decided yet');
check('...a standalone songbook has no sections to wait for', place('', true) === '');
check('the song list, the side list and the song picker read it',
  has(/var sub = \[_sbmPlaceLabel\(x\), x\.artist \|\| ''\]/) && has(/\(\(_sbmPlaceLabel\(x\) \|\| x\.artist\) \? '<small>'/) && has(/'It is on this one now' : '', _sbmPlaceLabel\(x\)\]/));
let rows = null;
try {
  rows = new Function(
    'var currentOrderData = { id: "o1" }, _sbStandaloneId = null;\n' +
    'function _woMedleys() { return []; } function _woSectionList() { return [{ id: "wo-section-3", title: "Entrance Hymn" }]; }\n' +
    'function _woUnits(l) { return l.map(function(s) { return { md: null, items: [s] }; }); }\n' +
    'function _sbmSongs() { return [{ id: "a", title: "Placed", sec: "wo-section-3" }, { id: "b", title: "Waiting", sec: "" }]; }\n' +
    'function _sbmSectionLabel(s) { return s.sec ? "Entrance Hymn" : ""; } function _woSongFirstSec(s) { return s.sec; } function _sbSungKey() { return ""; }\n' +
    fn('_sbShareRows') + '\nreturn _sbShareRows();')();
} catch (x) {}
check('the shared song list heads the waiting songs Not decided yet',
  !!rows && rows[0].section === 'Entrance Hymn' && rows[1].section === 'Not decided yet', JSON.stringify(rows));

// ------------------------------------------------------------ 8. the Builder's page and sheet
console.log('\n8. The Builder: Songs waiting for a section, and Add a song that waits');
let tray = '';
try {
  tray = new Function('function _lbdEsc(t) { return String(t); }\n' + fn('_lbdUnplacedHtml') + '\nreturn _lbdUnplacedHtml;')()(
    [{ id: 'jw', title: 'Jesus What a Wonderful Child' }], SECS);
} catch (x) {}
check('the foot of the page: Songs waiting for a section, a line saying why, an Add a song, each with Place in',
  /Songs waiting for a section <span class="lbw-badge">1<\/span>/.test(tray) && /data-act="wait-add"/.test(tray) &&
  /Not decided yet\. The worship team can practise them in the Songbook/.test(tray) && /data-field="place-song"/.test(tray), tray.slice(0, 200));
check('...its Add a song opens the song sheet waiting', has(/case 'wait-add': _lbdOpenSongSheet\('', '', true\); break;/));
const sheet = fn('_lbdOpenSongSheet');
check('the sheet from a section has a Not decided yet tick; with no section it always waits',
  /\(secId \? '<label class="lbd-check lbd-check--wait"><input type="checkbox" data-sfield="wait"'/.test(sheet) &&
  /wait: !!wait \|\| !secId/.test(sheet));
check('...the tick changes what a pick does, and the list it is picked from',
  has(/if \(f === 'wait'\) \{ st\.wait = !!e\.target\.checked; _lbdRenderSongResults\(\); return; \}/) &&
  has(/if \(lib && st\.wait\) \{\r?\n\s*if \(_woAddSongWaiting\(lib\)\) \{/) &&
  /var here = !!\(o && \(st\.wait \|\| _woSongCopyIn\(s\.id, st\.sectionId, list\)\)\);/.test(fn('_lbdRenderSongResults')));
check('...and a new song made from it waits too', has(/if \(wait\) \{ if \(_woAddSongWaiting\(lib\)\) showToast\(/) && has(/_lbdNewSong\(nsSec, nsAfter, nsTitle, nsWait\);/));

finish();
