'use strict';
// Regression harness: a presentation in the shared folder can be ADDED to a
// section, whatever its file is called.
//
// WHY THIS EXISTS
// The operator could not add "2026-12-13 Joy LHC Dr Chong Siaw Foong.pptx" to
// the sermon section of the 13 Dec order. The file was in Storage (4.9 MB,
// HTTP 200), the shared index had its row, the Media Tray showed its tile and
// the Add Presentation window listed it. Tapping it did nothing.
//
// The cause was one `substring(0, 40)`. A tray record's name is not only a
// label: `_lcdExpandDocIntoSection` builds the `File` handed to
// `addSlidesFromFiles` out of it, and EVERY decision after that reads the
// extension -- which folder the file is uploaded to, whether a conversion is
// started at all, which local branch renders it. That name is 43 characters,
// so the stored name was "...Foong.p", `/\.(pptx?|ppt)$/` was false, and:
//
//   * `_convertAndRenderPptx` was never called -- no Google Slides, no PDF;
//   * the file was uploaded AGAIN as orders/documents/c_<hash>.p (verified on
//     live: another 4.9 MB object, referenced by nothing);
//   * `renderLocalSlides` ran on an empty deck, drawing nothing;
//   * and not one word was said about any of it.
//
// So this checks four things, by running the shipped code rather than matching
// it:
//   1. `_lhcShortName` shortens a name without eating its extension;
//   2. `_lcdDocFileName` gives a File a name the pipeline can read, borrowing
//      the extension back from the stored path for rows already saved wrong;
//   3. `addSlidesFromFiles` really does start a conversion for that name, and
//      uploads it to orders/presentations rather than orders/documents;
//   4. a file it can make no slides from says so instead of rendering nothing.
//
// HOW IT WORKS
// Real source text is sliced out of Index.html by brace balance and run. The
// stubs are passed to `new Function`, whose body is sloppy mode, so the sliced
// source keeps its own `var`s.
//
// USAGE
//   node tools/deck-filename-harness.js
//   node tools/deck-filename-harness.js path/to/file.html
//   node tools/deck-filename-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT, and is
// meant to be pointed at pre-fix source. A harness that passes on broken code
// proves nothing.
//
// Exit 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const src = fs.readFileSync(INDEX, 'utf8');
const lines = src.split('\n');

let failures = 0, passes = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passes++; console.log('  ok   ' + label); }
  else { failures++; console.log('  FAIL ' + label + '\n         got:  ' + JSON.stringify(got) + '\n         want: ' + JSON.stringify(want)); }
}
function section(t) { console.log('\n' + t); }
// "The fix is present." Under --expect-broken the SAME call asserts it is
// absent, so the negative control fails on fixed source instead of quietly
// agreeing with it.
function fixPresent(label, got) {
  check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got, !EXPECT_BROKEN);
}

// Slice `function NAME(` at a given indent out of the file by brace balance.
function extractFn(name, indent) {
  const pad = indent == null ? '' : indent;
  const startIdx = lines.findIndex(l => new RegExp('^' + pad + 'function ' + name + '\\s*\\(').test(l));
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
function tryFn(name, indent) {
  try { return extractFn(name, indent); } catch (e) { return null; }
}
// `  function _bgShared(bg) {...}` -> an expression that evaluates to it.
function bgSharedFn() {
  return new Function('return ' +
    extractFn('_bgShared', '  ').replace(/^\s*function _bgShared/, 'function'))();
}

// Wait until `done()` or a deadline. A fixed setTimeout is a race: the suite
// runs these in parallel, and 30ms on a loaded machine is not 30ms of work.
function settle(done, ms) {
  const limit = Date.now() + (ms || 3000);
  return new Promise(resolve => {
    (function tick() {
      if (done() || Date.now() > limit) return resolve();
      setTimeout(tick, 5);
    })();
  });
}

// The real record, as the live `lhc_backgrounds` row has it (2026-12-09).
const LIVE_ROW = {
  id: 'bg_1796797916565_nyozo',
  type: 'document',
  category: 'presentation',
  name: '2026-12-13 Joy LHC Dr Chong Siaw Foong.p',
  url: 'https://jypzhumcdifxnazexdcu.supabase.co/storage/v1/object/public/Liturgy%20Files/orders/presentations/c_cd265894be0bfc412add346397b14310.pptx',
  path: 'orders/presentations/c_cd265894be0bfc412add346397b14310.pptx',
  data: ''
};
const TRUE_NAME = '2026-12-13 Joy LHC Dr Chong Siaw Foong.pptx';

// The one test the whole pipeline turns on.
const IS_PPTX = /\.(pptx?|ppt)$/i;
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

// ───────────────────────────────────────────────────────────────────────────
// 1. _lhcShortName -- shorten a tile's name, keep its extension.
// ───────────────────────────────────────────────────────────────────────────
section('1. _lhcShortName -- a shortened name keeps the extension it is read by');

const shortSrc = tryFn('_lhcShortName', '');
fixPresent('_lhcShortName is defined', shortSrc);

if (shortSrc) {
  const short = new Function(shortSrc + '\nreturn _lhcShortName;')();

  check('the real name is longer than the cap', TRUE_NAME.length > 40, true);
  check('shortened to the cap', short(TRUE_NAME, 40).length, 40);
  check('and still reads as a presentation', IS_PPTX.test(short(TRUE_NAME, 40)), true);
  check('the old substring(0,40) did not', IS_PPTX.test(TRUE_NAME.substring(0, 40)), false);
  check('shortened name', short(TRUE_NAME, 40), '2026-12-13 Joy LHC Dr Chong Siaw Fo.pptx');

  check('a name that fits is untouched', short('deck.pptx', 40), 'deck.pptx');
  check('a name exactly at the cap is untouched', short('a'.repeat(36) + '.pdf', 40), 'a'.repeat(36) + '.pdf');
  check('no extension: cut as before', short('x'.repeat(50), 40), 'x'.repeat(40));
  check('an extension wider than the cap cannot be kept', short('ab.presentation', 6), 'ab.pre');
  check('null is the empty string, never a throw', short(null, 40), '');
  check('a default cap of 40', short(TRUE_NAME).length, 40);
  check('a long dotted sentence is still cut to the cap',
    short('Notes for the 13th. '.repeat(4), 40).length, 40);
}

// ───────────────────────────────────────────────────────────────────────────
// 2. _lcdDocFileName -- the name the File is given.
// ───────────────────────────────────────────────────────────────────────────
section('2. _lcdDocFileName -- a stored file is handed on under a readable name');

const docNameSrc = tryFn('_lcdDocFileName', '  ');
fixPresent('_lcdDocFileName is defined', docNameSrc);

if (docNameSrc) {
  const docName = new Function('_bgShared', docNameSrc + '\nreturn _lcdDocFileName;')(bgSharedFn());

  check('THE LIVE ROW is healed from its stored path', docName(LIVE_ROW), TRUE_NAME);
  check('so it reads as a presentation', IS_PPTX.test(docName(LIVE_ROW)), true);
  check('a name that already has its extension is left alone',
    docName({ name: 'Sermon.pptx', path: 'orders/presentations/c_abc.pptx' }), 'Sermon.pptx');
  check('a name with no dot at all gains one',
    docName({ name: 'Sermon', path: 'orders/documents/c_abc.pdf' }), 'Sermon.pdf');
  check('the extension may come from the url when there is no path',
    docName({ name: 'Talk.p', cloudUrl: 'https://h/a/b/c_1.pptx' }), 'Talk.pptx');
  check('a ?download= query does not become the extension',
    docName({ name: 'Talk.p', cloudUrl: 'https://h/a/b/c_1.pptx?download=Talk.pptx' }), 'Talk.pptx');
  check('with nothing to go on, the name is left as it is',
    docName({ name: 'Talk.p' }), 'Talk.p');
  check('an empty record does not throw', docName(null), 'document');
  check('a .pdf record keeps .pdf', docName({ name: 'Order.pdf', path: 'a/c_x.pdf' }), 'Order.pdf');
  // Only a PREFIX of the real extension is a truncation. A version number
  // is part of the name and must survive being healed.
  check('a version number in the name is not mistaken for an extension',
    docName({ name: 'Advent v1.2', path: 'orders/presentations/c_x.pptx' }), 'Advent v1.2.pptx');
  check('...while a truncated extension is replaced',
    docName({ name: 'Advent.pp', path: 'orders/presentations/c_x.pptx' }), 'Advent.pptx');
  check('a name ending in a bare dot is healed too',
    docName({ name: 'Advent.', path: 'orders/presentations/c_x.pptx' }), 'Advent.pptx');
  check('an unlisted type the name already carries is not doubled',
    docName({ name: 'Figures.xlsx', path: 'orders/documents/c_x.xlsx' }), 'Figures.xlsx');
  // A dotted folder in the path must not be read as the extension.
  check('a dotted folder in the path is not the extension',
    docName({ name: 'Talk.p', url: 'https://h/v1.0/c_1.pptx' }), 'Talk.pptx');
  // The name wins when it already carries a real extension: a stray from
  // this very bug is stored as c_<hash>.p, and the path must not undo a
  // name that is right.
  check('a name with its own extension beats a mangled path',
    docName({ name: 'Notes.pdf', path: 'orders/documents/c_x.p' }), 'Notes.pdf');
}

// ───────────────────────────────────────────────────────────────────────────
// 3. The expansion: what name actually reaches addSlidesFromFiles.
// ───────────────────────────────────────────────────────────────────────────
function expansionChecks() {
  section('3. _lcdExpandDocIntoSection hands the file on under that name');

  const expandSrc = tryFn('_lcdExpandDocIntoSection', '  ');
  check('_lcdExpandDocIntoSection is defined', !!expandSrc, true);
  if (!expandSrc || !docNameSrc) return Promise.resolve();

  const handed = [];
  const FileShim = global.File ||
    function (parts, name, o) { this.name = name; this.type = (o || {}).type || ''; };

  const deps = {
    showToast: () => {},
    _lcdPptDropIndex: () => 0,
    addSlidesFromFiles: (sectionId, files, opts) =>
      handed.push({ sectionId: sectionId, name: files[0].name, opts: opts }),
    fetch: () => Promise.resolve({ ok: true, blob: () => Promise.resolve({ type: PPTX_MIME }) }),
    File: FileShim,
    _bgShared: bgSharedFn()
  };
  const names = Object.keys(deps);
  const expand = new Function(names.join(','),
    'var _lcdPptDrop = null;\n' + docNameSrc + '\n' + expandSrc +
    '\nreturn _lcdExpandDocIntoSection;'
  ).apply(null, names.map(k => deps[k]));

  expand('wo-section-15', LIVE_ROW, {});

  // The fetch is a promise; let it settle before reading what was handed on.
  return settle(() => handed.length > 0).then(() => {
    check('one file handed on', handed.length, 1);
    if (handed.length) {
      check('named with its true extension', handed[0].name, TRUE_NAME);
      check('and recognised as a presentation', IS_PPTX.test(handed[0].name), true);
      check('marked as already in the folder', handed[0].opts.fromFolder, true);
      check('into the section it was added to', handed[0].sectionId, 'wo-section-15');
    }

    // Where the file IS must be asked one way. The folder listing filters on
    // _bgShared, and this used to refuse on bg.url alone, so a record holding
    // only cloudUrl would list and then be turned away -- two tests of one
    // question, which is the shape of the bug this change is about.
    handed.length = 0;
    expand('wo-section-15', {
      id: 'bg_2', type: 'document', name: 'Talk.p',
      cloudUrl: 'https://h/a/b/c_2.pptx', storagePath: 'orders/presentations/c_2.pptx'
    }, {});
    return settle(() => handed.length > 0).then(() => {
      fixPresent('a record held under cloudUrl is expanded too, not refused',
        handed.length === 1 && handed[0].name === 'Talk.pptx');
    });
  });
}

// ───────────────────────────────────────────────────────────────────────────
// 4. The pipeline's own decisions, run on the real name.
// ───────────────────────────────────────────────────────────────────────────
function runAdd(addSrc, fileName) {
  const seen = { uploads: [], converted: [], rendered: 0, toasts: [], remembered: [] };
  const container = { querySelector: () => null, insertAdjacentHTML: () => {} };
  const deps = {
    $: () => container,
    document: { getElementById: () => null },
    currentSermonSlides: {},
    getSupabaseClient: () => ({}),
    uploadToSupabase: (f, folder, o) => {
      seen.uploads.push({ folder: folder, once: !!(o && o.once) });
      return Promise.resolve({ url: 'https://h/' + folder + '/c_x.pptx', path: folder + '/c_x.pptx' });
    },
    _woRememberInFolder: (r, n) => seen.remembered.push(n),
    _convertAndRenderPptx: (sid, url, name) => seen.converted.push(name),
    renderLocalSlides: () => { seen.rendered++; },
    extractPdfPages: (f, sid, cb) => cb(),
    _hidePptAttachRow: () => {},
    _lcdImportCancelled: {},
    showToast: (m) => seen.toasts.push(String(m)),
    escapeHtml: (x) => String(x),
    lhcProjectorPicture: (f) => Promise.resolve(f),
    FileReader: function () { this.readAsDataURL = () => {}; }
  };
  const names = Object.keys(deps);
  const add = new Function(names.join(','), addSrc + '\nreturn addSlidesFromFiles;')
    .apply(null, names.map(k => deps[k]));
  add('wo-section-15', [{ name: fileName, type: PPTX_MIME }], { fromFolder: true });
  // Either a conversion starts or a local deck is drawn; both end the run.
  return settle(() => seen.converted.length > 0 || seen.rendered > 0).then(() => seen);
}

function pipelineChecks() {
  section('4. addSlidesFromFiles -- the decisions that name drives');

  const addSrc = tryFn('addSlidesFromFiles', '  ');
  check('addSlidesFromFiles is defined', !!addSrc, true);
  if (!addSrc) return Promise.resolve();

  return runAdd(addSrc, TRUE_NAME).then(good => {
    check('the true name is uploaded to orders/presentations',
      good.uploads.map(u => u.folder), ['orders/presentations']);
    check('stored by content, so the copy already there is reused',
      good.uploads.every(u => u.once), true);
    check('a conversion IS started for it', good.converted, [TRUE_NAME]);
    check('it is not filed in the folder a second time', good.remembered, []);
    check('and no empty local deck is drawn', good.rendered, 0);

    return runAdd(addSrc, '2026-12-13 Joy LHC Dr Chong Siaw Foong.p');
  }).then(bad => {
    section('4b. the same file under the truncated name -- what used to happen');
    check('went to the wrong folder', bad.uploads.map(u => u.folder), ['orders/documents']);
    check('no conversion was ever started', bad.converted, []);
    check('an empty deck was drawn instead', bad.rendered, 1);
    fixPresent('and it now says so rather than drawing nothing in silence',
      bad.toasts.some(t => /nothing in it to add as slides/.test(t)));
  });
}

// ───────────────────────────────────────────────────────────────────────────
// 6. Source: no media record's name is cut without regard for its extension.
// ───────────────────────────────────────────────────────────────────────────
function sourceChecks() {
  section('6. source -- every record that is expanded as a file keeps its extension');

  // Each of the three places a media record is created from a file name.
  fixPresent('_woRememberInFolder shortens with _lhcShortName',
    /name: _lhcShortName\(fileName, 40\),/.test(src));
  fixPresent("the tray's document upload does too",
    /type: 'document', category: category, name: _lhcShortName\(file\.name, 40\),/.test(src));
  fixPresent("the tray's picture and video upload does too",
    /type: mediaType, category: category, name: _lhcShortName\(file\.name, 40\),/.test(src));

  // The defect itself, by shape rather than by line: a record's name taken
  // from a FILE's own name and cut blind. A label built from a title or a
  // hostname is a different thing and is not this.
  const blind = (src.match(/name: [^\n]*(?:file\.name|\(fileName\))\.substring\(/g) || []);
  check(EXPECT_BROKEN
    ? "ABSENT: no record name is built from a file's name with a blind substring"
    : "no record name is built from a file's name with a blind substring",
    EXPECT_BROKEN ? blind.length > 0 : blind.length,
    EXPECT_BROKEN ? true : 0);

  // The File is built from _lcdDocFileName, not from the label.
  fixPresent('the expansion names its File with _lcdDocFileName',
    /new File\(\[blob\], _lcdDocFileName\(bg\),/.test(src));

  fixPresent('a conversion with no presentation id is a failure',
    /if \(!conv \|\| conv\.error \|\| !conv\.presentationId\) \{/.test(src));
}

// ───────────────────────────────────────────────────────────────────────────
// 6. A conversion that answers nothing useful must fall back, not embed.
// ───────────────────────────────────────────────────────────────────────────
function runConvert(conv) {
  const addSrc = tryFn('_convertAndRenderPptx', '  ');
  if (!addSrc) return Promise.resolve(null);
  const seen = { fetched: [], embeds: [], toasts: [], deleted: [] };
  const deps = {
    document: { getElementById: () => null },
    // The shipped code reports the simulated failure on console.error; that is
    // correct behaviour, and it is not this harness's output.
    console: { log: () => {}, warn: () => {}, error: () => {} },
    _lcdImportRetry: {},
    _lcdImportSet: () => {},
    _lcdImportError: () => {},
    showToast: (m) => seen.toasts.push(String(m)),
    currentSermonSlides: {},
    extractPdfPages: (b, sid, cb) => cb(),
    renderLocalSlides: () => {},
    lhcDeleteUnlessShared: (p) => seen.deleted.push(p),
    _addSlidesIframeFallback: (sid, url) => seen.embeds.push(String(url)),
    _addSlidesIframeFallbackWithId: (sid, url) => seen.embeds.push(String(url)),
    fetch: (u) => {
      seen.fetched.push(String(u));
      // No PDF to be had here: the fallback's own catch is what we want to
      // reach, and it is the path that reports the failure.
      return Promise.reject(new Error('no network in the harness'));
    },
    google: {
      script: {
        run: {
          withSuccessHandler(fn) { this._s = fn; return this; },
          withFailureHandler(fn) { this._f = fn; return this; },
          convertPptxToGoogleSlides() { const f = this._s; setTimeout(() => f(conv), 0); },
          getSlidePageIds() { const f = this._s; setTimeout(() => f({ pageIds: ['p1'], count: 1 }), 0); }
        }
      }
    }
  };
  const names = Object.keys(deps);
  const run = new Function(names.join(','), addSrc + '\nreturn _convertAndRenderPptx;')
    .apply(null, names.map(k => deps[k]));
  run('wo-section-15', 'https://h/orders/presentations/c_x.pptx', TRUE_NAME, 'orders/presentations/c_x.pptx');
  // Either it embeds a deck or it falls back to the PDF route.
  return settle(() => seen.embeds.length > 0 || seen.toasts.length > 0).then(() => seen);
}

function convertChecks() {
  section('5. a conversion that answers no presentation id');

  const src6 = tryFn('_convertAndRenderPptx', '  ');
  check('_convertAndRenderPptx is defined', !!src6, true);
  if (!src6) return Promise.resolve();

  // What the read-only preview answers for a refused POST: 403, and a body
  // with a `message` rather than an `error`.
  return runConvert({ message: 'The phone view only reads.' }).then(seen => {
    fixPresent('falls back to the PDF route rather than embedding',
      seen.fetched.some(u => /\/api\/convert-pptx$/.test(u)));
    fixPresent('and never builds an embed url for an undefined presentation',
      !seen.embeds.some(u => /\/d\/undefined\//.test(u)));
    // Worse than the broken frame: the old guard let this through to the
    // success path, which deletes the uploaded .pptx unless something else
    // references it. A conversion that returned no presentation must not take
    // the only copy of the file with it.
    fixPresent('the uploaded file is not deleted on a failure', seen.deleted.length === 0);

    return runConvert({ success: true, presentationId: 'pres_abc' });
  }).then(seen => {
    check('a real presentation id is embedded',
      seen.embeds.some(u => u.indexOf('pres_abc') >= 0), true);
    check('and the PDF route is not asked',
      seen.fetched.some(u => /\/api\/convert-pptx$/.test(u)), false);
  });
}

expansionChecks()
  .then(pipelineChecks)
  .then(convertChecks)
  .then(sourceChecks)
  .then(() => {
    console.log('\n' + (failures ? 'FAILED ' : 'passed ') + passes + ' check(s)' +
      (failures ? ', ' + failures + ' failure(s)' : ''));
    process.exit(failures ? 1 : 0);
  })
  .catch(e => { console.error(e); process.exit(1); });
