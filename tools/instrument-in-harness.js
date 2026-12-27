'use strict';
// Regression harness: an instrument played into a passage, and the notes'
// names on the music (2026-12-24).
//
// WHY THIS EXISTS
// The operator: "Tapping on a note/chord in the sheet will reveal the name of
// the notes, and tapping again will make the labels disappear until tapped
// again", and "I wonder if there's a way for an instrument to be connected to
// the device and the app can detect the notes/chords from the guitar or
// digital piano". A digital piano says its keys (Web MIDI); anything else is
// heard by the microphone. Hearing is measured, not assumed: strings are made
// here (plucked, a little out of tune, through a phone's microphone, in a
// room's noise) and the listener has to name them.
//
// So this checks, by running the shipped code:
//   1. chords and notes heard on a guitar and a piano; noise is not a note;
//   2. when to listen, and a piano's keys gathered a chord at a time;
//   3. a chord named from its notes, and spelt as the chord is;
//   4. what is played goes in place of what that hand had, and no more;
//   5. the names on the music: which, where, shown and taken away by a tap;
//   6. a piano connected, missing, refused; the microphone, asked about
//      before it is written, and let go;
//   7. the wiring.
//
// USAGE
//   node tools/instrument-in-harness.js [path/to/file.html] [--expect-broken]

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
const iife = (name) => { const at = new RegExp('window\\.' + name + ' = \\(function[^\\n]*\\{').exec(SRC), i = at ? at.index : -1; const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); };

if (EXPECT_BROKEN) {
  section('negative control: nothing can be played in');
  check('ABSENT: the listener', /window\.lhcHear = \(function\(\) \{/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const G = { window: {}, Math, Float32Array, Float64Array, Date, JSON, String, Number, Object, Array, isFinite, RegExp, parseInt };
vm.createContext(G);
vm.runInContext(PRE, G);
['lhcChords', 'lhcHear'].forEach(n => { try { vm.runInContext(iife(n), G); } catch (e) { console.log('  ' + n + ' did not run: ' + e.message); } });
const C = G.window.lhcChords || {}, H = G.window.lhcHear || {};
const J = (x) => JSON.parse(JSON.stringify(x));

// ---- an instrument in a room, made here ----
const sr = 48000, N = 16384;
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gs = () => rnd() + rnd() + rnd() + rnd() - 2;
let flat = 0; // how far the whole instrument is out of tune, in semitones
function string(kind, m) {
  const n = Math.round(sr * 0.42), x = new Float64Array(n), f0 = 440 * Math.pow(2, (m - 69 + flat + gs() * 0.05) / 12), B = kind === 'guitar' ? 5e-5 : 2e-4 * Math.pow(2, (m - 60) / 12), beta = 0.12 + rnd() * 0.15;
  for (let h = 1; h <= 20; h++) {
    const f = f0 * h * Math.sqrt(1 + B * h * h); if (f > 6000) break;
    let a = (kind === 'guitar' ? Math.abs(Math.sin(Math.PI * h * beta)) / Math.pow(h, 1.05) : 1 / Math.pow(h, 1.25 + rnd() * 0.5)) * (0.7 + 0.6 * rnd());
    const w = 2 * Math.PI * f / sr, d = Math.exp(-1 / (sr * 1.7 / (1 + 0.35 * h)));
    // a turning phasor: thirty times faster than a sine a sample
    let p = rnd() * 6.283, re = a * Math.cos(p), im = a * Math.sin(p); const c = Math.cos(w) * d, s = Math.sin(w) * d;
    for (let k = 0; k < n; k++) { x[k] += im; const t = re * c - im * s; im = re * s + im * c; re = t; }
  }
  return x;
}
function sound(kind, ms, noise) {
  const n = Math.round(sr * 0.42), x = new Float64Array(n), out = new Float32Array(n), a = Math.exp(-2 * Math.PI * 110 / sr);
  ms.forEach((m, q) => { const s = string(kind, m), at = Math.round(kind === 'guitar' ? 0.013 * q * sr : 100 * rnd()), g = 0.55 + rnd() * 0.7; for (let k = at; k < n; k++) x[k] += s[k - at] * g; });
  let pk = 1e-9, y0 = 0, x0 = 0, lp = 0; for (const v of x) pk = Math.max(pk, Math.abs(v));
  for (let k = 0; k < n; k++) { const y = a * (y0 + x[k] - x0); x0 = x[k]; y0 = y; lp = 0.995 * lp + 0.005 * gs(); out[k] = (ms.length ? y / pk : 0) + noise * (gs() * 0.5 + lp * 6); }
  return out.slice(n - N);
}
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nameIs = (g) => (g.root == null ? '' : ROOTS[g.root] + g.kind);

section('1. heard');
{
  const names = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Em', 'Dm', 'F#m', 'Gm', 'G7', 'D7', 'Asus4', 'Dsus2'];
  ['guitar', 'piano'].forEach(kind => {
    const wrong = [], letters = [];
    names.forEach(n => {
      const ms = kind === 'guitar' ? C.fretNotes(C.guitarShape(n)) : C.voicing(n), g = T(() => H.hear(sound(kind, ms, 0.02), sr));
      if (!g.notes || !C.same(nameIs(g), n)) wrong.push(n + '>' + (g.notes ? nameIs(g) : g));
      const pcs = (a) => [...new Set((a || []).map(m => m % 12))].sort((x, y) => x - y).join();
      if (pcs(g.notes) !== pcs(ms)) letters.push(n);
    });
    check(kind + ': a strum or a chord named (one in sixteen may miss)', wrong.length <= 1 ? true : wrong, true);
    check('...the letters of its notes right', letters.length <= 1 ? true : letters, true);
  });
  const ones = []; for (let m = 40; m <= 84; m += 4) ['guitar', 'piano'].forEach(k => { const g = T(() => H.hear(sound(k, [m], 0.02), sr)); if (!g.notes || g.notes.join() !== String(m)) ones.push(k + m + '>' + (g.notes || g)); });
  check('one note is that note, not its overtones, low E to high C', ones, []);
  const exact = names.filter(n => { const ms = C.voicing(n), g = T(() => H.hear(sound('piano', ms, 0.01), sr)); return g.notes && g.notes.join() === ms.join(); }).length;
  check('a piano\'s every note, most of the time', exact >= 12 ? true : exact, true);
  flat = -0.38;
  const off = ['C', 'Em', 'G7', 'Bb', 'Asus4', 'F#m'].filter(n => { const g = T(() => H.hear(sound('guitar', C.fretNotes(C.guitarShape(n)), 0.02), sr)); return !g.notes || !C.same(nameIs(g), n); });
  flat = 0;
  check('a guitar tuned to itself, a good way flat, is heard as it is fretted', off, []);
  const none = []; for (let k = 0; k < 8; k++) { const g = T(() => H.hear(sound('guitar', [], 0.3), sr)); if (!g.notes || g.notes.length) none.push(g); }
  check('a room\'s noise is no note; nor is silence', [none.length, T(() => H.hear(new Float32Array(N), sr).notes.length)], [0, 0]);
  const Am = sound('guitar', [45, 52, 57, 60, 64], 0.02), plain = T(() => H.hear(Am, sr)), known = T(() => H.hear(Am, sr, { known: { '9:0,3,7': true } }));
  check('the song\'s own chords are likelier', T(() => known.sure > plain.sure && nameIs(known) === 'Am'), true);
}

section('2. when to listen, and a piano\'s keys');
{
  const feed = (wait, list) => { const e = H.ear(wait); return list.filter(([v, ms]) => e(v, ms)).map(x => x[1]); };
  const run = (f) => Array.from({ length: 40 }, (_, i) => [f(i * 25), i * 25]);
  check('a strike, then long enough for it to fill what is weighed; once', T(() => feed(300, run(t => (t < 200 ? 0.002 : 0.1 * Math.exp(-(t - 200) / 900))))), [500]);
  check('a chord rolled starts it again', T(() => feed(300, run(t => (t < 200 ? 0.002 : t < 425 ? 0.05 : 0.2)))), [725]);
  check('quiet, or steady, is no strike', T(() => [feed(300, run(() => 0.006)).length, feed(300, run(t => 0.02 + t / 1e6)).length]), [0, 1]);
  const got = [], live = [], key = T(() => H.gather(ms => got.push(ms.join(' ')), ms => live.push(ms.join(' ')))), on = (m) => key([0x90, m, 80]), off = (m) => key([0x80, m, 0]);
  T(() => { on(60); on(64); on(67); off(64); off(60); });
  check('the notes down together, shown as they go down', [live, got], [['60', '60 64', '60 64 67'], []]);
  T(() => off(67));
  check('...done when all are let go', got, ['60 64 67']);
  T(() => { got.length = 0; on(48); on(60); off(60); on(62); key([0x91, 62, 0]); off(48); });
  check('played on with no gap: the next note after one is let go begins the next (a note at no speed is let go)', got, ['48 60', '62']);
  T(() => { got.length = 0; key([0xb0, 64, 127]); key([0xf8]); key(null); });
  check('the pedal, and a clock, are not notes', got, []);
}

section('3. named, and spelt');
{
  const n = (ms, f) => T(() => C.nameOf(ms, f));
  check('the root lowest; an inversion over its bass', [n([48, 52, 55]), n([52, 55, 60]), n([45, 48, 52, 55]), n([43, 47, 50, 53])], ['C', 'C/E', 'Am7', 'G7']);
  check('a plain chord over a bass that is no part of it', [n([48, 58, 62, 65], true), n([53, 55, 59, 62]), n([50, 55, 59, 62])], ['Bb/C', 'G/F', 'G/D']);
  check('with its fifth left out; in flats where asked', [n([43, 47, 53]), n([58, 62, 65], true), n([58, 62, 65])], ['G7', 'Bb', 'A#']);
  check('...its lowest note its root before any other', n([48, 52, 55, 57]), 'C6');
  check('two notes, no chord anybody plays, a chord with no third: no name', [n([48, 55]), n([48, 49, 50, 51]), n([]), n([48, 55, 58])], ['', '', '', '']);
  const sg = (name, key, ms) => T(() => { const f = C.chordSigns(name, C.passKey(key)); return ms.map(m => C.passName(m, C.passKey(key), f(m)).replace(/\d/, '')); });
  check('an A in F has a C sharp; an E7 a G sharp; a Bb7 its own flats', [sg('A', 'F', [57, 61, 64]), sg('E7', 'F', [52, 56, 59, 62]), sg('Bb7', 'F', [58, 62, 65, 68])], [['A', 'C#', 'E'], ['E', 'G#', 'B', 'D'], ['Bb', 'D', 'F', 'Ab']]);
  check('a diminished seventh, an augmented fifth', [sg('Bdim7', 'C', [59, 62, 65, 68]), sg('Caug', 'C', [60, 64, 68])], [['B', 'D', 'F', 'Ab'], ['C', 'E', 'G#']]);
  check('a name nobody can read: as the key has it', sg('', 'F', [61]), ['Db']);
  const f = T(() => J(C.passFill([{ notes: [45, 57, 61, 64], name: 'A' }], { meter: '4/4', key: 'F', dflt: C.playDefault({ beats: 4 }) }).notes));
  check('a passage filled in is spelt so', T(() => f.filter(x => x.m === 61).map(x => x.r)), [1]);
}

section('4. what is played goes in');
{
  const P = { meter: '4/4', bars: 2, notes: [{ m: 41, s: 0, d: 8, h: 'l' }, { m: 57, s: 0, d: 4, h: 'r' }, { m: 60, s: 4, d: 4, h: 'r' }, { m: 62, s: 8, d: 4, h: 'r' }] };
  const op = (o) => T(() => C.passOp(P, Object.assign({ k: 'played' }, o)).p.notes.map(n => n.m + '@' + n.s + 'x' + n.d + n.h + (n.r ? 'r' + n.r : '')));
  check('in place of what that hand had there, the other hand left', op({ s: 4, d: 4, ms: [65, 69], hs: ['r', 'r'] }), ['41@0x8l', '57@0x4r', '65@4x4r', '69@4x4r', '62@8x4r']);
  check('...all it covers; a note still held ends where it is struck', op({ s: 4, d: 8, ms: [43], hs: ['l'] }), ['41@0x4l', '57@0x4r', '43@4x8l', '60@4x4r', '62@8x4r']);
  check('spelt as the chord is; past the last bar the passage grows', [op({ s: 0, d: 4, ms: [61], hs: ['r'], rs: [1] })[1], T(() => C.passOp(P, { k: 'played', s: 32, d: 4, ms: [60], hs: ['r'] }).p.bars)], ['61@0x4rr1', 3]);
  check('the hands: a chord as its picture, one note or two by where they lie', T(() => [C.playedHands([41, 57, 60, 65]).join(''), C.playedHands([48, 55]).join(''), C.playedHands([72]).join('')]), ['lrrr', 'll', 'r']);
  check('the finest place anything stands at', T(() => [C.passGrain({ notes: [] }), C.passGrain({ notes: [{ s: 0, d: 4 }, { s: 2, d: 4 }] }), C.passGrain({ notes: [{ s: 0, d: 3 }] })]), [4, 2, 1]);
}

// ---- the editor and the page, run with what they read stood in ----
const FNS = ['_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccLsOn', '_ccLsLayHtml', '_ccStBarNos', '_ccStSeeHtml', '_ccPsTri', '_ccPsStep', '_ccPsTriBtn', '_ccPsPicks', '_ccPsBarAt', '_ccPsAbc', '_ccPsKeyOf', '_ccPsKeysHtml', '_ccPsShown', '_ccStMarksHtml', '_ccStMarks', '_ccMkOver', '_ccMkDyns', '_ccMkOpen', '_ccMkType', '_ccMkNext', '_ccMkDo', '_ccMkHtml', '_ccStSep', '_ascBtn', '_ccStMany', '_ccStChosen', '_ccStChoose', '_ccStLenOf', '_ccStCount', '_ccStDv', '_ccStMovedAll', '_ccStGhostAll', '_ccStTipHtml', '_ccStPlace', '_ccStHover', '_ccStBoxHtml', '_ccStPt', '_ccStEdge', '_ccStDo', '_ccStChosenHtml', '_ccStSelTip', '_ccStMode', '_ccStPicked', '_ccPsSound', '_ccScStripHtml', '_ccScWords', '_ccPsMine', '_ccPsSecName', '_ccPsLen', '_ccPsDo', '_ccPsKey', '_ccStPick', '_ccStNamesHtml', '_ccStWordsHtml', '_ccStReadPaint', '_ccStMoment', '_ccStTap', '_ccNames', '_ccNamesPut', '_ccNamesBtn', '_ccPsAct', '_ccStOv',
  '_ccInsStop', '_ccInsPaint', '_ccInsNames', '_ccInsHtml', '_ccInsOpen', '_ccInsMidi', '_ccInsMic', '_ccInsKnown', '_ccInsPut', '_ccInsTake', '_ccInsAct', '_ccInsBtn', '_ccStSlidesHtml', '_ccInsTall', '_ccInsHalt', '_ccInsKey', '_ccInsPhrase', '_ccInsPhraseHtml', '_ccInsTapReady'];
const VARS = [(SRC.match(/  var _CC_NM_KEY = [^\n]*/) || ['var _CC_NM_KEY = "", _ccNmMem = null;'])[0], (SRC.match(/  var _ccIns = null[^\n]*/) || ['var _ccIns = null, _ccInsAuto = false;'])[0]];
const store = {}, E = {
  Math, JSON, String, Number, Object, Array, Map, Set, Float32Array, isFinite, parseInt, parseFloat, Date: { now: () => E.NOW }, Promise, RegExp, console, NOW: 1000,
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  navigator: {}, painted: 0, heard: [], timers: [], every: [], toasts: [],
};
E.window = { lhcChords: C, lhcHear: Object.assign({}, H), lhcVoiceRec: null, lhcRecAudio: null };
vm.createContext(E);
vm.runInContext(`
  var _ccS = null, _ccNow = '';
  function _ccL() { return window.lhcChords; }
  function _ccSongOf() { return { id: 's1' }; }
  function _ccSteps() { return 0; }
  function _ccShown(c) { return c; }
  function _ccSpotsOf() { return [{ tokens: [{ chord: 'A' }, { chord: 'Bm' }, { chord: '?' }] }]; }
  function _ccPaint() { painted++; }
  function _ccPsRedraw() { painted++; }
  function _ccPsHear(ms) { heard.push(ms.join('+')); }
  function _ccStop() {}
  function _ccCtx() { return CTX; }
  function showToast(m) { toasts.push(m); }
  function setTimeout(f, ms) { timers.push(f); return timers.length; }
  function clearTimeout() {}
  function setInterval(f) { every.push(f); return every.length; }
  function clearInterval(i) { every[i - 1] = null; }
  var ROW = { innerHTML: '', classList: { toggle: function() {} } }, OV = { innerHTML: '', setAttribute: function() {}, getBoundingClientRect: function() { return { left: 0, top: 0, width: 400, height: 300 }; } };
  var PH = { __A: null, __map: null, querySelector: function(q) { return q === '.cc-st-ov' ? OV : { getAttribute: function() { return '400'; } }; } };
  var document = { querySelector: function(q) { return /data-cc-ins/.test(q) ? ROW : null; } };
` + VARS.join('\n') + '\n' + FNS.map(fnOrStub).join('\n'), E);
const R = (code) => T(() => vm.runInContext(code, E));

section('5. the names on the music');
{
  const u = 4, K = T(() => C.passKey('F'));
  const P = { meter: '4/4', bars: 1, notes: [{ m: 41, s: 0, d: 4, h: 'l' }, { m: 57, s: 0, d: 4, h: 'r' }, { m: 60, s: 0, d: 4, h: 'r' }, { m: 65, s: 0, d: 4, h: 'r' }, { m: 70, s: 8, d: 4, h: 'r' }] };
  const y = (h, step) => (h === 'r' ? 100 : 200) - (step - (h === 'r' ? 28 : 16)) * u;
  E.P = P; E.K = K;
  E.GEO = { u: u, W: 400, H: 300, y0: 0, sys: [{ r: 100, l: 200, b: 250, slots: [] }], words: [], heads: P.notes.map((n, i) => ({ i: i, t: n.s, sys: 0, h: n.h, x: n.s ? 220 : 100, y: y(n.h, C.passStep(n.m, K, n.r)) })) };
  const names = (on) => { E.ON = on; const h = R('_ccStNamesHtml(GEO, P, K, true, ON)') || ''; return { each: (h.match(/<text x="[^"]*" y="[^"]*">([^<]+)</g) || []).map(s => s.replace(/^.*>([^<]+)<$/, '$1')), chord: (h.match(/cc-st-nc"[^>]*>([^<]+)</) || [])[1] || '', html: h }; };
  const all = names(() => true), one = names(t => t === 8);
  check('each note by its letter, no octave, a flat as a flat; each hand\'s its own', [all.each, (all.html.match(/is-lh/g) || []).length], [['A', 'C', 'F', 'F', 'B\u266d'], 1]);
  check('...the chord named over them; a note by itself is no chord', [all.chord, one.chord, one.each], ['F', '', ['B\u266d']]);
  const ys = T(() => (all.html.match(/is-rh"><rect x="[^"]*" y="([^"]*)"/g) || []).slice(0, 3).map(s => +s.match(/y="([^"]*)"/)[1]));
  check('...none on another, from the lowest up', T(() => ys[0] - ys[1] >= 10.2 && ys[1] - ys[2] >= 10.2), true);
  E.GEO.heads.push({ i: 4, t: 12, sys: 0, h: 'r', x: 300, y: 60 });
  check('a note tied on is not named again', names(() => true).each.length, 5);
  E.GEO.heads.pop();
  E.P2 = { meter: '4/4', bars: 1, notes: [{ m: 54, s: 0, d: 4, h: 'l', r: 1 }, { m: 58, s: 0, d: 4, h: 'l', r: 1 }, { m: 61, s: 0, d: 4, h: 'r', r: 1 }] };
  E.GEO2 = Object.assign({}, E.GEO, { heads: E.P2.notes.map((n, i) => ({ i: i, t: 0, sys: 0, h: n.h, x: 100, y: 150 - i * 8 })) });
  check('...named as its notes are written, whatever the key leans to', T(() => (R('_ccStNamesHtml(GEO2, P2, K, true, function() { return true; })').match(/cc-st-nc"[^>]*>([^<]+)</) || [])[1]), 'F#');
  // on a page to be read
  R(`_ccS = { view: 'pass', named: {} }; PH.__map = GEO; PH.__A = { read: true, p: P, key: K, words: [] }; heard.length = 0;`);
  const tap = (x, yy) => { E.EV = { clientX: x, clientY: yy }; R('_ccStTap(PH, EV)'); return ((R('OV.innerHTML') || '').match(/cc-st-nm/g) || []).length; };
  check('a tap: heard, the whole chord named', [tap(104, 90), E.heard.slice()], [4, ['41+57+60+65']]);
  check('...another keeps the first\'s; tapped again, its names go, without a sound', [tap(221, 80), tap(98, 180), E.heard.length], [5, 1, 2]);
  check('beside the notes there is nothing to tap', [tap(160, 90), tap(100, 290)], [1, 1]);
  R(`_ccPsAct('ps-names', { getAttribute: function() { return null; } })`);
  check('Note names: every one, kept on the device; a tap hides one', [R('_ccNames()'), store.lhc_cc_names, (R('_ccStReadPaint(PH)'), tap(400, 0)), tap(104, 90)], [true, '1', 5, 1]);
  R('_ccNamesPut(false)');
  // beside the note grid the music chooses the note
  R(`_ccS = { view: 'pedit', pd: { p: P, sel: -1, cur: 0 } };`);
  tap(221, 72);
  check('beside the note grid it chooses the note there', R('[_ccS.pd.sel, _ccS.pd.cur]'), [4, 8]);
  // on the staff
  R(`_ccS = { view: 'pedit', draft: {}, pd: { p: P, sel: -1, pick: false, cur: 0, wsel: null } }; _ccStPick(4);`);
  const a = R('[_ccS.pd.sel, _ccS.pd.pick]'); R('_ccStPick(4)');
  check('on the staff a note pressed is chosen (its names are shown); pressed again it is let go', [a, R('[_ccS.pd.sel, _ccS.pd.pick]')], [[4, true], [-1, false]]);
}

(async () => {
  section('6. an instrument');
  const tick = () => new Promise(r => setImmediate(r));
  const start = () => { E.P0 = J(C.normPass({ meter: '4/4', bars: 2, notes: [{ m: 41, s: 0, d: 8, h: 'l' }, { m: 65, s: 0, d: 8, h: 'r' }] })); R(`_ccIns = null; _ccInsAuto = false; every.length = 0; ROW.innerHTML = ''; _ccS = { sid: 's1', view: 'pedit', draft: { dirty: false }, pd: { p: P0, sel: 0, pick: true, wsel: null, cur: 0, len: 4, dot: false, grid: 2, hist: [], fut: [], flats: true, K: _ccL().passKey('F') } };`); };
  const notes = () => R('_ccS.pd.p.notes.map(function(n) { return n.m + "@" + n.s + "x" + n.d + n.h + (n.r ? "r" + n.r : ""); })');
  const row = () => String(R('ROW.innerHTML') || '').replace(/<[^>]+>/g, '').replace(/One at a time|A whole phrase/g, '');
  start();
  R(`_ccInsAct('ins')`);
  check('Play it in: which, the note chosen let go', [R('[_ccIns.k, _ccS.pd.sel]'), /Digital piano/.test(R('_ccInsHtml()')), /Microphone/.test(R('_ccInsHtml()'))], [['pick', -1], true, true]);
  // no such thing on this device
  await R('_ccInsMidi()');
  check('a browser that cannot (an iPhone\'s): said, the microphone offered', [/cannot connect to a piano/.test(row()), /ins-mic/.test(R('ROW.innerHTML'))], [true, true]);
  E.navigator.requestMIDIAccess = () => Promise.reject(new Error('no'));
  await R('_ccInsMidi()');
  check('refused: said, and how to allow it', /not allowed[\s\S]*Try again/.test(row()), true);
  const input = { name: 'Roland <FP>', state: 'connected', onmidimessage: null, closed: 0, close() { this.closed++; } }, inputs = new Map(), acc = { inputs, onstatechange: null };
  E.navigator.requestMIDIAccess = (o) => { E.ASKED = o; return Promise.resolve(acc); };
  await R('_ccInsMidi()');
  check('none plugged in: said, and it waits', [/No piano found/.test(row()), typeof acc.onstatechange, E.ASKED], [true, 'function', { sysex: false }]);
  inputs.set('t', { name: 'Midi Through Port-0', state: 'connected' }); T(() => acc.onstatechange());
  check('...a computer\'s own loop is no piano', /No piano found/.test(row()), true);
  inputs.set('a', input); T(() => acc.onstatechange());
  check('plugged in: found, by its name', /Roland &lt;FP&gt; is connected/.test(row()), true);
  const play = (ms) => { ms.forEach(m => input.onmidimessage({ data: [0x90, m, 90] })); ms.forEach(m => input.onmidimessage({ data: [0x80, m, 0] })); };
  T(() => input.onmidimessage({ data: [0x90, 45, 90] }));
  check('...a key down is shown at once, and not written yet', [row().trim(), notes().length], ['A', 2]);
  T(() => { input.onmidimessage({ data: [0x80, 45, 0] }); });
  R('_ccS.pd.p = P0; _ccS.pd.cur = 0; _ccS.pd.hist = [];');
  T(() => play([45, 57, 61, 64]));
  check('a chord let go goes in at the line, as long as the one it takes the place of, spelt as it is', [notes(), R('[_ccS.pd.cur, _ccS.pd.hist.length]')], [['45@0x8l', '57@0x8r', '61@0x8rr1', '64@0x8r'], [8, 1]]);
  check('...said', /In: A \(A A C# E\)/.test(row()), true);
  T(() => play([72]));
  check('the line has gone on: the next after it, as long as the length chosen', [notes().slice(-1), R('_ccS.pd.cur')], [['72@8x4r'], 12]);
  R('_ccInsStop()');
  check('stopped: the piano let go', [input.closed, input.onmidimessage, acc.onstatechange, R('_ccIns')], [1, null, null, null]);

  // the microphone
  const track = { stopped: 0, stop() { this.stopped++; } }, stream = { getTracks: () => [track] };
  let sound0 = { loud: 0.001 }, off = 0;
  E.CTX = { sampleRate: 48000, createMediaStreamSource: () => ({ connect() {}, disconnect() { off++; } }), createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData() {} }) };
  Object.assign(E.window.lhcHear, { loud: () => sound0.loud, hear: (x, s, o) => { E.KNOWN = o.known; return sound0.says; } });
  E.window.lhcRecAudio = { open: () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })) };
  start();
  await R('_ccInsMic()'); await tick();
  check('the microphone refused: said', /not allowed/.test(row()), true);
  E.window.lhcVoiceRec = { _rec: { state: 'recording' } };
  await R('_ccInsMic()');
  check('...or in use by a recording', /recording is running/.test(row()), true);
  E.window.lhcVoiceRec = null;
  E.window.lhcRecAudio = { open: () => Promise.resolve(stream) };
  start();
  await R('_ccInsMic()'); await tick();
  const strike = (says, now) => { sound0 = { loud: 0.001, says }; for (let i = 0; i < 40; i++) { sound0.loud = i < 8 ? 0.001 : 0.1 * Math.exp(-(i - 8) / 30); E.NOW += 25; if (now) R(`_ccNow = '${now}'`); T(() => E.every.filter(Boolean).forEach(f => f())); } R(`_ccNow = ''`); };
  check('listening', /Listening/.test(row()), true);
  strike({ notes: [45, 57, 61, 64] });
  check('heard: named, and asked about before it is written', [/Heard A \(A A C# E\)/.test(row()), /ins-put/.test(R('ROW.innerHTML')), notes().length], [true, true, 2]);
  check('...the song\'s own chords told to it', T(() => [E.KNOWN['9:0,4,7'], E.KNOWN['11:0,3,7'], Object.keys(E.KNOWN).length]), [true, true, 2]);
  E.KEY = { key: 'Enter', target: { tagName: 'DIV' }, preventDefault: () => {} };
  R('_ccPsKey(KEY)');
  check('Enter, or Put it in, writes it; once', [notes(), (R('_ccInsPut()'), notes().length), R('_ccS.pd.hist.length')], [['45@0x8l', '57@0x8r', '61@0x8rr1', '64@0x8r'], 4, 1]);
  strike({ notes: [] });
  check('not clear: nothing written', notes().length, 4);
  R('_ccInsAuto = true'); strike({ notes: [60] });
  check('each as it is played, when asked', notes().slice(-1), ['60@8x4r']);
  strike({ notes: [62] }, 'pedit:0');
  check('the app\'s own playing is not the player\'s', notes().length, 5);
  R('_ccInsStop(true)');
  check('stopped: the microphone shut, nothing left running', [track.stopped, off, E.every.filter(Boolean).length], [1, 1, 0]);
  // let go of while the browser was still asking
  let give; E.window.lhcRecAudio = { open: () => new Promise(r => { give = r; }) };
  R('_ccInsMic()'); R('_ccInsStop(true)'); give(stream); await tick(); await tick();
  check('...shut too when it opens after it was let go', [track.stopped, E.every.filter(Boolean).length], [2, 0]);
  // a chord's card
  R(`_ccS = { sid: 's1', view: 'edit', chord: 'F', draft: { notes: [41], dirty: false } }; _ccInsTake([45, 57, 61]);`);
  check('on a chord\'s card what is played is its notes', R('[_ccS.draft.notes, _ccS.draft.keysOn, _ccS.draft.dirty]'), [[45, 57, 61], true, true]);

  section('7. the wiring');
  const paint = fnSrc('_ccPaint') || '', closed = fnSrc('_ccClosed') || '', bind = fnSrc('_ccStBind') || '', mic = fnSrc('_ccInsMic') || '';
  check('gone on to another page, or closed: the instrument is let go', [/if \(_ccIns && \(_ccIns\.view !== _ccS\.view/.test(paint), /_ccInsStop\(true\);/.test(closed)], [true, true]);
  check('the microphone is opened as a recording\'s is, its filters off, and never kept', [/window\.lhcRecAudio\.open\(\)/.test(mic), /MediaRecorder|upload|fetch\(/.test(mic)], [true, false]);
  check('a tap on the music', /ph\.addEventListener\('click', function\(e\) \{ _ccStTap\(ph, e\); \}\);/.test(bind), true);
  check('offered on the staff, the note grid and a chord\'s card', [/_ccInsBtn\(\)/.test(fnSrc('_ccPsEditHtml') || ''), /_ccInsBtn\(\)/.test(fnSrc('_ccEditHtml') || ''), /_ccNamesBtn\(\)/.test(fnSrc('_ccPsViewHtml') || '')], [true, true, true]);
  check('no regex lookbehind (Safari before 16.4)', /\(\?<[=!]/.test(FNS.map(f => fnSrc(f) || '').join('') + iife('lhcHear')), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
})();
