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
// stops and says so. THE CONTROL is the other half: the copy, unbroken, must
// pass, or every case is "caught" by whatever broke the copy.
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
// Every file the harness loads from --root. The picture's route imports
// trackLinks.ts (gotcha 167): without it the copy could not load the route,
// the harness went red on every copy, and every case read as caught -- the
// control run below now says so instead.
const FILES = ['app/route.ts', 'app/api/og/route.ts', 'app/api/_lib/linkPreview.ts', 'app/api/_lib/previewCards.ts', 'app/api/_lib/ogFonts.ts', 'app/api/_lib/trackLinks.ts'];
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
    "const songIds = t.kind === 'songbook' && !opts.lite ?",
    "const songIds = t.kind === 'songbook' ?"],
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
  // The square, and the songbook open at its first song (2026-12-16).
  [LIB, 'the default shape is the tall one again, which WhatsApp Web cuts to a square',
    "export const DEFAULT_SHAPE: Shape = 'square';",
    "export const DEFAULT_SHAPE: Shape = 'portrait';"],
  [LIB, 'a line with one chord-like word in it is taken for chords',
    '  return toks.length > 0 && toks.every((x) => CHORD_RE.test(',
    '  return toks.length > 0 && toks.some((x) => CHORD_RE.test('],
  [LIB, 'a chord line moved by the steps loses its columns',
    "    out = out.padEnd(Math.max(at, out.length ? out.length + 1 : 0), ' ') + t;",
    "    out = (out ? out + ' ' : '') + t;"],
  [LIB, 'a slash chord\'s bass is left in the old key',
    ".replace(/\\/([A-G][#b♯♭]?)/, (x: string, r: string) => '/' + sungKey(r, n));",
    ';'],
  [LIB, 'a section named bare ("Chorus") is read as words',
    '    if (h || SECTION_LINE.test(t)) {',
    '    if (h) {'],
  [LIB, 'the indent every line shares is kept, pushing the words off the sheet',
    '  if (indent > 0 && indent < Infinity) {',
    '  if (false) {'],
  [LIB, 'the music sign for a sharp is left for a face that has no glyph for it',
    "pend = moveChordLine(line.replace(/♯/g, '#').replace(/♭/g, 'b'), steps);",
    'pend = moveChordLine(line, steps);'],
  [LIB, 'a copy\'s own words are passed over for the library\'s',
    "  return String(r.custom || r.master || r.cmaster || r.clyrics || libLyrics || '');",
    "  return String(libLyrics || '');"],
  [LIB, 'the picture opens at the first song, not the one the link names',
    '  const u = (focusId && rows.filter((r) => String(r.it.it.id) === focusId)[0]) || rows[0];',
    '  const u = rows[0];'],
  [LIB, 'the opening song\'s chords are not moved to the key it is sung in',
    'openingOf(at + 1, rows[at].title, rows[at].key, words, sung.rows[at].it.it.steps)',
    'openingOf(at + 1, rows[at].title, rows[at].key, words, 0)'],
  [LIB, 'the page\'s tags read the opening song\'s words too',
    "const first = t.kind === 'songbook' && !opts.lite ? openingItem(",
    "const first = t.kind === 'songbook' ? openingItem("],
  [LIB, 'the library\'s words not answering loses the whole book',
    "rest('songs?select=lyrics&id=eq.' + enc(songId) + '&limit=1').catch(() => [])",
    "rest('songs?select=lyrics&id=eq.' + enc(songId) + '&limit=1')"],
  [LIB, 'a standalone book opens at its first song, not the entry the link names',
    '  return fm && String(ids[n]) === fm[1] ? n : (ids.length ? 0 : -1);',
    '  return ids.length ? 0 : -1;'],
  [CARDS, 'the bookmark is filled with the colour\'s name ("White", on a white page)',
    "fill: altarHex(m.color) }),",
    "fill: m.color || GOLD }),"],
  [CARDS, 'the liturgy\'s columns read across, not down one and then the next',
    '    const list = shown.slice(c * cap, (c + 1) * cap);',
    '    const list = shown.filter((x, i) => i % cols === c);'],
  [CARDS, 'a short liturgy is put in two columns',
    '  const one = n * ROW <= room;',
    '  const one = false;'],
  [CARDS, 'a tall card never puts the parts under the names',
    '  const under = !one && rowH >= u(92);',
    '  const under = false;'],
  [CARDS, 'a part that only repeats its section\'s name is shown',
    's.parts.filter((t) => key(t) !== key(s.title)).join',
    's.parts.join'],
  [CARDS, 'the song the book opens at is listed again under it',
    '  const others = m.songs.map((s, i) => ({ s, i })).filter((x) => !op || x.i !== op.num - 1);',
    '  const others = m.songs.map((s, i) => ({ s, i }));'],
  [CARDS, 'the chords are set in a proportional face, off their words',
    "l.chords ? el('div', { whiteSpace: 'pre', fontFamily: MONO,",
    "l.chords ? el('div', { whiteSpace: 'pre', fontFamily: SANS,"],
  [CARDS, 'the words lose their spaces, and the chords their places over them',
    "el('div', { whiteSpace: 'pre', fontFamily: MONO, fontWeight: 700, fontSize: fontPx, lineHeight: 1.2, color: '#111111' }",
    "el('div', { whiteSpace: 'normal', fontFamily: MONO, fontWeight: 700, fontSize: fontPx, lineHeight: 1.2, color: '#111111' }"],
  [CARDS, 'a long line is not set smaller, and runs off the sheet',
    '    return Math.max(u(22), Math.min(u(33), Math.floor((sheetW - 2 * SPAD) / (most * 0.61))));',
    '    return u(33);'],
  [CARDS, 'a song longer than the sheet is cut off with no fade',
    "shownLines < lines.length ? el('div', { position: 'absolute', left: 0, right: 0, bottom: 0, height: u(24) + PEEK,",
    "false ? el('div', { position: 'absolute', left: 0, right: 0, bottom: 0, height: u(24) + PEEK,"],
  [CARDS, 'a book with no words to open at shows an empty sheet',
    '    const n = rowsThatFit(m.songs.map(() => ROWH), sheetH - u(24) - u(48) - u(14), MOREH);',
    '    const n = 0;'],
  [CARDS, 'a song with no key is given a dash',
    "x.s.key || ''),",
    "x.s.key || '–'),"],
  [CARDS, 'a medley is not marked',
    "    x.s.medley === 'start' ? el('div',",
    "    false ? el('div',"],
  [CARDS, 'the list under the song is not cut to what fits',
    '        listRows = rowsThatFit(others.map(() => ROWH), listRoom, MOREH);',
    '        listRows = others.length;'],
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

// The copy, unbroken: it must pass, or the cases test the copy, not the harness.
function runControl() {
  const dir = path.join(TMP, 'control');
  FILES.forEach((f) => {
    const out = path.join(dir, f);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, SRC[f]);
  });
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, 'link-preview-harness.js'), '--root', dir], { timeout: 120000 }, (err, out) => resolve({ ok: !err, out: String(out || '') }));
  });
}

(async () => {
  console.log('\nmutating app/route.ts and app/api/{og,_lib}; each case must be caught\n');
  const control = await runControl();
  if (!control.ok) {
    console.log('  FAIL  the copy, unbroken, does not pass the harness:\n' + control.out.split('\n').filter((l) => /FAIL|got:|want:|Error/.test(l)).slice(0, 12).join('\n'));
    console.log('\nA file the harness loads is missing from FILES, or the copy differs from the tree. Every');
    console.log('case would read as caught by that, not by the harness. Stopping.');
    process.exit(1);
  }
  console.log('  ok    the copy, unbroken, passes (the control)');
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
