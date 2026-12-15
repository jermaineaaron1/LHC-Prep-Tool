'use strict';
// Harness for setting a slide's background from a phone (2026-12-15).
//
// WHY THIS EXISTS
// From the operator: "For the phone version of the LCD projection, I don't
// see the pictures that we're added by another user from another device, can
// you check on it. I should be able to [make] the background changes through
// my phone too".
//
// MEASURED at 375px on the 24 Dec order before anything was changed, because
// two of the three things this could have been were NOT broken:
//   - the Background window DOES hold every shared picture (50 of them):
//     loadBackgrounds() re-reads lhc_backgrounds on every open;
//   - a background another device set DOES draw in Program/Live;
//   - but .lcd-lower-row -- the Media Tray, the only place on a desk where
//     the library is browsable -- is `display: none !important` below 768px
//     (gotcha 105), and the ONLY background button in the page is the one
//     inside the Slide Editor window, behind a double-tap on a rail slide.
// So what was missing was a door. This is about the door, and about the two
// things either side of it that would make the door useless.
//
// What is RUN rather than matched:
//   - lcdSlideBackground, the door itself, including its refusal with no
//     slide chosen. A background is keyed by a slide's place in its section
//     (gotcha 141), so opening the window with nothing chosen would quietly
//     write onto whatever was selected last -- found on a Sunday, not now.
//   - _bgSayWhichSlide, which is the only thing on a phone that says what the
//     window is about.
//   - the shared-index merge, over rows as another device leaves them: the
//     operator's actual complaint is "I don't see the pictures", and this is
//     the step that puts them in front of them.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/phone-background-harness.js [file] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = name => {
  const m = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  return m ? m[0] : '';
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

// ===========================================================================
// 1. The door
// ===========================================================================
console.log('\n1. A Background button on the slide row (run)');

const doorSrc = fn('lcdSlideBackground');
check('lcdSlideBackground is in the source', !!doorSrc);

function runDoor(opts) {
  const log = { toasts: [], opened: 0, selected: [] };
  const box = opts.box;
  const sandbox = {
    selectedSlideBox: opts.selectedSlideBox === undefined ? null : opts.selectedSlideBox,
    document: {
      querySelector: function (sel) {
        return (sel === '#woWorshipOrder .wo-slide-box.selected') ? (opts.domSelected || null) : null;
      }
    },
    showToast: function (m, k) { log.toasts.push(k + ': ' + m); },
    selectSlideBox: function (b) { log.selected.push(b && b.name); },
    openBackgroundModal: function () { log.opened++; }
  };
  new Function('selectedSlideBox', 'document', 'showToast', 'selectSlideBox', 'openBackgroundModal',
    doorSrc + '\nlcdSlideBackground();')(
    sandbox.selectedSlideBox, sandbox.document, sandbox.showToast, sandbox.selectSlideBox, sandbox.openBackgroundModal);
  return log;
}
const mkBox = (name, selected, connected) => ({
  name: name, isConnected: connected !== false,
  classList: { contains: c => c === 'selected' ? !!selected : false }
});

if (doorSrc) {
  let r = runDoor({ selectedSlideBox: null, domSelected: null });
  check('with no slide chosen it says so', r.toasts.length === 1 && /slide first/i.test(r.toasts[0]), JSON.stringify(r.toasts));
  check('...and does NOT open the window onto whatever was last selected', r.opened === 0);

  r = runDoor({ selectedSlideBox: mkBox('A', true) });
  check('with a slide chosen it opens the window', r.opened === 1);
  check('...and does not re-select a slide that is already selected', r.selected.length === 0);

  r = runDoor({ selectedSlideBox: mkBox('B', false) });
  check('a slide held but not marked selected is selected first', r.selected.join() === 'B' && r.opened === 1);

  // A slide that has been drawn again is a stale reference: its background
  // would be written by a place in the DOM it is no longer in.
  r = runDoor({ selectedSlideBox: mkBox('C', true, false) });
  check('a stale slide reference is refused, not used', r.opened === 0 && r.toasts.length === 1);

  r = runDoor({ selectedSlideBox: null, domSelected: mkBox('D', true) });
  check('...and the DOM is asked when nothing is held', r.opened === 1);
}

check('the button is on the slide row, beside All Slides and Add Slide',
  has(/<button class="lcd-slide-nav-btn" id="lcdSlideBgBtn" onclick="WO\.lcdSlideBackground\(\)"/));
check('...and is exported, or the markup calls nothing',
  has(/\n    lcdSlideBackground: lcdSlideBackground,/));
check('the row may wrap, so a phone does not push it off the screen',
  has(/\.lcd-slide-nav \{[^}]*max-width: 100%;/));
check('...and the new button does not take the row\'s auto margin',
  !has(/class="lcd-slide-nav-btn wide" id="lcdSlideBgBtn"/));

// The door is needed because the tray is not there. If that ever changes,
// this check is the reminder to revisit the door rather than keep both.
check('the Media Tray is still hidden on a phone, which is why the door exists',
  has(/#worshipOrderView\.lcd-mode \.lcd-lower-row \{ display: none !important; \}/));
// ...and ONLY where it is the only door. Measured: a fifth button on that row
// wraps it to two lines and takes 36px at 1024, 40px at 1280 and 48px at
// 1440 -- out of the projection, in the band gotcha 105 says is zero-sum.
check('...and the door is not shown where the tray already is',
  has(/@media \(min-width: 769px\) \{\r?\n    #worshipOrderView\.lcd-mode #lcdSlideBgBtn \{ display: none; \}\r?\n  \}/));

// ===========================================================================
// 2. Which slide the window is about
// ===========================================================================
console.log('\n2. The window says which slide (run)');

const saySrc = fn('_bgSayWhichSlide');
check('_bgSayWhichSlide is in the source', !!saySrc);

function runSay(opts) {
  const el = { textContent: '', style: { display: '' } };
  let siblings = [];
  const holder = { querySelectorAll: () => siblings };
  const box = opts.box ? Object.assign({ closest: () => (opts.noHolder ? null : holder) }, opts.box) : null;
  // The siblings must hold the SAME object the function is given, or indexOf
  // finds nothing and the stub, not the code, decides the answer.
  siblings = (opts.siblings || []).map(x => (x === 'SELF' ? box : x));
  const sandbox = {
    $: s => (s === 'woBgModalFor' ? (opts.noEl ? null : el) : null),
    selectedSlideBox: box,
    document: { querySelector: () => null },
    _lcdSlideItemTitle: () => opts.title
  };
  new Function('$', 'selectedSlideBox', 'document', '_lcdSlideItemTitle',
    saySrc + '\n_bgSayWhichSlide();')(
    sandbox.$, sandbox.selectedSlideBox, sandbox.document, sandbox._lcdSlideItemTitle);
  return el;
}

if (saySrc) {
  let el = runSay({ box: { isConnected: true }, title: 'Absolution liturgy', siblings: ['x', 'SELF', 'y'] });
  check('it names the item and the slide', el.textContent === 'For Absolution liturgy \u00b7 slide 2', el.textContent);
  check('...and shows itself', el.style.display === '');

  el = runSay({ box: null, title: 'x' });
  check('with no slide it hides rather than lying', el.style.display === 'none' && el.textContent === '');

  el = runSay({ box: { isConnected: true }, title: '', siblings: ['SELF'] });
  check('an item with no title still reads as something', /For the chosen slide/.test(el.textContent), el.textContent);

  el = runSay({ box: { isConnected: true }, title: 'Hymn', siblings: [] });
  check('a slide not found among its siblings drops the number rather than printing 0',
    el.textContent === 'For Hymn', el.textContent);

  el = runSay({ box: { isConnected: false }, title: 'Hymn', siblings: ['SELF'] });
  check('a stale slide hides the line rather than naming a slide that has gone',
    el.style.display === 'none', el.textContent);
}

check('the window carries the line', has(/id="woBgModalFor"/));
check('...and it is filled on every open', /_bgSayWhichSlide\(\);/.test(fn('openBackgroundModal')));

// ===========================================================================
// 3. The pictures another device added reach the library
// ===========================================================================
console.log('\n3. A picture added elsewhere reaches this device (run)');

const loadSrc = fn('loadBackgroundsFromSupabase');
check('loadBackgroundsFromSupabase is in the source', !!loadSrc);

function runLoad(rows, mine) {
  const saved = (mine || []).slice();
  let painted = 0;
  const sb = {
    from: () => ({
      select: () => ({ then: cb => { cb({ data: rows, error: null }); return { catch: () => {} }; } })
    })
  };
  new Function('getSupabaseClient', 'savedBackgrounds', 'renderBackgroundLibrary', '_lcdRenderMediaTray',
    '_bgIndexSays', '_bgMigrated', '_bgRepoint', '_bgCatColumn', '_bgMigrating', 'console',
    loadSrc + '\nloadBackgroundsFromSupabase();')(
    () => sb, saved, () => { painted++; }, () => {},
    () => 'same', () => {}, () => {}, true, {}, console);
  return { saved, painted };
}

if (loadSrc) {
  const row = {
    id: 'bg_other_device', type: 'image', name: 'dawn.jpg', category: 'background',
    url: 'https://x.supabase.co/storage/v1/object/public/Liturgy%20Files/orders/images/dawn.jpg',
    storage_path: 'orders/images/dawn.jpg'
  };
  let out = runLoad([row], []);
  check('a row this device has never seen becomes a library item', out.saved.length === 1);
  const got = out.saved[0] || {};
  // renderBackgroundLibrary draws an image from bg.data, so an item whose
  // data is empty is a tile with no picture in it -- which is exactly what
  // "I don't see the pictures" looks like.
  check('...with a picture address the library can draw', got.data === row.url, got.data);
  check('...and the path a delete would need', got.path === row.storage_path && got.storagePath === row.storage_path);
  check('...and the url a deck would be expanded from', got.url === row.url && got.cloudUrl === row.url);
  check('...and the drawer it was filed in', got.category === 'background', got.category);
  check('...and the library is repainted, or it is there and unseen', out.painted === 1);

  // A document is expanded from its url, not drawn, so it carries no data.
  out = runLoad([Object.assign({}, row, { id: 'd1', type: 'document', name: 'deck.pptx' })], []);
  check('a document arrives without a picture to draw', out.saved[0].data === '' && out.saved[0].url === row.url);

  out = runLoad([row], [{ id: 'bg_other_device', type: 'image', data: row.url }]);
  check('a row this device already has is not added twice', out.saved.length === 1);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(failed ? 1 : 0);
