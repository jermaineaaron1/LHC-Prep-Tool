'use strict';
// Regression harness: a practice take keeps the name a person gives it.
//
// WHY THIS EXISTS
// The operator, 2026-12-15, after renaming a take in Practice Tracks: "Can
// you make the rename track stick" -- the field opened on "Take 1", they typed,
// and the row went back to "Take 1". The write had landed: the take's row
// read "Medley take 1" in the database. What hid it was the rule that decides
// whether a name is one the app gave (_sbmAutoTakeName): ANY name ending in
// "take <n>" counted, and an app-given name is shown as "Take <n>" -- so
// "Medley take 1", "Guitar take 1", "Sunday take 2" were all saved and all
// shown as "Take 1". Updates to song_recordings do land through the page's
// key (19 line takes were re-pointed on 2026-11-18 and 2026-12-02), and a
// stand-in database in the preview kept the rename once the rule was put
// right.
//
// So this checks, by running the shipped code against stand-ins:
//   1. the rule: "<label> take N" is the app's only when the label is a word
//      every slot has, the take's own slot's ("General recording", its
//      instrument's name), its part, or one of the song's parts -- and an
//      instrument's name only on its own slot;
//   2. the title Practice Tracks and the player show (_sbmTakeTitle);
//   3. the rename itself, end to end: _sbmRecRenameSave against a stand-in
//      table, the list read again, and the title the row is drawn with;
//   4. that a moved take and a section's chips keep a person's name.
//
// USAGE
//   node tools/take-name-harness.js
//   node tools/take-name-harness.js path/to/file.html
//   node tools/take-name-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT, and
// is meant to be pointed at pre-fix source (origin/master before 2026-12-15).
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
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function tryRun(fn) { try { return fn(); } catch (e) { return undefined; } }

function sliceFrom(startRe) {
  const i = LINES.findIndex(l => startRe.test(l));
  if (i < 0) return null;
  let depth = 0, started = false, out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k].replace(/\r$/, ''));
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fnSrc = name => sliceFrom(new RegExp('^  function ' + name + '\\s*\\('));

// ------------------------------------------------------------- the page's own
// The functions under test, as shipped. Any that pre-fix source lacks is
// simply left out, and the checks that need it say so.
const SHIPPED = ['_sbmAppTakeWord', '_sbmTakeLabelKey', '_sbmAppTakeLabels', '_sbmAutoTakeName', '_sbmTakeTitle', '_sbmTakeNumber',
  '_sbmRecTok', '_sbmSecNorm', '_sbmRecSlug', '_sbmRecPart', '_sbmRecRow', '_sbmTakePartLabel', '_sbRecCatOf', '_sbRecIsInstrument', '_sbmRecRenameSave'];
const pieces = SHIPPED.map(n => [n, fnSrc(n)]).filter(p => p[1]);
const missing = SHIPPED.filter(n => !pieces.some(p => p[0] === n));
const catsLine = (LINES.find(l => /^  var _SB_REC_CATS = \{/.test(l)) || '  var _SB_REC_CATS = {};').replace(/\r$/, '');

// A song: Melody and 2nd Part lines, an instrument slot named Guitar.
const V = {
  partKey: p => String(p || '').toLowerCase(),
  partLabel: p => String(p || ''),
  partFamily: p => { const k = String(p || '').toLowerCase(); return k === 'women' || k === 'men' ? k : (k === 'both' || k === 'all' || k === '' ? 'both' : 'other'); },
  lanes: rows => { const seen = {}, out = []; (rows || []).forEach(r => { const k = String(r.part || '').toLowerCase(); if (k && k !== 'both' && !seen[k]) { seen[k] = 1; out.push(r.part); } }); return out; }
};
const INSTR = { general: 'General recording', instrumental: 'Instrument 1', 'instrument-2': 'Guitar', 'instrument-3': 'Instrument 3' };

function build() {
  const names = pieces.map(p => p[0]);
  const body = [
    catsLine,
    'var _sbmRecs = {}, _sbmPlayer = null, painted = [], toasts = [], table = {};',
    'var window = { lhcVoiceLines: V, _supabase: null };',
    'function _sbBaseSongId(s) { return s ? s.id : ""; }',
    'function _sbSongHasChoir(s) { return !!(s && s.choir); }',
    'function _sbVoiceRowsFor(s) { return (s && s.lines) || []; }',
    'function _sbRecCatLabel(cat, base) { cat = String(cat || "general"); return INSTR[cat] || _SB_REC_CATS[cat] || cat; }',
    'function _sbRecCatsFor(base) { return Object.keys(INSTR).map(function(k) { return [k, INSTR[k]]; }); }',
    'function _sbmSong() { return SONG; }',
    'function _sbmPaintPractice(s) { var base = _sbBaseSongId(s); painted.push((_sbmRecs[base] || []).map(function(r) { return _sbmTakeTitle(r, s, _sbmRecs[base]); })); }',
    'function _sbmRecRefresh(base) { _sbmRecs[base] = Object.keys(table).map(function(id) { return Object.assign({}, table[id]); }); _sbmPaintPractice(SONG); }',
    'function showToast(m, t) { toasts.push([t, m]); }',
    'var console = { error: function() {}, log: function() {} };',
  ].concat(pieces.map(p => p[1])).join('\n');
  const ret = '{ ' + names.map(n => n + ': typeof ' + n + ' === "function" ? ' + n + ' : null').join(', ') +
    ', state: function() { return { recs: _sbmRecs, painted: painted, toasts: toasts, table: table }; }, setSup: function(s) { window._supabase = s; } }';
  return new Function('V', 'INSTR', 'SONG', body + '\nreturn ' + ret + ';');
}

const LINES_ROWS = [
  { id: 'L1', part: 'Melody', section: 'Verse 1', sortOrder: 1, text: 'Oh my' },
  { id: 'L2', part: '2nd Part', section: 'Verse 1', sortOrder: 1, text: 'my' },
  { id: 'L3', part: 'Descant', section: 'Verse 1', sortOrder: 2, text: 'high' }
];
const SONG = { id: 'song_mary', title: "Mary's Boy Child", choir: true, lines: LINES_ROWS };
const make = build();
const M = make(V, INSTR, SONG);
console.log('Index: ' + INDEX + (missing.length ? '\n(not in this source: ' + missing.join(', ') + ')' : ''));

const take = (id, name, tok, extra) => Object.assign({ id: id, song_id: 'song_mary', name: name, storage_path: 'practice-recordings/song_mary/' + tok + '__17970' + id.replace(/\D/g, '') + '.webm', created_at: '2026-12-14T13:3' + id.replace(/\D/g, '') + ':00Z', line_id: null, section: null }, extra || {});
const auto = (name, rec, song) => tryRun(() => M._sbmAutoTakeName(name, rec, song === undefined ? SONG : song));

// ============================================================ 1. the rule
section('1. A name is the app\'s only when its label is one the app gives that take');
const gen = take('g1', '', 'general');
const gtr = take('i2', '', 'instrument-2');
const hrm = take('h1', '', 'harmony-2nds');
const mel = take('m1', '', 'general', { line_id: 'L1' });
const sec = take('s1', '', 'general', { section: 'Chorus' });
const lost = take('x1', '', 'general', { line_id: 'gone' });
check('"General recording take 2" on a run-through is the app\'s', auto('General recording take 2', gen), true);
check('"Run-through 3", "Recording" and no name are the app\'s', [auto('Run-through 3', gen), auto('Recording', gen), auto('', gen), auto('  ', gen)], [true, true, true, true]);
check('"Women take 1" and "Line take 2" are the app\'s on any take', [auto('Women take 1', gen), auto('Line take 2', mel)], [true, true]);
check('"All take 3" on a section take is the app\'s (a move names it so)', auto('All take 3', sec), true);
check('"Melody take 2" on the Melody line\'s take is the app\'s', auto('Melody take 2', mel), true);
check('"Melody take 2" on a take whose line has gone, of a song with a Melody part, is the app\'s', auto('Melody take 2', lost), true);
check('"Guitar take 1" on the slot named Guitar is the app\'s', auto('Guitar take 1', gtr), true);
check('"Instrument 2 take 1" on that slot is the app\'s, whatever it is called now', auto('Instrument 2 take 1', gtr), true);
check('"Harmony · 2nds take 1" on that slot is the app\'s', auto('Harmony · 2nds take 1', hrm), true);
check('a name that does not end in "take <n>" is a person\'s', [auto('Strum test', gen), auto('Medley, first go', gen)], [false, false]);
fixPresent('"Medley take 1" on a run-through is a person\'s -- the name that was saved and shown as "Take 1"', auto('Medley take 1', gen) === false);
fixPresent('"Guitar take 1" on a run-through is a person\'s, though the song calls Instrument 2 Guitar', auto('Guitar take 1', gen) === false);
fixPresent('"Piano take 3" and "Sunday take 2" are a person\'s', auto('Piano take 3', gen) === false && auto('Sunday take 2', mel) === false);
check('spaces typed twice do not change whose it is', [auto('Medley  take  1', gen), auto('General  recording take 2', gen)], [false, true]);
fixPresent('called with no take or song (the old way), a person\'s name is still a person\'s', tryRun(() => M._sbmAutoTakeName('Medley take 1')) === false);
// A line take of a song not yet marked two-part: its own part still counts.
const loose = { id: 'song_loose', title: 'Loose', choir: false, lines: LINES_ROWS };
const desc = take('d1', '', 'general', { line_id: 'L3', song_id: 'song_loose' });
check('"Descant take 1" on the Descant line\'s take is the app\'s, by the take\'s own part', auto('Descant take 1', desc, loose), true);

// ============================================================ 2. the title
section('2. The title Practice Tracks and the player show');
const titled = [
  take('t1', 'General recording take 1', 'general'),
  take('t2', 'Medley take 1', 'general'),
  take('t3', 'General recording take 3', 'general'),
  take('t4', 'Melody take 2', 'general', { line_id: 'L1' })
];
const title = r => tryRun(() => M._sbmTakeTitle(r, SONG, titled));
check('the app\'s own name is shown as "Take 1"', title(titled[0]), 'Take 1');
check('  and its number kept: "Take 3"', title(titled[2]), 'Take 3');
check('a line\'s take named by the app is "Take 2"', title(titled[3]), 'Take 2');
fixPresent('"Medley take 1" is shown as "Medley take 1"', title(titled[1]) === 'Medley take 1');

// ============================================================ 3. the rename, end to end
section('3. Renamed in place: written, read back, and drawn with the name typed');
function stubSup(table) {
  return {
    from: t => ({
      update: patch => {
        let id = null;
        const chain = {
          eq: (k, v) => { if (k === 'id') id = v; return chain; },
          select: () => chain,
          then: (res, rej) => {
            const row = table[id];
            if (row) Object.assign(row, patch);
            return Promise.resolve({ data: row ? [Object.assign({}, row)] : [], error: null }).then(res, rej);
          }
        };
        return chain;
      }
    })
  };
}
async function renameFlow(typed) {
  const R = make(V, INSTR, SONG);
  const st = R.state();
  const recs = [take('r1', 'General recording take 1', 'general'), take('r2', 'General recording take 2', 'general')];
  recs.forEach(r => { st.table[r.id] = Object.assign({}, r); });
  st.recs.song_mary = recs.map(r => Object.assign({}, r));
  R.setSup(stubSup(st.table));
  const h = { song: SONG, rec: st.recs.song_mary[1], base: 'song_mary' };
  if (!R._sbmRecRenameSave) return null;
  const ok = await R._sbmRecRenameSave(h, typed);
  await new Promise(r => setTimeout(r, 0));
  return { ok: ok, stored: st.table.r2.name, shown: st.painted[st.painted.length - 1], toasts: st.toasts };
}
(async () => {
  for (const typed of ['Guitar take 1', 'Medley take 1', 'Strum test']) {
    const r = await renameFlow(typed);
    check('"' + typed + '": the database keeps it', r && r.stored, typed);
    check('  and it says Renamed', r && r.toasts.some(t => t[0] === 'success'), true);
    if (typed === 'Strum test') check('  and the row is drawn with it after the list is read again', r && r.shown && r.shown[1], typed);
    else fixPresent('  and the row is drawn with it after the list is read again, not as "Take 2"', r && r.shown && r.shown[1] === typed);
  }

  // ============================================================ 4. the other places
  section('4. A moved take and a section\'s chips keep a person\'s name');
  const move = sliceFrom(/^  function sbmRecMoveTo\(/) || '';
  fixPresent('a move renumbers only a name the app gave THIS take',
    /name = _sbmAutoTakeName\(rec\.name, rec, h\.song\) \? label \+ ' take ' \+ n : rec\.name;/.test(move));
  const chips = sliceFrom(/^  function _sbmPaintSectionTakes\(/) || '';
  fixPresent('a section\'s chip shows a person\'s name, and "<part> take N" only for the app\'s',
    /escapeHtml\(_sbmAutoTakeName\(r\.name, r, song\) \? who \+ ' take ' \+ _sbmTakeNumber\(r, recs\) : String\(r\.name\)/.test(chips));
  const titleFn = fnSrc('_sbmTakeTitle') || '';
  fixPresent('the title asks about THIS take and song', /_sbmAutoTakeName\(rec\.name, rec, song\)/.test(titleFn));

  console.log('\n' + passes + ' passed, ' + failures + ' failed' + (EXPECT_BROKEN ? ' (--expect-broken)' : ''));
  process.exit(failures ? 1 : 0);
})();
