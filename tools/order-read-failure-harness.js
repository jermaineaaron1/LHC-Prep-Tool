'use strict';
// A failed read of an order's items is never taken for an empty order
// (gotcha 169).
//
// 2026-12-15: every item of the 25 Dec service -- 8 songs, 25 liturgy parts,
// 3 readings -- was deleted between 05:01 and about 06:50 UTC, by a save, with
// no change-log entry. The chain, read in the code:
//   1. SBQ.loadOrder read the order row and its items side by side and never
//      looked at the items read's error: a read that failed (on a slow
//      connection the item list, every slide's words, is the read that times
//      out -- the worker gives a database read six seconds) came back as an
//      order with no items, and no error.
//   2. The live sync (_orderSyncTick, every 4 s) saw every item "removed" on
//      two readings in a row and took them all off the screen.
//   3. The next save saw nothing collected, nothing on screen and nothing in
//      its snapshot, said the order really was empty (allowEmptyItems), and
//      SBQ.saveOrder pruned every stored row this device had seen.
// Each link is closed here: loadOrder rejects a failed read; the sync never
// takes every item off at once; and a save may claim the order is empty only
// when the operator took something out this session.
//
// USAGE
//   node tools/order-read-failure-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8');

let passes = 0, failures = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function section(t) { console.log('\n' + t); }

// From a line starting `start` to the line that closes it at the same indent.
function sliceAt(start, indent) {
  const i = SRC.indexOf(start);
  if (i < 0) return '';
  const end = new RegExp('\\r?\\n' + indent + '\\}[,;]?\\r?\\n', 'g');
  end.lastIndex = i;
  const m = end.exec(SRC);
  return m ? SRC.slice(i, m.index + m[0].length) : '';
}
function fn(name) { return sliceAt('  function ' + name + '(', '  '); }

(async () => {
  // ------------------------------------------------------------------ 1
  section('1. SBQ.loadOrder: a read of the items that failed is an error, not an empty order');
  const lo = sliceAt('  loadOrder: function(id) {', '  ');
  fixPresent('loadOrder is there', !!lo);
  const SBQ = { _noteSeenEdit() {}, _noteStored() {}, _noteRead() {}, _orderFromRow: (r) => ({ id: r.id }), _itemFromRow: (r) => ({ id: r.id }) };
  const make = (orders, items) => {
    const sb = { from: (t) => ({ select: () => {
      const q = { eq: () => q, order: () => Promise.resolve(items), maybeSingle: () => Promise.resolve(orders) };
      return t === 'orders' ? q : q;
    } }) };
    SBQ._sb = () => sb;
    try { return new Function('SBQ', 'return {' + lo.replace(/,\s*$/, '') + '}.loadOrder;')(SBQ); } catch (e) { return null; }
  };
  const run = async (orders, items) => { const f = make(orders, items); if (!f) return 'no function'; try { const r = await f('order_1'); return { items: r.items.map((x) => x.id) }; } catch (e) { return { error: e.message, unread: !!e.itemsUnread }; } };
  const ORD = { data: { id: 'order_1', last_edited: 'x' }, error: null };
  const failed = await run(ORD, { data: null, error: { message: 'TypeError: Failed to fetch' } });
  fixPresent('a read that failed rejects, and says so', failed && failed.unread === true && /items/.test(failed.error || '') && /Failed to fetch/.test(failed.error || ''));
  const nulled = await run(ORD, { data: null, error: null });
  fixPresent('...and so does an answer with no list at all', nulled && nulled.unread === true);
  check('an order that really has no items is read as one', await run(ORD, { data: [], error: null }), { items: [] });
  check('an order with items is read as before', await run(ORD, { data: [{ id: 'a' }, { id: 'b' }], error: null }), { items: ['a', 'b'] });
  check('an order that is gone is still "not found"', (await run({ data: null, error: null }, { data: [], error: null })).error, 'Order not found: order_1');

  // ------------------------------------------------------------------ 2
  section('2. The live sync never takes every item off the screen at once');
  const ag = fn('_orderSyncAllGone');
  fixPresent('_orderSyncAllGone is there', !!ag);
  if (ag) {
    const f = new Function(ag + '\nreturn _orderSyncAllGone;')();
    check('every item gone at once is not trusted; anything else is', [f(36, 0), f(36, 35), f(0, 0), f(3, 3), f(1, 0)], [true, false, false, false, true]);
  }
  const tick = fn('_orderSyncTick');
  fixPresent('the sync asks it after its baseline and before it works out what was removed',
    /if \(!seen\) \{ _orderSyncSeen\[oid\] = live; return; \}\r?\n(?:\s*\/\/[^\n]*\r?\n)*\s*if \(_orderSyncAllGone\(Object\.keys\(seen\)\.length, Object\.keys\(live\)\.length\)\) \{ _orderSyncPending = null; return; \}\r?\n[^]*var removed = /.test(tick));
  fixPresent('...and a failed read still lets the sync try again (its catch frees it)', /\}\)\.catch\(function\(\) \{ _orderSyncBusy = false; \}\);/.test(tick));

  // ------------------------------------------------------------------ 3
  section('3. A save may claim the order is empty only when the operator emptied it');
  const mc = fn('_woMayClaimEmpty');
  fixPresent('_woMayClaimEmpty is there', !!mc);
  if (mc) {
    const f = new Function(mc + '\nreturn _woMayClaimEmpty;')();
    check('an empty screen nobody emptied is no permission', f(0, true, 0, 0, {}), false);
    check('...the operator took something out: it is', f(0, true, 0, 0, { song: true }), true);
    check('...a kind noted false is not a removal', f(0, true, 0, 0, { song: false }), false);
    check('the old evidence still has to agree', [f(1, true, 0, 0, { song: true }), f(0, false, 0, 0, { song: true }), f(0, true, 2, 0, { song: true }), f(0, true, 0, 5, { song: true })], [false, false, false, false]);
  }
  fixPresent('saveCurrentOrder asks it, with what the remove buttons noted',
    /var _allowEmptyItems = _woMayClaimEmpty\(items\.length, _serviceSectionsVisible,\s*_domContentCount, _snapshotItemCount, _woUserClearedTypes\);/.test(SRC));
  fixPresent('...and what it decides is what goes to SBQ.saveOrder', /allowEmptyItems: _allowEmptyItems,/.test(SRC));

  // ------------------------------------------------------------------ 4
  section('4. Restore brings back an order that is completely empty');
  const rs = fn('_ologRestore');
  fixPresent('_ologRestore is there', !!rs);
  const restoreRun = async (empty) => {
    const log = [], sits = [], writeSaw = [];
    const O = { id: 'order_1' };
    const env = {
      _ologUI: { open: { name: 'Edits', saved_at: 'x' }, data: { items: [1] }, orderId: 'order_1' },
      currentOrderData: O, _woLcdInPage: () => false,
      window: { lhcAskToast: () => Promise.resolve(true) },
      lbdLogClose: () => {}, showToast: (m, k) => log.push((k || '') + ' ' + m),
      _ologSavedNow: () => Promise.resolve(null),
      _ologLast: empty ? {} : { order_1: { items: [1] } },
      _ologNowData: () => ({ items: [] }),
      _ologSitSet: (id, v) => sits.push([id, v]),
      _ologWrite: (id) => { writeSaw.push(sits.length); return Promise.resolve(env._ologLast[id] ? 'olog-new' : null); },
      _ologNextName: {}, _ologRosterBack: () => Promise.resolve({ put: [], failed: [] }),
      _ologApply: () => { log.push('applied'); return true; },
      _ologWhen: () => 'then', _woSayErr: (m) => { const e = new Error(m); e.say = m; return e; },
      lbdUndo: () => {}, _WO_ROLE_LABEL: {}
    };
    const names = Object.keys(env);
    try { new Function(...names, rs + '\n_ologRestore();')(...names.map((n) => env[n])); } catch (e) { log.push('threw ' + e.message); }
    await new Promise((r) => setTimeout(r, 20));
    return { applied: log.includes('applied'), refused: log.some((l) => /Could not keep/.test(l)), sits, writeSaw, kept: env._ologLast.order_1 };
  };
  if (rs) {
    const e = await restoreRun(true);
    fixPresent('an empty order: its empty version is kept, and the restore goes on', e.applied && !e.refused && !!e.kept && e.kept.items.length === 0);
    fixPresent('...kept as a file of its own: the sitting is let go before it is written, never written over', e.writeSaw[0] === 1 && e.sits[0][0] === 'order_1' && e.sits[0][1] === null);
    const n = await restoreRun(false);
    check('an order with parts restores as before, its own version kept', [n.applied, n.refused, n.kept.items.length], [true, false, 1]);
  }

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
