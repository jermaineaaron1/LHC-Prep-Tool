'use strict';
// Regression harness: Practice Tracks as the songbook's playlist, and a
// practice take kept to the songbook it was recorded in (gotcha 180).
//
// WHY THIS EXISTS
// The operator, 2026-12-16, with a drawing of Practice Tracks: every song of
// the songbook numbered, each opening and closing, its recordings each ticked,
// played, stopped and deleted, and "Play All -- Play only ticked selected
// recordings (By default select all)" -- "for the benefit and convenience of
// hearing in the car through bluetooth ... Allow them to play in a loop". And:
// "the recordings for a song are not as per songbook basis but rather song
// basis. This is not right ... The First Noel in the 24 Dec service can also
// see the Christmas Luncheon recording of the First Noel. They should be
// separated. Only show those recordings when a user ... loads that exact
// version of the song." Asked, they chose: the takes from before songbooks
// were noted filed with LHC Caroling 2026, and a version used from another
// songbook copying its recordings in.
//
// WHAT IT RUNS (the shipped code, sliced out of Index.html and run on stubs)
//   1. every reader of song_recordings keeps to the songbook in front, and a
//      store holding another songbook's takes is let go
//   2. the playlist: the next take, ticks, Play all, Repeat off / all / one,
//      next and back, Stop
//   3. one element plays every take, wired once (a locked phone plays on)
//   4. the lock screen and a car's buttons (Media Session)
//   5. Use: another songbook's recordings of the song copied in, and back out
//   6. a file is removed only once no take names it
//   7. the page: numbered songs that open and close, the ticks, Play all
//   8. the migration that files the takes from before
//
// USAGE
//   node tools/practice-tracks-playlist-harness.js [path/to/Index.html] [--expect-broken]
//
// --expect-broken is the negative control: pointed at master before this
// change, every check that says the feature is there must fail.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const ROOT = path.dirname(path.resolve(INDEX));

let failures = 0, passes = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function section(t) { console.log('\n' + t); }
function tryRun(f) { try { return f(); } catch (e) { return undefined; } }
async function tryAsync(f) { try { return await f(); } catch (e) { return undefined; } }
const settle = (ms) => new Promise((r) => setTimeout(r, ms || 0));

// A WO function: from "  function name(" to the next "  }" at its own indent.
function fn(name) {
  const m = new RegExp('\\n  function ' + name.replace(/\$/g, '\\$') + '\\(').exec(SRC);
  if (!m) return '';
  const end = /\r?\n  \}\r?\n/g;
  end.lastIndex = m.index + 1;
  const e = end.exec(SRC);
  return e ? SRC.slice(m.index + 1, e.index + e[0].length) : '';
}
// A global object or function: from its first line to the "};" closing it.
function globalOf(start) {
  const a = SRC.indexOf(start);
  if (a < 0) return '';
  const e = /\r?\n\};\r?\n/g;
  e.lastIndex = a;
  const m = e.exec(SRC);
  return m ? SRC.slice(a, m.index + m[0].length) : '';
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const escJs = (s) => esc(String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

// A stand-in for the database: a query records what it was asked, and
// answers the rows that match its eq / in filters.
function fakeDb(tables, log) {
  log = log || [];
  const from = (t) => {
    const q = { t, eqs: [], ins: [], op: 'select' };
    const rows = () => (tables[t] || []).filter((r) => q.eqs.every(([k, v]) => String(r[k]) === String(v)) && q.ins.every(([k, vs]) => vs.map(String).indexOf(String(r[k])) >= 0));
    const api = {
      select() { return api; },
      eq(k, v) { q.eqs.push([k, v]); return api; },
      in(k, vs) { q.ins.push([k, vs]); return api; },
      order() { return api; },
      limit() { return api; },
      insert(list) { q.op = 'insert'; q.list = list; return api; },
      delete() { q.op = 'delete'; return api; },
      then(res, rej) {
        log.push({ t, op: q.op, eqs: q.eqs.slice(), ins: q.ins.slice(), list: q.list });
        let out;
        if (q.op === 'insert') { out = (q.list || []).map((r, i) => Object.assign({ id: 'new-' + (i + 1) }, r)); (tables[t] = tables[t] || []).push(...out); }
        else if (q.op === 'delete') { const gone = rows(); tables[t] = (tables[t] || []).filter((r) => gone.indexOf(r) < 0); out = gone; }
        else out = rows();
        return Promise.resolve({ data: out }).then(res, rej);
      },
    };
    return api;
  };
  return { from, log, storage: { from: () => ({ remove: (l) => { log.push({ remove: l }); return Promise.resolve({}); } }) } };
}

(async () => {
// ============================================================ 1. a songbook's own takes
section('1. Every reader of the takes keeps to the songbook in front');
{
  const src = fn('_sbmLoadRecs'), scope = fn('_sbmRecsScope');
  fixPresent('Practice Tracks reads this songbook\'s takes alone (order_id)', /if \(bk\) q = q\.eq\('order_id', bk\);/.test(src));
  if (src && scope) {
    const db = fakeDb({ song_recordings: [
      { id: 't1', song_id: 's1', order_id: 'order_24dec' }, { id: 't2', song_id: 's1', order_id: 'standalone_sb_lunch' }, { id: 't3', song_id: 's1', order_id: 'order_24dec' }] });
    let book = 'order_24dec';
    const env = new Function('window', '_sbRecHooks', '_sbBaseSongId', '_sbmBookNow', '_sbRecOrdersLoad', '_sbmPracCount', '_sbmActive', '_sbmPaintSectionTakes', '_sbmPaintPartCounts', '_sbmLoad', '_sbmPaintPractice', 'document',
      'var _sbmRecs = {}, _sbmRecsAt = {}, _sbmRecsBook = null, _sbmPl = null, _sbmSid = "x", _sbmPlayer = {};\n' + scope + src +
      '\nreturn { load: _sbmLoadRecs, scope: _sbmRecsScope, recs: function() { return _sbmRecs; }, at: function() { return _sbmRecsAt; } };')(
      { _supabase: db }, () => {}, (s) => s.songId, () => book, () => Promise.resolve(false), () => '', () => false, () => {}, () => {}, () => {}, () => {}, { getElementById: () => null });
    env.load({ id: 'e1', songId: 's1' });
    await settle(5);
    check('the First Noel in the 24 Dec service: its own two takes, not the luncheon\'s', (env.recs().s1 || []).map((r) => r.id), ['t1', 't3']);
    book = 'standalone_sb_lunch';
    env.scope();
    check('another songbook opened: the store let go', [Object.keys(env.recs()).length, Object.keys(env.at()).length], [0, 0]);
    env.load({ id: 'e9', songId: 's1' });
    await settle(5);
    check('...and its own read', (env.recs().s1 || []).map((r) => r.id), ['t2']);
    // A read that lands after another songbook has opened is not kept.
    book = 'order_24dec'; env.scope();
    env.load({ id: 'e1', songId: 's1' });
    book = 'standalone_sb_lunch'; env.scope();
    await settle(5);
    check('a read that lands after another songbook opened is not taken', env.recs().s1, undefined);
  } else fixPresent('_sbmLoadRecs and _sbmRecsScope can be run', false);

  // The line and section recorder.
  const VR = globalOf('window.lhcVoiceRec = {');
  const W = globalOf('window.lhcTakeWait = {');
  if (VR && /_bookFresh/.test(VR)) {
    const db = fakeDb({ song_recordings: [
      { id: 'l1', song_id: 's1', order_id: 'A', line_id: 7 }, { id: 'l2', song_id: 's1', order_id: 'B', line_id: 7 }, { id: 'd1', song_id: 's1', order_id: 'A', line_id: null }] });
    const window = {};
    new Function('window', 'LHC_SUPABASE_BUCKET', 'showToast', 'console', VR)(window, 'b', () => {}, console);
    const R = window.lhcVoiceRec;
    let bk = 'A';
    R._sb = () => db; R.orderId = () => bk;
    await R.load('s1');
    check('the line recorder reads the songbook\'s takes alone', [(R._takes.s1['7'] || []).map((r) => r.id), R._drafts.s1.map((r) => r.id), R.loaded('s1')], [['l1'], ['d1'], true]);
    bk = 'B';
    check('...another songbook opened: not loaded for it', R.loaded('s1'), false);
    await R.load('s1');
    check('...its stores let go and read for it', [(R._takes.s1['7'] || []).map((r) => r.id), R._drafts.s1.length], [['l2'], 0]);
    bk = null;
    const p = R.load('s1');
    bk = 'A'; R._bookFresh();
    await p;
    check('...a read that lands after the songbook changed is not taken', R._takes.s1, undefined);
  } else fixPresent('the line recorder keeps to the songbook (lhcVoiceRec._bookFresh)', false);
  if (W && /rows: function\(songId, book\)/.test(W)) {
    const window = {};
    tryRun(() => new Function('window', W)(window));
    const T = window.lhcTakeWait;
    T._list = [{ id: 'w1', songId: 's1', orderId: 'A', made: 1 }, { id: 'w2', songId: 's1', orderId: 'B', made: 2 }];
    check('a take waiting to upload is listed in its own songbook only', [T.rows('s1', 'A').map((r) => r.__wid), T.rows('s1').length], [['w1'], 2]);
  } else fixPresent('a waiting take is listed in its own songbook (lhcTakeWait.rows(song, book))', false);
  fixPresent('...and the line recorder asks for the songbook\'s', /W\.rows\(songId, R\._bookNow\(\)\)\.filter\(function\(t\) \{ return t\.line_id != null/.test(VR) && /W\.rows\(songId, R\._bookNow\(\)\)\.filter\(function\(t\) \{ return t\.line_id == null/.test(VR));
  fixPresent('the Record sheet\'s list is the songbook\'s too', /if \(orderId\) q = q\.eq\('order_id', String\(orderId\)\);/.test(fn('sbLoadRecordings')));
  const ev = fn('_sbEvRecs');
  fixPresent('the Versions sheet reads every songbook\'s takes into a store of its own, not Practice Tracks\'', /_sbEvAll\[base\] = r\.data \|\| \[\];/.test(ev) && !/_sbmRecs\[base\] =/.test(ev)
    && /var recs = _sbEvAll\[base\] \|\| \[\];/.test(fn('_sbVerRender')));
}

// ============================================================ 2. the playlist
section('2. The playlist: the ticked takes, song by song, round again or not');
{
  const step = fn('_sbmPlStep');
  if (step) {
    const S = new Function(step + '\nreturn _sbmPlStep;')();
    const order = ['a', 'b', 'c', 'd'], on = (id) => id !== 'b';
    check('the next ticked take, an unticked one passed over', [S(order, on, 'a', 1, 'off'), S(order, on, 'c', 1, 'off')], ['c', 'd']);
    check('at the end: nothing with Repeat off, round again with Repeat all', [S(order, on, 'd', 1, 'off'), S(order, on, 'd', 1, 'all')], ['', 'a']);
    check('back: the one before, round from the start with Repeat all', [S(order, on, 'c', -1, 'off'), S(order, on, 'a', -1, 'off'), S(order, on, 'a', -1, 'all')], ['a', '', 'd']);
    check('the only ticked one goes round to itself; none ticked, nothing', [S(order, (id) => id === 'c', 'c', 1, 'all'), S(order, () => false, 'a', 1, 'all')], ['c', '']);
    check('from nowhere (nothing playing, or a take deleted): the first ticked', [S(order, on, '', 1, 'off'), S(order, on, 'gone', 1, 'off')], ['a', 'a']);
  } else fixPresent('_sbmPlStep is there', false);

  const names = ['_sbmPlState', '_sbmPlSaveOff', '_sbmPlOn', '_sbmPlGroups', '_sbmPlOrder', '_sbmPlStep', '_sbmPlIsOpen', 'sbmPlayAll', '_sbmPlEnded', 'sbmPlNext', 'sbmStop', 'sbmPlLoop', 'sbmPlTick', 'sbmPlTickSong', 'sbmPlTickAll', 'sbmPlFold', 'sbmPlFoldAll'];
  const srcs = names.map(fn);
  if (srcs.every(Boolean)) {
    const make = (store) => {
      const log = [];
      const songs = [{ id: 'e1', songId: 'noel', title: 'The First Noel' }, { id: 'e2', songId: 'silent', title: 'Silent Night' }, { id: 'e3', songId: 'noel', title: 'The First Noel' }];
      const takes = {
        noel: [{ id: 'n2', created_at: '2026-12-02' }, { id: 'n1', created_at: '2026-12-01' }, { id: 'wait:1', __waiting: true }],
        silent: [{ id: 's1', created_at: '2026-12-03' }],
      };
      const ls = store || {};
      const audio = () => ({ paused: false, currentTime: 0, pause() { this.paused = true; } });
      const env = new Function('window', '_sbmRecsScope', '_sbmSongs', '_sbBaseSongId', '_sbmRecsWith', '_sbmSong', '_sbmRecById', '_sbmPlGo', '_sbmStartAudio', '_sbmPaintPractice', '_sbmPaintPlayer', '_sbmPlPaintCtl', 'showToast', 'localStorage', 'document', 'log',
        'var _sbmPl = null, _sbmPlayer = null;\nvar _SBM_PL_LOOP = "lhc_sbm_pl_loop", _SBM_PL_OFF = "lhc_sbm_pl_off:", _SBM_PL_LOOPS = { off: "Repeat off", all: "Repeat all", one: "Repeat one" };\n' + srcs.join('\n') +
        '\nreturn { S: _sbmPlState, groups: _sbmPlGroups, order: _sbmPlOrder, playAll: sbmPlayAll, ended: _sbmPlEnded, next: sbmPlNext, stop: sbmStop, loop: sbmPlLoop, tick: sbmPlTick, tickSong: sbmPlTickSong, tickAll: sbmPlTickAll,' +
        ' fold: sbmPlFold, foldAll: sbmPlFoldAll, isOpen: _sbmPlIsOpen, player: function() { return _sbmPlayer; }, go: function(h) { _sbmPlayer = { rec: h.rec, inQueue: !!_sbmPl.queue, audio: { paused: false, currentTime: 0, pause: function() { this.paused = true; } } }; log.push("go " + h.rec.id); } };')(
        {}, () => 'order_24dec', () => songs, (s) => s.songId, (b) => takes[b] || [], () => songs[0],
        (id) => { for (const b of Object.keys(takes)) { const r = takes[b].find((x) => x.id === id); if (r) return { rec: r, song: songs.find((s) => s.songId === b), base: b }; } return null; },
        (h) => env.go(h), (p) => { log.push('again ' + p.rec.id); }, () => log.push('paint'), () => {}, () => {}, (m) => log.push('toast ' + m),
        { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } }, { getElementById: () => null }, log);
      return { env, log, ls };
    };
    let t = make();
    check('the songs in sung order, once each, numbered as the songbook numbers them', t.env.groups().map((g) => [g.num, g.base]), [[1, 'noel'], [2, 'silent']]);
    check('...each song\'s takes as they were recorded, a take waiting to upload last', t.env.groups()[0].takes.map((r) => r.id), ['n1', 'n2', 'wait:1']);
    check('the playlist: every take uploaded, in the page\'s order', t.env.order(), ['n1', 'n2', 's1']);
    check('every take ticked to start, Repeat all to start', [t.env.order().every((id) => !t.env.S().off[id]), t.env.S().loop], [true, 'all']);
    t.env.playAll();
    check('Play all: the first ticked take, as the playlist', [t.log.filter((l) => /^go /.test(l)), t.env.player().inQueue], [['go n1'], true]);
    t.env.ended(t.env.player());
    t.env.ended(t.env.player());
    check('...on to the next as each ends, across songs', t.log.filter((l) => /^go /.test(l)), ['go n1', 'go n2', 'go s1']);
    t.env.ended(t.env.player());
    check('...and round again with Repeat all', t.log.filter((l) => /^go /.test(l)).pop(), 'go n1');
    t.env.loop(); // all -> one
    t.env.ended(t.env.player());
    check('Repeat one: the same take again', [t.env.S().loop, t.log.indexOf('again n1') >= 0], ['one', true]);
    t.env.loop(); // one -> off
    t.env.tick('n2');
    t.env.next(1);
    check('Repeat off; a take unticked is passed over by next', [t.env.S().loop, t.log.filter((l) => /^go /.test(l)).pop()], ['off', 'go s1']);
    t.env.ended(t.env.player());
    check('...and at the end of the list with Repeat off it stops', [t.env.S().queue, t.log.filter((l) => /^go /.test(l)).pop()], [false, 'go s1']);
    check('the ticks are this device\'s, kept per songbook (the ones unticked)', JSON.parse(t.ls['lhc_sbm_pl_off:order_24dec']), ['n2']);
    check('...and the repeat chosen', t.ls.lhc_sbm_pl_loop, 'off');
    const t2 = make(t.ls);
    check('opened again: the ticks and the repeat as they were left', [t2.env.S().off, t2.env.S().loop], [{ n2: true }, 'off']);
    t2.env.tickSong('noel');
    check('a song\'s tick: every take of it when some were unticked...', Object.keys(t2.env.S().off), []);
    t2.env.tickSong('noel');
    check('...none when all were', Object.keys(t2.env.S().off).sort(), ['n1', 'n2']);
    t2.env.tickAll(false); t2.env.playAll();
    check('nothing ticked: Play all plays nothing and says so', [t2.log.filter((l) => /^go /.test(l)).length, t2.log.indexOf('toast Tick a recording to play') >= 0], [0, true]);
    t2.env.tickAll(true);
    check('Select all: every one again', Object.keys(t2.env.S().off), []);
    t2.env.playAll();
    t2.env.stop();
    check('Stop: the take back to its start, the playlist ended', [t2.env.player().audio.paused, t2.env.player().audio.currentTime, t2.env.S().queue], [true, 0, false]);
    t2.env.player().audio.currentTime = 12;
    t2.env.next(-1);
    check('back, a few seconds into a take: to its start, as a car\'s button is', t2.env.player().audio.currentTime, 0);
    check('the song in front open to start, the others shut', [t2.env.isOpen('noel'), t2.env.isOpen('silent')], [true, false]);
    t2.env.fold('silent'); t2.env.fold('noel');
    check('...each opened and closed by its name', [t2.env.isOpen('noel'), t2.env.isOpen('silent')], [false, true]);
    t2.env.foldAll();
    check('...and Open all', [t2.env.isOpen('noel'), t2.env.isOpen('silent')], [true, true]);
    const t3 = make({ 'lhc_sbm_pl_off:order_24dec': '["n1"]' });
    check('a new take starts ticked (only the unticked are kept)', t3.env.order().filter((id) => !t3.env.S().off[id]), ['n2', 's1']);
  } else fixPresent('the playlist\'s functions are there', false);

  const play = fn('sbmPlay');
  fixPresent('a take\'s own play: alone, unless the playlist is playing and it is ticked', /if \(!\(S\.queue && _sbmPlOn\(recId\) && !h\.rec\.__waiting\)\) S\.queue = false;/.test(play) && /_sbmPlGo\(h\);/.test(play));
}

// ============================================================ 3. one element
section('3. One element plays every take, its events wired once');
{
  const af = fn('_sbmAudioFor'), wire = fn('_sbmWire'), go = fn('_sbmPlGo');
  fixPresent('a sound take, and a video in the playlist, go through the playlist\'s one element', /var el = \(!_sbmIsVideo\(h\.rec\) \|\| S\.queue\) \? _sbmPlEl\(\) : null;/.test(go));
  if (af && wire) {
    class El { constructor() { this.ls = {}; this.preload = ''; } addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); } fire(t) { (this.ls[t] || []).forEach((f) => f({})); } setAttribute() {} set src(v) { this._s = v; } get src() { return this._s; } }
    const log = [];
    const env = new Function('window', 'Audio', 'document', 'LHC_SUPABASE_BUCKET', 'showToast', '_sbmPaintPlayer', '_sbmStopPlayer', '_sbmPlEnded', '_sbmPlOrder', 'sbmPlayToggle', 'log',
      'var _sbmPlayer = null, _sbmPl = { queue: true, errs: 0 };\nfunction _sbmIsVideo() { return false; }\nfunction _sbmSource(p) { p.audio.src = p.url; }\n' + af + wire +
      '\nreturn { make: _sbmAudioFor, set: function(p) { _sbmPlayer = p; } };')(
      { _supabase: { storage: { from: () => ({ getPublicUrl: (p) => ({ data: { publicUrl: 'https://cdn/' + p } }) }) } } }, El, {}, 'b', () => {}, () => {}, () => {},
      (p, skip) => log.push('ended ' + p.rec.id + (skip ? ' skip' : '')), () => ['a', 'b'], () => {}, log);
    const el = new El();
    const p1 = env.make({ id: 'a', storage_path: 'a.webm' }, { id: 'e1' }, 'auto', el);
    env.set(p1);
    const p2 = env.make({ id: 'b', storage_path: 'b.webm' }, { id: 'e1' }, 'auto', el);
    env.set(p2);
    check('the same element, given the next take\'s file', [p1.audio === el, p2.audio === el, el.src], [true, true, 'https://cdn/b.webm']);
    check('...its events wired once, not once a take', (el.ls.ended || []).length, 1);
    el.fire('ended');
    check('...an ending answers the take it holds now', log, ['ended b']);
  } else fixPresent('_sbmAudioFor and _sbmWire can be run', false);
}

// ============================================================ 4. the lock screen and a car
section('4. The lock screen and a car\'s buttons (Media Session)');
{
  const ms = fn('_sbmMs');
  if (ms) {
    const handlers = {}, calls = [];
    const session = { setActionHandler: (a, f) => { handlers[a] = f; }, setPositionState: (s) => calls.push(['pos', s]) };
    const env = new Function('navigator', 'MediaMetadata', 'location', 'currentOrderData', '_sbmRecById', '_sbmSongForTake', '_sbmTakeTitle', '_sbmRecsWith', '_sbmPlayerDur', '_sbmClampTime', '_sbmStartAudio', '_sbmPaintPlayer', 'sbmStop', 'sbmPlNext', 'sbmSkip', 'calls',
      'var _sbmPlayer = null, _sbmMsFor = "", _sbmMsPosAt = 0, _sbmMsWired = false;\n' + ms + '\nreturn { ms: _sbmMs, set: function(p) { _sbmPlayer = p; } };')(
      { mediaSession: session }, function (o) { Object.assign(this, o); }, { origin: 'https://lhc' }, { orderName: 'Service - 24 Dec 2026' },
      () => ({ rec: { id: 'r1' }, song: { title: 'The First Noel' }, base: 'noel' }), () => ({}), () => 'Take 2', () => [], () => 120, (t) => t,
      () => calls.push('play'), () => {}, () => calls.push('stop'), (d) => calls.push('next ' + d), (s) => calls.push('skip ' + s), calls);
    const p = { rec: { id: 'r1' }, audio: { paused: false, currentTime: 30, playbackRate: 1, pause() {} } };
    env.set(p); env.ms(p);
    check('the take named on the lock screen: its name, its song, the songbook', session.metadata && [session.metadata.title, session.metadata.artist, session.metadata.album], ['Take 2', 'The First Noel', 'Practice tracks · Service - 24 Dec 2026']);
    check('...playing, and where it is', [session.playbackState, calls.find((c) => c[0] === 'pos')[1].position], ['playing', 30]);
    handlers.nexttrack(); handlers.previoustrack(); handlers.stop(); handlers.seekforward({}); handlers.play();
    check('a car\'s buttons: next, back, stop, on, play', calls.filter((c) => typeof c === 'string'), ['next 1', 'next -1', 'stop', 'skip 10', 'play']);
    env.ms(null);
    check('the page closed: the lock screen let go', [session.metadata, session.playbackState], [null, 'none']);
  } else fixPresent('_sbmMs is there', false);
  fixPresent('it is told on every paint, the page open or not, and let go when the page closes', /function _sbmPaintPlayer\(\) \{\r?\n(\s*\/\/.*\r?\n)*\s*_sbmMs\(_sbmPlayer\);\r?\n\s*var box = document\.getElementById\('sbmPlayer'\); if \(!box\) return;/.test(SRC)
    && /_sbmStopPlayer\(\);\r?\n\s*_sbmMs\(null\);/.test(fn('_sbmPracClose')));
}

// ============================================================ 5. Use brings the recordings
section('5. Using another songbook\'s way of a song copies its recordings in');
{
  const lineKey = fn('_sbArrLineKey'), lineMap = fn('_sbArrLineMap'), copies = fn('_sbArrTakeCopies'), bring = fn('_sbArrBringTakes'), text = fn('_sbArrBroughtText');
  if (lineKey && lineMap && copies) {
    const V = { partKey: (p) => String(p || '').toLowerCase() };
    const env = new Function('window', lineKey + lineMap + copies + '\nreturn { map: _sbArrLineMap, copies: _sbArrTakeCopies };')({ lhcVoiceLines: V });
    const theirs = [{ id: 101, section: 'Verse 1', part: 'Women', text: 'The first Noel, the angels did say' }, { id: 102, section: 'Chorus', part: 'All', text: 'Noel, Noel' }, { id: 103, section: 'Chorus', part: 'All', text: 'Noel, Noel' }];
    const mine = [{ id: 201, section: 'verse 1', part: 'women', text: 'The first noel the angels did say' }, { id: 202, section: 'Chorus', part: 'All', text: 'Noel Noel' }];
    check('a line goes to this songbook\'s line of the same section, part and words, one to one', env.map(theirs, mine), { 101: '201', 102: '202' });
    const rows = [
      { id: 'x1', song_id: 's', order_id: 'L', name: 'Run-through', storage_path: 'p/general__1.webm', duration_sec: 90, line_id: null, created_at: '2026-12-01' },
      { id: 'x2', song_id: 's', order_id: 'L', name: 'Women take 1', storage_path: 'p/women__2.webm', duration_sec: 8, line_id: 101, created_at: '2026-12-02' },
      { id: 'x3', song_id: 's', order_id: 'L', name: 'Line take', storage_path: 'p/men__3.webm', duration_sec: 5, line_id: 103, created_at: '2026-12-03' },
      { id: 'x4', song_id: 's', order_id: 'L', name: 'Chorus', storage_path: 'p/general__4.webm', duration_sec: 40, line_id: null, section: 'Chorus', created_at: '2026-12-04' },
      { id: 'x5', song_id: 's', order_id: 'L', name: 'Already here', storage_path: 'p/general__5.webm', duration_sec: 3, line_id: null, created_at: '2026-12-05' }];
    const c = env.copies(rows, [{ storage_path: 'p/general__5.webm' }], 'order_24dec', { 101: '201' });
    check('copied as this songbook\'s: the same file, name, length and when it was made', c.rows.map((r) => [r.order_id, r.storage_path, r.name, r.duration_sec, r.created_at]), [
      ['order_24dec', 'p/general__1.webm', 'Run-through', 90, '2026-12-01'], ['order_24dec', 'p/women__2.webm', 'Women take 1', 8, '2026-12-02'], ['order_24dec', 'p/general__4.webm', 'Chorus', 40, '2026-12-04']]);
    check('...a line take on its line here, a section\'s keeping its section, nothing the songbook has already', [c.rows[1].line_id, c.rows[2].section, c.rows.some((r) => r.name === 'Already here')], ['201', 'Chorus', false]);
    check('...a line take with no line here is left behind, and counted', c.left, 1);
  } else fixPresent('the copy\'s rules are there (_sbArrLineMap, _sbArrTakeCopies)', false);
  if (bring && copies && lineMap) {
    const tables = { song_recordings: [
      { id: 'x1', song_id: 'noel', order_id: 'standalone_sb_lunch', name: 'Luncheon run', storage_path: 'p/general__1.webm', duration_sec: 90, line_id: null, created_at: '2026-12-01' },
      { id: 'y1', song_id: 'noel', order_id: 'order_24dec', name: 'Ours', storage_path: 'p/general__9.webm', duration_sec: 10, line_id: null, created_at: '2026-12-09' }] };
    const db = fakeDb(tables);
    const refreshed = [];
    const env = new Function('window', '_sbBaseSongId', '_sbmBookNow', 'SBQ_VOICE_LINES', '_sbmRecRefresh', 'showToast', 'console',
      fn('_sbArrLineKey') + lineMap + copies + bring + '\nreturn _sbArrBringTakes;')(
      { _supabase: db, lhcVoiceLines: { partKey: (p) => p } }, (s) => s.songId, () => 'order_24dec', { forSong: async () => [] }, (b) => refreshed.push(b), () => {}, { error() {} });
    const got = await env({ songId: 'noel' }, 'standalone_sb_lunch');
    check('the luncheon\'s take of The First Noel copied into the 24 Dec service', [got.ids.length, tables.song_recordings.filter((r) => r.order_id === 'order_24dec').map((r) => r.name).sort()], [1, ['Luncheon run', 'Ours']]);
    check('...and the takes read again', refreshed, ['noel']);
    const again = await env({ songId: 'noel' }, 'standalone_sb_lunch');
    check('...used twice: brought once', again.ids.length, 0);
    check('nothing from itself, or from the song library\'s own', [(await env({ songId: 'noel' }, 'order_24dec')).ids.length, (await env({ songId: 'noel' }, 'library')).ids.length], [0, 0]);
  } else fixPresent('_sbArrBringTakes can be run', false);
  if (text) {
    const T = new Function(text + '\nreturn _sbArrBroughtText;')();
    check('the toast says what came', [T(3, { ids: ['a', 'b'], left: 0 }), T(0, { ids: ['a'], left: 2 }), T(0, { ids: [], left: 0 })],
      [', with its 3 drawings and 2 recordings', ', with its 1 recording. 2 line takes were left behind: this songbook’s choir parts do not have those lines', '']);
  } else fixPresent('_sbArrBroughtText is there', false);
  const copy = fn('sbArrCopy'), use = fn('sbVerUse');
  fixPresent('Use on an earlier service\'s copy brings its recordings; Undo takes them away', /earlier \? _sbArrBringTakes\(song, r\.orderId\)/.test(copy) && /_sbArrDropTakes\(song, t\.ids\);/.test(copy));
  fixPresent('a version saved from a service brings that service\'s recordings; Undo takes them away', /var from = \(v && v\.made_from && v\.made_from !== 'library'\) \? String\(v\.made_from\) : '';/.test(use) && /_sbArrBringTakes\(song, from\)/.test(use) && /_sbArrDropTakes\(song, t\.ids\);/.test(use));
  fixPresent('...the rows only: the files are the other songbook\'s takes\' too', /sup\.from\('song_recordings'\)\.delete\(\)\.in\('id', ids\)/.test(fn('_sbArrDropTakes')) && !/remove\(/.test(fn('_sbArrDropTakes')));
}

// ============================================================ 6. files freed only when no take names them
section('6. A file is removed only once no take names it');
{
  const free = globalOf('window.lhcRecFileFree = function(sb, path) {');
  if (free) {
    const window = {};
    new Function('window', 'LHC_SUPABASE_BUCKET', free)(window, 'b');
    const db = fakeDb({ song_recordings: [{ id: 'k', storage_path: 'p/shared.webm' }] });
    check('another songbook\'s take still names it: kept', [await window.lhcRecFileFree(db, 'p/shared.webm'), db.log.filter((l) => l.remove).length], [false, 0]);
    check('no take names it: removed', [await window.lhcRecFileFree(db, 'p/alone.webm'), db.log.filter((l) => l.remove).map((l) => l.remove[0])], [true, ['p/alone.webm']]);
    const broken = { from: () => ({ select: () => ({ eq: () => ({ limit: () => Promise.resolve({ error: { message: 'down' } }) }) }) }), storage: { from: () => ({ remove: () => { throw new Error('removed'); } }) } };
    check('a read that fails keeps it', await window.lhcRecFileFree(broken, 'p/x.webm'), false);
  } else fixPresent('lhcRecFileFree is there', false);
  fixPresent('every delete asks it: Practice Tracks, a line\'s takes, the Record sheet', /return window\.lhcRecFileFree\(sup, h\.rec\.storage_path\);/.test(fn('_sbmRecDeleteNow'))
    && /return window\.lhcRecFileFree\(sb, path\);/.test(globalOf('window.lhcVoiceRec = {')) && /return window\.lhcRecFileFree\(sup, storagePath\);/.test(fn('_sbDeleteRecordingNow')));
  fixPresent('...and a take moved to another part leaves the old file to another songbook\'s take', /return window\.lhcRecFileFree\(sup, old\);/.test(fn('sbmRecMoveTo')));
}

// ============================================================ 7. the page
section('7. The page: every song numbered, opening and closing, each take ticked');
{
  const songHtml = fn('_sbmPlSongHtml'), row = fn('_sbmRecRowHtml');
  if (songHtml) {
    const env = new Function('escapeHtml', 'escapeJsArg', '_sbmPlIsOpen', '_sbmRecRowHtml', songHtml + '\nreturn _sbmPlSongHtml;')(esc, escJs, (b) => b === 'noel', (r) => '<row ' + r.id + '>');
    const S = { off: { n2: true } };
    const open = env({ base: 'noel', num: 1, song: { title: 'The First Noel' }, takes: [{ id: 'n1' }, { id: 'n2' }], all: [] }, S);
    const shut = env({ base: 'silent', num: 3, song: { title: 'Silent Night' }, takes: [{ id: 's1' }], all: [] }, { off: {} });
    const none = env({ base: 'joy', num: 4, song: { title: 'Joy to the World' }, takes: [], all: [] }, { off: {} });
    check('a song: its number in the songbook, its name, how many recordings', [/<span class="sbm-pl__n">1<\/span><b>The First Noel<\/b><span class="sbm-pl__cnt">2<\/span>/.test(open), /<span class="sbm-pl__n">3<\/span>/.test(shut)], [true, true]);
    check('...open, its takes and the ways to add one; shut, neither', [/<row n1><row n2>/.test(open) && /sbm-pl__add/.test(open), /<row/.test(shut) || /sbm-pl__add/.test(shut)], [true, false]);
    check('...its tick: some ticked, all ticked, nothing to tick', [/sbm-pl__tick is-some" role="checkbox" aria-checked="mixed"/.test(open), /sbm-pl__tick is-on" role="checkbox" aria-checked="true"/.test(shut), /sbm-pl__tick--none/.test(none) && /is-empty/.test(none)], [true, true, true]);
    check('...its name opens and closes it', /class="sbm-pl__name" aria-expanded="true" onclick="WO\.sbmPlFold\('noel'\)"/.test(open), true);
  } else fixPresent('_sbmPlSongHtml is there', false);
  const page = fn('_sbmPracticeHtml');
  fixPresent('the page: Play all at the top, Stop, Repeat, Select all / none, Open all', /id="sbmPlAll" onclick="WO\.sbmPlayAll\(\)"/.test(page) && /onclick="WO\.sbmStop\(\)"/.test(page) && /onclick="WO\.sbmPlLoop\(\)"/.test(page)
    && /WO\.sbmPlTickAll\(true\)/.test(page) && /WO\.sbmPlTickAll\(false\)/.test(page) && /WO\.sbmPlFoldAll\(\)/.test(page));
  fixPresent('...the take before and after beside the ten seconds back and on', /onclick="WO\.sbmPlNext\(-1\)"[^]*WO\.sbmSkip\(-10\)[^]*WO\.sbmSkip\(10\)[^]*onclick="WO\.sbmPlNext\(1\)"/.test(page));
  fixPresent('...its share: WhatsApp and Copy link', /WO\.sbmShareTracks\(\)[^]*WO\.sbmTracksCopyLink\(\)/.test(page));
  fixPresent('the page is the songbook\'s: named for it, every song\'s takes read at once', /escapeHtml\(book \|\| 'This songbook'\)/.test(fn('sbmPractice')) && /_sbmPlLoad\(\)\.then\(function\(\) \{ _sbmPaintPractice\(\); \}\);/.test(fn('sbmPractice'))
    && /sup\.from\('song_recordings'\)\.select\('\*'\)\.in\('song_id', bases\);\r?\n\s*if \(bk\) q = q\.eq\('order_id', bk\);/.test(fn('_sbmPlLoad')));
  fixPresent('every WO.* the page calls is exported', ['sbmPlayAll', 'sbmStop', 'sbmPlNext', 'sbmPlLoop', 'sbmPlTick', 'sbmPlTickSong', 'sbmPlTickAll', 'sbmPlFold', 'sbmPlFoldAll', 'sbmPlAdd', 'sbmTracksCopyLink']
    .every((n) => new RegExp('\\b' + n + ': ' + n + '\\b').test(SRC)));
}

// ============================================================ 8. the migration
section('8. The takes from before songbooks were noted are filed with LHC Caroling 2026');
{
  const f = path.join(ROOT, 'migrations', '2026-12-16_song_recordings_per_songbook.sql');
  const sql = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  fixPresent('the migration files them: only rows that still name no songbook, only those two songs', /update song_recordings\s+set order_id = 'standalone_sb_1793111455571'[^;]*where order_id is null\s+and song_id in \('song_1793112140128',[^]*?'song_1793448967615'\);/.test(sql));
  fixPresent('...and reads a songbook\'s takes by an index', /create index if not exists song_recordings_order_id_idx on song_recordings \(order_id\);/.test(sql));
}

console.log('\n' + (EXPECT_BROKEN ? '[expect-broken] ' : '') + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
