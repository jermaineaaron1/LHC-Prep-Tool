'use strict';
// Regression harness: a song's history, so an edit can be put back (2026-12-30).
//
// WHY THIS EXISTS
// The operator, after Margaret's Auld Lang Syne was overwritten with nothing
// to go back to: "yes add the song history so edits can be restored".
//
// `song_versions` already held a song's earlier MAIN versions
// (made_from = 'library', gotcha 46) with its words and key, written only by
// the Songbook's Overwrite the Master Copy. A plain library save -- the Edit
// Song form, the inline lyrics editor -- kept NOTHING, and it changes far
// more than the words: the title, the key, the themes, the season, the
// videos, the documents. So every library save now keeps the song as it
// stood, whole, in `song_versions.row`, and the History panel puts it back.
//
// What this checks, by running the shipped code:
//   1. what a history row holds, and when one is not worth keeping;
//   2. a save keeps first, and never fails for want of a keep;
//   3. the restore puts every field back, not the words alone;
//   4. what changed since, in words somebody reads;
//   5. the panel, and the wiring.
//
// USAGE
//   node tools/song-history-harness.js [path/to/file.html] [--expect-broken]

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
const topFn = (n) => sliceFrom(new RegExp('^function ' + n + '\\s*\\(')) || ('function ' + n + '() { throw new Error("' + n + ' is missing"); }');
const inFn  = (n) => sliceFrom(new RegExp('^  function ' + n + '\\s*\\(')) || ('function ' + n + '() { throw new Error("' + n + ' is missing"); }');
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }

if (EXPECT_BROKEN) {
  section('negative control: a library save keeps nothing');
  check('there is no history writer', /keepBefore: function/.test(SRC), false);
  check('and the panel still says no change history is recorded', /change history is not recorded/.test(SRC), true);
  done();
}

const SBQ = sliceFrom(/^var SBQ_SONGS = \{/);
if (!SBQ || SBQ.length < 2000) { console.error('could not slice SBQ_SONGS'); process.exit(1); }
const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));

const box = { console, Promise, setTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error };
box.window = box;
vm.createContext(box);
vm.runInContext(`
  var stored = {}, versions = [], nextV = 1, reads = [], writes = [], told = [], deleted = [];
  var HASROW = true, READFAIL = '', KEEPFAIL = '', WRITEFAIL = '';
  var COLS = ['title','artist','theme','key','tempo','style','season','lyrics','scripture','youtube','attachments','time_signature','bpm','service_suitability'];
  function songToRow(s) { var r = { id: s.id }; COLS.forEach(function(k) { r[k] = s[k] === undefined ? '' : s[k]; }); r.display_style = s.display_style; return r; }
  function normalizeSongFromSupabase(r) { return r ? Object.assign({}, r) : null; }
  function normalizeSong(s) { return Object.assign({}, s); }
  function _songStyleWithEra(ds) { return Object.assign({}, ds || {}); }
  window.lhcJsonSame = function(a, b) { var c = function(v) { if (Array.isArray(v)) return v.map(c); if (v && typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function(k) { if (v[k] !== undefined) o[k] = c(v[k]); }); return o; } return v; }; return JSON.stringify(c(a)) === JSON.stringify(c(b)); };
  var localStorage = { getItem: function(k) { return k === 'lhc_sbm_me' ? 'Aaron' : null; } };
  window.localStorage = localStorage;
  function tbl(name) {
    var q = { _name: name, _eq: {}, _order: null, _limit: 0, _in: null };
    q.select = function(cols) { q._cols = cols; return q; };
    q.eq = function(c, v) { q._eq[c] = v; return q; };
    q.in = function(c, v) { q._in = { c: c, v: v }; return q; };
    q.order = function(c, o) { q._order = { c: c, asc: !o || o.ascending !== false }; return q; };
    q.limit = function(n) { q._limit = n; return q; };
    q.maybeSingle = function() { return q.then(function(r) { return { error: r.error, data: (r.data || [])[0] || null }; }); };
    q.insert = function(row) { q._insert = row; return q; };
    q.update = function(p) { q._update = p; return q; };
    q.delete = function() { q._delete = true; return q; };
    q.then = function(ok, bad) {
      var out;
      try {
        if (name === 'songs') {
          if (q._update) {
            if (WRITEFAIL) { out = { error: { message: WRITEFAIL } }; }
            else { writes.push(Object.keys(q._update).filter(function(k) { return k !== 'last_edited'; }).sort()); Object.assign(stored, q._update); out = { error: null }; }
          } else {
            reads.push(q._cols);
            out = READFAIL ? { error: { message: READFAIL } } : { data: [pick(stored, q._cols)], error: null };
          }
        } else {
          if (q._insert) {
            if (KEEPFAIL) out = { error: { message: KEEPFAIL } };
            else { var v = Object.assign({ id: 'v' + (nextV++), created_at: new Date(2026, 11, 30, 10, nextV).toISOString() }, q._insert); versions.push(v); out = { data: [v], error: null }; }
          } else if (q._delete) { deleted.push(q._in ? q._in.v : null); versions = versions.filter(function(v) { return !q._in || q._in.v.indexOf(v.id) < 0; }); out = { error: null }; }
          else {
            var rows = versions.filter(function(v) { return Object.keys(q._eq).every(function(k) { return v[k] === q._eq[k]; }); });
            if (q._order) rows = rows.slice().sort(function(a, b) { var d = String(a[q._order.c]).localeCompare(String(b[q._order.c])); return q._order.asc ? d : -d; });
            if (q._limit) rows = rows.slice(0, q._limit);
            if (!HASROW && /row/.test(String(q._cols || ''))) out = { error: { message: 'column song_versions.row does not exist' } };
            else out = { data: rows.map(function(v) { return pick(v, q._cols); }), error: null };
          }
        }
      } catch (e) { out = { error: { message: e.message } }; }
      return Promise.resolve(out).then(ok, bad);
    };
    return q;
  }
  function pick(row, cols) {
    if (!cols || cols === '*') return Object.assign({}, row);
    var out = {};
    String(cols).split(',').forEach(function(k) { k = k.trim(); if (k) out[k] = row[k]; });
    return out;
  }
  function getSupabaseClient() {
    return { from: tbl,
      channel: function() { return { subscribe: function(cb) { cb('SUBSCRIBED'); return this; }, send: function(m) { told.push(m.payload); return Promise.resolve(); }, on: function() { return this; } }; },
      removeChannel: function() {} };
  }
`
  + topFn('lhcSongFieldSame') + '\n' + topFn('lhcSongFieldsMerge') + '\n' + SBQ, box);

const A = (code) => { try { return vm.runInContext(code, box); } catch (e) { return 'threw: ' + e.message; } };
const SONG = { id: 's1', title: 'Auld Lang Syne', artist: '', theme: 'New Year', key: 'G', tempo: 'Slow',
  style: 'Traditional Hymn', season: '', lyrics: 'Should auld acquaintance', scripture: '', youtube: [],
  attachments: [], time_signature: '', bpm: null, service_suitability: [], display_style: { lyricFont: 'Lato' } };
const reset = (o) => A('stored = ' + JSON.stringify(Object.assign({}, SONG, o || {})) + '; versions = []; nextV = 1; reads = []; writes = []; told = []; deleted = []; HASROW = true; READFAIL = ""; KEEPFAIL = ""; WRITEFAIL = ""; SBQ_SONGS._verRowOk = null; SBQ_SONGS._verRowProbe = null; SBQ_SONGS._lastHistory = null;');

(async () => {
  section('1. what a history row holds');
  reset();
  let r = J(await A('SBQ_SONGS.keepBefore("s1")'));
  check('the song as it stands is kept', r.kept, true);
  check('...as an earlier main version, so every reader of the table already knows it',
    [A('versions[0].made_from'), A('versions[0].song_id'), A('versions[0].transpose_steps')], ['library', 's1', 0]);
  check('...named for when it was kept', /^Before \d/.test(A('versions[0].name')), true);
  check('...with the words, so an entry can be read without the snapshot', A('versions[0].lyrics'), 'Should auld acquaintance');
  check('...and the whole song in `row`',
    [A('versions[0].row.cols.title'), A('versions[0].row.cols.theme'), A('versions[0].row.cols.key'), A('versions[0].row.cols.display_style.lyricFont')],
    ['Auld Lang Syne', 'New Year', 'G', 'Lato']);
  check('...with who kept it, and when', [A('versions[0].row.by'), /^\d{4}-/.test(A('versions[0].row.at'))], ['Aaron', true]);

  check('keeping the very same song twice over is not kept again', J(await A('SBQ_SONGS.keepBefore("s1")')), { kept: false, same: true });
  A('stored.theme = "New Year, Farewell";');
  check('...but a song that moved on is', (await A('SBQ_SONGS.keepBefore("s1")')).kept, true);
  check('...so there are two', A('versions.length'), 2);

  reset(); A('HASROW = false;');
  r = J(await A('SBQ_SONGS.keepBefore("s1")'));
  check('a database without the `row` column still keeps the words and key', [r.kept, A('versions[0].row === undefined'), A('versions[0].lyrics')], [true, true, 'Should auld acquaintance']);

  reset(); A('KEEPFAIL = "no";');
  r = J(await A('SBQ_SONGS.keepBefore("s1")'));
  check('a keep that cannot be written says why and throws nothing', [r.kept, !!r.why], [false, true]);
  reset(); A('READFAIL = "offline";');
  r = J(await A('SBQ_SONGS.keepBefore("s1")'));
  check('a song that cannot be read is not kept, and says so', [r.kept, !!r.why], [false, true]);

  section('2. every library save keeps first');
  reset();
  await A('SBQ_SONGS.updateLyrics("s1", "new words")');
  check('the words: kept, then written', [A('versions.length'), A('stored.lyrics'), A('versions[0].lyrics')], [1, 'new words', 'Should auld acquaintance']);
  check('...and a caller that keeps its own is not kept twice', await (async () => { A('versions = [];'); await A('SBQ_SONGS.updateLyrics("s1", "x", { noHistory: true })'); return A('versions.length'); })(), 0);

  reset();
  const opened = {}; ['title','artist','theme','key','tempo','style','season','lyrics','scripture','youtube','attachments','time_signature','bpm','service_suitability'].forEach(k => { opened[k] = SONG[k]; });
  box.MINE = Object.assign({}, SONG, { title: 'Auld Lang Syne (trad.)' });
  box.OPENED = opened;
  r = J(await A('SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED })'));
  check('the form: kept, then written', [A('versions.length'), A('stored.title'), A('versions[0].row.cols.title')],
    [1, 'Auld Lang Syne (trad.)', 'Auld Lang Syne']);
  check('...and the save says what it kept', [r.history && r.history.kept, r.wrote], [true, ['title']]);

  reset();
  box.MINE = Object.assign({}, SONG); box.OPENED = opened;
  r = J(await A('SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED })'));
  check('a save that changes nothing keeps nothing: history is of changes', [A('versions.length'), r.wrote], [0, []]);

  reset(); A('KEEPFAIL = "no";');
  box.MINE = Object.assign({}, SONG, { title: 'Changed' }); box.OPENED = opened;
  r = J(await A('SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED }).then(function(x) { return x; }, function(e) { return { failed: e.message }; })'));
  check('a keep that fails never fails the save -- the person still gets their edit',
    [r.success, A('stored.title'), r.history && r.history.kept], [true, 'Changed', false]);

  section('3. the oldest go, so history cannot grow for ever');
  reset();
  for (let i = 0; i < 3; i++) { A('stored.lyrics = "words ' + i + '";'); await A('SBQ_SONGS.keepBefore("s1")'); }
  check('under the cap, nothing is dropped', [A('versions.length'), J(A('deleted'))], [3, []]);
  A('SBQ_SONGS.SONG_HISTORY_KEEP = 2;');
  A('stored.lyrics = "words 9";'); await A('SBQ_SONGS.keepBefore("s1")');
  await new Promise(r2 => setTimeout(r2, 20));
  check('over it, the oldest are dropped and the newest stay', A('versions.length') <= 2, true);
  A('SBQ_SONGS.SONG_HISTORY_KEEP = 40;');

  section('4. what a restore would put back, in words somebody reads');
  const WORDS = [inFn('_sbVerChangedSince'), inFn('_sbVerList'), sliceFrom(/^  var _SB_VER_FIELD_WORDS = \{/) || ''].join('\n');
  const box2 = { console, JSON, Object, Array, String, Number, Math, RegExp, Error };
  box2.window = box2;
  vm.createContext(box2);
  try { vm.runInContext(`
    var COLS = ['title','artist','theme','key','tempo','style','season','lyrics','scripture','youtube','attachments','time_signature','bpm','service_suitability'];
    function songToRow(s) { var r = { id: s.id }; COLS.forEach(function(k) { r[k] = s[k] === undefined ? '' : s[k]; }); r.display_style = s.display_style; return r; }
    window.lhcJsonSame = function(a, b) { return JSON.stringify(a) === JSON.stringify(b); };
  ` + '\n' + topFn('lhcSongFieldSame') + '\n' + WORDS, box2); } catch (e) { console.log('  (the words helpers are missing: ' + e.message + ')'); }
  const B = (c) => { try { return vm.runInContext(c, box2); } catch (e) { return 'threw: ' + e.message; } };
  B('var SBQ_SONGS = { sameWords: function(a, b) { return String(a||"").trim() === String(b||"").trim(); } };');

  const snapOf = (o) => ({ at: '2026-12-30T00:00:00Z', by: 'Margaret', cols: Object.assign({
    title: 'Auld Lang Syne', artist: '', theme: 'New Year', key: 'G', tempo: 'Slow', style: 'Traditional Hymn',
    season: '', lyrics: 'words', scripture: '', youtube: [], attachments: [], time_signature: '', bpm: null,
    service_suitability: [], display_style: {} }, o || {}) });
  box2.SNAP = snapOf(); box2.LIB = Object.assign({ id: 's1' }, snapOf().cols);
  check('a song that has not moved: nothing to put back', J(B('_sbVerChangedSince(SNAP, LIB)')), []);
  box2.LIB.key = 'A';
  check('a key changed since', J(B('_sbVerChangedSince(SNAP, LIB)')), ['key']);
  box2.LIB.title = 'Auld Lang Syne (trad.)'; box2.LIB.lyrics = 'other words';
  check('...and a title and words with it, in the order the columns stand',
    J(B('_sbVerChangedSince(SNAP, LIB)')), ['title', 'key', 'words']);
  check('a row with no snapshot says nothing rather than guessing', J(B('_sbVerChangedSince({ at: "x" }, LIB)')), []);
  check('the words are listed as somebody would say them',
    [B('_sbVerList(["words"])'), B('_sbVerList(["title", "key"])'), B('_sbVerList(["title", "key", "words"])'), B('_sbVerList([])')],
    ['words', 'title and key', 'title, key and words', '']);

  section('5. the restore puts the whole song back');
  check('the version\u2019s snapshot is read, and carried to the write',
    /var snap = \(v\.row && typeof v\.row === 'object' && v\.row\.cols\) \? v\.row : null;[\s\S]{0,120}if \(snap\) m\.cols = snap\.cols;/.test(SRC), true);
  check('...and "already like this" asks about every field, not the words and key alone',
    /var sameNow = snap \? !changed\.length/.test(SRC), true);
  check('the write puts back every column the snapshot holds',
    /if \(m\.cols\) Object\.keys\(m\.cols\)\.forEach\(function\(k\) \{[\s\S]{0,200}patch\[k\] = m\.cols\[k\];/.test(SRC), true);
  check('...never the id or a field the snapshot does not name',
    /if \(k === 'lyrics' \|\| k === 'key' \|\| m\.cols\[k\] === undefined\) return;/.test(SRC), true);
  check('...and this device\u2019s own copy of the song is brought in line',
    /if \(m\.cols\) _sbVerLibTake\(lib, m\.cols\);/.test(SRC), true);
  check('the other devices are told which columns moved',
    /_announceSongChange\(base, m\.lyrics, _sbVerBackCols \|\| \['lyrics', 'key'\]\)/.test(SRC), true);
  check('the question says what it would put back', /It puts back its ' \+ _sbVerList\(changed\)/.test(SRC), true);
  // _sbVerLibTake, run
  const TAKE = inFn('_sbVerLibTake');
  const box3 = { console, JSON, Object, Array, String }; box3.window = box3; vm.createContext(box3);
  // Caught, so source without it reports a failure rather than crashing.
  const took = (() => {
    try {
      vm.runInContext(TAKE, box3);
      box3.LIB = { id: 's1', title: 'now', style: 'Hymn', category: 'Hymn', timeSignature: '' };
      vm.runInContext("_sbVerLibTake(LIB, { title: 'then', style: 'Contemporary', time_signature: '3/4', nonsense: 'x' })", box3);
      return J(box3.LIB);
    } catch (e) { return 'threw: ' + e.message; }
  })();
  check('the song on this device takes the snapshot\u2019s fields, by the names it uses them under',
    took, { id: 's1', title: 'then', style: 'Contemporary', category: 'Contemporary', timeSignature: '3/4' });

  section('6. the history panel');
  const PANEL = topFn('_sfKeptMainHtml') + '\n' + topFn('_sfWordList');
  const box4 = { console, JSON, Object, Array, String }; box4.window = box4; vm.createContext(box4);
  try { vm.runInContext("function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;'); }\n"
    + "function _sfFormatWhen(x) { return 'on ' + x; }\n" + PANEL, box4); } catch (e) { console.log('  (the panel is missing: ' + e.message + ')'); }
  const H = (kept) => { try { box4.K = kept; return vm.runInContext('_sfKeptMainHtml(K)', box4); } catch (e) { return 'threw: ' + e.message; } };
  check('no history: nothing drawn at all', H([]), '');
  const html = H([{ id: 'v1', name: 'Before 30 Dec 2026, 10:04', created_at: '2026-12-30', key: 'G', original: true, by: 'Margaret', whole: true, changed: ['title', 'words'] }]);
  check('each row says when, who by, and what it would put back',
    [/Before 30 Dec 2026, 10:04/.test(html), /Margaret/.test(html), /Puts back its title and words/.test(html)], [true, true, true]);
  check('...with a Restore naming the version', /data-restore-vid="v1"/.test(html), true);
  check('a name is escaped, being a person\u2019s own text',
    H([{ id: 'v2', name: '<b>x</b>', by: "O'Neil", whole: true, changed: [] }]).indexOf('&lt;b&gt;') > 0, true);
  check('an entry the same as the song now cannot be restored, and says so',
    (() => { const h = H([{ id: 'v3', name: 'n', whole: true, changed: [] }]); return [/The same as the song now/.test(h), /disabled/.test(h)]; })(), [true, true]);
  check('an entry from before the history was kept promises only what it holds',
    /Its words and key/.test(H([{ id: 'v4', name: 'Main until x', whole: false, changed: [] }])), true);
  check('the panel no longer claims no change history is recorded', /change history is not recorded/.test(SRC), false);

  section('7. the wiring');
  check('the migration is in the tree', fs.existsSync(path.join(__dirname, '..', 'migrations', '2026-12-30_song_history.sql')), true);
  check('...and adds the column the snapshot needs',
    /alter table public\.song_versions add column if not exists "row" jsonb;/.test(fs.readFileSync(path.join(__dirname, '..', 'migrations', '2026-12-30_song_history.sql'), 'utf8')), true);
  check('the form keeps before it writes', /return SBQ_SONGS\.keepBefore\(id\)\.then\(function\(h\) \{[\s\S]{0,120}return write\(\);/.test(SRC), true);
  check('the words keep before they are written', /SBQ_SONGS\.keepBefore\(id\);[\s\S]{0,200}update\(\{ lyrics: lyrics \}\)/.test(SRC), true);
  check('a caller that keeps its own can say so', /opts && opts\.noHistory/.test(SRC), true);
  check('the appearance is written only when it moved -- or every save would keep a row of nothing',
    /if \(!lhcSongFieldSame\('display_style', next, cur\)\) m\.patch\.display_style = next;/.test(SRC), true);
  check('the prune is awaited, since a query runs when it is',
    /\.delete\(\)\.in\('id', old\)\.then\(function\(\) \{\}, function\(\) \{\}\);/.test(SRC), true);

  done();
})();
