'use strict';
// Regression harness: the Songbook's Refresh goes to what changed.
//
// WHY THIS EXISTS
// The operator (2026-12-18), on the "This songbook changed on another
// device" banner: "everytime a user hits the refresh, can they be directed
// to the part that was changed?" Refresh used to open the book again on the
// song the reader was on, and say nothing of where the change was. Now what
// the reader sees of every song -- its name, the key it is sung in, its
// version, its words a line at a time, its choir parts -- is noted as
// Refresh is pressed and again once the book has the change; the song in
// front when it changed, else the first that did, is opened at the first
// line that changed and those lines are lit for a few seconds; a toast says
// what changed, with Next for any other song that changed. The More menu's
// Refresh does the same.
//
// So this checks, by running the shipped code:
//   1. which lines changed: new or changed lines, and a block only taken
//      out marked at the line that now follows it;
//   2. what changed in the book: each song by which copy of which song it
//      is -- words, key, version, name, choir parts, a song added -- and
//      songs taken out or moved;
//   3. what is said, and in which order the songs are gone to: the song in
//      front first, then as sung, Next to the rest;
//   4. the wait for the choir parts before the second note is taken;
//   5. the wiring: both Refreshes note first and go after; the light.
//
// USAGE
//   node tools/songbook-refresh-goto-harness.js
//   node tools/songbook-refresh-goto-harness.js path/to/file.html
//   node tools/songbook-refresh-goto-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: pointed at source from before
// this, it asserts the work is ABSENT.
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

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
const fn = (name) => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));
const fnOrStub = (name) => fn(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');
const lcsSrc = (() => { const s = sliceFrom(/^  _lcsMap: function\(a, b\) \{/); return s ? 'var _lcsMap = ' + s.replace(/^  _lcsMap: /, '').replace(/,\s*$/, '') + ';' : null; })();

if (EXPECT_BROKEN) {
  section('negative control: Refresh does not go to what changed');
  check('ABSENT: the note of what the reader sees', /function _sbmRefreshSnap\(/.test(SRC), false);
  check('ABSENT: the comparison', /function _sbmRefreshDiff\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const lcs = new Function((lcsSrc || 'var _lcsMap = null;') + '\nreturn _lcsMap;')();
const pure = new Function(`
  ${fnOrStub('_sbmChangedAt')}
  ${fnOrStub('_sbmSecAt')}
  ${fnOrStub('_sbmRefreshDiff')}
  ${fnOrStub('_sbmRefreshWhat')}
  return { at: _sbmChangedAt, sec: _sbmSecAt, diff: _sbmRefreshDiff, what: _sbmRefreshWhat };`)();
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };

section('1. which lines changed');
check('a line changed', T(() => pure.at(['a', 'b', 'c'], ['a', 'B', 'c'], lcs)), [1]);
check('lines added', T(() => pure.at(['a', 'c'], ['a', 'x', 'y', 'c'], lcs)), [1, 2]);
check('a block only taken out: the line that now follows it', T(() => pure.at(['a', 'b', 'c', 'd'], ['a', 'd'], lcs)), [1]);
check('...taken out at the end: the last line', T(() => pure.at(['a', 'b', 'c'], ['a', 'b'], lcs)), [1]);
check('the same: nothing', T(() => pure.at(['a', 'b'], ['a', 'b'], lcs)), []);
check('too long to compare line by line: the first that differs', T(() => pure.at(['a', 'b'], ['a', 'z'], () => null)), [1]);

section('2. what changed in the book');
const song = (o) => Object.assign({ id: 'x', base: 'b', nth: 0, title: 'T', steps: 0, version: '', lines: ['[Verse 1]', 'one', 'two', '', '[Chorus]', 'three'], text: '', hasChoir: false, choir: [] }, o);
const B0 = [song({ id: 'a1', base: 'A', title: 'Silent Night' }), song({ id: 'b1', base: 'B', title: 'Joy' }), song({ id: 'b2', base: 'B', nth: 1, title: 'Joy' })];
const diff = (after, before) => T(() => pure.diff(before || B0, after, lcs));
const d1 = diff([B0[0], song({ id: 'b1', base: 'B', title: 'Joy', lines: ['[Verse 1]', 'one', 'two', '', '[Chorus]', 'THREE'] }), B0[2]]);
check('words: the song, the line, its section', d1.changes && d1.changes.map(c => [c.sid, c.what, c.lines, c.sec]), [['b1', ['words'], [5], 'Chorus']]);
check('...nothing else changed, nothing moved', d1.changes && [d1.gone, d1.moved], [0, false]);
const d2 = diff([song({ id: 'a1', base: 'A', title: 'Silent Night', steps: 2, version: 'v1' }), B0[1], B0[2]]);
check('the key sung and the version', d2.changes && d2.changes.map(c => c.what), [['key', 'version']]);
const d3 = diff([B0[0], B0[1], song({ id: 'b2', base: 'B', nth: 1, title: 'Joy', lines: ['[Verse 1]', 'one', 'two', '', '[Chorus]', 'three', 'four'] })]);
check('a song sung twice: the second copy, not the first', d3.changes && d3.changes.map(c => [c.sid, c.lines]), [['b2', [6]]]);
const d4 = diff([B0[1], B0[0], B0[2], song({ id: 'n1', base: 'N', title: 'New' })]);
check('a song added, and the order changed', d4.changes && [d4.changes.map(c => [c.sid, c.what]), d4.moved], [[['n1', ['added']]], true]);
const d5 = diff([B0[0], B0[1]]);
check('a song taken out', d5.changes && [d5.changes.length, d5.gone], [0, 1]);
// A standalone songbook numbers its entries by place (gotcha 20): moved on
// another device, every id after it is new, and nothing was added.
const d9 = diff([song({ id: 'sbsong_B_0', base: 'B', title: 'Joy' }), song({ id: 'sbsong_A_1', base: 'A', title: 'Silent Night', steps: 1 }), song({ id: 'sbsong_B_2', base: 'B', nth: 1, title: 'Joy' })]);
check('ids renumbered by a move: by which copy of which song, nothing taken for added', d9.changes && [d9.changes.map(c => [c.sid, c.what]), d9.gone, d9.moved], [[['sbsong_A_1', ['key']]], 0, true]);
const ch = (k) => ({ id: k.split(':')[0], k: k.split(':')[1] });
const C0 = [song({ id: 'a1', base: 'A', hasChoir: true, choir: [ch('r1:W||one'), ch('r2:M||two')] })];
const d6 = diff([song({ id: 'a1', base: 'A', hasChoir: true, choir: [ch('r1:W||one'), ch('r9:M||TWO')] })], C0);
check('choir parts: the rows that changed, by their ids now', d6.changes && d6.changes.map(c => [c.what, c.choir]), [[['choir'], ['r9']]]);
const d7 = diff([song({ id: 'a1', base: 'A', hasChoir: false })], C0);
check('...not compared until both notes have them', d7.changes && d7.changes.length, 0);
const d8 = diff([song({ id: 'a1', base: 'A', lines: null, text: 'formatted words, changed' })], [song({ id: 'a1', base: 'A', lines: null, text: 'formatted words' })]);
check('words that are not one line a block: the words, no line', d8.changes && d8.changes.map(c => [c.what, c.lines]), [[['words'], []]]);
check('the section above a line, bracketed or bare', T(() => [pure.sec(['[Verse 2]', 'a', 'b'], 2), pure.sec(['Chorus:', 'a'], 1), pure.sec(['a'], 0)]), ['Verse 2', 'Chorus', '']);

section('3. what is said, and where it goes');
check('in words', T(() => [pure.what({ what: ['words'], lines: [3, 4], sec: 'Chorus' }), pure.what({ what: ['key', 'choir'], lines: [] }), pure.what({ what: ['added'], lines: [] }), pure.what({ what: ['words'], lines: [] })]),
  ['2 lines in Chorus', 'its key, its choir parts', 'added to the songbook', 'its words']);
const showEnv = (sid, res, active) => {
  const ctx = { toasts: [], picked: [], lit: [], timers: [] };
  const f = new Function('ctx', 'res', 'sid', 'active', `
    var _sbmSid = sid, _sbmRefreshQ = null;
    function _sbmActive() { return active; }
    function _sbmSongs() { return res.changes.map(function(c) { return { id: c.sid }; }).concat([{ id: sid }]); }
    function sbmSelectSong(id, stay) { ctx.picked.push(id + (stay ? ':stay' : '')); _sbmSid = id; }
    function _sbmRefreshLight(c) { ctx.lit.push(c.sid); }
    function setTimeout(f) { f(); }
    function showToast(m, t, o) { ctx.toasts.push({ m: m, o: o }); }
    ${fnOrStub('_sbmRefreshWhat')}
    ${fnOrStub('_sbmRefreshGo')}
    ${fnOrStub('_sbmRefreshShow')}
    _sbmRefreshShow(res, '');
    return ctx;`);
  return T(() => f(ctx, res, sid, active));
};
const R = { changes: [{ sid: 's1', title: 'One', what: ['words'], lines: [1], choir: [], sec: '' }, { sid: 's2', title: 'Two', what: ['key'], lines: [], choir: [] }, { sid: 's3', title: 'Three', what: ['words'], lines: [], choir: [] }], gone: 0, moved: false };
const e1 = showEnv('s2', R, true);
check('the song in front first, when it changed, opened where the reader was looking', e1.picked && [e1.picked, e1.lit], [[], ['s2']]);
check('...the toast says what, how many more, and offers Next', e1.toasts && [e1.toasts[0].m, e1.toasts[0].o.action], ['Changed on another device: Two \u2014 its key \u00b7 2 more songs', 'Next']);
e1.toasts[0].o.onAction();
check('Next: the next as sung, opened and lit', [e1.picked, e1.lit], [['s1:stay'], ['s2', 's1']]);
e1.toasts[1].o.onAction();
check('...and the last, with no Next', [e1.picked.slice(-1)[0], e1.toasts[2].o.action], ['s3:stay', undefined]);
const e2 = showEnv('zz', R, true);
check('the song in front did not change: the first that did', e2.picked, ['s1:stay']);
const e3 = showEnv('zz', R, false);
check('not on the reading surface (Page view): only said, nothing opened over the pages', [e3.picked, e3.lit, !!e3.toasts.length], [[], [], true]);
const e4 = showEnv('zz', { changes: [], gone: 0, moved: false }, true);
check('nothing seen changed: said so', e4.toasts && e4.toasts[0].m, 'Up to date: nothing you can see here changed');
const e5 = showEnv('zz', { changes: [], gone: 1, moved: true }, true);
check('...only the order changed: said so', e5.toasts && e5.toasts[0].m, 'The song order changed on another device');

section('4. the choir parts are read again before the second note');
const afterEnv = (need, arriveAt) => T(() => {
  const ctx = { now: 0, shown: null, waits: 0 };
  const f = new Function('ctx', 'need', 'arriveAt', `
    var _sbVoiceLines = {}, SBQ = { _lcsMap: function() { return []; } };
    var Date = { now: function() { return ctx.now; } };
    function setTimeout(f, ms) { ctx.waits++; ctx.now += ms; if (ctx.now >= arriveAt) need.forEach(function(b) { _sbVoiceLines[b] = []; }); f(); }
    function _sbmBookOpen() { return true; }
    function _sbmSongs() { return []; }
    function _sbmRefreshSnap() { return 'after:' + Object.keys(_sbVoiceLines).join(','); }
    function _sbmRefreshDiff(a, b) { return b; }
    function _sbmRefreshShow(res) { ctx.shown = res; }
    ${fnOrStub('_sbmRefreshAfter')}
    _sbmRefreshAfter(need.map(function(b) { return { base: b, hasChoir: true }; }));
    return ctx;`);
  return f(ctx, need, arriveAt);
});
const a1 = afterEnv(['A'], 750);
check('a song that had choir parts: waited for them, then compared', a1.shown && [a1.shown, a1.waits], ['after:A', 3]);
const a2 = afterEnv(['A'], 99999);
check('...never more than about four seconds', a2.shown && [a2.shown, a2.now >= 4000 && a2.now < 4500], ['after:', true]);

section('5. the wiring');
const live = fn('sbmLiveRefresh') || '', more = fn('sbRefresh') || '', light = fn('_sbmRefreshLight') || '', snap = fn('_sbmRefreshSnap') || '';
check('the banner\'s Refresh notes what is on screen before anything is read', /_sbmLiveBanner\(false\);\s*var snap = _sbmRefreshSnap\(_sbmSongs\(\)\);/.test(live));
check('...and goes to what changed once the book is open again', /\/\/ Then to what changed \(2026-12-18\)\.\s*_sbmRefreshAfter\(snap\);/.test(live));
check('...every time, not only when the reader was on a song', !/if \(keep\) \{\s*var t0 = Date\.now\(\);/.test(live) && /if \(keep && list\.length && _sbmActive\(\)/.test(live));
check('the More menu\'s Refresh too, after the redraw its changes ask for', /var snap = _sbmRefreshSnap\(_sbmSongs\(\)\);\s*SBQ\.loadOrder\(currentOrderData\.id\)/.test(more) && /setTimeout\(function\(\) \{ _sbmRefreshAfter\(snap, 'Synced: nothing here changed'\); \}, 400\);/.test(more));
check('the note: by which copy of which song, its key sung, version, lines and choir parts', /nth\+\+/.test(snap) && /steps: _sbmStepsOf\(x\)/.test(snap) && /version: String\(x\.versionId/.test(snap) && /lines = _sbmLinesOf\(x\)/.test(snap) && /hasChoir: Array\.isArray\(rows\)/.test(snap));
check('the lines lit for about three seconds, found again as the song redraws, then let go', /var until = Date\.now\(\) \+ 3200/.test(light) && /_sbmRefreshT = setInterval\(tick, 400\);/.test(light) && /el\.classList\.remove\('sbm-chg'\)/.test(light));
check('...brought into sight once, a third of the way down', /if \(!scrolled && els\.length && root\)/.test(light) && /Math\.round\(rr\.height \* 0\.3\)/.test(light));
check('the light: an amber band', /#sbmRoot \.sbm-chg \{ background: rgba\(245, 158, 11, \.32\);/.test(SRC));

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
