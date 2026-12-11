'use strict';
// Regression harness: a shared liturgy or songbook link shows a picture of it.
//
// WHY THIS EXISTS
// The operator (2026-12-11) shared a Liturgy Builder link on WhatsApp and got
// a bare grey card reading "lhc-prep-tool.vercel.app": WhatsApp builds a
// preview from the Open Graph tags in the HTML the server sends, runs no
// script, and the page had none. They asked for "a big and tall thumbnail"
// of the liturgy -- the Liturgy Book's first page -- and the same for a
// songbook, so "the users know that's the songbook with all the songs and
// chords inside" (gotcha 147).
//
// WHAT IT RUNS
// The shipped TypeScript, compiled with the project's own typescript and run
// against stubs -- never matched as text where it can be run:
//   1. app/route.ts's GET: which links get which tags, that only a preview
//      fetcher waits for the database, that a name with "$&" or a quote in it
//      reaches the tag exactly, that ?lib=, ?name= and ?action= still work
//   2. app/api/_lib/linkPreview.ts: what a link names, the year and the date,
//      the key a song is sung in, the rows read into a liturgy and a songbook
//   3. app/api/_lib/previewCards.ts: the cards' text, that a list is cut to
//      what fits and says how many more, Satori's display:flex rule
//   4. app/api/og/route.ts's GET, with next/og stubbed: which card, its size,
//      how long it may be cached
//
// USAGE
//   node tools/link-preview-harness.js
//   node tools/link-preview-harness.js --root <dir>     (a copy of app/, for
//                                                        tools/link-preview-mutations.js)
//   node tools/link-preview-harness.js --root <dir> --expect-broken
//
// --expect-broken is the negative control: pointed at the source from before
// this change (app/route.ts serving the page with no tags, and no
// linkPreview.ts), every check that says the tags are there must fail.
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const ri = args.indexOf('--root');
const ROOT = ri >= 0 ? path.resolve(args[ri + 1]) : path.join(__dirname, '..');
const REPO = path.join(__dirname, '..');

let ts;
try { ts = require('typescript'); } catch (e) {
  try { ts = require(path.join(REPO, '../../../node_modules/typescript')); } catch (e2) { console.error('typescript is needed to run this harness'); process.exit(1); }
}

let failures = 0, passes = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function truthy(label, got) { check(label, !!got, true); }
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function section(t) { console.log('\n' + t); }

// ---------------------------------------------------------------- loading
// A TypeScript file compiled to CommonJS and run with its imports answered
// by `stubs` (a module name -> exports) or, for './x', the file beside it.
const cache = {};
function loadTs(file, stubs) {
  const key = file + '|' + Object.keys(stubs || {}).join(',');
  if (cache[key]) return cache[key];
  if (!fs.existsSync(file)) return null;
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const req = (r) => {
    if (stubs && Object.prototype.hasOwnProperty.call(stubs, r)) return stubs[r];
    if (r.startsWith('.')) {
      const f = path.resolve(path.dirname(file), r) + '.ts';
      const got = loadTs(f, stubs);
      if (!got) throw new Error('missing ' + f);
      return got;
    }
    return require(r);
  };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
  cache[key] = mod.exports;
  return mod.exports;
}
const LIB = path.join(ROOT, 'app/api/_lib/linkPreview.ts');
const CARDS = path.join(ROOT, 'app/api/_lib/previewCards.ts');
const PAGE = path.join(ROOT, 'app/route.ts');
const OG = path.join(ROOT, 'app/api/og/route.ts');

// ---------------------------------------------------------------- fixtures
// A made-up service in the shape the database keeps one (checked against the
// live 24 Dec order, 2026-12-11): a converted liturgy's layout, a medley, a
// song waiting for its section, readings out of order, a text part.
const ORDER = {
  id: 'order_test_1', title: 'Service - 24 Dec 2026', type: 'special', service_date: 'Dec 24', occasion: '',
  created_date: '2026-12-09T02:58:31.5+00:00', last_edited: '2026-12-10T10:00:00+00:00', created_by: '',
  template: {
    sectionLayout: [
      { id: 's0', title: 'Gathering' }, { id: 's1', title: 'Call to Worship' }, { id: 's2', title: 'Preparatory Hymn：' },
      { id: 's3', title: 'Scripture Readings' }, { id: 's4', title: 'Sermon' }, { id: 's5', title: 'Hymn of Response' },
      { id: 's6', title: 'Offering' }, { id: 's7', title: 'Prayers of the People' }, { id: 's8', title: 'The Lord’s Prayer' },
      { id: 's9', title: 'Announcements' }, { id: 's10', title: 'Candle Light' }, { id: 's11', title: 'Benediction' },
      { id: 's12', title: 'Dismissal Hymn' }, { id: 's13', title: 'Postlude' }, { id: 's14', title: 'Fellowship' },
      { id: 's15', title: 'Closing' }, { id: 's16', title: 'Coffee' }, { id: 's17', title: 'Clean-up' },
    ],
    medleys: [{ id: 'm1', songs: ['i_b', 'i_c'] }],
  },
};
const ITEMS = [
  { id: 'i_a', item_type: 'song', section_id: 's2', sort_order: 0, source_id: 'lib_a', title: 'Bright Star Song', sections: ['s2'], steps: 2 },
  { id: 'i_b', item_type: 'song', section_id: 's5', sort_order: 1, source_id: 'lib_b', title: 'River Hymn', sections: ['s5'], steps: 1 },
  { id: 'i_c', item_type: 'song', section_id: 's5', sort_order: 2, source_id: 'lib_c', title: 'Quiet Hills', sections: ['s5'], steps: -1 },
  { id: 'i_w', item_type: 'song', section_id: '', sort_order: 3, source_id: 'lib_d', title: 'Waiting Carol', sections: [], steps: 0 },
  { id: 'i_e', item_type: 'song', section_id: 's0', sort_order: 8, source_id: 'lib_e', title: 'Opening Song', sections: ['s0'], steps: 0 },
  { id: 'i_bl', item_type: 'blank', section_id: 's0', sort_order: 9, source_id: '', title: '' },
  { id: 'i_g', item_type: 'scripture', section_id: 's3', sort_order: 10, source_id: '', title: 'John 1:1-14', sub: 'Gospel Reading' },
  { id: 'i_r1', item_type: 'scripture', section_id: 's3', sort_order: 11, source_id: '', title: 'Isaiah 9:2-7', sub: 'First Reading' },
  { id: 'i_t', item_type: 'content', section_id: 's1', sort_order: 12, source_id: '', title: '', ctext: '\n  Welcome, everyone  \nsecond line' },
  { id: 'i_t0', item_type: 'content', section_id: 's1', sort_order: 13, source_id: '', title: '', ctext: '   ' },
  { id: 'i_l', item_type: 'liturgy', section_id: 's7', sort_order: 14, source_id: 'doc_1', title: '', ctype: 'prayer' },
  { id: 'i_l2', item_type: 'liturgy', section_id: 's11', sort_order: 15, source_id: 'doc_2', title: 'Aaronic Blessing' },
];
const LIB_SONGS = [
  { id: 'lib_a', title: 'Bright Star Song', key: 'G' }, { id: 'lib_b', title: 'River Hymn', key: 'Bb' },
  { id: 'lib_c', title: 'Quiet Hills', key: 'F♯m' }, { id: 'lib_d', title: 'Waiting Carol', key: 'C' },
  { id: 'lib_e', title: 'Opening Song', key: '' },
];
const BOOK = {
  id: 'sb_test_1', name: 'Carols on the Lawn', song_ids: ['lib_a', 'lib_b', 'lib_gone'], created_date: '2026-10-27T14:30:55Z',
  items: [{ songId: 'lib_a', transposeSteps: 0, title: 'Bright Star Song' }, { songId: 'lib_b', transposeSteps: 4 }, { songId: 'lib_gone', title: 'Lost Lullaby' }],
};

// A stand-in for PostgREST, from the paths the library asks for.
function restStub(opts) {
  opts = opts || {};
  const log = [];
  const rest = async (p) => {
    log.push(p);
    if (opts.fail && opts.fail.test(p)) throw new Error('supabase 500');
    if (/^orders\?/.test(p)) return /id=eq\.order_test_1/.test(p) ? [opts.order || ORDER] : [];
    if (/^order_items\?/.test(p)) return /order_id=eq\.order_test_1/.test(p) ? (opts.items || ITEMS) : [];
    if (/^songs\?/.test(p)) return LIB_SONGS.filter((s) => decodeURIComponent(p).indexOf('"' + s.id + '"') >= 0);
    if (/^songbooks\?/.test(p)) return /id=eq\.sb_test_1/.test(p) ? [BOOK] : [];
    if (/^roster\?/.test(p)) return opts.roster || [];
    return [];
  };
  rest.log = log;
  return rest;
}
// The same, behind a fetch, for the routes.
function fetchStub(opts) {
  opts = opts || {};
  const rest = restStub(opts);
  const f = async (url, init) => {
    const u = String(url);
    f.log.push(u);
    const m = /\/rest\/v1\/(.*)$/.exec(u);
    if (m) {
      try {
        const rows = await rest(m[1]);
        return { ok: true, status: 200, json: async () => rows, headers: { get: () => 'application/json' } };
      } catch (e) { return { ok: false, status: 500, json: async () => ({}), headers: { get: () => 'application/json' } }; }
    }
    if (/fonts\.googleapis\.com/.test(u)) {
      if (opts.noFonts) throw new Error('offline');
      return { ok: true, status: 200, text: async () => "@font-face { src: url(https://fonts.gstatic.com/x.ttf) format('truetype'); }" };
    }
    if (/fonts\.gstatic\.com/.test(u)) return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) };
    if (/lhc-luther-rose\.png$/.test(u)) return { ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer };
    return { ok: false, status: 404, headers: { get: () => '' } };
  };
  f.log = [];
  f.rest = rest;
  return f;
}

const PAGE_HTML = '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>LHC Worship Prep — Song Finder, Roster & Orders</title>\n  <link rel="manifest" href="/manifest.json">\n</head><body>app</body></html>';
const WHATSAPP = 'WhatsApp/2.24.25.78 A';
const CHROME = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

class FakeResponse {
  constructor(body, init) { this.body = body; this.init = init || {}; }
  static redirect(url) { const r = new FakeResponse(null, {}); r.redirect = url; return r; }
}
const NEXT_SERVER = { NextResponse: FakeResponse, NextRequest: function () {} };

async function page(url, ua, env, fetcher) {
  const route = loadTs(PAGE, {
    'next/server': NEXT_SERVER,
    'fs/promises': { readFile: async () => PAGE_HTML },
    path,
  });
  const f = fetcher || fetchStub();
  const was = { fetch: global.fetch, env: process.env.VERCEL_ENV };
  global.fetch = f;
  if (env) process.env.VERCEL_ENV = env; else delete process.env.VERCEL_ENV;
  try {
    const res = await route.GET({ url, headers: { get: (k) => (/user-agent/i.test(k) ? ua : null) } });
    return { html: res.body || '', redirect: res.redirect, headers: (res.init && res.init.headers) || {}, fetched: f.log.filter((u) => /\/rest\/v1\//.test(u)) };
  } finally {
    global.fetch = was.fetch;
    if (was.env === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = was.env;
  }
}
function tag(html, prop) {
  const m = new RegExp('<meta (?:property|name)="' + prop.replace(/[:.]/g, '\\$&') + '" content="([^"]*)">').exec(html || '');
  return m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
}

// ---------------------------------------------------------------- 1. the page
async function pageChecks() {
  section('1. app/route.ts: the tags a shared link is served with');
  const S = 'https://lhc-prep-tool.vercel.app';
  let L = null;
  try { L = loadTs(LIB, {}); } catch (e) { L = null; }
  const [W, H] = L ? L.SIZES[L.DEFAULT_SHAPE] : [0, 0];

  // A person opening a builder link: tags at once, no database read.
  let r = await page(S + '/?order=order_test_1&view=builder', CHROME);
  fixPresent('a builder link carries a picture of that liturgy',
    /^https:\/\/lhc-prep-tool\.vercel\.app\/api\/og\?order=order_test_1&view=builder/.test(tag(r.html, 'og:image') || ''));
  fixPresent('...the large card, with the picture\'s size said', tag(r.html, 'twitter:card') === 'summary_large_image' &&
    tag(r.html, 'og:image:width') === String(W) && tag(r.html, 'og:image:height') === String(H) && W > 0);
  check('...and a person\'s browser does not wait for the database', r.fetched.length, 0);
  check('the page itself is served whole', /<body>app<\/body>/.test(r.html), true);
  check('the tab keeps its own title for a person', /<title>LHC Worship Prep — Song Finder, Roster & Orders<\/title>/.test(r.html), true);

  // WhatsApp asking: the service's name and day, read from the database.
  r = await page(S + '/?order=order_test_1&view=liturgy', WHATSAPP);
  fixPresent('WhatsApp is told the service\'s name', tag(r.html, 'og:title') === 'Service - 24 Dec 2026 · Order of Worship');
  fixPresent('...its date and its day, and that it opens in the Liturgy Book',
    /^Thursday, 24 December 2026 · Christmas Eve — 18 sections, 5 songs, /.test(tag(r.html, 'og:description') || '') &&
    /Opens in the Liturgy Book\.$/.test(tag(r.html, 'og:description') || ''));
  fixPresent('...and the picture is of this version of the order (v)', /&view=liturgy&v=1796896800000$/.test(tag(r.html, 'og:image') || ''));
  fixPresent('...and is given the tags alone, not the 9 MB app (WhatsApp fetches from the sender\'s phone)',
    r.html.length < 6000 && !/<body>app<\/body>/.test(r.html) && /<title>Service - 24 Dec 2026 · Order of Worship<\/title>/.test(r.html));
  fixPresent('...which no cache keeps for the next person', r.headers['Cache-Control'] === 'private, no-store');
  fixPresent('...and whose link opens the app, whoever follows it',
    /<a href="https:\/\/lhc-prep-tool\.vercel\.app\/\?order=order_test_1&amp;view=liturgy&amp;full=1">/.test(r.html));
  r = await page(S + '/?order=order_test_1&view=liturgy&full=1', WHATSAPP);
  check('?full=1 is the app, whoever asks', /<body>app<\/body>/.test(r.html), true);
  r = await page(S + '/?order=order_test_1&view=liturgy', CHROME);
  fixPresent('in the app, the tags come straight after the <title>, near the top of 9 MB',
    r.html.indexOf('og:image') > r.html.indexOf('</title>') && r.html.indexOf('og:image') < r.html.indexOf('rel="manifest"'));
  check('a person is never handed the small page', /<body>app<\/body>/.test(r.html), true);
  check('no app\'s own browser is taken for a fetcher',
    ['Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36 [Pinterest/Android]', 'Mozilla/5.0 (iPhone) Mobile/15E148 Snapchat/12.0', 'Mozilla/5.0 (iPhone) Mobile/15E148 Line/14.0',
      'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36 Viber/22.0', 'Mozilla/5.0 (iPhone) Mobile/15E148 KAKAOTALK 10.0', 'Mozilla/5.0 (iPhone) Mobile/15E148 Instagram 300.0',
      'Mozilla/5.0 (Linux; Android 14) [FBAN/FB4A;FBAV/450.0]', CHROME].filter((ua) => !L || L.isPreviewFetcher(ua)).length, EXPECT_BROKEN ? 8 : 0);

  // The songbook, at one song.
  r = await page(S + '/?sb=order-order_test_1&sbSong=i_c', WHATSAPP);
  fixPresent('a songbook link says it is the songbook, opening at its song', tag(r.html, 'og:title') === 'Quiet Hills · Songbook: Service - 24 Dec 2026');
  fixPresent('...that it holds every song with its key and chords',
    /5 songs with their keys and chords: Opening Song, Bright Star Song, River Hymn, Quiet Hills, Waiting Carol\./.test(tag(r.html, 'og:description') || ''));
  fixPresent('...read in one round: not the library\'s keys (the picture shows them)', r.fetched.length === 3 && !r.fetched.some((u) => /\/songs\?/.test(u)));
  fixPresent('...and its picture is the songbook\'s', /\/api\/og\?sb=order-order_test_1&sbSong=i_c&v=/.test(tag(r.html, 'og:image') || ''));
  r = await page(S + '/?order=order_test_1&view=liturgy', WHATSAPP, '', fetchStub({ order: Object.assign({}, ORDER, { occasion: 'Candlelight Service' }) }));
  fixPresent('an order that names its own day is read in one round, without the roster',
    r.fetched.length === 2 && !r.fetched.some((u) => /\/roster\?/.test(u)) && /— 18 sections/.test(tag(r.html, 'og:description') || '') && /Candlelight Service/.test(tag(r.html, 'og:description') || ''));
  r = await page(S + '/?sb=sb-sb_test_1', 'TelegramBot (like TwitterBot)');
  fixPresent('a standalone songbook too, for another app\'s fetcher', tag(r.html, 'og:title') === 'Songbook: Carols on the Lawn');
  r = await page(S + '/?order=order_test_1&view=songs', WHATSAPP);
  fixPresent('Song Order\'s old link (view=songs) is the songbook', /^Songbook: /.test(tag(r.html, 'og:title') || ''));

  // A name with "$&" in it, and one that would end the attribute.
  const odd = Object.assign({}, ORDER, { title: 'Price $& "Quotes" <b>' });
  r = await page(S + '/?order=order_test_1', WHATSAPP, '', fetchStub({ order: odd }));
  fixPresent('a name with "$&" and quotes reaches the tag exactly, escaped', tag(r.html, 'og:title') === 'Price $& "Quotes" <b> · Order of Worship' &&
    /content="Price \$&amp; &quot;Quotes&quot; &lt;b&gt; · Order of Worship"/.test(r.html));

  // An order that cannot be read: the app's own card, and the page is served.
  r = await page(S + '/?order=order_nope', WHATSAPP);
  fixPresent('an order that cannot be read still gets a picture (the app card draws for it)', /\/api\/og\?order=order_nope&view=liturgy$/.test(tag(r.html, 'og:image') || '') &&
    tag(r.html, 'og:title') === 'Order of Worship · LHC Worship Prep');
  r = await page(S + '/?order=order_test_1', WHATSAPP, '', fetchStub({ fail: /^orders/ }));
  fixPresent('...and so does one the database will not answer for', tag(r.html, 'og:title') === 'Order of Worship · LHC Worship Prep' &&
    /\/api\/og\?order=order_test_1&view=liturgy$/.test(tag(r.html, 'og:image') || ''));

  // Everything else still works.
  r = await page(S + '/?lib=occ:advent', CHROME);
  check('?lib= is served as it was', /<body>app<\/body>/.test(r.html) && /<title>LHC Worship Prep — Song Finder, Roster & Orders<\/title>/.test(r.html), true);
  r = await page(S + '/?lib=occ:advent', WHATSAPP);
  check('...reads nothing for a fetcher', r.fetched.length, 0);
  fixPresent('...and shows the app\'s own card', tag(r.html, 'og:image') === S + '/api/og' && tag(r.html, 'og:title') === 'LHC Worship Prep');
  r = await page(S + '/?playlist=abc&name=' + encodeURIComponent('Christmas Set'), WHATSAPP);
  check('a playlist\'s name is still in the tab and the preview', /<title>LHC Worship Prep — Christmas Set<\/title>/.test(r.html) && tag(r.html, 'og:title') === 'LHC Worship Prep — Christmas Set', true);
  r = await page(S + '/?action=calendar&name=Ada', CHROME);
  check('?action=calendar still goes to the calendar', r.redirect, S + '/api/calendar?name=Ada');
  r = await page(S + '/?order=' + encodeURIComponent('../../etc"><x'), WHATSAPP);
  check('an id that is not an id names nothing, and is never read', r.fetched.length, 0);

  // &ogshape= asks for another shape, to see what an app makes of it.
  r = await page(S + '/?order=order_test_1&ogshape=square', CHROME, 'production');
  fixPresent('&ogshape= draws the shape asked for', tag(r.html, 'og:image:width') === '1080' && tag(r.html, 'og:image:height') === '1080' &&
    /&shape=square$/.test(tag(r.html, 'og:image') || ''));
  r = await page(S + '/?order=order_test_1&ogshape=huge', CHROME, 'production');
  fixPresent('...and anything but the five shapes is the default', tag(r.html, 'og:image:height') === String(H) && !/shape=/.test(tag(r.html, 'og:image') || 'shape='));
  fixPresent('...and the shared address does not keep it', tag(r.html, 'og:url') === S + '/?order=order_test_1');
  r = await page(S + '/?order=order_test_1&x-vercel-protection-bypass=TOKEN', CHROME, 'preview');
  fixPresent('a protected preview hands its bypass to the picture, and not to the shared address',
    /x-vercel-protection-bypass=TOKEN$/.test(tag(r.html, 'og:image') || '') && tag(r.html, 'og:url') === S + '/?order=order_test_1');
}

// ---------------------------------------------------------------- 2. the library
async function libChecks() {
  section('2. linkPreview.ts: links, dates, keys, the rows made into a model');
  let L = null;
  try { L = loadTs(LIB, {}); } catch (e) { L = null; }
  fixPresent('the library is there', !!(L && L.linkTarget));
  if (!L || !L.linkTarget) return;
  const T = (q) => L.linkTarget(new URLSearchParams(q));
  check('?order=&view=builder is the liturgy, in the builder', T('order=order_1&view=builder'), { kind: 'liturgy', id: 'order_1', view: 'builder' });
  check('?order= alone is the liturgy, in the book', T('order=order_1'), { kind: 'liturgy', id: 'order_1', view: 'liturgy' });
  check('?order=&view=songs is its songbook', T('order=order_1&view=songs'), { kind: 'songbook', book: 'order', id: 'order_1', song: '' });
  check('?sb=order- with a song', T('sb=order-order_1&sbSong=x--1'), { kind: 'songbook', book: 'order', id: 'order_1', song: 'x--1' });
  check('?sb=sb- and a bare ?sb= are a standalone book', [T('sb=sb-sb_9'), T('sb=sb_9')],
    [{ kind: 'songbook', book: 'sb', id: 'sb_9', song: '' }, { kind: 'songbook', book: 'sb', id: 'sb_9', song: '' }]);
  check('?lib=, ?playlist= and nothing are the app', [T('lib=occ:advent'), T('playlist=x'), T('')].map((t) => t.kind), ['app', 'app', 'app']);
  check('an id that is not one names nothing', [T('order=a/b'), T('sb=order-'), T('order=' + 'x'.repeat(200))].map((t) => t.kind), ['app', 'app', 'app']);
  check('the fetchers that ask for previews are known; a phone\'s browser is not one',
    [WHATSAPP, 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Discordbot/2.0)', 'Slackbot-LinkExpanding 1.0', 'TelegramBot', CHROME, ''].map(L.isPreviewFetcher),
    [true, true, true, true, true, false, false]);

  check('the year is the title\'s', L.orderYear({ title: 'Service - 24 Dec 2027', service_date: 'Dec 24', created_date: '2026-01-01' }), 2027);
  check('...else the year it was made', L.orderYear({ title: 'Service - Nov 8', service_date: 'Nov 8', created_date: '2026-10-20T00:00:00Z' }, new Date('2027-03-01')), 2026);
  check('...the next one when the service is over 60 days before it was made', L.orderYear({ title: 'Service', service_date: 'Jan 3', created_date: '2026-12-20T00:00:00Z' }), 2027);
  check('the date as the Liturgy Book writes it', L.longDate(L.serviceDay(ORDER)), 'Thursday, 24 December 2026');
  check('an ISO date too', L.longDate(L.serviceDay({ service_date: '2026-12-13' })), 'Sunday, 13 December 2026');
  check('the roster\'s cell is JSON as a string, or plain text', [L.litCell('{"day":"3rd Sunday of Advent","color":"Purple"}'), L.litCell('Watchnight')],
    [{ day: '3rd Sunday of Advent', color: 'Purple' }, { day: 'Watchnight', color: '' }]);
  check('white is drawn as gold, purple as purple', [L.altarHex('White'), L.altarHex('Purple')], ['#b88e2f', '#6b3fa0']);
  check('the key sung: the root moved, sharps, the rest kept', [L.sungKey('G', 2), L.sungKey('Bb', 1), L.sungKey('F♯m', -1), L.sungKey('C', 0), L.sungKey('', 3), L.sungKey('Am7', '12')],
    ['A', 'B', 'Fm', 'C', '', 'Am7']);
  check('full-width punctuation made plain', L.plain('Preparatory Hymn：  Joy'), 'Preparatory Hymn: Joy');

  check('an order with a layout has its own sections', L.sectionsOf(ORDER).slice(0, 3).map((s) => s.title), ['Gathering', 'Call to Worship', 'Preparatory Hymn:']);
  check('one with none has its type\'s', L.sectionsOf({ id: 'o', type: 'contemporary', template: {} }).map((s) => s.id + ' ' + s.title).slice(3, 5),
    ['wo-section-3 Praise & Worship', 'wo-section-4 Prayer of the Day']);
  // The types' titles are Index.html's orderStructures, word for word.
  const src = fs.readFileSync(path.join(REPO, 'Index.html'), 'utf8');
  const osAt = src.indexOf('  var orderStructures = {');
  const os = osAt < 0 ? '' : src.slice(osAt, src.indexOf('\n  };', osAt));
  const titlesOf = (type) => {
    const at = os.indexOf('    ' + type + ': [');
    const body = os.slice(at, os.indexOf('\n    ]', at));
    return (body.match(/title: (['"])\d+\. (.*?)\1/g) || []).map((m) => m.replace(/^title: (['"])\d+\. /, '').slice(0, -1));
  };
  check('the types\' sections are the app\'s own (orderStructures)',
    ['traditional', 'contemporary', 'special'].map((t) => JSON.stringify(titlesOf(t)) === JSON.stringify(L.TYPE_SECTIONS[t])), [true, true, true]);

  const lit = L.liturgyModel(ORDER, ITEMS, null, 'liturgy');
  check('the liturgy: its name, date and the day the roster\'s header gives by date', [lit.service, lit.date, lit.occasion, lit.color],
    ['Service - 24 Dec 2026', 'Thursday, 24 December 2026', 'Christmas Eve', 'White']);
  check('...every section numbered in order', lit.sections.map((s) => s.num).join(','), Array.from({ length: 18 }, (_, i) => i + 1).join(','));
  check('...a section\'s songs first, a medley together', lit.sections[5].parts, ['River Hymn', 'Quiet Hills']);
  check('...readings in their order, said as what they are', lit.sections[3].parts, ['First Reading: Isaiah 9:2-7', 'Gospel: John 1:1-14']);
  check('...a text part by its first line; an empty one left out', lit.sections[1].parts, ['Welcome, everyone']);
  check('...a nameless prayer as a prayer; a song waiting for its section in none', [lit.sections[7].parts, lit.sections[0].parts], [['Prayer'], ['Opening Song']]);
  check('...and the counts', [lit.songs, lit.readings], [5, ['Gospel: John 1:1-14', 'First Reading: Isaiah 9:2-7']]);
  check('the roster\'s typed day wins over the date\'s', L.liturgyModel(Object.assign({}, ORDER, { service_date: 'Dec 13' }), [], { day: '3rd Sunday of Advent', color: 'Purple' }, 'builder').occasion, '3rd Sunday of Advent');
  check('the order\'s own occasion wins over both', L.liturgyModel(Object.assign({}, ORDER, { occasion: 'Candlelight' }), [], { day: 'X', color: '' }, 'builder').occasion, 'Candlelight');

  const sb = L.songbookFromOrder(ORDER, ITEMS, LIB_SONGS, null, 'i_c');
  check('the songbook: as the service runs, a medley together, the waiting song last',
    sb.songs.map((s) => [s.title, s.key, s.section, s.medley]),
    [['Opening Song', '', 'Gathering', ''], ['Bright Star Song', 'A', 'Preparatory Hymn', ''], ['River Hymn', 'B', 'Hymn of Response', 'start'],
      ['Quiet Hills', 'Fm', 'Hymn of Response', 'in'], ['Waiting Carol', 'C', 'Not decided yet', '']]);
  check('...opening at the song the link names', [sb.focus, sb.songs.filter((s) => s.focus).length], ['Quiet Hills', 1]);
  const book = L.songbookFromBook(BOOK, LIB_SONGS, 'sbsong_lib_b_1');
  check('a standalone book: its order, its keys, a song gone from the library named as it kept it',
    book.songs.map((s) => s.title + '|' + s.key + '|' + s.focus), ['Bright Star Song|G|false', 'River Hymn|D|true', 'Lost Lullaby||false']);

  // Reading.
  let rest = restStub();
  let got = await L.loadTarget(rest, T('order=order_test_1&view=builder'));
  check('loadTarget reads the order and its parts, not the library, for a liturgy', [got && got.kind, got && got.version, rest.log.some((p) => /^songs/.test(p))], ['liturgy', '1796896800000', false]);
  check('...asking only for the JSON it needs', rest.log.some((p) => p.indexOf('sections:customizations->serviceSections') > 0 && p.indexOf('sub:content->>subLabel') > 0), true);
  rest = restStub();
  got = await L.loadTarget(rest, T('sb=order-order_test_1'));
  check('...the library\'s keys for a songbook', [got && got.kind, got && got.model.songs[1].key], ['songbook', 'A']);
  rest = restStub();
  got = await L.loadTarget(rest, T('sb=order-order_test_1'), undefined, { lite: true });
  check('...but not when lite (the page\'s tags): no keys, and the roster only for an order with no day', [got && got.model.songs[1].key, rest.log.some((p) => /^songs/.test(p)), rest.log.some((p) => /^roster/.test(p))], ['', false, true]);
  got = await L.loadTarget(restStub({ fail: /^roster|^songs/ }), T('sb=order-order_test_1'));
  check('the roster or the library not answering is not the order not answering', got && got.model.songs.length, 5);
  check('the order not answering is nothing', await L.loadTarget(restStub({ fail: /^orders/ }), T('order=order_test_1')), null);
  check('nor is an order that is not there', await L.loadTarget(restStub(), T('order=order_x')), null);
  check('the app is never read', await L.loadTarget(restStub(), T('')), null);

  // The tags.
  const tags = L.metaTags({ title: 'A "b" <c>', description: 'd & e', url: 'https://x/?a=1&b=2', image: 'https://x/i.png', width: 1, height: 2, alt: 'z' });
  check('every value is escaped for its attribute', /content="A &quot;b&quot; &lt;c&gt;"/.test(tags) && /content="d &amp; e"/.test(tags) && /content="https:\/\/x\/\?a=1&amp;b=2"/.test(tags), true);
  check('injectMeta keeps "$" and "$&" in a title as written', L.injectMeta('<head><title>t</title></head>', '<meta x>', 'Pay $& $1').indexOf('<title>Pay $&amp; $1</title>\n  <meta x>') >= 0, true);
  check('...and puts the tags in the head when there is no title', L.injectMeta('<html><head lang="en"><body>', '<meta y>'), '<html><head lang="en">\n  <meta y><body>');

  // Room.
  check('rowsThatFit keeps room for the line saying how many more', [L.rowsThatFit([10, 10, 10, 10], 40, 5), L.rowsThatFit([10, 10, 10, 10], 35, 5), L.rowsThatFit([10, 10, 10, 10], 32, 5), L.rowsThatFit([10, 10, 10, 10], 25, 5), L.rowsThatFit([50], 10, 5)], [4, 3, 2, 2, 0]);
  check('linesFor counts the lines a name wraps to', [L.linesFor('one two three', 1000, 10, 0.5), L.linesFor('aaaa bbbb cccc dddd', 50, 10, 0.5), L.linesFor('aaaa bbbb cccc dddd', 30, 10, 0.5)], [1, 2, 4]);
  check('within answers the fallback once the time is up', await L.within(new Promise(() => {}), 5, 'late'), 'late');
  const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  const before = timers();
  const fast = await L.within(Promise.resolve('fast'), 60000, 'late');
  check('...and an answer in time leaves no timer running (a page served would wait on it)', [fast, timers() - before], ['fast', 0]);
}

// ---------------------------------------------------------------- 3. the cards
function cardChecks() {
  section('3. previewCards.ts: the pictures');
  let L = null, C = null;
  try { L = loadTs(LIB, {}); C = loadTs(CARDS, {}); } catch (e) { C = null; }
  fixPresent('the cards are there', !!(C && C.liturgyCard));
  if (!C || !C.liturgyCard) return;
  const [W, H] = L.SIZES[L.DEFAULT_SHAPE];
  // Satori: a div holding more than one child must say display:flex.
  const badFlex = (e) => {
    const bad = [];
    const walk = (k) => {
      if (!k || typeof k !== 'object') return;
      if (Array.isArray(k)) { k.forEach(walk); return; }
      const kids = Array.isArray(k.props.children) ? k.props.children : [k.props.children];
      if (k.type === 'div' && kids.filter((x) => x !== undefined && x !== null).length > 1 && !(k.props.style && /^(flex|none)$/.test(k.props.style.display))) bad.push(k);
      walk(k.props.children);
    };
    walk(e);
    return bad.length;
  };
  const lit = L.liturgyModel(ORDER, ITEMS, null, 'builder');
  const card = C.liturgyCard(lit, W, H, { rose: 'data:image/png;base64,AA' });
  const tx = C.textsOf(card);
  check('the liturgy card is the book\'s first page: ORDER OF WORSHIP, the service, its date and day, the overview',
    [tx.indexOf('ORDER OF WORSHIP') >= 0, tx.indexOf('Service - 24 Dec 2026') >= 0, tx.indexOf('Thursday, 24 December 2026  ·  Christmas Eve') >= 0, tx.indexOf('Overview') >= 0],
    [true, true, true, true]);
  check('...says where it opens', tx.indexOf('LITURGY BUILDER') >= 0 && tx.indexOf('Open in the Liturgy Builder') >= 0, true);
  const nums = tx.filter((t) => /^\d+\.$/.test(t));
  const more = tx.filter((t) => /^\+ \d+ more sections? in the book$/.test(t));
  const left = more.length ? parseInt(more[0].slice(2), 10) : 0;
  check('...numbers its sections in order from 1, and every one is shown or counted', [nums[0], nums.length + left], ['1.', 18]);
  truthy('...the tall card has room for most of them (' + nums.length + ')', nums.length >= 10);
  check('...every div with children is a flex box (Satori draws nothing otherwise)', badFlex(card), 0);
  const small = C.liturgyCard(lit, 1200, 630, {});
  const sn = C.textsOf(small).filter((t) => /^\d+\.$/.test(t)).length, sm = C.textsOf(small).filter((t) => /more sections? in the book$/.test(t))[0] || '';
  check('a short picture shows fewer, and says how many more', sn + parseInt((sm.match(/\d+/) || ['0'])[0], 10), 18);
  const many = Object.assign({}, lit, { sections: lit.sections.slice(0, 2) });
  check('a short liturgy shows all of it, with no "more" line', C.textsOf(C.liturgyCard(many, W, H, {})).filter((t) => /more sections?/.test(t)).length, 0);

  const sb = L.songbookFromOrder(ORDER, ITEMS, LIB_SONGS, null, 'i_c');
  const scard = C.songbookCard(sb, W, H, { rose: 'data:,' });
  const st = C.textsOf(scard);
  check('the songbook card says SONGBOOK, songs, keys and chords', [st.indexOf('SONGBOOK') >= 0, st.indexOf('SONGS  ·  KEYS  ·  CHORDS') >= 0, st.indexOf('Open the Songbook') >= 0], [true, true, true]);
  check('...lists the songs in sung order with their keys', ['Opening Song', 'Bright Star Song', 'River Hymn', 'Quiet Hills', 'Waiting Carol'].map((t) => st.indexOf(t)).every((v, i, a) => v >= 0 && (!i || v > a[i - 1])) &&
    ['A', 'B', 'Fm', 'C'].every((k) => st.indexOf(k) >= 0), true);
  check('...opens at the song the link names', st.indexOf('Opens at “Quiet Hills”') >= 0, true);
  check('...marks a medley', st.indexOf('Medley') >= 0, true);
  check('...flex boxes throughout', badFlex(scard), 0);
  const big = Object.assign({}, sb, { songs: Array.from({ length: 30 }, (_, i) => ({ title: 'Song ' + (i + 1), key: 'G', section: '', medley: '', focus: false })), focus: '' });
  const bt = C.textsOf(C.songbookCard(big, W, H, {}));
  const shown = bt.filter((t) => /^Song \d+$/.test(t)).length, bm = bt.filter((t) => /more songs? in the book$/.test(t))[0] || '';
  check('a long book shows what fits and counts the rest', [shown > 5, shown + parseInt((bm.match(/\d+/) || ['0'])[0], 10)], [true, 30]);
  check('a flat key\'s chords are written with flats', [C.progressionOf('F'), C.progressionOf('G'), C.progressionOf('Am')], [['F', 'C', 'Dm', 'Bb'], ['G', 'D', 'Em', 'C'], ['Am', 'F', 'C', 'G']]);
  const app = C.appCard(W, H, { target: { kind: 'liturgy', id: 'x', view: 'liturgy' } });
  check('the app\'s own card names the app, and what the link was for', [C.textsOf(app).indexOf('LHC Worship Prep') >= 0, C.textsOf(app).indexOf('AN ORDER OF WORSHIP') >= 0, badFlex(app)], [true, true, 0]);
}

// ---------------------------------------------------------------- 4. the picture
async function ogChecks() {
  section('4. app/api/og/route.ts: the picture, drawn by next/og');
  let route = null, L = null;
  const drawn = [];
  class FakeImage { constructor(el, opts) { this.el = el; this.opts = opts; drawn.push(this); } }
  try {
    route = loadTs(OG, { 'next/server': NEXT_SERVER, 'next/og': { ImageResponse: FakeImage } });
    L = loadTs(LIB, {});
  } catch (e) { route = null; }
  fixPresent('the picture\'s route is there', !!(route && route.GET));
  if (!route || !route.GET) return;
  const run = async (q, f, fresh) => {
    // A fresh copy of the route (and its font cache) when asked: the faces
    // are kept for the life of the server.
    const R = fresh ? loadTs(OG, { 'next/server': NEXT_SERVER, 'next/og': { ImageResponse: FakeImage }, __fresh: {} }) : route;
    const was = global.fetch;
    global.fetch = f || fetchStub();
    try { drawn.length = 0; const res = await R.GET({ url: 'https://lhc-prep-tool.vercel.app/api/og?' + q }); return res; }
    finally { global.fetch = was; }
  };
  const C = loadTs(CARDS, {});
  const [W, H] = L.SIZES[L.DEFAULT_SHAPE];
  let r = await run('order=order_test_1&view=builder&v=1796896800000');
  check('a liturgy\'s picture is the liturgy card, at the shape the tags say', [C.textsOf(r.el).indexOf('ORDER OF WORSHIP') >= 0, r.opts.width, r.opts.height], [true, W, H]);
  check('...set in the faces it asked for', (r.opts.fonts || []).map((f) => f.name).filter((v, i, a) => a.indexOf(v) === i), ['Tinos', 'Lato', 'Playfair Display', 'Roboto Mono']);
  check('...the Luther rose in it, from the app\'s own folder', JSON.stringify(r.el).indexOf('data:image/png;base64,') >= 0, true);
  check('...kept a day for that version of the order', r.opts.headers['Cache-Control'], 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
  r = await run('sb=order-order_test_1&sbSong=i_c&shape=square');
  check('a songbook\'s picture is the songbook card, at the shape asked', [C.textsOf(r.el).indexOf('SONGBOOK') >= 0, r.opts.width, r.opts.height], [true, 1080, 1080]);
  r = await run('order=order_nope');
  check('an order that cannot be read draws the app\'s card, and is asked for again soon', [C.textsOf(r.el).indexOf('LHC Worship Prep') >= 0, r.opts.headers['Cache-Control']], [true, 'public, max-age=60, s-maxage=60']);
  r = await run('', fetchStub({ noFonts: true }), true);
  check('with no faces to be had it still draws, in next/og\'s own', [C.textsOf(r.el).indexOf('LHC Worship Prep') >= 0, r.opts.fonts], [true, undefined]);
  const src = fs.readFileSync(OG, 'utf8') + fs.readFileSync(PAGE, 'utf8');
  check('nothing here asks the church\'s PDF renderer or a browser', /render-roster-pdf|puppeteer|chromium|playwright/i.test(src), false);
}

(async () => {
  console.log('link previews: ' + ROOT + (EXPECT_BROKEN ? '  (--expect-broken)' : ''));
  await pageChecks();
  await libChecks();
  cardChecks();
  await ogChecks();
  if (!EXPECT_BROKEN) {
    section('5. wiring');
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
    check('npm run check runs this harness and its mutations', /link-preview-harness\.js/.test(pkg.scripts.check) && /link-preview-mutations\.js/.test(pkg.scripts.check), true);
  }
  console.log('\n' + (failures ? 'FAILED ' : 'passed ') + passes + ' check(s)' + (failures ? ', ' + failures + ' failure(s)' : ''));
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
