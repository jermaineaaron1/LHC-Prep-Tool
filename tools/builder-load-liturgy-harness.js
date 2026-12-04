'use strict';
// Harness for the Liturgy Builder's ribbon and its whole-liturgy loading
// (2026-11-08). From the operator:
//
//   1. Song, Liturgy, Reading, Prayer, Text, Section, Slide and Note are not
//      a row of buttons any more; they are in Add Item.
//   2. Their team: load a past order made by an earlier liturgist and reuse
//      it whole (similar, never quite the same); and Templates loads a WHOLE
//      liturgy for a service (Good Friday, Traditional, Contemporary...) and a
//      year of choice, replacing this order's, not one item at a time.
//
// So the saved liturgies (service_liturgies, gotcha 51) and every past
// service's order are one list, filtered by where they come from, the
// service and the year, and loaded by one step (_svlApply).
//
// USAGE
//   node tools/builder-load-liturgy-harness.js
//   node tools/builder-load-liturgy-harness.js <file> --expect-broken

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
function extractVar(name) {
  const l = lines.find(x => new RegExp('^  var ' + name + '\\b').test(x));
  if (!l) throw new Error('var not found: ' + name);
  return l;
}
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

// ------------------------------------------------------------ 1. the ribbon
console.log('\n1. The ribbon: everything to add is in Add Item');
const rib = fn('_lbdRibbonHtml');
check('no row of Song / Liturgy / Reading / Prayer / Text / Section / Slide / Note buttons', !!rib && !/b\('ins-/.test(rib) && !/aria-label="Insert">' \+\r?\n\s*b\(/.test(rib));
check('Add Item comes first, and its title says what it holds', /data-act="add-item" aria-haspopup="menu" title="Add to the section you are in: a song, liturgy, a reading, a prayer, a text slide, a slide break, a note or a new section"/.test(rib));
const ins = fn('_lbdInsertItems');
check('its menu has the Liturgy menu whole (library, suggestions, your own) and the slide break',
  /full \? \{ label: 'Liturgy', icon: 'fa-solid fa-scroll', sub: _lbdLitMenuItems\(secId\) \}/.test(ins) &&
  /if \(full\) items\.push\(\{ label: 'Slide break at the cursor \(Ctrl\+Enter\)', icon: 'fa-solid fa-scissors', run: _lbdBreakAtCaret \}\);/.test(ins) &&
  /return items;\r?\n\s*\}/.test(fn('_lbdLitMenuItems')) && /_lbdOpenMenu\(anchor, [^\n]*_lbdLitMenuItems\(sec\)\);/.test(fn('_lbdOpenLitMenu')));
check('...and keeps the cursor in the words while open, so the break lands at it',
  /_lbdOpenMenu\(anchor, 'Add to ' \+ _lbdSecTitle\(sec\), _lbdInsertItems\(sec, true\), \{ keepFocus: true \}\);/.test(fn('_lbdAddItem')));
check('the formatting bar keeps its own Slide break', has(/fb\('ins-break', '<i class="fa-solid fa-scissors"/));
check('a section\'s own Insert menu is unchanged (no submenu inside a submenu)', /: \{ label: 'Liturgy', icon: 'fa-solid fa-scroll', run: function\(\) \{ _lbdInsert\('liturgy', secId\); \} \},/.test(ins));

// ------------------------------------------------------------ 2. the list
console.log('\n2. Past services beside the saved liturgies');
let L = null;
try {
  L = new Function('orderStructures', 'LiturgyModule', extractVar('_LLD_MON') + '\n' +
    ['_svlOccasions', '_svlOccLabel', '_svlOccasionFor', '_svlSnapshotOf', '_lldMonthDay', '_lldRosterMap', '_lldOrderMeta', '_lldSnapshotFromOrder', '_svlSources', '_svlFilter'].map(extractFn).join('\n') +
    '\nreturn { md: _lldMonthDay, roster: _lldRosterMap, meta: _lldOrderMeta, snap: _lldSnapshotFromOrder, sources: _svlSources, filter: _svlFilter };')(
    { traditional: [{ title: '1. Invocation', serviceSectionId: 'invocation' }, { title: '2. Confession' }] },
    { getOccasions: () => [{ id: 'ordinary-traditional', label: 'Traditional Service' }, { id: 'good-friday', label: 'Good Friday' }, { id: 'ordinary-contemporary', label: 'Contemporary Service' }] });
} catch (e) { console.log('  (not present: ' + e.message.split('\n')[0] + ')'); }
if (!L) check('the list is built by functions of their own', false);
else {
  check('a date is read the ways the app writes it', L.md('Nov 15').key === 'Nov 15' && L.md('15 Nov 2026').key === 'Nov 15' &&
    L.md('Dec 31 PM').key === 'Dec 31' && L.md('Sept 6').key === 'Sep 6' && L.md('Nov 15').month === 10 && L.md('') === null && L.md('Service') === null);
  const map = L.roster([
    { role_id: 'liturgist', value: 'Margaret Loo', service_date: 'Nov 1', year: 2026 },
    { role_id: 'liturgical', value: '{"day":"All Saints\' Day","color":"White"}', service_date: 'Nov 1', year: 2026 },
    { role_id: 'liturgical', value: 'Good Friday', service_date: 'Apr 3', year: 2026 },
    { role_id: 'liturgist', value: '__BLANK__', service_date: 'Apr 3', year: 2026 }
  ]);
  check('the roster gives each date its liturgist and the day\'s name (the JSON the roster writes, or plain words)',
    map['2026|Nov 1'].liturgist === 'Margaret Loo' && map['2026|Nov 1'].day === 'All Saints\' Day' && map['2026|Apr 3'].day === 'Good Friday' && !map['2026|Apr 3'].liturgist, JSON.stringify(map));
  const m1 = L.meta({ id: 'order_1', title: 'Service - Nov 1', type: 'traditional', service_date: 'Nov 1', created_date: '2026-10-20T00:00:00Z' }, map);
  check('a past order: its date, year, day, liturgist and kind', m1.kind === 'order' && m1.key === 'o:order_1' && m1.date === 'Nov 1 2026' && m1.year === 2026 &&
    m1.day === 'All Saints\' Day' && m1.liturgist === 'Margaret Loo' && m1.occasion === 'ordinary-traditional', JSON.stringify(m1));
  const m2 = L.meta({ id: 'order_2', title: 'Good Friday 2025', type: 'traditional', service_date: 'Apr 18', occasion: '' }, { '2025|Apr 18': { day: 'Good Friday', liturgist: 'Eva' } });
  check('its year from its title; its occasion from its day, as a saved liturgy is filed', m2.year === 2025 && m2.occasion === 'good-friday' && m2.liturgist === 'Eva');
  const m3 = L.meta({ id: 'order_3', title: 'Service - Nov 8', type: 'contemporary', service_date: 'Nov 8', occasion: 'Nov 8', last_edited: '2026-11-07T10:00:00Z' }, {});
  check('an occasion field that is only a date is not taken for the day\'s name', m3.day === '' && m3.year === 2026 && m3.occasion === 'ordinary-contemporary');
  const items = [
    { id: 'a', itemType: 'liturgy', sectionId: 'wo-section-0', title: 'Invocation', slides: [{ content: 'In the Name' }] },
    { id: 'b', itemType: 'scripture', sectionId: 'wo-section-1', title: 'John 1' },
    { id: 'c', itemType: 'content', sectionId: 'wo-section-1', title: 'Welcome' },
    { id: 'd', itemType: 'slides', sectionId: 'wo-section-1', title: 'Sermon slides' },
    { id: 'e', itemType: 'video', sectionId: 'wo-section-1' },
    { id: 'f', itemType: 'blank', title: 'Notes page' },
    { id: 'g', itemType: 'song', sourceId: 'song_9', title: 'Amazing Grace', sectionId: 'wo-section-0', customizations: { transposeSteps: 2, liturgistNotes: 'v1-3' } },
    { id: 'h', itemType: 'song', sourceId: '', title: 'no library song' }
  ];
  const snap = L.snap({ type: 'traditional', template: { sectionLayout: [{ id: 'wo-section-0', title: 'Invocation' }, { id: 'wo-section-1', title: 'Word' }], serviceNotes: 'Lent' } }, items);
  check('a past order\'s liturgy: its sections, its liturgy, text and readings -- not sermon slides, videos or notes pages',
    snap.sectionLayout.length === 2 && snap.items.map(i => i.id).join(',') === 'a,b,c', snap.items.map(i => i.id).join(','));
  check('...its songs by library id, section, key and note, and its service notes',
    snap.songs.length === 1 && snap.songs[0].songId === 'song_9' && snap.songs[0].transposeSteps === 2 && snap.songs[0].sections[0] === 'wo-section-0' &&
    snap.songs[0].liturgistNotes === 'v1-3' && snap.serviceNotes === 'Lent', JSON.stringify(snap.songs));
  const snap2 = L.snap({ type: 'traditional', template: {} }, [items[0]]);
  check('an order that kept no layout has its type\'s template sections', snap2.sectionLayout.map(s => s.id + ':' + s.title).join(',') === 'wo-section-0:1. Invocation,wo-section-1:2. Confession',
    JSON.stringify(snap2.sectionLayout));
  const saved = [{ id: 'sv1', title: 'Good Friday 2025', occasion_id: 'good-friday', year: 2025, order_type: 'traditional', updated_at: '2025-04-01T00:00:00Z', data: {} },
                 { id: 'sv2', title: 'Pentecost 2026', occasion_id: 'pentecost', year: 2026, order_type: 'traditional', data: {} }];
  const all = L.sources(saved, [m1, m2, m3]);
  check('one list, newest year first, a year\'s saved liturgies before its services, and newest first within',
    all.map(x => x.key).join(' ') === 's:sv2 o:order_3 o:order_1 s:sv1 o:order_2', all.map(x => x.key).join(' '));
  check('filtered by where it comes from', L.filter(all, { kind: 'order' }).length === 3 && L.filter(all, { kind: 'saved' }).length === 2 && L.filter(all, { kind: 'all' }).length === 5);
  check('...by the service, and by the year', L.filter(all, { occ: 'good-friday' }).map(x => x.key).join() === 's:sv1,o:order_2' &&
    L.filter(all, { year: 2026 }).length === 3 && L.filter(all, { occ: 'good-friday', year: 2025, kind: 'order' }).map(x => x.key).join() === 'o:order_2');
}
const loadO = fn('_lldLoadOrders');
check('every service\'s order, never a songbook\'s pseudo-order nor this order', /!\/\^standalone_\/\.test\(o\.id\) && !\(currentOrderData && o\.id === currentOrderData\.id\)/.test(loadO));
check('...with the roster\'s liturgist and day for those years in one read', /\.in\('role_id', \['liturgist', 'liturgical'\]\)\.in\('year', ys\)/.test(loadO));
check('a past order is read whole only when it is previewed or loaded, and kept', /if \(_lldData\[id\]\) return Promise\.resolve\(_lldData\[id\]\);/.test(fn('_lldOrderData')) &&
  /return SBQ\.loadOrder\(id\)\.then/.test(fn('_lldOrderData')));

// -------------------------------------------------------- loading it whole
console.log('\nLoading one, whole');
const use = fn('lbdSvlUse'), apply = fn('_svlApply');
check('a saved liturgy and a past service are loaded by the same step', /\(x\.kind === 'order' \? _lldOrderData\(x\.id\) : Promise\.resolve\(x\.data\)\)\.then\(function\(d\) \{ _svlApply\(d \|\| \{\}, x, songs, readings\); \}/.test(use));
check('only into an order of the kind it was made for', /if \(x\.type !== _svlOrderType\(\)\) \{ showToast\('That liturgy was made for another kind of service'/.test(use));
check('it replaces the sections and liturgy as one Undo, songs and readings only when asked',
  /var ok = _lbdChange\(function\(\) \{[\s\S]{0,900}?\n\s*currentOrderData\.sectionLayout = JSON\.parse\(JSON\.stringify\(d\.sectionLayout \|\| \[\]\)\);/.test(apply) &&
  /filter\(function\(it\) \{ return readings \|\| it\.itemType !== 'scripture'; \}\)/.test(apply) && /if \(songs\) \(d\.songs \|\| \[\]\)\.forEach/.test(apply) &&
  /if \(n && _lbdUndoStack\.length === mark \+ 1\) _lbdUndoStack\.splice\(mark, 1\);/.test(apply));
// The songs already in the order, when a liturgy is loaded over them
// (2026-11-27). From the operator: "what happens if I add songs for a
// specific liturgy and then add the liturgy after ... How will the Liturgy
// builder know which part of the liturgy my added song will be in?" Load
// kept a song only in a section of the same id; it now re-homes by name,
// then kind, as Use always did, and keeps every song.
let rh = null, rhErr = '';
try {
  const toasts = [];
  const order = {
    id: 'o1', type: 'traditional',
    sectionLayout: [
      { id: 'wo-section-3', title: 'Praise & Worship', serviceSectionId: 'worship' },
      { id: 'wo-section-17001', title: 'Song of Response', serviceSectionId: 'response' },
      { id: 'wo-section-8', title: 'Offering', serviceSectionId: 'offering' },
      { id: 'wo-section-9', title: 'Song of Response (choir)', serviceSectionId: '' },
      { id: 'wo-section-20', title: 'Notices', serviceSectionId: '' }
    ],
    allItems: [{ id: 'A', itemType: 'song' }, { id: 'lit-old', itemType: 'liturgy', sectionId: 'wo-section-8' }],
    template: {}
  };
  const songs = [
    { id: 'A', songId: 'LA', title: 'A', serviceSections: ['wo-section-3'], sectionId: 'wo-section-3' },
    { id: 'B', songId: 'L1', title: 'B', serviceSections: ['wo-section-17001'], sectionId: 'wo-section-17001' },
    { id: 'C', songId: 'LC', title: 'C', serviceSections: ['wo-section-8'], sectionId: 'wo-section-8' },
    { id: 'D', songId: 'LD', title: 'D', serviceSections: ['wo-section-20'], sectionId: 'wo-section-20' },
    { id: 'F', songId: 'L1', title: 'F', serviceSections: ['wo-section-9'], sectionId: 'wo-section-9' },
    { id: 'G', songId: 'LG', title: 'G', serviceSections: ['wo-section-17001'], sectionId: 'wo-section-17001' }
  ];
  const d = { sectionLayout: [
      { id: 'wo-section-3', title: 'Praise & Worship', serviceSectionId: 'worship' },
      { id: 'wo-section-9', title: 'Song of Response', serviceSectionId: 'response' },
      { id: 'wo-section-11', title: 'Offertory', serviceSectionId: 'offering' }
    ], items: [{ id: 'x', itemType: 'liturgy', sectionId: 'wo-section-11', sourceId: 'off' }], songs: [] };
  const env = {
    currentOrderData: order, currentOrderType: 'traditional', songOrderSections: songs, toasts: toasts,
    orderStructures: { traditional: [] }
  };
  const body =
    'var currentOrderData = env.currentOrderData, currentOrderType = env.currentOrderType, songOrderSections = env.songOrderSections, orderStructures = env.orderStructures;\n' +
    'var _svlUse = "", _svlOpen = "", _lbdUndoStack = [], LiturgyModule;\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout.map(function(s) { return { id: s.id, title: s.title, serviceSectionId: s.serviceSectionId }; }); }\n' +
    'function _svlUseSnap() { return {}; }\n' +
    'function _lbdChange(f) { return f() !== false; }\n' +
    'function _lbdPfx() { return "o1__"; } var _u = 0; function _lbdUid() { return String(++_u); }\n' +
    'function _lbdLibSong() { return null; } function _woNewSongEntry() { return {}; }\n' +
    'function _lbdSortSongsByService() {}\n' +
    'function _svlSuppInto() { return { items: [], from: [] }; }\n' +
    'function _lbdCloseSheet() {} function _woUndoOpts() { return {}; }\n' +
    'function showToast(m) { env.toasts.push(m); }\n' +
    'function _lbdFillReadings() { return Promise.resolve(0); }\n' +
    fn('_svlKeepsId') + '\n' + fn('_svlOwnWords') + '\n' + fn('_svlSongSec') + '\n' + fn('_svlTradPlace') + '\n' + fn('_svlNotesMerge') + '\n' + apply + '\nreturn _svlApply;';
  const A = new Function('env', body)(env);
  A(d, { kind: 'saved', id: 'svl1', title: 'Advent 2025' }, false, true, {});
  rh = { songs, order, toasts };
} catch (e) { rhErr = e.message; }
const at = id => rh && (rh.songs.filter(x => x.id === id)[0] || {}).serviceSections;
check('Load keeps every song: none deleted, the liturgy and readings replaced around them',
  !!rh && rh.songs.length === 6 && rh.order.allItems.some(x => x.id === 'A') && !rh.order.allItems.some(x => x.id === 'lit-old'), rhErr);
check('...a song in a section the liturgy still has stays in it', !!rh && JSON.stringify(at('A')) === '["wo-section-3"]', rh && JSON.stringify(at('A')));
check('...one whose section went goes to the section of the same name, else the same kind',
  !!rh && JSON.stringify(at('G')) === '["wo-section-9"]' && JSON.stringify(at('C')) === '["wo-section-11"]', rh && JSON.stringify(rh.songs.map(x => x.id + ':' + (x.serviceSections || []).join('+'))));
check('...one with no match, or whose match already sings that song, waits in no section, and the toast says so',
  !!rh && JSON.stringify(at('D')) === '[]' && JSON.stringify(at('B')) === '[]' && JSON.stringify(at('F')) === '["wo-section-9"]' &&
  /2 of your songs had no matching section: they wait at the foot of the page/.test(rh.toasts[0] || ''), rh && rh.toasts[0]);
// A liturgy converted again from its document, used over the order that had
// the first conversion (live, 2026-12-04, the 6 Dec order). A document's
// section ids only count places ("wo-section-doc0" was Gathering and is now
// the Invocation), so by id alone the hymn would have gone into the
// Invocation and Salt and Light into the Pronouncement of Forgiveness; and
// the liturgy's hymn, already in the order, was never placed.
const FULL = '[Verse 1]\nThou didst leave Thy throne\n\n[Verse 2]\nHeaven\'s arches rang\n\n[Verse 3]\nFoxes found rest\n\n[Verse 4]\nThou camest, O Lord';
const TWO = '[Verse 1]\nD    A7\nThou didst leave Thy throne\n\n[Verse 2]\nHeaven\'s arches rang';
const safe = f => { try { return f(); } catch (e) { return undefined; } };
function runApply(orderLayout, songs, d, more) {
  const toasts = [], refreshed = [];
  const order = { id: 'o6', type: 'special', sectionLayout: orderLayout, allItems: songs.map(x => ({ id: x.id, itemType: 'song' })), template: {} };
  const env = { currentOrderData: order, currentOrderType: 'special', songOrderSections: songs, toasts, refreshed, orderStructures: { traditional: [] },
    lib: { LH: { id: 'LH', title: 'Thou Didst Leave Thy Throne', lyrics: FULL }, LS: { id: 'LS', title: 'Salt and Light', lyrics: 'You make me want' } } };
  const body =
    'var currentOrderData = env.currentOrderData, currentOrderType = env.currentOrderType, songOrderSections = env.songOrderSections, orderStructures = env.orderStructures;\n' +
    'var _svlUse = "", _svlOpen = "", _lbdUndoStack = [], LiturgyModule;\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout.map(function(s) { return { id: s.id, title: s.title, serviceSectionId: s.serviceSectionId }; }); }\n' +
    'function _svlUseSnap() { return {}; }\n' +
    'function _lbdChange(f) { return f() !== false; }\n' +
    'function _lbdPfx() { return "o6__"; } var _u = 0; function _lbdUid() { return String(++_u); }\n' +
    'function _lbdLibSong(id) { return env.lib[id] || null; }\n' +
    'function _woNewSongEntry(lib, sec) { return { id: "new-" + lib.id, songId: lib.id, title: lib.title, lyrics: lib.lyrics, masterLyrics: lib.lyrics, customLyrics: "", sectionId: sec, serviceSections: [sec] }; }\n' +
    'function _lbdSortSongsByService() {}\n' +
    'function _svlSuppInto() { return { items: [], from: [] }; }\n' +
    'function _lbdCloseSheet() {} function _woUndoOpts() { return {}; }\n' +
    'function showToast(m) { env.toasts.push(m); }\n' +
    'function _lbdFillReadings() { return Promise.resolve(0); }\n' +
    'function _sbProjectionWords(t) { return String(t || "").split("\\n").filter(function(l) { return !/^[A-G][#b]?\\d?(\\s+[A-G][#b]?\\d?)*\\s*$/.test(l.trim()); }).join("\\n"); }\n' +
    'function refreshSongSlidesInOrder(id, words) { env.refreshed.push(id + ":" + words.split("\\n").length); }\n' +
    fn('_svlKeepsId') + '\n' + fn('_svlOwnWords') + '\n' + fn('_svlSongSec') + '\n' + fn('_svlTradPlace') + '\n' + fn('_svlNotesMerge') + '\n' + apply + '\nreturn _svlApply;';
  new Function('env', body)(env)(d, { kind: 'saved', id: 'svl6', title: '2nd Advent Liturgy' }, true, true, Object.assign({ special: true, fromType: 'special' }, more || {}));
  return { songs, toasts, refreshed };
}
const OLD6 = [
  { id: 'wo-section-doc0', title: 'Gathering', serviceSectionId: '' }, { id: 'wo-section-doc1', title: 'Word', serviceSectionId: '' },
  { id: 'wo-section-doc2', title: 'Meal', serviceSectionId: '' }, { id: 'wo-section-doc3', title: 'Sending', serviceSectionId: '' }];
const NEW6 = { sectionLayout: [
  { id: 'wo-section-doc0', title: 'Invocation', serviceSectionId: '' }, { id: 'wo-section-doc1', title: 'Brief Order for Confession and Forgiveness', serviceSectionId: '' },
  { id: 'wo-section-doc2', title: 'Pronouncement of Forgiveness', serviceSectionId: '' }, { id: 'wo-section-doc3', title: 'Advent Wreath Liturgy', serviceSectionId: '' },
  { id: 'wo-section-doc4', title: 'Thou Didst Leave Thy Throne', serviceSectionId: '' }, { id: 'wo-section-doc5', title: 'Congregational Response', serviceSectionId: '' },
  { id: 'wo-section-doc6', title: 'Sending', serviceSectionId: '' }],
  items: [], songs: [{ songId: 'LH', title: 'Thou Didst Leave Thy Throne', sections: ['wo-section-doc4'], customLyrics: TWO }] };
let r6 = null, r6Err = '';
try {
  r6 = runApply(JSON.parse(JSON.stringify(OLD6)), [
    { id: 'H', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: ['wo-section-doc0'], sectionId: 'wo-section-doc0', lyrics: FULL, customLyrics: FULL, masterLyrics: FULL, customRichLyrics: '<b>Thou</b>' },
    { id: 'S', songId: 'LS', title: 'Salt and Light', serviceSections: ['wo-section-doc2'], sectionId: 'wo-section-doc2', lyrics: 'You make me want', masterLyrics: 'You make me want' },
    { id: 'K', songId: 'LK', title: 'Kept', serviceSections: ['wo-section-doc3'], sectionId: 'wo-section-doc3' }], JSON.parse(JSON.stringify(NEW6)));
} catch (e) { r6Err = e.message; }
const s6 = id => r6 && (r6.songs.filter(x => x.id === id)[0] || {});
check('a document\'s section id is the same section only under the same name: Salt and Light does not land in the Pronouncement of Forgiveness',
  !!r6 && JSON.stringify(s6('S').serviceSections) === '[]' && JSON.stringify(s6('K').serviceSections) === '["wo-section-doc6"]', r6Err || JSON.stringify(r6 && r6.songs.map(x => x.id + ':' + (x.serviceSections || []).join('+'))));
check('...the order\'s copy of the liturgy\'s hymn goes where the liturgy sings it, not into the Invocation, and no second copy is made',
  !!r6 && JSON.stringify(s6('H').serviceSections) === '["wo-section-doc4"]' && s6('H').sectionId === 'wo-section-doc4' && r6.songs.length === 3);
check('...a copy whose words are the library\'s takes the verses the liturgy prints; its formatting goes, and its slides follow',
  !!r6 && s6('H').customLyrics === TWO && s6('H').lyrics === TWO && s6('H').hasCustomLyrics === true && !('customRichLyrics' in s6('H')) &&
  JSON.stringify(r6.refreshed) === '["H:5"]', r6 && JSON.stringify([s6('H').customLyrics, r6.refreshed]));
check('...the toast counts it as the liturgy\'s song, and says the others wait',
  !!r6 && /and its 1 song/.test(r6.toasts[0] || '') && /1 of your songs had no matching section: it waits/.test(r6.toasts[0] || ''), r6 && r6.toasts[0]);
let r6b = null, r6bErr = '';
try {
  r6b = runApply(JSON.parse(JSON.stringify(OLD6)).concat([{ id: 'wo-section-doc6', title: 'Sending', serviceSectionId: '' }]), [
    { id: 'H2', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: ['wo-section-doc1'], sectionId: 'wo-section-doc1', lyrics: 'Our own verse', customLyrics: 'Our own verse', masterLyrics: FULL },
    { id: 'W', songId: 'LS', title: 'Salt and Light', serviceSections: ['wo-section-doc6'], sectionId: 'wo-section-doc6' }], JSON.parse(JSON.stringify(NEW6)));
} catch (e) { r6bErr = e.message; }
check('a copy with words of its own is placed and keeps them; a section of the same id and name keeps its song',
  !!r6b && JSON.stringify((r6b.songs[0] || {}).serviceSections) === '["wo-section-doc4"]' && r6b.songs[0].customLyrics === 'Our own verse' && !r6b.refreshed.length &&
  JSON.stringify((r6b.songs[1] || {}).serviceSections) === '["wo-section-doc6"]', r6bErr || JSON.stringify(r6b && r6b.songs));
let r6c = null, r6cErr = '';
try {
  r6c = runApply(JSON.parse(JSON.stringify(OLD6)), [
    { id: 'H3', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: [], sectionId: '', lyrics: FULL, customLyrics: '', masterLyrics: FULL },
    { id: 'H4', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: ['wo-section-doc1'], sectionId: 'wo-section-doc1', lyrics: FULL, customLyrics: '', masterLyrics: FULL }], JSON.parse(JSON.stringify(NEW6)));
} catch (e) { r6cErr = e.message; }
check('a copy waiting for the liturgy goes where the liturgy sings it, and is no longer counted as waiting; a second copy stays where it was left',
  !!r6c && JSON.stringify(r6c.songs[0].serviceSections) === '["wo-section-doc4"]' && r6c.songs[0].customLyrics === TWO && JSON.stringify(r6c.songs[1].serviceSections) === '[]' &&
  !/still waiting/.test(r6c.toasts[0] || '') && /and its 1 song\. 1 of your songs had no matching section/.test(r6c.toasts[0] || ''), r6cErr || JSON.stringify(r6c && [r6c.songs.map(x => x.serviceSections), r6c.toasts]));
let r6d = null;
try {
  r6d = runApply(JSON.parse(JSON.stringify(OLD6)).concat([{ id: 'wo-section-doc4', title: 'Thou Didst Leave Thy Throne', serviceSectionId: '' }]), [
    { id: 'H5', songId: 'LH', title: 'Thou Didst Leave Thy Throne', serviceSections: ['wo-section-doc4'], sectionId: 'wo-section-doc4', lyrics: FULL, customLyrics: FULL, masterLyrics: FULL }], JSON.parse(JSON.stringify(NEW6)));
} catch (e) {}
check('a copy already in the liturgy\'s section (same id, same name) is left exactly as it is',
  !!r6d && JSON.stringify(r6d.songs[0].serviceSections) === '["wo-section-doc4"]' && r6d.songs[0].customLyrics === FULL && !r6d.refreshed.length);
check('a document\'s id, and only a document\'s, needs the name too; a template\'s or the Builder\'s id is the same section whatever it is called',
  safe(() => new Function(fn('_svlKeepsId') + ' return _svlKeepsId;')()('wo-section-doc2', { title: 'Meal' }, [{ id: 'wo-section-doc2', title: 'Pronouncement of Forgiveness' }])) === false &&
  safe(() => new Function(fn('_svlKeepsId') + ' return _svlKeepsId;')()('wo-section-doc2', { title: '3. Meal' }, [{ id: 'wo-section-doc2', title: 'meal' }])) === true &&
  safe(() => new Function(fn('_svlKeepsId') + ' return _svlKeepsId;')()('wo-section-3', { title: 'Entrance Hymn' }, [{ id: 'wo-section-3', title: 'Opening Song' }])) === true &&
  safe(() => new Function(fn('_svlKeepsId') + ' return _svlKeepsId;')()('wo-section-3', { title: 'X' }, [])) === false);
check('whose words are its own: none or the library\'s are not; a version\'s are',
  safe(() => { const f = new Function(fn('_svlOwnWords') + ' return _svlOwnWords;')();
    return f({ customLyrics: '' }, 'A') === false && f({ customLyrics: 'A \r\nB', masterLyrics: 'A\nB' }, '') === false && f({ customLyrics: 'A', masterLyrics: 'B' }, 'A') === false &&
      f({ customLyrics: 'Ours', masterLyrics: 'B' }, 'C') === true && f({ customLyrics: '', versionId: 'v1' }, '') === true; }) === true);
check('the order notes where its liturgy came from: a saved one (Save over is offered) or a past service',
  /\? \{ fromOrder: x\.id, title: x\.title, occasion: x\.occasion, year: x\.year \}\r?\n\s*: \{ id: x\.id, title: x\.title, occasion: x\.occasion, year: x\.year \};/.test(apply) &&
  /isFrom = !!\(from && \(saved \? from\.id === x\.id : from\.fromOrder === x\.id\)\)/.test(fn('_svlCardHtml')));
check('the window: where from, the service, the year, and a search by name, date or liturgist that filters in place',
  /\[\['all', 'All'\], \['saved', 'Saved liturgies'\], \['order', 'Past services'\]\]/.test(fn('_svlDrawList')) &&
  /onchange="WO\.lbdSvlFilter\(\\'occ\\', this\.value\)"/.test(fn('_svlDrawList')) && /onchange="WO\.lbdSvlFilter\(\\'year\\', this\.value\)"/.test(fn('_svlDrawList')) &&
  /oninput="WO\.lbdSvlFind\(this\.value\)"/.test(fn('_svlDrawList')) && /card\.hidden = !ok;/.test(fn('lbdSvlFind')));
check('a past service says its date (first), day and kind, and its liturgist beside its name', /var lead = saved \? \(x\.year \? String\(x\.year\) : ''\) : \(x\.date \|\| ''\);/.test(fn('_svlCardHtml')) &&
  /: \[x\.day \|\| _svlOccLabel\(x\.occasion\), _svlTypeName\(x\.type\)\];/.test(fn('_svlCardHtml')) &&
  /\(x\.liturgist \? '<span class="svl-card__lit">[^\n]*Liturgist: <b>' \+ _lbdEsc\(x\.liturgist\) \+ '<\/b><\/span>' : ''\)/.test(fn('_svlCardHtml')));
check('a late read never reopens the window over something else', /&& document\.querySelector\('\.svl-filters'\)\) _svlDrawList\(true\);/.test(fn('_svlNeedData')));
check('without the saved-liturgies table, the past services are still listed', /if \(err && err\.message === 'setup'\) \{ _svlNoTable = true; _svlRows = \[\]; return \[\]; \}/.test(fn('lbdServiceLiturgies')));

// ------------------------------------------------------------- the menus
// From the operator (2026-11-09): Save and Load as two buttons, Save green
// and Load light blue; "Save This Liturgy"; "Load Liturgy for <the
// service>" and "Load Liturgy from Past Services"; and Templates gone, as it
// repeated Load -- its two section tools now in Add Item › New section.
console.log('\nSave and Load, and no Templates');
const rib2 = fn('_lbdRibbonHtml');
check('the ribbon has a Save button and a Load menu, and no Templates or Save / Load',
  /b\('save-liturgy', 'fa-solid fa-floppy-disk', 'Save', 'Save This Liturgy: /.test(rib2) && /b\('menu-load', 'fa-solid fa-file-import', 'Load' \+ dd, /.test(rib2) &&
  !/menu-templates|menu-svl/.test(SRC) && !/function _lbdOpenTplMenu|function _lbdOpenSvlMenu/.test(SRC) &&
  has(/case 'save-liturgy': lbdSvlSaveSheet\(\); break;/) && has(/case 'menu-load': _lbdOpenLoadMenu\(btn\); break;/));
check('...Save green, Load light blue', has(/\.lbw-rb\[data-act="save-liturgy"\] \{ background: #1f9d55; border-color: #1f9d55; color: #fff;/) &&
  has(/\.lbw-rb\[data-act="menu-load"\] \{ background: #e0f2fe; border-color: #7dd3fc; color: #075985;/));
const ld = fn('_lbdOpenLoadMenu');
check('Load: "Load Liturgy for" this service\'s occasion, and "Load Liturgy from Past Services"',
  // (since 2026-11-09 the first opens the ones saved in the Liturgy Library)
  /\{ label: 'Load Liturgy for ' \+ _svlOccLabel\(occ\) \+ '…', icon: 'fa-solid fa-file-import', run: function\(\) \{ lbdServiceLiturgies\(occ, 'saved'\); \} \}/.test(ld) &&
  /\{ label: 'Load Liturgy from Past Services…', icon: 'fa-solid fa-clock-rotate-left', run: function\(\) \{ lbdServiceLiturgies\('\*', 'order'\); \} \}/.test(ld) &&
  /var occ = _svlGuess\(\);/.test(ld) && (ld.match(/label: /g) || []).length === 2);
check('the save window is "Save This Liturgy"', /_lbdSheet\('<i class="fa-solid fa-floppy-disk"><\/i> Save This Liturgy', html, \{ kind: 'svl-save' \}\);/.test(fn('lbdSvlSaveSheet')));
let ns = null, nsDetail = '';
try {
  const added = [];
  ns = new Function('orderStructures', '_LBD_TPL_NAMES', 'added',
    'var have = { "wo-section-0": 0, "wo-section-2": 1, "a": 2 };' +
    'function _lbdCurTplKey() { return "traditional"; } function _lbdSecIndex(id) { return id in have ? have[id] : -1; }' +
    'function lbdAddSection(i) { added.push("blank@" + i); } function lbdAddMissingTemplateSections() { added.push("missing"); }' +
    'function lbdAddTemplateSection(k, i) { added.push(k + ":" + i); }' + fn('_woStripNum') + '\n' + extractFn('_lbdNewSectionItems') +
    '\nreturn _lbdNewSectionItems;')(
    { traditional: [{ title: '1. Invocation' }, { title: '2. Confession' }, { title: '3. Kyrie' }], contemporary: [{ title: 'Praise' }] },
    { traditional: 'Traditional', contemporary: 'Contemporary' }, added)('a');
  ns.added = added;
} catch (e) { nsDetail = e.message; }
check('Add Item › New section: a blank one below, the missing ones back, or one from a template (this type first)', !!ns &&
  ns[0].label === 'A blank section below' && ns[1].label === 'Add back 1 missing section' && !ns[1].disabled && ns[2] === '-' &&
  ns[3].label === 'Traditional template…' && ns[3].sub.map(x => x.label + (x.disabled ? '/have' : '')).join('|') === '1. Invocation/have|2. Confession|3. Kyrie/have' &&
  ns[4].label === 'Contemporary template…' && !ns[4].sub[0].disabled, nsDetail || JSON.stringify(ns && ns.map(x => x.label || x)));
if (ns) { ns[0].run(); ns[1].run(); ns[3].sub[1].run(); }
check('...and each does what it says', !!ns && ns.added.join(',') === 'blank@3,missing,traditional:1', ns && ns.added.join(','));
check('...in Add Item only: a section\'s own Insert keeps its plain New section below',
  /full \? \{ label: 'New section', icon: 'fa-solid fa-heading', sub: _lbdNewSectionItems\(secId\) \}\r?\n\s*: \{ label: 'New section below', icon: 'fa-solid fa-heading', run: function\(\) \{ lbdAddSection\(_lbdSecIndex\(secId\) \+ 1\); \} \}/.test(fn('_lbdInsertItems')));
check('a phone\'s Add has Save liturgy, Load liturgy and Past services tiles, and its More the same three',
  has(/\['save-liturgy', 'fa-solid fa-floppy-disk', 'Save liturgy'\], \['load-liturgy', 'fa-solid fa-file-import', 'Load liturgy'\], \['load-past', 'fa-solid fa-clock-rotate-left', 'Past services'\]/) &&
  /if \(k === 'save-liturgy'\) \{ lbdSvlSaveSheet\(\); return; \}/.test(fn('_lbdInsertKind')) && /if \(k === 'load-past'\) \{ lbdServiceLiturgies\('\*', 'order'\); return; \}/.test(fn('_lbdInsertKind')) &&
  has(/\{ label: 'Save This Liturgy…', icon: 'fa-solid fa-floppy-disk', run: lbdSvlSaveSheet \},/) && has(/\{ label: 'Load Liturgy from Past Services…', icon: 'fa-solid fa-clock-rotate-left', run: function\(\) \{ lbdServiceLiturgies\('\*', 'order'\); \} \},/) &&
  !/'templates'|'Templates: a whole liturgy/.test(SRC));
check('the new actions are reachable from the page', has(/lbdSvlFilter: lbdSvlFilter, lbdSvlFind: lbdSvlFind,/));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);
