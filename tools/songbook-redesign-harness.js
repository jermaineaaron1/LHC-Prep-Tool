'use strict';
// Harness for the Songbook song view's redesign (2026-12-12, gotcha 153).
// The operator's brief, with a mockup (docs/design/songbook-redesign/):
// "more concise, less intimidating", a professional chord sheet, the chords
// and lyrics the most prominent and readable part of the page -- and the
// key, recording and playback, versions and drawing all still working. The
// operator's answers: the page scrolls and the tiles are pinned to the foot;
// one-tap flat and sharp in Transpose; Jam Record starts a whole-song take
// at once; the words' card is white, no fill.
//
// USAGE
//   node tools/songbook-redesign-harness.js
//   node tools/songbook-redesign-harness.js <file> --expect-broken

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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const css = (() => { const a = SRC.indexOf('<style id="sbv-css">'); return a < 0 ? '' : SRC.slice(a, SRC.indexOf('</style>', a)); })();

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const ESC = 'function escapeHtml(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\'/g, "&#39;"); }\n' +
  'function escapeJsArg(t) { return escapeHtml(String(t == null ? "" : t).replace(/\\\\/g, "\\\\\\\\").replace(/\'/g, "\\\\\'")); }\n';

// ------------------------------------------------------------ 1. chords over serif words
console.log('\n1. Each chord sits over its letter, in the serif');
let layout = null;
try { layout = new Function(fn('_sbvLayout') + '\nreturn _sbvLayout;')(); } catch (e) { layout = null; }
check('_sbvLayout exists', typeof layout === 'function');
if (layout) {
  // A chord over each measured letter is placed exactly there.
  check('a measured letter is where its chord goes', JSON.stringify(layout([0, 8, 20], [0, 64.2, 160.7], [10, 10, 12], 300, 34, 9, 4)) === JSON.stringify([0, 64, 160.5]),
    JSON.stringify(layout([0, 8, 20], [0, 64.2, 160.7], [10, 10, 12], 300, 34, 9, 4)));
  // A chord that would touch the one before it moves along.
  const tight = layout([0, 1], [0, 5], [20, 10], 300, 34, 9, 4);
  check('a chord never runs into the one before it', tight[1] >= tight[0] + 20 + 4, JSON.stringify(tight));
  // Past the words' end, a chord keeps its distance in letters.
  const past = layout([10, 40], [90, null], [12, 12], 200, 30, 9, 4);
  check('a chord past the end of the words keeps its distance', past[1] === 200 + 10 * 9, JSON.stringify(past));
}
check('the fit places the serif\'s chords instead of gridding them',
  /if \(ly\.classList\.contains\('sbv-serif'\)\) \{ if \(ly\.clientWidth\) _sbvFitPlace\(ly\); return; \}/.test(fn('_sbmFitChordPairsIn')));
const place = fn('_sbvPlace');
check('a chord is moved only when its place changes (no repaint loop)', /if \(sp\.__x !== at\[i\]\) \{ sp\.style\.left = at\[i\] \+ 'px'; sp\.__x = at\[i\]; \}/.test(place));
const spans = fn('_sbvChordSpans');
check('the chord line keeps its text: chords are spans, the spaces stay text',
  /'<span class="sbv-ch" data-col="' \+ m\.index \+ '">' \+ escapeHtml\(m\[0\]\) \+ '<\/span>'/.test(spans) && /escapeHtml\(t\.slice\(at, m\.index\)\)/.test(spans));
if (spans) {
  // Run it over a stand-in chord line: its textContent must not change.
  const el = { textContent: '  A     E   F#', innerHTML: '', querySelector: () => null };
  Object.defineProperty(el, 'innerHTML', { set(v) { this._h = v; this.textContent = v.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'); }, get() { return this._h || ''; } });
  const run = new Function(ESC + spans + '\nreturn _sbvChordSpans;')();
  run(el);
  check('wrapping the chords leaves the line\'s text as it was', el.textContent === '  A     E   F#', JSON.stringify(el.textContent));
  check('each chord knows its column', /data-col="2">A<\/span>/.test(el._h) && /data-col="8">E<\/span>/.test(el._h) && /data-col="12">F#<\/span>/.test(el._h), el._h);
}
check('the serif rules outrank the grid (2 ids, 3 classes)', /#sbmRoot :is\(#sbmLyrics, \.sbm-lyrics\)\.sbv-serif:not\(\.sbm-lyrics--nochords\) \.wo-lyrics-chord-line \{/.test(css));
check('optical sizing is off, so a pair set smaller still fits its row', /font-optical-sizing: none;/.test(css));
check('a fixed-width font keeps the grid', /var serif = !_sbmFontNow\(\)\.mono;/.test(fn('_sbmRender')));

// ------------------------------------------------------------ 2. the page
console.log('\n2. The page as drawn');
const render = fn('_sbmRender');
check('the header is the new one, the old hero and toolbar gone', /_sbvHeadHtml\(orderTitle, _sbvNavHtml\(idx, list, !wide\) \+ _sbvSongHtml\(song, idx, mdHere\), wide\)/.test(render) &&
  !/sbm-hero__wa|class="sbm-toolbar"/.test(render));
check('the words\' card is white', /\.sbv-stack > \.sbv-words, #sbmRoot#sbmRoot \.sbv-stack > \.sbm-card--follow \{ position: relative; padding: 13px 16px 18px; background: #fff;/.test(css));
check('the tiles are pinned to the foot of the screen', /\.sbv-stack > \.sbv-tiles \{\s*position: sticky; bottom: calc\(8px \+ env\(safe-area-inset-bottom, 0px\)\);/.test(css));
check('the tiles step aside while drawing', /body\.sbm-drawing #sbmRoot \.sbv-tiles \{ visibility: hidden; \}/.test(css));
check('the order is controls, words, follow, tiles, resources, notes',
  /html \+= _sbvControlsHtml\(song, steps, view, cols\);[\s\S]*html \+= _sbmFollowHtml\(mdHere, wide\);\s*\r?\n\s*\/\/ -- the tiles[^\n]*\r?\n\s*html \+= _sbvTilesHtml\(song, res\) \+ _sbvResHtml\(song, res\) \+ _sbvNotesHtml\(song\) \+ '<\/div>';/.test(render));
check('the ids the app reads are kept', (render.match(/id="sbmWordsCard"/g) || []).length === 3 && /id="sbmLyrics"/.test(render));
const tiles = fn('_sbvTilesHtml');
const order = (tiles.match(/data-tile="([a-z]+)"/g) || []).map(s => s.slice(11, -1));
check('the mockup\'s seven tiles in its order, Auto Scroll before Draw', JSON.stringify(order) === JSON.stringify(['jam', 'play', 'yt', 'yt', 'files', 'scroll', 'draw', 'edit', 'ver']), JSON.stringify(order));
check('Playback is Practice Tracks, its count where the app writes it', /onclick="WO\.sbmPractice\(\)"/.test(tiles) && /id="sbmPracN"/.test(tiles));
check('Edit keeps its lock hook', /data-sbm-edit="' \+ escapeHtml\(base\) \+ '"/.test(tiles));
check('Save Versions carries the past versions\' badge', /\(_sbmOrderBook\(\) \? _sbEvBadge\(song\) : ''\)/.test(tiles));

// ------------------------------------------------------------ 3. the controls
console.log('\n3. Transpose, Key, View, the chords switch');
let pc = null, choices = null;
try { pc = new Function(fn('_sbvPc') + '\nreturn _sbvPc;')(); choices = new Function(fn('_sbvPc') + fn('_sbvKeyChoices') + '\nreturn _sbvKeyChoices;')(); } catch (e) {}
check('a key\'s pitch', pc && pc('C') === 0 && pc('Db') === 1 && pc('F#m') === 6 && pc('B') === 11 && pc('x') === -1);
if (choices) {
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const tx = (k, s) => NOTES[(NOTES.indexOf(k) + s + 120) % 12];
  const c = choices('G', tx);
  check('twelve keys, from C up', c.length === 12 && c.map(o => o.name).join(' ') === NOTES.join(' '), c.map(o => o.name).join(' '));
  check('each by the nearer way: up to a tritone up, else down', c.find(o => o.name === 'C').s === 5 && c.find(o => o.name === 'D').s === -5 && c.find(o => o.name === 'G').s === 0 && c.find(o => o.name === 'C#').s === 6,
    JSON.stringify(c.map(o => o.name + o.s)));
}
const ctl = fn('_sbvControlsHtml');
check('Transpose is one tap a semitone, either side of the number', /onclick="WO\.sbmTranspose\(-1\)"/.test(ctl) && /onclick="WO\.sbmTranspose\(1\)"/.test(ctl) && /onclick="WO\.sbmTranspose\(0\)"/.test(ctl));
const keyPick = fn('sbmKeyPick');
check('a Key chosen moves by the difference from where it is', /sbTranspose\(song\.id, want - cur\)/.test(keyPick) && /if \(want === 0\) sbResetTranspose\(song\.id\)/.test(keyPick));
let chordsOn = null;
try { chordsOn = new Function(fn('_sbvChordsOn') + '\nreturn _sbvChordsOn;')(); } catch (e) {}
check('the switch: Choir follows this device, the words follow the view', chordsOn && chordsOn('choir', false) === true && chordsOn('choir', true) === false && chordsOn('lyrics', false) === false && chordsOn('both', true) === true);
const viewPick = fn('sbmViewPick');
check('View keeps the chords as the switch has them', /var mode = on \? 'both' : 'lyrics';/.test(viewPick) && /if \(cols\) sbToggleLyricsColumns\(song\.id\);/.test(viewPick));
check('Choir with chords off hides the score\'s chords', /\.sbv-choir-noch \.vl-chords, #sbmRoot \.sbv-choir-noch \.vl-w__c/.test(css) && /var choirNoCh = _sbvChoirNoChords\(\) \? ' sbv-choir-noch' : '';/.test(render));
check('the select-lines tip is said once on the first transpose', /'lhc_sbm_xp_tip_v1'/.test(fn('sbmTranspose')));

// ------------------------------------------------------------ 4. Jam Record
console.log('\n4. Jam Record: one tap starts, one tap stops');
const jam = fn('sbmJam');
check('it is the Record sheet\'s own recorder, its sheet shut', /_sbStartRecording\(\);/.test(jam) && !/sbOpenRecordings/.test(jam));
check('a whole-song take, counted against the ten first', /sel\.value = 'general'/.test(jam) && /_sbOwnRecCount\(\) >= 10/.test(jam) && /Promise\.resolve\(sbLoadRecordings\(base\)\)/.test(jam));
check('the takes\' read can be waited on', /return q\.then\(function\(res\) \{ if \(!res\.error\) sbRenderRecordings\(songId, res\.data \|\| \[\]\); \}\);/.test(fn('sbLoadRecordings')));
check('a second tap stops it', /if \(_sbRecording\) \{ sbToggleRecording\(\); _sbvJamTick\(\); return; \}/.test(jam));
check('the AudioContext is made inside the tap', /new AC\(\); if \(ctx\.resume\) ctx\.resume\(\);/.test(jam));
let levels = null;
try { levels = new Function(fn('_sbvJamLevels') + '\nreturn _sbvJamLevels;')(); } catch (e) {}
check('the level bars read the room, low to high, 0 to 1', levels && JSON.stringify(levels([0, 0, 200, 200, 100, 100, 0, 0, 400, 400])) === JSON.stringify([0, 1, 0.5, 0, 1]), levels && JSON.stringify(levels([0, 0, 200, 200, 100, 100, 0, 0, 400, 400])));
check('a failure is said with the sheet shut', /if \(msg && type === 'error' && \(!sh \|\| sh\.style\.display === 'none'\) && typeof showToast === 'function'\) showToast\(msg, 'error'\);/.test(fn('sbShowRecStatus')));
check('the floating Stop pill stands aside: the tile is the Stop', /body\.sbv-jamming:not\(\.sbv-fs-on\) #sbRecFloat \{ display: none !important; \}/.test(css));
check('a saved take lights Playback', /_sbvPlaybackNew\(\);/.test(fn('_sbvInit')) && /\.sbv-tile--play\.is-new \{ animation: sbvNew/.test(css));

// ------------------------------------------------------------ 5. versions, drawing, More
console.log('\n5. Use looks first; Draw and More');
check('a past version\'s Use opens the small card first', /\(r\.kind === 'medley' \? 'sbEvUseMedley' : 'sbVerPeek'\)/.test(fn('_sbVerRender')));
const peek = fn('sbVerPeek');
check('the card shows the key, the version, the drawings and the first lines', /_sbVerKeyText\(/.test(peek) && /vName/.test(peek) && /nDraw \+ ' drawing'/.test(peek) && /if \(lines >= 8\) return;/.test(peek));
check('Use this version applies it, with its Undo', /WO\.sbvPeekClose\(\);WO\.sbArrCopy\(' \+ i \+ '\)">Use this version/.test(peek));
check('the draw bar opens the Drawings window', /onclick="WO\.sbmLayers\(\)" title="Drawings: whose show, and who sees yours"/.test(fn('_sbmDrawBar')));
check('the drawing hint points at the Draw tile', /root\.querySelector\('\[data-tile="draw"\]'\)/.test(fn('_sbmCoachDrawAt')));
check('the take coach says Playback', /Play it back in <b>Playback<\/b>/.test(fn('_sbmCoachTracks')));
const more = fn('sbmMore');
check('More starts with share, WhatsApp, refresh and the inbox; Undo and Redo went with the pages they undid', /q\('fa-solid fa-share-nodes', 'Share', 'WO\.sbmShare\(\)'/.test(more) && /'WhatsApp'/.test(more) && !/'Undo'|'Redo'|sbUndo\(|sbRedo\(/.test(more) && /'Refresh'/.test(more) && /'Inbox'/.test(more));
check('More has Full screen and Drawings', /'WO\.sbmCloseSheet\(\);WO\.sbmFullScreen\(\)'/.test(more) && /'WO\.sbmLayers\(\)'/.test(more));

// ------------------------------------------------------------ 6. the floater went
console.log('\n6. The floater and the first-open flash are gone');
check('no floater, no flash', !/function _sbmGuideCheck|function _sbmIntroShow|id = 'sbmGuide'|\.sbm-intro \{|\.sbm-guide \{/.test(SRC));
check('the tips replay still draws the hint', /_sbmCoachDraw\(true\); _sbmReplayRecall\(\);/.test(fn('sbmReplayTips')));
check('the drawing hint\'s clock still starts with the book', /setTimeout\(_sbmCoachClockStart, 0\);/.test(render));

// ------------------------------------------------------------ result
console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('Expected failures on the broken source, found none.'); process.exit(1); }
  process.exit(0);
}
process.exit(fail ? 1 : 0);
