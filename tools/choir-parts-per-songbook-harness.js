'use strict';
// Harness: choir parts belong to the songbook that set them up (gotcha 179).
//
// WHY THIS EXISTS
// The operator (2026-12-15): "for the choir parts, that is specific to a
// songbook, it's not to be added into the main song through the song finder
// page. It's not to replace or trump the chords and lyrics, which is the
// primary view for all songs ... So show the 'Words' view first unless any of
// the user creates a choir part from the songbook, then the choir part
// becomes primary but only for that songbook." Parts were kept against the
// song, so Silent Night and O Holy Night -- set up for Caroling -- opened in
// Choir in the 24 Dec service too, and the song library offered them as a
// tab of the song itself.
//
// RUN here: SBQ_VOICE_LINES against a stand-in database (what each query is
// kept to), the songbook's answer to "has this song parts here", Set up's
// starting points. Held by their source: the library without a Choir tab,
// and the migration.
//
// USAGE
//   node tools/choir-parts-per-songbook-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const ROOT = path.dirname(INDEX);
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function fn(name) {
  const re = new RegExp('^\\s*function ' + name + '\\s*\\(');
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const mod = (() => {
  const a = LF.indexOf('var SBQ_VOICE_LINES = {'), b = LF.indexOf('window.SBQ_VOICE_LINES = SBQ_VOICE_LINES;');
  return a >= 0 && b > a ? LF.slice(a, b) : null;
})();
if (EXPECT_BROKEN) {
  if (!mod || mod.indexOf('startsFor') < 0) { console.log('--expect-broken: SBQ_VOICE_LINES keeps no songbook, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but choir parts are kept per songbook.'); process.exit(1);
}
if (!mod || mod.indexOf('startsFor') < 0) { console.log('FAIL  SBQ_VOICE_LINES keeps no songbook'); process.exit(1); }

// A stand-in database: each query records what it was kept to, and answers
// from rows held in `db`.
function makeDb(rows, opts) {
  const o = opts || {}, log = [];
  const table = name => {
    const q = { name, ops: [], filters: [] };
    const api = {
      select(cols) { q.ops.push('select:' + cols); q.kind = q.kind || 'select'; return api; },
      delete() { q.kind = 'delete'; q.ops.push('delete'); return api; },
      insert(r) { q.kind = 'insert'; q.rows = Array.isArray(r) ? r : [r]; q.ops.push('insert'); return api; },
      update(p) { q.kind = 'update'; q.patch = p; q.ops.push('update'); return api; },
      eq(c, v) { q.filters.push(['eq', c, v]); return api; },
      is(c, v) { q.filters.push(['is', c, v]); return api; },
      in(c, v) { q.filters.push(['in', c, v]); return api; },
      order() { return api; }, limit() { return api; }, range() { return api; },
      then(res, rej) {
        log.push(q);
        let ans;
        if (q.name === 'song_voice_lines' && q.kind === 'select' && /select:book/.test(q.ops[0]) && o.noColumn) ans = { error: { message: 'column song_voice_lines.book does not exist' } };
        else if (q.name === 'song_voice_lines' && q.kind === 'select') ans = { data: rows.filter(r => q.filters.every(([op, c, v]) => op === 'eq' ? r[c] === v : op === 'is' ? (r[c] == null) === (v === null) : op === 'in' ? v.indexOf(r[c]) >= 0 : true)) };
        else if (q.name === 'song_voice_lines' && q.kind === 'delete') {
          const keep = rows.filter(r => !q.filters.every(([op, c, v]) => op === 'eq' ? r[c] === v : op === 'is' ? (r[c] == null) === (v === null) : op === 'in' ? v.indexOf(r[c]) >= 0 : true));
          q.deleted = rows.length - keep.length; rows.length = 0; rows.push(...keep); ans = { data: [] };
        } else if (q.name === 'song_voice_lines' && q.kind === 'insert') { const made = q.rows.map((r, k) => Object.assign({ id: 'n' + k }, r)); rows.push(...made); ans = { data: made }; }
        else if (q.name === 'song_recordings') ans = { data: o.takes || [] };
        else ans = { data: [] };
        return Promise.resolve(ans).then(res, rej);
      },
    };
    return api;
  };
  return { from: table, log };
}
function loadModule(db, book) {
  const window = { lhcChoirBook: () => book, lhcVoiceLines: null, dispatchEvent() {} };
  const flags = [];
  const SBQ_SONGS = { _sb: () => db, updateFields: (id, p) => { flags.push(p.voice_layout); return Promise.resolve({}); } };
  const M = new Function('window', 'SBQ_SONGS', 'CustomEvent', mod + '\nreturn SBQ_VOICE_LINES;')(window, SBQ_SONGS, function() {});
  return { M, flags };
}

const ROWS = () => [
  { id: 1, song_id: 'S', part: 'All', text: 'Silent night', section: 'Verse 1', sort_order: 0, book: 'standalone_sb_caroling' },
  { id: 2, song_id: 'S', part: 'Women', text: 'Holy night', section: 'Verse 1', sort_order: 1, book: 'standalone_sb_caroling' },
  { id: 3, song_id: 'S', part: 'All', text: 'Silent night (old)', section: 'Verse 1', sort_order: 0, book: null },
  { id: 4, song_id: 'H', part: 'All', text: 'Holy holy', section: 'Verse 1', sort_order: 0, book: 'order_24dec' },
];

(async () => {
  console.log('\n1. Reading: a songbook\'s own parts');
  let db = makeDb(ROWS()), { M } = loadModule(db, 'order_24dec');
  check('in 24 Dec, Silent Night has no parts (they are Caroling\'s)', (await M.forSong('S')).length, 0);
  check('  the query is kept to the songbook in front', db.log.some(q => q.kind === 'select' && q.filters.some(f => f[0] === 'eq' && f[1] === 'book' && f[2] === 'order_24dec')));
  check('in Caroling, Silent Night\'s two lines', (await M.forSong('S', 'standalone_sb_caroling')).map(r => r.text), ['Silent night', 'Holy night']);
  check('outside any songbook: the song\'s own, from before', (await M.forSong('S', '')).map(r => r.text), ['Silent night (old)']);
  check('the songs with parts in a songbook', await M.songsIn('order_24dec'), ['H']);
  const starts = await M.startsFor('S', 'order_24dec');
  check('Set up in 24 Dec is offered Caroling\'s parts and the song\'s own', starts.map(x => [x.book, x.rows.length]), [['standalone_sb_caroling', 2], [null, 1]]);
  check('  never its own songbook\'s', (await M.startsFor('S', 'standalone_sb_caroling')).map(x => x.book), [null]);
  db = makeDb(ROWS(), { noColumn: true }); ({ M } = loadModule(db, 'order_24dec'));
  check('until the column exists every song\'s parts are its own, as before', (await M.forSong('S')).length, 3);
  check('  and nothing is offered as a start', await M.startsFor('S', 'order_24dec'), []);
  check('  and no songbook can be asked about (null: not known)', await M.songsIn('order_24dec'), null);

  console.log('\n2. Writing: only this songbook\'s lines');
  const rows2 = ROWS();
  db = makeDb(rows2, { takes: [{ id: 't1', line_id: 1 }, { id: 't4', line_id: 4 }] });
  let L = loadModule(db, 'order_24dec');
  await L.M.replaceAll('S', [{ part: 'All', text: 'Silent night', section: 'Verse 1' }]);
  check('24 Dec\'s new line is written as 24 Dec\'s', rows2.filter(r => r.book === 'order_24dec' && r.song_id === 'S').length, 1);
  check('  Caroling\'s lines and the song\'s own are untouched', rows2.filter(r => r.song_id === 'S' && r.book !== 'order_24dec').map(r => r.id), [1, 2, 3]);
  const del = db.log.find(q => q.kind === 'delete');
  // The old lines are read in this songbook alone and deleted by their ids
  // after the new ones are in (gotcha 181): 24 Dec had none of Silent Night's,
  // so nothing at all is deleted.
  check('  the delete is kept to 24 Dec', !del || del.filters.every(f => f[0] === 'in' && f[1] === 'id' && f[2].every(id => ROWS().some(r => r.id === id && r.book === 'order_24dec'))));
  check('  the song still says it has parts', L.flags.slice(-1)[0], 'two-part');
  const rows3 = ROWS();
  db = makeDb(rows3); L = loadModule(db, 'standalone_sb_caroling');
  await L.M.replaceAll('S', []);
  check('Caroling\'s parts taken out leave the song\'s own', rows3.filter(r => r.song_id === 'S').map(r => r.id), [3]);
  check('  and the song still says it has parts (some are kept)', L.flags.slice(-1)[0], 'two-part');
  const rows4 = ROWS().filter(r => r.song_id === 'H');
  db = makeDb(rows4); L = loadModule(db, 'order_24dec');
  await L.M.replaceAll('H', []);
  check('the last parts anywhere taken out: the song has none', L.flags.slice(-1)[0], null);
  const rows5 = ROWS();
  db = makeDb(rows5); L = loadModule(db, 'order_24dec');
  const added = await L.M.addLine('S', { part: 'Men', text: 'All is calm' });
  check('a line added is the songbook\'s', added.book, 'order_24dec');

  console.log('\n3. The songbook: Words first, unless this songbook has parts');
  const env = (ctx) => new Function('ctx', `
    var window = { SBQ_VOICE_LINES: ctx.SBQ, LHC_STATE: { songs: [{ id: 'S', voiceLayout: 'two-part' }, { id: 'H', voiceLayout: 'two-part' }] } }, SBQ_VOICE_LINES = ctx.SBQ;
    var LHC_STATE = window.LHC_STATE;
    var currentOrderData = ctx.order, _sbStandaloneId = ctx.sb;
    var _sbVoiceLines = { S: [1] }, _sbVoiceWanted = { S: true }, _sbVoiceRetryAt = {};
    function _sbBaseSongId(s) { return s.songId; }
    function _sbmBookOpen() { return true; }
    function renderSongbookLive() { ctx.renders++; }
    ${fn('_sbChoirBook')}
    var _sbChoirMap = { book: null, at: null, asking: false };
    ${fn('_sbChoirHere')}
    ${fn('_sbChoirMapChanged')}
    ${fn('_sbChoirMark')}
    ${fn('_sbSongHasChoir')}
    ${fn('_sbChoirView')}
    return { has: _sbSongHasChoir, view: _sbChoirView, mark: _sbChoirMark, cache: function() { return _sbVoiceLines; }, setOrder: function(o, s) { currentOrderData = o; _sbStandaloneId = s; } };`)(ctx);
  const settle = () => new Promise(r => setTimeout(r, 10));
  const ctx = { renders: 0, order: { id: 'order_24dec' }, sb: null,
    SBQ: { _bookOk: true, bookSupport: () => Promise.resolve(true), songsIn: b => Promise.resolve(b === 'order_24dec' ? ['H'] : ['S']) } };
  const B = env(ctx);
  check('while the songbook\'s list is read, no song is taken for one with parts', B.has({ songId: 'S' }), false);
  await settle();
  check('  then it is drawn again', ctx.renders >= 1);
  check('in 24 Dec, Silent Night (Caroling\'s parts) opens in Words', [B.has({ songId: 'S' }), B.view({ songId: 'S', choirView: 'choir' })], [false, 'lyrics']);
  check('  Holy Holy Holy, whose parts are 24 Dec\'s own, in Choir', [B.has({ songId: 'H' }), B.view({ songId: 'H' })], [true, 'choir']);
  B.setOrder(null, 'sb_caroling');
  B.has({ songId: 'S' });
  check('another songbook opened: the lines held for the last one are let go', Object.keys(B.cache()).length, 0);
  await settle();
  check('  and in Caroling Silent Night is Choir', B.has({ songId: 'S' }), true);
  B.mark('H');
  check('parts set up here count at once', B.has({ songId: 'H' }), true);
  const old = env({ renders: 0, order: { id: 'order_24dec' }, sb: null, SBQ: { _bookOk: false, bookSupport: () => Promise.resolve(false) } });
  check('until the column exists, the song\'s flag, as before', old.has({ songId: 'S' }), true);

  console.log('\n4. Set up: from another songbook\'s parts, or the words');
  const setUp = new Function('ctx', `
    var window = { lhcVoiceLines: { fromLyrics: function() { return [{ part: 'All', text: 'from the words' }]; } } };
    function _sbBaseSongId(s) { return s.songId; }
    function _sbEditClaim() { return true; }
    function _sbEditRelease() {}
    function _sbVoiceWrite(base, sid, rows, o) { ctx.wrote = rows; return Promise.resolve(); }
    var _sbVoiceLines = {};
    ${fn('_sbmChoirSetUp')}
    return _sbmChoirSetUp;`);
  const sctx = {};
  await setUp(sctx)({ id: 'c', songId: 'S', lyrics: 'w' }, [{ part: 'Women', text: 'Holy night', section: 'Verse 1', sortOrder: 4, sustained: true, id: 99, songId: 'S' }]);
  check('a start chosen: its lines copied, as this songbook\'s', sctx.wrote, [{ part: 'Women', text: 'Holy night', section: 'Verse 1', sortOrder: 4, sustained: true, barStart: undefined, barEnd: undefined }]);
  await setUp(sctx)({ id: 'c', songId: 'S', lyrics: 'w' }, null);
  check('none chosen: from the words', sctx.wrote, [{ part: 'All', text: 'from the words' }]);
  const start = fn('sbmChoirStart') || '';
  check('Set up asks first when there is a start to offer', /SBQ_VOICE_LINES\.startsFor\(base, book\)/.test(start) && /_sbmSheet\('Set up choir parts'/.test(start) && /WO\.sbmChoirStartFrom\(-1\)/.test(start));
  check('  and goes on from the words when there is none', /if \(!starts\.length\) \{ _sbmChoirStartGo\(song, null\); return; \}/.test(start));
  check('the start chosen goes to the song in front only (its medley from the words)', /_sbmChoirSetUp\(c, c === song \? from : null\)/.test(fn('_sbmChoirStartGo') || ''));
  check('the choice is reachable from the page', /sbmChoirStartFrom: sbmChoirStartFrom,/.test(LF));

  console.log('\n5. The song library: chords and lyrics only');
  check('no Choir tab on a library song', /_choirBtn2\.style\.display = 'none';/.test(LF) && !/_choirBtn2\.style\.display = \(song\.voiceLayout === 'two-part'\)/.test(LF));
  check('no Add / Remove choir parts there', /btn\.style\.display = 'none';\n\s*if \(!song\) return;/.test(fn('_lpSyncChoirEditBtn') || ''));
  check('and its lines are not read', !/_lpVoiceLineCache\[song\.id\] === undefined\) \{\n\s*window\.SBQ_VOICE_LINES\.forSong\(song\.id\)/.test(LF));

  console.log('\n6. Wired');
  check('the songbook in front is the one choir parts are read for', /window\.lhcChoirBook = _sbChoirBook;/.test(LF));
  check('the live check reads this songbook\'s lines', /SBQ_VOICE_LINES\._scope\(sup\.from\('song_voice_lines'\)\.select\('song_id,sort_order,part,section,text,sustained'\)\.in\('song_id', ids\), _sbChoirBook\(\)\)/.test(LF));
  check('the offline download reads the service\'s own', /SBQ_VOICE_LINES\.forSong\(sid, orderId\)/.test(LF));
  check('lines-ready asks the same question as the view', /var hasParts = _sbSongHasChoir\(\{ songId: base \}\);/.test(fn('_sbLinesReady') || ''));

  console.log('\n7. The migration');
  const mig = path.join(ROOT, 'migrations', '2026-12-16_song_voice_lines_book.sql');
  const sql = fs.existsSync(mig) ? fs.readFileSync(mig, 'utf8') : '';
  check('it is there', !!sql);
  check('it adds the column and an index', /alter table song_voice_lines add column if not exists book text;/.test(sql) && /create index if not exists song_voice_lines_song_book/.test(sql));
  check('Silent Night and O Holy Night go with LHC Caroling 2026, as the operator chose',
    /set book = 'standalone_sb_1793111455571'\s*\n\s*where book is null and song_id in \('song_1793192611058', 'song_1793193374311'\);/.test(sql));
  check('every other song\'s parts with the one songbook that sings it', /having count\(distinct order_id\) = 1/.test(sql));
  check('nothing else is touched (no delete)', !/\bdelete\b/i.test(sql.replace(/--.*$/gm, '')));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
