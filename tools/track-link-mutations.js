'use strict';
// Proves tools/practice-video-playlist-harness.js can fail on the SERVER's
// half of practice-track links (gotcha 167).
//
// tools/mutation-test.js mutates Index.html and nothing else; the short
// links' routes, their picture and the service worker live outside it. So,
// as tools/link-preview-mutations.js does: copy the files into a temp tree,
// break one thing in the copy, run the harness against the copy (--root,
// with the real Index.html handed to it by path), expect red.
//
// CASE 0 IS THE TOOL TESTING ITSELF: a harness that ignored --root and read
// the real files would pass every case below. If case 0 is missed, the run
// stops and says so.
//
// Every anchor must occur EXACTLY ONCE in its file (gotcha 124). Zero or
// several is reported as stale.
//
// USAGE
//   node tools/track-link-mutations.js
// Exit 0 = every mutation was caught.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'app/api/_lib/trackLinks.ts', 'app/api/_lib/linkPreview.ts', 'app/api/_lib/previewCards.ts', 'app/api/_lib/ogFonts.ts',
  'app/api/og/route.ts', 'app/t/[code]/route.ts', 'app/p/[code]/route.ts', 'public/sw.js',
];
const SRC = {};
FILES.forEach((f) => { SRC[f] = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); });

const TL = 'app/api/_lib/trackLinks.ts', OG = 'app/api/og/route.ts', CARDS = 'app/api/_lib/previewCards.ts', SW = 'public/sw.js';
const T = 'app/t/[code]/route.ts', P = 'app/p/[code]/route.ts';

// [file, what is broken, anchor, replacement]
const CASES = [
  [TL, 'a take\'s code is made from other digits of its id (case 0: the harness must read --root)',
    "  let n = parseInt(h.slice(0, 9), 16), out = '';",
    "  let n = parseInt(h.slice(1, 10), 16), out = '';"],
  [TL, 'the server\'s range for a code ends at its first id',
    "  return [f(h + '00000000000000000000000'), f(h + 'fffffffffffffffffffffff')];",
    "  return [f(h + '00000000000000000000000'), f(h + '00000000000000000000000')];"],
  [TL, 'a service\'s songbook is coded as its raw id',
    "  if (n) return k + Number(n[1]).toString(36);",
    "  if (n) return k.toUpperCase() + id;"],
  [TL, 'a playlist of any length is read',
    "  if (kind === 't' ? takes.length !== 1 : takes.length > 60) return null;",
    "  if (kind === 't' ? takes.length !== 1 : false) return null;"],
  [TL, 'a person waits for the database before being sent on',
    "  if (!fetcher) return NextResponse.redirect(target, 302);",
    "  if (!fetcher) { await loadTracks(rest || supabaseRest(supabaseConfig(process.env).url, supabaseConfig(process.env).key, 2500), x); return NextResponse.redirect(target, 302); }"],
  [TL, 'one take is sent to the playlist',
    "(x.kind === 't' ? '&sbTake=' + x.takes[0] : '&sbPlay=' + (x.takes.length ? x.takes.join('.') : 'all'))",
    "('&sbPlay=' + (x.takes.length ? x.takes.join('.') : 'all'))"],
  [TL, 'the small page may be kept by a cache and handed to a person',
    "headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },",
    "headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=60' },"],
  [TL, 'a take with the same code in another song is picked oldest first',
    "      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0];",
    "      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))[0];"],
  [TL, 'a video is not said to be one',
    "export function isVideoPath(p: unknown): boolean { return /\\/video\\/[^/]+$/.test(String(p || '').split('?')[0]); }",
    "export function isVideoPath(p: unknown): boolean { return false; }"],
  [TL, 'the picture keeps no version, so a changed list keeps its old picture',
    "  if (opts.v) p.set('v', opts.v);\n",
    ''],
  [OG, '/api/og does not draw tracks',
    "  const card = tracks ? tracksCard(tracks.model, width, height, { rose: roseSrc })",
    "  const card = false ? tracksCard(tracks.model, width, height, { rose: roseSrc })"],
  [OG, 'tracks that cannot be read are kept a day',
    "  const cache = (tr ? !tracks : !loaded && target.kind !== 'app')",
    "  const cache = (tr ? false : !loaded && target.kind !== 'app')"],
  [CARDS, 'a long list does not say how many more',
    "'+ ' + left + more",
    "''"],
  [T, '/t/ is read as a playlist',
    "  return trackRoute(req, 't', code);",
    "  return trackRoute(req, 'p', code);"],
  [P, '/p/ is read as one take',
    "  return trackRoute(req, 'p', code);",
    "  return trackRoute(req, 't', code);"],
  [SW, 'the worker answers a short link with the shell',
    "  if (isNavigate && u.origin === here && /^\\/[tp]\\/[^\\/]+\\/?$/.test(u.pathname)) return null;\n",
    ''],
  // ---- /p/<book>: the songbook's every recording (2026-12-16, gotcha 180)
  [TL, 'a link to the songbook alone is read as nothing',
    "  const m = /^([A-Za-z][A-Za-z0-9_.:-]{0,120})(?:~((?:[A-Za-z0-9_-]{6})+))?$/.exec(c);",
    "  const m = /^([A-Za-z][A-Za-z0-9_.:-]{0,120})~((?:[A-Za-z0-9_-]{6})+)$/.exec(c);"],
  [TL, 'the songbook\'s link is sent on with no sbPlay=all',
    "(x.takes.length ? x.takes.join('.') : 'all')",
    "x.takes.join('.')"],
  [TL, 'a standalone songbook\'s takes are looked for under its own id',
    "  return m[1] === 'order' ? m[2] : 'standalone_' + m[2];",
    "  return m[2];"],
  [TL, 'the songbook\'s songs come in the order their takes were made',
    "  return first.slice().sort((a, b) => (at(a) !== at(b) ? (at(a) < at(b) ? -1 : 1) : first.indexOf(a) - first.indexOf(b))).map((k) => ({",
    "  return first.slice().map((k) => ({"],
  [TL, 'the songbook\'s link reads nothing',
    "  if (!x.takes.length) return loadBook(rest, x);\n",
    ""],
  [TL, 'the songbook\'s link reads another songbook\'s takes',
    "&order_id=eq.' + enc(oid) + '&order=created_at.asc&limit=1000'",
    "&order_id=eq.x&order=created_at.asc&limit=1000'"],
  [CARDS, 'the songbook\'s picture lists no songs',
    "  const list = m.songs ? m.songs.map((x) => ({ song: x.song, take: x.n + ' recording' + (x.n === 1 ? '' : 's'), dur: x.dur, video: x.video })) : m.tracks;",
    "  const list = m.tracks;"],
];

const LIMIT = Math.max(2, Math.min(6, (os.cpus() || { length: 4 }).length));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lhc-track-links-'));

function count(hay, needle) { let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) >= 0) { n++; i += needle.length || 1; } return n; }

function runCase(i) {
  const [file, what, from, to] = CASES[i];
  const n = count(SRC[file], from);
  if (n !== 1) return Promise.resolve({ i, what, verdict: 'stale', n });
  const dir = path.join(TMP, 'c' + i);
  FILES.forEach((f) => {
    const out = path.join(dir, f);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, f === file ? SRC[f].split(from).join(to) : SRC[f]);
  });
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, 'practice-video-playlist-harness.js'), path.join(ROOT, 'Index.html'), '--root', dir], { timeout: 120000 }, (err) => {
      resolve({ i, what, verdict: err ? 'caught' : 'missed' });
    });
  });
}

(async () => {
  console.log('\nmutating the practice-track links\' routes, picture and worker; each case must be caught\n');
  // Case 0 first, alone: if it is missed nothing after it means anything.
  const first = await runCase(0);
  if (first.verdict !== 'caught') {
    console.log('  ' + (first.verdict === 'stale' ? 'STALE' : 'MISS ') + ' ' + first.what);
    console.log('\nThe harness did not see the server\'s codes change: it is not reading the files');
    console.log('it is handed (--root), so every result below would be worthless. Stopping.');
    process.exit(1);
  }
  const results = [first];
  let next = 1;
  await Promise.all(Array.from({ length: LIMIT }, async () => {
    while (next < CASES.length) { const i = next++; results[i] = await runCase(i); }
  }));
  let caught = 0, missed = 0, stale = 0;
  results.forEach((r) => {
    if (r.verdict === 'caught') { caught++; console.log('  ok    ' + r.what); }
    else if (r.verdict === 'stale') { stale++; console.log('  STALE ' + r.what + '\n        the anchor occurs ' + r.n + ' times; it must occur once'); }
    else { missed++; console.log('  MISS  ' + r.what + '\n        the harness stayed green with this broken'); }
  });
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  console.log('\n' + caught + ' caught, ' + missed + ' missed, ' + stale + ' stale');
  process.exit(missed || stale ? 1 : 0);
})();
