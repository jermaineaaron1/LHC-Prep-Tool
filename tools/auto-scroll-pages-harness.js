'use strict';
// Regression harness: Auto scroll, page by page (2026-12-28, gotcha 231).
//
// WHY THIS EXISTS
// The operator: "stay on the same page for 10-30 seconds and then scroll, then
// wait there for 10-30 seconds before scrolling to the next part of the page,
// repeat till the end of the song. Or for some parts of the sheet where
// there's a longer hold, then the user can adjust the timing accordingly.
// Also, save this timing". Asked, they chose everyone who opens the song in
// that songbook, the latest saved being the one used.
//
// Nobody can look up from an instrument to see whether a line was passed
// over, and a phone's page is half a tablet's. So this checks, by running the
// shipped code against a page that is numbers:
//   1. the stops: every line of every song is seen whole on one of them;
//   2. the times: what a page's lines add up to, on this screen and another;
//   3. it running: as long as it says, by hand, paused, the end;
//   4. timed by playing;
//   5. what is kept: read with care, laid over what others saved, tried again;
//   6. the song opened again, and another device's timing;
//   7. the bar, the window of timings, a pedal, and the wiring.
//
// USAGE
//   node tools/auto-scroll-pages-harness.js [path/to/file.html] [--expect-broken]
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
const T = f => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };
function fn(name) {
  const i = LINES.findIndex(l => l.startsWith('  function ' + name + '('));
  if (i < 0) return 'function ' + name + '() { throw new Error("' + name + ' is missing"); }';
  if (/\}\s*$/.test(LINES[i])) return LINES[i];
  let j = i; while (LINES[j] !== '  }') j++;
  return LINES.slice(i, j + 1).join('\n');
}
const BLOCK = (() => { const i = SRC.indexOf('  // ---- it scrolls by itself (2026-12-24) ----'), j = SRC.indexOf('  function _ascBtn() {', i); return i < 0 || j < 0 ? 'throw new Error("auto scroll is missing");' : SRC.slice(i, j); })();

if (EXPECT_BROKEN) {
  section('negative control: it only ever moves smoothly');
  check('ABSENT: page by page', /function _ascPage\(A, now, dt\)/.test(SRC), false);
  check('ABSENT: a timing kept with the song', /bookScroll/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const settle = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

// A song view that is numbers. o.songs: [{ id, lines: [{ t, h, head, moment }] }];
// o.h how tall the screen, o.k how large the words.
function env(o) {
  o = o || {};
  const e = { Math, JSON, String, Number, Object, Array, parseInt, isNaN, Promise, Date, now: 1000, toasts: [], painted: 0, on: {}, winOn: {}, timers: {}, nt: 0, sent: 0, warned: 0, store: o.store || {}, down: false, sheet: false,
    db: o.db || {}, writes: [], book: o.book || 'order_1', me: o.me || null, k: o.k || 1, H: o.h || 800, twoCols: false };
  e.songs = o.songs || [{ id: 'a', title: 'First', lines: lines(40) }];
  e.localStorage = { getItem: k => (k in e.store ? e.store[k] : null), setItem: (k, v) => { e.store[k] = String(v); } };
  e.performance = { now: () => e.now };
  e.navigator = {};
  e.setTimeout = (f, ms) => { e.timers[++e.nt] = { f, at: e.now + (ms || 0) }; return e.nt; };
  e.clearTimeout = i => { delete e.timers[i]; };
  e.window = { addEventListener: (k, f) => { e.winOn[k] = f; }, removeEventListener: k => { delete e.winOn[k]; }, matchMedia: () => ({ matches: !!o.still }), _supabase: { from: () => ({ select: cols => ({ eq: (c, id) => ({ maybeSingle: async () => e.down ? { error: { message: 'down' } } : { data: { bs: e.lost ? {} : JSON.parse(JSON.stringify((e.db[id] || {}).bookScroll || {})) } } }) }) }) } };
  e.console = { warn: () => { e.warned++; } };
  e.getComputedStyle = () => ({ position: 'sticky' });
  let y = 0;
  const top0 = 300;   // the controls over the words
  const full = () => top0 + e.songs.reduce((n, s) => n + s.lines.reduce((m, l) => m + l.h * e.k, 0), 0) + 400;
  e.ROOT = { id: 'sbmRoot', isConnected: true, get clientHeight() { return e.H; }, clientWidth: 400, get scrollHeight() { return full(); }, get scrollTop() { return y; }, set scrollTop(v) { y = Math.max(0, Math.min(full() - e.H, v)); },
    addEventListener: (k, f) => { e.on[k] = f; }, removeEventListener: k => { delete e.on[k]; }, getBoundingClientRect: () => ({ top: 0 }),
    querySelectorAll: s => /data-anchor/.test(s) ? [] : [{ getBoundingClientRect: () => ({ bottom: full() - 400 - y, height: 500 }) }], querySelector: s => /sbv-tiles/.test(s) ? { offsetHeight: 76 } : null };
  e.rowsNow = () => {
    let at = top0 - y; const out = [];
    e.songs.forEach((s, si) => {
      const heads = []; let q = at; s.lines.forEach(l => { if (l.head) heads.push({ top: q, t: l.head }); q += l.h * e.k; });
      const card = s.card = s.card || { songOf: s, querySelector: () => null };
      card.querySelectorAll = () => heads.map(h => ({ textContent: '[' + h.t + ']', querySelector: () => null, getBoundingClientRect: () => ({ top: h.top }) }));
      s.lines.forEach(l => { const a = at, b = at + l.h * e.k; at = b;
        out.push({ top: a, bottom: b, el: { textContent: l.t, className: l.moment ? 'vl-sys' : l.cls || 'wo-lyrics-lyric-line', parentNode: { className: l.moment || l.takes ? 'vl-score' : 'sbm-lyrics' }, closest: () => card, getAttribute: () => l.moment || null, querySelectorAll: () => [], querySelector: () => null, getBoundingClientRect: () => ({ top: a + (l.over || 0) }) } }); });
    });
    return out;
  };
  e.document = { visibilityState: 'visible', activeElement: null, addEventListener: (k, f) => { e.winOn['doc ' + k] = f; }, getElementById: id => id === 'sbmRoot' ? e.ROOT : id === 'sbmSheet' ? (e.sheet ? {} : null) : id === 'sbmWordsCard' ? { getBoundingClientRect: () => ({ top: top0 - y }) } : null, querySelector: () => null, querySelectorAll: () => [] };
  vm.createContext(e);
  vm.runInContext(`var _sbmSid = songs[0].id, _ccS = null, _raf = null, _n = 0, _ccNow = null, _sbmDraw = false, _sbvFs = { on: ${!!o.fs} };
    var LIB = songs.map(function(s) { return { id: s.id, display_style: db[s.id] ? JSON.parse(JSON.stringify(db[s.id])) : { cover: 'kept' } }; });
    function _sbmBookOpen() { return true; } function _sbmGuideGo() {} function showToast(m) { toasts.push(m); }
    function _sbmSong() { return songs[0]; } function _sbBaseSongId(s) { return s.id; } function _sbmCardSong(c) { return c.songOf; } function _ccBookId() { return book; }
    function _ccLib(id) { return LIB.filter(function(x) { return x.id === id; })[0]; } function _sbmMe() { return me ? { name: me } : null; }
    function _sbvFsRows() { return rowsNow(); } function _sbvFsCols2() { return twoCols; } function escapeHtml(t) { return String(t).replace(/</g, '&lt;'); }
    // the app's own write: what is stored is read first, the whole of it goes back
    async function _sbRecDsWrite(id, change) { if (down) throw new Error('down'); var ds = JSON.parse(JSON.stringify(db[id] || { cover: 'kept' })); change(ds); db[id] = ds; writes.push(id); }
    function requestAnimationFrame(f) { _raf = f; return ++_n; } function cancelAnimationFrame() { _raf = null; }
    ${fn('_woAskHash')}\n${fn('_sbvFsTurn')}\n` + BLOCK + `\nfunction _ascPaint() { painted++; }`, e);
  e.R = code => T(() => vm.runInContext(code, e));
  e.due = () => { Object.keys(e.timers).forEach(i => { if (e.timers[i] && e.timers[i].at <= e.now) { const f = e.timers[i].f; delete e.timers[i]; f(); } }); };
  e.run = (secs, fps, each) => { const n = Math.round(secs * (fps || 30)); for (let i = 0; i < n; i++) { e.now += 1000 / (fps || 30); e.due(); e.R('if (_raf) { var f = _raf; _raf = null; f(performance.now()); }'); if (each) each(e); } };
  // begun, page by page, every page so long
  e.go = secs => { e.store.lhc_sbm_scroll_way = JSON.stringify({ way: 'page', sec: secs || 10 }); e.R('_ascMem = {}'); e.R(`sbmScroll('song')`); return e; };
  return e;
}
function lines(n, h) { return Array.from({ length: n }, (_, i) => ({ t: 'line number ' + i, h: h || 50, head: i % 8 === 0 ? 'Verse ' + (i / 8 + 1) : '' })); }

(async () => {
  section('1. the stops: every line is seen whole');
  {
    const e = env(), stops = (rows, y0, h, half, most) => e.R(`_ascStops(${JSON.stringify(rows)}, ${y0}, ${h}, ${half}, ${most})`);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, bad = [], still = [];
    for (let c = 0; c < 600; c++) {
      const rows = []; let y = 40 + rnd() * 400; const n = 3 + Math.floor(rnd() * 60);
      for (let i = 0; i < n; i++) { const h = 18 + rnd() * 120; rows.push({ top: y, bottom: y + h }); y += h + (rnd() < 0.2 ? rnd() * 40 : 0); }
      const h = 300 + rnd() * 900, half = c % 2 === 1, most = Math.max(0, y + 60 - h), s = stops(rows, rows[0].top - 10, h, half, most);
      if (!Array.isArray(s)) { bad.push(s); break; }
      { const w = Math.max(...rows.map(r => Math.min(...s.map(p => Math.max(p - r.top, r.bottom - p - h))))); if (w > 2) bad.push([c, Math.round(w * 10) / 10]); }
      if (s.some((p, i) => i && p <= s[i - 1])) still.push(c);
    }
    check('600 songs of any size, by whole pages and by half: no line cut or passed over', bad, []);
    check('and it always goes on, never back', still, []);
    const R = lines(40).map((l, i) => ({ top: 10 + i * 50, bottom: 60 + i * 50 })), w = stops(R, 0, 800, false, 4000), hf = stops(R, 0, 800, true, 4000);
    check('by half a page it moves about half as far, the lines read last still there', [w.length, hf.length, hf.every((p, i) => !i || p - hf[i - 1] <= 400)], [3, 5, true]);
    check('never past where the page can go', stops(R, 0, 800, false, 900), [0, 757, 900]);
    check('a stop is where the page is, or the one it is between', [e.R('_ascAt([0, 700, 1400], 695)'), e.R('_ascAt([0, 700, 1400], 1300)'), e.R('_ascAt([90, 700], 0)')], [1, 1, 0]);
  }

  section('2. how long: what the lines add up to');
  {
    const e = env().go(20);
    check('nobody has timed it: every page as long as this device last had it', e.R('_asc.P.times'), [20, 20, 20, 20]);
    e.R(`_ascDo('more', 1); _ascDo('more', 1); _ascDo('less', 2)`);
    check('one page longer, one shorter, the others as they were', [e.R('_asc.P.times'), e.R('_asc.P.own')], [[20, 22, 19, 20], [false, true, true, false]]);
    e.R(`_ascDo('each', 30)`);
    check('every page made longer: those set by hand stay as they were set', e.R('_asc.P.times'), [30, 22, 19, 30]);
    e.R(`_ascDo('own', 1)`);
    check('...until one is let go of', [e.R('_asc.P.times'), e.R('_asc.P.own[1]')], [[30, 30, 19, 30], false]);
    for (let i = 0; i < 400; i++) e.R(`_ascDo('less', 0)`);
    const lo = e.R('_asc.P.times[0]'); for (let i = 0; i < 400; i++) e.R(`_ascDo('more', 0)`);
    check('never nought, never for ever', [lo, e.R('_asc.P.times[0]')], [2, 240]);
  }
  {
    // the same song on a phone: half as much of it a page
    const e = env({ h: 1300 }).go(20); e.R(`_ascDo('each', 24); _ascDo('more', 0)`); for (let i = 0; i < 15; i++) e.R(`_ascDo('more', 0)`);
    const big = e.R('_asc.P.times'); await settle(); e.run(1.2); await settle();
    const f = env({ h: 700, db: e.db }); f.R(`sbmScroll('song')`);
    const small = f.R('_asc.P.times'), sum = a => a.reduce((n, t) => n + t, 0);
    check('a tablet\'s times', big, [40, 24]);
    check('...on a phone: more pages, each shorter', [small.length > big.length + 1, small[0] < 24, small[0] > small[small.length - 1]], [true, true, true]);
    check('...and the song as long in all, near enough', Math.abs(sum(small) - sum(big)) / sum(big) < 0.2, true);
    const b = env({ h: 1300, db: e.db }); b.R(`sbmScroll('song')`);
    check('on the tablet again, exactly as they were', b.R('_asc.P.times'), big);
    const a = env({ h: 1300 }).go(20); a.R(`_ascDo('each', 24)`); await settle(); a.run(1.2); await settle();
    const c = env({ h: 1300, db: a.db, k: 1.05 }); c.R(`sbmScroll('song')`);
    check('words a touch larger: every page still what was said for every page', c.R('_asc.P.times').every(t => t === 24), true);
  }
  {
    const same = lines(16).map((l, i) => Object.assign(l, { t: i % 2 ? 'Glory to God' : 'line ' + i })), e = env({ songs: [{ id: 'a', title: 'A', lines: same }], h: 552 }).go(10);
    const ks = e.R('[].concat.apply([], _asc.P.of).map(function(u) { return u.k; })');
    check('a line sung again and again is a line each time', [ks.length, new Set(ks).size], [16, 16]);
    const again = env({ songs: [{ id: 'a', title: 'A', lines: same.map(l => Object.assign({}, l, { t: l.t.toUpperCase() + '!' })) }], h: 552 }).go(10);
    check('its capitals and stops do not matter', again.R('[].concat.apply([], _asc.P.of).map(function(u) { return u.k; })'), ks);
    const odd = env({ songs: [{ id: 'a', title: 'A', lines: [{ t: 'Intro take 3', h: 30, cls: 'sbm-inst' }, { t: '', h: 20 }, { t: '', h: 40, over: 18 }, { t: 'All take 2', h: 20, takes: 1 }, { t: 'sung', h: 50, moment: 's:Verse 1|1' }].concat(lines(20)) }], h: 552 }).go(10);
    check('the band\'s strip, a blank and a row of takes are no lines; chords alone are, and the choir\'s by its moment', odd.R('_ascRead(_asc).units.slice(0, 2).map(function(u) { return u.v + " " + u.k; })'), ['words x', 'choir s:Verse 1|1']);
  }

  section('3. running');
  {
    const e = env().go(4); e.R(`_ascDo('more', 1); _ascDo('more', 1); _ascDo('more', 1)`);
    const y0 = e.now, turns = []; let k = 0;
    e.run(24, 30, x => { const n = x.R('_asc.done ? 9 : _asc.k'); if (n !== k) { turns.push([n, Math.round((x.now - y0) / 100) / 10]); k = n; } });
    check('4 seconds, 7, 4, 4, and then it stops', turns.map(t => [t[0], Math.round(t[1])]), [[1, 4], [2, 11], [3, 15], [9, 19]]);
    check('...to the tenth of a second, all in all', Math.abs(turns[3][1] - 19) <= 0.2, true);
    check('the page is where its last stop is', e.ROOT.scrollTop, e.R('_asc.P.stops[3]'));
    e.R(`_ascDo('play')`); e.run(1);
    check('again: from the first page', [e.R('_asc.done'), e.R('_asc.k'), e.ROOT.scrollTop === e.R('_asc.P.stops[0]')], [false, 0, true]);
    const slow = env().go(4), t0 = slow.now; let end = 0; slow.run(20, 6, x => { if (!end && x.R('_asc.done')) end = x.now - t0; });
    check('a slow phone keeps the same time', Math.abs(end / 1000 - 16) < 0.4, true);
  }
  {
    const e = env().go(10); e.run(1);
    check('begun from the controls, the first page comes up whole', e.ROOT.scrollTop, e.R('_asc.P.stops[0]'));
    e.run(2); e.R(`_ascDo('play')`); const l = e.R('_asc.left'); e.run(30);
    check('paused, its time waits too', [e.R('_asc.left'), e.R('_asc.k')], [l, 0]);
    e.R(`_ascDo('play')`); e.sheet = true; e.run(30); const w = [e.R('_asc.k')]; e.sheet = false;
    e.R('_asc.pan = true'); e.run(30); w.push(e.R('_asc.k')); e.R('_asc.pan = false');
    check('under an open sheet, or with the timings open, it waits', w, [0, 0]);
    e.run(8);
    check('...and goes on after', e.R('_asc.k'), 1);
    e.ROOT.scrollTop = e.R('_asc.P.stops[2]') + 200; const y = e.ROOT.scrollTop; e.run(2);
    check('moved on by hand: that page, left where it was put, for its whole time', [e.R('_asc.k'), e.ROOT.scrollTop === y, e.R('_asc.left') > 8], [2, true, true]);
    e.run(10);
    check('...then the next', e.R('_asc.k'), 3);
    e.ROOT.scrollTop = 0; e.run(3); const up = e.ROOT.scrollTop; e.run(9);
    check('up at the controls it waits, then comes to the first page, not the second', [up, e.ROOT.scrollTop], [0, e.R('_asc.P.stops[0]')]);
    e.R(`_ascDo('next')`); e.run(0.2); e.ROOT.scrollTop = 900; e.run(0.5);
    check('a hand on the page in the middle of the slide has it', e.ROOT.scrollTop, 900);
    const s = env({ still: true }).go(10); s.R(`_ascDo('next')`);
    check('where motion is to be spared it is there at once', s.ROOT.scrollTop, s.R('_asc.P.stops[1]'));
    const g = env({ db: { a: { bookScroll: { order_1: { way: 'flow' } } } } }); g.R(`sbmScroll('song')`); g.run(0.2); g.R(`_ascDo('way', 'page')`); g.run(3);
    check('switched over at the top of the page: its first page is brought up, not passed', g.ROOT.scrollTop, g.R('_asc.P.stops[0]'));
    const r = env().go(10); r.run(4); const was = r.R('_asc.left'); r.H = 500; r.run(0.6);
    check('the screen turned: other pages, and the time on this one goes on', [r.R('_asc.P.stops.length') > 4, r.R('_asc.left') < was, r.R('_asc.k')], [true, true, 0]);
  }

  section('4. timed by playing');
  {
    const e = env().go(20); e.R(`_ascDo('learn')`); e.run(45);
    check('it does not turn by itself', [e.R('_asc.k'), Math.round(e.R('_asc.learn.sec'))], [0, 45]);
    e.R(`_ascDo('next')`); e.run(12); e.R(`_ascDo('next')`); e.run(8); e.R(`_ascDo('next')`); e.run(5); e.R(`_ascDo('next')`);
    check('each page keeps as long as it was stayed on', e.R('_asc.P.times.map(Math.round)'), [45, 12, 8, 5]);
    check('and it says so', [e.R('!!_asc.learn'), e.R('_asc.done'), /4 pages, 1:10 in all/.test(e.toasts[0])], [false, true, true]);
    e.R(`_ascDo('play')`); const t0 = e.now; let end = 0; e.run(75, 30, x => { if (!end && x.R('_asc.done')) end = (x.now - t0) / 1000; });
    check('played back it takes as long', Math.abs(end - 70) < 0.6, true);
    const f = env().go(20); f.R(`_ascDo('learn')`); f.run(9); f.R(`_ascDo('next')`); f.run(4); f.R(`_ascDo('learnt')`);
    check('stopped half way: the pages after keep the time they had', f.R('_asc.P.times.map(Math.round)'), [9, 4, 20, 20]);
    const x = env().go(20); x.R(`_ascDo('learn')`); x.run(9); x.R(`_ascDo('next')`); x.run(4); x.R(`_ascDo('stop')`);
    check('left without keeping it: nothing changed, and it is not closed', [x.R('_asc.P.times'), x.R('_asc.off')], [[20, 20, 20, 20], true]);
  }

  section('5. what is kept');
  {
    const e = env();
    check('what is written there by anybody is read with care', e.R(`_ascClean({ way: 'sideways', half: 1, spd: 99, spn: 'x', v: { words: { sec: 0, n: 5, own: { a: 3, b: 'x', c: -1, d: 9999 } }, choir: 'no', other: { sec: 4 } }, by: 7 })`), { v: { words: { own: { a: 3, d: 240 } } }, half: true, spd: 10 });
    check('nothing there is nothing', [e.R('_ascClean(null)'), e.R('_ascClean([1])'), e.R(`_ascClean('x')`)], [{ v: {} }, { v: {} }, { v: {} }]);
    check('a change is laid over it, the rest left', e.R(`_ascOver({ way: 'page', spd: 3, v: { words: { sec: 20, n: 9, own: { a: 1, b: 2 } }, sheet: { sec: 8, own: { q: 4 } } } }, { half: true, v: { words: { own: { a: null, c: 5 } } } })`),
      { v: { words: { own: { b: 2, c: 5 }, sec: 20, n: 9 }, sheet: { own: { q: 4 }, sec: 8 } }, way: 'page', spd: 3, half: true });
    check('two changes are one, the later over the earlier', e.R(`_ascJoin({ way: 'flow', v: { words: { own: { a: 1, b: 2 } } } }, { way: 'page', v: { words: { sec: 9, n: 4, own: { b: null } } } })`), { way: 'page', v: { words: { own: { a: 1, b: null }, sec: 9, n: 4 } } });
  }
  {
    const e = env({ me: 'Ada', db: { a: { cover: 'pic', chordBook: { cards: [1] }, bookScroll: { order_9: { way: 'flow', spd: 7 } } } } }).go(20);
    e.R(`_ascDo('each', 25)`); for (let i = 0; i < 5; i++) { e.R(`_ascDo('more', 1)`); e.run(0.1); }
    check('nothing is written while it is being changed', e.writes, []);
    // another device meanwhile
    e.db.a.bookScroll.order_1 = { way: 'page', half: true, v: { sheet: { sec: 12, own: {} } } };
    e.run(1.2); await settle();
    const k = e.db.a.bookScroll.order_1;
    check('then once, all of it', e.writes, ['a']);
    check('the song\'s other settings and other songbooks\' are as they were', [e.db.a.cover, e.db.a.chordBook, e.db.a.bookScroll.order_9], ['pic', { cards: [1] }, { way: 'flow', spd: 7 }]);
    check('and so is what another device kept meanwhile', [k.half, k.v.sheet], [true, { own: {}, sec: 12 }]);
    check('what was changed here is there, and whose', [k.way, k.v.words.sec, Object.keys(k.v.words.own).length > 3, k.by, e.R('_ascSaid')], ['page', 25, true, 'Ada', 'saved']);
    check('and this device has it all', e.R(`_ascOf('a', 'order_1').half`), true);
  }
  {
    const e = env().go(20); e.down = true; e.R(`_ascDo('each', 33)`); e.run(1.2); await settle();
    check('not saved: said once, and still used here', [e.toasts.length, e.R('_ascSaid'), e.R('_asc.P.times[0]')], [1, 'failed', 33]);
    e.R(`_ascDo('more', 0)`); e.run(1.2); await settle();
    check('...not again and again', e.toasts.length, 1);
    e.down = false; e.winOn['lhc:net']({ detail: { reachable: true } }); await settle();
    check('the connection back: it goes by itself, all of it', [e.writes, e.db.a.bookScroll.order_1.v.words.sec, Object.keys(e.db.a.bookScroll.order_1.v.words.own).length > 0], [['a'], 33, true]);
    const l = env().go(20); l.lost = true; l.R(`_ascDo('each', 33)`); l.run(1.2); await settle();
    check('a write the database did not keep is not called saved', l.R('_ascSaid'), 'failed');
    const q = env().go(20); q.R(`_ascDo('each', 33); _ascDo('stop')`); await settle();
    check('stopped straight after: it is saved at once', q.db.a && q.db.a.bookScroll.order_1.v.words.sec, 33);
  }
  {
    // a medley is one page: each song keeps its own lines
    const e = env({ songs: [{ id: 'a', title: 'First', lines: lines(9) }, { id: 'b', title: 'Second', lines: lines(20).map(l => Object.assign(l, { t: 'b ' + l.t })) }] }).go(20);
    const mixed = e.R('_asc.P.of.findIndex(function(us) { return us.some(function(u) { return u.b === "a"; }) && us.some(function(u) { return u.b === "b"; }); })');
    e.R(`_ascDo('more', ${mixed})`); e.run(1.2); await settle(); await settle();
    const t = e.R('_asc.P.times'), own = id => Object.keys(((e.db[id] || {}).bookScroll || { order_1: { v: { words: { own: {} } } } }).order_1.v.words.own).length;
    check('a page with the end of one song and the start of the next is kept in both', [mixed, t[mixed], own('a') > 0, own('b') > 0, e.writes.slice().sort()], [0, 21, true, true, ['a', 'b']]);
    const b = env({ songs: [e.songs[1]], db: e.db }); b.R(`sbmScroll('song')`);
    check('and the second song opened by itself has its share', b.R('_asc.P.own[0]') || b.R('_asc.P.times[0]') !== 20, true);
  }

  section('6. opened again, and on another device');
  {
    const e = env().go(20); e.R(`_ascDo('each', 25); _ascDo('half', 1); _ascDo('more', 2)`); e.run(1.2); await settle();
    const want = e.R('_asc.P.times');
    const f = env({ db: e.db }); f.R(`sbmScroll('song')`);
    check('the same song in the same songbook, on a device that never set it', [f.R('_asc.way'), f.R('_asc.half'), f.R('_asc.P.times')], ['page', true, want]);
    const g = env({ db: e.db, book: 'order_2' }); g.R(`sbmScroll('song')`);
    check('in another songbook: as that device had it', [g.R('_asc.way'), g.R('_asc.half')], ['flow', false]);
    const s = env(); s.R(`sbmScroll('song'); _ascDo('fast'); _ascDo('fast')`); s.run(1.2); await settle();
    const s2 = env({ db: s.db }); s2.R(`sbmScroll('song')`); s2.run(2.2); const y = s2.ROOT.scrollTop; s2.run(10);
    check('a smooth song\'s speed comes back too', [s2.R('_ascSpd(_asc)'), Math.abs(s2.ROOT.scrollTop - y - s2.R('_ASC_PX[5]') * 10) < 2], [6, true]);
    const h = env(); h.go(15); h.R(`_ascDo('stop')`);
    check('how it was last had is this device\'s for a song nobody has set', (() => { h.R('_ascMem = {}'); h.R(`sbmScroll('song')`); return [h.R('_asc.way'), h.R('_asc.P.times[0]')]; })(), ['page', 15]);
    // heard from another device while it runs
    const l0 = f.R('_asc.left'), t0 = f.R('_asc.P.times[0]');
    e.R(`_ascDo('each', 40)`); e.run(1.2); await settle();
    f.R(`_ascAdopt([{ id: 'a', bookScroll: ${JSON.stringify(e.db.a.bookScroll)} }])`);
    check('timed again elsewhere while it runs here: taken in, the page in front given the difference', [f.R('_asc.P.times[0]') > t0, Math.round(f.R('_asc.left') - l0) === Math.round(f.R('_asc.P.times[0]') - t0)], [true, true]);
    check('...its other settings left alone', f.R('LIB[0].display_style.cover'), 'kept');
  }

  section('7. the bar, the window, a pedal, the wiring');
  {
    const e = env().go(20), bar = () => e.R('_ascBarHtml(_asc)'); e.run(1);
    check('the bar says which page, and how long is left', [/Page 1 of 4/.test(bar()), +/data-asc-left>(\d+)</.exec(bar())[1]], [true, 19]);
    check('its minus and plus are this page\'s', [(e.R(`_ascDo('more')`), e.R('_asc.P.times')), Math.round(e.R('_asc.left')) , /data-asc-left>21 s</.test(bar())], [[21, 20, 20, 20], 20, true]);
    e.R(`_ascDo('go', 3)`);
    check('the last page has no next', /data-asc="next"[^>]*disabled/.test(bar()), true);
    check('a pedal: the page before; past the end it lets go, for the next song', [(e.R('_ascTurn(-1)')), e.R('_asc.k'), (e.R(`_ascDo('go', 3)`), e.R('_ascTurn(1)')), e.R('_asc')], [true, 2, false, null]);
    const f = env(); f.R(`sbmScroll('song')`);
    check('moving smoothly, a pedal is full screen\'s own', f.R('_ascTurn(1)'), false);
    const p = env({ songs: [{ id: 'a', title: '<b>One', lines: lines(9) }, { id: 'b', title: 'Two', lines: lines(20) }] }).go(20), html = p.R('_ascPanHtml(_asc)');
    check('a medley\'s pages say which song, and names are written out safely', [/&lt;b>One: Verse 1, Verse 2 \/ Two: Verse 1/.test(html), /<b>One/.test(html)], [true, false]);
    check('the window: every page, whole or half, each page, by playing', ['data-asc="each" data-v="10"', 'data-asc="each-more"', 'data-asc="half" data-v="1"', 'data-asc="go" data-v="1"', 'data-asc="more" data-v="1"', 'data-asc="learn"'].filter(x => html.indexOf(x) < 0), []);
    const c = env().go(20); c.twoCols = true; c.R('_ascLook(_asc, true)');
    check('in two columns it goes by the screen', c.R('_asc.P.stops.length') > 2 && c.R('_asc.P.times').every(t => t === 20), true);
  }
  check('full screen\'s pedal asks it first', /if \(!root \|\| !_sbvFs\.on\) return;\n    if \(_ascTurn\(dir\)\) return;/.test(SRC));
  check('the half-minute check reads the timings, and they are taken in', /bookScroll:display_style->bookScroll'\)\.in\('id', ids\)/.test(SRC) && /\(r\.bookScroll \? JSON\.stringify\(r\.bookScroll\) : ''\)/.test(fn('_ccLiveOf')) && /_ascAdopt\(rows\);/.test(fn('_ccAdopt')));
  check('a line of music says which bars it has', /put\(part, a, b, \{ ph: ph, sys: y, at: j \}\)/.test(fn('_sbvShRows')) && /_sbvShRows\(part, part\.querySelector\('\[data-sh-m\]'\), put\)/.test(fn('_sbvFsRows')));
  check('the window of timings waits for nobody: Escape closes it first', /window\.addEventListener\('keydown', _ascPanKey, true\)/.test(fn('_ascPan')) && /e\.stopPropagation\(\); _ascPan\(false\)/.test(fn('_ascPanKey')));

  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.log('  FAIL the harness stopped: ' + e.stack); process.exit(1); });
