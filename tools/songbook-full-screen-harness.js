'use strict';
// Harness for the Songbook's full screen (2026-12-27, gotcha 227).
//
// WHY THIS EXISTS
// The operator, on Book Mode (A4 pages, one at a time, on black): "I want it
// to conform to the songbook view rather than this fullscreen view. I like
// the way and to font size and layout of the songbook so I want the full
// screen to hide all the other features to give more emphasis on the chords
// and lyrics (and sheets)" -- and a Full screen button beside the sheet's
// size. So full screen IS the song view with the rest hidden.
//
// A player reads from it with both hands busy: a page turned with a pedal
// must not cut a line in half or pass one over, must go on into the next song
// (and past a medley just read down), and nothing may strand them in it.
//
// USAGE
//   node tools/songbook-full-screen-harness.js [Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');
const READ = {}, WHERE = {};
lines.forEach((l, i) => { const m = l.startsWith('  function ') && /^ {2}function (\w+)\s*\(/.exec(l); if (m && WHERE[m[1]] == null) WHERE[m[1]] = i; });
function fn(name) { return READ[name] != null ? READ[name] : (READ[name] = read(name)); }
function read(name) {
  const s = WHERE[name]; if (s == null) return '';
  let depth = 0, on = false; const out = [];
  for (let i = s; i < lines.length; i++) {
    out.push(lines[i].replace(/\r$/, ''));
    for (const ch of lines[i]) { if (ch === '{') { depth++; on = true; } else if (ch === '}') depth--; }
    if (on && depth === 0) return out.join('\n');
  }
  return '';
}
const line = (re) => (SRC.match(re) || [''])[0];
const css = (() => { const a = SRC.indexOf('<style id="sbv-css">'); return a < 0 ? '' : SRC.slice(a, SRC.indexOf('</style>', a)); })();
let pass = 0, fail = 0;
function check(label, got, want) {
  if (arguments.length < 3) want = true;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('  PASS  ' + label); } else { fail++; console.log('  FAIL  ' + label + '\n        got:  ' + JSON.stringify(got) + '\n        want: ' + JSON.stringify(want)); }
}
const section = (t) => console.log('\n' + t);
// The full screen's own functions, with stand-ins for all it asks of the rest.
const OWN = ['_sbvFsSize', '_sbvScaleNow', 'sbmFullScreen', '_sbvFsFit', '_sbvFsColsPut', '_sbvColsOf', '_sbvFsTurn', '_sbvFsCols2', 'sbmFsTurn', '_sbvFsSong', '_sbvFsWake', '_sbvFsHush', '_sbvFsBarHtml', '_sbvFsDo', '_sbvFsHeadHtml', '_sbvFsKey', '_sbvFsBind', '_sbvFsKeep', '_sbvFsHeads', '_sbvFsHeadAt', '_sbvFsRows', '_sbvFsAt', '_sbvFsDevice', '_sbvFsAwake'];
const HEAD = line(/ {2}var _sbvFs = \{[^\n]*\};/) + '\n' + line(/ {2}var _SBV_FS_SIZES = [^\n]*;/) + '\n';
function world(o) {
  o = o || {};
  const calls = [], put = (n) => (...a) => { calls.push([n].concat(a.filter(x => typeof x !== 'object' && typeof x !== 'function'))); };
  const cls = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, v) => { v = v == null ? !s.has(c) : !!v; if (v) s.add(c); else s.delete(c); return v; }, list: s }; };
  const L = {}, on = (who) => (t, f, c) => { (L[who + ':' + t] = L[who + ':' + t] || []).push(f); };
  const el = (id) => ({ id, classList: cls(), style: { setProperty: (k, v) => { calls.push(['style', k, v]); } }, scrollTop: 0, clientHeight: 800, scrollHeight: 3000, addEventListener: on(id), querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, bottom: 800, height: 800 }), contains: () => true });
  const modal = el('modal'), root = el('root'), body = { classList: cls() }, ids = Object.assign({ songbookLiveModal: modal, sbmRoot: root }, o.ids || {}), store = o.store || {};
  const songs = o.songs || [{ id: 'a', title: 'One' }, { id: 'b', title: 'Two' }, { id: 'c', title: 'Three' }];
  const W = { calls, modal, root, body, ids, L, songs, sid: o.sid || 'a', full: null, sheet: !!o.sheet };
  const docEl = o.noDevice ? {} : { requestFullscreen: () => { calls.push(['device on']); W.full = docEl; return Promise.resolve(); } };
  const document = { documentElement: docEl, body, get fullscreenElement() { return W.full; }, exitFullscreen: () => { calls.push(['device off']); W.full = null; return Promise.resolve(); }, getElementById: id => ids[id] || null, querySelector: () => null, querySelectorAll: () => [], elementFromPoint: () => o.over || root, addEventListener: on('doc'), visibilityState: 'visible' };
  const env = {
    document, window: { innerWidth: 1200, innerHeight: 800 }, navigator: {}, localStorage: { getItem: k => store[k] == null ? null : store[k], setItem: (k, v) => { store[k] = String(v); } },
    setTimeout: (f, ms) => { calls.push(['timer', ms]); W.last = f; return calls.length; }, clearTimeout: () => {}, showToast: (t) => calls.push(['toast', t]), escapeHtml: t => String(t == null ? '' : t).replace(/</g, '&lt;'),
    _sbmBookOpen: () => o.open !== false, _sbmActive: () => o.active !== false, _sbmSong: () => songs.filter(s => s.id === W.sid)[0] || null, _sbmSongs: () => songs, _sbmViewClose: put('viewClose'), _sbmCoachClose: () => {}, _sbmRender: put('render'),
    _sbmFitChordPairs: put('fit'), _sbmEvenRows: () => {}, _sbmMarksQueue: put('marks'), _sbvShMount: put('sheetDrawn'), _sbmCardSong: c => c && c.song, _sbmSeenHere: () => true, _sbmSeenMark: () => {}, _sbmTouchUI: () => false,
    _woMedleyOf: id => (o.medley && o.medley.indexOf(id) > -1) ? { at: o.medley.indexOf(id), n: o.medley.length } : null, sbmStep: d => { calls.push(['step', d]); const i = songs.findIndex(s => s.id === W.sid); W.sid = songs[i + d].id; }, sbmContents: put('contents'), sbvShSize: put('shSize'), sbmScroll: put('scroll'), sbmDraw: put('draw'), _ascTurn: d => { if (!o.paged) return false; calls.push(['paged', d]); return true; },
    _sbvShOn: () => W.sheet, _sbvShHas: () => !!o.has, _sbvShPut: (s, v) => { W.sheet = v; }, _sbvViewNow: () => o.view || 'both', _ccScSize: () => o.sh || 0, _sbSungKey: s => s.key || '', _sbmPlaceLabel: s => s.place || '', _sbvFsPaint: put('paint')
  };
  const names = Object.keys(env);
  const src = '"use strict"; var _sbmIndexOpen = ' + !!o.index + ', _sbmSid = null, _sbmDraw = ' + !!o.draw + ', _sbmScale = 1, _asc = null;\n' + HEAD + OWN.map(fn).join('\n') + '\n' + fn('_sbvFsUnder') +
    '\nreturn { F: _sbvFs, sid: function(v) { _sbmSid = v; }, asc: function(v) { _asc = v; }, index: function() { return _sbmIndexOpen; }, ' + OWN.concat('_sbvFsUnder').map(n => n + ': ' + n).join(', ') + ' };';
  try { W.api = new Function(...names, src)(...names.map(n => env[n])); W.api.sid(W.sid); } catch (e) { W.err = e.message; W.api = new Proxy({ F: {} }, { get: (t, k) => t[k] || (() => ({ broken: e.message })) }); }
  return W;
}
const did = (W, n) => W.calls.filter(c => c[0] === n).map(c => c.slice(1));

if (!fn('sbmFullScreen')) { console.log('  FAIL  the songbook has no full screen of its own'); process.exit(EXPECT_BROKEN ? 0 : 1); }

section('1. a page turned: nothing cut, nothing passed over');
{
  const { _sbvFsTurn: T } = world().api, rows = (n, h) => Array.from({ length: n }, (_, i) => ({ top: 40 + i * h, bottom: 40 + (i + 1) * h }));
  const R = rows(30, 50);      // 40 .. 1540
  const a = T(R, 0, 800, 1);
  check('the first line not wholly in sight comes to the top', a, 787);
  check('...so it, and every line after it, is seen whole', R.filter(r => r.bottom > 800).every(r => r.top >= a), true);
  check('...and the page after is the end of the song', T(R, a, 800, 1), null);
  check('a song that fits its screen has no second page', T(rows(10, 50), 0, 800, 1), null);
  check('back is a screen up, from whole lines', T(R, 787, 800, -1), 0);
  const L = rows(60, 50), b = T(L, 1600, 800, -1);
  check('...far down as well: the line at the top is whole, and all the way down to where one was is seen', [L.some(r => Math.abs(r.top - 3 - b) < 1), b + 800 >= 1600], [true, true]);
  check('at the top there is no back', T(R, 0, 800, -1), null);
  check('a line taller than the screen is read down a screen at a time', T([{ top: 0, bottom: 2000 }], 0, 800, 1), 680);
  check('...and on from there', T([{ top: 0, bottom: 2000 }], 680, 800, 1), 1360);
  check('no words, no page', T([], 0, 800, 1), null);
  // down and down again always ends, wherever the lines fall
  let ends = true; for (let h = 23; h < 1300; h += 37) { const Q = rows(40, h); let y = 0, n = 0; for (;;) { const to = T(Q, y, 700, 1); if (to == null) break; if (to <= y || ++n > 200) { ends = false; break; } y = to; } }
  check('turned over and over it reaches the end, whatever the size of the words', ends);
}

section('2. on into the next song');
{
  let W = world({ sid: 'a' }); W.api.F.on = true; W.root.scrollTop = 640; W.api.sbmFsTurn(1);
  check('the end of a song: the next one', did(W, 'step'), [[1]]);
  check('...from its top', W.root.scrollTop, 0);
  W = world({ sid: 'a', medley: ['a', 'b'] }); W.api.F.on = true; W.api.sbmFsTurn(1);
  check('a medley has been read straight down: the song after it, not its second', did(W, 'step'), [[2]]);
  W = world({ sid: 'a', medley: ['a', 'b'] }); W.api.F.on = true; W.api._sbvFsDo('next');
  check('the button goes a song at a time, a medley\u2019s too', did(W, 'step'), [[1]]);
  W = world({ sid: 'a', paged: true }); W.api.F.on = true; W.api.sbmFsTurn(1); W.api.sbmFsTurn(-1);
  check('going page by page, a pedal turns its pages, and nothing else', [did(W, 'paged'), did(W, 'step')], [[[1], [-1]], []]);
  W = world({ sid: 'c' }); W.api.F.on = true; W.api.sbmFsTurn(1);
  check('after the last there is none, and it says so', [did(W, 'step'), did(W, 'toast')], [[], [['That is the last song']]]);
  W = world({ sid: 'b' }); W.api.sbmFsTurn(1);
  check('nothing of it while the songbook is not full screen', did(W, 'step'), []);
}

section('3. in, and out again');
{
  let W = world(); W.api.sbmFullScreen(true);
  check('in: the songbook hides the rest, on the device\u2019s whole screen', [W.modal.classList.contains('sbv-fs'), W.body.classList.contains('sbv-fs-on'), did(W, 'device on').length], [true, true, 1]);
  check('...nothing drawn again: the song view is as it was', did(W, 'render').length, 0);
  check('...its lines fitted to the new width, an attachment put away', [did(W, 'fit').length > 0, did(W, 'viewClose').length], [true, 1]);
  W.api.sbmFullScreen(false);
  check('out: all of it back', [W.modal.classList.contains('sbv-fs'), W.body.classList.contains('sbv-fs-on'), W.modal.classList.contains('is-bar'), did(W, 'device off').length, W.api.F.on], [false, false, false, 1, false]);
  W = world({ noDevice: true }); W.api.sbmFullScreen(true);
  check('a device with no full screen of its own (an iPhone) has it in its window', W.modal.classList.contains('sbv-fs'), true);
  W = world(); W.api.sbmFullScreen(true); W.full = null; (W.L['doc:fullscreenchange'] || []).forEach(f => f());
  check('the device leaving full screen (Esc, Back) leaves it', [W.api.F.on, W.modal.classList.contains('sbv-fs')], [false, false]);
  W = world({ index: true }); W.api.sbmFullScreen(true);
  check('from a phone\u2019s song list: the song', [W.api.index(), did(W, 'render').length], [false, 1]);
  W = world({ songs: [] }); W.sid = ''; W.api.sbmFullScreen(true);
  check('a songbook with no songs has none', [W.api.F.on, did(W, 'toast').length], [false, 1]);
  check('closing the songbook ends it', /sbmFullScreen\(false\);/.test(fn('closeSongbook')), true);
}

section('4. the size of the words');
{
  const store = {}, W = world({ store });
  check('as large as the songbook has them, to start', [W.api.F.on = true, W.api._sbvScaleNow()], [true, 1]);
  W.api._sbvFsDo('more');
  check('bigger, and this device keeps it', [W.api._sbvScaleNow(), store.lhc_sbm_fs_size, did(W, 'style').pop()], [1.1, '4', ['--sbm-lyrics-scale', '1.1']]);
  W.api.F.on = false;
  check('the songbook itself is not made bigger', W.api._sbvScaleNow(), 1);
  check('every draw asks', /'--sbm-lyrics-scale', String\(_sbvScaleNow\(\)\)/.test(fn('_sbmRender')));
  const X = world({ store: { lhc_sbm_fs_size: '9' } }); X.api.F.on = true; X.api._sbvFsDo('more');
  check('never past the biggest', X.api._sbvScaleNow(), 2.1);
  const S = world({ sheet: true, has: true }); S.api.F.on = true; S.api._sbvFsDo('less');
  check('with the sheet in front it is the music\u2019s', [did(S, 'shSize'), S.api._sbvScaleNow()], [[[-1]], 1]);
  check('the chords\u2019 rows grow with the words', (css.match(/height: calc\(1[79]px \* var\(--sbm-lyrics-scale, 1\) \* var\(--sbv-lf, 1\)\)/g) || []).length, 4);
}

section('5. keys and pedals');
{
  const press = (W, key, o) => { const e = Object.assign({ key, target: { tagName: 'DIV' }, did: 0, preventDefault() { this.did++; }, stopPropagation() {} }, o || {}); W.api._sbvFsKey(e); return e.did; };
  let W = world({ sid: 'a' }); W.api.sbmFullScreen(true); W.calls.length = 0;
  check('right, down, Page Down and the space bar: on', ['ArrowRight', 'PageDown'].map(k => press(W, k)).concat(did(W, 'step').length), [1, 1, 2]);
  W = world({ sid: 'c' }); W.api.sbmFullScreen(true); W.calls.length = 0; ['ArrowLeft', 'PageUp'].forEach(k => press(W, k));
  check('left, up and Page Up: back', did(W, 'step'), [[-1], [-1]]);
  W = world({ sid: 'b' }); W.api.sbmFullScreen(true); W.calls.length = 0; press(W, ' '); W.api.sid('b'); W.sid = 'b'; press(W, ' ', { shiftKey: true });
  check('the space bar on, with Shift back', did(W, 'step'), [[1], [-1]]);
  W = world(); W.api.sbmFullScreen(true); press(W, 'Escape'); check('Escape leaves', W.api.F.on, false);
  W = world({ draw: true }); W.api.sbmFullScreen(true); press(W, 'Escape'); check('...the pen first, if it is out', [W.api.F.on, did(W, 'draw')], [true, [[false]]]);
  W = world({ sid: 'a' }); W.api.sbmFullScreen(true); W.calls.length = 0;
  check('typing is typing', [press(W, 'ArrowRight', { target: { tagName: 'INPUT' } }), press(W, ' ', { target: { tagName: 'DIV', isContentEditable: true } }), press(W, ' ', { target: { tagName: 'BUTTON' } }), did(W, 'step').length], [0, 0, 0, 0]);
  W = world({ ids: { sbmSheet: {} } }); W.api.sbmFullScreen(true); W.calls.length = 0;
  check('a chord\u2019s card over it has its own keys', [press(W, 'PageDown'), press(W, 'Escape'), W.api.F.on], [0, 0, true]);
  W = world(); check('and none of them while it is not on', press(W, 'PageDown'), 0);
}

section('6. the bar comes and goes');
{
  const W = world(); W.api.sbmFullScreen(true); W.api.F.keep = null; const m = W.modal.classList, scroll = (y) => { W.root.scrollTop = y; W.L['root:scroll'].forEach(f => f()); }, tap = (hit) => W.L['root:click'].forEach(f => f({ target: { closest: q => (hit && q.indexOf(hit) > -1 ? {} : null) } }));
  check('there as it opens', m.contains('is-bar'), true);
  scroll(120); check('read on: out of the way', m.contains('is-bar'), false);
  scroll(110); check('a hair back is not a wish for it', m.contains('is-bar'), false);
  scroll(40); check('back up: there again', m.contains('is-bar'), true);
  tap(); check('a tap on the page puts it away', m.contains('is-bar'), false);
  tap(); check('...and another brings it', m.contains('is-bar'), true);
  tap('.sbv-ch'); check('a chord tapped is the chord\u2019s', m.contains('is-bar'), true);
  tap('[data-sh-m]'); check('the music tapped names its notes, and never hides it', m.contains('is-bar'), true);
  W.api.asc({ kind: 'song', off: false, down: false }); scroll(300); check('the page moving up by itself is not the reader reading on', m.contains('is-bar'), true);
  W.last(); check('...its time up, it goes', m.contains('is-bar'), false);
  check('the way out stays in the corner all the while', [/x\.id = 'sbvFsX'/.test(fn('_sbvFsPaint')) && /sbmFullScreen\(false\)/.test(fn('_sbvFsPaint')), /position: fixed/.test(line(/\n\.sbv-fsx \{[^}]*\}/)) && !/hidden|none/.test(line(/\n\.sbv-fsx \{[^}]*\}/))], [true, true]);
}

section('7. what is on it');
{
  const btn = (W, w) => (W.api._sbvFsBarHtml().match(new RegExp('<button[^>]*data-fs="' + w + '"[^>]*>')) || [''])[0];
  let W = world({ sid: 'a', has: true }); W.api.F.on = true;
  check('the first song has none before it; the way out is there', [/ disabled/.test(btn(W, 'prev')), / disabled/.test(btn(W, 'next')), !!btn(W, 'exit'), />1 of 3</.test(W.api._sbvFsBarHtml())], [true, false, true, true]);
  check('a song with its notes written: the sheet a press away', [/Show the sheet music/.test(btn(W, 'sheet')), !!btn(W, 'cols')], [true, true]);
  W.sheet = true; check('...and the words from the sheet, which has no columns', [/Show the words/.test(btn(W, 'sheet')), btn(W, 'cols')], [true, '']);
  W = world({ view: 'choir' }); check('a song with none has no such button, a choir score no columns', [btn(W, 'sheet'), btn(W, 'cols')], ['', '']);
  W = world({ songs: [{ id: 'a', title: 'A <b>', key: 'G', artist: 'Trad.', place: 'Hymn' }] });
  check('its name, key and place at its head', W.api._sbvFsHeadHtml(W.songs[0], 0, null), '<div class="sbv-fsh"><h2>A &lt;b></h2><p>Key G<i aria-hidden="true"></i>Trad.<i aria-hidden="true"></i>Hymn</p></div>');
  // columns: full screen alone, the song's own kept
  W = world(); const two = { sbLyricsColumns: 2 }, one = {}; W.api.F.on = true;
  check('columns as the song has them', [W.api._sbvColsOf(two), W.api._sbvColsOf(one)], [true, false]);
  W.api.F.cols = true; check('...or as chosen here', W.api._sbvColsOf(one), true);
  W.api.F.on = false; check('...which the songbook never sees', [W.api._sbvColsOf(one), /sbLyricsColumns = |sbToggleLyricsColumns/.test(OWN.map(fn).join(''))], [false, false]);
}

section('8. the song view, and nothing but');
{
  const hide = line(/#songbookLiveModal\.sbv-fs #sbmRoot :is\([^{]*\{ display: none !important; \}/);
  check('the header, controls, tiles, song list, files, notes and microphones are hidden', ['.sbm-top', '.sbm-side', '.sbv-head', '.sbv-ctl', '.sbv-tiles', '.sbv-res', '.sbv-notes', '.sbv-sh__h', '.sbm-inst', '.vl-rec'].filter(c => hide.indexOf(c + ',') < 0 && hide.indexOf(c + ')') < 0), []);
  check('the words, the score and the sheet are not', /\.sbv-words\b|\.sbm-lyrics\b|\.sbm-score\b|\.sbv-sh\b(?!__)/.test(hide), false);
  check('a take running can still be stopped: the pill shows, as its tile is hidden', /body\.sbv-jamming:not\(\.sbv-fs-on\) #sbRecFloat \{ display: none !important; \}/.test(css));
  const sheet = fn('_sbvShHtml');
  check('the sheet has its Full screen button after its size', sheet.indexOf('WO.sbvShSize(1)') > 0 && sheet.indexOf('WO.sbmFullScreen()') > sheet.indexOf('WO.sbvShSize(1)') && sheet.indexOf('WO.sbmFullScreen()') < sheet.indexOf('Songbook opens on'));
  check('the top bar, the words\u2019 corner and More all open it', [/onclick="WO\.sbmFullScreen\(\)"/.test(fn('_sbmTopBar')), /class="sbv-book" onclick="WO\.sbmFullScreen\(\)"/.test(fn('_sbmRender')), /WO\.sbmCloseSheet\(\);WO\.sbmFullScreen\(\)/.test(fn('sbmMore'))], [true, true, true]);
  check('there is no other: the A4 pages and their full screen went', /sbOpenFullscreen|sbmBookMode|sbFsOverlay"|sbmPageView|_sbFsBuildPages|function _sbBkHold/.test(SRC), false);
  check('a finger\u2019s swipe anywhere on the song changes song, full screen', /_sbvFs\.on \? \(e\.target\.closest\('button, a, input, select'\) \? null : root\)/.test(fn('_sbvSwipeBind')) && /\.sbv-fs #sbmRoot :is\([^{]*\{ touch-action: pan-y pinch-zoom; \}/.test(css));
  check('a link shown to everyone does not cover the song: it is told, and opened outside', /if \(!force && \(_sbvFs\.on\)\) \{/.test(fn('_sbmShowLink')) && /if \(_sbvFs\.on\) sbmFullScreen\(false\);/.test(fn('_sbmShowLink')));
  check('no hint points at a hidden button', /return !!\(_sbvFs\.on \|\|/.test(fn('_sbmCoachBusy')));
  check('it is on WO', /sbmFullScreen: sbmFullScreen, sbmFsTurn: sbmFsTurn,/.test(SRC));
}

section('9. where the reader was');
{
  // rows of the words: a heading and a chord line go with the line they are over
  const kid = (c, top, h) => ({ className: c, getBoundingClientRect: () => ({ top, bottom: top + h, height: h }) });
  const kids = [kid('wo-lyrics-section-header', 0, 20), kid('wo-lyrics-chord-line', 25, 17), kid('wo-lyrics-lyric-line', 42, 27), kid('wo-lyrics-chord-line', 70, 17), kid('wo-lyrics-lyric-line', 87, 27), kid('wo-lyrics-lyric-line', 116, 0)];
  const card = { className: 'sbv-words', querySelector: q => (q === '.sbm-lyrics' ? { children: kids } : null), getBoundingClientRect: () => ({ top: 0, bottom: 200, height: 200 }) };
  const W = world(); W.root.querySelectorAll = () => [card];
  check('a heading, its chords and their words are one row', W.api._sbvFsRows().map(r => [r.top, r.bottom]), [[0, 69], [70, 114]]);
  W.root.getBoundingClientRect = () => ({ top: 60, bottom: 860, height: 800 });
  const at = W.api._sbvFsAt();
  check('the line at the top of the screen is the one kept', at && at.el === kids[4], true);
  W.root.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800 });
  check('the song\u2019s beginning in sight: its beginning', W.api._sbvFsAt(), null);
  // put there -- unless the reader has moved on
  W.api.F.on = true; W.api.F.keep = { at: null, set: null, until: Date.now() + 5000 }; W.root.scrollTop = 500; W.api._sbvFsKeep();
  check('put at its place', W.root.scrollTop, 0);
  W.root.scrollTop = 90; W.api._sbvFsKeep();
  check('the reader moving the page ends that', [W.root.scrollTop, W.api.F.keep], [90, null]);
  const heads = [-900, -200, 150, 700].map(t => ({ getBoundingClientRect: () => ({ top: t }) })); W.root.scrollTop = 1000;
  check('words and sheet changed over: the section being read', W.api._sbvFsHeadAt(heads), 2);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) { if (!fail) console.log('Expected failures on the broken source, found none.'); process.exit(fail ? 0 : 1); }
process.exit(fail ? 1 : 0);
