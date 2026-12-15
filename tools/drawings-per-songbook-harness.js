'use strict';
// Harness: a drawing on a song's standard version belongs to the songbook it
// was drawn in (gotcha 177).
//
// WHY THIS EXISTS
// The operator (2026-12-15), on the 24 Dec songbook showing a "2x" and a
// crossed-out verse 3 that Patrina drew for 25 Dec: "These arrangements and
// the annotations are tailored to that songbook, it shouldn't be in another
// songbook unless the user has consciously opted those versions by selecting
// a pre-save version from other songbooks within the system." A drawing was
// kept against the song and its version only, so every songbook singing the
// standard version showed it.
//
// The rule is RUN here (_sbVerMarks, _sbArrBringMarks, _sbArrDropMarks)
// against stand-ins; the wiring and the migration are held by their source.
//
// USAGE
//   node tools/drawings-per-songbook-harness.js [path/to/Index.html] [--expect-broken]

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

const bring = fn('_sbArrBringMarks');
if (EXPECT_BROKEN) {
  if (!bring) { console.log('--expect-broken: _sbArrBringMarks is missing, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the per-songbook drawings are present.'); process.exit(1);
}
if (!bring) { console.log('FAIL  _sbArrBringMarks is missing'); process.exit(1); }

// ------------------------------------------------------------------ 1
console.log('\n1. Which drawings a songbook shows');
const verMarks = book => new Function('_sbmBookOk', '_sbmBookNow', fn('_sbVerMarks') + '\nreturn _sbVerMarks;')(book.ok, () => book.now);
const M = [
  { id: 1, version_id: null, book: 'order_25dec', anchor: 'l:51/w:2' },   // Patrina's "2x", drawn for 25 Dec
  { id: 2, version_id: null, book: 'order_24dec', anchor: 'l:3' },
  { id: 3, version_id: null, book: null, anchor: 'l:9' },                // from before books were kept
  { id: 4, version_id: 'v1', book: 'order_25dec', anchor: 'l:1' },       // on a named version
  { id: 5, version_id: 'v1', book: null, anchor: 'l:2' },
];
const ids = a => a.map(m => m.id);
let V = verMarks({ ok: true, now: 'order_24dec' });
check('24 Dec on Standard: its own drawings and the ones from before, never 25 Dec\'s', ids(V(M, '')), [2, 3]);
V = verMarks({ ok: true, now: 'order_25dec' });
check('25 Dec on Standard: its own', ids(V(M, null)), [1, 3]);
check('a named version is chosen on purpose: its drawings show in any songbook singing it', ids(verMarks({ ok: true, now: 'order_24dec' })(M, 'v1')), [4, 5]);
check('a songbook named outright (an earlier service opened read-only)', ids(V(M, '', 'order_24dec')), [2, 3]);
check('until the column exists every drawing shows, as before', ids(verMarks({ ok: null, now: 'order_24dec' })(M, '')), [1, 2, 3]);
check('  and the probe finding no column changes nothing', ids(verMarks({ ok: false, now: 'order_24dec' })(M, '')), [1, 2, 3]);

// ------------------------------------------------------------------ 2
console.log('\n2. Use on an earlier service: its drawings come too, copied');
function runBring(opts) {
  const inserted = [], deleted = [], marks = { s1: opts.marks.slice() }, toasts = [];
  const sup = {
    from: () => ({
      insert: rows => ({ select: () => {
        inserted.push(...rows);
        return Promise.resolve(opts.fail ? { error: { message: 'refused' } } : { data: rows.map((r, k) => Object.assign({ id: 'new' + k }, r)) });
      } }),
      delete: () => ({ in: (_c, list) => { deleted.push(...list); return Promise.resolve({ error: null }); } }),
    }),
  };
  const env = {
    window: { _supabase: sup }, _sbBaseSongId: () => 's1', _sbmBookNow: () => opts.here, _sbmBookOk: opts.ok === undefined ? true : opts.ok,
    _sbmLayersOk: true, _sbmMarks: marks, _sbmMarksPaintAll: () => {}, _sbmLiveSend: () => {},
    showToast: (m) => toasts.push(m),
  };
  const names = Object.keys(env);
  const f = new Function(...names, fn('_sbArrBringMarks') + '\n' + fn('_sbArrDropMarks') + '\nreturn { bring: _sbArrBringMarks, drop: _sbArrDropMarks };')(...names.map(n => env[n]));
  return { f, inserted, deleted, marks, toasts };
}
const theirs = [
  { id: 'a', version_id: null, book: 'order_25dec', anchor: 'l:51/w:2', tool: 'w', colour: '#111', width: 4, points: [[0, 0]], owner: 'patrina', owner_name: 'Patrina', part: null, shared: true },
  { id: 'b', version_id: null, book: 'order_25dec', anchor: 'l:60/w:0', tool: 'w', colour: '#111', width: 4, points: [[1, 1]], owner: 'patrina', owner_name: 'Patrina', part: null, shared: false },
  { id: 'c', version_id: null, book: 'order_other', anchor: 'l:1', tool: 'w', colour: '#111', width: 4, points: [[2, 2]] },
  { id: 'd', version_id: 'v1', book: 'order_25dec', anchor: 'l:2', tool: 'w', colour: '#111', width: 4, points: [[3, 3]] },
  { id: 'e', version_id: null, book: null, anchor: 'l:3', tool: 'w', colour: '#111', width: 4, points: [[4, 4]] },
];
(async () => {
  let t = runBring({ marks: theirs, here: 'order_24dec' });
  let got = await t.f.bring({ versionId: '' }, { kind: 'earlier', orderId: 'order_25dec', src: { versionId: '' } });
  check('25 Dec\'s two Standard drawings are copied into 24 Dec, nobody else\'s, no named version\'s, not the ones from before',
    t.inserted.map(r => r.points[0][0]), [0, 1]);
  check('  as 24 Dec\'s, on Standard', t.inserted.every(r => r.book === 'order_24dec' && r.version_id === null), true);
  check('  whose each is and who it is for kept', [t.inserted[1].owner_name, t.inserted[1].shared], ['Patrina', false]);
  check('  the new rows\' ids answered, for Undo', got, ['new0', 'new1']);
  check('  and drawn at once', t.marks.s1.length, theirs.length + 2);
  t.f.drop({}, got);
  check('Undo takes exactly those copies away', t.deleted, ['new0', 'new1']);
  check('  from the screen too', t.marks.s1.length, theirs.length);
  t = runBring({ marks: theirs, here: 'order_24dec' });
  check('nothing is copied for a copy that sings a named version', await t.f.bring({ versionId: 'v1' }, { kind: 'earlier', orderId: 'order_25dec', src: { versionId: '' } }), []);
  check('  nor when the arrangement taken is on a version', await t.f.bring({ versionId: '' }, { kind: 'earlier', orderId: 'order_25dec', src: { versionId: 'v1' } }), []);
  check('  nor from this songbook itself', await t.f.bring({ versionId: '' }, { kind: 'earlier', orderId: 'order_24dec', src: {} }), []);
  t = runBring({ marks: theirs, here: 'order_24dec', ok: null });
  check('  nor before the column exists', await t.f.bring({ versionId: '' }, { kind: 'earlier', orderId: 'order_25dec', src: {} }), []);
  t = runBring({ marks: theirs, here: 'order_24dec', fail: true });
  check('a copy the database refuses is said, and nothing is added', [await t.f.bring({ versionId: '' }, { kind: 'earlier', orderId: 'order_25dec', src: {} }), t.marks.s1.length, /could not be copied/.test(t.toasts[0] || '')], [[], theirs.length, true]);

  // ---------------------------------------------------------------- 3
  console.log('\n3. Wired');
  const has = re => re.test(LF);
  check('a new stroke says which songbook it is in', has(/if \(_sbmBookOk === true\) mark\.book = _sbmBookNow\(\) \|\| null;/));
  check('the column is probed with the drawings', has(/return sup\.from\('song_marks'\)\.select\('book'\)\.limit\(1\)\.then\(\s*function\(r3\) \{ _sbmBookOk = !r3\.error; return true; \}/));
  check('every view reads through _sbmMarksOf, which knows the songbook', has(/function _sbmMarksOf\(base, versionId, book\) \{ return _sbmLayerFilter\(_sbVerMarks\(_sbmMarks\[base\], versionId, book\)\); \}/));
  check('the songbook in front: a service\'s order id, or a standalone songbook\'s pseudo-order',
    /currentOrderData\.id[\s\S]*'standalone_' \+ _sbStandaloneId/.test(fn('_sbmBookNow') || ''));
  check('the painter shows an earlier copy\'s drawings from its own songbook', has(/_sbmMarksOf\(base, song && song\.versionId, song \? song\.__book : undefined\)/));
  check('  an earlier copy opened is that songbook\'s', /temp\.__book = String\(r\.orderId\);/.test(fn('_sbEvSongOpen') || ''));
  check('  and counted there in the Versions sheet', has(/drawN\(src\.versionId, r\.kind === 'earlier' \? r\.orderId : undefined\)/));
  check('Use on an earlier service brings its drawings, and its Undo takes them away',
    /_sbArrBringMarks\(song, r\)/.test(fn('sbArrCopy') || '') && /_sbArrDropMarks\(song, ids\);/.test(fn('sbArrCopy') || ''));
  check('a version saved notes the songbook its drawings came from', has(/if \(_sbmBookOk === true\) c\.book = _sbmBookNow\(\) \|\| null;/));

  console.log('\n4. The migration');
  const mig = path.join(ROOT, 'migrations', '2026-12-16_song_marks_book.sql');
  const sql = fs.existsSync(mig) ? fs.readFileSync(mig, 'utf8') : '';
  check('it is there', !!sql);
  check('it adds the column and an index', /alter table song_marks add column if not exists book text;/.test(sql) && /create index if not exists song_marks_song_book/.test(sql));
  check('O Come All Ye Faithful\'s drawings go with 25 Dec, as the operator chose', /set book = 'order_1795792766858'\s*\n\s*where book is null and version_id is null and song_id = 'song_1796882206634';/.test(sql));
  check('O Holy Night\'s with LHC Caroling 2026', /set book = 'standalone_sb_1793111455571'\s*\n\s*where book is null and version_id is null and song_id = 'song_1793193374311';/.test(sql));
  check('every other drawing on Standard with the one songbook that sings the song there', /having count\(distinct order_id\) = 1/.test(sql) && /coalesce\(customizations->>'versionId', ''\) = ''/.test(sql));
  check('  never a drawing on a named version', (sql.match(/version_id is null/g) || []).length === 3);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
