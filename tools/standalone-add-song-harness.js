'use strict';
// Regression harness: Add a song in a standalone songbook (gotcha 201).
//
// WHY THIS EXISTS
// The operator (2026-12-19), on LHC Caroling 2026's song list: "for
// standalone songbooks, can you also allow the user to add songs from it.
// Allow them to add existing songs and also new songs". Add a song was a
// service's alone: a standalone songbook said "Add songs ... from Song Finder,
// with the bookmark button", and its list, rail, More and empty page had no
// way to add one.
//
// So this checks, by running the shipped code:
//   1. where a song goes: after the song in front -- after its medley, never
//      inside one -- or at the end; numbered by a place not taken;
//   2. a library song added: in the list, in front, saved through the book's
//      own change (with its Undo), the Songbooks list's count kept;
//   3. the sheet: no "Sung in", where it goes, songs the book has disabled;
//   4. a new song: the library's form, and once saved, into the book where
//      the sheet said; another book open by then takes nothing;
//   5. the wiring: every way in, the book's save telling the others when
//      its songs changed.
//
// USAGE
//   node tools/standalone-add-song-harness.js [path/to/file.html] [--expect-broken]
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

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
const fn = (name) => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));
const fnOrStub = (name) => fn(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };

if (EXPECT_BROKEN) {
  section('negative control: a standalone songbook cannot add a song from inside it');
  check('ABSENT: Add a song for a standalone book', /function _sbmAddToBook\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

// A standalone book of five songs, 2-3-4 a medley; the library has more.
const LIB = { a: 'Do You Hear', b: 'Silent Night', c: 'Holy Holy Holy', d: 'O Holy Night', e: 'Joy to the World', f: 'The First Noel', g: 'Hark the Herald' };
function world(o) {
  o = o || {};
  const W = { toasts: [], saves: 0, sheet: null, closed: 0, renders: 0, stored: {}, cache: null, held: !!o.held, formOpened: 0 };
  const songs = (o.songs || ['a', 'b', 'c', 'd', 'e']).map((k, i) => ({ id: 'sbsong_' + k + '_' + i, songId: k, title: LIB[k] }));
  W.songs = songs;
  const f = new Function('W', 'o', 'songs', 'LIB', `
    var _sbStandaloneId = o.book === undefined ? 'sb_1' : o.book, _sbmSid = o.front || songs[0].id, _sbmIndexOpen = true, _woSbUndo = null, _SBM_WAIT = '__wait__';
    var songOrderSections = songs, songOriginalLyrics = {}, songOriginalRichLyrics = {}, sbTransposeSteps = {};
    var currentOrderData = { id: 'standalone_sb_1', template: { medleys: [] }, songs: songs.slice() };
    var els = {}, document = { getElementById: function(id) { return els[id] || null; } };
    var localStorage = { getItem: function(k) { return W.stored[k] || null; }, setItem: function(k, v) { W.stored[k] = v; } };
    var window = { LHC_STATE: { songs: Object.keys(LIB).map(function(k) { return { id: k, title: LIB[k], artist: '', key: 'G', theme: '' }; }) }, renderSongbooksList: function() { W.cache = 'redrawn'; } };
    function _sbmSong() { for (var i = 0; i < songOrderSections.length; i++) if (songOrderSections[i].id === _sbmSid) return songOrderSections[i]; return null; }
    function _sbmSongs() { return songOrderSections; }
    function _woMedleys() { return o.medleys || [{ id: 'm1', songs: [songs[1].id, songs[2].id, songs[3].id] }]; }
    function _lbdLibSong(id) { return LIB[id] ? { id: id, title: LIB[id], lyrics: '' } : null; }
    function _woNewSongEntry(lib, sec) { return { id: 'x', songId: lib.id, title: lib.title, serviceSections: [sec], masterLyrics: '' }; }
    function _sbStandaloneHeld() { return W.held; }
    function autoSaveOrder() { W.saves++; }
    function _sbArrSeedMarks() {} function formatLyricsWithHighlights() { return ''; }
    function _sbmCloseSheet() { W.closed++; } function renderSongbookLive() { W.renders++; }
    function _sbmSheet(t, h) { W.sheet = h; els.sbmSheet = { setAttribute: function() {} }; }
    function _sbFoldPhone() { return true; } function setTimeout(f) {}
    function escapeHtml(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    function escapeJsArg(t) { return String(t); }
    function _sbmOrderBook() { return !_sbStandaloneId && !!currentOrderData; }
    function _woSectionList() { return []; } function _woSongCopyIn() { return null; }
    function _sbmBookOpen() { return !W.shut; }
    function openNewSongFromWO() { W.formOpened++; els.newSongTitle = { value: '', dispatchEvent: function() {} }; }
    function _sbmAddPicked() { W.servicePicked = true; }
    function showToast(m, t, opts) { W.toasts.push({ m: m, opts: opts }); }
    var Event = function() {};
    ${fnOrStub('_woUnits')}
    ${fnOrStub('_woSongsChange')}
    ${fnOrStub('_woUndoOpts')}
    ${fnOrStub('_woSbUndoTo')}
    ${fnOrStub('_sbmCanAdd')}
    ${fnOrStub('_sbmBookAfterIndex')}
    ${fnOrStub('_sbStandaloneEntry')}
    ${fnOrStub('_sbStandaloneListCache')}
    ${fnOrStub('_sbmAddToBook')}
    ${fnOrStub('_sbmAddSongBook')}
    ${fnOrStub('sbmAddSong')}
    ${fnOrStub('sbmAddSongFilter')}
    ${fnOrStub('sbmAddSongPick')}
    ${fnOrStub('sbmNewSong')}
    return {
      add: _sbmAddToBook, open: sbmAddSong, pick: sbmAddSongPick, newSong: sbmNewSong, canAdd: _sbmCanAdd,
      titles: function() { return songOrderSections.map(function(s) { return s.title; }); },
      ids: function() { return songOrderSections.map(function(s) { return s.id; }); },
      front: function() { return _sbmSid; }, setEl: function(id, v) { els[id] = v; },
      setBook: function(b) { _sbStandaloneId = b; }, order: function() { return currentOrderData; }, setOrder: function(x) { currentOrderData = x; },
      win: function() { return window; }
    };`);
  Object.assign(W, f(W, o, songs, LIB));
  return W;
}

section('1. where a song goes');
const w1 = world({ front: 'sbsong_c_2' });
T(() => w1.add({ id: 'f', title: LIB.f }, 'after'));
check('after the song in front -- after its whole medley, never inside it', T(() => w1.titles()), ['Do You Hear', 'Silent Night', 'Holy Holy Holy', 'O Holy Night', 'The First Noel', 'Joy to the World']);
check('...numbered by a place not taken', T(() => w1.ids()[4]), 'sbsong_f_5');
const w2 = world({ front: 'sbsong_a_0' });
T(() => w2.add({ id: 'f', title: LIB.f }, 'after'));
check('after a song in no medley: straight after it', T(() => w2.titles()[1]), 'The First Noel');
const w3 = world({ front: 'sbsong_a_0' });
T(() => w3.add({ id: 'f', title: LIB.f }, 'end'));
check('at the end, when asked', T(() => w3.titles().slice(-1)[0]), 'The First Noel');
const w4 = world({ songs: ['a', 'b'], medleys: [] });
// After a song was taken out the count can name an entry still there.
w4.songs.push({ id: 'sbsong_f_3', songId: 'f', title: LIB.f });
T(() => w4.add({ id: 'f', title: LIB.f }, 'end'));
check('the place in its id is one no song holds', T(() => w4.ids().slice(-1)[0]), 'sbsong_f_4');

section('2. a library song added');
check('it is the song in front, drawn, the sheet shut', [w1.front(), w1.renders > 0, w1.closed > 0], ['sbsong_f_5', true, true]);
check('saved through the book\'s own change', w1.saves, 1);
check('...said, with its place and an Undo', w1.toasts[0] && [w1.toasts[0].m, w1.toasts[0].opts && w1.toasts[0].opts.action], ['Added \u201cThe First Noel\u201d to the songbook as song 5. Drag it in the song list to move it.', 'Undo']);
T(() => w1.toasts[0].opts.onAction());
check('Undo takes it out again', T(() => w1.titles().indexOf('The First Noel')), -1);
const w5 = world({ held: true });
check('a book that could not be read in full adds nothing (its saves are held, gotcha 181)', [T(() => w5.add({ id: 'f', title: LIB.f }, 'end')), w5.titles().length], [false, 5]);
const w6 = world();
w6.stored.lhc_standalone_songbooks = JSON.stringify([{ id: 'sb_1', songIds: ['a'], songCount: 1 }]);
T(() => w6.add({ id: 'g', title: LIB.g }, 'end'));
check('the device\'s list of songbooks keeps the new count', T(() => JSON.parse(w6.stored.lhc_standalone_songbooks)[0].songCount), 6);
check('the song in front is remembered for the book', w6.stored.lhc_sbm_song_sb_1, 'sbsong_g_5');

section('3. the sheet');
const w7 = world({ front: 'sbsong_b_1' });
T(() => w7.open());
check('a standalone book gets the sheet, not "from Song Finder"', !!w7.sheet && !w7.toasts.length);
check('...no "Sung in"; where it goes: after the song in front, or at the end', [/id="sbmAddSec"/.test(w7.sheet), /<option value="after" selected>After \u201cSilent Night\u201d<\/option>/.test(w7.sheet), /<option value="end">At the end of the songbook<\/option>/.test(w7.sheet)], [false, true, true]);
check('...and Add New Song, into this songbook', /Add New Song<small>[^<]*goes straight into this songbook/.test(w7.sheet));
// The list, drawn by the real filter against the book's songs.
const list = { innerHTML: '' };
const w8 = world();
w8.setEl('sbmAddList', list); w8.setEl('sbmAddQ', { value: '' });
T(() => w8.open());
check('songs the book has: disabled, "In this songbook"', [/<button class="sbm-add__song" disabled[^>]*>[^]*?Silent Night[^]*?In this songbook/.test(list.innerHTML), /<button class="sbm-add__song" onclick="WO\.sbmAddSongPick\('f'\)">/.test(list.innerHTML)], [true, true]);
w8.setEl('sbmAddAt', { value: 'end' });
T(() => w8.pick('g'));
check('picked: into the book where the sheet said', T(() => w8.titles().slice(-1)[0]), 'Hark the Herald');

section('4. a new song');
const w9 = world({ front: 'sbsong_a_0' });
w9.setEl('sbmAddAt', { value: 'after' }); w9.setEl('sbmAddQ', { value: 'Angels We Have Heard' });
T(() => w9.newSong());
const then = w9.win()._lhcNewSongThen;
check('the library\'s form opens, the hand-over waiting', [w9.formOpened, typeof then], [1, 'function']);
T(() => then('g'));
check('once saved: into the book where the sheet said (after the song in front)', T(() => w9.titles()[1]), 'Hark the Herald');
check('...not as a service\'s song', !w9.servicePicked);
const w10 = world(); w10.setEl('sbmAddAt', { value: 'end' });
T(() => w10.newSong());
const then10 = w10.win()._lhcNewSongThen;
w10.setBook('sb_2');
T(() => then10('g'));
check('another songbook open by then: it goes only into the library, and says so', [w10.titles().length, /The song is in the library\. Add it to the songbook/.test((w10.toasts[0] || {}).m || '')], [5, true]);
const w11 = world(); w11.setEl('sbmAddAt', { value: 'end' });
T(() => w11.newSong());
w11.shut = true;
T(() => w11.win()._lhcNewSongThen('g'));
check('the songbook closed by then: nothing added', w11.titles().length, 5);

section('5. the wiring');
check('every way in: the song list, its rail, the phone\'s list, More, and an empty book', [
  /\(_sbmCanAdd\(\) && !pick \? '<button class="sbm-side__add" onclick="WO\.sbmAddSong\(\)">/.test(SRC),
  /\(_sbmCanAdd\(\) \? '<button type="button" class="sbm-side__dot sbm-side__dot--add"/.test(SRC),
  /\(_sbmCanAdd\(\) && !_sbmReorder && !pick \? '<button class="sbm-chip" onclick="WO\.sbmAddSong\(\)">/.test(SRC),
  /if \(_sbmCanAdd\(\)\) rows\.push\(\['fa-plus', 'Add a song', 'WO\.sbmAddSong\(\)'/.test(SRC),
  /'<p class="sbm-empty">This songbook is empty\.<\/p><button class="sbm-btn sbm-btn--primary sbm-btn--block" onclick="WO\.sbmAddSong\(\)">/.test(SRC)], [true, true, true, true, true]);
check('...Move to section stays a service\'s', /if \(order && song\) rows\.push\(\['fa-right-left', 'Move to section/.test(SRC));
const save = fn('saveCurrentOrder') || '';
check('the book\'s save tells the others when its songs changed, and takes its own change as seen', /var _listMoved = songIds\.join\('\|'\) !== \(_sbOriginalSongIds \|\| \[\]\)\.join\('\|'\);/.test(save) && /if \(_listMoved && typeof _sbmLiveSend === 'function'\) _sbmLiveSend\(\);/.test(save));
check('a saved medley\'s song shares the entry maker', /e = _sbStandaloneEntry\(lib\);\s*songOrderSections\.push\(e\);/.test(fn('_mdsAddToBook') || ''));

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
