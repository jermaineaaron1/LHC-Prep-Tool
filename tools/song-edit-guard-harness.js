'use strict';
// Regression harness: one person edits a song at a time (2026-12-30).
//
// WHY THIS EXISTS
// The operator: "I accidentally overwritten her version of Auld Lang Syne. I
// did it because I didn't see the changes that she made ... when some edits
// the master copy in the songs library and if another user is also at the
// same song, same page (editing page) please warn the person that it's edited
// or being edited and lock the editing window and mention it's because
// someone else is editing. And also make sure the new version gets refresh
// fast so the users can see the changes."
//
// What was actually wrong, read off the live data and the source on
// 2026-12-29/30:
//   * `updateForm` guarded the WORDS and wrote every other column blind from
//     the form's own copy -- so a key, theme, title or link another device
//     had set since was silently written over, and nothing was kept;
//   * the Edit Song form took no lock at all, so two people could each have
//     it open;
//   * `lhc-song-library` was broadcast for the words only, and only LCD
//     Projection listened, so the song library showed a stale song until the
//     whole app was reloaded;
//   * `saveNewSong` hung its hand-over off `loadSongs().then` with no
//     rejection path, so on a weak connection the song was created and never
//     reached the section it was being added from -- the "I have to add a
//     song twice" (gotcha 237).
//
// So this checks, by running the shipped code:
//   1. the field merge on its own, field kind by field kind;
//   2. updateForm against a stand-in songs table: two devices;
//   3. the library taking in a change another device made;
//   4. the Edit Song form: held, locked, and the word that says why;
//   5. the warning when a change lands while the form is open;
//   6. a new song reaching the section even when the library read fails;
//   7. the wiring.
//
// USAGE
//   node tools/song-edit-guard-harness.js [path/to/file.html] [--expect-broken]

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
const topFn = (n) => sliceFrom(new RegExp('^function ' + n + '\\s*\\(')) || ('function ' + n + '() { throw new Error("' + n + ' is missing"); }');
const inFn  = (n) => sliceFrom(new RegExp('^  function ' + n + '\\s*\\(')) || ('function ' + n + '() { throw new Error("' + n + ' is missing"); }');
function done() { console.log('\n' + (failures ? failures + ' FAILED, ' : '') + passes + ' passed'); process.exit(failures ? 1 : 0); }

if (EXPECT_BROKEN) {
  section('negative control: the form writes every field blind');
  check('no per-field merge exists', /function lhcSongFieldsMerge/.test(SRC), false);
  check('and the form takes no hold', /_asmEditLock\(song\)/.test(SRC), false);
  done();
}

// ---------------------------------------------------------------- the box
const SBQ = sliceFrom(/^var SBQ_SONGS = \{/);
if (!SBQ || SBQ.length < 2000) { console.error('could not slice SBQ_SONGS'); process.exit(1); }

const J = (x) => x === undefined ? null : JSON.parse(JSON.stringify(x));
const box = { console, Promise, setTimeout, clearTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error };
box.window = box;
vm.createContext(box);

// A stand-in songs table: what is STORED, apart from any page's own copy.
const PRELUDE = `
  var stored = {}, reads = 0, writes = [], told = [], kept = [], READFAIL = '', WRITEFAIL = '';
  var COLS = ['title','artist','theme','key','tempo','style','season','lyrics','scripture','youtube','attachments','time_signature','bpm','service_suitability','display_style','last_edited'];
  function songToRow(s) {
    var r = {};
    COLS.forEach(function(k) { if (k !== 'last_edited') r[k] = s[k] === undefined ? '' : s[k]; });
    r.id = s.id; return r;
  }
  function normalizeSongFromSupabase(r) { return r ? Object.assign({}, r) : null; }
  function normalizeSong(s) { return Object.assign({}, s); }
  function _songStyleWithEra(ds, song) { return Object.assign({}, ds || {}); }
  function getSupabaseClient() {
    return { from: function(name) {
      // The history table is its own (gotcha 238): a keep is not a write to
      // the song, and counting it among them would hide what a save wrote.
      if (name === 'song_versions') return {
        select: function() { var q = { limit: function() { return Promise.resolve({ data: [], error: null }); } };
                             q.eq = function() { return q; }; q.order = function() { return q; }; return q; },
        insert: function(row) { kept.push(row); return { select: function() { return Promise.resolve({ data: [{ id: 'v' + kept.length }], error: null }); } }; },
        delete: function() { return { in: function() { return { then: function(ok) { return Promise.resolve({ error: null }).then(ok); } }; } }; }
      };
      return {
      select: function(cols) {
        // limit and order for the history writer: its probe of the row
        // column, and its read of the newest kept row (gotcha 238). No
        // backticks in here: this stub lives inside a template literal.
        var none = function() { return Promise.resolve({ data: [], error: null }); };
        var chain = { limit: none, order: function() { return chain; } };
        chain.eq = function(c, id) {
          var inner = { limit: none, order: function() { return inner; } };
          inner.maybeSingle = function() {
            reads++;
            if (READFAIL) return Promise.resolve({ error: { message: READFAIL } });
            var row = stored[id] || {}, out = {};
            String(cols).split(',').forEach(function(k) { out[k.trim()] = row[k.trim()]; });
            return Promise.resolve({ data: out });
          };
          return inner;
        };
        return chain;
      },
      insert: function() { return { select: function() { return Promise.resolve({ data: [{ id: 'v1' }], error: null }); } }; },
      delete: function() { return { in: function() { return { then: function(ok) { return Promise.resolve().then(ok); } }; } }; },
      update: function(patch) { return { eq: function(c, id) {
        if (WRITEFAIL) return Promise.resolve({ error: { message: WRITEFAIL } });
        writes.push(Object.keys(patch).filter(function(k) { return k !== 'last_edited'; }).sort());
        Object.assign(stored[id] = stored[id] || {}, patch);
        return Promise.resolve({ error: null });
      } }; },
      insert: function(row) { stored[row.id] = Object.assign({}, row); writes.push(['insert']); return Promise.resolve({ error: null }); }
    }; },
    channel: function() { return { subscribe: function(cb) { cb('SUBSCRIBED'); return this; },
      send: function(m) { told.push(m.payload); return Promise.resolve(); }, on: function() { return this; } }; },
    removeChannel: function() {} };
  }
  var localStorage = { getItem: function(k) { return k === 'lhc_sbm_me' ? 'Aaron' : null; }, setItem: function() {} };
  window.localStorage = localStorage;
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
`;
const JSON_SAME = sliceFrom(/^  window\.lhcJsonSame = function/) || '';
vm.runInContext(PRELUDE + '\n'
  + 'window.lhcJsonSame = function(a, b) { var c = function(v) { if (Array.isArray(v)) return v.map(c); if (v && typeof v === "object") { var o = {}; Object.keys(v).sort().forEach(function(k) { if (v[k] !== undefined) o[k] = c(v[k]); }); return o; } return v; }; return JSON.stringify(c(a)) === JSON.stringify(c(b)); };\n'
  + topFn('lhcSongFieldSame') + '\n' + topFn('lhcSongFieldsMerge') + '\n' + SBQ, box);

const A = (code) => { try { return vm.runInContext(code, box); } catch (e) { return 'threw: ' + e.message; } };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------- 1. the merge on its own
section('1. a field changed on one side, the other, or both');
// Caught, so pre-fix source and a mutation that removes the function report
// failures rather than crashing the run.
const M = (mine, stored, opened, cols) => {
  try { return J(box.lhcSongFieldsMerge(mine, stored, opened, cols || Object.keys(opened))); }
  catch (e) { return 'threw: ' + e.message; }
};

check('a field nobody changed is not written at all',
  M({ key: 'G' }, { key: 'G' }, { key: 'G' }), { patch: {}, clashes: [], took: [], unknown: [] });
check('a field this form did not change takes whatever is stored -- the whole bug',
  M({ key: '' }, { key: 'G' }, { key: '' }), { patch: {}, clashes: [], took: ['key'], unknown: [] });
check('a field only this form changed goes in',
  M({ key: 'A' }, { key: 'G' }, { key: 'G' }), { patch: { key: 'A' }, clashes: [], took: [], unknown: [] });
check('both sides changed it to the same thing: nothing to write, nothing to say',
  M({ key: 'A' }, { key: 'A' }, { key: 'G' }), { patch: {}, clashes: [], took: [], unknown: [] });
check('both sides changed it differently: a clash, and nothing is written',
  M({ key: 'A' }, { key: 'D' }, { key: 'G' }), { patch: {}, clashes: ['key'], took: [], unknown: [] });
check('one clash stops the whole save, however many fields were fine',
  M({ key: 'A', title: 'New' }, { key: 'D', title: 'Old' }, { key: 'G', title: 'Old' }).clashes, ['key']);
check('a field the form has no record of opening on is left as stored, never written blind',
  M({ key: 'A' }, { key: 'D' }, {}, ['key']), { patch: {}, clashes: [], took: [], unknown: ['key'] });

section('1b. what counts as the same value, kind by kind');
const same = (col, a, b) => { try { return box.lhcSongFieldSame(col, a, b); } catch (e) { return 'threw: ' + e.message; } };
check('nothing and the empty string are one nothing', [same('key', null, ''), same('key', undefined, ''), same('youtube', null, [])], [true, true, true]);
check('the words ignore line endings and trailing spaces', same('lyrics', 'a\r\nb  ', 'a\nb'), true);
check('...but not a real change to them', same('lyrics', 'a\nb', 'a\nc'), false);
check('a list of links is compared in order', [same('youtube', ['a', 'b'], ['a', 'b']), same('youtube', ['a', 'b'], ['b', 'a'])], [true, false]);
check('a document is compared whatever order its keys come in (jsonb reorders them)',
  same('attachments', [{ url: 'u', name: 'n' }], [{ name: 'n', url: 'u' }]), true);
check('a number and the same number as text are one value', same('bpm', 72, '72'), true);

// --------------------------------------------- 2. updateForm, two devices
section('2. the form against the stored row');
// The app builds `opened` with songToRow, so every FORM_COLUMN is in it.
const FORM = ['title','artist','theme','key','tempo','style','season','lyrics','scripture','youtube','attachments','time_signature','bpm','service_suitability'];
const full = (row) => { const o = {}; FORM.forEach(k => { o[k] = row[k] === undefined ? '' : row[k]; }); return o; };
const openForm = (id, row) => { box.MINE = Object.assign({ id }, full(row)); box.OPENED = full(row); };

(async () => {
  // Margaret sets the key; Aaron's form was opened before she did
  A("stored.s1 = { id: 's1', title: 'Auld Lang Syne', key: '', theme: '', lyrics: 'words' }; writes = []; told = []; reads = 0;");
  openForm('s1', { title: 'Auld Lang Syne', key: '', theme: '', lyrics: 'words' });
  A("stored.s1.key = 'G'; stored.s1.theme = 'New Year';");          // Margaret saves
  let r = J(await A("SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED })"));
  check('Aaron saving an untouched form writes nothing at all', [J(A('writes')), r.wrote], [[], []]);
  check("and Margaret's key and theme are still stored", [A('stored.s1.key'), A('stored.s1.theme')], ['G', 'New Year']);
  check('the row is read before anything is written', A('reads') > 0, true);
  check('nothing is announced for a save that wrote nothing', J(A('told')), []);

  // Aaron changes the words only; her key survives
  A("stored.s1 = { id: 's1', title: 'Auld Lang Syne', key: '', theme: '', lyrics: 'words' }; writes = []; told = [];");
  openForm('s1', { title: 'Auld Lang Syne', key: '', theme: '', lyrics: 'words' });
  A("stored.s1.key = 'G';");
  box.MINE.lyrics = 'words\nwith chords';
  r = J(await A("SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED })"));
  check('only the words are written', J(A('writes')), [['lyrics']]);
  check("...and her key is untouched", A('stored.s1.key'), 'G');
  check('the change is announced, naming the column', [J(A('told')).length, J(A('told'))[0].cols], [1, ['lyrics']]);
  check('and who made it, for the word the other screens show', J(A('told'))[0].who, 'Aaron');

  // both changed the key
  A("stored.s1 = { id: 's1', key: 'C', lyrics: 'w' }; writes = []; told = [];");
  openForm('s1', { key: 'C', lyrics: 'w' });
  A("stored.s1.key = 'D';");
  box.MINE.key = 'A';
  r = await A("SBQ_SONGS.updateForm(Object.assign({}, MINE), { opened: OPENED }).then(function(x) { return { ok: x }; }, function(e) { return { code: e.code, fields: e.fields, stored: e.stored }; })");
  check('a clash is refused', J(r).code, 'changed');
  check('...naming the field', J(r).fields, ['key']);
  check('...and nothing is written', J(A('writes')), []);
  check("...so the other device's value still stands", A('stored.s1.key'), 'D');

  // a caller that knows only the words still works
  A("stored.s1 = { id: 's1', key: 'C', lyrics: 'w' }; writes = [];");
  openForm('s1', { key: 'C', lyrics: 'w' });
  box.MINE.lyrics = 'w2'; box.MINE.key = 'ZZZ';
  r = J(await A("SBQ_SONGS.updateForm(Object.assign({}, MINE), { openedLyrics: 'w' })"));
  check('openedLyrics alone still guards the words and writes the rest', (J(A('writes'))[0] || []).indexOf('lyrics') >= 0, true);

  // ------------------------------------------- 3. the library hears of it
  section('3. the library takes in a change another device made');
  const LIB = ['_sfSongChanged', '_sfSongLiveRedraw', '_sfStartSongLive'].map(inFn).join('\n');
  const box2 = { console, Promise, setTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error };
  box2.window = box2;
  vm.createContext(box2);
  vm.runInContext(`
    var _sfLiveCh = null, _sfLiveAt = {};
    var STATE = { songs: [{ id: 's1', title: 'Auld Lang Syne', key: '', lyrics: 'old' }] };
    var drawn = 0, stats = 0, loaded = 0, lcd = 0, warned = [];
    var fresh = { id: 's1', title: 'Auld Lang Syne', key: 'G', lyrics: 'old' };
    var SBQ_SONGS = { sameWords: function(a, b) { return String(a||'').trim() === String(b||'').trim(); },
                      getOne: function(id) { return Promise.resolve(fresh); } };
    function renderSongs() { drawn++; } function renderSongStats() { stats++; }
    function loadSongs() { loaded++; return Promise.resolve(); }
    function _sfListIsShowing() { return true; }
    var WO = { lcdRefreshLibrary: function() { lcd++; } };
    window.lhcSongEditedElsewhere = function(s, p, cols) { warned.push({ id: s.id, who: p && p.who, cols: cols }); };
    function getSupabaseClient() { return null; }
    ` + LIB, box2);
  const B = (c) => { try { return vm.runInContext(c, box2); } catch (e) { return 'threw: ' + e.message; } };

  B("_sfSongChanged({ id: 's1', lyrics: 'new words', cols: ['lyrics'], who: 'Margaret', at: 1 })");
  check('the words arrive with the news, so the list is right at once', B("STATE.songs[0].lyrics"), 'new words');
  check('the list and the stats are drawn again', [B('drawn') > 0, B('stats') > 0], [true, true]);
  check('and LCD Projection is told too', B('lcd') > 0, true);
  check('whoever has the song open is warned', J(B('warned')), [{ id: 's1', who: 'Margaret', cols: ['lyrics'] }]);

  B("drawn = 0; warned = []; _sfSongChanged({ id: 's1', lyrics: null, cols: ['key'], who: 'Margaret', at: 2 })");
  await wait(10);
  check('a change to a field the news does not carry is read back', B("STATE.songs[0].key"), 'G');
  check('...and then drawn', B('drawn') > 0, true);

  B("loaded = 0; _sfSongChanged({ id: 'brand-new', cols: ['title'], at: 3 })");
  check('a song this device has never seen makes it read the library', B('loaded'), 1);
  check('nothing at all is done with an empty message', [B('_sfSongChanged(null)'), B("_sfSongChanged({})")], [undefined, undefined]);

  // --------------------------------- 4. the form held, locked, and why
  section('4. the Edit Song form while somebody else has it');
  const FORMFNS = (sliceFrom(/^  var _ASM_FIELD_NAMES = \{/) || '')
    + '\n' + ['_asmEditLock', '_asmSetEditLocked', '_asmOpenedFor', '_asmFieldName', '_asmSayChanged'].map(inFn).join('\n');
  const box3 = { console, Promise, setTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error };
  box3.window = box3;
  vm.createContext(box3);
  vm.runInContext(`
    // a very small DOM: only what the lock reaches for
    function el(tag, attrs) {
      var e = { tagName: tag, kids: [], attrs: attrs || {}, disabled: false, innerHTML: '',
        classList: { list: [], add: function(c) { if (this.list.indexOf(c) < 0) this.list.push(c); },
          remove: function(c) { var i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); },
          contains: function(c) { return this.list.indexOf(c) >= 0; },
          toggle: function(c, on) { if (on) this.add(c); else this.remove(c); } },
        hasAttribute: function(a) { return Object.prototype.hasOwnProperty.call(this.attrs, a); },
        getAttribute: function(a) { return this.attrs[a] === undefined ? null : this.attrs[a]; },
        setAttribute: function(a, v) { this.attrs[a] = String(v); },
        removeAttribute: function(a) { delete this.attrs[a]; },
        insertBefore: function(n, b) { this.kids.unshift(n); n.parent = this; return n; },
        remove: function() { if (this.parent) { var i = this.parent.kids.indexOf(this); if (i >= 0) this.parent.kids.splice(i, 1); } REMOVED.push(this.id || this.tagName); },
        appendChild: function(n) { this.kids.push(n); n.parent = this; return n; },
        querySelector: function(sel) {
          if (sel === '.modal-content') return this.content || null;
          if (sel === '#asmEditNotice') return (this.content || this).kids.find(function(k) { return k.id === 'asmEditNotice'; }) || null;
          return null;
        },
        querySelectorAll: function() { return FIELDS; } };
      // A browser keeps className and classList the same thing; a stub that
      // does not makes every "is it already marked" check pass for nothing.
      Object.defineProperty(e, 'className', {
        get: function() { return e.classList.list.join(' '); },
        set: function(v) { e.classList.list = String(v || '').split(/\\s+/).filter(Boolean); }
      });
      return e;
    }
    var REMOVED = [], said = [], who = 'Margaret', HELD = true;
    var FIELDS = [el('input'), el('select'), el('textarea'), el('button'), el('button', { 'data-asm-keep': '1' })];
    var BOX = el('div'); BOX.id = 'editSongModal'; BOX.content = el('div'); BOX.content.parent = BOX;
    var document = { getElementById: function(id) { return id === 'editSongModal' ? BOX : ((BOX.content.kids.find(function(k) { return k.id === id; })) || null); },
                     createElement: function(t) { return el(t); } };
    window.document = document;
    function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    function showToast(m) { said.push(m); }
    function closeModal() {}
    function openEditSongModal() {}
    var STATE = { songs: [] };
    var _asmOpenedRow = null, _asmOpenedId = '';
    var WO = { sbLibHold: function() { return HELD; }, sbEditWho: function() { return who; } };
    window.WO = WO;
    ` + FORMFNS, box3);
  const C = (c) => { try { return vm.runInContext(c, box3); } catch (e) { return 'threw: ' + e.message; } };

  C("HELD = true; _asmEditLock({ id: 's1', title: 'Auld Lang Syne' });");
  check('nobody else has it: the window is not locked and nothing is said',
    [C("BOX.classList.contains('asm-locked')"), C("BOX.content.kids.length"), C("FIELDS.map(function(f) { return f.disabled; })")],
    [false, 0, [false, false, false, false, false]]);

  C("HELD = false; REMOVED = []; _asmEditLock({ id: 's1', title: 'Auld Lang Syne' });");
  check('somebody else has it: the window is locked', C("BOX.classList.contains('asm-locked')"), true);
  check('...nothing in it can be typed in', C("FIELDS.slice(0, 4).every(function(f) { return f.disabled; })"), true);
  check('...but the way out of it still works', C("FIELDS[4].disabled"), false);
  const bar = C("BOX.content.kids[0] && BOX.content.kids[0].innerHTML");
  check('...and it says who has it, and why', [/Margaret/.test(bar), /editing this song right now/.test(bar), /cannot be changed here/.test(bar)], [true, true, true]);
  check('the name is escaped, being a person\u2019s own text',
    (C("who = '<b>M</b>'; _asmEditLock({ id: 's1' }); BOX.content.kids[0].innerHTML") + '').indexOf('&lt;b&gt;') > 0, true);

  C("who = 'Margaret'; HELD = true; REMOVED = []; _asmEditLock({ id: 's1' });");
  check('once they close it, the lock and its word go', [C("BOX.classList.contains('asm-locked')"), C("FIELDS.slice(0, 4).some(function(f) { return f.disabled; })"), C('REMOVED')], [false, false, ['asmEditNotice']]);

  section('5. a change landing while the form is open');
  C("_asmOpenedRow = { key: 'C' }; _asmOpenedId = 's1'; HELD = true; _asmEditLock({ id: 's1' });");
  C("_asmSayChanged(BOX, { id: 's1', title: 'Auld Lang Syne' }, 'Margaret', ['key', 'theme']);");
  const warn = C("BOX.content.kids[0] && BOX.content.kids[0].innerHTML") + '';
  check('it says who, and what they changed, in words', [/Margaret/.test(warn), /the key/.test(warn), /the themes/.test(warn)], [true, true, true]);
  check('...that saving now would put yours in their place', /put yours in their place/.test(warn), true);
  check('...with a way to see theirs and a way to keep yours', [/asmSeeTheirs\(\)/.test(warn), /asmKeepMine\(\)/.test(warn)], [true, true]);
  check('a field with no name of its own is said by its column', C("_asmFieldName('voice_layout')"), 'voice_layout');

  C("HELD = false; _asmEditLock({ id: 's1' }); _asmSayChanged(BOX, { id: 's1' }, 'Margaret', ['key']);");
  check('a window already locked keeps the plainer word, not both',
    [C("BOX.content.kids[0].classList.list"), /is editing this song right now/.test(C("BOX.content.kids[0].innerHTML") + '')],
    [['asm-notice', 'asm-notice--locked'], true]);

  check('the row the form opened on is only used for the song it was opened on',
    [C("_asmOpenedId = 's1'; _asmOpenedRow = { key: 'C' }; !!_asmOpenedFor('s1')"), C("!!_asmOpenedFor('s2')")], [true, false]);

  // ------------------------- 6. a song added once reaches where it was added
  section('6. a new song reaching the section it was added from');
  // The hand-over used to hang off loadSongs().then alone: on a weak
  // connection the song was created, the toast said so, and it never reached
  // the songbook -- so the person added it a second time (gotcha 237).
  const SAVE = sliceFrom(/^  function saveNewSong\s*\(/) || '';
  check('the save was found to read', SAVE.length > 400, true);
  const HAND = SAVE.slice(SAVE.indexOf('var _hand'));
  check('the hand-over is a function of its own, not a line inside a then', /var _hand = function\(\) \{/.test(SAVE), true);
  check('...given to loadSongs as BOTH what to do next and what to do if it fails',
    /loadSongs\(\)\.then\(_hand, function\(err\) \{/.test(SAVE), true);
  check('...and run after the failure is said, not instead of saying it',
    /showToast\([^)]*could not be read again[\s\S]{0,120}_hand\(\);/.test(SAVE), true);
  check('the song this device just made is put in the list, so the hand-over finds it',
    /var have = \(STATE\.songs \|\| \[\]\)\.some[\s\S]{0,260}STATE\.songs = \(STATE\.songs \|\| \[\]\)\.concat/.test(HAND), true);
  check('...only when the read did not already bring it', /if \(!have\) \{/.test(HAND), true);
  check('a cancelled form still hands nothing over', /if \(typeof _then !== 'function'\) return;/.test(HAND), true);

  // run it: the read fails, and the song still reaches the section. Skipped
  // where the hand-over is not a function of its own: the checks above have
  // already said so, and splicing a slice that is not there would crash the
  // run rather than report it.
  const RUNNABLE = HAND.indexOf('function()') >= 0 && HAND.lastIndexOf('};') > 0;
  check('the hand-over can be lifted out and run', RUNNABLE, true);
  const box4 = { console, Promise, setTimeout, Date, JSON, Object, Array, String, Number, Math, RegExp, Error };
  box4.window = box4;
  vm.createContext(box4);
  if (RUNNABLE) vm.runInContext(`
    var STATE = { songs: [] }, said = [], landed = [], READFAIL = true;
    function loadSongs() { return READFAIL ? Promise.reject(new Error('offline')) : (STATE.songs = [{ id: 'new1' }], Promise.resolve()); }
    function normalizeSong(s) { return Object.assign({}, s); }
    function showToast(m) { said.push(m); }
    function document_() {}
    var document = { getElementById: function() { return null; } };
    var songData = { id: 'new1', title: 'A new song' };
    var _then = function(id) { landed.push(id); };
    function run() {
      var _hand = HAND_BODY;
      return loadSongs().then(_hand, function(err) {
        said.push('The song was added, but the library could not be read again just now.');
        _hand();
      });
    }
  `.replace('HAND_BODY', '(' + HAND.slice(HAND.indexOf('function()'), HAND.lastIndexOf('};') + 1) + ')'), box4);
  const D = (c) => { try { return vm.runInContext(c, box4); } catch (e) { return 'threw: ' + e.message; } };
  await D('run()');
  check('the library read fails and the song still reaches the section', J(D('landed')), ['new1']);
  check('...and the person is told the library could not be read', /could not be read again/.test(J(D('said')) + ''), true);
  check('...with the song put into this device\u2019s own list', J(D("STATE.songs.map(function(s) { return s.id; })")), ['new1']);
  D("STATE.songs = []; landed = []; said = []; READFAIL = false;");
  await D('run()');
  check('and when the read works, nothing is said and the song is not added twice',
    [J(D('landed')), J(D('said')), J(D("STATE.songs.length"))], [['new1'], [], 1]);

  // ------------------------------------------------------- 7. the wiring
  section('7. the wiring');
  check('the form holds the song when it opens', /openModal\('editSongModal'\);[\s\S]{0,320}_asmEditLock\(song\);/.test(SRC), true);
  check('...and gives it back on every way out of it, in closeModal itself',
    /if \(modalId === 'editSongModal'\) \{[\s\S]{0,420}sbLibLetGo\(\);/.test(SRC), true);
  check('the save passes the whole row the form opened on',
    /SBQ_SONGS\.updateForm\(songData, \{ opened: _asmOpenedFor\(songId\), openedLyrics: _asmOpenedLyrics \}\)/.test(SRC), true);
  check('the library starts listening once there is a client to listen with',
    /_sfStartSongLive\(\);[\s\S]{0,120}backendStatus/.test(SRC), true);
  check('it listens on the same channel LCD Projection does',
    (SRC.match(/channel\('lhc-song-library'/g) || []).length >= 3, true);
  check('a device never hears its own broadcast', (SRC.match(/broadcast: \{ self: false \}/g) || []).length >= 3, true);
  check('every written column is announced, not the words alone',
    /_announceSongChange\(id, patch\.lyrics === undefined \? null : patch\.lyrics, keys\)/.test(SRC), true);
  check('the inline lyrics editor is warned too', /window\.lpSayChangedElsewhere/.test(SRC), true);
  check('the lock styles are their own block at the top level', /<style id="lhc-song-lock-css">/.test(SRC), true);
  check('the ways out of a locked window are marked to stay live',
    (SRC.match(/data-asm-keep="1"/g) || []).length, 2);
  check('WO lets the page ask who holds a song', /sbEditWho: _sbEditWho/.test(SRC), true);
  check('a cover, a document or a flag set here is announced too, not only a form save',
    /SBQ_SONGS\._announceSongChange\(id, clean\.lyrics === undefined \? null : clean\.lyrics, Object\.keys\(clean\)\)/.test(SRC), true);
  check('getOne reads one song, normalised as getAll normalises',
    /getOne: function\(id\)[\s\S]{0,420}normalizeSongFromSupabase/.test(SRC), true);

  done();
})();
