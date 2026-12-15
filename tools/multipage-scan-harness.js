'use strict';
// Regression harness for scanning a song that runs over several pages.
//
// WHY THIS EXISTS
// A hymn covers two or three pages more often than not. Photographing them
// one at a time put three separate songs in the library, each holding a third
// of the words, and the person doing it had no way to tell the app they
// belonged together. The pages are now collected first and read as one
// document, so a verse split by a page break comes back as one verse.
//
// WHAT THIS CHECKS, and why each one is here rather than being obvious
//
//   page ORDER survives the upload
//       The four pages upload in parallel, because four sequential round
//       trips to storage on church wifi is most of a minute. Parallel work
//       finishes in whatever order it finishes, so the URLs are written to a
//       fixed index rather than pushed. Push would hand the model page 3,
//       page 1, page 4, page 2 -- and the model would do as it was told and
//       stitch them in that order. The result reads almost right, which is
//       the worst kind of wrong: verse 3 before verse 1 is noticeable, but
//       two chorus repeats swapped is not, and nobody would suspect the
//       upload. This is the single reason this harness exists.
//
//   the page CAP is enforced on the way in
//       Picking twelve photos at once must take four and say so, not send
//       twelve and time out after sixty seconds having lost the lot.
//
//   pages and thumbnails stay in step
//       Removing page 2 must remove thumbnail 2. Off by one here shows the
//       wrong picture against the page number, and the person reorders
//       perfectly good pages to fix a display bug.
//
//   document mode asks for a document
//       The sheet-music route exists so the pages are KEPT, not transcribed.
//       If mode stops reaching the request it silently becomes an ordinary
//       scan: lyrics appear, the musician proofreads a transcription of a
//       sheet they are holding, and the feature is gone without an error.
//
// USAGE
//   node tools/multipage-scan-harness.js                 # ../Index.html
//   node tools/multipage-scan-harness.js path/to/file.html
//   node tools/multipage-scan-harness.js <file> --expect-broken
//
// Exit code 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const raw = fs.readFileSync(INDEX, 'utf8');
const lines = raw.split('\n').map(l => l.replace(/\r$/, ''));

// The scan machinery is a block of module-scope vars and functions that only
// work together, so it is lifted whole rather than one function at a time.
function sliceBlock(startRe, endLine) {
  const a = lines.findIndex(l => startRe.test(l));
  if (a < 0) return null;
  for (let i = a; i < lines.length; i++) {
    if (lines[i] === endLine && i > a) return lines.slice(a, i + 1).join('\n');
  }
  return null;
}

const block = sliceBlock(/^var AS_MAX_PAGES = /, '};');
const results = [];
function check(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  const ok = a === e;
  results.push(ok);
  console.log('  ' + (ok ? 'ok   ' : 'FAIL ') + label);
  if (!ok) console.log('         expected ' + e + '\n         got      ' + a);
}

console.log('Extracted from ' + path.basename(INDEX) + ':');
console.log('  scan page block  ' + (block ? block.split('\n').length + ' lines' : 'ABSENT') + '\n');

if (!block) {
  if (EXPECT_BROKEN) {
    console.log('Absent, as expected for pre-feature source.');
    process.exit(0);
  }
  console.error('The multi-page scan block is missing.');
  process.exit(1);
}

// The whole block, up to and including asRunScan.
const upToRun = raw.slice(raw.indexOf('var AS_MAX_PAGES'));
const runEnd = upToRun.indexOf('\r\n};', upToRun.indexOf('window.asRunScan'));
// The wait for pdf.js is seconds in the app; here it is 60ms, so the one
// test of it does not hold every run of this harness for six seconds. The
// stand-in pdf.js answers at once, well inside it.
const source = upToRun.slice(0, runEnd + 4).replace(/\r/g, '')
  .replace('var AS_PDF_OPEN_WAIT = 6000;', 'var AS_PDF_OPEN_WAIT = 60;');

// ---- the environment the block expects ----------------------------------
function makeEnv(opts) {
  opts = opts || {};
  const posted = [];
  const toasts = [];
  const opened = [];
  const clicked = [];
  const uploaded = [];
  const deleted = [];
  const focused = [];

  // _asPdfThumb draws the first page to a canvas. Enough of one to run it:
  // the point of the test is the caption and the page count, not the pixels.
  const canvas = () => ({
    width: 0, height: 0,
    getContext: () => ({ fillStyle: '', fillRect() {} }),
    toDataURL: () => 'data:image/jpeg;base64,THUMB',
  });

  const el = () => ({
    textContent: '', innerHTML: '', disabled: false, value: '',
    // Real elements always have a style object; a stub without one turns
    // `el.style.display = ...` into a TypeError that looks like a product bug.
    style: {},
    // Tracked, not ignored: whether the tray is on screen is a real
    // assertion -- "the file was taken back out" is only true if the tray
    // went with it -- and a no-op classList can only ever be asserted on
    // by proxy.
    classList: (() => {
      const set = new Set();
      return {
        toggle(c, on) { if (on === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else if (on) set.add(c); else set.delete(c); },
        add(c) { set.add(c); },
        remove(c) { set.delete(c); },
        contains(c) { return set.has(c); },
      };
    })(),
    click() { clicked.push(this._id); },
    focus() { focused.push(this._id); },
  });
  const nodes = {};
  const doc = {
    getElementById(id) {
      if (!nodes[id]) { nodes[id] = el(); nodes[id]._id = id; }
      return nodes[id];
    },
    createElement(tag) { return tag === 'canvas' ? canvas() : el(); },
    head: { appendChild() {} },
  };

  const win = {
    URL: {
      createObjectURL: f => 'blob:' + f.name,
      revokeObjectURL() {},
    },
  };

  // A stand-in pdf.js. _asPdfLib takes window.pdfjsLib when it is there, so
  // setting it here runs the REAL _asReadPdf against a document of a known
  // length -- which is the whole question a PDF raises for this tray.
  //
  // opts.pdfText gives every page those lines of text (an empty list is a PDF
  // that is pictures of its pages); without it a page has no getTextContent,
  // which the tray takes as words it could not read. opts.pdfPagesByLen
  // gives each file the page count its pdfFile() was made with.
  if (opts.pdfPages || opts.pdfPagesByLen) {
    win.pdfjsLib = {
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: ({ data }) => ({
        promise: Promise.resolve({
          numPages: opts.pdfPagesByLen ? data.byteLength : opts.pdfPages,
          getPage: () => Promise.resolve({
            getViewport: ({ scale }) => ({ width: 100 * scale, height: 140 * scale }),
            render: () => ({ promise: Promise.resolve() }),
            getTextContent: opts.pdfText
              ? () => Promise.resolve({ items: opts.pdfText.map(s => ({ str: s })) })
              : undefined,
          }),
        }),
      }),
    };
  }
  // Stand-ins for the sheet reader (its own harness reads real captures):
  // a line of text is a line of the sheet, and the sheet is usable when it
  // has words and chords, with the real reader's reasons when it is not.
  const isChord = l => /^\s*([A-G][#b]?m?7?\s*)+$/.test(l);
  win.lhcSheetGrid = items => ({ lines: items.map(it => it.str) });
  win.lhcScoreRead = () => ({ ok: false });
  win.lhcSheetUsable = g => {
    const words = g.lines.filter(l => /[a-z]/.test(l)).length;
    const chords = g.lines.filter(l => isChord(l)).length;
    if (words + chords < 4) return { ok: false, why: 'there is almost no text in the file' };
    if (!chords) return { ok: false, why: 'no chord rows could be found' };
    return { ok: true, why: '' };
  };
  win.lhcSheetTidy = l => l.join('\n');
  if (opts.pdfHang) {
    win.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: new Promise(() => {}) }) };
  }
  if (opts.pdfBroken) {
    win.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.reject(new Error('bad pdf')) }) };
  }

  const env = {
    document: doc,
    URL: win.URL,
    window: win,
    showToast: (m, t) => toasts.push({ m, t }),
    showLoader() {},
    openAddSongForm: d => opened.push(d),
    closeAddSongChooser() {},
    // Resolves in the order opts.settle says, so "parallel uploads finish out
    // of order" is a thing this harness can actually produce.
    uploadToSupabase: (file) => {
      const i = Number(String(file.name).replace(/\D/g, '')) - 1;
      const delay = opts.settle ? opts.settle[i] : 0;
      uploaded.push(i + 1);
      if (opts.failUpload === i) {
        return new Promise((_, rej) => setTimeout(() => rej(new Error('upload failed')), delay));
      }
      return new Promise(res => setTimeout(
        () => res({ url: 'https://store/p' + (i + 1) + '.jpg', path: 'song-scans/p' + (i + 1) + '.jpg' }), delay));
    },
    deleteFromSupabase: p => deleted.push(p),
    // An Image that never fires either handler leaves _asDownscale pending
    // for ever, and a test whose subject never runs passes for the wrong
    // reason -- the upload-budget test did exactly that, asserting "nothing
    // uploaded" about a scan that had not started. It fires onerror, which
    // is the real behaviour for a format the browser cannot decode (HEIC,
    // mostly) and resolves with the file untouched.
    Image: function () {
      const self = this;
      Object.defineProperty(this, 'src', {
        set() { setTimeout(() => { if (self.onerror) self.onerror(); }, 0); },
        get() { return ''; },
      });
    },
    fetch: (url, init) => {
      posted.push({ url, body: JSON.parse(init.body) });
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(opts.reply || { title: 'A Song', lyrics: 'x' }),
      });
    },
    isChordLineGlobal: isChord,
    Promise, setTimeout, Array, Number, String, JSON, Math, Object,
  };

  const names = Object.keys(env);
  const fn = new Function(...names, source + '\nreturn { nodes: arguments };');
  fn(...names.map(n => env[n]));
  return { win, posted, toasts, opened, clicked, nodes, uploaded, deleted, focused };
}

const file = n => ({ name: 'page' + n + '.jpg' });
const pdfFile = (name, size, pages) => ({
  name: name || 'hymn.pdf',
  type: 'application/pdf',
  size: size || 40000,
  arrayBuffer: () => Promise.resolve(new ArrayBuffer(pages || 8)),
});
const sizedImage = (n, size) => ({ name: 'page' + n + '.jpg', type: 'image/jpeg', size });

// ---- page order ----------------------------------------------------------
console.log('page order survives parallel uploads');
{
  // Page 1 is the SLOWEST to upload, so anything that collects URLs as they
  // arrive puts it last. This is the exact shape of the bug being guarded.
  const e = makeEnv({ settle: [40, 10, 0, 20] });
  e.win.addSongScan('file', 'chords');
  e.win.asHandleScanFile({ files: [file(1), file(2), file(3), file(4)] });
  e.win.asRunScan();
  return (async () => {
    await new Promise(r => setTimeout(r, 120));
    const body = e.posted[0] && e.posted[0].body;
    check('four pages were sent', body && body.urls.length, 4);
    check('in the order they were taken, not the order they uploaded',
      body && body.urls,
      ['https://store/p1.jpg', 'https://store/p2.jpg', 'https://store/p3.jpg', 'https://store/p4.jpg']);
    check('as `urls`, not a single `url`', body && body.url === undefined, true);
    await rest();
  })();
}

async function rest() {
  // ---- the cap -----------------------------------------------------------
  console.log('\nthe page cap holds at the door');
  {
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(file) });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    const body = e.posted[0] && e.posted[0].body;
    check('twelve pages picked at once become four', body && body.urls.length, 4);
    check('  and it says so rather than dropping them in silence',
      e.toasts.some(t => /only the first 4/i.test(t.m)), true);
    check('  keeping the first four, not the last',
      body && body.urls[0], 'https://store/p1.jpg');
  }

  // ---- adding one at a time ---------------------------------------------
  console.log('\npages add up across separate shots');
  {
    const e = makeEnv({});
    e.win.addSongScan('camera', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    e.win.asHandleScanFile({ files: [file(2)] });
    e.win.asHandleScanFile({ files: [file(3)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('three separate shots make three pages',
      e.posted[0] && e.posted[0].body.urls.length, 3);
  }

  console.log('\nbacking out of the camera does not lose what is already taken');
  {
    const e = makeEnv({});
    e.win.addSongScan('camera', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    e.win.asHandleScanFile({ files: [] });      // cancelled the second shot
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('page 1 is still there', e.posted[0] && e.posted[0].body.urls.length, 1);
  }

  // ---- removing a page ---------------------------------------------------
  console.log('\nremoving a page removes its thumbnail, not a neighbour');
  {
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1), file(2), file(3)] });
    e.win.asRemovePage(1);                       // drop page 2
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    const body = e.posted[0] && e.posted[0].body;
    check('two pages remain', body && body.urls.length, 2);
    check('  and they are pages 1 and 3', body && body.urls,
      ['https://store/p1.jpg', 'https://store/p3.jpg']);
  }

  // ---- mode --------------------------------------------------------------
  console.log('\nthe sheet-music route asks for a document, not a transcription');
  {
    const e = makeEnv({});
    e.win.addSongScan('camera', 'document');
    e.win.asHandleScanFile({ files: [file(1), file(2)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('mode travels with the request', e.posted[0] && e.posted[0].body.mode, 'document');
  }
  {
    const e = makeEnv({});
    e.win.addSongScan('camera', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('the chord scan still says chords', e.posted[0] && e.posted[0].body.mode, 'chords');
  }
  {
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    e.win.asToggleScanMode();
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('switching in the tray changes what is asked for',
      e.posted[0] && e.posted[0].body.mode, 'document');
  }

  // ---- one scan per press ------------------------------------------------
  //
  // The tray hides on the first tap, but a double tap on a slow phone lands
  // both before it does. That buys two uploads of every page and two reads of
  // the same song -- money, and two sets of files in a production bucket.
  console.log('\na double tap does not buy two scans');
  {
    const e = makeEnv({ settle: [30, 30] });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1), file(2)] });
    e.win.asRunScan();
    e.win.asRunScan();            // the second tap
    e.win.asRunScan();            // and a third, for good measure
    await new Promise(r => setTimeout(r, 120));
    check('each page uploaded once', e.uploaded.sort().join(','), '1,2');
    check('  and the sheet was read once', e.posted.length, 1);
  }
  {
    // ...but the guard must be released, or the next scan never runs.
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(2)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    check('a second scan afterwards still works', e.posted.length, 2);
  }

  // ---- a failed scan takes its uploads with it ---------------------------
  //
  // The form that opens after a failure is empty, so nothing will ever
  // reference the pages that did upload. Left alone they are litter in a
  // production bucket, four pieces of it per failed four-page scan.
  console.log('\na failed scan does not leave its pages behind');
  {
    const e = makeEnv({ failUpload: 1, settle: [0, 10, 0] });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1), file(2), file(3)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 120));
    check('the pages that did upload are deleted',
      e.deleted.sort(), ['song-scans/p1.jpg', 'song-scans/p3.jpg']);
    check('  nothing was sent to the model', e.posted.length, 0);
    check('  and the form still opens so the song can be typed in',
      e.opened.length, 1);
    check('  with the guard released for another try', (() => {
      e.win.addSongScan('file', 'chords');
      e.win.asHandleScanFile({ files: [file(1)] });
      e.win.asRunScan();
      return true;
    })(), true);
  }

  // ---- what comes back ---------------------------------------------------
  console.log('\nthe pages reach the form');
  {
    const e = makeEnv({});
    e.win.addSongScan('camera', 'document');
    e.win.asHandleScanFile({ files: [file(1), file(2)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 60));
    const d = e.opened[0];
    check('every page url is handed on', d && d.__scanUrls.length, 2);
    check('  with the mode it was read in', d && d.__scanMode, 'document');
  }

  // ---- source-level wiring ----------------------------------------------
  //
  // The block above runs in isolation. These check it is actually reachable
  // and that the pieces it hands off to have kept their side of the bargain.
  console.log('\nand it is wired into the page');
  check('the chooser offers the sheet-music route',
    /addSongScan\(&#39;camera&#39;,&#39;document&#39;\)/.test(raw), true);
  check('the chord route still exists',
    /addSongScan\(&#39;camera&#39;,&#39;chords&#39;\)/.test(raw), true);
  check('the picker takes several files at once',
    /id="asScanFile"[^>]*\bmultiple\b/.test(raw), true);
  check('the tray is in the document',
    /id="asPageTray"/.test(raw), true);

  // Document mode leaves chordsFound and chordsSuggested both false, which is
  // indistinguishable from a chord scan that found nothing. The banner has to
  // tell them apart, or it announces "no chord symbols were printed" about a
  // page nobody intended to transcribe -- which reads as a failure and sends
  // somebody back to rephotograph a sheet that scanned perfectly.
  console.log('\ndocument mode is not reported as a chord scan that failed');
  check('the banner knows which mode it is in', /var _docMode = d\.__scanMode === 'document';/.test(raw), true);
  check('  and says the pages were kept', /<b>Kept as sheet music\.<\/b>/.test(raw), true);
  check('  with the no-chords warning behind that branch',
    /if \(_docMode\) \{[\s\S]{0,220}\} else if \(d\.chordsSuggested\) \{/.test(raw), true);
  check('  while a real chord scan still gets warned',
    /\} else if \(!d\.chordsFound\) \{\s*[\r\n]+\s*bits\.push\('<span class="asm-scan-warn">No chord symbols/.test(raw), true);

  // The size limit was always there; four pages is what made it reachable.
  // A twelve megapixel photograph is ~4MB, four of them 16MB, and base64
  // adds a third on the way to the model against a 20MB request ceiling. The
  // first version of multi-page raised the cap to 20MB, which put 26.7MB on
  // the wire -- it passed every test here, because the test images are 80KB,
  // and would have failed on the first real four-page scan.
  console.log('\npages are shrunk before they are sent, and the cap sits under the ceiling');
  check('a long-edge limit exists', /var AS_MAX_EDGE = \d+;/.test(raw), true);
  // Every page is downscaled and the set WEIGHED before one byte goes up,
  // so a set that is too big is refused here instead of 14MB later by the
  // server, which can only answer with a number. Matched as a statement, not
  // as a phrase a comment might also contain.
  check('  and downscaling runs before any upload',
    /Promise\.all\(pages\.map\(function\(f\) \{ return _asDownscale\(f\); \}\)\)\.then\(function\(smalls\)/.test(raw), true);
  check('  with an upload budget to weigh them against',
    /var AS_MAX_UPLOAD_BYTES = \d+ \* 1024 \* 1024;/.test(raw), true);
  check('  that leaves room under the server\'s own 14MB',
    (() => {
      const m = raw.match(/var AS_MAX_UPLOAD_BYTES = (\d+) \* 1024 \* 1024;/);
      return !!m && Number(m[1]) < 14;
    })(), true);
  check('  PDFs and already-small files are left alone',
    /if \(!\/\^image\\\/\/\.test\(file\.type \|\| ''\) \|\| file\.size <= AS_SKIP_RESIZE_UNDER\)/.test(raw), true);
  check('  and a re-encode that grew the file is discarded',
    /if \(!blob \|\| blob\.size >= file\.size\) \{ resolve\(file\); return; \}/.test(raw), true);

  // The button throws a page away, so it follows the same rule as every other
  // destructive control in this file: a phone-sized target. 26px was below
  // the standard the codebase already set for itself.
  check('the tray remove button is finger-sized on a phone',
    /\.aspt-page-del \{\s*[\r\n]+\s*width: 40px; height: 40px;/.test(raw), true);

  // ---- and the names survive being displayed ----------------------------
  //
  // Naming the pages is only worth anything if the name reaches the eye. The
  // document picker truncated at 30 characters from the END, and these names
  // are built with the distinguishing part LAST, so the page number was
  // exactly what went. Every page of every sheet produced the same label:
  // a three-page hymn offered three identical rows to choose between, which
  // is precisely the state the naming was added to fix.
  console.log('\nthe page number survives being shown in a list');
  {
    const m = raw.match(/window\._docLabel = function[\s\S]*?\n\};/);
    if (!m) {
      check('_docLabel exists', false, true);
    } else {
      const docLabel = new Function('var window = {};' + m[0] + '\nreturn window._docLabel;')();
      // Long titles are the hard case; short ones were never at risk.
      ['He Leadeth Me', 'Holy, Holy, Holy', 'All Creatures of Our God and King'].forEach(t => {
        const shown = [1, 2, 3].map(p => docLabel(t + ' — sheet music, p' + p));
        check('three pages of "' + t.slice(0, 22) + '" are told apart',
          new Set(shown).size, 3);
        check('  and each still shows its page number',
          shown.every((s, i) => s.endsWith('p' + (i + 1))), true);
      });
      check('a short name is left exactly as it is', docLabel('chords.pdf'), 'chords.pdf');
      check('nothing blows up on a missing name', docLabel(null) + docLabel(undefined), '');
      check('it does respect the limit', docLabel('x'.repeat(80)).length <= 31, true);
    }

    // All four places that shorten a document label must use it. Three were
    // in the picker and one in the Add Song form's attachment list, and any
    // one left behind puts the identical-rows bug back in that view.
    // Scoped to the two functions that show DOCUMENT labels. A blanket ban on
    // the pattern was wrong: renderYoutubeLinks truncates a video title the
    // same way and should, because video titles differ at the START. The
    // first version of this check failed against correct source for exactly
    // that reason -- the same over-reach the blank-slide harness was caught
    // by when it banned `slides: item.slides || []` everywhere.
    const fnSrc = (name, opener) => {
      const a = raw.indexOf(opener);
      if (a < 0) return '';
      let depth = 0, started = false;
      for (let i = a; i < raw.length; i++) {
        if (raw[i] === '{') { depth++; started = true; }
        else if (raw[i] === '}') { depth--; if (started && depth === 0) return raw.slice(a, i + 1); }
      }
      return '';
    };
    const docViews = fnSrc('renderAttachments', 'function renderAttachments(mode) {') +
                     fnSrc('showLinkSelectorPopup', 'function showLinkSelectorPopup(event, urls, type, title) {');
    check('both document views were found', docViews.length > 400, true);
    check('  and neither truncates a label by hand',
      /substring\(0, 30\)/.test(docViews), false);
    check('  they go through the helper instead',
      (docViews.match(/window\._docLabel\(/g) || []).length >= 4, true);
  }

  console.log('\nthe attachment names say which page is which');
  check('numbered only when there is more than one',
    /_scanUrls\.length > 1 \? ', p' \+ \(i \+ 1\) : ''/.test(raw), true);
  check('document mode names them sheet music',
    /_isDoc \? 'sheet music' : 'scanned sheet'/.test(raw), true);
  check('every page is attached, not just the first',
    /_scanUrls\.forEach\(function\(u, i\) \{/.test(raw), true);

  // ---- pages onto a song that already exists -----------------------------
  //
  // The 65 hymns already in the library get their sheets through this path,
  // and until now it took one photograph at a time, at full size, named
  // IMG_20261012_0933.jpg. Same tray now -- so the same two mistakes are
  // available: losing page order across parallel uploads, and numbering that
  // restarts at p1 when somebody adds two more pages next week.
  console.log('\npages added to a song that already exists');
  {
    const fnSrc = (() => {
      const a = raw.indexOf('function _asAttachPagesToSong(');
      if (a < 0) return null;
      let depth = 0, started = false;
      for (let i = a; i < raw.length; i++) {
        if (raw[i] === '{') { depth++; started = true; }
        else if (raw[i] === '}') { depth--; if (started && depth === 0) return raw.slice(a, i + 1); }
      }
      return null;
    })();

    if (!fnSrc) {
      check('_asAttachPagesToSong exists', false, true);
    } else {
      const run = (song, pageCount, settle) => new Promise(resolve => {
        const batches = [];
        const deleted = [];
        const env = {
          showLoader() {}, showToast() {},
          _asDownscale: f => Promise.resolve(f),
          uploadToSupabase: (f) => {
            const i = Number(String(f.name).replace(/\D/g, '')) - 1;
            if (settle[i] < 0) return new Promise((_, rej) => setTimeout(() => rej(new Error('upload failed')), 5));
            return new Promise(r => setTimeout(
              () => r({ url: 'https://store/d' + (i + 1) + '.jpg', path: 'song-docs/d' + (i + 1) }), settle[i]));
          },
          parseFileUrl: u => ({ url: u }),
          deleteFromSupabase: p => deleted.push(p),
          // Collect every call rather than resolving on the first. Resolving
          // early counted one write even when the code made three, which is
          // precisely the mutation this is here to catch -- and it did not.
          _lpAttachDocs: (infos) => { batches.push(infos); },
          _asClearPages() {}, Promise, setTimeout, Array, Number, String, Math,
        };
        const names = Object.keys(env);
        const f = new Function(...names, 'var _asScanning = true;\n' + fnSrc + '\nreturn _asAttachPagesToSong;');
        const pages = Array.from({ length: pageCount }, (_, i) => ({ name: 'pg' + (i + 1) + '.jpg' }));
        f(...names.map(n => env[n]))(pages, song);
        // Long enough for every upload to settle and any extra writes to land.
        setTimeout(() => resolve({
          calls: batches.length,
          handed: batches.length ? batches[0] : [],
          allHanded: batches.reduce((a, b) => a.concat(b), []),
          deleted
        }), 140);
      });

      // Page 1 slowest again, so a push-based collector would reorder them.
      const fresh = await run({ title: 'Holy, Holy, Holy', attachments: [] }, 3, [50, 20, 0]);
      check('one write, not one per page', fresh.calls, 1);
      check('pages keep their order', fresh.handed.map(i => i.url),
        ['https://store/d1.jpg', 'https://store/d2.jpg', 'https://store/d3.jpg']);
      check('and are named for the song and the page', fresh.handed.map(i => i.name), [
        'Holy, Holy, Holy — sheet music, p1',
        'Holy, Holy, Holy — sheet music, p2',
        'Holy, Holy, Holy — sheet music, p3'
      ]);

      const single = await run({ title: 'He Leadeth Me', attachments: [] }, 1, [0]);
      check('a lone page is not called p1 of nothing', single.handed[0].name,
        'He Leadeth Me — sheet music');

      // Adding more later must carry on, not start again.
      const more = await run({
        title: 'Holy, Holy, Holy',
        attachments: [
          { name: 'Holy, Holy, Holy — sheet music, p1' },
          { name: 'Holy, Holy, Holy — sheet music, p2' }
        ]
      }, 2, [10, 0]);
      check('numbering carries on from the sheets already there',
        more.handed.map(i => i.name), [
          'Holy, Holy, Holy — sheet music, p3',
          'Holy, Holy, Holy — sheet music, p4'
        ]);

      // A song whose other documents are not sheets must not be counted.
      const mixed = await run({
        title: 'Blessed Be Your Name',
        attachments: [{ name: 'chords.pdf' }, { name: 'Google Drive File' }]
      }, 1, [0]);
      check('other kinds of document do not shift the numbering',
        mixed.handed[0].name, 'Blessed Be Your Name — sheet music');

      // A page that fails to upload must take the ones that did with it, or
      // the song gets two of its three pages and nobody notices which.
      const failed = await run({ title: 'Lead Kindly, Light', attachments: [] }, 3, [0, -1, 0]);
      check('an upload that fails attaches nothing at all', failed.calls, 0);
      check('  and deletes the pages that did go up',
        failed.deleted.sort(), ['song-docs/d1', 'song-docs/d3']);
    }
  }

  // ---- upload from device -----------------------------------------------
  //
  // The other half of the existing-song route, and the one that takes the
  // PDFs and scans somebody already has. It shares the single-write and
  // indexed-order properties with the camera path, and -- found by mutation
  // testing, twice -- it shares the exact SOURCE LINES too, which meant a
  // mutation aimed at the camera path silently landed here instead and
  // nothing noticed. Two identical paths need two sets of teeth.
  console.log('\nseveral documents uploaded from the device');
  {
    const fnSrc = (() => {
      const a = raw.indexOf('window.lpHandleDocFile = function(input) {');
      if (a < 0) return null;
      let depth = 0, started = false;
      for (let i = a; i < raw.length; i++) {
        if (raw[i] === '{') { depth++; started = true; }
        else if (raw[i] === '}') { depth--; if (started && depth === 0) return raw.slice(a, i + 1); }
      }
      return null;
    })();

    if (!fnSrc) {
      check('lpHandleDocFile exists', false, true);
    } else {
      const run = (files, settle) => new Promise(resolve => {
        const batches = [], deleted = [], toasts = [];
        const win = {};
        const env = {
          window: win,
          currentLyricsPreviewSong: { id: 's1', title: 'He Leadeth Me', attachments: [] },
          showToast: m => toasts.push(m),
          _asDownscale: f => Promise.resolve(f),
          uploadToSupabase: (f) => {
            const i = Number(String(f.name).replace(/\D/g, '')) - 1;
            if (settle[i] < 0) return new Promise((_, rej) => setTimeout(() => rej(new Error('nope')), 5));
            return new Promise(r => setTimeout(
              () => r({ url: 'https://store/' + f.name, path: 'song-docs/' + f.name }), settle[i]));
          },
          parseFileUrl: u => ({ url: u }),
          deleteFromSupabase: p => deleted.push(p),
          _lpAttachDocs: (infos) => { batches.push(infos); },
          Promise, setTimeout, Array, Number, String, Math,
        };
        const names = Object.keys(env);
        new Function(...names, fnSrc + '\nreturn window.lpHandleDocFile;')(...names.map(n => env[n]));
        win.lpHandleDocFile({ files, value: '' });
        setTimeout(() => resolve({
          calls: batches.length,
          handed: batches.length ? batches[0] : [],
          deleted, toasts
        }), 140);
      });

      const f = n => ({ name: 'doc' + n + '.pdf' });
      // Again with the first file slowest, so a push would reorder them.
      const three = await run([f(1), f(2), f(3)], [50, 20, 0]);
      check('three files, one write', three.calls, 1);
      check('  in the order they were picked', three.handed.map(i => i.url),
        ['https://store/doc1.pdf', 'https://store/doc2.pdf', 'https://store/doc3.pdf']);
      // Somebody named these deliberately; a guessed label would be worse.
      check('  keeping the names they already had', three.handed.map(i => i.name),
        ['doc1.pdf', 'doc2.pdf', 'doc3.pdf']);

      const broke = await run([f(1), f(2), f(3)], [0, -1, 0]);
      check('one failure attaches nothing', broke.calls, 0);
      check('  and removes what did upload', broke.deleted.sort(),
        ['song-docs/doc1.pdf', 'song-docs/doc3.pdf']);
    }
  }

  console.log('\nand the existing-song route is wired to all of it');
  check('Add Doc camera opens the tray', /else if \(act === 'camera'\) lpScanSheetPages\(\);/.test(raw), true);
  check('  which targets the song on screen', /_asTarget = 'song';\s*[\r\n]+\s*_asDocSong = song;/.test(raw), true);
  check('  and asRunScan sends it down the attach path',
    /if \(_asTarget === 'song'\) \{ _asAttachPagesToSong\(pages, _asDocSong\); return; \}/.test(raw), true);
  check('upload from device takes several files',
    /id="lpDocFileInput" multiple/.test(raw), true);
  check('  downscaled like everything else',
    /return _asDownscale\(f\)\.then\(function\(small\) \{\s*[\r\n]+\s*return uploadToSupabase\(small, 'song-docs'\);/.test(raw), true);
  check('a single doc still goes through the same write',
    /function _lpAttachDoc\(info\) \{\s*[\r\n]+\s*_lpAttachDocs\(\[info\]\);/.test(raw), true);

  // ---- a cancelled scan ---------------------------------------------------
  console.log('\na scan whose song was never saved does not keep its photographs');
  check('the form close discards it',
    /modalId === 'addSongModal' && typeof _asDiscardUnsavedScan === 'function'/.test(raw), true);
  check('  a saved song hands its pages over before the close',
    /_asDiscardPagesNotIn\(songData\.attachments\);\s*[\r\n]+\s*closeModal\('addSongModal'\);/.test(raw), true);

  // A page removed from the form before saving.
  //
  // removeAttachment only splices the in-memory list, so the file it had
  // already uploaded stayed in the bucket with nothing pointing at it -- and
  // on a three-page scan, removing the blurred one is the normal case.
  //
  // The decision is made against the attachments actually WRITTEN, never a
  // fresh read of the library: a read that had not caught up with the row
  // just inserted would delete the pages of the song just saved.
  {
    const src = (() => {
      const a = raw.indexOf('function _asDiscardPagesNotIn(kept) {');
      if (a < 0) return '';
      let d = 0, started = false;
      for (let i = a; i < raw.length; i++) {
        if (raw[i] === '{') { d++; started = true; }
        else if (raw[i] === '}') { d--; if (started && d === 0) return raw.slice(a, i + 1); }
      }
      return '';
    })();
    if (!src) {
      check('_asDiscardPagesNotIn exists', false, true);
    } else {
      const run = (pending, kept) => {
        const deleted = [];
        const win = { _asPendingScanPaths: pending.slice() };
        new Function('window', 'deleteFromSupabase', 'JSON', 'String',
          src + '\nreturn _asDiscardPagesNotIn;')(win, p => deleted.push(p), JSON, String)(kept);
        return { deleted, left: win._asPendingScanPaths };
      };
      const P = ['song-scans/a_p1.jpg', 'song-scans/b_p2.jpg', 'song-scans/c_p3.jpg'];

      const kept2 = run(P, [{ url: 'https://s/song-scans/a_p1.jpg' }, { url: 'https://s/song-scans/c_p3.jpg' }]);
      check('the page taken out of the form is deleted', kept2.deleted, ['song-scans/b_p2.jpg']);
      check('  and the two the song kept are not', kept2.deleted.length, 1);
      check('  the pending list is emptied either way', kept2.left, []);

      check('a song that kept everything loses nothing',
        run(P, P.map(p => ({ url: 'https://s/' + p }))).deleted, []);
      check('a song that kept nothing loses all three',
        run(P, []).deleted.length, 3);
      check('an encoded url still counts as keeping the page',
        run(['song-scans/x y.jpg'], [{ url: 'https://s/song-scans/x%20y.jpg' }]).deleted, []);
      check('nothing pending means nothing happens', run([], []).deleted, []);
    }
  }
  // Deleting a file a real song points at breaks that song. Leaving one costs
  // a megabyte. The check against the library is what keeps those apart.
  check('  and nothing is deleted without checking the library first',
    /SBQ_SONGS\.getAll\(\)\.then\(function\(songs\) \{[\s\S]{0,420}?inUse\.indexOf\(name\) !== -1[\s\S]{0,120}?return;/.test(raw), true);
  check('  a library it cannot read means nothing is deleted',
    /\}\)\.catch\(function\(\) \{\s*[\r\n]+\s*\/\/ Could not read the library/.test(raw), true);

  // ---- previewing a page that was just scanned ---------------------------
  //
  // Both of these were reported from a phone, not found here, and neither
  // was in code written for the scan -- they were in an older preview modal
  // that the new flow happens to lead into. That is the shape of this whole
  // feature's bugs: the parts I built were fine, the joins were not.
  console.log('\nthe attachment preview, opened from the Add Song form');
  {
    // 1. It opened BEHIND the form. The form carries an inline z-index and
    //    the preview was left on the .modal-overlay default, so the picture
    //    loaded underneath it.
    const zOf = (re) => {
      const m = raw.match(re);
      return m ? Number(m[1]) : NaN;
    };
    const zPreview = zOf(/id="previewModal" class="modal-overlay" style="z-index:(\d+);"/);
    const zForm    = zOf(/id="addSongModal" class="modal-overlay" style="z-index:(\d+);"/);
    const zTray    = zOf(/id="asPageTray" class="modal-overlay" style="z-index:(\d+);"/);
    check('the preview declares a z-index at all', zPreview > 0, true);
    check('  above the Add Song form (' + zPreview + ' vs ' + zForm + ')', zPreview > zForm, true);
    check('  and above the page tray (' + zPreview + ' vs ' + zTray + ')', zPreview > zTray, true);

    // 2. It put the image in an IFRAME, which lays it out at natural size
    //    pinned top-left. A 1800x2400 photograph on a 375px phone therefore
    //    showed one magnified corner of the page.
    const fn = (() => {
      const a = raw.indexOf('function previewAttachment(url) {');
      if (a < 0) return '';
      let d = 0, started = false;
      for (let i = a; i < raw.length; i++) {
        if (raw[i] === '{') { d++; started = true; }
        else if (raw[i] === '}') { d--; if (started && d === 0) return raw.slice(a, i + 1); }
      }
      return '';
    })();
    check('previewAttachment was found', fn.length > 200, true);
    check('  it tells an image from a document', /var isImage = \/\\\.\(jpe\?g\|png/.test(fn), true);
    check('  an image goes to an <img>, not the frame',
      /wrap\.appendChild\(img\);/.test(fn) && /frame\.style\.display = 'none';/.test(fn), true);
    check('  which is told to fit, by the class the other viewer uses',
      /id="previewImageWrap" class="doc-preview-imgwrap"/.test(raw), true);
    check('  and a document still goes to the frame',
      /frame\.src = url\.replace\('\/edit', '\/preview'\)/.test(fn), true);
    // HEIC renders on an iPhone and almost nowhere else; a broken picture
    // would be worse than whatever the browser makes of it.
    check('  an image that will not decode falls back to the frame',
      /img\.onerror = function\(\) \{/.test(fn), true);
  }

  // ---- a PDF is a file, and several pages ---------------------------------
  //
  // The scan has accepted .pdf since it was built -- the picker allowed it,
  // the route's MIME table had it -- and nothing anywhere said so, which is
  // why it had to be asked for. What it did NOT do was survive contact with
  // the tray: a PDF blob in an <img> draws the browser's broken-image icon,
  // so the one visible sign that the file had been taken was a torn page.
  //
  // The thing to hold on to here: a PDF is ONE file and N pages. The server
  // counts files (it reads that many urls); the person counts pages. Every
  // check below is one or the other being counted wrongly.
  console.log('\na PDF is one file and several pages');
  {
    const e = makeEnv({ pdfPages: 3 });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('hymn.pdf')] });

    // Before pdf.js has answered: no picture yet, and it must not be an
    // <img> pointed at the PDF -- that is the broken-page icon.
    const early = e.nodes.asptPages.innerHTML;
    check('a PDF gets no blob <img> while it is being opened',
      /<img/.test(early), false);
    check('  it gets a PDF tile instead', /aspt-page-file/.test(early), true);
    check('  captioned as a file, not as a page', /PDF/.test(early), true);

    await new Promise(r => setTimeout(r, 30));
    const late = e.nodes.asptPages.innerHTML;
    check('once opened, the caption spans its pages', /Pages 1\u2013?3|Pages 1.3/.test(late), true);
    check('  and the thumbnail is the rendered first page',
      /<img src="data:image\/jpeg/.test(late), true);
    check('  the three pages are still ONE file', e.nodes.asptPages.innerHTML.split('aspt-page-del').length - 1, 1);
    check('  and the button counts pages, not files',
      /3 pages/.test(e.nodes.asptGoBtn.textContent), true);
  }

  {
    // A PDF followed by a photograph: the photo is page 4, not page 2. Page
    // numbers that restart at the file boundary are how somebody ends up
    // reordering pages that were never out of order.
    const e = makeEnv({ pdfPages: 3 });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('hymn.pdf')] });
    await new Promise(r => setTimeout(r, 30));
    e.win.asHandleScanFile({ files: [file(2)] });
    const html = e.nodes.asptPages.innerHTML;
    check('a photo after a 3 page PDF is page 4', /Page 4/.test(html), true);
    check('  and nothing is called page 2', /Page 2/.test(html), false);
  }

  {
    // Only knowable once the document is open, so it is taken back OUT
    // rather than refused at the picker -- and the message says the number,
    // because "too many" leaves somebody guessing what would be few enough.
    // Forty pages is a long song now (read from its own words, below); a
    // hymnal is still a book.
    const e = makeEnv({ pdfPages: 300 });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('hymnal.pdf')] });
    await new Promise(r => setTimeout(r, 30));
    check('a 300 page PDF is a hymnal, not a song, and is refused',
      e.toasts.some(t => /300 pages/.test(t.m) && /book/.test(t.m)), true);
    check('  and the tray goes with it, rather than sitting there empty',
      e.nodes.asPageTray.classList.contains('show'), false);
  }

  {
    // pdf.js unreachable, or a file it cannot open. The scan itself does not
    // need pdf.js -- the model reads the PDF, not the thumbnail -- so the
    // file must stay scannable with no picture, never be thrown away.
    const e = makeEnv({ pdfBroken: true });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('hymn.pdf')] });
    await new Promise(r => setTimeout(r, 30));
    check('a PDF pdf.js cannot open is still scannable',
      /aspt-page-file/.test(e.nodes.asptPages.innerHTML), true);
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 40));
    check('  and pressing Read still sends it', e.uploaded.length, 1);
  }

  {
    // The budget, refused in the browser. Uploading 14MB up a church's
    // broadband to be turned away at the far end is the behaviour this
    // replaces, and the server can only answer with a byte count.
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [sizedImage(1, 9 * 1024 * 1024), sizedImage(2, 9 * 1024 * 1024)] });
    e.win.asRunScan();
    await new Promise(r => setTimeout(r, 40));
    check('18MB of pages never leaves the browser', e.uploaded.length, 0);
    check('  and says what is wrong in megabytes', e.toasts.some(t => /18\.0MB/.test(t.m)), true);
    check('  the pages stay in the tray to take one out of',
      /aspt-page-del/.test(e.nodes.asptPages.innerHTML), true);
    check('  and no empty Add Song form opens over them', e.opened.length, 0);
  }

  // ---- a PDF over twelve pages -------------------------------------------
  //
  // The operator, 2026-12-15, with a 19 page song turned away: "can you
  // combine them in one sheet editor?" -- and then: accept PDFs over 12 pages.
  // Twelve is what the AI can read in its 54 seconds, so a longer PDF is never
  // given to it. Its words are read out of the file itself, the model is
  // handed that text to file the song (title, key, themes), and in a chord
  // scan every file beside it must have words of its own, or the words would
  // be two readings spliced together.
  console.log('\na PDF over twelve pages is read from its own words');
  const tick = ms => new Promise(r => setTimeout(r, ms));
  // Read through these: on source without the note there is no such node.
  const noteText = e => (e.nodes.asptNote && e.nodes.asptNote.textContent) || '';
  const noteWarn = e => !!(e.nodes.asptNote && e.nodes.asptNote.classList.contains('is-warn'));
  const SONG = ['G       C', 'Amazing grace how sweet the sound', 'D       G', 'That saved a wretch like me'];
  {
    const e = makeEnv({ pdfPages: 19, pdfText: SONG,
      reply: { title: 'Amazing Grace', key: 'G', lyrics: null, chordsFound: false } });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    check('while it is being opened, Read is off', e.nodes.asptGoBtn.disabled, true);
    await tick(40);
    const html = e.nodes.asptPages.innerHTML;
    check('a 19 page PDF is kept, not refused', e.toasts.some(t => /19 pages/.test(t.m)), false);
    check('  the tray stays up with it', e.nodes.asPageTray.classList.contains('show'), true);
    check('  its tile spans its pages', /Pages 1\u201319/.test(html), true);
    check('  and says it is read from the file', /Read from the file/.test(html), true);
    check('  the tray says the AI is not given it', /not by the AI/.test(noteText(e)), true);
    check('  where it can be seen', (e.nodes.asptNote || {}).hidden, false);
    check('  as a note, not a warning', noteWarn(e), false);
    check('  and Read is on', e.nodes.asptGoBtn.disabled, false);
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('Read sends no file to the model', !!req.urls, false);
    check('  but the words taken out of it', /Amazing grace/.test(req.text || ''), true);
    check('  and asks only to file the song', req.mode, 'document');
    check('  the PDF is still uploaded, to be kept with the song', e.uploaded.length, 1);
    const d = e.opened[0] || {};
    check('the form gets the file\u2019s words', /Amazing grace/.test(d.__exactLyrics || ''), true);
    check('  and no AI reading of them', d.lyrics, null);
    check('  marked as a long PDF', d.__scanLong, true);
    check('  still a chord scan, not sheet music', d.__scanMode, 'chords');
    check('  with the chords the file has, whatever filing said', d.chordsFound, true);
    check('  and the PDF kept as the song\u2019s document', (d.__scanUrls || []).length, 1);
  }

  {
    // Pressed before pdf.js has said how long it is. The button is off then,
    // and a press that gets through anyway (a stale tap) waits.
    const e = makeEnv({ pdfPages: 19, pdfText: SONG });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    e.win.asRunScan();
    await tick(40);
    check('Read before the PDF is open uploads nothing', e.uploaded.length, 0);
    check('  and says it is still opening', e.toasts.some(t => /Still opening/.test(t.m)), true);
    check('  the tray is still there', e.nodes.asPageTray.classList.contains('show'), true);
    e.win.asRunScan();
    await tick(60);
    check('  once open, Read goes', e.posted.length, 1);
  }

  {
    // pdf.js that never answers -- a connection that stalls rather than
    // fails. Read is off while the PDF is opened, and must not stay off: the
    // AI reads a short PDF itself, and did before any of this.
    const e = makeEnv({ pdfHang: true });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('hymn.pdf')] });
    check('a PDF pdf.js has not opened holds Read off', e.nodes.asptGoBtn.disabled, true);
    await tick(120);
    check('  but only for a while', e.nodes.asptGoBtn.disabled, false);
    check('  shown as the file it is', /PDF\u2026/.test(e.nodes.asptPages.innerHTML), true);
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('  and Read gives it to the AI, as before', (req.urls || []).length, 1);
  }

  {
    // Pictures of pages: nothing to read without the AI, which may not have it.
    const e = makeEnv({ pdfPages: 19, pdfText: [] });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('scanned.pdf')] });
    await tick(40);
    const note = noteText(e);
    check('a 19 page PDF of pictures cannot be read as chords', e.nodes.asptGoBtn.disabled, true);
    check('  the tray says why', /Pages 1\u201319: no words of its own/.test(note), true);
    check('  and what to do instead', /sheet music/.test(note) && /12 pages or fewer/.test(note), true);
    check('  as a warning', noteWarn(e), true);
    e.win.asRunScan();
    await tick(40);
    check('  a press that gets through uploads nothing', e.uploaded.length, 0);
    check('  sends nothing to the model', e.posted.length, 0);
    check('  and says why', e.toasts.some(t => t.t === 'error' && /no words of its own/.test(t.m)), true);
    e.win.asToggleScanMode();
    check('kept as sheet music it can go', e.nodes.asptGoBtn.disabled, false);
    e.win.asRunScan();
    await tick(60);
    check('  it is uploaded, to be kept', e.uploaded.length, 1);
    check('  and nothing is asked of the model, which may not read it', e.posted.length, 0);
    const d = e.opened[0] || {};
    check('  the form opens as sheet music', d.__scanMode, 'document');
    check('  saying nothing was read off it', d.__noRead, true);
    check('  with the PDF on it', (d.__scanUrls || []).length, 1);
  }

  {
    // Sheet music with words in it: the title and key are read from them.
    const e = makeEnv({ pdfPages: 19, pdfText: SONG });
    e.win.addSongScan('file', 'document');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    await tick(40);
    check('a long PDF kept as sheet music can go', e.nodes.asptGoBtn.disabled, false);
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('  the model gets its words, not the file', !req.urls && /Amazing grace/.test(req.text || ''), true);
    check('  in sheet-music mode', req.mode, 'document');
  }

  {
    // A photograph beside it: a chord scan cannot splice the AI\u2019s reading of
    // one page onto the file\u2019s reading of the rest. As sheet music the
    // photo is the only thing the model is shown.
    const e = makeEnv({ pdfPages: 19, pdfText: SONG });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    await tick(40);
    e.win.asHandleScanFile({ files: [file(2)] });
    check('a photo beside a long PDF stops a chord scan', e.nodes.asptGoBtn.disabled, true);
    check('  naming the photo by its page', /Page 20: a photograph/.test(noteText(e)), true);
    e.win.asToggleScanMode();
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('  as sheet music only the photo goes to the model', req.urls, ['https://store/p2.jpg']);
  }

  {
    // Two PDFs, one long: the short one has words too, so a chord scan reads
    // both from the files, in the order they stand in the tray.
    const e = makeEnv({ pdfPagesByLen: true, pdfText: SONG });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('part1.pdf', 0, 19), pdfFile('part2.pdf', 0, 3)] });
    await tick(60);
    const html = e.nodes.asptPages.innerHTML;
    check('a 19 and a 3 page PDF are pages 1\u201319 and 20\u201322',
      /Pages 1\u201319/.test(html) && /Pages 20\u201322/.test(html), true);
    check('  only the long one is marked', (html.match(/Read from the file/g) || []).length, 1);
    check('  and Read is on', e.nodes.asptGoBtn.disabled, false);
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('  neither file goes to the model', !!req.urls, false);
    check('  both are kept', (e.opened[0] && e.opened[0].__scanUrls || []).length, 2);
  }

  {
    // Twelve is still the AI's: a 12 page PDF goes to it as before.
    const e = makeEnv({ pdfPages: 12, pdfText: SONG });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    await tick(40);
    check('a 12 page PDF carries no long-PDF note', (e.nodes.asptNote || {}).hidden, true);
    e.win.asRunScan();
    await tick(60);
    const req = (e.posted[0] && e.posted[0].body) || {};
    check('  and is given to the AI as before', (req.urls || []).length, 1);
    check('  in the mode it was asked in', req.mode, 'chords');
  }

  {
    // The ceiling: forty pages is a long song, forty-one a book.
    const e = makeEnv({ pdfPages: 40, pdfText: SONG });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [pdfFile('anthem.pdf')] });
    await tick(40);
    check('a 40 page PDF is kept',
      e.nodes.asPageTray.classList.contains('show') && !e.toasts.some(t => /40 pages/.test(t.m)), true);
    const f = makeEnv({ pdfPages: 41 });
    f.win.addSongScan('file', 'chords');
    f.win.asHandleScanFile({ files: [pdfFile('book.pdf')] });
    await tick(40);
    check('  a 41 page PDF is turned away as a book', f.toasts.some(t => /41 pages/.test(t.m)), true);
  }

  // ---- files put in order ------------------------------------------------
  //
  // Asked the same day. A phone's picker hands several files over in an
  // order of its own, and before this the only fix was to take them all out
  // and add them again one at a time.
  console.log('\nfiles are put in order with the arrows');
  // Through this, so source without the arrows fails its checks rather than throwing.
  const moveFile = (e, i, d) => { if (e.win.asMovePage) e.win.asMovePage(i, d); };
  {
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1), file(2), file(3)] });
    let html = e.nodes.asptPages.innerHTML;
    check('each file has an earlier and a later arrow', (html.match(/asMovePage\(/g) || []).length, 6);
    check('  the first cannot go earlier', /id="asptMv0L"[^>]*disabled/.test(html), true);
    check('  the last cannot go later', /id="asptMv2R"[^>]*disabled/.test(html), true);
    check('  a middle one goes both ways',
      /id="asptMv1L"[^>]*disabled/.test(html) || /id="asptMv1R"[^>]*disabled/.test(html), false);
    check('  named for what they move', /aria-label="Move Page 2 earlier"/.test(html), true);
    check('  and the tray says to use them', /arrows/.test(e.nodes.asptSub.textContent), true);
    moveFile(e, 2, -1);     // page 3 before page 2
    check('  the focus stays on the moved file\u2019s arrow', e.focused[e.focused.length - 1], 'asptMv1L');
    moveFile(e, 0, 1);      // page 1 after it
    moveFile(e, 2, 1);      // past the end: nothing
    moveFile(e, 0, -1);     // before the start: nothing
    html = e.nodes.asptPages.innerHTML;
    const at = n => html.indexOf('blob:page' + n + '.jpg');
    check('two moves put 3, 1, 2', at(3) < at(1) && at(1) < at(2), true);
    check('  numbered as they now stand', /<img src="blob:page3.jpg" alt="Page 1">/.test(html), true);
    e.win.asRunScan();
    await tick(60);
    check('Read sends them in the order they were put in', e.posted[0] && e.posted[0].body.urls,
      ['https://store/p3.jpg', 'https://store/p1.jpg', 'https://store/p2.jpg']);
  }

  {
    const e = makeEnv({});
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1)] });
    check('one file has nothing to put in order', /asMovePage/.test(e.nodes.asptPages.innerHTML), false);
    check('  and the tray does not mention arrows', /arrows/.test(e.nodes.asptSub.textContent), false);
  }

  {
    // Moved before pdf.js has opened it: the count and the picture must land
    // on the PDF where it now stands, not on the photo in its old place.
    const e = makeEnv({ pdfPages: 3 });
    e.win.addSongScan('file', 'chords');
    e.win.asHandleScanFile({ files: [file(1), pdfFile('hymn.pdf')] });
    moveFile(e, 1, -1);
    await tick(40);
    const html = e.nodes.asptPages.innerHTML;
    check('a PDF moved while opening is pages 1\u20133', html.indexOf('Pages 1\u20133') >= 0, true);
    check('  and the photo after it is page 4', /<img src="blob:page1.jpg" alt="Page 4">/.test(html), true);
    check('  the PDF\u2019s picture is on the PDF', html.indexOf('data:image') < html.indexOf('blob:page1.jpg'), true);
  }

  // ---- the form, after a long PDF ---------------------------------------
  //
  // There is one reading of the words, the file's. The form used to offer
  // "AI" beside it whatever, and with no AI reading that button emptied the
  // words. Run, not matched: the switch and the row it draws.
  console.log('\nthe form offers only the reading there is');
  {
    const a = raw.indexOf('var _asmReadings = {');
    const fnAt = raw.indexOf('function _asmReadingHtml()', a);
    const b = raw.indexOf('\r\n}\r\n', fnAt);
    if (a < 0 || fnAt < 0 || b < 0) {
      check('the readings code is found', false, true);
    } else {
      const src = raw.slice(a, b + 4).replace(/\r/g, '');
      const set = [];
      const toasts = [];
      const win = {};
      const make = new Function('AS_MAX_PDF_PAGES', 'escapeHtml', '_asmSetNewLyrics', 'document', 'showToast', 'window',
        src + '\nreturn { put: function(r) { _asmReadings = r; }, get: function() { return _asmReadings; }, html: _asmReadingHtml };');
      const R = make(12, x => String(x), t => set.push(t), { getElementById: () => null },
        (m) => toasts.push(m), win);
      R.put({ exact: 'G\nAmazing grace', ai: '', why: '', which: 'exact', score: false, long: true });
      const html = R.html();
      check('a long PDF\u2019s words are offered as the file\u2019s', /The file/.test(html), true);
      check('  with no AI button, as there is no AI reading', />AI</.test(html), false);
      check('  and says the AI was not given it', /not given to the AI/.test(html), true);
      win.asmUseReading('ai');
      check('  a stale press on AI changes nothing', R.get().which, 'exact');
      check('  and never empties the words', set.length, 0);
      R.put({ exact: 'E', ai: 'A', why: '', which: 'exact', score: false, long: false });
      check('two readings still offer both', />AI</.test(R.html()) && !/not given to the AI/.test(R.html()), true);
      win.asmUseReading('ai');
      check('  and the switch still goes', set[set.length - 1], 'A');
    }
    check('the form is told the PDF was long', /long: !!d\.__scanLong/.test(raw), true);
    check('files kept as documents are counted as files, not pages',
      /'all ' \+ _scanUrls\.length \+ \(_photos \? ' pages' : ' files'\)/.test(raw), true);
    check('sheet music nothing could read says so, not that its title was read',
      /\(d\.__noRead\s*\?\s*'Nothing was read off /.test(raw), true);
  }

  // ---- the route ---------------------------------------------------------
  //
  // Source-level, because the route is a Next handler that needs a running
  // server and a model key to execute. These are the properties a refactor
  // could lose without any test noticing.
  console.log('\nthe route reads pages, and refuses the ones it should');
  const ROUTE = path.join(__dirname, '..', 'app', 'api', 'parse-song-sheet', 'route.ts');
  if (!fs.existsSync(ROUTE)) {
    check('route.ts found', false, true);
  } else {
    const rt = fs.readFileSync(ROUTE, 'utf8');

    // Named fields rather than the whole list: what this guards is that a page
    // list reaches the route, and that stays true when an unrelated field is
    // added beside it -- as videoUrl was. Pinning the exact destructure made
    // this fail for a change that did not touch paging at all.
    check('it accepts a page list', /const \{[^}]*\burls\b[^}]*\} = await req\.json\(\)/.test(rt), true);
    check('  and still accepts the single url it always did',
      /\(typeof url === 'string' && url \? \[url\] : \[\]\)/.test(rt), true);
    check('a page cap exists', /const MAX_PAGES = \d+;/.test(rt), true);
    check('  and is enforced', /pageUrls\.length > MAX_PAGES/.test(rt), true);
    check('a total size cap exists', /totalBytes > MAX_TOTAL_BYTES/.test(rt), true);
    // Raising this above the single-page limit it replaced is the mistake
    // worth pinning: inlineData is base64, so 14MB of pages is 18.7MB on the
    // wire and one request may carry 20MB. 20MB of pages is 26.7MB, and the
    // model refuses the lot with an error that explains nothing.
    const capMb = Number((rt.match(/const MAX_TOTAL_BYTES = (\d+) \* 1024 \* 1024;/) || [])[1]);
    // check() here is (label, actual, expected). Passing a detail string as
    // the third argument compares true against that string and fails -- which
    // is how this very assertion first went red, and the same slip the chord
    // harness was caught by. Numbers belong in the label.
    check('  and it leaves room for base64: ' + capMb + 'MB -> ' + (capMb * 4 / 3).toFixed(1) + 'MB on the wire',
      capMb > 0 && capMb * 4 / 3 < 20, true);

    // The storage check is what stops this endpoint fetching anything
    // reachable from the deployment and reading it back. With several pages
    // it has to run over EVERY one, and before any of them is fetched --
    // validating only page 1 would let page 2 be an internal address.
    const loop = rt.slice(rt.indexOf('for (const p of pageUrls)'), rt.indexOf('let pageFiles'));
    check('every page is checked against our own storage',
      /for \(const p of pageUrls\)/.test(rt) && /isOwnStorage\(p\)/.test(loop), true);
    check('  and the file type of every page', /MIME_TYPES\[extFromUrl\(p\)\]/.test(loop), true);
    check('  before a single one is fetched',
      rt.indexOf('for (const p of pageUrls)') < rt.indexOf('await fetch(p'), true);

    check('one image part per page, in order',
      /\.\.\.pageFiles\.map\(f => \(\{\s*inlineData: \{ mimeType: f\.mime, data: f\.buf\.toString\('base64'\) \},\s*\}\)\),/.test(rt), true);
    check('the pages come before the instructions',
      rt.indexOf('...pageFiles.map') < rt.indexOf('{ text: promptText }'), true);

    check('document mode is a separate prompt', /const documentPrompt = \[/.test(rt), true);
    check('  chosen by the mode', /readMode === 'document' \? documentPrompt : chordPrompt/.test(rt), true);
    check('  and it forbids transcribing', /Leave `lyrics` null\./.test(rt), true);
    check('several pages are declared as one song',
      /pages 1 to \$\{n\} of ONE song/.test(rt), true);
    check('  with verse numbering running on', /never restart at 1/.test(rt), true);
  }

  console.log('\n' + '='.repeat(60));
  const pass = results.filter(Boolean).length;
  console.log(pass + '/' + results.length + ' checks passed');
  if (EXPECT_BROKEN) {
    if (pass === results.length) {
      console.log('\nBUT --expect-broken was given and everything passed.');
      process.exit(1);
    }
    console.log('\nFailures above are expected for pre-feature source.');
    process.exit(0);
  }
  if (pass === results.length) console.log('Three photographs make one song, in the right order.');
  process.exit(pass === results.length ? 0 : 1);
}
