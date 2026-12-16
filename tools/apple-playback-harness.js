'use strict';
// Regression harness: a take recorded on an iPhone or iPad plays back there.
//
// WHY THIS EXISTS
// The operator, 2026-12-15: "Some users using ipad and iphone have trouble
// playing back the recording. They used their device to record but when they
// hit play, the system says it can't be played back. But my android device as
// well as PC have no problems." Since #590 an Apple device records AAC in MP4,
// and Safari writes that MP4 FRAGMENTED: its header gives every length as 0
// (movie, track, media, the edit) and has no sample tables; the audio is in a
// fragment a second after it. Read on 2026-12-15: the one such take stored, the
// 7:09 Mary's Boy Child, is whole -- 428 fragments, nothing cut -- and ffmpeg
// reads 429.46 s from it by walking the fragments, as Chrome and Android do;
// Windows' own media reader, which goes by the header as Apple's does, finds
// no length at all. Made whole (one header with every length and table, then
// the audio) it reads 429.42 s there, and decodes to the same samples, bit for
// bit. Every other stored take is a WebM, and every file's bytes match its
// name and the type it is served as.
//
// So this checks, by running the shipped code:
//   1. defragMp4 over files built the way Safari writes them (the header is
//      a real iPad take's, tools/fixtures/safari-fmp4-header.json; the
//      fragments are made here, with patterned bytes for audio): every length
//      written, the encoder's priming kept, every sample's bytes where the new
//      tables say they are; a take cut short keeps what is whole; what it
//      cannot rewrite it leaves alone;
//   2. finish(): a take is made whole before it is uploaded;
//   3. source(): an Apple device plays an MP4 take from a copy made whole on
//      the device -- the remote address never given to the element -- asks
//      play() again once it is, reads a take once, and falls back to the
//      take's own address; anything else is played as it always was;
//   4. Practice Tracks' player and a line's takes going through it, and the
//      Record sheet, the Versions sheet and the cutter using it.
//
// What it cannot prove: that an iPhone plays the result. The shape it writes
// is Voice Memos' (a plain M4A), which Windows' header-reading media reader
// measures in full.
//
// USAGE
//   node tools/apple-playback-harness.js
//   node tools/apple-playback-harness.js path/to/file.html
//   node tools/apple-playback-harness.js <file> --expect-broken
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
const settle = (ms) => new Promise(r => setTimeout(r, ms || 0));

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
const RECAUDIO = sliceFrom(/^window\.lhcRecAudio = \{/);
const VOICEREC = sliceFrom(/^window\.lhcVoiceRec = \{/);

// ----------------------------------------------------------------- stand-ins
// A browser: the vendor decides Apple or not; fetch hands out the files given;
// URL.createObjectURL remembers each Blob it is handed.
function browser(o) {
  o = o || {};
  const blobs = {}, revoked = [], fetched = [];
  let n = 0;
  const URLs = {
    createObjectURL: b => { const u = 'blob:local/' + (++n); blobs[u] = b; return u; },
    revokeObjectURL: u => { revoked.push(u); delete blobs[u]; }
  };
  const fetchStub = (url) => {
    fetched.push(url);
    const f = (o.files || {})[url];
    if (!f) return Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.reject(new Error('404')) });
    return Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(Uint8Array.from(f).buffer) });
  };
  const navigator = { vendor: o.apple ? 'Apple Computer, Inc.' : 'Google Inc.' };
  const window = { navigator: navigator };
  return { window, navigator, URL: URLs, fetch: fetchStub, blobs, revoked, fetched };
}
function loadRecAudio(B) {
  const ctx = new Function('window', 'navigator', 'URL', 'fetch', 'Blob', 'console', 'Event', RECAUDIO + '\nreturn window.lhcRecAudio;');
  return ctx(B.window, B.navigator, B.URL, B.fetch, Blob, { warn() {}, info() {}, error() {} }, class Event { constructor(t) { this.type = t; } });
}
// An <audio>: what it was given, how often play() was asked, its events.
class FakeAudio {
  constructor(src) { this._src = ''; this.srcSet = []; this.plays = 0; this.paused = true; this.preload = ''; this.ls = {}; this.currentTime = 0; this.playResult = null; if (src) this.src = src; }
  get src() { return this._src; }
  set src(v) { this._src = v; this.srcSet.push(v); }
  addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
  dispatchEvent(e) { (this.ls[e.type] || []).forEach(f => f(e)); if (typeof this['on' + e.type] === 'function') this['on' + e.type](e); return true; }
  play() { this.plays++; this.paused = false; return this.playResult ? this.playResult() : Promise.resolve(); }
  pause() { this.paused = true; }
  setAttribute() {}
}

// --------------------------------------------------------- MP4, as Safari writes it
const HEAD = Uint8Array.from(Buffer.from(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'safari-fmp4-header.json'), 'utf8')).base64, 'base64'));
const be32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const tag = s => [...s].map(c => c.charCodeAt(0));
const box = (type, body) => be32(8 + body.length).concat(tag(type), body);
// One fragment: a traf with the given runs (each a list of sample sizes), the
// audio in an mdat after it. Samples carry patterned bytes: sample k is
// k % 251 + 1, repeated, so where each one lands can be told.
let sampleNo = 0;
function fragment(runs, o) {
  o = o || {};
  const all = [];
  runs.forEach(r => r.forEach(sz => { const k = sampleNo++; all.push(new Array(sz).fill(k % 251 + 1)); }));
  const trunOf = (sizes, dataOffset) => {
    const flags = 0x201 | (o.durs ? 0x100 : 0) | (o.cto ? 0x800 : 0);
    let body = [0].concat(be32(flags).slice(1), be32(sizes.length), be32(dataOffset));
    sizes.forEach((s, i) => { if (o.durs) body = body.concat(be32(o.durs[i % o.durs.length])); body = body.concat(be32(s)); if (o.cto) body = body.concat(be32(o.cto)); });
    return box('trun', body);
  };
  const build = (offsets) => {
    const tfhdFlags = o.absolute ? 0x000019 : 0x020018;
    let tfhdBody = [0].concat(be32(tfhdFlags).slice(1), be32(1));
    if (o.absolute) tfhdBody = tfhdBody.concat(be32(0), be32(offsets.base || 0));
    tfhdBody = tfhdBody.concat(be32(1024), be32(6));
    const traf = box('traf', [].concat(box('tfhd', tfhdBody), box('tfdt', [1, 0, 0, 0].concat(be32(0), be32(64))), ...runs.map((r, i) => trunOf(r, offsets[i] || 0))));
    return box('moof', [].concat(box('mfhd', [0, 0, 0, 0].concat(be32(1))), traf));
  };
  return { build, data: [].concat(...all), runs };
}
// The whole file: Safari's header, then each fragment, its data offsets
// pointing at its own samples (relative to the moof, or absolute).
function safariFile(frags, o) {
  o = o || {};
  const parts = [Array.from(HEAD)];
  let at = HEAD.length;
  frags.forEach(f => {
    const moofLen = f.build([]).length;
    const offs = []; let run = moofLen + 8;
    if (o.absolute) { let abs = at + moofLen + 8; f.runs.forEach(r => { offs.push(0); }); offs.base = abs; }
    else f.runs.forEach(r => { offs.push(run); run += r.reduce((a, b) => a + b, 0); });
    const moof = f.build(offs);
    parts.push(moof, box('mdat', f.data));
    at += moof.length + 8 + f.data.length;
  });
  return Uint8Array.from([].concat(...parts));
}
// A reader for what comes out, to check it the way a player would.
function readMp4(b) {
  const u32 = p => b[p] * 16777216 + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
  const kids = (s, e) => { const out = []; let p = s; while (p + 8 <= e) { const size = u32(p); const type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]); if (size < 8) break; out.push({ type, off: p, size }); p += size; } return out; };
  const find = (l, t) => l.find(x => x.type === t);
  const top = kids(0, b.length);
  const moov = find(top, 'moov'); if (!moov) return { top: top.map(x => x.type) };
  const mk = kids(moov.off + 8, moov.off + moov.size), mvhd = find(mk, 'mvhd'), trak = find(mk, 'trak');
  const tk = kids(trak.off + 8, trak.off + trak.size), tkhd = find(tk, 'tkhd'), edts = find(tk, 'edts'), mdia = find(tk, 'mdia');
  const md = kids(mdia.off + 8, mdia.off + mdia.size), mdhd = find(md, 'mdhd'), minf = find(md, 'minf');
  const stbl = find(kids(minf.off + 8, minf.off + minf.size), 'stbl');
  const st = kids(stbl.off + 8, stbl.off + stbl.size), get = t => find(st, t);
  const elst = edts ? find(kids(edts.off + 8, edts.off + edts.size), 'elst') : null;
  const stts = get('stts'), stsc = get('stsc'), stsz = get('stsz'), stco = get('stco'), stsd = get('stsd');
  const sttsE = []; for (let i = 0; i < u32(stts.off + 12); i++) sttsE.push([u32(stts.off + 16 + 8 * i), u32(stts.off + 20 + 8 * i)]);
  const stscE = []; for (let i = 0; i < u32(stsc.off + 12); i++) stscE.push([u32(stsc.off + 16 + 12 * i), u32(stsc.off + 20 + 12 * i)]);
  const fixed = u32(stsz.off + 12), count = u32(stsz.off + 16), sizes = [];
  for (let i = 0; i < count; i++) sizes.push(fixed || u32(stsz.off + 20 + 4 * i));
  const offs = []; for (let i = 0; i < u32(stco.off + 12); i++) offs.push(u32(stco.off + 16 + 4 * i));
  // Each sample's bytes, found as a player finds them: chunk by chunk.
  const samples = []; let s = 0;
  offs.forEach((o, c) => {
    let per = 0; stscE.forEach(e => { if (e[0] <= c + 1) per = e[1]; });
    let p = o; for (let j = 0; j < per && s < sizes.length; j++, s++) { samples.push(Array.from(b.subarray(p, p + sizes[s]))); p += sizes[s]; }
  });
  return {
    top: top.map(x => x.type), brand: String.fromCharCode(...b.subarray(8, 12)),
    mvhd: { ts: u32(mvhd.off + 20), dur: u32(mvhd.off + 24) }, tkhd: u32(tkhd.off + 28), mdhd: { ts: u32(mdhd.off + 20), dur: u32(mdhd.off + 24) },
    elst: elst ? { dur: u32(elst.off + 16), media: u32(elst.off + 20) } : null,
    stts: sttsE, chunks: offs.length, sizes, samples, stsd: Array.from(b.subarray(stsd.off, stsd.off + stsd.size))
  };
}
const headStsd = (() => { const r = /stsd/.exec(Buffer.from(HEAD).toString('latin1')); const at = r.index - 4; return Array.from(HEAD.subarray(at, at + (HEAD[at] << 24 | HEAD[at + 1] << 16 | HEAD[at + 2] << 8 | HEAD[at + 3]))); })();

console.log('Index: ' + INDEX);
(async () => {
  // ====================================================== 1. made whole
  section('1. Safari\'s fragmented MP4, written out as a plain M4A');
  const Bx = browser({ apple: true });
  const A = tryRun(() => loadRecAudio(Bx)) || {};
  const has = typeof A.defragMp4 === 'function';
  fixPresent('lhcRecAudio can make an MP4 whole', has);
  sampleNo = 0;
  const sizesA = [370, 371, 290, 312], sizesB = [300, 305, 318], sizesC = [299, 400];
  const f1 = fragment([sizesA, sizesB]), f2 = fragment([sizesC]);
  const file = safariFile([f1, f2]);
  const expectSamples = [].concat(f1.runs, f2.runs).reduce((a, r) => a.concat(r), []);
  const allBytes = [];
  { let k = 0; expectSamples.forEach(sz => { allBytes.push(new Array(sz).fill(k % 251 + 1)); k++; }); }
  check('the file built here is what Safari writes: fragmented', tryRun(() => A.mp4Fragmented(file)) !== false && /moof/.test(Buffer.from(file).toString('latin1')), true);
  const out = has ? tryRun(() => A.defragMp4(file)) : null;
  const R = out && out.bytes ? tryRun(() => readMp4(out.bytes)) : null;
  fixPresent('no fragments left: one header, then the audio', R && JSON.stringify(R.top) === JSON.stringify(['ftyp', 'moov', 'mdat']));
  fixPresent('  marked as an M4A, as Voice Memos writes one', R && R.brand === 'M4A ');
  const n = expectSamples.length, total = n * 1024, shown = total - 2112;
  fixPresent('the media\'s length written: every sample\'s (' + total + ' at 48 kHz)', R && R.mdhd.ts === 48000 && R.mdhd.dur === total);
  fixPresent('the movie\'s and the track\'s length written, the priming left out', R && R.mvhd.ts === 600 && R.mvhd.dur === Math.round(shown * 600 / 48000) && R.tkhd === R.mvhd.dur);
  fixPresent('the edit keeps the encoder\'s priming (2112) and says how long', R && R.elst && R.elst.media === 2112 && R.elst.dur === R.mvhd.dur);
  fixPresent('every sample\'s length in the table', R && JSON.stringify(R.stts) === JSON.stringify([[n, 1024]]));
  fixPresent('every sample\'s size in the table', R && JSON.stringify(R.sizes) === JSON.stringify(expectSamples));
  fixPresent('every sample\'s bytes where the tables say they are', R && R.samples.length === n && R.samples.every((s, i) => JSON.stringify(s) === JSON.stringify(allBytes[i])));
  fixPresent('  a chunk a run, as the fragments had them', R && R.chunks === 3);
  fixPresent('the codec\'s description copied as it was', R && JSON.stringify(R.stsd) === JSON.stringify(headStsd));
  fixPresent('its length in seconds, the priming left out', out && Math.abs(out.secs - shown / 48000) < 1e-9);
  fixPresent('a file made whole is left alone', has && tryRun(() => A.defragMp4(out.bytes)) === null);
  fixPresent('  a WebM, nothing, and a file of no boxes are left alone', has && tryRun(() => A.defragMp4(Uint8Array.from([0x1A, 0x45, 0xDF, 0xA3, 0x9F, 0x42, 0x86, 0x81]))) === null && tryRun(() => A.defragMp4(new Uint8Array(0))) === null && tryRun(() => A.defragMp4(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]))) === null);

  // Cut short: the last fragment's audio ends mid-sample.
  sampleNo = 0;
  const g1 = fragment([[300, 300, 300]]), g2 = fragment([[300, 300, 300]]);
  const whole = safariFile([g1, g2]);
  const cut = whole.subarray(0, whole.length - 450);
  const outCut = has ? tryRun(() => A.defragMp4(cut)) : null;
  const RC = outCut ? tryRun(() => readMp4(outCut.bytes)) : null;
  fixPresent('a take cut short keeps what is whole: 4 of 6 samples', RC && RC.sizes.length === 4 && RC.samples.every((s, i) => s.length === 300 && s[0] === i + 1));

  // A base given in the fragment, as absolute byte positions.
  sampleNo = 0;
  const h1 = fragment([[200, 210]], { absolute: true }), h2 = fragment([[220]], { absolute: true });
  const abs = safariFile([h1, h2], { absolute: true });
  const RA = has ? tryRun(() => readMp4(A.defragMp4(abs).bytes)) : null;
  fixPresent('a fragment that gives its own base is read from there', RA && JSON.stringify(RA.sizes) === JSON.stringify([200, 210, 220]) && RA.samples.every((s, i) => s[0] === i + 1));

  // Lengths given sample by sample.
  sampleNo = 0;
  const d1 = fragment([[100, 100, 100, 100]], { durs: [1024, 1024, 960, 1024] });
  const RD = has ? tryRun(() => readMp4(A.defragMp4(safariFile([d1])).bytes)) : null;
  fixPresent('lengths given sample by sample are kept, run by run', RD && JSON.stringify(RD.stts) === JSON.stringify([[2, 1024], [1, 960], [1, 1024]]));
  sampleNo = 0;
  fixPresent('samples played out of order are not rewritten', has && tryRun(() => A.defragMp4(safariFile([fragment([[100, 100]], { cto: 512 })]))) === null);

  // ====================================================== 2. finish
  section('2. A take is made whole before it is uploaded');
  sampleNo = 0;
  const take = safariFile([fragment([[300, 301]]), fragment([[302]])]);
  const chunksOf = (bytes, n2) => { const out2 = [], step = Math.ceil(bytes.length / n2); for (let i = 0; i < bytes.length; i += step) out2.push(new Blob([bytes.subarray(i, i + step)])); return out2; };
  const fin = await Promise.resolve(tryRun(() => A.finish(chunksOf(take, 5), 'audio/mp4', 9.9))).catch(() => null);
  const finBytes = fin && fin.blob ? new Uint8Array(await fin.blob.arrayBuffer()) : null;
  fixPresent('Safari\'s chunks go up as a plain M4A', finBytes && tryRun(() => readMp4(finBytes).top.join(',')) === 'ftyp,moov,mdat');
  fixPresent('  with the file\'s own length, not the clock\'s', fin && fin.secs === Math.round((3 * 1024 - 2112) / 48000 * 100) / 100);
  check('  its type kept as the recorder named it', fin && fin.blob && fin.blob.type, 'audio/mp4');
  const notMp4 = await Promise.resolve(tryRun(() => A.finish([new Blob([Uint8Array.from([1, 2, 3])])], 'audio/ogg', 4))).catch(() => null);
  check('another kind of file is handed back as it came', notMp4 && notMp4.secs, 4);

  // ====================================================== 3. source
  section('3. An Apple device plays an MP4 take from a copy made whole there');
  const URLT = 'https://x.supabase.co/storage/v1/object/public/Liturgy%20Files/practice-recordings/s1/general__1.m4a';
  const PATH = 'practice-recordings/s1/general__1.m4a';
  {
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio();
    const pending = tryRun(() => RA2.source(au, URLT, PATH, { live: () => true, play: () => true }));
    fixPresent('the remote address is never given to the element', typeof RA2.source === 'function' && au.srcSet.indexOf(URLT) === -1);
    fixPresent('  it says the source is still to come', pending === true && au.__lhcWhole === true);
    await settle(5);
    const local = au.src, blob = B.blobs[local];
    const lb = blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    fixPresent('then it plays from a local copy, made whole', /^blob:/.test(local) && lb && tryRun(() => readMp4(lb).top.join(',')) === 'ftyp,moov,mdat');
    fixPresent('  of the type an Apple device reads', blob && blob.type === 'audio/mp4');
    fixPresent('  and play() is asked again once it is (the tap\'s was held)', au.plays === 1 && au.__lhcWhole === false);
    const au2 = new FakeAudio();
    const again = tryRun(() => RA2.source(au2, URLT, PATH, { live: () => true, play: () => true }));
    fixPresent('the same take again: the copy at once, not read again', again === false && au2.src === local && B.fetched.length === 1);
  }
  {
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio();
    tryRun(() => RA2.source(au, URLT, PATH, { live: () => false, play: () => true }));
    await settle(5);
    fixPresent('a take stopped meanwhile is not given a source or played', typeof RA2.source === 'function' && B.fetched.length === 1 && au.srcSet.length === 0 && au.plays === 0);
    const au3 = new FakeAudio();
    tryRun(() => RA2.source(au3, URLT, PATH, { live: () => true, play: () => false }));
    await settle(5);
    fixPresent('one only put in the player is given its source, not played', /^blob:/.test(au3.src) && au3.plays === 0);
  }
  {
    // A refused play() after the copy is made: said the way the player says a file failed.
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio(); let errs = 0;
    au.addEventListener('error', () => errs++);
    au.playResult = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' }));
    tryRun(() => RA2.source(au, URLT, PATH, { live: () => true, play: () => true }));
    await settle(5);
    fixPresent('a refused play() once it is whole reaches the player\'s own error', errs === 1);
  }
  {
    // Refused for want of a tap (a browser that does not carry the tap over
    // to a play() a moment later): ready, not failed (gotcha 165).
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio(); let errs = 0, refused = 0;
    au.addEventListener('error', () => errs++);
    au.playResult = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    tryRun(() => RA2.source(au, URLT, PATH, { live: () => true, play: () => true, refused: () => refused++ }));
    await settle(5);
    fixPresent('a play() refused for want of a tap is handed back as ready, not as an error', refused === 1 && errs === 0 && /^blob:/.test(au.src));
    const au2 = new FakeAudio(); let errs2 = 0;
    au2.addEventListener('error', () => errs2++);
    au2.playResult = au.playResult;
    tryRun(() => RA2.source(au2, URLT.replace('general__1', 'general__7'), PATH.replace('general__1', 'general__7'), { live: () => true, play: () => true }));
    await settle(5);
    fixPresent('  a player that cannot take it back still hears an error', typeof RA2.source === 'function' && errs2 === 1);
  }
  {
    const plainUrl = URLT.replace('general__1', 'general__2'), plainPath = PATH.replace('general__1', 'general__2');
    const plain = has ? A.defragMp4(take).bytes : new Uint8Array(0);
    const B = browser({ apple: true, files: { [plainUrl]: Array.from(plain) } });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio();
    tryRun(() => RA2.source(au, plainUrl, plainPath, { live: () => true, play: () => true }));
    await settle(5);
    fixPresent('an MP4 that is whole already plays from its own address', au.src === plainUrl);
    const au2 = new FakeAudio();
    fixPresent('  and is not read again', tryRun(() => RA2.source(au2, plainUrl, plainPath, {})) === false && au2.src === plainUrl && B.fetched.length === 1);
    const missing = URLT.replace('general__1', 'general__9');
    const au3 = new FakeAudio();
    tryRun(() => RA2.source(au3, missing, PATH.replace('general__1', 'general__9'), { live: () => true }));
    await settle(5);
    fixPresent('a file that cannot be read falls back on its own address (and its error)', au3.src === missing);
  }
  {
    const B = browser({ apple: true });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    const au = new FakeAudio();
    const webm = URLT.replace('.m4a', '.webm');
    fixPresent('a WebM plays from its own address at once', tryRun(() => RA2.source(au, webm, PATH.replace('.m4a', '.webm'), {})) === false && au.src === webm && B.fetched.length === 0);
    const B2 = browser({ apple: false, files: { [URLT]: Array.from(take) } });
    const RA3 = tryRun(() => loadRecAudio(B2)) || {};
    const au2 = new FakeAudio();
    fixPresent('anywhere but an Apple device, an MP4 plays from its own address, as it always did', tryRun(() => RA3.source(au2, URLT, PATH, {})) === false && au2.src === URLT && B2.fetched.length === 0);
  }
  {
    // Kept for the last four takes; the oldest copy let go.
    const files = {};
    for (let i = 1; i <= 5; i++) files[URLT.replace('general__1', 'general__1' + i)] = Array.from(take);
    const B = browser({ apple: true, files });
    const RA2 = tryRun(() => loadRecAudio(B)) || {};
    for (let i = 1; i <= 5; i++) { tryRun(() => RA2.source(new FakeAudio(), URLT.replace('general__1', 'general__1' + i), PATH.replace('general__1', 'general__1' + i), { live: () => true })); await settle(5); }
    fixPresent('copies are kept for the last four takes, the oldest let go', B.revoked.length === 1 && B.revoked[0] === 'blob:local/1');
  }

  // ====================================================== 4. the players
  section('4. Practice Tracks\' player, a line\'s takes and the other players use it');
  // _sbmSource is new: pre-fix source runs without it.
  // _sbmIsVideo (practice videos, gotcha 167) is newer still.
  // _sbmWire and _sbmPlEl (2026-12-16): a sound take plays through the playlist's one element.
  const pieces = ['_sbmIsVideo', '_sbmAudioFor', '_sbmWire', '_sbmSource', '_sbmStartAudio', '_sbmLoad', '_sbmPlEl'].map(fnSrc).filter(Boolean);
  async function practice(apple, file, eager, url, pth) {
    url = url || URLT; pth = pth || PATH;
    const B = browser({ apple, files: { [url]: Array.from(file) } });
    const RA2 = tryRun(() => loadRecAudio(B));
    const toasts = [];
    B.window.lhcRecAudio = RA2;
    B.window._supabase = { storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: url } }) }) } };
    const made = [];
    const AudioC = class extends FakeAudio { constructor(s) { super(s); made.push(this); } };
    if (pieces.filter(p => !/function _sbmIsVideo\(/.test(p)).length < 3) return null;
    const api = new Function('window', 'Audio', 'showToast', 'LHC_SUPABASE_BUCKET',
      'var _sbmPlayer = null; var _sbPlayingAudio = null; var _sbmPlAudioEl = null; var _sbmPl = null;\n' +
      'function _sbmPaintPlayer() {} function _sbmStopPlayer() { _sbmPlayer = null; } function _sbmPlEnded() {} function _sbmPlOrder() { return []; }\n' + pieces.join('\n') +
      '\nreturn { load: _sbmLoad, start: _sbmStartAudio, player: function() { return _sbmPlayer; } };')(B.window, AudioC, (m, t) => toasts.push([t, m]), 'Liturgy Files');
    const rec = { id: 'r1', storage_path: pth, name: 'General recording take 1' };
    api.load(rec, { id: 's1' }, eager);
    return { api, made, toasts, B };
  }
  {
    const P = await practice(true, take, true);
    const a = P && P.made[0];
    fixPresent('Practice Tracks, a take opened on an Apple device: never the remote MP4', a && a.srcSet.indexOf(URLT) === -1);
    await settle(5);
    fixPresent('  then the copy made whole', a && /^blob:/.test(a.src));
  }
  {
    const P = await practice(true, take, false);
    const a = P && P.made[0];
    fixPresent('a take put in the player behind the page is not read until it is played', a && a.srcSet.length === 0 && P.B.fetched.length === 0);
    if (P) {
      a.playResult = () => (a.src ? Promise.resolve() : Promise.reject(Object.assign(new Error('no source'), { name: 'NotSupportedError' })));
      P.api.start(P.api.player());
    }
    await settle(5);
    fixPresent('  pressed: read, made whole, and played', a && /^blob:/.test(a.src) && a.plays === 2);
    check('  and a play() refused while it was being made whole is not called a failure', !!P && !P.toasts.some(t => t[0] === 'error'), true);
  }
  {
    const P = await practice(true, take, false);
    const a = P && P.made[0];
    if (P) {
      a.playResult = () => Promise.reject(Object.assign(new Error('not in a tap'), { name: 'NotAllowedError' }));
      P.api.start(P.api.player());
    }
    await settle(5);
    fixPresent('Practice Tracks: a late play() refused says the take is ready, not that it failed',
      !!P && !P.toasts.some(t => t[0] === 'error') && P.toasts.some(t => /ready: press play again/.test(t[1])) && P.api.player() && !P.api.player().want && /^blob:/.test(a.src));
  }
  {
    const webmTake = Uint8Array.from([0x1A, 0x45, 0xDF, 0xA3]);
    const wUrl = URLT.replace('.m4a', '.webm');
    const P = await practice(true, webmTake, true, wUrl, PATH.replace('.m4a', '.webm'));
    check('a WebM take on an Apple device plays from its own address at once', !!P && P.made[0].src === wUrl && P.B.fetched.length === 0, true);
  }
  {
    const P = await practice(false, take, true);
    check('on a PC an MP4 take plays from its own address at once, as before', !!P && P.made[0].src === URLT && P.B.fetched.length === 0, true);
  }
  // A line's takes (lhcVoiceRec.play).
  {
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B));
    const made = [];
    const AudioC = class extends FakeAudio { constructor(s) { super(s); made.push(this); } };
    const toasts = [];
    const R = tryRun(() => new Function('window', 'Audio', 'showToast', 'LHC_SUPABASE_BUCKET', VOICEREC + '\nreturn window.lhcVoiceRec;')(
      Object.assign(B.window, { lhcRecAudio: RA2 }), AudioC, (m, t) => toasts.push([t, m]), 'Liturgy Files'));
    if (R) {
      R._sb = () => ({ storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: URLT } }) }) } });
      R.paintAll = () => {}; R._tickList = () => {};
      tryRun(() => R.play(null, 'r1', PATH));
    }
    const a = made[0];
    fixPresent('a line\'s take on an Apple device: never the remote MP4', a && a.srcSet.indexOf(URLT) === -1);
    await settle(5);
    fixPresent('  played from the copy made whole', a && /^blob:/.test(a.src) && a.plays >= 1);
    check('  and nothing said about a failure', toasts.length, 0);
  }
  {
    const B = browser({ apple: true, files: { [URLT]: Array.from(take) } });
    const RA2 = tryRun(() => loadRecAudio(B));
    const made = [];
    const AudioC = class extends FakeAudio { constructor(s) { super(s); made.push(this); this.playResult = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); } };
    const toasts = [];
    const R = tryRun(() => new Function('window', 'Audio', 'showToast', 'LHC_SUPABASE_BUCKET', VOICEREC + '\nreturn window.lhcVoiceRec;')(
      Object.assign(B.window, { lhcRecAudio: RA2 }), AudioC, (m, t) => toasts.push([t, m]), 'Liturgy Files'));
    if (R) {
      R._sb = () => ({ storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: URLT } }) }) } });
      R.paintAll = () => {}; R._tickList = () => {};
      tryRun(() => R.play(null, 'r1', PATH));
    }
    await settle(5);
    fixPresent('a line\'s take refused late: back to rest, said to be ready',
      !!R && R._playing === null && !toasts.some(t => t[0] === 'error') && toasts.some(t => /ready: press play again/.test(t[1])));
  }
  fixPresent('the big button spins while an Apple take is being made whole', /var busy = !a\.paused && \(p\.waiting \|\| !!a\.__lhcWhole\);/.test(fnSrc('_sbmPaintPlayer') || ''));
  // The rest, by what they say.
  const sbPlay = fnSrc('sbPlayRecording') || '', evPlay = fnSrc('sbEvPlay') || '', cutOpen = fnSrc('sbmCut') || '';
  fixPresent('the Record sheet\'s list takes its source through lhcRecAudio.source', /RA\.source\(au, pub\.data\.publicUrl, storagePath, \{ live: live, play: live, refused: function\(\) \{/.test(sbPlay) && /_sbRecRest\(''\);\s*showToast\('The take is ready: press play again'\);/.test(sbPlay) && !/new Audio\(pub\.data\.publicUrl\)/.test(sbPlay));
  fixPresent('the Versions sheet\'s takes do too', /RA\.source\(a, url, path, \{ live: live, play: live, refused: function\(\) \{\s*rest\(\); showToast\('The take is ready: press play again'\);/.test(evPlay) && !/new Audio\(sup\.storage/.test(evPlay));
  fixPresent('the cutter plays from the copy and draws from the whole bytes', /RA\.source\(audio, url, h\.rec\.storage_path,/.test(cutOpen) && /ab = RA\.wholeBytes\(new Uint8Array\(ab\)\)\.buffer;/.test(SRC));

  console.log('\n' + passes + ' passed, ' + failures + ' failed' + (EXPECT_BROKEN ? ' (--expect-broken)' : ''));
  process.exit(failures ? 1 : 0);
})();
