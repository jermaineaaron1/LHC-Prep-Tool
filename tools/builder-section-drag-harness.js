'use strict';
// Harness for dragging a section in the Liturgy Builder (2026-11-11). From the
// operator, on a phone screenshot of the builder: "Allow the user to drag and
// drop sections to rearrange, make sure the numbering follows order too".
//
// A heading could be dragged only by a grip, and the phone hid the grip. Now
// (CLAUDE.md gotcha 85):
//   1. The grip shows on a phone, and the number drags too, at once.
//   2. A finger holds a heading anywhere else and drags it; a finger that
//      moves first scrolls; held and let go, it opens the section's menu.
//   3. While a section is dragged the page is its headings, the section moves
//      among them, and every number follows the order shown.
//   4. The drop is one change, and the songs' running order follows it.
//
// USAGE
//   node tools/builder-section-drag-harness.js
//   node tools/builder-section-drag-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const files = args.filter(a => !a.startsWith('--'));
const INDEX = files[0] || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');

function extractFrom(text, startRe) {
  const ls = text.split('\n');
  const startIdx = ls.findIndex(l => startRe.test(l));
  if (startIdx < 0) throw new Error('not found: ' + startRe);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < ls.length; i++) {
    out.push(ls[i]);
    for (const ch of ls[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces: ' + startRe);
}
const fn = n => { try { return extractFrom(SRC, new RegExp('^  function ' + n + '\\s*\\(')); } catch (e) { return ''; } };
const css = (() => { const i = SRC.indexOf('/* The outline. */'); return i < 0 ? '' : SRC.slice(i, i + 80000); })();

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) {
  try { f(); } catch (e) { check(label, false, e.message); }
}

// A zone of rows laid out one under another (a hidden row takes no room),
// enough for _lbdDragPlace / _lbdDragNumber to measure and move them.
function mkZone(ids, heights, hidden) {
  const zone = { rows: [] };
  ids.forEach(id => {
    const r = { id, hidden: !!(hidden && hidden.includes(id)), height: (heights && heights[id]) || 60, parentNode: zone, num: { textContent: '?' } };
    r.getAttribute = k => k === 'data-sec' ? r.id : null;
    r.querySelector = () => r.num;
    r.getBoundingClientRect = () => {
      let top = 0;
      for (const x of zone.rows) { if (x === r) break; if (!x.hidden) top += x.height; }
      return { top, height: r.height, bottom: top + r.height };
    };
    Object.defineProperty(r, 'nextSibling', { get() { return zone.rows[zone.rows.indexOf(r) + 1] || null; } });
    zone.rows.push(r);
  });
  zone.querySelectorAll = sel => zone.rows.filter(r => !/:not\(\[hidden\]\)/.test(sel) || !r.hidden);
  zone.insertBefore = (el, ref) => {
    zone.rows.splice(zone.rows.indexOf(el), 1);
    if (ref == null) zone.rows.push(el); else zone.rows.splice(zone.rows.indexOf(ref), 0, el);
  };
  zone.order = () => zone.rows.map(r => r.id).join('');
  zone.nums = () => zone.rows.map(r => r.id + r.num.textContent).join(' ');
  zone.row = id => zone.rows.find(r => r.id === id);
  return zone;
}

// ------------------------------------------------------------ 1. where it goes
console.log('\n1. The section held goes where the finger is, and stays put there');
run('the place and the numbers', () => {
  const M = new Function(fn('_lbdDropSlot') + '\n' + fn('_lbdDragPlace') + '\n' + fn('_lbdDragNumber') +
    '\nreturn { slot: _lbdDropSlot, place: _lbdDragPlace, number: _lbdDragNumber };')();
  check('the slot is the count of middles above the finger',
    M.slot([90, 150, 210], 100) === 1 && M.slot([90, 150, 210], -5) === 0 && M.slot([90, 150, 210], 999) === 3 && M.slot([], 50) === 0);

  const gn = { textContent: '' };
  const z = mkZone(['A', 'B', 'C', 'D']);
  const d = { zoneEl: z, sel: '.lbw-sec', zone: 'page', el: z.row('A'), y: 0, ghost: { querySelector: () => gn } };
  M.number(d);
  check('on picking up, the numbers are written as shown', z.nums() === 'A1. B2. C3. D4.' && gn.textContent === '1.', z.nums());
  d.y = 100; M.place(d);
  check('past the next heading\'s middle, it moves under it, and the numbers follow', z.order() === 'BACD' && z.nums() === 'B1. A2. C3. D4.' && gn.textContent === '2.', z.nums());
  M.place(d); M.place(d);
  check('the finger still: it stays where it is (no flicker)', z.order() === 'BACD');
  d.y = 999; M.place(d);
  check('below the last: it is last, numbered last', z.order() === 'BCDA' && z.nums() === 'B1. C2. D3. A4.' && gn.textContent === '4.', z.nums());
  d.y = -5; M.place(d);
  check('above the first: it is first again', z.order() === 'ABCD' && z.nums() === 'A1. B2. C3. D4.');

  // Headings of different heights (a name on two lines) must not flip-flop.
  const z2 = mkZone(['A', 'B', 'C'], { A: 120, B: 60, C: 60 });
  const d2 = { zoneEl: z2, sel: '.lbw-sec', zone: 'page', el: z2.row('A'), y: 0, ghost: null };
  let flips = 0, last = z2.order();
  for (let y = 0; y <= 260; y += 4) { d2.y = y; M.place(d2); M.place(d2); if (z2.order() !== last) { flips++; last = z2.order(); } }
  check('a tall heading dragged down past two short ones moves twice, never back', flips === 2 && z2.order() === 'BCA', flips + ' ' + z2.order());

  // The outline: a find hides some lines; the held one moves among those
  // shown, and every line is numbered, hidden or not.
  const z3 = mkZone(['A', 'B', 'C', 'D'], null, ['B']);
  const d3 = { zoneEl: z3, sel: '.lbw-nav-item', zone: 'nav', el: z3.row('D'), y: 10, ghost: null };
  M.place(d3);
  check('in the outline, among the lines shown, numbered without a stop', z3.order() === 'DABC' && z3.nums() === 'D1 A2 B3 C4', z3.nums());
});

// ------------------------------------------------------------ 2. picking it up
console.log('\n2. What picks a section up');
run('pointer down', () => {
  const env = new Function('ctx', `
    var _lbdPD = null, _lbdED = null, _lbdOvD = null, _lbdOvP = null, _lbdSD = null, _LBD_HOLD_MS = 380;
    function _lbdElDown() {} function _lbdSlDown() {} function _lbdOvDown() {} function _lbdOvpDown() {}
    var document = ctx.document;
    function setTimeout(f, ms) { ctx.timers.push(ms); return 1; }
    function _lbdHoldArm() {}
    function _lbdOnPointerMove() {} function _lbdOnPointerUp() {} function _lbdOnPointerCancel() {}
    ${fn('_lbdHeadFree')}
    ${fn('_lbdOnPointerDown')}
    return { down: _lbdOnPointerDown, pd: function() { return _lbdPD; }, reset: function() { _lbdPD = null; } };`);
  // An element whose closest() answers from a table of selectors.
  const node = (map) => ({ closest: sel => (sel in map ? map[sel] : null), getAttribute: k => (k === 'data-sec' ? 'sec1' : null) });
  const sec = node({ '.lbw-nav': null });
  const head = node({ '[data-sec]': sec });
  const mkCtx = () => ({ timers: [], added: [], document: { addEventListener: (t) => ctxRef.added.push(t) } });
  let ctxRef = mkCtx();
  const E = env(ctxRef);
  const ev = (target, pointerType, button) => {
    const e = { target, pointerType, button: button || 0, clientX: 10, clientY: 20, prevented: false };
    e.preventDefault = () => { e.prevented = true; };
    return e;
  };
  const GRIP = '[data-grip], .lbw-page .lbw-h-num', HEAD = '.lbw-page .lbw-h',
    NOT = 'button, a, input, select, textarea, [data-field], [contenteditable="true"], [contenteditable="plaintext-only"]';
  const grip = node({ [GRIP]: node({ '[data-sec]': sec }) });
  let e = ev(grip, 'touch'); E.down(e);
  check('a finger on the grip (or the number) picks it up at once', E.pd() && E.pd().hold === false && e.prevented && E.pd().zone === 'page' && E.pd().id === 'sec1');
  E.reset();
  const free = node({ [HEAD]: head });
  e = ev(free, 'touch'); E.down(e);
  check('a finger elsewhere on the heading holds it first', E.pd() && E.pd().hold === true && E.pd().touch && ctxRef.timers.indexOf(380) !== -1 && !e.prevented);
  e = ev(grip, 'touch'); E.down(e);
  check('a second finger meanwhile is not a second drag', E.pd().hold === true && !e.prevented);
  E.reset();
  e = ev(free, 'mouse'); E.down(e);
  check('the mouse picks a heading up from anywhere on it, no hold', E.pd() && E.pd().hold === false);
  E.reset();
  const title = node({ [HEAD]: head, [NOT]: {} });
  E.down(ev(title, 'touch'));
  check('its name is not a handle: a tap there is typing', E.pd() === null);
  E.down(ev(title, 'mouse'));
  check('...for the mouse either', E.pd() === null);
  E.down(ev(free, 'mouse', 2));
  check('a right click is not a drag', E.pd() === null);
});

// ------------------------------------------------------------ 3. hold, scroll, drag
console.log('\n3. A finger: scroll, hold, drag');
run('pointer move', () => {
  const env = new Function('ctx', `
    var _lbdPD = null;
    function _lbdDragEnd(drop) { ctx.log.push('end:' + drop); _lbdPD = null; }
    function _lbdDragBegin() { ctx.log.push('begin'); _lbdPD.on = true; }
    function _lbdDragMove() { ctx.log.push('move'); }
    ${fn('_lbdOnPointerMove')}
    ${fn('_lbdHeadTouchMove')}
    ${fn('_lbdHeadTouchEnd')}
    var _lbdHeldUpAt = 0;
    return { move: _lbdOnPointerMove, tm: _lbdHeadTouchMove, te: _lbdHeadTouchEnd, set: function(d) { _lbdPD = d; }, pd: function() { return _lbdPD; }, held: function(t) { _lbdHeldUpAt = t; } };`);
  const ctx = { log: [] };
  const E = env(ctx);
  const ev = (x, y) => { const e = { clientX: x, clientY: y, cancelable: true, prevented: false }; e.preventDefault = () => { e.prevented = true; }; return e; };
  const pd = (o) => Object.assign({ x0: 100, y0: 100, x: 100, y: 100, on: false, hold: false, armed: false }, o);

  E.set(pd({ hold: true })); E.move(ev(100, 104));
  check('a tremble while holding is still a hold', E.pd() && ctx.log.length === 0);
  let t = ev(100, 104); E.tm(t);
  check('...and the page may still scroll then', !t.prevented);
  E.move(ev(100, 112));
  check('moving before the hold: scrolling, so no drag', ctx.log.join() === 'end:false' && E.pd() === null);

  ctx.log.length = 0; E.set(pd({ hold: true, armed: true }));
  t = ev(100, 104); E.tm(t);
  check('held: the page does not scroll under the finger', t.prevented);
  const m = ev(100, 108); E.move(m);
  check('held, then moved: the drag begins and follows', ctx.log.join() === 'begin,move' && m.prevented);

  ctx.log.length = 0; E.set(pd({})); E.move(ev(103, 103));
  check('by the grip, under 6px is not yet a drag', ctx.log.length === 0);
  E.move(ev(100, 107));
  check('by the grip, 6px is', ctx.log.join() === 'begin,move');

  E.set(null); E.held(Date.now());
  t = ev(0, 0); E.te(t);
  check('a hold or drag just let go: its touchend clicks nothing', t.prevented);
  E.held(Date.now() - 1000); t = ev(0, 0); E.te(t);
  check('...an ordinary tap clicks', !t.prevented);
});

// ------------------------------------------------------------ 4. the drop
console.log('\n4. Letting go');
run('drag end', () => {
  const env = new Function('ctx', `
    var _lbdPD = null, _lbdHeldUpAt = 0, _lbdSuppressClick = 0;
    var document = ctx.document, window = ctx.window;
    function $(id) { return ctx.host; }
    function _lbdDragRow(d) { return ctx.lifted; }
    function _lbdSetCur(a, b) { ctx.log.push('cur:' + a); }
    function _lbdOpenSecMenu(at, id) { ctx.log.push('menu:' + id); }
    function _lbdMoveSectionTo(id, t, after) { ctx.log.push('move:' + id + '>' + t + ':' + after); return ctx.moved; }
    function _lbdSecMoved(id) { ctx.banners.push(id); }
    function lbdRender() { ctx.log.push('render'); }
    function _lbdCssId(s) { return s; }
    function _lbdKeepInView() { ctx.log.push('keep'); }
    function _lbdOnPointerMove() {} function _lbdOnPointerUp() {} function _lbdOnPointerCancel() {}
    ${fn('_lbdDragEnd')}
    return { end: _lbdDragEnd, set: function(d) { _lbdPD = d; }, pd: function() { return _lbdPD; }, held: function() { return _lbdHeldUpAt; } };`);
  const cls = () => ({ list: [], add(c) { this.list.push(c); }, remove(c) { this.list = this.list.filter(x => x !== c); }, contains(c) { return this.list.includes(c); } });
  const mk = (moved) => {
    const flash = { classList: cls(), offsetWidth: 1 };
    const ctx = {
      log: [], banners: [], moved, scrolled: [], lifted: { classList: cls() },
      document: { removeEventListener() {}, documentElement: { classList: cls() } },
      window: { scrollBy(x, y) { ctx.scrolled.push(y); } },
      host: { querySelector: () => ({ getBoundingClientRect: () => ({ top: 500 }), parentNode: flash }) },
      flash
    };
    return ctx;
  };
  const row = (id) => ({ id, getAttribute: () => id, classList: cls(), querySelector: () => ({ getBoundingClientRect: () => ({ top: 320 }) }) });
  const drag = (ctx, at, extra) => {
    const rows = ['a', 'b', 'c'].map(row);
    const z = { querySelectorAll: () => rows };
    return Object.assign({ id: rows[at].id, zone: 'page', on: true, touch: true, zoneEl: z, sel: '.lbw-sec', el: rows[at], timer: 0 }, extra || {});
  };

  let ctx = mk(true), E = env(ctx);
  E.set(drag(ctx, 1)); E.end(true);
  check('let go in the middle: it goes before the section under it', ctx.log[0] === 'move:b>c:false' && E.pd() === null, ctx.log.join());
  check('...the page unfolds round it, the heading kept where it was let go', ctx.scrolled[0] === 180 && ctx.flash.classList.contains('is-flash'), JSON.stringify(ctx.scrolled));
  check('...and its touchend clicks nothing', Date.now() - E.held() < 1000);
  check('...and the banner asks whether to put it back (2026-12-16)', JSON.stringify(ctx.banners) === '["b"]', JSON.stringify(ctx.banners));
  ctx = mk(true); E = env(ctx);
  E.set(drag(ctx, 2)); E.end(true);
  check('let go last: it goes after the one before it', ctx.log[0] === 'move:c>b:true', ctx.log.join());
  ctx = mk(false); E = env(ctx);
  E.set(drag(ctx, 1)); E.end(true);
  check('let go where it started: nothing recorded, the page drawn as it was', ctx.log.join().indexOf('render') !== -1 && !ctx.flash.classList.contains('is-flash'), ctx.log.join());
  check('...and no banner', ctx.banners.length === 0);
  ctx = mk(true); E = env(ctx);
  E.set(drag(ctx, 1)); E.end(false);
  check('Escape or a cancelled touch: no move, the page as it was', !ctx.log.some(x => /^move/.test(x)) && ctx.log.indexOf('render') !== -1, ctx.log.join());

  ctx = mk(true); E = env(ctx);
  E.set({ id: 'b', zone: 'page', on: false, hold: true, armed: true, touch: true, x: 40, y: 50 }); E.end(true);
  check('held and let go without moving: the section\'s menu, as a long press', ctx.log.join() === 'cur:b,menu:b' && !ctx.lifted.classList.contains('is-lifted'), ctx.log.join());
  ctx = mk(true); E = env(ctx);
  E.set({ id: 'b', zone: 'page', on: false, hold: true, armed: true, touch: true }); E.end(false);
  check('...but not when the touch was cancelled', ctx.log.length === 0);
  ctx = mk(true); E = env(ctx);
  E.set({ id: 'b', zone: 'page', on: false, hold: true, armed: false, touch: true }); E.end(true);
  check('a tap (never held): nothing, so its click comes', ctx.log.length === 0 && E.held() === 0);
});

// ------------------------------------------------------------ 5. the order
console.log('\n5. The drop is one change, and the songs follow it');
run('move to', () => {
  const env = new Function('ctx', `
    var currentOrderData = ctx.order, songOrderSections = ctx.songs;
    function _lbdChange(f) { ctx.changes++; return f() !== false; }
    function _woSectionList() { return currentOrderData.sectionLayout.map(function(s) { return { id: s.id, title: s.title }; }); }
    function _woSongSectionIds(s) { return s.serviceSections || []; }
    function _lbdReveal() {}
    function _lbdCssId(s) { return s; }
    ${fn('_lbdSecIndex')}
    ${fn('_lbdSortSongsByService')}
    ${fn('_lbdMoveSectionTo')}
    ${fn('lbdMoveSection')}
    return { to: _lbdMoveSectionTo, by: lbdMoveSection };`);
  const ctx = {
    changes: 0,
    order: { sectionLayout: [{ id: 'inv', title: 'Invocation' }, { id: 'conf', title: 'Confession' }, { id: 'pw', title: 'Praise & Worship' }, { id: 'resp', title: 'Song of Response' }] },
    songs: [{ id: 's1', serviceSections: ['pw'] }, { id: 's2', serviceSections: ['pw'] }, { id: 's3', serviceSections: ['resp'] }]
  };
  const E = env(ctx);
  const order = () => ctx.order.sectionLayout.map(s => s.id).join(',');
  const songs = () => ctx.songs.map(s => s.id).join(',');
  check('a drop puts the section there', E.to('resp', 'pw', false) === true && order() === 'inv,conf,resp,pw', order());
  check('...and the songs run in the new order', songs() === 's3,s1,s2', songs());
  const n = ctx.changes;
  check('a drop where it already was records nothing', E.to('resp', 'pw', false) === false && order() === 'inv,conf,resp,pw');
  E.by('resp', 1);
  check('Move down (the menu and the buttons) keeps the songs in order too', order() === 'inv,conf,pw,resp' && songs() === 's1,s2,s3', order() + ' / ' + songs());
  check('a section moved onto itself is not a change', E.to('inv', 'inv', false) === false);
  void n;
});

// ------------------------------------------------------------ 6. wiring and look
console.log('\n6. Wired in, and shown');
const render = fn('lbdRender');
check('a redraw waits while a section is dragged (the drop redraws)',
  /if \(\(_lbdPD && _lbdPD\.on\) \|\| \(_lbdED && _lbdED\.on\) \|\| \(_lbdOvP && _lbdOvP\.on\) \|\| _lbdOvD \|\| \(_lbdSD && _lbdSD\.on\)\) return;/.test(render));
check('every heading is bound for a finger after each draw', /_lbdApplyShell\(\);\r?\n\s*_lbdBindHeads\(host\);/.test(render) &&
  /addEventListener\('touchmove', _lbdHeadTouchMove, \{ passive: false \}\)/.test(fn('_lbdBindHeads')) &&
  /addEventListener\('touchend', _lbdHeadTouchEnd, \{ passive: false \}\)/.test(fn('_lbdBindHeads')));
check('the outline is not redrawn under a drag', /if \(!el \|\| \(_lbdPD && _lbdPD\.on\)\) return;/.test(fn('_lbdRenderNavPane')));
check('a held heading does not open the browser\'s menu as well', /if \(_lbdPD && \(_lbdPD\.hold \|\| _lbdPD\.on\)\) \{ e\.preventDefault\(\); return; \}/.test(fn('_lbdOnContextMenu')));
check('Escape puts a dragged section back', /if \(e\.key === 'Escape' && _lbdPD && _lbdPD\.on\) \{ e\.preventDefault\(\); _lbdDragEnd\(false\); return; \}/.test(fn('_lbdOnDocKey')));
check('pointercancel is not a drop', /function _lbdOnPointerCancel\(\) \{ _lbdDragEnd\(false\); \}/.test(SRC) && /addEventListener\('pointercancel', _lbdOnPointerCancel\)/.test(fn('_lbdOnPointerDown')));
check('the page folds to its headings when the drag begins, keeping the held one where it was',
  /zone\.classList\.add\('is-sorting'\);\r?\n\s*if \(h\) window\.scrollBy\(0, h\.getBoundingClientRect\(\)\.top - top0\);/.test(fn('_lbdDragBegin')));
check('a section\'s number is its place in the order', /'<span class="lbw-h-num">' \+ \(idx \+ 1\) \+ '\.<\/span>'/.test(fn('_lbdSectionHtml')));

// The WHOLE selector list of the phone's hiding rule: from the last '}'
// before it, so a grip put back in front of the arrows is seen.
const phoneHide = (css.match(/\}([^{}]*\.lbw--sm \.lbw-tb\[data-act="sec-up"\][^{]*)\{ display: none; \}/) || ['', ''])[1];
check('a phone shows the heading\'s grip (it was hidden with the arrows)', phoneHide && !/\.lbw-grip/.test(phoneHide) &&
  /\.lbw--sm \.lbw-h \.lbw-grip \{ width: 26px; height: 44px;/.test(css), phoneHide);
check('the number drags at once on a finger', /\.lbw-page \.lbw-h-num \{ touch-action: none; cursor: grab; \}/.test(css));
check('the heading is picked up, not selected; its name still is', /\.lbw-page \.lbw-h \{ -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; \}/.test(css) &&
  /\.lbw-page \.lbw-h-title \{ -webkit-user-select: text; user-select: text; \}/.test(css));
check('while sorting, the sections are their headings', /\.lbw-page\.is-sorting \.lbw-sec > \.lbw-margin, \.lbw-page\.is-sorting \.lbw-sec-body[^{]*\{ display: none; \}/.test(css));
check('the one held shows where it will land', /\.lbw-page\.is-sorting \.lbw-sec\.is-dragging > \.lbw-h \{[^}]*dashed/.test(css));


// ---------------------------------------------------------------------------
// Parts dragged within their section (2026-11-27, gotcha 121). From the
// operator, on a screenshot of GATHERING's parts: "allow the user to drag and
// drop the subsection within a section". Songs move among the section's
// songs, the other parts among themselves; a reading in a template slot keeps
// its place.
console.log('\nparts dragged within their section');
// A section's parts are one order now (gotcha 154): what every kit below
// needs to read and write it.
const ORDER_FNS = ['_woRunWithMedleys', '_woWriteSeq', '_woPartTok', '_woMixOrder', '_woMixRuns', '_woMixPlain', '_woSecMix', '_woSecKeep', '_woSecPut',
  '_lbdSecOrder', '_lbdSeqOf', '_lbdRefKey', '_lbdSecApplyRefs'].map(fn).join('\n');
const ORDER_STUBS =
  'function _woEnsureLayout() { return currentOrderData.sectionLayout; }\n' +
  'function _woSectionItems(sec) { return currentOrderData.allItems.filter(function(x) { return x.sectionId === sec; }); }\n' +
  'function _lbdSlotLabels() { return []; }\n' +
  'function _roleForSlotLabel() { return ""; }\n';
try {
  // Any part among any other in its section: the order let go is the order
  // kept, one Undo step; a medley moves as one (gotcha 154).
  const mkI = (id, sec, so) => ({ id, itemType: 'liturgy', sourceId: id, sectionId: sec, sortOrder: so });
  const all = [mkI('x', 'T', 1), mkI('a', 'S', 2), mkI('b', 'S', 4)];
  const songs = [{ id: 'm1' }, { id: 'm2' }, { id: 'p' }, { id: 'q' }, { id: 'other' }];
  const secOf = { m1: 'S', m2: 'S', p: 'S', q: 'S', other: 'T' };
  const lay = [{ id: 'S' }, { id: 'T' }];
  let changes = 0;
  const M = new Function('songOrderSections', 'secOf', 'medleys', 'onChange', 'currentOrderData',
    'function _woSectionList() { return currentOrderData.sectionLayout; }\n' +
    'function _woSongSectionIds(s) { return [secOf[s.id]]; }\n' +
    'function _woMedleys() { return medleys; }\n' +
    'function _woMedleyOf(id) { var m = medleys.filter(function(x) { return x.songs.indexOf(id) !== -1; })[0]; return m ? { medley: m, at: m.songs.indexOf(id), n: m.songs.length } : null; }\n' +
    'function _lbdChange(f) { onChange(); return f() !== false; }\n' + ORDER_STUBS + ORDER_FNS + '\n' + fn('_lbdElMoveMixed') +
    '\nreturn { move: _lbdElMoveMixed, seq: _lbdSeqOf };')(
    songs, secOf, [{ id: 'md', songs: ['m1', 'm2'] }], () => changes++, { sectionLayout: lay, allItems: all });
  const keys = sec => M.seq(sec).map(r => r.song ? 'song:' + r.song.id : 'item:' + r.it.id);
  const k0 = keys('S');
  check('a section drawn as it always was: its songs, then its other parts', k0.join() === 'song:m1,song:m2,song:p,song:q,item:a,item:b', k0.join());
  const moved = M.move('S', k0, ['item:a', 'song:m1', 'song:m2', 'song:q', 'song:p', 'item:b'], 'song:q');
  check('a song moved below a liturgy part and above another song: kept so, one Undo step',
    moved === true && changes === 1 && keys('S').join() === 'item:a,song:m1,song:m2,song:q,song:p,item:b' &&
    songs.map(x => x.id).join() === 'm1,m2,q,p,other' && lay[0].parts && lay[0].parts.join() === 'l:a,s:m1,s:m2,s:q,s:p,l:b',
    keys('S').join() + ' / ' + JSON.stringify(lay[0]));
  const k1 = keys('S');
  M.move('S', k1, ['item:a', 'song:m1', 'song:q', 'song:p', 'item:b', 'song:m2'], 'song:m2');
  check('...a song of a medley let go apart from it takes its medley with it', keys('S').join() === 'item:a,song:q,song:p,item:b,song:m1,song:m2', keys('S').join());
  check('...the other section\'s parts where they were', all[0].id === 'x' && secOf.other === 'T' && !('parts' in lay[1]));
  const c0 = changes;
  check('...and let go where it started, no step', M.move('S', keys('S'), keys('S'), 'song:q') === false && changes === c0);

  const songHtml = fn('_lbdSongHtml'), itemHtml = fn('_lbdItemHtml');
  check('every song in a section, and every other part, carries a grip',
    /data-song="' \+ _lbdEsc\(s\.id\) \+ '" data-drag="song">' \+ _lbdElGrip\(\)/.test(songHtml) &&
    /var dragA = slotLabel \? '' : ' data-drag="item"', grip = slotLabel \? '' : _lbdElGrip\(\);/.test(itemHtml) &&
    (itemHtml.match(/'"' \+ dragA \+ '>' \+ grip/g) || []).length === 3, itemHtml.slice(0, 200));
  check('...but a reading a template slot holds: it keeps its slot\'s place', /slotLabel \? '' : _lbdElGrip\(\)/.test(itemHtml));
  check('the grip starts a part\'s drag, never its section\'s',
    /var eg = t\.closest\('\.lbw-page \[data-grip="el"\]'\);\s*if \(eg\) \{ _lbdElDown\(e, eg\); return; \}\s*var grip = t\.closest\('\[data-grip\], \.lbw-page \.lbw-h-num'\);/.test(fn('_lbdOnPointerDown')));
  check('a part moves among every part of its section, in whichever section the finger is over',
    /querySelectorAll\('\.lbw-el\[data-drag\]'\)/.test(fn('_lbdElGroup')) &&
    /var sec = secs\[_lbdElSecIndex\(/.test(fn('_lbdElDragMove')) &&
    /var rows = body \? _lbdElGroup\(body\) : \[\], others = rows\.filter/.test(fn('_lbdElDragMove')));
  check('...a heading, a folded section or one with no parts is lit, and opens no room (the page does not shift under the finger)',
    /var onHead = !others\.length \|\| !!\(hb && d\.y >= hb\.top && d\.y <= hb\.bottom\);/.test(fn('_lbdElDragMove')) &&
    /if \(onHead\) \{ d\.dropSec = sec\.getAttribute\('data-sec'\); return; \}/.test(fn('_lbdElDragMove')));
  check('the drop: within its section, the order let go; into another, the songs\' or the parts\' own move across, to where it was let go',
    /moved = _lbdElMoveMixed\(d\.sec, d\.refs0, order, d\.key\);/.test(fn('_lbdElEnd')) &&
    /var there = d\.dropSec \? null : refs1;/.test(fn('_lbdElEnd')) &&
    /var res = d\.kind === 'song' \? _lbdElSongAcross\(d\.id, d\.sec, toSec, there\) : _lbdElItemAcross\(d\.id, toSec, there\);/.test(fn('_lbdElEnd')));
  check('nothing redraws under a part being dragged; Escape lets it go; its click is not a click; a double-tap on the grip opens nothing',
    /if \(\(_lbdPD && _lbdPD\.on\) \|\| \(_lbdED && _lbdED\.on\) \|\| \(_lbdOvP && _lbdOvP\.on\) \|\| _lbdOvD \|\| \(_lbdSD && _lbdSD\.on\)\) return;/.test(fn('lbdRender')) &&
    /if \(e\.key === 'Escape' && _lbdED && _lbdED\.on\) \{ e\.preventDefault\(\); _lbdElEnd\(false\); return; \}/.test(fn('_lbdOnDocKey')) &&
    /t\.closest\('\.lbw-nav, \.lbw-h, \.lbw-sec-body'\)/.test(fn('_lbdOnClick')) &&
    /\.lbw-note, \.lbw-margin, \.lbw-grip'\)\) \{ _lbdTap = null; return false; \}/.test(fn('_lbdDoubleTap')));
  check('a song or a part alone in its section lifts too: it can go to another', !/d\.ids0\.length < 2/.test(fn('_lbdElMove')));
  const css = SRC;
  check('a finger on the grip drags (the grip is a .lbw-grip: touch-action none); on a phone it is pinned beside the part, 26 x 40',
    /class="lbw-grip lbw-grip--el" data-grip="el"/.test(fn('_lbdElGrip')) &&
    /\.lbw--sm \.lbw-grip--el \{ position: absolute; left: 0; top: 4px; width: 26px; height: 40px;/.test(css) &&
    /\.lbw--sm \.lbw-el\[data-drag\] \{ padding-left: 30px; \}/.test(css));
  check('while a part is held, the open ones are a line each, in every section', /\.lbw-page\.is-el-sorting \.lbw-slides \{ display: none; \}/.test(css) &&
    /if \(d\.page\) d\.page\.classList\.add\('is-el-sorting'\);/.test(fn('_lbdElBegin')));
} catch (e) { check('parts dragged within their section can be run', false, e.message); }

// ---------------------------------------------------------------------------
// ...and into another section (2026-11-27). From the operator, circling a
// song alone in Invocation and a prayer alone in Prayer of the Day: "allow
// to drag and drop song items and prayers as well".
console.log('\nparts dragged into another section');
try {
  const I = new Function(fn('_lbdElSecIndex') + '\nreturn _lbdElSecIndex;')();
  const spans = [{ top: 0, bottom: 100 }, { top: 120, bottom: 300 }, { top: 310, bottom: 400 }];
  check('the section the finger is over: the one holding it, else the nearer across a gap, the first above, the last below',
    I(spans, 50) === 0 && I(spans, 200) === 1 && I(spans, 108) === 0 && I(spans, 115) === 1 && I(spans, -40) === 0 && I(spans, 900) === 2 && I([], 5) === -1);

  // A song across, with the Songbook's rules: a medley together, a clash refused.
  const secOf = { a: 'S1', b: 'S1', m1: 'S2', m2: 'S2', x: 'S3', dup: 'S3' };
  const libOf = { a: 'L-a', b: 'L-b', m1: 'L-m1', m2: 'L-m2', x: 'L-x', dup: 'L-a' };
  const mk = () => ['a', 'b', 'm1', 'm2', 'x', 'dup'].map(id => ({ id, songId: libOf[id], title: id }));
  const toasts = [];
  let changes = 0;
  const songKit = (songs, medleys) => new Function('songOrderSections', 'secOf', 'medleys', 'log',
    'var _woSongsTakenOutOfSections = {};\n' +
    'var currentOrderData = { sectionLayout: [{ id: "S1" }, { id: "S2" }, { id: "S3" }], allItems: [] };\n' + ORDER_STUBS + ORDER_FNS + '\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout; }\n' +
    'function _woSongSectionIds(s) { return secOf[s.id] ? [secOf[s.id]] : []; }\n' +
    'function _lbdUnplaceSong(s, sec) { delete secOf[s.id]; }\n' +
    'function _lbdPlaceSong(s, sec) { secOf[s.id] = sec; }\n' +
    'function _lbdSortSongsByService() { var o = { S1: 0, S2: 1, S3: 2 }; var k = songOrderSections.map(function(s, i) { return { s: s, a: o[secOf[s.id]], i: i }; }); k.sort(function(p, q) { return p.a - q.a || p.i - q.i; }); songOrderSections.length = 0; k.forEach(function(e) { songOrderSections.push(e.s); }); }\n' +
    'function _lbdSong(id) { return songOrderSections.filter(function(s) { return s.id === id; })[0] || null; }\n' +
    'function _woMedleys() { return medleys; }\n' +
    'function _woMedleyOf(id) { var m = medleys.filter(function(x) { return x.songs.indexOf(id) !== -1; })[0]; return m ? { medley: m, at: m.songs.indexOf(id), n: m.songs.length } : null; }\n' +
    'function _woSongCopyIn(lib, sec) { return songOrderSections.filter(function(s) { return s.songId === lib && secOf[s.id] === sec; })[0] || null; }\n' +
    'function _lbdSecTitle(id) { return id; }\n' +
    'function showToast(m) { log.toasts.push(m); }\n' +
    'function _lbdUndoBanner(m) { log.toasts.push("BANNER " + m); }\n' +
    'function lbdUndo() {}\n' +
    'function _lbdChange(f) { log.changes++; return f() !== false; }\n' +
    ['_woUnits', '_woFlatUnits', '_woDropInSeq', '_woWriteSeq', '_lbdElSongAcross'].map(fn).join('\n') + '\nreturn _lbdElSongAcross;');
  const log = { toasts, get changes() { return changes; }, set changes(v) { changes = v; } };
  let songs = mk();
  let A = songKit()(songs, secOf, [{ id: 'md', songs: ['m1', 'm2'] }], log);
  let r = A('b', 'S1', 'S2', ['song:b', 'song:m1', 'song:m2']);
  check('a song dropped into another section lands where it was let go -- above m1 here -- in one Undo step',
    !!r && changes === 1 && secOf.b === 'S2' && songs.map(x => x.id).join() === 'a,b,m1,m2,x,dup', songs.map(x => x.id + ':' + secOf[x.id]).join());
  r = A('m2', 'S2', 'S1', null);
  check('...and the banner asks whether to put it back (2026-12-16)', /^BANNER “b” moved to S2\. Undo if it went to the wrong place\.$/.test(toasts[0]), JSON.stringify(toasts));
  check('...a song of a medley takes its medley with it, last in the section it goes to',
    !!r && secOf.m1 === 'S1' && secOf.m2 === 'S1' && songs.map(x => x.id).join() === 'a,m1,m2,b,x,dup', songs.map(x => x.id + ':' + secOf[x.id]).join());
  const c0 = changes;
  r = A('a', 'S1', 'S3', null);
  check('...and a section already singing that song refuses it, changing nothing', r === null && changes === c0 && secOf.a === 'S1' && /already sung in S3/.test(toasts[toasts.length - 1]), toasts.slice(-1)[0]);

  // Any other part across, with lbdMoveItemToSection's rules.
  const items = [
    { id: 'o__liturgy_inv_S1', itemType: 'liturgy', sourceId: 'inv', sectionId: 'S1', title: 'Invocation' },
    { id: 'o__liturgy_pod_S2', itemType: 'liturgy', sourceId: 'pod', sectionId: 'S2', title: 'Prayer of the Day' },
    { id: 'o__liturgy_conf_S1', itemType: 'liturgy', sourceId: 'conf', sectionId: 'S1', title: 'Confession' },
    { id: 'o__liturgy_pod_S3', itemType: 'liturgy', sourceId: 'pod', sectionId: 'S3', title: 'Prayer of the Day' },
    { id: 't1', itemType: 'content', sectionId: 'S2', title: '' }
  ];
  const ilog = { toasts: [], noted: [], cleared: [], changes: 0 };
  const B = new Function('currentOrderData', 'log',
    'var _lbdCurEl = "", _lbdOpen = {}, songOrderSections = [];\n' +
    'function _woSectionList() { return currentOrderData.sectionLayout; }\n' +
    'function _woSongSectionIds() { return []; }\n' +
    'function _woMedleys() { return []; }\n' +
    'function _woMedleyOf() { return null; }\n' +
    ORDER_STUBS.replace(/function _woSectionItems[^\n]*\n/, '') + ORDER_FNS + '\n' +
    'function _lbdItem(id) { var a = currentOrderData.allItems; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }\n' +
    'function _woSectionItems(sec) { return currentOrderData.allItems.filter(function(x) { return x.sectionId === sec; }); }\n' +
    'function _lbdReadingTaken() { return false; }\n' +
    'function _lbdSecTitle(id) { return id; }\n' +
    'function _lbdPfx() { return "o__"; }\n' +
    'function _lbdNoteCleared(sec, src) { log.noted.push(sec + ":" + src); }\n' +
    'function _lbdClearClearedFor(sec) { log.cleared.push(sec); }\n' +
    'function showToast(m) { log.toasts.push(m); }\n' +
    'function _lbdUndoBanner(m) { log.toasts.push("BANNER " + m); }\n' +
    'function lbdUndo() {}\n' +
    'function _lbdChange(f) { log.changes++; return f() !== false; }\n' +
    fn('_lbdElItemAcross') + '\nreturn _lbdElItemAcross;')({ allItems: items, sectionLayout: [{ id: 'S1' }, { id: 'S2' }, { id: 'S3' }] }, ilog);
  const res = B('o__liturgy_pod_S2', 'S1', ['item:o__liturgy_inv_S1', 'item:o__liturgy_pod_S2', 'item:o__liturgy_conf_S1']);
  check('a prayer dropped into another section goes before the part it was let go above, its id naming its new section',
    res && res.id === 'o__liturgy_pod_S1' && items.filter(x => x.sectionId === 'S1').map(x => x.id).join() === 'o__liturgy_inv_S1,o__liturgy_pod_S1,o__liturgy_conf_S1' &&
    items.filter(x => x.sectionId !== 'S1').map(x => x.id).join() === 'o__liturgy_pod_S3,t1' && ilog.changes === 1,
    items.map(x => x.id).join());
  check('...the Undo banner says it moved', /^BANNER “Prayer of the Day” moved to S1\. Undo if it went to the wrong place\.$/.test(ilog.toasts[0]), JSON.stringify(ilog.toasts));
  check('...the section it left noted as emptied of it, the one it joined let go, one Undo step',
    ilog.noted.join() === 'S2:pod' && ilog.cleared.join() === 'S1');
  const tx = B('t1', 'S3', null);
  check('...a part let go on a heading goes last of the section', tx && items[items.length - 1].id === 't1' && items[items.length - 1].sectionId === 'S3', items.map(x => x.id + ':' + x.sectionId).join());
  const ch = ilog.changes;
  check('...and a section that already has that liturgy refuses it, changing nothing',
    B('o__liturgy_pod_S1', 'S3', null) === null && ilog.changes === ch && /S3 already has/.test(ilog.toasts[ilog.toasts.length - 1]));
} catch (e) { check('parts dragged into another section can be run', false, e.message); }

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);
