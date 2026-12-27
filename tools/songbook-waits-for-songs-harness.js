'use strict';
// Regression harness: a songbook opened from its link waits for its songs
// (gotcha 230).
//
// WHY THIS EXISTS
// On a slow connection a link to one of your own songbooks (Song Finder's: a
// list of library songs) opened before the song library had been read, said
// "This songbook is empty", and stayed so. The operator, asked: "Yes, fix it"
// (2026-12-28).
//
// So this checks, by running the shipped code against stand-ins that answer
// only when told:
//   1. the library's read is kept, and is what the songbook waits on;
//   2. it opens with its songs once they are in, and nothing draws it before;
//   3. a read that fails is asked for again, then said, with Try Again;
//   4. closed while it loads, it stays closed, and nothing is saved;
//   5. another songbook asked for meanwhile is the one that opens;
//   6. a service's songbook, closed while it loads, stays closed too.
//
// USAGE
//   node tools/songbook-waits-for-songs-harness.js [path/to/file.html] [--expect-broken]
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
// From the line `  function name(` to its own closing line. The names are
// WO's; the page's first scripts have two of the same, so the last is taken.
function fn(name) {
  let i = -1;
  LINES.forEach((l, k) => { if (l.startsWith('  function ' + name + '(')) i = k; });
  if (i < 0) return 'function ' + name + '() { throw new Error("' + name + ' is missing"); }';
  if (/\}\s*$/.test(LINES[i])) return LINES[i];
  let j = i; while (LINES[j] !== '  }') j++;
  return LINES.slice(i, j + 1).join('\n');
}

if (EXPECT_BROKEN) {
  section('negative control: a songbook opens without waiting for its songs');
  check('ABSENT: the wait', /function _sbSongsIn\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const SONGS = [{ id: 'a', title: 'Abide With Me', lyrics: 'x' }, { id: 'b', title: 'Holy Holy Holy', lyrics: 'y' }];
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); for (let i = 0; i < 40; i++) await Promise.resolve(); };
const later = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); p.ok = ok; p.no = no; return p; };

// The opening of a songbook, with everything round it standing in.
function world(o) {
  o = o || {};
  const W = { toasts: [], saves: 0, drawn: [], timers: [], asked: 0, left: 0, list: later(), rows: {}, lib: null };
  const cls = new Set();
  const modal = { style: { display: 'none' }, classList: { contains: c => cls.has(c), remove: c => cls.delete(c), add: c => cls.add(c) } };
  const body = { innerHTML: '', querySelector: () => null };
  W.modal = modal; W.body = body; W.cls = cls;
  const win = { STATE: { songs: [] }, loadSongs: () => { W.asked++; const p = later(); W.again = p; return p; } };
  if (!o.noRead) win.lhcSongsLoad = W.lib = later();
  W.win = win;
  const el = W.note = { textContent: '' };
  const doc = { getElementById: id => { if (id === 'sbVerWarn') { W.closedWhole = 1; throw new Error('closed as a songbook that was shown'); } return id === 'songbookLiveModal' ? modal : null; },
    querySelector: s => { if (s !== '.sb-wait__note') return null; const m = /class="sb-wait__note"[^>]*>([^<]*)</.exec(body.innerHTML); if (!m) return null; el.textContent = m[1]; return el; } };
  const f = new Function('W', 'window', 'document', 'setTimeout', 'clearTimeout', 'localStorage', 'console', `
    var STATE = window.STATE, currentOrderData = ${o.order ? "{ id: 'order_1', title: 'Sunday' }" : 'null'}, songOrderSections = [], _sbStandaloneId = null, _sbPrevOrderId = null;
    var _autoSaveTimer = null, _loadingOrder = false, _sbOriginalSongIds = [], _sbStandaloneUnread = false, _sbListFromDevice = false;
    var sbPageMargins = {}, sbManualBreaks = {}, sbSongFontOverrides = {}, sbPaths = {}, sbImgPaths = {}, sbTextAnnots = {}, sbTransposeSteps = {}, songOriginalLyrics = {}, songOriginalRichLyrics = {}, sbSongLastView = {};
    var _tplLoadedForOrder = null, currentOrderType = '';
    function $(id) { return id === 'songbookLiveModal' ? W.modal : id === 'sbBody' ? W.body : null; }
    function escapeHtml(s) { return String(s); }
    function escapeJsArg(s) { return String(s); }
    function showToast(m, k) { W.toasts.push(m); }
    function saveCurrentOrder() { W.saves++; } function sbFlushSave() { W.saves++; }
    function _lbdSetActive() {} function _woHideEditor() {} function _sbProjHydrate() {} function _sbApplyStoredSongLayouts() {}
    function _sbStandaloneItems() { return []; } function _sbRememberOpened() {} function sbLoadFontSettings() {} function sbSetSaveStatus() {}
    function _woSyncLibLinks() { return 0; } function _sbLiveSeed() { W.noted = (W.noted || 0) + 1; } function sbEnsureVoiceLines() {} function _absorbOrderItem() {} function _woSplitSharedSongs() {} function _woSectionList() { return []; }
    function _sbmFontApply() { W.fonts = (W.fonts || 0) + 1; }
    function loadSlideBackgrounds() {} function formatLyricsWithHighlights(t) { return t; }
    function _sbmCoachClose() {} function _sbmViewClose() {} function _ascStop() {} function sbmFullScreen() {}
    function _sbLeaveStandalone() { W.left++; currentOrderData = null; songOrderSections = []; }
    function sbGetLiturgicalDay() { return ''; }
    var SBQ = window.SBQ = { loadOrder: function(id) { return (W.rows[id] = W.rows[id] || W.later()); }, _tplNote: function() {}, _adoptRows: function() {}, _noteKnownItems: function() {}, mediaLinks: null };
    var SBQ_SONGBOOKS = { loadAll: function() { return W.list; }, noteBase: function(id, b) { W.base = b; } };
    var sup = window._supabase = null;
    function _sbmRender() {
      ${/\n    if \(_sbStillOpening\(\)\) return;/.test(fn('_sbmRender').split('\n').slice(0, 4).join('\n')) ? 'if (_sbStillOpening()) return;' : ''}
      W.modal.classList.add('sbm-on'); W.drawn.push(songOrderSections.map(function(s) { return s.title; }).join(' + ') || 'EMPTY');
    }
    ${/var _sbOpening = [^\n]*/.exec(SRC)[0]}
    ${['_sbStillOpening', '_sbOpenStart', '_sbWaitSay', '_sbSongsIn', 'renderSongbookLive', '_openSongbookModal', 'openSongbook', 'openSongbookStandalone', 'openSongbookByOrderId', 'closeSongbook'].map(fn).join('\n')}
    return { own: openSongbookStandalone, order: openSongbookByOrderId, close: closeSongbook, draw: renderSongbookLive, still: _sbStillOpening, held: function() { return _sbStandaloneUnread; },
      now: function() { return [currentOrderData && currentOrderData.id, _sbStandaloneId]; } };
  `);
  W.later = later;
  const timers = (g, ms) => { W.timers.push({ g, ms }); return W.timers.length; };
  W.api = f(W, win, doc, timers, () => {}, { getItem: () => o.device || null, setItem: () => {} }, { error: () => {}, warn: () => {}, log: () => {} });
  W.books = [{ id: 'sb_1', name: 'Ours', songIds: ['a', 'b'], items: [] }, { id: 'sb_2', name: 'Other', songIds: ['b'], items: [] }, { id: 'sb_0', name: 'New', songIds: [], items: [] }];
  W.said = () => body.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  W.open = () => modal.style.display === 'flex' && cls.has('sbm-on');
  W.songsArrive = () => { win.STATE.songs = SONGS.slice(); };
  return W;
}
const noRow = () => new Error('Order not found: standalone_sb_1');

(async function() {
  section('1. The library\'s read is kept');
  {
    const mk = new Function('window', 'SBQ_SONGS', 'STATE', '$', 'showToast', 'console', `
      function populateFilterDropdowns() {} function _sfListIsShowing() { return false; } function renderSongs() {} function renderSongStats() {}
      ${fn('loadSongs')}
      return loadSongs;`);
    const w = {}, st = { songs: [] }, read = later();
    const load = mk(w, { getAll: () => read }, st, () => ({ textContent: '', style: {} }), () => {}, { error: () => {} });
    const p = load();
    check('it is the read on its way', w.lhcSongsLoad === p && !!p);
    read.ok(SONGS); await settle();
    check('and the songs are in when it ends', (await w.lhcSongsLoad, st.songs.length), 2);
  }
  check('the page can ask for it again', /\n  window\.loadSongs = loadSongs;/.test(SRC));

  section('2. A songbook waits for its songs');
  {
    const W = world();
    W.api.own('sb_1');
    check('it says that it is loading at once', [W.modal.style.display, /Loading songbook/.test(W.said())], ['flex', true]);
    W.list.ok(W.books); await settle();
    check('the songs not in: it is not opened', [W.drawn, W.api.still(), /empty/i.test(W.said())], [[], true, false]);
    W.api.draw();
    check('nothing else draws it meanwhile', [W.drawn, W.open()], [[], false]);
    check('...nor notes it, half read, as this device\'s copy', W.noted, undefined);
    const slow = W.timers.filter(t => t.ms === 8000)[0]; slow.g();
    check('after eight seconds it says the connection is slow', /connection is slow/.test(W.note.textContent));
    W.songsArrive(); W.lib.ok(); await settle();
    (W.rows['standalone_sb_1'] || later()).no(noRow()); await settle();
    check('they are in: it opens, with them', [W.open(), W.drawn], [true, ['Abide With Me + Holy Holy Holy']]);
    check('it asked for nothing twice, and said nothing', [W.asked, W.toasts], [0, []]);
    check('and what it compares its saves with has its songs', W.base && W.base.songIds, ['a', 'b']);
    W.api.draw();
    check('drawn again as ever after that', W.drawn.length, 2);
  }
  {
    const W = world(); W.songsArrive();
    W.api.own('sb_1'); W.list.ok(W.books); await settle(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    check('the songs in already: it waits for nothing', [W.open(), W.asked, W.drawn.length], [true, 0, 1]);
  }
  {
    const W = world();
    W.api.own('sb_0'); W.list.ok(W.books); await settle(); W.rows['standalone_sb_0'].no(noRow()); await settle();
    check('one with no songs in it opens without waiting', [W.open(), W.drawn], [true, ['EMPTY']]);
  }

  section('3. A read that fails');
  {
    const W = world();
    W.api.own('sb_1'); W.list.ok(W.books); W.lib.ok(); await settle();
    check('it is asked for once more', [W.asked, W.api.still()], [1, true]);
    W.songsArrive(); W.again.ok(); await settle(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    check('in this time: it opens', [W.open(), W.drawn.length], [true, 1]);
  }
  {
    const W = world();
    W.api.own('sb_1'); W.list.ok(W.books); W.lib.no(new Error('down')); await settle(); W.again.no(new Error('down')); await settle();
    check('failed again: said, never "empty"', [/songs could not be loaded/.test(W.said()), W.drawn, W.asked], [true, [], 1]);
    check('with a way to try again', /onclick="WO\.openSongbookStandalone\('sb_1'\)"/.test(W.body.innerHTML));
    W.api.own('sb_1'); await settle(); W.songsArrive(); W.again.ok(); await settle(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    check('tried again with the connection back, it opens', [W.open(), W.drawn], [true, ['Abide With Me + Holy Holy Holy']]);
  }
  {
    const W = world({ noRead: true });
    W.api.own('sb_1'); W.list.ok(W.books); await settle();
    check('no read on its way: it asks for one', W.asked, 1);
  }
  {
    const W = world(); W.songsArrive();
    W.api.own('sb_9'); W.list.ok(W.books); await settle();
    check('a songbook not on the list is said to have gone', /Songbook not found/.test(W.said()));
    const V = world(); V.songsArrive();
    V.api.own('sb_1'); V.list.no(new Error('down')); await settle();
    check('a list that could not be read is not', [/not found/.test(V.said()), /Could not open songbook/.test(V.said())], [false, true]);
  }
  {
    const W = world({ device: JSON.stringify([{ id: 'sb_1', name: 'Ours', songIds: ['a'], items: [] }]) }); W.songsArrive();
    W.api.own('sb_1'); W.list.no(new Error('down')); await settle(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    check('the device\'s own copy opens in its place, and is no base to save from', [W.open(), W.drawn, W.base, W.api.held()], [true, ['Abide With Me'], undefined, true]);
  }

  section('4. Closed while it loads');
  {
    const W = world();
    W.api.own('sb_1'); W.list.ok(W.books); await settle(); W.api.close();
    check('it closes, and saves nothing', [W.modal.style.display, W.saves, W.closedWhole], ['none', 0, undefined]);
    W.songsArrive(); W.lib.ok(); await settle();
    check('and stays closed once its songs are in', [W.modal.style.display, W.drawn, W.api.now()], ['none', [], [null, null]]);
  }
  {
    const W = world({ order: true }); W.songsArrive();
    W.api.own('sb_1'); W.list.ok(W.books); await settle();
    check('closed at its last read...', W.api.now(), ['standalone_sb_1', 'sb_1']);
    W.api.close(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    check('...it is let go of, and the order before it comes back', [W.modal.style.display, W.drawn, W.left, W.saves], ['none', [], 1, 0]);
  }
  {
    const W = world(); W.songsArrive();
    W.api.own('sb_1'); W.list.ok(W.books); await settle(); W.rows['standalone_sb_1'].no(noRow()); await settle();
    let whole = false; try { W.api.close(); } catch (e) { whole = /was shown/.test(e.message); }
    check('one that was shown is closed as ever, its work kept', whole);
  }

  section('5. Another one asked for meanwhile');
  {
    const W = world();
    W.api.own('sb_1'); W.list.ok(W.books); await settle(); W.api.own('sb_2'); await settle();
    W.songsArrive(); W.lib.ok(); await settle(); Object.keys(W.rows).forEach(k => W.rows[k].no(noRow())); await settle();
    check('the last one opens, once', [W.drawn, W.api.now()], [['Holy Holy Holy'], ['standalone_sb_2', 'sb_2']]);
  }

  section('6. A service\'s songbook');
  {
    const row = { order: { id: 'order_5', title: 'Sunday', occasion: 'Advent', template: {}, _inboxPresent: true }, items: [{ id: 'x', itemType: 'song', sourceId: 'a', title: 'Abide With Me', customizations: {}, content: {} }], _rows: [] };
    const W = world(); W.songsArrive();
    W.api.order('order_5'); W.api.draw();
    check('nothing draws it before it is read', [W.drawn, W.modal.style.display], [[], 'flex']);
    W.rows.order_5.ok(row); await settle();
    check('read, it opens', [W.open(), W.drawn], [true, ['Abide With Me']]);
    const V = world(); V.songsArrive();
    V.api.order('order_5'); V.api.close(); V.rows.order_5.ok(row); await settle();
    check('closed first, it stays closed', [V.modal.style.display, V.drawn], ['none', []]);
    const U = world(); U.songsArrive(); const day = later(); U.win.callGAS = () => day;
    U.api.order('order_5'); U.rows.order_5.ok(Object.assign({}, row, { order: Object.assign({}, row.order, { occasion: '' }) })); await settle();
    U.api.close(); day.ok({ success: false }); await settle();
    check('closed while its day is looked up, it stays closed', [U.modal.style.display, U.drawn], ['none', []]);
  }

  section('7. The wiring');
  check('Refresh leaves alone one still on its way', /function sbmLiveRefresh\(\) \{\n    if \(_sbStillOpening\(\)\) return;/.test(SRC));
  check('the song view is not drawn for one either', /\n    if \(_sbStillOpening\(\)\) return;/.test(fn('_sbmRender').split('\n').slice(0, 4).join('\n')));
  check('the Songs page\'s Try again has something to call', /onclick="loadSongs\(\)">Try again/.test(SRC) && /window\.loadSongs = loadSongs;/.test(SRC));

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('  FAIL the harness stopped: ' + e.stack); process.exit(1); });
