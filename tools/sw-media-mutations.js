'use strict';
// Proves tools/sw-media-range-harness.js can fail (gotcha 165).
//
// tools/mutation-test.js mutates Index.html and nothing else; this change
// lives in public/sw.js. So, as tools/link-preview-mutations.js does: copy the
// worker, break one thing in the copy, run the harness against the copy
// (--sw), expect red.
//
// CASE 0 IS THE TOOL TESTING ITSELF: a harness that ignored --sw and read the
// real worker would pass every case below. If case 0 is missed, the run stops
// and says so.
//
// Every anchor must occur EXACTLY ONCE (gotcha 124); zero or several is
// reported as stale.
//
// USAGE
//   node tools/sw-media-mutations.js
// Exit 0 = every mutation was caught.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SW = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8').replace(/\r\n/g, '\n');
const HARNESS = path.join(__dirname, 'sw-media-range-harness.js');

// [what is broken, anchor, replacement]
const CASES = [
  ['a practice take is routed through the worker again (case 0: the harness must read --sw)',
    "      if (u.pathname.indexOf('/practice-recordings/') !== -1) return null;\n", ''],
  ['a range request is answered cache-first again',
    "  if (_rangeOf(req))    { e.respondWith(_rangeAnswer(kind, req)); return; }\n", ''],
  ['a readable request is handed the opaque copy',
    "      if (hit && !(hit.type === 'opaque' && request.mode === 'cors')) return hit;",
    "      if (hit) return hit;"],
  ['offline, a readable request gets nothing rather than the opaque copy',
    "        if (hit) return hit;\n        throw err;", "        throw err;"],
  ['offline, a range is answered with the whole kept file',
    "      return _rangeFromCopy(hit, _rangeOf(request));", "      return hit;"],
  ['the cut piece does not say how long the file is',
    "h.set('Content-Range', 'bytes ' + span[0] + '-' + span[1] + '/' + total);",
    "h.set('Content-Range', 'bytes ' + span[0] + '-' + span[1]);"],
  ['a range past the end is not a 416',
    "    if (!span) {", "    if (false) {"],
  ['"bytes=-n" is read from the start',
    "  if (m[1] === '') { a = Math.max(0, total - parseInt(m[2], 10)); b = total - 1; }",
    "  if (m[1] === '') { a = 0; b = total - 1; }"],
  ['a range past the end is not held to the file',
    "b = m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1);",
    "b = m[2] === '' ? total - 1 : parseInt(m[2], 10);"],
  ['the new worker deletes nothing',
    "    }).then(_purgeMedia).then(function () { return self.clients.claim(); })",
    "    }).then(function () { return self.clients.claim(); })"],
  ['a take kept whole survives the new worker',
    "        if (p.indexOf('/practice-recordings/') !== -1) return c.delete(req);\n", ''],
  ['the new worker deletes a video kept whole and readable',
    "          if (!res || res.type === 'opaque' || res.status !== 200) return c.delete(req);",
    "          return c.delete(req);"],
  ['the new worker deletes pictures too',
    "        if (!AV_EXT.test(p)) return null;\n", ''],
  ['a range always comes from the cache, network or not',
    "  return fetch(request).catch(function (err) {\n    return caches.open(CACHE_OF[kind]).then(function (c) {",
    "  return Promise.reject(new Error('x')).catch(function (err) {\n    return caches.open(CACHE_OF[kind]).then(function (c) {"],
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-mut-'));
let caught = 0, missed = 0, stale = 0;
(async () => {
  for (let i = 0; i < CASES.length; i++) {
    const [what, a, b] = CASES[i];
    const n = SW.split(a).length - 1;
    if (n !== 1) { stale++; console.log('  STALE  ' + what + ' (anchor found ' + n + ' times)'); continue; }
    const file = path.join(tmp, 'sw-' + i + '.js');
    fs.writeFileSync(file, SW.replace(a, b));
    const err = await new Promise(r => execFile('node', [HARNESS, '--sw', file], e => r(e)));
    if (err) { caught++; console.log('  ok     ' + what); }
    else {
      missed++; console.log('  MISSED ' + what);
      if (i === 0) { console.log('\nCase 0 was missed: the harness is not reading --sw. Stopping.'); break; }
    }
  }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  console.log('\n' + CASES.length + ' cases: ' + caught + ' caught, ' + missed + ' missed, ' + stale + ' stale');
  process.exit(missed || stale ? 1 : 0);
})();
