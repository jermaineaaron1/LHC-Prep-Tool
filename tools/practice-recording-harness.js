'use strict';
// Regression harness: practice recordings that keep an instrument whole, a
// file that knows its own length, and Practice Tracks' rows (rename where it
// is, WhatsApp, Delete) with the link that opens one take.
//
// WHY THIS EXISTS
// A guitarist testing on a phone (2026-12-11): "The mic doesn't really pickup
// the guitar quite as well. It sounds very fragmented and choppy." Both
// recorders -- the Record sheet (_sbStartRecording) and the line and section
// takes (lhcVoiceRec._start) -- asked for `{ audio: true }`, which a browser
// takes for a CALL: echo cancelling, noise suppression and automatic gain on.
// Noise suppression gates a held chord away between strums; automatic gain
// pumps the gaps. Their own 4-second take, read on 2026-12-11, was Opus WebM,
// mono, about 129 kbps -- the bitrate was fine; the filters were not -- and
// it carried no length, so a player reported Infinity.
//
// So this checks, by running the shipped code against stub browsers:
//   1. what the microphone is asked for: the three filters off, 48 kHz, two
//      channels where offered; asked again more plainly only when a browser
//      refuses the settings, never when it refuses the microphone;
//   2. what the recorder is asked for: Opus in WebM at 160 kbps (AAC in MP4
//      first on Apple), a chunk a second;
//   3. that BOTH recorders go through it, end to end: getUserMedia's ask,
//      MediaRecorder's options, start's timeslice, the screen kept awake, and
//      what reaches the save;
//   4. the WebM length: read from the file's last block and written into its
//      header, over files built the way Chromium writes them (the header bytes
//      are a real Chromium 156 MediaRecorder file's), and left alone when it
//      cannot be done safely;
//   5. the take's link: built, read back by the page's own deep-link reader,
//      and opened in Practice Tracks ready to play;
//   6. rename in place, WhatsApp and Delete on each row, Escape belonging to
//      the field, and the player's ways back to rest (gotcha 23).
//
// What it cannot prove: how a phone's microphone SOUNDS. describe() shows,
// on the phone, whether the browser honoured the ask.
//
// USAGE
//   node tools/practice-recording-harness.js
//   node tools/practice-recording-harness.js path/to/file.html
//   node tools/practice-recording-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT, and
// is meant to be pointed at pre-fix source. A harness that passes on broken
// code proves nothing.
//
// Exit 0 = all checks passed, 1 = something failed.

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
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
// "The fix is present." Under --expect-broken the same call asserts it is absent.
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
// Run fn; any throw (a function missing from pre-fix source) is "no".
function tryRun(fn) { try { return fn(); } catch (e) { return false; } }
async function tryAsync(fn) { try { return await fn(); } catch (e) { return false; } }

// Slice from the line matching `startRe` by brace balance.
function sliceFrom(startRe) {
  const i = LINES.findIndex(l => startRe.test(l));
  if (i < 0) return null;
  let depth = 0, started = false, out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const fnSrc = (name, indent) => sliceFrom(new RegExp('^' + (indent == null ? '  ' : indent) + 'function ' + name + '\\s*\\('));
const settle = (ms) => new Promise(r => setTimeout(r, ms || 0));

// ---------------------------------------------------------------- the globals
const RECAUDIO = sliceFrom(/^window\.lhcRecAudio = \{/);
const RENAME = sliceFrom(/^window\.lhcRenameInPlace = function/);
const VOICEREC = sliceFrom(/^window\.lhcVoiceRec = \{/);

// A sandbox with the globals evaluated in it, and whatever stubs the test needs.
function globals(stubs) {
  const ctx = Object.assign({
    console: { info() {}, error() {}, log() {}, warn() {} },
    Promise, Uint8Array, DataView, ArrayBuffer, Math, Blob, setTimeout, clearTimeout, Date, JSON, String, Number, Object, Array, Error, isFinite,
    navigator: {}, document: {}, showToast() {}
  }, stubs || {});
  ctx.window = ctx.window || {};
  if (ctx.MediaRecorder && !ctx.window.MediaRecorder) ctx.window.MediaRecorder = ctx.MediaRecorder;
  if (ctx.navigator && !ctx.window.navigator) ctx.window.navigator = ctx.navigator;
  ctx.window.lhcWhatsAppUrl = ctx.window.lhcWhatsAppUrl || (t => 'https://api.whatsapp.com/send?text=' + encodeURIComponent(t));
  vm.createContext(ctx);
  if (RECAUDIO) vm.runInContext(RECAUDIO, ctx);
  if (RENAME) vm.runInContext(RENAME, ctx);
  return ctx;
}

// ------------------------------------------------- WebM, the way Chromium writes it
// The first 146 bytes of a real Chromium 156 MediaRecorder file (a test tone
// through lhcRecAudio.recorder, 2026-12-11): the EBML header, the Segment of
// unknown size, Info (TimecodeScale 1 ms, "Chrome" as muxer and writer, no
// Duration) and Tracks (Opus). Its clusters follow, each of unknown size.
const CHROME_HEADER = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH/////////FUmpZpkq17GDD0JATYCGQ2hyb21lV0GGQ2hyb21lFlSua7+uvdeBAXPFhwogWaLF3aaDgQKGhkFfT1BVU2Oik09wdXNIZWFkAQIAAIC7AAAAAADhjbWERzuAAJ+BAmJkgSA=', 'base64');
function vint(n) {
  for (let len = 1; len <= 8; len++) {
    if (n < Math.pow(2, 7 * len) - 1) {
      const out = []; let v = n;
      for (let i = len - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
      out[0] |= (0x80 >> (len - 1));
      return out;
    }
  }
  throw new Error('too big');
}
function idBytes(id) { const out = []; let v = id; while (v > 0) { out.unshift(v % 256); v = Math.floor(v / 256); } return out; }
function el(id, payload) { return idBytes(id).concat(vint(payload.length), payload); }
const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
function uintBytes(v) { const out = []; do { out.unshift(v % 256); v = Math.floor(v / 256); } while (v > 0); return out; }
const FRAME = Array.from({ length: 24 }, (_, i) => (i * 37) % 256);
function block(rel) { return [0x81, (rel >> 8) & 0xff, rel & 0xff, 0x80].concat(FRAME); }
// nClusters of a second each, a 20 ms block every 20 ms: the audio runs n seconds.
function clusters(n, opts) {
  opts = opts || {};
  let out = [];
  for (let c = 0; c < n; c++) {
    let body = el(0xE7, uintBytes(c * 1000));
    for (let t = 0; t < 1000; t += 20) {
      body = body.concat(opts.groups ? el(0xA0, el(0xA1, block(t))) : el(0xA3, block(t)));
    }
    out = out.concat(opts.knownClusters ? el(0x1F43B675, body) : idBytes(0x1F43B675).concat(UNKNOWN, body));
  }
  return out;
}
function chromeLike(n, opts) { return new Uint8Array(Array.from(CHROME_HEADER).concat(clusters(n, opts))); }
// A file built from parts: the real EBML header (its first 36 bytes), then a
// Segment holding `segBody`, its size unknown or written in 8 bytes.
function webm(segBody, knownSeg) {
  const ebml = Array.from(CHROME_HEADER.slice(0, 36));
  let size = UNKNOWN;
  if (knownSeg) {
    size = []; let v = segBody.length;
    for (let i = 7; i >= 0; i--) { size[i] = v % 256; v = Math.floor(v / 256); }
    size[0] |= 0x01;
  }
  return new Uint8Array(ebml.concat(idBytes(0x18538067), size, segBody));
}
// The page throws nothing at a refused play(); a pre-fix page leaves one unhandled.
process.on('unhandledRejection', () => {});
function info(children) { return el(0x1549A966, children); }
const TIMESCALE = el(0x2AD7B1, [0x0f, 0x42, 0x40]);
const MUXER = el(0x4D80, Array.from(Buffer.from('Chrome')));
function f64(v) { const b = Buffer.alloc(8); b.writeDoubleBE(v); return Array.from(b); }
// Read a file's Segment > Info > Duration and its size, as a player would.
function readInfo(A, u8) {
  const seg = A._segment(u8); if (!seg) return null;
  let p = seg.start;
  while (p < u8.length) {
    const e = A._el(u8, p); if (!e) return null;
    if (e.id === 0x1549A966) {
      let dur = null, scale = null;
      for (let q = e.start; q < e.end;) { const c = A._el(u8, q); if (c.id === 0x4489) dur = Buffer.from(u8.slice(c.start, c.end)).readDoubleBE(0); if (c.id === 0x2AD7B1) scale = A._uint(u8, c.start, c.size); q = c.end; }
      return { infoSize: e.size, duration: dur, scale: scale, after: e.end, segSize: seg.size };
    }
    if (e.end < 0) return null;
    p = e.end;
  }
  return null;
}

(async function main() {

// ============================================================ 1. the microphone
section('1. The microphone is asked for music, not a call');
{
  const ctx = globals();
  const A = ctx.window.lhcRecAudio;
  const full = tryRun(() => A.constraints({ sampleRate: true, channelCount: true, sampleSize: true }));
  fixPresent('echo cancelling, noise suppression and automatic gain are all asked OFF',
    full && full.echoCancellation === false && full.noiseSuppression === false && full.autoGainControl === false);
  fixPresent('48 kHz and two channels are asked for where the browser offers them',
    full && full.sampleRate && full.sampleRate.ideal === 48000 && full.channelCount && full.channelCount.ideal === 2);
  fixPresent('...as "ideal", never "exact": a phone with one microphone is not refused',
    full && !('exact' in full.sampleRate) && !('exact' in full.channelCount));
  fixPresent("Chrome's older names for the filters are off too",
    full && full.googNoiseSuppression === false && full.googAutoGainControl === false && full.googEchoCancellation === false && full.googHighpassFilter === false);
  const bare = tryRun(() => A.constraints({}));
  fixPresent('a browser that offers no settings is asked only for the filters off',
    bare && bare.noiseSuppression === false && !('sampleRate' in bare) && !('channelCount' in bare));
  fixPresent('voice isolation is turned off where a browser has it',
    tryRun(() => A.constraints({ voiceIsolation: true }).voiceIsolation === false));
}

section('2. The recorder: Opus at 160 kbps, AAC in MP4 first on Apple');
{
  const ctx = globals();
  const A = ctx.window.lhcRecAudio;
  const sup = list => t => list.indexOf(t) > -1;
  const chrome = tryRun(() => A.options(sup(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/mp4;codecs=mp4a.40.2']), false));
  fixPresent('Chrome and Android: Opus in WebM', chrome && chrome.mimeType === 'audio/webm;codecs=opus');
  fixPresent('...at 160 kbps (a browser left to itself chose about 100-128)', chrome && chrome.audioBitsPerSecond === 160000);
  const safari = tryRun(() => A.options(sup(['audio/mp4', 'audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus']), true));
  fixPresent('an Apple browser: AAC in MP4 first, which every device plays', safari && safari.mimeType === 'audio/mp4;codecs=mp4a.40.2');
  const firefox = tryRun(() => A.options(sup(['audio/webm;codecs=opus', 'audio/ogg;codecs=opus']), false));
  fixPresent('Firefox: Opus in WebM', firefox && firefox.mimeType === 'audio/webm;codecs=opus');
  const none = tryRun(() => A.options(() => false, false));
  fixPresent('a browser that names no type still gets the bitrate, and its own type', none && !none.mimeType && none.audioBitsPerSecond === 160000);
  const throwing = tryRun(() => A.options(() => { throw new Error('old browser'); }, false));
  fixPresent('isTypeSupported throwing is a "no", not a failed take', throwing && !throwing.mimeType);
  fixPresent('a chunk a second: never slivers', tryRun(() => A.TIMESLICE === 1000));
}

section('3. Asking: plainer only when the SETTINGS are refused');
{
  const mk = (behaviour, settings) => {
    const asks = [], applied = [];
    const track = { getSettings: () => settings || { echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: 48000, channelCount: 1 },
      applyConstraints: c => { applied.push(c); return Promise.resolve(); }, stop() {} };
    const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
    const ctx = globals({ navigator: { mediaDevices: {
      getSupportedConstraints: () => ({ sampleRate: true, channelCount: true }),
      getUserMedia: c => { asks.push(c); const r = behaviour(asks.length); return r ? Promise.reject(r) : Promise.resolve(stream); }
    } } });
    return { ctx, asks, applied, stream };
  };
  const err = name => { const e = new Error(name); e.name = name; return e; };
  {
    const t = mk(() => null);
    const got = await tryAsync(() => t.ctx.window.lhcRecAudio.open());
    fixPresent('one ask, with the filters off', got === t.stream && t.asks.length === 1 && t.asks[0].audio && t.asks[0].audio.noiseSuppression === false);
  }
  {
    const t = mk(n => n === 1 ? err('OverconstrainedError') : n === 2 ? err('TypeError') : null);
    const got = await tryAsync(() => t.ctx.window.lhcRecAudio.open());
    fixPresent('settings refused: asked again with the filters still off, then plainly',
      got === t.stream && t.asks.length === 3 && t.asks[1].audio && t.asks[1].audio.noiseSuppression === false && !('sampleRate' in t.asks[1].audio) && t.asks[2].audio === true);
  }
  {
    const t = mk(() => err('NotAllowedError'));
    let rejected = null;
    await tryAsync(() => t.ctx.window.lhcRecAudio.open().catch(e => { rejected = e.name; }));
    fixPresent('the microphone refused: no second ask, and the refusal passed on', t.asks.length === 1 && rejected === 'NotAllowedError');
  }
  {
    const t = mk(() => null, { noiseSuppression: true, echoCancellation: false, autoGainControl: false });
    await tryAsync(() => t.ctx.window.lhcRecAudio.open());
    fixPresent('a track that kept its noise filter on is asked once more', t.applied.length === 1 && t.applied[0].noiseSuppression === false);
  }
}

section('4. What the microphone gave, said in words');
{
  const A = globals().window.lhcRecAudio;
  const clean = tryRun(() => A.describe({ sampleRate: 48000, channelCount: 2, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, 'audio/webm;codecs=opus', 160000));
  fixPresent('"48 kHz · stereo · Opus 160 kbps", in music mode', clean && clean.music === true && clean.text === '48 kHz · stereo · Opus 160 kbps' && clean.short === 'Music mode · 48 kHz');
  const kept = tryRun(() => A.describe({ noiseSuppression: true, sampleRate: 48000, channelCount: 1 }, 'audio/mp4', 160000));
  fixPresent('a filter kept on is named, on the phone itself', kept && kept.music === false && /noise filter/.test(kept.warn) && kept.short === 'Noise filter still on' && /AAC 160 kbps/.test(kept.text));
}

section('5. The screen is kept awake while a take runs');
{
  const log = [];
  let resolveLock;
  const lock = { release() { log.push('release'); } };
  const ctx = globals({ navigator: { wakeLock: { request: t => { log.push('request ' + t); return new Promise(r => { resolveLock = () => r(lock); }); } } } });
  const A = ctx.window.lhcRecAudio;
  const ok = await tryAsync(async () => {
    A.keepAwake(true); resolveLock(); await settle(5);
    A.keepAwake(false);
    // a take that ends while the lock is still being asked for
    A.keepAwake(true); A.keepAwake(false); resolveLock(); await settle(5);
    return true;
  });
  fixPresent('asked for the screen, released when the take ends, and released on arrival when it ended first',
    ok && JSON.stringify(log) === JSON.stringify(['request screen', 'release', 'request screen', 'release']));
}

// ================================================================= 6. WebM
section('6. A WebM given its length (Segment > Info > Duration)');
{
  const A = globals().window.lhcRecAudio;
  const file = chromeLike(6);
  fixPresent('the real Chromium header parses: Segment of unknown size, Info without a Duration',
    tryRun(() => { const i = readInfo(A, file); return i && i.segSize === -1 && i.duration === null && i.scale === 1000000; }));
  fixPresent('the audio runs 6 s: the last block at 5.98 s, and one block after it', tryRun(() => A.webmEndMs(file) === 6000));
  const fixed = tryRun(() => A.fixWebmDuration(file, 6000));
  const fi = fixed ? tryRun(() => readInfo(A, fixed)) : null;
  fixPresent('Duration written: 6000 ms at the file\'s own timescale', fi && fi.duration === 6000 && fi.scale === 1000000);
  fixPresent('...Info grew by its 11 bytes, and nothing else moved',
    fixed && fi && fi.infoSize === 25 + 11 && fixed.length === file.length + 11 &&
    Buffer.compare(Buffer.from(fixed.slice(fi.after)), Buffer.from(file.slice(fi.after - 11))) === 0 &&
    Buffer.compare(Buffer.from(fixed.slice(0, 52)), Buffer.from(file.slice(0, 52))) === 0 &&
    Buffer.compare(Buffer.from(fixed.slice(53, 78)), Buffer.from(file.slice(53, 78))) === 0);
  fixPresent('the fixed file still reads to the same end', fixed && tryRun(() => A.webmEndMs(fixed) === 6000));
  fixPresent('a file that already has a length is left alone', fixed && tryRun(() => A.fixWebmDuration(fixed, 9000) === null));
  // A Duration of nought, as some writers leave it: written in place.
  {
    const body = info(TIMESCALE.concat(MUXER, el(0x4489, f64(0)))).concat(clusters(2));
    const f0 = webm(body, false), out = tryRun(() => A.fixWebmDuration(f0, A.webmEndMs(f0)));
    fixPresent('a Duration of 0 is written over in place, the file the same length', out && out.length === f0.length && readInfo(A, out).duration === 2000);
  }
  // A SeekHead points at positions an insert would move: left alone.
  {
    const body = el(0x114D9B74, [0x4D, 0xBB, 0x80]).concat(info(TIMESCALE.concat(MUXER)), clusters(1));
    fixPresent('a file with a SeekHead is left alone (its positions would move)', tryRun(() => A.fixWebmDuration(webm(body, false), 1000) === null));
  }
  // A Segment of known size: its size grows with the insert.
  {
    const body = info(TIMESCALE.concat(MUXER)).concat(clusters(3, { knownClusters: true }));
    const f = webm(body, true), out = tryRun(() => A.fixWebmDuration(f, A.webmEndMs(f)));
    const oi = out ? readInfo(A, out) : null;
    fixPresent('a Segment of known size: its size grows by the same 11 bytes', oi && oi.segSize === body.length + 11 && oi.duration === 3000);
  }
  fixPresent('blocks inside BlockGroups and clusters of known size are read too',
    tryRun(() => A.webmEndMs(webm(info(TIMESCALE).concat(clusters(2, { groups: true, knownClusters: true })), false)) === 2000));
  fixPresent('a file cut short mid-cluster reads to its last whole block, without throwing',
    tryRun(() => { const cut = file.slice(0, file.length - 15); const ms = A.webmEndMs(cut); return ms > 5900 && ms <= 6000; }));
  fixPresent('not a WebM (an MP4): nothing read, nothing written',
    tryRun(() => { const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]); return A.webmEndMs(mp4) === 0 && A.fixWebmDuration(mp4, 1000) === null; }));
  fixPresent('a size that needs another byte is given one (126 fits one byte, 137 two)',
    tryRun(() => A._sizeBytes(126, 1).length === 1 && A._sizeBytes(137, 1).length === 2 && A._size(A._sizeBytes(137, 1), 0).size === 137));
}

section('7. finish(): the chunks as one file, with its length');
{
  const A = globals().window.lhcRecAudio;
  const file = chromeLike(6);
  const chunks = [new Blob([file.slice(0, 5000)]), new Blob([file.slice(5000, 20000)]), new Blob([file.slice(20000)])];
  const out = await tryAsync(() => A.finish(chunks, 'audio/webm;codecs=opus', 6.4));
  const bytes = out ? new Uint8Array(await out.blob.arrayBuffer()) : null;
  fixPresent('a WebM: one file with its Duration, and the FILE\'s seconds (6), not the clock\'s (6.4)',
    out && out.secs === 6 && out.blob.type === 'audio/webm;codecs=opus' && readInfo(A, bytes).duration === 6000);
  const mp4 = await tryAsync(() => A.finish([new Blob([new Uint8Array([1, 2, 3])])], 'audio/mp4', 5.5));
  fixPresent('an MP4 (Safari): kept as it is, with the clock\'s seconds', mp4 && mp4.secs === 5.5 && mp4.blob.size === 3 && mp4.blob.type === 'audio/mp4');
}

// ====================================================== 8. both recorders, end to end
// A browser with a microphone, MediaRecorder and a wake lock, all stubs.
function browser() {
  const log = { asks: [], recorders: [], starts: [], wake: [] };
  const track = { getSettings: () => ({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: 48000, channelCount: 1 }), applyConstraints: () => Promise.resolve(), stop() { log.stopped = true; } };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  function MediaRecorder(s, o) { this.stream = s; this.options = o; this.mimeType = (o && o.mimeType) || 'audio/webm'; this.audioBitsPerSecond = (o && o.audioBitsPerSecond) || 128000; this.state = 'inactive'; log.recorders.push(this); }
  MediaRecorder.prototype.start = function(ts) { this.state = 'recording'; log.starts.push(ts); };
  MediaRecorder.prototype.stop = function() { this.state = 'inactive'; };
  MediaRecorder.isTypeSupported = t => /^audio\/webm/.test(t);
  const navigator = {
    vendor: 'Google Inc.',
    mediaDevices: { getSupportedConstraints: () => ({ sampleRate: true, channelCount: true }), getUserMedia: c => { log.asks.push(c); return Promise.resolve(stream); } },
    wakeLock: { request: t => { log.wake.push('request ' + t); return Promise.resolve({ release() { log.wake.push('release'); } }); } }
  };
  return { log, stream, MediaRecorder, navigator };
}
async function feed(rec) {
  const file = chromeLike(4);
  rec.ondataavailable({ data: new Blob([file.slice(0, 3000)]) });
  rec.ondataavailable({ data: new Blob([]) });   // an empty chunk is skipped
  rec.ondataavailable({ data: new Blob([file.slice(3000)]) });
  rec.onstop();
  await settle(30);
}

section('8. The line and section recorder (lhcVoiceRec._start), end to end');
{
  const b = browser();
  const ctx = globals({ navigator: b.navigator, MediaRecorder: b.MediaRecorder });
  let saved = null;
  const ran = await tryAsync(async () => {
    vm.runInContext(VOICEREC, ctx);
    const R = ctx.window.lhcVoiceRec;
    R._save = function() { saved = Array.prototype.slice.call(arguments); };
    R._setRecBtn = function() {};
    const root = { __vlRecSong: 'song_1', querySelector: () => null };
    R._start(root, 'L7', null, null, null);
    await settle(10);
    await feed(b.log.recorders[0]);
    return true;
  });
  const ask = b.log.asks[0] && b.log.asks[0].audio;
  fixPresent('the microphone asked with its filters off (it was { audio: true })', ran && ask && ask.noiseSuppression === false && ask.echoCancellation === false && ask.autoGainControl === false);
  fixPresent('the recorder asked for Opus at 160 kbps', ran && b.log.recorders[0] && b.log.recorders[0].options && b.log.recorders[0].options.audioBitsPerSecond === 160000 && b.log.recorders[0].options.mimeType === 'audio/webm;codecs=opus');
  fixPresent('a chunk a second', b.log.starts[0] === 1000);
  fixPresent('the screen kept awake for the take, and let go after it', JSON.stringify(b.log.wake) === JSON.stringify(['request screen', 'release']));
  const savedBytes = saved ? new Uint8Array(await saved[4].arrayBuffer()) : null;
  fixPresent('the save gets one file with its length written, and the file\'s 4 s',
    saved && saved[1] === 'song_1' && saved[2] === 'L7' && saved[5] === 4 && readInfo(globals().window.lhcRecAudio, savedBytes).duration === 4000);
  check('the microphone is let go after the take', !!b.log.stopped, true);
}

section('9. The Record sheet (_sbStartRecording), end to end');
{
  const b = browser();
  const ctx = globals({ navigator: b.navigator, MediaRecorder: b.MediaRecorder });
  const body = fnSrc('_sbStartRecording');
  let saved = null, collapsedWith;
  const ran = await tryAsync(async () => {
    const env = new Function('window', 'navigator', 'MediaRecorder', 'document', 'setInterval', 'clearInterval', 'Blob',
      'var _sbRecCurrentSongId = "song_2", songOrderSections = [], _sbMediaRecorder = null, _sbRecChunks = [], _sbRecStream = null, _sbRecording = false, _sbRecElapsed = 0, _sbRecTimerInt = null;\n' +
      'function _sbOwnRecCount() { return 0; } function sbShowRecStatus() {} function _sbBaseSongId(x) { return x.songId; }\n' +
      'function _sbStopRecording() {} function _sbSaveRecording(blob, secs) { window.__saved = [blob, secs]; } function _sbRecCollapse(q) { window.__collapsed = q; }\n' +
      body + '\nreturn _sbStartRecording;');
    const doc = { querySelector: () => null, getElementById: () => null };
    const start = env(ctx.window, b.navigator, b.MediaRecorder, doc, () => 1, () => {}, Blob);
    start();
    await settle(10);
    await feed(b.log.recorders[0]);
    saved = ctx.window.__saved; collapsedWith = ctx.window.__collapsed;
    return true;
  });
  const ask = b.log.asks[0] && b.log.asks[0].audio;
  fixPresent('the microphone asked with its filters off (it was { audio: true })', ran && ask && ask.noiseSuppression === false && ask.autoGainControl === false);
  fixPresent('the recorder asked for Opus at 160 kbps', ran && b.log.recorders[0] && b.log.recorders[0].options && b.log.recorders[0].options.audioBitsPerSecond === 160000);
  fixPresent('a chunk a second (it was a quarter)', b.log.starts[0] === 1000);
  fixPresent('the screen kept awake, and let go', JSON.stringify(b.log.wake) === JSON.stringify(['request screen', 'release']));
  const savedBytes = saved ? new Uint8Array(await saved[0].arrayBuffer()) : null;
  fixPresent('the save gets the file with its length, and the file\'s seconds', saved && saved[1] === 4 && readInfo(globals().window.lhcRecAudio, savedBytes).duration === 4000);
  fixPresent('the recording bar is told what the microphone gave ("Music mode · 48 kHz")', collapsedWith && collapsedWith.short === 'Music mode · 48 kHz');
}

// ================================================================= 10. the take's link
section('10. A take\'s WhatsApp link, read back by the page\'s own deep-link reader');
const shareFns = ['_sbLinkWith', '_sbShareUrl', '_sbTakeShareUrl', '_sbTakeShareMessage'].map(n => fnSrc(n));
function shareEnv(order, standalone) {
  if (shareFns.some(s => !s)) return null;
  return new Function('window', 'currentOrderData', '_sbStandaloneId', shareFns.join('\n') + '\nreturn { url: _sbTakeShareUrl, msg: _sbTakeShareMessage };')({ __WEBAPP_URL: 'https://lhc.example/' }, order, standalone);
}
// The page's own reader: the IIFE that sets window.__DEEPLINK_*.
function readLink(url) {
  const i = LINES.findIndex(l => /window\.__DEEPLINK_SONGBOOK\s*=\s*p\.get\('sb'\)/.test(l));
  if (i < 0) return {};
  let a = i; while (a > 0 && !/^\s*\(function\(\) \{\s*$/.test(LINES[a])) a--;
  let z = i; while (z < LINES.length && !/^\s*\}\)\(\);\s*$/.test(LINES[z])) z++;
  const win = { location: { search: url.slice(url.indexOf('?')), origin: 'https://lhc.example', pathname: '/' } };
  try { new Function('window', 'URLSearchParams', LINES.slice(a, z + 1).join('\n'))(win, URLSearchParams); } catch (e) { return {}; }
  return win;
}
{
  const env = shareEnv({ id: 'order 1' }, null);
  const url = env ? env.url({ id: 'e1' }, { id: 'rec-9' }) : '';
  fixPresent('the link: the service\'s songbook, the song, and the take', url === 'https://lhc.example/?sb=order-order%201&sbSong=e1&sbTake=rec-9');
  const back = url ? readLink(url) : {};
  fixPresent('...which the page reads back: the book, the song and the take', back.__DEEPLINK_SONGBOOK === 'order-order 1' && back.__DEEPLINK_SBSONG === 'e1' && back.__DEEPLINK_SBTAKE === 'rec-9');
  const sb = shareEnv({ id: 'standalone_sb_7' }, 'sb_7');
  fixPresent('a songbook of its own links as one (?sb=sb-...)', sb && sb.url({ id: 'sbsong_s_0' }, { id: 'r1' }) === 'https://lhc.example/?sb=sb-sb_7&sbSong=sbsong_s_0&sbTake=r1');
  const msg = env ? env.msg({ song: 'Joy to the World', take: 'Take 2', part: 'General', dur: '0:04', when: '23:09, 11 Dec 2026', book: 'Christmas Songbook', link: url }) : '';
  fixPresent('the message names the song, the take and how long, and carries the link',
    /^\*Joy to the World\* — practice track\nTake 2 · General · 0:04\nRecorded 23:09, 11 Dec 2026\nSongbook: Christmas Songbook\n\nPlay it in the Songbook: https:\/\/lhc\.example\/\?sb=order-order%201&sbSong=e1&sbTake=rec-9/.test(msg));
  fixPresent('...in BMP characters only (gotcha 68)', msg && Array.from(msg).every(c => c.codePointAt(0) <= 0xFFFF));
}
{
  // The ?sb= handler hands the take to the songbook once it opens.
  const handler = sliceFrom(/^\s*var _deepSb = \(window\.__DEEPLINK_SONGBOOK \|\| ''\)\.trim\(\);/);
  const win = { __DEEPLINK_SONGBOOK: 'order-o1', __DEEPLINK_SBSONG: 'e1', __DEEPLINK_SBTAKE: 'rec-9' };
  const store = {};
  const ran = tryRun(() => {
    new Function('window', 'localStorage', 'setInterval', 'clearInterval', handler + '\n')(win, { setItem: (k, v) => { store[k] = v; } }, () => 0, () => {});
    return true;
  });
  fixPresent('the ?sb= handler keeps the take for the book to open', ran && win.__sbmTakePending === 'rec-9' && store.lhc_sbm_song_o1 === 'e1');
  fixPresent('the reading view opens it once a song is drawn', /if \(window\.__sbmTakePending && song\) \{[\s\S]{0,200}window\.__sbmTakePending = '';[\s\S]{0,80}_sbmOpenTake\(_pendTake\)/.test(fnSrc('_sbmRender') || ''));
}

section('11. A take opened from its link: Practice Tracks, its part, ready to play');
const TAKES = ['_sbmTakeHit', '_sbTakeShareText', 'sbmRecShare', '_sbmOpenTake', 'sbmRecRenameStart', '_sbmRecRenameSave', '_sbmRecRowHtml'].map(n => [n, fnSrc(n)]);
// What the takes call since practice videos and short links (gotcha 167),
// run as they are; missing from source before them.
const TAKES_SINCE = ['_sbmIsVideo', '_sbmTakesByCode', '_sbmPickCode', '_sbmBookBases', '_sbTakeShortUrl', '_sbTrackOrigin', '_sbTrackBookKey'].map(n => fnSrc(n)).filter(Boolean);
function takesEnv(stubs) {
  if (TAKES.some(t => !t[1])) return null;
  const names = Object.keys(stubs);
  const body = 'var _sbmRenaming = false, _sbmPracLater = false, _sbmTakeLit = "", _sbmTakeLitScroll = false;\n' +
    TAKES.map(t => t[1]).concat(TAKES_SINCE).join('\n') +
    '\nreturn { open: _sbmOpenTake, share: sbmRecShare, renameStart: sbmRecRenameStart, renameSave: _sbmRecRenameSave, row: _sbmRecRowHtml,' +
    ' state: function() { return { lit: _sbmTakeLit, scroll: _sbmTakeLitScroll, renaming: _sbmRenaming, later: _sbmPracLater }; } };';
  return new Function(names.join(','), body).apply(null, names.map(n => stubs[n]));
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const escJs = s => esc(String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
function supWith(rows, log) {
  return {
    from: t => ({
      select: () => ({ eq: (k, v) => Promise.resolve({ data: rows.filter(r => String(r[k]) === String(v)) }),
        // A take read by its id among the codes of a short link (_sbmTakesByCode).
        or: f => Promise.resolve({ data: rows.filter(r => f.indexOf('id.eq.' + String(r.id).toLowerCase()) > -1) }) }),
      update: patch => ({ eq: (k, v) => ({ select: () => { log && log.push(['update', patch, v]); return Promise.resolve(log && log.fail ? { error: { message: 'refused' } } : { data: [Object.assign({ id: v }, patch)] }); } }) })
    })
  };
}
{
  const R9 = 'a9a9a9a9-0000-4000-8000-000000000009';
  const rec = { id: R9, song_id: 'song_9', name: 'General recording take 2', storage_path: 'practice-recordings/song_9/general__1.webm', line_id: null, duration_sec: 4 };
  const songA = { id: 'eA', songId: 'song_1', title: 'Other' }, songB = { id: 'eB', songId: 'song_9', title: 'Joy to the World' };
  const log = []; let cur = songA, part = '';
  const plS = { open: {} };
  const playerEl = { classList: { add: c => log.push('cue ' + c), remove() {} } };
  const recsStore = {};
  const env = takesEnv({
    window: { _supabase: supWith([rec]) }, showToast: (m, k) => log.push('toast ' + k + ' ' + m), console: { error() {} },
    _sbmSong: () => cur, _sbmSongs: () => [songA, songB], _sbBaseSongId: x => x.songId,
    sbmSelectSong: id => { log.push('select ' + id); cur = id === 'eB' ? songB : songA; },
    _sbmRecs: recsStore, sbmPractice: () => log.push('practice'), _sbSongHasChoir: () => false, _sbVoiceRowsFor: () => [],
    _sbmPracBucket: r => (log.push('bucket ' + r.id), 'general'),
    _sbmLoad: (r, s, eager) => log.push('load ' + r.id + ' ' + s.id + ' ' + eager),
    _sbmPaintPractice: () => log.push('paint'), document: { getElementById: id => id === 'sbmPlayer' ? playerEl : null },
    _sbmTakeTitle: r => 'Take 2', _sbmRecById: () => null, _sbmTakePartLabel: () => 'General', _sbFmtDur: () => '0:04', _sbmTakeWhen: () => '',
    _sbShareUrl: () => '', _sbLinkWith: (u, k, v) => u + '&' + k + '=' + v, currentOrderData: null, _sbTakeShareMessage: () => '', _sbTakeShareUrl: () => '',
    _sbmRecRefresh: () => {}, _sbmCloseSheet: () => {}, _sbmPlayer: null, _sbmPaintPlayer: () => {}, escapeHtml: esc, escapeJsArg: escJs,
    _sbmTakeSub: () => '', _sbRecFromNow: () => null, _sbmPracPart: '', _sbmPlState: () => plS, _sbmPlOn: () => true
  });
  const ok = env ? await tryAsync(() => env.open(R9)) : false;
  const st = env ? env.state() : {};
  fixPresent('the take is read by its id and its song brought in front', ok === true && log.indexOf('select eB') > -1);
  fixPresent('Practice Tracks opens, the take in the player read whole ("auto")', log.indexOf('practice') > -1 && log.indexOf('load ' + R9 + ' eB true') > log.indexOf('practice'));
  fixPresent('its row lit and brought into sight, the play button cued', st.lit === R9 && st.scroll === true && log.indexOf('cue sbm-player--cue') > -1 && (recsStore.song_9 || [])[0] === rec);
  // 2026-12-16: Practice Tracks lists every song of the songbook; the take's is opened.
  fixPresent('...and its song opened among the songbook\'s', plS.open.song_9 === true);
  const log2 = []; let none;
  const env2 = env && takesEnv({
    window: { _supabase: supWith([]) }, showToast: (m) => log2.push(m), console: { error() {} }, _sbmSong: () => songA, _sbmSongs: () => [songA], _sbBaseSongId: x => x.songId,
    sbmSelectSong() {}, _sbmRecs: {}, sbmPractice: () => log2.push('practice'), _sbSongHasChoir() {}, _sbVoiceRowsFor() {}, _sbmPracBucket() {}, _sbmLoad() {}, _sbmPaintPractice() {},
    document: { getElementById: () => null }, _sbmTakeTitle() {}, _sbmRecById() {}, _sbmTakePartLabel() {}, _sbFmtDur() {}, _sbmTakeWhen() {}, _sbShareUrl() {}, _sbLinkWith() {},
    currentOrderData: null, _sbTakeShareMessage() {}, _sbTakeShareUrl() {}, _sbmRecRefresh() {}, _sbmCloseSheet() {}, _sbmPlayer: null, _sbmPaintPlayer() {}, escapeHtml: esc, escapeJsArg: escJs,
    _sbmTakeSub() {}, _sbRecFromNow() {}, _sbmPracPart: '', _sbmPlState: () => ({ open: {} }), _sbmPlOn: () => true
  });
  if (env2) none = await tryAsync(() => env2.open('gone'));
  fixPresent('a take since deleted says so, and opens nothing', none === false && /no longer here/.test(log2[0] || '') && log2.indexOf('practice') === -1);
}

// ============================================================ 12. the row
section('12. Each row: its tick, the name (a tap renames), play, stop, Delete, ⋮ (WhatsApp and the cutter in it)');
{
  const env = takesEnv({
    window: {}, showToast() {}, console: {}, _sbmSong() {}, _sbmSongs: () => [], _sbBaseSongId: x => x.songId, sbmSelectSong() {}, _sbmRecs: {}, sbmPractice() {},
    _sbSongHasChoir() {}, _sbVoiceRowsFor() {}, _sbmPracBucket() {}, _sbmLoad() {}, _sbmPaintPractice() {}, document: {}, _sbmTakeTitle: r => r.name, _sbmRecById() {},
    _sbmTakePartLabel() {}, _sbFmtDur: () => '0:04', _sbmTakeWhen() {}, _sbShareUrl() {}, _sbLinkWith() {}, currentOrderData: null, _sbTakeShareMessage() {}, _sbTakeShareUrl() {},
    _sbmRecRefresh() {}, _sbmCloseSheet() {}, _sbmPlayer: null, _sbmPaintPlayer() {}, escapeHtml: esc, escapeJsArg: escJs, _sbmTakeSub: () => 'General', _sbRecFromNow() {}, _sbmPracPart: '', _sbmPlState: () => ({ open: {} }), _sbmPlOn: id => id !== 'off1'
  });
  const html = env ? env.row({ id: "a'1", name: 'Strum <one>', line_id: null, section: null, duration_sec: 4 }, {}, [], { kind: 'here', text: 'Made in this songbook' }) : '';
  const nameBtn = (html.match(/<button type="button" class="sbm-rec__name"[^>]*>/) || [''])[0];
  // The id a'1 rides in the handler as 'a\&#39;1' (escapeJsArg, gotcha 47).
  fixPresent('the name is a button of its own that renames, never plays', /onclick="WO\.sbmRecRenameStart\('a\\&#39;1', this\)"/.test(nameBtn) && !/sbmPlay/.test(nameBtn));
  // 2026-12-16, the operator's drawing: each take ticked, played, stopped and deleted.
  fixPresent('its tick: in the playlist, a checkbox', /class="sbm-pl__tick is-on" role="checkbox" aria-checked="true" onclick="WO\.sbmPlTick\('a\\&#39;1'\)"/.test(html));
  fixPresent('Play, Stop (off until it plays) and Delete on the row', /class="sbm-rec__act sbm-rec__play" onclick="WO\.sbmPlay\('a\\&#39;1'\)"/.test(html)
    && /class="sbm-rec__act sbm-rec__stop" onclick="WO\.sbmStop\('a\\&#39;1'\)"[^>]* disabled>/.test(html) && /class="sbm-rec__act sbm-rec__del" onclick="WO\.sbmRecDelete\('a\\&#39;1'\)"/.test(html));
  fixPresent('the ⋮ menu carries WhatsApp and the cutter (a run-through only)', /class="sbm-rec__more" onclick="WO\.sbmRecMenu\(/.test(html) && !/sbm-rec__wa|WO\.sbmCut\(/.test(html)
    && /WO\.sbmRecShare\(/.test(fnSrc('sbmRecMenu')) && /r\.line_id == null && !_sbmIsVideo\(r\) \?[^]*WO\.sbmCut\(/.test(fnSrc('sbmRecMenu')));
  const off = env ? env.row({ id: 'off1', name: 'x', line_id: null, section: null }, {}, [], null) : '';
  fixPresent('a take unticked says so', /class="sbm-rec sbm-pl__take is-off/.test(off) && /class="sbm-pl__tick" role="checkbox" aria-checked="false"/.test(off));
  fixPresent('a typed name is escaped', /<span>Strum &lt;one&gt;<\/span>/.test(html));
  const lineTake = env ? env.row({ id: 'l1', name: 'x', line_id: 7, section: null }, {}, [], null) : '';
  fixPresent('a line\'s take: play, stop and delete too', lineTake && /sbm-rec__play/.test(lineTake) && /sbm-rec__stop/.test(lineTake) && /sbm-rec__del/.test(lineTake));
  fixPresent('a phone keeps the buttons beside the name, its length under it; a line of their own only under 360px',
    /@media \(max-width: 560px\) \{\s*\.sbm-rec\.sbm-pl__take \{ grid-template-columns: 26px minmax\(0, 1fr\) auto; grid-template-areas: "tick txt acts";/.test(SRC)
    && /@media \(max-width: 359px\) \{\s*\.sbm-rec\.sbm-pl__take \{ grid-template-columns: 26px minmax\(0, 1fr\); grid-template-areas: "tick txt" "\. acts";/.test(SRC));
}

// ============================================================ 13. rename in place
section('13. Rename where it is: a tap opens it, Enter or a tap elsewhere keeps it, Escape puts it back');
function fakeDom() {
  const made = [];
  const document = {
    createElement: tag => {
      const h = {};
      const node = { tag, style: {}, attrs: {}, value: '', className: '', parentNode: null,
        setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { (h[t] = h[t] || []).push(f); },
        fire(t, e) { e = Object.assign({ preventDefault() {}, stopPropagation() {} }, e || {}); (h[t] || []).forEach(f => f(e)); },
        focus() { document.activeElement = this; }, select() { this.selected = [0, this.value.length]; } };
      made.push(node);
      return node;
    }
  };
  const parent = { kids: [], insertBefore(n, ref) { n.parentNode = parent; this.kids.push(n); }, removeChild(n) { this.kids = this.kids.filter(k => k !== n); n.parentNode = null; } };
  const el = { style: {}, parentNode: parent, nextSibling: null, textContent: 'Take 2' };
  return { document, el, parent, made };
}
function renameRun(steps) {
  const d = fakeDom();
  const ctx = globals({ document: d.document });
  const log = [];
  const inp = tryRun(() => ctx.window.lhcRenameInPlace(d.el, { value: 'Take 2', commit: n => log.push('commit ' + n), after: c => log.push('after ' + c) }));
  if (!inp) return { log, ok: false };
  steps(inp, d);
  return { log, ok: true, inp, d };
}
{
  const o = renameRun(() => {});
  fixPresent('a tap opens a field holding the name, selected and focused, the name hidden under it',
    o.ok && o.inp.value === 'Take 2' && o.inp.selected && o.inp.selected[1] === 6 && o.d.document.activeElement === o.inp && o.d.el.style.display === 'none' && o.d.parent.kids[0] === o.inp);
  const a = renameRun(inp => { inp.value = '  Strum   take  '; inp.fire('keydown', { key: 'Enter' }); inp.fire('blur'); });
  fixPresent('Enter keeps it, tidied, once (the blur after it is not a second save)', a.ok && JSON.stringify(a.log) === JSON.stringify(['commit Strum take', 'after true']));
  fixPresent('...and the name is shown again, the field gone', a.ok && a.d.el.style.display === '' && a.d.parent.kids.length === 0);
  const b = renameRun(inp => { inp.value = 'Guitar'; inp.fire('blur'); });
  fixPresent('one tap elsewhere keeps it', b.ok && JSON.stringify(b.log) === JSON.stringify(['commit Guitar', 'after true']));
  const c = renameRun(inp => { inp.value = 'Guitar'; inp.fire('keydown', { key: 'Escape' }); inp.fire('blur'); });
  fixPresent('Escape puts the name back and saves nothing', c.ok && JSON.stringify(c.log) === JSON.stringify(['after false']));
  const e = renameRun(inp => { inp.value = '   '; inp.fire('blur'); });
  fixPresent('an empty name keeps the old one', e.ok && JSON.stringify(e.log) === JSON.stringify(['after false']));
  const f = renameRun(inp => { inp.fire('blur'); });
  fixPresent('the same name is no change', f.ok && JSON.stringify(f.log) === JSON.stringify(['after false']));
  const g = renameRun(inp => { let stopped = false; inp.fire('click', { stopPropagation() { stopped = true; } }); inp.__stopped = stopped; });
  fixPresent('a tap in the field stays in the field (it does not play the take)', g.ok && g.inp.__stopped === true);
}
{
  // Practice Tracks' own save: shown at once, read back, put back on a refusal.
  const make = fail => {
    const log = []; log.fail = fail;
    const rec = { id: 'r1', name: 'General recording take 1' };
    const h = { rec, song: { id: 'e1' }, base: 'song_1' };
    const env = takesEnv({
      window: { _supabase: supWith([], log) }, showToast: (m, k) => log.push(k), console: { error() {} }, _sbmSong: () => ({ id: 'e1' }), _sbmSongs: () => [], _sbBaseSongId() {},
      sbmSelectSong() {}, _sbmRecs: {}, sbmPractice() {}, _sbSongHasChoir() {}, _sbVoiceRowsFor() {}, _sbmPracBucket() {}, _sbmLoad() {}, _sbmPaintPractice: () => log.push('paint ' + rec.name),
      document: {}, _sbmTakeTitle() {}, _sbmRecById: () => h, _sbmTakePartLabel() {}, _sbFmtDur() {}, _sbmTakeWhen() {}, _sbShareUrl() {}, _sbLinkWith() {}, currentOrderData: null,
      _sbTakeShareMessage() {}, _sbTakeShareUrl() {}, _sbmRecRefresh: b => log.push('refresh ' + b), _sbmCloseSheet() {}, _sbmPlayer: null, _sbmPaintPlayer() {}, escapeHtml: esc, escapeJsArg: escJs,
      _sbmTakeSub() {}, _sbRecFromNow() {}, _sbmPracPart: ''
    });
    return { log, rec, h, env };
  };
  const ok = make(false);
  const r1 = ok.env ? await tryAsync(() => ok.env.renameSave(ok.h, 'Strum test')) : false;
  fixPresent('the name is shown at once, written, read back, and the takes read again',
    r1 === true && ok.rec.name === 'Strum test' && ok.log[0] === 'paint Strum test' && JSON.stringify(ok.log[1]) === JSON.stringify(['update', { name: 'Strum test' }, 'r1']) && ok.log.indexOf('refresh song_1') > -1);
  const bad = make(true);
  const r2 = bad.env ? await tryAsync(() => bad.env.renameSave(bad.h, 'Strum test')) : true;
  fixPresent('a refused write puts the old name back and says so', r2 === false && bad.rec.name === 'General recording take 1' && bad.log.indexOf('error') > -1);
  fixPresent('Practice Tracks does not redraw under the typing, and draws once after',
    /function _sbmPaintPractice\(song\) \{\r?\n\s*var box = document\.getElementById\('sbmPractice'\); if \(!box\) return;\r?\n(\s*\/\/.*\r?\n)*\s*if \(_sbmRenaming\) \{ _sbmPracLater = true; return; \}/.test(SRC));
  // The menu's Rename: in place, never the browser's prompt().
  const menu = fnSrc('sbmRecRename');
  let prompted = false, started = null;
  tryRun(() => new Function('prompt', 'setTimeout', '_sbmCloseSheet', 'sbmRecRenameStart', '_sbmRecById', 'window', menu + '\nreturn sbmRecRename;')(
    () => { prompted = true; return null; }, f => f(), () => {}, id => { started = id; }, () => ({ rec: { id: 'r1', name: 'x' } }), {})('r1'));
  fixPresent('the ⋮ menu\'s Rename renames in place (it was the browser\'s prompt())', !prompted && started === 'r1');
}

section('14. Escape belongs to the field; the delete question\'s Escape is its own');
{
  const key = fnSrc('_sbmPracKey');
  const run = (target, ask) => {
    let closed = false;
    tryRun(() => new Function('_sbmCut', '_sbmPracClose', 'document', key + '\nreturn _sbmPracKey;')(null, () => { closed = true; },
      { getElementById: id => (id === 'lhcAsk' && ask) ? {} : null })({ key: 'Escape', target, stopPropagation() {}, preventDefault() {} }));
    return closed;
  };
  const field = { classList: { contains: c => c === 'lhc-rename' } }, plain = { classList: { contains: () => false } };
  fixPresent('Escape in a name being typed does not close Practice Tracks', key && run(field, false) === false);
  fixPresent('Escape under the delete question does not close it either', key && run(plain, true) === false);
  check('Escape anywhere else still closes it', !!key && run(plain, false), true);
  fixPresent('a line\'s list leaves Escape to a name being typed in it',
    /R\._listKey = function\(e\) \{\r?\n\s*if \(e\.key !== 'Escape' \|\| !R\._list\) return;\r?\n\s*if \(e\.target && e\.target\.classList && e\.target\.classList\.contains\('lhc-rename'\)\) return;/.test(SRC));
}

// ============================================================ 15. delete
section('15. Delete asks in the app\'s own look, then every panel forgets the take');
{
  const run = async answer => {
    const log = [];
    const sup = { from: t => ({ delete: () => ({ eq: (k, v) => { log.push('delete ' + t + ' ' + v); return Promise.resolve({}); } }) }),
      storage: { from: () => ({ remove: p => { log.push('remove ' + p[0]); return Promise.resolve({}); } }) } };
    const h = { rec: { id: 'r5', storage_path: 'practice-recordings/s/general__1.webm', duration_sec: 3 }, song: {}, base: 's' };
    // The file goes through lhcRecFileFree: once no songbook's take names it (gotcha 180).
    const win = { _supabase: sup, lhcAskDelete: o => { log.push('ask ' + o.okLabel); return Promise.resolve(answer); }, lhcVoiceRec: { forget: id => log.push('forget ' + id) },
      lhcRecFileFree: (sb, p) => sb.storage.from('b').remove([p]) };
    const fns = fnSrc('sbmRecDelete') + '\n' + fnSrc('_sbmRecDeleteNow');
    await tryAsync(async () => {
      new Function('window', '_sbmRecById', '_sbmTakeTitle', '_sbmTakeSub', '_sbFmtDur', '_sbmRecs', '_sbmCloseSheet', '_sbmPlayer', '_sbmStopPlayer', '_sbmRecRefresh', 'showToast', 'console', 'LHC_SUPABASE_BUCKET', 'confirm',
        fns + '\nreturn sbmRecDelete;')(win, () => h, () => 'Take 1', () => '', () => '0:03', {}, () => {}, null, () => {}, () => log.push('refresh'), () => {}, { error() {} }, 'b', () => { log.push('CONFIRM'); return true; })('r5');
      await settle(20);
    });
    return log;
  };
  const yes = await run(true), no = await run(false);
  check('asked first, never with confirm()', yes[0] === 'ask Delete take' && yes.indexOf('CONFIRM') === -1, true);
  check('yes: the row and the file go, and the line recorder forgets it (gotcha 21)',
    yes.indexOf('delete song_recordings r5') > -1 && yes.indexOf('remove practice-recordings/s/general__1.webm') > -1 && yes.indexOf('forget r5') > -1, true);
  check('no: nothing is deleted', no.some(l => /^delete|^remove|^forget/.test(l)), false);
}

// ============================================================ 16. the line's list
section('16. A line\'s takes list: the name renames, WhatsApp beside Delete');
{
  const pl = sliceFrom(/^  paintList: function\(\) \{/) || '';
  fixPresent('it waits while a name is typed in it', /if \(R\._renaming\) \{ R\._paintLater = true; return; \}/.test(pl));
  fixPresent('each take\'s name is a button that renames it', /class="vl-pop-name" data-pop-act="rename" data-rec-id="' \+ esc\(t\.id\) \+ '"/.test(pl));
  fixPresent('WhatsApp only where the songbook can say which (R.canShare)', /var share = !!\(R\.canShare && R\.canShare\(\)\);/.test(pl) && /\(share \? '<button type="button" class="vl-pop-wa" data-pop-act="share"/.test(pl));
  fixPresent('the list\'s buttons are routed', /else if \(act === 'rename'\) R\.renameStart\(b, b\.getAttribute\('data-rec-id'\)\);/.test(SRC) && /else if \(act === 'share'\) \{ if \(R\.share\) R\.share\(b\.getAttribute\('data-rec-id'\)\); \}/.test(SRC));
  // lhcVoiceRec.rename, run: every copy renamed, read back, put back on a refusal.
  const runRename = async fail => {
    const log = [];
    const ctx = globals({ showToast: (m, k) => log.push(k) });
    const ok = tryRun(() => { vm.runInContext(VOICEREC, ctx); return true; });
    if (!ok || !ctx.window.lhcVoiceRec.rename) return null;
    const R = ctx.window.lhcVoiceRec;
    const a = { id: 'x1', song_id: 's1', name: 'Melody take 1' }, b = { id: 'x1', song_id: 's1', name: 'Melody take 1' };
    R._takes = { s1: { L1: [a] } }; R._drafts = { s2: [b] }; R.paintList = () => {}; R._changed = s => log.push('changed ' + s);
    ctx.window._supabase = supWith([], fail ? Object.assign([], { fail: true }) : []);
    R._sb = () => ctx.window._supabase;
    const res = await R.rename('x1', 'Harmony idea');
    return { res, a, b, log };
  };
  const good = await tryAsync(() => runRename(false)), bad = await tryAsync(() => runRename(true));
  fixPresent('renamed in every copy the store holds, and others told', good && good.res === true && good.a.name === 'Harmony idea' && good.b.name === 'Harmony idea' && good.log.indexOf('changed s1') > -1);
  fixPresent('a refusal puts every copy back', bad && bad.res === false && bad.a.name === 'Melody take 1' && bad.b.name === 'Melody take 1');
}

// ============================================================ 17. the player
section('17. The player: read whole before it plays, loading shown, every way back to rest');
{
  // _sbmSource (2026-12-15) gives the element its source; null before it existed, which join() leaves out.
  // _sbmRecsWith lists the takes waiting to upload too (gotcha 166); _sbmIsVideo is practice videos (gotcha 167). Pre-fix source runs without them.
  // 2026-12-16 (gotcha 180): a sound take plays through the playlist's one element (_sbmPlEl), its events wired once (_sbmWire).
  const P = fnSrc('_sbmStopPlayer') && [fnSrc('_sbmIsVideo'), fnSrc('_sbmStopPlayer'), fnSrc('_sbmAudioFor'), fnSrc('_sbmWire'), fnSrc('_sbmSource'), fnSrc('_sbmLoad'), fnSrc('_sbmStartAudio'), fnSrc('sbmPlay'), fnSrc('_sbmPlGo'), fnSrc('_sbmPlEl'), fnSrc('_sbmRecsWith')].filter(Boolean);
  const audios = [];
  function Audio() { const h = {}; this.paused = true; this.preload = ''; this.h = h; audios.push(this);
    this.addEventListener = (t, f) => { (h[t] = h[t] || []).push(f); };
    this.fire = t => (h[t] || []).forEach(f => f({}));
    this.play = () => { this.played = true; return this.next || Promise.resolve(); };
    this.pause = () => { this.paused = true; }; this.setAttribute = () => {}; }
  const make = () => {
    const log = [];
    const song = { id: 'e1', songId: 's1' }, recs = { s1: [{ id: 'r1', storage_path: 'a.webm' }, { id: 'r2', storage_path: 'b.webm' }] };
    const S = { queue: false, open: {}, off: {}, errs: 0 };
    const env = new Function('window', 'Audio', 'showToast', 'LHC_SUPABASE_BUCKET', '_sbmSong', '_sbmRecs', '_sbBaseSongId', '_sbmPaintPlayer', '_sbPlayingAudio',
      '_sbmRecById', '_sbmPlState', '_sbmPlOn', '_sbmPlEnded', '_sbmPlOrder', '_sbmPlIsOpen', '_sbmPaintPractice', '_sbmPlReveal',
      'var _sbmPlayer = null, _sbmPlAudioEl = null, _sbmPl = null;\n' + P.join('\n') + '\nreturn { load: _sbmLoad, play: sbmPlay, player: function() { return _sbmPlayer; } };')(
      { _supabase: { storage: { from: () => ({ getPublicUrl: p => ({ data: { publicUrl: 'https://x/' + p } }) }) } } }, Audio, (m, k) => log.push('toast ' + k),
      'b', () => song, recs, x => x.songId, () => log.push('paint'), null,
      id => { const r = recs.s1.find(x => x.id === id); return r ? { rec: r, song: song, base: 's1' } : null; }, () => S, () => true, () => {}, () => ['r1', 'r2'], () => true, () => {}, () => {});
    return { env, log };
  };
  const a = P ? make() : null;
  // The element is the playlist's one, so what it was asked is read as each take goes in.
  const behind = a && tryRun(() => { a.env.load({ id: 'r1', storage_path: 'a.webm' }, { id: 'e1' }, false); const x = audios[audios.length - 1]; return { preload: x.preload }; });
  const open = a && tryRun(() => { a.env.load({ id: 'r2', storage_path: 'b.webm' }, { id: 'e1' }, true); const x = audios[audios.length - 1]; return { preload: x.preload, src: x.src }; });
  fixPresent('a take put in the player behind the page reads its length only; with Practice Tracks open it reads it whole',
    behind && behind.preload === 'metadata' && open && open.preload === 'auto' && open.src === 'https://x/b.webm');
  fixPresent('...one element for every sound take: the playlist plays on with the screen locked', a && audios.length === 1);
  const b = P ? make() : null;
  if (b) {
    tryRun(() => b.env.play('r1'));
    const au = audios[audios.length - 1];
    fixPresent('pressed: read whole, and played', au && au.preload === 'auto' && au.played === true);
    tryRun(() => { au.fire('waiting'); });
    fixPresent('a take still loading says so (waiting), and stops saying it once it plays', tryRun(() => b.env.player().waiting === true) && tryRun(() => { au.fire('playing'); return b.env.player().waiting === false; }));
    tryRun(() => au.fire('error'));
    check('its file failing: said, and the player back to rest (kept from before)', b.log.indexOf('toast error') > -1 && tryRun(() => b.env.player() === null), true);
  }
  const c = P ? make() : null;
  if (c) {
    const rej = name => { const e = new Error(name); e.name = name; return Promise.reject(e); };
    Audio.prototype.next = null;
    tryRun(() => { c.env.load({ id: 'r1', storage_path: 'a.webm' }, { id: 'e1' }, true); });
    const au = audios[audios.length - 1];
    au.next = rej('NotAllowedError');
    tryRun(() => c.env.play('r1'));
    await settle(5);
    fixPresent('play() refused without an event: said, not left showing Pause (gotcha 23)', c.log.indexOf('toast error') > -1);
    const d = make();
    tryRun(() => d.env.load({ id: 'r2', storage_path: 'b.webm' }, { id: 'e1' }, true));
    const au2 = audios[audios.length - 1];
    au2.next = rej('AbortError');
    tryRun(() => d.env.play('r2'));
    await settle(5);
    check('...but a play cut short by a pause is no failure (kept from before)', d.log.indexOf('toast error') === -1, true);
  }
  fixPresent('the big button shows loading while it waits', /var busy = !a\.paused && \(p\.waiting( \|\| !!a\.__lhcWhole)?\);|var busy = !a\.paused && p\.waiting;/.test(fnSrc('_sbmPaintPlayer') || '') && /fa-circle-notch fa-spin/.test(fnSrc('_sbmPaintPlayer') || ''));
  fixPresent('a take loaded while Practice Tracks is open is read whole', /_sbmLoad\(_sbmRecs\[base\]\[0\], song, !!document\.getElementById\('sbmPrac'\)\)/.test(fnSrc('_sbmLoadRecs') || ''));
}

console.log('\n' + '='.repeat(60));
console.log((EXPECT_BROKEN ? '[expect-broken] ' : '') + passes + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
