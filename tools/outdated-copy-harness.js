'use strict';
// Harness: an out-of-date copy of the app cannot save an order (gotcha 192).
//
// WHY THIS EXISTS
// 2026-12-17, Margaret on the 20 Dec order: "things keep disappearing and
// changing". The change log showed a device left open since before 15 Dec,
// never refreshed, writing its old copy of the order back three times on
// 16 Dec -- sections and parts she had removed came back each time. The
// fixes of 16-17 Dec (#631, #632, #634) only help a copy of the app LOADED
// after them; an open tab keeps the code it was loaded with. So:
//   - every database write the page makes carries its save version
//     (x-lhc-save, window.LHC_SAVE_VERSION), added by the fetch wrapper all
//     of supabase-js goes through (LHC_Net);
//   - the database refuses a write to orders / order_items below
//     app_guard.min_save (migrations/2026-12-17_refuse_outdated_saves.sql);
//   - the page shows a bar asking for a refresh when that happens, or when
//     /api/app-version says a newer save version is live, and for a newer
//     version refreshes by itself while hidden and when nothing would be
//     lost -- back to the same order and step (WO.updatePlace, the deep
//     links), never Home.
//
// RUN here: the fetch wrapper, the bar and updatePlace, against stand-ins.
// Held by their text: the SQL (no Postgres here), the route, the tools.
//
// USAGE
//   node tools/outdated-copy-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const ROOT = path.join(__dirname, '..');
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
function between(startMark, endMark) {
  const a = LF.indexOf(startMark);
  if (a < 0) return null;
  const b = LF.indexOf(endMark, a);
  return b < 0 ? null : LF.slice(a, b + endMark.length);
}

// The LHC_Net script: from its IIFE to the end of that IIFE.
const NET = between("  (function () {\n    var SUPA = 'jypzhumcdifxnazexdcu.supabase.co';", '\n  })();');
if (EXPECT_BROKEN) {
  if (!NET || NET.indexOf('x-lhc-save') === -1) { console.log('--expect-broken: no save version is sent, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the save version is sent.'); process.exit(1);
}
if (!NET) { console.log('FAIL  the LHC_Net script was not found'); process.exit(1); }

const SUPA = 'https://jypzhumcdifxnazexdcu.supabase.co';
const tick = () => new Promise(r => setTimeout(r, 0));

// ---------------------------------------------------------------- 1. header
function netSandbox(answer) {
  const calls = [], events = [];
  const win = {
    fetch(input, init) { calls.push({ input, init }); return Promise.resolve(answer ? answer(input, init) : new Response('[]', { status: 200 })); },
    dispatchEvent(e) { events.push(e.type); return true; }
  };
  class CE { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
  new Function('window', 'navigator', 'CustomEvent', 'Headers', NET)(win, { onLine: true }, CE, Headers);
  return { win, calls, events };
}
function hdr(init, name) {
  if (!init || !init.headers) return null;
  const h = init.headers instanceof Headers ? init.headers : new Headers(init.headers);
  return h.get(name);
}

(async function main() {
  console.log('1. Every database write carries the save version; nothing else does');
  {
    const S = netSandbox();
    // The page's own save version: raised whenever older copies must stop saving (2 since gotcha 196).
    const PV = +((LF.match(/var SAVE = (\d+);/) || [])[1]);
    check('LHC_SAVE_VERSION is the page\'s save version (' + PV + ', at least 2)', [S.win.LHC_SAVE_VERSION, PV >= 2], [PV, true]);
    check('LHC_Net.saveVersion is the same', S.win.LHC_Net.saveVersion, PV);

    await S.win.fetch(SUPA + '/rest/v1/order_items?on_conflict=id', { method: 'POST', headers: { apikey: 'k', Prefer: 'resolution=merge-duplicates' }, body: '[1]' });
    let c = S.calls[0];
    check('a POST to the database carries x-lhc-save', hdr(c.init, 'x-lhc-save'), String(PV));
    check('... and keeps its own headers', [hdr(c.init, 'apikey'), hdr(c.init, 'prefer')], ['k', 'resolution=merge-duplicates']);
    check('... its method and body', [c.init.method, c.init.body], ['POST', '[1]']);

    await S.win.fetch(SUPA + '/rest/v1/orders?id=eq.o1', { method: 'PATCH', headers: new Headers({ apikey: 'k2' }) });
    c = S.calls[1];
    check('a PATCH whose headers are a Headers object carries it too', [hdr(c.init, 'x-lhc-save'), hdr(c.init, 'apikey')], [String(PV), 'k2']);

    await S.win.fetch(SUPA + '/rest/v1/order_items?id=in.(a)', { method: 'delete', headers: { apikey: 'k' } });
    check('a DELETE (any case) carries it', hdr(S.calls[2].init, 'x-lhc-save'), String(PV));

    await S.win.fetch(new Request(SUPA + '/rest/v1/orders', { method: 'POST', headers: { apikey: 'k3' }, body: '{}' }));
    c = S.calls[3];
    check('a POST given as a Request alone carries it, with the Request\'s own headers', [hdr(c.init, 'x-lhc-save'), hdr(c.init, 'apikey'), c.input.method], [String(PV), 'k3', 'POST']);

    const getInit = { headers: { apikey: 'k' } };
    await S.win.fetch(SUPA + '/rest/v1/orders?select=id', getInit);
    check('a database READ is sent as it was given', S.calls[4].init === getInit && hdr(S.calls[4].init, 'x-lhc-save') === null, true);

    await S.win.fetch(SUPA + '/storage/v1/object/x/y.png', { method: 'POST', headers: { apikey: 'k' } });
    check('a Storage upload is left alone', hdr(S.calls[5].init, 'x-lhc-save'), null);

    await S.win.fetch('https://example.com/api', { method: 'POST', headers: {} });
    check('another site is never told', hdr(S.calls[6].init, 'x-lhc-save'), null);
  }

  console.log('\n2. The database turning a save away says so, once');
  {
    const S = netSandbox((input, init) => (init && init.method === 'POST')
      ? new Response('{"code":"PT426","message":"LHC_APP_OUTDATED: this copy of the app is out of date (save version 0, needs 1)."}', { status: 426 })
      : new Response('[]', { status: 200 }));
    const res = await S.win.fetch(SUPA + '/rest/v1/orders', { method: 'POST', headers: {} });
    await tick(); await tick();
    check('the refusal is handed back to the caller untouched', [res.status, (await res.text()).indexOf('LHC_APP_OUTDATED') > -1], [426, true]);
    check('lhc:app-outdated is fired', S.events, ['lhc:app-outdated']);
    check('LHC_Net.outdated() is true', S.win.LHC_Net.outdated(), true);
    await S.win.fetch(SUPA + '/rest/v1/order_items', { method: 'POST', headers: {} });
    await tick(); await tick();
    check('a second refusal fires nothing more', S.events, ['lhc:app-outdated']);
  }
  {
    const S = netSandbox(() => new Response('{"code":"P0001","message":"LHC_APP_OUTDATED: ..."}', { status: 400 }));
    await S.win.fetch(SUPA + '/rest/v1/orders', { method: 'POST', headers: {} });
    await tick(); await tick();
    check('the trigger\'s own words are enough (a 400 that says LHC_APP_OUTDATED)', S.events, ['lhc:app-outdated']);
  }
  {
    const S = netSandbox(() => new Response('{"code":"23505","message":"duplicate key"}', { status: 409 }));
    await S.win.fetch(SUPA + '/rest/v1/orders', { method: 'POST', headers: {} });
    await tick(); await tick();
    check('any other refusal says nothing', [S.events, S.win.LHC_Net.outdated()], [[], false]);
  }
  {
    const S = netSandbox(() => new Response('[]', { status: 200 }));
    await S.win.fetch(SUPA + '/rest/v1/orders?select=id', {});
    check('a read still tells LHC_Net the database is there', S.win.LHC_Net.reachable(), true);
  }

  // ------------------------------------------------------------- 3. the SQL
  console.log('\n3. The migration');
  const SQLF = path.join(ROOT, 'migrations', '2026-12-17_refuse_outdated_saves.sql');
  const SQL = fs.existsSync(SQLF) ? fs.readFileSync(SQLF, 'utf8') : '';
  const code = SQL.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  check('the migration is there', SQL.length > 0);
  check('a trigger on orders: before insert, update or delete, once a statement',
    /create trigger lhc_refuse_outdated_save\s+before insert or update or delete on public\.orders\s+for each statement execute function public\.lhc_refuse_outdated_save\(\)/.test(code));
  check('the same on order_items',
    /create trigger lhc_refuse_outdated_save\s+before insert or update or delete on public\.order_items\s+for each statement execute function public\.lhc_refuse_outdated_save\(\)/.test(code));
  check('it reads the x-lhc-save header from the request', /current_setting\('request\.headers', true\)/.test(code) && /hdrs ->> 'x-lhc-save'/.test(code));
  check('no request headers (the SQL editor, a migration): nothing checked', /if hdrs is null then\s+return null;/.test(code));
  check('only the page\'s key is checked (anon, authenticated)', /claims ->> 'role'/.test(code) && /if who not in \('anon', 'authenticated'\) then\s+return null;/.test(code));
  check('the minimum is read from app_guard, 0 or less turning it off', /select g\.min_save into need from public\.app_guard g where g\.id = 1;/.test(code) && /if need is null or need <= 0 then\s+return null;/.test(code));
  check('no header counts as version 0', /if coalesce\(sent, 0\) < need then/.test(code));
  check('refused with PT426 (HTTP 426) and LHC_APP_OUTDATED', /raise exception 'LHC_APP_OUTDATED:/.test(code) && /errcode = 'PT426'/.test(code));
  check('app_guard starts at 1', /values \(1, 1, /.test(code));
  check('app_guard: RLS on and the page\'s key can do nothing with it',
    /alter table public\.app_guard enable row level security;/.test(code) && /revoke all on public\.app_guard from anon, authenticated;/.test(code));
  check('the check runs as its owner, with an empty search path', /security definer\s+set search_path = ''/.test(code));
  check('it says to run it only after the release is live', /RUN THIS ONLY AFTER the release that sends the header is LIVE/.test(SQL));
  check('it names the off switch', /update app_guard set min_save = 0;/.test(SQL));

  // ------------------------------------------------- 4. the route and tools
  console.log('\n4. /api/app-version and the tools say the same version');
  const ROUTE = path.join(ROOT, 'app', 'api', 'app-version', 'route.ts');
  const R = fs.existsSync(ROUTE) ? fs.readFileSync(ROUTE, 'utf8') : '';
  const pageSave = (LF.match(/var SAVE = (\d+);/) || [])[1];
  check('Index.html says its save version once', (LF.match(/var SAVE = \d+;/g) || []).length, 1);
  check('the route answers the same save version', (R.match(/const SAVE = (\d+);/) || [])[1], pageSave);
  check('the route answers { save } never cached', /NextResponse\.json\(\s*\{ save: SAVE \}/.test(R) && /'Cache-Control': 'no-store/.test(R) && /dynamic = 'force-dynamic'/.test(R));
  const T1 = fs.readFileSync(path.join(ROOT, 'tools', 'restore-order.js'), 'utf8');
  const T2 = fs.readFileSync(path.join(ROOT, 'tools', 'remove-orphan-songbook-orders.js'), 'utf8');
  check('restore-order.js writes with the save version', /'x-lhc-save': saveVersion\(\)/.test(T1) && /var SAVE = \(\\d\+\);/.test(T1));
  check('remove-orphan-songbook-orders.js deletes with it', /'x-lhc-save': src\.match\(\/var SAVE = \(\\d\+\);\/\)\[1\]/.test(T2));

  // ----------------------------------------------------------- 5. the bar
  console.log('\n5. The bar: refused, newer, and refreshing by itself only when safe');
  const BAR = between('<!-- ==================== AN OUT-OF-DATE COPY OF THE APP (gotcha 192) ==================== -->\n<script>\n', '\n})();\n</script>');
  check('the bar\'s script is there', !!BAR);
  const BARJS = BAR ? BAR.replace(/^[\s\S]*?<script>\n/, '').replace(/<\/script>$/, '') : '';

  function el(tag) {
    const e = { tagName: tag, className: '', _html: '', attrs: {}, kids: {},
      setAttribute(k, v) { this.attrs[k] = v; } };
    Object.defineProperty(e, 'innerHTML', {
      get() { return this._html; },
      set(v) {
        this._html = v; this.kids = {};
        ['lhc-od-msg', 'lhc-od-btn', 'lhc-od-x'].forEach(c => { if (v.indexOf('class="' + c + '"') > -1) this.kids[c] = { textContent: '', disabled: false, onclick: null }; });
      }
    });
    e.querySelector = sel => e.kids[sel.replace(/^\./, '')] || null;
    return e;
  }
  function barSandbox(o) {
    o = o || {};
    const win = { listeners: {}, addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      LHC_SAVE_VERSION: 1 };
    win.top = o.framed ? {} : win;
    if (o.preview) win.__SBM_PREVIEW = true;
    if (o.refusedEarly) win.LHC_Net = { outdated: () => true };
    const nav = [];
    const shownIds = new Set(o.shown || []);
    const docL = {};
    const doc = {
      hidden: false, activeElement: null, body: { appendChild(e) { doc._bar = e; } },
      createElement: el,
      getElementById: id => shownIds.has(id) ? { getClientRects: () => [1] } : null,
      addEventListener(t, f) { (docL[t] = docL[t] || []).push(f); }
    };
    doc.activeElement = doc.body;
    const place = o.place === undefined ? { order: 'order_1', view: 'builder' } : o.place;
    win.WO = { updatePlace: () => place, unsavedWork: () => !!o.unsaved, onAir: () => !!o.onAir };
    if (o.recording) win.lhcRecAudio = { _wakeWant: true };
    let live = o.live == null ? 1 : o.live;
    const fetchFn = (u) => o.fetchFails ? Promise.reject(new Error('down')) : Promise.resolve({ ok: true, json: () => Promise.resolve({ save: live }) });
    const fetchCalls = [];
    const timers = [];
    const loc = { origin: 'https://lhc-prep-tool.vercel.app', replace(u) { nav.push(u); } };
    new Function('window', 'document', 'location', 'fetch', 'setTimeout', 'setInterval', 'LHC_Net',
      BARJS)(win, doc, loc, (u, init) => { fetchCalls.push(u); return fetchFn(u, init); },
      (f, ms) => timers.push(ms), (f, ms) => timers.push(ms), win.LHC_Net);
    win.lhcRecAudio = win.lhcRecAudio;
    return {
      win, doc, nav, fetchCalls, timers,
      fire(t) { (win.listeners[t] || []).forEach(f => f({ detail: { reachable: true } })); },
      vis(hidden) { doc.hidden = hidden; (docL.visibilitychange || []).forEach(f => f()); },
      bar() { return doc._bar || null; }
    };
  }

  {
    const B = barSandbox();
    check('nothing shows at first', B.bar(), null);
    check('it asks the live version once the page has settled, and every half hour', B.timers.sort((a, b) => a - b), [30000, 1800000]);
    B.fire('lhc:app-outdated');
    const b = B.bar();
    check('a refused save shows the bar, red', [b && b.className, b && b.attrs.role], ['show is-refused', 'alert']);
    check('... saying the change was not saved', !!(b && /not saved/.test(b.kids['lhc-od-msg'].textContent)));
    check('... with no close: every save would be refused', !!(b && !b.kids['lhc-od-x']));
    B.vis(true);
    check('a refused save never refreshes by itself, even hidden', B.nav, []);
    b.kids['lhc-od-btn'].onclick.call(b.kids['lhc-od-btn']);
    check('Refresh now goes back to the same order and step', B.nav, ['https://lhc-prep-tool.vercel.app/?order=order_1&view=builder']);
    check('... and says it is refreshing', [b.kids['lhc-od-btn'].disabled, b.kids['lhc-od-btn'].textContent], [true, 'Refreshing...']);
  }
  {
    const B = barSandbox({ live: 2 });
    B.win.lhcAppUpdate.check();
    await tick(); await tick();
    const b = B.bar();
    check('a newer save version live shows the bar, blue', [b && b.className, B.win.lhcAppUpdate.state()], ['show', 'newer']);
    check('... with a close', !!(b && b.kids['lhc-od-x']));
    check('... and does not refresh a page in view', B.nav, []);
    B.vis(true);
    check('hidden, with nothing to lose: it refreshes, back to the same place', B.nav, ['https://lhc-prep-tool.vercel.app/?order=order_1&view=builder']);
  }
  {
    const B = barSandbox({ live: 2 });
    B.win.lhcAppUpdate.check(); await tick(); await tick();
    B.bar().kids['lhc-od-x'].onclick();
    check('closed, the bar goes', B.bar().className, '');
    B.vis(true);
    check('... and it still refreshes once hidden', B.nav.length, 1);
  }
  for (const [label, o] of [
    ['a save waiting or failed', { unsaved: true }],
    ['a slide on the wall', { onAir: true }],
    ['a take being recorded', { recording: true }],
    ['the desk\'s read-only preview', { preview: true }]
  ]) {
    const B = barSandbox(Object.assign({ live: 2 }, o));
    B.win.lhcAppUpdate.check(); await tick(); await tick();
    B.vis(true);
    check('never refreshes by itself with ' + label, B.nav, []);
  }
  {
    const B = barSandbox({ live: 2 });
    B.doc.activeElement = { tagName: 'TEXTAREA' };
    B.win.lhcAppUpdate.check(); await tick(); await tick();
    B.vis(true);
    check('never refreshes by itself with somebody typing', B.nav, []);
    B.doc.activeElement = { tagName: 'DIV', isContentEditable: true };
    B.vis(true);
    check('... in words that are typed on in place either', B.nav, []);
  }
  {
    const B = barSandbox({ live: 1 });
    B.win.lhcAppUpdate.check(); await tick(); await tick();
    check('the same version live: nothing', [B.bar(), B.win.lhcAppUpdate.state()], [null, null]);
    const C = barSandbox({ fetchFails: true });
    C.win.lhcAppUpdate.check(); await tick(); await tick();
    check('no answer from the server: nothing', [C.bar(), C.win.lhcAppUpdate.state()], [null, null]);
    const D = barSandbox({ live: 1 });
    D.vis(true); D.vis(false); await tick();
    check('coming back into view asks again', D.fetchCalls.length, 1);
    D.fire('lhc:net');
    check('so does the internet coming back', D.fetchCalls.length, 2);
  }
  {
    const P = o => barSandbox(o).win.lhcAppUpdate.placeUrl();
    check('a standalone songbook comes back as itself', P({ place: { sb: 'sb-123' } }), 'https://lhc-prep-tool.vercel.app/?sb=sb-123');
    check('LCD Projection comes back to LCD Projection', P({ place: { order: 'order_2', view: 'lcd' } }), 'https://lhc-prep-tool.vercel.app/?order=order_2&view=lcd');
    check('an order\'s landing comes back to it', P({ place: { order: 'order_3' } }), 'https://lhc-prep-tool.vercel.app/?order=order_3');
    check('no order: the page in front (the Roster)', P({ place: null, shown: ['worshipRosterView'] }), 'https://lhc-prep-tool.vercel.app/?view=worshipRosterView');
    check('nothing to come back to: Home', P({ place: null }), 'https://lhc-prep-tool.vercel.app/');
  }
  {
    const B = barSandbox({ framed: true, live: 2 });
    check('inside a frame (the Phone view) it does nothing at all', [B.win.lhcAppUpdate, Object.keys(B.win.listeners)], [undefined, []]);
  }
  {
    const pre = between('<!-- ==================== AN OUT-OF-DATE COPY OF THE APP (gotcha 192) ==================== -->', '</script>');
    check('a save refused before the bar was ready still shows it', /if \(window\.LHC_Net && window\.LHC_Net\.outdated && window\.LHC_Net\.outdated\(\)\) outdated\('refused'\);/.test(pre || ''));
  }
  {
    // A refusal that came before the bar's script ran: shown as it runs.
    const B = barSandbox({ refusedEarly: true });
    check('a save refused before the bar\'s script ran shows the bar at once', [B.bar() && B.bar().className, B.win.lhcAppUpdate.state()], ['show is-refused', 'refused']);
  }

  // ------------------------------------------------------ 6. updatePlace
  console.log('\n6. WO.updatePlace: where the screen is');
  const UP = fn('updatePlace');
  check('updatePlace is there', !!UP);
  function place(o) {
    const $ = id => id === 'worshipOrderView' ? (o.viewShown === false ? null : { getClientRects: () => [1] }) : null;
    return new Function('$', '_sbmBookOpen', '_sbStandaloneId', 'currentOrderData', '_lb2Open', '_orderSyncWhere',
      UP + '\nreturn updatePlace();')($, () => !!o.book, o.sbId || null, o.oid ? { id: o.oid } : null, () => !!o.lb2, () => o.where || null);
  }
  check('a standalone songbook open: its own link', place({ book: true, sbId: 'sb_77', oid: 'standalone_sb_77' }), { sb: 'sb-sb_77' });
  check('an order\'s songbook open: the order, view songs', place({ book: true, oid: 'order_5' }), { order: 'order_5', view: 'songs' });
  check('a songbook\'s pseudo-order with the book shut: nowhere', place({ oid: 'standalone_sb_77' }), null);
  check('the orders view not on screen: nowhere', place({ oid: 'order_5', viewShown: false }), null);
  check('the Liturgy Book open: view liturgy', place({ oid: 'order_5', lb2: true, where: 'liturgy' }), { order: 'order_5', view: 'liturgy' });
  check('LCD Projection: view lcd', place({ oid: 'order_5', where: 'service' }), { order: 'order_5', view: 'lcd' });
  check('the Liturgy Builder: view builder', place({ oid: 'order_5', where: 'liturgy' }), { order: 'order_5', view: 'builder' });
  check('the order\'s landing: the order alone', place({ oid: 'order_5' }), { order: 'order_5' });
  check('no order open: nowhere', place({}), null);
  check('WO hands out updatePlace and onAir', /\n    updatePlace: updatePlace,\n    onAir: function\(\) \{ return _lcdOnAir\(\); \},/.test(LF));

  // ------------------------------------------------------ 7. coming back
  console.log('\n7. The page opens where the refresh left it');
  check('?order=..&view=lcd opens LCD Projection', /deepView === 'lcd'\) \{[\s\S]{0,1200}?window\.WO\.selectOrder\('service'\);/.test(LF));
  check('nothing reloads the page in place (gotcha 107)', (LF.match(/location\.reload\(/g) || []).length, 0);

  console.log('\n' + (fail ? 'FAILED' : 'PASSED') + ': ' + pass + ' passed, ' + fail + ' failed.');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + (e && e.stack || e)); process.exit(1); });
