'use strict';
// Harness for the offline worker and the things a page PLAYS (gotcha 164).
//
// WHY THIS EXISTS
// 2026-12-15, after #603 went live: "Some users using ipad and iphone have
// trouble playing back the recording ... the system says it can't be played
// back. But my android device as well as PC have no problems." #603 made
// Safari's fragmented MP4 whole, and the iPhone and iPad still could not play
// it. The cause was public/sw.js, which answered every Storage file
// cache-first:
//   - Safari's media loader asks first for bytes 0-1, as a no-cors request.
//     Supabase answers a 206 of two bytes (measured: Content-Range
//     bytes 0-1/7141532), which comes back to the worker OPAQUE.
//   - WebKit's DOMCache::put refuses a 206 by `response->status()`, and
//     FetchResponse::status() is the FILTERED response's, which for an opaque
//     response is a fresh ResourceResponse: 0 (WebKit main,
//     FetchResponse.h line 86, ResourceResponseBase::filter). So the two
//     bytes were kept, under the take's address.
//   - Cache-first never asks again: every later request for that take on that
//     device -- the real range, the next play, #603's whole read -- got those
//     two bytes, and #603's read, finding an opaque answer it could not read,
//     fell back to the same address. Chrome asks for "bytes=0-", the whole
//     file, so a PC and an Android phone kept a copy that worked.
//
// The network and the browser's cache below are stand-ins written to those
// rules (WebKit's put rule, Supabase's range answers as measured); the worker
// is the real public/sw.js, run in a sandbox. Nothing here touches the
// network.
//
// USAGE
//   node tools/sw-media-range-harness.js
//   node tools/sw-media-range-harness.js [Index.html] [--sw path/to/sw.js]
//   node tools/sw-media-range-harness.js --sw <old sw.js> <old Index.html> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT, and
// is meant to be pointed at pre-fix source (origin/master before this change).
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const swAt = args.indexOf('--sw');
const SW_PATH = swAt >= 0 ? args[swAt + 1] : path.join(__dirname, '..', 'public', 'sw.js');
const INDEX = args.filter((a, i) => !a.startsWith('--') && !(swAt >= 0 && i === swAt + 1))[0] ||
  path.join(__dirname, '..', 'Index.html');
for (const f of [SW_PATH, INDEX]) if (!fs.existsSync(f)) { console.error('No such file: ' + f); process.exit(1); }
const SW = fs.readFileSync(SW_PATH, 'utf8');
const SRC = fs.readFileSync(INDEX, 'utf8');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function same(label, got) { check(label, !!got, true); }

// ---------------------------------------------------------------------------
// The world the worker runs in
// ---------------------------------------------------------------------------
const ORIGIN = 'https://lhc-prep-tool.vercel.app';
const STORE = 'https://jypzhumcdifxnazexdcu.supabase.co/storage/v1/object/public/Liturgy%20Files/';
const TAKE = STORE + 'practice-recordings/song_1795793190411/general__1797255133449.m4a';
const TAKE_W = STORE + 'practice-recordings/song_1797094456531/general__1797256550654.webm';
const VIDEO = STORE + 'orders/backgrounds/c_0123456789abcdef0123456789abcdef.mp4';
const PIC = STORE + 'orders/backgrounds/c_fedcba9876543210fedcba9876543210.jpg';

function bytes(n, seed) { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 255; return b; }
const FILES = {
  [TAKE]: bytes(7141532, 7), [TAKE_W]: bytes(1075576, 3),
  [VIDEO]: bytes(300000, 5), [PIC]: bytes(4000, 9)
};
const TYPES = { m4a: 'audio/mp4', webm: 'audio/webm', mp4: 'video/mp4', jpg: 'image/jpeg' };

// A request as a page makes one: an <audio> is no-cors and asks for ranges;
// a script's fetch() of another origin is cors.
function Req(url, mode, range) {
  const h = new Headers();
  if (range) h.set('Range', range);
  return { url, method: 'GET', mode, headers: h, destination: mode === 'no-cors' ? 'audio' : '', clone() { return Req(url, mode, range); } };
}

// A network answer. Opaque: status 0, no headers, an unreadable body -- the
// real answer is inside, where only the browser's own loader sees it.
function NetRes(url, mode, status, body, headers) {
  const opaque = mode === 'no-cors';
  const r = {
    type: opaque ? 'opaque' : 'cors',
    status: opaque ? 0 : status,
    ok: opaque ? false : status >= 200 && status < 300,
    statusText: opaque ? '' : (status === 206 ? 'Partial Content' : 'OK'),
    headers: opaque ? new Headers() : headers,
    _internal: { status, body, headers },
    clone() { return NetRes(url, mode, status, body, headers); },
    arrayBuffer() { return Promise.resolve(opaque ? new ArrayBuffer(0) : body.slice().buffer); }
  };
  return r;
}

const NET = { offline: false, calls: 0 };
function network(input, init) {
  const url = typeof input === 'string' ? input : input.url;
  const mode = typeof input === 'string' ? ((init && init.mode) || 'cors') : input.mode;
  const range = typeof input === 'string' ? '' : (input.headers.get('range') || '');
  NET.calls++;
  if (NET.offline) return Promise.reject(new TypeError('Load failed'));
  const file = FILES[url];
  if (!file) return Promise.resolve(NetRes(url, mode, 200, bytes(10, 1), new Headers({ 'Content-Type': 'text/plain' })));
  const ext = url.split('.').pop();
  const h = new Headers({ 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' });
  // Supabase, as measured: a range gets a 206 of exactly that range.
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m) {
    const a = m[1] === '' ? file.length - parseInt(m[2], 10) : parseInt(m[1], 10);
    const b = m[1] === '' || m[2] === '' ? file.length - 1 : Math.min(parseInt(m[2], 10), file.length - 1);
    h.set('Content-Range', 'bytes ' + a + '-' + b + '/' + file.length);
    h.set('Content-Length', String(b - a + 1));
    return Promise.resolve(NetRes(url, mode, 206, file.slice(a, b + 1), h));
  }
  h.set('Content-Length', String(file.length));
  return Promise.resolve(NetRes(url, mode, 200, file, h));
}

// The browser's Cache Storage, by WebKit's rule for put (DOMCache::put):
// refused only when the response's own (filtered) status is 206.
const STORES = new Map();
function cacheOf(name) {
  if (!STORES.has(name)) {
    const m = new Map();
    STORES.set(name, {
      _m: m,
      match(req) { const u = typeof req === 'string' ? req : req.url; const r = m.get(u); return Promise.resolve(r ? r.clone() : undefined); },
      put(req, res) {
        if (res.status === 206) return Promise.reject(new TypeError('Response is a 206 partial'));
        m.set(typeof req === 'string' ? req : req.url, res); return Promise.resolve();
      },
      keys() { return Promise.resolve([...m.keys()].map(u => ({ url: u }))); },
      delete(req) { return Promise.resolve(m.delete(typeof req === 'string' ? req : req.url)); }
    });
  }
  return STORES.get(name);
}
const caches = {
  open(n) { return Promise.resolve(cacheOf(n)); },
  keys() { return Promise.resolve([...STORES.keys()]); },
  delete(n) { return Promise.resolve(STORES.delete(n)); },
  match(req) { for (const c of STORES.values()) { const r = c._m.get(typeof req === 'string' ? req : req.url); if (r) return Promise.resolve(r.clone()); } return Promise.resolve(undefined); }
};

const handlers = {};
const sandbox = {
  self: { location: { origin: ORIGIN }, addEventListener(t, fn) { handlers[t] = fn; }, skipWaiting() { return Promise.resolve(); }, clients: { claim() { return Promise.resolve(); } } },
  caches, fetch: network, Headers, Response, URL, setTimeout, clearTimeout, Promise, console: { log() {}, warn() {}, error() {} }
};
let loaded = true;
try { vm.runInNewContext(SW, sandbox, { filename: 'sw.js' }); } catch (e) { loaded = false; console.log('  sw.js did not run: ' + e.message); }
same('public/sw.js runs in the sandbox and registers its handlers', loaded && handlers.fetch && handlers.activate);

// The page asks for something. Answered by the worker when it takes the
// request, by the network as the browser would otherwise.
async function page(req) {
  let p = null;
  const ev = { request: req, respondWith(x) { p = Promise.resolve(x); }, waitUntil() {} };
  handlers.fetch(ev);
  try { return { res: await (p || network(req)), sw: !!p }; }
  catch (e) { return { res: null, sw: !!p, err: e }; }
}
async function activate() { let w = null; handlers.activate({ waitUntil(x) { w = x; } }); await w; }
// How many bytes of the file the page's loader is handed.
async function got(r) {
  if (!r || !r.res) return -1;
  if (r.res._internal) return r.res._internal.body.length;
  return (await r.res.arrayBuffer()).byteLength;
}
function mediaHas(url) { const m = STORES.get('lhc-offline-v1-media'); return !!(m && m._m.has(url)); }
function reset() { STORES.clear(); NET.offline = false; NET.calls = 0; }

// An iPhone or iPad playing a take: bytes 0-1, then the rest, no-cors.
async function safariPlays(url) {
  const n = FILES[url].length;
  const first = await page(Req(url, 'no-cors', 'bytes=0-1'));
  const rest = await page(Req(url, 'no-cors', 'bytes=0-' + (n - 1)));
  return { first: await got(first), rest: await got(rest), n };
}

(async () => {
  // -------------------------------------------------------------------------
  section('1. A practice take is the browser\'s own, never the worker\'s');
  const route = sandbox._swRoute;
  same('_swRoute can be run', typeof route === 'function');
  if (typeof route === 'function') {
    fixPresent('a practice take is not routed', route(TAKE, 'GET', false, ORIGIN) === null);
    fixPresent('...with the bucket\'s space plain too', route(TAKE.replace('%20', ' '), 'GET', false, ORIGIN) === null);
    same('a slide\'s background picture is still media', route(PIC, 'GET', false, ORIGIN) === 'media');
    same('...and a background video', route(VIDEO, 'GET', false, ORIGIN) === 'media');
  }
  reset();
  const t0 = await page(Req(TAKE, 'no-cors', 'bytes=0-1'));
  fixPresent('the worker does not answer a take\'s request', !t0.sw);

  // -------------------------------------------------------------------------
  section('2. An iPhone plays a take, then plays it again');
  reset();
  let s = await safariPlays(TAKE);
  same('the first ask gets its two bytes', s.first === 2);
  fixPresent('the second ask gets the whole take, not the two bytes kept from the first', s.rest === s.n);
  fixPresent('no piece of the take is kept by the worker', !mediaHas(TAKE));
  const whole = await page(Req(TAKE, 'cors', ''));
  fixPresent('#603\'s whole read gets a readable answer', whole.res && whole.res.type !== 'opaque' && whole.res.status === 200);
  fixPresent('...of the whole take', (await got(whole)) === FILES[TAKE].length);
  s = await safariPlays(TAKE);
  fixPresent('played again, it is whole again', s.rest === s.n);
  reset();
  s = await safariPlays(TAKE_W);
  fixPresent('a WebM take the same', s.rest === s.n && !mediaHas(TAKE_W));

  // -------------------------------------------------------------------------
  section('3. A phone that already kept the two bytes heals when the new worker comes');
  reset();
  // What the old worker left: the two-byte opaque answer, under the take.
  await cacheOf('lhc-offline-v1-media').put(TAKE, NetRes(TAKE, 'no-cors', 206, FILES[TAKE].slice(0, 2), new Headers()));
  await cacheOf('lhc-offline-v1-media').put(TAKE_W, NetRes(TAKE_W, 'cors', 200, FILES[TAKE_W], new Headers({ 'Content-Type': 'audio/webm' })));
  same('the stand-in cache keeps an opaque 206 (WebKit: its status reads 0)', mediaHas(TAKE));
  await activate();
  fixPresent('the kept two bytes are deleted', !mediaHas(TAKE));
  fixPresent('...and so is any take kept whole', !mediaHas(TAKE_W));
  s = await safariPlays(TAKE);
  fixPresent('the take then plays whole', s.rest === s.n);

  // -------------------------------------------------------------------------
  section('4. A background video: ranges from the network; offline, cut from a copy kept whole');
  reset();
  s = await safariPlays(VIDEO);
  fixPresent('a range goes to the network and comes back whole', s.rest === s.n);
  fixPresent('no piece of it is kept', !mediaHas(VIDEO));
  // "Download for Sunday" keeps it whole and readable (the worker's own _warm).
  let port = { postMessage() {} }, w = null;
  handlers.message({ data: { type: 'lhc-precache', urls: [VIDEO] }, ports: [port], waitUntil(x) { w = x; } });
  await w;
  same('Download for Sunday keeps the video whole', mediaHas(VIDEO));
  NET.offline = true;
  const n = FILES[VIDEO].length;
  let r = await page(Req(VIDEO, 'no-cors', 'bytes=0-1'));
  fixPresent('offline, bytes 0-1 is a 206', r.res && r.res.status === 206);
  fixPresent('...saying which bytes of how many', r.res && r.res.headers.get('Content-Range') === 'bytes 0-1/' + n);
  fixPresent('...and holding two', (await got(r)) === 2);
  r = await page(Req(VIDEO, 'no-cors', 'bytes=100-'));
  let buf = r.res && r.res.status === 206 ? new Uint8Array(await r.res.arrayBuffer()) : null;
  fixPresent('"bytes=100-" is the rest, from byte 100', !!buf && buf.length === n - 100 && buf[0] === FILES[VIDEO][100] && buf[buf.length - 1] === FILES[VIDEO][n - 1]);
  r = await page(Req(VIDEO, 'no-cors', 'bytes=-10'));
  fixPresent('"bytes=-10" is the last ten', r.res && r.res.status === 206 && r.res.headers.get('Content-Range') === 'bytes ' + (n - 10) + '-' + (n - 1) + '/' + n);
  r = await page(Req(VIDEO, 'no-cors', 'bytes=' + n + '-'));
  fixPresent('a range past the end is a 416 saying how long the file is', r.res && r.res.status === 416 && r.res.headers.get('Content-Range') === 'bytes */' + n);
  reset(); NET.offline = true;
  r = await page(Req(VIDEO, 'no-cors', 'bytes=0-1'));
  same('offline with no copy, a range fails as the network does', !r.res);

  // -------------------------------------------------------------------------
  section('5. Pictures are kept as they were');
  reset();
  await page(Req(PIC, 'no-cors', ''));
  same('a picture shown is kept', mediaHas(PIC));
  const calls = NET.calls;
  r = await page(Req(PIC, 'no-cors', ''));
  same('...and the next time it comes from the cache, the network not asked', NET.calls === calls && r.sw);
  // A copy kept opaque, then read by a script that must read it.
  r = await page(Req(PIC, 'cors', ''));
  fixPresent('a readable request is not handed the opaque copy', r.res && r.res.type !== 'opaque');
  const kept = await cacheOf('lhc-offline-v1-media').match(PIC);
  fixPresent('...and the readable copy replaces it', kept && kept.type !== 'opaque');
  reset();
  await page(Req(PIC, 'no-cors', ''));
  NET.offline = true;
  r = await page(Req(PIC, 'cors', ''));
  same('offline, the opaque copy is still the answer rather than none', r.res && r.res.type === 'opaque');

  // -------------------------------------------------------------------------
  section('6. What the new worker deletes, and what it leaves');
  reset();
  const M = cacheOf('lhc-offline-v1-media'), A = cacheOf('lhc-offline-v1-assets');
  const OPAQUE_MP4 = STORE + 'orders/x/c_1.mp4', WHOLE_MP4 = STORE + 'orders/x/c_2.mp4', OPAQUE_JPG = STORE + 'orders/x/c_3.jpg';
  await M.put(OPAQUE_MP4, NetRes(OPAQUE_MP4, 'no-cors', 206, bytes(2, 1), new Headers()));
  await M.put(WHOLE_MP4, NetRes(WHOLE_MP4, 'cors', 200, bytes(50, 1), new Headers({ 'Content-Type': 'video/mp4' })));
  await M.put(OPAQUE_JPG, NetRes(OPAQUE_JPG, 'no-cors', 200, bytes(50, 1), new Headers()));
  await A.put('https://cdn.tailwindcss.com', NetRes('https://cdn.tailwindcss.com', 'no-cors', 200, bytes(5, 1), new Headers()));
  await activate();
  fixPresent('an opaque video, which may be two bytes, is deleted', !M._m.has(OPAQUE_MP4));
  same('a video kept whole and readable stays', M._m.has(WHOLE_MP4));
  same('an opaque picture stays', M._m.has(OPAQUE_JPG));
  same('the assets cache is not touched', A._m.has('https://cdn.tailwindcss.com'));

  // -------------------------------------------------------------------------
  section('7. The page asks for a new worker when it comes back into view');
  const fnSrc = (() => {
    const i = LINES.findIndex(l => /^  function _askForNewWorker\(\) \{/.test(l));
    if (i < 0) return null;
    let d = 0, st = false, out = [];
    for (let k = i; k < LINES.length; k++) {
      out.push(LINES[k].replace(/\r$/, ''));
      for (const ch of LINES[k]) { if (ch === '{') { d++; st = true; } else if (ch === '}') d--; }
      if (st && d === 0) return out.join('\n');
    }
    return null;
  })();
  let asked = 0, listener = null, bound = 0, now = 1e12, vis = 'visible';
  const seen = [];
  if (fnSrc) {
    const doc = { get visibilityState() { return vis; }, addEventListener(t, fn) { if (t === 'visibilitychange') { listener = fn; bound++; } } };
    const reg = { update() { asked++; return Promise.resolve(); } };
    try {
      const make = new Function('document', 'Date', '_reg',
        'var _askedAt = 0, _askBound = false;\n' + fnSrc + '\nreturn _askForNewWorker;');
      const ask = make(doc, { now: () => now }, reg);
      ask(); ask();
      if (listener) {
        listener(); seen.push(asked);                          // back into view: ask
        now += 60 * 1000; listener(); seen.push(asked);        // a minute later: not again
        now += 10 * 60 * 1000; vis = 'hidden'; listener(); seen.push(asked);   // hidden: no
        now += 60 * 1000; vis = 'visible'; listener(); seen.push(asked);       // twelve minutes on, in view: again
      }
    } catch (e) { listener = null; }
  }
  fixPresent('one listener, however often the worker registers', !!listener && bound === 1);
  fixPresent('it asks on coming back into view, not when hidden, and not again for ten minutes', JSON.stringify(seen) === '[1,1,1,2]');
  fixPresent('registering the worker binds it', /_reg = r;\r?\n\s*_askForNewWorker\(\);/.test(SRC));

  // -------------------------------------------------------------------------
  section('8. The range reader, run');
  const span = sandbox._rangeSpan;
  fixPresent('_rangeSpan is there', typeof span === 'function');
  if (typeof span === 'function') {
    check('bytes=0-1 of 100', span('bytes=0-1', 100), [0, 1]);
    check('bytes=90- of 100', span('bytes=90-', 100), [90, 99]);
    check('bytes=-5 of 100', span('bytes=-5', 100), [95, 99]);
    check('bytes=0-500 of 100 is held to the end', span('bytes=0-500', 100), [0, 99]);
    check('bytes=100- of 100 asks for nothing', span('bytes=100-', 100), null);
    check('bytes=5-2 is nonsense', span('bytes=5-2', 100), null);
    check('two ranges at once are not cut here', span('bytes=0-1,5-6', 100), null);
  }

  console.log('\n' + passes + ' passed, ' + failures + ' failed' + (EXPECT_BROKEN ? ' (--expect-broken)' : ''));
  process.exit(failures ? 1 : 0);
})();
