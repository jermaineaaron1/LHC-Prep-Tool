'use strict';
// Harness: a device writes only what it changed -- a read is not a copy taken
// (gotcha 194).
//
// WHY THIS EXISTS
// 17 Dec 2026, choir practice in the 25 Dec service's Songbook. The operator
// took the last verses out of two carols and changed the Amen chords at the
// end of a Bridge, saved, and watched each come back. The change log showed
// who wrote them back: a Liturgy Book left open on the same order (7 seconds
// after the Amen changed, 2 and 8 minutes after the carols' verses went) and a
// phone in the Songbook (39 seconds after one carol's verses went a second
// time). Every few seconds the Builder, the Liturgy Book, LCD Projection and
// the Songbook read the order again, and that read became the device's BASE --
// the record its next save measures "changed here" against -- whether or not
// its screen took in what it read. A screen that had not taken the new words
// then held words older than its base, and its next save, for anything at
// all, took them for its own change and wrote them back.
//
// Here two devices run the page's own SBQ.loadOrder, saveOrder and syncItems
// against one stand-in database and replay that evening; then the record's
// rules one by one; then the Songbook's part; then the wiring that marks what a
// screen takes.
//
// USAGE
//   node tools/stale-copy-writeback-harness.js [path/to/Index.html] [--expect-broken]
//   --expect-broken: for source from before the fix. Passes when the replay
//   fails there -- a device writing back words it never changed.

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function block(re) {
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
const fn = name => block(new RegExp('^\\s*function ' + name + '\\s*\\('));
const method = name => { const b = block(new RegExp('^\\s*' + name + ': function\\s*\\(')); return b ? b.replace(/,\s*$/, '') : null; };
function prop(name) {
  const i = LINES.findIndex(l => new RegExp('^\\s*' + name + ':').test(l));
  if (i < 0) return null;
  if (/\]\s*,\s*$/.test(LINES[i])) return LINES[i].replace(/,\s*$/, '');
  const b = block(new RegExp('^\\s*' + name + ':'));
  return b ? b.replace(/,\s*$/, '') : null;
}
function varBlock(name) {
  const i = LINES.findIndex(x => new RegExp('^\\s*var ' + name + '\\b').test(x));
  if (i < 0) return null;
  const out = [];
  for (let k = i; k < LINES.length; k++) { out.push(LINES[k]); if (/;\s*(\/\/.*)?$/.test(LINES[k])) break; }
  return out.join('\n');
}

const METHODS = ['_stableKeys', '_rowFingerprint', '_noteStored', '_rowCopy', '_rowMerge', '_readRows',
  '_tplPlain', '_tplNote', '_tplJson', '_tplMerge', '_tplMergeValue', '_tplListMerge', '_tplSetMerge',
  '_tplMapMerge', '_tplWithStored', '_noteKnownItems', '_mayClearKind', 'saveOrder', 'loadOrder',
  '_itemFromRow', '_baseWithOwn', 'syncItems'];
// What the fix adds. Optional, so the replay runs on source from before.
const NEW = ['_setBase', '_noteRead', '_J', '_H', '_rowPaths', '_pathGet', '_pathSet', '_adoptRows', '_takePaths', '_agree'];
const PROPS = ['_ROW_COLS', '_ROW_MAPS', '_TPL_MERGE'];
const missing = METHODS.filter(m => !method(m)).concat(PROPS.filter(p => !prop(p)));
if (missing.length) { console.log('FAIL  missing: ' + missing.join(', ')); process.exit(1); }
const PRUNED = fn('_prunedSlides');
// The clash rule (gotcha 196). Optional, so the harness still runs on source from before.
const CLASH = ['_CLASH_LOCAL', '_CLASH_STORED', '_CLASH_SETS', '_CLASH_MAPS', '_CLASH_TPL_TOLD'].map(prop)
  .concat(['_clashJ', '_clashKeep', '_lcsMap', '_merge3', '_merge3Text', '_mergeSlides', '_mergeVals', '_wordsMerge'].map(method)).filter(Boolean);
// The prune's one question since gotcha 245: the kind rule plus the escape
// from it. Optional, so the harness still runs on source from before.
const PRUNE_ROW = ['_mayPruneRow'].map(method).filter(Boolean);
const SRC = PROPS.map(prop).concat(METHODS.map(method)).concat(NEW.map(method).filter(Boolean)).concat(PRUNE_ROW).concat(CLASH).join(',\n');

const clone = x => JSON.parse(JSON.stringify(x));

// ------------------------------------------------------------ one database
function makeDb(order, items) {
  const db = { order: clone(order), items: {}, log: [] };
  items.forEach(r => { db.items[r.id] = clone(r); });
  const rowsOf = oid => Object.keys(db.items).map(k => db.items[k]).filter(r => r.order_id === oid)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  function itemsQuery(filters, head) {
    const run = () => {
      let rows = filters.order_id ? rowsOf(filters.order_id) : Object.keys(db.items).map(k => db.items[k]);
      if (filters.ids) rows = rows.filter(r => filters.ids.indexOf(r.id) !== -1);
      return head ? { count: rows.length, error: null } : { data: clone(rows), error: null };
    };
    const q = {
      eq(col, v) { if (col === 'order_id') filters.order_id = v; return q; },
      in(col, ids) { filters.ids = ids; return q; },
      order() { return q; },
      then(f, r) { return Promise.resolve(run()).then(f, r); }
    };
    return q;
  }
  db.client = {
    from(table) {
      if (table === 'orders') {
        return {
          select() { return { eq() { return { maybeSingle() { return Promise.resolve({ data: clone(db.order), error: null }); } }; } }; },
          update(row) {
            return { eq(c, id) {
              Object.keys(row).forEach(k => { if (row[k] !== undefined) db.order[k] = clone(row[k]); });
              const res = { data: [{ id }], error: null };
              return { select() { return Promise.resolve(res); }, then(f, r) { return Promise.resolve(res).then(f, r); } };
            } };
          },
          upsert(row) { Object.assign(db.order, clone(row)); return Promise.resolve({ error: null }); }
        };
      }
      return {
        select(cols, opts) { return itemsQuery({}, !!(opts && opts.head)); },
        upsert(rows) {
          db.log.push(rows.map(r => r.id));
          rows.forEach(r => { db.items[r.id] = Object.assign(db.items[r.id] || {}, clone(r)); });
          return Promise.resolve({ error: null });
        },
        delete() {
          const f = {};
          const q = { eq(c, v) { f.order_id = v; return q; }, in(c, ids) { f.ids = ids; return q; },
            then(ok, bad) { f.ids.forEach(id => { delete db.items[id]; }); return Promise.resolve({ error: null }).then(ok, bad); } };
          return q;
        }
      };
    }
  };
  return db;
}

// ------------------------------------------------------------ one device
function makeDevice(db) {
  const SBQ = new Function('db', 'window', 'console',
    (PRUNED || 'function _prunedSlides(s) { return s || []; }') + '\n' +
    'var SBQ = {' + SRC + ',\n' +
    '_lastWritten: {}, _knownItems: {}, _baseRows: {}, _seenVals: {}, _tplBase: {}, _ownEdits: {},\n' +
    '_noteSeenEdit: function() {}, _noteOwnEdit: function() {}, invalidateUsageIndex: function() {},\n' +
    '_orderFromRow: function(o) { return { id: o.id, title: o.title, template: o.template, lastEdited: o.last_edited }; },\n' +
    '_sb: function() { return db.client; } };\nreturn SBQ;')(db, {}, { warn() {}, log() {}, error() {} });
  const oid = db.order.id;
  const dev = { SBQ, local: null };
  // Open the order as the editor does: read, and the screen drawn from the read.
  dev.open = async function() {
    const res = await SBQ.loadOrder(oid);
    if (SBQ._adoptRows) SBQ._adoptRows(oid, res._rows);
    SBQ._noteKnownItems(oid, res.items.map(i => i.id));
    SBQ._tplNote(oid, res.order.template);
    dev.local = { template: clone(res.order.template), items: clone(res.items) };
  };
  // The order sync's read every 4 seconds -- a Liturgy Book open on the order
  // (or LCD Projection, or a busy Builder) does not take what it read.
  dev.read = () => SBQ.loadOrder(oid);
  // The screen takes another device's change to one part, and says so.
  dev.take = async function(id, quietly) {
    const res = await SBQ.loadOrder(oid);
    const got = res.items.find(i => i.id === id);
    const i = dev.local.items.findIndex(x => x.id === id);
    dev.local.items[i] = clone(got);
    if (!quietly && SBQ._adoptRows) SBQ._adoptRows(oid, res._rows, [id]);
  };
  dev.item = id => dev.local.items.find(i => i.id === id);
  dev.save = function() {
    return SBQ.saveOrder({ id: oid, title: db.order.title, type: 'traditional', serviceDate: 'Dec 25',
      template: clone(dev.local.template), items: clone(dev.local.items) });
  };
  return dev;
}

const row = (id, type, sort, title, extra) => Object.assign({ id, order_id: 'o25', item_type: type, section_id: 'doc7',
  sort_order: sort, source_id: 'src_' + id, title, content: {}, customizations: {}, slides: [{ content: title }], backgrounds: {} }, extra || {});
const words = (dev, id) => (dev.item(id).customizations || {}).customLyrics;
const stored = (db, id) => (db.items[id].customizations || {}).customLyrics;
const written = (db, from) => [].concat.apply([], db.log.slice(from)).sort();

function practice() {
  return makeDb({ id: 'o25', title: 'Service - Dec 25', template: { sectionLayout: [{ id: 'doc7', title: 'Songs' }] }, last_edited: 't0' }, [
    row('oc', 'song', 0, 'O Come All Ye Faithful', { customizations: { customLyrics: '[Verse 1]\nOne\n[Verse 2]\nTwo\n[Verse 3]\nThree', transposeSteps: -2 } }),
    row('gr', 'song', 1, 'God Rest Ye Merry Gentleman', { customizations: { customLyrics: '' } }),
    row('je', 'song', 2, 'Jesus What a Wonderful Child', { customizations: { customLyrics: '[Bridge]\nF   C     C\nAmen' } }),
    row('l1', 'liturgy', 3, 'Welcome', { slides: [{ content: 'Welcome' }] })
  ]);
}

(async function main() {
  // ------------------------------------------------------------------
  console.log('\n1. The practice on 17 Dec, replayed: a Liturgy Book open on the order');
  let db = practice();
  let A = makeDevice(db), J = makeDevice(db);
  await A.open(); await J.open();

  // The operator takes the last verse out, in the Songbook, and it is saved.
  A.item('oc').customizations.customLyrics = '[Verse 1]\nOne\n[Verse 2]\nTwo';
  await A.save();
  check('the verse taken out is saved', stored(db, 'oc'), '[Verse 1]\nOne\n[Verse 2]\nTwo');

  // Jane's Liturgy Book reads the order every few seconds, and does not take it.
  await J.read(); await J.read();
  check('...the Liturgy Book still shows the verse (it has not taken the change)', words(J, 'oc'), '[Verse 1]\nOne\n[Verse 2]\nTwo\n[Verse 3]\nThree');
  // Jane changes something else, and her book saves.
  J.item('l1').slides = [{ content: 'Welcome, all' }];
  let from = db.log.length;
  await J.save();
  check('her save keeps the verse out: she never changed that song', stored(db, 'oc'), '[Verse 1]\nOne\n[Verse 2]\nTwo');
  check('...her own change is saved', db.items.l1.slides, [{ content: 'Welcome, all' }]);
  check('...and it is the only part her save writes', written(db, from), ['l1']);

  // The second carol: verses out, the book reads, the book saves again.
  A.item('gr').customizations.customLyrics = '[Verse 1]\nG1\n[Verse 2]\nG2';
  await A.save();
  await J.read(); await J.read();
  J.item('l1').slides = [{ content: 'Welcome, everyone' }];
  await J.save();
  check('the second carol keeps its verses out too', stored(db, 'gr'), '[Verse 1]\nG1\n[Verse 2]\nG2');

  // The Amen's chords changed, then the book saves 7 seconds later.
  A.item('je').customizations.customLyrics = '[Bridge]\nF   C     F\nAmen';
  await A.save();
  await J.read();
  J.item('l1').title = 'Welcome and Announcements';
  await J.save();
  check('the Amen keeps its new chord', stored(db, 'je'), '[Bridge]\nF   C     F\nAmen');
  // And the operator's own device, which DID make those changes, saves again
  // with nothing new: nothing of theirs is rewritten either.
  from = db.log.length;
  await A.read();
  await A.save();
  check('the operator\'s next save writes nothing it did not change', written(db, from), []);
  check('...and Jane\'s title is still there', db.items.l1.title, 'Welcome and Announcements');

  // ------------------------------------------------------------------
  console.log('\n2. Taking another device\'s change, then making one\'s own again');
  db = practice();
  A = makeDevice(db); J = makeDevice(db);
  await A.open(); await J.open();
  A.item('oc').customizations.customLyrics = 'Two verses';
  await A.save();
  await J.take('oc');                              // Jane's screen takes it
  J.item('oc').customizations.customLyrics = 'Three verses again';   // and she puts it back, on purpose
  await J.save();
  check('her deliberate change is saved', stored(db, 'oc'), 'Three verses again');
  await A.take('oc');                              // the operator's screen takes hers
  check('...and reaches the operator\'s screen', words(A, 'oc'), 'Three verses again');
  A.item('oc').customizations.customLyrics = 'Two verses';             // and takes the verse out again
  await A.save();
  check('the operator\'s same change, made again, is saved again', stored(db, 'oc'), 'Two verses');

  // A screen that takes a change without saying so: its save writes nothing back.
  db = practice();
  A = makeDevice(db); J = makeDevice(db);
  await A.open(); await J.open();
  A.item('je').customizations.customLyrics = 'Amen in F';
  await A.save();
  await J.take('je', true);                        // taken, quietly
  A.item('je').customizations.customLyrics = 'Amen in G';
  await A.save();
  J.item('l1').slides = [{ content: 'Hello' }];
  from = db.log.length;
  await J.save();
  check('a value taken from a read is not written back as one\'s own', stored(db, 'je'), 'Amen in G');
  check('...the save writes only the part changed there', written(db, from), ['l1']);

  if (EXPECT_BROKEN) {
    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    if (fail) { console.log('--expect-broken: a device writes back what it read, as expected.'); process.exit(0); }
    console.log('--expect-broken given, but no device wrote back what it only read.'); process.exit(1);
  }

  // ------------------------------------------------------------------
  console.log('\n3. The record\'s rules');
  const missingNew = NEW.filter(n => !method(n));
  check('the record\'s methods are all there', missingNew, []);
  db = practice();
  const D = makeDevice(db), S = D.SBQ;
  const r0 = clone(db.items.oc);
  S._noteRead('o25', [r0]);
  check('a read of a part this device never had is taken as read', S._baseRows.o25.oc.customizations.customLyrics, r0.customizations.customLyrics);
  check('...and its record is the base\'s', S._lastWritten.o25.oc, S._rowFingerprint(S._baseRows.o25.oc));
  const r1 = clone(r0); r1.customizations.customLyrics = 'Newer'; r1.title = 'O Come, All Ye Faithful';
  S._noteRead('o25', [r1]);
  check('a later read leaves the base where it was', S._baseRows.o25.oc.customizations.customLyrics, r0.customizations.customLyrics);
  check('...and the record with it', S._lastWritten.o25.oc, S._rowFingerprint(S._baseRows.o25.oc));
  check('...remembering only the values that differ', Object.keys(S._seenVals.o25.oc).sort(), ['customizations.customLyrics', 'title']);
  const mine = Object.assign(clone(r0), { customizations: Object.assign({}, r0.customizations, { customLyrics: 'Newer' }), title: 'My own title' });
  S._agree('o25', mine);
  check('at a save, a value this device read is taken into the base', S._baseRows.o25.oc.customizations.customLyrics, 'Newer');
  check('...a value it never read is not: it is its own change', S._baseRows.o25.oc.title, r0.title);
  check('...and the record stays the base\'s', S._lastWritten.o25.oc, S._rowFingerprint(S._baseRows.o25.oc));
  check('...the path taken is no longer remembered, the other still is', Object.keys(S._seenVals.o25.oc), ['title']);
  S._takePaths('o25', 'oc', { 'customizations.transposeSteps': 3, 'content.sbLinks': ['x'] });
  check('a value taken goes into the base, a key at a time', [S._baseRows.o25.oc.customizations.transposeSteps, S._baseRows.o25.oc.content.sbLinks], [3, ['x']]);
  check('...the rest of the base as it was', S._baseRows.o25.oc.customizations.customLyrics, 'Newer');
  S._takePaths('o25', 'oc', { 'content.sbLinks': undefined });
  check('...and a key taken away is taken away', 'sbLinks' in S._baseRows.o25.oc.content, false);
  S._adoptRows('o25', [r1, clone(db.items.l1)], ['oc']);
  check('rows a screen is drawn from become the base, only those named',
    [S._baseRows.o25.oc.title, !!(S._seenVals.o25 && S._seenVals.o25.oc), 'l1' in S._baseRows.o25], [r1.title, false, false]);
  check('the paths of two rows: every column, and every key either has', S._rowPaths({ content: { a: 1 } }, { content: { b: 1 }, customizations: { c: 1 } }),
    ['item_type', 'section_id', 'sort_order', 'source_id', 'title', 'slides', 'content.a', 'content.b', 'customizations.c']);

  // The Songbook's quick save keeps the record the base's.
  db = practice();
  const P = makeDevice(db);
  await P.open();
  db.items.oc.title = 'Retitled elsewhere';
  db.items.oc.customizations.customLyrics = 'Changed elsewhere';
  const r = await P.SBQ.syncItems('o25', [{ id: 'oc', annotations: [{ d: 'M0 0' }], __fields: ['annotations'] }]);
  check('a quick save writes what this phone changed', [r && r.ok, db.items.oc.customizations.annotations], [true, [{ d: 'M0 0' }]]);
  check('...and keeps another device\'s newer words', db.items.oc.customizations.customLyrics, 'Changed elsewhere');
  const pb = P.SBQ._baseRows.o25.oc;
  check('...its base is the phone\'s copy with what it wrote, not the row as stored',
    [pb.title, pb.customizations.customLyrics, pb.customizations.annotations], ['O Come All Ye Faithful', '[Verse 1]\nOne\n[Verse 2]\nTwo\n[Verse 3]\nThree', [{ d: 'M0 0' }]]);
  check('...and its record is the base\'s, not the stored row\'s', P.SBQ._lastWritten.o25.oc, P.SBQ._rowFingerprint(pb));
  from = db.log.length;
  await P.save();
  check('...so its next full save writes none of the words it never took', [stored(db, 'oc'), db.items.oc.title], ['Changed elsewhere', 'Retitled elsewhere']);

  // ------------------------------------------------------------------
  console.log('\n4. The Songbook: what it takes is its own copy');
  const took = fn('_sbTookPaths'), pathMap = varBlock('_SB_ROW_PATH'), json = fn('_sbLiveJson');
  check('the Songbook\'s map and its reader are there', !!(took && pathMap && json));
  if (took && pathMap && json) {
    const T = new Function('SBQ', pathMap + '\n' + json + '\n' + took + '\nreturn _sbTookPaths;')(
      { _stableKeys: S._stableKeys, _pathGet: S._pathGet });
    const snap = { customLyrics: 'New', richLyrics: '<b>New</b>', transposeSteps: 2, annotations: [], liturgistNotes: 'mine' };
    const inc = { id: 'oc', customLyrics: 'New', richLyrics: '<b>New</b>', transposeSteps: 2, annotations: [], liturgistNotes: 'theirs' };
    const raw = { id: 'oc', customizations: { customLyrics: 'New', customRichLyrics: '<b>New</b>', transposeSteps: 2 } };
    check('from a read: each field it now has, as the row stores it', T(snap, inc, raw), {
      'customizations.annotations': undefined, 'customizations.customRichLyrics': '<b>New</b>',
      'customizations.customLyrics': 'New', 'customizations.transposeSteps': 2 });
    check('...a field it kept (its own change) is left out', 'customizations.liturgistNotes' in T(snap, inc, raw), false);
    check('from another phone: the values it was told', T(snap, { customLyrics: 'New', transposeSteps: 2 }, null),
      { 'customizations.customLyrics': 'New', 'customizations.transposeSteps': 2 });
    check('...and nothing it was not told', Object.keys(T(snap, { transposeSteps: 2 }, null)), ['customizations.transposeSteps']);
  }

  // ------------------------------------------------------------------
  console.log('\n5. Every way a screen is drawn from a read says so');
  const lo = method('loadOrder') || '';
  check('loadOrder notes a read, not a copy taken', /SBQ\._noteRead\(id, ir\.data \|\| \[\]\);/.test(lo) && !/SBQ\._noteStored\(id, ir\.data/.test(lo));
  check('...and hands the rows it read to whoever draws from them', /_rows: ir\.data \|\| \[\]/.test(lo));
  const save = method('saveOrder') || '';
  check('a save first takes into the base what this device read', /rows\.forEach\(function\(row\) \{ SBQ\._agree\(id, row\); \}\);\n(?:\s*\/\/[^\n]*\n)*\s*var storedFp = SBQ\._lastWritten\[id\];/.test(save));
  check('...and notes this device\'s own copy once written', /SBQ\._noteStored\(id, batch\.map\(function\(r\) \{ return _localOf\[r\.id\] \|\| r; \}\)\);/.test(save));
  const woLoad = fn('loadOrder') || '';
  check('opening an order in the editor takes what it read',
    /_ologNoteLoaded\(result\.order, result\.items \|\| \[\]\);[^\n]*\n\s*SBQ\._adoptRows\(result\.order\.id, result\._rows\);/.test(woLoad));
  const link = fn('openSongbookByOrderId') || '';
  check('the shared Songbook takes its songs, and the rest only with no schedule in the page',
    /var _lcdUp = !!document\.querySelector\('#woWorshipOrder \.wo-worship-section'\);\n\s*SBQ\._adoptRows\(orderMeta\.id, result\._rows, \(result\.items \|\| \[\]\)\.filter\(function\(it\) \{\n\s*return !_lcdUp \|\| it\.itemType === 'song' \|\| it\.itemType === 'blank';/.test(link));
  const tick = fn('_orderSyncTick') || '';
  check('LCD Projection takes what it redraws from another device, and only that',
    /SBQ\._noteKnownItems\(oid, drawn\);\n\s*SBQ\._adoptRows\(oid, res\._rows, drawn\);/.test(tick));
  check('...and reads the order otherwise without taking it', !/_adoptRows\(oid, res\._rows\)(?!,)/.test(tick));
  const apply = fn('sbApplyBroadcast') || '';
  check('the Songbook marks what it took, from another phone or a read',
    /var took = _sbTookPaths\(sbBuildSongSnapshot\(song, songOrderSections\.indexOf\(song\)\), inc0,\n\s*src === 'db' \? \(_rawOf\[inc0\.id\] \|\| null\) : null\);\n\s*SBQ\._takePaths\(currentOrderData\.id, song\.id, took\);/.test(apply));
  const refresh = fn('sbRefresh') || '';
  check('Refresh goes the poll\'s way, the words with the chords',
    /sbApplyBroadcast\(\{ orderId: currentOrderData\.id, songs: result\.items\.map\(_sbIncomingOf\), src: 'db', rows: result\._rows \}\);/.test(refresh));
  check('...and no longer takes the drawn words alone', !/song\.richLyrics = c\.customRichLyrics/.test(refresh));
  // Refresh run: the rows it read go the poll's way, and nothing else is done to a song.
  const calls = [], song = { id: 'oc', richLyrics: '<b>old</b>', customLyrics: 'old' };
  const runRefresh = refresh ? new Function('SBQ', 'currentOrderData', '$', 'sbApplyBroadcast', '_sbIncomingOf', 'sbSyncFromRemote',
    'showToastWO', 'songOrderSections', 'console', '_sbmRefreshSnap', '_sbmSongs', '_sbmRefreshAfter', 'setTimeout', refresh + '\nreturn sbRefresh;') : null;
  if (runRefresh) {
    const theRows = [{ id: 'oc', customizations: { customLyrics: 'new', customRichLyrics: '<b>new</b>' } }];
    const p = new Promise(done => {
      runRefresh({ loadOrder: () => Promise.resolve({ items: [{ id: 'oc' }], _rows: theRows }) }, { id: 'o25' }, () => null,
        pl => calls.push(pl), it => ({ id: it.id, told: true }), () => {}, () => done(), [song], { warn() {} },
        () => [], () => [], () => done(), f => f())();
    });
    await p;
  }
  check('...run: one apply, from the database, with the rows as read',
    calls.map(c => [c.orderId, c.src, c.songs.length, !!(c.rows && c.rows[0] && c.rows[0].customizations)]), [['o25', 'db', 1, true]]);
  check('...and the song itself left to that apply', [song.richLyrics, song.customLyrics], ['<b>old</b>', 'old']);
  const sync = method('syncItems') || '';
  check('the quick save notes its read, and its copy as the phone has it',
    /SBQ\._noteRead\(orderId, cur\.data \|\| \[\]\);/.test(sync) && /if \(prev\) SBQ\._setBase\(orderId, SBQ\._baseWithOwn\(prev, own\), paths\);/.test(sync) && !/SBQ\._noteStored\(/.test(sync));

  // ------------------------------------------------------------------
  console.log('\n6. A standalone songbook (LHC Caroling): its save merged, its words read only when marked');
  const bookSrc = ['_base', '_bookKeys', 'noteBase', 'takeFields', '_BOOK_GROUPS', '_mergeBook', 'save']
    .map(n => n === '_base' ? '_base: {}' : (n === '_BOOK_GROUPS' ? prop(n)
      : (n === 'save' ? (block(/^\s*save: function\(sbObj, opts\)/) || '').replace(/,\s*$/, '') || null : method(n))));
  check('the songbook store\'s merge is there', bookSrc.every(Boolean));
  if (bookSrc.every(Boolean)) {
    const makeBooks = (client) => new Function('SBQ', 'client', 'getSupabaseClient',
      'var SBQ_SONGBOOKS = {' + bookSrc.join(',\n') + ',\n_sb: function() { return client; }, _tableExists: true };\nreturn SBQ_SONGBOOKS;')(
      Object.assign({}, S, { invalidateUsageIndex() {}, _onClashes: undefined }), client, () => client);
    const item = (songId, extra) => Object.assign({ songId, transposeSteps: 0, customLyrics: '', hasCustomLyrics: false,
      richLyrics: null, annotations: [] }, extra || {});
    const book = (ids, items, name) => ({ name: name || 'LHC Caroling 2026', songIds: ids, items });
    let SB = makeBooks(null);
    const B0 = book(['a', 'b'], [item('a', { customLyrics: 'A three verses', hasCustomLyrics: true }), item('b')]);
    // A stale copy (nothing changed here) keeps what another device stored.
    let m = SB._mergeBook(clone(B0), book(['a', 'b'], [item('a', { customLyrics: 'A two verses', hasCustomLyrics: true }), item('b')]), clone(B0));
    check('a song this device did not change keeps the stored words', m.items[0].customLyrics, 'A two verses');
    // This device moved a key; another took a verse out of the same song.
    const L1 = clone(B0); L1.items[0].transposeSteps = 2;
    m = SB._mergeBook(L1, book(['a', 'b'], [item('a', { customLyrics: 'A two verses', hasCustomLyrics: true }), item('b')]), clone(B0));
    check('...its own change goes in, the other\'s words stay', [m.items[0].transposeSteps, m.items[0].customLyrics], [2, 'A two verses']);
    // The words travel as one: changed here, all three are this device's.
    const L2 = clone(B0); L2.items[1].customLyrics = 'B mine'; L2.items[1].hasCustomLyrics = true;
    m = SB._mergeBook(L2, book(['a', 'b'], [item('a'), item('b')]), clone(B0));
    check('...the words and whether it has words go together',
      [m.items[1].customLyrics, m.items[1].hasCustomLyrics, m.items[1].richLyrics], ['B mine', true, null]);
    // Changed on both sides (gotcha 196): the stored words and their drawn
    // form stay together -- never mine drawn as theirs -- and mine are set aside.
    m = SB._mergeBook(L2, book(['a', 'b'], [item('a'), item('b', { richLyrics: '<i>B theirs</i>' })]), clone(B0));
    check('...changed both ways: the stored words stay as one, and this device\'s are set aside as the song\'s',
      [m.items[1].customLyrics, m.items[1].hasCustomLyrics, m.items[1].richLyrics, (m.clashes || []).map(c => c.keep)],
      ['', false, '<i>B theirs</i>', ['version']]);
    // The songs and their order.
    m = SB._mergeBook(clone(B0), book(['b', 'a', 'c'], [item('b'), item('a'), item('c')]), clone(B0));
    check('songs reordered and added elsewhere: as stored', m.songIds, ['b', 'a', 'c']);
    const L3 = clone(B0); L3.songIds = ['b', 'a']; L3.items = [L3.items[1], L3.items[0]];
    m = SB._mergeBook(L3, book(['a', 'b'], [item('a'), item('b')]), clone(B0));
    check('songs reordered here: this device\'s order', m.songIds, ['b', 'a']);
    const L4 = clone(B0); L4.songIds = ['b', 'a']; L4.items = [L4.items[1], L4.items[0]];
    m = SB._mergeBook(L4, book(['a', 'c'], [item('a'), item('c')]), clone(B0));
    check('both changed: this device\'s order, less a song taken out elsewhere, with one added there', m.songIds, ['a', 'c']);
    m = SB._mergeBook(book(['a', 'a'], [item('a', { transposeSteps: 1 }), item('a', { transposeSteps: 5 })]),
      book(['a', 'a'], [item('a', { transposeSteps: 1 }), item('a', { transposeSteps: 3 })]),
      book(['a', 'a'], [item('a', { transposeSteps: 1 }), item('a', { transposeSteps: 3 })]));
    check('a song sung twice is two entries, each its own', m.items.map(x => x.transposeSteps), [1, 5]);
    check('the name: this device\'s when it renamed the book, else as stored; renamed both ways, the stored one (gotcha 196)',
      [SB._mergeBook(book(['a'], [], 'New name'), book(['a'], [], 'Old'), book(['a'], [], 'Old')).name,
       SB._mergeBook(book(['a'], [], 'Old'), book(['a'], [], 'Stored'), book(['a'], [], 'Old')).name,
       SB._mergeBook(book(['a'], [], 'New name'), book(['a'], [], 'Stored'), book(['a'], [], 'Old')).name], ['New name', 'Stored', 'Stored']);
    SB.noteBase('sb1', clone(B0));
    SB.takeFields('sb1', 'b#1', { customLyrics: 'Taken', transposeSteps: 4 });
    check('what this device takes from another goes into its copy', [SB._base.sb1.items[1].customLyrics, SB._base.sb1.items[1].hasCustomLyrics, SB._base.sb1.items[1].transposeSteps], ['Taken', true, 4]);

    // Two devices, the real save, one stand-in table.
    const tbl = { row: { id: 'sb1', name: 'LHC Caroling 2026', song_ids: ['a', 'b'], items: clone(B0.items), created_date: 'd0', created_by: 'Aaron' }, failRead: false, writes: 0 };
    const client = { from() { return {
      select() { return { eq() { return { maybeSingle() { return Promise.resolve(tbl.failRead ? { error: { message: 'offline' } } : { data: clone(tbl.row), error: null }); } }; } }; },
      upsert(rows) { tbl.writes++; Object.assign(tbl.row, clone(rows[0])); return Promise.resolve({ error: null }); }
    }; } };
    const PA = makeBooks(client), PB = makeBooks(client);
    PA.noteBase('sb1', clone(B0)); PB.noteBase('sb1', clone(B0));
    const A1 = clone(B0); A1.items[0].customLyrics = 'A two verses';
    await PA.save(Object.assign({ id: 'sb1' }, A1), { base: PA._base.sb1 });
    PA.noteBase('sb1', A1);
    const B1 = clone(B0); B1.items[1].transposeSteps = -2;           // the stale phone moves another song's key
    await PB.save(Object.assign({ id: 'sb1' }, B1), { base: PB._base.sb1 });
    check('a stale phone\'s save keeps the verse another took out', tbl.row.items[0].customLyrics, 'A two verses');
    check('...and saves its own change', tbl.row.items[1].transposeSteps, -2);
    check('...never a blank over who made the book, nor its date', [tbl.row.created_by, tbl.row.created_date], ['Aaron', 'd0']);
    tbl.failRead = true; const w0 = tbl.writes;
    let refused = false;
    try { await PB.save(Object.assign({ id: 'sb1' }, B1), { base: PB._base.sb1 }); } catch (e) { refused = /Could not read/.test(e.message); }
    check('a read that fails writes nothing, and says so', [refused, tbl.writes], [true, w0]);
  }
  // What a stored row says of a copy's own words.
  const rw = fn('_sbRowWords');
  check('the reader of a row\'s words is there', !!rw);
  if (rw) {
    const W = sa => new Function('_sbStandaloneId', rw + '\nreturn _sbRowWords;')(sa);
    check('a service\'s row: its words, or none', [W(null)({ customLyrics: 'X' }), W(null)({})], ['X', '']);
    check('a standalone songbook\'s row: nothing said unless the quick save marked them',
      [W('sb1')({ customLyrics: '' }), W('sb1')({}), W('sb1')({ customLyrics: 'X', sbWords: true }), W('sb1')({ customLyrics: '', sbWords: true })],
      [undefined, undefined, 'X', '']);
  }
  // The quick save writes them, marked, for a standalone songbook only.
  for (const oid of ['standalone_sb1', 'o25']) {
    const qdb = makeDb({ id: oid, title: 'x', template: {}, last_edited: 't0' }, [Object.assign(row('q1', 'song', 0, 'Q'), { order_id: oid })]);
    const Q = makeDevice(qdb);
    await Q.SBQ.syncItems(oid, [{ id: 'q1', customLyrics: 'Two verses', annotations: [], __fields: ['customLyrics', 'annotations'] }]);
    const c = qdb.items.q1.customizations;
    check(oid === 'o25' ? '...a service\'s quick save leaves its words to the full save'
                        : 'a standalone songbook\'s quick save writes the words, marked as the book\'s',
      [c.customLyrics, c.sbWords], oid === 'o25' ? [undefined, undefined] : ['Two verses', true]);
  }
  const dbs = fn('_sbLiveDbSnaps') || '';
  check('...and names them only for a standalone songbook',
    /var dbf = \(\(typeof _sbStandaloneId !== 'undefined'\) && _sbStandaloneId\) \? _SB_LIVE_DB\.concat\(\['customLyrics'\]\) : _SB_LIVE_DB;/.test(dbs));
  check('a field a read says nothing of is no news', /if \(f === 'id' \|\| _SB_LIVE_FIELDS\.indexOf\(f\) === -1 \|\| inc\[f\] === undefined\) return;/.test(fn('_sbLiveIn') || ''));
  const sbOpen = fn('openSongbookStandalone') || '';
  check('opening a standalone songbook takes the marked words with the drawn words',
    /if \(c\.sbWords && typeof c\.customLyrics === 'string'\) \{\n\s*song\.customLyrics = c\.customLyrics;/.test(sbOpen));
  check('...and notes the book as it opened as this device\'s copy',
    /if \(!_sbListFromDevice && currentOrderData && currentOrderData\.id === 'standalone_' \+ sbId\) \{\n\s*SBQ_SONGBOOKS\.noteBase\(sbId, \{/.test(sbOpen) && /items: _sbStandaloneItems\(\) \}\);/.test(sbOpen));
  const fsave = fn('saveCurrentOrder') || '';
  check('the open songbook\'s save is merged against that copy, and the copy moves on',
    /\}\), \{ base: SBQ_SONGBOOKS\._base\[_sbId\](?:, libWords: [^\n]*)? \}\)\.then\(function\(\) \{\n(?:\s*var _listMoved = [^\n]*\n)?\s*SBQ_SONGBOOKS\.noteBase\(_sbId, _sbMine\);/.test(fsave) && /var items = _sbStandaloneItems\(\);/.test(fsave));
  check('what the Songbook takes goes into a standalone book\'s copy too',
    /SBQ_SONGBOOKS\.takeFields\(_sbStandaloneId, _sbBookKey\(song\), vals\);/.test(fn('sbApplyBroadcast') || ''));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + (e && e.stack || e)); process.exit(EXPECT_BROKEN ? 0 : 1); });
