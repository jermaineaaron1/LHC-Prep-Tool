#!/usr/bin/env node
'use strict';
// library-address-harness.js -- gotcha 231
//
// On 2026-12-28 jsDelivr answered every file with a 403 page for some networks.
// The app's database library came from there; its backup address was a file that
// has never existed (unpkg has no supabase.min.js, only jsDelivr makes one), so
// on any device without a copy already the app started with no songs, no orders
// and no roster. The sheet music's drawer had no second address at all.
//
//   1. the head of the page RUN as a browser's parser runs it, over a network
//      that fails where it is told to: our own copy, then each backup, and the
//      read-only guard wrapping whichever came
//   2. the file in public/vendor: the npm package's own, byte for byte
//   3. .claude/preview-server.js: it refuses a page it cannot make read-only
//   4. window.lhcLoadLib RUN: a file fetched when first needed, address by
//      address, on a clock of its own
//   5. the sheet music's drawer and the PowerPoint writer through it
//   6. public/sw.js RUN: what it keeps, and that an error page is never kept
//      in a library's place
//
// Nothing here touches the network.
//
// USAGE
//   node tools/library-address-harness.js [Index.html] [--sw path/to/sw.js]
//   node tools/library-address-harness.js <old Index.html> --sw <old sw.js> --expect-broken
//
// --expect-broken is the negative control: exit 0 when the checks marked with
// a star FAIL, as they must on the source from before the fix.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const swAt = args.indexOf('--sw');
const SW_PATH = swAt >= 0 ? args[swAt + 1] : path.join(ROOT, 'public', 'sw.js');
const INDEX = args.filter((a, i) => !a.startsWith('--') && !(swAt >= 0 && i === swAt + 1))[0] || path.join(ROOT, 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const SW = fs.readFileSync(SW_PATH, 'utf8').replace(/\r\n/g, '\n');
const LINES = SRC.split('\n');

let passes = 0, failures = 0;
const star = [];
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want === undefined ? true : want);
  if (ok) passes++; else failures++;
  if (/^\*/.test(label)) star.push([label, ok]);
  console.log((ok ? '  ok   ' : '  FAIL ') + label);
  if (!ok) console.log('         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want === undefined ? true : want));
}
const section = t => console.log('\n' + t);

// a function (or a `window.x = function`) lifted out by its braces
function lift(re) {
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return '';
  let d = 0, st = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { d++; st = true; } else if (ch === '}') d--; }
    if (st && d === 0) return out.join('\n');
  }
  return '';
}

const LIB_TAG = /<script\b[^>]*\bsrc\s*=\s*["']([^"']*supabase[^"']*\.js[^"']*)["']/gi;
const OLD = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
const host = u => (/^https?:\/\/([^/]+)/.exec(u) || [])[1] || '';
const pinned = u => /(@|-)\d+\.\d+\.\d+(\/|\.)/.test(u) || /\/\d+\.\d+\.\d+\//.test(u);

// ---------------------------------------------------------------------------
// The head, from the library to the end of the read-only guard, as a parser
// runs it: a script at a time, what a script writes read before what follows.
// ---------------------------------------------------------------------------
const headFrom = SRC.search(/<!-- Supabase client/);
const guardAt = SRC.search(/ *if \(!pv\) return;\n *window\.__SBM_PREVIEW = pv;/);
const headTo = guardAt > 0 ? SRC.indexOf('</script>', guardAt) + 9 : -1;
const HEAD = headFrom > 0 && headTo > headFrom ? SRC.slice(headFrom, headTo) : '';
const TAGS = [...SRC.matchAll(LIB_TAG)].map(m => ({ at: m.index, src: m[1] }));

const LIBRARY = "var supabase = (function (e) { e.createClient = function () { return { made: 'FROM', " +
  "from: function () { return { insert: function () { sent.push('insert'); } }; } }; }; return e; })({});";

// unpkg serves the package as it was published, which has no supabase.min.js:
// a 404, checked on 2026-12-28 from 2.100.0 to 2.121.0.
const exists = u => !(host(u) === 'unpkg.com' && /supabase\.min\.js/.test(u));

function start(net, preview) {
  const asked = [], sent = [], broke = [];
  const box = {
    sent, console, URLSearchParams, Promise, Proxy, Object, Array, String, parseInt, JSON,
    location: { search: preview ? '?sbmPreview=order-1' : '' },
    navigator: {}, fetch: function () { return Promise.resolve({}); }, Response: function () {},
    document: { documentElement: { classList: { add() {} } }, write(t) { wrote += t; } }
  };
  function Storage() {}
  Storage.prototype = { getItem() { return null; }, key() { return null; }, setItem() {}, removeItem() {}, clear() {} };
  box.Storage = Storage;
  let wrote = '';
  vm.createContext(box);
  vm.runInContext('var window = this; window.self = window; window.top = ' + (preview ? '{}' : 'window') +
    "; window.parent = { location: { href: 'x' } };", box);
  let rest = HEAD.replace(/<!--[^]*?-->/g, ''), guard = 0;
  for (let n = 0; n < 40; n++) {
    const m = /<script\b([^>]*)>([^]*?)<\/script>/i.exec(rest);
    if (!m) break;
    rest = rest.slice(m.index + m[0].length);
    const src = (/src\s*=\s*["']([^"']+)["']/.exec(m[1]) || [])[1];
    let code = m[2];
    if (src) { asked.push(src); const a = exists(src) ? net(src) : null; code = a == null ? '' : a.replace('FROM', src); }
    wrote = '';
    try { vm.runInContext(code, box); if (/__SBM_PREVIEW = pv/.test(code)) guard++; }
    catch (e) { broke.push((src || 'inline') + ': ' + e.message); }
    rest = wrote + rest;
  }
  let client = null;
  try { client = box.supabase && box.supabase.createClient ? box.supabase.createClient() : null; } catch (e) {}
  if (client && preview) { try { client.from('orders').insert(); } catch (e) {} }
  return { asked, lib: client ? client.made : null, readOnly: !!(client && client.__lhcReadOnly), sent, guard, broke };
}

(async () => {
  section('1. The app starts whichever address answers');
  check('the head was found', HEAD.length > 500);
  const own = (TAGS[0] || {}).src || '';
  const all = start(() => null).asked;
  const from = ok => start(u => (ok(u) ? LIBRARY : null));
  let r = from(() => true);
  check('*the library comes from this site first', [/^\/vendor\/supabase-js-\d+\.\d+\.\d+\.js$/.test(own), r.lib === own], [true, true]);
  check('...and then nothing outside is asked', r.asked, [own]);
  r = from(u => u !== own);
  check('our copy missing: the first backup starts the app', [r.lib === all[1], r.asked.length], [true, 2]);
  r = from(u => host(u) !== 'cdn.jsdelivr.net');
  check('*jsDelivr refusing everything: the app still starts', !!r.lib);
  r = from(u => host(u) !== 'cdn.jsdelivr.net' && host(u) !== '');
  check('*...even with our own copy missing too', r.lib && host(r.lib), 'unpkg.com');
  r = from(u => u === OLD);
  check('an older device offline: the one address it holds a copy under is asked, exactly as it was', r.lib, OLD);
  check('...last', all[all.length - 1], OLD);
  r = start(u => (u === own ? '<!DOCTYPE html><title>Not found</title>' : LIBRARY));
  check('a page in the library\'s place is passed over, for the next address', r.lib, all[1]);
  r = start(u => (u === own ? 'var supabase = {};' : LIBRARY));
  check('...and so is something that has no createClient', r.lib, all[1]);
  r = start(() => null);
  check('nothing answers: every address asked once, and the scripts after it still run', [r.asked.length, new Set(r.asked).size, r.guard, r.broke], [3, 3, 1, []]);
  check('*no backup is a file that does not exist: only jsDelivr makes a .min.js of it',
    all.filter(u => host(u) !== 'cdn.jsdelivr.net' && /supabase\.min\.js/.test(u)), []);
  check('our copy and the first backup are one version', (/(\d+\.\d+\.\d+)/.exec(all[0]) || [])[1] === (/(\d+\.\d+\.\d+)/.exec(all[1] || '') || [])[1]);

  section('...and the copy of the app that only reads cannot write, whichever address answered');
  all.forEach((u, i) => {
    const p = start(x => (x === u ? LIBRARY : null), true);
    check('from address ' + (i + 1) + ': the guard wraps it, and nothing is sent', [p.lib === u, p.readOnly, p.sent], [true, true, []]);
  });
  check('*the library is not loaded again after the guard, which would put a writable one back',
    TAGS.filter(t => t.at > guardAt).map(t => t.src), []);

  // -------------------------------------------------------------------------
  section('2. Our own copy of the library');
  const file = path.join(ROOT, 'public', own.replace(/^\//, '') || 'none');
  const has = !!own && !EXPECT_BROKEN && fs.existsSync(file);
  check('*the file the page asks for is in public/', has);
  if (has) {
    const buf = fs.readFileSync(file), txt = buf.toString('utf8');
    check('it is the npm package\'s own file, byte for byte (line endings too: .gitattributes)',
      crypto.createHash('sha256').update(buf).digest('hex'), '4ec3b7e87b1e41c3b11e62ff3a5a066bb8f35cc18a9f06ea97e03ed58952b782');
    check('the version in its name is the version in it', txt.includes((/(\d+\.\d+\.\d+)/.exec(own) || [])[1]));
    const box = { console, URL, URLSearchParams, Headers, Request, Response, fetch() {}, AbortController, TextEncoder, TextDecoder, setTimeout, clearTimeout, setInterval, clearInterval, WebSocket: function () {}, crypto: globalThis.crypto, atob, btoa, navigator: {} };
    let made = '';
    try {
      vm.createContext(box); vm.runInContext('var window = this, self = this;', box); vm.runInContext(txt, box);
      made = typeof vm.runInContext('window.supabase.createClient', box);
    } catch (e) { made = e.message; }
    check('run, it makes window.supabase.createClient', made, 'function');
    check('no regex lookbehind in it (Safari before 16.4, gotcha 71)', /\(\?<[=!]/.test(txt), false);
  }

  // -------------------------------------------------------------------------
  section('3. The preview server');
  const PV = fs.readFileSync(path.join(ROOT, '.claude', 'preview-server.js'), 'utf8').replace(/\r\n/g, '\n');
  let readOnly = null;
  try {
    const a = PV.indexOf('const GUARD_OFF'), b = PV.indexOf('\nhttp.createServer');
    readOnly = new Function(PV.slice(a, b) + '\nreturn readOnly;')();
  } catch (e) {}
  const serve = h => { try { return readOnly(h); } catch (e) { return 'refused: ' + e.message; } };
  if (!EXPECT_BROKEN) {
    const page = serve(SRC);
    check('it serves the page with the guard forced on', /pv = pv \|\| 'local-preview';/.test(page) && !/^refused/.test(page));
    check('...and the library left where it is', [...page.matchAll(LIB_TAG)].length, TAGS.length);
    check('a library loaded again further down: refused', /^refused: .*after the write guard/.test(serve(SRC.replace('</body>', '<script src="https://unpkg.com/@supabase/supabase-js@2"></script><script src="/vendor/supabase-js-9.9.9.js"></script></body>'))));
    check('...written with document.write too', /^refused/.test(serve(SRC + "<script>document.write('<script src=\"https://x.example/supabase.js\"><\\/script>')</script>")));
    check('no library before the guard: refused', /^refused: .*before the write guard/.test(serve(SRC.replace(LIB_TAG, '<script src="gone.js"'))));
    check('the guard gone: refused', /^refused: .*write-guard anchor/.test(serve(SRC.replace(/if \(!pv\) return;/, 'if (!pv) { return; }'))));
  }

  // -------------------------------------------------------------------------
  section('4. A library fetched when it is first needed');
  const loader = lift(/^window\.lhcLoadLib = function\(/);
  check('*window.lhcLoadLib is there', !!loader);
  // A page whose <script> tags come to what `says` tells of their address:
  // 'ok', 'fail', 'junk' (loads, and is not the library), 'hang', or a number
  // of ms after which it is the library. Time is this page's own.
  function world(says, held) {
    const w = { asked: [], live: [], now: 0, timers: [], id: 0 };
    const win = w.win = { Lib: null };
    const land = (s, how) => {
      if (how === 'fail') { s.onerror && s.onerror(new Error('x')); return; }
      if (how !== 'junk') win.Lib = win.Lib || { from: s.src };
      s.onload && s.onload();
    };
    const set = (fn, ms) => { w.timers.push({ id: ++w.id, at: w.now + (ms || 0), fn }); return w.id; };
    const doc = {
      createElement: () => ({ parentNode: null }),
      head: {
        appendChild(s) {
          s.parentNode = this; w.live.push(s); w.asked.push(s.src);
          const how = says(s.src);
          if (how === 'hang') return;
          set(() => land(s, typeof how === 'number' ? 'ok' : how), typeof how === 'number' ? how : 1);
        },
        removeChild(s) { s.parentNode = null; w.live = w.live.filter(x => x !== s); }
      }
    };
    const caches = held === undefined ? undefined
      : { match: u => (held === 'never' ? new Promise(() => {}) : held === 'throws' ? Promise.reject(new Error('no')) : Promise.resolve(held.includes(u) ? {} : undefined)) };
    if (caches) win.caches = caches;
    w.env = ['window', 'document', 'caches', 'setTimeout', 'clearTimeout'];
    w.val = [win, doc, caches, set, id => { w.timers = w.timers.filter(t => t.id !== id); }];
    w.load = new Function(...w.env, loader + '\nreturn window.lhcLoadLib;')(...w.val);
    w.settle = async p => {
      let out = null;
      p.then(v => { out = { lib: v }; }, e => { out = { err: e.message }; });
      for (let n = 0; n < 200 && !out; n++) {
        await new Promise(res => setImmediate(res));
        if (out) break;
        if (!w.timers.length) return { stuck: true };
        w.timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = w.timers.shift(); w.now = t.at; t.fn();
      }
      return Object.assign(out || { stuck: true }, { at: w.now });
    };
    return w;
  }
  if (loader) {
    const U = ['a', 'b', 'c'];
    const go = async (says, held, wait) => {
      const w = world(says, held);
      const out = await w.settle(w.load(U, () => w.win.Lib, wait || 1000));
      return { from: out.lib ? out.lib.from : null, err: out.err || null, stuck: !!out.stuck, at: out.at, asked: w.asked.join(''), left: w.live.map(s => s.src).join('') };
    };
    let g = await go(() => 'ok');
    check('the first address answers: the others are not asked', [g.from, g.asked], ['a', 'a']);
    g = await go(u => (u === 'c' ? 'ok' : 'fail'));
    check('two fail: the third, at once, and the failed tags are taken out', [g.from, g.asked, g.at < 50, g.left], ['c', 'abc', true, 'c']);
    g = await go(u => (u === 'a' ? 'junk' : 'ok'));
    check('one that loads and is not the library is passed over', [g.from, g.asked], ['b', 'ab']);
    g = await go(u => (u === 'a' ? 'hang' : 'ok'));
    check('one that never answers is given its time, then the next is asked', [g.from, g.at], ['b', 1001]);
    g = await go(u => ({ a: 1500, b: 'hang', c: 'ok' }[u]));
    check('a slow one is left to go on, and wins if it comes first', [g.from, g.asked, g.at], ['a', 'ab', 1500]);
    g = await go(u => ({ a: 1500, b: 'fail', c: 'fail' }[u]));
    check('...even once every other has failed', [g.from, g.at], ['a', 1500]);
    g = await go(() => 'fail');
    check('none: it says so, and leaves no tags', [!!g.err, g.asked, g.left, g.stuck], [true, 'abc', '', false]);
    g = await go(() => 'hang');
    check('none ever answers: it still ends', [!!g.err, g.at], [true, 4000]);
    g = await go(() => 'ok', ['b']);
    check('an address the offline worker holds is asked first', [g.from, g.asked], ['b', 'b']);
    g = await go(u => (u === 'c' ? 'ok' : 'fail'), ['c']);
    check('...so a device offline has it at once', [g.from, g.asked], ['c', 'c']);
    g = await go(() => 'ok', 'throws');
    check('a browser that will not say what it holds: in the order given', g.from, 'a');
    g = await go(() => 'ok', 'never');
    check('...nor waited for', [g.from, g.at < 2000], ['a', true]);
    const w = world(() => 'fail');
    w.win.Lib = { from: 'here' };
    const o = await w.settle(w.load(U, () => w.win.Lib));
    check('already on the page: nothing is asked', [o.lib && o.lib.from, w.asked.length], ['here', 0]);
  }

  // -------------------------------------------------------------------------
  section('5. The sheet music and the PowerPoint writer');
  async function through(code, call, lib, says) {
    if (!loader || !code) return { from: null, asked: [] };
    const w = world(says);
    // the stand-in's library under the name the app looks for
    Object.defineProperty(w.win, lib, { get() { return w.win.Lib ? { renderAbc: 1, from: w.win.Lib.from } : undefined; } });
    const f = new Function(...w.env, code + '\nreturn ' + call + ';')(...w.val);
    const first = await w.settle(f());
    const n = w.asked.length;
    const again = first.err ? await w.settle(f()) : null;
    return { from: first.lib ? first.lib.from : null, err: first.err || null, asked: w.asked.slice(0, n), again: again ? w.asked.length - n : 0 };
  }
  const vAbc = (/^  var _CC_ABCJS = [^]*?;\n/m.exec(SRC) || [''])[0], abc = lift(/^  function _ccAbcjs\(\) \{/);
  const ppt = lift(/^  function _sbLoadPptx\(\) \{/);
  const jobs = [['the sheet music', vAbc + abc, '_ccAbcjs', 'ABCJS', 3], ['the PowerPoint writer', 'var _sbPptxLoading = null;\n' + ppt, '_sbLoadPptx', 'PptxGenJS', 2]];
  const onDemand = [];
  for (const [name, code, call, lib, least] of jobs) {
    let q = await through(code, call, lib, u => (host(u) === 'cdn.jsdelivr.net' ? 'fail' : 'ok'));
    check('*' + name + ': jsDelivr refusing, it still comes', !!q.from);
    q = await through(code, call, lib, () => 'fail');
    const hosts = new Set(q.asked.map(host));
    onDemand.push(...q.asked);
    check(name + ': ' + least + ' addresses, each a host of its own', [q.asked.length, hosts.size], [least, least]);
    check('...one version, pinned, at every address', [q.asked.every(pinned), new Set(q.asked.map(u => (/(\d+\.\d+\.\d+)/.exec(u) || [])[1])).size], [true, 1]);
    check('...and after failing, the next time asks again', [!!q.err, q.again], [true, least]);
  }

  // -------------------------------------------------------------------------
  // The offline worker, over a network that answers as each host was measured
  // to on 2026-12-28.
  // -------------------------------------------------------------------------
  section('6. The offline worker');
  const ORIGIN = 'https://lhc-prep-tool.vercel.app';
  const JS = 'application/javascript; charset=utf-8', HTML = 'text/html; charset=UTF-8';
  const NET = { off: false, asked: [], at: {} };
  const answer = (o) => Object.assign({ status: 200, type: JS, cors: true, corp: false, body: 'file' }, o);
  const CHALLENGE = answer({ status: 403, type: HTML, cors: false, corp: true, body: 'Just a moment...' });
  function site(url) {
    if (NET.at[url]) return NET.at[url];
    const h = new URL(url).host;
    if (h === 'cdn.jsdelivr.net' && NET.jsd) return CHALLENGE;
    if (h === 'cdn.tailwindcss.com') return answer({ type: 'text/javascript', cors: false });
    if (url === ORIGIN + '/') return answer({ type: HTML, body: 'the app' });
    return answer({});
  }
  function Res(a, kind) {
    const opaque = kind === 'opaque', h = new Headers(opaque ? {} : { 'Content-Type': a.type });
    return { type: kind, status: opaque ? 0 : a.status, ok: !opaque && a.status >= 200 && a.status < 300, headers: h, real: a, clone() { return Res(a, kind); }, arrayBuffer() { return Promise.resolve(new ArrayBuffer(0)); } };
  }
  class Req { constructor(u, o) { this.url = new URL(typeof u === 'string' ? u : u.url, ORIGIN).href; this.method = 'GET'; this.mode = (o && o.mode) || 'cors'; this.credentials = (o && o.credentials) || 'same-origin'; this.headers = new Headers(); } }
  function net(input, init) {
    const q = typeof input === 'string' ? new Req(input, init) : input;
    NET.asked.push([q.url, q.mode, q.credentials]);
    if (NET.off) return Promise.reject(new TypeError('Failed to fetch'));
    const a = site(q.url), here = new URL(q.url).origin === ORIGIN;
    if (here) return Promise.resolve(Res(a, 'basic'));
    if (q.mode === 'no-cors') return a.corp ? Promise.reject(new TypeError('NotSameOrigin')) : Promise.resolve(Res(a, 'opaque'));
    return a.cors ? Promise.resolve(Res(a, 'cors')) : Promise.reject(new TypeError('CORS'));
  }
  const STORES = new Map();
  const key = u => new URL(typeof u === 'string' ? u : u.url, ORIGIN).href;
  const store = n => {
    if (!STORES.has(n)) {
      const m = new Map();
      STORES.set(n, { m, match: u => Promise.resolve(m.has(key(u)) ? m.get(key(u)).clone() : undefined), put: (u, x) => { m.set(key(u), x); return Promise.resolve(); }, keys: () => Promise.resolve([...m.keys()].map(u => ({ url: u }))), delete: u => Promise.resolve(m.delete(key(u))) });
    }
    return STORES.get(n);
  };
  const on = {};
  const box = {
    self: { location: { origin: ORIGIN }, addEventListener(t, f) { on[t] = f; }, skipWaiting() { return Promise.resolve(); }, clients: { claim() { return Promise.resolve(); } } },
    caches: { open: n => Promise.resolve(store(n)), keys: () => Promise.resolve([...STORES.keys()]), delete: n => Promise.resolve(STORES.delete(n)) },
    fetch: net, Headers, Response, Request: Req, URL, Promise, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} }
  };
  let ran = true;
  try { vm.runInNewContext(SW, box, { filename: 'sw.js' }); } catch (e) { ran = false; console.log('  sw.js did not run: ' + e.message); }
  check('sw.js runs', ran && !!on.fetch && !!on.install);
  const ASSETS = 'lhc-offline-v1-assets';
  const kept = u => { const x = store(ASSETS).m.get(key(u)); return x ? x.type + ' ' + x.real.status : null; };
  const quiet = async () => { for (let i = 0; i < 12; i++) await new Promise(r2 => setImmediate(r2)); };
  // the page's <script src>: 'runs', 'error', or 'junk' (an error page the browser cannot tell from a script)
  async function tag(u) {
    const q = new Req(u, { mode: 'no-cors', credentials: 'include' });
    let p = null;
    on.fetch({ request: q, respondWith(x) { p = Promise.resolve(x); }, waitUntil() {} });
    let out;
    try { const a = await (p || net(q)); out = a.type !== 'opaque' && !a.ok ? 'error' : a.real.type === HTML ? 'junk' : 'runs'; } catch (e) { out = 'error'; }
    await quiet();
    return out;
  }
  const install = async () => { let p = null; on.install({ waitUntil(x) { p = x; } }); await p; await quiet(); };
  const reset = () => { STORES.clear(); NET.off = false; NET.asked = []; NET.at = {}; NET.jsd = false; };

  const FILE = 'https://unpkg.com/some-lib@1.0.0/x.js';
  reset();
  check('a library is kept, readable', [await tag(FILE), kept(FILE)], ['runs', 'cors 200']);
  NET.asked = []; NET.off = true;
  check('...and given again without asking, offline too', [await tag(FILE), NET.asked.length], ['runs', 0]);
  reset(); NET.at[FILE] = answer({ status: 404, type: 'text/plain' });
  check('*a file that does not exist is not kept in its place', [await tag(FILE), kept(FILE)], ['error', null]);
  delete NET.at[FILE];
  check('*...so the address works once it is there', [await tag(FILE), kept(FILE)], ['runs', 'cors 200']);
  reset(); NET.at[FILE] = answer({ status: 503, type: HTML, cors: false });
  await tag(FILE);
  check('*an error page that cannot be read is not kept either', kept(FILE), null);
  reset(); NET.at[FILE] = answer({ status: 200, type: HTML });
  await tag(FILE);
  check('*...nor a web page that calls itself fine', kept(FILE), null);
  reset(); NET.jsd = true;
  check('jsDelivr\'s 403, as it was: the tag fails, nothing is kept', [await tag(OLD), kept(OLD)], ['error', null]);
  reset();
  const TW = 'https://cdn.tailwindcss.com';
  check('Tailwind\'s host lets nobody read its file: kept unread, as it always was', [await tag(TW), kept(TW)], ['runs', 'opaque 200']);
  NET.off = true;
  check('...and given offline', await tag(TW), 'runs');

  reset();
  await store(ASSETS).put(FILE, Res(answer({ status: 502, type: HTML }), 'opaque'));
  await tag(FILE);
  check('*an error page an earlier worker kept is replaced behind the page', kept(FILE), 'cors 200');
  NET.asked = [];
  check('...and once it has been read it is not asked for again', [await tag(FILE), NET.asked.length], ['runs', 0]);
  reset();
  await store(ASSETS).put(FILE, Res(answer({}), 'opaque'));
  NET.off = true;
  check('offline, a copy kept unread is still given, and stays', [await tag(FILE), kept(FILE)], ['runs', 'opaque 200']);

  if (own && own[0] === '/') {
    reset(); NET.jsd = true;
    await install();
    check('*installed with jsDelivr refusing: the library is kept', kept(own), 'basic 200');
    NET.off = true;
    check('*...and starts the app offline', await tag(own), 'runs');
    const pre = vm.runInNewContext(SW + '\n;PRECACHE_ASSETS', Object.assign({}, box));
    check('*the worker fetches ahead the very address the page asks for first', pre[0], own);
    reset(); NET.at[key(own)] = answer({ status: 404, type: HTML });
    await tag(own);
    check('our own 404 page is not kept as the library', kept(own), null);
    check('our own site is asked with the page\'s own sign-in, so a protected preview answers', NET.asked.map(a => a[2]), ['include']);
  } else check('*our own copy is the first address', own, '/vendor/...');
  reset();
  await store(ASSETS).put(OLD, Res(answer({}), 'opaque'));
  NET.off = true;
  check('a device from before, offline: its old copy answers the last address', await tag(OLD), 'runs');
  reset(); NET.at[FILE] = answer({ status: 404, type: 'text/plain' });
  let told = null, wait = null;
  on.message({ data: { type: 'lhc-precache', urls: [FILE] }, ports: [{ postMessage(m) { if (m.done) told = m; } }], waitUntil(p) { wait = p; } });
  await wait;
  check('Download for Sunday says what it could not keep', told && [told.kept, told.failed], [0, [FILE]]);

  const route = box._swRoute, addresses = all.concat(onDemand);
  check('every address a library comes from is one the worker keeps', addresses.filter(u => route(u, 'GET', false, ORIGIN) !== 'asset'), []);
  check('a library\'s address on this site has its version in its name', all.filter(u => u[0] === '/').every(pinned));

  console.log('\n' + '='.repeat(66));
  if (EXPECT_BROKEN) {
    const still = star.filter(s => s[1]);
    still.forEach(s => console.log('  passes on the old source: ' + s[0]));
    console.log((star.length - still.length) + ' of ' + star.length + ' marked checks fail, as they must on the source from before the fix');
    process.exit(still.length ? 1 : 0);
  }
  console.log(passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
