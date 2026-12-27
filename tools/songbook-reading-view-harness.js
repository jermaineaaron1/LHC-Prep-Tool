'use strict';
// Harness for the Songbook's reading view as the operator asked for it on
// 2026-11-07, from a marked-up screenshot of a phone:
//
//   * "remove this": the notice under the song's title ("Also sung in ...",
//     Copy arrangement, Own drawings) and the A- / 100% / A+ that sized the
//     words. Copy an arrangement stays under More; that the drawings are
//     shared, and Own drawings, moved to the Drawings window.
//   * "Blue buttons": the key's two steps, flat and sharp, blue and large.
//   * "make sure the transpose function reflects immediately for all users":
//     the new key always reached the other devices (the quick sync, then the
//     poll) but the reading view drew it only when something else redrew it,
//     so a singer's chords stayed in the old key. Now a key, words or a
//     version from elsewhere redraw the reading view and Book Mode, and the
//     song in front says the key moved.
//   * "a floater to direct them to the chord / lyric section and disappear
//     once arrived": shown while the words are out of sight below, taking
//     you there, gone once there.
//   * "Drawings": a tile beside Book Mode opening every drawing kept on the
//     song -- the reader's own, everyone's, each group's, and other people's
//     private ones, which (asked) the operator wanted reachable too: off until
//     switched on, one person at a time.
//
// USAGE
//   node tools/songbook-reading-view-harness.js
//   node tools/songbook-reading-view-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before this.
// Exit code 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
  if (startIdx < 0) throw new Error('function not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces while extracting: ' + name);
}
function extractVar(name) {
  const l = lines.find(x => new RegExp('^  var ' + name + '\\b').test(x));
  if (!l) throw new Error('var not found: ' + name);
  return l;
}
// A var whose value runs over several lines, to its closing ';'.
function extractVarBlock(name) {
  const i = lines.findIndex(x => new RegExp('^  var ' + name + '\\b').test(x));
  if (i < 0) throw new Error('var not found: ' + name);
  const out = [];
  for (let k = i; k < lines.length; k++) { out.push(lines[k]); if (/;\s*$/.test(lines[k])) break; }
  return out.join('\n');
}
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

// ---------------------------------------------------------------- removed
console.log('\nWhat was taken away');
check('no notice under the song\'s title', !has(/_sbmTwiceRibbon/) && !has(/class="sbm-twice/) &&
  /\+ \(md \? _sbmMedleyRibbon\(song, md\) : ''\);/.test(fn('_sbvSongHtml')));
check('Versions (once Earlier versions and Copy an arrangement) is still under More', has(/rows\.push\(\['fa-code-branch', 'Save \/ Load Versions', 'WO\.sbmVersions\(\)'/));
// (2026-12-12, gotcha 153: the toolbar went; Share, Undo, Redo and Refresh
// are the first row of the header's ⋯.)
check('no A- / 100% / A+: Share, Undo, Redo and Refresh are the first row of More',
  !has(/WO\.sbmScale\(/) && !has(/id="sbmPct"/) && !has(/function sbmScale\(/) && !has(/sbm-toolbar__(pct|rule)/) &&
  /q\('fa-solid fa-share-nodes', 'Share', 'WO\.sbmShare\(\)'/.test(fn('sbmMore')) && /'Refresh', 'WO\.sbmCloseSheet\(\);WO\.sbRefresh\(\)'/.test(fn('sbmMore')));
check('...and a size chosen before is not read back, since nobody could change it now',
  !has(/getItem\('lhc_sbm_scale'\)/) && has(/root\.style\.setProperty\('--sbm-lyrics-scale', String\(_sbvScaleNow\(\)\)\);/) && has(/function _sbvScaleNow\(\) \{ return _sbvFs\.on \? [^:]+ : _sbmScale; \}/));

// --------------------------------------------------------- the key's steps
console.log('\nThe key\'s two steps');
// (2026-12-12, gotcha 153: one tap each, either side of the number, in the
// Transpose cell of the controls card.)
check('flat and sharp are one tap each, either side of the number',
  /'<button type="button" class="sbv-xp__b" onclick="WO\.sbmTranspose\(-1\)"/.test(fn('_sbvControlsHtml')) &&
  /'<button type="button" class="sbv-xp__b" onclick="WO\.sbmTranspose\(1\)"/.test(fn('_sbvControlsHtml')));
check('...large, in the serif, and green when pressed',
  /\.sbv-xp__b \{[^}]*font: 600 17px\/1 var\(--sbv-serif\);/.test(SRC) && /\.sbv-xp__b:active \{ background: var\(--sbv-green-2\); color: #fff; \}/.test(SRC));

// ------------------------------------------------ a key moved elsewhere
console.log('\nA key moved on another device');
let R = null;
try {
  // The news is filtered by what this phone changed itself (gotcha 185), so
  // the receiver runs with the live helpers beside it.
  // ...and what it takes marked as its own copy (gotcha 194), where the page has it.
  const live = ['_SB_LIVE_FIELDS', '_sbLive', '_SB_ROW_PATH'].map(extractVarBlock).filter(Boolean).join('\n') + '\n' +
    ['_sbLiveJson', '_sbLiveVerdict', '_sbLiveSeedOne', '_sbLiveIn', '_sbLiveAfter', 'sbBuildSongSnapshot', '_sbTookPaths']
      .map(extractFn).filter(Boolean).join('\n');
  const body = extractVar('_sbmRemoteT') + '\n' + extractFn('_sbmRemoteRedraw') + '\n' + extractFn('sbApplyBroadcast') +
    '\n' + live + '\nreturn { apply: sbApplyBroadcast };';
  R = function(env) {
    const names = Object.keys(env);
    return new Function(...names, body)(...names.map(k => env[k]));
  };
} catch (e) { console.log('  (not present: ' + e.message + ')'); }
function world(opts) {
  opts = opts || {};
  const songs = [{ id: 'a', transposeSteps: opts.steps, annotations: [] }, { id: 'b', transposeSteps: 0, annotations: [] }];
  const T = { renders: 0, books: 0, toasts: [] }, steps = {};
  const env = {
    currentOrderData: { id: 'o1' },
    $: id => id === 'songbookLiveModal' ? { style: { display: 'flex' } } : null,
    songOrderSections: songs,
    sbPaths: {}, sbImgPaths: {}, sbTextAnnots: {}, _sbHighlights: {},
    sbRedrawSong: () => {}, sbRedrawImgAnnotations: () => {}, sbRenderHighlights: () => {},
    document: { getElementById: () => null, activeElement: null },
    sbTransposeSteps: steps, _sbLastColsToggleTs: 0, _sbLastRealtimeBroadcastTs: 0,
    songOriginalLyrics: {}, songOriginalRichLyrics: {}, formatLyricsWithHighlights: t => t,
    sbPatchSongDOM: () => {}, sbShowTypingIndicator: () => {},
    _sbmBookOpen: () => opts.closed ? false : true, _sbmActive: () => true, _sbmSong: () => songs[0],
    _sbmRender: () => { T.renders++; }, _sbBkOpen: () => !!opts.book, _sbBkRebuild: () => { T.books++; },
    _sbSungKey: s => ['G', 'G#', 'A', 'A#', 'B'][steps[s.id] != null ? steps[s.id] : (s.transposeSteps || 0)],
    _sbmStepsOf: s => steps[s.id] != null ? steps[s.id] : (s.transposeSteps || 0),
    showToast: m => { T.toasts.push(m); },
    setTimeout: f => { f(); return 1; }, clearTimeout: () => {},
    SBQ: { _takePaths() {}, _pathGet: (r, p) => r && r[p], _stableKeys: (k, v) => (!v || typeof v !== 'object' || Array.isArray(v)) ? v : Object.keys(v).sort().reduce((o, x) => (o[x] = v[x], o), {}) },
    _edClientId: 'me'
  };
  // Another phone's news, in the shape it is sent now (gotcha 185).
  const raw = R(env); let at = 1000;
  return { api: { apply: p => raw.apply(Object.assign({ v: 2, at: ++at, cid: 'other' }, p)) }, T, songs };
}
if (!R) check('the remote redraw is a function of its own, called from the sync', false);
else {
  let w = world({ steps: 2 });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 4 }] });
  check('the song in front moved: the reading view is drawn again at once', w.T.renders === 1 && w.songs[0].transposeSteps === 4, JSON.stringify(w.T));
  check('...and it says so, with the key it is in now', w.T.toasts.length === 1 && w.T.toasts[0] === 'Key changed on another device: now B (+4)', JSON.stringify(w.T.toasts));
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 4 }] });
  check('the same key again changes nothing', w.T.renders === 1 && w.T.toasts.length === 1);
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 0 }] });
  check('back to the original key says so', w.T.toasts[1] === 'Key changed on another device: now G', JSON.stringify(w.T.toasts));

  w = world({ steps: undefined });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 0 }] });
  check('a 0 arriving for a copy never moved is no key change: no redraw, no word', w.T.renders === 0 && w.T.toasts.length === 0, JSON.stringify(w.T));

  w = world({ steps: 0 });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'b', transposeSteps: 3 }] });
  check('another song moved (a medley\'s next, say): drawn again, but not announced', w.T.renders === 1 && w.T.toasts.length === 0, JSON.stringify(w.T));

  w = world({ steps: 0 });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 0, annotations: [[1, 2]] }] });
  check('a drawing on the printed page alone does not redraw the reading view', w.T.renders === 0);

  w = world({ steps: 0 });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 0, richLyrics: '<div>new words</div>' }] });
  check('the words changed elsewhere: drawn again, not announced as a key', w.T.renders === 1 && w.T.toasts.length === 0);

  w = world({ steps: 0, book: true });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 2 }] });
  check('Book Mode open: its pages are built again too', w.T.books === 1 && w.T.renders === 1 && w.T.toasts.length === 1);

  w = world({ steps: 0, closed: true });
  w.api.apply({ orderId: 'o1', songs: [{ id: 'a', transposeSteps: 2 }] });
  check('the book closed: nothing drawn, nothing said', w.T.renders === 0 && w.T.toasts.length === 0);
}
check('a version chosen elsewhere still redraws, through the same path',
  has(/\/\/ being patched, so a key, words or a version from elsewhere redraw them\.\r?\n\s*_sbmRemoteRedraw\(patches\);/) &&
  !has(/patches\[k\]\.version; \}\) && _sbmActive\(\)\) _sbmRender\(\);/));

// ---------------------------------------------------------- the floater
// The yellow "Scroll down for lyrics / chords" floater went with the
// redesign (2026-12-12, gotcha 153): the words start right under the
// controls card, so they are in sight. The way to the words stays, for the
// tips' replay.
console.log('\nThe way to the words');
check('the floater is gone', !/function _sbmGuideWant|function _sbmGuideCheck|function _sbmGuideLabel|function _sbmGuideUpdate/.test(SRC));
check('every card of words is still #sbmWordsCard: the lyrics, the score and a song with no parts yet',
  (SRC.match(/'<div class="sbm-card sbm-card--words sbv-words" id="sbmWordsCard">/g) || []).length === 3);
const go = fn('_sbmGuideGo');
check('the way to the words (Show the tips again) goes past the desk\'s sticky bar',
  /getComputedStyle\(bar\)\.position === 'sticky'/.test(go) &&
  /root\.scrollTo\(\{ top: to, behavior: smooth \? 'smooth' : 'auto' \}\)/.test(go) && /prefers-reduced-motion: reduce/.test(go));

// --------------------------------------------------------- Drawings
console.log('\nThe Drawings window');
let D = null;
try {
  D = new Function(['_sbmAudienceOf', '_sbmDrawingsOf'].map(extractFn).join('\n') + '\nreturn _sbmDrawingsOf;')();
} catch (e) { console.log('  (not present: ' + e.message + ')'); }
const marks = [
  { owner: 'aaron tan', shared: true }, { owner: 'aaron tan', shared: false }, { owner: 'aaron tan', shared: true, part: 'bass' },
  { owner: 'grace lim', owner_name: 'Grace Lim', shared: true }, { owner: 'grace lim', owner_name: 'Grace Lim', shared: true, part: 'guitar' },
  { owner: 'ben ong', owner_name: 'Ben Ong', shared: false }, { owner: 'ben ong', owner_name: 'Ben Ong', shared: false },
  { owner: 'zoe', owner_name: 'Zoe', shared: true, part: 'drums' }, { owner: null }
];
if (!D) check('every drawing of a song is listed by a function of its own', false);
else {
  const L = D(marks, 'aaron tan');
  check('every drawing is counted', L.total === 9);
  check('mine, by who sees them', L.me.n === 3 && L.me.by.all === 1 && L.me.by.me === 1 && L.me.by.bass === 1, JSON.stringify(L.me));
  check('everybody else\'s shared ones by person, the earlier drawings last',
    L.people.map(p => p.key + ':' + p.n).join(' ') === 'grace lim:2 zoe:1 :1', L.people.map(p => p.key + ':' + p.n).join(' '));
  check('...each with what they drew for which group', L.people[0].byPart.guitar === 1 && L.people[1].byPart.drums === 1 && !L.people[0].byPart.drums);
  check('the groups, with who drew for them', L.groups.guitar.n === 1 && L.groups.drums.n === 1 && L.groups.guitar.names[0] === 'Grace Lim' && !L.groups.bass,
    JSON.stringify(L.groups));
  check('other people\'s private ones, listed apart', L.priv.length === 1 && L.priv[0].key === 'ben ong' && L.priv[0].n === 2);
  const anon = D(marks, '');
  check('a reader with no name sees their old drawings as anybody\'s', anon.me.n === 0 && anon.priv.map(p => p.key).join() === 'aaron tan,ben ong');
  check('nothing kept, nothing listed', D([], 'x').total === 0 && D(undefined, '').people.length === 0);
}

let A = null;
try {
  const body = ['_sbmAudienceOf', '_sbmDrawingsOf', '_sbVerMarks', '_sbmPrivOn', '_sbmLayersHidden', '_sbmMyParts', 'sbmLayersAll', 'sbmPrivToggle'].map(extractFn).join('\n') +
    '\nreturn { all: sbmLayersAll, priv: sbmPrivToggle };';
  A = function(store, T) {
    const localStorage = { getItem: k => store[k] == null ? null : store[k], setItem: (k, v) => { store[k] = String(v); } };
    const env = {
      localStorage, _sbmSong: () => ({ id: 'x', versionId: '' }), _sbBaseSongId: () => 'base', _sbmMarks: { base: marks.map(m => Object.assign({ version_id: null }, m)) },
      _sbmMe: () => ({ key: 'aaron tan', name: 'Aaron Tan' }),
      sbmLayerPart: p => { const a = JSON.parse(store.lhc_sbm_parts || '[]'); a.push(p); store.lhc_sbm_parts = JSON.stringify(a); T.ticked.push(p); },
      _sbmPartsShown: () => { T.shown++; }
    };
    const names = Object.keys(env);
    return new Function(...names, body)(...names.map(k => env[k]));
  };
} catch (e) { console.log('  (not present: ' + e.message + ')'); }
if (!A) check('Show all and Only mine are functions of their own', false);
else {
  const store = { lhc_sbm_layers_hidden: JSON.stringify({ 'aaron tan': true, 'grace lim': true }), lhc_sbm_parts: JSON.stringify(['vocals']) }, T = { ticked: [], shown: 0 };
  const api = A(store, T);
  api.all('all');
  check('Show all: everybody shown again, me included',
    store.lhc_sbm_layers_hidden === '{}', store.lhc_sbm_layers_hidden);
  check('...every private one on the song switched on', store.lhc_sbm_priv_on === JSON.stringify({ 'ben ong': true }), store.lhc_sbm_priv_on);
  check('...and every group drawn for, through the groups\' own path', T.ticked.join() === 'guitar,drums' &&
    store.lhc_sbm_parts === JSON.stringify(['vocals', 'guitar', 'drums']) && T.shown >= 1, JSON.stringify(T));
  api.all('mine');
  check('Only mine: everybody else\'s on the song hidden, the earlier drawings too, mine not',
    store.lhc_sbm_layers_hidden === JSON.stringify({ 'grace lim': true, zoe: true, '': true }), store.lhc_sbm_layers_hidden);
  check('...and the private ones off again', store.lhc_sbm_priv_on === '{}');
  api.priv('ben ong');
  check('one person\'s private drawings switched on, alone', store.lhc_sbm_priv_on === JSON.stringify({ 'ben ong': true }));
  api.priv('ben ong');
  check('...and off', store.lhc_sbm_priv_on === '{}');
}

// (2026-12-12, gotcha 153: the Draw tile carries how many are kept; the
// window is in More and the draw bar.)
check('the Draw tile says how many are kept; the window is in More and the draw bar',
  /data-tile="draw" data-sbm-drawings="1"/.test(fn('_sbvTilesHtml')) && /'WO\.sbmLayers\(\)'/.test(fn('sbmMore')) &&
  /onclick="WO\.sbmLayers\(\)"/.test(fn('_sbmDrawBar')) && has(/_sbmPhoneMarks\(null\);\r?\n\s*_sbmDrawingsTileCount\(\);/));
const win = fn('_sbmDrawings');
check('the window lists yours, others\' shared, the groups and the private ones, and reads the drawings first if it must',
  /<span>Yours<\/span>/.test(win) && /<span>Shared by others<\/span>/.test(win) && /<span>For a group<\/span>/.test(win) &&
  /<span>Private<\/span>/.test(win) && /WO\.sbmPrivToggle\(/.test(win) && /_sbmLoadMarks\(song, true\)\.then\(again, again\);/.test(win));
check('...with Show all, Only mine and Draw on this song', /WO\.sbmLayersAll\(\\'all\\'\)/.test(win) && /WO\.sbmLayersAll\(\\'mine\\'\)/.test(win) && /WO\.sbmLayersDraw\(\)/.test(win));
check('...and a song sung twice says its drawings are shared, with Own drawings', /html \+= _sbmSharedDrawingsNote\(song\) \+ _sbmWhoNote\(\);/.test(win) &&
  /WO\.sbmOwnVersion\(\)/.test(fn('_sbmSharedDrawingsNote')));
check('a person\'s drawings for a group that is off say so on their row', /which you have off below/.test(win));
check('the drawer is told what Only me now means', has(/Only me keeps it off everyone else’s song; they can still switch it on under Drawings\./) &&
  has(/aud === 'me' \? ': others see it only if they switch your private drawings on' : ''/));
check('the new actions are reachable from the page', has(/sbmLayersAll: sbmLayersAll, sbmLayersDraw: sbmLayersDraw, sbmPrivToggle: sbmPrivToggle,/));

// ---------------------------------------------- the second pass, same day
// From a second marked-up screenshot: a take is played from any point of its
// timeline ("can rewind / fast forward"); the key above the choir score goes;
// a double-tap anywhere on the lyrics / chords draws. Asked, the operator
// chose drawing over the double-click that edited a choir line in place.
console.log('\nA take, from any point of it');
let T = null;
try {
  T = new Function(['_sbmPlayerDur', '_sbmClampTime'].map(extractFn).join('\n') + '\nreturn { dur: _sbmPlayerDur, at: _sbmClampTime };')();
} catch (e) { console.log('  (not present: ' + e.message + ')'); }
if (!T) check('the take\'s length and a time in it are worked out by functions of their own', false);
else {
  check('the file\'s own length once known, else the length kept when it was recorded',
    T.dur({ audio: { duration: 55.2 }, rec: { duration_sec: 50 } }) === 55.2 && T.dur({ audio: { duration: Infinity }, rec: { duration_sec: 50 } }) === 50 &&
    T.dur({ audio: { duration: NaN }, rec: {} }) === 0 && T.dur(null) === 0);
  check('a time lands inside the take: never before it, never past its end',
    T.at(12.5, 55) === 12.5 && T.at(-3, 55) === 0 && T.at(80, 55) === 55 && T.at('x', 55) === 0 && T.at(9, 0) === 9);
}
const pr = fn('_sbmPracticeHtml');
check('the timeline is a slider: dragged or tapped anywhere, its time shown while dragged, set when let go',
  /<input type="range" class="sbm-player__range" min="0" max="0" step="0\.1" value="0" disabled aria-label="Where in the take" oninput="WO\.sbmSeekTo\(this, false\)" onchange="WO\.sbmSeekTo\(this, true\)">/.test(pr));
check('...with ten seconds back and on beside the time', /onclick="WO\.sbmSkip\(-10\)"/.test(pr) && /onclick="WO\.sbmSkip\(10\)"/.test(pr) && /class="sbm-player__time"/.test(pr));
const seek = fn('sbmSeekTo');
check('a take not yet playing starts where it was set; one playing follows the finger',
  /if \(done \|\| \(!a\.paused && a\.readyState >= 2\)\) \{ try \{ a\.currentTime = t; \} catch \(e\) \{\} \}/.test(seek) && /_sbmScrub = !done;/.test(seek));
const paint = fn('_sbmPaintPlayer');
check('while the thumb is held the file does not move it back, and a cancelled drag lets go',
  /if \(!_sbmScrub\) _sbmPaintSeek\(_sbmClampTime\(a\.currentTime, dur\), dur\);/.test(paint) &&
  /if \(_sbmScrub && document\.activeElement !== rg\) _sbmScrub = false;/.test(paint) && /rg\.disabled = !\(dur > 0\);/.test(paint));
check('the old click-only strip is gone, and the new actions are on WO',
  !has(/sbm-player__track/) && !has(/function sbmSeek\(/) && !has(/sbmSeek: sbmSeek/) && has(/sbmSeekTo: sbmSeekTo, sbmSkip: sbmSkip,/));
check('the slider is big enough for a finger', has(/\.sbm-player__range \{[^}]*height: 30px;/) && has(/\.sbm-player__range::-webkit-slider-thumb \{ -webkit-appearance: none; width: 22px; height: 22px;/));

console.log('\nThe choir score, without the key above it');
check('no "Sing together / Waiting" key: the badge on each moment says it', !has(/_sbmTogetherKey/) && !has(/sbm-together-key/));

// It drew until 2026-11-11; now it edits, and a 2-second hold draws
// (gotcha 86, tools/songbook-hold-edit-harness.js).
console.log('\nA double-tap on the words edits them, where they were tapped');
const bind = fn('_sbmDblBind'), dbl = fn('_sbmDblEdit'), card = fn('_sbmDblCard');
check('bound once on the song view, at every render', has(/if \(!modal \|\| !root\) return;\r?\n\s*_sbmDblBind\(root\);/) && /root\.__sbmDbl = true;/.test(bind));
check('a double-click, or two taps close in time and place on a phone',
  /root\.addEventListener\('dblclick', function\(e\) \{ var c = _sbmDblCard\(e\.target\); if \(c\) _sbmDblEdit\(e, c\); \}\);/.test(bind) &&
  /if \(T && now - T\.at < 350 && Math\.hypot\(e\.clientX - T\.x, e\.clientY - T\.y\) < 32\) \{ _sbmTap = null; _sbmDblEdit\(e, _sbmDblCard\(e\.target\)\); \}/.test(bind) &&
  /if \(held \|\| e\.pointerType !== 'touch' \|\| !d \|\| d\.moved \|\| Date\.now\(\) - d\.at > 400 \|\| _sbmDraw \|\| _sbNp/.test(bind));
check('anywhere on a card of words, but not its chips, a button, a field or an instrument strip',
  /t\.closest\('button, a, input, textarea, select, label, \[contenteditable="true"\], \.sbm-label, \.sbm-inst, \.sbm-xpsel'\)/.test(card) &&
  /return \(card && card\.querySelector\('\.sbm-lyrics, \.sbm-score'\)\) \? card : null;/.test(card));
check('the editor opens once, however the double-tap arrives, and not over drawing or typing -- at the line tapped',
  /if \(!card \|\| _sbmDraw \|\| _sbNp \|\| Date\.now\(\) - _sbmDblAt < 600\) return;/.test(dbl) && /sbmEdit\(_sbmTapLine\(card, e\)\);/.test(dbl));
check('the song view no longer edits a choir line where it sits; the printed pages still do',
  has(/if \(window\.lhcVoiceEdit && !page\.closest\('#sbmRoot'\)\) \{/));
check('...so it no longer offers "+ chords" there, and two taps are not a zoom',
  has(/#sbmRoot \.sbm-score \.vl-score \.vl-chord-hint \{ display: none; \}/) && has(/#sbmRoot \.sbm-card \{ touch-action: manipulation; \}/) &&
  !has(/for the double-click that changes the part \*\//));
check('the Draw tile says how else to draw', has(/data-tile="draw" data-sbm-drawings="1" onclick="WO\.sbmDraw\(\)" title="Draw a remark on the song: a ring, an arrow, a breath mark\. Or hold the words for 2 seconds\."/));

// ---------------------------------------------- the third pass, same day
// One row of tiles with More at its end; More's icons in colour, with Links
// and Browse; a bright yellow floater 10px taller; and, the first time on a
// device (asked: "First time per device"), a five-second flash to the words.
console.log('\nOne row of tiles');
// (2026-12-12, gotcha 153: the mockup's seven tiles. Record is Jam Record,
// Tracks is Playback, Links is Files / Links; full screen is the corner button
// of the words' card and More is the header's ⋯.)
const tileRow = fn('_sbvTilesHtml');
const order = ['WO.sbmJam()', 'WO.sbmPractice()', 'WO.sbmVideos()', 'WO.sbmResources()', 'WO.sbmDraw()', 'WO.sbmEdit()', 'WO.sbmVersions()'];
const at = order.map(k => tileRow.indexOf(k));
check('Jam Record, Playback, YouTube, Files / Links, Draw, Edit, Save Versions -- in that order, in one row',
  !!tileRow && at.every((p, i) => p > -1 && (i === 0 || p > at[i - 1])), JSON.stringify(at));
check('...Tracks is called Playback', /<span class="sbv-tile__l">Playback<\/span>/.test(tileRow) && !/>Tracks</.test(tileRow));
check('...full screen is the corner button of the words\' card, More the header\'s ⋯',
  /class="sbv-book" onclick="WO\.sbmFullScreen\(\)"/.test(fn('_sbmRender')) && /onclick="WO\.sbmMore\(\)"/.test(fn('_sbvHeadHtml')) && !/WO\.sbmMore\(\)/.test(tileRow));
const more = fn('sbmMore');
check('More has Files and links and Browse, where Read in full screen and Edit choir parts were',
  /\['fa-link', 'Files and links', 'WO\.sbmResources\(\)'/.test(more) &&
  /\['fa-globe', 'Browse online', 'WO\.sbmCloseSheet\(\);WO\.sbmBrowse\(\)'/.test(more) &&
  !/'Read in full screen'/.test(more) && !/'Edit choir parts'/.test(more));
check('...and still Medley and Versions', /'Edit the medley' : 'Make a medley'/.test(more) && /'Save \/ Load Versions'/.test(more));
const rowsIn = (more.match(/\['fa-[a-z-]+', [^\]]*\]/g) || []);
check('every icon in More has a colour of its own', rowsIn.length >= 16 && rowsIn.every(r => /, '#[0-9a-f]{6}'\]$/.test(r)) &&
  /<i class="fa-solid ' \+ r\[0\] \+ '" style="color:' \+ r\[3\] \+ '"><\/i>/.test(more), rowsIn.filter(r => !/'#[0-9a-f]{6}'\]$/.test(r)).join(' | '));
check('...and Playlist has an icon the free set has (fa-list-music is not in it)', !/fa-list-music/.test(more) && /\['fa-circle-play', 'Playlist'/.test(more));

console.log('\nThe floater and the first-open flash');
// Both went with the redesign (2026-12-12, gotcha 153): the words start right
// under the controls card. The device's memory of the tips stays.
check('no floater and no flash', !/\.sbm-guide \{|\.sbm-intro__card \{|function _sbmIntroShow|function _sbmIntroDue|function _sbmIntroArt/.test(SRC));
check('what a device has seen is still remembered, for the drawing hint',
  /function _sbmSeenHere\(key\) \{ try \{ return !!localStorage\.getItem\(key\); \} catch \(e\) \{ return false; \} \}/.test(SRC) && /_SBM_COACH_ONCE\[key\] && _sbmSeenHere\(_SBM_COACH_ONCE\[key\]\)/.test(fn('_sbmCoachDue')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);
