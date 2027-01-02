'use strict';
// Harness for the LCD rail following the operator, and a slide that is not
// deleted or moved without a word (2027-01-02).
//
// WHY THIS EXISTS
// Three asks in one message:
//   1. "when the user first opens the order, the first section will expand
//      while all others collapse. When the user navigates by pressing the
//      down and up button, which ever slides is selected, that section will
//      open and the other sections will automatically be closed so that the
//      user will know where they are currently"
//   4. "For the delete button in those individual slides, if a user clicks
//      on any of them, it will first prompt the user where to delete it or
//      not instead of just removing it straight away. But when another user
//      is editing the same slide, then deleting and repositioning will be
//      locked"
//   5. "is it possible for another device to change the background of the
//      slides without the need to refresh the changes ... it will instantly
//      change the background without reloading"
//
// (5) is one line, and it is the line that matters: every section's
// background now goes on by itself, where before only the section holding
// the slide on the wall did and the rest waited behind the banner. It is
// the one exception to "the banner for everything else" (gotcha 193), and
// it is safe where words are not -- a background cannot destroy a line
// somebody is typing.
//
// What is RUN rather than matched:
//   - _lcdFoldOnly, which sections end up folded, and whether it reports a
//     change at all. A render on every selection inside one section would
//     rebuild the rail dozens of times a service.
//   - _lcdFocusSection: the rule that it acts only when the selection moves
//     to ANOTHER section, so a section opened by hand survives.
//   - lcdToggleSectionCollapse keeping the focus in step -- without it a
//     section folded by hand can never be reopened by selecting a slide.
//   - _lcdSlideSay and _lcdSlideHeldElsewhere.
//   - _lcdDeleteSlideBox end to end: it asks, it does nothing on "Keep it",
//     it deletes on "Delete slide", and it asks AGAIN after the answer
//     whether the slide is still there and still free.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/lcd-focus-and-guard-harness.js [file] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = name => {
  const a = SRC.indexOf('\n  function ' + name + '(');
  if (a < 0) return '';
  const z = SRC.indexOf('\n  }', a);
  return z < 0 ? '' : SRC.slice(a, z + 4);
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

function el(id, attrs) {
  const e = { id: id, _attrs: Object.assign({}, attrs || {}), isConnected: true, nodeType: 1 };
  e.getAttribute = n => (n in e._attrs ? e._attrs[n] : null);
  return e;
}

// ===========================================================================
// 1. Which sections end up folded (run)
// ===========================================================================
console.log('\n1. One section open at a time (run)');
const foldSrc = fn('_lcdFoldOnly');
const focusSrc = fn('_lcdFocusSection');
const idsSrc = fn('_lcdSectionIds');
check('_lcdFoldOnly is in the source', !!foldSrc);
check('_lcdFocusSection is in the source', !!focusSrc);
check('_lcdSectionIds is in the source', !!idsSrc);

function foldRig(sections, collapsed, focus) {
  const log = { renders: 0 };
  const store = Object.assign({}, collapsed || {});
  const api = new Function('_lcdCollapsedSections', 'document', '_lcdRenderCompactRail', 'log', 'start',
    foldSrc + idsSrc + focusSrc + `
    _lcdFocusSec = start || '';
    return { fold: _lcdFoldOnly, focus: _lcdFocusSection,
             ids: _lcdSectionIds, at: function() { return _lcdFocusSec; } };`)(
      store,
      { querySelectorAll: () => sections.map(id => el(id)) },
      () => { log.renders++; },
      log, focus || '');
  return { api, store, log };
}

if (foldSrc && focusSrc && idsSrc) {
  const SECS = ['s1', 's2', 's3'];
  let r = foldRig(SECS, {}, '');
  const moved = r.api.fold('s1', SECS);
  check('every other section folds', !!r.store.s2 && !!r.store.s3 && !r.store.s1,
    JSON.stringify(r.store));
  check('...and it says it moved', moved === true);
  // Folding to what is already folded must report NOTHING, or the rail is
  // rebuilt on every selection inside one section.
  check('folding to the same thing moves nothing', r.api.fold('s1', SECS) === false);

  r = foldRig(SECS, { s2: true, s3: true }, 's1');
  check('a selection in the open section costs no render',
    r.api.focus('s1') === false && r.log.renders === 0, r.log.renders);
  check('a selection in another section opens it', r.api.focus('s2') === true && r.log.renders === 1);
  check('...and folds the one before', !!r.store.s1 && !r.store.s2, JSON.stringify(r.store));
  check('...and the rail is drawn again', r.log.renders === 1);

  // A section the operator opened BY HAND stays open while they work in it:
  // the focus only moves when the selection crosses into another section.
  r = foldRig(SECS, { s2: true, s3: true }, 's1');
  delete r.store.s3;                      // opened by hand
  check('a section opened by hand survives a selection in the open one',
    r.api.focus('s1') === false && !r.store.s3, JSON.stringify(r.store));
  check('...and is folded once the selection really moves',
    r.api.focus('s2') === true && !!r.store.s3, JSON.stringify(r.store));

  // Nothing, and a section that is not there, change nothing.
  r = foldRig(SECS, { s2: true, s3: true }, 's1');
  check('no section does nothing', r.api.focus('') === false && r.log.renders === 0);
  check('a section that is not in the order does nothing',
    r.api.focus('sX') === false && r.log.renders === 0);
  check('...and does not become the focus', r.api.at() === 's1', r.api.at());
  // force is for the first open, which has no previous focus to differ from.
  r = foldRig(SECS, {}, 's1');
  check('force folds even when the focus has not moved', r.api.focus('s1', true) === true);
}

// ===========================================================================
// 2. A hand fold keeps the focus in step (source + run)
// ===========================================================================
console.log('\n2. Folding by hand (run)');
const togSrc = fn('lcdToggleSectionCollapse');
check('lcdToggleSectionCollapse is in the source', !!togSrc);
if (togSrc) {
  // Run against the text: lcdToggleSectionCollapse closes over _lcdFocusSec,
  // and rewriting that name to get at it would be testing the rewrite.
  check('unfolding by hand makes that section the focus',
    /delete _lcdCollapsedSections\[sectionId\]; _lcdFocusSec = sectionId;/.test(togSrc), togSrc.slice(0, 200));
  // Without this a section folded by hand can never be reopened by selecting
  // a slide in it: the focus would still name it, so _lcdFocusSection returns
  // early every time.
  check('folding the focused section lets the focus go',
    /if \(_lcdFocusSec === sectionId\) _lcdFocusSec = '';/.test(togSrc));
  check('the rail still holds its scroll first (gotcha 73)',
    togSrc.indexOf('_lcdRailHoldScroll') < togSrc.indexOf('_lcdCollapsedSections[sectionId]'));
}

// ===========================================================================
// 3. The first open folds everything but the first section (source)
// ===========================================================================
console.log('\n3. The first open (source)');
check('the first open is done once per order',
  has(/if \(_foldOid && _lcdFoldFor !== _foldOid && sections\.length\) \{/));
check('...and opens the FIRST section', has(/_lcdFoldOnly\(sections\[0\]\.id, sections\.map/));
check('...before the rows are built, which read the folded set',
  SRC.indexOf('_lcdFoldOnly(sections[0].id') < SRC.indexOf("var _collapsed = !!_lcdCollapsedSections[sectionId]"));
check('the selection opens its own section', has(/_lcdFocusSection\(box\.getAttribute\('data-section'\) \|\| ''\)/));
check('...and so does a deck page, which does not go through selectSlideBox',
  /_lcdFocusSection\(sectionId\)/.test(fn('projectPptPage')));

// ===========================================================================
// 4. A slide is not deleted without a word (run)
// ===========================================================================
console.log('\n4. Deleting a slide asks first (run)');
const delSrc = fn('_lcdDeleteSlideBox');
const saySrc = fn('_lcdSlideSay');
const heldSrc = fn('_lcdSlideHeldElsewhere');
check('_lcdDeleteSlideBox is in the source', !!delSrc);
check('_lcdSlideSay is in the source', !!saySrc);
check('_lcdSlideHeldElsewhere is in the source', !!heldSrc);

function delRig(opts) {
  opts = opts || {};
  const log = { asked: null, deleted: 0, said: [] };
  let answer = opts.answer;
  const api = new Function('window', 'showToast', 'edIsLockedByOther', '_edSlideKey',
    '_lcdSlideText', '_lcdDeleteSlideNow', 'log',
    delSrc + saySrc + heldSrc + '\nreturn _lcdDeleteSlideBox;')(
      { lhcAskDelete: opts.noAsk ? undefined : function(o) { log.asked = o; return Promise.resolve(answer); } },
      (m) => { log.said.push(m); },
      () => !!opts.locked,
      (b) => 'lcd:' + (b && b.id),
      () => opts.words === undefined ? 'Pastor: In the name of the Father.' : opts.words,
      (b) => { log.deleted++; if (opts.onDelete) opts.onDelete(b); },
      log);
  return { api, log };
}

if (delSrc && saySrc && heldSrc) {
  // The words of the slide are what the question names.
  const say = new Function('_lcdSlideText', saySrc + '\nreturn _lcdSlideSay;')(
    () => '  In the   name\nof the Father.  ');
  check('the question names the slide\'s words', say({}) === 'In the name of the Father.', say({}));
  const long = new Function('_lcdSlideText', saySrc + '\nreturn _lcdSlideSay;')(
    () => 'x'.repeat(200));
  check('...cut short when they are long', long({}).length === 89 && /\u2026$/.test(long({})), long({}).length);
  const broke = new Function('_lcdSlideText', saySrc + '\nreturn _lcdSlideSay;')(
    () => { throw new Error('no'); });
  check('...and a slide whose words cannot be read is not a crash', broke({}) === '');

  let r = delRig({ answer: false });
  r.api(el('b1', {}));
  check('the question is asked', !!r.log.asked);
  check('...naming what is going', /In the name of the Father/.test(r.log.asked.detail || ''), JSON.stringify(r.log.asked));
  check('...and saying Undo puts it back', /Undo/.test(r.log.asked.message || ''));
  check('...with the options lhcAskDelete really takes',
    'detail' in r.log.asked && 'message' in r.log.asked && !('note' in r.log.asked),
    Object.keys(r.log.asked).join());
}

// The promise answers are asynchronous, so everything that depends on one
// runs at the end (a check appended after the summary never runs at all).
function finish() {
  console.log('\n==================================================================');
  console.log(passed + ' passed, ' + failed + ' failed');
  if (EXPECT_BROKEN) {
    if (failed === 0) { console.log('EXPECTED FAILURES, got none -- the harness proves nothing.'); process.exit(1); }
    console.log('(--expect-broken: ' + failed + ' failed as expected)');
    process.exit(0);
  }
  process.exit(failed ? 1 : 0);
}

(async () => {
  if (delSrc && saySrc && heldSrc) {
    let r = delRig({ answer: false });
    r.api(el('b1', {}));
    await new Promise(s => setTimeout(s, 0));
    check('"Keep it" deletes nothing', r.log.deleted === 0, r.log.deleted);

    r = delRig({ answer: true });
    r.api(el('b1', {}));
    await new Promise(s => setTimeout(s, 0));
    check('"Delete slide" deletes it', r.log.deleted === 1, r.log.deleted);

    // The slide can go, or be claimed, while the question is up.
    r = delRig({ answer: true });
    const gone = el('b2', {});
    r.api(gone);
    gone.isConnected = false;
    await new Promise(s => setTimeout(s, 0));
    check('a slide that went while the question was up is not deleted again',
      r.log.deleted === 0 && /no longer available/.test(r.log.said.join(' ')), r.log.deleted);

    // A slide another device is editing is not deleted at all.
    r = delRig({ answer: true, locked: true });
    r.api(el('b3', {}));
    await new Promise(s => setTimeout(s, 0));
    check('a slide another device holds is never asked about', r.log.asked === null);
    check('...and is not deleted', r.log.deleted === 0);
    check('...with a word saying why',
      /someone else is editing this slide/i.test(r.log.said.join(' ')), r.log.said.join(' '));

    // With no question available at all the old behaviour stands, rather
    // than a slide that can never be deleted.
    r = delRig({ noAsk: true });
    r.api(el('b4', {}));
    check('with no question to ask, it still deletes', r.log.deleted === 1);

    // ================================================================
    console.log('\n5. The lock covers moving a slide too (source)');
    check('the rail drag refuses a slide another device holds',
      /if \(lv\.kind === 'slide'\) \{[^]*?_lcdSlideHeldElsewhere\(_lb, 'Moving this slide'\)\) return;/.test(fn('_lcdPtrDown')));
    check('...before the drag is armed',
      fn('_lcdPtrDown').indexOf('_lcdSlideHeldElsewhere') < fn('_lcdPtrDown').indexOf('_lcdPtr = {'));

    console.log('\n6. A background arrives without a refresh (source)');
    check('every changed section\'s background goes on, not just the live one',
      has(/var wantBg = tplD\.bgs\.slice\(\);/));
    check('...and the live-slide filter is gone',
      !has(/var wantBg = liveSec \? tplD\.bgs\.filter/));
    check('the busy guard stays: it is about held words, not backgrounds',
      has(/if \(wantBg\.length && !_orderSyncScreenBusy\(\)\) \{/));
    check('backgrounds are still taken BEFORE any redraw (gotcha 94)',
      SRC.indexOf('var wantBg = tplD.bgs.slice();') < SRC.indexOf('applied = _orderSyncApplyDelta(res.items, [], [], eSplit.live, []);'));
    check('what went on is said, and where',
      has(/_orderSyncFlashSections\(tookBg\);/));
    check('...for three seconds', has(/var ORDER_SYNC_FLASH_MS = 3000;/));

  }
  // The summary runs whether or not the block above did. Inside it, a
  // source that lacks those functions printed no summary and exited 0 --
  // a false green against the very source the harness exists to fail on.
  finish();
})();
