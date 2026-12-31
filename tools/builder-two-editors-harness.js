'use strict';
// Harness: two people in one order do not undo each other (gotcha 186).
//
// WHY THIS EXISTS
// The operator (2026-12-16): a user "keeps editing items in the songbook,
// liturgy builder but it doesn't seem to stick. It reverts back to original."
// The change log of the 20 Dec order showed two people in the Liturgy Builder
// at once, saving in turn every 20-40 seconds: one added Holy Communion and
// Post-Communion, the other's next save took them out, four times over; a
// song's title went "GonTell" / "Go Tell" / "GonTell". The Builder does not
// take another device's change while it is open, the order's sections were
// written as ONE template key (the last writer's whole list), and a changed
// row was written whole, its stale columns with it.
//
// Here two devices run the page's own SBQ.saveOrder -- the template merge,
// the row merge, the prune -- against one stand-in database, replaying that
// morning; then the merges' rules one by one; then the builder's catch-up.
//
// USAGE
//   node tools/builder-two-editors-harness.js [path/to/Index.html] [--expect-broken]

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
// A property on one line ([...]) or over several ({...}).
function prop(name) {
  const i = LINES.findIndex(l => new RegExp('^\\s*' + name + ':').test(l));
  if (i < 0) return null;
  if (/\]\s*,\s*$/.test(LINES[i])) return LINES[i].replace(/,\s*$/, '');
  const b = block(new RegExp('^\\s*' + name + ':'));
  return b ? b.replace(/,\s*$/, '') : null;
}

if (EXPECT_BROKEN) {
  if (!method('_rowMerge')) { console.log('--expect-broken: rows and sections are written whole, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but two editors are merged.'); process.exit(1);
}
const METHODS = ['_stableKeys', '_rowFingerprint', '_noteStored', '_rowCopy', '_rowMerge', '_readRows',
  '_tplPlain', '_tplNote', '_tplJson', '_tplMerge', '_tplMergeValue', '_tplListMerge', '_tplSetMerge',
  '_tplMapMerge', '_tplWithStored', '_noteKnownItems', '_mayClearKind', 'saveOrder', '_baseWithOwn', 'syncItems'];
const PROPS = ['_ROW_COLS', '_ROW_MAPS', '_TPL_MERGE'];
const missing = METHODS.filter(m => !method(m)).concat(PROPS.filter(p => !prop(p)));
if (missing.length) { console.log('FAIL  missing: ' + missing.join(', ')); process.exit(1); }
const PRUNED = fn('_prunedSlides');

const clone = x => JSON.parse(JSON.stringify(x));
const J = x => JSON.stringify(x);

// ------------------------------------------------------------ one database
function makeDb(order, items) {
  const db = { order: clone(order), items: {}, log: [] };
  items.forEach(r => { db.items[r.id] = clone(r); });
  const rowsOf = oid => Object.keys(db.items).map(k => db.items[k]).filter(r => r.order_id === oid);
  function itemsQuery(filters, head) {
    const run = () => {
      let rows = filters.order_id ? rowsOf(filters.order_id) : Object.keys(db.items).map(k => db.items[k]);
      if (filters.ids) rows = rows.filter(r => filters.ids.indexOf(r.id) !== -1);
      return head ? { count: rows.length, error: null } : { data: clone(rows), error: null };
    };
    const q = {
      eq(col, v) { if (col === 'order_id') filters.order_id = v; return q; },
      in(col, ids) { filters.ids = ids; return q; },
      then(f, r) { return Promise.resolve(run()).then(f, r); }
    };
    return q;
  }
  db.client = {
    from(table) {
      if (table === 'orders') {
        return {
          select() { return { eq() { return { maybeSingle() { return Promise.resolve({ data: { template: clone(db.order.template) }, error: null }); } }; } }; },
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
        upsert(rows) { db.log.push('upsert ' + rows.map(r => r.id).join(',')); rows.forEach(r => { db.items[r.id] = Object.assign(db.items[r.id] || {}, clone(r)); }); return Promise.resolve({ error: null }); },  // only the columns sent, as PostgREST's upsert
        delete() {
          const f = {};
          const q = { eq(c, v) { f.order_id = v; return q; }, in(c, ids) { f.ids = ids; return q; },
            then(ok, bad) { db.log.push('delete ' + f.ids.join(',')); f.ids.forEach(id => { delete db.items[id]; }); return Promise.resolve({ error: null }).then(ok, bad); } };
          return q;
        }
      };
    }
  };
  return db;
}

// ------------------------------------------------------------ one device
// Since gotcha 194 a read is noted apart from a copy taken. Optional, so the
// harness still runs on source from before.
const READ_METHODS = ['_setBase', '_noteRead', '_J', '_H', '_rowPaths', '_pathGet', '_pathSet', '_adoptRows', '_takePaths', '_agree'].map(method).filter(Boolean);
// The prune's one question since gotcha 245: the kind rule plus the escape
// from it. Optional, so the harness still runs on source from before.
const PRUNE_ROW = ['_mayPruneRow'].map(method).filter(Boolean);
// The clash rule (gotcha 196). Optional, so the harness still runs on source from before.
const CLASH = ['_CLASH_LOCAL', '_CLASH_STORED', '_CLASH_SETS', '_CLASH_MAPS', '_CLASH_TPL_TOLD'].map(prop)
  .concat(['_clashJ', '_clashKeep', '_lcsMap', '_merge3', '_merge3Text', '_mergeSlides', '_mergeVals', '_wordsMerge'].map(method)).filter(Boolean);
const SRC = PROPS.map(prop).concat(METHODS.map(method)).concat(READ_METHODS).concat(PRUNE_ROW).concat(CLASH).join(',\n');
function makeDevice(db) {
  const SBQ = new Function('db', 'window', 'console',
    (PRUNED || 'function _prunedSlides(s) { return s || []; }') + '\n' +
    'var SBQ = {' + SRC + ',\n' +
    '_lastWritten: {}, _knownItems: {}, _baseRows: {}, _seenVals: {}, _tplBase: {}, _ownEdits: {},\n' +
    '_noteOwnEdit: function() {}, invalidateUsageIndex: function() {}, _sb: function() { return db.client; } };\nreturn SBQ;')(db, {}, { warn() {}, log() {}, error() {} });
  const dev = { SBQ, local: null };
  // Open the order as the editor does: its rows and template read, and noted.
  dev.load = function() {
    const rows = Object.keys(db.items).map(k => db.items[k]).filter(r => r.order_id === db.order.id);
    SBQ._noteStored(db.order.id, rows);
    SBQ._noteKnownItems(db.order.id, rows.map(r => r.id));
    SBQ._tplNote(db.order.id, db.order.template);
    dev.local = { template: clone(db.order.template), items: rows.map(r => ({
      id: r.id, itemType: r.item_type, sectionId: r.section_id, sortOrder: r.sort_order, sourceId: r.source_id,
      title: r.title, content: clone(r.content), customizations: clone(r.customizations), slides: clone(r.slides),
      backgrounds: clone(r.backgrounds) })) };
  };
  dev.item = id => dev.local.items.find(i => i.id === id);
  dev.save = function(extra) {
    return SBQ.saveOrder(Object.assign({ id: db.order.id, title: db.order.title, type: 'traditional', serviceDate: 'Dec 20',
      template: clone(dev.local.template), items: clone(dev.local.items) }, extra || {})).then(r => {
      // As saveCurrentOrder does: the template keys the merge took are taken in.
      (r.tplTaken || []).forEach(k => { dev.local.template[k] = clone(r.template[k]); });
      return r;
    });
  };
  return dev;
}

const sec = (id, title, extra) => Object.assign({ id, title, serviceSectionId: '' }, extra || {});
const row = (id, type, secId, sort, title, extra) => Object.assign({ id, order_id: 'o20', item_type: type, section_id: secId,
  sort_order: sort, source_id: 'src_' + id, title, content: {}, customizations: {}, slides: [{ content: title }], backgrounds: {} }, extra || {});

(async function main() {
  // ------------------------------------------------------------------
  console.log('\n1. The 20 Dec morning, replayed: two people in the Builder at once');
  const db = makeDb({ id: 'o20', title: 'Service - 20 Dec 2026', template: {
    sectionLayout: [sec('g', 'Gathering'), sec('c', 'Confession'), sec('w', 'Word'), sec('s', 'Sending')],
    clearedSections: [], serviceNotes: 'Advent 4' } },
  [row('L1', 'liturgy', 'g', 0, 'Invocation'), row('L2', 'liturgy', 'c', 1, 'Confession'),
   row('S1', 'song', 'w', 0, 'GonTell it on a Mountain', { customizations: { transposeSteps: 0, serviceSections: ['w'] } })]);
  const A = makeDevice(db), M = makeDevice(db);
  A.load(); M.load();

  // A adds Holy Communion and Post-Communion after the Word, with a part each.
  A.local.template.sectionLayout.splice(3, 0, sec('hc', 'Holy Communion'), sec('pc', 'Post-Communion'));
  A.local.items.push({ id: 'HC1', itemType: 'liturgy', sectionId: 'hc', sortOrder: 2, sourceId: 'src_HC1', title: 'Pre-Communion', content: {}, customizations: {}, slides: [{ content: 'x' }], backgrounds: {} });
  A.local.items.push({ id: 'PC1', itemType: 'liturgy', sectionId: 'pc', sortOrder: 3, sourceId: 'src_PC1', title: 'Post-Communion', content: {}, customizations: {}, slides: [{ content: 'y' }], backgrounds: {} });
  await A.save();
  check('A\'s new sections are stored', db.order.template.sectionLayout.map(s => s.id), ['g', 'c', 'w', 'hc', 'pc', 's']);

  // M has not seen them: adds a note to Gathering and a Dismissal to Sending.
  M.local.template.sectionLayout[0].notes = 'Light the third candle';
  M.local.items.push({ id: 'D1', itemType: 'liturgy', sectionId: 's', sortOrder: 4, sourceId: 'src_D1', title: 'Dismissal - Go in Peace', content: {}, customizations: {}, slides: [{ content: 'z' }], backgrounds: {} });
  let r = await M.save();
  check('M\'s save keeps A\'s sections -- it used to take them out', db.order.template.sectionLayout.map(s => s.id), ['g', 'c', 'w', 'hc', 'pc', 's']);
  check('...with M\'s note on Gathering', db.order.template.sectionLayout[0].notes, 'Light the third candle');
  check('...and A\'s parts are still stored, beside M\'s new one', ['HC1', 'PC1', 'D1'].map(k => !!db.items[k]), [true, true, true]);
  check('...and M\'s screen is given the merged sections', (r.tplTaken || []).indexOf('sectionLayout') !== -1 && M.local.template.sectionLayout.length === 6, true);

  // A puts the song's title right; M, not having seen it, moves the song and
  // changes its key.
  A.item('S1').title = 'Go Tell it on a Mountain';
  await A.save();
  M.item('S1').sortOrder = 5;
  M.item('S1').customizations.transposeSteps = 2;
  r = await M.save();
  check('M\'s save keeps A\'s corrected title -- it used to write "GonTell" back', db.items.S1.title, 'Go Tell it on a Mountain');
  check('...and stores M\'s move and key', [db.items.S1.sort_order, db.items.S1.customizations.transposeSteps], [5, 2]);
  check('...and says one row was merged', r.itemsMerged, 1);
  A.item('S1').customizations.customLyrics = 'G\nGo tell it';
  await A.save();
  check('A\'s words go in without undoing M\'s key', [db.items.S1.customizations.customLyrics, db.items.S1.customizations.transposeSteps], ['G\nGo tell it', 2]);
  check('...nor M\'s move', db.items.S1.sort_order, 5);
  r = await M.save();
  check('a save with nothing changed here writes nothing', r.itemsWritten, 0);

  // ------------------------------------------------------------------
  console.log('\n2. Taking out still takes out');
  A.local.items = A.local.items.filter(i => i.id !== 'L2');
  await A.save();
  check('a part A removed is gone', !!db.items.L2, false);
  await M.save();
  check('...and M, who still has it, does not bring it back', !!db.items.L2, false);
  A.local.template.sectionLayout = A.local.template.sectionLayout.filter(s => s.id !== 'c');
  await A.save();
  M.local.template.sectionLayout.push(sec('x', 'Announcements'));
  await M.save();
  check('a section A took out stays out when M adds another', db.order.template.sectionLayout.map(s => s.id), ['g', 'w', 'hc', 'pc', 's', 'x']);

  // ------------------------------------------------------------------
  console.log('\n3. The sections, one by one');
  const S = A.SBQ;
  const L0 = [sec('a', 'A'), sec('b', 'B'), sec('c', 'C'), sec('d', 'D')];
  let out = S._tplListMerge(
    [sec('a', 'A'), sec('b', 'B'), sec('c', 'C'), sec('n1', 'Mine'), sec('d', 'D')],
    [sec('a', 'A'), sec('b', 'B'), sec('n2', 'Theirs'), sec('c', 'C'), sec('d', 'D')], L0);
  check('a section added on each side: both, each after the one it follows', out.map(s => s.id), ['a', 'b', 'n2', 'c', 'n1', 'd']);
  out = S._tplListMerge([sec('a', 'A'), sec('c', 'C'), sec('d', 'D')], [sec('a', 'A'), sec('b', 'B'), sec('c', 'C'), sec('d', 'D', { notes: 'n' })], L0);
  check('taken out here, changed elsewhere in another: one gone, the other\'s change kept', [out.map(s => s.id), out[2].notes], [['a', 'c', 'd'], 'n']);
  out = S._tplListMerge([sec('a', 'A'), sec('c', 'C'), sec('d', 'D')], [sec('a', 'A'), sec('b', 'Renamed'), sec('c', 'C'), sec('d', 'D')], L0);
  check('taken out here but renamed elsewhere since: a change beats a removal', out.map(s => s.title), ['A', 'Renamed', 'C', 'D']);
  out = S._tplListMerge([sec('a', 'A'), sec('b', 'B', { notes: 'mine' }), sec('c', 'C'), sec('d', 'D')], [sec('a', 'A'), sec('b', 'Theirs'), sec('c', 'C'), sec('d', 'D')], L0);
  check('one section, two different fields changed: both', [out[1].title, out[1].notes], ['Theirs', 'mine']);
  let cl = [];
  out = S._tplListMerge([sec('a', 'A'), sec('b', 'Mine'), sec('c', 'C'), sec('d', 'D')], [sec('a', 'A'), sec('b', 'Theirs'), sec('c', 'C'), sec('d', 'D')], L0, cl, 'sectionLayout');
  check('one field changed on both sides: the stored one, and a clash to tell (gotcha 196)', [out[1].title, cl.map(c => [c.field, c.keep, c.mine])], ['Theirs', [['title', 'log', 'Mine']]]);
  out = S._tplListMerge([sec('b', 'B'), sec('a', 'A'), sec('c', 'C'), sec('d', 'D')], [sec('a', 'A'), sec('b', 'B'), sec('c', 'C'), sec('d', 'D'), sec('e', 'E')], L0);
  check('moved here, one added elsewhere: this device\'s order, the new one after its neighbour', out.map(s => s.id), ['b', 'a', 'c', 'd', 'e']);
  out = S._tplListMerge([sec('a', 'A'), sec('b', 'B'), sec('c', 'C'), sec('d', 'D'), sec('z', 'Z')], [sec('d', 'D'), sec('a', 'A'), sec('b', 'B'), sec('c', 'C')], L0);
  check('moved elsewhere, one added here: the stored order, the new one after the section it was added after, wherever that went',
    out.map(s => s.id), ['d', 'z', 'a', 'b', 'c']);
  check('entries without ids are not merged', S._tplListMerge([{ title: 'x' }], [], []), null);
  check('a list of things without ids is merged as a set: taken out on a side goes, added on either side stays',
    S._tplSetMerge([{ s: 1 }, { s: 3 }], [{ s: 1 }, { s: 2 }, { s: 4 }], [{ s: 1 }, { s: 2 }]), [{ s: 1 }, { s: 3 }, { s: 4 }]);
  check('an object by name: each side\'s own change kept; one changed here and taken out there first goes (gotcha 196)',
    S._tplMapMerge({ a: 1, b: 2, c: 9 }, { a: 1, b: 5, d: 7 }, { a: 1, b: 2, c: 3 }), { a: 1, b: 5, d: 7 });
  check('...a name changed here only is this device\'s',
    S._tplMapMerge({ a: 1, b: 2, c: 9 }, { a: 1, b: 2, c: 3 }, { a: 1, b: 2, c: 3 }), { a: 1, b: 2, c: 9 });
  let m = S._tplMerge({ serviceLiturgy: { id: 'mine' } }, { serviceLiturgy: { id: 'theirs' } }, { serviceLiturgy: { id: 'old' } });
  check('a key not named for merging: this device\'s, as before', m.template.serviceLiturgy, { id: 'mine' });
  m = S._tplMerge({ sectionLayout: [sec('a', 'A'), sec('m', 'M')] }, { sectionLayout: [sec('a', 'A'), sec('t', 'T')] }, { sectionLayout: [sec('a', 'A')] });
  check('both changed the sections: merged (two added after one section: this device\'s first), and taken so the screen redraws',
    [m.template.sectionLayout.map(s => s.id), m.taken], [['a', 'm', 't'], ['sectionLayout']]);

  // ------------------------------------------------------------------
  console.log('\n4. A row, column by column');
  const base = { id: 'r', title: 'Old', sort_order: 1, slides: [{ content: 'a' }], content: { k: 1 }, customizations: { x: 1, y: 1 }, backgrounds: {} };
  let rm = S._rowMerge(
    { id: 'r', title: 'Old', sort_order: 4, slides: [{ content: 'a' }], content: { k: 1 }, customizations: { x: 2, y: 1 }, backgrounds: {} },
    { id: 'r', title: 'New', sort_order: 1, slides: [{ content: 'b' }], content: { k: 1, extra: 'theirs' }, customizations: { x: 1, y: 3 }, backgrounds: { 0: 'bg' } }, base);
  check('a column not changed here takes what is stored', [rm.row.title, rm.row.slides], ['New', [{ content: 'b' }]]);
  check('...one changed here is this device\'s', rm.row.sort_order, 4);
  check('...and the keys inside, one by one', [rm.row.customizations, rm.row.content, rm.row.backgrounds], [{ x: 2, y: 3 }, { k: 1, extra: 'theirs' }, { 0: 'bg' }]);
  rm = S._rowMerge({ id: 'r', customizations: { x: 1 } }, { id: 'r', customizations: { x: 1, y: 1 } }, base);
  check('a key taken out here stays out', 'y' in rm.row.customizations, false);
  rm = S._rowMerge({ id: 'r', title: 'L' }, { id: 'r', title: 'S' }, null);
  check('no base to compare with: written as this device has it', rm.row.title, 'L');

  // ------------------------------------------------------------------
  console.log('\n5. A merge is never made against nothing');
  const db2 = makeDb({ id: 'o20', title: 'T', template: { sectionLayout: [sec('g', 'G')] } }, [row('P', 'liturgy', 'g', 0, 'Prayer')]);
  const B = makeDevice(db2); B.load();
  B.item('P').title = 'Prayer of the Day';
  const realFrom = db2.client.from;
  db2.client.from = t => { const q = realFrom(t); if (t === 'order_items') { const s0 = q.select; q.select = (c, o) => /content/.test(c || '') ? { eq: () => ({ in: () => Promise.resolve({ error: { message: 'offline' } }) }) } : s0(c, o); } return q; };
  let threw = null;
  try { await B.save(); } catch (e) { threw = e.message; }
  check('the rows could not be read again: the save fails, nothing is written', [/Could not read the stored rows/.test(threw || ''), db2.items.P.title], [true, 'Prayer']);

  // ------------------------------------------------------------------
  console.log('\n6. The Builder takes the other person\'s change in when quiet');
  const quietSrc = ['_lbdQuietForSync', '_orderSyncTplOf', '_orderSyncBuilderCatchUp'].map(fn);
  if (quietSrc.some(x => !x)) check('the builder\'s catch-up is there', false);
  else {
    const mk = (o) => {
      const env = Object.assign({
        _lbdIsActive: () => true, _woLcdInPage: () => false, _lbdModalOpen: () => false,
        _lbdPD: null, _lbdED: null, _lbdOvP: null, _lbdOvD: null,
        document: { activeElement: { tagName: 'BODY' } },
        _autoSaveTimer: null, _soUnsaved: false, _soState: 'saved',
        _orderSyncLastInput: 0, _orderSyncQuietAt: 0, _orderSyncQuietNext: false,
        SBQ: { _tplBase: { o1: { sectionLayout: [{ id: 'a' }] } }, _tplJson: S._tplJson },
        Date: { now: () => 100000 }, reloads: []
      }, o || {});
      const names = Object.keys(env).filter(k => k !== 'reloads');
      const f = new Function(...names, 'reloads',
        'function _orderSyncReload() { reloads.push(_orderSyncQuietNext); _orderSyncQuietNext = false; }\n' + quietSrc.join('\n') +
        '\nreturn { up: _orderSyncBuilderCatchUp, quiet: _lbdQuietForSync };');
      const api = f(...names.map(k => env[k]), env.reloads);
      api.reloads = env.reloads;
      return api;
    };
    let w = mk();
    check('another device changed the sections: read again, said quietly', [w.up('o1', { sectionLayout: [{ id: 'a' }, { id: 'b' }] }, false), w.reloads], [true, [true]]);
    w = mk();
    check('nothing changed but somebody typing elsewhere: not read again', [w.up('o1', { sectionLayout: [{ id: 'a' }], lbdTyping: { at: 1 } }, false), w.reloads.length], [false, 0]);
    check('a part changed: read again', mk().up('o1', { sectionLayout: [{ id: 'a' }] }, true), true);
    const blocked = {
      'a field being typed in': { document: { activeElement: { tagName: 'DIV', isContentEditable: true } } },
      'a window or menu open': { _lbdModalOpen: () => true },
      'a section being dragged': { _lbdPD: { on: true } },
      'a change waiting to save': { _autoSaveTimer: 7 },
      'a save that failed': { _soUnsaved: true },
      'a hand on the screen 2 seconds ago': { _orderSyncLastInput: 98000 },
      'read again 5 seconds ago': { _orderSyncQuietAt: 95000 },
      'LCD Projection in the page': { _woLcdInPage: () => true }
    };
    Object.keys(blocked).forEach(k => {
      const v = mk(blocked[k]);
      check('...not while ' + k, [v.up('o1', { sectionLayout: [] }, true), v.reloads.length], [false, 0]);
    });
  }

  // ------------------------------------------------------------------
  console.log('\n7. Every way in goes through it');
  const tick = fn('_orderSyncTick') || '';
  // NOT res.template: SBQ.loadOrder answers { order, items, ... }, so that is
// always undefined and tplMoved came out true on every tick -- an idle
// builder read the whole order again every ten seconds. Measured on the
// live 29 Nov order: "" against an 87KB base. The tick's own `tpl`.
check('the sync reads again for a change to the sections alone', /_orderSyncClearBanner\(\);\n(?:\s*\/\/[^\n]*\n)*\s*_orderSyncBuilderCatchUp\(oid, tpl, false\);\n\s*return;/.test(tick) &&
  /var tpl = \(res\.order && res\.order\.template\) \|\| null;/.test(tick));
  check('...and for a change to a part before announcing it', /if \(_orderSyncBuilderCatchUp\(oid, tpl, true\)\) return;\n\s*_orderSyncShowBanner\(/.test(tick));
  check('the reload says it was another device\'s change, once it has landed',
    /if \(quiet\) _orderSyncQuietLoad = true;\n\s*else showToast\('Reloading order/.test(fn('_orderSyncReload') || '') &&
    /var _quietLoad = _orderSyncQuietLoad; _orderSyncQuietLoad = false;/.test(fn('loadOrder') || '') &&
    /if \(_quietLoad\) showToast\('Updated with changes from another device', 'info'\);\n\s*else showToast\('Order loaded!', 'success'\);/.test(fn('loadOrder') || ''));
  check('another device\'s sections taken in end the Undo history', /keys\.indexOf\('sectionLayout'\) !== -1[^\n]*\n\s*_lbdUndoStack = \[\]; _lbdRedoStack = \[\];/.test(fn('_woTplAdopt') || ''));
  const save = method('saveOrder') || '';
  check('the save merges a changed row with what is stored now', /var m = SBQ\._rowMerge\(row, storedNow\[row\.id\], _bases\[row\.id\]\);/.test(save));
  check('...and notes this device\'s own copy as the base', /SBQ\._noteStored\(id, batch\.map\(function\(r\) \{ return _localOf\[r\.id\] \|\| r; \}\)\);/.test(save));

  // ------------------------------------------------------------------
  console.log('\n8. A Songbook phone\'s quick save, then its full save (with gotcha 185)');
  {
    const db3 = makeDb({ id: 'o20', title: 'T', template: { sectionLayout: [sec('w', 'Word')] } },
      [row('S1', 'song', 'w', 0, 'GonTell it on a Mountain', { customizations: { transposeSteps: 0, serviceSections: ['w'] } })]);
    const P = makeDevice(db3), B2 = makeDevice(db3);
    P.load(); B2.load();
    B2.item('S1').title = 'Go Tell it on a Mountain';
    await B2.save();
    // The phone moves the key: the quick save sends that field alone.
    P.item('S1').customizations.transposeSteps = 2;
    const q = await P.SBQ.syncItems('o20', [{ id: 'S1', transposeSteps: 2, __fields: ['transposeSteps'] }]);
    check('the quick save writes the key, and keeps the new title', [q && q.written, db3.items.S1.customizations.transposeSteps, db3.items.S1.title],
      [1, 2, 'Go Tell it on a Mountain']);
    check('...and notes the row as this phone has it, not as stored', P.SBQ._baseRows.o20.S1.title, 'GonTell it on a Mountain');
    // The other device then moves the key again; the phone closes the book: a
    // full save, its copy still the old title and its own key.
    // ...had not seen the phone's key (gotcha 196): its 5 is set aside, the 2 stays.
    B2.item('S1').customizations.transposeSteps = 5;
    const r5 = await B2.save();
    check('the other device, which had not seen the phone\'s key, keeps it and sets its own aside (gotcha 196)',
      [db3.items.S1.customizations.transposeSteps, ((r5 && r5.clashes) || []).filter(c => c.keep !== 'merged').map(c => [c.path, c.keep, c.mine])],
      [2, [['customizations.transposeSteps', 'version', 5]]]);
    await P.save();
    check('the phone\'s full save does not write the old title back', db3.items.S1.title, 'Go Tell it on a Mountain');
    check('...nor any key over the one stored', db3.items.S1.customizations.transposeSteps, 2);
    check('a row this phone never read: the record is the row as written',
      P.SBQ._baseWithOwn({ id: 'x', title: 'a', customizations: { k: 1 } }, { cust: { t: 2 }, slides: [] }), { id: 'x', title: 'a', customizations: { k: 1, t: 2 }, slides: [] });
  }

  // ------------------------------------------------------------------
  console.log('\n9. Two devices filling in the same reading write one (gotcha 188)');
  {
    const SRC9 = ['_lbdPfx', '_lbdUid', '_lbdReadingId', '_lbdReadingItem'].map(fn);
    if (SRC9.some(x => !x)) check('the reading helpers are there', false);
    else {
      const db4 = makeDb({ id: 'o29', title: 'T', template: { sectionLayout: [sec('rd', 'Readings')] } }, [row('L1', 'liturgy', 'rd', 0, 'Invocation', { order_id: 'o29' })]);
      db4.order.id = 'o29';
      const readingsOf = dev => new Function('currentOrderData', 'SBQ',
        'function _woScriptureSlides(sub, title, text) { return [{ text: title + ": " + text }]; }\n' + SRC9.join('\n') +
        '\nreturn { item: _lbdReadingItem, id: _lbdReadingId };')(dev.order, dev.SBQ);
      const mk = () => { const d = makeDevice(db4); d.load(); d.order = { id: 'o29', allItems: d.local.items }; d.rd = readingsOf(d); return d; };
      const toLocal = it => ({ id: it.id, itemType: it.itemType, sectionId: it.sectionId, sortOrder: 9, sourceId: '', title: it.title, content: it.content, customizations: {}, slides: it.slides, backgrounds: {} });
      const X = mk(), Y = mk();
      // Both open the order at once; each fills in the Gospel.
      X.local.items.push(toLocal(X.rd.item('rd', { title: 'John 1:1-14', subLabel: 'Gospel', text: 'In the beginning', role: 'gospel' })));
      Y.local.items.push(toLocal(Y.rd.item('rd', { title: 'John 1:1-14', subLabel: 'Gospel', text: 'In the beginning', role: 'gospel' })));
      await X.save(); await Y.save();
      const gospels = () => Object.keys(db4.items).filter(k => db4.items[k].item_type === 'scripture');
      check('both saved: one Gospel in the order, not two', gospels().length, 1);
      check('...named for the order, the section and the role', gospels()[0], 'o29__scripture_rd_gospel');
      check('a reading the user adds by choosing a passage keeps a name of its own', /^o29__scripture_rd_[a-z0-9]{6,}$/.test(X.rd.item('rd', { title: 'Isaiah 9', text: 'x' }).id) && X.rd.item('rd', { title: 'Isaiah 9', text: 'x' }).id !== 'o29__scripture_rd_undefined');
      check('the name already in the order (a reading moved here keeps its id): a name of its own', X.rd.id('rd', 'gospel') !== 'o29__scripture_rd_gospel');
      // Y deletes it; X (which had seen it) later adds the Gospel again on purpose.
      // (Taking a part out says which kind went, as the remove button does, gotcha 122.)
      const drop = (d, id) => { const a = d.local.items, k = a.findIndex(i => i.id === id); if (k >= 0) a.splice(k, 1); };
      drop(Y, 'o29__scripture_rd_gospel');
      await Y.save({ allowClearTypes: { scripture: true } });
      check('Y took it out', gospels().length, 0);
      drop(X, 'o29__scripture_rd_gospel');
      X.local.items.push(toLocal(X.rd.item('rd', { title: 'John 1:1-14', subLabel: 'Gospel', text: 'In the beginning', role: 'gospel' })));
      await X.save();
      check('added again on purpose on a device that had seen it: saved, not taken for an echo', gospels(), ['o29__scripture_rd_gospel']);
      // Y, which still holds its old copy without the Gospel, saves: nothing taken out it did not see.
      await Y.save();
      check('...and kept when the other device saves without it', gospels().length, 1);
    }
    const fill = fn('_lbdFillReadings') || '';
    check('the roster fill names each reading by its role', /_lbdReadingItem\(at, \{\n\s*title: g\.title, subLabel: label, text: g\.text, role: g\.role,/.test(fill));
    check('...and so does Add a reading in the Liturgy Book', /_lbdReadingItem\(at, \{ title: got\.title, subLabel: _lbdSlotForRole\(at, role\), text: got\.text, role: role,/.test(LF));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + (e && e.stack || e)); process.exit(1); });
