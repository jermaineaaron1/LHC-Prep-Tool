'use strict';
// Regression harness: practice videos, and a playlist of practice tracks
// shared on WhatsApp (gotcha 167).
//
// WHY THIS EXISTS
// The operator, 2026-12-15, on Practice Tracks: "I want to be able to record
// videos (straight from camera), import videos from other sources", and "share
// a playlist of recordings through whatsapp. And the whatsapp thumbnail show a
// picture of a the playback tracks ... The line by line should have number,
// name of songs - link (shortened) to direct to the song. Also allow the user
// to pick and choose which track and deselect which one not needed."
//
// WHAT IT RUNS (the shipped code, sliced out and run against stubs)
//   1. window.lhcTrackLink, the page's short-link codes, and the head script
//      that turns a /t/ or /p/ path the offline worker answered into the ?sb=
//      link the app reads
//   2. app/api/_lib/trackLinks.ts: the same codes, compiled with typescript --
//      the page and the server must agree on every link
//   3. lhcRecVideo: what the camera and the recorder are asked for
//   4. lhcRecAudio.defragMp4Av over fragmented MP4 videos made the way Safari
//      writes them (tools/fixtures/practice-video-frag*.mp4, made by ffmpeg
//      with empty_moov + default_base_moof): every sample's bytes where the new
//      tables say, the sync samples, the composition offsets, an edit list with
//      no length, a file cut short; and that the audio repair leaves a video
//      alone. Checked by hand with ffmpeg on 2026-12-15: packets and decoded
//      frames identical before and after, B-frames and all.
//   5. Practice Tracks: a video take's path, its save, the import's refusals,
//      the row, the player, the camera page
//   6. the playlist: the message -- the songs listed, one short link to the
//      songbook's every recording (2026-12-16) -- the codes picked, and a link
//      opened in Practice Tracks with its takes ticked
//   7. public/sw.js: a short link is left to the network
//   8. the server: /t/ and /p/ send a person on and give WhatsApp the tags;
//      /api/og?tr= draws the tracks
//
// USAGE
//   node tools/practice-video-playlist-harness.js
//   node tools/practice-video-playlist-harness.js path/to/Index.html [--root <dir>]
//   node tools/practice-video-playlist-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: pointed at master before this
// change, every check that says the feature is there must fail.
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const ri = args.indexOf('--root');
const ROOT = ri >= 0 ? path.resolve(args[ri + 1]) : path.join(__dirname, '..');
const INDEX = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--root') || path.join(ROOT, 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const REPO = path.join(__dirname, '..');

let ts = null;
try { ts = require('typescript'); } catch (e) {
  try { ts = require(path.join(REPO, '../../../node_modules/typescript')); } catch (e2) { ts = null; }
}

let failures = 0, passes = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN); }
function section(t) { console.log('\n' + t); }
function tryRun(fn) { try { return fn(); } catch (e) { return undefined; } }

// ---------------------------------------------------------------- slicing
function between(start, endRe, from) {
  const a = SRC.indexOf(start, from || 0);
  if (a < 0) return '';
  endRe.lastIndex = a + start.length;
  const m = endRe.exec(SRC);
  return m ? SRC.slice(a, m.index + m[0].length) : '';
}
// A WO function: from "  function name(" to the next "  }" at its own indent.
function fn(name) {
  const re = new RegExp('\\n  function ' + name.replace(/\$/g, '\\$') + '\\(');
  const m = re.exec(SRC);
  if (!m) return '';
  const end = /\r?\n  \}\r?\n/g;
  end.lastIndex = m.index + 1;
  const e = end.exec(SRC);
  return e ? SRC.slice(m.index + 1, e.index + e[0].length) : '';
}
function objectOf(start) { return between(start, /\r?\n\};\r?\n/g); }

// The page's lhcRecAudio and lhcRecVideo, in a stub window.
function recModules(o) {
  o = o || {};
  const window = { navigator: o.navigator || {} };
  const nav = window.navigator;
  const code = objectOf('window.lhcRecAudio = {') + '\n' + objectOf('window.lhcRecVideo = {');
  try { new Function('window', 'navigator', 'Blob', code)(window, nav, o.Blob || global.Blob); } catch (e) { return {}; }
  return window;
}

// ---------------------------------------------------------------- 1. the codes, on the page
section('1. The short links, as the page writes and reads them');
const headScript = between('var L = window.lhcTrackLink = {', /\}\)\(\);\r?\n  <\/script>/g);
fixPresent('the page has its short-link codes, read before anything else reads the address',
  headScript && SRC.indexOf('window.lhcTrackLink') < SRC.indexOf('function at(n)'));
function pageCodec(loc, hist) {
  const window = {};
  const code = '(function () {\n var B64 = \'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_\';\n var ID = /^[A-Za-z0-9_.:-]{1,120}$/;\n' + headScript.replace(/\}\)\(\);\r?\n  <\/script>$/, '})();');
  try { new Function('window', 'location', 'history', code)(window, loc || { pathname: '/', hash: '' }, hist || {}); } catch (e) { return null; }
  return window.lhcTrackLink || null;
}
const PL = pageCodec();
const UUIDS = ['6f0e12ab-cdef-4123-8456-789abcdef012', '00000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-bfff-ffffffffffff', '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d'];
if (PL) {
  check('a service\'s songbook is a letter and its number in base 36', [PL.book('order-order_1795792766858'), PL.unbook(PL.book('order-order_1795792766858'))], ['o' + (1795792766858).toString(36), 'order-order_1795792766858']);
  check('a standalone songbook too', PL.unbook(PL.book('sb-sb_1793111455571')), 'sb-sb_1793111455571');
  check('any other id is carried as it is', [PL.book('order-standalone.x:1'), PL.unbook('Ostandalone.x:1')], ['Ostandalone.x:1', 'order-standalone.x:1']);
  check('nothing else is a songbook', [PL.book('order-'), PL.book('bad'), PL.unbook('o'), PL.unbook('x1'), PL.unbook('o0')], ['', '', '', '', '']);
  const codes = UUIDS.map(PL.take);
  check('a take is six letters', codes.map((c) => c.length), [6, 6, 6, 6]);
  check('...and its range holds it', UUIDS.map((u, i) => { const r = PL.range(codes[i]); return !!r && r[0] <= u && u <= r[1]; }), [true, true, true, true]);
  check('the range of the first take, exactly', PL.range(codes[0]), ['6f0e12ab-c000-0000-0000-000000000000', '6f0e12ab-cfff-ffff-ffff-ffffffffffff']);
  check('a code that is not six letters stands for nothing', [PL.range('abc'), PL.range('abc!ef'), PL.take('not-a-uuid')], [null, null, '']);
  const book = PL.book('order-order_1795792766858');
  check('a /t/ path is one take', PL.path('/t/' + book + '~' + codes[0]), { kind: 't', book: 'order-order_1795792766858', takes: [codes[0]] });
  check('a /p/ path is a list, in its order', PL.path('/p/' + book + '~' + codes[1] + codes[0]), { kind: 'p', book: 'order-order_1795792766858', takes: [codes[1], codes[0]] });
  check('...a /t/ path of two takes, or none, is nothing', [PL.path('/t/' + book + '~' + codes[0] + codes[1]), PL.path('/t/' + book + '~'), PL.path('/x/' + book + '~' + codes[0])], [null, null, null]);
  check('...sixty takes at most', [!!PL.path('/p/' + book + '~' + codes[0].repeat(60)), PL.path('/p/' + book + '~' + codes[0].repeat(61))], [true, null]);
  // 2026-12-16: "No need to give individual song links ... The link will take them to the full recording."
  fixPresent('a /p/ path with no takes is the songbook\'s every recording', JSON.stringify(PL.path('/p/' + book)) === JSON.stringify({ kind: 'p', book: 'order-order_1795792766858', takes: [] }));
  check('...which the app reads as sbPlay=all; a /t/ path needs its take', [PL.query(PL.path('/p/' + book) || { kind: 'p', book: 'x', takes: [] }), PL.path('/t/' + book)], ['?sb=order-order_1795792766858&sbPlay=all', null]);
  fixPresent('...made from the songbook alone, about forty characters', PL.bookUrl && PL.bookUrl('https://lhc-prep-tool.vercel.app/', 'order-order_1795792766858') === 'https://lhc-prep-tool.vercel.app/p/' + book && PL.bookUrl('https://lhc-prep-tool.vercel.app', 'order-order_1795792766858').length < 45);
  check('...none for a songbook with no code', PL.bookUrl ? PL.bookUrl('o', '') : '', '');
  check('what the app reads', [PL.query(PL.path('/t/' + book + '~' + codes[0])), PL.query(PL.path('/p/' + book + '~' + codes[0] + codes[1]))],
    ['?sb=order-order_1795792766858&sbTake=' + codes[0], '?sb=order-order_1795792766858&sbPlay=' + codes[0] + '.' + codes[1]]);
  check('a short link is made from the songbook and the takes', PL.url('https://lhc-prep-tool.vercel.app/', 'p', 'order-order_1795792766858', [UUIDS[0], UUIDS[1]]),
    'https://lhc-prep-tool.vercel.app/p/' + book + '~' + codes[0] + codes[1]);
  check('...and is short', PL.url('https://lhc-prep-tool.vercel.app', 't', 'order-order_1795792766858', [UUIDS[0]]).length < 60, true);
  check('...none when the songbook or a take has no code', [PL.url('o', 't', '', [UUIDS[0]]), PL.url('o', 't', 'order-order_1', ['x'])], ['', '']);
  // The address read before anything else: a path the offline worker answered.
  let to = null;
  pageCodec({ pathname: '/p/' + book + '~' + codes[0] + codes[1], hash: '' }, { replaceState: (a, b, u) => { to = u; } });
  check('a /p/ page the worker answered from its copy becomes the ?sb= link', to, '/?sb=order-order_1795792766858&sbPlay=' + codes[0] + '.' + codes[1]);
  to = null;
  pageCodec({ pathname: '/', hash: '' }, { replaceState: (a, b, u) => { to = u; } });
  check('...and any other address is left alone', to, null);
}

// ---------------------------------------------------------------- 2. the codes, on the server
section('2. The server writes the same codes');
const cache = {};
function loadTs(file, stubs) {
  if (!ts || !fs.existsSync(file)) return null;
  const key = file + '|' + Object.keys(stubs || {}).join(',');
  if (cache[key]) return cache[key];
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const req = (r) => {
    if (stubs && Object.prototype.hasOwnProperty.call(stubs, r)) return stubs[r];
    if (r.startsWith('.')) { const got = loadTs(path.resolve(path.dirname(file), r) + '.ts', stubs); if (!got) throw new Error('missing ' + r); return got; }
    return require(r);
  };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
  cache[key] = mod.exports;
  return mod.exports;
}
class FakeResponse {
  constructor(body, init) { this.body = body; this.init = init || {}; }
  static redirect(url, status) { const r = new FakeResponse(null, { status }); r.redirect = String(url); return r; }
}
const NEXT_SERVER = { NextResponse: FakeResponse, NextRequest: function () {} };
const TL = loadTs(path.join(ROOT, 'app/api/_lib/trackLinks.ts'), { 'next/server': NEXT_SERVER });
fixPresent('app/api/_lib/trackLinks.ts is there', !!TL);
if (TL && PL) {
  const ids = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  for (let i = 0; i < 300; i++) {
    let h = '';
    while (h.length < 32) h += (rnd() % 16).toString(16);
    ids.push(h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20));
  }
  check('300 takes: the page and the server give each the same code', ids.every((u) => PL.take(u) === TL.takeCode(u)), true);
  check('...and the same range for it', ids.every((u) => JSON.stringify(PL.range(PL.take(u))) === JSON.stringify(TL.takeRange(TL.takeCode(u)))), true);
  const books = ['order-order_1795792766858', 'sb-sb_1793111455571', 'order-standalone.x:1', 'sb-abc', 'order-order_0012', 'nope'];
  check('every songbook: the same code both ways', books.map((b) => [PL.book(b) === TL.bookCode(b), PL.unbook(PL.book(b)) === TL.unbook(TL.bookCode(b))]), books.map(() => [true, true]));
  const c = TL.bookCode('order-order_1795792766858') + '~' + TL.takeCode(ids[0]) + TL.takeCode(ids[1]);
  check('a playlist link read by the server', [TL.parseTrack('p', c).takes.length, TL.appQuery(TL.parseTrack('p', c))], [2, PL.query(PL.path('/p/' + c))]);
  check('...and the picture\'s own name for it reads back', TL.parseTr(TL.trOf(TL.parseTrack('p', c))).code, c);
  const bk = TL.bookCode('order-order_1795792766858'), one = TL.takeCode(ids[0]);
  check('...sixty takes at most, as the page', [!!TL.parseTrack('p', bk + '~' + one.repeat(60)), TL.parseTrack('p', bk + '~' + one.repeat(61))], [true, null]);
  fixPresent('the songbook\'s every recording: /p/<book>, read as the page reads it', !!TL.parseTrack('p', bk) && TL.parseTrack('p', bk).takes.length === 0 && TL.appQuery(TL.parseTrack('p', bk)) === PL.query(PL.path('/p/' + bk)) && TL.parseTrack('t', bk) === null);
  check('...its order id as song_recordings holds it', TL.bookOrderId ? [TL.bookOrderId('order-order_1795792766858'), TL.bookOrderId('sb-sb_1793111455571'), TL.bookOrderId('nope')] : null, ['order_1795792766858', 'standalone_sb_1793111455571', '']);
  if (TL.songsOf) {
    const so = TL.songsOf([
      { id: '1', song_id: 'a', duration_sec: 60, storage_path: 'practice-recordings/a/general__1.webm' },
      { id: '2', song_id: 'b', duration_sec: 30, storage_path: 'practice-recordings/b/video/general__2.mp4' },
      { id: '3', song_id: 'a', duration_sec: 75, storage_path: 'practice-recordings/a/melody__3.webm' },
      { id: '4', song_id: 'c', duration_sec: 10, storage_path: 'practice-recordings/c/general__4.webm' }],
      { a: 'Silent Night', b: 'The First Noel', c: 'Gone From The Book' }, ['The First Noel', 'Silent Night']);
    check('a songbook\'s recordings by song, in sung order, a song it no longer sings last', so, [
      { song: 'The First Noel', n: 1, dur: '0:30', video: true }, { song: 'Silent Night', n: 2, dur: '2:15', video: false }, { song: 'Gone From The Book', n: 1, dur: '0:10', video: false }]);
  } else fixPresent('songsOf is there', false);
  // Two takes whose ids share their first nine digits: the newest is the one meant.
  const twin = ids[0].slice(0, 10) + 'f' + ids[0].slice(11);
  const picked = TL.pickRows([{ id: ids[0], song_id: 'a', created_at: '2026-12-01T10:00:00Z' }, { id: twin, song_id: 'b', created_at: '2026-12-14T10:00:00Z' }], [one]);
  check('...a code two takes share stands for the newer', picked.map((r) => r.id), [twin]);
}

// ---------------------------------------------------------------- 3. the camera
section('3. What the camera and the recorder are asked for');
const RM = recModules();
const V = RM.lhcRecVideo;
fixPresent('window.lhcRecVideo is there', !!V);
if (V) {
  check('the camera: front by default, the back when asked, 720p at 30 frames at most', [V.constraints().facingMode.ideal, V.constraints('environment').facingMode.ideal, V.constraints().width.ideal, V.constraints().frameRate.max], ['user', 'environment', 1280, 30]);
  const all = () => true;
  check('the recorder: VP8 and Opus first, at 1 Mbps and 128 kbps', V.options(all, false), { videoBitsPerSecond: 1000000, audioBitsPerSecond: 128000, mimeType: 'video/webm;codecs=vp8,opus' });
  check('...on Apple, H.264 and AAC in MP4 first', V.options(all, true).mimeType, 'video/mp4;codecs=avc1.42E01E,mp4a.40.2');
  check('...the first a browser has', V.options((t) => t === 'video/webm', false).mimeType, 'video/webm');
  // A phone that keeps a noise filter on: the camera's microphone is asked
  // once more for music (as a take's is, gotcha 152). Settled before done().
  const asked = [];
  const track = { getSettings: () => ({ noiseSuppression: true, echoCancellation: false }), applyConstraints: (c) => { asked.push(c); return Promise.resolve(); } };
  const stream = { getAudioTracks: () => [track], getVideoTracks: () => [] };
  const camNav = { mediaDevices: { getSupportedConstraints: () => ({ noiseSuppression: true, echoCancellation: true, autoGainControl: true }), getUserMedia: (c) => { asked.push(c); return Promise.resolve(stream); } } };
  const VC = recModules({ navigator: camNav }).lhcRecVideo;
  CAM_ASK = VC ? Promise.resolve(VC.open('environment')).then((got) => {
    check('the camera is asked for the back camera and music from the microphone, together', !!asked[0] && [asked[0].video.facingMode.ideal, asked[0].audio.noiseSuppression], ['environment', false]);
    check('...a microphone that kept a noise filter on is asked once more, and the stream kept', [asked.length, !!asked[1] && asked[1].noiseSuppression, got === stream], [2, false, true]);
  }, () => check('the camera opens with a stub that answers', false, true)) : null;
  check('about five minutes fit, and a recording stops itself under 50 MB', [V.minutesLeft(0), V.STOP_AT < V.CAP, V.CAP], [5, true, 50 * 1024 * 1024]);
  check('a video take is known by its folder', [V.isPath('practice-recordings/s1/video/general__1.webm'), V.isPath('practice-recordings/s1/general__1.webm'), V.isPath('practice-recordings/s1/video/x.mp4?t=1')], [true, false, true]);
  check('its extension from its type, else its name', [V.ext('video/webm;codecs=vp8'), V.ext('video/mp4'), V.ext('video/quicktime'), V.ext('', 'clip.M4V'), V.ext('', 'x')], ['webm', 'mp4', 'mov', 'm4v', 'webm']);
  check('a file is a video by its type or its name', [V.isFile({ type: 'video/mp4', name: 'a' }), V.isFile({ type: '', name: 'a.MOV' }), V.isFile({ type: 'audio/mp4', name: 'a.m4a' })], [true, true, false]);
  check('the camera asks for music from the microphone, as a take does', /var want = A\.constraints\(sup\), cam = V\.constraints\(facing\);/.test(objectOf('window.lhcRecVideo = {')), true);
}

// ---------------------------------------------------------------- 4. the MP4 repair
section('4. A video an iPhone recorded is made whole');
const A = RM.lhcRecAudio;
fixPresent('lhcRecAudio.defragMp4Av is there', !!(A && A.defragMp4Av));
const u32 = (b, p) => b[p] * 16777216 + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
function kids(b, s, e) { const o = []; let p = s; while (p + 8 <= e) { const z = u32(b, p); if (z < 8) break; o.push({ t: String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]), off: p, size: z }); p += z; } return o; }
const find = (l, t) => l.find((x) => x.t === t);
const inner = (b, x, h) => kids(b, x.off + (h || 8), x.off + x.size);
// Every sample's bytes, track by track, from a fragmented file (these
// fixtures: default-base-is-moof, sizes in the trun or the tfhd).
function fragSamples(b) {
  const out = {};
  kids(b, 0, b.length).filter((x) => x.t === 'moof').forEach((mf) => {
    inner(b, mf).filter((x) => x.t === 'traf').forEach((tf) => {
      const tk = inner(b, tf), tfhd = find(tk, 'tfhd'), fl = u32(b, tfhd.off + 8) & 0xffffff;
      let q = tfhd.off + 12; const id = u32(b, q); q += 4;
      if (fl & 1) q += 8; if (fl & 2) q += 4;
      let dSize = 0; if (fl & 8) q += 4; if (fl & 0x10) { dSize = u32(b, q); q += 4; }
      tk.filter((x) => x.t === 'trun').forEach((tr) => {
        const rf = u32(b, tr.off + 8) & 0xffffff, n = u32(b, tr.off + 12); let p = tr.off + 16, pos = mf.off;
        if (rf & 1) { pos = mf.off + u32(b, p); p += 4; } if (rf & 4) p += 4;
        for (let s = 0; s < n; s++) {
          let sz = dSize; if (rf & 0x100) p += 4; if (rf & 0x200) { sz = u32(b, p); p += 4; } if (rf & 0x400) p += 4; if (rf & 0x800) p += 4;
          if (pos + sz > b.length) return;
          (out[id] = out[id] || []).push(Buffer.from(b.subarray(pos, pos + sz)).toString('hex'));
          pos += sz;
        }
      });
    });
  });
  return out;
}
// ...and from a plain one, by its tables.
function plainSamples(b) {
  const out = {}, info = {};
  const moov = find(kids(b, 0, b.length), 'moov');
  inner(b, moov).filter((x) => x.t === 'trak').forEach((trak) => {
    const tk = inner(b, trak), id = u32(b, find(tk, 'tkhd').off + 20);
    const stbl = find(inner(b, find(inner(b, find(inner(b, find(tk, 'mdia')), 'minf')), 'stbl')), 'stbl') || find(inner(b, find(inner(b, find(tk, 'mdia')), 'minf')), 'stbl');
    const st = inner(b, stbl);
    const sz = find(st, 'stsz'), sc = find(st, 'stsc'), co = find(st, 'stco');
    const fixed = u32(b, sz.off + 12), n = u32(b, sz.off + 16);
    const sizes = []; for (let i = 0; i < n; i++) sizes.push(fixed || u32(b, sz.off + 20 + 4 * i));
    const offs = []; for (let i = 0; i < u32(b, co.off + 12); i++) offs.push(u32(b, co.off + 16 + 4 * i));
    const runs = []; for (let i = 0; i < u32(b, sc.off + 12); i++) runs.push([u32(b, sc.off + 16 + 12 * i), u32(b, sc.off + 20 + 12 * i)]);
    let k = 0; const list = [];
    offs.forEach((o, ci) => {
      let per = 0; runs.forEach((r) => { if (ci + 1 >= r[0]) per = r[1]; });
      let pos = o; for (let j = 0; j < per; j++) { list.push(Buffer.from(b.subarray(pos, pos + sizes[k])).toString('hex')); pos += sizes[k]; k++; }
    });
    out[id] = list;
    info[id] = { stss: !!find(st, 'stss'), ctts: !!find(st, 'ctts'), mdhdDur: u32(b, find(inner(b, find(tk, 'mdia')), 'mdhd').off + 24), edts: find(tk, 'edts') };
  });
  return { out, info, mvex: !!find(inner(b, moov), 'mvex') };
}
// An edit list put into one track the way Safari writes one: no length, a media time.
function withElst(b, trackAt, mt) {
  const top = kids(b, 0, b.length), moov = find(top, 'moov');
  const trak = inner(b, moov).filter((x) => x.t === 'trak')[trackAt], tkhd = find(inner(b, trak), 'tkhd');
  const elst = Buffer.alloc(28); elst.writeUInt32BE(28, 0); elst.write('elst', 4, 'latin1'); elst.writeUInt32BE(1, 12); elst.writeInt32BE(mt, 20); elst.writeUInt32BE(0x10000, 24);
  const edts = Buffer.concat([Buffer.from([0, 0, 0, 36]), Buffer.from('edts', 'latin1'), elst]);
  const at = tkhd.off + tkhd.size, nb = Buffer.concat([Buffer.from(b.subarray(0, at)), edts, Buffer.from(b.subarray(at))]);
  nb.writeUInt32BE(trak.size + 36, trak.off); nb.writeUInt32BE(moov.size + 36, moov.off);
  return new Uint8Array(nb);
}
if (A && A.defragMp4Av) {
  ['practice-video-frag.mp4', 'practice-video-frag-bframes.mp4'].forEach((f) => {
    const b = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', f)));
    const w = A.defragMp4Av(b);
    check(f + ': made whole, two tracks, its length the file\'s', !!w && [A.mp4Fragmented(w.bytes), w.tracks, Math.abs(w.secs - 3.02) < 0.06], [false, 2, true]);
    if (!w) return;
    const before = fragSamples(b), after = plainSamples(w.bytes);
    check(f + ': every sample of each track, the same bytes in the same order', Object.keys(before).map((id) => [before[id].length, before[id].join('') === (after.out[id] || []).join('')]), [[90, true], [142, true]]);
    check(f + ': no fragments\' header left (mvex)', after.mvex, false);
    check(f + ': the video track says which samples are sync, the sound none', [after.info[1].stss, after.info[2].stss], [true, false]);
    if (/bframes/.test(f)) check(f + ': its composition offsets are kept (ctts)', after.info[1].ctts, true);
    else check(f + ': no composition offsets where there were none', after.info[1].ctts, false);
  });
  const base = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'practice-video-frag.mp4')));
  const el = A.defragMp4Av(withElst(base, 1, 1024));
  if (el) {
    const sound = plainSamples(el.bytes).info[2].edts;
    const seg = sound ? u32(el.bytes, sound.off + 8 + 8 + 8) : -1, mt = sound ? u32(el.bytes, sound.off + 8 + 8 + 12) : -1;
    check('an edit list Safari left with no length is given the track\'s, less what it skips', [seg, mt], [Math.round((145024 - 1024) * 1000 / 48000), 1024]);
  } else check('an edit list Safari left with no length is given the track\'s', null, 'made whole');
  const cut = A.defragMp4Av(base.subarray(0, 20000));
  check('a video cut short keeps what is whole', !!cut && [cut.tracks, plainSamples(cut.bytes).out[1].length > 0], [2, true]);
  check('...and keeps none of what is cut', !!cut && Object.entries(plainSamples(cut.bytes).out).every(([id, l]) => l.every((h, i) => h === fragSamples(base)[id][i])), true);
  check('the audio repair leaves a video alone (it is the AV one\'s)', A.defragMp4(base), null);
  const mute = fs.readFileSync(path.join(REPO, 'tools/fixtures/practice-video-frag-noaudio.mp4'));
  const mw = A.defragMp4Av(new Uint8Array(mute));
  check('a video with no sound (one track) is the AV repair\'s too, and says it is a video', [A.defragMp4(new Uint8Array(mute)), !!mw && mw.tracks, !!mw && mw.video, !!mw && plainSamples(mw.bytes).out[1].length], [null, 1, true, 45]);
  check('...and a video made whole plays as a video on an Apple device', (SRC.match(/type: w\.video \? 'video\/mp4' : 'audio\/mp4'/g) || []).length, 1);
  check('not fragmented, or nothing: left as it is', [A.defragMp4Av(A.defragMp4Av(base).bytes), A.defragMp4Av(new Uint8Array(0))], [null, null]);
  check('a recording is made whole before it goes up (finish)', /var whole = A\.defragMp4\(u8\) \|\| A\.defragMp4Av\(u8\);/.test(SRC), true);
  check('...and a stored one on an Apple device', (SRC.match(/A\.mp4Fragmented\(u8\) \? \(A\.defragMp4\(u8\) \|\| A\.defragMp4Av\(u8\)\) : null/g) || []).length, 2);
  check('a video take is not read whole before it plays (up to 50 MB)', /if \(window\.lhcRecVideo && window\.lhcRecVideo\.isPath\(path\)\) return false;\r?\n    return window\.lhcRecAudio\._apple\(\)/.test(SRC), true);
}

// ---------------------------------------------------------------- 5. Practice Tracks
section('5. Practice Tracks: record a video, import one, play it');
const prac = fn('_sbmPracticeHtml');
// 2026-12-16: every song of the songbook in Practice Tracks, each with its own ways to add a take.
const plSong = fn('_sbmPlSongHtml');
const addAt = ['Record a take</button>', 'Record video</button>', 'Import audio</button>', 'Import video</button>'].map((t) => plSong.indexOf(t));
fixPresent('Record video beside Record a take, Import video beside Import audio, on each song', addAt.every((x, i) => x > 0 && (!i || x > addAt[i - 1]))
  && /var f = \{ rec: sbmRecord, vid: sbmRecordVideo, imp: sbmImport, impv: sbmImportVideo \}\[what\];/.test(fn('sbmPlAdd')));
fixPresent('...and a playlist on WhatsApp', /onclick="WO\.sbmShareTracks\(\)"/.test(prac));
fixPresent('a video take shows over the player', /id="sbmPlayerScreen"/.test(prac));
const saveSrc = fn('_sbSaveVideoTake');
function saveRun(opts) {
  opts = opts || {};
  const log = { uploads: [], removed: [], inserts: [], painted: 0, loaded: null };
  const sup = {
    storage: { from: () => ({
      upload: async (p, blob, o) => { log.uploads.push({ p, type: o.contentType, upsert: o.upsert }); return opts.uploadFail ? { error: { message: 'too big' } } : { data: {} }; },
      remove: async (l) => { log.removed.push(...l); return {}; },
    }) },
    from: () => ({ insert: (row) => { log.inserts.push(row); return { select: async () => (opts.insertFail ? { error: { message: 'refused' } } : { data: [Object.assign({ id: 'new-1' }, row)] }) }; } }),
  };
  const win = recModules();
  win._supabase = sup;
  const recs = { lib_a: [{ id: 'v0', storage_path: 'practice-recordings/lib_a/video/general__1.webm' }] };
  const run = new Function('window', '_sbmRecs', '_sbmSong', '_sbBaseSongId', '_sbmRecSlug', '_sbmRecTok', '_sbRecCatLabel', '_sbRecOrderNow', '_sbmPracBucket', '_sbmLoad', '_sbmPaintPractice', '_sbmRecRefresh', '_sbSongHasChoir', '_sbVoiceRowsFor', 'document', 'LHC_SUPABASE_BUCKET', '_sbmIsVideo',
    saveSrc + '\nreturn _sbSaveVideoTake;')(win, recs, () => ({ id: 'e1', songId: 'lib_a' }), (s) => s.songId || s.id, (k) => String(k || '').toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'general',
    (p) => { const m = /\/([a-z0-9-]+)__\d+\.[a-z0-9]+$/.exec(p || ''); return m ? m[1] : 'general'; }, (c) => ({ general: opts.label || 'General', melody: 'Melody' })[c] || c, () => 'order_9',
    () => 'general', (r) => { log.loaded = r.id; }, () => { log.painted++; }, () => {}, () => false, () => [], { getElementById: () => ({}) }, 'Liturgy Files',
    (r) => win.lhcRecVideo.isPath(r && r.storage_path));
  return { run, log, recs };
}
if (saveSrc) {
  (async () => {
    let t = saveRun();
    const row = await t.run({ id: 'e1', songId: 'lib_a' }, { size: 1000, type: 'video/webm' }, 12.345, 'general', '').catch((e) => e);
    check('a video is stored under the song\'s video folder, as a video, never over another', [/^practice-recordings\/lib_a\/video\/general__\d+\.webm$/.test(t.log.uploads[0].p), t.log.uploads[0].type, t.log.uploads[0].upsert], [true, 'video/webm', false]);
    check('...named for its slot and counted among that slot\'s videos', [t.log.inserts[0].name, t.log.inserts[0].order_id, t.log.inserts[0].duration_sec], ['General video 2', 'order_9', 12.35]);
    check('...read back, put first and into the player', [row && row.id, t.recs.lib_a[0].id, t.log.loaded], ['new-1', 'new-1', 'new-1']);
    t = saveRun({ insertFail: true });
    const e1 = await t.run({ id: 'e1', songId: 'lib_a' }, { size: 1000, type: 'video/mp4', name: 'Guitar run.mp4' }, 3, 'melody', 'Guitar run.mp4').catch((e) => e);
    check('a row that did not land takes its file out again', [e1 instanceof Error, t.log.removed.length, /\/video\/melody__\d+\.mp4$/.test(t.log.removed[0] || '')], [true, 1, true]);
    check('...an import keeps its name, without the extension', t.log.inserts[0].name, 'Guitar run');
    t = saveRun({ label: 'General recording' });
    await t.run({ id: 'e1', songId: 'lib_a' }, { size: 10, type: 'video/webm' }, 1, 'general', '');
    check('...a recorded one is "General video 2", never "General recording video 2"', t.log.inserts[0].name, 'General video 2');
    t = saveRun();
    const e2 = await t.run({ id: 'e1', songId: 'lib_a' }, { size: 51 * 1024 * 1024, type: 'video/mp4' }, 3, 'general', '').catch((e) => e);
    check('over 50 MB is refused before anything goes up', [e2 instanceof Error, t.log.uploads.length], [true, 0]);
    t = saveRun({ uploadFail: true });
    const e3 = await t.run({ id: 'e1', songId: 'lib_a' }, { size: 10, type: 'video/webm' }, 1, 'general', '').catch((e) => e);
    check('an upload storage refused writes no row', [e3 instanceof Error, t.log.inserts.length, t.log.removed.length], [true, 0, 0]);
  })().then(rest5);
} else { fixPresent('_sbSaveVideoTake is there', false); rest5(); }

function rest5() {
  const prob = fn('_sbmVideoFileProblem');
  if (prob && V) {
    const run = new Function('window', prob + '\nreturn _sbmVideoFileProblem;')({ lhcRecVideo: V });
    check('an import: empty, not a video, or over 50 MB is turned away, saying why', [
      run({ size: 0, type: 'video/mp4' }), run({ size: 9, type: 'image/png', name: 'a.png' }),
      /50 MB at most\. Put a longer one on YouTube or Google Drive/.test(run({ size: 60 * 1024 * 1024, type: 'video/mp4', name: 'a.mp4' })), run({ size: 9, type: 'video/mp4' })],
      ['That file is empty', 'That does not look like a video file', true, '']);
  } else fixPresent('_sbmVideoFileProblem is there', false);
  const row = fn('_sbmRecRowHtml');
  fixPresent('a video take\'s row says Video', /var vid = _sbmIsVideo\(r\)[^]*sbm-rec__vid[^]*Video<\/span>/.test(row));
  // The cutter is in a take's menu (2026-12-16: play, stop and delete on the row).
  fixPresent('...and the row offers no cutter', !!row && !/sbm-rec__cut/.test(row));
  fixPresent('...nor in its menu, nor by the cutter itself', /r\.line_id == null && !_sbmIsVideo\(r\) \?/.test(fn('sbmRecMenu')) && /if \(_sbmIsVideo\(h\.rec\)\) \{ showToast\('A video is not cut into takes'/.test(fn('sbmCut')));
  fixPresent('moving a video keeps it in the video folder', /var vdir = _sbmIsVideo\(rec\) \? 'video\/' : '';\r?\n    var next = 'practice-recordings\/' \+ rec\.song_id \+ '\/' \+ vdir \+ cat/.test(fn('sbmRecMoveTo')));
  fixPresent('the player plays a video take in a video element, in the page', /var audio = reuse \|\| \(vid \? document\.createElement\('video'\) : new Audio\(\)\);/.test(fn('_sbmAudioFor')) && /audio\.setAttribute\('playsinline', ''\)/.test(fn('_sbmAudioFor')));
  fixPresent('...shown over the player, and taken off for a take that is not one', /var vel = \(p && p\.video\) \? p\.audio : null;[^]*scr\.hidden = !vel;/.test(fn('_sbmPaintPlayer')));
  const cam = fn('sbmRecordVideo') + fn('sbmCamToggle') + fn('_sbmCamStop') + fn('sbmCamClose') + fn('_sbmCamSave');
  fixPresent('the camera page: the camera, the slot, one button, the front camera mirrored', /<video id="sbmCamLive" class="sbm-cam__live is-front" autoplay muted playsinline>/.test(cam) && /id="sbmCamSlot"/.test(cam));
  fixPresent('...a recording stops itself before 50 MB', /if \(C\.bytes >= V\.STOP_AT && mr\.state === 'recording'\) \{ C\.capped = true; _sbmCamStop\(\); \}/.test(cam));
  fixPresent('...the screen kept on while it records, let go when it stops', /A\.keepAwake\(true\)/.test(cam) && /window\.lhcRecAudio\.keepAwake\(false\)/.test(cam));
  fixPresent('...it cannot be closed while it records, unless forced', /if \(C && C\.mr && C\.mr\.state === 'recording' && force !== true\) return;/.test(cam));
  fixPresent('...a save that fails keeps the video, to try again or keep', /WO\.sbmCamRetry\(\)[^]*WO\.sbmCamDownload\(\)/.test(cam));
  const why = fn('_sbmCamWhy');
  if (why) {
    const w = new Function(why + '\nreturn _sbmCamWhy;')();
    check('why the camera did not start, in words', [/not allowed/.test(w({ name: 'NotAllowedError' })), w({ name: 'NotFoundError' }), /in use by another app/.test(w({ name: 'NotReadableError' }))], [true, 'No camera was found on this device.', true]);
  }
  fixPresent('Practice Tracks\' Escape stands back for the camera page', /if \(document\.getElementById\('sbmCam'\)\) return;/.test(fn('_sbmPracKey')));
  rest6();
}

// ---------------------------------------------------------------- 6. the playlist
function rest6() {
  section('6. The playlist: picked, written, and opened');
  const msgSrc = fn('_sbTracksMessage');
  fixPresent('the message is written', !!msgSrc);
  if (msgSrc) {
    const msg = new Function(msgSrc + '\nreturn _sbTracksMessage;')();
    const songs = [{ song: 'Mary\'s Boy Child', n: 3 }, { song: 'O Come All Ye Faithful', n: 1 }];
    const m = msg({ book: 'Service - 25 Dec 2026', link: 'https://x/p/oA', songs });
    const lines = m.split('\n');
    // 2026-12-16, the long link circled: "Shorter link ... Just list the songs."
    check('the songbook, then one short link: the songbook\'s every recording', lines.slice(0, 2), ['*Practice tracks — Service - 25 Dec 2026*', 'Play them all: https://x/p/oA']);
    check('...then the songs, numbered, each with how many recordings, and no link of its own', lines.slice(3, 5), ['1. Mary\'s Boy Child · 3 recordings', '2. O Come All Ye Faithful · 1 recording']);
    check('...one link in the whole message', (m.match(/https?:\/\//g) || []).length, 1);
    check('...short: under 300 characters for a songbook of five songs (the first version sent 2,500)', msg({ book: 'Service - 24 Dec 2026', link: 'https://lhc-prep-tool.vercel.app/p/omxfjgp1o', songs: [1, 2, 3, 4, 5].map((i) => ({ song: 'Song number ' + i, n: 2 })) }).length < 300, true);
    check('nothing outside the Basic Multilingual Plane (gotcha 68)', /[\uD800-\uDFFF]/.test(m), false);
  }
  const who = fn('_sbmTakeWho');
  if (who) {
    const run = new Function('_sbmTakePartLabel', '_sbmTakeWhere', who + '\nreturn _sbmTakeWho;')((r) => r.p, (r) => r.w);
    check('who sang a take and where: the part unless everyone, then its section or line', [
      run({ p: 'General', line_id: null, section: null, w: '' }), run({ p: 'Everyone', section: 'Verse 1', w: 'Verse 1 (whole section)' }),
      run({ p: 'Melody', line_id: 7, w: '1st CHORUS, Line 3' }), run({ p: 'Instrument 1', line_id: null, section: null, w: 'x' }), run({ p: 'All', line_id: 3, w: 'Chorus, Line 3' })],
      ['', 'Verse 1', 'Melody, 1st CHORUS, Line 3', 'Instrument 1', 'Chorus, Line 3']);
  } else fixPresent('_sbmTakeWho is there', false);
  const pick = fn('_sbmPickCode');
  if (pick && PL) {
    const run = new Function('window', pick + '\nreturn _sbmPickCode;')({ lhcTrackLink: PL });
    const a = '6f0e12ab-c111-4123-8456-789abcdef012', b2 = '6f0e12ab-c222-4123-8456-789abcdef012';
    const rows = [{ id: a, song_id: 'other', created_at: '2026-12-01' }, { id: b2, song_id: 'mine', created_at: '2026-11-01' }, { id: UUIDS[3], song_id: 'mine', created_at: '2026-10-01' }];
    check('a code stands for a take of this songbook first, then the newest', [run(rows, PL.take(a), { mine: 1 }).id, run(rows, PL.take(a), {}).id], [b2, a]);
    check('...an id for itself', run(rows, UUIDS[3].toUpperCase(), {}).id, UUIDS[3]);
    check('...and nothing for a code no take has', run(rows, 'AAAAAA', {}), null);
  } else fixPresent('_sbmPickCode is there', false);
  const by = fn('_sbmTakesByCode');
  if (by && PL) {
    let orSeen = null;
    const sup = { from: () => ({ select: () => ({ or: (s) => { orSeen = s; return Promise.resolve({ data: [] }); } }) }) };
    const run = new Function('window', by + '\nreturn _sbmTakesByCode;')({ _supabase: sup, lhcTrackLink: PL });
    run([PL.take(UUIDS[0]), UUIDS[1], 'nonsense!']).then(() => {
      const r = PL.range(PL.take(UUIDS[0]));
      check('every code read at once: a range for a short code, the id for an id, nothing for the rest', orSeen, 'and(id.gte.' + r[0] + ',id.lte.' + r[1] + '),id.eq.' + UUIDS[1]);
      rest6b();
    });
  } else { fixPresent('_sbmTakesByCode is there', false); rest6b(); }
}
function rest6b() {
  const open = fn('_sbmOpenTracksPlaylist');
  if (open && PL) {
    const rows = [
      { id: UUIDS[0], song_id: 'lib_a', created_at: '2026-12-01' },
      { id: UUIDS[3], song_id: 'lib_b', created_at: '2026-12-02' },
    ];
    const order = [UUIDS[0], UUIDS[1], UUIDS[3]];
    const mk = () => {
      const S = { off: { x: true }, open: {}, cue: false };
      const log = { practice: 0, painted: 0, toasts: [] };
      const env = { S: S, log: log };
      env.run = new Function('window', 'sbmPractice', '_sbmPlState', '_sbmPlLoad', '_sbmTakesByCode', '_sbmPickCode', '_sbmBookBases', '_sbmPlOrder', '_sbmPlGroups', '_sbmPaintPractice', 'showToast',
        'var _sbmPl = null;\n' + open + '\nreturn function(spec) { _sbmPl = arguments[1]; return _sbmOpenTracksPlaylist(spec); };')(
        { lhcTrackLink: PL }, () => { log.practice++; }, () => S, async () => true, async () => rows,
        new Function('window', fn('_sbmPickCode') + '\nreturn _sbmPickCode;')({ lhcTrackLink: PL }),
        () => ({ lib_a: 1, lib_b: 1 }), () => order,
        () => [{ base: 'lib_a', takes: [{ id: UUIDS[0] }, { id: UUIDS[1] }] }, { base: 'lib_b', takes: [{ id: UUIDS[3] }] }],
        () => { log.painted++; }, (t) => { log.toasts.push(t); });
      return env;
    };
    const a = mk();
    a.run('all', a.S).then((ok) => {
      check('the songbook\'s link opens Practice Tracks with every recording ticked and Play all pulsing', [ok, a.log.practice, Object.keys(a.S.off).length, a.S.cue], [true, 1, 0, true]);
      check('...and says to press Play all: no browser lets a page start sound by itself', a.log.toasts, ['Press Play all to listen']);
      const b = mk();
      return b.run(PL.take(UUIDS[3]), b.S).then((ok2) => {
        check('a first-version link (its takes\' codes) opens with only those ticked, and their songs open', [ok2, Object.keys(b.S.off).sort(), b.S.open], [true, [UUIDS[0], UUIDS[1]].sort(), { lib_b: true }]);
      });
    }).then(rest6c, (e) => { console.log('  FAIL the link threw: ' + (e && e.stack)); failures++; rest6c(); });
  } else { fixPresent('_sbmOpenTracksPlaylist is there', false); rest6c(); }
}
function rest6c() {
  fixPresent('the deep link reads sbPlay and plays it once a song is drawn', /window\.__DEEPLINK_SBPLAY   = p\.get\('sbPlay'\)/.test(SRC) && /if \(_deepSbPlay\) window\.__sbmPlayPending = _deepSbPlay;/.test(SRC) && /setTimeout\(function\(\) \{ _sbmOpenTracksPlaylist\(_pendPlay\); \}, 300\);/.test(SRC));
  fixPresent('a take\'s link may name it by its code', /return _sbmTakesByCode\(\[id\]\)\.then\(function\(rows\) \{\r?\n      var rec = _sbmPickCode\(rows, id, _sbmBookBases\(\)\);/.test(fn('_sbmOpenTake')));
  fixPresent('one take shared on its own goes with its short link', /book: book, link: _sbTakeShortUrl\(song, r\)/.test(SRC));
  const share = fn('sbmShareTracks') + fn('_sbmTracksText') + fn('_sbTracksBookUrl');
  fixPresent('Share sends the songs and the songbook\'s link at once, from the tap (a window opened after a wait is blocked)', /if \(S\.loaded\) \{\r?\n\s+var m = _sbmTracksText\(\);[^]*window\.open\(window\.lhcWhatsAppUrl\(m\.text\)/.test(share));
  fixPresent('...read first, then a sheet with its own Send, when the recordings are not read yet', /_sbmPlLoad\(\)\.then\(function\(\) \{[^]*WO\.sbmCloseSheet\(\);WO\.sbmShareTracks\(\)/.test(share));
  fixPresent('...the link is /p/<book>, the long one only when the songbook has no code', /L\.bookUrl\(_sbTrackOrigin\(\), _sbTrackBookKey\(\)\)[^]*_sbShareUrl\(\) \+ '&sbPlay=all'/.test(share));
  const pl = SRC.slice(SRC.indexOf('function buildEmbed(item)'), SRC.indexOf('function _createYtPlayer'));
  fixPresent('the playlist player gives a practice take its file through lhcRecAudio.source', /\(item\.recPath \? '' : '<source src="'/.test(pl) && /window\.lhcRecAudio\.source\(me, item\.url, item\.recPath,/.test(pl));
  fixPresent('...a video plays in the page on an iPhone', /<video controls autoplay playsinline/.test(pl));
  fixPresent('...and a take refused a moment after the tap is ready, not passed over', /refused: function\(\) \{ if \(_idx === at\) \{ _plHint\(true\); showToast\('The track is ready: press play'\); \} \}/.test(pl));
  fixPresent('...and shares a practice playlist by its short link', /if \(_meta\.shareUrl\) \{[^]*'Play them all: ' \+ _meta\.shareUrl/.test(SRC));
  rest7();
}

// ---------------------------------------------------------------- 7. the offline worker
function rest7() {
  section('7. The offline worker leaves a short link to the network');
  const SW = fs.existsSync(path.join(ROOT, 'public/sw.js')) ? fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8') : '';
  const grab = (name) => { const m = SW.match(new RegExp('^function ' + name + '\\([^)]*\\) \\{[^]*?^\\}', 'm')); return m ? m[0] : ''; };
  const consts = (SW.match(/^var (?:SUPA_HOST|ASSET_HOSTS) = [^;]*;$/gm) || []).join('\n');
  let route = null;
  try { route = new Function(consts + '\n' + grab('_swOrigin') + '\n' + grab('_swRoute') + '\nreturn _swRoute;')(); } catch (e) { route = null; }
  if (route) {
    const O = 'https://lhc-prep-tool.vercel.app';
    check('a /t/ or /p/ page is the network\'s (its redirect), not the shell', [route(O + '/t/oabc~AAAAAA', 'GET', true, O), route(O + '/p/oabc~AAAAAABBBBBB/', 'GET', true, O)], [null, null]);
    check('...every other page is still the shell', [route(O + '/?sb=order-x&sbPlay=A', 'GET', true, O), route(O + '/', 'GET', true, O), route(O + '/t/', 'GET', true, O)], ['shell', 'shell', 'shell']);
  } else fixPresent('_swRoute can be run', false);
  rest8();
}

// ---------------------------------------------------------------- 8. the server
function rest8() {
  section('8. The server: a person sent on, WhatsApp given the tracks');
  if (!TL) { fixPresent('the server\'s short links are there', false); return done(); }
  const take1 = '6f0e12ab-c111-4123-8456-789abcdef012', take2 = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const ROWS = [
    { id: take1, song_id: 'lib_a', name: 'Melody take 2', storage_path: 'practice-recordings/lib_a/melody__1.webm', duration_sec: 192.4, created_at: '2026-12-10' },
    { id: take2, song_id: 'lib_b', name: 'Guitar run.mp4', storage_path: 'practice-recordings/lib_b/video/instrumental__1.mp4', duration_sec: 61, created_at: '2026-12-11' },
  ];
  const log = [];
  const rest = async (p) => {
    log.push(p);
    const d = decodeURIComponent(p);
    if (/^song_recordings\?/.test(d)) return ROWS.filter((r) => { const m = d.match(/id\.gte\.([0-9a-f-]+),id\.lte\.([0-9a-f-]+)/g) || []; return m.some((x) => { const [lo, hi] = x.replace(/id\.(gte|lte)\./g, '').split(','); return lo <= r.id && r.id <= hi; }); });
    if (/^songs\?/.test(d)) return [{ id: 'lib_a', title: 'Mary\'s Boy Child' }, { id: 'lib_b', title: 'O Come All Ye Faithful' }].filter((s) => d.indexOf('"' + s.id + '"') >= 0);
    if (/^orders\?/.test(d)) return /id=eq\.order_1795792766858/.test(d) ? [{ id: 'order_1795792766858', title: 'Service - 25 Dec 2026' }] : [];
    if (/^order_items\?/.test(d)) return [{ id: 'e2', item_type: 'song', source_id: 'lib_b', title: 'O Come All Ye Faithful', sort_order: 1 }, { id: 'e1', item_type: 'song', source_id: 'lib_a', title: 'Mary\'s Boy Child', sort_order: 2 }];
    return [];
  };
  // The songbook's every recording (/p/<book>): read by its order id.
  const restAll = async (p) => {
    const d = decodeURIComponent(p);
    if (/^song_recordings\?/.test(d)) return /order_id=eq\.order_1795792766858/.test(d) ? ROWS : [];
    return rest(p);
  };
  const book = TL.bookCode('order-order_1795792766858');
  const pcode = book + '~' + TL.takeCode(take1) + TL.takeCode(take2);
  const req = (u, ua) => ({ url: u, headers: { get: (k) => (/user-agent/i.test(k) ? ua : null) } });
  (async () => {
    let r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/p/' + pcode, 'Mozilla/5.0 Chrome/131'), 'p', pcode, rest);
    check('a person is sent on at once to the songbook, the list in sbPlay, with no database read', [r.redirect, log.length],
      ['https://lhc-prep-tool.vercel.app/?sb=order-order_1795792766858&sbPlay=' + TL.takeCode(take1) + '.' + TL.takeCode(take2), 0]);
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/t/' + book + '~' + TL.takeCode(take1), 'Mozilla/5.0'), 't', book + '~' + TL.takeCode(take1), rest);
    check('...one take, in sbTake', r.redirect, 'https://lhc-prep-tool.vercel.app/?sb=order-order_1795792766858&sbTake=' + TL.takeCode(take1));
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/p/' + book, 'Mozilla/5.0'), 'p', book, rest);
    check('...the songbook\'s every recording, in sbPlay=all', r.redirect, 'https://lhc-prep-tool.vercel.app/?sb=order-order_1795792766858&sbPlay=all');
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/p/' + book, 'WhatsApp/2.24'), 'p', book, restAll);
    const bh = r.body || '';
    const btag = (p) => { const m = new RegExp('<meta property="' + p + '" content="([^"]*)">').exec(bh); return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"') : null; };
    check('...and WhatsApp is told the songbook and its songs, in sung order', [btag('og:title'), btag('og:description')],
      ['Practice tracks — Service - 25 Dec 2026', '2 recordings of 2 songs: O Come All Ye Faithful, Mary\'s Boy Child. Tap to play them in the Songbook.']);
    check('...its picture named by the songbook alone', /\/api\/og\?tr=p\.o[0-9a-z]+&v=[0-9a-z]+$/.test(btag('og:image') || ''), true);
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/p/junk', 'Mozilla/5.0'), 'p', 'junk', rest);
    check('...a link that names nothing goes to the app', r.redirect, 'https://lhc-prep-tool.vercel.app/');
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/p/' + pcode, 'WhatsApp/2.24.25.78 A'), 'p', pcode, rest);
    const html = r.body || '';
    const tag = (p) => { const m = new RegExp('<meta property="' + p + '" content="([^"]*)">').exec(html); return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"') : null; };
    check('WhatsApp is given the tags: the service and the tracks by song', [tag('og:title'), tag('og:description')],
      ['Practice tracks — Service - 25 Dec 2026', '2 tracks: Mary\'s Boy Child, O Come All Ye Faithful. Tap to play them in the Songbook, one after another.']);
    check('...a picture of them, by the link\'s own name, its version in it', /^https:\/\/lhc-prep-tool\.vercel\.app\/api\/og\?tr=p\.[^&]+&v=[0-9a-z]+$/.test(tag('og:image') || ''), true);
    check('...the short link is the page\'s own, and it is never cached for a person', [tag('og:url'), (r.init.headers || {})['Cache-Control']], ['https://lhc-prep-tool.vercel.app/p/' + pcode, 'private, no-store']);
    r = await TL.trackRoute(req('https://lhc-prep-tool.vercel.app/t/' + book + '~' + TL.takeCode(take2), 'WhatsApp/2'), 't', book + '~' + TL.takeCode(take2), rest);
    check('one take: its song, a video said so, and the take\'s name without its extension', [/<meta property="og:title" content="O Come All Ye Faithful — practice video">/.test(r.body), /Guitar run · 1:01 · Service - 25 Dec 2026/.test(r.body)], [true, true]);
    // The picture
    const drawn = [];
    class FakeImage { constructor(el, opts) { this.el = el; this.opts = opts; drawn.push(this); } }
    const OG = loadTs(path.join(ROOT, 'app/api/og/route.ts'), { 'next/server': NEXT_SERVER, 'next/og': { ImageResponse: FakeImage } });
    const C = loadTs(path.join(ROOT, 'app/api/_lib/previewCards.ts'), { 'next/server': NEXT_SERVER });
    if (OG && C && C.tracksCard) {
      const was = global.fetch;
      global.fetch = async (u) => {
        const m = /\/rest\/v1\/(.*)$/.exec(String(u));
        if (m) return { ok: true, status: 200, json: async () => rest(m[1]), headers: { get: () => 'application/json' } };
        return { ok: false, status: 404, headers: { get: () => '' }, text: async () => '' };
      };
      try {
        const img = await OG.GET({ url: 'https://lhc-prep-tool.vercel.app/api/og?tr=' + TL.trOf(TL.parseTrack('p', pcode)) + '&v=1' });
        const texts = C.textsOf(img.el);
        check('/api/og?tr= draws the tracks: the title, the service, each song numbered', ['Practice tracks', 'Service - 25 Dec 2026', '1', 'Mary\'s Boy Child', '2', 'O Come All Ye Faithful'].every((t) => texts.indexOf(t) >= 0), true);
        check('...each its take and its length', [texts.indexOf('Melody take 2  ·  3:12') >= 0, texts.indexOf('Guitar run  ·  1:01') >= 0], [true, true]);
        check('...kept a day for that version', img.opts.headers['Cache-Control'], 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
        const many = { kind: 'p', book: 'B', tracks: Array.from({ length: 30 }, (x, i) => ({ song: 'Song ' + (i + 1), take: 'Take 1', dur: '3:00', video: false })) };
        const t2 = C.textsOf(C.tracksCard(many, 1080, 1350, {}));
        const shown = t2.filter((t) => /^Song \d+$/.test(t)).length;
        check('a long list is cut to what fits, and says how many more', [shown > 3 && shown < 30, t2.indexOf('+ ' + (30 - shown) + ' more tracks') >= 0], [true, true]);
        global.fetch = async (u) => {
          const m = /\/rest\/v1\/(.*)$/.exec(String(u));
          if (m) return { ok: true, status: 200, json: async () => restAll(m[1]), headers: { get: () => 'application/json' } };
          return { ok: false, status: 404, headers: { get: () => '' }, text: async () => '' };
        };
        const allImg = await OG.GET({ url: 'https://lhc-prep-tool.vercel.app/api/og?tr=p.' + book + '&v=1' });
        const at = C.textsOf(allImg.el);
        check('the songbook\'s picture lists its songs in sung order, each with how many recordings', [at.indexOf('O Come All Ye Faithful') >= 0 && at.indexOf('O Come All Ye Faithful') < at.indexOf('Mary\'s Boy Child'), at.indexOf('1 recording  ·  1:01') >= 0], [true, true]);
        const bad = await OG.GET({ url: 'https://lhc-prep-tool.vercel.app/api/og?tr=p.' + book + '~AAAAAA' });
        check('tracks that cannot be read draw the app\'s card, asked for again soon', [C.textsOf(bad.el).indexOf('LHC Worship Prep') >= 0, bad.opts.headers['Cache-Control']], [true, 'public, max-age=60, s-maxage=60']);
      } finally { global.fetch = was; }
    } else fixPresent('/api/og draws practice tracks', false);
    const routes = ['t', 'p'].map((k) => { const f = path.join(ROOT, 'app/' + k + '/[code]/route.ts'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; });
    fixPresent('/t/[code] and /p/[code] are routes, each through trackRoute', routes.every((s, i) => new RegExp("return trackRoute\\(req, '" + ['t', 'p'][i] + "', code\\);").test(s)));
    done();
  })().catch((e) => { console.log('  FAIL the server checks threw: ' + (e && e.stack)); failures++; done(); });
}

var CAM_ASK = null;
function done() {
  Promise.resolve(CAM_ASK).then(() => {
    console.log('\n' + passes + ' passed, ' + failures + ' failed');
    process.exit(failures ? 1 : 0);
  });
}
