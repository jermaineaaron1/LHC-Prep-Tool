'use strict';
// Regression harness: a songbook's own written-out notes, the main song's left
// as they are (2026-12-24).
//
// WHY THIS EXISTS
// The operator, with a songsheet written out note for note and its last chorus
// up in A flat, and a service whose chords have that chorus in G: "I want that
// notation to be saved as the main song in the song library. And this version
// in the 25 Dec should cater to the keys that has been written out in the
// songbook". A song had one set of written-out notes, every songbook's: moved
// to G for one service, the songsheet's was gone from the library.
//
// So this checks, by running the shipped code against a stand-in database:
//   1. a songbook's own parts in the place of the main song's, there only;
//   2. what is written, and that nothing else on the song is touched;
//   3. whose a changed part is saved as;
//   4. going back to the main song's;
//   5. what the pages say, and other devices hearing of it.
//
// USAGE
//   node tools/songbook-own-notes-harness.js [path/to/file.html] [--expect-broken]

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
  section('negative control: one set of notes, every songbook\'s');
  check('ABSENT: a songbook\'s own parts', /function _ccOwnWrite\(/.test(SRC), false);
  check('ABSENT: whose they are saved as', /function _ccPsWhose\(/.test(SRC), false);
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exit(failures ? 1 : 0);
}

const ENGINE = (() => { const i = SRC.indexOf('window.lhcChords = (function() {'); const j = SRC.indexOf('\n})();', i); return i < 0 || j < 0 ? '' : SRC.slice(i, j + 6); })();
const FNS = ['_ccPfAgain', '_ccPfTwins', '_ccPfAs', '_ccPfAlso', '_ccPfOff', '_ccPfList', '_ccPfAny', '_ccPfWhere', '_ccPfLine', '_ccPfHtml', '_ccPfMarksHtml', '_ccLive', '_ccLiveOne', '_ccLiveKeep', '_ccScSize', '_ccScPlayWords', '_ccSeeHtml', '_ccBook', '_ccBookId', '_ccOwnHere', '_ccOwnWrite', '_ccOwnTake', '_ccWrite', '_ccAdopt', '_ccLiveOf', '_ccLib', '_ccL', '_sbDsFresh', '_sbRecDsWrite', '_sbRecDsWriteNow',
  '_ccScLive', '_ccLsOn', '_ccLsHtml', '_ccLsToolsHtml', '_ccPsMain', '_ccPsSave', '_ccPsWhose', '_ccPsMainHas', '_ccPsAct', '_ccPsOpen', '_ccPsViewHtml', '_ccPsBookHtml', '_ccOwnTgHtml', '_ccOwnTag', '_ccScHtml', '_ccScParts', '_ccScWords', '_ccScOpen', '_ccPsSegHtml', '_ccPsSpeedHtml', '_ccPsShown'];
const J = (x) => JSON.parse(JSON.stringify(x));
const wait = () => new Promise(r => setTimeout(r, 5));

const part = (id, name, at, m, o) => Object.assign({ id: id, name: name, at: at, meter: '4/4', bpm: 90, bars: 1, step: 0, notes: [{ m: m, s: 0, d: 4 }], marks: [], when: 'then' }, o || {});
function env(stored, bookId) {
  const db = { ds: J(stored), writes: 0, failRead: false, keep: true };
  const e = {
    Math, JSON, String, Number, Object, Array, isFinite, parseInt, parseFloat, Date, Promise, RegExp, console, setTimeout: (f) => { }, clearTimeout: () => {},
    escapeHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    toasts: [], asks: [], asked: 'save', dels: [], delOk: true, painted: 0, sent: 0, db: db, bookNow: bookId
  };
  const STATE = { songs: [{ id: 's1', title: 'A Song', display_style: J(stored) }] };
  e.STATE = STATE;
  e.window = {
    STATE: STATE,
    lhcAskDelete: (o) => { e.dels.push(o); return Promise.resolve(e.delOk); },
    _supabase: { from: () => ({ select: (cols) => ({ eq: () => ({ maybeSingle: () => {
      if (db.failRead) return Promise.resolve({ error: { message: 'no answer' } });
      const data = {};
      if (cols === 'display_style') data.display_style = J(db.ds);
      String(cols).split(',').forEach(c => { const m = /^(\w+):display_style->(\w+)$/.exec(c); if (m) data[m[1]] = db.ds[m[2]] === undefined ? null : J(db.ds[m[2]]); });
      return Promise.resolve({ data: data });
    } }) }) }) }
  };
  e.SBQ_SONGS = { updateDisplayStyle: (id, ds) => { db.writes++; if (db.keep) db.ds = J(ds); return Promise.resolve(); } };
  vm.createContext(e);
  vm.runInContext(PRE + '\n' + ENGINE + `
    var _ccS = null, _ccNow = '', _CC_LENS = [], _CC_LS_TOOLS = [], _ccLiveMem = null, _CC_SC_KEY = 'k', _ccScSzMem = 0;
    function _ccSheetOf() { return { rows: [], spots: [] }; } function _ccPsKeyName() { return 'F'; } function _ccShown(c) { return c; }
    function _sbmBookNow() { return bookNow; }
    function _sbmLiveSend() { sent++; }
    function _ccSongOf() { return { id: 's1', title: 'A Song' }; }
    function _sbBaseSongId(s) { return s.id; }
    function _ccSteps() { return 0; }
    function _ccMe() { return 'Ada'; }
    function _ccPaint() { painted++; }
    function _ccStop() {} function _ccDecorate() {} function _sbmMarksQueue() {} function _ccDirty() { return false; }
    function _ascBtn() { return ''; } function _ccNamesBtn() { return ''; }
    function _ccPsKeyOf(p) { return p.key || 'F'; }
    function _ccPsWhere(p) { return p.at; }
    function _ccPsSecs() { return [{ key: 'verse#1', name: 'Verse' }, { key: 'chorus#1', name: 'Chorus' }]; }
    function showToast(m, t) { toasts.push([m, t]); }
    function _sbmAskUnsaved(o) { asks.push(o); return Promise.resolve(asked); }
  ` + FNS.concat([...new Set((SRC.match(/^  function _cc(?:Say|Alt)\w+(?=\()/gm) || []).map(s => s.replace('  function ', '')))].concat(['_ccScName', '_ccScBars'])).map(fnOrStub).join('\n'), e);
  e.R = (code) => { try { return vm.runInContext(code, e); } catch (x) { return 'threw: ' + x.message; } };
  return e;
}
const PRE = [
  sliceFrom(/^var CHORD_TOKEN_RE = /) || 'var CHORD_TOKEN_RE = /^$/;',
  fnSrc('lhcChordAscii', '') || '', fnSrc('isChordToken', '') || '', fnSrc('isChordLineGlobal', '') || ''
].join('\n');

const MAIN = () => ({ cover: { url: 'x' }, recInstrumentNames: { a: 'Piano' }, chordBook: { cards: [{ id: 'k1', chord: 'F', notes: [53, 57, 60] }], seqs: [], pass: [part('v', 'Verse', 'verse#1', 65), part('c', 'Last chorus, in A flat', 'chorus#1', 68, { key: 'Ab' })] } });
const OWNC = part('c', 'Last chorus, in G', 'chorus#1', 67, { key: 'G' });
const names = (E) => E.R('_ccBook("s1").pass.map(function(p) { return p.id + ":" + p.name + ":" + p.notes[0].m + (p.own ? ":own" : ""); })');
const A = 'order_a', B = 'order_b';

(async function() {
section('1. whose notes a songbook shows');
{
  const st = MAIN(); st.bookPass = { [A]: { c: OWNC } };
  const E = env(st, A);
  check('its own in the place of the main song\'s, the rest the main song\'s', J(names(E)), ['v:Verse:65', 'c:Last chorus, in G:67:own']);
  check('...in its own key', E.R('_ccBook("s1").pass[1].key'), 'G');
  E.bookNow = B;
  check('another songbook: the main song\'s', J(names(E)), ['v:Verse:65', 'c:Last chorus, in A flat:68']);
  E.bookNow = '';
  check('no songbook open: the main song\'s', J(names(E)), ['v:Verse:65', 'c:Last chorus, in A flat:68']);
  E.bookNow = A; E.R('_ccS = { base: "s1", main: true }');
  check('the main song\'s looked at from there', J(names(E)), ['v:Verse:65', 'c:Last chorus, in A flat:68']);
  check('...and that it has its own is still known', E.R('_ccOwnHere("s1").length'), 1);
  E.R('_ccS = { base: "another", main: true }');
  check('...looked at for that song only', J(names(E))[1], 'c:Last chorus, in G:67:own');
  E.R('_ccS = null');
  check('one the main song no longer has is kept, last', J(E.R('lhcMain = _ccL().passHere([], _ccL().passOwn({ q: { c: { id: "c", name: "Mine", notes: [] } } }, "q")).map(function(p) { return p.name + (p.own ? ":own" : ""); })')), ['Mine:own']);
  check('nothing kept, or not a songbook: none of its own', J(E.R('[_ccL().passOwn(null, "q").length, _ccL().passOwn({ q: null }, "q").length, _ccL().passOwn({ q: { a: null } }, "q").length, _ccL().passOwn({}, "constructor").length, _ccL().passOwn({ q: { a: { id: "a" } } }, "").length]')), [0, 0, 0, 0, 0]);
  check('the cards and the main song\'s own list are the song\'s, untouched by it', J(E.R('[_ccBook("s1").cards.length, STATE.songs[0].display_style.chordBook.pass[1].name]')), [1, 'Last chorus, in A flat']);
}

section('2. what is written');
{
  const st = MAIN(); st.bookPass = { [B]: { v: part('v', 'Theirs', 'verse#1', 70) } };
  const E = env(st, A);
  // another device gave the song a chord card since this one read it
  E.db.ds.chordBook.cards.push({ id: 'k2', chord: 'C', notes: [48, 52, 55] }); E.db.ds.partColours = { men: '#123' };
  const main = JSON.stringify(E.db.ds.chordBook);
  E.R('done = null; _ccOwnWrite("s1", function(m) { m.c = ' + JSON.stringify(OWNC) + '; return m; }, function(ps) { return ps.length === 1; }).then(function() { done = "ok"; }, function(x) { done = x.message; })'); await wait();
  check('kept', E.done, 'ok');
  check('the main song\'s book exactly as it was, another device\'s card and all', JSON.stringify(E.db.ds.chordBook) === main);
  check('...the song\'s other settings too', J([E.db.ds.cover, E.db.ds.partColours, E.db.ds.recInstrumentNames]), [{ url: 'x' }, { men: '#123' }, { a: 'Piano' }]);
  check('...and another songbook\'s own', J([Object.keys(E.db.ds.bookPass || {}).sort(), ((E.db.ds.bookPass || {})[B] || { v: {} }).v.name]), [[A, B], 'Theirs']);
  check('shown at once', J(names(E))[1], 'c:Last chorus, in G:67:own');
  check('the others are told', E.sent > 0);
  // taken off again
  E.R('_ccOwnWrite("s1", function(m) { delete m.c; return m; }, function(ps) { return !ps.length; })'); await wait();
  check('its last one taken off: only the other songbook\'s left', J(Object.keys(E.db.ds.bookPass || {})), [B]);
  E.bookNow = B; E.R('_ccOwnWrite("s1", function(m) { delete m.v; return m; }, function(ps) { return !ps.length; })'); await wait();
  check('...and with none anywhere, nothing kept', 'bookPass' in E.db.ds, false);
  // refusals
  const say = async (F, set) => { set(F); F.R('done = null; _ccOwnWrite("s1", function(m) { m.c = ' + JSON.stringify(OWNC) + '; return m; }, function(ps) { return ps.length === 1; }).then(function() { done = "ok"; }, function(x) { done = x.message; })'); await wait(); return [F.done, F.db.writes]; };
  check('a write the database did not keep is said', (await say(env(MAIN(), A), F => { F.db.keep = false; }))[0], 'the database did not keep it');
  check('a song that cannot be read is not written over', (await say(env(MAIN(), A), F => { F.db.failRead = true; }))[1], 0);
  check('no songbook open: nothing is written', await say(env(MAIN(), ''), () => {}), ['no songbook is open', 0]);
  // a copy of the app from before this saves a card: it writes the book back, knowing nothing of these
  const st2 = MAIN(); st2.bookPass = { [A]: { c: OWNC } }; const G = env(st2, A);
  G.R('_ccWrite("s1", function(b) { return _ccL().put(b, "cards", { id: "k9", chord: "G", notes: [55] }); }, function() { return true; })'); await wait();
  check('the chord book saved leaves them', J([G.db.ds.bookPass[A].c.name, G.db.ds.chordBook.cards.length, G.db.ds.chordBook.pass[1].name]), ['Last chorus, in G', 2, 'Last chorus, in A flat']);
}

section('3. whose a changed part is saved as');
{
  const start = (stored, id, o) => {
    const E = env(stored, o && 'book' in o ? o.book : A);
    E.asked = (o && o.asked) || 'save';
    E.R('_ccS = { sid: "s1", base: "s1", view: "pedit", main: ' + !!(o && o.main) + ', scBack: "" }');
    E.R('_ccS.pass = ' + (id ? '_ccBook("s1").pass.filter(function(p) { return p.id === "' + id + '"; })[0]' : 'null') + ';');
    E.R('_ccS.pd = { isNew: ' + !id + ', p: _ccL().normPass(' + JSON.stringify(part(id || 'n', 'Changed', 'chorus#1', 60)) + ') }; _ccS.draft = {}; done = undefined; _ccPsSave().then(function(x) { done = x; })');
    return E;
  };
  const both = () => { const s = MAIN(); s.bookPass = { [A]: { c: OWNC } }; return s; };
  const at = (E) => J([(E.db.ds.chordBook.pass.filter(p => p.id === 'c')[0] || {}).name, (((E.db.ds.bookPass || {})[A] || {}).c || {}).name || null]);

  let E = start(MAIN(), 'c'); await wait();
  check('the main song\'s, changed in a songbook: asked', E.asks.length, 1);
  check('...with a way to each, and words that say what each does', J(((a) => [a.other, a.save, /master copy in the song library stays as it is/.test(a.msg), /every songbook/.test(a.msg)])(E.asks[0] || {})), ['Master copy', 'This songbook', true, true]);
  check('for this songbook: the main song\'s left', at(E), ['Last chorus, in A flat', 'Changed']);
  check('...said so, and its page has it as its own', J([/this songbook only/.test((E.toasts[0] || [])[0]), E.R('_ccS.view'), E.R('_ccS.pass.own')]), [true, 'pass', true]);
  check('...the mark itself is not stored', 'own' in (((E.db.ds.bookPass || {})[A] || {}).c || { own: 1 }), false);

  E = start(MAIN(), 'c', { asked: 'discard' }); await wait();
  check('for the main song: there, and no own kept', at(E), ['Changed', null]);
  check('...said to be everyone\'s', /everyone singing this song/.test((E.toasts[0] || [])[0]));
  E = start(MAIN(), 'c', { asked: 'keep' }); await wait();
  check('neither: nothing is written, the editor stays', J([E.db.writes, E.done, E.R('_ccS.view'), E.R('!!_ccS.pd')]), [0, false, 'pedit', true]);

  E = start(both(), 'c'); await wait();
  check('its own, changed: its own again, not asked', J([E.asks.length, at(E)]), [0, ['Last chorus, in A flat', 'Changed']]);
  E = start(both(), 'c', { main: true }); await wait();
  check('the main song\'s, opened as the main song\'s: there, not asked', J([E.asks.length, at(E)]), [0, ['Changed', 'Last chorus, in G']]);
  E = start(MAIN(), ''); await wait();
  check('a part just begun: the main song\'s, as ever', J([E.asks.length, E.db.ds.chordBook.pass.length, 'bookPass' in E.db.ds]), [0, 3, false]);
  E = start(MAIN(), 'c', { book: '' }); await wait();
  check('no songbook: the main song\'s', J([E.asks.length, at(E)]), [0, ['Changed', null]]);
  E = start(MAIN(), 'c'); E.db.keep = false; await wait();
  check('a save that did not land is said, the editor left open', J([E.done, (E.toasts[0] || [])[1], E.R('!!_ccS.pd')]), [false, 'error', true]);
}

section('4. back to the main song\'s');
{
  const st = MAIN(); st.bookPass = { [A]: { c: OWNC } };
  const btn = '{ getAttribute: function() { return ""; } }';
  let E = env(st, A); E.delOk = false;
  E.R('_ccS = { sid: "s1", base: "s1", view: "pass", pspeed: 1 }; _ccS.pass = _ccBook("s1").pass[1]; _ccPsAct("pass-del", ' + btn + ')'); await wait();
  check('asked first; kept when not wanted', J([E.dels.length, /master copy/.test((E.dels[0] || {}).title), E.db.writes]), [1, true, 0]);
  E.delOk = true; E.R('_ccPsAct("pass-del", ' + btn + ')'); await wait();
  check('its own goes, the main song\'s stays', J(['bookPass' in E.db.ds, E.db.ds.chordBook.pass.length]), [false, 2]);
  check('...and shows there again', J([E.R('_ccS.view'), E.R('_ccS.pass.name'), E.R('!!_ccS.pass.own')]), ['pass', 'Last chorus, in A flat', false]);
  E.R('_ccPsAct("pass-del", ' + btn + ')'); await wait();
  check('the main song\'s own Delete is as it was: the part goes for everyone', J([/for everyone/.test((E.dels[2] || {}).message), E.db.ds.chordBook.pass.map(p => p.id)]), [true, ['v']]);
}

section('5. what the pages say');
{
  const st = MAIN(); st.bookPass = { [A]: { c: OWNC } };
  const E = env(st, A); E.R('_ccS = { sid: "s1", base: "s1", view: "score", scParts: true }');
  const pg = E.R('_ccScHtml()') || '';
  check('the whole song: its own part marked, the main song\'s not', J([(pg.match(/class="cc-own"/g) || []).length, /in G<\/b><span class="cc-own"/.test(pg), /<b>Verse<\/b><small>/.test(pg)]), [1, true, true]);
  check('...and a switch, this songbook\'s on', J((pg.match(/data-cc-act="pass-main" data-v="[^"]*" aria-pressed="[^"]*"/g) || [])), ['data-cc-act="pass-main" data-v="" aria-pressed="true"', 'data-cc-act="pass-main" data-v="1" aria-pressed="false"']);
  E.R('_ccPsAct("pass-main", { getAttribute: function() { return "1"; } })');
  const pm = E.R('_ccScHtml()') || '';
  check('switched: the main song\'s, unmarked, the switch still there', J([/in A flat<\/b><small>/.test(pm), /class="cc-own"/.test(pm), /data-v="1" aria-pressed="true"/.test(pm)]), [true, false, true]);
  E.R('_ccPsAct("pass-main", { getAttribute: function() { return ""; } })');
  check('...and back', /in G<\/b>/.test(E.R('_ccScHtml()') || ''));
  const one = E.R('_ccS.view = "pass"; _ccS.pspeed = 1; _ccS.pass = _ccBook("s1").pass[1]; _ccPsViewHtml()') || '';
  check('the part\'s page: marked, and a way back to the main song\'s in place of Delete', J([/class="cc-own"/.test(one), /Use the master copy/.test(one), /cc-btn--danger/.test(one)]), [true, true, false]);
  const other = E.R('_ccS.pass = _ccBook("s1").pass[0]; _ccPsViewHtml()') || '';
  check('...the main song\'s: Delete, as before', J([/class="cc-own"/.test(other), /cc-btn--danger/.test(other)]), [false, true]);
  const list = E.R('_ccPsBookHtml(_ccBook("s1"), _ccSongOf(), 0)') || '';
  check('the list says which', (list.match(/This songbook only ·/g) || []).length, 1);
  E.bookNow = B;
  const pb = E.R('_ccS = { sid: "s1", base: "s1", view: "score" }; _ccScHtml()') || '';
  check('a songbook with none of its own: no switch, no mark', J([/pass-main/.test(pb), /cc-own/.test(pb), /in A flat/.test(pb)]), [false, false, true]);
}

section('6. the other devices');
{
  const E = env(MAIN(), A);
  const row = (bp) => ({ id: 's1', chordBook: MAIN().chordBook, bookPass: bp });
  E.r0 = [row(null)]; E.r1 = [row({ [A]: { c: OWNC } })];
  check('a songbook\'s own notes are news', E.R('_ccLiveOf(r0) !== _ccLiveOf(r1)'));
  check('...a song with none reads as it did', E.R('_ccLiveOf(r0)'), JSON.stringify([['s1', JSON.stringify(MAIN().chordBook)]]));
  E.R('_ccAdopt(r1)');
  check('taken in quietly', J(names(E))[1], 'c:Last chorus, in G:67:own');
  E.R('_ccAdopt(r0)');
  check('...and gone when taken off there', J(names(E))[1], 'c:Last chorus, in A flat:68');
  check('the half-minute check reads them', /select\('id,title,key,lyrics,[^']*bookPass:display_style->bookPass[,']/.test(SRC));
}

section('7. the question');
{
  const ask = fnSrc('_sbmAskUnsaved') || '';
  check('its middle button is the other place when there is one, else Discard as before', J([/c\.other \? '<button type="button" class="sbm-btn" data-unsaved="discard">/.test(ask), /sbm-unsaved__discard" data-unsaved="discard"><i class="fa-solid fa-trash-can"><\/i>Discard/.test(ask)]), [true, true]);
  check('...its words are escaped', /escapeHtml\(c\.other\)/.test(ask));
  check('on a phone its three buttons are on two lines', /@media \(max-width: 420px\) \{[\s\S]{0,400}\.sbm-unsaved--pick \.sbm-unsaved__acts \{ grid-template-columns: 1fr 1fr; \}/.test(SRC));
}

console.log('\n' + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})();
