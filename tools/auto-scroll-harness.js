'use strict';
// Regression harness: Auto scroll, over a song's words and over the
// written-out notes (2026-12-24).
//
// WHY THIS EXISTS
// The operator, "Auto Scroll" drawn between Files / Links and Draw and again
// over the written-out notes: "Can you add an auto scroll function that can
// adjust speed for the songbook view mode and also inside the notes section".
// A page that moves by itself under somebody playing has to do the dull
// things right: the same speed on a slow phone as on a fast one, a hand on
// the page wins, nothing left running behind another song or a closed book,
// and the screen kept on only while it moves.
//
// So this checks, by running the shipped code against a page that is numbers:
//   1. the speeds, this device's, the words' and the notes' apart;
//   2. each moment on: how far, by hand, paused, something over it, the end;
//   3. begun, begun again, stopped, and by what;
//   4. the bar's buttons and the wiring.
//
// USAGE
//   node tools/auto-scroll-harness.js [path/to/file.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const LINES = SRC.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };
function sliceFrom(startRe) {
  const i = LINES.findIndex(l => startRe.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fnSrc = (name, indent) => sliceFrom(new RegExp('^' + (indent == null ? '  ' : indent) + 'function ' + name + '\\s*\\('));
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: nothing scrolls by itself');
  check('ABSENT: a moment on', /function _ascTick\(now\)/.test(SRC), false);
  check('ABSENT: the tile', /data-tile="scroll"/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

// All of it, as it stands in the app (page by page has checks of its own:
// auto-scroll-pages-harness.js).
const BLOCK = (() => { const s = SRC.replace(/\r\n/g, '\n'), i = s.indexOf('  // ---- it scrolls by itself (2026-12-24) ----'), j = s.indexOf('  function _ascBtn() {', i); return i < 0 || j < 0 ? 'throw new Error("auto scroll is missing");' : s.slice(i, j); })();
function env(o) {
  const e = Object.assign({ Math, JSON, String, Number, Object, Array, parseInt, Promise, store: {}, now: 1000, painted: 0, toasts: [], locks: 0, freed: 0, on: {}, sheet: false, view: false, music: '', drawing: false, open: true, wordsTop: 0, came: 0 }, o || {});
  e.localStorage = { getItem: k => (k in e.store ? e.store[k] : null), setItem: (k, v) => { if (e.full) throw new Error('full'); e.store[k] = v; } };
  e.performance = { now: () => e.now };
  e.navigator = { wakeLock: { request: () => { e.locks++; return Promise.resolve({ released: false, release() { this.released = true; e.freed++; } }); } } };
  const root = (id, h, all) => { let y = 0; return { id: id, isConnected: true, clientHeight: h, scrollHeight: all, get scrollTop() { return y; }, set scrollTop(v) { y = Math.max(0, Math.min(all - h, e.whole ? Math.round(v) : v)); },
    addEventListener: (k, f) => { e.on[k] = f; }, removeEventListener: (k) => { delete e.on[k]; }, getBoundingClientRect: () => ({ top: 0 }), closest: () => e.SHEET,
    // two songs' words, the last ending at 1500; the tiles are 60 tall
    querySelectorAll: () => [{ getBoundingClientRect: () => ({ bottom: 900 - y, height: 700 }) }, { getBoundingClientRect: () => ({ bottom: 1500 - y, height: 500 }) }], querySelector: () => ({ offsetHeight: 60 }) }; };
  e.ROOT = root('sbmRoot', 600, 2600); e.SHEET = root('sheet', 600, 3000);
  e.document = { visibilityState: 'visible', getElementById: id => id === 'sbmRoot' ? e.ROOT : id === 'ccRoot' ? e.SHEET : id === 'sbmSheet' ? (e.sheet ? {} : null) : id === 'sbmView' ? (e.view ? {} : null) : id === 'sbmWordsCard' ? { getBoundingClientRect: () => ({ top: e.wordsTop - e.ROOT.scrollTop }) } : null };
  e.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) }; e.document.addEventListener = () => {}; e.console = { warn() {} }; e.setTimeout = () => 0; e.clearTimeout = () => {};
  vm.createContext(e);
  vm.runInContext(`var _sbmSid = 'a', _ccS = { view: 'score' }, _raf = null, _n = 0;
    Object.defineProperty(this, '_ccNow', { get: function() { return music; } }); Object.defineProperty(this, '_sbmDraw', { get: function() { return drawing; } });
    function _sbmBookOpen() { return open; } function _sbmGuideGo() { came++; } function showToast(m) { toasts.push(m); } 
    function _sbmSong() { return { id: _sbmSid }; } function _sbBaseSongId(s) { return s.id; } function _ccBookId() { return 'book'; } function _ccLib() { return null; } function _sbmMe() { return null; } var _sbvFs = { on: false };
    function _sbRecDsWrite() { return Promise.reject(new Error('no database here')); }
    function requestAnimationFrame(f) { _raf = f; return ++_n; } function cancelAnimationFrame() { _raf = null; }
  ` + BLOCK + '\n' + fnOrStub('_ascBtn') + '\nfunction _ascPaint() { painted++; }', e);
  e.R = (code) => T(() => vm.runInContext(code, e));
  // so many seconds of frames, so many a second
  e.run = (secs, fps) => { const n = Math.round(secs * (fps || 60)); for (let i = 0; i < n; i++) { e.now += 1000 / (fps || 60); e.R('if (_raf) { var f = _raf; _raf = null; f(performance.now()); }'); } };
  return e;
}

section('1. the speeds');
{
  const e = env();
  const px = e.R('_ASC_PX.slice()') || [];
  check('ten, each a good step faster than the last', [px.length, px.every((v, i) => !i || (v / px[i - 1] > 1.2 && v / px[i - 1] < 1.7))], [10, true]);
  check('begun gently, the notes a little faster than the words', [e.R(`_ascN('song')`), e.R(`_ascN('notes')`)], [4, 5]);
  check('chosen for one, the other as it was; kept on the device; never off the ends', [e.R(`_ascN('song', 7)`), e.R(`_ascN('notes')`), e.store.lhc_sbm_scroll_song, e.R(`_ascN('song', 99)`), e.R(`_ascN('song', 0)`)], [7, 5, '7', 10, 1]);
  check('a device that keeps nothing still remembers it while the page is open', (() => { const f = env({ full: true }); f.R(`_ascN('song', 8)`); return f.R(`_ascN('song')`); })(), 8);
  check('something else written there is no speed', (() => { const f = env(); f.store.lhc_sbm_scroll_song = 'fast'; return f.R(`_ascN('song')`); })(), 4);
}

section('2. each moment on');
{
  const go = (o, secs, fps, before) => { const e = env(o); e.R(`sbmScroll('song')`); e.run(0.6, fps); const y = e.ROOT.scrollTop; if (before) before(e); e.run(secs, fps); return { e: e, y: e.ROOT.scrollTop - y }; };
  const px = env().R('_ASC_PX[3]');
  check('as far in ten seconds as its speed says', Math.abs(go({}, 10).y - px * 10) < 1, true);
  check('the same on a slow phone, and where the page keeps only whole points', [Math.abs(go({}, 10, 12).y - px * 10) < 2, Math.abs(go({ whole: true }, 10).y - px * 10) < 2], [true, true]);
  check('a page asleep for a minute does not leap on when it wakes', T(() => { const e = go({}, 1).e, y = e.ROOT.scrollTop; e.now += 60000; e.run(0.1); return e.ROOT.scrollTop - y < px; }), true);
  check('the next speed is heard at once', T(() => { const s = go({}, 5, 60, e => e.R(`_ascDo('fast')`)); return Math.abs(s.y - s.e.R('_ASC_PX[4]') * 5) < 1; }), true);
  const hand = T(() => { const e = go({}, 2).e; e.ROOT.scrollTop = 400; e.run(0.3); const kept = e.ROOT.scrollTop; e.run(4); return [kept, e.ROOT.scrollTop > 420 && e.ROOT.scrollTop < 400 + px * 5]; });
  check('moved by hand it waits, and goes on from there', hand, [400, true]);
  const finger = T(() => { const e = go({}, 1).e; e.R(`_ascHand({ type: 'touchstart' })`); const y = e.ROOT.scrollTop; e.run(3); const held = e.ROOT.scrollTop - y; e.R(`_ascHand({ type: 'touchend' })`); e.run(3); return [held, e.ROOT.scrollTop > y]; });
  check('a finger held on the page holds it still; let go, it goes on', finger, [0, true]);
  for (const [what, k, v] of [['a sheet over it', 'sheet', true], ['an attachment open over the words', 'view', true], ['somebody drawing', 'drawing', true]]) {
    check(what + ': it waits, and goes on after', T(() => { const e = go({}, 1).e, y = e.ROOT.scrollTop; e[k] = v; e.run(2); const still = e.ROOT.scrollTop - y; e[k] = false; e.run(2); return [still, e.ROOT.scrollTop > y]; }), [0, true]);
  }
  const p = go({}, 1).e, y = p.ROOT.scrollTop; p.R(`_ascDo('play')`); p.run(3);
  check('paused it stays, the screen let go to sleep; on again from there', [p.ROOT.scrollTop - y, p.R('_asc.off'), (p.R(`_ascDo('play')`), p.run(2), p.ROOT.scrollTop > y)], [0, true, true]);
  const end = env(); end.R(`_ascN('song', 10); sbmScroll('song')`); end.run(30);
  check('the end: the last words of the last song clear of the tiles, not the foot of the page', [end.ROOT.scrollTop, end.R('_asc.done')], [1500 - 600 + 60 + 40, true]);
  end.R(`_ascDo('play')`);
  check('...and again from where it began', [end.ROOT.scrollTop, end.R('_asc.done')], [0, false]);
}

section('3. begun and stopped');
{
  const e = env({ wordsTop: 500 }); e.R(`sbmScroll('song')`);
  check('begun from the controls, the words are brought up first', [e.came, e.R('_asc.from'), (e.run(1.5), e.ROOT.scrollTop)], [1, 492, 0]);
  check('...not when they are up already', T(() => { const f = env({ wordsTop: 100 }); f.R(`sbmScroll('song')`); return f.came; }), 0);
  e.R(`sbmScroll('song')`);
  check('the tile again stops it, and it lets go of the page', [e.R('_asc'), Object.keys(e.on)], [null, []]);
  check('nothing to scroll: said, and nothing begun', T(() => { const f = env(); f.ROOT.scrollTop = 1200; f.R(`sbmScroll('song')`); return [f.R('_asc'), f.toasts.length]; }), [null, 1]);
  check('another song, or the book closed: it stops by itself', [["_sbmSid = 'b'", 0], ['open = false', 0]].map(([code]) => { const f = env(); f.R(`sbmScroll('song')`); f.run(1); f.R(code); f.run(0.1); return f.R('_asc'); }), [null, null]);
  const n = env(); n.R(`sbmScroll('song'); sbmScroll('notes')`); n.run(2);
  check('the notes begun: the words are let go, and the notes move', [n.R('_asc.kind'), n.ROOT.scrollTop, n.SHEET.scrollTop > 0], ['notes', 0, true]);
  const y = n.SHEET.scrollTop; n.music = 'score'; n.run(2);
  check('while the music plays the page follows the notes, not this', n.SHEET.scrollTop - y, 0);
  n.music = ''; n.R(`_ccS.view = 'pedit'`); n.run(0.1);
  check('a part opened to be changed: it stops', n.R('_asc'), null);
  check('...or one part\'s own page opened from the whole song', T(() => { const f = env(); f.R(`sbmScroll('notes')`); f.run(1); f.R(`_ccS.view = 'pass'`); f.run(0.1); return f.R('_asc'); }), null);
}

(async () => {
  section('4. the screen, the buttons, the wiring');
  const e = env(); e.R(`sbmScroll('song')`); e.run(1); await new Promise(r => setImmediate(r)); e.run(5);
  const held = e.locks; e.R('_ascStop()'); await new Promise(r => setImmediate(r));
  check('the screen is kept on by one lock, given back when it stops', [held, e.freed], [1, 1]);
  const late = env(); late.R(`sbmScroll('song')`); late.run(1); late.R('_ascStop()'); await new Promise(r => setImmediate(r));
  check('...and one that comes after it stopped is given back too', [late.locks, late.freed], [1, 1]);
  const b = env(); b.R(`_ascN('song', 1); sbmScroll('song')`);
  const h = () => b.R('_ascBarHtml(_asc)') || '';
  check('slower is off at the slowest, faster at the fastest', [/data-asc="slow"[^>]*disabled/.test(h()), /data-asc="fast"[^>]*disabled/.test(h()), (b.R(`_ascN('song', 10)`), /data-asc="fast"[^>]*disabled/.test(h()))], [true, false, true]);
  check('one button pauses, goes on, begins again', [/aria-label="Pause"/.test(h()), (b.R('_asc.off = true'), /aria-label="Go on"/.test(h())), (b.R('_asc.done = true'), /aria-label="Again from where it began"/.test(h()))], [true, true, true]);
  const tiles = fnSrc('_sbvTilesHtml') || '';
  check('its tile stands between Files and Draw', tiles.indexOf('data-tile="files"') > 0 && tiles.indexOf('data-tile="files"') < tiles.indexOf('data-tile="scroll"') && tiles.indexOf('data-tile="scroll"') < tiles.indexOf('data-tile="draw"'), true);
  check('its button is over the whole song and over one part', [/\+ _ascBtn\(\) \+ _ccNamesBtn\(\) \+/.test(fnSrc('_ccScHtml') || ''), /_ascBtn\(\)/.test(fnSrc('_ccPsViewHtml') || ''), /act === 'ps-ascroll'\) sbmScroll\('notes'\)/.test(SRC)], [true, true, true]);
  check('the songbook closed stops it', /_sbmViewClose\(\);[^\n]*\n\s*_ascStop\(\);/.test(sliceFrom(/^  function closeSongbook\(/) || ''), true);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
