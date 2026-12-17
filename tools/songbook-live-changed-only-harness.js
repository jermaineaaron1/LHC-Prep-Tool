'use strict';
// Harness: a songbook phone sends only what it changed (gotcha 185).
//
// WHY THIS EXISTS
// The operator (2026-12-16) asked whether one person leaving a songbook, or
// saving it, could undo what another person was typing. Reading the code
// found the Songbook's live layer did exactly that: every change sent the
// WHOLE state of every song -- live to the other phones, and two seconds
// later into the database -- without asking whether this phone's copy was
// the older one. A phone woken from sleep put back the links, files, key,
// notes and drawings it last knew, over what somebody had added since, on
// songs its owner never touched.
//
// Here two phones run the page's own code -- the take, the send, the
// receiver, the quick save (SBQ.syncItems) -- against one stand-in database
// and a stand-in channel that delivers only when told, so a phone can be
// asleep.
//
// USAGE
//   node tools/songbook-live-changed-only-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function block(re) {
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fn = name => block(new RegExp('^\\s*function ' + name + '\\s*\\('));
const method = name => { const b = block(new RegExp('^\\s*' + name + ': function\\s*\\(')); return b ? b.replace(/,\s*$/, '') : null; };
function varBlock(name) {
  const i = LINES.findIndex(x => new RegExp('^\\s*var ' + name + '\\b').test(x));
  if (i < 0) return null;
  const out = [];
  for (let k = i; k < LINES.length; k++) { out.push(LINES[k]); if (/;\s*(\/\/.*)?$/.test(LINES[k])) break; }
  return out.join('\n');
}
const has = re => re.test(LF);

if (EXPECT_BROKEN) {
  if (!fn('_sbLiveTake')) { console.log('--expect-broken: every change sends every song whole, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the phone sends only what it changed.'); process.exit(1);
}
const NEED = ['_sbLiveJson', '_sbLiveDiff', '_sbLiveVerdict', '_sbLiveSeedOne', '_sbLiveSeed', '_sbLiveTake',
  '_sbEditKindOf', '_sbLiveSend', '_sbLiveDbSnaps', '_sbLiveWrote', '_sbLiveSaved', '_sbLiveIn', '_sbLiveAfter',
  'sbBuildSongSnapshot', 'sbApplyBroadcast', '_sbIncomingOf'];
const missing = NEED.filter(n => !fn(n));
if (missing.length) { console.log('FAIL  missing: ' + missing.join(', ')); process.exit(1); }

// ---------------------------------------------------------------- the world
const clock = { t: 1000 };
const RealDate = Date;
function FakeDate(...a) { return new RealDate(...(a.length ? a : [clock.t])); }
FakeDate.now = () => clock.t;

// One database shared by the phones, its calls logged in order.
function makeDb(rows) {
  const db = { rows: {}, log: [], failRead: false, failUpsert: false };
  rows.forEach(r => { db.rows[r.id] = JSON.parse(JSON.stringify(r)); });
  const clone = x => JSON.parse(JSON.stringify(x));
  db.client = {
    from(table) {
      return {
        select() {
          return {
            in(col, ids) {
              db.log.push('read ' + table);
              if (db.failRead) return Promise.resolve({ error: { message: 'offline' } });
              return Promise.resolve({ data: ids.filter(id => db.rows[id]).map(id => clone(db.rows[id])) });
            }
          };
        },
        upsert(rows) {
          db.log.push('upsert ' + table);
          if (db.failUpsert) return Promise.resolve({ error: { message: 'refused' } });
          rows.forEach(r => { db.rows[r.id] = Object.assign(db.rows[r.id] || {}, clone(r)); });
          return Promise.resolve({ error: null });
        },
        update(patch) {
          return { eq() { db.log.push('touch ' + table); return Promise.resolve({ error: null }); } };
        }
      };
    }
  };
  return db;
}

// The SBQ methods the quick save stands on, sliced from the page.
const SBQ_SRC = ['_stableKeys', '_rowFingerprint', '_noteStored', '_noteOwnEdit', 'syncItems'].map(method);
if (SBQ_SRC.some(s => !s)) { console.log('FAIL  an SBQ method is missing'); process.exit(1); }
// Since gotcha 186 a row written is also noted as this device's copy, the
// base of the full save's merge (_noteStored -> _baseRows, _rowCopy); the
// quick save notes the copy as the phone has it (_baseWithOwn). Optional, so
// the harness still runs on source from before.
const ROW_SRC = ['_rowCopy', '_baseWithOwn'].concat(['_setBase', '_noteRead', '_J', '_H', '_rowPaths', '_pathGet', '_pathSet', '_adoptRows', '_takePaths', '_agree']).map(method).filter(Boolean)
  .concat(['_ROW_COLS', '_ROW_MAPS'].map(name => {
    const l = LINES.find(x => new RegExp('^\\s*' + name + ':\\s*\\[').test(x));
    return l ? l.trim().replace(/,\s*$/, '') : null;
  }).filter(Boolean));
function makeSBQ(db) {
  return new Function('db', 'Date',
    'var SBQ = {' + SBQ_SRC.concat(ROW_SRC).join(',\n') + ',\n_lastWritten: {}, _ownEdits: {}, _baseRows: {}, _seenVals: {},\n' +
    '_sb: function() { return db.client; }, invalidateUsageIndex: function() {} };\nreturn SBQ;')(db, FakeDate);
}

const VARS = ['_SB_LIVE_FIELDS', '_SB_LIVE_DB', '_sbLive', '_SB_EDIT_KINDS'].map(varBlock);
if (VARS.some(v => !v)) { console.log('FAIL  a live var is missing'); process.exit(1); }
// What the phone takes is its own copy (gotcha 194). Optional, for source from before.
const TOOK = [varBlock('_SB_ROW_PATH'), fn('_sbTookPaths'), fn('_sbRowWords'), fn('_sbBookKey')].filter(Boolean);
const BODY = VARS.concat(TOOK).join('\n') + '\n' + NEED.map(fn).join('\n') +
  '\nreturn { take: _sbLiveTake, send: _sbLiveSend, apply: sbApplyBroadcast, dbSnaps: _sbLiveDbSnaps,' +
  ' wrote: _sbLiveWrote, saved: _sbLiveSaved, seed: _sbLiveSeed, verdict: _sbLiveVerdict,' +
  ' kindOf: _sbEditKindOf, incomingOf: _sbIncomingOf, live: _sbLive };';

function songFromRow(row) {
  const c = row.customizations || {}, t = row.content || {};
  return {
    id: row.id, songId: row.source_id, title: row.title, itemType: 'song', sectionId: row.section_id,
    annotations: c.annotations || [], imgAnnotations: c.imgAnnotations || {},
    textAnnotations: t.textAnnotations || [], richLyrics: c.customRichLyrics != null ? c.customRichLyrics : null,
    lyrics: c.customLyrics || 'G\nWords', customLyrics: c.customLyrics || '', transposeSteps: c.transposeSteps || 0,
    sbLyricsColumns: t.sbLyricsColumns || 1, versionId: c.versionId || '', lineFmt: c.lineFmt || null,
    liturgistNotes: c.liturgistNotes || '', slides: row.slides || [],
    customYoutube: t.customYoutube || [], customDocs: t.customDocs || [], sbLinks: t.sbLinks || []
  };
}

function makePhone(name, db) {
  const sent = [];
  const env = {
    currentOrderData: { id: 'o1' },
    songOrderSections: [],
    sbRealtimeReady: true,
    sbRealtimeChannel: { send(m) { sent.push(m); return Promise.resolve(); } },
    sbSyncChannel: null,
    _edClientId: name,
    Date: FakeDate,
    $: id => id === 'songbookLiveModal' ? { style: { display: 'flex' } } : null,
    document: { getElementById: () => null, activeElement: null },
    sbPaths: {}, sbImgPaths: {}, sbTextAnnots: {}, _sbHighlights: {},
    sbRedrawSong() {}, sbRedrawImgAnnotations() {}, sbRenderHighlights() {},
    sbTransposeSteps: {}, _sbLastColsToggleTs: 0, _sbLastRealtimeBroadcastTs: 0,
    songOriginalLyrics: {}, songOriginalRichLyrics: {}, _sbCanonicalText: {},
    formatLyricsWithHighlights: t => '<div>' + t + '</div>',
    _sbmRemoteRedraw() {}, sbPatchSongDOM() {}, sbShowTypingIndicator() {},
    SBQ: makeSBQ(db),
    console: { warn() {}, log() {} }
  };
  const names = Object.keys(env);
  const api = new Function(...names, BODY)(...names.map(k => env[k]));
  // Read the order as the songbook opens it: the songs from the database's
  // rows, noted as seen by the full save's record, then the songbook opens.
  api.load = function() {
    const rows = Object.keys(db.rows).sort().map(id => db.rows[id]);
    env.songOrderSections.length = 0;
    rows.forEach(r => env.songOrderSections.push(songFromRow(r)));
    env.SBQ._noteStored('o1', rows);
    api.seed();
  };
  api.song = id => env.songOrderSections.find(s => s.id === id);
  api.env = env;
  api.sent = sent;
  // The quick save, as sbAutoSave's two-second timer runs it.
  api.quickSave = async function() {
    api.send();
    const at = FakeDate.now();
    const snaps = api.dbSnaps(at);
    const r = await env.SBQ.syncItems('o1', snaps);
    if (r && r.ok) api.wrote(snaps, at);
    return r;
  };
  // The 2-second check against the database (src 'db').
  api.poll = function() {
    const rows = Object.keys(db.rows).sort().map(id => db.rows[id]);
    api.apply({ orderId: 'o1', songs: rows.map(api.incomingOf), src: 'db', rows: JSON.parse(JSON.stringify(rows)) });
  };
  return api;
}
const lastPatch = ph => { const m = ph.sent.filter(x => x.event === 'sb_patch').pop(); return m ? m.payload : null; };
const row = (id, extra) => Object.assign({ id, order_id: 'o1', item_type: 'song', section_id: 's1', sort_order: 0,
  source_id: 'lib_' + id, title: 'Song ' + id,
  content: { customYoutube: [], customDocs: [], sbLinks: [], textAnnotations: [], sbLyricsColumns: 1, artist: 'Someone' },
  customizations: { transposeSteps: 0, annotations: [], imgAnnotations: {}, liturgistNotes: '', customRichLyrics: null },
  slides: [{ index: 0, content: 'Words' }] }, extra || {});

(async function main() {
  // ------------------------------------------------------------------
  console.log('\n1. A phone asleep does not put back what it last knew');
  let db = makeDb([row('X'), row('Y')]);
  let A = makePhone('phoneA', db), B = makePhone('phoneB', db);
  A.load(); B.load();
  check('opening the songbook sends nothing', [A.send().length, B.send().length], [0, 0]);

  clock.t = 2000;
  A.song('X').customYoutube = ['https://youtu.be/new'];
  A.send();
  const pa = lastPatch(A);
  check('a link added on phone A goes out as that field alone, on that song alone',
    pa && pa.songs, [{ id: 'X', customYoutube: ['https://youtu.be/new'] }]);
  check('...marked as the shape a phone can read safely', pa && [pa.v, pa.at, pa.cid], [2, 2000, 'phoneA']);
  check('...and named to the others as a media change',
    A.sent.filter(x => x.event === 'sb_typing').map(x => x.payload.label), ['updating media']);
  let r = await A.quickSave();
  check('phone A\'s quick save stores the link', db.rows.X.content.customYoutube, ['https://youtu.be/new']);
  check('...and nothing else of the song\'s content is lost', db.rows.X.content.artist, 'Someone');

  // B slept through it: nothing reached it. Now it changes another song.
  clock.t = 3000;
  B.song('Y').transposeSteps = 2;
  B.send();
  const pb = lastPatch(B);
  check('phone B, woken, sends only the key it changed -- not song X as it last knew it',
    pb && pb.songs, [{ id: 'Y', transposeSteps: 2 }]);
  r = await B.quickSave();
  check('...its quick save works', r && r.ok, true);
  check('...and song X\'s link is still stored', db.rows.X.content.customYoutube, ['https://youtu.be/new']);
  check('...with song Y\'s key', db.rows.Y.customizations.transposeSteps, 2);
  A.apply(pb);
  check('phone A takes the key and keeps the link', [A.song('Y').transposeSteps, A.song('X').customYoutube], [2, ['https://youtu.be/new']]);
  B.poll();
  check('phone B catches up from the database: the link arrives, its key stays',
    [B.song('X').customYoutube, B.song('Y').transposeSteps], [['https://youtu.be/new'], 2]);
  check('what arrived is not sent back as phone B\'s own change', B.send().length, 0);

  // ------------------------------------------------------------------
  console.log('\n2. A change not yet saved stands against an older read of the database');
  clock.t = 4000;
  B.song('Y').transposeSteps = 5;
  B.send();
  B.poll();     // the database still says 2: this phone's save has not run
  check('the database\'s older key does not undo it', B.song('Y').transposeSteps, 5);
  r = await B.quickSave();
  check('...and its quick save stores it', db.rows.Y.customizations.transposeSteps, 5);
  B.poll();
  check('...after which the database agrees and nothing is pending', [B.song('Y').transposeSteps, Object.keys(B.live.pend.Y || {})], [5, []]);

  // A change made here and not yet taken (inside the 150ms debounce) also stands.
  clock.t = 4500;
  B.song('Y').liturgistNotes = 'Slow intro';
  B.apply({ orderId: 'o1', songs: [{ id: 'Y', liturgistNotes: 'Other note' }], v: 2, at: 4400, cid: 'phoneA' });
  check('news from another phone does not wipe a change still being made here', B.song('Y').liturgistNotes, 'Slow intro');
  check('...which is then sent as this phone\'s', (lastPatchAfter(B, () => B.send()) || {}).songs, [{ id: 'Y', liturgistNotes: 'Slow intro' }]);
  function lastPatchAfter(ph, f) { const n = ph.sent.length; f(); const m = ph.sent.slice(n).filter(x => x.event === 'sb_patch').pop(); return m && m.payload; }

  // ------------------------------------------------------------------
  console.log('\n3. Two phones that change the same thing at once agree');
  db = makeDb([row('X')]);
  A = makePhone('phoneA', db); B = makePhone('phoneB', db);
  A.load(); B.load();
  clock.t = 5000; A.song('X').transposeSteps = 3; A.send();
  clock.t = 5001; B.song('X').transposeSteps = 4; B.send();
  A.apply(lastPatch(B)); B.apply(lastPatch(A));
  check('the later change wins on both', [A.song('X').transposeSteps, B.song('X').transposeSteps], [4, 4]);
  check('...and only the winner still has it to save', [!!(A.live.pend.X || {}).transposeSteps, !!(B.live.pend.X || {}).transposeSteps], [false, true]);
  clock.t = 6000; A.song('X').transposeSteps = 1; A.send();
  B.song('X').transposeSteps = 7; B.send();          // the same moment
  A.apply(lastPatch(B)); B.apply(lastPatch(A));
  check('the same moment: both pick the same one, by device', A.song('X').transposeSteps === B.song('X').transposeSteps, true);

  // ------------------------------------------------------------------
  console.log('\n4. A phone still on the old version cannot undo a newer change');
  db = makeDb([row('X')]);
  A = makePhone('phoneA', db); A.load();
  clock.t = 7000; A.song('X').customYoutube = ['https://youtu.be/kept']; A.send();
  A.apply({ orderId: 'o1', songs: [{ id: 'X', customYoutube: [], transposeSteps: 0 }] });   // every song whole, no v
  check('its every-song-whole news is left to the database check', A.song('X').customYoutube, ['https://youtu.be/kept']);
  A.apply({ orderId: 'o1', songs: [{ id: 'X', customYoutube: [] }], v: 1, at: 9999 });
  check('...whatever it calls itself', A.song('X').customYoutube, ['https://youtu.be/kept']);

  // ------------------------------------------------------------------
  console.log('\n5. What another phone\'s news moves here is not echoed back');
  db = makeDb([row('X')]);
  A = makePhone('phoneA', db); A.load();
  clock.t = 8000;
  A.apply({ orderId: 'o1', songs: [{ id: 'X', customLyrics: 'A\nNew words', richLyrics: '<div>New words</div>' }], v: 2, at: 7999, cid: 'phoneB' });
  check('the words are taken', A.song('X').customLyrics, 'A\nNew words');
  check('...and the words they bring here (song.lyrics) are not sent as this phone\'s', A.send().length, 0);
  A.apply({ orderId: 'o1', songs: [{ id: 'X', versionId: 'v1' }], v: 2, at: 8001, cid: 'phoneB' });
  check('a version chosen elsewhere with the same words keeps the words shown here',
    [A.song('X').versionId, A.song('X').richLyrics], ['v1', '<div>New words</div>']);

  // ------------------------------------------------------------------
  console.log('\n6. The decision, field by field');
  const V = A.verdict;
  check('the same value: nothing to do', V({ inc: '1', local: '1' }), 'same');
  check('nothing changed here: take it', V({ inc: '2', local: '1', base: '1', pend: null, src: 'live', at: 5 }), 'take');
  check('changed here, not yet sent: keep it', V({ inc: '2', local: '3', base: '1', pend: null, src: 'live', at: 5 }), 'keep');
  check('changed here and unsaved, the database says otherwise: keep it', V({ inc: '2', local: '3', base: '3', pend: 10, src: 'db' }), 'keep');
  check('changed here and unsaved, a LATER change elsewhere: take it', V({ inc: '2', local: '3', base: '3', pend: 10, src: 'live', at: 11 }), 'take');
  check('...an EARLIER change elsewhere: keep it', V({ inc: '2', local: '3', base: '3', pend: 10, src: 'live', at: 9 }), 'keep');
  check('...the same moment: the device ids decide, the same way on both',
    [V({ inc: '2', local: '3', base: '3', pend: 10, src: 'live', at: 10, cid: 'b', me: 'a' }),
     V({ inc: '3', local: '2', base: '2', pend: 10, src: 'live', at: 10, cid: 'a', me: 'b' })], ['take', 'keep']);
  check('a song never noted: take it', V({ inc: '2', local: '1', base: undefined, pend: null, src: 'db' }), 'take');
  check('the kind of edit named from the fields a change touched',
    [(A.kindOf(['id', 'transposeSteps']) || {}).k, (A.kindOf(['id', 'sbLinks']) || {}).k, A.kindOf(['id'])], ['transpose', 'media', null]);

  // ------------------------------------------------------------------
  console.log('\n7. The quick save writes only the fields named');
  db = makeDb([row('X', { customizations: { transposeSteps: 4, annotations: [[1]], liturgistNotes: 'kept', versionId: 'v9' } })]);
  let S = makeSBQ(db);
  r = await S.syncItems('o1', [{ id: 'X', transposeSteps: 0, annotations: [], liturgistNotes: '', versionId: '', customYoutube: ['u'], __fields: ['customYoutube'] }]);
  check('a field not named keeps what is stored, however old the copy', [db.rows.X.customizations.transposeSteps, db.rows.X.customizations.annotations, db.rows.X.customizations.liturgistNotes, db.rows.X.customizations.versionId], [4, [[1]], 'kept', 'v9']);
  check('...the one named is written', db.rows.X.content.customYoutube, ['u']);
  check('...the rows first, then the order\'s time', db.log.filter(x => x !== 'read order_items'), ['upsert order_items', 'touch orders']);
  check('...and it says it worked', r, { ok: true, written: 1 });
  db.log = [];
  r = await S.syncItems('o1', [{ id: 'X', transposeSteps: 9, __fields: [] }]);
  check('nothing named: nothing written, and that is a sync that worked', [r, db.log], [{ ok: true, written: 0 }, ['read order_items']]);
  r = await S.syncItems('o1', [{ id: 'NEW', transposeSteps: 2, customYoutube: ['n'], slides: [{ content: 'a' }], __fields: [] }]);
  check('a song not stored yet is created whole', [db.rows.NEW && db.rows.NEW.customizations.transposeSteps, db.rows.NEW && db.rows.NEW.content.customYoutube], [2, ['n']]);
  r = await S.syncItems('o1', [{ id: 'X', transposeSteps: 1 }]);
  check('a snapshot naming no fields at all is merged whole, as before', db.rows.X.customizations.transposeSteps, 1);
  db.failRead = true;
  r = await S.syncItems('o1', [{ id: 'X', transposeSteps: 3, __fields: ['transposeSteps'] }]);
  check('a read that fails writes nothing and is not a sync that worked', [r, db.rows.X.customizations.transposeSteps], [null, 1]);
  db.failRead = false; db.failUpsert = true;
  r = await S.syncItems('o1', [{ id: 'X', transposeSteps: 3, __fields: ['transposeSteps'] }]);
  check('a refused write is not a sync that worked', r, { ok: false });

  // A failed quick save keeps the change pending for the next save.
  db = makeDb([row('X')]); A = makePhone('phoneA', db); A.load();
  clock.t = 9000; A.song('X').transposeSteps = 6; db.failUpsert = true;
  await A.quickSave();
  check('a quick save that failed keeps the change to save', !!(A.live.pend.X || {}).transposeSteps, true);
  db.failUpsert = false; clock.t = 9100;
  await A.quickSave();
  check('...and the next one stores it', [db.rows.X.customizations.transposeSteps, Object.keys(A.live.pend.X || {})], [6, []]);

  // ------------------------------------------------------------------
  console.log('\n8. A full save, and a song read again');
  db = makeDb([row('X'), row('Y')]); A = makePhone('phoneA', db); A.load();
  clock.t = 10000; A.song('X').liturgistNotes = 'n1'; A.send();
  clock.t = 10200; A.song('Y').liturgistNotes = 'n2'; A.send();
  A.saved(10100);
  check('a full save that began at 10100 saved the change taken before it, not the one after',
    [Object.keys(A.live.pend.X || {}), Object.keys(A.live.pend.Y || {})], [[], ['liturgistNotes']]);
  const fresh = songFromRow(Object.assign(row('Y'), { customizations: { liturgistNotes: 'from the database', transposeSteps: 0 } }));
  A.env.songOrderSections[1] = fresh;            // a Refresh: the song object replaced
  check('a song read again is noted as it is: its stored values are not sent as this phone\'s', A.send().length, 0);
  check('...and what was pending on the old copy is gone with it', Object.keys(A.live.pend.Y || {}), []);

  // ------------------------------------------------------------------
  console.log('\n9. Every way in goes through it');
  check('no song is ever sent whole any more', /songOrderSections\.map\(sbBuildSongSnapshot\)/.test(LF), false);
  const auto = fn('sbAutoSave') || '';
  check('the songbook\'s save: the live send, then only the fields changed here',
    /_sbLiveSend\(\);\n\s*\}, 150\);/.test(auto) && /_sbLiveSend\(\);\n\s*var _liveAt = Date\.now\(\);\n\s*var snapshots = _sbLiveDbSnaps\(_liveAt\);/.test(auto));
  check('...and a change counts as saved only when the save worked', /if \(r && r\.ok\) _sbLiveWrote\(snapshots, _liveAt\);/.test(auto));
  check('the words being typed go out through the same send', /song\.richLyrics = formatLyricsWithHighlights\(song\.lyrics\);\n(?:\s*\/\/[^\n]*\n)*\s*_sbLiveSend\(\);/.test(LF) && !/songs: \[snap\]/.test(LF));
  // Three since gotcha 194: the poll, the check on waking, and Refresh, which
  // took the drawn words and not the words until then -- each with the rows
  // as stored, so what the phone takes is taken as stored.
  check('every check against the database reads rows the same way, as the database\'s word',
    (LF.match(/sbApplyBroadcast\(\{ orderId: currentOrderData\.id, songs: result\.items\.map\(_sbIncomingOf\), src: 'db', rows: result\._rows \}\);/g) || []).length, 3);
  check('the receiver leaves old-shape news from another phone alone', /if \(src === 'live' && payload\.v !== 2\) return;/.test(fn('sbApplyBroadcast') || ''));
  check('the songbook notes every song as it opens, renders and reconnects',
    /_sbLiveSeed\(\);/.test(fn('sbStartFastSync') || '') && /_sbLiveSeed\(\);/.test(fn('sbStartRealtimeSync') || '') &&
    /_sbLiveSeed\(\);/.test(fn('_sbmRender') || '') && /_woSyncLibLinks\(\);\n(?:\s*\/\/[^\n]*\n)*\s*_sbLiveSeed\(\);/.test(fn('renderSongbookLive') || ''));
  const save = fn('saveCurrentOrder') || '';
  check('a full save that landed counts what was taken before it as saved',
    /var _sbLiveMark = Date\.now\(\);/.test(save) && /if \(!result\.itemsPreserved\) _sbLiveSaved\(_sbLiveMark\);/.test(save));
  check('the same-browser channel sends only changes too', /function sbBroadcastChange\(\) \{ _sbLiveSend\(\); \}/.test(LF));

  // ------------------------------------------------------------------
  console.log('\n10. What the phone takes is its own copy, for the full save too (gotcha 194)');
  if (!fn('_sbTookPaths')) {
    check('the phone marks what it takes', false);
  } else {
    db = makeDb([row('X', { customizations: { transposeSteps: 0, annotations: [], imgAnnotations: {}, liturgistNotes: '',
      customRichLyrics: null, customLyrics: 'G\nThree verses' } })]);
    A = makePhone('phoneA', db); B = makePhone('phoneB', db);
    A.load(); B.load();
    // Another device took the last verse out: its full save stored the words.
    clock.t = 3000;
    db.rows.X.customizations.customLyrics = 'G\nTwo verses';
    db.rows.X.customizations.customRichLyrics = '<div>Two verses</div>';
    B.poll();
    const bx = B.env.SBQ._baseRows.o1.X;
    check('the phone shows the new words', [B.song('X').customLyrics, B.song('X').richLyrics], ['G\nTwo verses', '<div>Two verses</div>']);
    check('...and its full save\'s base has them: never written back as its own',
      [bx.customizations.customLyrics, bx.customizations.customRichLyrics], ['G\nTwo verses', '<div>Two verses</div>']);
    check('...the record still the base\'s', B.env.SBQ._lastWritten.o1.X, B.env.SBQ._rowFingerprint(bx));
    // A field this phone changed and has not saved is kept, and is not marked.
    clock.t = 4000;
    B.song('X').liturgistNotes = 'Mine'; B.send();
    db.rows.X.customizations.liturgistNotes = 'Theirs';
    B.poll();
    check('a field changed here and not saved is not taken from a read', B.song('X').liturgistNotes, 'Mine');
    check('...nor marked as taken', B.env.SBQ._baseRows.o1.X.customizations.liturgistNotes, '');
    // From another phone, live: the key it moved.
    clock.t = 5000;
    A.song('X').transposeSteps = 2; A.send();
    B.apply(lastPatch(A));
    check('a key taken from another phone is the phone\'s own copy too', B.env.SBQ._baseRows.o1.X.customizations.transposeSteps, 2);
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + (e && e.stack || e)); process.exit(1); });
