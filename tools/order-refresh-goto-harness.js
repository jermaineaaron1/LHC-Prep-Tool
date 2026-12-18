'use strict';
// Regression harness: an order's Reload goes to what changed -- in the
// Liturgy Builder, the Liturgy Book and LCD Projection (gotcha 200).
//
// WHY THIS EXISTS
// The operator (2026-12-18), once the Songbook's Refresh went to what
// changed (gotcha 199): "can the same be done for liturgy builder/book and
// LCD?" Reload order kept the place but said nothing of where the change
// was; LCD Projection showed the first change only; in the builder a kept
// target sent the reload looking for slide boxes that are not there, so the
// page lost its place and showed nothing; and an open Liturgy Book kept the
// old order's words. Now what is on screen is noted as the order is read
// again, and once it is back each change is gone to, lit, and said, with
// Next to the rest.
//
// So this checks, by running the shipped code:
//   1. the tick keeps every change, edits first, each group in the order the
//      items stand, the slide an edit changed, and what each was;
//   2. the order as the builder and the book show it, noted;
//   3. what changed between two notes: sections and parts, words to the
//      slide, keys, names, moves, what was taken out;
//   4. what is said, and the queue built for each place;
//   5. going: the first, Next to the rest; a quiet reload lights and offers
//      Show without moving the page; LCD Projection by its rail;
//   6. the wiring: the reload's note, the Book drawn again, the builder's
//      place kept, the reveal's toast, the light.
//
// USAGE
//   node tools/order-refresh-goto-harness.js
//   node tools/order-refresh-goto-harness.js path/to/file.html
//   node tools/order-refresh-goto-harness.js <file> --expect-broken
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
const T = (f) => { try { return f(); } catch (e) { return 'threw: ' + e.message; } };
const lcsSrc = (() => { const s = sliceFrom(/^  _lcsMap: function\(a, b\) \{/); return s ? 'var _lcsMap = ' + s.replace(/^  _lcsMap: /, '').replace(/,\s*$/, '') + ';' : 'var _lcsMap = null;'; })();
const lcs = new Function(lcsSrc + '\nreturn _lcsMap;')();

if (EXPECT_BROKEN) {
  section('negative control: Reload order does not go to what changed');
  check('ABSENT: the note of what is on screen', /function _woSeeSnapOf\(/.test(SRC), false);
  check('ABSENT: the comparison', /function _woSeeDiff\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

section('1. the tick keeps every change');
const tgt = T(() => new Function(`
  ${fnOrStub('_orderSyncHash')}
  ${fnOrStub('_orderSyncSlideSigs')}
  ${fnOrStub('_orderSyncChangedSlide')}
  ${fnOrStub('_orderSyncTargetFor')}
  return { tf: _orderSyncTargetFor, sigs: _orderSyncSlideSigs };`)());
const live = [
  { id: 'i1', itemType: 'liturgy', sourceId: 'lit-1', title: 'Invocation', slides: [{ content: 'a' }, { content: 'b' }] },
  { id: 'i2', itemType: 'song', title: 'Joy' },
  { id: 'i3', itemType: 'scripture', title: 'John 1:1-5', slides: [{ content: 'x' }] },
  { id: 'i4', itemType: 'liturgy', sourceId: 'lit-4', title: 'Confession', slides: [{ content: 'c' }, { content: 'D' }] }
];
const seen = { i4: { slides: tgt.sigs ? tgt.sigs({ slides: [{ content: 'c' }, { content: 'd' }] }) : [] }, i1: { slides: [] } };
const t1 = T(() => tgt.tf(live, ['i3'], ['i4', 'i1'], ['i2'], seen));
check('the first is an edit, in the order the items stand: a liturgy by its source', t1 && [t1.key, t1.what, t1.slideIdx], ['lit-1', 'words', null]);
check('...the rest: the other edit with its slide, then the addition, then the move', t1 && (t1.more || []).map(x => [x.key, x.what, x.slideIdx]), [['lit-4', 'words', 1], ['i3', 'added', null], ['i2', 'moved', null]]);
check('an item the reading does not have is passed over; nothing at all: null', T(() => [tgt.tf(live, ['zz'], [], [], seen), tgt.tf(live, [], [], [], seen)]), [null, null]);

section('2. the order as the builder and the book show it');
const snapOf = T(() => new Function(`${fnOrStub('_woSeePlain')}\n${fnOrStub('_woSeeSnapOf')}\nreturn _woSeeSnapOf;`)());
const model = { sections: [
  { id: 's1', title: 'Gathering', notes: '', parts: [
    { id: 'p1', type: 'liturgy', title: 'Invocation', kind: 'Liturgy', item: { itemType: 'liturgy', slides: [{ content: 'one  \r\n' }, { content: 'two' }] } },
    { id: 'p2', type: 'song', title: 'Joy', kind: 'Song', meta: 'Key G \u00b7 Watts', entry: { hasCustomLyrics: true, customLyrics: 'own words', lyrics: 'lib' } },
    { id: 'p3', type: 'content', title: '', kind: 'Text', item: { itemType: 'content', content: { text: 'Please stand for the Gospel and sing together' } } }
  ] }
] };
const sn = T(() => snapOf(model));
check('a section, and its parts with their words a slide at a time', sn && [sn.secs, sn.parts.map(p => [p.id, p.sec, p.slides])],
  [[{ id: 's1', title: 'Gathering', notes: '' }], [['p1', 's1', ['one', 'two']], ['p2', 's1', ['own words']], ['p3', 's1', ['Please stand for the Gospel and sing together']]]]);
check('a song\'s key from its line; a text part named by its first words', sn && [sn.parts[1].key, sn.parts[0].key, sn.parts[2].name], ['G', '', '\u201cPlease stand for the Gospel an\u2026\u201d']);

section('3. what changed between two notes');
const diffF = T(() => new Function(`${fnOrStub('_woSeeDiff')}\nreturn _woSeeDiff;`)());
const S = (id, title, notes) => ({ id, title, notes: notes || '' });
const Pt = (id, sec, o) => Object.assign({ id, sec, type: 'liturgy', title: id.toUpperCase(), name: id.toUpperCase(), slides: ['a', 'b'], key: '' }, o || {});
const A = { secs: [S('s1', 'Gathering'), S('s2', 'Word'), S('s3', 'Meal')],
  parts: [Pt('p1', 's1'), Pt('p2', 's1'), Pt('p3', 's2'), Pt('p4', 's2', { type: 'song', slides: ['words'], key: 'G' }), Pt('p5', 's3'), Pt('p6', 's3')] };
const dd = (b) => T(() => diffF(A, b, lcs));
const short = (d) => d && d.list ? d.list.map(e => (e.part ? 'P:' + e.part : 'S:' + e.sec) + ' ' + e.what.join('+') + (e.slide != null ? ' @' + e.slide : '')) : d;
check('the same: nothing', short(dd(A)), []);
check('a slide\'s words: the part, the slide', short(dd({ secs: A.secs, parts: A.parts.map(p => p.id === 'p3' ? Pt('p3', 's2', { slides: ['a', 'B'] }) : p) })), ['P:p3 words @1']);
check('a slide added at the end: the new last slide', short(dd({ secs: A.secs, parts: A.parts.map(p => p.id === 'p1' ? Pt('p1', 's1', { slides: ['a', 'b', 'c'] }) : p) })), ['P:p1 words @2']);
check('a song\'s key and words: no slide named', short(dd({ secs: A.secs, parts: A.parts.map(p => p.id === 'p4' ? Pt('p4', 's2', { type: 'song', slides: ['new'], key: 'A' }) : p) })), ['P:p4 words+key']);
check('a section renamed, a part renamed', (d => d.list ? d.list.map(e => [e.what, e.was]) : d)(dd({ secs: [S('s1', 'Gathering'), S('s2', 'The Word'), S('s3', 'Meal')], parts: A.parts.map(p => p.id === 'p5' ? Pt('p5', 's3', { title: 'Lord\u2019s Prayer' }) : p) })),
  [[['renamed'], 'Word'], [['renamed'], 'P5']]);
check('a section moved: only the one that moved', short(dd({ secs: [S('s2', 'Word'), S('s3', 'Meal'), S('s1', 'Gathering')], parts: A.parts })), ['S:s1 moved']);
check('a part moved within its section, and one into another section', short(dd({ secs: A.secs, parts: [Pt('p2', 's1'), Pt('p1', 's1'), Pt('p3', 's2'), Pt('p4', 's2', { type: 'song', slides: ['words'], key: 'G' }), Pt('p6', 's2'), Pt('p5', 's3')] })),
  ['P:p1 moved', 'P:p6 moved']);
const mv = dd({ secs: A.secs, parts: [Pt('p1', 's1'), Pt('p2', 's1'), Pt('p3', 's2'), Pt('p4', 's2', { type: 'song', slides: ['words'], key: 'G' }), Pt('p6', 's2'), Pt('p5', 's3')] });
check('...moved into a section: from where', mv.list && mv.list.filter(e => e.part === 'p6').map(e => e.from), ['Meal']);
const outD = dd({ secs: [S('s1', 'Gathering'), S('s2', 'Word')], parts: [Pt('p1', 's1'), Pt('p3', 's2'), Pt('p4', 's2', { type: 'song', slides: ['words'], key: 'G' }), Pt('n1', 's1')] });
check('parts taken out: said on the section they were in; a section taken out counted', outD.list && [short(outD), outD.list[0].out, outD.goneSecs, outD.goneParts], [['S:s1 out', 'P:n1 added'], 1, 1, 3]);
check('a section added: said once, not part by part', short(dd({ secs: A.secs.concat([S('s4', 'Sending')]), parts: A.parts.concat([Pt('q1', 's4'), Pt('q2', 's4')]) })), ['S:s4 added']);
check('a section\'s notes', short(dd({ secs: [S('s1', 'Gathering', 'Stand'), S('s2', 'Word'), S('s3', 'Meal')], parts: A.parts })), ['S:s1 notes']);
check('no note to compare with: nothing', T(() => diffF(null, A, lcs).list), []);

section('4. what is said, and the queue for each place');
const words = T(() => new Function(`${fnOrStub('_woSeeWords')}\nreturn _woSeeWords;`)());
check('in words', T(() => [
  words({ part: 'p', what: ['words'], slide: 1, many: true }), words({ part: 'p', what: ['words'], slide: 0, many: false }),
  words({ part: 'p', what: ['moved', 'renamed'], from: 'Meal', was: 'Old' }), words({ sec: 's', what: ['added'] }),
  words({ sec: 's', what: ['moved', 'out'], out: 2 }), words({ lcd: {}, what: ['changed'] }), words({ part: 'p', what: ['key'] })]),
  ['slide 2 changed', 'its words changed', 'moved here from Meal, renamed (was \u201cOld\u201d)', 'section added', 'section moved, 2 parts taken out', 'changed', 'its key changed']);
const qEnv = (rs, secsNow, snapNow) => T(() => new Function('rs', 'secsNow', 'snapNow', 'lcs', `
  var SBQ = { _lcsMap: lcs };
  function _woSeeSecs() { return secsNow; }
  function _woSeeSnap() { return snapNow; }
  ${fnOrStub('_woSeeDiff')}
  ${fnOrStub('_woSeeOfTarget')}
  ${fnOrStub('_woSeeQueue')}
  return _woSeeQueue(rs);`)(rs, secsNow, snapNow, lcs));
const lq = qEnv({ mode: 'service', target: { key: 'lit-1', title: 'Invocation', slideIdx: null, what: 'words', more: [{ key: 'i3', title: 'John', slideIdx: null, what: 'added' }] },
  see: { secs: [S('s1', 'Gathering'), S('s2', 'Word')], parts: [] } }, [S('s1', 'Gathering'), S('s2', 'The Word')], null);
check('LCD Projection: the tick\'s items, then the sections compared', Array.isArray(lq) && lq.map(e => [e.lcd ? e.lcd.key : 'S:' + e.sec, e.what.join('+')]),
  [['lit-1', 'changed'], ['i3', 'added'], ['S:s2', 'renamed']]);
const bq = qEnv({ mode: 'liturgy', see: A }, null, { secs: A.secs, parts: A.parts.map(p => p.id === 'p3' ? Pt('p3', 's2', { slides: ['x', 'b'] }) : p) });
check('the builder and the book: the order before and after', Array.isArray(bq) && bq.map(e => e.part + ' ' + e.slide), ['p3 0']);
check('the landing, or nothing noted: nothing', [qEnv({ mode: null }, [], null), qEnv({ mode: 'liturgy', see: null }, [], A)], [[], []]);

section('5. going to it');
const goEnv = (list, opts) => T(() => {
  const ctx = { toasts: [], lit: [], flashed: [], secFlash: [], rendered: 0, scrolled: [] };
  const els = {};
  const mk = (id) => els[id] || (els[id] = { id, cls: new Set(), classList: { contains: c => els[id].cls.has(c), add: c => els[id].cls.add(c), remove: c => els[id].cls.delete(c) }, scrollIntoView: () => ctx.scrolled.push(id) });
  const f = new Function('ctx', 'list', 'opts', 'mk', 'els', `
    var _woSeeQ = null, _woSeeT = 0, ORDER_SYNC_FLASH_MS = 3000, _lbdFolded = opts.folded || {};
    var document = { body: { classList: { contains: function(c) { return c === 'lcd-console-open' && !!opts.lcd; } } },
      querySelectorAll: function() { return Object.keys(els).map(function(k) { return els[k]; }).filter(function(e) { return e.cls.has('wo-chg'); }); } };
    var Date = { now: function() { return 0; } };
    function setInterval() { return 1; } function clearInterval() {}
    function _lb2Open() { return false; }
    function lbdRender() { ctx.rendered++; }
    function _woSeeEl(e) { return mk(e.part || e.sec); }
    function _orderSyncFlash(t) { ctx.flashed.push(t.key); return true; }
    function _orderSyncFlashSections(s) { ctx.secFlash.push(s[0]); return true; }
    function showToast(m, t, o) { ctx.toasts.push({ m: m, o: o }); }
    ${fnOrStub('_woSeeWords')}
    ${fnOrStub('_woSeeLight')}
    ${fnOrStub('_woSeeTell')}
    ${fnOrStub('_woSeeGo')}
    ${fnOrStub('_woSeeStart')}
    _woSeeStart(list, !!opts.quiet);
    ctx.lit = Object.keys(els).filter(function(k) { return els[k].cls.has('wo-chg'); });
    ctx.go = function(k) { _woSeeGo(k); };
    return ctx;`);
  return f(ctx, list, opts || {}, mk, els);
});
const L = [{ part: 'p3', sec: 's2', name: 'Creed', what: ['words'], slide: 1, many: true }, { sec: 's3', name: 'Meal', what: ['renamed'], was: 'Supper' }];
const g1 = goEnv(L);
check('pressed: the first lit and brought into sight, said, with Next', g1.toasts && [g1.lit, g1.scrolled, g1.toasts[0].m, g1.toasts[0].o.action],
  [['p3'], ['p3'], 'Changed on another device: Creed \u2014 slide 2 changed \u00b7 1 more', 'Next']);
g1.toasts[0].o.onAction();
check('Next: the next lit and brought into sight, said, no Next after the last', [g1.scrolled, g1.toasts[1].m, g1.toasts[1].o.action],
  [['p3', 's3'], 'Changed on another device: Meal \u2014 renamed (was \u201cSupper\u201d)', undefined]);
const g2 = goEnv(L, { quiet: true });
check('a quiet reload: every change lit where it is, nothing moved, Show offered', g2.toasts && [g2.lit.sort(), g2.scrolled, g2.toasts[0].m, g2.toasts[0].o.action],
  [['p3', 's3'], [], 'Updated from another device: Creed \u2014 slide 2 changed \u00b7 1 more', 'Show']);
g2.toasts[0].o.onAction();
check('...Show goes to the first, then Next as before', [g2.scrolled, g2.toasts[1].o.action], [['p3'], 'Next']);
const g3 = goEnv(L, { folded: { s2: true } });
check('a part folded under its section: the section unfolded first', g3.rendered, 1);
const g4 = goEnv([{ lcd: { key: 'lit-1', slideIdx: 0 }, name: 'Invocation', what: ['words'], slide: 0, many: true }, { sec: 's2', name: 'Word', what: ['moved'] }], { lcd: true });
check('LCD Projection: by its rail, the slide on the wall left as it is', g4.flashed, ['lit-1']);
g4.toasts[0].o.onAction();
check('...a section by its heading row', g4.secFlash, ['s2']);
check('nothing changed: nothing said', (goEnv([]) || {}).toasts, []);

section('6. the wiring');
const reload = fn('_orderSyncReload') || '', reveal = fn('_orderSyncRevealTarget') || '', light = fn('_woSeeLight') || '', el = fn('_woSeeEl') || '';
check('the reload notes what is on screen: the whole order in the builder, the sections in LCD', /quiet: quiet,\s*book: _lb2Open\(\),\s*see: mode === 'liturgy' \? _woSeeSnap\(\) : \(mode === 'service' \? \{ secs: _woSeeSecs\(\), parts: \[\] \} : null\)/.test(reload));
const i = SRC.indexOf('    if (_orderSyncResume) {');
const block = i < 0 ? '' : SRC.slice(i, SRC.indexOf('    // A link shared to this service', i));
check('the Book left open is drawn again from the order as it now is', /if \(_rs\.book && _lb2Open\(\)\) _lb2Rerender\(true\);/.test(block));
check('the queue is made after the step is back, and kept for the reveal', /try \{ _see = _woSeeQueue\(_rs\); \}[\s\S]{0,120}_woSeeQ = _see;/.test(block) && block.indexOf('selectOrder(_rs.mode)') < block.indexOf('_woSeeQueue(_rs)'));
check('the rail\'s reveal only in LCD Projection', /if \(_rs\.mode === 'service' && _rs\.target\) \{ _orderSyncRevealTarget\(_rs\.target\); return; \}/.test(block));
check('the builder: its place kept, then what changed', /_rs\.mode === 'liturgy'\) \{\s*if \(_rs\.scroll\)[\s\S]{0,260}if \(_see\.length\) setTimeout\(function\(\) \{ _woSeeStart\(_see, !!_rs\.quiet\); \}, 120\);/.test(block));
check('LCD Projection with no item changed: the slide put back, the sections shown', /if \(_see\.length\) setTimeout\(function\(\) \{ _woSeeStart\(_see, !!_rs\.quiet\); \}, 700\);/.test(block));
check('the reveal\'s toast is the queue\'s, with Next', /if \(_woSeeQ && _woSeeQ\.length\) \{ _woSeeTell\(0, false\); return; \}/.test(reveal));
check('the book first, else the builder; a slide when it is shown, else its part, else its section\'s heading', /if \(_lb2Open\(\)\)/.test(el) && /\.ldoc-part\[data-part=/.test(el) && /\.lbw-el\[data-song=/.test(el) && /\.lbw-slide\[data-idx=/.test(el) && /> \.lbw-h'\)/.test(el));
check('lit for three seconds, found again as the page redraws, then let go', /var until = Date\.now\(\) \+ ORDER_SYNC_FLASH_MS/.test(light) && /_woSeeT = setInterval\(tick, 400\);/.test(light) && /x\.classList\.remove\('wo-chg'\)/.test(light));
check('the light: an amber band over anything', /\.wo-chg \{ background-color: rgba\(245, 158, 11, \.2\) !important;/.test(SRC));

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
