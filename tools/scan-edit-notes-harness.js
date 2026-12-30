'use strict';
// Regression harness: editing the scanned notes before they are saved (2026-12-30).
//
// WHY THIS EXISTS
// The operator, a red bracket drawn round a line of the written-out music in
// the scan's review and "Edit" beside it: "I want to be able to edit from
// here. I want the full editing functioning and make the experience smooth
// and easy to do editing."
//
// Until now the only way to put a scan right was to SAVE it -- over whatever
// notes the song had -- and then correct it on the sheet music. The review
// could only be looked at.
//
// The editor is a mode of the sheet page with its own draft, so the review
// hands it the line's own part rather than rebuilding its tools in a second
// place: every tool, the keys, the staff, the lyrics, play-in. The scan is
// PARKED meanwhile -- its state, its pictures and the reader at its desk all
// stay -- so coming back reads nothing again.
//
// What this checks, by running the shipped code:
//   1. which part a line belongs to, and a line that belongs to none;
//   2. the slicing: one line's bars as a passage of its own;
//   3. parking and putting the window up again;
//   4. the hand-off: the part to the editor, in the song's key;
//   5. the way back, with the notes kept and with them discarded;
//   6. the review's own markup, and the wiring.
//
// USAGE
//   node tools/scan-edit-notes-harness.js [path/to/file.html] [--expect-broken]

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
const inFn = (n) => sliceFrom(new RegExp('^  function ' + n + '\\s*\\(')) || ('function ' + n + '() { throw new Error("' + n + ' is missing"); }');
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }

if (EXPECT_BROKEN) {
  section('negative control: the review can only be looked at');
  check('no way to edit a line from it', /data-ssc="edit"/.test(SRC), false);
  check('and the scan cannot be parked', /function _sscanPark/.test(SRC), false);
  done();
}

// ---- the engine, for normPass/passBar/passT ----
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const FNS = ['_sscanPartFor', '_sscanSlice', '_sscanPark', '_sscanUnpark', '_sscanMount', '_sscanEditLine', '_sscanTookEdit', '_sscanReline',
  '_ccPsScanNow', '_ccPsOrigOn', '_ccPsOrigSet', '_ccPsOrigHtml', '_ccPsOrigLine', '_ccPfLine', '_ccPfUrl',
  '_ccPfZoom', '_ccPfZoomSet', '_ccPfZoomStep', '_ccPfZoomSpan', '_ccPfZoomHtml'].map(inFn).join('\n');

const box = { console, Promise, setTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error, isNaN, parseInt, parseFloat };
box.window = box;
vm.createContext(box);
vm.runInContext(ENGINE + `
  var _sscan = null, said = [], painted = 0, opened = 0, mounted = 0, ended = 0, edits = [];
  var _ccS = null, SONG = { id: 's1', title: 'Auld Lang Syne', key: 'G' }, STEPS = 0;
  function _ccL() { return window.lhcChords; }
  function _ccSongOf() { return SONG; }
  function _ccSteps() { return STEPS; }
  function _ccPsKeyOf(p) { return p.key || 'C'; }
  function _ccPsShown(p, steps) { var by = steps - (p.step || 0); return Object.assign({}, p, { step: steps, notes: (p.notes || []).map(function(n) { return Object.assign({}, n, { m: n.m + by }); }) }); }
  function _ccScoreHere() { opened++; _ccS = { sid: 's1', base: 's1', view: 'book' }; }
  function _ccPsEdit(id, at, o) { edits.push({ id: id, at: at, o: o }); _ccS.view = 'pedit'; _ccS.pd = { p: o && o.pass, scan: o && o.scan }; }
  function _ccPaint() { painted++; }
  function _ccStop() {}
  function _sbmCloseSheet() {}
  function showToast(m, k) { said.push(m); }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function _sscanKey() {}
  function _sscanDraw() { painted++; }
  function _sscanEnd() { ended++; _sscan = null; }
  function _sscanClick() {} function _sscanChange() {}
  // a very small DOM: only what mounting and parking reach for
  var BODY = [], LISTENERS = 0;
  function el(tag) {
    return { tagName: tag, id: '', className: '', innerHTML: '', style: {},
      addEventListener: function() {}, removeEventListener: function() {},
      setAttribute: function() {}, getAttribute: function() { return null; },
      querySelector: function() { return { innerHTML: '', click: function() {} }; },
      remove: function() { var i = BODY.indexOf(this); if (i >= 0) BODY.splice(i, 1); },
      contains: function() { return false; }, classList: { add: function() {}, remove: function() {} } };
  }
  var document = {
    body: { appendChild: function(n) { BODY.push(n); mounted++; return n; }, classList: { add: function() {}, remove: function() {} } },
    createElement: el,
    getElementById: function(id) { return BODY.filter(function(n) { return n.id === id; })[0] || null; },
    addEventListener: function() { LISTENERS++; }, removeEventListener: function() { LISTENERS--; }
  };
  window.document = document;
`, box);

const A = (c) => { try { return vm.runInContext(c, box); } catch (e) { return 'threw: ' + e.message; } };
// Caught, so source without these functions reports failures rather than
// crashing the run.
const SAFE = (() => { try { vm.runInContext(FNS, box); return true; } catch (e) { console.log('  (the scan editing is missing: ' + e.message + ')'); return false; } })();
const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));

// a scan as the reader leaves it: one part of 4 bars, two lines of 2 bars each
const PART = { id: 'p1', name: 'Verse 1', at: 'verse 1#1', meter: '4/4', bpm: 80, bars: 4, step: 0, from: 1, to: 4,
  notes: [{ m: 60, s: 0, d: 4, h: 'r' }, { m: 62, s: 16, d: 4, h: 'r' }, { m: 64, s: 32, d: 4, h: 'r' }, { m: 65, s: 48, d: 4, h: 'r' }],
  words: [{ t: 0, w: 'Should' }, { t: 32, w: 'auld' }], over: [{ t: 0, w: 'G' }, { t: 32, w: 'D' }], dyn: [], marks: [], rep: [], chk: [{ t: 0 }] };
const RES = () => ({ key: 'C', step: 0, meter: '4/4', bars: 4, bpm: 80, parts: [JSON.parse(JSON.stringify(PART))],
  lines: [{ from: 1, to: 2, bars: [{ no: 1, bad: true }], p: { meter: '4/4', bars: 2, notes: [], step: 0 } },
          { from: 3, to: 4, bars: [{ no: 3, bad: false }], p: { meter: '4/4', bars: 2, notes: [], step: 0 } }] });
const scan = () => A('_sscan = { sid: "s1", base: "s1", step: "check", title: "Auld Lang Syne", items: [], pics: [{ src: "a" }, { src: "b" }], res: ' + JSON.stringify(RES()) + ', to: "book", def: false, note: "" }; said = []; edits = []; opened = 0; mounted = 0; _ccS = null; STEPS = 0;');

section('1. which part a line belongs to');
scan();
check('a line inside the part', A('_sscanPartFor(_sscan.res.parts, _sscan.res.lines[0])'), 0);
check('...and the one after it', A('_sscanPartFor(_sscan.res.parts, _sscan.res.lines[1])'), 0);
check('a line of no part at all', A('_sscanPartFor(_sscan.res.parts, { from: 99, to: 99 })'), -1);
// Two parts side by side and a line that starts in the first and runs into
// the second: it belongs to the one it STARTS in.
A('var TWO = [{ from: 1, to: 2 }, { from: 3, to: 4 }];');
check('a line is matched by the bar it starts in', A('_sscanPartFor(TWO, { from: 2, to: 3 })'), 0);
check('...and one wholly in the second', A('_sscanPartFor(TWO, { from: 3, to: 4 })'), 1);
check('nothing at all', [A('_sscanPartFor([], null)'), A('_sscanPartFor(null, { from: 1 })')], [-1, -1]);

section('2. one line\u2019s bars, as a passage of its own');
scan();
const sl = J(A('_sscanSlice(_sscan.res.parts[0], 0, 1)')) || {};
check('the first two bars: their notes, counted from bar 1', [sl.bars, (sl.notes || []).map(n => [n.m, n.s])], [2, [[60, 0], [62, 16]]]);
check('...with the words and chord names of those bars', [sl.words, sl.over], [[{ t: 0, w: 'Should' }], [{ t: 0, w: 'G' }]]);
const sl2 = J(A('_sscanSlice(_sscan.res.parts[0], 2, 3)')) || {};
check('the last two: moved to start at their own bar 1', [(sl2.notes || []).map(n => [n.m, n.s]), sl2.words], [[[64, 0], [65, 16]], [{ t: 0, w: 'auld' }]]);
// A pickup is the end of a bar whose start is not there, so its notes stand
// in that end (normPass drops one with anything before it).
// The note of the later slice sits where a pickup's own would, so a slice
// that wrongly kept `pick` would keep it visibly.
A('var UP = { id: "u", meter: "4/4", bpm: 80, bars: 4, step: 0, pick: 4, marks: [], words: [], over: [], dyn: [], rep: [], notes: [{ m: 60, s: 12, d: 4, h: "r" }, { m: 62, s: 44, d: 4, h: "r" }] };');
check('a pickup belongs to the part\u2019s first bar and to no other line',
  [J(A('_sscanSlice(UP, 0, 1)')).pick, J(A('_sscanSlice(UP, 2, 3)')).pick], [4, undefined]);

section('3. the scan is parked, not thrown away');
scan();
A('_sscanMount(_sscan);');
const before = A('mounted');
A('_sscanPark();');
check('the window goes and the state is kept', [A('_sscan'), A('!!_sscanParked'), A('_sscanParked.res.parts.length')], [null, true, 1]);
check('...with its pictures, so nothing is read again', A('_sscanParked.pics.length'), 2);
check('...and its key handler let go', A('LISTENERS') <= 0, true);
check('putting it up again builds the window and draws it', [A('_sscanUnpark()'), A('!!_sscan'), A('mounted') > before], [true, true, true]);
check('nothing parked: putting it up does nothing', A('_sscanUnpark()'), false);

section('4. the hand-off to the editor');
scan();
A('STEPS = 2;');                      // the songbook sings it two semitones up
A('_sscanEditLine(0)');
check('the scan is parked and the sheet opened', [A('_sscan'), A('opened'), A('!!_sscanParked')], [null, 1, true]);
check('the editor is given the part, not the line', A('edits.length ? edits[0].o.pass.bars : 0'), 4);
check('...in the key this songbook sings', A('edits[0].o.pass.notes.map(function(n) { return n.m; })'), [62, 64, 66, 67]);
check('...and told where to put it back', J(A('edits[0].o.scan && { k: edits[0].o.scan.k, line: edits[0].o.scan.line, step: edits[0].o.scan.step }')), { k: 0, line: 0, step: 0 });
check('...with no id, since it is not the song\u2019s passage', A('edits[0].id'), null);
// The editor is a mode of the sheet page; what it does with what it is
// handed is read from its source, since running it needs the whole page.
const PSEDIT = sliceFrom(/^  function _ccPsEdit\(id, at, opts\) \{/) || '';
check('the editor edits the passage handed to it, before it looks at the song',
  /if \(opts && opts\.pass\) p = L\.normPass\(opts\.pass\);\r?\n\s*else if \(was\)/.test(PSEDIT), true);
check('...and marks it as the scan\u2019s, so the save goes back there',
  /if \(opts && opts\.scan\) \{[\s\S]{0,200}S\.pd\.scan = opts\.scan;/.test(PSEDIT), true);
scan();
A('_sscanEditLine(0); _sscan = null;');
A('_sscanParked = null; _sscan = ' + JSON.stringify(RES()).replace(/^/, '{ sid: "s1", base: "s1", step: "check", pics: [{src:"a"},{src:"b"}], res: ') + ' };');
A('_sscan.res.lines[0] = { from: 99, to: 99, bars: [], p: { meter: "4/4", bars: 1, notes: [] } }; said = [];');
A('_sscanEditLine(0)');
check('a line of no part is not opened, and says so', [A('said.length') > 0, A('!!_sscanParked')], [true, false]);

section('5. the way back');
scan();
A('STEPS = 2; _sscanEditLine(0);');
// the editor hands back a changed passage, in the shown key
A('var edited = Object.assign({}, edits[0].o.pass, { notes: edits[0].o.pass.notes.concat([{ m: 69, s: 56, d: 4, h: "r" }]), bars: 4 });');
const took = A('_sscanTookEdit({ scan: edits[0].o.scan }, _ccL().normPass(edited))');
check('it goes back into the scanned part', took, true);
check('...moved back to the sheet\u2019s own key', A('_sscanParked.res.parts[0].notes.map(function(n) { return n.m; })'), [60, 62, 64, 65, 67]);
check('...keeping which part it is, and where', J(A('(function(p) { return { id: p.id, name: p.name, at: p.at, from: p.from, to: p.to, step: p.step }; })(_sscanParked.res.parts[0])')),
  { id: 'p1', name: 'Verse 1', at: 'verse 1#1', from: 1, to: 4, step: 0 });
check('...and what was looked at is no longer marked as hard to read', J(A('_sscanParked.res.parts[0].chk')), []);
check('the lines of that part are drawn again from it', A('_sscanParked.res.lines.map(function(l) { return l.p.notes.length; })'), [2, 3]);
check('...and marked as edited', A('_sscanParked.res.lines.map(function(l) { return !!l.edited; })'), [true, true]);
check('...their bars no longer in doubt', A('_sscanParked.res.lines[0].bars.map(function(b) { return !!b.bad; })'), [false]);
check('a part that kept its bar count does not drift', A('!!_sscanParked.res.parts[0].drift'), false);
// one that gained a bar
scan();
A('_sscanEditLine(0);');
A('var grew = Object.assign({}, edits[0].o.pass, { bars: 6 });');
A('_sscanTookEdit({ scan: edits[0].o.scan }, _ccL().normPass(grew))');
check('one that gained bars is marked, since the pictures cannot follow', A('!!_sscanParked.res.parts[0].drift'), true);
check('nothing parked: the notes are not quietly dropped into nowhere',
  (() => { A('_sscanParked = null;'); return A('_sscanTookEdit({ scan: { k: 0 } }, {})'); })(), false);

section('6. the review and the wiring');
check('every line of the review offers it', /data-ssc="edit" data-i="' \+ i \+ '"/.test(SRC), true);
check('...only where the line belongs to a part', /var k = _sscanPartFor\(R\.parts, l\)[\s\S]{0,900}k > -1 \? '<button[^']*ssc-edit/.test(SRC), true);
check('...and the review routes it', /else if \(act === 'edit'\) _sscanEditLine\(i\);/.test(SRC), true);
check('an edited line is marked', /l\.edited \? ' is-edited' : ''/.test(SRC) && /l\.edited \? '<em class="ssc-ed">Edited<\/em>' : ''/.test(SRC), true);
check('a part whose bars drifted says the picture no longer lines up', /ssc-drift[\s\S]{0,260}no longer lines up with the picture/.test(SRC), true);
check('the editor says the notes are not saved yet, and where Done sends them',
  /cc-wo--scan[\s\S]{0,200}Scanned notes \\u2014 not saved yet[\s\S]{0,220}Done puts them back in the scan/.test(SRC), true);
check('...and its Save button says so too', /D\.scan \? 'Done \\u2014 back to the scan' : 'Save'/.test(SRC), true);
check('leaving the editor goes back to the review, keeping nothing',
  /if \(scan\) \{ S\.pd = null; S\.draft = null; _sbmCloseSheet\(\); if \(!_sscanUnpark\(\)\)/.test(SRC), true);
// It returns before `one`, `_ccPsWhose` and either write is ever reached.
const PSSAVE = sliceFrom(/^  function _ccPsSave\(\) \{/) || '';
check('a scan draft is never written to the database',
  /if \(D\.scan\) \{[\s\S]{0,900}_sscanUnpark\(\)[\s\S]{0,300}return Promise\.resolve\(true\);\r?\n\s*\}/.test(PSSAVE) &&
  PSSAVE.indexOf('if (D.scan) {') < PSSAVE.indexOf('_ccPsWhose(S, D)'), true);
check('...and a visit that changed nothing marks no line as edited',
  /var moved = JSON\.stringify\(L\.normPass\(Object\.assign\(\{\}, D\.p\)\)\) !== D\.scan\.shown;/.test(PSSAVE) &&
  /var took = !moved \|\| _sscanTookEdit\(D,/.test(PSSAVE), true);
check('the hint at the top says editing is here', /<b>Edit the notes<\/b> on any line puts that part on the staff/.test(SRC), true);
check('the window is mounted in one place, so it can be put up again', /function _sscanMount\(S\) \{/.test(SRC) && /_sscanMount\(S\);[\s\S]{0,180}_sscanRead\(\); \} else _sscanDraw\(\);/.test(SRC), true);
check('the styles are their own block at the top level', (() => {
  const i = SRC.indexOf('.ssc-edit {'); if (i < 0) return 'not found';
  const st = SRC.lastIndexOf('<style', i); let d = 0;
  for (const ch of SRC.slice(SRC.indexOf('>', st) + 1, i)) { if (ch === '{') d++; else if (ch === '}') d--; }
  return d;
})(), 0);

// ---- the songsheet beside the notes being put right (gotcha 241) ----
// The operator, 2026-12-30: "In editing mode, I want to be able to compare
// the original so I can refer." A scan not saved yet has the pictures of its
// lines in hand; a saved passage has them in storage, as `orig`.
section('6. the songsheet, in the editor');
{
  const g = (code) => A(code);
  // a parked scan: two lines of one part, each with its own picture
  // the device's own setting, which the strip's toggle keeps
  // the sizes as the page itself lists them, not a copy
  A((SRC.match(/^  var _CC_ZOOMS = \[[^\]]*\];/m) || ['var _CC_ZOOMS = [];'])[0]);
  A(`var _ls = {}; localStorage = { getItem: function (k) { return k in _ls ? _ls[k] : null; }, setItem: function (k, v) { _ls[k] = String(v); } };`);
  A(`_sscanParked = { pics: [{ src: 'blob:line-1' }, { src: 'blob:line-2' }],
       res: { parts: [{ from: 1, to: 8, name: 'Verse 1' }],
              lines: [{ p: {}, from: 1, to: 4, bars: [{ no: 1, a: 0, b: .24 }, { no: 2, a: .24, b: .5 }] },
                      { p: {}, from: 5, to: 8, bars: [{ no: 5, a: .02, b: .3 }] }] } };`);
  A(`var DS = { p: _ccL().normPass({ id: 'l', meter: '4/4', bars: 8, notes: [] }), cur: 0, scan: { k: 0 } };`);
  check('the first bar: the first line\u2019s picture, marked where that bar is',
    g(`(function(){ var o = _ccPsOrigLine(DS, 0); return [o.src, o.no, o.a, o.b]; })()`), ['blob:line-1', 1, 0, 0.24]);
  check('the second bar: the same picture, further along',
    g(`(function(){ var o = _ccPsOrigLine(DS, 1); return [o.src, o.no, o.a]; })()`), ['blob:line-1', 2, 0.24]);
  check('a bar on the next line: that line\u2019s picture',
    g(`(function(){ var o = _ccPsOrigLine(DS, 4); return [o.src, o.no]; })()`), ['blob:line-2', 5]);
  check('a bar no line holds: nothing', g(`_ccPsOrigLine(DS, 40)`), null);
  check('the strip names the bar it marked', /bar 2 is marked/.test(g(`(DS.cur = 16, _ccPsOrigHtml(DS))`)), true);
  check('...and carries that line\u2019s picture', /blob:line-1/.test(g(`(DS.cur = 16, _ccPsOrigHtml(DS))`)), true);
  // a bar across most of the line marks nothing: the scan placed no bar lines
  A(`_sscanParked.res.lines[0].bars = [{ no: 1, a: .02, b: .99 }];`);
  check('a bar across most of the line is not marked', /is marked/.test(g(`(DS.cur = 0, _ccPsOrigHtml(DS))`)), false);
  check('...and the picture is still shown', /blob:line-1/.test(g(`(DS.cur = 0, _ccPsOrigHtml(DS))`)), true);
  // turned off, only the way back on
  A(`_ccPsOrigSet(false);`);
  check('turned off: the picture goes, the button stays', [/<img/.test(g(`_ccPsOrigHtml(DS)`)), /Show the songsheet/.test(g(`_ccPsOrigHtml(DS)`))], [false, true]);
  A(`_ccPsOrigSet(true);`);
  // a part with no sheet behind it at all
  A(`_sscanParked = null;`);
  // where it goes on the page: read from the editor's own source, since
  // running the whole editor needs more of the page than this harness has
  const EDHTML = inFn('_ccPsEditHtml') || '';
  check('the editor puts the strip above the staff', /html \+= _ccPsOrigHtml\(D\);\r?\n\s*if \(st\) return html \+ _ccStEditHtml/.test(EDHTML), true);
  check('a part from no songsheet shows no strip',
    g(`_ccPsOrigHtml({ p: _ccL().normPass({ id: 'x', meter: '4/4', bars: 2, notes: [] }), cur: 0 })`), '');
}

// ---- 7. the songsheet's picture, zoomed (gotcha 243) ----
// The operator, 2026-12-30: "allow to zoom in and out the preview". One
// setting for both strips, kept on the device; the marks are placed by their
// share of the picture, so widening its span zooms them with it.
section('7. zooming the songsheet');
{
  const z = (code) => A(code);
  A(`_ccPfZoomSet(1);`);
  check('it starts at the whole line', z('_ccPfZoom()'), 1);
  check('...and the span wears no width', z('_ccPfZoomSpan()'), '');
  check('bigger steps up', [z('_ccPfZoomStep(1)'), z('_ccPfZoom()')], [1.5, 1.5]);
  check('...and the span is widened to match', z('_ccPfZoomSpan()'), ' class="is-zoom" style="width:150%"');
  z('_ccPfZoomStep(1); _ccPfZoomStep(1); _ccPfZoomStep(1); _ccPfZoomStep(1);');
  check('it stops at the largest', z('_ccPfZoom()'), 6);
  check('...and cannot go past it', z('_ccPfZoomStep(1)'), 6);
  check('smaller steps down', z('_ccPfZoomStep(-1)'), 4);
  check('the per-cent button goes back to the whole line', z('_ccPfZoomStep(0)'), 1);
  check('...and cannot go under it', z('_ccPfZoomStep(-1)'), 1);
  // the dispatcher reads data-v, so that is what the buttons must carry
  check('the buttons carry the value the page reads', /data-cc-act="pf-zoom" data-v="/.test(z('_ccPfZoomHtml()')), true);
  check('the buttons say the size', /<button[^>]*data-v="0"[^>]*>100%<\/button>/.test(z('_ccPfZoomHtml()')), true);
  check('...and smaller is greyed at the whole line', /data-v="-1"[^>]*disabled/.test(z('_ccPfZoomHtml()')), true);
  z('_ccPfZoomSet(6);');
  check('...and bigger is greyed at the largest', /data-v="1"[^>]*disabled/.test(z('_ccPfZoomHtml()')), true);
  // section 6 left the scan unparked; put one back for the strip itself
  A(`_sscanParked = { pics: [{ src: 'blob:line-1' }],
       res: { parts: [{ from: 1, to: 8, name: 'Verse 1' }],
              lines: [{ p: {}, from: 1, to: 4, bars: [{ no: 1, a: 0, b: .24 }] }] } };`);
  z('_ccPfZoomSet(2);');
  check('the strip carries the zoom into its picture', /<span class="is-zoom" style="width:200%"><img/.test(z('(DS.cur = 0, _ccPsOrigHtml(DS))')), true);
  check('...and its buttons', /data-cc-act="pf-zoom"/.test(z('_ccPsOrigHtml(DS)')), true);
  z('_ccPfZoomSet(1);');
  // a size nobody offers is not taken from the device
  z(`localStorage.setItem('lhc_cc_sheet_zoom', '37')`);
  check('a size the page does not offer reads as the whole line', z('_ccPfZoom()'), 1);
}

done();
