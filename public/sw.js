/* LHC Worship Prep — offline service worker.
 *
 * WHY THIS EXISTS
 * The church runs the service from this app. Until this file there was no
 * service worker at all, so a dropped connection mid-service left the operator
 * one refresh away from a blank screen: `/` is a dynamic Next route with no
 * Cache-Control, and the page cannot render without supabase-js (our own copy
 * since 2026-12-28, gotcha 231) and three third-party resources (Tailwind's
 * CDN build, Font Awesome, Google Fonts).
 *
 * THE RULE THAT SHAPES EVERYTHING HERE
 * A service worker that serves a stale app is WORSE than no service worker.
 * The shell is one 7.3 MB file that redeploys on every push; if this cached it
 * first, the church would run an old build with no way to tell. So the shell is
 * network-first and only falls back to the cache when the network does not
 * answer. Everything that is immutable — versioned CDN files, Storage objects
 * whose paths carry a timestamp — is cache-first.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO
 * It never touches a write. Offline is read-only, because `SBQ.saveOrder` is a
 * whole-order prune whose safety rails live in page memory; replaying a stored
 * payload later would re-assert deletion authority the client no longer has.
 * See CLAUDE.md gotcha 76.
 */
'use strict';

/* Bump BUILD to retire every old cache in one go. */
var BUILD  = 'lhc-offline-v1';
var SHELL  = BUILD + '-shell';
var ASSETS = BUILD + '-assets';
var DATA   = BUILD + '-data';
var MEDIA  = BUILD + '-media';
var MINE   = [SHELL, ASSETS, DATA, MEDIA];

var SUPA_HOST = 'jypzhumcdifxnazexdcu.supabase.co';

/* Hosts whose files are versioned or immutable, so cache-first is safe. */
var ASSET_HOSTS = [
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

/* The hosts above that do not let their files be READ (no CORS header, measured
   2026-12-28). A copy of one can only be kept unread, so it is, for these and
   for no other: see _mayKeep. */
var UNREAD_HOSTS = ['cdn.tailwindcss.com'];

/* The render-blocking four, plus the three loaded at the end of the body.
   The first is the database library, without which the app does not start:
   the same address as its first <script> tag in Index.html (gotcha 231, and
   tools/library-address-harness.js holds the two together). Without the next
   two the page paints as unstyled HTML with empty boxes where every icon
   should be. */
var PRECACHE_ASSETS = [
  '/vendor/supabase-js-2.121.0.js',
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700;800&family=Lato:wght@300;400;600;700&family=Poppins:wght@300;400;500;600;700&family=Playfair+Display:wght@400;500;600;700&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
];

/* Only the document goes in the shell cache. The icons and the manifest are
   routed to ASSETS by _swRoute, and precaching them anywhere else would store
   a copy no request ever reads. */
var PRECACHE_SHELL = ['/'];

var PRECACHE_ICONS = [
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/icon.svg',
  '/lhc-jubilee-55-light.png',
  '/lhc-luther-rose.png'
];

/* ------------------------------------------------------------------ *
 * The routing decision, as one pure function.
 *
 * Kept pure and exported below so tools/offline-service-worker-harness.js
 * can run it without a browser: this is the part where a wrong answer is
 * silent and only shows up on a Sunday.
 *
 * Returns the cache a request belongs to, or null to leave it alone.
 * ------------------------------------------------------------------ */
function _swOrigin() {
  return (typeof self !== 'undefined' && self.location) ? self.location.origin : '';
}

function _swRoute(rawUrl, method, isNavigate, origin) {
  if (method && method !== 'GET') return null;   // never a write

  /* `origin` is injected by the harness. In the worker it is self's own; a
     bare `self` would be a ReferenceError under Node, and this function has
     to be runnable there or it cannot be tested at all. */
  var here = origin || _swOrigin() || 'https://lhc-prep-tool.vercel.app';
  var u;
  try { u = new URL(rawUrl, here); }
  catch (e) { return null; }

  /* A practice track's short link (/t/<code>, /p/<code>) goes to the
     network: the server answers it with a redirect to the ?sb= link, or
     with a preview for WhatsApp. Answered with the shell instead, the page
     would open on Home (gotcha 167). The page reads the path too, for an
     older worker that still answers it from its copy. */
  if (isNavigate && u.origin === here && /^\/[tp]\/[^\/]+\/?$/.test(u.pathname)) return null;
  /* Every navigation is the one shell, whatever the query string. A deep link
     (?order=..., ?view=..., a share-target arrival) must open the SAME cached
     document, or every link but the bare root would miss. */
  if (isNavigate) return 'shell';

  var sameOrigin = (u.origin === here);

  if (sameOrigin) {
    if (u.pathname === '/' || u.pathname === '/index.html') return 'shell';
    /* The API routes are all POST authoring calls; the two GETs among them
       (bible-passage) are live lookups that must never be answered stale. */
    if (u.pathname.indexOf('/api/') === 0) return null;
    if (u.pathname === '/sw.js') return null;
    /* Our own copies of libraries. The version is in the file's name, so a
       copy kept is never an old one. */
    if (u.pathname.indexOf('/vendor/') === 0) return 'asset';
    if (/\.(?:png|svg|ico|webmanifest|json)$/.test(u.pathname)) return 'asset';
    return null;
  }

  if (u.host === SUPA_HOST) {
    if (u.pathname.indexOf('/rest/v1/') === 0) return 'data';
    /* Matched on the PREFIX, never the bucket name: the bucket is
       "Liturgy Files" and appears both encoded and plain across the app. */
    if (u.pathname.indexOf('/storage/v1/object/public/') === 0) {
      /* A practice take is PLAYED, never shown: an <audio> asks for it a byte
         range at a time, and nothing offline needs it (gotcha 88). Left to the
         browser. Routed here, Safari's first ask -- bytes 0-1, no-cors -- came
         back opaque, WebKit's Cache.put does not see the 206 inside an opaque
         response, and those two bytes were the take on that device for good
         (gotcha 165). */
      if (u.pathname.indexOf('/practice-recordings/') !== -1) return null;
      return 'media';
    }
    return null;   /* auth, realtime, signed URLs */
  }

  for (var i = 0; i < ASSET_HOSTS.length; i++) {
    if (u.host === ASSET_HOSTS[i]) return 'asset';
  }
  return null;
}

var CACHE_OF = { shell: SHELL, asset: ASSETS, data: DATA, media: MEDIA };

/* The shell is stored under "/" whatever query string it was asked for. */
function _keyFor(kind, request) {
  return kind === 'shell' ? new Request(self.location.origin + '/') : request;
}

/* ------------------------------------------------------------------ *
 * Strategies
 * ------------------------------------------------------------------ */

/* Is this answer the kind of thing it claims to be?
 *
 * THE CASE THIS EXISTS FOR is the one the church actually has: a hotspot or a
 * guest network whose sign-in page intercepts everything. It answers a REST
 * read with 200 and an HTML login form. Cached, that becomes "the order" for
 * as long as the cache lives -- a worse failure than no cache at all, and one
 * that would survive the network coming back. So a data response has to smell
 * like JSON and a shell response like HTML before it is kept or served.
 */
function _looksRight(kind, res) {
  if (!res) return false;
  /* An opaque cross-origin response has no readable headers; it is only used
     for assets, which are replayable whatever they are. */
  if (res.type === 'opaque') return kind === 'asset' || kind === 'media';
  var ct = (res.headers && res.headers.get('content-type')) || '';
  if (kind === 'data')  return ct.indexOf('json') !== -1;
  if (kind === 'shell') return ct.indexOf('html') !== -1;
  /* No library, stylesheet, font or icon is a web page: one that says it is
     is a sign-in form or an error in its place. */
  if (kind === 'asset') return ct.indexOf('text/html') === -1;
  return true;
}

function _hostIn(url, hosts) {
  try { return hosts.indexOf(new URL(url, _swOrigin() || undefined).host) !== -1; }
  catch (e) { return false; }
}

/* May this answer be kept, to be given cache-first from now on?
 *
 * An answer that cannot be read (opaque) hides its status: a 404 page and the
 * library look the same, and one kept by mistake is what that address answers
 * on this device for good. So an asset is kept unread only from the hosts that
 * give no other choice (gotcha 231). Media stays as it was: a picture in our
 * own Storage.
 */
function _mayKeep(kind, url, res) {
  if (!res) return false;
  if (res.type === 'opaque') return kind === 'media' || (kind === 'asset' && _hostIn(url, UNREAD_HOSTS));
  return res.ok && _looksRight(kind, res);
}

/* An asset, asked for so that its answer can be read. A page's <script> and
 * <link> ask no-cors, which is what makes an answer opaque; every host above
 * but Tailwind's lets the same file be asked for readably, and the page may be
 * handed that. If it is refused, ask as the page did: it gets its answer, and
 * _mayKeep does not keep it.
 */
function _askAsset(request) {
  if (request.mode !== 'no-cors' || !_hostIn(request.url, ASSET_HOSTS) ||
      _hostIn(request.url, UNREAD_HOSTS)) return fetch(request);
  return fetch(request.url, { mode: 'cors', credentials: 'omit' })
    .catch(function () { return fetch(request); });
}

/* Say so when an answer came out of the cache rather than off the network.
 *
 * WITHOUT THIS THE PAGE CANNOT TELL, and that is not a small thing: a worker
 * doing its job makes every read RESOLVE, so window.LHC_Net saw success and
 * the offline banner stayed hidden through a whole service running on cached
 * data. Measured -- with every Supabase read failing, LHC_Net.reachable() was
 * still true and the operator got no word that they were offline. The header
 * is the only channel a worker has to the page that rides along with the
 * response itself.
 *
 * Only ever added to a response the page is about to read as data, never to
 * an opaque one (no readable headers, and a new Response built from one is
 * broken).
 */
function _fromCache(res) {
  if (!res || res.type === 'opaque') return res;
  try {
    var h = new Headers(res.headers);
    h.set('X-LHC-From-Cache', '1');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  } catch (e) {
    return res;      /* better the un-stamped answer than none */
  }
}

function _networkFirst(kind, request, timeoutMs) {
  var key = _keyFor(kind, request);
  var cache = CACHE_OF[kind];
  return new Promise(function (resolve) {
    var settled = false;
    function fallBack(res) {
      if (settled) return;
      settled = true;
      caches.open(cache).then(function (c) {
        return c.match(key, { ignoreVary: true });
      }).then(function (hit) {
        /* With nothing cached, hand back whatever the network said -- a real
           500 or a portal page is more use to the caller than Response.error,
           which the app reports as "Supabase not ready". */
        resolve(hit ? _fromCache(hit) : (res || Response.error()));
      }).catch(function () { resolve(res || Response.error()); });
    }
    var timer = timeoutMs ? setTimeout(function () { fallBack(null); }, timeoutMs) : 0;
    fetch(request).then(function (res) {
      if (timer) clearTimeout(timer);
      /* Only a clean, complete answer of the right KIND is worth keeping. A
         redirect or an error page cached as the shell would be the stale-app
         failure in another coat. */
      var good = !!(res && res.ok && res.type !== 'opaqueredirect' && _looksRight(kind, res));
      if (good) {
        var copy = res.clone();
        caches.open(cache).then(function (c) { c.put(key, copy); }).catch(function () {});
      }
      if (settled) return;        /* the timeout already served the cache */
      /* A 5xx, or a portal's login page, is a failure dressed as an answer.
         Prefer what we have over handing the app something it will parse as
         an order and find empty. */
      if (!good) { fallBack(res); return; }
      settled = true;
      resolve(res);
    }).catch(function () { fallBack(null); });
  });
}

function _cacheFirst(kind, request) {
  var cache = CACHE_OF[kind];
  return caches.open(cache).then(function (c) {
    return c.match(request, { ignoreVary: true }).then(function (hit) {
      /* An opaque copy cannot be read by a request that must read it (cors:
         a script's fetch(), a webfont): ask the network, and keep what it
         says; the opaque copy is the answer only when there is no network. */
      if (hit && !(hit.type === 'opaque' && request.mode === 'cors')) {
        /* Kept unread by the worker before this one: given now, and asked for
           again behind it, so that if it is an error page the next time is
           right. Once it has been read it is not asked for again. */
        if (kind === 'asset' && hit.type === 'opaque' && !_hostIn(request.url, UNREAD_HOSTS)) {
          _warm(c, request.url, kind);
        }
        return hit;
      }
      return (kind === 'asset' ? _askAsset(request) : fetch(request)).then(function (res) {
        /* (A range never comes here: see _rangeAnswer.) */
        if (_mayKeep(kind, request.url, res)) {
          c.put(request, res.clone()).catch(function () {});
        }
        return res;
      }, function (err) {
        if (hit) return hit;
        throw err;
      });
    });
  });
}

/* ------------------------------------------------------------------ *
 * Byte ranges: an <audio> or <video> asks for its file a piece at a time.
 *
 * A piece is never kept, and a range is never answered with a whole file
 * from the cache: Safari asks for bytes 0-1 first, as a no-cors request,
 * and a cache-first answer kept those two bytes as the file (gotcha 165).
 * So a range goes to the network, as the browser would send it; only with no
 * network is it cut from a copy kept whole -- a readable 200, the way
 * "Download for Sunday" keeps a video -- as a real 206.
 * ------------------------------------------------------------------ */
function _rangeOf(request) {
  try { return (request && request.headers && request.headers.get('range')) || ''; }
  catch (e) { return ''; }
}

/* Pure: "bytes=a-b", "bytes=a-" or "bytes=-n" of a file of `total` bytes, as
   [first, last] (inclusive); null when it asks for nothing this file has. */
function _rangeSpan(header, total) {
  var m = /^bytes=(\d*)-(\d*)$/i.exec(String(header || '').replace(/\s+/g, ''));
  if (!m || (m[1] === '' && m[2] === '') || !(total > 0)) return null;
  var a, b;
  if (m[1] === '') { a = Math.max(0, total - parseInt(m[2], 10)); b = total - 1; }
  else {
    a = parseInt(m[1], 10);
    b = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1);
  }
  if (!(a <= b) || a >= total) return null;
  return [a, b];
}

function _rangeFromCopy(res, header) {
  if (!res || res.type === 'opaque' || res.status !== 200) return res;   /* nothing to cut */
  return res.arrayBuffer().then(function (buf) {
    var total = buf.byteLength, span = _rangeSpan(header, total);
    var h = new Headers(res.headers);
    h.set('X-LHC-From-Cache', '1');
    if (!span) {
      h.set('Content-Range', 'bytes */' + total);
      h.set('Content-Length', '0');
      return new Response(null, { status: 416, statusText: 'Range Not Satisfiable', headers: h });
    }
    h.set('Content-Range', 'bytes ' + span[0] + '-' + span[1] + '/' + total);
    h.set('Content-Length', String(span[1] - span[0] + 1));
    return new Response(buf.slice(span[0], span[1] + 1),
      { status: 206, statusText: 'Partial Content', headers: h });
  });
}

function _rangeAnswer(kind, request) {
  return fetch(request).catch(function (err) {
    return caches.open(CACHE_OF[kind]).then(function (c) {
      return c.match(request.url, { ignoreVary: true });
    }).then(function (hit) {
      if (!hit) throw err;
      return _rangeFromCopy(hit, _rangeOf(request));
    });
  });
}

/* ------------------------------------------------------------------ *
 * Lifecycle
 * ------------------------------------------------------------------ */

self.addEventListener('install', function (e) {
  e.waitUntil(
    Promise.all([
      caches.open(SHELL).then(function (c) {
        /* addAll is all-or-nothing; one unreachable icon must not stop the
           shell being cached, so each is put on its own. */
        return Promise.all(PRECACHE_SHELL.map(function (u) { return _warm(c, u, 'shell'); }));
      }),
      caches.open(ASSETS).then(function (c) {
        return Promise.all(PRECACHE_ASSETS.concat(PRECACHE_ICONS)
          .map(function (u) { return _warm(c, u, 'asset'); }));
      })
    ]).then(function () { return self.skipWaiting(); })
  );
});

/* What an earlier worker kept that can only do harm (gotcha 165): every
   practice take -- none should have been kept -- and every audio or video kept
   opaque or partial, which on an iPhone or iPad may be the two bytes Safari
   asked for first. A copy kept whole and readable stays. */
var AV_EXT = /\.(?:mp4|m4a|m4b|m4v|mov|webm|mp3|wav|ogg|oga|opus|aac|flac)$/i;
function _purgeMedia() {
  return caches.open(MEDIA).then(function (c) {
    return c.keys().then(function (keys) {
      return Promise.all(keys.map(function (req) {
        var p = '';
        try { p = decodeURIComponent(new URL(req.url).pathname); } catch (e) { p = String(req.url || ''); }
        if (p.indexOf('/practice-recordings/') !== -1) return c.delete(req);
        if (!AV_EXT.test(p)) return null;
        return c.match(req).then(function (res) {
          if (!res || res.type === 'opaque' || res.status !== 200) return c.delete(req);
          return null;
        });
      }));
    });
  }).catch(function () {});
}

function _warm(cache, url, kind) {
  return fetch(url, { credentials: 'omit' })
    .catch(function () { return fetch(new Request(url, { mode: 'no-cors' })); })
    .then(function (res) {
      if (!_mayKeep(kind, url, res)) return false;
      return cache.put(url, res).then(function () { return true; });
    })
    .catch(function () { return false; });
}

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (n) {
        /* Only ever delete caches this worker owns. The app keeps its own
           IndexedDB for slide backgrounds; nothing else here is ours. */
        if (n.indexOf('lhc-offline-') === 0 && MINE.indexOf(n) === -1) return caches.delete(n);
        return null;
      }));
    }).then(_purgeMedia).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  var kind = _swRoute(req.url, req.method, req.mode === 'navigate');
  if (!kind) return;                       /* untouched: the browser's own */

  if (kind === 'shell') { e.respondWith(_networkFirst('shell', req, 3000)); return; }
  if (kind === 'data')  { e.respondWith(_networkFirst('data',  req, 6000)); return; }
  if (_rangeOf(req))    { e.respondWith(_rangeAnswer(kind, req)); return; }
  e.respondWith(_cacheFirst(kind, req));   /* asset, media */
});

/* ------------------------------------------------------------------ *
 * "Download for Sunday"
 *
 * The page sends the list of URLs a service needs; the worker fetches each and
 * files it in the cache _swRoute would read it from, so the download and the
 * live request can never disagree about where something lives. Progress goes
 * back over the message port so the page can show it.
 * ------------------------------------------------------------------ */
self.addEventListener('message', function (e) {
  var d = e.data || {};
  var port = e.ports && e.ports[0];

  if (d.type === 'lhc-sw-info') {
    if (port) port.postMessage({ build: BUILD, caches: MINE });
    return;
  }

  if (d.type === 'lhc-precache' && Array.isArray(d.urls)) {
    var urls = d.urls.filter(Boolean);
    var done = 0, kept = 0, bytes = 0, failed = [];
    var run = urls.map(function (u) {
      var kind = _swRoute(u, 'GET', false);
      if (!kind) { done++; return Promise.resolve(); }
      return caches.open(CACHE_OF[kind]).then(function (c) {
        return _warm(c, u, kind).then(function (ok) {
          done++;
          if (!ok) { failed.push(u); }
          else {
            kept++;
            return c.match(u, { ignoreVary: true }).then(function (hit) {
              if (!hit) return;
              /* Opaque responses report 0; the total is a floor, not a lie. */
              return hit.clone().arrayBuffer().then(function (b) { bytes += b.byteLength; })
                .catch(function () {});
            });
          }
        });
      }).catch(function () { done++; failed.push(u); })
        .then(function () {
          if (port) port.postMessage({ progress: done, total: urls.length });
        });
    });
    e.waitUntil(Promise.all(run).then(function () {
      if (port) port.postMessage({ done: true, kept: kept, bytes: bytes, failed: failed });
    }));
    return;
  }

  if (d.type === 'lhc-clear-offline') {
    e.waitUntil(Promise.all([DATA, MEDIA].map(function (n) { return caches.delete(n); }))
      .then(function () { if (port) port.postMessage({ cleared: true }); }));
  }
});

/* No Node shim here on purpose. tools/offline-service-worker-harness.js
   lifts _swRoute out of this file's TEXT and runs it, the way every other
   harness in tools/ slices a function out of Index.html — so this file stays
   a service worker and nothing else. */
