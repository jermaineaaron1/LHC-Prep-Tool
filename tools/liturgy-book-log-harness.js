'use strict';
// Harness for the Liturgy Book's names and readings, and the change log
// (2026-12-09). From the operator, on the Liturgy Book's contents page:
// "edit the title/descriptions names in the liturgy book itself. Including
// the scripture readings. If the user changes it, it will be reflected in the
// roster, liturgy library, LCD", readings added 1st, Psalm, 2nd and Gospel as
// a standard order has them -- "if it's just one reading, then let it be" --
// and, beside Export in the Liturgy Builder, a change log: "each user can
// retrieve back the past changes made, each file with a time/date stamp. The
// user can edit the name of the file. When clicked it will open and when
// saved over it will retain the name but different date time stamp. Also
// allow to delete logs". Asked: a file kept by itself per sitting plus Save a
// copy now; a file opens read only with Restore; a restore puts the songs
// back in their places but keeps the music team's key and words; a past
// service's reading changes only its order.
//
//   1. Where a reading goes, what the toast says (pure).
//   2. A reading changed: the Roster first, read back, then the order.
//   3. A reading added, into its own section, in the readings' order.
//   4. The contents: the pen, a double tap, a tap goes to the page.
//   5. The log keeps a file per sitting, saved over, the first "before".
//   6. What restoring changes, and the outline of a version (pure).
//   7. A restore: the songs' places, not their words; the Roster's readings.
//   8. The window, the ribbon, the hooks and the migration.
//
// USAGE
//   node tools/liturgy-book-log-harness.js
//   node tools/liturgy-book-log-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');
const MIG = path.join(path.dirname(INDEX), 'migrations', '2026-12-09_order_logs.sql');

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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };

// Shared stand-ins: the reading helpers as the app has them.
const READ = "var _WO_READ_ROLES = ['reading1', 'psalm', 'reading2', 'gospel'];" +
  "var READING_ROLES = [{ role: 'reading1', label: 'First Reading' }, { role: 'psalm', label: 'Psalm' }, { role: 'reading2', label: 'Second Reading' }, { role: 'gospel', label: 'Gospel Reading' }];" +
  "var _WO_ROLE_LABEL = { reading1: '1st Reading', psalm: 'Psalm', reading2: '2nd Reading', gospel: 'Gospel' };" +
  fn('_roleForSlotLabel') + fn('_woRoleOf') + fn('_woRefTidy') + fn('_woRefKey') + fn('_woReadingRef');

(async function main() {
  // ---------------------------------------------------------------- 1. pure
  console.log('\n1. Where a reading goes, and what the toast says (pure)');
  let P = null;
  try {
    P = new Function(READ + fn('_woReadingSpot') + fn('_woReadingSaid') +
      '\nreturn { spot: _woReadingSpot, said: _woReadingSaid };')();
  } catch (e) { check('the pure helpers could be built', false, e.message); }
  if (P) {
    const r = (id, sub) => ({ id: id, itemType: 'scripture', content: { subLabel: sub } });
    const items = [r('a', 'First Reading'), { id: 'l', itemType: 'liturgy' }, r('g', 'Gospel Reading')];
    check('a Psalm goes after the 1st Reading; a 2nd Reading after it too, before the Gospel',
      JSON.stringify(P.spot(items, 'psalm')) === '{"after":"a"}' && JSON.stringify(P.spot(items, 'reading2')) === '{"after":"a"}');
    check('...a 1st Reading before the Gospel when it is the only one; at the end in an empty section',
      JSON.stringify(P.spot([r('g', 'Gospel')], 'reading1')) === '{"before":"g"}' && JSON.stringify(P.spot([], 'psalm')) === '{}');
    check('...a reading whose slot is none of the four does not decide',
      JSON.stringify(P.spot([r('x', 'Reading')], 'psalm')) === '{}');
    check('the toast says the Roster has it and who follows; a past service keeps the Roster',
      /on the Roster too\. The Liturgy Library, LCD Projection and the bulletin follow\./.test(P.said('gospel', 'John 1:1–14', true, true, false)) &&
      /The service is past, so the Roster keeps what it had\./.test(P.said('gospel', 'John 1:1–14', false, false, false)) &&
      /^Added Psalm: Psalm 23/.test(P.said('psalm', 'Psalm 23', true, true, true)));
  }

  // ---------------------------------------------------------- 2. a reading changed
  console.log('\n2. A reading changed: the Roster first, read back, then the order');
  function readingWorld(opts) {
    opts = opts || {};
    const W = { toasts: [], roster: [], changes: 0, order: null };
    W.order = { id: 'o1', serviceDate: 'Dec 24', upcoming: opts.upcoming !== false, template: {}, allItems: [
      { id: 'g1', itemType: 'scripture', sectionId: 's0', title: 'John 1:1–5, 9–14', content: { reference: 'John 1:1–5, 9–14', subLabel: 'Gospel Reading' },
        slides: [{ content: 'old', background: 'bg.jpg' }] },
      { id: 'l1', itemType: 'liturgy', sectionId: 's1', title: 'Kyrie', slides: [] }] };
    const env = {
      W: W,
      showToast: (m, k) => W.toasts.push((k || '') + ':' + m),
      _lbdChange: f => { W.changes++; return f() !== false; },
      _woLcdInPage: () => !!opts.lcd,
      _woOrderIsUpcoming: o => !!o.upcoming,
      _woOrderIso: () => '2026-12-24',
      LiturgyModule: {
        fetchPassage: ref => Promise.resolve(opts.notFound ? { error: 'x' } : { reference: ref.replace('-', '–'), text: 'one|two' }),
        setReading: (iso, role, ref) => { W.roster.push(iso + ' ' + role + ' ' + ref); return opts.rosterFails ? Promise.reject(new Error('offline')) : Promise.resolve(ref); }
      },
      _woScriptureSlideKind: () => ({ kind: '' }),
      _woScriptureSlides: (sub, title, text) => text.split('|').map(t => ({ text: t }))
    };
    const names = Object.keys(env);
    const F = new Function(names.join(','), 'var currentOrderData = W.order;' + READ +
      'function _lbdItem(id) { return currentOrderData.allItems.filter(function(x) { return x.id === id; })[0] || null; }' +
      fn('_woReadingsNoted') + fn('_woReadingTitles') + fn('_woNoteFollow') + fn('_woReadingReplace') +
      fn('_woSayErr') + fn('_woPassageFor') + fn('_woRosterPut') + fn('_woReadingSaid') +
      'var _lbdReadingBusy = false;' + fn('lbdSetReading') + '\nreturn lbdSetReading;');
    W.set = F.apply(null, names.map(n => env[n]));
    return W;
  }
  try {
    let W = readingWorld();
    let ok = await W.set('g1', 'John 1:1-14');
    const g = W.order.allItems[0];
    check('an upcoming service: the Roster is written for the date and role, then the reading takes the passage',
      ok === true && W.roster.join() === '2026-12-24 gospel John 1:1-14' && g.title === 'John 1:1–14' && g.content.reference === 'John 1:1–14' &&
      g.content.subLabel === 'Gospel Reading' && g.slides.map(s => s.content + '/' + s.background).join() === 'one/bg.jpg,two/', JSON.stringify(g));
    check('...noted as the Roster\'s, so the follow finds it in step',
      W.order.template.rosterReadings.gospel === 'John 1:1-14' && W.order.template.rosterReadingTitles.gospel === 'John 1:1–14');
    check('...and the toast says so', W.toasts.some(t => /^success:Gospel is John 1:1–14, on the Roster too/.test(t)), W.toasts.join(' | '));
    W = readingWorld({ rosterFails: true });
    ok = await W.set('g1', 'John 1:1-14');
    check('the Roster refusing it changes nothing in the order, and says why',
      ok === false && W.changes === 0 && W.order.allItems[0].title === 'John 1:1–5, 9–14' && W.toasts.some(t => /^error:Could not change the Roster \(offline\), so nothing was changed\./.test(t)), W.toasts.join(' | '));
    W = readingWorld({ upcoming: false });
    ok = await W.set('g1', 'John 1:1-14');
    check('a past service: only its order changes, the Roster is not written',
      ok === true && W.roster.length === 0 && W.order.allItems[0].title === 'John 1:1–14' && W.toasts.some(t => /The service is past/.test(t)));
    W = readingWorld({ notFound: true });
    ok = await W.set('g1', 'Hezekiah 3:1');
    check('a reference that cannot be found writes nothing anywhere', ok === false && W.roster.length === 0 && W.changes === 0 &&
      W.toasts.some(t => /Could not find Hezekiah 3:1/.test(t)));
    W = readingWorld();
    ok = await W.set('g1', 'john 1:1 – 5, 9 – 14');
    check('the same passage written another way is no change', ok === false && W.roster.length === 0 && W.changes === 0);
    W = readingWorld({ lcd: true });
    ok = await W.set('g1', 'John 1:1-14');
    check('LCD Projection in the page: the order is left to it (the Roster still has the reading)', ok === false && W.changes === 0 &&
      W.toasts.some(t => /the order takes it the next time it is open/.test(t)));
  } catch (e) { check('the reading change could be run', false, e.stack); }

  // ---------------------------------------------------------- 3. a reading added
  console.log('\n3. A reading added: into its own section, in the readings\' order');
  try {
    const W = { toasts: [], roster: [] };
    W.order = { id: 'o1', serviceDate: 'Dec 13', template: {}, allItems: [
      { id: 'r1', itemType: 'scripture', sectionId: 'scr', title: 'Isaiah 35:1-10', content: { subLabel: 'First Reading' }, slides: [] },
      { id: 'g', itemType: 'scripture', sectionId: 'scr', title: 'Matthew 11:2-11', content: { subLabel: 'Gospel Reading' }, slides: [] }] };
    let secs = [{ id: 'gat', title: 'Gathering', serviceSectionId: '' }, { id: 'scr', title: 'Scripture Readings', serviceSectionId: 'scripture' }];
    const env = {
      W: W,
      showToast: (m, k) => W.toasts.push((k || '') + ':' + m),
      _lbdChange: f => f() !== false,
      _woLcdInPage: () => false,
      _woOrderIsUpcoming: () => true,
      _woOrderIso: () => '2026-12-13',
      getOrderType: () => 'traditional',
      _woSectionList: () => secs,
      _woSectionItems: id => W.order.allItems.filter(x => x.sectionId === id),
      _lbdSecTitle: id => id,
      _lbdClearClearedFor: () => {},
      _lbdSlotForRole: (sec, role) => ({ reading1: 'First Reading', psalm: 'Psalm', reading2: 'Second Reading', gospel: 'Gospel Reading' })[role],
      _lbdReadingItem: (sec, r) => ({ id: 'new_' + r.subLabel, itemType: 'scripture', sectionId: sec, title: r.title, content: { reference: r.title, subLabel: r.subLabel }, slides: [], alleluia: !!r.singAlleluia }),
      _lbdReadingTaken: (sec, title) => W.order.allItems.some(x => x.sectionId === sec && x.title === title),
      LiturgyModule: {
        fetchPassage: ref => Promise.resolve({ reference: ref, text: 'words' }),
        setReading: (iso, role, ref) => { W.roster.push(role + ' ' + ref); return Promise.resolve(ref); }
      }
    };
    const names = Object.keys(env);
    const add = new Function(names.join(','), 'var currentOrderData = W.order;' + READ +
      fn('_woReadingsNoted') + fn('_woReadingTitles') + fn('_woNoteFollow') + fn('_woReadingSecs') + fn('_lbdInsertItem') +
      fn('_woSayErr') + fn('_woPassageFor') + fn('_woRosterPut') + fn('_woReadingSaid') + fn('_woReadingSpot') +
      'var _lbdReadingBusy = false;' + fn('lbdAddReading') + '\nreturn lbdAddReading;').apply(null, names.map(n => env[n]));
    let ok = await add('scr', 'psalm', 'Psalm 146:5-10');
    check('the Psalm goes onto the Roster and into the readings, after the 1st Reading and before the Gospel',
      ok === true && W.roster.join() === 'psalm Psalm 146:5-10' && W.order.allItems.map(x => x.id).join() === 'r1,new_Psalm,g' &&
      W.order.template.rosterReadings.psalm === 'Psalm 146:5-10', W.order.allItems.map(x => x.id).join());
    ok = await add('scr', 'reading2', 'James 5:7-10');
    check('...a 2nd Reading after the Psalm', ok === true && W.order.allItems.map(x => x.id).join() === 'r1,new_Psalm,new_Second Reading,g');
    secs = secs.concat([{ id: 'gos', title: 'Gospel Reading', serviceSectionId: 'scripture' }]);
    W.order.allItems = W.order.allItems.filter(x => x.id !== 'g');
    ok = await add('scr', 'gospel', 'Matthew 11:2-11');
    const gi = W.order.allItems.filter(x => x.id === 'new_Gospel Reading')[0];
    check('a section named for the reading takes it, wherever Add was pressed; a Traditional Gospel sings the Alleluia',
      ok === true && gi && gi.sectionId === 'gos' && gi.alleluia === true, JSON.stringify(gi));
  } catch (e) { check('the reading add could be run', false, e.stack); }
  check('the order\'s missing readings are the four it has nowhere, read where the builder keeps them',
    /var have = _woFollowHave\('liturgy'\);/.test(fn('_woReadingRolesMissing')) && /return !\(have\[r\] && have\[r\]\.length\);/.test(fn('_woReadingRolesMissing')));
  check('Add a reading asks for the reference, offering the Roster\'s for an upcoming date, and says where it goes',
    /_woRosterRawFor\(dateStr, _yearForOrder\(order\)\)/.test(fn('_lb2AskReading')) &&
    /It goes onto the Roster for this date too\./.test(fn('_lb2AskReading')) && /lbdAddReading\(secId, role, v\);/.test(fn('_lb2AskReading')));

  // ---------------------------------------------------------- 4. the contents
  console.log('\n4. The contents: a pen and a double tap rename; a tap goes to the page');
  const render = fn('renderLiturgyBookLive');
  check('a liturgy, reading, deck or video carries its id and a pen; a song carries neither',
    /var _ren = item\.itemType === 'liturgy' \|\| item\.itemType === 'scripture' \|\| item\.itemType === 'slides' \|\| item\.itemType === 'video';/.test(render) &&
    /\(_ren \? ' data-item="' \+ escapeHtml\(item\.id\) \+ '"' : ''\)/.test(render) && /class="lb2-idx-iren"/.test(render));
  check('a reading says which of the four it is', /if \(_role\) rightHtml \+= '<span class="lb2-idx-role">'/.test(render));
  check('a section of readings offers the readings the order lacks',
    /var _lb2Miss = _woReadingRolesMissing\(\), _lb2ScrSec = _lbdScriptureSection\(false\);/.test(render) &&
    /class="lb2-idx-addread" data-sec="/.test(render) && /sec\.serviceSectionId === 'scripture' \|\| sec\.id === _lb2ScrSec/.test(render));
  check('no inline onclick is left on the contents\' lines: a tap is the book\'s own handler',
    !/lb2-idx-item" onclick=/.test(render) && /data-go="lb2Page-' \+ escapeHtml\(sid\)/.test(render));
  try {
    const log = [];
    const timers = [];
    let now = 1000;
    const env = {
      Date: { now: () => now },
      setTimeout: (f, ms) => { timers.push({ f: f, ms: ms }); return timers.length; },
      clearTimeout: id => { if (timers[id - 1]) timers[id - 1].f = null; },
      _lb2StartItemRename: id => log.push('rename ' + id),
      _lb2GoPage: id => log.push('go ' + id),
      _ovPtr: 'mouse', _ovSelect: () => log.push('select'), _ovSelHint: () => {}
    };
    const names = Object.keys(env);
    const click = new Function(names.join(','), 'var _lb2Locked = false; var _lb2ITap = null;' + fn('_lb2ItemClick') + '\nreturn _lb2ItemClick;').apply(null, names.map(n => env[n]));
    const lbl = { isContentEditable: false };
    const target = { closest: sel => sel === '.lb2-idx-item-lbl' ? lbl : null };
    const row = { getAttribute: a => ({ 'data-item': 'L1', 'data-go': 'lb2Page-L1' })[a] || null };
    click(row, target);
    timers.forEach(t => t.f && t.ms >= 300 && log.push('waits ' + t.ms));
    now += 200;
    click(row, target);
    check('two taps on a name within 400ms rename it, and the first tap\'s trip to the page is called off',
      log.join() === 'waits 380,rename L1' && timers[0].f === null, log.join());
    log.length = 0; timers.length = 0; now += 2000;
    click(row, target);
    now += 600;
    timers.forEach(t => t.f && t.f());
    check('one tap goes to its page a moment later', log.join() === 'go lb2Page-L1', log.join());
    log.length = 0; timers.length = 0;
    const song = { getAttribute: a => ({ 'data-go': 'lb2Page-s1' })[a] || null };
    click(song, target);
    check('a song\'s line goes to its page at once', timers.length === 1 && timers[0].ms === 0);
  } catch (e) { check('the contents\' tap could be run', false, e.stack); }
  const ren = fn('_lb2StartItemRename');
  check('a reading\'s new name is a reference: looked up, and put back as it was when it fails',
    /if \(isRead\) \{/.test(ren) && /lbdSetReading\(itemId, t\)\.then\(function\(ok\) \{/.test(ren) && /lbl\.textContent = was;/.test(ren));
  check('...any other part\'s is its title, one Undo', /_lbdChange\(function\(\) \{\s*var x = _lbdItem\(itemId\);\s*if \(!x \|\| x\.title === t\) return false;\s*x\.title = t;/.test(ren));
  check('the book\'s click goes to the pen, Add a reading and the line before the section\'s rename',
    /var ipen = t\.closest && t\.closest\('\.lb2-idx-iren'\);/.test(fn('_lb2OnClick')) && /lb2AddReading\(addr\)/.test(fn('_lb2OnClick')) &&
    /_lb2ItemClick\(irow, t\)/.test(fn('_lb2OnClick')));
  check('read only (full screen) shows no pens or Add a reading; print leaves them out',
    has(/\.lb2-locked \.lb2-idx-iren, \.lb2-locked \.lb2-idx-addread \{ display: none; \}/) &&
    /var built = _ldocPrintHtml\(m\)/.test(fn('_ldocPages')) && /h \+= _ldocOvHtml\(m\);/.test(fn('_ldocPrintHtml')) &&
    !/lb2-idx-iren|lb2-idx-addread|lb2-idx-ren/.test(fn('_ldocOvHtml')));
  check('the Roster is written through the Liturgy page\'s own store, and read back',
    /setReading: function\(iso, role, ref\) \{/.test(SRC) && /return SBQ_READINGS\.setReference\(iso, idx, want\)\.then/.test(SRC) &&
    /throw new Error\('the Roster did not keep it'\)/.test(SRC));

  // ---------------------------------------------------------- 5. the log's files
  console.log('\n5. A file per sitting, saved over; the first one "before"');
  let L = null;
  try {
    L = new Function(fn('_ologData') + fn('_ologPlan') + 'var _OLOG_TPL = ' + (SRC.match(/var _OLOG_TPL = (\[[^\]]*\]);/) || [, '[]'])[1] + ';' +
      '\nreturn { data: _ologData, plan: _ologPlan };')();
  } catch (e) { check('the log\'s pure helpers could be built', false, e.message); }
  if (L) {
    const d = L.data({ title: 'Service', type: 'special', serviceDate: 'Dec 24', template: { sectionLayout: [{ id: 's' }], projectionVersions: [1], serviceNotes: 'n', useBefore: { x: 1 } } }, [{ id: 'i' }]);
    check('a file keeps the liturgy\'s template keys and the items, never the projection versions or Use\'s snapshot',
      JSON.stringify(Object.keys(d.template).sort()) === '["sectionLayout","serviceNotes"]' && d.items.length === 1 && d.type === 'special' && d.v === 1);
    const G = 30 * 60000;
    check('my file, the newest, edited within half an hour: saved over',
      L.plan({ id: 'f1', at: 1000 }, { id: 'f1' }, 1000 + G - 1, G) === 'over');
    check('...after a half-hour break, after someone else\'s file, or with mine deleted: a new file',
      L.plan({ id: 'f1', at: 1000 }, { id: 'f1' }, 1000 + G + 1, G) === 'new' && L.plan({ id: 'f1', at: 1000 }, { id: 'f2' }, 2000, G) === 'new' &&
      L.plan({ id: 'f1', at: 1000 }, null, 2000, G) === 'new' && L.plan(null, { id: 'f1' }, 2000, G) === 'new');
  }
  // The write, against a stand-in table.
  function fakeSb(T) {
    function q(table) {
      const st = { table: table, op: 'select', filters: [], neq: [], order: null, limit: null, row: null, patch: null, sel: false };
      const api = {
        select() { st.sel = true; return api; },
        insert(row) { st.op = 'insert'; st.row = row; return api; },
        update(p) { st.op = 'update'; st.patch = p; return api; },
        delete() { st.op = 'delete'; return api; },
        eq(k, v) { st.filters.push([k, v]); return api; },
        neq(k, v) { st.neq.push([k, v]); return api; },
        order(k, o) { st.order = [k, o]; return api; },
        limit(n) { st.limit = n; return api; },
        maybeSingle() { st.single = true; return api; },
        then(res, rej) { return Promise.resolve(run(st)).then(res, rej); }
      };
      return api;
    }
    function match(r, st) { return st.filters.every(f => r[f[0]] === f[1]) && st.neq.every(f => r[f[0]] !== f[1]); }
    function run(st) {
      if (T.missing) return { error: { code: 'PGRST205', message: 'Could not find the table public.order_logs' } };
      T.calls.push(st.op);
      if (st.op === 'insert') { const r = Object.assign({}, st.row, { saved_at: ++T.clock }); T.rows.push(r); return { data: [{ id: r.id }] }; }
      if (st.op === 'update') {
        const hit = T.rows.filter(r => match(r, st));
        hit.forEach(r => { if (st.patch.data !== undefined && JSON.stringify(st.patch.data) !== JSON.stringify(r.data)) r.saved_at = ++T.clock; Object.assign(r, st.patch); });
        return { data: hit.map(r => ({ id: r.id, name: r.name, saved_at: r.saved_at })) };
      }
      if (st.op === 'delete') { const hit = T.rows.filter(r => match(r, st)); T.rows = T.rows.filter(r => !match(r, st)); return { data: hit.map(r => ({ id: r.id })) }; }
      let rows = T.rows.filter(r => match(r, st)).slice().sort((a, b) => b.saved_at - a.saved_at);
      if (st.limit) rows = rows.slice(0, st.limit);
      return { data: st.single ? (rows[0] || null) : rows };
    }
    return { from: q };
  }
  function logWorld(T) {
    const store = {};
    const env = {
      T: T,
      // What the database holds after the save (gotcha 205): none by default,
      // so a read fails and the file is this device's copy, as before.
      SBQ: { _sb: () => fakeSb(T), loadOrder: id => T.stored ? Promise.resolve(T.stored) : Promise.reject(new Error('offline')) },
      localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
      lhcJsonSame: (a, b) => JSON.stringify(a) === JSON.stringify(b),
      _sbmMe: () => (T.me ? { name: T.me } : null),
      console: { warn: () => {} },
      Date: { now: () => T.now }
    };
    const names = Object.keys(env);
    return new Function(names.join(','),
      'var _OLOG_GAP = 30 * 60 * 1000, _OLOG_WAIT = 20000; var _OLOG_TPL = ["sectionLayout"];' +
      'var _ologOk = null, _ologBase = {}, _ologLast = {}, _ologTimer = {}, _ologNextName = {}, _ologQ = {}, _ologUI = null;' +
      'function _ologRedraw() {}' +
      ['_ologData', '_ologPlan', '_ologSits', '_ologSitSet', '_ologDev', '_ologWho', '_ologWhere', '_ologAutoName', '_ologSb', '_ologMissing', '_ologProbe',
        '_ologNoteLoaded', '_ologStored', '_ologWrite', '_ologWriteNow', '_ologInsert', '_ologNew', '_ologList'].map(fn).join('\n') +
      '\nreturn { base: _ologNoteLoaded, last: function(id, d) { _ologLast[id] = d; }, write: _ologWrite, list: _ologList, next: function(id, n) { _ologNextName[id] = n; }, sitClear: function(id) { _ologSitSet(id, null); } };'
    ).apply(null, names.map(n => env[n]));
  }
  try {
    const T = { rows: [], calls: [], clock: 0, now: 1e9, me: 'Jermaine' };
    const LG = logWorld(T);
    LG.base({ id: 'o1', title: 'S', type: 'traditional', template: { sectionLayout: [{ id: 'a' }] } }, [{ id: 'x', title: 'old' }]);
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'new' }] });
    await LG.write('o1');
    check('the first write keeps the order as it was before the log began, then this sitting\'s file',
      T.rows.length === 2 && T.rows[0].kind === 'before' && T.rows[0].name === 'As it was before the log began' &&
      T.rows[0].data.items[0].title === 'old' && T.rows[1].kind === 'auto' && T.rows[1].name === 'Edits by Jermaine' && T.rows[1].saved_by === 'Jermaine',
      JSON.stringify(T.rows.map(r => [r.kind, r.name])));
    const firstTime = T.rows[1].saved_at;
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'newer' }] });
    T.now += 60000;
    await LG.write('o1');
    check('the next save of the sitting saves over it: the same file and name, a later time',
      T.rows.length === 2 && T.rows[1].data.items[0].title === 'newer' && T.rows[1].name === 'Edits by Jermaine' && T.rows[1].saved_at > firstTime);
    T.rows.push({ id: 'other', order_id: 'o1', name: 'Edits by Ada', kind: 'auto', saved_at: ++T.clock, data: {} });
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'mine again' }] });
    T.now += 60000;
    await LG.write('o1');
    check('someone else has edited since: a new file, the other person\'s left as it was',
      T.rows.length === 4 && T.rows[3].data.items[0].title === 'mine again' && T.rows[2].name === 'Edits by Ada');
    T.rows.push({ id: 'man', order_id: 'o1', name: 'Before the pastor', kind: 'manual', saved_at: ++T.clock, data: {} });
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'still mine' }] });
    T.now += 60000;
    await LG.write('o1');
    check('...a copy saved by hand does not break the sitting: it is still saved over',
      T.rows.length === 5 && T.rows[3].data.items[0].title === 'still mine');
    T.now += 31 * 60000;
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'after a break' }] });
    await LG.write('o1');
    check('...after a half-hour break, a new file', T.rows.length === 6 && T.rows[5].data.items[0].title === 'after a break');
    LG.sitClear('o1');
    LG.next('o1', 'Restored “Edits by Ada”');
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'restored' }] });
    await LG.write('o1');
    check('a restore ends the sitting: the next file is named for what was restored',
      T.rows.length === 7 && T.rows[6].name === 'Restored “Edits by Ada”' && T.rows[6].kind === 'auto');
    const list = await LG.list('o1');
    check('the list is newest first, without the files\' words', list[0].name === 'Restored “Edits by Ada”' && list.length === 7);
    // A stale copy's file (gotcha 205): what the DATABASE holds is filed, not
    // this device's copy, which may be hours old.
    T.stored = { order: { id: 'o1', title: 'S', type: 'traditional', template: { sectionLayout: [{ id: 'a' }, { id: 'b' }] } },
                 items: [{ id: 'x', title: 'as stored' }, { id: 'y', title: 'added on another device' }] };
    T.now += 60000;
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'my old copy' }] });
    await LG.write('o1');
    const filed = T.rows[T.rows.length - 1].data;
    check('a file holds what the database stored after the save, not this device\'s copy',
      filed.items.length === 2 && filed.items[0].title === 'as stored' && filed.items[1].title === 'added on another device' &&
      filed.template.sectionLayout.length === 2, JSON.stringify(filed));
    T.stored = null;
    T.now += 60000;
    LG.last('o1', { v: 1, items: [{ id: 'x', title: 'read failed' }] });
    await LG.write('o1');
    check('...and a read that fails files this device\'s copy, as before', T.rows[T.rows.length - 1].data.items[0].title === 'read failed');
    const T2 = { rows: [], calls: [], clock: 0, now: 1e9, missing: true };
    const L2 = logWorld(T2);
    L2.last('o2', { v: 1, items: [] });
    const r2 = await L2.write('o2');
    const l2 = await L2.list('o2');
    check('until the migration is run nothing is written, and the list says so (null)', r2 === null && T2.rows.length === 0 && l2 === null);
  } catch (e) { check('the log could be written', false, e.stack); }
  check('a save the log keeps is one with items (or one allowed to empty the order); the write waits 20 seconds after a run',
    /if \(!\(payload\.items && payload\.items\.length\) && !payload\.allowEmptyItems\) return;/.test(fn('_ologAfterSave')) &&
    /setTimeout\(function\(\) \{ _ologWrite\(id\); \}, _OLOG_WAIT\);/.test(fn('_ologAfterSave')));
  check('a hidden page writes what is waiting at once', has(/document\.addEventListener\('visibilitychange', function\(\) \{ if \(document\.visibilityState === 'hidden'\) _ologFlushAll\(\); \}\);/));

  // ---------------------------------------------------------- 6. diff and outline
  console.log('\n6. What restoring changes, and the outline of a version (pure)');
  let D = null;
  try {
    D = new Function('var orderStructures = { traditional: [{ title: "1. Gathering" }, { title: "2. Readings" }] };' + READ +
      ['_woSectionsOf', '_ologIsSong', '_ologSongSecs', '_ologPartTitle', '_ologWords', '_ologOutline', '_ologDiff', '_ologVerReadings',
        '_ologReadsNote', '_ologRosterPlan'].map(fn).join('\n') +
      '\nreturn { outline: _ologOutline, diff: _ologDiff, ver: _ologVerReadings, note: _ologReadsNote, plan: _ologRosterPlan };')();
  } catch (e) { check('the diff could be built', false, e.message); }
  if (D) {
    const ver = { type: 'special', template: { sectionLayout: [{ id: 'g', title: 'Gathering' }, { id: 'c', title: 'Confession' }, { id: 'r', title: 'Readings' }] }, items: [
      { id: 'L1', itemType: 'liturgy', sectionId: 'g', title: 'Call to Worship', slides: [{ content: 'L: Come' }] },
      { id: 'L2', itemType: 'liturgy', sectionId: 'c', title: 'Confession', slides: [{ content: 'C: We confess' }] },
      { id: 'R1', itemType: 'scripture', sectionId: 'r', title: 'John 1:1-14', content: { subLabel: 'Gospel' } },
      { id: 'S1', itemType: 'song', title: 'O Come', sectionId: 'g', customizations: { serviceSections: ['g'] } },
      { id: 'S2', itemType: 'song', title: 'Silent Night', sectionId: '', customizations: { serviceSections: [] } }] };
    const cur = { type: 'special', template: { sectionLayout: [{ id: 'r', title: 'Readings' }, { id: 'g', title: 'Welcome' }] }, items: [
      { id: 'L1', itemType: 'liturgy', sectionId: 'g', title: 'Call to Worship', slides: [{ content: 'L: Come now' }] },
      { id: 'T9', itemType: 'content', sectionId: 'g', content: { text: 'Announcements today' } },
      { id: 'R1', itemType: 'scripture', sectionId: 'r', title: 'John 1:1-14', content: { subLabel: 'Gospel' } },
      { id: 'S1', itemType: 'song', title: 'O Come', sectionId: 'r', customizations: { serviceSections: ['r'] } },
      { id: 'S3', itemType: 'song', title: 'Joy', sectionId: 'g', customizations: { serviceSections: ['g'] } }] };
    const out = D.outline(ver);
    check('the outline: each section with its songs first, then its parts; the songs in no section last',
      out.map(s => s.title).join('|') === 'Gathering|Confession|Readings|Songs in no section' &&
      out[0].parts.map(p => p.kind + ':' + p.title).join(',') === 'song:O Come,liturgy:Call to Worship' && out[3].parts[0].title === 'Silent Night');
    check('a version with no sections of its own reads its type\'s, numbering taken off',
      D.outline({ type: 'traditional', template: {}, items: [] }).map(s => s.title).join('|') === 'Gathering|Readings');
    const dt = D.diff(cur, ver).map(x => x.k + ':' + x.t);
    const want = ['back:The section “Confession” comes back', 'name:The section “Welcome” is called “Gathering” again',
      'move:The sections go back to the order they were in', 'words:The words of “Call to Worship” go back', 'back:“Confession” comes back',
      'go:“Announcements today” goes', 'back:The song “Silent Night” comes back', 'move:The song “O Come” goes back to its place', 'go:The song “Joy” goes'];
    check('what restoring changes: sections back, renamed and reordered; words; parts and songs back, moved and gone',
      want.every(w => dt.indexOf(w) !== -1) && dt.length === want.length, dt.join(' | '));
    check('...and nothing, for the same liturgy', D.diff(ver, JSON.parse(JSON.stringify(ver))).length === 0);
    const vr = D.ver({ template: { rosterReadings: { gospel: 'John 1 :1-14' }, rosterReadingTitles: { gospel: 'John 1:1–14' } },
      items: [{ itemType: 'scripture', title: 'John 1:1–14', content: { reference: 'John 1:1–14', subLabel: 'Gospel Reading' } }] });
    check('a version\'s reading is the Roster\'s own wording when it noted taking it', vr.gospel === 'John 1 :1-14');
    const pl = D.plan({ gospel: 'John 1:1-14', psalm: 'Psalm 96' }, { gospel: 'John 1:1-5', psalm: 'Psalms 96', reading1: 'Isaiah 9:2-7', reading2: 'none' });
    check('a restore puts the version\'s readings onto the Roster where they differ, and notes the Roster\'s others as had',
      JSON.stringify(pl.put) === '[{"role":"gospel","ref":"John 1:1-14"}]' && JSON.stringify(pl.note) === '{"reading1":"Isaiah 9:2-7"}');
    check('a restore says nothing of the Roster when the readings are the same, however written', D.note({ psalm: 'Psalm 96' }, { psalm: 'Psalms 96' }) === '');
    check('...says a version\'s own reading goes onto the Roster', D.note({ gospel: 'John 1:1-14' }, { gospel: 'John 1:1-5' }) === 'John 1:1-14 goes onto the Roster too.');
    check('...and that a reading the version lacks stays on the Roster, left out of this order only',
      D.note({}, { gospel: 'John 1:1-5', psalm: 'Psalm 96' }) === 'The Roster keeps its Psalm and Gospel; this order leaves them out.', D.note({}, { gospel: 'John 1:1-5', psalm: 'Psalm 96' }));
  }

  // ---------------------------------------------------------- 7. a restore
  console.log('\n7. A restore: the songs\' places, not their words; the Roster\'s readings');
  try {
    const W = { cleared: {}, taken: { S1: true } };
    const curSong = { id: 'S1', title: 'O Come', lyrics: 'NEW KEY WORDS', transposeSteps: 3, serviceSections: [], sectionId: '' };
    const gone = { id: 'S3', title: 'Joy', lyrics: 'x', serviceSections: ['g'] };
    W.order = { id: 'o1', type: 'special', sectionLayout: [{ id: 'g' }], template: { serviceNotes: 'now', useBefore: { snap: 1 }, rosterReadings: { gospel: 'John 1:1-5' } },
      allItems: [{ id: 'T9', itemType: 'content', sectionId: 'g' }] };
    let songs = [curSong, gone];
    // This device saw every part (a load notes them), and some went since.
    W.SBQ = { _knownItems: { o1: { L1: true, R1: true, S1: true, S2: true, S3: true, T9: true } } };
    const env = {
      W: W,
      SBQ: W.SBQ,
      _lbdChange: f => f() !== false,
      _absorbOrderItem: (it, sc) => sc.songs.push({ id: it.id, title: it.title, lyrics: (it.customizations || {}).customLyrics || '', serviceSections: (it.customizations || {}).serviceSections || [], sectionId: it.sectionId }),
      getSongs: () => songs, setSongs: v => { songs = v; }
    };
    const names = Object.keys(env);
    const apply = new Function(names.join(','),
      'var currentOrderData = W.order, _woUserClearedTypes = W.cleared, _woSongsTakenOutOfSections = W.taken, currentOrderType = "special";' +
      'var _OLOG_TPL = ["sectionLayout", "clearedSections", "serviceNotes", "serviceNotesFrom", "medleys", "serviceLiturgy", "rosterReadings", "rosterReadingTitles"];' +
      'var songOrderSections;' + READ + fn('_ologIsSong') + fn('_woForgetSeen') +
      fn('_ologApply').replace('function _ologApply(data, rost) {', 'function _ologApply(data, rost) { songOrderSections = getSongs();').replace(/return _lbdChange\(function\(\) \{/, 'var _r = _lbdChange(function() {').replace(/\n  \}\r?$/, '\n    setSongs(songOrderSections); return _r;\n  }') +
      '\nreturn _ologApply;').apply(null, names.map(n => env[n]));
    const ver = { type: 'traditional', template: { sectionLayout: [{ id: 'g', title: 'Gathering' }, { id: 'r', title: 'Readings' }], serviceNotes: 'then',
      rosterReadings: { gospel: 'John 1:1-14' } }, items: [
      { id: 'L1', itemType: 'liturgy', sectionId: 'g', title: 'Call', slides: [] },
      { id: 'R1', itemType: 'scripture', sectionId: 'r', title: 'John 1:1–14', content: { subLabel: 'Gospel Reading' } },
      { id: 'S1', itemType: 'song', title: 'O Come', sectionId: 'g', customizations: { serviceSections: ['g'], customLyrics: 'OLD WORDS', liturgistNotes: 'slowly' } },
      { id: 'S2', itemType: 'song', title: 'Silent Night', sectionId: 'r', customizations: { serviceSections: ['r'], customLyrics: 'Silent night' } }] };
    const ok = apply(ver, { note: { reading1: 'Isaiah 9:2-7' }, put: [{ role: 'gospel', ref: 'John 1:1-14' }] });
    check('the sections, parts and notes are the version\'s; the order\'s kind too',
      ok === true && W.order.sectionLayout.length === 2 && W.order.allItems.map(x => x.id).join() === 'L1,R1' &&
      W.order.template.serviceNotes === 'then' && W.order.type === 'traditional', JSON.stringify({ ok: ok, lay: W.order.sectionLayout, items: W.order.allItems.map(x => x.id), t: W.order.type }));
    const s1 = songs.filter(s => s.id === 'S1')[0];
    check('a song still in the order goes back to its place with the music team\'s key and words, and is no longer waiting',
      s1 === curSong && s1.lyrics === 'NEW KEY WORDS' && s1.transposeSteps === 3 && s1.serviceSections.join() === 'g' && s1.liturgistNotes === 'slowly' && !W.taken.S1);
    check('a song taken out since comes back as it was logged; one added since goes',
      songs.map(s => s.id).join() === 'S1,S2' && songs[1].lyrics === 'Silent night', JSON.stringify(songs));
    check('a kind of part the version did not have may be cleared by the save', W.cleared.content === true && !W.cleared.song);
    check('Use\'s snapshot stays; the readings are noted as the Roster has them now',
      W.order.template.useBefore && W.order.template.useBefore.snap === 1 &&
      W.order.template.rosterReadings.gospel === 'John 1:1-14' && W.order.template.rosterReadings.reading1 === 'Isaiah 9:2-7' &&
      W.order.template.rosterReadingTitles.gospel === 'John 1:1–14');
    const seen = W.SBQ._knownItems.o1;
    check('what the version brings back is forgotten as seen, or the save would take it for another device\'s deletion and skip it (gotcha 206)',
      !seen.L1 && !seen.R1 && !seen.S2 && seen.S1 && seen.T9 && seen.S3, JSON.stringify(seen));
  } catch (e) { check('the restore could be run', false, e.stack); }
  const rs = fn('_ologRestore');
  check('a restore asks first, saves, keeps the liturgy as it is now in the log, and only then puts the version back',
    /window\.lhcAskToast\(\{ title: 'Restore “' \+ name/.test(rs) && /return _ologSavedNow\(\)\.then\(function\(\) \{(?:\s*\/\/[^\n]*)*\s*(?:if \(!_ologLast\[o\.id\]\) \{[^\n]*\}\s*)?return _ologWrite\(o\.id\);/.test(rs) &&
    /if \(!kept\) throw _woSayErr\('Could not keep the liturgy as it is now in the log, so nothing was restored\.'\);/.test(rs) &&
    /_ologSitSet\(o\.id, null\);\s*_ologNextName\[o\.id\] = 'Restored “' \+ name \+ '”';/.test(rs) &&
    /_ologRosterBack\(o, data\)\.then/.test(rs) && /onAction: lbdUndo/.test(rs));
  check('...never with LCD Projection in the page (its schedule is what a save reads)', /if \(_woLcdInPage\(\)\) \{ showToast\('Close LCD Projection first/.test(rs));
  check('Save over asks, saves, and writes the liturgy as it is now into that file, keeping its name',
    /window\.lhcAskToast\(\{ title: 'Save over “'/.test(fn('_ologSaveOver')) && /\.update\(\{ data: data, saved_by: _ologWho\(\) \}\)\.eq\('id', row\.id\)/.test(fn('_ologSaveOver')));
  check('Save a copy now asks a name and keeps a file saved by hand', /'manual', data, who\)/.test(fn('_ologSaveNow')) && /window\.customPrompt\('Save a copy now'/.test(fn('_ologSaveNow')));
  check('a rename writes the name alone and reads it back; a delete asks in the app\'s own look and reads back what went',
    /\.update\(\{ name: name \}\)\.eq\('id', id\)\.select\('id,name'\)/.test(fn('_ologRename')) && /r\.data\[0\]\.name !== name/.test(fn('_ologRename')) &&
    /window\.lhcAskDelete\(\{ title: 'Delete this log file\?'/.test(fn('_ologDelete')) && /\.delete\(\)\.eq\('id', id\)\.select\('id'\)/.test(fn('_ologDelete')));

  // ---------------------------------------------------------- 8. wiring
  console.log('\n8. The window, the ribbon, the hooks and the migration');
  check('the ribbon has Log beside Export; the Builder\'s More and the Liturgy Book\'s More open it too',
    /b\('menu-export'[^\n]*\n\s*b\('log', 'fa-solid fa-clock-rotate-left', 'Log',/.test(fn('_lbdRibbonHtml')) && has(/case 'log': lbdLog\(\); break;/) &&
    /label: 'Change log: past versions', icon: 'fa-solid fa-clock-rotate-left', run: lbdLog/.test(fn('_lbdOpenMoreMenu')) &&
    /label: 'Change log: past versions', icon: 'fa-solid fa-clock-rotate-left', run: lbdLog/.test(fn('lb2More')));
  check('the ribbon\'s Liturgy Book icon is a real tag again (it was <i="...">, so no icon drew)',
    !has(/<i="fa/) && /'<i class="fa-solid fa-book-bookmark" aria-hidden="true"><\/i><span>Liturgy Book<\/span><\/button>'/.test(fn('_lbdRibbonHtml')));
  check('every save the editor makes is handed to the log; every order it loads is its first file',
    /currentOrderData\.lastEdited = result\.lastEdited;\s*\/\/ The change log keeps what this save stored \(2026-12-09\)\.\s*_ologAfterSave\(result\.id, orderPayload\);/.test(fn('saveCurrentOrder')) &&
    has(/SBQ\._tplNote\(result\.order\.id, result\.order\.template\);[^\n]*\n\s*_ologNoteLoaded\(result\.order, result\.items \|\| \[\]\);/));
  check('the window is over the Liturgy Book and under the app\'s questions; a phone gets a sheet from below',
    has(/\.olog-bd \{ position: fixed; inset: 0; z-index: 3600;/) && has(/@media \(max-width: 640px\) \{\s*\.olog-bd \{ align-items: flex-end; padding: 0; \}/));
  check('until the migration is run the window says which file to run', /migrations\/2026-12-09_order_logs\.sql<\/b> in the SQL editor/.test(fn('_ologListHtml')));
  check('the window names who is editing, and offers to give or change the name the files carry',
    /'You are <b>' \+ _lbdEsc\(who\) \+ '<\/b>'/.test(fn('_ologListHtml')) && /data-olog="me"/.test(fn('_ologListHtml')) &&
    /localStorage\.setItem\('lhc_sbm_me', JSON\.stringify\(\{ name: name \}\)\);/.test(fn('_ologMe')) && /_sbmPrefsNamed\(was, _sbmMe\(\)\)/.test(fn('_ologMe')));
  check('an open file shows what restoring changes, and its outline; Restore is off when it is the same',
    /_ologDiff\(_ologNowData\(\), U\.data\)/.test(fn('_ologFileHtml')) && /_ologOutline\(U\.data\)/.test(fn('_ologFileHtml')) &&
    /data-olog="restore"' \+ \(same \? ' disabled' : ''\)/.test(fn('_ologFileHtml')));
  const mig = fs.existsSync(MIG) ? fs.readFileSync(MIG, 'utf8') : '';
  check('the migration makes order_logs with its index, the database\'s clock and the app\'s open policy',
    /create table if not exists public\.order_logs/.test(mig) && /data\s+jsonb not null/.test(mig) &&
    /idx_order_logs_order on public\.order_logs \(order_id, saved_at desc\)/.test(mig) &&
    /elsif new\.data is distinct from old\.data then\s*new\.saved_at := now\(\);/.test(mig) &&
    /before insert or update on public\.order_logs/.test(mig) && /enable row level security/.test(mig) && /for all\s*using \(true\)\s*with check \(true\)/.test(mig));
  // A file says WHERE its edits were made, so a reorder done on the LCD rail
// can be told from one done in the Builder (the operator, 2026-12-15: "The
// liturgy builder will be able to pickup where the change came from in the
// log"). Asked at save time, like _lbdMarkTyping: it is a reading of what is
// on screen, so it needs no state to keep in step.
check('a file is named for the surface its edits were made on',
  /return where \? \(name \+ ' in ' \+ where\) : name;/.test(fn('_ologAutoName')) &&
  /_ologAutoName\(who, where\)/.test(fn('_ologNew')));
check('...which is read off the screen, LCD Projection before the Builder behind it',
  /_woLcdInPage\(\)\) return 'LCD Projection';/.test(fn('_ologWhere')) &&
  fn('_ologWhere').indexOf("_lb2Open") < fn('_ologWhere').indexOf("_lbdIsActive"));
check('...and the write asks for it',
  /var where = _ologWhere\(\);/.test(fn('_ologWriteNow')));
check('a change of surface starts a new file, rather than filing the sitting under the first',
  /if \(where !== undefined && \(sit\.where \|\| ''\) !== \(where \|\| ''\)\) return 'new';/.test(fn('_ologPlan')) &&
  /_ologPlan\(sit, latest, Date\.now\(\), _OLOG_GAP, where\)/.test(fn('_ologWriteNow')));
check('...and the sitting remembers it',
  /_ologSitSet\(id, \{ id: fid, at: Date\.now\(\), where: where \}\)/.test(fn('_ologNew')));

check('WO hands the log and the readings out', /lbdLog: lbdLog, lbdLogClose: lbdLogClose, lbdSetReading: lbdSetReading, lbdAddReading: lbdAddReading,/.test(SRC));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) process.exit(fail > 0 ? 0 : 1);
  process.exit(fail > 0 ? 1 : 0);
})();
