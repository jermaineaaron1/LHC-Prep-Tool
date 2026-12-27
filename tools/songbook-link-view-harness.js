'use strict';
// Harness: a file or a link attached to a song opens where the words are
// (gotcha 183).
//
// WHY THIS EXISTS
// The operator (2026-12-16), on the Songbook's Attached Resources: "open the
// attached (links, files) in the songbook area where the chords and lyrics
// are shown. So the whole window will be replaced with the browser view
// instead of opening a new tab and moving away from the app". A row opened a
// sheet from the foot of the screen, and a PDF a reader over the whole
// screen; now each is a layer over the song's column, with the song list and
// the tiles still in reach.
//
// What is RUN here, against stand-ins: where the layer and the tiles go
// (_sbmViewGeom, _sbmViewEdge), what its bar says (_sbmViewSub), what goes in
// it (_sbmViewOpen, _sbmViewFill over the real _sbmLinkView), what closes it
// (_sbmViewAway, _sbmViewKey, _sbmViewClose), and the three ways in
// (sbmOpenResource, _sbmShowLink, sbmShowEveryone). The wiring and the CSS
// are held by their source.
//
// USAGE
//   node tools/songbook-link-view-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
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

const open = fn('_sbmViewOpen');
if (EXPECT_BROKEN) {
  if (!open) { console.log('--expect-broken: _sbmViewOpen is missing, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the viewer is present.'); process.exit(1);
}
if (!open) { console.log('FAIL  _sbmViewOpen is missing'); process.exit(1); }

const escapeHtml = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const box = (l, t, w, h) => ({ getBoundingClientRect: () => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }) });

// ------------------------------------------------------------------ 1
console.log('\n1. Where the layer and the tiles go');
const geomSrc = [fn('_sbmViewCol'), fn('_sbmViewEdge'), fn('_sbmViewGeom')].join('\n');
const pads = new Map();
const W = { getComputedStyle: el => pads.get(el) || { paddingLeft: '0px', paddingRight: '0px' } };
const G = new Function('window', geomSrc + '\nreturn { col: _sbmViewCol, edge: _sbmViewEdge, geom: _sbmViewGeom };')(W);
// A phone, measured in the preview at 375 x 812: the stack spans the screen
// and pads its 14px; the tiles sit at 12, 351 wide, pinned at 734.
const pStack = box(0, 300, 375, 2000); pads.set(pStack, { paddingLeft: '14px', paddingRight: '14px' });
const pTiles = box(12, 720, 351, 70);
const pEdge = G.edge(pStack, pTiles);
check('a phone: the tiles reach 2px past the column each side', pEdge, { l: 2, r: 2 });
let g = G.geom(null, pStack, box(12, 734, 351, 70), 375, 812, pEdge);
check('a phone: the layer is the tiles\' width, where they sit', [g.left, g.width], [12, 351]);
check('a phone: from 8px down to the foot of the screen (no top bar)', [g.top, g.height], [8, 804]);
check('a phone: a paper strip the tiles sit on, 8px clear above them', g.foot, 812 - 734 + 8);
// A desk at 1280 x 800: the top bar 52 tall, the column 290..1262.
const dStack = box(290, 60, 972, 3000);
const dTiles = box(290, 708, 972, 80);
const dEdge = G.edge(dStack, dTiles);
check('a desk: the tiles are the column\'s width', dEdge, { l: 0, r: 0 });
g = G.geom(box(0, 0, 1280, 52), dStack, dTiles, 1280, 800, dEdge);
check('a desk: under the top bar, beside the song list', [g.left, g.top, g.width, g.height], [290, 60, 972, 740]);
// The song list folded: the column is wider, and the layer follows it.
g = G.geom(box(0, 0, 1280, 52), box(71, 60, 1194, 3000), box(71, 708, 1194, 80), 1280, 800, dEdge);
check('the list folded: the layer follows the column', [g.left, g.width], [71, 1194]);
g = G.geom(null, null, null, 375, 812, null);
check('no song on the screen (the phone\'s list): the whole screen, inset 8', [g.left, g.width, g.top, g.foot], [8, 359, 8, 0]);
check('never under 160px of room', G.geom(box(0, 0, 400, 300), dStack, box(290, 320, 972, 80), 400, 360, dEdge).height >= 160 + 0);
check('the edge when the tiles are not there: the sticky rule\'s 3px', G.edge(dStack, null), { l: 3, r: 3 });

// ------------------------------------------------------------------ 2
console.log('\n2. What the bar says');
const subSrc = [fn('_sbmViewKindLabel'), fn('_sbmViewSite'), fn('_sbmViewSub')].join('\n');
const SUB = new Function(subSrc + '\nreturn { sub: _sbmViewSub, site: _sbmViewSite };')();
check('a website: its kind and its site', SUB.sub({ url: 'https://www.worshiptogether.com/songs/emmanuel/', kind: 'doc' }, {}), 'Document · www.worshiptogether.com');
check('our own storage: its kind alone', SUB.sub({ url: 'https://jypzhumcdifxnazexdcu.supabase.co/storage/v1/object/public/song-docs/x.pdf', kind: 'pdf' }, {}), 'PDF');
check('a video: YouTube, no address', SUB.sub({ url: 'https://youtu.be/YGcLc30XvvM', kind: 'yt', ytId: 'YGcLc30XvvM' }, {}), 'YouTube');
check('shown by somebody: who', SUB.sub({ url: 'https://example.org/x' }, { by: 'Ada' }), 'Ada is showing this');
check('shown from another song: which', SUB.sub({ url: 'https://example.org/x', kind: 'link' }, { from: 'Silent Night' }), 'Link · example.org · Silent Night');

// ------------------------------------------------------------------ 3
console.log('\n3. What goes in it');
function makeEl(tag) {
  const el = {
    tagName: tag, id: '', className: '', _html: '', attrs: {}, style: {}, parentNode: null, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; },
    contains(c) { let n = c; while (n) { if (n === this) return true; n = n.parentNode; } return false; },
    querySelector(sel) { if (sel === '.sbm-view__body') { if (!this._body) { this._body = makeEl('div'); this._body.parentNode = this; } return this._body; } return null; },
  };
  Object.defineProperty(el, 'innerHTML', { get() { return this._html; }, set(v) { this._html = String(v); } });
  return el;
}
function world(opts) {
  opts = opts || {};
  const log = [];
  const modalCls = new Set(); const modalProps = {}; const listeners = [];
  const modal = opts.noModal ? null : Object.assign(makeEl('div'), {
    classList: { add: c => modalCls.add(c), remove: c => modalCls.delete(c), contains: c => modalCls.has(c) },
    style: { setProperty: (k, v) => { modalProps[k] = v; }, removeProperty: k => { delete modalProps[k]; } },
    addEventListener: (t, f, cap) => listeners.push([t, f, cap]),
    removeEventListener: (t, f) => { const i = listeners.findIndex(x => x[0] === t && x[1] === f); if (i >= 0) listeners.splice(i, 1); },
  });
  const docListeners = [];
  const sbmRoot = makeEl('div');   // the song view, which redraws itself
  const doc = {
    getElementById: id => (id === 'songbookLiveModal' ? modal : id === 'sbmRoot' ? sbmRoot : (id === 'sbmSheet' ? (opts.sheetOpen ? {} : null) : null)),
    createElement: t => makeEl(t),
    querySelector: () => null,
    addEventListener: (t, f) => docListeners.push([t, f]),
    removeEventListener: (t, f) => { const i = docListeners.findIndex(x => x[0] === t && x[1] === f); if (i >= 0) docListeners.splice(i, 1); },
  };
  const win = {
    innerWidth: 375, innerHeight: 812,
    addEventListener: () => {}, removeEventListener: () => {},
    detectMediaType: u => (/youtu/.test(u) ? { embedUrl: 'https://www.youtube.com/embed/abc' } : (/\.png$/.test(u) ? { subtype: 'image' } : null)),
    getComputedStyle: () => ({ paddingLeft: '0px', paddingRight: '0px' }),
  };
  const intervals = [];
  const env = {
    document: doc, window: win, escapeHtml,
    setInterval: () => { intervals.push(1); return intervals.length; }, clearInterval: id => log.push('clearInterval ' + id),
    _sbmCloseSheet: () => log.push('closeSheet'),
    _sbmSong: () => (opts.song === undefined ? { id: 'song-1', title: 'O Come All Ye Faithful' } : opts.song),
    _sbmResources: () => opts.res || [],
    sbmOpenPdf: (r, o) => log.push(['pdf', r.url, !!(o && o.into)]),
    _sbmPdfClose: () => log.push('pdfClose'),
    _sbmSheet: (t, html) => log.push(['sheet', t, html]),
    _sbmLinkBody: (u) => 'BODY:' + u,
    _sbmLiveShow: (u) => { log.push(['liveShow', u]); return true; },
    showToast: (m, k, o) => log.push(['toast', m, !!(o && o.onAction)]),
    sbIsNativelyEmbeddable: () => false, sbBuildEmbedUrl: u => u,
    _SBM_NOTE: '',
    _sbLiveFullscreen: !!opts.projecting, _sbmPageView: false, _sbvFs: { on: false }, sbmFullScreen: () => {},
    _sbmPdf: opts.pdf || null,
  };
  const names = Object.keys(env);
  const src = [
    'var _sbmView = null; var _sbmLinkCur = "";',
    fn('_sbmViewKindLabel'), fn('_sbmViewSite'), fn('_sbmViewSub'), fn('_sbmViewOpen'), fn('_sbmViewFill'),
    fn('_sbmViewCol'), fn('_sbmViewEdge'), fn('_sbmViewGeom'), fn('_sbmViewPlace'),
    fn('_sbmViewKey'), fn('_sbmViewAway'), fn('sbmViewClose'), fn('_sbmViewClose'),
    fn('_sbmLinkView'), fn('sbmOpenResource'), fn('sbmShowEveryone'), fn('_sbmShowLink'),
    'return { open: _sbmViewOpen, close: _sbmViewClose, key: _sbmViewKey, away: _sbmViewAway, openRes: sbmOpenResource, show: _sbmShowLink, everyone: sbmShowEveryone,',
    '  view: () => _sbmView, cur: () => _sbmLinkCur };',
  ].join('\n');
  const api = new Function(...names, src)(...names.map(n => env[n]));
  return Object.assign(api, { log, modal, modalCls, modalProps, listeners, docListeners, intervals });
}

let w = world();
w.open({ url: 'https://www.worshiptogether.com/songs/emmanuel-hallowed-manger-ground/', title: 'worshiptogether.com', kind: 'doc' }, { i: 0 });
let V = w.view();
check('it is put in the SONGBOOK window, not in #sbmRoot (which redraws) and not on <body>', !!V && V.host.parentNode === w.modal);
check('the window is marked, which holds the tiles at the foot', w.modalCls.has('sbm-viewing'));
check('the sheet it was opened from is closed', w.log.includes('closeSheet'));
check('placed at once, and again as the column moves', !!V.host.style.top && w.intervals.length === 1);
check('a site that will not be shown inside a page: said, with a way out', /does not allow itself to be shown/.test(V.body.innerHTML) && /Open in a new tab/.test(V.body.innerHTML) && !/<iframe/.test(V.body.innerHTML));
check('...naming the site', /www\.worshiptogether\.com/.test(V.body.innerHTML));
check('its address is held for Open in a new tab, never written into a handler', w.cur() === 'https://www.worshiptogether.com/songs/emmanuel-hallowed-manger-ground/' && !/window\.open\(['"]https/.test(V.host.innerHTML));
check('a Words button back to the song', /class="sbm-view__back"[^>]*onclick="WO\.sbmViewClose\(\)"/.test(V.host.innerHTML));
check('Show everyone, for the resource it is', /WO\.sbmShowEveryone\(0\)/.test(V.host.innerHTML));
check('Escape and a click in the song view are listened for', w.docListeners.some(x => x[0] === 'keydown') && w.listeners.some(x => x[0] === 'click' && x[2] === true));

w = world();
w.open({ url: 'https://youtu.be/x', title: 'Video', kind: 'yt', ytId: 'YGc"Lc30' }, {});
V = w.view();
check('a video: YouTube\'s own player, playing inline on a phone', /<iframe src="https:\/\/www\.youtube\.com\/embed\/YGc&quot;Lc30\?rel=0&autoplay=1&playsinline=1"/.test(V.body.innerHTML));
check('...its id escaped', !/YGc"Lc30/.test(V.body.innerHTML));
check('no Show everyone without its place in the list', !/sbmShowEveryone/.test(V.host.innerHTML));

w = world();
w.open({ url: 'https://example.org/x.pdf', title: 'Score', kind: 'pdf' }, {});
check('a PDF: the score reader, drawn INTO the layer', JSON.stringify(w.log.find(x => Array.isArray(x) && x[0] === 'pdf')) === JSON.stringify(['pdf', 'https://example.org/x.pdf', true]));

w = world();
w.open({ url: 'https://example.org/p.png', title: 'Chart', kind: 'img' }, {});
check('a picture: as a picture', /<img src="https:\/\/example\.org\/p\.png"/.test(w.view().body.innerHTML));

w = world();
w.open({ url: 'https://docs.example.org/sheet.docx', title: 'Sheet', kind: 'doc' }, {});
check('a Word file: Google\'s viewer, in a frame', /<iframe src="https:\/\/docs\.google\.com\/viewer\?url=/.test(w.view().body.innerHTML));

w = world();
w.open({ url: 'https://example.org/x', title: '<img src=x onerror=alert(1)>' }, {});
check('a title is somebody\'s text: escaped in the bar', !/<img src=x/.test(w.view().host.innerHTML) && /&lt;img src=x/.test(w.view().host.innerHTML));

w = world();
w.open({ url: 'https://a.org/1', title: 'One' }, {});
const first = w.view();
w.open({ url: 'https://b.org/2', title: 'Two' }, {});
check('opening another replaces the first', first.host.parentNode === null && w.view() !== first && w.modal.children.length === 1);

w = world({ noModal: true });
w.open({ url: 'https://a.org/1', title: 'One' }, {});
check('no songbook open: nothing is drawn', w.view() === null);

// ------------------------------------------------------------------ 4
console.log('\n4. What closes it');
w = world();
w.open({ url: 'https://a.org/1', title: 'One' }, {});
const inside = { closest: s => (s === '#sbmView' ? {} : null) };
w.away({ target: inside });
check('a click in the layer leaves it', !!w.view());
const tile = oc => ({ closest: s => (s === '#sbmView' ? null : { getAttribute: () => oc }) });
w.away({ target: tile('WO.sbmResources()') });
check('the Files / Links tile leaves it (another thing opens in it)', !!w.view());
w.away({ target: tile('WO.sbmVideos()') });
check('the YouTube tile leaves it', !!w.view());
w.away({ target: { closest: () => null } });
check('a click outside the song view leaves it', !!w.view());
w.away({ target: tile('WO.sbmEdit()') });
check('anything else in the song view (Edit, Draw, the pager) closes it', w.view() === null);
check('...and lets the tiles go back where they were', !w.modalCls.has('sbm-viewing') && !('--sbmv-l' in w.modalProps));
check('...and takes its listeners off', w.docListeners.length === 0 && w.listeners.length === 0);

w = world({ sheetOpen: true });
w.open({ url: 'https://a.org/1', title: 'One' }, {});
let prevented = false;
w.key({ key: 'Escape', preventDefault: () => { prevented = true; } });
check('Escape with a sheet over it is the sheet\'s', !!w.view() && !prevented);
w = world();
w.open({ url: 'https://a.org/1', title: 'One' }, {});
w.key({ key: 'Enter', preventDefault() {} });
check('another key does nothing', !!w.view());
w.key({ key: 'Escape', preventDefault() {} });
check('Escape closes it', w.view() === null);

const pdfHost = makeEl('div');
w = world({ pdf: { host: pdfHost } });
w.open({ url: 'https://a.org/1', title: 'One' }, {});
w.view().host.appendChild(pdfHost);
w.close();
check('a score drawn in it is closed with it', w.log.includes('pdfClose'));
check('...and its timer stopped', w.log.some(x => typeof x === 'string' && /^clearInterval/.test(x)));

// ------------------------------------------------------------------ 5
console.log('\n5. The ways in');
const RES = [{ url: 'https://www.worshiptogether.com/songs/x/', title: 'worshiptogether.com', kind: 'doc' }, { url: 'https://youtu.be/y', title: 'Video', kind: 'yt', ytId: 'y1' }];
w = world({ res: RES });
w.openRes(0);
check('a row of Attached Resources opens where the words are', !!w.view() && !w.log.some(x => Array.isArray(x) && x[0] === 'sheet'));
w = world({ res: RES, noModal: true });
w.openRes(0);
check('...and as a sheet where there is no songbook window', w.log.some(x => Array.isArray(x) && x[0] === 'sheet'));

w = world();
w.show('https://example.org/chart', 'Chart', 'Silent Night', 'Ada');
check('a link somebody shows everyone opens where the words are', !!w.view() && /Ada is showing this/.test(w.view().host.innerHTML));
w = world({ projecting: true });
w.show('https://example.org/chart', 'Chart', 'Silent Night', 'Ada');
check('...never over a projecting screen: a toast with Open', !w.view() && w.log.some(x => Array.isArray(x) && x[0] === 'toast' && x[2]));

w = world({ res: RES });
w.openRes(1);
const frame = w.view();
w.everyone(1);
check('Show everyone from inside sends it and does not open it again (a video would restart)', w.view() === frame && w.log.some(x => Array.isArray(x) && x[0] === 'liveShow'));
w = world({ res: RES });
w.everyone(0);
check('Show everyone from the list opens it here too', !!w.view());

// ------------------------------------------------------------------ 6
console.log('\n6. Wiring and styles');
check('another song closes it first', /function sbmSelectSong\(sid, stay\) \{\n\s*_sbmViewClose\(\);/.test(LF));
check('closing the songbook closes it', /function closeSongbook\(\) \{\n\s*_sbmCoachClose\(\);\n\s*_sbmViewClose\(\);/.test(LF));
check('the Words button reaches it', /sbmViewClose: sbmViewClose/.test(LF));
check('the score reader can be drawn into a host', /function sbmOpenPdf\(r, opts\)/.test(LF) && /\(into \|\| document\.body\)\.appendChild\(host\)/.test(LF));
check('...where its own Escape and title bar stand down', /if \(!into\) document\.addEventListener\('keydown', _sbmPdfKey\)/.test(LF) && /#sbmPdf\.sbm-pdf--inline \.sbm-pdf__hero \{ display: none; \}/.test(LF));
check('...and a score pdf.js cannot open goes in the layer as a frame', /if \(into && _sbmView && _sbmView\.body === into\) \{ _sbmViewFill\(into, r\.url, r\.title\); return; \}/.test(LF));
const holdRule = /#songbookLiveModal\.sbm-viewing #sbmRoot#sbmRoot \.sbv-stack > \.sbv-tiles \{\n\s*position: fixed; left: var\(--sbmv-l, 8px\); width: var\(--sbmv-w, calc\(100% - 16px\)\);[^}]*z-index: 31;/.exec(LF);
check('the tiles are held at the foot while it is open, over its paper strip', !!holdRule);
const viewZ = /#sbmView \{\n\s*position: fixed; z-index: 30;/.test(LF);
check('the layer sits under the tiles and the sheets', viewZ);
check('a frame fills the layer', /\.sbm-view__body > iframe \{ position: absolute; inset: 0; width: 100%; height: 100%;/.test(LF));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
