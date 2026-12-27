'use strict';
// Harness for where the Songbook's printed pages end (2026-12-28, gotcha 227).
//
// WHY THIS EXISTS
// The operator (2026-12-27): "I actually don't like the A4 view, I like the
// more recent view that you made. But I understand that for printing, it's
// not clear on where the cut off point is (there's no page break line to
// indicate). So you can remove the page view altogether and ensure that the
// new view retains all the info". So Page view and Book Mode went, and:
//   - the print window shows the very pages that print, cut between verses
//     and never through a chord and its words; each page's end can be moved a
//     line, joined, or left to the app, and is kept on the device;
//   - the song view can carry a line where each printed page ends;
//   - what the old page held and the new view needs is still there: the
//     loading screen, the question box, the Saved note, the print's size.
//
// A page that ends in the wrong place is found out by a singer turning over
// in the middle of a line, so the cutting is RUN here, over many songs made
// up at random as well as the cases by hand.
//
// USAGE
//   node tools/songbook-print-pages-harness.js [Index.html] [--expect-broken]
//
// --expect-broken is the negative control, for source from before the pages
// were shown (`git show 3582044:Index.html > x`).

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const lines = SRC.split('\n'), AT = {};
lines.forEach((l, i) => { const m = l.startsWith('  function ') && /^ {2}function (\w+)\s*\(/.exec(l); if (m && AT[m[1]] == null) AT[m[1]] = i; });
function fn(name) {
  const s = AT[name]; if (s == null) return '';
  let d = 0, on = false; const out = [];
  for (let i = s; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) { if (ch === '{') { d++; on = true; } else if (ch === '}') d--; }
    if (on && d === 0) return out.join('\n');
  }
  return '';
}
let pass = 0, fail = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('  ok    ' + label); } else { fail++; console.log('  FAIL  ' + label + '\n          got  ' + JSON.stringify(got) + '\n          want ' + JSON.stringify(want)); }
}
const section = t => console.log('\n' + t);
const NEED = ['_sbPgCuts', '_sbPgOwn', '_sbPgMoved', '_sbPgSong', '_sbPgKeep', '_sbPpClick', '_sbmPgRows', 'sbmPageLines', 'sbPrintSize', '_sbPrintPt'];
const gone = NEED.filter(n => !fn(n));
if (gone.length) {
  if (EXPECT_BROKEN) { console.log('--expect-broken: no pages in the print window, as expected.'); process.exit(0); }
  console.log('FAIL not in the source: ' + gone.join(', ')); process.exit(1);
}
if (EXPECT_BROKEN) { console.log('BUT --expect-broken was given and the pages are there.'); process.exit(1); }

// A song as rows: 's' starts a verse, 'k' is never parted from the row before
// it, '_' is empty room, '.' a line. Each h high.
const rows = (t, h) => { let y = 0; return t.split('').map((c, i) => { const u = { y0: y, y1: y + h, src: c === '_' ? null : i }; y += h; if (c === 's') u.start = true; if (c === 'k') u.keep = true; if (c === '_') u.gap = true; return u; }); };

section('1. A page ends between verses');
const { cuts, own, moved } = new Function(fn('_sbPgCuts') + '\n' + fn('_sbPgOwn') + '\n' + fn('_sbPgMoved') + '\nreturn { cuts: _sbPgCuts, own: _sbPgOwn, moved: _sbPgMoved };')();
check('a song that fits is one page', cuts(rows('s...._s....', 10), 200, 200), []);
check('...the empty room at its foot does not make another', cuts(rows('s....____', 10), 50, 50), []);
check('the verse that does not fit goes over whole', cuts(rows('s..._s..._s...', 10), 120, 120), [10]);
check('the first page holds less, under the song\'s name', [cuts(rows('s..._s..._s...', 10), 60, 120), cuts(rows('s..._s..._s...', 10), 95, 120)], [[5], [10]]);
check('a verse longer than a page is cut between two lines, never where a line is kept with the one before', cuts(rows('s.k.k.k.k.k.k', 10), 60, 60), [5, 11]);
check('...and starts where it stands, rather than leave the page half empty for nothing', cuts(rows('s.._s...........', 10), 100, 100), [10]);
check('a page never starts on empty room', cuts(rows('s....._____s...', 10), 60, 60), [11]);
check('a drawing between two lines is kept on one page where another verse can go over instead', [cuts(rows('s..s..s..s..', 10), 100, 100), cuts(rows('s..s..s..s..', 10), 100, 100, { bind: [[7, 10]] })], [[9], [6]]);
check('...but never at the price of a page that does not fit', cuts(rows('s..s..s..', 10), 70, 70, { bind: [[0, 8]] }), [6]);
check('a choir score fills at least half of a page before a section goes over', [cuts(rows('s..s.......', 10), 80, 80, { fill: 0.5 }), cuts(rows('s....s.....', 10), 80, 80, { fill: 0.5 })], [[8], [5]]);
{
  // Songs made up at random: nothing lost, nothing past a page's foot,
  // nothing cut that may not be.
  let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const bad = [];
  for (let t = 0; t < 3000; t++) {
    const n = 3 + rnd(60), u = []; let y = 0;
    for (let i = 0; i < n; i++) { const h = 8 + rnd(30), g = i > 0 && !u[i - 1].gap && rnd(6) === 0; u.push(g ? { y0: y, y1: y + h, gap: true, src: null } : { y0: y, y1: y + h, src: i, start: !i || u[i - 1].gap || rnd(9) === 0, keep: i > 0 && !u[i - 1].gap && !u[i - 1].keep && rnd(4) === 0 }); if (u[i].start) u[i].keep = false; y += h; }
    const first = 90 + rnd(200), next = 120 + rnd(200), c = cuts(u, first, next, { fill: rnd(2) ? 0.5 : 0, bind: rnd(3) ? [] : [[rnd(n), rnd(n)].sort((a, b) => a - b)] });
    if (c.some((x, i) => x <= (i ? c[i - 1] : 0) || u[x].gap)) bad.push('order');
    [0].concat(c).forEach((a, i) => {
      let b = i < c.length ? c[i] : n; while (b > a + 1 && u[b - 1].gap) b--;
      const cap = i ? next : first;
      if (u[b - 1].y1 - u[a].y0 > cap + 0.5) bad.push('past the foot');
    });
    c.forEach((x, i) => { if (u[x].keep) { let s = i ? c[i - 1] : 0, other = false; for (let k = s + 1; k < x; k++) if (!u[k].keep && !u[k].gap) other = true; if (other) bad.push('kept line parted'); } });
  }
  check('three thousand made-up songs: every page within its foot, its order kept, no line parted from its chords', bad.slice(0, 4), []);
}

section('2. The pages\' ends, moved by hand');
const U = rows('s.k._s.k.', 10);
check('the pages start at the lines asked for, the nearest that may start one', [own(U, [5]), own(U, [6, 3]), own(U, [2]), own(U, [])], [[5], [3, 6], [1], []]);
const L = [3, 5, 6, 8, 11];
check('a line sooner, a line later', [moved([6], L, 0, -1), moved([6], L, 0, 1)], [[5], [8]]);
check('never past the next page\'s start, nor off the song', [moved([5, 6], L, 0, 1), moved([5, 6], L, 1, -1), moved([3], L, 0, -1), moved([11], L, 0, 1)], [[5, 6], [5, 6], [3], [11]]);
{ const s = [5, 8]; check('...the very list it was given, when there is nowhere to go', moved(s, L, 0, 1) !== s && moved([5, 6], L, 0, 1).length === 2 && (x => moved(x, L, 0, 1) === x)([5, 6]), true); }
check('joined: the two pages are one', moved([5, 8], L, 0, 0), [8]);
check('left to the app again', moved([5, 8], L, 0, 9), null);

// The song laid out: parts whose size follows the words' own.
const songWorld = (text, h, attrs) => {
  const wrap = { style: {}, }, made = [];
  const parts = rows(text, h).map(u => Object.assign({}, u));
  const scale = () => (wrap.style.fontSize ? parseFloat(wrap.style.fontSize) / 20 : 1);
  parts.forEach((p, i) => { p.el = { i, getBoundingClientRect: () => ({ top: 84 + i * h * scale(), bottom: 84 + (i + 1) * h * scale() }) }; });
  const song = { getAttribute: k => (k in attrs ? attrs[k] : null), querySelector: s => (s === '.sp-lyrics-wrap' ? wrap : null), getBoundingClientRect: () => ({ top: 0 }) };
  const f = new Function('parts', 'made', 'doc', 'song', `
    var _SB_PG_H = 1123, _SB_PG_BOT = 44, _SB_PG_ROOM = 1039, _SB_PG_MIN = 0.7;
    function _sbPgParts() { return parts; } function _sbPgBinds() { return []; } function _sbPgCols() { return { starts: [] }; } function _sbPgRelink() {}
    function _sbPgCutEl(d, before) { made.push(before.i); }
    ${fn('_sbPgCuts')}\n${fn('_sbPgOwn')}\n${fn('_sbPgSong')}
    return _sbPgSong(doc, song);`);
  const r = f(parts, made, { defaultView: { getComputedStyle: () => ({ fontSize: '20px' }) } }, song);
  return { r, made, wrap };
};
section('3. A song laid out');
const V = 's.........'; // ten lines
let w = songWorld(V.repeat(6), 20, { 'data-song': 'a', 'data-kind': 'words' });
check('no ends of its own: cut between verses, a break put in before each', [w.r.starts.map(s => s.src), w.made, w.r.own, w.wrap.style.fontSize || ''], [[40], [40], false, '']);
check('...with every line it could be moved to', [w.r.lines.length, w.r.lines[0]], [59, 1]);
w = songWorld(V.repeat(6), 20, { 'data-song': 'a', 'data-kind': 'words', 'data-own': '30' });
check('an end moved by hand is where it was put', [w.r.starts.map(s => s.src), w.r.own, w.r.over, w.wrap.style.fontSize || ''], [[30], true, false, '']);
w = songWorld(V.repeat(6), 20, { 'data-song': 'a', 'data-kind': 'words', 'data-own': '' });
check('two pages joined: the words a little smaller until they fit', [w.r.starts.length, w.r.own, w.r.over, parseFloat(w.wrap.style.fontSize) < 20 && parseFloat(w.wrap.style.fontSize) >= 14 && 60 * 20 * parseFloat(w.wrap.style.fontSize) / 20 <= 1123 - 44 - 84 + 0.5], [0, true, false, true]);
{
  const parts = rows('sk....', 300); parts.forEach((p, i) => { if (i % 3) p.at = 's:x|' + i; });
  const el = { querySelector: () => null, getAttribute: k => (k === 'data-kind' ? 'choir' : k === 'data-song' ? 'a' : null), getBoundingClientRect: () => ({ top: 0 }) };
  parts.forEach((p, i) => { p.el = { getBoundingClientRect: () => ({ top: i * 300, bottom: i * 300 + 300 }) }; });
  const r = new Function('parts', 'el', 'var _SB_PG_H = 1123, _SB_PG_BOT = 44, _SB_PG_ROOM = 1039, _SB_PG_MIN = 0.7; function _sbPgParts() { return parts; } function _sbPgBinds() { return []; } function _sbPgCutEl() {}\n' + fn('_sbPgCuts') + '\n' + fn('_sbPgSong') + '\nreturn _sbPgSong({}, el);')(parts, el);
  check('a page of the choir score that starts at a section\'s name says so by the moment under it', r.starts.map(x => x.at), ['^s:x|4']);
}
w = songWorld(V.repeat(9), 20, { 'data-song': 'a', 'data-kind': 'words', 'data-own': '' });
check('...never under seven tenths: said, and the pages as the app cuts them', [w.r.over, w.r.own, w.r.starts.length > 0, w.wrap.style.fontSize], [true, false, true, '']);

section('4. The buttons at a page\'s end');
const clickWorld = (mv, o) => {
  o = o || {};
  const T = { toasts: [], kept: [], queued: 0 }, brk = o.brk || {};
  const btn = { getAttribute: () => String(mv), parentNode: { getAttribute: k => (k === 'data-song' ? 'a' : '0') } };
  const pp = { sum: { songs: [{ id: 'a', kind: 'words', starts: (o.starts || [6]).map(s => ({ src: s })), lines: L }] } };
  new Function('_sbPp', 'sbPageBreakLines', 'showToast', '_sbPgKeep', '_sbPpQueue', 'e', fn('_sbPgMoved') + '\n' + fn('_sbPpClick') + '\n_sbPpClick(e);')(
    pp, brk, m => T.toasts.push(m), (id, l) => T.kept.push([id, l]), () => { T.queued++; }, { target: { closest: s => (s === '[data-mv]' ? btn : null) } });
  T.back = pp.back; return T;
};
let c = clickWorld(1);
check('a press moves the end, keeps it, and lays the pages out again, knowing the way back', [c.kept, c.queued, c.back], [[['a', [8]]], 1, { id: 'a', was: null }]);
c = clickWorld(1, { starts: [11] });
check('nowhere to go: said, nothing kept', [c.kept, c.queued, c.toasts.length], [[], 0, 1]);
c = clickWorld(9, { brk: { a: [6] } });
check('Automatic lets go of the ends kept', [c.kept, c.back.was], [[['a', null]], [6]]);
{
  const store = {}, ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const K = new Function('localStorage', 'ctx', 'var _SB_SONG_LAYOUT_KEY = "k", sbPageBreakLines = ctx.lines, songOrderSections = ctx.songs, _sbmPgForget = function(id) { ctx.forgot.push(id); };\n' +
    fn('_sbPgKeep') + '\n' + fn('_sbSaveSongLayout') + '\n' + fn('_sbApplyStoredSongLayouts') + '\nreturn { keep: _sbPgKeep, apply: _sbApplyStoredSongLayouts, lines: sbPageBreakLines };');
  const A = K(ls, { lines: {}, songs: [{ id: 'a' }], forgot: [] }); A.keep('a', [8]); A.keep('b', []);
  const forgot = [], B = K(ls, { lines: {}, songs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], forgot }); B.apply();
  check('kept on this device, and there when the songbook opens again -- a song on one page too', B.lines, { a: [8], b: [] });
  B.keep('a', null);
  const D = K(ls, { lines: {}, songs: [{ id: 'a' }, { id: 'b' }], forgot: [] }); D.apply();
  check('...let go of: gone from the device, the line on the song worked out again', [D.lines, forgot], [{ b: [] }, ['a']]);
}
check('the ends kept are taken in as a songbook opens, a service\'s and one of your own', (SRC.match(/_sbApplyStoredSongLayouts\(\);/g) || []).length >= 2);
const lay = fn('_sbPgLay'), drawn = fn('_sbPpDraw');
check('the buttons on the song\'s own words only, never an instrument part\'s, whose lines are its own', /r\.kind === 'words' && r\.lines\.length && !el\.getAttribute\('data-part'\)/.test(lay));
check('an end that does not fit goes back to what it was, and says so', /if \(back && sum\.songs\.some\(function\(r\) \{ return r\.id === back\.id && r\.over; \}\)\) \{\s*_sbPgKeep\(back\.id, back\.was\);\s*showToast\(/.test(drawn));

section('5. What prints is what is shown');
{
  const run = (fresh, o) => {
    o = o || {}; const log = [];
    const win = { document: { write: () => log.push('says it is laying out') }, close: () => log.push('closed') };
    const f = new Function('ctx', 'var window = ctx.window, document = { querySelector: function() { return null; } }, songOrderSections = [{ id: "a" }], $ = ctx.$, showToast = ctx.toast, _sbPp = ctx.pp, _sbPpDraw = ctx.draw, _sbPgSend = ctx.send, sbClosePrintModal = ctx.shut;\n' + fn('sbGeneratePrint') + '\nreturn sbGeneratePrint();');
    const pp = { fresh, sum: fresh ? {} : null, tabs: o.tabs || [] };
    const p = f({ window: { open: (u) => { log.push(u ? 'tab ' + u : 'window'); return o.blocked ? null : win; } }, $: id => (id === 'sbPpFrame' ? { contentDocument: { d: 1 } } : id === 'sbp-lyrics-0' ? { checked: !o.none } : null),
      toast: m => log.push('toast ' + m), pp, draw: () => { log.push('laid out'); if (!o.bad) pp.sum = {}; return Promise.resolve(true); }, send: () => log.push('sent'), shut: () => log.push('window shut') });
    return Promise.resolve(p).then(() => log);
  };
  Promise.all([run(true), run(false), run(true, { blocked: true }), run(true, { none: true }), run(false, { bad: true }), run(true, { tabs: ['u1'] })]).then(R => {
    check('Print opens its window in the press, then sends the pages shown', R[0], ['window', 'says it is laying out', 'sent', 'window shut']);
    check('...laid out first when a choice has just changed', R[1], ['window', 'says it is laying out', 'laid out', 'sent', 'window shut']);
    check('a blocked window is said', R[2], ['window', 'toast Allow pop-ups to print']);
    check('nothing ticked: nothing opened', R[3], ['toast Tick at least one song to print']);
    check('pages that could not be laid out: the window closed, said', R[4], ['window', 'says it is laying out', 'laid out', 'closed', 'toast The pages could not be laid out. Try again.']);
    check('files it cannot print from here open in tabs of their own', R[5].slice(-2), ['tab u1', 'window shut']);
    rest();
  });
}

function rest() {
  const paper = fn('_sbPgPaper'), css = fn('_sbPgCss');
  check('on paper: no labels, no buttons, no colour between the sheets', /all\('\.sp-pgno,script', function\(e\) \{ e\.parentNode\.removeChild\(e\); \}\);/.test(paper) && /all\('\.sp-cut', function\(e\) \{ e\.innerHTML = ''; e\.removeAttribute\('style'\); \}\);/.test(paper) && /body\.className = 'pr'/.test(paper));
  check('...a page starts at each break and at each song', /body\.pr \.sp-cut/.test(css) && /page-break-before/.test(css) || /break-before:\s*page/.test(css));
  check('Song Order\'s own button prints one song the same way', /var win = window\.open\('', '_blank'\);[\s\S]*_sbPrintBuild\(textCache, opts\);\s*return _sbPgHidden\(b\.html, function\(doc\) \{ _sbPgSend\(win, doc\); \}\);/.test(fn('_sbPrintBuildAndOpen')));
  const modal = (/<div id="sbPrintBox"[\s\S]*?<!-- ====/.exec(SRC) || [''])[0];
  check('the window: the pages, how many, the lines on the songs, and on a phone the two tabs', [/id="sbPpFrame"/.test(modal), /id="sbPpCount"/.test(modal), /id="sbPpLines" onchange="WO\.sbmPageLines\(this\.checked\)"/.test(modal), /id="sbPpTabSet"[\s\S]*id="sbPpTabPages"/.test(modal)], [true, true, true, true]);

  section('6. The size of the printed words');
  const sizeWorld = (size, standalone) => {
    const T = { saves: [], paints: 0 };
    const S = new Function('ctx', 'var _sbFontSettings = { family: "F", size: ctx.size, lineHeight: "1.73" }, currentOrderData = ctx.order, _sbStandaloneId = ctx.sa, _sbPersistStandaloneTemplate = function() { ctx.T.saves.push("book"); }, autoSaveOrder = function() { ctx.T.saves.push("service"); }, _sbPrintPaint = function() { ctx.T.paints++; }, clearTimeout = function() { ctx.pend = null; }, setTimeout = function(f) { ctx.pend = f; return 1; };\nvar _sbPrintSizeT = 0;\n' +
      fn('_sbPrintPt') + '\n' + fn('_sbPrintSizeHtml') + '\n' + fn('sbPrintSize') + '\nreturn { pt: _sbPrintPt, go: sbPrintSize, html: _sbPrintSizeHtml, set: function() { return _sbFontSettings; } };');
    const ctx = { size, order: { template: {} }, sa: standalone ? 's1' : null, T }; const api = S(ctx); return { api, T, ctx };
  };
  let s = sizeWorld('1.1667rem');
  check('14 pt, as the songbook has it', s.api.pt(), 14);
  s.api.go(1); s.api.go(1); s.ctx.pend();
  check('a step a press: 16 pt, the font and the spacing left, kept with the songbook, saved once', [s.api.pt(), s.api.set().family, s.api.set().lineHeight, s.ctx.order.template.sbFontSettings.v, s.T.saves, s.T.paints], [16, 'F', '1.73', 3, ['service'], 2]);
  s = sizeWorld('1.1667rem', true); s.api.go(-1); s.ctx.pend();
  check('one of your own songbooks keeps it too', [s.api.pt(), s.T.saves], [13, ['book']]);
  s = sizeWorld('2rem'); s.api.go(1);
  check('24 pt at the most, 9 at the least, the button that can do no more greyed', [s.api.pt(), s.T.paints, /WO\.sbPrintSize\(1\)"[^>]* disabled/.test(s.api.html()), /WO\.sbPrintSize\(-1\)"[^>]* disabled/.test(s.api.html())], [24, 0, true, false]);
  check('a songbook with only a size to keep is worth keeping', /\(tpl\.sbFontSettings && \+tpl\.sbFontSettings\.v >= 3\) \|\|/.test(fn('_sbPersistStandaloneTemplate')) && /sbPrintSize: sbPrintSize,/.test(SRC));

  section('7. Where the pages end, on the song itself');
  {
    const store = {}, ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
    const T = { ran: [], gone: 0, box: { checked: null } };
    const P = new Function('localStorage', '$', 'document', '_sbmPgRun', 'var _sbmPgMem = null;\n' + fn('_sbmPgOn') + '\n' + fn('sbmPageLines') + '\nreturn { on: _sbmPgOn, set: sbmPageLines };');
    const mk = () => P(ls, () => T.box, { querySelectorAll: () => [{ remove() { T.gone++; } }] }, say => T.ran.push(say));
    let a = mk();
    check('off until asked for', a.on(), false);
    a.set();
    check('More\'s row turns them on, says so, and ticks the print window\'s box', [a.on(), T.ran, T.box.checked, mk().on()], [true, [true], true, true]);
    a.set(false);
    check('...off: the lines go, and stay off on this device', [T.gone, T.box.checked, mk().on()], [1, false, false]);
    // Blocks 0..3 of the song view, and the lines each printed as: block 1 a chord line and its words.
    const map = [{ start: 0, toks: [1] }, { start: 1, toks: [2, 3] }, null, { start: 3, toks: [2] }];
    const asked = []; const card = { querySelector: q => { asked.push(q); return q; } };
    const rowsOf = (held) => new Function('_sbPrintLineMap', '_sbPrintText', 'CSS', fn('_sbmPgRows') + '\nreturn _sbmPgRows(arguments[3], {}, arguments[4]);')(() => map, () => '', { escape: x => x }, card, held);
    check('a page\'s first line is found on the song by the block it printed from', rowsOf({ plan: {}, part: 'song', starts: [{ src: 0 }, { src: 2 }, { src: 3 }] }), ['.sbm-lyrics > [data-anchor="l:0"]', '.sbm-lyrics > [data-anchor="l:1"]', '.sbm-lyrics > [data-anchor="l:3"]']);
    check('...in the choir score, by its moment', rowsOf({ plan: { choir: true }, starts: [{ at: 's:Verse 1|3' }] }), ['[data-anchor="s:Verse 1|3"]']);
    // A page that starts at a section's name: the name has no anchor, the moment under it has.
    const el = (cls, an) => ({ cls, classList: { contains: c => cls === c }, getAttribute: () => an || null, previousElementSibling: null });
    const kids = [el('vl-sys', 's:V2|4'), el('sbm-inst'), el('vl-section'), el('vl-sys', 's:V3|1')]; kids.forEach((k, i) => { k.previousElementSibling = kids[i - 1] || null; });
    card.querySelector = q => (q === '[data-anchor="s:V3|1"]' ? kids[3] : null);
    check('...and over the section\'s name, when the page starts there', rowsOf({ plan: { choir: true }, starts: [{ at: '^s:V3|1' }] }).map(e => e && e.cls), ['vl-section']);
  }
  check('worked out from the print\'s own pages, drawn on a layer over the words, not among them', /_sbPgHidden\(b\.html, function\(doc, sum\)/.test(fn('_sbmPgRun')) && /layer\.className = 'sbm-pg'; card\.appendChild\(layer\);/.test(fn('_sbmPgPlace')));
  {
    const run = (v, own) => { const T = { saved: null, log: [] };
      const pp = {}; new Function('_sbPp', '_sbPrintSongs', '_sbPrintView', '_sbPrintSongViews', '_sbPrintSongsSave', 'sbOpenPrintModal', 'sbPrintTab', fn('sbmPageOpen') + '\nsbmPageOpen("a", arguments[7]);')(
        pp, () => own, () => ({ v: 'words' }), (pv, m, id) => m[id] || [pv.v], m => { T.saved = m; }, () => T.log.push('open'), x => T.log.push('pages ' + x), v);
      return [pp.goto, T.saved, T.log]; };
    check('a press on a line opens the pages at that song', [run('words', {}), /onclick="WO\.sbmPageOpen\(/.test(fn('_sbmPgPlace'))], [['a', null, ['open', 'pages true']], true]);
    check('...set out as the song is shown: a choir score\'s line opens its choir pages, the others as they were', [run('choir', { b: ['cols'] })[1], run('choir', { a: ['words', 'choir'] })[1]], [{ b: ['cols'], a: ['choir'] }, null]);
  }
  check('More has the row, where Page view was', /'Page lines \\u2014 show where each printed page ends'/.test(fn('sbmMore')) && /WO\.sbmPageLines\(\)/.test(fn('sbmMore')));

  section('8. Page view and its book are gone, and nothing they held for others');
  check('no way back into either', /sbmPageView|sbOpenFullscreen|_sbFsBuildPages|sbPaginateAll|_sbmActive\(|id="sbFsOverlay"|id="sbLayout"|function _sbNpStart|function _sbChNpStart|WO\.sbUndo\(|WO\.sbRedo\(/.test(SRC), false);
  const live = (/<div id="songbookLiveModal"[\s\S]*?<!-- ==================== LITURGY BOOK/.exec(SRC) || [''])[0];
  check('until the songbook is drawn it says that it is loading, with a way out', [/<div class="sb-wait">\s*<button type="button" class="sb-wait__x" onclick="WO\.closeSongbook\(\)"/.test(live), /<div id="sbBody"><\/div>/.test(live), /\$\('sbBody'\)/.test(fn('openSongbookByOrderId')), /#songbookLiveModal\.sbm-on \.sb-wait \{ display: none; \}/.test(SRC), /classList\.remove\('sbm-on'\)/.test(fn('closeSongbook')), /classList\.add\('sbm-on'\)/.test(fn('_sbmRender'))], [true, true, true, true, true, true]);
  check('the question box is there, with both its buttons', [/<div id="sbConfirmModal"/.test(SRC), /onclick="WO\._sbConfirmCancel\(\)"/.test(SRC), /id="sbConfirmOkBtn" onclick="WO\._sbConfirmOk\(\)"/.test(SRC), /_sbConfirmOk: _sbConfirmOk,/.test(SRC) && /_sbConfirmCancel: _sbConfirmCancel,/.test(SRC)], [true, true, true, true]);
  {
    const el = { innerHTML: '' }, timers = [];
    const S = new Function('$', 'setTimeout', 'clearTimeout', "var _sbSaveSay = '', _sbSaveSayT = 0;\n" + fn('sbSetSaveStatus') + '\nreturn { set: sbSetSaveStatus, say: function() { return _sbSaveSay; } };')(id => (id === 'sbmSaveStatus' ? el : null), f => { timers.push(f); return 1; }, () => {});
    const says = () => el.innerHTML.replace(/<[^>]*>/g, ''), out = [];
    S.set('saving'); out.push(says()); S.set('saved'); out.push(says()); timers.pop()(); out.push(says()); S.set('syncing'); out.push(says()); S.set(null); out.push(says());
    check('the top bar says Saving, Saved, and rests on Saved', out, ['Saving\u2026', 'Saved \u2713', 'Saved', '\u25CF Syncing', 'Saved']);
    check('...and says it still when the bar is drawn again', /\(_sbSaveSay \|\| 'Saved'\)/.test(fn('_sbmTopBar')));
  }
  const close = fn('closeSongbook');
  check('closing the songbook asks nothing of what is gone', /_sbAutoScrollTimer|sbToggleLiveFullscreen|sbFsClose|_sbNpEnd/.test(close), false);

  section('9. What the paper shares with the song view');
  {
    // A stand-in element that parses a run of flat blocks, as the formatter makes them.
    const fakeDoc = { createElement() { const el = { kids: [] };
      Object.defineProperty(el, 'innerHTML', { set(h) { el.kids = (h.match(/<div[^>]*>[^<]*<\/div>/g) || []).map(b => { const at = {}; return { setAttribute(k, v) { at[k] = v; }, html: () => b.replace(/^<div/, '<div' + Object.keys(at).map(k => ' ' + k + '="' + at[k] + '"').join('')) }; }); }, get() { return el.kids.map(k => k.html()).join(''); } });
      Object.defineProperty(el, 'children', { get() { return el.kids; } }); return el; } };
    const words = '<div class="wo-lyrics-section-header verse">[Verse]</div><div class="wo-lyrics-chord-line">C   G</div><div class="wo-lyrics-lyric-line">Amazing grace</div>';
    let xp = null;
    const html = new Function('document', '_sbmLyricsSource', '_sbmStepsOf', '_sbTransposeHtml', '_sbPartInto', fn('_sbBkLyricsHtml') + '\nreturn _sbBkLyricsHtml({});')(fakeDoc, () => words, () => 2, (h, k) => { xp = k; return h; }, () => {});
    check('its words are the song view\'s, in the key sung, each line with the anchor its drawings are kept by', [/data-anchor="l:0"[^>]*>\[Verse\]/.test(html), /data-anchor="l:1"[^>]*>C   G/.test(html), /data-anchor="l:2"[^>]*>Amazing grace/.test(html), xp], [true, true, true, 2]);
    check('one source of a song\'s words, for the screen and for paper', /_sbmLyricsSource\(song\)/.test(fn('_sbmLinesOf')) && /_sbmLyricsSource\(song\)/.test(fn('_sbBkLyricsHtml')) && /_sbmLyricsSource\(song\)/.test(fn('_sbmRender')));
    const sc = (a, b) => new Function(fn('_sbmCardScale') + '\nreturn _sbmCardScale(arguments[0]);')({ offsetWidth: a, getBoundingClientRect: () => ({ width: b }) });
    check('a card\'s scale is what the screen shows of it, exactly 1 when it is not scaled', [Math.abs(sc(794, 555.8) - 0.7) < 1e-9, sc(794, 795), sc(0, 10)], [true, 1, 1]);
    const P = (w0, scr, h, dpr) => { const cv = { style: {}, getContext: () => ({ setTransform() {}, clearRect() {} }) }, card = { clientWidth: w0, clientHeight: h, querySelector: () => cv };
      new Function('window', '_sbmCardSong', '_sbBaseSongId', '_sbmGlowDraw', '_sbmMarksOf', '_sbmCardScale', '_sbmDraw', fn('_sbmMarksPaint') + '\n_sbmMarksPaint(arguments[7]);')({ devicePixelRatio: dpr }, () => null, () => '', () => {}, () => [], () => scr / w0, null, card); return cv; };
    const big = P(794, 794 * 3, 6000, 2), plain = P(1000, 1000, 800, 2);
    check('the drawings\' canvas: the card\'s own size at the screen\'s sharpness, never past what a phone will hold', [plain.width, plain.height, plain.style.width, big.width * big.height <= 16e6 + 1e5], [2000, 1600, '1000px', true]);
    // Formatted words saved from an old A4 page may still hold its markers.
    const D = (cls, text) => ({ textContent: text, classList: { contains: c => cls.split(' ').indexOf(c) > -1 }, querySelectorAll: () => [] });
    const X = new Function(fn('_sbIsPadFurniture') + '\n' + fn('_sbPadLines') + '\n' + fn('sbExtractLyricsText') + '\nreturn sbExtractLyricsText(arguments[0]);');
    check('an old page\'s markers in saved words are not lines of the song', X({ children: [D('wo-lyrics-lyric-line', 'Amazing grace'), D('sb-col-break-marker', 'Column Break'), D('sb-a4-marker', ''), D('wo-lyrics-empty-line', ''), D('wo-lyrics-lyric-line', 'How sweet')] }), 'Amazing grace\n\nHow sweet');
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
