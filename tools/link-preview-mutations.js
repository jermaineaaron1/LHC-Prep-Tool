'use strict';
// Proves tools/link-preview-harness.js can fail (gotcha 148).
//
// tools/mutation-test.js mutates Index.html and nothing else; this change
// lives in app/route.ts and app/api. So, as tools/scan-route-mutations.js
// does for its route: copy the files into a temp tree, break one thing in the
// copy, run the harness against the copy (--root), expect red.
//
// CASE 0 IS THE TOOL TESTING ITSELF: a harness that ignored --root and read
// the real files would pass every case below. If case 0 is missed, the run
// stops and says so.
//
// Every anchor must occur EXACTLY ONCE in its file (gotcha 124: a
// String.replace that lands on another copy of the line breaks the wrong
// place, and the case reads as a weak check when the check was never run
// against the change it describes). Zero or several is reported as stale.
//
// USAGE
//   node tools/link-preview-mutations.js
// Exit 0 = every mutation was caught.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const FILES = ['app/route.ts', 'app/api/og/route.ts', 'app/api/_lib/linkPreview.ts', 'app/api/_lib/previewCards.ts', 'app/api/_lib/ogFonts.ts'];
const SRC = {};
FILES.forEach((f) => { SRC[f] = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); });

const R = 'app/route.ts', OG = 'app/api/og/route.ts', LIB = 'app/api/_lib/linkPreview.ts', CARDS = 'app/api/_lib/previewCards.ts';

// [file, what is broken, anchor, replacement]
const CASES = [
  [R, 'the page is served with no tags at all (case 0: the harness must read --root)',
    "  const html = injectMeta(await readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8'), meta.tags, meta.title);",
    "  const html = await readFile(path.join(process.cwd(), 'dist', 'index.html'), 'utf8');"],
  [R, 'a person\'s browser waits for the database too',
    "  if (fetcher && target.kind !== 'app') {",
    "  if (target.kind !== 'app') {"],
  [R, 'the page reads everything the picture does (two rounds, not one)',
    "target, undefined, { lite: true }), 4000, null);",
    "target), 4000, null);"],
  [LIB, 'the roster is read for an order that names its own day',
    '      const needDay = !opts.lite || !plain(o.occasion);',
    '      const needDay = true;'],
  [LIB, 'the library\'s keys are read for the page\'s tags',
    "t.kind === 'songbook' && !opts.lite ?",
    "t.kind === 'songbook' ?"],
  [R, 'a preview fetcher is handed the 9 MB app',
    "  if (fetcher) {\n    return new NextResponse(previewDoc(",
    "  if (false) {\n    return new NextResponse(previewDoc("],
  [R, 'the small page may be kept by a cache and handed to the next person',
    "'Cache-Control': 'private, no-store'",
    "'Cache-Control': 'public, s-maxage=60'"],
  [R, '?full=1 no longer gives the app',
    "&& searchParams.get('full') !== '1';",
    ';'],
  [R, '&ogshape= is not read',
    "  const shape = shapeOf(searchParams.get('ogshape'));",
    "  const shape = shapeOf('');"],
  [LIB, 'a shape that is not one of the five is drawn anyway',
    '  return Object.prototype.hasOwnProperty.call(SIZES, s) ? s : DEFAULT_SHAPE;',
    '  return (s || DEFAULT_SHAPE) as Shape;'],
  [R, 'the calendar redirect is lost',
    "  if (searchParams.get('action') === 'calendar') {",
    "  if (false) {"],
  [LIB, 'the tags are put in with a string replacement, which reads "$&"',
    "  let out = html.replace(/<title>[^<]*<\\/title>/, (m) => {\n    done = true;\n    return (title ? '<title>' + esc(title) + '</title>' : m) + '\\n  ' + tags;\n  });",
    "  let out = html.replace(/<title>[^<]*<\\/title>/, (title ? '<title>' + esc(title) + '</title>' : '$&') + '\\n  ' + tags);\n  done = out !== html;"],
  [LIB, 'a quote in a name ends its attribute',
    ".replace(/\"/g, '&quot;')",
    ''],
  [LIB, 'WhatsApp is not known as a preview fetcher',
    'const PREVIEW_UA = /WhatsApp|',
    'const PREVIEW_UA = /'],
  [LIB, 'an app\'s own browser (Pinterest) is taken for a fetcher',
    '|Pinterestbot|',
    '|Pinterest|'],
  [LIB, 'view=songs is the liturgy, not the songbook',
    "    if (view === 'songs') return { kind: 'songbook', book: 'order', id: order, song: '' };\n",
    ''],
  [LIB, 'an id is not checked before it is read',
    'const ID_RE = /^[A-Za-z0-9_.:-]{1,120}$/;',
    'const ID_RE = /^.+$/;'],
  [LIB, 'the picture is not told the version of the order',
    "  if (opts.v) p.set('v', opts.v);",
    ''],
  [LIB, 'the bypass is left in the shared address',
    "['x-vercel-protection-bypass', 'x-vercel-set-bypass-cookie', 'ogshape', 'full']",
    "['ogshape', 'full']"],
  [LIB, 'an order\'s year is today\'s when its title has none',
    "  const made = Date.parse(String(o.created_date || ''));\n  if (!isNaN(made)) {",
    "  const made = NaN;\n  if (!isNaN(made)) {"],
  [LIB, 'the 60-day rule is gone (Jan 3 made in December is this January)',
    '    if (mo >= 0 && dm && Date.UTC(year, mo, parseInt(dm[1], 10)) < made - 60 * 86400000) year++;',
    ''],
  [LIB, 'the key ignores the steps a service moved it',
    "  if (!k || !n) return k;",
    "  if (k || !n) return k;"],
  [LIB, 'an order\'s own layout is ignored for its type\'s sections',
    '  if (lay && lay.length) {',
    '  if (false) {'],
  [LIB, 'a medley is not kept together',
    '    if (ids.length >= 2) ids.forEach((id: string) => { if (!(id in ofId)) ofId[id] = k; });',
    ''],
  [LIB, 'a song waiting for its section is sorted to the top',
    "      let at = Infinity;\n      songSecs(it).forEach",
    "      let at = -1;\n      songSecs(it).forEach"],
  [LIB, 'readings are not put in their order',
    '      .sort((a, b) => READING_RANK(String(a.sub || \'\')) - READING_RANK(String(b.sub || \'\')));',
    ';'],
  [LIB, 'the order not answering is drawn as an empty liturgy',
    '      if (!o) return null;',
    "      if (!o) return { kind: 'liturgy', model: liturgyModel({ id: t.id } as OrderRow, [], null, 'liturgy', now), version: '' } as Loaded;"],
  [LIB, 'the roster not answering loses the whole order',
    "    return rows[0] ? litCell(rows[0].value) : null;\n  } catch (e) { return null; }",
    "    return rows[0] ? litCell(rows[0].value) : null;\n  } catch (e) { throw e; }"],
  [LIB, 'no room is kept for the "+ n more" line',
    '  let used = moreLine, n = 0;',
    '  let used = 0, n = 0;'],
  [LIB, 'within leaves its timer running',
    '    .finally(() => clearTimeout(timer));',
    ''],
  [CARDS, 'a div with children is not a flex box (Satori draws nothing)',
    "  if (type === 'div' && !st.display) st.display = 'flex';",
    ''],
  [CARDS, 'the liturgy card drops the sections it has no room for without saying so',
    "'+ ' + left + ' more ' + (left === 1 ? 'section' : 'sections') + ' in the book'",
    "''"],
  [CARDS, 'a flat key\'s chords are written with sharps',
    "  const flat = FLAT_KEYS.test(root + (minor ? 'm' : ''));",
    '  const flat = false;'],
  [OG, 'a picture that could not be read is cached as long as a good one',
    "  const cache = (tr ? !tracks : !loaded && target.kind !== 'app') ? 'public, max-age=60, s-maxage=60'",
    "  const cache = (tr ? !tracks : false) ? 'public, max-age=60, s-maxage=60'"],
  [OG, 'the picture ignores the shape asked for',
    "  const shape = shapeOf(q.get('shape'));",
    "  const shape = shapeOf('');"],
];

const LIMIT = Math.max(2, Math.min(6, (os.cpus() || { length: 4 }).length));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lhc-link-preview-'));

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
    execFile(process.execPath, [path.join(__dirname, 'link-preview-harness.js'), '--root', dir], { timeout: 120000 }, (err) => {
      resolve({ i, what, verdict: err ? 'caught' : 'missed' });
    });
  });
}

(async () => {
  console.log('\nmutating app/route.ts and app/api/{og,_lib}; each case must be caught\n');
  // Case 0 first, alone: if it is missed nothing after it means anything.
  const first = await runCase(0);
  if (first.verdict !== 'caught') {
    console.log('  ' + (first.verdict === 'stale' ? 'STALE' : 'MISS ') + ' ' + first.what);
    console.log('\nThe harness did not see a page served with no tags at all: it is not reading the');
    console.log('files it is handed (--root), so every result below would be worthless. Stopping.');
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
