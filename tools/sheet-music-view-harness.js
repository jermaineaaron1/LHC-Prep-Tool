'use strict';
// Regression harness: the sheet music follows the songbook, opens at a chord,
// and fills the screen (2026-12-24).
//
// WHY THIS EXISTS
// The operator, on the whole song written out: "I want a good fullscreen view
// that emphasizes the notes just like looking at the manuscript or proper
// sheet music ... make the overall spacing less by 20%"; "Whatever changes
// happens in the songbook, lyrics, chords (removing, editing, adding) will be
// reflected in the sheet music view as well"; and See the notes "should that
// the user to the exact chord". Nothing stored says which chord of a song's
// words is which moment of its notes: it is worked out each time, and wrongly
// worked out it would put a wrong chord over the notes a pianist reads.
//
// So this checks, by running the shipped code on an invented song:
//   1. where each chord of the sheet comes in the notes;
//   2. a section sung in another key;
//   3. words changed in the songbook, and only those;
//   4. the parts as a songbook shows them, and what is kept of one written on;
//   5. the page, See the notes, playing from a note;
//   6. the whole screen;
//   7. the drawing: the box, the bars' numbers, how a part ends.
//
// USAGE
//   node tools/sheet-music-view-harness.js [path/to/file.html] [--expect-broken]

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
const fnSrc = (name, indent) => sliceFrom(new RegExp('^' + (indent == null ? '  ' : indent) + 'function ' + name + '\\s*\\('));
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');

if (EXPECT_BROKEN) {
  section('negative control: notes and songbook know nothing of each other');
  check('ABSENT: matching them', /function passTie\(/.test(SRC), false);
  check('ABSENT: See the notes going to the chord', /function _ccSee\(/.test(SRC), false);
  check('ABSENT: the whole screen', /function _ccFs\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');
const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));
const base = { window: {}, console, Math, JSON, Object, Array, String, Number, isFinite, parseInt, parseFloat, RegExp, Int32Array, Uint8Array, Float64Array };
vm.createContext(base);
vm.runInContext(PRE + '\n' + ENGINE, base);
const L = base.window.lhcChords;
const T = (f) => { try { return J(f()); } catch (e) { return 'threw: ' + e.message; } };

// ---- an invented song: a verse of two lines, 4/4, a chord every two beats
// or so, each struck low in the left hand and whole in the right
const CH = { F: [41, 57, 60, 65], Bb: [46, 58, 62, 65], C: [48, 60, 64, 67], C7: [48, 58, 64, 67], Dm: [50, 57, 62, 65], Gm: [43, 58, 62, 67], 'F/A': [45, 57, 60, 65], G: [43, 59, 62, 67], Ab: [44, 56, 60, 63], Db: [49, 61, 65, 68], Eb: [51, 58, 63, 67] };
const play = (t, name, d) => CH[name].map((m, i) => ({ m, s: t, d: d || 8, h: i ? 'r' : 'l' }));
const notes = (seq, by) => [].concat(...seq.map(([t, name, d]) => play(t, name, d))).map(n => Object.assign(n, { m: n.m + (by || 0) }));
const sung = (s) => s.split(' ').map(x => { const i = x.indexOf(':'); return { t: +x.slice(0, i), w: x.slice(i + 1) }; });
const VSEQ = [[0, 'F'], [8, 'Bb'], [16, 'C'], [24, 'F'], [32, 'Dm'], [40, 'Gm'], [48, 'C7'], [56, 'F']];
const VWORDS = '0:Mor- 4:ning 8:star 12:a- 16:bove 20:the 24:hill 32:bright 36:and 40:still 44:the 48:lan- 52:tern 56:burns';
const V = (o) => L.normPass(Object.assign({ id: 'v', name: 'Verse', at: 'verse 1#1', meter: '4/4', bpm: 90, bars: 4, step: 0, notes: notes(VSEQ), words: sung(VWORDS) }, o || {}));
const SHEET = [
  '[Verse 1]',
  'F       Bb   C         F',
  'Morning star above the hill',
  'Dm         Gm        C7      F',
  'Bright and still the lantern burns'
];
const tie = (sheet, list, show) => L.passTie(L.rowsOf(sheet), list, show);
const names = (R, id) => ((R.parts || {})[id] || {}).names && R.parts[id].names.map(k => k.t + ':' + k.w).join(' ');
const put = (i, line) => { const s = SHEET.slice(); s[i] = line; return s; };

section('1. where each chord of the sheet comes in the notes');
{
  const R = T(() => tie(SHEET, [V()]));
  check('each on the notes it is sung over', names(R, 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F');
  check('every chord of the sheet can be gone to, as far as the next', Object.keys(R.spots || {}).map(k => { const q = R.spots[k]; return [q.id, q.t, q.e]; }), [['v', 0, 8], ['v', 8, 16], ['v', 16, 24], ['v', 24, 32], ['v', 32, 40], ['v', 40, 48], ['v', 48, 56], ['v', 56, 64]]);
  check('a chord edited is there under its new name', names(T(() => tie(put(3, 'Dm         Bb        C7      F'), [V()])), 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 40:Bb 48:C7 56:F');
  check('...even one those notes are not', names(T(() => tie(put(3, 'Dm         E         C7      F'), [V()])), 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 40:E 48:C7 56:F');
  check('one taken out is gone, the rest where they were', names(T(() => tie(put(1, 'F            C         F'), [V()])), 'v'), '0:F 16:C 24:F 32:Dm 40:Gm 48:C7 56:F');
  check('one added comes at its word', names(T(() => tie(put(3, 'Dm     C   Gm        C7      F'), [V()])), 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 36:C 40:Gm 48:C7 56:F');
  check('a bass by itself is the chord before it over that bass, shown as it is written', names(T(() => tie(put(1, 'F       Bb   C         /A'), [V({ notes: notes([[0, 'F'], [8, 'Bb'], [16, 'C'], [24, 'F/A'], [32, 'Dm'], [40, 'Gm'], [48, 'C7'], [56, 'F']]) })])), 'v'), '0:F 8:Bb 16:C 24:/A 32:Dm 40:Gm 48:C7 56:F');
  // no words at all: by their notes, in order
  const intro = L.normPass({ id: 'i', at: 'intro#1', meter: '4/4', bars: 2, notes: notes([[0, 'F'], [12, 'Gm', 4], [16, 'C7'], [28, 'F', 4]]) });
  check('with no words, by the notes', names(T(() => tie(['[Intro]', 'F  Gm  C7  F'], [intro])), 'i'), '0:F 12:Gm 16:C7 28:F');
  check('the songsheet\'s own names say where, when the notes do not', names(T(() => tie(['[Intro]', 'F  D2(#4)  F'], [L.normPass({ id: 'i', at: 'intro#1', meter: '4/4', bars: 2, notes: notes([[0, 'F'], [8, 'F'], [16, 'F'], [24, 'F']]), over: [{ t: 0, w: 'F' }, { t: 16, w: 'D2(#4)' }, { t: 24, w: 'F' }] })])), 'i'), '0:F 16:D2(#4) 24:F');
  // chords over the lead-in of a section are played at the end of the one before
  const c2 = L.normPass({ id: 'c', at: 'chorus#1', meter: '4/4', bars: 1, notes: notes([[0, 'F', 16]]), words: sung('0:Shine 8:on') });
  const R2 = T(() => tie(put(3, 'Dm         Gm        C7       ').concat(['', '[Chorus]', 'C   F', '    Shine on']), [V({ notes: notes(VSEQ.slice(0, 7).concat([[56, 'C']])) }), c2]));
  check('a chord before a section\'s first word is the end of the part before', [names(R2, 'v'), names(R2, 'c')], ['0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:C', '0:F']);
  check('...and is gone to there', J((R2.spots || {})['chorus#1|shineon#1/0']), { id: 'v', t: 56, e: 64 });
  // nothing but the words to go by: the same chord struck on every beat
  const same = notes([0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60].map(t => [t, 'F', 4]));
  check('nothing but its word to go by: on its word', names(T(() => tie(['[Verse 1]', SHEET[2], 'F                F', SHEET[4]], [V({ notes: same })])), 'v'), '32:F 44:F');
  check('...a second voice singing the same words after it is not taken for it', names(T(() => tie(['[Verse 1]', SHEET[2], 'F                F', SHEET[4]], [V({ notes: same, words: sung('0:Mor- 4:ning 8:star 12:a- 16:bove 20:the 24:hill 28:bright 32:and 36:still 40:(bright 42:and 46:still) 48:the 52:lan- 56:tern 60:burns') })])), 'v'), '28:F 48:F');
  check('...nor before it', names(T(() => tie(['[Verse 1]', SHEET[2], 'F                F', SHEET[4]], [V({ notes: same, words: sung('0:Mor- 4:ning 8:star 12:a- 16:bove 20:the 24:hill 28:(bright 32:and 36:still 40:the) 44:bright 48:and 52:still 56:the 60:lantern') })])), 'v'), '44:F 56:F');
  check('a line of chords with no words is not held to the last word before it', names(T(() => tie(['[Verse 1]', 'F       Bb   C         F', SHEET[2], 'Dm   Bb   C   Am'], [V({ words: sung(VWORDS.split(' ').slice(0, 7).join(' ')) })])), 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 40:Bb 48:C 56:Am');
  const many = T(() => tie(['[Tag]', 'F  G  Ab  Db  Eb  Gm'], [L.normPass({ id: 't', at: 'tag#1', meter: '4/4', bars: 1, notes: notes([[0, 'F', 16]]) })]));
  check('more chords than there are moments: each can still be gone to', Object.keys(many.spots || {}).length, 6);
  // a second voice in brackets is not what the sheet's words are looked for in
  check('a second voice\'s words, in brackets, are passed over', names(T(() => tie(SHEET, [V({ words: sung(VWORDS.replace('28', '28') + ' 28:(Morning 30:star)') })])), 'v'), '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F');
  const two = T(() => tie(SHEET, [V({ id: 'a', bars: 2, notes: notes(VSEQ.slice(0, 4)), words: sung(VWORDS.split(' ').slice(0, 7).join(' ')) }), V({ id: 'b', bars: 2, notes: notes(VSEQ.slice(4).map(([t, n]) => [t - 32, n])), words: sung(VWORDS.split(' ').slice(7).map(x => (+x.split(':')[0] - 32) + ':' + x.split(':')[1]).join(' ')) })]));
  check('a section written out in two parts', [names(two, 'a'), names(two, 'b')], ['0:F 8:Bb 16:C 24:F', '0:Dm 8:Gm 16:C7 24:F']);
  const twice = T(() => tie(SHEET.concat(['', '[Verse 1]', 'Dm      Bb', 'Morning star above the hill']), [V(), V({ id: 'w', at: 'verse 1#2' })]));
  check('a section sung a second time has its own chords', [names(twice, 'v').split(' ')[0], names(twice, 'w')], ['0:F', '0:Dm 8:Bb']);
  check('a part whose section is gone is left as it is', T(() => tie(['[Bridge]', 'F', 'Hum'], [V()])).parts, { v: { d: 0, names: null, words: null } });
  check('a section with no chords says nothing of them', T(() => tie(['[Verse 1]', 'Morning star above the hill'], [V()])).parts.v.names, null);
  check('shown in the key sung', names(T(() => tie(SHEET, [V({ notes: notes(VSEQ, 2) })], c => ({ F: 'G', Bb: 'C', C: 'D', Dm: 'Em', Gm: 'Am', C7: 'D7' })[c])), 'v'), '0:G 8:C 16:D 24:G 32:Em 40:Am 48:D7 56:G');
}

section('2. a section sung in another key than its notes');
{
  const G = ['[Verse 1]', 'G       C    D         G', SHEET[2], 'Em         Am        D7      G', SHEET[4]];
  const R = T(() => tie(G, [V()]));
  check('its notes go to the songbook\'s key', [R.parts.v.d, names(R, 'v')], [2, '0:G 8:C 16:D 24:G 32:Em 40:Am 48:D7 56:G']);
  const E = ['[Verse 1]', 'E       A    B         E', SHEET[2], 'C#m        F#m       B7      E', SHEET[4]];
  check('...the short way, down as well', T(() => tie(E, [V()])).parts.v.d, -1);
  check('a few chords changed are not another key', T(() => tie(['[Verse 1]', 'Dm      Gm   C         Am', SHEET[2], 'Dm         Bb        C       Dm', SHEET[4]], [V()])).parts.v.d, 0);
  check('nor are three chords enough to say', T(() => tie(['[Verse 1]', 'G       C    D', SHEET[2]], [V()])).parts.v.d, 0);
}

section('3. words changed in the songbook');
{
  const said = SHEET[2] + ' ' + SHEET[4];
  const words = (now, o) => { const R = T(() => tie(['[Verse 1]'].concat(now), [V(Object.assign({ said }, o || {}))])); const w = R.parts && R.parts.v.words; return w && w.map(x => x.t + ':' + x.w).join(' '); };
  check('none changed: nothing said, whatever the spacing', words([SHEET[2] + '  ', SHEET[4].replace(' burns', '  burns')]), null);
  check('one word for another', words([SHEET[2].replace('star', 'light'), SHEET[4]]), VWORDS.replace('8:star', '8:light'));
  check('...of as many syllables, one a note', words([SHEET[2].replace('Morning', 'Evening'), SHEET[4]]), VWORDS.replace('0:Mor- 4:ning', '0:Eve- 4:ning'));
  check('...of fewer: held over the rest', words([SHEET[2].replace('Morning', 'Bright'), SHEET[4]]), VWORDS.replace('0:Mor- 4:ning', '0:Bright'));
  check('...of more: no more pieces than there are notes', words([SHEET[2], SHEET[4].replace('lantern', 'candelabra')]).split(' ').filter(x => /^(48|52):/.test(x)).map(x => x.split(':')[1].replace('-', '')).join(''), 'candelabra');
  check('...cut where its pieces are shortest', words([SHEET[2].replace('Morning', 'Splendidly'), SHEET[4]]).split(' ').slice(0, 2).join(' '), '0:Splen- 4:didly');
  check('a word taken out', words([SHEET[2].replace('the ', ''), SHEET[4]]), VWORDS.replace('20:the ', ''));
  check('a word put in, on a note that has none', words([SHEET[2] + ' so', SHEET[4]], { notes: notes(VSEQ.concat([[28, 'F', 4]])) }), VWORDS.replace('24:hill ', '24:hill 28:so '));
  check('...with none free: with the word before it', words([SHEET[2].replace('star', 'star high'), SHEET[4]]), VWORDS.replace('8:star', '8:star high'));
  check('a line taken out', words([SHEET[2]]), VWORDS.split(' ').slice(0, 7).join(' '));
  const own = VWORDS.replace('24:hill', '24:moun- 28:tain');
  check('where the notes always said something else they still do', words([SHEET[2].replace('star', 'light'), SHEET[4]], { words: sung(own) }), own.replace('8:star', '8:light'));
  check('...left alone where they already say the new word', words([SHEET[2].replace('star', 'light'), SHEET[4]], { words: sung(VWORDS.replace('8:star', '8:light')) }), VWORDS.replace('8:star', '8:light'));
  check('...even where a letter or two of the old ones is in them', words([SHEET[2], 'Bright new joy the lantern burns'], { said: SHEET[2] + ' Bright to all the lantern burns', words: sung(VWORDS.replace('36:and 40:still', '36:new 40:joy')) }), VWORDS.replace('36:and 40:still', '36:new 40:joy'));
  check('...or have words of their own where one is put in', words([SHEET[2].replace('star above', 'star so above'), SHEET[4]], { words: sung(VWORDS.replace('12:a- 16:bove', '10:shines 12:a- 16:bove')) }), VWORDS.replace('12:a- 16:bove', '10:shines 12:a- 16:bove'));
  check('...or the songbook only spells a word as long as it is held', [words([SHEET[2].replace('hill', 'hi - i - ll'), SHEET[4]]), words([SHEET[2].replace('Morning', 'Moor - ning'), SHEET[4]])], [VWORDS, VWORDS]);
  check('...or the notes sing the second voice it writes in brackets', words([SHEET[2].replace('hill', 'hill(over the hill)'), SHEET[4]], { words: sung(VWORDS.replace('24:hill', '24:hill 26:(over 28:the 30:hill)')) }), VWORDS.replace('24:hill', '24:hill 26:(over 28:the 30:hill)'));
  check('a line sung once more than the notes have it: they stay as they are', words([SHEET[2], SHEET[4], SHEET[4]]), VWORDS);
  check('...many words for one, too', words([SHEET[2].replace('star', 'light that is so far away'), SHEET[4]]), VWORDS);
  check('a word put in at the end, before the next section\'s first', words([SHEET[2], SHEET[4] + ' on'], { words: sung(VWORDS + ' 62:The'), notes: notes(VSEQ.concat([[60, 'F', 4]])) }), VWORDS + ' 60:on 62:The');
  check('words written before this was kept are left alone', words([SHEET[2].replace('star', 'light'), SHEET[4]], { said: '' }), null);
  const hv = (o) => V(Object.assign({ bars: 2, notes: notes(VSEQ.slice(0, 4)), words: sung(VWORDS.split(' ').slice(0, 7).join(' ')) }, o)), sv = (o) => V(Object.assign({ bars: 2, notes: notes(VSEQ.slice(4).map(([t, n]) => [t - 32, n])), words: sung('0:Bright 4:and 8:still 12:the 16:flick- 20:er 24:burns') }, o));
  const half = T(() => tie(['[Verse 1]', SHEET[2].replace('star', 'light'), SHEET[4]], [hv({ id: 'a', said }), sv({ id: 'b' })]));
  check('...one of two parts of a section that has none kept, too', half.parts && [(half.parts.a.words || [])[2], half.parts.b.words], [{ t: 8, w: 'light' }, null]);
  check('a second voice stays', words([SHEET[2].replace('star', 'light'), SHEET[4]], { words: sung(VWORDS + ' 60:(burns)') }), VWORDS.replace('8:star', '8:light') + ' 60:(burns)');
  const P = L.normPass({ id: 'a', bars: 2, notes: [], words: sung('0:Hum'), said: '  Hum \n hum ', over: [{ t: 0, w: 'F', x: 'Gm' }, { t: 4, w: 'C', x: '' }, { t: 8, w: '', x: 'F' }, { t: 12, w: '' }, { t: 16, w: 'Bb' }] });
  check('kept with a part: what the songbook said, and the notes\' own names', J([P.said, P.over]), ['Hum hum', [{ t: 0, w: 'F', x: 'Gm' }, { t: 4, w: 'C', x: '' }, { t: 8, w: '', x: 'F' }, { t: 16, w: 'Bb' }]]);
}

// ---- the page's own functions, over a small songbook
const FNS = ['_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccScLive', '_ccLsOn', '_ccLsHtml', '_ccLsToolsHtml', '_ccLsEsc', '_ccPsMain', '_ccL', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccLiveSig', '_ccPsShown', '_ccPsKeyOf', '_ccScParts', '_ccScWords', '_ccScOpen', '_ccScHtml', '_ccScSize', '_ccScPlayWords', '_ccScPlaySay', '_ccScBars', '_ccSee', '_ccSeeHtml', '_ccScPlay', '_ccPsSave', '_ccPsEdit', '_ccPsAct', '_ccStTap',
  '_ccScStripHtml', '_ccScBtnHtml', '_ccScArt', '_ccStSeeHtml', '_ccStBarNos', '_ccOwnTag', '_ccPsSpeedHtml', '_ccFs', '_ccFsBind', '_ccScQuiet', '_ccScAt', '_ccScDrawn', '_ccPsSecs', '_ccOrd'];
const VARS = ['_CC_SC_KEY', '_ccScSzMem', '_ccLiveMem', '_ccFsOn', '_ccFsT', '_CC_CLEF', '_CC_LS_TOOLS'].map(n => { const l = LINES.find(x => new RegExp('^  var ' + n + '\\b').test(x)); return l || ''; }).filter((l, i, a) => a.indexOf(l) === i).join('\n');
function env(o) {
  o = o || {};
  const e = Object.assign(Object.create(null), {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, console, Int32Array, Uint8Array, Float64Array,
    setTimeout: (f, ms) => { e.timers.push(f); return e.timers.length; }, clearTimeout: () => {}, timers: [], store: {},
    sheet: o.sheet || SHEET, lib: SHEET.join('\n'), steps: o.steps || 0, pass: o.pass || [V()], toasts: [], saved: null, whose: 'book', played: [], painted: 0, listen: {}
  });
  e.localStorage = { getItem: k => (k in e.store ? e.store[k] : null), setItem: (k, v) => { e.store[k] = v; } };
  e.window = { addEventListener: (k, f) => { e.listen['w:' + k] = f; } };
  const cls = (list) => ({ list: new Set(list || []), contains(c) { return this.list.has(c); }, toggle(c, on) { if (on === undefined) on = !this.list.has(c); on ? this.list.add(c) : this.list.delete(c); return on; }, add(c) { this.list.add(c); }, remove(c) { this.list.delete(c); } });
  e.cls = cls;
  e.bd = { __cc: true, classList: cls(['cc-score']) };
  e.document = { fullscreenElement: null, documentElement: {}, getElementById: id => id === 'sbmSheet' ? e.bd : null, querySelector: () => e.play || null, addEventListener: (k, f) => { e.listen[k] = f; } };
  vm.createContext(e);
  vm.runInContext(PRE + '\n' + ENGINE + '\n' + VARS + `
    var _ccS = { sid: 's1', base: 's1', view: 'score', named: {} }, _ccNow = '', _ccIns = null, _ccTimers = [], _CC_LENS = [];
    function _ccBook() { return { cards: [], seqs: [], pass: pass.map(function(p) { return Object.assign({}, p); }) }; }
    function _sbBaseSongId(s) { return s.id; }
    function _ccLib() { return { id: 's1', lyrics: lib }; }
    function _ccSongOf() { return { id: 's1', title: 'Lantern "Song"', artist: 'A. Writer' }; }
    function _ccSteps() { return steps; }
    function _ccShown(c, n) { return n ? _ccL().passChordMove(c, n, _ccL().passKey('')) : c; }
    function _ccSheetOf() { var r = _ccL().rowsOf(sheet); return { rows: r, spots: _ccL().spots(r) }; }
    function _ccSpotsOf() { return _ccSheetOf().spots; }
    function _ccPsKeyName() { return ['F', 'F#', 'G', 'Ab', 'A'][steps] || 'F'; }
    function _ccPsWhere(p) { return p.at; }
    function _ccMe() { return 'Ada'; }
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function _ascBtn() { return '[scroll]'; } function _ccNamesBtn() { return '[names]'; } function _ccOwnTgHtml() { return '[whose]'; }
    function _ccPaint() { painted++; } function _ccStop() { _ccNow = ''; } function _ccMarkNow() {} function _ccPsLight() {}
    function _ccStPref() { return 'staff'; } function _ccPsSig() { return ''; }
    function _ccPsWhose() { return Promise.resolve(whose); }
    function _ccOwnWrite(b, f, kept) { saved = f({}); return Promise.resolve(); }
    function _ccWrite(b, f) { saved = f({ cards: [], seqs: [], pass: [] }); return Promise.resolve(); }
    function showToast(m, t) { toasts.push([m, t]); }
    function _ccCtx() { return { currentTime: 0 }; }
    function _ccPsSound(ctx, p, st, o, run, at, ph) { played.push([p.id, o.from || 0, run, p.notes.length]); return 1; }
    function _ccNames() { return false; } function _ccPsHear() {} function _ccStReadPaint() {} function _ccStMoment() { return tapped; } var tapped = null;
    function _ccFsSize() { sized++; } var sized = 0;
    function _ccScMount() {} function _ccPsRedraw() {} function _ccStChoose() {}
    var lines = null, wrote = []; function _sbmLinesOf() { return lines; } function _ccWordsOf(c, n) { return n ? _ccL().passChordMove(c, -n, _ccL().passKey('')) : c; } function _sbEditMayWrite() { return true; } function _sbSetCopyWords(s, x) { wrote.push(x); sheet = lines = x.split('\\n'); _ccLiveMem = null; }
    function _ccBookId() { return ''; }
  ` + FNS.concat([...new Set((SRC.match(/^  function _cc(?:Say|Alt)\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))].concat(['_ccScName', '_ccPsDo', '_ccPsUndo'])).map(fnOrStub).join('\n'), e);
  e.R = (code) => { try { return vm.runInContext(code, e); } catch (x) { return 'threw: ' + x.message; } };
  return e;
}
const over = (p) => (p && p.over || []).map(k => k.t + ':' + k.w).join(' ');

(async function() {
section('4. the parts as this songbook has them');
{
  const PDF = [{ t: 0, w: 'F' }, { t: 8, w: 'Bbmaj7' }, { t: 24, w: 'F' }, { t: 28, w: 'F7' }];
  const E = env({ pass: [V({ over: PDF })] });
  check('the names over the notes are the songbook\'s chords', over(E.R('_ccLiveOne(_ccSongOf(), "v")')), '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F');
  check('...what is stored is not touched', over(E.pass[0]), '0:F 8:Bbmaj7 24:F 28:F7');
  check('...and it is not worked out twice', E.R('_ccLive(_ccSongOf()) === _ccLive(_ccSongOf())'));
  E.sheet = put(1, 'F       Gm   C         F');
  check('...until a chord changes', over(E.R('_ccLiveOne(_ccSongOf(), "v")')).split(' ')[1], '8:Gm');
  E.R('_ccS.main = true');
  check('the master copy as it was written', over(E.R('_ccLiveOne(_ccSongOf(), "v")')), '0:F 8:Bbmaj7 24:F 28:F7');
  check('...a chord still found in it', J(E.R('Object.keys(_ccLive(_ccSongOf()).spots).length')), 8);
  const X = env({ pass: [V({ over: [{ t: 8, w: 'Bbmaj7', x: 'Bb' }, { t: 28, w: 'F7', x: '' }, { t: 40, w: 'Gm9', x: 'C' }, { t: 48, w: '', x: 'C7' }] })] });
  check('a name typed over a chord is shown while the songbook has that chord', over(X.R('_ccLiveOne(_ccSongOf(), "v")')), '0:F 8:Bbmaj7 16:C 24:F 28:F7 32:Dm 40:Gm 56:F');
  X.sheet = put(1, 'F       Eb   C         F');
  check('...and gives way once that chord is changed', over(X.R('_ccLiveOne(_ccSongOf(), "v")')).split(' ')[1], '8:Eb');
  const S = env({ steps: 2, pass: [V({ over: [{ t: 8, w: 'Bbmaj7', x: 'Bb' }] })] });
  const p2 = J(S.R('_ccLiveOne(_ccSongOf(), "v")'));
  check('in the key sung: notes, names and what they stand over', [p2.notes[0].m, p2.step, over(p2)], [43, 2, '0:G 8:Cmaj7 16:D 24:G 32:Em 40:Am 48:D7 56:G']);
  const G = env({ sheet: ['[Verse 1]', 'G       C    D         G', SHEET[2], 'Em         Am        D7      G', SHEET[4]], pass: [V({ own: true })] });
  const pg = J(G.R('_ccLiveOne(_ccSongOf(), "v")'));
  check('a section in another key: its notes and its key go there', [pg.notes[0].m, pg.key, over(pg).split(' ')[0]], [43, 'G', '0:G']);
  const W = env({ sheet: put(2, 'Morning light above the hill'), pass: [V({ said: SHEET[2] + ' ' + SHEET[4] })] });
  check('a word changed is changed under them', J(W.R('_ccLiveOne(_ccSongOf(), "v")')).words[2], { t: 8, w: 'light' });
  const LB = env({ sheet: put(2, 'Morning light above the hill') });
  check('one written before that was kept: told by the song library\'s words', J(LB.R('_ccLiveOne(_ccSongOf(), "v")')).words[2], { t: 8, w: 'light' });
  LB.lib = '[Chorus]\nShine on';
  check('...which have not that section: as they are', J(LB.R('_ccLiveOne(_ccSongOf(), "v")')).words[2], { t: 8, w: 'star' });
  const bad = env(); bad.R('_ccL().passTie = function() { throw new Error("x"); }'); bad.console = { warn() {} };
  check('matching that fails leaves the notes as they were written', J(bad.R('_ccLive(_ccSongOf()).pass.length')), 1);

  // what is kept of a part written on
  const K = env({ pass: [V({ over: PDF })] });
  K.R('_ccS.view = "pass"; _ccPsEdit("v")');
  check('written on with the names it shows', over(K.R('_ccS.pd.p')), '0:F 8:Bb 16:C 24:F 32:Dm 40:Gm 48:C7 56:F');
  K.R('_ccS.pd.p.over[1].w = "Bb6"; _ccS.pd.p.over = _ccS.pd.p.over.filter(function(k) { return k.t !== 40; }).concat([{ t: 44, w: "G7" }, { t: 36, w: "Dm" }]); _ccS.pd.p.notes[0].d = 6;');
  await K.R('_ccPsSave()');
  const kept = K.saved && K.saved.v;
  check('kept: one typed over, with the chord it stands over; one of its own; one taken off; the rest as they were stored', J(kept && kept.over), [{ t: 0, w: 'F' }, { t: 8, w: 'Bb6', x: 'Bb' }, { t: 24, w: 'F' }, { t: 28, w: 'F7' }, { t: 32, w: 'Dm', x: '' }, { t: 36, w: 'Dm', x: '' }, { t: 40, w: '', x: 'Gm' }, { t: 44, w: 'G7', x: '' }]);
  K.pass = [kept]; K.R('_ccLiveMem = null; _ccS.view = "score"');
  check('...and all of them are where they were seen', over(K.R('_ccLiveOne(_ccSongOf(), "v")')), '0:F 8:Bb6 16:C 24:F 32:Dm 36:Dm 44:G7 48:C7 56:F');
  check('...and what the songbook says there now', kept && kept.said, SHEET[2] + ' ' + SHEET[4]);
  check('...said to be only in the notes, the songbook\'s words being formatted text', /Only in the notes: .*because its words were reworked/.test(J(K.toasts).map(x => x[0]).join(' ')));
  // the songbook's words are lines: what is typed goes in them
  const Y = env({ steps: 2, pass: [V()] }); Y.R('lines = sheet.slice(); _ccS.view = "pass"; _ccPsEdit("v")');
  Y.R('_ccPsDo({ k: "over", t: 8, w: "Cmaj7" }); _ccPsDo({ k: "word", t: 8, w: "light" }); _ccPsDo({ k: "word", t: 24, w: "vale" }); _ccPsUndo(true)');
  await Y.R('_ccPsSave()');
  check('typed in the editor, it is written in the songbook, in the key its words are in; what was undone is not', J(Y.R('wrote.length && sheet.slice(1, 3)')), ['F       Bbmaj7  C         F', 'Morning light above the hill']);
  check('...and the notes follow it', [J(Y.saved && Y.saved.v.over.filter(k => k.t === 8)), /In the songbook too: C \u2192 Cmaj7, \u201cstar\u201d \u2192 \u201clight\u201d/.test(J(Y.toasts).map(x => x[0]).join(' '))], [[{ t: 8, w: 'Cmaj7' }], true]);
  const N = env({ pass: [V({ over: PDF })] });
  N.R('_ccPsEdit("v"); _ccS.pd.p.bars = 5; _ccS.pd.p.over = _ccS.pd.p.over.map(function(k) { return { t: k.t, w: k.w }; })');
  await N.R('_ccPsSave()');
  check('a bar put in: names that are the songbook\'s are not taken for the notes\' own', (N.saved && N.saved.v.over || []).filter(k => 'x' in k).length, 0);
  const D = env({ sheet: G.sheet, pass: [V()] }); D.whose = 'main';
  D.R('_ccPsEdit("v"); _ccS.pd.p.notes[0].d = 6;');
  check('shown in the songbook\'s key while it is written on', D.R('_ccS.pd.p.notes[0].m'), 43);
  await D.R('_ccPsSave()');
  const dm = D.saved && D.saved.pass && D.saved.pass[0];
  check('...the master copy is kept in its own', J(dm && [dm.notes[0].m, dm.notes[0].d, dm.key]), [41, 6, 'F']);
}

section('5. the page');
{
  const E = env({ sheet: SHEET.concat(['', '[Bridge]', 'F', 'Hum']) });
  const pg = E.R('_ccScHtml()') || '';
  check('the title and who wrote it, as on a songsheet', /<div class="cc-paper__t"><h2>Lantern &quot;Song&quot;<\/h2><p>A\. Writer<\/p><\/div>/.test(pg));
  check('the parts one after another, only named: no headings, no buttons', [(pg.match(/data-sc-music="/g) || []).length, /<div class="cc-sc-mark"><span>Verse<\/span><\/div>/.test(pg), /pass-sfrom|pass-sedit|pass-new|pass-sgo/.test(pg)], [1, true, false]);
  check('a part not written out is said to be', /<b>Bridge<\/b><small>Not written out yet<\/small>/.test(pg));
  check('its buttons: play, scroll, names, size, a way to a part, whose, the whole screen', [/data-cc-run="score" data-cc-act="pass-sall"/, /\[scroll\]/, /\[names\]/, /data-cc-act="ps-size" data-v="-1"/, /data-cc-act="ps-size" data-v="1"/, /data-cc-in="ps-to"[^>]*>.*<option value="0">Verse<\/option>/, /\[whose\]/, /data-cc-act="ps-full"/].map(r => r.test(pg)), Array(8).fill(true));
  E.R('_ccPsAct("ps-parts", { getAttribute: function() { return null; } })');
  const ed = E.R('_ccScHtml()') || '';
  check('Edit parts: each part\'s heading and buttons, and Write it', [/pass-sfrom" data-id="v"/, /pass-sedit" data-id="v"/, /pass-new" data-at="bridge#1"/, /aria-pressed="true" title="Change/].map(r => r.test(ed)), [true, true, true, true]);
  E.R('_ccPsAct("ps-size", { getAttribute: function() { return "1"; } })'); E.R('_ccPsAct("ps-size", { getAttribute: function() { return "1"; } })');
  check('bigger, kept on the device', [E.R('_ccScSize()'), E.store.lhc_cc_music_size], [2, '2']);
  E.R('for (var i = 0; i < 20; i++) _ccScSize(_ccScSize() + 1)');
  check('...only so big', [E.R('_ccScSize()'), /data-v="1"[^>]* disabled/.test(E.R('_ccScHtml()'))], [6, true]);

  const strip = E.R('_ccScStripHtml({ pass: pass }, pass, "Verse 1", "verse 1#1|x#1/0")') || '';
  check('a chord\'s card: See the notes knows which chord', /data-cc-act="pass-see" data-id="v" data-spot="verse 1#1\|x#1\/0">See the notes</.test(strip));
  const spot = Object.keys(E.R('_ccLive(_ccSongOf()).spots'))[5];
  E.R('_ccS.chord = "Gm"');
  E.R('_ccPsAct("pass-see", { getAttribute: function(k) { return k === "data-spot" ? ' + JSON.stringify(spot) + ' : "v"; } })');
  check('it opens there: the chord marked as far as the next, brought into sight, Play from it', J(E.R('[_ccS.view, _ccS.mark, _ccS.scKeep, _ccS.scCur, _ccScPlayWords()]')), ['score', { id: 'v', t: 40, e: 48, w: 'Gm' }, { id: 'v', t: 40, f: 0.28 }, { id: 'v', t: 40 }, 'Play from here']);
  const see = E.R('_ccSeeHtml(_ccSongOf(), _ccLive(_ccSongOf()))') || '';
  check('said along the foot: the chord, its bar, its word whole, each hand\'s notes', [/<b>Gm<\/b><small>bar 3, on \u201cstill the\u201d<\/small>/.test(see), /Left hand <b>G<\/b>/.test(see), /Right hand <b>B\u266d D G<\/b>/.test(see), /then/.test(see)], [true, true, true, false]);
  E.R('_ccS.mark = { id: "v", t: 48, e: 52, w: "C7" }');
  check('...a word cut by the next chord is still whole', /on \u201clantern\u201d/.test(E.R('_ccSeeHtml(_ccSongOf(), _ccLive(_ccSongOf()))') || ''));
  E.R('_ccS.mark = { id: "v", t: 52, e: 56, w: "C7" }');
  check('...and one it comes in the middle of', /on \u201clantern\u201d/.test(E.R('_ccSeeHtml(_ccSongOf(), _ccLive(_ccSongOf()))') || ''));
  E.pass = [V({ notes: notes(VSEQ).concat([{ m: 69, s: 44, d: 2, h: 'r' }, { m: 70, s: 46, d: 2, h: 'r' }]) })];
  E.R('_ccS.mark = { id: "v", t: 40, e: 48, w: "Gm" }');
  check('...and what is played before the next', /<span>then <b>A B\u266d<\/b><\/span>/.test(E.R('_ccSeeHtml(_ccSongOf(), _ccLive(_ccSongOf()))') || ''));
  E.R('_ccPsAct("ps-seex", { getAttribute: function() { return null; } })');
  check('the mark is taken away', [E.R('_ccS.mark'), E.R('_ccSeeHtml(_ccSongOf(), _ccLive(_ccSongOf()))')], [null, '']);
  E.R('_ccSee("no such chord", "v")');
  check('a chord with no place: the part is brought up', [E.R('_ccS.scTo'), E.R('_ccS.mark')], ['v', null]);

  const P = env({ pass: [V(), V({ id: 'w', at: 'verse 1#1' })] });
  P.R('_ccS.scHeld = {}; _ccPsAct("pass-sall", { getAttribute: function() { return null; } })');
  check('Play: from the start', P.played[0].slice(0, 3), ['v', 0, 'score']);
  P.play = { textContent: '' };
  P.R('tapped = { i: 12, t: 24 }; _ccStTap({ __pid: "w:", __A: { read: true, p: { notes: _ccLiveOne(_ccSongOf(), "w").notes } } }, {})');
  const at = P.R('_ccS.scCur.t');
  check('a note tapped: Play says it goes on from there', [P.R('_ccS.scCur.id'), P.play.textContent], ['w', 'Play from here']);
  P.played.length = 0;
  P.R('_ccPsAct("pass-sall", { getAttribute: function() { return null; } })');
  check('...and does', P.played[0].slice(0, 2), ['w', at]);
  P.R('_ccStTap({ __pid: "w:", __A: { read: true, p: { notes: _ccLiveOne(_ccSongOf(), "w").notes } } }, {})');
  check('...tapped again: from the start', [P.R('_ccS.scCur'), P.play.textContent], [null, 'Play']);

  const btn = E.R('_ccScBtnHtml(_ccSongOf())') || '';
  check('the way to it on the song: a staff with a clef and notes between its name and Open', [/class="sbv-score" onclick="WO\.sbmScore\(\)"/.test(btn), /<b>Sheet music<\/b>/.test(btn), (btn.match(/class="is-l"/g) || []).length, (btn.match(/<ellipse /g) || []).length > 12, /sbv-score__art[^]*sbv-score__go/.test(btn)], [true, true, 5, true, true]);
  E.pass = [];
  check('...none without written-out notes', E.R('_ccScBtnHtml(_ccSongOf())'), '');
}

section('6. the whole screen');
{
  const E = env(); let asked = 0, left = 0;
  E.document.documentElement.requestFullscreen = function() { asked++; E.document.fullscreenElement = E.document.documentElement; return { catch() {} }; };
  E.document.exitFullscreen = function() { left++; E.document.fullscreenElement = null; return { catch() {} }; };
  E.R('_ccFsBind(); _ccFs()');
  check('the page fills the device\'s own full screen, and is laid out again', [E.bd.classList.contains('is-fs'), asked, E.R('sized')], [true, 1, 1]);
  E.R('_ccFs(true)');
  check('...asked again: nothing', [asked, E.R('sized')], [1, 1]);
  E.R('_ccFs()');
  check('...and out of it', [E.bd.classList.contains('is-fs'), left], [false, 1]);
  E.R('_ccFs(true)'); E.document.fullscreenElement = null; E.listen.fullscreenchange();
  check('left by the device: the page leaves it too', E.bd.classList.contains('is-fs'), false);
  const I = env();
  I.R('_ccFsBind(); _ccFs()');
  check('a phone without one: the page fills the window', I.bd.classList.contains('is-fs'));
  let stopped = 0;
  I.listen.keydown({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped++; } });
  check('...Escape leaves it, and closes nothing else', [I.bd.classList.contains('is-fs'), stopped], [false, 1]);
  I.listen.keydown({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped++; } });
  check('...not in it, Escape is anybody\'s', stopped, 1);
  const W = env(); W.document.fullscreenElement = {}; W.document.exitFullscreen = function() { left += 100; };
  W.R('_ccFs(true); _ccFs(false)');
  check('a full screen somebody else asked for is left alone', left < 100);
  const mountS = fnSrc('_ccScA') || '';
  check('too full a line: a bar less in each, shared out evenly again', /A\.fewer = per > 1 \? function\(\) \{ return abc\(Math\.ceil\(n \/ Math\.ceil\(n \/ \(per - 1\)\)\)\); \} : null;/.test(mountS));
  const bar = { classList: E.cls() }, sh = { scrollTop: 300, __y: 200, querySelector: () => bar };
  E.sh = sh;
  E.R('_ccScQuiet(sh)'); const down = bar.classList.contains('is-quiet');
  sh.scrollTop = 280; E.R('_ccScQuiet(sh)');
  check('read down the page its buttons step aside; back up, they are there', [down, bar.classList.contains('is-quiet')], [true, false]);
  const low = bar.classList.contains('is-down'); sh.scrollTop = 0; E.R('_ccScQuiet(sh)');
  check('a small way to the whole screen while the big one is out of sight', [low, bar.classList.contains('is-down')], [true, false]);
  check('closing the page leaves it', /function _ccClosed\(\) \{\s*_ccFs\(false\);/.test(SRC));
}

section('7. the drawing');
{
  const E = env({ pass: [V()] });
  E.geo = { u: 4, sys: [{ x0: 10, x1: 400, top: 50, foot: 200, r: 100, t1: 32, bars: [60, 200, 400] }, { x0: 10, x1: 400, top: 250, foot: 400, r: 300, t1: 64, bars: [200, 400] }], at: [[{ t: 0, x: 80 }, { t: 8, x: 140 }, { t: 16, x: 220 }, { t: 24, x: 300 }], [{ t: 32, x: 60 }, { t: 48, x: 230 }]] };
  const box = (t, e) => (E.R('_ccStSeeHtml(geo, pass[0], { id: "v", t: ' + t + ', e: ' + e + ' })') || '').match(/<rect[^>]*>/g).map(r => [/class="([^"]*)"/, / x="([^"]*)"/, / width="([^"]*)"/, / y="([^"]*)"/].map(q => q.exec(r)[1]).map((v, i) => i ? Math.round(+v) : v));
  check('the bar tinted from line to line, the chord boxed to the next', box(16, 24), [['cc-st-seeb', 200, 200, 50], ['cc-st-see', 207, 79, 47]]);
  check('over the end of a line it goes on in the next', box(24, 48).filter(b => b[0] === 'cc-st-see').map(b => b[3]), [47, 247]);
  check('the bars numbered on from the parts before, at the start of each line', (E.R('_ccStBarNos(geo, { bar0: 5, p: pass[0] })') || '').match(/>(\d+)</g), ['>6<', '>8<']);
  check('...a line that begins with an empty bar is numbered from that bar', (E.R('(function() { var q = JSON.parse(JSON.stringify(geo)); q.sys[0].b0 = 0; q.sys[1].b0 = 2; q.at[1].shift(); return _ccStBarNos(q, { bar0: 5, p: pass[0] }); })()') || '').match(/>(\d+)</g), ['>6<', '>8<']);
  check('...never a 1, and not on one part by itself', [(E.R('_ccStBarNos(geo, { bar0: 0, p: pass[0] })').match(/>(\d+)</g) || []), E.R('_ccStBarNos(geo, { p: pass[0] })')], [['>3<'], '']);
  check('a pickup is no bar', J(E.R('_ccScBars([{ id: "a", bars: 4, pick: 4 }, { id: "b", bars: 2 }])')), { a: 0, b: 3 });
  const abc = (o) => L.passAbc(V(), 0, 'F', Object.assign({ slot: 0, per: 4 }, o));
  check('a part that others follow ends in a double bar, the last in a final one', [/\|\]/.test(abc({ end: '||' }).abc), (abc({ end: '||' }).abc.match(/\|\|/g) || []).length, (abc({}).abc.match(/\|\]/g) || []).length], [false, 3, 3]);
  check('one in the same time as the part before does not say it again', [/\nM:none\n/.test(abc({ on: true }).abc), /\nM:4\/4\n/.test(abc({}).abc), /\nQ:/.test(abc({ on: true }).abc)], [true, true, false]);
  check('as many bars a line as there is room for', [L.passPer('4/4', 4, 1000, [], [], [8, 7, 6, 5, 4, 3, 2, 1]), L.passPer('4/4', 4, 560, [], [], [8, 7, 6, 5, 4, 3, 2, 1]), L.passPer('4/4', 4, 1000, [], [])], [8, 4, 4]);
  const mount = fnSrc('_ccScMount') || '', draw = fnSrc('_ccStDraw') || '', geoF = fnSrc('_ccStGeo') || '';
  check('a fifth smaller than it was, the bars shared evenly, fewer a line before anything shrinks', [/\(w < 560 \|\| window\.innerHeight < 480 \? 0\.88 : 1\.12\) \* Math\.pow\(1\.12, _ccScSize\(\)\)/.test(fnSrc('_ccScK') || ''), /abc\(Math\.ceil\(n \/ Math\.ceil\(n \/ Math\.max\(1, most\)\)\) \|\| 1\)/.test(fnSrc('_ccScA') || ''), /while \(out > \(A\.tight \? 1\.05 : 1\.24\) && A\.fewer/.test(draw)], [true, true, true]);
  check('the tempo only where it changes', [/tempo: !i \|\| ps\[i - 1\]\.bpm !== p\.bpm/.test(mount), /A\.read && !A\.quiet && \(A\.names \|\| A\.ups\)\) geo\.tempo/.test(geoF)], [true, true]);
  check('the songbook changed under it: drawn again', /_ccS\.liveSig && _ccS\.liveSig !== sg\) \{ _ccS\.liveSig = sg; _ccPaint\(\); \}/.test(fnSrc('_ccTick') || ''));
  check('Full screen up by the close, on this page only', [/'<button type="button" class="cc-fsb" onclick="WO\.sbmScoreFull\(\)">/.test(fnSrc('_ccOpenSheet') || ''), /\n\.cc-fsb \{ display: none; \}/.test(SRC), /\n\.cc-score \.cc-fsb \{ display: inline-flex;/.test(SRC), /sbmScoreFull: sbmScoreFull/.test(SRC)], [true, true, true, true]);
  check('in it the page is the paper: no window round it', /\.cc-sheet\.cc-score\.is-fs \.sbm-sheet \{ inset: 0; transform: none;/.test(SRC) && /\.cc-score\.is-fs \.sbm-sheet__head, \.cc-score\.is-fs \.cc-foot \{ display: none; \}/.test(SRC));
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})();
