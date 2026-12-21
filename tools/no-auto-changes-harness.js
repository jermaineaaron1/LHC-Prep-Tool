'use strict';
// Harness for "nothing in a service changes by itself" (gotcha 204). From the
// operator, 2026-12-22: "can you ensure that the liturgy, as well as each of
// the sections and subsections and songs, liturgy, slides, or anything else
// added to the liturgy builder for any given week, will not be wiped out or
// rearranged automatically". Asked, they chose that what used to reach an
// upcoming service by itself waits under "Updates for this service" until
// somebody chooses Update, and that each device is asked once for a name.
//
//   1. The asks: set per kind, Update runs one, Keep as is is kept on the
//      service so nobody is asked again, Update all.
//   2. The Roster's missing readings are asked about, never put in; one
//      somebody took out is not asked about.
//   3. The Prayer of the Day: Keep as is notes it as given.
//   4. Keep as is is merged name by name between devices.
//   5. LCD Projection draws a part's own words: an emptied part stays empty.
//   6. Who's editing? once a session, never under typing, never in the
//      Songbook or the read-only preview.
//   7. The change log files what the database stored.
//
// USAGE
//   node tools/no-auto-changes-harness.js
//   node tools/no-auto-changes-harness.js <file> --expect-broken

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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

(async () => {
  // ---------------------------------------------------------- 1. the asks
  console.log('\n1. Updates for this service: Update, Keep as is, Update all');
  let A = null;
  const W = { saves: 0, toasts: [], ran: [] };
  const order = { id: 'o1', template: {} };
  try {
    A = new Function('W', 'order',
      'var currentOrderData = order, _woAsks = [], document = { getElementById: function() { return null; } };' +
      'function autoSaveOrder() { W.saves++; } function showToast(m) { W.toasts.push(m); } function _woAskPaint() { W.painted = (W.painted || 0) + 1; }' +
      'var console = { warn: function() {} };' +
      ['_woAskHash', '_woAskDeclined', '_woAskSet', '_woAskFor', '_woAskTake', 'woAskUpdate', 'woAskKeep', 'woAskAll'].map(fn).join('\n') +
      '\nreturn { set: _woAskSet, list: function() { return _woAskFor(currentOrderData); }, update: woAskUpdate, keep: woAskKeep, all: woAskAll, hash: _woAskHash, order: function(o) { currentOrderData = o; } };')(W, order);
  } catch (e) { check('the asks could be built', false, e.stack); }
  if (A) {
    const mk = (key, extra) => Object.assign({ key, title: key, run: () => { W.ran.push(key); return 1; } }, extra || {});
    A.set(order, 'follow', [mk('follow|reading1|Isaiah 40:3-5'), mk('follow|psalm|none')]);
    A.set(order, 'prayer', [mk('prayer|2026-12-27|abc', { keep: () => { W.kept = 1; } })]);
    check('each kind is set for its order; nothing is run by being asked', A.list().length === 3 && !W.ran.length && !W.saves);
    A.set(order, 'follow', [mk('follow|psalm|none')]);
    check('asked again, a kind is replaced: what is no longer to be asked goes', A.list().map(a => a.key).join() === 'prayer|2026-12-27|abc,follow|psalm|none');
    await A.update('follow|psalm|none');
    check('Update runs that one, and it is no longer asked', W.ran.join() === 'follow|psalm|none' && A.list().length === 1);
    A.keep('prayer|2026-12-27|abc');
    check('Keep as is: nothing run, its own keep run, noted on the service and saved',
      W.ran.length === 1 && W.kept === 1 && !!order.template.autoDeclined['prayer|2026-12-27|abc'] && W.saves === 1 && A.list().length === 0);
    A.set(order, 'prayer', [mk('prayer|2026-12-27|abc')]);
    check('...and it is not asked again, on this device or any that has the service', A.list().length === 0);
    A.set(order, 'prayer', [mk('prayer|2026-12-27|def')]);
    check('...until what it would put in changes (another prayer is asked about)', A.list().length === 1);
    const other = { id: 'o2', template: {} };
    A.set(other, 'song', [mk('song|c1|x')]);
    check('another service\'s asks are not this one\'s', A.list().length === 1);
    A.set(order, 'fill', [mk('fill|gospel:Mark 1:1-8')]);
    await A.all();
    check('Update all runs every ask of this service, in order', W.ran.slice(1).join() === 'prayer|2026-12-27|def,fill|gospel:Mark 1:1-8' && A.list().length === 0);
    check('the key of a prayer or a song\'s words is short and stable', A.hash('Almighty God') === A.hash('Almighty God') && A.hash('a') !== A.hash('b') && A.hash('x').length < 9);
  }

  // ---------------------------------------------------------- 2. missing readings
  console.log('\n2. The Roster\'s missing readings are asked about, never put in');
  try {
    const R = { asks: null, filled: 0 };
    const o = { id: 'o1', serviceDate: 'Dec 27', template: {} };
    const F = new Function('R', 'o', 'raw', 'have', 'noted', 'sec',
      'var currentOrderData = o, _WO_READ_ROLES = ["reading1", "psalm", "reading2", "gospel"], _WO_ROLE_NAMES = { reading1: "1st Reading", psalm: "Psalm", reading2: "2nd Reading", gospel: "Gospel" };' +
      'function _woFollowHeld() { return "liturgy"; } function _yearForOrder() { return 2026; } function _monthFromDateStr() { return 11; }' +
      'function _woRosterRawFor() { return Promise.resolve(raw); } function _woFollowHave() { return have; } function _woReadingsNoted() { return noted; }' +
      'function _lbdScriptureSection() { return sec; } function fillReadingsFromRoster(opts) { R.filled++; R.opts = opts; return 1; }' +
      'function _woAskSet(oo, kind, list) { R.kind = kind; R.asks = list; }' +
      fn('_woAskFill') + '\nreturn _woAskFill;');
    let f = F(R, o, { reading1: 'Isaiah 61:10-62:3', psalm: 'Psalm 148', gospel: 'Luke 2:22-40', reading2: 'none' }, { reading1: [{ id: 'a' }] }, { psalm: 'Psalm 148' }, { id: 's' });
    await f('liturgy');
    check('one ask for what the service lacks, never a reading it has, one taken out (noted), or one the Roster has none of',
      R.kind === 'fill' && R.asks.length === 1 && R.asks[0].key === 'fill|gospel:Luke 2:22-40' && /Gospel Luke 2:22-40/.test(R.asks[0].text) && R.filled === 0,
      JSON.stringify(R.asks));
    R.asks[0].run();
    check('...its Update fills them in, respecting what was taken out', R.filled === 1 && R.opts && R.opts.auto === true);
    R.asks = null;
    f = F(R, o, { gospel: 'Luke 2:22-40' }, {}, {}, null);
    await f('liturgy');
    check('a service with no section for readings is asked nothing', Array.isArray(R.asks) && R.asks.length === 0);
  } catch (e) { check('the missing readings could be asked', false, e.stack); }

  // ---------------------------------------------------------- 3. the prayer
  console.log('\n3. The Prayer of the Day');
  try {
    const P = { notes: [] };
    const o = { id: 'o1' };
    const F = new Function('P', 'o',
      'var currentOrderData = o;' +
      'function _woAskSet(oo, kind, list) { P.kind = kind; P.asks = list; } function _woAskHash(t) { return "h" + String(t).length; }' +
      'function _woNotePrayer(oo, iso, text) { P.notes.push([iso, text]); } function _woFollowHeld() { return null; } function showToast() {}' +
      fn('_woPrayerAsk') + '\nreturn _woPrayerAsk;')(P, o);
    F(o, { prayer: 'Almighty God, you have poured upon us the new light of your incarnate Word.' }, '2026-12-27', 'Prayer of the Day', 'liturgy');
    check('asked with the words and the part they would replace',
      P.kind === 'prayer' && P.asks.length === 1 && /^prayer\|2026-12-27\|/.test(P.asks[0].key) && /Almighty God/.test(P.asks[0].text) && /“Prayer of the Day”/.test(P.asks[0].text));
    P.asks[0].keep();
    check('Keep as is notes the prayer as given, so the service keeps its own words', P.notes.length === 1 && P.notes[0][0] === '2026-12-27');
  } catch (e) { check('the prayer could be asked', false, e.stack); }

  // ---------------------------------------------------------- 4. merged
  console.log('\n4. Keep as is travels with the service');
  check('autoDeclined is merged name by name, as the other maps are', /autoDeclined: 'map'/.test(SRC));
  check('the writers only ask unless Update was pressed',
    /if \(!allow\) \{ _woAskSet\(o, 'follow'/.test(fn('_woFollow')) &&
    /if \(!allow\) \{ _woPrayerAsk\(order, row, iso, t\.item\.title, 'liturgy'\); return false; \}/.test(fn('_woPrayerIntoData')) &&
    /if \(!allow\) \{ _woPrayerAsk\(order, row, iso, t\.item\.title, 'service'\); return false; \}/.test(fn('_woPrayerIntoLcd')) &&
    /if \(!allow\) \{[\s\S]{0,700}?_woAskSet\(order, 'mend'/.test(fn('_woMendReadings')) &&
    /if \(w != null && !songs\) asks\.push\(_woLibAsk\(currentOrderData, e, w\)\);/.test(fn('_woSyncLibLinks')));
  const tick = fn('_woFollowTick'), auto = fn('_woAutoReadings');
  check('nothing on a timer or on opening puts readings in: no fill, no mend without asking',
    !/fillReadingsFromRoster/.test(tick) && !/fillReadingsFromRoster/.test(auto) && /_woMendReadings\(false\)/.test(auto) && !/then\(_woMendReadings,/.test(auto));

  // The service view carries no "active" class: a test for one hid the notice
  // in the Builder (found in the preview, 2026-12-22).
  try {
    const H = (shown, book) => new Function('document', 'getComputedStyle', '_sbmBookOpen', fn('_woAskHere') + '\nreturn _woAskHere();')(
      { getElementById: () => ({ getClientRects: () => shown ? [1] : [], classList: { contains: () => false } }) },
      () => ({ display: shown ? 'block' : 'none', visibility: 'visible' }), () => book);
    check('the notice shows wherever the service view is on screen, or the Songbook is open', H(true, false) === true && H(false, true) === true && H(false, false) === false);
  } catch (e) { check('the notice\'s place could be tested', false, e.stack); }

  // ---------------------------------------------------------- 5. LCD
  console.log('\n5. LCD Projection draws a part\'s own words');
  check('a stored part with no words is drawn empty, not filled from the library',
    /\} else if \(!Array\.isArray\(item\.slides\) && _litRecord && _litRecord\.content\) \{/.test(SRC));
  check('...and the late refill passes over a part stored with its slides',
    /if \(!_litRec2\) return; \/\/ liturgy record not in module[^\n]*\r?\n(?:\s*\/\/[^\n]*\r?\n)*\s*if \(Array\.isArray\(item\.slides\)\) return;/.test(SRC));

  // ---------------------------------------------------------- 6. who
  console.log('\n6. Who\'s editing? once a session');
  try {
    const mkWho = (o) => {
      const Z = Object.assign({ me: null, where: 'the Liturgy Builder', focus: null, prompt: 0, answer: 'Ada Example', stored: null, open: false, preview: false }, o);
      const env = {
        window: { customPrompt: () => { Z.prompt++; return Promise.resolve(Z.answer); }, get _customPromptResolve() { return Z.open ? 1 : null; }, get __SBM_PREVIEW() { return Z.preview; } },
        document: { get activeElement() { return Z.focus; }, getElementById: () => null },
        sessionStorage: { getItem: () => null },
        localStorage: { setItem: (k, v) => { Z.stored = [k, v]; } },
        _sbmMe: () => Z.me, _ologWhere: () => Z.where, showToast: () => {}
      };
      const names = Object.keys(env);
      Z.run = new Function(...names, 'var _woWhoAsked = false;' + fn('_woWhoMaybe') + '\nreturn _woWhoMaybe;')(...names.map(n => env[n]));
      return Z;
    };
    let Z = mkWho();
    Z.run(); await Promise.resolve(); await Promise.resolve();
    check('a device with no name is asked once, after a change in the Builder; the name kept as the Songbook\'s',
      Z.prompt === 1 && Z.stored && Z.stored[0] === 'lhc_sbm_me' && JSON.parse(Z.stored[1]).name === 'Ada Example');
    Z.run();
    check('...and not again that session', Z.prompt === 1);
    Z = mkWho({ focus: { isContentEditable: true } }); Z.run();
    check('never while somebody is typing (the next save asks)', Z.prompt === 0 && (Z.focus = null, Z.run(), Z.prompt === 1));
    Z = mkWho({ me: { name: 'Ada' } }); Z.run();
    check('a device with a name is never asked', Z.prompt === 0);
    Z = mkWho({ where: 'the Songbook' }); Z.run();
    check('the Songbook asks its own way, before drawing', Z.prompt === 0);
    Z = mkWho({ preview: true }); Z.run();
    check('never in the read-only preview', Z.prompt === 0);
    Z = mkWho({ open: true }); Z.run();
    check('never over another question', Z.prompt === 0);
    Z = mkWho({ answer: '   ' }); Z.run(); await Promise.resolve(); await Promise.resolve();
    check('an empty answer keeps nothing', Z.prompt === 1 && !Z.stored);
  } catch (e) { check('the name ask could run', false, e.stack); }
  check('asked from the save that the change log hears', /_ologTimer\[id\] = setTimeout\(function\(\) \{ _ologWrite\(id\); \}, _OLOG_WAIT\);\r?\n\s*_woWhoMaybe\(\);/.test(fn('_ologAfterSave')));

  // ---------------------------------------------------------- 7. the log
  console.log('\n7. The change log files what the database stored');
  check('the file is the order as read back, this device\'s copy only when the read fails',
    /return _ologStored\(id, mine\)\.then\(function\(d\) \{ data = d; return _ologProbe\(\); \}\)/.test(fn('_ologWriteNow')) &&
    /_ologData\(res\.order, res\.items\) : mine;/.test(fn('_ologStored')) && /\}, function\(\) \{ return mine; \}\);/.test(fn('_ologStored')));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
    console.log('--expect-broken: failures above are the expected ones');
    process.exit(0);
  }
  process.exit(fail ? 1 : 0);
})();
