'use strict';
// Harness for takes recorded without a connection (gotcha 166).
//
// WHY THIS EXISTS
// "How will the users be able to record if suddenly the app goes offline and
// then comes back online?" (the operator, 2026-12-15). Recording needs no
// network; the upload at Stop does, and a take whose upload did not go
// through was gone with an error toast: "Could not save the take" from a
// line or a section, "Upload failed" from the Record sheet.
//
// Now such a take is kept on the device (window.lhcTakeWait, IndexedDB),
// listed as "Waiting to upload" -- played from the device, sent now, saved as
// a file, deleted -- and sent by itself when the connection is back: once,
// by one window, numbered among the takes there are when it goes up, with
// the ordinary save's rules (the row read back, a file no row names taken
// out again).
//
// Everything here runs the page's own code against stand-ins: a Supabase that
// can be told to fail each step, a store in memory in place of IndexedDB, and
// a lock shared between two "windows". Nothing touches the network.
//
// USAGE
//   node tools/offline-takes-harness.js
//   node tools/offline-takes-harness.js path/to/file.html
//   node tools/offline-takes-harness.js <old file> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT, and
// is meant to be pointed at pre-fix source.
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
const WAITSRC = sliceFrom(/^window\.lhcTakeWait = \{/);
const VOICEREC = sliceFrom(/^window\.lhcVoiceRec = \{/);

// ------------------------------------------------------------- stand-ins
// A Supabase whose every step can be told to fail.
function supa(o) {
  o = o || {};
  const s = { uploads: [], removed: [], inserts: [], rows: (o.rows || []).slice(), next: 100 };
  s.storage = { from: () => ({
    upload: (p, blob, opts) => {
      s.uploads.push(p);
      if (o.uploadThrows) return Promise.reject(new TypeError('Load failed'));
      if (o.uploadExists) return Promise.resolve({ error: { message: 'The resource already exists', statusCode: '409' } });
      if (o.uploadError) return Promise.resolve({ error: { message: o.uploadError } });
      return Promise.resolve({ data: { path: p }, error: null });
    },
    remove: (paths) => { s.removed.push(...paths); return Promise.resolve({ error: null }); },
    getPublicUrl: (p) => ({ data: { publicUrl: 'https://x.supabase.co/storage/v1/object/public/Liturgy%20Files/' + p } })
  }) };
  s.from = () => ({
    select: () => ({ eq: (k, v) => Promise.resolve(o.readFails ? { error: { message: 'read failed' } } : { data: s.rows.filter(r => r.song_id === v), error: null }) }),
    insert: (ins) => {
      s.inserts.push(ins);
      const out = { select: () => {
        if (o.insertError) return Promise.resolve({ error: { message: o.insertError } });
        const row = Object.assign({ id: 'r' + (s.next++), created_at: '2026-12-15T10:00:00Z' }, ins);
        s.rows.push(row);
        return Promise.resolve({ data: [row], error: null });
      } };
      out.then = (a, b) => out.select().then(a, b);
      return out;
    }
  });
  return s;
}
// A store in memory where IndexedDB would be, shared by the windows given it.
function memStore(fail) {
  const m = new Map();
  return {
    m,
    all: () => Promise.resolve([...m.values()]),
    get: (id) => Promise.resolve(m.get(id)),
    put: (r) => fail ? Promise.reject(new Error('QuotaExceededError')) : (m.set(r.id, r), Promise.resolve()),
    del: (id) => (m.delete(id), Promise.resolve())
  };
}
// Web Locks, one registry shared by the windows given it.
function locks() {
  const held = new Set();
  return { request: (name, opts, fn) => {
    if (held.has(name)) return Promise.resolve(fn(null));
    held.add(name);
    return Promise.resolve().then(() => fn({ name })).then(r => { held.delete(name); return r; }, e => { held.delete(name); throw e; });
  } };
}
function makeWindow(o) {
  o = o || {};
  const ls = {}, toasts = [], clicks = [];
  const w = {
    __SBM_PREVIEW: !!o.preview, _supabase: o.sb === undefined ? supa() : o.sb, toasts, clicks,
    LHC_Net: { offline: () => !!o.offline },
    lhcAskDelete: () => Promise.resolve(o.askYes !== false),
    lhcVoiceLines: { _esc: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;') },
    _ls: {}, addEventListener(t, f) { (this._ls[t] = this._ls[t] || []).push(f); },
    dispatchEvent(e) { (this._ls[e.type] || []).forEach(f => f(e)); return true; }
  };
  w.document = { visibilityState: 'visible', addEventListener() {}, body: { appendChild() {}, removeChild() {} },
    createElement: () => ({ style: {}, click() { clicks.push({ href: this.href, download: this.download }); } }) };
  w.localStorage = { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } };
  w.navigator = { locks: o.locks || undefined };
  w.showToast = (m, t) => toasts.push([t, m]);
  return w;
}
function loadWait(w, store) {
  if (!WAITSRC) return null;
  const W = tryRun(() => new Function('window', 'indexedDB', 'showToast', 'LHC_SUPABASE_BUCKET', 'navigator', 'localStorage', 'document', 'LHC_Net', 'CustomEvent',
    WAITSRC + '\nreturn window.lhcTakeWait;')(w, {}, w.showToast, 'Liturgy Files', w.navigator, w.localStorage, w.document, w.LHC_Net,
    class { constructor(t, i) { this.type = t; this.detail = (i || {}).detail; } }));
  if (W && store) W._store = store;
  return W || null;
}
function loadVoice(w) {
  if (!VOICEREC) return null;
  return tryRun(() => new Function('window', 'showToast', 'LHC_SUPABASE_BUCKET', 'LHC_Net', 'CustomEvent', 'console', 'Audio',
    VOICEREC + '\nreturn window.lhcVoiceRec;')(w, w.showToast, 'Liturgy Files', w.LHC_Net,
    class { constructor(t, i) { this.type = t; this.detail = (i || {}).detail; } }, { log() {}, warn() {}, error() {} },
    class { constructor() { this.srcSet = []; this.ls = {}; } set src(v) { this._s = v; this.srcSet.push(v); } get src() { return this._s; }
            addEventListener() {} play() { return Promise.resolve(); } pause() {} })) || null;
}
// A page that holds a recorder: nothing on it but what a test asks for.
function rootStub(extra) {
  return Object.assign({ __vlRecSong: 's1', isConnected: true, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] }, extra || {});
}
const AUDIO = new Blob([Uint8Array.from([0, 0, 0, 32, 102, 116, 121, 112, 77, 52, 65, 32, 7, 7, 7, 7])], { type: 'audio/mp4' });

(async () => {
  section('1. A take whose upload does not go through is kept on the device');
  fixPresent('window.lhcTakeWait is there', !!WAITSRC);
  {
    const w = makeWindow({ sb: supa({ uploadThrows: true }) });
    w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) { R.orderId = () => 'order_9'; tryRun(() => R._save(rootStub(), 's1', 'L1', 'women', AUDIO, 12.345, null, 'Women', null)); }
    await settle(10);
    const k = w.lhcTakeWait && w.lhcTakeWait._list[0];
    fixPresent('the network failing at upload: the take is kept, not lost', !!k);
    fixPresent('  with what its row needs: song, line, part, name, length, service', !!k && k.songId === 's1' && k.lineId === 'L1' && k.section === null &&
      k.slot === 'women' && k.name === 'Women take 1' && k.secs === 12.345 && k.orderId === 'order_9');
    fixPresent('  its file type, and the path chosen now', !!k && k.mime === 'audio/mp4' && k.ext === 'm4a' && /^practice-recordings\/s1\/women__\d+\.m4a$/.test(k.path));
    fixPresent('  and every byte of it', !!k && Buffer.from(k.buf).equals(Buffer.from(await AUDIO.arrayBuffer())));
    fixPresent('  said: kept, and uploading by itself later', w.toasts.some(t => /kept on this device/i.test(t[1]) && /uploads by itself/.test(t[1])) && !w.toasts.some(t => t[0] === 'error'));
  }
  {
    const sb = supa();
    const w = makeWindow({ sb, offline: true });
    w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) tryRun(() => R._save(rootStub(), 's1', 'L1', 'women', AUDIO, 3, null, 'Women', null));
    await settle(10);
    fixPresent('stopped with no connection: kept at once, no upload tried', !!(w.lhcTakeWait && w.lhcTakeWait._list.length === 1) && sb.uploads.length === 0);
  }
  {
    const sb = supa({ insertError: 'permission denied' });
    const w = makeWindow({ sb });
    w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) tryRun(() => R._save(rootStub(), 's1', null, 'general', AUDIO, 30, null, '', 'Verse 1'));
    await settle(10);
    const k = w.lhcTakeWait && w.lhcTakeWait._list[0];
    fixPresent('the row refused: the file taken out again, and the take kept', sb.removed.length === 1 && !!k && k.section === 'Verse 1' && k.lineId === null);
  }
  {
    const w = makeWindow({ sb: null });
    w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) tryRun(() => R._save(rootStub(), 's1', null, 'general', AUDIO, 30, null, '', null));
    await settle(10);
    const k = w.lhcTakeWait && w.lhcTakeWait._list[0];
    fixPresent('with no database library at all (an offline load): kept, as a run-through', !!k && k.whole === true && k.slot === 'draft' && /\/draft__\d+\./.test(k.path));
  }
  {
    const w = makeWindow({ sb: supa({ uploadThrows: true }), preview: true });
    w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) tryRun(() => R._save(rootStub(), 's1', 'L1', 'women', AUDIO, 3, null, 'Women', null));
    await settle(10);
    fixPresent('the desk\'s phone preview keeps nothing and saves no file (gotcha 33)', !!w.lhcTakeWait && w.lhcTakeWait._list.length === 0 && w.clicks.length === 0 && w.toasts.some(t => t[0] === 'error'));
  }
  {
    const w = makeWindow({ sb: supa({ uploadThrows: true }) });
    w.lhcTakeWait = loadWait(w, memStore(true));
    const R = w.lhcVoiceRec = loadVoice(w);
    if (R) tryRun(() => R._save(rootStub(), 's1', 'L1', 'women', AUDIO, 3, null, 'Women', null));
    await settle(20);
    fixPresent('a device that cannot keep it hands it over as a file instead', w.clicks.length === 1 && w.clicks[0].download === 'Women take 1.m4a');
  }
  {
    // The Record sheet's save.
    const body = fnSrc('_sbSaveRecording');
    const sb = supa({ uploadError: 'Failed to fetch' });
    const w = makeWindow({ sb });
    w.lhcTakeWait = loadWait(w, memStore());
    w.lhcVoiceRec = { _ext: () => 'webm' };
    const status = [];
    if (body) tryRun(() => new Function('window', 'showToast', 'LHC_SUPABASE_BUCKET', 'LHC_Net', 'document', '_sbRecCurrentSongId', '_sbOwnRecCount', 'currentOrderData', '_sbRecCatLabel', 'sbShowRecStatus', 'sbLoadRecordings',
      body + '\nreturn _sbSaveRecording;')(w, w.showToast, 'Liturgy Files', w.LHC_Net, { getElementById: () => ({ value: 'instrument-2' }) }, 's1', () => 4, { id: 'order_3' },
      () => 'Piano', (m, t) => status.push([t, m]), () => {})(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 40, null));
    await settle(10);
    const k = w.lhcTakeWait && w.lhcTakeWait._list[0];
    fixPresent('the Record sheet\'s take whose upload failed is kept too', !!k && k.kind === 'sheet' && k.slot === 'instrument-2' && k.catLabel === 'Piano' && k.orderId === 'order_3' && k.name === 'Piano take 5');
    fixPresent('  and its panel says so, not "Upload failed"', status.some(s => /Kept on this device/.test(s[1])) && !status.some(s => /Upload failed/.test(s[1])));
  }

  section('2. A take waiting is listed as "Waiting to upload", and plays from the device');
  {
    const w = makeWindow({ sb: null });
    const W = w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    if (W && R) {
      await W.keep({ kind: 'voice', songId: 's1', lineId: 'L1', slot: 'women', part: 'women', partName: 'Women', secs: 3, ext: 'm4a', path: 'practice-recordings/s1/women__1.m4a', name: 'Women take 1' }, AUDIO);
      await W.keep({ kind: 'voice', songId: 's1', lineId: null, section: 'Verse 1', slot: 'general', secs: 9, ext: 'm4a', path: 'practice-recordings/s1/general__2.m4a', name: 'All take 1' }, AUDIO);
    }
    const line = R ? tryRun(() => R._takesFor('s1', 'L1')) || [] : [];
    const drafts = R ? tryRun(() => R._draftsFor('s1')) || [] : [];
    fixPresent('a line\'s takes include the one waiting, marked', line.length === 1 && line[0].__waiting === true && /^wait:/.test(line[0].id));
    fixPresent('a section\'s, the same', drafts.length === 1 && drafts[0].section === 'Verse 1' && drafts[0].__waiting === true);
    // The line's badge.
    const cls = new Set(); let title = '', n = '';
    const badge = { classList: { toggle: (c, on) => on ? cls.add(c) : cls.delete(c) }, querySelector: () => ({ set textContent(v) { n = v; } }),
      set title(v) { title = v; }, setAttribute() {} };
    const slot = { innerHTML: '' };
    const root = rootStub({ querySelector: (s) => /vl-rec-list\[data-rec-line="L1"\]/.test(s) ? badge : /data-rec-takes="L1"/.test(s) ? slot : null });
    if (R) tryRun(() => R.paint(root, 'L1'));
    fixPresent('its badge counts it, is marked, and says it is waiting', n === '1' && cls.has('has-waiting') && /1 waiting to upload/.test(title));
    const html = R && R._waitRowHtml ? R._waitRowHtml(line[0], false) : '';
    fixPresent('in the line\'s list: "Waiting to upload", with Retry, Save to this device and Delete',
      /Waiting to upload/.test(html) && /data-pop-act="retry"/.test(html) && /data-pop-act="save"/.test(html) && /data-pop-act="del"/.test(html));
    fixPresent('  and no rename or WhatsApp until it is up', !!html && !/data-pop-act="rename"/.test(html) && !/data-pop-act="share"/.test(html));
    // Played from the device, with no database at all.
    const made = [];
    if (R) {
      const A = class { constructor() { made.push(this); this.srcSet = []; } set src(v) { this._s = v; this.srcSet.push(v); } get src() { return this._s; } addEventListener() {} play() { return Promise.resolve(); } pause() {} };
      const R2 = tryRun(() => new Function('window', 'showToast', 'LHC_SUPABASE_BUCKET', 'LHC_Net', 'CustomEvent', 'Audio', VOICEREC + '\nreturn window.lhcVoiceRec;')(
        Object.assign(w, { lhcVoiceRec: undefined }), w.showToast, 'Liturgy Files', w.LHC_Net, class {}, A));
      if (R2) { R2.paintAll = () => {}; R2._tickList = () => {}; tryRun(() => R2.play(root, line[0].id, line[0].storage_path)); }
    }
    fixPresent('it plays from this device, never the bucket, with no connection at all', made.length === 1 && /^blob:/.test(made[0].src) && !made[0].srcSet.some(s => /supabase/.test(s)));
    // Practice Tracks.
    const pieces = ['_sbmRecsWith', '_sbmWaitRowHtml', '_sbmRecRowHtml'].map(fnSrc);
    const PT = pieces.every(Boolean) ? tryRun(() => new Function('window', '_sbmRecs', 'escapeHtml', 'escapeJsArg', '_sbmTakeTitle', '_sbmTakeSub', '_sbFmtDur', '_sbmTakeLit',
      pieces.join('\n') + '\nreturn { all: _sbmRecsWith, row: _sbmRecRowHtml };')(w, { s1: [{ id: 'r1', name: 'General recording take 1', storage_path: 'practice-recordings/s1/general__1.webm' }] },
      s => String(s), s => String(s), r => r.name, () => 'Women', s => '0:0' + s, null)) : null;
    const all = PT ? PT.all('s1') : [];
    fixPresent('Practice Tracks lists the waiting takes first, then those uploaded', all.length === 3 && all[0].__waiting && all[1].__waiting && all[2].id === 'r1');
    const row = PT && all[0] ? PT.row(all[0], {}, all, null) : '';
    fixPresent('  its row says "Waiting to upload", with Retry, Save to this device and Delete',
      /sbm-rec--waiting/.test(row) && /Waiting to upload/.test(row) && /WO\.sbmRecRetry\(/.test(row) && /WO\.sbmRecSaveFile\(/.test(row) && /WO\.sbmRecDelete\(/.test(row));
    fixPresent('  and no rename, WhatsApp or cut until it is up', !!row && !/sbmRecRenameStart|sbmRecShare|sbmCut/.test(row));
    // The player's audio for it.
    const af = fnSrc('_sbmAudioFor');
    const pmade = [];
    if (af) {
      const A = class { constructor() { pmade.push(this); this.srcSet = []; } set src(v) { this._s = v; this.srcSet.push(v); } get src() { return this._s; } addEventListener() {} };
      // _sbmWire (2026-12-16) wires the element's events once; a stand-in here.
      tryRun(() => new Function('window', 'Audio', 'LHC_SUPABASE_BUCKET', 'showToast', '_sbmPaintPlayer', '_sbmStopPlayer', '_sbmSource', '_sbmPlayer', '_sbmWire', af + '\n' + (fnSrc('_sbmIsVideo') || 'function _sbmIsVideo() { return false; }') + '\nreturn _sbmAudioFor;')(
        w, A, 'Liturgy Files', w.showToast, () => {}, () => {}, () => { throw new Error('asked the bucket'); }, null, () => {})(all[0], { id: 's1' }, 'auto'));
    }
    fixPresent('  and the player plays it from this device, offline', pmade.length === 1 && /^blob:/.test(pmade[0].src));
  }

  section('3. Sent when the connection is back: once, numbered then, by the ordinary rules');
  {
    // Kept as "Women take 2"; meanwhile another device saved a Women take 2.
    const sb = supa({ rows: [
      { id: 'a', song_id: 's1', line_id: 'L1', name: 'Women take 1', storage_path: 'practice-recordings/s1/women__1.webm' },
      { id: 'b', song_id: 's1', line_id: 'L1', name: 'Women take 2', storage_path: 'practice-recordings/s1/women__2.webm' }] });
    const w = makeWindow({ sb });
    const W = w.lhcTakeWait = loadWait(w, memStore());
    const R = w.lhcVoiceRec = loadVoice(w);
    let k = null, uploaded = null;
    if (W) {
      k = await W.keep({ kind: 'voice', songId: 's1', lineId: 'L1', slot: 'women', part: 'women', partName: 'Women', secs: 3.21, orderId: 'order_9', ext: 'm4a', path: 'practice-recordings/s1/women__77.m4a', name: 'Women take 2' }, AUDIO);
      if (R) { R._takes.s1 = { L1: [] }; tryRun(() => R.bind(rootStub(), 's1')); }
      w.addEventListener('lhc:take-uploaded', e => { uploaded = e.detail; });
      await tryRun(() => W.send(k.id));
    }
    const ins = sb.inserts[0];
    fixPresent('numbered among the takes there are when it goes up: Women take 3', !!ins && ins.name === 'Women take 3');
    fixPresent('  under the path chosen when it was sung, with its service and length', !!ins && ins.storage_path === 'practice-recordings/s1/women__77.m4a' && ins.order_id === 'order_9' && ins.duration_sec === 3.21 && ins.line_id === 'L1');
    fixPresent('  the row read back, the copy on the device let go', !!uploaded && !!uploaded.row && !!W && W._list.length === 0);
    fixPresent('  and the line\'s takes have the new row', !!R && !!R._takes.s1 && (R._takes.s1.L1 || []).some(r => r.name === 'Women take 3'));
  }
  {
    // Two windows, one lock, both sending at once.
    const sb = supa(), store = memStore(), L = locks();
    const w1 = makeWindow({ sb, locks: L }), w2 = makeWindow({ sb, locks: L });
    const W1 = loadWait(w1, store), W2 = loadWait(w2, store);
    if (W1 && W2) {
      await W1.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'webm', path: 'practice-recordings/s1/draft__5.webm', name: 'Run-through 1' }, AUDIO);
      await W2.load();
      await Promise.all([W1.sendAll(), W2.sendAll(), W1.send(W1._list[0] ? W1._list[0].id : 'x')].map(p => Promise.resolve(p).catch(() => {})));
    }
    fixPresent('two windows sending at once: one upload, one row', sb.uploads.length === 1 && sb.inserts.length === 1 && sb.inserts[0].name === 'Run-through 1');
  }
  {
    // An earlier send landed, but the copy was not let go.
    const sb = supa({ rows: [{ id: 'z', song_id: 's1', line_id: null, name: 'Run-through 1', storage_path: 'practice-recordings/s1/draft__9.webm' }] });
    const w = makeWindow({ sb });
    const W = loadWait(w, memStore());
    if (W) {
      const k = await W.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'webm', path: 'practice-recordings/s1/draft__9.webm', name: 'Run-through 1' }, AUDIO);
      await tryRun(() => W.send(k.id));
    }
    fixPresent('a send that already landed is not sent twice', !!W && sb.uploads.length === 0 && sb.inserts.length === 0 && W._list.length === 0);
  }
  {
    // Its file there, its row not: the row is what is missing.
    const sb = supa({ uploadExists: true });
    const w = makeWindow({ sb });
    const W = loadWait(w, memStore());
    if (W) {
      const k = await W.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'webm', path: 'practice-recordings/s1/draft__3.webm', name: 'Run-through 1' }, AUDIO);
      await tryRun(() => W.send(k.id));
    }
    fixPresent('a file already there with no row: the row written, once', sb.inserts.length === 1 && !!W && W._list.length === 0);
  }
  {
    const sb = supa({ insertError: 'permission denied' });
    const w = makeWindow({ sb });
    const W = loadWait(w, memStore());
    let k = null;
    if (W) {
      k = await W.keep({ kind: 'voice', songId: 's1', lineId: 'L1', slot: 'men', part: 'men', secs: 5, ext: 'webm', path: 'practice-recordings/s1/men__4.webm', name: 'Men take 1' }, AUDIO);
      await Promise.resolve(W.send(k.id)).catch(() => {});
    }
    fixPresent('the row refused: the file taken out, the take still waiting, and why kept', sb.removed[0] === 'practice-recordings/s1/men__4.webm' &&
      !!W && W._list.length === 1 && W._list[0].tries === 1 && /permission denied/.test(W._list[0].lastError));
  }
  {
    const sb = supa();
    const w = makeWindow({ sb, offline: true });
    const W = loadWait(w, memStore());
    if (W) {
      await W.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'webm', path: 'practice-recordings/s1/draft__6.webm', name: 'Run-through 1' }, AUDIO);
      await W.sendAll();
    }
    fixPresent('still offline: nothing tried', !!W && sb.uploads.length === 0 && W._list.length === 1);
    if (W) {
      w.LHC_Net.offline = () => false;
      tryRun(() => W.init());
      w.dispatchEvent({ type: 'lhc:net', detail: { reachable: true } });
      await settle(200);   // no Web Locks here: the localStorage lease waits 60ms
    }
    fixPresent('the connection back (lhc:net): sent by itself', sb.inserts.length === 1 && !!W && W._list.length === 0 &&
      w.toasts.some(t => /recorded without a connection has uploaded/.test(t[1])));
  }
  {
    const w = makeWindow({ preview: true });
    const W = loadWait(w, memStore());
    fixPresent('the phone preview neither keeps nor sends', !!W && W.ok() === false && await W.sendAll() === 0);
  }

  section('4. Retry, Save to this device, Delete');
  {
    const sb = supa();
    const w = makeWindow({ sb });
    const W = loadWait(w, memStore());
    let k1 = null, k2 = null;
    if (W) {
      k1 = await W.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'm4a', path: 'practice-recordings/s1/draft__10.m4a', name: 'Run-through 1' }, AUDIO);
      k2 = await W.keep({ kind: 'voice', songId: 's1', lineId: 'L1', slot: 'women', secs: 5, ext: 'm4a', path: 'practice-recordings/s1/women__11.m4a', name: 'Women take 1' }, AUDIO);
      tryRun(() => W.download('wait:' + k2.id));
      await tryRun(() => W.retry('wait:' + k1.id));
    }
    fixPresent('Save to this device: the file, named for the take', w.clicks.length === 1 && w.clicks[0].download === 'Women take 1.m4a' && /^blob:/.test(w.clicks[0].href));
    fixPresent('Retry: sent now, and said', sb.inserts.length === 1 && w.toasts.some(t => t[1] === 'Take uploaded'));
    if (W) await W.askDelete('wait:' + k2.id);
    fixPresent('Delete: asked first, then gone from the device', !!W && W._list.length === 0 && w.toasts.some(t => t[1] === 'Take deleted'));
  }
  {
    const w = makeWindow({ askYes: false });
    const W = loadWait(w, memStore());
    if (W) {
      const k = await W.keep({ kind: 'voice', songId: 's1', lineId: null, whole: true, slot: 'draft', secs: 5, ext: 'm4a', path: 'p/x__1.m4a', name: 'Run-through 1' }, AUDIO);
      await W.askDelete(k.id);
    }
    fixPresent('  and kept when the answer is no', !!W && W._list.length === 1);
  }

  section('5. Wired in');
  fixPresent('the app reads and sends what waits as it opens', /if \(window\.lhcTakeWait\) lhcTakeWait\.init\(\);/.test(SRC));
  fixPresent('a line\'s list draws a waiting take as one', /if \(t\.__waiting\) return R\._waitRowHtml\(t, on\);/.test(VOICEREC || ''));
  fixPresent('a line\'s list sends and saves a waiting take', /act === 'retry'\) \{ if \(window\.lhcTakeWait\) window\.lhcTakeWait\.retry\(/.test(SRC) && /act === 'save'\) \{ if \(!window\.lhcTakeWait \|\| !window\.lhcTakeWait\.download\(/.test(SRC));
  fixPresent('Practice Tracks deletes a waiting take from the device', /if \(h\.rec\.__waiting\) \{[^]{0,200}window\.lhcTakeWait\.askDelete\(id\)/.test(fnSrc('sbmRecDelete') || ''));
  {
    // Practice Tracks takes the sent row at once (a read after may fail).
    const recs = { s1: [{ id: 'r1' }] };
    const lsn = /window\.addEventListener\('lhc:take-uploaded', function\(ev\) \{[^]*?\n    \}\);/.exec(SRC.replace(/\r/g, ''));
    if (lsn) tryRun(() => new Function('window', '_sbmRecs', lsn[0])({ addEventListener: (t, f) => {
      f({ detail: { songId: 's1', row: { id: 'r9' } } }); f({ detail: { songId: 's1', row: { id: 'r9' } } }); } }, recs));
    fixPresent('Practice Tracks takes the sent take\'s row at once, once', recs.s1.length === 2 && recs.s1[0].id === 'r9');
    const order = /W\._drop\(rec\.id\);[^]{0,200}lhc:take-uploaded[^]{0,200}W\._tell\(rec\.songId\);/.test(WAITSRC || '');
    fixPresent('  handed over before the lists are told to redraw', order);
  }
  fixPresent('Practice Tracks is drawn again when a take is kept, sent or deleted', /window\.addEventListener\('lhc:takes-waiting', function\(ev\) \{[^]{0,500}_sbmPaintPractice\(song\)/.test(SRC));
  check('a take on an Apple device is still made whole before it is kept or sent (#603)',
    /A\.finish\(chunks, [^]{0,120}\.then\(function\(f\) \{\r?\n\s*R\._save\(root, songId, lineId, part, f\.blob, f\.secs/.test(SRC) && /\.then\(function\(f\) \{ _sbSaveRecording\(f\.blob, f\.secs\); \}\);/.test(SRC), true);
  fixPresent('nothing waits in the service worker (gotcha 88)', !/lhc-waiting-takes|lhcTakeWait/.test(fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8')) && !!WAITSRC);

  console.log('\n' + passes + ' passed, ' + failures + ' failed' + (EXPECT_BROKEN ? ' (--expect-broken)' : ''));
  process.exit(failures ? 1 : 0);
})();
