'use strict';
// Regression harness: the chord names over the written-out notes, how it is
// played (p, f, louder, softer, rit.), and a part in a key of its own
// (2026-12-24).
//
// WHY THIS EXISTS
// The operator, their songsheet beside the app's staff: "Add the chord names
// and dynamics from the PDF too". A songsheet has a name over most beats and
// a dozen marks a page, and the staff the app draws had no room kept for
// either: the names ran into each other, a line ran off the paper, and a sign
// that opened over the end of a line stopped there. The song after it goes up
// a tone, then again, and was drawn in the first key's signature all through.
//
// So this checks, by running the shipped code:
//   1. what a passage keeps, and what it refuses;
//   2. each change to it, and the marks carried when bars are put in before;
//   3. another key: the names move with the notes, spelt as that key has it;
//   4. the music's text: room for the names, the tempo written once;
//   5. where each stands on the drawn music, and nothing on top of another;
//   6. the buttons and the box under the staff.
//
// USAGE
//   node tools/score-marks-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: notes alone, no names and no marks');
  check('ABSENT: the marks laid out', /function passMarks\(geo, p\)/.test(SRC), false);
  check('ABSENT: the buttons', /function _ccMkHtml\(D\)/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const G = { window: {}, Math, Float32Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt };
vm.createContext(G);
vm.runInContext(PRE, G);
try { vm.runInContext(ENGINE, G); } catch (e) { console.log('  the engine did not run: ' + e.message); }
const C = G.window.lhcChords || {};
const J = (x) => JSON.parse(JSON.stringify(x));
const t3 = 4 / 3, A = C.passKey('A'), CK = C.passKey('C');
const P = (ns, o) => C.normPass(Object.assign({ meter: '4/4', bars: 2, notes: ns.map(n => ({ m: n[0], s: n[1], d: n[2], h: n[3] || 'r', r: n[4] || undefined })) }, o || {}));
const at = (l) => (l || []).map(x => x.t + ':' + x.w + (x.e ? '-' + x.e : '') + (x.u ? '^' : ''));
const two = (o) => C.normPass(Object.assign({ meter: '4/4', bars: 2, notes: [{ m: 72, s: 0, d: 4, h: 'r' }, { m: 74, s: 16, d: 4, h: 'r' }] }, o || {}));

section('1. what is kept');
{
  const p = T(() => two({ over: [{ t: 16, w: 'D/F#' }, { t: 0, w: ' A ' }, { t: 0, w: 'B' }, { t: 40, w: 'E' }, { t: 8, w: '' }], dyn: [{ t: 8, w: '<', e: 14 }, { t: 0, w: 'a tempo', u: 1 }, { t: 0, w: 'mp' }, { t: 0, w: 'mp' }, { t: 4, w: '>' }, { t: 24, w: '<', e: 99 }, { t: 32, w: 'f' }] }));
  check('names in order, one a moment, none past the end, none blank', at(p.over), ['0:A', '16:D/F#']);
  check('loudness first, then words; a sign has an end, inside the passage; twice is once', at(p.dyn), ['0:mp', '0:a tempo^', '8:<-14', '24:<-32']);
  check('a passage with none is as it was', T(() => ['over' in two(), 'dyn' in two(), 'key' in two()]), [false, false, false]);
  check('a key of its own is kept as a key\'s name, and nothing else is', T(() => ['Ab', 'F#m', 'H', 'A flat'].map(k => two({ key: k }).key || '-')), ['Ab', 'F#m', '-', '-']);
  check('read twice it is the same', T(() => JSON.stringify(C.normPass(J(p))) === JSON.stringify(p)), true);
  check('a mark before the first note keeps the pickup from being taken for one', T(() => { const q = C.normPass({ meter: '4/4', bars: 2, pick: 4, notes: [{ m: 72, s: 12, d: 4, h: 'r' }], over: [{ t: 4, w: 'A' }] }); return q.pick || 0; }), 0);
}

section('2. each change to it');
{
  const op = (p, o) => C.passOp(p, o).p, a = two({ over: [{ t: 0, w: 'A' }], dyn: [{ t: 0, w: 'p' }] });
  check('a name written, changed, taken out; small letters made capitals', T(() => [at(op(a, { k: 'over', t: 4, w: 'e/g#' }).over), at(op(a, { k: 'over', t: 0, w: 'F#m7' }).over), op(a, { k: 'over', t: 0, w: '  ' }).over || null]), [['0:A', '4:E/G#'], ['0:F#m7'], null]);
  check('a minor and a flat stay small', T(() => at(op(a, { k: 'over', t: 4, w: 'bbm' }).over)), ['0:A', '4:Bbm']);
  check('one loudness a moment: f in place of p; pressed again it is off', T(() => { const f = op(a, { k: 'dyn', t: 0, w: 'f' }); return [at(f.dyn), op(f, { k: 'dyn', t: 0, w: 'f' }).dyn || null]; }), [['0:f'], null]);
  check('a sign beside it, its end moved, the other sign in its place', T(() => { const h = op(a, { k: 'dyn', t: 0, w: '<', e: 16 }), l = op(h, { k: 'dyn', t: 0, w: '<', e: 8, set: true }); return [at(h.dyn), at(l.dyn), at(op(l, { k: 'dyn', t: 0, w: '>', e: 16 }).dyn)]; }), [['0:p', '0:<-16'], ['0:p', '0:<-8'], ['0:p', '0:>-16']]);
  check('words beside both; all of them taken out at once', T(() => { const w = op(a, { k: 'dyn', t: 0, w: 'rit.' }); return [at(w.dyn), op(w, { k: 'dyn', t: 0, off: true }).dyn || null]; }), [['0:p', '0:rit.'], null]);
  const b = two({ over: [{ t: 0, w: 'A' }, { t: 16, w: 'D' }], dyn: [{ t: 8, w: '<', e: 20 }] });
  const front = T(() => { const q = op(two({ over: [{ t: 0, w: 'A' }, { t: 16, w: 'D' }], dyn: [{ t: 8, w: '<', e: 20 }] }), { k: 'pick', n: 4 }); return [q.pick, q.bars, q.notes.map(n => n.s), at(q.over), at(q.dyn)]; });
  check('a pickup put in front: the names and signs go along with their notes', front, [4, 3, [16, 32], ['16:A', '32:D'], ['24:<-36']]);
  check('written again from the plain chords: the old marks go with the old notes', T(() => { const f = op(b, { k: 'fill', notes: [{ m: 60, s: 0, d: 4, h: 'r' }], bars: 1 }); return ['over' in f, 'dyn' in f]; }), [false, false]);
  check('another key signature: the notes where they were, their spelling let go', T(() => { const k = op(two({ notes: [{ m: 70, s: 0, d: 4, h: 'r', r: 1 }] }), { k: 'key', key: 'Ab' }); return [k.key, k.notes.map(n => n.m + (n.r ? 'r' : '')), op(k, { k: 'key', key: '' }).key || null]; }), ['Ab', ['70'], null]);
}

section('3. sung in another key');
{
  const mv = (w, by, k) => T(() => C.passChordMove(w, by, C.passKey(k)));
  check('a name moves, spelt as the key has it', [mv('A', 2, 'B'), mv('F#m7', 1, 'Bb'), mv('Bb', 2, 'C'), mv('(E7)', -2, 'G')], ['B', 'Gm7', 'C', '(D7)']);
  check('its bass keeps its letter from the root', [mv('E/G#', 2, 'B'), mv('Db/F', 1, 'F'), mv('D/F#', 1, 'Eb'), mv('Cm/Eb', 2, 'D')], ['F#/A#', 'D/F#', 'Eb/G', 'Dm/F']);
  check('no move is no change', mv('Cb/Eb', 12, 'C'), 'Cb/Eb');
  check('a part\'s own key moves with the song', T(() => [C.passKeyMove('Ab', 2), C.passKeyMove('Em', 3), C.passKeyMove('G', 0)].map(k => C.passKey(k).abc)), T(() => ['Bb', 'Gm', 'G'].map(k => C.passKey(k).abc)));
  check('as a songsheet prints it', T(() => [C.passChordWords('Bb/D'), C.passChordWords('F#m7(b5)'), C.passChordWords('D6(9)')]), ['B\u266d/D', 'F\u266fm7(\u266d5)', 'D6/9']);
}

section('4. the music\'s text');
{
  const o = { slot: 0, per: 2 }, plain = T(() => C.passAbc(two(), 0, 'C', o)), named = T(() => C.passAbc(two({ over: [{ t: 0, w: 'Amaj7/C#' }, { t: 6, w: 'D' }] }), 0, 'C', o)), loud = T(() => C.passAbc(two({ dyn: [{ t: 0, w: 'f' }] }), 0, 'C', o)), over = T(() => C.passAbc(two({ dyn: [{ t: 0, w: 'Freely', u: 1 }] }), 0, 'C', o));
  check('a name has a place of its own across, as wide as it is', [/\nV:S[^\n]*\nB6 B8 /.test(named.abc), /\nw: Amaj7\/C#i+ Di+/.test(named.abc), /\nw:/.test(plain.abc)], [true, true, false]);
  check('the tempo is written once: by the page when there is a row over the staff', [/\nQ:/.test(plain.abc), /\nQ:/.test(named.abc), /\nQ:/.test(loud.abc), /\nQ:/.test(over.abc)], [true, false, true, false]);
  check('a row between the staves for how it is played, none for a name over them', [plain.row, named.row, loud.row, over.row], [false, false, true, false]);
  check('which rows there are, so the page is drawn again when one comes', [plain.rows, named.rows, over.rows], ['', 'o', 'e']);
  const names = (n) => Array.from({ length: n * 4 }, (_, i) => ({ t: i * 16 / n, w: 'F#m7(b5)' }));
  check('fewer bars a line where the names need it', T(() => [C.passPer('4/4', 4, 780, null, []), C.passPer('4/4', 4, 780, null, names(4))]), [4, 2]);
}

section('5. where each stands');
{
  const G2 = () => ({ u: 4, sys: [{ x0: 10, x1: 400, r: 100, l: 200, o: 40, e: 25, d: 150, t1: 16, slots: [0, 4, 8, 12].map((t, i) => ({ t: t, x: 60 + i * 80 })) }, { x0: 10, x1: 400, r: 400, l: 500, o: 340, e: 325, d: 450, t1: 32, slots: [16, 20, 24, 28].map((t, i) => ({ t: t, x: 60 + i * 80 })) }],
    at: [[0, 4, 8, 12].map((t, i) => ({ t: t, x: 60 + i * 80 })), [16, 20, 24, 28].map((t, i) => ({ t: t, x: 60 + i * 80 }))] });
  const X = (t) => T(() => { const a = C.markX(G2(), t); return a && [a.sys, +a.x.toFixed(1)]; });
  check('on its beat; between two; on the next line; past the last note, inside its bar', [X(4), X(6), X(16), X(14)], [[0, 140], [0, 180], [1, 60], [0, 343]]);
  const M = (p) => T(() => C.passMarks(G2(), two(p)));
  const crowd = M({ over: [{ t: 0, w: 'A' }, { t: 2, w: 'F#m7(b5)/E' }, { t: 4, w: 'D' }, { t: 8, w: 'E7' }] }).over;
  check('a long name is set smaller, to end where the next begins; the others are not', [crowd.map(m => m.k < 1), crowd.every((m, i) => !crowd[i + 1] || m.k <= 0.681 || m.x1 <= crowd[i + 1].x - 2)], [[false, true, false, false], true]);
  const hp = M({ dyn: [{ t: 12, w: '<', e: 24 }] }).dyn;
  check('a sign over the end of a line goes on at the next, as open as it had come to be', hp.map(m => [m.sys, +m.a.toFixed(2), +m.z.toFixed(2)]), [[0, 0, 0.33], [1, 0.33, 1]]);
  check('...and one dying away closes', M({ dyn: [{ t: 0, w: '>', e: 12 }] }).dyn.map(m => [m.a, m.z]), [[1, 0]]);
  const f = M({ dyn: [{ t: 0, w: 'mf' }, { t: 0, w: '<', e: 8 }, { t: 8, w: 'ff' }] }).dyn, sign = f.filter(m => m.x0 != null)[0], w = f.filter(m => m.x0 == null);
  check('it gives way to the letters at both ends', [w.length, sign.x0 >= w[0].x1, sign.x1 <= w[1].x], [2, true, true]);
  const g = G2(); g.tempo = 120;
  check('words over the staff begin after the tempo', T(() => C.passMarks(g, two({ dyn: [{ t: 0, w: 'Freely', u: 1 }] })).up[0].x >= 120), true);
  const hit = (x, y) => T(() => { const q = G2(); q.marks = C.passMarks(q, two({ over: [{ t: 4, w: 'Bbmaj7' }], dyn: [{ t: 8, w: 'p' }] })); const r = C.markAt(q, x, y); return r && [r.mark, r.t, r.has]; });
  check('pressed: the name there, the nearest beat of its row, the marks\' row, nothing elsewhere', [hit(150, 38), hit(66, 38), hit(222, 150), hit(222, 100)], [['over', 4, true], ['over', 0, false], ['dyn', 8, true], null]);
}

// ---- the box under the staff, run with what it reads stood in ----
const FNS = ['_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStMarksHtml', '_ccStMarks', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccPsShown', '_ccPsSig', '_ccPsRedraw'];
const line = (re, or) => (SRC.match(re) || [or])[0];
const E = { Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, RegExp, painted: 0, window: { lhcChords: C }, escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') };
vm.createContext(E);
vm.runInContext(`
  var _ccS = null; function _ccL() { return window.lhcChords; } function _ccPaint() { painted++; } function _ccPsKeyName() { return 'F'; }
  function _ccStNote() { return '<i/>'; } function _ccStPlace(D, t) { return 'bar ' + (Math.floor(t / 16) + 1) + ', on ' + (t % 16 / 4 + 1); }
  function _ccPsDo(o) { var S = _ccS; S.pd.hist.push(JSON.stringify(S.pd.p)); S.pd.p = _ccL().passOp(S.pd.p, o).p; S.draft.dirty = true; painted++; }
  var document = { querySelector: function() { return null; } };
` + line(/  var _CC_MK_DYN = [^\n]*/, '') + '\n' + line(/  var _CC_MK_SAID = [^\n]*/, '') + '\n' + FNS.map(n => fnOrStub(n)).join('\n'), E);
const R = (code) => T(() => vm.runInContext(code, E));
const start = (p, o) => { E.P0 = J(two(p)); E.O = o || {}; R(`_ccS = { draft: { dirty: false }, pd: Object.assign({ p: P0, cur: 0, sel: -1, many: null, wsel: null, mk: '', hist: [], fut: [], grid: 2, on: 'staff' }, O) }; painted = 0;`); };
const over = () => at(R('JSON.parse(JSON.stringify(_ccS.pd.p.over || []))')), dyn = () => at(R('JSON.parse(JSON.stringify(_ccS.pd.p.dyn || []))'));

section('6. the box under the staff');
{
  start({}, { sel: 1 });
  R(`_ccMkDo('ps-mkopen', 'over', 0)`);
  check('opened from a chosen note: at that note, the note let go, the box ready to type in', R('[_ccS.pd.mk, _ccS.pd.cur, _ccS.pd.sel, _ccS.wfocus]'), ['over', 16, -1, true]);
  R(`_ccMkType('b'); _ccMkType('bb'); _ccMkType('bbm7')`);
  check('typed, it is on the page at once, and one Undo', [over(), R('_ccS.pd.hist.length'), R('_ccS.draft.dirty')], [['16:Bbm7'], 1, true]);
  start({ over: [{ t: 2, w: 'D' }] }); R(`_ccMkOpen('over', 0, true); _ccMkNext()`);
  check('Next: the next beat, or a name that comes sooner', [R('_ccS.pd.cur'), R('_ccMkNext(); _ccS.pd.cur')], [2, 4]);
  R('_ccS.pd.cur = 28; _ccMkNext()');
  check('...and past the last beat it is done', R('_ccS.pd.mk'), '');
  start({ dyn: [{ t: 24, w: 'f' }] }, { mk: 'dyn', cur: 4 });
  R(`_ccMkDo('ps-mkdyn', '<', 0)`);
  check('a sign goes to the bar\'s end, or on to the next loudness when that is near', [dyn(), (start({ dyn: [{ t: 12, w: 'f' }] }, { mk: 'dyn', cur: 4 }), R(`_ccMkDo('ps-mkdyn', '<', 0)`), dyn())], [['4:<-24', '24:f'], ['4:<-12', '12:f']]);
  R(`_ccMkDo('ps-mktill', '', 1)`); const longer = dyn()[0]; for (let i = 0; i < 9; i++) R(`_ccMkDo('ps-mktill', '', -1)`);
  check('its end moved by a place; never back over its start', [longer, dyn()[0]], ['4:<-14', '4:<-6']);
  const h = R('_ccMkHtml(_ccS.pd)');
  check('the buttons say what is there, and what each is in words', [/data-v="&lt;" aria-pressed="true" title="Getting louder"/.test(h), /data-v="mf" aria-pressed="false" title="Fairly loud"/.test(h), /until bar 1, on 2.5/.test(h)], [true, true, true]);
  start({ over: [{ t: 0, w: '<b>"' }] }, { mk: 'over' });
  check('a name is written as words, never as markup', [/<b>/.test(R('_ccMkHtml(_ccS.pd)').replace(/<b class/g, '')), /&lt;b&gt;/.test(R('_ccMkHtml(_ccS.pd)'))], [false, true]);
  start({}, { mk: 'dyn', sel: 0 }); R('_ccPsRedraw()');
  check('a note chosen: its buttons take the place of these', R('_ccS.pd.mk'), '');
  E.PASS = J(two({ key: 'Ab', over: [{ t: 0, w: 'Eb/G' }] }));
  check('a part in its own key, the song sung a tone up: its key and its names go too', R(`[_ccL().passKey(_ccPsKeyOf(PASS, {}, 2)).abc, _ccPsShown(PASS, 2, _ccL().passKey(_ccPsKeyOf(PASS, {}, 2))).over[0].w, _ccPsKeyOf({}, {}, 0)]`), ['Bb', 'F/A', 'F']);
  check('the keys to choose from: the song\'s first, its own chosen', [/^<option value="">F, the song\u2019s<\/option>/.test(R('_ccPsKeysHtml(PASS, {})')), /<option value="Ab" selected>A\u266d<\/option>/.test(R('_ccPsKeysHtml(PASS, {})'))], [true, true]);
  check('a name or a mark is a change to be saved', R(`[_ccPsSig(PASS) === _ccPsSig(Object.assign({}, PASS, { over: undefined })), _ccPsSig({ notes: [], meter: '4/4' }) === JSON.stringify([[], [], '4/4'])]`), [false, true]);
  E.GEO = { u: 4, tempo: 90, sys: [{ x0: 10, x1: 400, r: 100, l: 200, o: 40, e: 25, d: 150, t1: 32, slots: [] }], at: [[{ t: 0, x: 60 }, { t: 16, x: 230 }]] };
  E.PASS = J(two({ bpm: 72, over: [{ t: 0, w: 'F<' }], dyn: [{ t: 0, w: 'mp' }, { t: 0, w: 'Freely', u: 1 }, { t: 2, w: '<', e: 16 }] }));
  const s = R('_ccStMarksHtml(GEO, PASS)') || '';
  check('drawn: the tempo, the name, the letters, the words, the sign', [/= 72<\/text>/.test(s), /class="cc-st-ch"[^>]*y="40"[^>]*>F&lt;<\/text>/.test(s), /class="cc-st-dy"[^>]*>mp</.test(s), /class="cc-st-dw"[^>]*y="25"[^>]*>Freely</.test(s), /class="cc-st-hp"/.test(s)], [true, true, true, true, true]);
}

section('7. the wiring');
{
  const draw = fnSrc('_ccStDraw') || '', geo = fnSrc('_ccStGeo') || '', up = fnSrc('_ccStUp') || '', act = fnSrc('_ccPsAct') || '', key = fnSrc('_ccPsKey') || '', read = fnSrc('_ccStReadPaint') || '', names = fnSrc('_ccStNamesHtml') || '';
  check('a line that runs past the paper: fewer bars, else smaller, never cut off', [/while \(out > \(A\.tight \? 1\.05 : 1\.24\) && A\.fewer && tries\+\+ < 7\) \{ less = A\.fewer\(\);/.test(draw), /if \(out > 1\.03\) \{ A\.k = A\.k \/ out; tune = draw\(A\.abc\); \}/.test(draw)], [true, true]);
  check('the rows move up with their line when the lines close up', /\['r', 'l', 'b', 'w', 'm', 'd', 'o', 'e', 'v'\]\.forEach/.test(geo), true);
  check('they show wherever the music is read, and the guessed names stand down', [/_ccStMarksHtml\(geo, A\.p\)/.test(read), /if \(name && !\(p\.over && p\.over\.length\)\)/.test(names)], [true, true]);
  check('pressed on the page, the buttons, the keys', [/if \(mode === 'line' && P\.from\.mark\)/.test(up), /D && _ccMkDo\(act, v, \+\(b\.getAttribute\('data-d'\) \|\| 0\)\)/.test(act), /mkin === 'ps-over' \|\| mkin === 'ps-dynw'/.test(key)], [true, true, true]);
  check('two buttons under the staff, the Key among the settings', [/data-cc-act="ps-mkopen" data-v="over"/.test(SRC), /data-cc-act="ps-mkopen" data-v="dyn"/.test(SRC), /data-cc-in="ps-key"/.test(SRC)], [true, true, true]);
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
