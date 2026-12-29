'use strict';
// Regression harness: a songsheet scanned into notes (2026-12-26).
//
// WHY THIS EXISTS
// The operator, "+ Scan songsheet" drawn on the Songbook's resources window:
// "I want all users to be able to do that through this function. Where they
// have a songsheet and they send it to this scanning function and it will
// write out the music notations and also the lyrics", and "they can opt for
// the sheet to be the default view for that songbook".
//
// A scan saved takes the place of notes somebody may have written by hand,
// bar by bar, for hours; and what it reads is never all right, so the page it
// is put right on has to say truly what is still to be looked at. The reader
// itself is tools/songsheet-read-harness.js's.
//
// So this checks, by running the shipped code:
//   1. files: what can be scanned, a PDF's words put together;
//   2. what a scanned part keeps, and that it goes with the bars it belongs to;
//   3. saving: what a scan takes the place of is kept, and comes back;
//   4. checking it against the sheet: a hymn's verses together, what was
//      changed no longer marked;
//   5. the Sheet view and what a songbook opens on;
//   6. the wiring.
//
// USAGE
//   node tools/songsheet-scan-harness.js [path/to/file.html] [--expect-broken]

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
const fnSrc = (name) => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));
const fnOrStub = (name) => fnSrc(name) || ('function ' + name + '() { throw new Error("' + name + ' is missing"); }');
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }

if (EXPECT_BROKEN) {
  section('negative control: nothing can be scanned');
  check('there is no way to scan a songsheet', /function sbmScan\(/.test(SRC), false);
  check('and no Sheet among the views', /opt\('sheet'/.test(SRC), false);
  done();
}

// ---- the app's own ----
const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const PRE = [sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;'].concat(['lhcChordAscii', 'isChordToken', 'isChordLineGlobal'].map(n => sliceFrom(new RegExp('^function ' + n + '\\s*\\(')) || '')).join('\n');
const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));
const T = (f) => { try { return J(f()); } catch (e) { return 'threw: ' + e.message; } };
const APP = ['_sscanOwn', '_sscanKind', '_sscanCan', '_sscanText', '_sscanLoud', '_sscanBars', '_sscanDs', '_sscanWas', '_sscanBookPut', '_sscanMainPut', '_sscanBack', '_sscanSave', '_sscanSecs',
  '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfTwins', '_ccPfAgain', '_sscanRepWords', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfDone', '_ccPfSend', '_ccPfOn', '_ccPfAct', '_ccPfTo', '_ccPfMarksHtml',
  '_sbvShHas', '_sbvShSet', '_sbvShDef', '_sbvShOn', '_sbvShPut', '_sbvShDefSet', '_ccBook', '_ccScParts', '_ccBack', '_ccScoreHere',
  '_libAttach', '_sscanKeepSheet', '_sscanAttachAgain'];
const box = { window: {}, console, Promise, setTimeout, clearTimeout, Date, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }, File: function (b, n, o) { this.name = n; this.type = (o || {}).type; } };
vm.createContext(box);
vm.runInContext(PRE + '\n' + ENGINE + `
  var said = [], writes = [], redrawn = 0, opened = 0, songs = {}, HERE = 'order_1', _ccS = null, _ccLiveMem = null, _sscan = null, _sbStandaloneId = null, currentOrderData = { id: 'order_1', template: {} };
  var _sbvShPick = {}, _ccPfWait = {}, _ccPfT = 0, E0 = null, REFUSE = '';
  function _ccL() { return window.lhcChords; }
  function escapeHtml(s) { return String(s).replace(/</g, '&lt;'); }
  function _ccLib(b) { return songs[b] || null; }
  function _ccBookId() { return HERE; }
  function _sbmBookNow() { return HERE; }
  function _sbBaseSongId(s) { return s.songId; }
  function _ccSongOf(id) { return SONG; }
  function _ccLsOn() { return E0; }
  function _ccMe() { return 'Ana'; }
  function _ccSteps(s) { return s.steps || 0; }
  function _ccPsKeyOf(p) { return p.key || 'C'; }
  function _ccPsShown(p, steps) { var by = steps - (p.step || 0); return Object.assign({}, p, { notes: p.notes.map(function(n) { return Object.assign({}, n, { m: n.m + by }); }) }); }
  function _ccScLive(s) { return { pass: _ccBook(s.songId).pass }; }
  function _ccPsSecs() { return [{ key: 'verse 1#1', name: 'Verse 1' }, { key: 'verse 2#1', name: 'Verse 2' }]; }
  function _ccSheetOf() { return { rows: [] }; }
  function _ccOwnHere(b) { return _ccL().passOwn((songs[b].display_style || {}).bookPass, HERE); }
  function _ccOwnWrite(b, f, kept) { if (REFUSE) return Promise.reject(new Error(REFUSE)); var ds = songs[b].display_style, all = Object.assign({}, ds.bookPass), m = f(Object.assign({}, all[HERE])); if (Object.keys(m).length) all[HERE] = JSON.parse(JSON.stringify(m)); else delete all[HERE]; ds.bookPass = all; writes.push('own'); return kept(_ccL().passOwn(all, HERE), all[HERE] || {}) ? Promise.resolve() : Promise.reject(new Error('the database did not keep it')); }
  function _ccWrite(b, f, kept) { if (REFUSE) return Promise.reject(new Error(REFUSE)); var ds = songs[b].display_style, k = f(ds.chordBook); ds.chordBook = JSON.parse(JSON.stringify(k)); writes.push('main'); return kept(_ccL().book(ds.chordBook)) ? Promise.resolve() : Promise.reject(new Error('the database did not keep it')); }
  function _sbRecDsWrite(b, f) { if (REFUSE) return Promise.reject(new Error(REFUSE)); f(songs[b].display_style); writes.push('ds'); return Promise.resolve(); }
  function uploadToSupabase(f, dir) { writes.push('up ' + dir.replace(/[a-z0-9]+$/, '*') + '/' + f.name); return Promise.resolve(NOPICS ? { error: 'no' } : { url: 'https://x/' + f.name, path: dir + '/' + f.name }); }
  var NOPICS = false, SONG = { id: 'e1', songId: 's1' };
  function showToast(m, k) { said.push(m); }
  var BOOKOPEN = true, libOpened = 0, libRedrawn = 0;
  window.lpSheetRedraw = function() { libRedrawn++; };
  function _sbmRender() { redrawn++; } function _sbmBookOpen() { return BOOKOPEN; } function sbmScore() { opened++; _ccS = { sid: 'e1', base: 's1' }; } function libScore() { libOpened++; _ccS = { sid: 'e1', base: 's1', main: true, lib: true }; } function _ccPaint() {} function _sscanDraw() {} function _sscanEnd() { _sscan = null; }
  function sbAutoSave() { writes.push('songbook'); } function autoSaveOrder() { writes.push('order'); } function _sbPersistStandaloneTemplate() { writes.push('standalone'); }
  function _ccPfPaint(ids) {} function _ccScDrawn() {} function _ccScAt() { return null; } function _sbmMe() { return 'Ana'; }
  // a stand-in songs table: the row as it is stored, apart from the page's
  // own copy, so a read-back means something
  var stored = {}, READFAIL = '', WRITEFAIL = '', DROPWRITE = false, docsTold = null;
  window._supabase = { from: function() { return { select: function() { return { eq: function(c, id) { return { maybeSingle: function() {
    return Promise.resolve(READFAIL ? { error: READFAIL } : { data: { attachments: (stored[id] || []).slice() } });
  } }; } }; } }; } };
  window.SBQ_SONGS = { updateFields: function(id, patch) {
    if (WRITEFAIL) return Promise.reject(new Error(WRITEFAIL));
    writes.push('songs');
    if (!DROPWRITE) stored[id] = JSON.parse(JSON.stringify(patch.attachments));
    return Promise.resolve({ success: true });
  } };
  window.lpSongDocsChanged = function(b, d) { docsTold = d.map(function(f) { return f.name; }); };
  var SBQ_SONGS = window.SBQ_SONGS;   // a top-level var in the page is a global there too
` + APP.map(fnOrStub).join('\n'), box);
const A = (code) => T(() => vm.runInContext(code, box));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const L = box.window.lhcChords;

section('1. files');
check('what each is', ['a.PDF', 'b.jpeg?x=1', 'c.docx', 'd.doc', 'e.HEIC', 'f.mp3', 'g'].map(n => A('_sscanKind(' + JSON.stringify(n) + ', "")')), ['pdf', 'img', 'docx', 'doc', 'img', '', '']);
check('by its type when its name says nothing', [A('_sscanKind("scan", "image/png")'), A('_sscanKind("scan", "application/pdf")')], ['img', 'pdf']);
const own = 'https://q.supabase.co/storage/v1/object/public/Liturgy%20Files/songbook/';
check('of what is attached: files of our own that hold a sheet, never a link elsewhere or an old Word file', [{ url: own + 'a.pdf' }, { url: own + 'p', kind: 'img' }, { url: own + 'w.docx' }, { url: own + 'w.doc' }, { url: 'https://drive.google.com/x.pdf' }, { url: own + 'song.mp3' }].map(r => A('_sscanCan(' + JSON.stringify(r) + ')')), ['pdf', 'img', 'docx', '', '', '']);
{
  const it = (str, x, y, o) => Object.assign({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10, fontName: 'f1' }, o), go = (l) => A('_sscanText(' + JSON.stringify(l) + ', [2, 0, 0, -2, 0, 1000], 2, function(f) { return { f1: "ABC+Minion", f2: "DEF+MinionPro-It", f3: "XYZ+EngraverFontSet", f4: "XYZ+EngraverFontExtras", f5: "OpusTextStd", f6: "OpusStd" }[f]; })');
  const t = go([it('Bright', 10, 100), it('mor', 60, 100), it('ning', 75, 100), it('o', 200, 50), it('ver the hills', 205, 50), it('\u0153\u0153\u0153', 5, 5, { fontName: 'f3' }), it('m', 9, 9, { fontName: 'f4' }), it('rall.', 300, 300, { fontName: 'f2' }), it('Am7', 40, 300, { fontName: 'f5' }), it('&', 1, 1, { fontName: 'f6' })]);
  check('a word in pieces is one word; words apart stay apart; the notes, letters of a music font, are left out', t.map ? t.map(k => k.s) : t, ['Bright', 'morning', 'over the hills', 'rall.', 'Am7']);
  check('where they stand on the picture, the right way up', t[0] && [t[0].x, t[0].y, t[0].w, t[0].h, t[0].it], [20, 800, 60, 20, false]);
  check('sloping letters are known: they are how it is played', t[3] && t[3].it, true);
  check('how loud it is, from the music font: in letters, in Finale\u2019s, by its common code; a sharp drawn as an m is not one', [['mf', 'ABC+Emmentaler-20'], ['P', 'EngraverFontSet'], ['F', 'Maestro'], ['P', 'Emmentaler-20'], ['m', 'EngraverFontExtras'], ['\ue52d', 'Bravura'], ['\u0153', 'EngraverFontSet']].map(k => A('_sscanLoud(' + JSON.stringify(k[0]) + ', ' + JSON.stringify(k[1]) + ')')), ['mf', 'mp', 'mf', '', '', 'mf', '']);
  check('and it is put with the words, as how it is played', (go([it('Bright morning over', 10, 100), it('F', 40, 60, { fontName: 'f3' })])[1] || {}).s, 'mf');
  check('a scan in a PDF has no words but the scanner\u2019s own', go([it('Scanned with CamScanner', 5, 5)]), []);
  check('written up the side of the page: not read', go([it('Bright morning over the hill', 10, 100), it('Copyright of nobody', 5, 5, { transform: [0, 10, -10, 0, 5, 5] })]).length, 1);
}

section('2. what a scanned part keeps');
const NOTE = (m, s, d) => ({ m, s, d: d || 4, h: m < 60 ? 'l' : 'r' });
const PART = (o) => J(L.normPass(Object.assign({ id: 'p1', name: 'Verse 1', at: 'verse 1#1', meter: '4/4', bpm: 80, bars: 4, step: 0, notes: [0, 1, 2, 3].map(b => NOTE(64, b * 16, 16)), orig: [{ t: 0, u: 'songsheet-lines/s1/a/1.jpg', x: [10, 500, 990] }, { t: 32, u: 'songsheet-lines/s1/a/2.jpg', x: [10, 480.4, 2000] }], chk: [{ t: 16 }, { t: 50 }] }, o)));
{
  const p = PART();
  check('the lines of its sheet, and its bars to be looked at, each a whole bar', [p.orig, p.chk], [[{ t: 0, u: 'songsheet-lines/s1/a/1.jpg', x: [10, 500, 990] }, { t: 32, u: 'songsheet-lines/s1/a/2.jpg', x: [10, 480, 1000] }], [{ t: 16 }, { t: 48 }]]);
  check('never an address from somewhere else', PART({ orig: [{ t: 0, u: 'https://bad.example/x.jpg' }, { t: 0, u: 'a"onerror=1' }] }).orig, undefined);
  check('a part with neither says nothing of them', Object.keys(PART({ orig: [], chk: [] })).filter(k => k === 'orig' || k === 'chk'), []);
  const ins = J(L.passOp(p, { k: 'insbars', b: 1, n: 1, notes: [], marks: [] }).p);
  check('a bar put in: the marks after it go along, the lines too', [ins.chk.map(k => k.t), ins.orig.map(k => k.t)], [[32, 64], [0, 48]]);
  const del = J(L.passOp(p, { k: 'delbars', b: 1, n: 1 }).p);
  check('a marked bar taken out takes its mark', [del.chk.map(k => k.t), del.orig.map(k => k.t)], [[32], [0, 16]]);
  const pk = J(L.passOp(p, { k: 'pick', n: 4 }).p);
  check('begun before the bar line: all of it a bar later', [pk.chk.map(k => k.t), pk.orig.map(k => k.t)], [[32, 64], [16, 48]]);
}
{
  const m = [PART({ id: 'a' }), PART({ id: 'b' })], own1 = [PART({ id: 'z' })];
  check('a scan for one songbook is all it shows', J(L.passHere(m, own1, true)).map(p => p.id + (p.own ? '*' : '')), ['z*']);
  check('its own way of a part stands among the rest, as ever', J(L.passHere(m, [PART({ id: 'b' })], false)).map(p => p.id + (p.own ? '*' : '')), ['a', 'b*']);
  check('all it shows only while it has some', [L.passOnly({ o1: { '~only': 1, z: own1[0] } }, 'o1'), L.passOnly({ o1: { '~only': 1 } }, 'o1'), L.passOnly({ o1: { z: own1[0] } }, 'o1'), L.passOnly(null, 'o1')], [true, false, false, false]);
}

(async () => {
section('3. saved, and put back');
{
  const res = { parts: [{ name: 'Verse 1', at: 'verse 1#1', from: 0, to: 2, meter: '4/4', bpm: 80, bars: 3, notes: [NOTE(64, 12), NOTE(65, 16), NOTE(67, 32)], words: [{ t: 12, w: 'O' }], over: [{ t: 16, w: 'C' }], dyn: [], step: 0, pick: 4, chk: [{ t: 16 }], lines: [{ t: 12, l: 0, x: [20, 200, 980] }, { t: 32, l: 1, x: [20, 970] }], rep: [{ t: 16, k: 'from' }, { t: 48, k: 'back' }] }],
    lines: [{ bars: [{ no: 0, a: 0.02, b: 0.2 }, { no: 1, a: 0.2, b: 0.98 }] }, { bars: [{ no: 2, a: 0.02, b: 0.97 }] }] };
  const start = (o) => { A('songs = { s1: { display_style: ' + JSON.stringify((o && o.ds) || {}) + ' } }; writes = []; said = []; opened = 0; _ccS = null; REFUSE = ""; NOPICS = false; currentOrderData.template = {}; SONG = { id: "e1", songId: "s1" };'); box.__S = { sid: 'e1', base: 's1', step: 'check', items: [{ name: 'my sheet.pdf', file: { name: 'my sheet.pdf', type: 'application/pdf' } }], pics: [{ blob: 'x' }, { blob: 'y' }], res, to: (o && o.to) || 'book', def: !!(o && o.def) }; A('_sscan = __S;'); };
  const mine = { m1: PART({ id: 'm1', name: 'By hand' }) }, hand = { cards: [], pass: [PART({ id: 'h1', name: 'By hand, for everyone' })] };
  start({ ds: { chordBook: hand, bookPass: { order_1: mine } }, def: true });
  A('_sscanSave()'); await wait(40);
  const m = A('songs.s1.display_style.bookPass.order_1') || {}, ids = Object.keys(m).filter(k => m[k] && m[k].id), one = m[ids[0]] || {};
  check('for this songbook: the scan is all it has, the master copy untouched', [ids.length, one.name, m['~only'], A('songs.s1.display_style.chordBook.pass.length'), A('_ccBook("s1").pass.map(function(p) { return p.name; })')], [1, 'Verse 1', 1, 1, ['Verse 1']]);
  check('the picture of each line, from the bar it begins at, its bar lines across it', one.orig && one.orig.map(o => [o.t, /^songsheet-lines\/s1\/\w+\/\d\.jpg$/.test(o.u), o.x]), [[0, true, [20, 200, 980]], [32, true, [20, 970]]]);
  check('its repeat signs', one.rep, [{ t: 16, k: 'from' }, { t: 48, k: 'back' }]);
  check('the bars to look at, the note before the bar line, who and when', [one.chk, one.pick, one.by, !!one.when], [[{ t: 16 }], 4, 'Ana', true]);
  check('what it took the place of is kept', Object.keys(m['~was'] || {}).filter(k => m['~was'][k].id), ['m1']);
  check('the sheet itself is attached to the song', A('SONG.sbFiles.map(function(f) { return f.name; })'), ['my sheet.pdf']);
  check('the songbook opens it as its sheet, since that was ticked', A('currentOrderData.template.sbSheet'), { s1: 1 });
  check('and the page to check it on comes up', [A('opened'), A('_ccS.pf')], [1, { id: one.id, t: 16 }]);
  check('it can be put back, and says so', A('_sscanWas("s1").of + ": " + _sscanWas("s1").words'), 'book: The notes this songbook had before its last scan are kept (1 part).');
  // scanned again: what was there before the FIRST is not lost under the second
  A('_sscan = __S; __S.busy = false; writes = [];'); A('_sscanSave()'); await wait(40);
  const m2 = A('songs.s1.display_style.bookPass.order_1');
  check('a second scan keeps the first as what was there', [Object.keys(m2).filter(k => m2[k] && m2[k].id).length, Object.keys(m2['~was']).filter(k => m2['~was'][k].id).length, m2['~was']['~only']], [1, 1, 1]);
  start({ ds: { bookPass: { order_1: Object.assign({}, m, {}) } } }); A('_sscan = { base: "s1" }'); A('_sscanBack()'); await wait(30);
  check('put back: the songbook\u2019s own notes as they were', [A('_ccBook("s1").pass.map(function(p) { return p.name + (p.own ? "*" : ""); })'), Object.keys(A('songs.s1.display_style.bookPass.order_1')).filter(k => /^~/.test(k))], [['By hand*'], []]);
  // the master copy
  start({ ds: { chordBook: Object.assign({ rows: [{ inst: 'bass', at: 'v#1|x#1', text: 'C' }] }, hand) }, to: 'main' });
  A('_sscanSave()'); await wait(40);
  check('for every songbook: in the master copy\u2019s place, that kept beside it, the rest of its chord book left alone', [A('songs.s1.display_style.chordBook.pass.map(function(p) { return p.name; })'), A('songs.s1.display_style.passWas.list.map(function(p) { return p.name; })'), A('songs.s1.display_style.chordBook.rows.length'), A('songs.s1.display_style.bookPass || null')], [['Verse 1'], ['By hand, for everyone'], 1, null]);
  check('what was there is kept BEFORE it is written over', A('writes.filter(function(w) { return w === "ds" || w === "main"; })'), ['ds', 'main']);
  A('_sscan = { base: "s1" }'); A('_sscanBack()'); await wait(40);
  check('put back, the scan kept in its turn', [A('songs.s1.display_style.chordBook.pass.map(function(p) { return p.name; })'), A('songs.s1.display_style.passWas.list.map(function(p) { return p.name; })')], [['By hand, for everyone'], ['Verse 1']]);
  // refused
  start({ ds: { chordBook: hand } }); A('REFUSE = "no connection"'); A('_sscanSave()'); await wait(40);
  check('a save refused: nothing changed, the window still there, and it says why', [A('_sscan === __S && !__S.busy'), A('__S.note'), A('songs.s1.display_style.bookPass || null'), A('opened')], [true, 'Could not save it: no connection. Nothing has changed; try again.', null, 0]);
  start({ ds: {} }); A('NOPICS = true'); A('_sscanSave()'); await wait(40);
  check('pictures that cannot be stored do not lose the notes', [A('_ccBook("s1").pass.length'), A('_ccBook("s1").pass[0].orig || null'), A('_ccBook("s1").pass[0].chk')], [1, null, [{ t: 16 }]]);
}

section('4. checked against the sheet');
{
  const V = (id, o) => PART(Object.assign({ id, name: id }, o)), v1 = V('v1'), v2 = V('v2', { words: [{ t: 0, w: 'Two' }] }), other = V('c', { notes: [NOTE(72, 0)], orig: [{ t: 0, u: 'songsheet-lines/s1/a/3.jpg', x: [0, 1000] }], chk: [{ t: 0 }] });
  box.__P = [v1, v2, other];
  check('a hymn\u2019s verses are the same bars: each is looked at once', A('_ccPfList(__P)'), [{ id: 'v1', t: 16 }, { id: 'v1', t: 48 }, { id: 'c', t: 0 }]);
  check('verses to one tune are known by their notes and their lines', [A('_ccPfTwins(__P, __P[0]).map(function(p) { return p.id; })'), A('_ccPfTwins(__P, __P[2]).length')], [['v2'], 0]);
  box.__Q = [v1, V('v2', { notes: v1.notes.concat([NOTE(80, 0, 2)]) }), V('v3', { orig: [] })];
  check('one changed on its own, or that was never scanned, is not its twin', A('_ccPfTwins(__Q, __Q[0]).length'), 0);
  A('songs = { s1: { display_style: { chordBook: { pass: __P } } } };');
  const as = A('_ccPfAs(SONG, "v2", Object.assign({}, __P[0], { notes: [{ m: 71, s: 0, d: 16, h: "r" }], chk: [{ t: 48 }], when: "now" }))');
  check('put right in one, it is put right in the other, its words its own', [as.id, as.notes.map(n => n.m), as.words, as.chk, as.when], ['v2', [71], [{ t: 0, w: 'Two' }], [{ t: 48 }], 'now']);
  check('and it is said', A('_ccPfAlso(__P, ["v2", "c"])'), ' Changed in v2, c too, which have the same music.');
  // a repeat written out: the same bars of the sheet a second time, elsewhere
  // in the part or in another, on from the middle of a line
  {
    const N1 = (b, m) => NOTE(m, b * 16, 16), up = 'songsheet-lines/s1/a/1.jpg', nx = 'songsheet-lines/s1/a/2.jpg';
    const first = PART({ id: 'r1', name: 'Chorus', bars: 4, notes: [N1(0, 60), N1(1, 62), N1(2, 60), N1(3, 64)], orig: [{ t: 0, u: up, x: [0, 400, 990] }, { t: 32, u: up, x: [0, 400] }, { t: 48, u: nx, x: [300, 900] }], chk: [{ t: 0 }, { t: 32 }] });
    const again = PART({ id: 'r2', name: 'Chorus (2)', bars: 2, notes: [N1(0, 60), N1(1, 67)], orig: [{ t: 0, u: up, x: [0, 400] }, { t: 16, u: nx, x: [0, 300] }], chk: [{ t: 0 }] }), mine = PART({ id: 'r3', name: 'Tag', bars: 1, notes: [N1(0, 61)], orig: [{ t: 0, u: up, x: [0, 400] }], chk: [{ t: 0 }] });
    box.__R = [first, again, mine]; A('songs = { s1: { display_style: { chordBook: { pass: __R } } } };');
    check('the same place on the sheet is the same bar, wherever its line begins', [A('_ccPfWhere(__R[0], 0) === _ccPfWhere(__R[0], 32)'), A('_ccPfWhere(__R[0], 0) === _ccPfWhere(__R[1], 0)'), A('_ccPfWhere(__R[0], 48) === _ccPfWhere(__R[1], 16)')], [true, true, false]);
    check('...looked at once', A('_ccPfList(__R).length'), 1);
    box.__one = J(L.normPass(Object.assign({}, first, { notes: [NOTE(72, 0, 8), NOTE(74, 8, 8), N1(1, 62), N1(2, 60), N1(3, 64)], chk: [{ t: 32 }], when: 'now' })));
    const r = A('_ccPfAgain(SONG, __R, __R[0], __one)');
    check('one put right: put right the second time too, and no longer marked there', [r.one.notes.map(n => n.m + '@' + n.s).join(' '), r.one.chk || null], ['72@0 74@8 62@16 72@32 74@40 64@48', null]);
    check('...and in the other part, one that was read otherwise there left alone', r.also.map(q => [q.id, q.notes.map(n => n.m + '@' + n.s).join(' '), q.ts]), [['r2', '67@16 72@0 74@8', [0]]]);
    const o = A('_ccPfAs(SONG, "r2", __one, _ccPfAgain(SONG, __R, __R[0], __one).also[0])');
    check('...kept as that part, its other bars and its name its own', [o.name, o.notes.map(n => n.m + '@' + n.s).join(' '), o.chk || null, o.when], ['Chorus (2)', '72@0 74@8 67@16', null, 'now']);
    check('nothing put right, or a bar more in it than there was: nothing else is touched', [A('_ccPfAgain(SONG, __R, __R[0], __R[0]).also.length'), A('_ccPfAgain(SONG, __R, __R[0], Object.assign({}, __one, { bars: 5 })).also.length')], [0, 0]);
    // both saves ask it, the part itself before the parts beside it
    const ls = fnSrc('_ccLsSave') || '', ps = fnSrc('_ccPsSave') || '';
    check('asked by the page\u2019s save and the editor\u2019s', [/one = again\(id, one, w, X\.tie, \[\]\);\s*twins\(id, X\.own, one, w, X\.tie\);\s*again\(id, one, w, X\.tie, shown\);/.test(ls), /one = _ccPfAgain\(song, \[\], p0, one\)\.one;/.test(ps)], [true, true]);
    A('songs = { s1: { display_style: { chordBook: { pass: __P } } } };');
  }
  check('what was done with the sheet\u2019s repeats is said', [A('_sscanRepWords({ reps: 1, go: "D.S. al Coda", parts: [{}] })'), A('_sscanRepWords({ reps: 2, go: "", parts: [{ rep: [{ t: 0 }] }] })'), A('_sscanRepWords({ reps: 0, go: "D.C.", parts: [{}] })')],
    ['This sheet has a repeat and goes back at \u201cD.S. al Coda\u201d. It is written out below in the order it is sung.', 'This sheet has 2 repeats. Where the words are the same each time the repeat signs are kept, and Play follows them.', 'This sheet goes back at \u201cD.C.\u201d. It is written out below in the order it is sung.']);
  check('...in the window, which no longer says they are not read', [/if \(R\.reps \|\| R\.go\) b \+= /.test(SRC), /Rolled chords and tremolos are not read yet/.test(SRC), /Grace notes, swells, rolled chords and repeat signs are not read/.test(SRC)], [true, true, false]);
  // looked at and found right
  A('writes = []; _ccS = { sid: "e1", base: "s1", view: "score", pf: { id: "v1", t: 16 } }; E0 = null;');
  A('_ccPfAct("pf-ok", 0)');
  check('It is right: marked no more, in every verse, and on to the next', [A('_ccBook("s1").pass.map(function(p) { return (p.chk || []).map(function(k) { return k.t; }).join(); })'), A('_ccS.pf')], [['48', '48', '0'], { id: 'v1', t: 48 }]);
  await wait(1300);
  check('kept on the song a moment later, once', A('writes'), ['main']);
  check('the time it was last changed is left as it was, so nobody is told it was changed', A('songs.s1.display_style.chordBook.pass[0].when || ""'), v1.when);
  A('_ccPfAct("pf-step", 1)');
  check('on past the end of a part is the next one\u2019s first bar', A('_ccS.pf'), { id: 'v2', t: 0 });
  A('_ccPfAct("pf-next", 0)');
  check('Next goes on from there, and round', [A('_ccS.pf')], [{ id: 'c', t: 0 }]);
  // with a change to it not saved yet
  A('_ccS.pf = { id: "v1", t: 48 }; var X0 = JSON.parse(JSON.stringify(songs.s1.display_style.chordBook.pass[0])); E0 = { parts: { v1: { from: JSON.stringify(X0), p: Object.assign({}, X0, { bpm: 99 }) } } };');
  A('_ccPfAct("pf-ok", 0)');
  check('with changes not saved, those are kept and only the mark goes', [A('E0.parts.v1.p.bpm'), A('E0.parts.v1.p.chk || null'), A('JSON.parse(E0.parts.v1.from).chk || null')], [99, null, null]);
  A('E0 = null'); await wait(1300);
  const line = A('_ccPfLine(__P[0], 48)');
  check('which line a bar is on, and which bar of it', [line.i, line.k], [1, 1]);
}

section('5. the Sheet view');
{
  A('_sbvShPick = {}; currentOrderData.template = {}; songs = { s1: { display_style: { chordBook: { pass: __P } } }, s2: { display_style: {} } }; writes = [];');
  const on = (id) => A('_sbvShOn({ id: "e' + id + '", songId: "' + id + '" })');
  check('the words, until somebody chooses', [on('s1'), on('s2')], [false, false]);
  A('_sbvShDefSet("s1", "all")');
  check('every song with a sheet opens as its sheet; one without does not', [on('s1'), on('s2'), A('currentOrderData.template.sbSheet')], [true, false, { all: 1 }]);
  check('kept with the service, for everyone', A('writes'), ['songbook', 'order']);
  A('_sbvShPut({ id: "es1", songId: "s1" }, false)');
  check('the words chosen on this device stay chosen here', on('s1'), false);
  A('_sbvShPick = {}; _sbvShDefSet("s1", "")');
  check('but this song on the words', [on('s1'), A('currentOrderData.template.sbSheet')], [false, { all: 1, s1: 0 }]);
  A('currentOrderData.template = {}; _sbvShDefSet("s1", "song")'); check('one song alone', A('currentOrderData.template.sbSheet'), { s1: 1 });
  A('_sbvShDefSet("s1", "")'); check('and back, leaving nothing behind', A('currentOrderData.template.sbSheet'), {});
  A('writes = []; _sbStandaloneId = "sb_1"; _sbvShDefSet("s1", "song")'); check('a songbook of its own keeps it in its own row', A('writes'), ['standalone', 'songbook']);
  A('_sbStandaloneId = null;');
  const parts = (o) => { box.__B = { pass: [PART(Object.assign({ id: 'w' }, o))] }; return A('_ccScParts(SONG, __B).map(function(x) { return x.p ? x.p.id : "gap " + x.gap; })'); };
  check('a sheet scanned whole leaves no section missing', parts({ at: '' }), ['w']);
  check('one laid out by its words says which are', parts({ at: 'verse 1#1' }), ['w', 'gap verse 2#1']);
  // The bars are numbered from the order shown, so a part the words have no
  // section for must not be pushed past the rest: the master copy's "Intro,
  // freely (bars 1-3)" came out bars 76-78 in the song library (gotcha 234).
  const some = (list, stored) => { box.__B = { pass: list.map(o => PART(o)) }; return A('_ccScParts(SONG, __B, ' + !!stored + ').map(function(x) { return x.p ? x.p.id : "gap " + x.gap; })'); };
  check('every part in a section of its own: the words say the order, master copy or not', [some([{ id: 'b', at: 'verse 2#1' }, { id: 'a', at: 'verse 1#1' }]), some([{ id: 'b', at: 'verse 2#1' }, { id: 'a', at: 'verse 1#1' }], true)], [['a', 'b'], ['a', 'b']]);
  check('a songbook puts a part whose section the words have not last, as it always did', some([{ id: 'i', at: 'intro#1' }, { id: 'a', at: 'verse 1#1' }]), ['a', 'gap verse 2#1', 'i']);
  check('the master copy keeps the order it was written in, and still says what is missing', some([{ id: 'i', at: 'intro#1' }, { id: 'a', at: 'verse 1#1' }], true), ['i', 'a', 'gap verse 2#1']);
  // The offer to write a section out is decided by a part's NAME as well as
  // its `at`: the Ending of Wonderful Child is the [Ending] section's music,
  // filed with the last chorus, and the library offered to write out an
  // Ending it already had. Moving its `at` instead cut its chord names in
  // the 25 Dec songbook from a full progression to one chord, so only the
  // offer goes by the name (gotcha 234).
  check('a section a part is named for is not offered to be written out', some([{ id: 'e', at: 'verse 1#1', name: 'Verse 2' }]), ['e']);
  check('...the bars written into the name are no part of it', some([{ id: 'e', at: 'verse 1#1', name: 'Verse 2 (bars 5\u20138)' }]), ['e']);
  check('...a part named for nothing in the words still leaves the offer', some([{ id: 'e', at: 'verse 1#1', name: 'Tag' }]), ['e', 'gap verse 2#1']);
  check('...and the master copy\u2019s own order does the same', some([{ id: 'i', at: 'intro#1', name: 'Verse 2' }], true), ['i', 'gap verse 1#1']);
  check('a part with no name takes its section\u2019s', (() => { box.__B = { pass: [PART({ id: 'i', at: 'intro#1', name: '' }), PART({ id: 'a', at: 'verse 1#1', name: '' })] }; return A('_ccScParts(SONG, __B, true).map(function(x) { return x.name; })'); })(), ['A written-out passage', 'Verse 1', 'Verse 2']);
}

section('6. the wiring');
{
  const body = (n) => fnSrc(n) || '';
  check('Files / Links opens in the middle, a + beside its close', /_sbmSheetMid\('resources'\)/.test(body('sbmResources')) && /sbm-res__plus" onclick="WO\.sbvResAdd\(\)"/.test(body('sbmResources')));
  check('in the middle on a phone too', /\.sbm-sheet-backdrop\.is-mid \.sbm-sheet \{ left: 50%; right: auto; bottom: auto; top: 50%; transform: translate\(-50%, -50%\);/.test(SRC));
  check('the + scans a songsheet, attaches a file, adds a link', ['WO.sbmScan()', 'WO.sbAttachFile(', 'WO.sbAddSongLink('].every(x => body('sbvResAdd').includes(x)));
  check('one already attached is scanned from its row', /_sscanCan\(r\) \? '<button class="sbm-res__more sbm-res__notes"/.test(body('sbmResources')));
  check('Sheet is among the views, and with none yet it is the way to scan one', /opt\('sheet', _sbvShHas\(song\) \? 'Sheet' :/.test(body('_sbvControlsHtml')) && /if \(v === 'sheet'\) \{ if \(_sbvShHas\(song\)\) \{[^}]*\} else \{ _sbmRender\(\); sbmScan\(\); \} return; \}/.test(body('sbmViewPick')));
  check('the sheet stands in the place of the words and of the score', /showLyrics = view !== 'choir' && !showSheet/.test(body('_sbmRender')) && /showScore = hasChoir && view === 'choir' && !showSheet/.test(body('_sbmRender')) && /if \(showSheet\) _sbvShMount\(\);/.test(body('_sbmRender')));
  check('Lyrics Only and Chords + Lyrics go back to the words', /^\s*_sbvShPut\(song, false\);/m.test(body('sbmChords')));
  check('drawing from the sheet brings the words up', /_sbvShOn\(shs\)\) \{ _sbvShPut\(shs, false\); _sbmRender\(\);/.test(body('sbmDraw')));
  check('editing from the sheet is its own page', /if \(_sbvShOn\(song\)\) \{ sbmScore\(\); return; \}/.test(body('sbmEdit')));
  check('auto scroll goes to the end of the music', /\.sbm-lyrics, \.sbm-score, \.sbv-sh/.test(body('_ascEnd')));
  check('two people\u2019s choices of it are put together song by song', /sbSheet: 'map'/.test(SRC));
  check('a songbook of its own with nothing else to keep keeps this', /tpl\.sbSheet && Object\.keys\(tpl\.sbSheet\)\.length > 0/.test(body('_sbPersistStandaloneTemplate')));
  check('the reader is fetched only when something is scanned, in a worker', /new Worker\(_SSCAN_SRC\)/.test(body('_sscanDesk')) && !/<script[^>]+songsheet-reader/.test(SRC));
  check('leaving a scan not saved is asked about', /step !== 'check'\) \{ _sscanEnd\(\); return; \}\s*window\.lhcAskDelete\(/.test(body('sbmScanClose')));
  check('a correction saved from the page goes to its twins, and one from the editor', /twins\(id, X\.own, one, w, X\.tie\);/.test(body('_ccLsSave')) && /_ccPfTwins\(shown, p0\)/.test(body('_ccPsSave')));
  check('a bar put right is marked no more once it is saved', /out = _ccPfOff\(out, out\.chk\.map/.test(body('_ccLiveKeep')));
  check('and the way in is there', ['sbmScan', 'sbmScanClose', 'sbvShDefault', 'sbvShSize'].every(n => new RegExp('\\b' + n + ': ' + n + '\\b').test(SRC)));
}

section('7. scanned from the song library, where there is no songbook');
{
  const body = (n) => fnSrc(n) || '';
  // _ccBack draws again whichever of the two is showing these notes, and
  // _ccScoreHere opens the page the scan was asked from (gotcha 234).
  A('BOOKOPEN = true; redrawn = 0; libRedrawn = 0; opened = 0; libOpened = 0; HERE = "order_1"; _ccBack(); _ccScoreHere();');
  check('from a songbook: the song view, and the songbook\u2019s own page', [A('redrawn'), A('libRedrawn'), A('opened'), A('libOpened')], [1, 0, 1, 0]);
  A('BOOKOPEN = false; redrawn = 0; libRedrawn = 0; opened = 0; libOpened = 0; HERE = ""; _ccBack(); _ccScoreHere();');
  check('from the library: its Sheet tab, and the library\u2019s own page', [A('redrawn'), A('libRedrawn'), A('opened'), A('libOpened')], [0, 1, 0, 1]);
  A('HERE = "order_1";');
  check('the scan is for the song it is handed, not the one in front of a songbook', /function sbmScan\(i, from\) \{\s*if \(from\) _ccLibSong = from;\s*var song = from \|\| _sbmSong\(\);/.test(body('sbmScan')));
  check('the songsheet goes to the songbook\u2019s copy, or to the library song itself', /if \(_ccBookId\(\)\) \{ song\.sbFiles = [\s\S]*?sbAutoSave\(\);[\s\S]*?\n\s*return _libAttach\(S\.base, l\)/.test(body('_sscanKeepSheet')));
  check('and the library song keeps it as a document, nothing else in the row touched', /SBQ_SONGS\.updateFields\(base, \{ attachments: had\.concat\(add\) \}\)/.test(body('_libAttach')));
}
section('8. a photo of two pages, and another song on it');
{
  const body = (n) => fnSrc(n) || '';
  // The reader is told which song is being scanned, so it can tell this
  // song's lines from the facing page's (gotcha 235).
  check('the write step is told the song\u2019s name', /title: lib\.title \|\| song\.title \|\| ''/.test(body('_sscanWrite')));
  check('the check step says a photo held two pages', /if \(R\.pages2\) b \+=[\s\S]*?held two pages at once/.test(body('_sscanCheckHtml')));
  check('...and that each page is read by itself', /no line runs across the fold/.test(body('_sscanCheckHtml')));
  check('it says how many lines were another song', /if \(R\.other\) b \+=[\s\S]*?another song, by the title printed over/.test(body('_sscanCheckHtml')));
  check('one line or many, said as such', /R\.other === 1 \? 'One line is' : R\.other \+ ' lines are'/.test(body('_sscanCheckHtml')));
  check('a line nothing was read from is not shown to be checked', /if \(!l\.p \|\| !S\.pics\[i\]\) return '';/.test(body('_sscanCheckHtml')));
  check('and two pages take longer to read', /longer for a photo of two pages at once/.test(SRC));
}

section('9. the sheet is kept with the song, or said not to be');
// It used to be started and left to itself: a write that did not land said so
// in a toast that flew past, and the file sat in storage named by nothing
// (gotcha 236).
{
  const res = { parts: [{ name: 'Verse 1', at: '', from: 0, to: 0, meter: '4/4', bpm: 80, bars: 1, notes: [NOTE(64, 0)], words: [], over: [], dyn: [], step: 0, chk: [], lines: [] }], lines: [] };
  const start = (o) => {
    A('songs = { s1: { id: "s1", display_style: {}, attachments: [] } }; stored = { s1: ' + JSON.stringify((o && o.had) || []) + ' };'
      + ' writes = []; said = []; opened = 0; libOpened = 0; _ccS = null; REFUSE = ""; NOPICS = ' + (!!(o && o.nopics)) + ';'
      + ' READFAIL = "' + ((o && o.readfail) || '') + '"; WRITEFAIL = "' + ((o && o.writefail) || '') + '"; DROPWRITE = ' + (!!(o && o.dropwrite)) + ';'
      + ' docsTold = null; HERE = "' + ((o && o.here) || '') + '"; BOOKOPEN = false; SONG = { id: "e1", songId: "s1" };');
    box.__S = { sid: 'e1', base: 's1', step: 'check', items: [{ name: 'hymn 22.jpg', file: { name: 'hymn 22.jpg', type: 'image/jpeg' } }], pics: [], res, to: 'main' };
    A('_sscan = __S;');
  };
  // kept, with what the song already had
  start({ had: [{ url: 'https://x/old.pdf', name: 'An older sheet' }] });
  A('_sscanSave()'); await wait(60);
  check('the sheet is one of the song\u2019s documents, after the ones it had', A('stored.s1.map(function(f) { return f.name; })'), ['An older sheet', 'hymn 22.jpg']);
  check('kept with its address and where it is stored', A('stored.s1[1]'), { url: 'https://x/hymn 22.jpg', name: 'hymn 22.jpg', type: 'image/jpeg', storagePath: 'songbook/hymn 22.jpg' });
  check('this device\u2019s copy and the library page are told', [A('songs.s1.attachments.length'), A('docsTold')], [2, ['An older sheet', 'hymn 22.jpg']]);
  check('the notes first, then the file, then the row', [A('writes'), A('_sscan'), A('libOpened')], [['main', 'up */hymn 22.jpg', 'songs'], null, 1]);
  check('and nothing is said about it going wrong', A('said.filter(function(m) { return /not kept/.test(m); })'), []);
  // what another device added since is not dropped
  start({ had: [] });
  A('_sscan = __S; stored.s1 = [{ url: "https://x/added.pdf", name: "Added elsewhere" }];');
  A('_sscanSave()'); await wait(60);
  check('a document another device added meanwhile is not written over', A('stored.s1.map(function(f) { return f.name; })'), ['Added elsewhere', 'hymn 22.jpg']);
  // the write is refused
  start({ writefail: 'permission denied' });
  A('_sscanSave()'); await wait(60);
  check('a write refused: the notes are still saved, and it says so plainly', [A('_ccBook("s1").pass.length'), A('said.filter(function(m) { return /not kept with the song/.test(m); }).length')], [1, 1]);
  check('...naming the reason', A('said.join(" | ").indexOf("permission denied") > -1'), true);
  // the write touched no row, and answered as if it had
  start({ dropwrite: true });
  A('_sscanSave()'); await wait(60);
  check('a write that touched no row is caught by reading it back', A('said.filter(function(m) { return /did not keep it/.test(m); }).length'), 1);
  check('...and this device does not pretend it has it', A('songs.s1.attachments.length'), 0);
  // the row cannot be read at all
  start({ readfail: 'no connection' });
  A('_sscanSave()'); await wait(60);
  check('a row that cannot be read is not written over', [A('stored.s1'), A('said.filter(function(m) { return /could not be read/.test(m); }).length')], [[], 1]);
  // a second try needs no second upload
  start({ writefail: 'permission denied' });
  A('_sscanSave()'); await wait(60);
  A('WRITEFAIL = ""; writes = []; said = [];');
  A('_sscanAttachAgain("s1", [{ url: "https://x/hymn 22.jpg", storagePath: "songbook/hymn 22.jpg", name: "hymn 22.jpg", mimeType: "image/jpeg" }])');
  await wait(40);
  check('trying again attaches it without sending the file twice', [A('stored.s1.map(function(f) { return f.name; })'), A('writes'), A('said')], [['hymn 22.jpg'], ['songs'], ['The sheet is kept with the song']]);
  // a songbook keeps it on its own copy, not on the library song
  start({ here: 'order_1' });
  A('_sscanSave()'); await wait(60);
  check('from a songbook it goes on the songbook\u2019s copy, and the library row is untouched', [A('SONG.sbFiles.map(function(f) { return f.name; })'), A('stored.s1'), A('writes.indexOf("songbook") > -1')], [['hymn 22.jpg'], [], true]);
  // nothing to attach
  start({});
  box.__S.items = [{ name: 'one already here', kind: 'img', url: 'https://x/a.jpg' }];
  A('_sscan = __S;'); A('_sscanSave()'); await wait(60);
  check('a sheet already on the song is not uploaded again, and nothing is said', [A('writes.filter(function(w) { return w === "up songbook" || w === "songs"; })'), A('said.filter(function(m) { return /not kept/.test(m); })')], [[], []]);
  // the window closed while it was being kept: that is the one time nobody
  // would otherwise learn it had not been
  start({ writefail: 'permission denied' });
  A('_sscanSave(); _sscan = null;'); await wait(60);
  check('a sheet not kept is said even after the window has gone', A('said.filter(function(m) { return /not kept with the song/.test(m); }).length'), 1);
  start({});
  A('_sscanSave(); _sscan = null;'); await wait(60);
  check('...but a sheet that was kept says nothing to nobody', [A('stored.s1.length'), A('said')], [1, []]);
}

done();
})();
