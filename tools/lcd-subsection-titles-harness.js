'use strict';
// Harness for deleting a subsection, scoping a background, and slide titles.
//
// WHY THIS EXISTS
// From the operator (2026-12-09), on three marked-up screenshots of the LCD
// console:
//   1. Red boxes drawn in the empty space of every liturgy subsection
//      heading, where a reading already had a bin: "Allow the user to delete
//      subsections and all the slides within".
//   2. "Apply to All" crossed out in the background dialog, with "Apply to
//      this whole section" and "Apply to this Subsection" written beside it:
//      "The user can apply a picture to the whole section currently in or
//      just the subsection currently in, but not the entire order".
//   3. The gap under GOSPEL RESPONSE circled: "why is there a huge gap
//      between the title and the text. Also, how can I add this sort of
//      titles in other slides ... a title like this will look really
//      presentable and striking".
//
// THE FACTS THIS GUARDS
//
// 1. A REMOVAL MUST NOTE ITS KIND, or it does not stick. SBQ.saveOrder is
//    upsert-then-prune and refuses to clear a whole item_type unless the
//    removal said so (gotcha 122). Taking out the last liturgy of a service
//    without the note leaves the stored row, and it is back on the next
//    refresh. This is invisible until the LAST item of a kind goes.
//
// 2. THE RAIL'S SCROLL IS HELD BEFORE THE REBUILD, not after (gotcha 73).
//    Rewriting the rail clamps its scroller to the top and the watcher then
//    reveals the projecting slide, throwing the operator somewhere else
//    mid-service.
//
// 3. A SLIDE'S TITLE IS AN ORDINARY LINE. The save collectors read
//    `.wo-slide-line` elements' textContent and nothing else, so the marker
//    characters have to stay IN the text. Drawing the title without them
//    looks tidier and silently strips it on the next save.
//
// 4. THE GAP WAS TWO EMPTY LINES, NOT ONE. _lcdSlideText sent the title with
//    "\n\n", and the renderers then joined a display:block title to the next
//    line with a <br> -- each worth a full line box, about 200px at the
//    projected size. Measured in the browser at 1728px/124.8px: 495px before,
//    95px after.
//
// USAGE
//   node tools/lcd-subsection-titles-harness.js                 # ../Index.html
//   node tools/lcd-subsection-titles-harness.js path/to/file.html
//   node tools/lcd-subsection-titles-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the change
// (`git show 2aa1881:Index.html > x`).
//
// Exit code 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');
const { El, makeDocument } = require('./minidom.js');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = name => {
  const m = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  return m ? m[0] : '';
};
const topVar = name => {
  const m = SRC.match(new RegExp('\\n  var ' + name + ' = [^\\n]*'));
  return m ? m[0] : '';
};

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ok   ' + name); }
  else {
    failed++;
    console.log('  FAIL ' + name);
    if (detail) console.log('       ' + String(detail).slice(0, 400).replace(/\n/g, '\n       '));
  }
}
// For an assertion ABOUT the fix: on pre-change source the slice is missing,
// so this must fail rather than quietly pass on an empty string.
function fixPresent(label, got) { check((EXPECT_BROKEN ? 'ABSENT: ' : '') + label, !!got); }
function section(t) { console.log('\n' + t); }

const escapeHtml = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const escapeJsArg = s => escapeHtml(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

// ---------------------------------------------------------------------------
// 1. The title line: a line of the slide's own words
// ---------------------------------------------------------------------------
section('1. A title is an ordinary line, markers and all');

const titleSlices = ['_slideTitleOf', '_slideTitleLine'].map(fn);
const titleRe = topVar('_SLIDE_TITLE_RE');
fixPresent('_slideTitleOf is in the source', titleSlices[0]);
fixPresent('_slideTitleLine is in the source', titleSlices[1]);
fixPresent('_SLIDE_TITLE_RE is in the source', titleRe);

let T = null;
if (titleSlices.every(Boolean) && titleRe) {
  // eslint-disable-next-line no-new-func
  T = new Function(titleRe + '\n' + titleSlices.join('\n') +
    '\nreturn { of: _slideTitleOf, line: _slideTitleLine };')();
}
check('they load and run', !!T);

if (T) {
  check('a marked line gives up its title', T.of('≡ Gospel Response ≡') === 'Gospel Response');
  check('ordinary words are not a title', T.of('P: This is the Gospel of our Lord') === '');
  check('a half-marked line is not one', T.of('≡ Gospel Response') === '');
  check('an empty marker is not one', T.of('≡  ≡') === '');
  check('null is not one', T.of(null) === '');
  check('it round-trips', T.of(T.line('Call to Worship')) === 'Call to Worship');
  check('...with the markers in the written line', T.line('X') === '≡ X ≡');
  // A title the operator typed with stray spaces still reads.
  check('surrounding space does not stop it', T.of('  ≡ Gathering ≡  ') === 'Gathering');
}

// ---------------------------------------------------------------------------
// 2. The console draws it as a title WITHOUT losing the markers
// ---------------------------------------------------------------------------
section('2. The console styles it, and the save still sees it');

const lineSrc = fn('_slideLineHtml');
const blank = topVar('_BLANK_SLIDE_LINE');
fixPresent('_slideLineHtml knows about titles', /_slideTitleOf\(/.test(lineSrc) ? lineSrc : '');

let L = null;
if (lineSrc && blank && titleRe && titleSlices.every(Boolean)) {
  // eslint-disable-next-line no-new-func
  L = new Function('escapeHtml', blank + '\n' + titleRe + '\n' + titleSlices.join('\n') + '\n' + lineSrc +
    '\nreturn _slideLineHtml;')(escapeHtml);
}
check('the line builder loads', !!L);

if (L) {
  const titleHtml = L('≡ Gospel Response ≡');
  check('a title line carries the title class', /wo-slide-line--title/.test(titleHtml), titleHtml);
  check('...and is still a .wo-slide-line', /class="wo-slide-line /.test(titleHtml), titleHtml);
  // THE load-bearing one: every save collector reads this element's
  // textContent, so the markers must survive the round trip.
  const shown = titleHtml.replace(/<[^>]*>/g, '');
  check('...and its text still carries the markers, so a save keeps it',
    shown === '≡ Gospel Response ≡', JSON.stringify(shown));
  const plain = L('P: This is the Gospel of our Lord');
  check('an ordinary line is untouched', !/--title/.test(plain), plain);
}

// ---------------------------------------------------------------------------
// 3. The gap: one newline, and no <br> beside a block
// ---------------------------------------------------------------------------
section('3. The gap under a title');

const joinSrc = fn('_joinSlideLines');
fixPresent('_joinSlideLines is in the source', joinSrc);
// ONE definition, three call sites: _projectionHtmlRich, _projectionHtml and
// _litProjectionHtml are all module-level, so a second copy would only be a
// second chance for the rule to drift.
check('one definition of the join, not a copy per renderer',
  (SRC.match(/function _joinSlideLines\(parts\) \{/g) || []).length === 1,
  (SRC.match(/function _joinSlideLines\(parts\) \{/g) || []).length + ' copies');
check('...and all three renderers use it',
  (SRC.match(/_joinSlideLines\((result|_lines)\)/g) || []).length === 3,
  (SRC.match(/_joinSlideLines\([a-z_]+\)/g) || []).join(', '));

let J = null;
if (joinSrc) {
  // eslint-disable-next-line no-new-func
  J = new Function(joinSrc + '\nreturn _joinSlideLines;')();
}
check('the join loads', !!J);

if (J) {
  const block = '<span style="font-family:Cinzel,serif;display:block;">Gospel Response</span>';
  const out = J([block, 'P: This is the Gospel of our Lord']);
  check('no <br> after a block title', !/<br>/.test(out), out);
  check('two plain lines still get one', J(['a', 'b']) === 'a<br>b');
  check('a blank line between two still breaks twice', J(['a', '', 'b']) === 'a<br><br>b');
  check('one piece needs no separator', J(['only']) === 'only');
  const foot = '<span style="display:block;text-align:right;">John 1:1</span>';
  check('a footnote block is the same', !/<br>/.test(J(['words', foot])), J(['words', foot]));
}

// The text the projector is handed: ONE newline, not two.
const slideTextSrc = fn('_lcdSlideText');
check('_lcdSlideText sends the title with a single newline',
  /scriptureTitle\.textContent \+ ' ≡\\n' \+ text/.test(slideTextSrc),
  (slideTextSrc.match(/text = '≡[^\n]*/) || [''])[0]);
check('...and not the blank line that made the gap',
  !/≡\\n\\n' \+ text/.test(slideTextSrc));

// The spacing scales with the words. Since the colour went in it is built
// in ONE place -- window.lhcTitleStyle -- so this reads it there rather than
// counting three copies of a literal; the three renderers are held to using
// that helper in section 8.
const emStyle = (SRC.match(/\nwindow\.lhcTitleStyle = function\(\) \{[^]*?\n\};/) || [''])[0];
fixPresent('the title spaces in em, so it holds at 125px and at 14px',
  emStyle && /margin-bottom:0\.38em;/.test(emStyle) && /padding-bottom:0\.14em;/.test(emStyle));
check('...and none is left on the old fixed 8px',
  !has(/font-size:1\.4em;font-weight:700;display:block;margin-bottom:8px/));

// ---------------------------------------------------------------------------
// 4. The subsection heading carries a bin
// ---------------------------------------------------------------------------
section('4. A subsection can be removed whole');

const rowSrc = fn('_lcdBuildItemGroupRow');
fixPresent('the item row builds a bin', /lcd-rail-item-del/.test(rowSrc) ? rowSrc : '');

let ROW = null;
if (rowSrc) {
  // eslint-disable-next-line no-new-func
  ROW = new Function('escapeHtml', 'escapeJsArg', rowSrc + '\nreturn _lcdBuildItemGroupRow;')(escapeHtml, escapeJsArg);
}
check('the row builder loads', !!ROW);

if (ROW) {
  const row = ROW('liturgy', 'Opening Prayer liturgy', 3, 'doc_3', 'wo-section-doc3');
  check('a liturgy heading gets a bin', /class="lcd-rail-item-del"/.test(row), row.slice(0, 200));
  check('...which names the item it removes',
    /WO\.lcdRemoveItemGroup\('liturgy','doc_3','wo-section-doc3','Opening Prayer liturgy'\)/.test(row), row);
  check('...and says so, so nobody presses it to find out',
    /title="Remove Opening Prayer liturgy and all its slides"/.test(row), row);
  check('a song heading gets one too',
    /class="lcd-rail-item-del"/.test(ROW('song', 'Silent Night', 4, 'wo-song-1', 'sec1')));
  // A heading with nothing to address has neither button, or the handler
  // would be built with empty ids and remove the first thing it found.
  const bare = ROW('liturgy', 'Loose', 1, '', '');
  check('a heading with no item id has no bin', !/lcd-rail-item-del/.test(bare), bare);
  check('...and no All Slides either, as before', !/lcd-rail-allslides/.test(bare), bare);
  // An apostrophe in a title must not end the handler's JS string (gotcha 47).
  // gotcha 47: the value goes through escapeJsArg -- escaped FOR the JS
  // string and then for the attribute -- and the quotes around it are ours.
  // Checked against what escapeJsArg actually produces, not against the
  // entity escapeHtml happens to use today.
  const apos = ROW('liturgy', "Mother's Day liturgy", 2, 'lit1', 'sec1');
  const want = "lcdRemoveItemGroup('liturgy','lit1','sec1','" + escapeJsArg("Mother's Day liturgy") + "')";
  check('a title with an apostrophe keeps the handler whole',
    apos.indexOf(want) >= 0, want + '  ||  ' + apos.slice(apos.indexOf('lcdRemoveItemGroup'), apos.indexOf('lcdRemoveItemGroup') + 120));
  check('...by escaping it for the JS string, not just for the attribute',
    /\\&#39;|\\'/.test(want), want);
}

// ---------------------------------------------------------------------------
// 5. ...and the removal does the five things it must
// ---------------------------------------------------------------------------
section('5. The removal: asked first, noted, held, saved');

function slideBox(attrs) {
  const b = new El('div', 'wo-slide-box', attrs);
  const c = new El('div', 'wo-slide-content', {});
  b.appendChild(c);
  return b;
}

function buildOrder() {
  const container = new El('div', 'wo-content-boxes', {});
  container.id = 'wo-section-doc3-boxes';
  const banner = new El('div', 'wo-liturgy-banner-bar', { 'data-liturgy-id': 'doc_3' });
  container.appendChild(banner);
  const boxes = [0, 1, 2].map(i => {
    const b = slideBox({ 'data-liturgy-id': 'doc_3', 'data-section': 'wo-section-doc3', 'data-slide-idx': String(i) });
    container.appendChild(b);
    return b;
  });
  // another item in the same section, which must NOT be touched
  const otherBanner = new El('div', 'wo-liturgy-banner-bar', { 'data-liturgy-id': 'doc_9' });
  container.appendChild(otherBanner);
  const other = slideBox({ 'data-liturgy-id': 'doc_9', 'data-section': 'wo-section-doc3', 'data-slide-idx': '0' });
  container.appendChild(other);
  const addRow = new El('div', 'wo-add-slide-row', { 'data-liturgy-id': 'doc_3' });
  container.appendChild(addRow);
  return { container, banner, boxes, other, otherBanner, addRow };
}

const removeSlices = ['_lcdItemBoxes', 'lcdRemoveItemGroup', '_lcdDoRemoveItemGroup'].map(fn);
removeSlices.forEach((s, i) =>
  fixPresent(['_lcdItemBoxes', 'lcdRemoveItemGroup', '_lcdDoRemoveItemGroup'][i] + ' is in the source', s));

async function runRemoval(answer, aimAt) {
  const world = buildOrder();
  const doc = makeDocument(world.container);
  doc.getElementById = id => (id === 'wo-section-doc3-boxes' ? world.container : null);
  const log = { noted: [], undo: 0, held: 0, saved: 0, rail: 0, toasts: [], cancelled: 0, flushed: 0, cleared: 0 };
  const env = {
    document: doc,
    showToast: (m) => log.toasts.push(m),
    _woNoteRemoved: k => log.noted.push(k),
    _lcdPushUndo: () => log.undo++,
    _lcdRailHoldScroll: () => log.held++,
    autoSaveOrder: () => log.saved++,
    _lcdRenderCompactRail: () => log.rail++,
    updateSlideBgIndicators: () => {},
    _lcdCaptureSectionBgs: () => ({ captured: true }),
    _lcdRestoreSectionBgs: () => {},
    _lcdRelocateActiveSlideBox: () => null,
    _lcdCancelAutoApply: () => log.cancelled++,
    _lcdFlushAutoApply: () => log.flushed++,
    _lcdClearEditor: () => log.cleared++,
    songOrderSections: [],
    window: { lhcAskToast: () => Promise.resolve(answer) }
  };
  const names = Object.keys(env);
  // _lcdRemoveWholeGroup is the shared remover; it is what notes the kind.
  const whole = fn('_lcdRemoveWholeGroup');
  // eslint-disable-next-line no-new-func
  const api = new Function(...names, whole + '\n' + removeSlices.join('\n') +
    '\nreturn { go: lcdRemoveItemGroup };')(...names.map(n => env[n]));
  api.go('liturgy', aimAt || 'doc_3', 'wo-section-doc3', 'Opening Prayer liturgy');
  await new Promise(r => setTimeout(r, 0));
  return { world, log };
}

(async () => {
  if (removeSlices.every(Boolean) && fn('_lcdRemoveWholeGroup')) {
    const no = await runRemoval(false);
    check('answering no changes nothing at all',
      no.world.container.querySelectorAll('.wo-slide-box').length === 4 &&
      no.log.undo === 0 && no.log.saved === 0 && no.log.noted.length === 0,
      JSON.stringify(no.log));

    const yes = await runRemoval(true);
    const left = yes.world.container.querySelectorAll('.wo-slide-box');
    check('answering yes takes every slide of that subsection', left.length === 1, left.length + ' left');
    check('...and leaves the other item in the section alone',
      left.length === 1 && left[0].getAttribute('data-liturgy-id') === 'doc_9');
    check('...and its banner',
      yes.world.container.querySelectorAll('.wo-liturgy-banner-bar[data-liturgy-id="doc_3"]').length === 0);
    check('...and its Add Slide row',
      yes.world.container.querySelectorAll('.wo-add-slide-row[data-liturgy-id="doc_3"]').length === 0);
    check('...while the other item keeps its banner',
      yes.world.container.querySelectorAll('.wo-liturgy-banner-bar[data-liturgy-id="doc_9"]').length === 1);
    // THE one that is invisible until the last item of a kind goes.
    check('it notes the kind, so the save may prune the row (gotcha 122)',
      yes.log.noted.length === 1 && yes.log.noted[0] === 'liturgy', JSON.stringify(yes.log.noted));
    check('one undo step, not one per slide', yes.log.undo === 1, yes.log.undo);
    check('the rail scroll is held before it is rebuilt (gotcha 73)', yes.log.held === 1, yes.log.held);
    check('...and held BEFORE the render, not after',
      (() => {
        const src = fn('_lcdDoRemoveItemGroup');
        return src.indexOf('_lcdRailHoldScroll') < src.indexOf('_lcdRenderCompactRail');
      })());
    check('it saves', yes.log.saved === 1, yes.log.saved);
    check('it redraws the rail', yes.log.rail === 1, yes.log.rail);
    check('and says what went', /removed, with its 3 slides/.test(yes.log.toasts.join(' ')),
      yes.log.toasts.join(' | '));

    // A bin pressed on a heading whose item has already gone -- another
    // device removed it, or the rail is a render behind -- must say so and
    // stop. Without the guard it falls through to _lcdRemoveWholeGroup with
    // an undefined box and takes an undo step for nothing.
    const missing = await runRemoval(true, 'doc_404');
    check('a removal aimed at nothing says so and stops',
      missing.world.container.querySelectorAll('.wo-slide-box').length === 4 &&
      missing.log.undo === 0 && missing.log.noted.length === 0 &&
      /no longer in this section/.test(missing.log.toasts.join(' ')),
      JSON.stringify(missing.log));
  }

  // -------------------------------------------------------------------------
  // 6. The background goes to this subsection or this section, never the order
  // -------------------------------------------------------------------------
  section('6. A background knows where it is going');

  const scopeSlices = ['_lcdScopeOf', '_setBgForBoxes'].map(fn);
  scopeSlices.forEach((s, i) => fixPresent(['_lcdScopeOf', '_setBgForBoxes'][i] + ' is in the source', s));

  if (scopeSlices.every(Boolean)) {
    const world = buildOrder();
    const secTitle = new El('div', 'wo-section-title', {});
    secTitle.textContent = 'Opening';
    const doc = makeDocument(world.container);
    doc.getElementById = id => (id === 'wo-section-doc3-boxes' ? world.container : null);
    doc.querySelector = sel => (/\.wo-section-title$/.test(sel) ? secTitle : world.container.querySelector(sel));
    const written = [];
    const env = {
      document: doc,
      _lcdItemBoxes: (kind, id, sec) => world.container.querySelectorAll(
        '.wo-slide-box[' + (kind === 'liturgy' ? 'data-liturgy-id' : 'data-song-id') + '="' + id + '"]'),
      _lcdSlideItemTitle: () => 'Opening Prayer',
      _withBulkBackgroundWrites: f => f(),
      setBackgroundForSlideInSection: (sec, i, bg) => written.push(sec + ':' + i + ':' + bg.value)
    };
    const names = Object.keys(env);
    // eslint-disable-next-line no-new-func
    const api = new Function(...names, scopeSlices.join('\n') +
      '\nreturn { scopeOf: _lcdScopeOf, setFor: _setBgForBoxes };')(...names.map(n => env[n]));

    const scope = api.scopeOf(world.boxes[1]);
    check('a slide knows its subsection', !!scope && scope.itemBoxes.length === 3, scope && scope.itemBoxes.length);
    check('...and its section, which is bigger', !!scope && scope.sectionBoxes.length === 4);
    check('...and both are named', !!scope && scope.itemName === 'Opening Prayer' && scope.sectionName === 'Opening',
      scope && (scope.itemName + ' / ' + scope.sectionName));
    const lone = api.scopeOf(world.other);
    check('an item of one slide is a subsection of one', !!lone && lone.itemBoxes.length === 1);
    // A slide that heads nothing -- no song, no liturgy, no reading -- is a
    // subsection of itself. Falling back to the section instead would put a
    // background on its neighbours from a menu that said one slide.
    const orphan = slideBox({ 'data-section': 'wo-section-doc3' });
    world.container.appendChild(orphan);
    const alone = api.scopeOf(orphan);
    check('a slide that heads nothing is a subsection of itself',
      !!alone && alone.itemBoxes.length === 1 && alone.itemBoxes[0] === orphan,
      alone && alone.itemBoxes.length);
    check('...while its section still counts them all', !!alone && alone.sectionBoxes.length === 5,
      alone && alone.sectionBoxes.length);

    // The write goes by PLACE in the section, which is how sectionBackgrounds
    // is keyed -- the first three boxes, not the fourth.
    api.setFor('wo-section-doc3', scope.itemBoxes, { type: 'image', value: 'bg1' });
    check('the subsection writes only its own slides, by their place',
      written.join(',') === 'wo-section-doc3:0:bg1,wo-section-doc3:1:bg1,wo-section-doc3:2:bg1',
      written.join(','));
    written.length = 0;
    api.setFor('wo-section-doc3', scope.sectionBoxes, { type: 'image', value: 'bg2' });
    check('the section writes all four', written.length === 4, written.join(','));
    written.length = 0;
    const stray = slideBox({ 'data-section': 'elsewhere' });
    check('a box that has left the section writes nothing',
      api.setFor('wo-section-doc3', [stray], { type: 'image', value: 'bg3' }) === 0 && written.length === 0);
  }

  // The chooser offers two scopes and refuses without a selection.
  const chooserSrc = fn('lcdApplyMediaScope');
  fixPresent('lcdApplyMediaScope is in the source', chooserSrc);
  check('it offers the subsection and the section, and nothing else',
    /row\('item',/.test(chooserSrc) && /row\('section',/.test(chooserSrc) &&
    (chooserSrc.match(/row\(/g) || []).length === 3, chooserSrc.slice(-400));
  check('...and says so rather than guessing when no slide is selected',
    /Select a slide first/.test(chooserSrc));
  check('the ALL tile opens the chooser',
    has(/onclick="WO\.lcdApplyMediaScope\(event,/));
  // "but not the entire order" -- the whole-service apply is gone.
  check('nothing applies a background to the whole order any more',
    !has(/lcdApplyMediaToAllSlides/), 'lcdApplyMediaToAllSlides is still present');
  check('...while clearing every slide stays, as the way back',
    has(/function lcdClearMediaFromAllSlides/));
  check('the tray hint says what ALL does now',
    has(/<strong>ALL<\/strong> for this subsection or section/));

  // -------------------------------------------------------------------------
  // 7. Putting a title on any slide
  // -------------------------------------------------------------------------
  section('7. A title on any slide, and a slide that is only a title');

  const titleBtn = fn('lcdSlideTitle');
  fixPresent('lcdSlideTitle is in the source', titleBtn);
  check('it needs a slide', /Select a slide first/.test(titleBtn));
  check('it opens the pad if it is shut', /lcdUnlockEditor\(\)/.test(titleBtn));
  check('it offers the title already there', /_slideTitleOf\(probe\.textContent\)/.test(titleBtn), titleBtn);
  check('...replaces it rather than stacking a second', /if \(had\) parts\.shift\(\);/.test(titleBtn));
  check('...and an empty answer takes it off', /if \(!t && !had\) return;/.test(titleBtn));
  // It writes into the PAD, so the words still move on Apply (gotcha 60) --
  // nothing reaches the wall until the operator says so.
  check('it writes into the pad, not onto the slide',
    /ed\.innerHTML = parts\.join\('<br>'\)/.test(titleBtn) && !/selectSlideBox/.test(titleBtn));
  check('...and marks it held exactly as typing does',
    /lcdOnLyricsTextareaInput\(\)/.test(titleBtn));
  // It says what it is now: the operator had not found it as a bare H
  // (gotcha 252).
  check('the editor toolbar has the button, and it is labelled',
    has(/WO\.lcdSlideTitle\(\)"><i class="fa-solid fa-heading"><\/i> Title<\/button>/));

  const addTitle = fn('addTitleSlideToSection');
  fixPresent('addTitleSlideToSection is in the source', addTitle);
  check('it offers the section\'s own name', /\.wo-section-title/.test(addTitle), addTitle.slice(0, 300));
  check('...and makes a slide whose words are only the title',
    /content: _slideTitleLine\(t\)/.test(addTitle), addTitle);
  check('...with an undo step and a save', /_lcdPushUndo\(\)/.test(addTitle) && /autoSaveOrder\(\)/.test(addTitle));
  check('an empty answer adds nothing', /if \(!t\) return;/.test(addTitle));
  check('the section menu offers it',
    has(/label: 'Add title slide',\s*fn: 'addTitleSlideToSection'/));

  // The console marks titles the rich-HTML rebuild paths write, so a title
  // added in the editor looks the same as one added as a slide.
  const sweep = fn('_lcdMarkTitleLines');
  fixPresent('_lcdMarkTitleLines is in the source', sweep);
  check('it is run after the rail is drawn, which follows every rebuild',
    // The rail's work is in _lcdRenderCompactRailBody now; the name every
    // caller uses is a wrapper that discards its own mutation records
    // (CLAUDE.md gotcha 249).
    /_lcdMarkTitleLines\(\);\s*\}/.test(fn('_lcdRenderCompactRailBody')));

  if (sweep && titleRe && titleSlices.every(Boolean)) {
    const content = new El('div', 'wo-slide-content', {});
    const l1 = new El('div', 'wo-slide-line', {});
    l1.textContent = '≡ Call to Worship ≡';
    const l2 = new El('div', 'wo-slide-line', {});
    l2.textContent = 'LUTHER HOUSE CHAPEL';
    // one that was a title and is not any more
    const l3 = new El('div', 'wo-slide-line wo-slide-line--title', {});
    l3.textContent = 'no longer a title';
    content.appendChild(l1); content.appendChild(l2); content.appendChild(l3);
    const root = new El('div', '', {});
    root.appendChild(content);
    const doc = makeDocument(root);
    doc.querySelectorAll = () => [l1, l2, l3];
    // eslint-disable-next-line no-new-func
    new Function('document', titleRe + '\n' + titleSlices.join('\n') + '\n' + sweep +
      '\n_lcdMarkTitleLines();')(doc);
    check('a title line written by Apply is marked', l1.classList.contains('wo-slide-line--title'));
    check('...an ordinary line is not', !l2.classList.contains('wo-slide-line--title'));
    check('...and a line that stopped being one loses the mark',
      !l3.classList.contains('wo-slide-line--title'));
  }

  // The look, in the console and on the wall.
  check('the console has a style for a title line',
    has(/\.wo-slide-line--title \{/));
  check('the rail bin has a style, light and dark',
    has(/\.lcd-rail-item-del \{/) && has(/#lcdCompactRail \.lcd-rail-item-del,/));

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
// ---------------------------------------------------------------------------
// 8. The title's COLOUR
// ---------------------------------------------------------------------------
// Asked for on 2026-12-09: gold, light blue, light green, light red, purple,
// teal, chosen once in Text settings for the whole projection.
//
// The three renderers that draw a title are in a different <script> block
// from the dialog that writes the setting, so the colour travels through one
// global helper -- which is also what keeps the three from drifting apart,
// the way they did before _joinSlideLines was shared.
section('8. The title takes a colour, and only a real colour');

const winFn = name => {
  const m = SRC.match(new RegExp('\\nwindow\\.' + name + ' = function\\([^)]*\\) \\{[^]*?\\n\\};'));
  return m ? m[0] : '';
};
const styleSrc = winFn('lhcTitleStyle');
const colourSrc = winFn('lhcTitleColor');
const setSrc = winFn('lhcSetTitleColor');
fixPresent('window.lhcTitleStyle exists', styleSrc);
fixPresent('window.lhcTitleColor exists', colourSrc);
fixPresent('window.lhcSetTitleColor exists', setSrc);

let TC = null;
if (styleSrc && colourSrc && setSrc) {
  const win = { _lhcTitleColor: null };
  win.window = win;
  // A real store, so the READ path is exercised: the value lhcTitleColor
  // pulls out of localStorage is checked there, separately from the setter,
  // and a sandbox with no store sends every read into the catch and proves
  // nothing about it.
  const store = { v: null };
  const ls = { getItem: () => store.v };
  const build = () => {
    const w = { _lhcTitleColor: null };
    w.window = w;
    const body = [colourSrc, setSrc, styleSrc].join('\n').replace(/\bwindow\./g, 'w.') +
      '\n; return { style: w.lhcTitleStyle, set: w.lhcSetTitleColor, get: w.lhcTitleColor, w: w };';
    // eslint-disable-next-line no-new-func
    return new Function('w', 'localStorage', 'JSON', 'parseInt', body)(w, ls, JSON, parseInt);
  };
  try { TC = build(); TC.build = build; TC.store = store; }
  catch (e) { check('the colour helpers run', false, e.message); }
}

if (TC) {
  check('with no colour it throws nothing and means "as the text"', TC.get() === '');
  const plain = TC.style();
  check('...and the style carries no colour of its own', !/(^|;)color:/.test(plain), plain);
  check('...and keeps the white rule', plain.indexOf('rgba(255,255,255,0.3)') > -1, plain);
  check('...and is otherwise the style it always was',
    plain.indexOf('font-family:Cinzel,serif;font-size:1.4em;font-weight:700;display:block;') === 0 &&
    plain.indexOf('margin-bottom:0.38em;') > -1 && plain.indexOf('padding-bottom:0.14em;') > -1, plain);

  // The six the operator asked for.
  const WANT = {
    '#d4af37': 'rgba(212,175,55,0.45)',    // gold
    '#90caf9': 'rgba(144,202,249,0.45)',   // light blue
    '#a5d6a7': 'rgba(165,214,167,0.45)',   // light green
    '#ef9a9a': 'rgba(239,154,154,0.45)',   // light red
    '#b39ddb': 'rgba(179,157,219,0.45)',   // purple
    '#4db6ac': 'rgba(77,182,172,0.45)'     // teal
  };
  Object.keys(WANT).forEach(hex => {
    TC.set(hex);
    const st = TC.style();
    check('a title set to ' + hex + ' is drawn in it', st.indexOf('color:' + hex + ';') > -1, st);
    check('...and its rule follows it, not the old white', st.indexOf('border-bottom:2px solid ' + WANT[hex]) > -1, st);
  });

  // A short hex still has to produce a rule, or the title is drawn with
  // "border-bottom:2px solid rgba(NaN,NaN,NaN,0.45)" and loses its line.
  TC.set('#fc0');
  check('a 3-digit hex expands rather than giving NaN',
    TC.style().indexOf('rgba(255,204,0,0.45)') > -1, TC.style());

  // This value lands in a style attribute and localStorage is not a trusted
  // input, so anything that is not a plain hex colour means "as the text".
  ['javascript:alert(1)', 'red;background:url(x)', '</span><img src=x>', '#ggg', 42, null].forEach(bad => {
    TC.set(bad);
    check('refused as a colour: ' + JSON.stringify(bad), TC.get() === '', TC.style());
  });
}

if (TC && TC.build) {
  // What is READ from the device is checked too, not only what is set. This
  // lands in a style attribute, and localStorage is editable by anyone at
  // the machine.
  const reads = [
    ['{"titleColor":"#d4af37"}', '#d4af37', 'a stored gold is used'],
    ['{"titleColor":"#4db6ac"}', '#4db6ac', 'a stored teal is used'],
    ['{"titleColor":""}', '', 'a stored blank means "as the text"'],
    ['{"titleColor":"red;background:url(x)"}', '', 'a stored style fragment is refused'],
    ['{"titleColor":"javascript:alert(1)"}', '', 'a stored script URL is refused'],
    ['{"titleColor":123}', '', 'a stored number is refused'],
    ['{"fontSize":6.5}', '', 'settings with no titleColor mean "as the text"'],
    ['not json at all', '', 'unreadable settings do not throw'],
    [null, '', 'no settings at all do not throw']
  ];
  reads.forEach(r => {
    TC.store.v = r[0];
    let got = null;
    try { got = TC.build().get(); } catch (e) { got = 'THREW: ' + e.message; }
    check(r[2], got === r[1], JSON.stringify(got));
  });
  TC.store.v = null;
}

// All three renderers ask the helper; none keeps a colour of its own.
const litStyle = SRC.match(/window\.lhcTitleStyle\(\)/g) || [];
fixPresent('every renderer builds its title style from the helper', litStyle.length >= 3);
check('no renderer still hard-codes the old title style',
  !/font-family:Cinzel,serif;font-size:1\.4em;font-weight:700;display:block;margin-bottom:0\.38em;border-bottom:2px solid rgba\(255,255,255,0\.3\)/.test(SRC));

// The swatch row: the six asked for, plus the way back.
section('8b. The Text settings row');
// Non-greedy to the first </div> would stop at the first SWATCH, so the
// slice runs to the hint that closes the row.
const row = (SRC.match(/id="woTitleColorOptions"[^]*?wo-title-color-hint/) || [''])[0];
fixPresent('the dialog has a Slide Title Colour row', row);
if (row) {
  ['#d4af37', '#90caf9', '#a5d6a7', '#ef9a9a', '#b39ddb', '#4db6ac'].forEach(c => {
    check('the row offers ' + c, row.indexOf('data-color="' + c + '"') > -1);
  });
  check('...and a way back to the text colour', row.indexOf('data-color=""') > -1);
  check('every swatch is a title swatch', (row.match(/wo-title-color-option/g) || []).length === 7,
    (row.match(/wo-title-color-option/g) || []).length);
}

// Every swatch shows the colour its name claims. Two of them did not: the
// row commented "Purples & Pinks" carried #d9eee4 and #46bc85, both GREEN,
// under the names "Light Purple" and "Purple" -- so the palette offered five
// greens and no purple at all, and an operator looking for purple had to go
// to the custom picker. The names were right; the hexes had been replaced.
//
// Checked by HUE rather than by a list of expected hexes, so the check still
// means something after somebody re-shades the palette.
section('8c. A swatch shows the colour its name claims');

function hueOf(hex) {
  const n = hex.replace('#', '');
  const r = parseInt(n.slice(0, 2), 16) / 255;
  const g = parseInt(n.slice(2, 4), 16) / 255;
  const b = parseInt(n.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  if (!d) return { deg: 0, sat: 0, l: l };
  let deg;
  if (mx === r) deg = 60 * (((g - b) / d) % 6);
  else if (mx === g) deg = 60 * ((b - r) / d + 2);
  else deg = 60 * ((r - g) / d + 4);
  if (deg < 0) deg += 360;
  return { deg: deg, sat: d / (1 - Math.abs(2 * l - 1)), l: l };
}

// Where each NAME may sit on the wheel. Generous, because these are tints:
// the check is meant to catch a green called purple, not to police a shade.
const NAMED = {
  red: [[340, 360], [0, 20]], orange: [[15, 45]], amber: [[35, 60]],
  gold: [[38, 60]], yellow: [[45, 70]], green: [[70, 170]],
  cyan: [[165, 200]], teal: [[160, 200]], blue: [[185, 260]],
  sky: [[185, 230]], purple: [[260, 310]], pink: [[300, 355]]
};

const bodyRow = (SRC.match(/id="woColorOptions"[^]*?id="woCustomColor"/) || [''])[0];
fixPresent('the body colour grid is there to check', bodyRow);
if (bodyRow) {
  const swatches = [];
  const re = /data-color="(#[0-9a-fA-F]{6})"[^>]*title="([^"]+)"/g;
  let m;
  while ((m = re.exec(bodyRow))) swatches.push([m[1], m[2]]);
  check('the grid has its full set of swatches', swatches.length >= 20, swatches.length);

  let wrong = [];
  swatches.forEach(sw => {
    const hex = sw[0], label = sw[1].toLowerCase();
    const word = Object.keys(NAMED).find(k => label.indexOf(k) > -1);
    if (!word) return;                       // White, Off White, Cream
    const H2 = hueOf(hex);
    if (H2.sat < 0.12) return;               // a near-grey has no hue to judge
    const ok = NAMED[word].some(r => H2.deg >= r[0] && H2.deg <= r[1]);
    if (!ok) wrong.push(sw[1] + ' (' + hex + ') sits at ' + Math.round(H2.deg) + ' deg');
  });
  check('no swatch shows a colour its name does not claim', wrong.length === 0, wrong.join('; '));

  // The row the comment calls "Purples & Pinks" really has a purple in it.
  const purples = swatches.filter(sw => /purple/i.test(sw[1]));
  check('the palette offers a purple at all', purples.length >= 1);
  purples.forEach(p => {
    const d = hueOf(p[0]).deg;
    check(p[1] + ' is purple, not green', d >= 260 && d <= 310, p[0] + ' at ' + Math.round(d) + ' deg');
  });
}

// The title swatches wear .wo-color-option for their styling, so the BODY
// colour code has to say which grid it means. Unscoped, choosing a body
// colour wiped the title's selection, and a custom body colour could be read
// off a title swatch.
check('the body colour code is scoped to its own grid',
  (SRC.match(/#woColorOptions \.wo-color-option/g) || []).length >= 4,
  (SRC.match(/#woColorOptions \.wo-color-option/g) || []).length);
check('...and no body-colour selector is left unscoped',
  !/[^#\w]querySelector(All)?\('\.wo-color-option/.test(SRC));

// Stored settings are MERGED over the defaults. Assigned, as it used to be,
// every device that had ever pressed Apply would be missing titleColor.
const loadSrc = fn('loadTextSettings');
fixPresent('loadTextSettings merges instead of replacing',
  loadSrc && /Object\.keys\(was\)\.forEach/.test(loadSrc) && !/textSettings = JSON\.parse\(stored\)/.test(loadSrc));

// Apply has to SEND the slide again. The colour is baked into each slide's
// HTML by the renderers rather than applied by the projector, so without
// this the wall keeps the old colour until the operator happens to select
// another slide. Found by testing: the first attempt called _lcdReproject,
// which gives up when nothing is on air AND when the words are unchanged --
// and a colour change never changes the words -- so it did nothing at all,
// silently.
const applySrc = fn('applyTextSettings');
fixPresent('Apply sends the slide again, past the unchanged-words shortcut',
  applySrc && /_lcdProjected = null;/.test(applySrc) && /selectSlideBox\(_selBox\)/.test(applySrc));
check('...and does not lean on _lcdReproject, which no-ops for a colour',
  // The CALL, not the word: the comment above it names _lcdReproject to say
  // why it is not used, and a check that matched the word read its own
  // documentation and failed (gotcha 82).
  !!applySrc && !/_lcdReproject\(/.test(applySrc), applySrc ? 'calls _lcdReproject()' : 'no slice');
check('...and does not redraw the rail without holding its scroll first',
  !!applySrc && !/_lcdRenderCompactRail/.test(applySrc));

// Browsing the swatches writes the live colour, so closing without Apply has
// to put the saved one back.
const closeSrc = fn('closeTextSettingsModal');
fixPresent('closing without Apply restores the saved colour',
  closeSrc && /lhcSetTitleColor\(textSettings\.titleColor/.test(closeSrc));

  if (EXPECT_BROKEN) {
    if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
    console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
  }
  process.exit(failed ? 1 : 0);
})();
