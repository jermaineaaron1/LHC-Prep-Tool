'use strict';
// Harness for Memories by season, one store for its pictures and files, and
// the Readings page's sources (2026-12-27).
//
// From the operator, on three marked-up screenshots:
//   "organise memories by season. If the user uploads a picture, they can
//   choose that the picture belongs to a particular service or the services
//   in that season (e.g. if choosing the 1st or 2nd etc of Advent, the
//   picture can be selected to either just the individual or to all). Ensure
//   the pictures and documents have labels ... written by the user"
//   "the pictures/videos uploaded through memories for any type of service
//   will also be shown here [a service's Files Repository] and vice versa in
//   the memories folder per the year folder"
//   "organise the sources below for Lectionary and Prayer of the Day and allow
//   the user to click to view the docs. For future years, archive these
//   sources and give the option to the user to keep it or delete it"
//
//   1. What a file is of: one service, a whole season, a service's year.
//   2. Which memories, and which service pages, show it.
//   3. By Season: the church year's order, Christmas running into January.
//   4. Pictures of a year with no service here: an album.
//   5. What a file can be said to be of, and where that puts it.
//   6. Keeping one: labelled, uploaded, its row read back.
//   7. Adding: a label for each, one label for all.
//   8. The sources: this year's, the archive, the one a date is held against.
//   9. Deleting a source: the prayers stay, a file still used stays.
//  10. The two pages and the wiring.
//
// USAGE
//   node tools/memories-season-harness.js
//   node tools/memories-season-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = SRC.split('\n');

function extract(startRe, indentClose) {
  const a = LINES.findIndex(l => startRe.test(l));
  if (a < 0) return '';
  if (/\}\s*$/.test(LINES[a]) && !/\{\s*$/.test(LINES[a])) return LINES[a];
  for (let i = a + 1; i < LINES.length; i++) if (LINES[i] === indentClose) return LINES.slice(a, i + 1).join('\n');
  return '';
}
const fn = n => extract(new RegExp('^  function ' + n + '\\s*\\('), '  }');
const topFn = n => extract(new RegExp('^function ' + n + '\\s*\\('), '}');
const block = (re) => (SRC.match(re) || [''])[0];

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail !== undefined ? '\n        ' + detail : '')); }
}
const J = JSON.stringify;
const tick = () => new Promise(r => setTimeout(r, 5));

const CONSTS = [
  block(/  var MV_MON = \[[^\n]*\];/), block(/  var MV_MONTH = \[[^\n]*\];/),
  block(/  var LL_SEASONS = \[[\s\S]*?\n  \];/), block(/  var LL_ORD = [^\n]*/), block(/  var LL_SUNDAYS = \{[\s\S]*?\n  \};/),
  block(/  var LL_SEASON_OCCS = \{[\s\S]*?\};/)
].join('\n');
const NAMES = ['_mfKindOf', '_mfScope', '_mfTags', '_mfSeasonYear', '_mfSeasonOfOcc', '_mfSeasonAt', '_mfInMemory', '_mfElsewhere', '_mfNameOf', '_mfNoLabel',
  '_mfDates', '_mfOptions', '_mfDayOf', '_mfScopeWords', '_mfPlace', '_mfCtxFor', '_mvAlbums', '_mvSeasons', '_mvGroups', '_mvShortDate', '_mvPad', '_llSeason',
  '_llChurchYear', '_llCycle', '_srcYear', '_srcYearWords', '_srcSort', '_srcFor', '_mfUnlabelled'];
const OCC = { advent: 'Advent Sundays', 'christmas-eve': 'Christmas Eve', 'christmas-day': 'Christmas Day', watchnight: 'Watchnight', 'maundy-thursday': 'Maundy Thursday',
  'ordinary-traditional': 'Traditional Service', lent: 'Lent Sundays' };
let A = null, env = { mvList: [], sp: { occ: '', at: '' }, spData: null, today: '2026-12-27' };
const MISSING = NAMES.filter(n => !fn(n));
try {
  A = new Function('env', topFn('_lhcEaster') + '\n' + topFn('lhcSeasonOn') + '\n' + CONSTS +
    '\nvar _spData, _mvData, _sp;\nfunction sync() { _spData = env.spData; _mvData = { list: env.mvList }; _sp = env.sp; }\n' +
    'function getOccasionById(id) { return env.occ[id] ? { id: id, label: env.occ[id] } : undefined; }\nfunction _mvTodayIso() { return env.today; }\n' +
    NAMES.map(fn).join('\n') + '\nreturn { sync: sync, SEASONS: LL_SEASONS, ' + NAMES.map(n => n + ': ' + n).join(', ') + ' };')(Object.assign(env, { occ: OCC }));
} catch (e) { A = null; console.log('  (the functions could not be built: ' + e.message + ')'); }

const it = (o) => Object.assign({ id: 'i' + Math.random(), title: 'A label', fileName: 'IMG_1.jpg', fileUrl: 'https://x/a.jpg', occasionId: 'advent', tags: [] }, o);
const mem = (key, o) => Object.assign({ key, iso: key.slice(0, 10), year: key.slice(0, 4), title: '', day: '', occasion: '', inSeason: '', seasonYear: key.slice(0, 4) }, o);
const adv = [1, 2, 3, 4].map(n => mem(['', '2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'][n],
  { day: ['', '1st', '2nd', '3rd', '4th'][n] + ' Sunday of Advent', occasion: 'advent', inSeason: 'advent' }));
const eve = mem('2026-12-24', { day: 'Christmas Eve', occasion: 'christmas-eve', inSeason: 'christmas' });
const day = mem('2026-12-25', { day: 'Christmas Day', occasion: 'christmas-day', inSeason: 'christmas' });
const after = mem('2026-12-27', { day: '1st Sunday after Christmas', occasion: 'ordinary-traditional', inSeason: 'christmas' });

(async () => {
  console.log('\n1. What a file is of');
  check('the functions are on the page', !!A && !MISSING.length, MISSING.join(', '));
  if (A) {
    check('a tag says one service, or a whole season and its year; nothing says neither',
      J(A._mfScope({ tags: ['uploaded', 'svc:2026-11-29'] })) === J({ kind: 'svc', key: '2026-11-29', val: 'svc:2026-11-29' }) &&
      A._mfScope({ tags: ['svc:2026-12-31|pm'] }).key === '2026-12-31|pm' &&
      A._mfScope({ tags: ['season:advent:2026'] }).season === 'advent' && A._mfScope({ tags: ['season:advent:2026'] }).year === '2026' &&
      A._mfScope({ tags: ['uploaded'] }).kind === '' && A._mfScope({}).kind === '');
    check('another scope takes the place of the one there, the other tags kept', J(A._mfTags(['uploaded', 'svc:2026-11-29', 'not-liturgy'], 'season:advent:2026')) === J(['uploaded', 'not-liturgy', 'season:advent:2026']) &&
      J(A._mfTags(['season:advent:2026', 'x'], '')) === J(['x']));
    check('a picture, a video, a document -- by its name, a phone\'s HEIC too', A._mfKindOf({ fileName: 'a.HEIC' }) === 'pic' && A._mfKindOf({ fileUrl: 'https://x/b.jpeg?t=1' }) === 'pic' &&
      A._mfKindOf({ fileName: 'c.MOV' }) === 'vid' && A._mfKindOf({ fileName: 'd.pdf' }) === 'doc' && A._mfKindOf({}) === 'doc');
    check('a file still called by its file\'s name has no label; one somebody wrote does',
      A._mfNoLabel({ title: 'IMG 0001', fileName: 'IMG_0001.jpg' }) && A._mfNoLabel({ title: ' ', fileName: 'a.jpg' }) && !A._mfNoLabel({ title: 'Foot washing', fileName: 'IMG_0001.jpg' }));
  }

  console.log('\n2. Which memories and pages show it');
  if (A) {
    const one = it({ tags: ['svc:2026-11-29'] }), all = it({ tags: ['season:advent:2026'] }), plain = it({});
    const on = (x, y) => adv.filter(m => A._mfInMemory(x, m, y || '2026')).length;
    check('of the 1st Sunday: that Sunday\'s alone; of the season: all four', on(one) === 1 && A._mfInMemory(one, adv[0], '2026') && on(all) === 4);
    check('...another year\'s season is not this one\'s', !A._mfInMemory(it({ tags: ['season:advent:2025'] }), adv[0], '2026'));
    check('filed under Advent 2026 with no service chosen: every Advent Sunday of 2026, as before; under 2025, none', on(plain) === 4 && on(plain, '2025') === 0);
    const trad = it({ occasionId: 'ordinary-traditional' });
    check('...but one in the Traditional folder is no one Sunday\'s until it says which', !A._mfInMemory(trad, after, '2026') && A._mfInMemory(it({ occasionId: 'ordinary-traditional', tags: ['svc:2026-12-27'] }), after, '2026'));
    const xmas = it({ occasionId: 'ordinary-traditional', tags: ['season:christmas:2026'] });
    check('a whole season\'s is every service of it, whatever each is filed under', [eve, day, after].every(m => A._mfInMemory(xmas, m, '2026')) && !A._mfInMemory(xmas, adv[3], '2026'));
    check('...and is on those services\' pages, not on others\'', A._mfElsewhere(xmas, 'christmas-eve') && A._mfElsewhere(xmas, 'christmas-day') && !A._mfElsewhere(xmas, 'advent') && !A._mfElsewhere(xmas, 'ordinary-traditional'));
    check('one service\'s picture is on its own service\'s page only', !A._mfElsewhere(it({ occasionId: 'christmas-eve', tags: ['svc:2026-12-24'] }), 'christmas-day'));
    check('a service in no season takes no season\'s picture', !A._mfInMemory(it({ tags: ['season:advent:2026'] }), mem('2026-08-15', { inSeason: '' }), '2026'));
  }

  console.log('\n3. By Season');
  if (A) {
    check('3 January 2027 is Christmas 2026\'s; 24 December too; Lent 2027 is 2027\'s',
      A._mfSeasonYear('christmas', '2027-01-03') === '2026' && A._mfSeasonYear('christmas', '2026-12-24') === '2026' && A._mfSeasonYear('lent', '2027-03-01') === '2027' && A._mfSeasonYear('epiphany', '2027-01-10') === '2027');
    check('a date whose day nobody typed is placed by the calendar', A._mfSeasonAt('2026-12-13') === 'advent' && A._mfSeasonAt('2026-12-27') === 'christmas' && A._mfSeasonAt('2026-07-12') === 'ordinary' && A._mfSeasonAt('2026-05-31') === 'pentecost' && A._mfSeasonAt('2027-03-07') === 'lent');
    const old = mem('2025-11-30', { inSeason: 'advent', seasonYear: '2025' }), jan = mem('2027-01-03', { inSeason: 'christmas', seasonYear: '2026' }), none = mem('2026-08-15', { inSeason: '' });
    const g = A._mvSeasons([jan, after, day, eve].concat(adv.slice().reverse(), [none, old]), A.SEASONS);
    check('the church year in its own order, services in no season last', J(g.map(x => x.key)) === J(['advent', 'christmas', '']) && g[2].label === 'Other services', J(g.map(x => x.key)));
    check('...each season\'s years, the newest first', J(g[0].years.map(y => y.year + ':' + y.items.length)) === J(['2026:4', '2025:1']) && g[0].count === 5);
    check('...January\'s Christmas service with December\'s', J(g[1].years.map(y => y.year + ':' + y.items.length)) === J(['2026:4']));
    const src = { today: '2026-12-27', orders: [], rows: [{ service_key: '2026-12-13' }], seasonFor: A._mfSeasonAt };
    const built = new Function(CONSTS + '\n' + ['_mvPad', '_mvShortDate', '_mvOrderIso', '_mvTitle', '_mvBuild', '_llSeasonOf', '_mfSeasonYear'].map(fn).join('\n') + '\nreturn _mvBuild;')()(src);
    check('...and a memory carries its season even with no day on the Roster', built.length === 1 && built[0].inSeason === 'advent' && built[0].seasonYear === '2026' && built[0].season === '');
  }

  console.log('\n4. Pictures of a year with no service here');
  if (A) {
    const h = { today: '2026-12-27', yearOf: x => x._y || '2026', seasonOf: A._mfSeasonOfOcc, labelOf: id => OCC[id] || '' };
    const p1 = it({ id: 'p1', occasionId: 'maundy-thursday', _y: '2015' }), p2 = it({ id: 'p2', occasionId: 'maundy-thursday', _y: '2015' });
    const d1 = it({ id: 'd1', occasionId: 'maundy-thursday', _y: '2015', fileName: 'x.pdf', fileUrl: 'https://x/x.pdf' }), d2 = it({ id: 'd2', occasionId: 'lent', _y: '2014', fileName: 'x.pdf', fileUrl: 'https://x/x.pdf' });
    const shown = it({ id: 's1', tags: ['svc:2026-11-29'] }), soon = it({ id: 's2', occasionId: 'ordinary-traditional', tags: ['svc:2027-01-10'], _y: '2027' }), noY = it({ id: 's3', _y: 'x' });
    const alb = A._mvAlbums(adv, [p1, d1, p2, d2, shown, soon, noY], h);
    check('Maundy Thursday 2015: one album of its pictures and its documents, in its season and year', alb.length === 1 && alb[0].title === 'Maundy Thursday 2015' && J(alb[0].ids) === J(['p1', 'd1', 'p2']) && alb[0].inSeason === 'holyweek' && alb[0].year === '2015', J(alb));
    check('...documents alone make none; what a memory shows already, what is still to come and what has no year are not in one', !alb.some(a => /lent|advent|ordinary/.test(a.key)));
    const tl = A._mvGroups([adv[3], Object.assign({}, alb[0])], 'timeline', () => '');
    check('...on the Timeline it is after its year\'s months, by its year', J(tl.map(x => x.title)) === J(['December 2026', 'Also kept from 2015']));
    const two = A._mvGroups([Object.assign({}, alb[0], { year: '2024' }), alb[0]], 'timeline', () => '');
    check('...and two years\' albums are two groups', J(two.map(x => x.title + ':' + x.items.length)) === J(['Also kept from 2024:1', 'Also kept from 2015:1']), J(two.map(x => x.title)));
    check('an album is no service: nothing is put in it by a season\'s tag', !A._mfInMemory(it({ occasionId: 'maundy-thursday', tags: ['season:holyweek:2015'] }), alb[0], '2015'));
  }

  console.log('\n5. What a file can be said to be of');
  if (A) {
    env.mvList = adv.concat([eve, day, after]); env.spData = null; env.sp = { occ: '', at: '' }; A.sync();
    const c = A._mfCtxFor('advent', 2026), o = A._mfOptions(c, null);
    check('from Advent\'s page: each Sunday on its own, then every Advent service', J(o.map(x => x[1])) === J(['Only 1st Sunday of Advent, 29 Nov 2026', 'Only 2nd Sunday of Advent, 6 Dec 2026', 'Only 3rd Sunday of Advent, 13 Dec 2026', 'Only 4th Sunday of Advent, 20 Dec 2026', 'Every Advent service, 2026']) && o[4][0] === 'season:advent:2026', J(o));
    check('...starting on the latest one gone by', c.def === 'svc:2026-12-20');
    env.sp = { occ: 'advent', at: '2026-12-06' }; A.sync();
    check('...or on the date chosen on the page', A._mfCtxFor('advent', 2026).def === 'svc:2026-12-06');
    env.sp = { occ: '', at: '' }; A.sync();
    const m15 = A._mfOptions(A._mfCtxFor('maundy-thursday', 2015), null);
    check('a year with no dates here: the service\'s year, or its whole season\'s', J(m15.map(x => x[0])) === J(['season:holyweek:2015', '']) && m15[1][1] === 'Maundy Thursday 2015' && A._mfCtxFor('maundy-thursday', 2015).def === '');
    const cd = A._mfOptions(A._mfCtxFor('christmas-day', 2026), null).map(x => x[0]);
    check('a once-a-year service with its date is not offered twice', J(cd) === J(['svc:2026-12-25', 'season:christmas:2026']), J(cd));
    check('...a service of many Sundays can be of its year with no one date', A._mfOptions(A._mfCtxFor('ordinary-traditional', 2026), null).some(x => x[0] === '' && /no one date/.test(x[1])));
    const mc = { occ: 'christmas-eve', year: '2026', season: 'christmas', seasonYear: '2026', noYear: true, dates: [{ key: '2026-12-24', day: 'Christmas Eve', occ: 'christmas-eve' }] };
    check('from a memory: that service, or every service of its season, and nothing else', J(A._mfOptions(mc, null).map(x => x[1])) === J(['Only Christmas Eve, 24 Dec 2026', 'Every Christmas service, 2026']));
    check('what it is now is always there to keep', A._mfOptions(c, '')[0][0] === '' && A._mfOptions(c, '').length === 6);
    const sc = { occ: 'christmas-eve', year: '2026', dates: [{ key: '2026-12-25', occ: 'christmas-day' }] };
    check('one service\'s file goes in that service\'s folder and year; a season\'s where it was asked from',
      J(A._mfPlace('svc:2026-12-25', sc)) === J({ occ: 'christmas-day', year: '2026' }) && J(A._mfPlace('season:christmas:2026', sc)) === J({ occ: 'christmas-eve', year: '2026' }) && J(A._mfPlace('', { occ: 'lent', year: 2015 })) === J({ occ: 'lent', year: '2015' }));
    check('in words: the service and its date, or every service of the season', A._mfScopeWords(A._mfScope({ tags: ['svc:2026-11-29'] }), 'advent', '2026') === '1st Sunday of Advent · 29 Nov 2026' &&
      A._mfScopeWords(A._mfScope({ tags: ['season:advent:2026'] }), 'advent', '2026') === 'Every Advent service 2026' && A._mfScopeWords({ kind: '' }, 'maundy-thursday', '2015') === 'Maundy Thursday 2015');
  }

  console.log('\n6. Keeping one');
  const KEEP = ['_mfKeepOne', '_mfKeep', '_mfTags', '_mfScope', '_mfPlace', '_mfKindOf'].map(fn);
  if (KEEP.every(Boolean)) {
    const mk = (opts) => {
      const log = { up: [], del: [], rows: [], noted: 0, folders: [] };
      const e = { log, items: [],
        sb: { from: t => ({ upsert: rows => ({ select: () => { log.rows.push({ t, r: rows[0] }); return Promise.resolve(opts.refuse ? { error: { message: 'refused' } } : { data: opts.lost ? [] : [{ id: rows[0].id, title: rows[0].title }], error: null }); } }) }) } };
      const f = new Function('env', 'var liturgyItems = env.items, _mvSb = function() { return env.sb; }, deleteFromSupabase = function(p) { env.log.del.push(p); }, _litNoteItems = function(l) { env.log.noted += l.length; };' +
        'var SBQ_LITURGY = { _itemToRow: function(i) { return { id: i.id, title: i.title, tags: i.tags, occasion_id: i.occasionId, occasion_folder_id: i.occasionFolderId, storage_path: i.storagePath, category: i.type }; } };' +
        'var n = 0, generateId = function() { return "lit-" + (++n); }, _plFileProblem = function(x) { return x.size > 50 ? x.name + " is too large" : ""; }, _mvShrink = function(x) { return Promise.resolve({ name: x.name.replace(/\\.png$/, ".jpg"), size: 5, type: "image/jpeg" }); };' +
        'var _mfFolder = function(o, y) { env.log.folders.push(o + "/" + y); return Promise.resolve({ id: "f-" + o + "-" + y }); };' +
        'var uploadToSupabase = function(x, folder) { env.log.up.push(folder + "/" + x.name); return Promise.resolve(/bad/.test(x.name) ? { error: "no" } : { url: "https://x/" + x.name, path: folder + "/" + x.name }); };\n' +
        KEEP.join('\n') + '\nreturn { keep: _mfKeep };')(e);
      return { f, log, e };
    };
    const ctx = { occ: 'advent', year: '2026', dates: [{ key: '2026-11-29', occ: 'advent' }] };
    let t = mk({}), files = [{ name: 'IMG_1.png', size: 9000, _label: ' Lighting the first candle ' }, { name: 'prog.pdf', size: 10, _label: 'Programme', _scope: 'season:advent:2026' }];
    let kept = await t.f.keep({ files, ctx, def: 'svc:2026-11-29' });
    const r0 = t.log.rows[0].r, r1 = t.log.rows[1].r;
    check('its label is its title, and it is of the service it started on', kept.length === 2 && r0.title === 'Lighting the first candle' && r0.tags.indexOf('svc:2026-11-29') !== -1 && r0.category === 'media');
    check('...or of what was chosen for it; a document is no liturgy here, whatever it is called', r1.tags.indexOf('season:advent:2026') !== -1 && r1.tags.indexOf('not-liturgy') !== -1 && r0.tags.indexOf('not-liturgy') === -1 && r1.category === 'documents');
    check('it is a library item, in its service\'s year folder', t.log.rows.every(x => x.t === 'liturgy_items') && r0.occasion_id === 'advent' && r0.occasion_folder_id === 'f-advent-2026' && t.e.items.length === 2 && t.log.noted === 2);
    check('a picture is made smaller before it goes, however large it came', t.log.up[0] === 'memories/advent/2026/IMG_1.jpg');
    t = mk({ refuse: true });
    let err = null; await t.f.keep({ files: [{ name: 'a.png', size: 9, _label: 'A' }], ctx, def: '' }).catch(e => { err = e; });
    check('a row refused takes its file out of storage again, and nothing is listed', !!err && /refused/.test(err.message) && J(t.log.del) === J(['memories/advent/2026/a.jpg']) && t.e.items.length === 0);
    t = mk({ lost: true }); err = null;
    await t.f.keep({ files: [{ name: 'a.png', size: 9, _label: 'A' }], ctx, def: '' }).catch(e => { err = e; });
    check('...and so does one the database did not keep', !!err && t.log.del.length === 1 && t.e.items.length === 0);
    t = mk({}); err = null; files = [{ name: 'a.png', size: 9, _label: 'A' }, { name: 'bad.pdf', size: 9, _label: 'B' }, { name: 'c.png', size: 9, _label: 'C' }];
    await t.f.keep({ files, ctx, def: '' }).catch(e => { err = e; });
    check('one that fails stops the rest; the one before it is kept', !!err && t.e.items.length === 1 && J(files.map(x => !!x._kept)) === J([true, false, false]) && t.log.del.length === 0);
    t = mk({}); err = null;
    await t.f.keep({ files: [{ name: 'long.mp4', size: 9000, _label: 'V' }], ctx, def: '' }).catch(e => { err = e; });
    check('a video over the limit is not sent', !!err && /too large/.test(err.message) && t.log.up.length === 0);
  } else check('keeping one is on the page', false);

  console.log('\n7. Adding');
  if (A && fn('mfLabel') && fn('_mfRowsHtml')) {
    const f = [{ name: 'a.jpg' }, { name: 'b.jpg', _label: 'Pastor' }, { name: 'c.jpg', _label: '  ' }];
    check('every file without a label is marked, and the first is where the cursor goes', A._mfUnlabelled(f) === 0 && J(f.map(x => x._need)) === J([true, false, true]) && A._mfUnlabelled([{ _label: 'x' }]) === -1);
    const inputs = {}; const st = { files: f, box: 'b', ctx: {} };
    const box = { querySelector: s => { const m = /data-i="(\d+)"/.exec(s); return m ? (inputs[m[1]] = inputs[m[1]] || { value: '', closest: () => ({ classList: { remove() {} } }) }) : null; }, querySelectorAll: () => [] };
    let said = null;
    const L = new Function('env', 'var _mvEd = env.st, _mfAd = null, document = { getElementById: function() { return env.box; } }, _mvEdErr = function(m) { env.said(m); }, _mfAddErr = _mvEdErr;\n' + fn('_mfState') + '\n' + fn('mfLabel') + '\nreturn mfLabel;')({ st, box, said: m => { said = m; } });
    L(-1, 'Advent');
    check('one label for all: into each that has none, not over one somebody wrote', f[0]._label === 'Advent' && f[1]._label === 'Pastor' && inputs[0].value === 'Advent' && inputs[1] === undefined);
    L(-1, 'Advent 2026');
    check('...and changed, it changes those it filled', f[0]._label === 'Advent 2026' && f[1]._label === 'Pastor');
    check('...the line that asked for labels goes once each has one', (L(2, 'Choir'), said === ''));
    const rows = new Function('env', 'var LiturgyModule;\nfunction _lfE(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }\nfunction _mfOptions() { return [["svc:1", "Only one"], ["season:advent:2026", "Every one"]]; }\n' + fn('_mfKindOf') + '\n' + fn('_mfRowsHtml') + '\nreturn _mfRowsHtml;')({});
    const html = rows({ files: [{ name: 'a"b.jpg', _label: 'x<y' }, { name: 'v.mp4', _scope: 'svc:1' }], ctx: {}, def: 'gone' });
    check('a start that is no longer offered falls on the last choice, the season\'s; one chosen for a file stays', (html.match(/<option value="season:advent:2026" selected>/g) || []).length === 2 && (html.match(/<option value="svc:1" selected>/g) || []).length === 1, html);
    check('file names and labels are escaped', /x&lt;y/.test(html) && !/a"b\.jpg"/.test(html));
  } else check('adding is on the page', false);

  console.log('\n8. The sources');
  if (A) {
    const range = (from, n) => { const out = [], d = new Date(from + 'T12:00:00Z'); for (let i = 0; i < n; i++) { out.push(new Date(d.getTime() + i * 7 * 864e5).toISOString().slice(0, 10)); } return out; };
    const old = { id: 'old', at: '2026-10-26', dates: range('2025-11-30', 57) }, now = { id: 'now', at: '2026-12-26', dates: range('2026-11-29', 57) };
    const first = { id: 'first', at: '2026-12-01', dates: range('2026-11-29', 20) }, next = { id: 'next', at: '2027-10-01', dates: range('2027-11-28', 52) };
    check('a document\'s church year is the one most of its dates are in, though it runs on to 27 December', A._srcYear(old.dates) === 2025 && A._srcYear(now.dates) === 2026 && A._srcYear([]) === null);
    check('...said as two years and the lectionary\'s letter', A._srcYearWords(2026) === '2026–27 · Year B' && A._srcYearWords(2025) === '2025–26 · Year A');
    let s = A._srcSort([old, first, now], '2026-12-27');
    check('in use: the newest of this church year. In the archive: the year before, and one it replaced', J(s.use.map(x => x.id)) === J(['now']) && J(s.old.map(x => x.id)) === J(['first', 'old']), J(s));
    s = A._srcSort([old, now, next], '2027-10-02');
    check('next year\'s, put in early, does not send this year\'s to the archive', J(s.use.map(x => x.id)) === J(['next', 'now']) && J(s.old.map(x => x.id)) === J(['old']));
    s = A._srcSort([old, now, next], '2027-12-01');
    check('...and when its year begins, this one goes there by itself', J(s.use.map(x => x.id)) === J(['next']) && J(s.old.map(x => x.id)) === J(['now', 'old']));
    check('a date is held against the newest document that has it, an archived one for a date gone by', A._srcFor([old, now], '2026-12-20').id === 'now' && A._srcFor([old, now], '2026-10-04').id === 'old' && A._srcFor([old, now], '2028-01-02') === null);
    check('...a date of its year it has no entry for still names it', A._srcFor([now], '2027-01-06').id === 'now');
    const pick = new Function('return ' + (block(/  _pick: function\(list, iso\) \{[\s\S]*?\n  \},/).replace(/^\s*_pick: /, '').replace(/,\s*$/, '') || 'null'))();
    const L = [{ n: 'new', readings: { '2026-12-06': {} } }, { n: 'old', readings: { '2026-10-04': {}, '2026-12-06': {} } }];
    check('the readings are marked and reset against that same document', !!pick && pick(L, '2026-10-04').n === 'old' && pick(L, '2026-12-06').n === 'new' && pick(L, '2026-12-06|pm').n === 'new' && pick(L, '2030-01-01').n === 'new' && pick([], 'x') === null);
    check('...in all three places that ask', /getLatest\(next\.key\)/.test(fn('_spLoadDate')) && /getLatest\(iso\)/.test(fn('_lectSourceFor')) && /if \(iso\) return SBQ_LECT_SOURCES\.list\(\)\.then/.test(SRC));
  }

  console.log('\n9. Deleting a source');
  const PR = block(/  sources: function\(\) \{[\s\S]*?\n  \},\n  \/\/ A document let go of[\s\S]*?\n  dropSource: function\(url\) \{[\s\S]*?\n  \},/);
  if (PR && fn('_srcRemove')) {
    let rows = [{ service_key: '2026-11-29', source_file: 'P.pdf', source_url: 'https://x/1795272922304_P.pdf', updated_at: 'z' }, { service_key: '2026-12-06', source_file: 'P.pdf', source_url: 'https://x/1795272922304_P.pdf', updated_at: 'z' }, { service_key: '2025-11-30', source_file: 'O.pdf', source_url: 'https://x/O.pdf', updated_at: '2025-11-01' }];
    const upd = [];
    const q = (data) => { const o = { select: () => o, not: () => o, order: () => o, range: (a) => Promise.resolve({ data: a ? [] : data().filter(r => r.source_url) }), eq: (k, v) => { o._f = v; return o; }, then: (res) => res({ data: data().filter(r => r.source_url === o._f) }) }; return o; };
    const sb = { from: () => Object.assign(q(() => rows), { update: patch => ({ eq: (k, v) => { upd.push([patch, k, v]); rows = rows.map(r => r[k] === v ? Object.assign({}, r, patch) : r); return Promise.resolve({ error: null }); } }) }) };
    const P = new Function('sb', 'var SBQ_PRAYERS = { _sb: function() { return sb; }, _soften: function(e, f) { throw e; }, _cache: { a: { row: { sourceUrl: "https://x/1795272922304_P.pdf" } } },\n' + PR + '\n};\nreturn SBQ_PRAYERS;')(sb);
    const S = await P.sources();
    check('the prayers\' documents, the newest upload first, each with its dates', S.length === 2 && S[0].name === 'P.pdf' && J(S[0].dates) === J(['2026-11-29', '2026-12-06']) && /^2026-11/.test(S[0].at), J(S));
    const left = await P.dropSource('https://x/1795272922304_P.pdf');
    check('one let go: its prayers stay, with its name, and no longer point to it', left === 0 && J(upd[0][0]) === J({ source_url: null }) && rows.length === 3 && rows[0].source_file === 'P.pdf' && !P._cache.a);
    const run = async (docs, d, removed) => {
      const log = { del: [], toast: [] };
      const f = new Function('env', 'var SBQ_LECT_SOURCES = { remove: function(id) { env.removed = id; return Promise.resolve(env.ok); } }, SBQ_PRAYERS = { dropSource: function() { return Promise.resolve(0); } }, _srcRead = function() { return Promise.resolve(env.docs); }, _storagePathsIn = function(u) { return [u[0].replace("https://x/", "")]; }, deleteFromSupabase = function(p) { env.log.del.push(p); }, _renderLectionarySourceChip = function() {}, showToast = function(m, k) { env.log.toast.push(k); };\n' + fn('_srcRemove') + '\nreturn _srcRemove;')({ docs, log, ok: removed });
      await f(d); await tick();
      return log;
    };
    const d = { kind: 'lect', id: 'old', url: 'https://x/o.pdf', name: 'O' };
    check('its file goes with it', J((await run({ lect: [], pray: [] }, d, true)).del) === J(['o.pdf']));
    check('...unless another row still names that file', (await run({ lect: [{ kind: 'lect', id: 'b', url: 'https://x/o.pdf' }], pray: [] }, d, true)).del.length === 0);
    const no = await run({ lect: [d], pray: [] }, d, true), no2 = await run({ lect: [], pray: [] }, d, false);
    check('...and not when the row did not go, which is said', no.del.length === 0 && no.toast[0] === 'error' && no2.del.length === 0 && no2.toast[0] === 'error');
  } else check('deleting a source is on the page', false);

  console.log('\n10. The pages');
  const rm = fn('renderMemories'), res = fn('_spResHtml'), sp = fn('_renderLectionarySourceChip'), one = fn('_mvRenderOne');
  check('By Season is beside By Occasion, and each says what it groups by', /\['occasion', 'fa-tag', 'By Occasion', 'By the kind of service[^']*'\],\s*\['season', 'fa-leaf', 'By Season', 'By the season of the church year[^']*'\]\]/.test(rm) && /title="' \+ _lfE\(v\[3\]\)/.test(rm) && /\^\(all\|timeline\|year\|occasion\|season\)\$/.test(SRC));
  check('...drawn from the seasons, with the years on the left still choosing', /_mvSeasonsHtml\(_mvSeasons\(shown, LL_SEASONS\), marks\)/.test(rm) && /mvAddSeason\(this\.dataset\.s, this\.dataset\.y\)/.test(fn('_mvSeasonsHtml')) && /def: 'season:' \+ season \+ ':' \+ year/.test(fn('mvAddSeason')));
  check('a memory\'s pictures and documents are the library\'s own, with their labels', /_mfTile\(ph,/.test(one) && /docs\.map\(_mfDocRow\)/.test(one) && /_mfAll\(\)/.test(fn('_mfOf')) && /_spKind\(i\) === 'files'/.test(fn('_mfAll')));
  check('...and a service\'s Files Repository draws the same tiles for its year, a season\'s among them', /_mfElsewhere\(i, occ\.id\)/.test(res) && /_mfTile\(_mfPhoto\(it\)/.test(res) && /\(yearOf\(it\) \|\| '—'\) === sel/.test(res) && /LiturgyModule\.mvSee\(this\.dataset\.y\)/.test(res));
  check('nothing goes in from Memories, a season or Photos & Files without its label', /_mfAskLabels\(ed\)/.test(fn('mvSaveEdit')) && /_mfAskLabels\(st\)/.test(fn('mfAddSave')) && /if \(ask\) return;/.test(fn('mfAddSave')) && /spUpload\(\\'files\\', this\.dataset\.y\)/.test(res) && /_mfAddOpen\(_mfCtxFor\(occ,/.test(fn('_spUploadFiles')) && /_mfAddOpen\(_mfCtxFor\(occId,/.test(fn('addMemoryDoc')) && /mvAdd\(\); return;/.test(fn('fabAdd')));
  check('...a liturgy\'s document and a slide deck still go straight in by their own names', /!SP_DECK_EXT\.test\(f\.name\) && \(mode === 'files' \|\| !\(SP_DOC_EXT\.test\(f\.name\) && SP_LIT_WORDS\.test/.test(fn('_spUploadFiles')));
  check('a label changed is written and read back before it is said to be saved', /\.select\('id,title'\)/.test(fn('mfEditSave')) && /w\.data\[0\]\.title !== label/.test(fn('mfEditSave')) && /if \(!label\) \{ say\(/.test(fn('mfEditSave')));
  check('a file moved to another service is no longer of the date it was of', /_mfTags\(getItem\(id\)\.tags, ''\)/.test(fn('lfMove')));
  check('a cover is a service\'s own picture, never the one its whole season has', /x\.scope !== 'season'/.test(fn('_mvArt')));
  check('a shared memory reads the library before it draws its pictures', /Promise\.all\(\[_mvLoad\(\), itemsP, foldP\]\)/.test(fn('_mvSharedOpen')));
  check('Sources: a line for the lectionary, a line for the prayer, each opened here', /<dt>Lectionary<\/dt><dd>' \+ lectHtml/.test(sp) && /<dt>Prayer of the Day<\/dt><dd>' \+ prayHtml/.test(sp) && /onclick="LiturgyModule\.srcView\(this\.dataset\.k\)"/.test(fn('_srcChip')) && /lfOpen\('', false, \{ title: d\.name/.test(fn('srcView')));
  check('...a prayer from a liturgy opens that liturgy; the prayer\'s card no longer carries the document', /LiturgyModule\.srcLiturgy\(this\.dataset\.n\)/.test(sp) && !/ll-prayer__meta/.test(fn('_dayPrayerCard')));
  check('the archive: each opened, or deleted after asking; kept until then', /<details class="src__old"/.test(sp) && /LiturgyModule\.srcDelete\(this\.dataset\.k\)/.test(sp) && /Kept here until you delete them\./.test(sp) && /lhcAskDelete\(/.test(fn('srcDelete')));
  check('a new year\'s import asks about the one it replaces: keep it, or delete it', /if \(src\) _srcAskOld\('lect'\);/.test(SRC) && /if \(saved\) _srcAskOld\('pray'\);/.test(SRC) && /okLabel: 'Delete it', cancelLabel: 'Keep it'/.test(fn('_srcAskOld')));
  check('the preview window of a source only reads: no rename, move, share or delete', /if \(item && !doc\) \{/.test(fn('lfOpen')) && /\(doc \? '' : '<button type="button" class="lf-btn lf-btn--wa"/.test(fn('lfOpen')));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
    console.log('--expect-broken: failures above are the expected ones');
    process.exit(0);
  }
  process.exit(fail ? 1 : 0);
})();
