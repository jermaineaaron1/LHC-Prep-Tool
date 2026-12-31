'use strict';
// Harness: a slow device's change no longer goes over another's (gotcha 196).
//
// WHY THIS EXISTS
// 18 Dec 2026, the operator: what if somebody on a weak connection is in a
// songbook, the Liturgy Book, the Builder or LCD Projection, does not get the
// changes other people make, and presses back -- which saves? Since gotcha 194
// a device writes only what it changed. But what it HAD changed still won over
// another device's change to the same thing made while it was out of touch:
// the merge took this device's side of any value changed both ways, and a
// song's words were one value, so a chord fixed in the Bridge on a slow phone
// put back a verse another phone had taken out. And a key moved on a phone
// whose copy had no words of its own saved its words with the key.
//
// Now two changes are put together where their shape allows -- words a line
// at a time, lists entry by entry, slides slide by slide -- and the same thing
// changed both ways keeps the STORED one (it was saved first, by a device that
// had the latest). This device's is set aside where it can be had again (a
// song's words and key as a version, a part's words or a section's name in the
// change log), and the person is told. A key change saves only the key. A row
// or a section another device took out is not made again by a slow device.
//
// Here: the merges on their own; then two devices through the page's own
// SBQ.saveOrder and syncItems against one stand-in database; a standalone
// songbook's merge; the set-aside step in WO against stand-ins; the wiring.
//
// USAGE
//   node tools/slow-device-clash-harness.js [path/to/Index.html] [--expect-broken]
//   --expect-broken: for source from before the fix. Passes when the replay
//   fails there -- a slow device's change written over another's.

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');
const ROUTE = fs.readFileSync(path.join(path.dirname(INDEX), 'app', 'api', 'app-version', 'route.ts'), 'utf8');

let pass = 0, fail = 0, replayFails = 0, inReplay = false;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; if (inReplay) replayFails++; }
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
const READS = ['_setBase', '_noteRead', '_J', '_H', '_rowPaths', '_pathGet', '_pathSet', '_adoptRows', '_takePaths', '_agree'];
const CLASH_PROPS = ['_CLASH_LOCAL', '_CLASH_STORED', '_CLASH_SETS', '_CLASH_MAPS', '_CLASH_TPL_TOLD'];
const CLASH_METHODS = ['_clashJ', '_clashKeep', '_lcsMap', '_merge3', '_merge3Text', '_mergeSlides', '_mergeVals', '_wordsMerge'];
const PROPS = ['_ROW_COLS', '_ROW_MAPS', '_TPL_MERGE'];
const missing = METHODS.filter(m => !method(m)).concat(PROPS.filter(p => !prop(p)));
if (missing.length) { console.log('FAIL  missing: ' + missing.join(', ')); process.exit(1); }
const HAS_CLASH = CLASH_METHODS.every(m => method(m)) && CLASH_PROPS.every(p => prop(p));
if (!HAS_CLASH && !EXPECT_BROKEN) { console.log('FAIL  the clash rule is not there: ' + CLASH_METHODS.concat(CLASH_PROPS).filter(n => !method(n) && !prop(n)).join(', ')); process.exit(1); }
const PRUNED = fn('_prunedSlides');
// The prune's one question since gotcha 245: the kind rule plus the escape
// from it. Optional, so the harness still runs on source from before.
const PRUNE_ROW = ['_mayPruneRow'].map(method).filter(Boolean);
const SRC = PROPS.map(prop).concat(METHODS.map(method)).concat(READS.map(method).filter(Boolean))
  .concat(PRUNE_ROW)
  .concat(CLASH_PROPS.map(prop).filter(Boolean)).concat(CLASH_METHODS.map(method).filter(Boolean)).join(',\n');

const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const rich = w => '<p>' + String(w).split('\n').join('<br>') + '</p>';   // stands in for formatLyricsWithHighlights
const splitSlides = (w, old) => String(w).split('\n[').map((c, i) => ({ index: i, content: c, header: '', background: ((old || [])[i] || {}).background || '' }));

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
  SBQ._richOfWords = rich;
  SBQ._slidesOfWords = splitSlides;
  const oid = db.order.id;
  const dev = { SBQ, local: null, told: [] };
  SBQ._onClashes = (id, cl) => { dev.told.push(cl); };
  dev.open = async function() {
    const res = await SBQ.loadOrder(oid);
    if (SBQ._adoptRows) SBQ._adoptRows(oid, res._rows);
    SBQ._noteKnownItems(oid, res.items.map(i => i.id));
    SBQ._tplNote(oid, res.order.template);
    dev.local = { template: clone(res.order.template), items: clone(res.items) };
  };
  dev.read = () => SBQ.loadOrder(oid);
  dev.item = id => dev.local.items.find(i => i.id === id);
  dev.save = function() {
    return SBQ.saveOrder({ id: oid, title: db.order.title, type: 'traditional', serviceDate: 'Dec 25',
      template: clone(dev.local.template), items: clone(dev.local.items) });
  };
  // What it set aside, apart from what was put together.
  dev.realTold = () => [].concat.apply([], dev.told).filter(c => c.keep !== 'merged');
  return dev;
}

// A carol in the public domain's shape, its words invented.
const M = '[Verse 1]\nG     D\nOne\n[Verse 2]\nG     D\nTwo\n[Verse 3]\nG     D\nThree\n[Bridge]\nF   C     C\nAmen';
const NO_V3 = M.replace('[Verse 3]\nG     D\nThree\n', '');
const FIXED = M.replace('F   C     C', 'F   C     F');
const BOTH = NO_V3.replace('F   C     C', 'F   C     F');
const row = (id, type, sort, title, extra) => Object.assign({ id, order_id: 'o25', item_type: type, section_id: 'a',
  sort_order: sort, source_id: 'src_' + id, title, content: {}, customizations: {}, slides: [{ content: title }], backgrounds: {} }, extra || {});
function service() {
  return makeDb({ id: 'o25', title: 'Service - Dec 25', last_edited: 't0',
    template: { sectionLayout: [{ id: 'a', title: 'Gather' }, { id: 'b', title: 'Word', notes: 'Stand\nSit' }, { id: 'c', title: 'Send' }] } }, [
    row('oc', 'song', 0, 'O Come All Ye Faithful', { customizations: { customLyrics: '', customRichLyrics: '', masterLyrics: M, transposeSteps: 0, liturgistNotes: 'Slowly\nThen faster' } }),
    row('gr', 'song', 1, 'God Rest Ye Merry Gentleman', { customizations: { customLyrics: '', masterLyrics: 'G1\nG2', transposeSteps: 0 } }),
    row('l1', 'liturgy', 2, 'Welcome', { slides: [{ index: 0, content: 'S1' }, { index: 1, content: 'S2' }, { index: 2, content: 'S3' }] })
  ]);
}
async function pair() {
  const db = service(), A = makeDevice(db), B = makeDevice(db);
  await A.open(); await B.open();
  return { db, A, B };
}

(async function main() {
  if (HAS_CLASH) {
    const S = makeDevice(service()).SBQ;
    // ----------------------------------------------------------------
    console.log('1. Two changes put together, a line at a time');
    check('a verse taken out on one side, a chord changed on the other: both', S._merge3Text(M, NO_V3, FIXED), BOTH);
    check('...the other way round: the same', S._merge3Text(M, FIXED, NO_V3), BOTH);
    check('changed on one side only: that side', [S._merge3Text(M, M, FIXED), S._merge3Text(M, FIXED, M)], [FIXED, FIXED]);
    check('the same change on both sides: that change', S._merge3Text(M, FIXED, FIXED), FIXED);
    check('the same line changed two ways: no merge', S._merge3Text('a\nb\nc', 'a\nB1\nc', 'a\nB2\nc'), null);
    check('lines next to each other changed by each: no merge', S._merge3Text('a\nb\nc\nd', 'a\nB\nc\nd', 'a\nb\nC\nd'), null);
    check('lines apart changed by each: both', S._merge3Text('a\nb\nc\nd\ne', 'A\nb\nc\nd\ne', 'a\nb\nc\nd\nE'), 'A\nb\nc\nd\nE');
    check('a line added at each end: both', S._merge3Text('a\nb\nc', 'top\na\nb\nc', 'a\nb\nc\nend'), 'top\na\nb\nc\nend');
    const big = n => Array.from({ length: n }, (_, i) => 'x' + i + '-' + n).join('\n');
    check('too long to compare: no merge (never a guess)', S._merge3Text(big(1100), big(1101), big(1102)), null);
    const sl = t => t.map((c, i) => ({ index: i, content: c }));
    check('slides: one changed on each side, apart: both, numbered again',
      S._mergeSlides(sl(['1', '2', '3', '4']), sl(['1!', '2', '3', '4']), sl(['1', '2', '3', '4', '5'])), sl(['1!', '2', '3', '4', '5']));
    check('slides: the same slide changed two ways: no merge', S._mergeSlides(sl(['1', '2', '3']), sl(['1', 'X', '3']), sl(['1', 'Y', '3'])), null);

    // ----------------------------------------------------------------
    console.log('\n2. One value changed on both sides');
    const V = (p, l, s, b) => S._mergeVals(p, l, s, b);
    check('changed here only: this device\'s', V('customizations.transposeSteps', 2, 0, 0), { v: 2 });
    check('changed there only: as stored', V('customizations.transposeSteps', 0, 3, 0), { v: 3 });
    check('a number changed both ways: the stored one, a clash', V('customizations.transposeSteps', 2, 3, 0), { v: 3, clash: true });
    check('its place in the list: this device\'s, as before (every save numbers them)', V('sort_order', 4, 7, 1), { v: 4 });
    check('a section moved both ways: as stored, nothing said', V('section_id', 'x', 'y', 'z'), { v: 'y', quiet: true });
    check('notes changed in lines apart: both', V('customizations.liturgistNotes', 'Gently\nHold\nThen faster', 'Slowly\nHold\nThen faster!', 'Slowly\nHold\nThen faster'),
      { v: 'Gently\nHold\nThen faster!', merged: true });
    check('...in lines next to each other: the stored ones, a clash', V('customizations.liturgistNotes', 'Gently\nThen faster', 'Slowly\nThen faster!', 'Slowly\nThen faster').clash, true);
    check('a name changed two ways: the stored one, a clash', V('title', 'Mine', 'Theirs', 'Old'), { v: 'Theirs', clash: true });
    check('links added on each side: both', V('content.sbLinks', [{ u: 1 }, { u: 2 }], [{ u: 1 }, { u: 3 }], [{ u: 1 }]), { v: [{ u: 1 }, { u: 2 }, { u: 3 }], merged: true });
    check('a link taken out on one side, one added on the other', V('content.sbLinks', [{ u: 2 }], [{ u: 1 }, { u: 3 }], [{ u: 1 }, { u: 2 }]).v, [{ u: 3 }]);
    check('an object by name: each side\'s own name', V('customizations.lineFmt', { a: 1, b: 2 }, { a: 5, c: 3 }, { a: 1 }).v, { a: 5, b: 2, c: 3 });
    check('a backgrounds key changed both ways: as stored, nothing said', V('backgrounds.0', 'x.jpg', 'y.jpg', ''), { v: 'y.jpg', quiet: true });
    check('a section\'s parts in another order on both: as stored, nothing said', V('template.sectionLayout.parts', ['s:1', 'l:2'], ['l:2', 's:1', 'i:3'], ['s:1']).quiet, true);
    check('a section\'s name: the stored one, and said', V('template.sectionLayout.title', 'Gather Us', 'Gathering', 'Gather'), { v: 'Gathering', clash: true });
    check('where what this device had goes', [S._clashKeep('song', 'customizations.customLyrics'), S._clashKeep('song', 'customizations.transposeSteps'),
      S._clashKeep('song', 'customizations.liturgistNotes'), S._clashKeep('liturgy', 'slides'), S._clashKeep('liturgy', 'title'),
      S._clashKeep('', 'template.sectionLayout.title'), S._clashKeep('', 'book.transposeSteps'), S._clashKeep('', 'book.sbLyricsColumns')],
      ['version', 'version', 'none', 'log', 'log', 'log', 'version', 'none']);

    // ----------------------------------------------------------------
    console.log('\n3. A copy\'s words and their drawn form, as one');
    const cu = (w, extra) => Object.assign({ customLyrics: w, customRichLyrics: w ? rich(w) : '', masterLyrics: M }, extra || {});
    let wm = S._wordsMerge(cu(FIXED), cu(NO_V3), cu(''), 'customLyrics', 'customRichLyrics', x => x.customLyrics || x.masterLyrics || '');
    check('words with none of their own yet, changed on each side: put together from the song\'s words', [wm.w, wm.merged], [BOTH, true]);
    check('...and the drawn form made again from them', wm.r, rich(BOTH));
    wm = S._wordsMerge(cu(FIXED, { customRichLyrics: '<b>formatted by hand</b>' }), cu(NO_V3), cu(''), 'customLyrics', 'customRichLyrics', x => x.customLyrics || x.masterLyrics || '');
    check('a drawn form that is more than the words: the stored ones, a clash', [wm.w, wm.r, !!wm.clash], [NO_V3, rich(NO_V3), true]);
    let rm = S._rowMerge(row('oc', 'song', 0, 'O Come', { customizations: cu(FIXED), slides: [{ content: 'old', background: 'bg.jpg' }] }),
      row('oc', 'song', 0, 'O Come', { customizations: cu(NO_V3), slides: [{ content: 'old', background: 'bg.jpg' }] }),
      row('oc', 'song', 0, 'O Come', { customizations: cu('') }));
    check('a song row: the words put together, its slides made from them, the first one\'s background kept',
      [rm.row.customizations.customLyrics, rm.row.slides.length, rm.row.slides[0].background, rm.clashes.length], [BOTH, splitSlides(BOTH).length, 'bg.jpg', 0]);
    rm = S._rowMerge(row('oc', 'song', 0, 'O Come', { customizations: cu(M.replace('Two', 'Two!')) }),
      row('oc', 'song', 0, 'O Come', { customizations: cu(M.replace('Two', 'Two, sung')) }), row('oc', 'song', 0, 'O Come', { customizations: cu('') }));
    check('the same line two ways: the stored words stay, this device\'s are a clash for a version',
      [rm.row.customizations.customLyrics, rm.clashes.map(c => [c.path, c.keep, c.mine.customLyrics])],
      [M.replace('Two', 'Two, sung'), [['customizations.customLyrics', 'version', M.replace('Two', 'Two!')]]]);

    // ----------------------------------------------------------------
    console.log('\n4. The sections, and one taken out on another device');
    const sec = (id, title, extra) => Object.assign({ id, title }, extra || {});
    const L0 = [sec('a', 'Gather'), sec('b', 'Word', { notes: 'Stand' }), sec('c', 'Send')];
    let cl = [];
    let out = S._tplListMerge([sec('a', 'Gather'), sec('b', 'Word', { notes: 'Stand, all' }), sec('c', 'Send')],
      [sec('a', 'Gather'), sec('c', 'Send')], L0, cl, 'sectionLayout');
    check('changed here, taken out there first: taken out, and said, the section kept for the change log',
      [out.map(s => s.id), cl.map(c => [c.id, !!c.removed, c.after, c.keep, c.entry.notes])], [['a', 'c'], [['b', true, 'a', 'log', 'Stand, all']]]);
    cl = [];
    out = S._tplListMerge([sec('a', 'Gather'), sec('c', 'Send')], [sec('a', 'Gather'), sec('b', 'Word', { notes: 'Kneel' }), sec('c', 'Send')], L0, cl, 'sectionLayout');
    check('taken out here, changed there since: the change stays (it was saved first)', [out.map(s => s.id), cl.length], [['a', 'b', 'c'], 0]);
    const T = S._tplMerge({ serviceNotes: 'One\nTwo!\nThree\nFour' }, { serviceNotes: 'One\nTwo\nThree\nFour, all' }, { serviceNotes: 'One\nTwo\nThree\nFour' });
    check('the service notes changed in lines apart: both', T.template.serviceNotes, 'One\nTwo!\nThree\nFour, all');
    const T2 = S._tplMerge({ serviceNotes: 'Mine' }, { serviceNotes: 'Theirs' }, { serviceNotes: 'Old' });
    check('...the same line: the stored one, and said', [T2.template.serviceNotes, T2.clashes.map(c => [c.key, c.keep, c.mine])], ['Theirs', [['serviceNotes', 'log', 'Mine']]]);
  }

  // ------------------------------------------------------------------
  console.log('\n5. Two devices: a fast one, and a slow one that presses back');
  inReplay = true;
  {
    const { db, A, B } = await pair();
    A.item('oc').customizations.customLyrics = NO_V3;
    A.item('oc').customizations.customRichLyrics = rich(NO_V3);
    await A.save();
    // B never got that. It fixes the Bridge chord, and saves on the way out.
    B.item('oc').customizations.customLyrics = FIXED;
    B.item('oc').customizations.customRichLyrics = rich(FIXED);
    await B.save();
    const c = db.items.oc.customizations;
    check('the slow device\'s chord goes in, and the verse taken out stays out', c.customLyrics, BOTH);
    check('...the drawn words match them', c.customRichLyrics, rich(BOTH));
    check('...and nothing had to be set aside', B.realTold().length, 0);
  }
  {
    const { db, A, B } = await pair();
    A.item('oc').customizations.customLyrics = M.replace('Two', 'Two, sung');
    await A.save();
    B.item('oc').customizations.customLyrics = M.replace('Two', 'Two!');
    await B.save();
    check('the same line changed two ways: the one saved first stays', db.items.oc.customizations.customLyrics, M.replace('Two', 'Two, sung'));
    check('...the slow device\'s is set aside as the song\'s', B.realTold().map(c => [c.id, c.keep, c.row && c.row.source_id]), [['oc', 'version', 'src_oc']]);
    const n = B.told.length;
    await B.save();
    check('...and its next save, with nothing new, neither writes it nor sets it aside again',
      [db.items.oc.customizations.customLyrics, B.told.length], [M.replace('Two', 'Two, sung'), n]);
  }
  {
    const { db, A, B } = await pair();
    A.item('oc').customizations.transposeSteps = 2;
    await A.save();
    B.item('oc').customizations.transposeSteps = 5;
    await B.save();
    check('a key moved on both: the one saved first stays', db.items.oc.customizations.transposeSteps, 2);
    check('...the slow device\'s key is set aside as the song\'s', B.realTold().map(c => [c.path, c.keep, c.mine]), [['customizations.transposeSteps', 'version', 5]]);
  }
  {
    const { db, A, B } = await pair();
    A.item('l1').slides = [{ index: 0, content: 'S1, all' }, { index: 1, content: 'S2' }, { index: 2, content: 'S3' }];
    await A.save();
    B.item('l1').slides = [{ index: 0, content: 'S1' }, { index: 1, content: 'S2' }, { index: 2, content: 'S3, amen' }];
    B.item('oc').customizations.liturgistNotes = 'Gently\nThen faster';
    await B.save();
    check('a part: a slide changed on each device, apart: both', db.items.l1.slides.map(s => s.content), ['S1, all', 'S2', 'S3, amen']);
    await A.open();   // the fast device has the latest
    A.item('l1').slides[1].content = 'S2 from A';
    await A.save();
    B.item('l1').slides = clone(B.item('l1').slides); B.item('l1').slides[1].content = 'S2 from B';
    await B.save();
    check('...the same slide two ways: the one saved first stays', db.items.l1.slides[1].content, 'S2 from A');
    check('...the slow device\'s goes to the change log', B.realTold().filter(c => c.id === 'l1').map(c => [c.path, c.keep]), [['slides', 'log']]);
  }
  {
    const { db, A, B } = await pair();
    A.local.template.sectionLayout[0].title = 'Gathering';
    A.local.template.sectionLayout = A.local.template.sectionLayout.filter(s => s.id !== 'b');
    await A.save();
    B.local.template.sectionLayout[0].title = 'Gather Us';
    B.local.template.sectionLayout[1].notes = 'Stand\nSit\nKneel';
    await B.save();
    const sl = db.order.template.sectionLayout;
    check('a section renamed on both: the name saved first stays', sl[0].title, 'Gathering');
    check('a section taken out, its notes changed on the slow device: it stays out', sl.map(s => s.id), ['a', 'c']);
    check('...both said, the renamed and the taken out', B.realTold().map(c => [c.key, c.id, !!c.removed]).sort(), [['sectionLayout', 'a', false], ['sectionLayout', 'b', true]]);
  }

  // ------------------------------------------------------------------
  console.log('\n6. A Songbook phone\'s quick save');
  {
    const { db, A, B } = await pair();
    A.item('oc').customizations.transposeSteps = 3;
    await A.save();
    B.item('oc').customizations.transposeSteps = 4;
    const q = await B.SBQ.syncItems('o25', [{ id: 'oc', transposeSteps: 4, __fields: ['transposeSteps'] }]);
    check('a key the phone moved after another device moved it: not written', db.items.oc.customizations.transposeSteps, 3);
    check('...a sync that worked, and says what it set aside', [q && q.ok, ((q && q.clashes) || []).map(c => [c.path, c.keep, c.mine])],
      [true, [['customizations.transposeSteps', 'version', 4]]]);
    check('...told once', B.realTold().length, 1);
    await B.save();
    check('...its full save after does not write it either, nor set it aside again', [db.items.oc.customizations.transposeSteps, B.realTold().length], [3, 1]);
    // Another device takes a song out; the slow phone syncs it.
    A.local.items = A.local.items.filter(i => i.id !== 'gr');
    await A.save();
    check('a song taken out on another device is gone', !!db.items.gr, false);
    await B.SBQ.syncItems('o25', [{ id: 'gr', transposeSteps: 1, __fields: ['transposeSteps'] }]);
    check('...and a slow phone\'s sync of it does not make it again', !!db.items.gr, false);
    await B.SBQ.syncItems('o25', [{ id: 'new1', transposeSteps: 1 }]);
    check('a row the phone never had is still made, thin (a standalone book\'s rows are made so)', !!db.items.new1, true);
  }
  inReplay = false;

  if (HAS_CLASH) {
    // ----------------------------------------------------------------
    console.log('\n7. A standalone songbook (LHC Caroling)');
    const bookSrc = ['_bookKeys', '_mergeBook'].map(method);
    check('the songbook\'s merge is there', bookSrc.every(Boolean));
    const S = makeDevice(service()).SBQ;
    const SB = new Function('SBQ', 'var SBQ_SONGBOOKS = {' + bookSrc.join(',\n') + ', _BOOK_GROUPS: [] };\nreturn SBQ_SONGBOOKS;')(S);
    const item = (songId, extra) => Object.assign({ songId, transposeSteps: 0, customLyrics: '', hasCustomLyrics: false, richLyrics: null }, extra || {});
    const book = items => ({ name: 'LHC Caroling 2026', songIds: items.map(i => i.songId), items });
    const lib = id => (id === 'oc' ? M : '');
    let m = SB._mergeBook(book([item('oc', { customLyrics: FIXED, hasCustomLyrics: true })]),
      book([item('oc', { customLyrics: NO_V3, hasCustomLyrics: true })]), book([item('oc')]), { libWords: lib });
    check('the song\'s words from the library, changed on two devices: put together', [m.items[0].customLyrics, m.items[0].hasCustomLyrics], [BOTH, true]);
    m = SB._mergeBook(book([item('oc', { transposeSteps: 5 })]), book([item('oc', { transposeSteps: 2 })]), book([item('oc')]), { libWords: lib });
    check('a key moved on both: the stored one, this device\'s set aside as the song\'s',
      [m.items[0].transposeSteps, m.clashes.map(c => [c.key, c.path, c.keep, c.mine])], [2, [['oc#1', 'book.transposeSteps', 'version', 5]]]);

    // ----------------------------------------------------------------
    console.log('\n8. What is set aside, and what the person is told (WO, against stand-ins)');
    const names = ['_woAsideWhen', '_woAsideName', '_woAsideSong', '_woAsideVersion', '_woAsidePut', '_woAsideLog', '_woAsideSay', '_woKeepAside', '_ologData'];
    const fns = names.map(fn);
    check('the set-aside functions are there', fns.every(Boolean));
    const db = service();
    db.order.template.sectionLayout[0].title = 'Gathering';
    db.items.l1.slides[1].content = 'S2 from A';
    const inserted = [], versions = [], toasts = [], took = [];
    const ologSb = {
      from(t) {
        if (t === 'orders') return { select() { return { eq() { return { maybeSingle: () => Promise.resolve({ data: clone(db.order), error: null }) }; } }; } };
        return { select() { return { eq: () => Promise.resolve({ data: Object.keys(db.items).map(k => clone(db.items[k])), error: null }) }; } };
      }
    };
    const sup = { from() { return { insert(r) { versions.push(r); return { select: () => Promise.resolve({ data: [Object.assign({ id: 'v1' }, r)], error: null }) }; } }; } };
    const W = new Function('SBQ', 'window', 'showToast', '_ologProbe', '_ologSb', '_ologInsert', '_ologRedraw', '_ologWho', '_sbTakeStored', '_lbdLibSong', '_sbVers', '_OLOG_TPL',
      fns.join('\n') + '\nreturn { keep: _woKeepAside, say: _woAsideSay, put: _woAsidePut, name: _woAsideName, song: _woAsideSong };')(
      { _orderFromRow: o => ({ title: o.title, type: o.type || '', serviceDate: o.service_date || '' }), _itemFromRow: r => ({ id: r.id, itemType: r.item_type, title: r.title, slides: r.slides, content: r.content || {}, customizations: r.customizations || {} }) },
      { _supabase: sup }, (msg, type, o) => toasts.push([msg, type, o && o.close]), () => Promise.resolve(true), () => ologSb,
      (sb, id, name, kind, data, who) => { inserted.push({ id, name, kind, data, who }); return Promise.resolve('f1'); }, () => {}, () => 'Ben',
      id => took.push(id), () => null, {}, ['sectionLayout', 'serviceNotes']);
    check('the name says it was not saved, and whose', W.name('Ben', '18 Dec, 21:04'), "Not saved: Ben's version, 18 Dec, 21:04");
    check('a song\'s copy as a version keeps it: its own words, else the song\'s, and its key',
      [W.song({ where: 'row', row: { source_id: 's1', customizations: { customLyrics: '', masterLyrics: 'mm', transposeSteps: 3 } } }),
       W.song({ where: 'book', item: { songId: 's2', customLyrics: 'own', transposeSteps: -1 } })],
      [{ songId: 's1', lyrics: 'mm', rich: null, steps: 3 }, { songId: 's2', lyrics: 'own', rich: null, steps: -1 }]);
    const tpl = { sectionLayout: [{ id: 'a', title: 'Gathering' }, { id: 'c', title: 'Send' }] };
    W.put({ where: 'tpl', key: 'sectionLayout', id: 'b', removed: true, entry: { id: 'b', title: 'Word' }, after: 'a' }, [], tpl);
    W.put({ where: 'tpl', key: 'sectionLayout', id: 'a', field: 'title', mine: 'Gather Us' }, [], tpl);
    check('a copy of the order: a section taken out put back after the one it followed, a name as this device had it',
      tpl.sectionLayout.map(s => s.id + ':' + s.title), ['a:Gather Us', 'b:Word', 'c:Send']);
    const clashes = [
      { where: 'row', id: 'oc', title: 'O Come All Ye Faithful', path: 'customizations.transposeSteps', keep: 'version', mine: 5,
        row: { source_id: 'src_oc', customizations: { customLyrics: FIXED, transposeSteps: 5 } } },
      { where: 'row', id: 'l1', title: 'Welcome', path: 'slides', keep: 'log', mine: [{ index: 0, content: 'S1' }, { index: 1, content: 'S2 from B' }] },
      { where: 'tpl', key: 'sectionLayout', id: 'a', field: 'title', label: 'Gathering', path: 'template.sectionLayout.title', keep: 'log', mine: 'Gather Us' },
      { where: 'row', id: 'oc', keep: 'merged', paths: ['customizations.customLyrics'] }
    ];
    const kept = await W.keep('o25', clashes);
    check('the Songbook is asked to show what is stored', took, ['o25']);
    check('the song\'s words and key are kept as a version of it, made from this order',
      versions.map(v => [v.song_id, v.transpose_steps, v.lyrics, v.made_from, /^Not saved: Ben's version, /.test(v.name)]), [['src_oc', 5, FIXED, 'o25', true]]);
    check('the part and the section go to the change log in one file, as the order is stored with this device\'s put back',
      inserted.map(f => [f.kind, f.who, f.data.items.find(i => i.id === 'l1').slides[1].content, f.data.template.sectionLayout[0].title]),
      [['manual', 'Ben', 'S2 from B', 'Gather Us']]);
    check('...the rest of the file is the order as stored', inserted[0].data.items.find(i => i.id === 'oc').customizations.customLyrics, '');
    check('the person is told once, and it stays up', [toasts.length, toasts[0] && toasts[0][1], toasts[0] && toasts[0][2]], [1, 'warning', true]);
    const msg = (toasts[0] || [''])[0];
    check('...what: theirs kept, the version by name, and the change log', /Theirs was kept/.test(msg) && /O Come All Ye Faithful/.test(msg) &&
      /Save \/ Load Versions/.test(msg) && /change log \(Log\)/.test(msg) && /Not saved: Ben's version/.test(msg));
    check('...and what was put together needed nothing kept', kept.length, 3);
    toasts.length = 0;
    await W.keep('o25', [{ where: 'row', id: 'oc', keep: 'merged', paths: ['x'] }]);
    check('words put together only: nothing said', toasts.length, 0);
  }

  // ------------------------------------------------------------------
  if (HAS_CLASH) {
    // ----------------------------------------------------------------
    console.log('\n9. See both: the one in use beside the one set aside, Use mine, Undo');
    const names = ['_woDiffLines', '_woDiffPair', '_woDiffSlide', '_woDiffLine', '_woDiffHtml', '_woBothCards', '_woBothGet', '_woBothGone',
      '_woKeyLabel', '_woBothText', '_woBothLabel', '_woBothPut', '_woBothRead', '_woBothWrite', '_woBothKeepBefore', '_woBothAfter',
      '_woBothWho', '_woBothWhere', '_woBothOpen', 'woBothClose', '_woBothKey', '_woBothClick', 'woBothUse', '_woBothUndo',
      '_woBothCardHtml', '_woBothDraw', '_woBothCss', '_woAsideVersion', '_woAsideSong', '_woAsideWhen'];
    const fns = names.map(fn);
    check('the window\'s functions are there', names.filter((n, i) => !fns[i]), []);
    const S0 = makeDevice(service()).SBQ;
    const books = new Function('SBQ', 'var SBQ_SONGBOOKS = {' + method('_bookKeys') + '};\nreturn SBQ_SONGBOOKS;')(S0);
    const sortKeys = v => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { if (v[k] !== undefined) o[k] = sortKeys(v[k]); return o; }, {}) : v);
    function stubSup(D) {
      return { from(tb) {
        const f = {};
        const q = {
          select() { return q; }, eq(c, v) { f[c] = v; return q; }, in(c, ids) { f.ids = ids; return q; },
          maybeSingle() {
            return Promise.resolve({ data: tb === 'order_items' ? clone(D.rows[f.id] || null) : tb === 'orders' ? { template: clone(D.template) } : { items: clone(D.items) }, error: null });
          },
          then(ok, bad) { return Promise.resolve({ data: (f.ids || []).map(id => clone(D.rows[id])).filter(Boolean), error: null }).then(ok, bad); },
          insert(r) { D.versions.push(clone(r)); return { select: () => Promise.resolve({ data: [Object.assign({ id: 'v' + D.versions.length }, r)], error: null }) }; },
          update(pt) {
            return { eq(c, v) {
              let done = null;
              const run = () => done || (done = (function() {
                D.writes.push([tb, v, Object.keys(pt).sort()]);
                if (tb === 'order_items') { D.rows[v] = Object.assign({}, D.rows[v], clone(pt)); return { data: [clone(D.rows[v])], error: null }; }
                if (tb === 'orders') { if (pt.template) D.template = clone(pt.template); return { data: [{ template: clone(D.template) }], error: null }; }
                D.items = clone(pt.items); return { data: [{ items: clone(D.items) }], error: null };
              })());
              return { select: () => Promise.resolve(run()), then: (ok, bad) => Promise.resolve(run()).then(ok, bad) };
            } };
          }
        };
        return q;
      } };
    }
    const els = {};
    const mkEl = () => { const e = { innerHTML: '', className: '', style: {}, addEventListener() {}, querySelector: () => null, remove() { delete els[e._id]; } };
      Object.defineProperty(e, 'id', { get() { return e._id; }, set(v) { e._id = v; els[v] = e; } }); return e; };
    const doc = { getElementById: id => els[id] || null, createElement: () => mkEl(), body: { appendChild() {} }, head: { appendChild() {} }, addEventListener() {}, removeEventListener() {} };
    function makeWin(D) {
      const env = { toasts: [], took: [], logs: [] };
      const W = new Function('SBQ', 'SBQ_SONGBOOKS', 'window', 'document', 'showToast', 'escapeHtml', 'lhcJsonSame', '_lbdLibSong', 'transposeChord',
        '_sbProjectionWords', '_woSlidesOfWords', '_woAsideLog', '_sbTakeStored', '_sbmBookOpen', '_sbmLiveSend', '_sbVers', '_ologWho',
        'var _woBoth = null;\n' + fns.join('\n') +
        '\nreturn { diff: _woDiffLines, cards: _woBothCards, get: _woBothGet, text: _woBothText, put: _woBothPut, gone: _woBothGone, write: _woBothWrite,' +
        ' keepBefore: _woBothKeepBefore, open: _woBothOpen, use: woBothUse, undo: _woBothUndo, state: function() { return _woBoth; }, html: _woDiffHtml };')(
        S0, books, { _supabase: stubSup(D) }, doc, (m, type, o) => env.toasts.push({ m, type, o }),
        x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
        (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b)),
        id => (id === 'src_oc' || id === 'oc' ? { lyrics: M, key: 'D' } : null),
        (k, n) => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].indexOf(k) + n) % 12 + 12) % 12],
        w => String(w).split('\n').filter(l => !/^[A-G]/.test(l)).join('\n'),
        (w, old) => [{ index: 0, content: 'made from ' + String(w).split('\n').length + ' lines', background: ((old || [])[0] || {}).background || '' }],
        (oid, list, name) => { env.logs.push({ oid, list, name }); return Promise.resolve('f1'); },
        oid => env.took.push(oid), () => false, () => {}, {}, () => 'Ben');
      W.env = env;
      return W;
    }
    const tick = () => new Promise(r => setTimeout(r, 20));
    let D = { rows: {}, template: {}, items: [], versions: [], writes: [] };
    let W = makeWin(D);

    // The diff, shown
    const V2 = '[Verse 1]\nG     D\nOne\nO come\nThere is room\n\n[Verse 2]\nG     D\nTwo\nO come\nThere is room\n\n[Verse 3]\nG     D\nThree';
    const V2gone = '[Verse 1]\nA     D\nOne\nO come\nThere is room\n\n[Verse 3]\nG     D\nThree';
    const d = W.diff(V2, V2gone);
    check('the two sides, line by line: what only the one in use has, what only mine has', [d.a.filter(l => l.k === 'gone').length, d.b.filter(l => l.k === 'new').length], [7, 1]);
    check('...a line changed is paired with the one it replaced, its changed part apart', d.b.filter(l => l.k === 'new').map(l => [l.pre, l.mid, l.suf]), [['', 'A', '     D']]);
    check('...level side by side: a verse taken out is blank opposite', d.rows.filter(r => r.a && !r.b).length, 6);
    const run = d.rows.filter(r => r.a && !r.b).map(r => r.a.t);
    check('...and starts at its section\'s tag, not in the chorus sung before it (the same lines either way)', run[0], '[Verse 2]');
    check('the shown lines escape what they hold', /&lt;b&gt;/.test(W.html(W.diff('<b>x', '<b>y'), 'In use now', 'Yours')));

    // The cards and what is in use now
    const song = row('oc', 'song', 0, 'O Come All Ye Faithful', { customizations: { customLyrics: '', customRichLyrics: '', masterLyrics: M, transposeSteps: 2 } });
    const lit = row('l1', 'liturgy', 2, 'Welcome', { slides: [{ index: 0, content: 'S1' }, { index: 1, content: 'S2 from A' }] });
    D.rows = { oc: clone(song), l1: clone(lit) };
    D.template = { sectionLayout: [{ id: 'a', title: 'Gathering' }, { id: 'c', title: 'Send' }] };
    const cl = [
      { where: 'row', id: 'oc', title: 'O Come All Ye Faithful', path: 'customizations.customLyrics', keep: 'version', row: song, mine: { customLyrics: NO_V3, customRichLyrics: '' } },
      { where: 'row', id: 'oc', title: 'O Come All Ye Faithful', path: 'customizations.transposeSteps', keep: 'version', row: song, mine: 5 },
      { where: 'row', id: 'l1', title: 'Welcome', path: 'slides', keep: 'log', row: lit, mine: [{ index: 0, content: 'S1' }, { index: 1, content: 'S2 from B' }] },
      { where: 'tpl', key: 'sectionLayout', id: 'a', field: 'title', label: 'Gathering', path: 'template.sectionLayout.title', keep: 'log', mine: 'Gather Us' },
      { where: 'tpl', key: 'sectionLayout', id: 'b', removed: true, entry: { id: 'b', title: 'Word', notes: 'Stand' }, after: 'a', label: 'Word', path: 'template.sectionLayout.title', keep: 'log', mine: { id: 'b', title: 'Word', notes: 'Stand' } },
      { where: 'row', id: 'oc', keep: 'merged', paths: ['x'] }
    ];
    const cards = W.cards(cl);
    check('one card a part, song or section; what was put together left out', cards.map(c => [c.k, c.fields.length]), [['r:oc', 2], ['r:l1', 1], ['t:sectionLayout:a', 1], ['t:sectionLayout:b', 1]]);
    const now = { rows: clone(D.rows), tpl: clone(D.template), book: {} };
    check('the words in use are the song\'s own when the copy has none', W.text(cards[0], cards[0].fields[0], W.get(cards[0], cards[0].fields[0], now), now), M);
    check('a key is shown as a key', [W.text(cards[0], cards[0].fields[1], 2, now), W.text(cards[0], cards[0].fields[1], 5, now)], ['Key E, 2 up', 'Key G, 5 up']);
    check('slides are shown slide by slide', W.text(cards[1], cards[1].fields[0], cards[1].fields[0].mine, now), 'Slide 1\nS1\n\nSlide 2\nS2 from B');
    check('a section taken out is shown as taken out, and its own name and notes opposite',
      [W.text(cards[3], cards[3].fields[0], W.get(cards[3], cards[3].fields[0], now), now), W.text(cards[3], cards[3].fields[0], cards[3].fields[0].mine, now)],
      ['(taken out of the service)', 'Name: Word\nNotes:\nStand']);
    check('a part no longer in the service is gone; a section taken out is not', [W.gone({ where: 'row', id: 'zz', fields: [] }, now), W.gone(cards[3], now)], [true, false]);

    // Use mine: kept first, then written, everyone's
    W.open({ orderId: 'o25', who: 'Ben', name: "Not saved: Ben's version, 18 Dec, 21:04", clashes: cl, kept: [] });
    await tick(); await tick();
    check('opened, it reads what is in use now and draws both', [!!W.state().now, /Use mine/.test(els.woBoth && els.woBoth.innerHTML), /<mark>/.test(els.woBoth.innerHTML)], [true, true, true]);
    W.use(0);
    await tick(); await tick(); await tick();
    const c0 = W.state().cards[0];
    check('Use mine on the song: the one it replaces is kept first as a version of it, its words and key',
      D.versions.map(v => [v.song_id, v.transpose_steps, v.lyrics === M, /^Before Ben's version, /.test(v.name), v.made_from]), [['src_oc', 2, true, true, 'o25']]);
    check('...then mine is written into the service, its slides made again from the words', [D.rows.oc.customizations.customLyrics, D.rows.oc.customizations.transposeSteps, D.rows.oc.slides[0].content],
      [NO_V3, 5, 'made from ' + NO_V3.split('\n').length + ' lines']);
    check('...the service told it changed, the Songbook asked to show it, and the card says so with Undo',
      [D.writes.some(w => w[0] === 'orders' && w[2].join() === 'last_edited'), W.env.took.indexOf('o25') !== -1, c0.state, /data-wob="undo"/.test(els.woBoth.innerHTML)], [true, true, 'used', true]);
    const toast = W.env.toasts[W.env.toasts.length - 1];
    check('...and says it is in use on every device, where the one before is, with Undo', [/on every device/.test(toast.m), /Before Ben's version/.test(toast.m), toast.o && toast.o.action], [true, true, 'Undo']);
    // Undo puts the one before back, while nobody has changed it since.
    W.undo('o25', c0);
    await tick(); await tick();
    check('Undo: the one before is back', [D.rows.oc.customizations.customLyrics, D.rows.oc.customizations.transposeSteps, c0.state], ['', 2, '']);
    // Again, and this time somebody changes it before Undo.
    W.use(0);
    await tick(); await tick(); await tick();
    D.rows.oc.customizations.transposeSteps = 7;
    const n = D.writes.length;
    W.undo('o25', c0);
    await tick(); await tick();
    check('Undo after somebody changed it since: nothing written, and said', [D.writes.length, D.rows.oc.customizations.transposeSteps, /changed again since/.test(W.env.toasts[W.env.toasts.length - 1].m)], [n, 7, true]);
    // A part: the one before goes to the change log, the slides are written.
    W.use(1);
    await tick(); await tick(); await tick();
    check('Use mine on a part: the service as it is kept in the change log first, then the slides written',
      [W.env.logs.length, W.env.logs[0] && /^Before Ben's version/.test(W.env.logs[0].name), D.rows.l1.slides[1].content], [1, true, 'S2 from B']);
    // A section: its name, and one taken out put back after the one it followed.
    W.use(2); await tick(); await tick(); await tick();
    W.use(3); await tick(); await tick(); await tick();
    check('Use mine on sections: the name written, the one taken out back in its place', D.template.sectionLayout.map(x => x.id + ':' + x.title), ['a:Gather Us', 'b:Word', 'c:Send']);
    // Keep the one in use changes nothing.
    const D2 = { rows: { oc: clone(song) }, template: {}, items: [], versions: [], writes: [] };
    const W2 = makeWin(D2);
    W2.open({ orderId: 'o25', who: '', name: 'x', clashes: [cl[0]], kept: [] });
    await tick(); await tick();
    check('nothing is written by opening it', D2.writes.length, 0);
    check('with no name on the device, it says yours', /Only in yours/.test(els.woBoth.innerHTML));
    // A standalone songbook's song
    const D3 = { rows: {}, template: {}, items: [{ songId: 'oc', transposeSteps: 2, customLyrics: '', hasCustomLyrics: false, richLyrics: null }], versions: [], writes: [] };
    const W3 = makeWin(D3);
    W3.open({ orderId: 'standalone_sb1', who: 'Ben', name: 'x', clashes: [
      { where: 'book', key: 'oc#1', songId: 'oc', title: 'O Come', path: 'book.customLyrics', keep: 'version', item: { songId: 'oc', customLyrics: FIXED }, mine: { customLyrics: FIXED, richLyrics: null } }], kept: [] });
    await tick(); await tick();
    W3.use(0);
    await tick(); await tick(); await tick();
    check('a standalone songbook: its song kept as a version first, then its words written, whether it has words with them',
      [D3.versions.length, D3.items[0].customLyrics, D3.items[0].hasCustomLyrics], [1, FIXED, true]);
  }

  console.log('\n10. The wiring');
  const save = method('saveOrder') || '';
  check('the save tells what it kept from another device after its write',
    /if \(_clashes\.length && typeof SBQ\._onClashes === 'function'\) \{\n\s*try \{ SBQ\._onClashes\(id, _clashes\); \}/.test(save) &&
    /_tplMerged = m\.template; _tplTaken = m\.taken;\n\s*\(m\.clashes \|\| \[\]\)\.forEach\(function\(c\) \{ _clashes\.push\(c\); \}\);/.test(save));
  const sync = method('syncItems') || '';
  check('the quick save merges a phone\'s fields by the same rule',
    /var mm = SBQ\._rowMerge\(mineRow, stored\[snap\.id\], prev\);/.test(sync) && /\.filter\(function\(snap\) \{ return !!stored\[snap\.id\] \|\| !prevOf\[snap\.id\]; \}\)/.test(sync));
  const wo = LF;
  check('WO sets aside and supplies the drawn words and the slides',
    /SBQ\._onClashes = _woKeepAside;\n\s*SBQ\._richOfWords = formatLyricsWithHighlights;\n\s*SBQ\._slidesOfWords = _woSlidesOfWords;/.test(wo));
  const coll = fn('collectOrderItems') || '';
  check('a key moved saves the key: the words are the copy\'s own only',
    !/if \(transposeSteps !== 0\) \{\s*\n\s*customLyrics = currentLyrics;/.test(coll) && /var customLyrics = songData\.customLyrics \|\| '';\n\s*\/\/ Also detect edits/.test(coll));
  check('a standalone book\'s save is given the library\'s words', /libWords: function\(id\) \{ var ls = _lbdLibSong\(id\); return \(ls && ls\.lyrics\) \|\| ''; \}/.test(wo));
  check('the warning after a clash offers See both, which opens the window on what was set aside',
    /action: 'See both', onAction: function\(\) \{ _woBothOpen\(ev\); \}/.test(fn('_woKeepAside') || ''));
  check('the Songbook takes what is stored after it', /sbApplyBroadcast\(\{ orderId: orderId, songs: res\.items\.map\(_sbIncomingOf\), src: 'db', rows: res\._rows \}\);/.test(fn('_sbTakeStored') || ''));
  const pageSave = +((LF.match(/var SAVE = (\d+);/) || [])[1]);
  check('the save version is raised to 2, page and route alike, so older copies are told to refresh',
    [pageSave >= 2, +((ROUTE.match(/const SAVE = (\d+);/) || [])[1])], [true, pageSave]);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (replayFails > 0) { console.log('--expect-broken: the replay fails on this source, as expected.'); process.exit(0); }
    console.log('--expect-broken: the replay passed, so this source is not broken.'); process.exit(1);
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + (e && e.stack || e)); process.exit(1); });
