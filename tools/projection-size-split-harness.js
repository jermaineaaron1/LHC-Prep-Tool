#!/usr/bin/env node
//
// The projected size, the slide that is too long, and the slide's own
// alignment.
// ===========================================================================
//
// From the operator (2027-01-01), with four marked-up screenshots of the
// 31 Dec Watchnight order in LCD Projection:
//
//   1. "I want the slides font to by default be this size" -- a red tick
//      beside one slide in the Program/Live preview.
//   2. "guide users to make another spacing if the words accumulate too much,
//      instead of just shrinking the font size. It's best that it goes to
//      another slide."
//   3. "Make sure those adjustments is to set the font for the actual
//      projection view and not just for the editors. Also change the text to
//      black for the Apply and delete buttons."
//   4. A user's All Slides changes reverted: "the alignment and adjustments
//      reverted back to original."
//   5. "change the all slides button to purple for all 'All Slides' function
//      and change the logo to a pencil."
//
// WHAT WAS MEASURED, BEFORE ANYTHING WAS CHANGED
//
// On true 1920x1080 projector geometry (5% barrier, bold Georgia), the slide
// the operator ticked fits at 5.3vw and the one they marked at 4.7vw -- and
// of the 117 slides with words in that service, only 28 fitted the 6.5vw
// default. Three slides in four were being shrunk, each to its own size,
// which is why the wall changed size from slide to slide. The console's
// preview disagreed with the wall by 5% (5.06 against 5.30): it was laid out
// at line-height 1.7 against the projector's 1.6, with 10px of padding of
// its own inside the very box the fit measures.
//
// The alignment buttons set ONE projection-wide variable held in page memory
// and stored nowhere, so it died on reload and never reached another device.
// And the All Slides editor handed the order's in-memory copy a plain-text
// slide list -- no formatting, no background -- which a save made while the
// schedule is off screen then wrote over the stored one (gotcha 35).
//
// WHAT THIS CHECKS, AND HOW
//
// Every decision is pure and is RUN: where a slide is broken, whether a note
// is due, what an alignment means, and the split itself over a stand-in DOM
// that records what it was handed. The wiring that cannot be run is matched
// against STATEMENTS, never a word a comment might also use (gotcha 82).
//
// USAGE
//   node tools/projection-size-split-harness.js [file] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
// A block function, or a one-liner.
const fn = name => {
  const block = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  if (block) return block[0];
  const one = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^\\r\\n]*\\}'));
  return one ? one[0] : '';
};
const num = n => Number((SRC.match(new RegExp('var ' + n + ' = ([0-9.]+);')) || [])[1]);

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

// ===========================================================================
// 1. The default size is the one the operator ticked
// ===========================================================================
console.log('\n1. The size the wall draws at');

const VW = num('LCD_PROJ_VW'), WAS = num('LCD_PROJ_VW_WAS');
check('the projected size is a named constant', VW > 0, VW);
check('...and it is the size measured off the ticked slide', VW === 5.3, VW);
check('the old default is named too', WAS === 6.5, WAS);
check('the defaults object uses the constant, not a copy',
  has(/\n    fontSize: LCD_PROJ_VW,/));
check('...and so does Reset', has(/\n      fontSize: LCD_PROJ_VW,/));
check('...and so does the preview\'s base', has(/\? pct : LCD_PROJ_VW;/));
// The dialog's slider is how anybody changes it, and a step it cannot land on
// is a default nobody can get back to.
const slider = SRC.match(/<input type="range" id="woFontSize" min="([0-9.]+)" max="([0-9.]+)" step="([0-9.]+)" value="([0-9.]+)"/);
check('the Text settings slider is in the source', !!slider);
if (slider) {
  const [, min, , step, value] = slider.map(Number);
  check('...and it starts at the new default', value === VW, value);
  check('...and its step can actually reach it',
    Math.abs((VW - min) / step - Math.round((VW - min) / step)) < 1e-9, step);
}

console.log('\n1b. The one device-wide move (run)');
const upSrc = fn('_textLookUpgrade');
check('_textLookUpgrade is in the source', !!upSrc);
if (upSrc) {
  const LOOKV = Number((SRC.match(/var LOOK_V = (\d+);/) || [])[1]);
  const up = new Function('var LOOK_V = ' + LOOKV + ';var LCD_PROJ_VW = ' + VW +
    ';var LCD_PROJ_VW_WAS = ' + WAS + ';' + upSrc + 'return _textLookUpgrade;')();
  // Changing the default alone would leave the old size with precisely the
  // people who have used this dialog: anyone who once moved the slider
  // carries the whole object. That is the trap bold fell into (gotcha 190).
  check('a device still carrying the old default takes the new one',
    up({ fontSize: WAS, bold: true }).fontSize === VW, JSON.stringify(up({ fontSize: WAS })));
  check('...and a size somebody chose for their projector is theirs',
    up({ fontSize: 8 }).fontSize === undefined && up({ fontSize: 4.5 }).fontSize === undefined);
  check('...and a device with no size stored is not given one',
    up({ bold: false }).fontSize === undefined);
  check('...and it happens once, not on every load',
    up({ fontSize: WAS, lookV: LOOKV }) === null);
}

// ===========================================================================
// 2. The preview is the wall at a smaller size
// ===========================================================================
console.log('\n2. The preview and the wall are laid out alike');

const wall = SRC.match(/'\.projection-text \{([^\r\n]*?)text-shadow/);
const prev = SRC.match(/\n  \.wo-preview-inner \{([^}]*)\}/);
check('both rules are in the source', !!wall && !!prev);
if (wall && prev) {
  const lh = s => (s.match(/line-height:\s*([0-9.]+)/) || [])[1];
  check('the preview uses the wall\'s line height', lh(wall[1]) === lh(prev[1]),
    lh(wall[1]) + ' vs ' + lh(prev[1]));
  // Its own padding sat INSIDE the safe-zone box the fit measures: 20px of a
  // 178px box, which is most of the 5% the two disagreed by.
  check('...and keeps no padding of its own inside that box', /padding:\s*0\s*;/.test(prev[1]),
    (prev[1].match(/padding:[^;]*/) || [])[0]);
  check('...and wraps a long word as the wall does',
    /overflow-wrap:\s*break-word/.test(prev[1]) && /max-width:\s*100%/.test(prev[1]));
}
check('the song form\'s own preview keeps the room it had',
  has(/\.lyr-preview-screen \.wo-preview-inner \{[^}]*padding: 10px;/));

console.log('\n2b. ...and shrinks the way the wall shrinks (run)');
const fitSizeSrc = fn('_lcdProgramFitSize');
const MINPX = Number((SRC.match(/var LCD_PROG_MIN_PX = (\d+);/) || [])[1]);
check('_lcdProgramFitSize is in the source', !!fitSizeSrc);
if (fitSizeSrc) {
  const fit = new Function('var LCD_PROG_MIN_PX = ' + MINPX + ';' + fitSizeSrc +
    'return _lcdProgramFitSize;')();
  // 100px of words per px of size: it has to come down to 9 to fit 900.
  const tall = px => px * 100;
  check('a step it is given is the step it takes',
    fit(20, 900, tall, 0.5, 1) === 9 && fit(20, 900, tall, 4, 1) === 8,
    fit(20, 900, tall, 0.5, 1) + ' / ' + fit(20, 900, tall, 4, 1));
  check('...and a floor it is given is where it stops',
    fit(20, 1, tall, 0.5, 11) === 11, fit(20, 1, tall, 0.5, 11));
  check('...but never below the one that keeps the words visible at all',
    fit(20, 1, tall, 0.5, 0) === MINPX, fit(20, 1, tall, 0.5, 0));
  check('a slide that already fits is not touched', fit(20, 9999, tall, 0.5, 1) === 20);
  check('with no step given it still converges rather than looping',
    (() => { let n = 0; fit(400, 10, px => { n++; return px * 50; }); return n > 0 && n < 85; })());
}
// The preview hands the wall's own step and floor down, in this box's pixels.
check('the fit hands the wall\'s step and floor to the loop',
  has(/\}, room\.full \* LCD_PROJ_STEP_VW \/ 100, room\.full \* LCD_PROJ_MIN_VW \/ 100\);/));
// The projector is a document of its own and reads no global of ours, so it
// is BUILT from the same constants rather than carrying its own copies.
check('the projector\'s stylesheet is built from the constant',
  has(/'\.projection-text \{ font-size: ' \+ LCD_PROJ_VW \+ 'vw;/));
check('...and so is its fit loop', has(/'  var fs = s\.fontSize \|\| ' \+ LCD_PROJ_VW \+ ';' \+/));

// ===========================================================================
// 3. Where a slide is broken (run)
// ===========================================================================
console.log('\n3. Where a slide is broken in two (run)');

const splitPointSrc = fn('_lcdSplitPoint');
const splitLineSrc = fn('_lcdSplitLineText');
check('_lcdSplitPoint is in the source', !!splitPointSrc);
check('_lcdSplitLineText is in the source', !!splitLineSrc);
let splitPoint = null, splitLine = null;
if (splitPointSrc) splitPoint = new Function(splitPointSrc + 'return _lcdSplitPoint;')();
if (splitLineSrc) splitLine = new Function(splitLineSrc + 'return _lcdSplitLineText;')();

if (splitPoint) {
  check('a slide of one line has no boundary to use', splitPoint(['only one']) === -1);
  check('...and a break is never offered before the first line',
    [2,3,4,5,6,7].every(n => splitPoint(new Array(n).fill('x')) >= 1));
  check('...and neither has an empty one', splitPoint([]) === -1 && splitPoint(null) === -1);
  check('two lines break between them', splitPoint(['a', 'b']) === 1);
  // Six lines of a verse, no punctuation: the middle.
  check('six plain lines break in the middle', splitPoint(['a','b','c','d','e','f']) === 3,
    splitPoint(['a','b','c','d','e','f']));
  // A sentence end near the middle beats a plain line AT the middle.
  check('a sentence end near the middle wins over a plain line at it',
    splitPoint(['a','b.','c','d','e','f']) === 2,
    splitPoint(['a','b.','c','d','e','f']));
  // ...but not one right at the edge: a half of one line is not a split.
  check('...but not a sentence end at the very edge',
    splitPoint(['a.','b','c','d','e','f']) !== 1,
    splitPoint(['a.','b','c','d','e','f']));
  check('a blank line is the writer\'s own break and costs nothing',
    splitPoint(['a','b','','c','d','e']) === 3,
    splitPoint(['a','b','','c','d','e']));
  check('it never answers 0, which would leave an empty half',
    [2,3,4,5,6,7,8,9].every(n => splitPoint(new Array(n).fill('x')) > 0));
  check('...nor the end, for the same reason',
    [2,3,4,5,6,7,8,9].every(n => splitPoint(new Array(n).fill('x')) < n));
  // ...not even when the last line is the cheapest place to break: a break
  // after it leaves a slide with nothing on it.
  check('...not even when the last line ends a sentence',
    splitPoint(['a', 'b.']) === 1, splitPoint(['a', 'b.']));
  check('...or is blank', splitPoint(['a', '']) === 1, splitPoint(['a', '']));
  // The lines are HTML, so the punctuation test has to see past the tags.
  check('a sentence end inside formatting still counts',
    splitPoint(['a','<b>b.</b>','c','d','e','f']) === 2,
    splitPoint(['a','<b>b.</b>','c','d','e','f']));
}

if (splitLine) {
  const t = 'Christ has many services to be done; some are easy, others are difficult; ' +
            'some make others applaud us, others bring only reproach.';
  const r = splitLine(t);
  check('one long line is split in two', Array.isArray(r) && r.length === 2);
  if (r) {
    check('...keeping every word', (r[0] + ' ' + r[1]).replace(/\s+/g, ' ') === t.replace(/\s+/g, ' '),
      r[0] + ' | ' + r[1]);
    check('...at a mark, not in the middle of a phrase', /[.!?:;,]$/.test(r[0]), r[0].slice(-24));
    // The exact middle of this one falls inside a phrase, and the nearest
    // mark is four words away: a cut at the middle is the wrong answer.
    const mid = splitLine('Father we come before you with thankful hearts, and we bring you our praise');
    check('...even when the middle of the line is not one', /,$/.test(mid[0]), mid[0]);
    check('...near the middle', Math.abs(r[0].length - t.length / 2) < t.length * 0.25,
      r[0].length + ' of ' + t.length);
  }
  check('a word on its own cannot be split', splitLine('Amen') === null);
  // Two short words are not a slide that needs breaking either.
  check('...and neither are two', splitLine('a b') === null, JSON.stringify(splitLine('a b')));
  check('...and neither can nothing', splitLine('') === null && splitLine(null) === null);
  // A line that ends in whitespace offers a break past its own last word,
  // which would leave the second slide empty.
  // The only break this one offers is past its last word.
  const trail = splitLine('abcd      ');
  check('a trailing space is not a place to break',
    trail === null || (trail[1] || '').trim().length > 0, JSON.stringify(trail));
  check('a line with only spaces to break at still breaks',
    Array.isArray(splitLine('one two three four five six')));
}

// ===========================================================================
// 4. When the note is due (run)
// ===========================================================================
console.log('\n4. The note, and only when it is due (run)');

const noteSrc = fn('_lcdTooLongNote');
check('_lcdTooLongNote is in the source', !!noteSrc);
if (noteSrc) {
  const note = new Function(noteSrc + 'return _lcdTooLongNote;')();
  check('a slide drawn at the set size says nothing', note(20, 20) === null);
  check('...and so does one a hair under, which is rounding', note(20, 19.99) === null);
  check('a slide shrunk to fit says so', note(20, 16) !== null);
  check('...and says how far', note(20, 16).pct === 80, note(20, 16));
  check('a size of nothing says nothing rather than dividing by it',
    note(0, 0) === null && note(20, 0) === null && note(null, null) === null);
}

// ===========================================================================
// 5. The split itself (run, over a stand-in DOM)
// ===========================================================================
console.log('\n5. The split (run)');

const splitSrc = fn('lcdSplitLongSlide');
const longBoxSrc = fn('_lcdLongBox');
check('lcdSplitLongSlide is in the source', !!splitSrc);
check('_lcdLongBox is in the source', !!longBoxSrc);

function makeBox(lines, attrs) {
  const a = Object.assign({ 'data-slide-idx': '0' }, attrs || {});
  const lineEls = lines.map(h => ({
    innerHTML: h, textContent: String(h).replace(/<[^>]*>/g, ''),
    classList: { contains: () => false }
  }));
  const content = { querySelectorAll: () => lineEls };
  return {
    isConnected: true,
    getAttribute: k => (k in a ? a[k] : null),
    querySelector: s => (s === '.wo-slide-content' ? content : null),
    __lines: lineEls
  };
}
function runSplit(box, opts) {
  const log = { wrote: null, added: null, saved: 0, undo: 0, rail: 0, held: 0, toast: null, reorder: null };
  const env = {
    selectedSlideBox: box,
    document: {
      querySelector: () => (opts && opts.fallbackBox) || null,
      // Enough of an element for the HTML-to-text helper: tags out, the few
      // entities the editors write back in.
      createElement: () => {
        let h = '';
        return {
          set innerHTML(v) { h = String(v == null ? '' : v); },
          get innerHTML() { return h; },
          get textContent() {
            return h.replace(/<[^>]*>/g, '')
              .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
              .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
          }
        };
      }
    },
    escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    _isPptPageEl: () => !!(opts && opts.ppt),
    _lcdHasRichHtml: h => /<[bBiIuU]\b|<span[^>]*style|<font/i.test(String(h || '')),
    _lcdWriteSlideHtml: (b, h) => { log.wrote = { kind: 'html', value: h }; },
    _lcdWriteSlideText: (b, t) => { log.wrote = { kind: 'text', value: t }; },
    _lcdAddSlideAfter: (b, t, h) => { log.added = { text: t, html: h }; return { __new: true }; },
    _lcdPushUndo: () => { log.undo++; },
    _lcdCancelAutoApply: () => {},
    _lcdRailHoldScroll: () => { log.held++; },
    _lcdRenderCompactRail: () => { log.rail++; },
    _lcdReorderSongSlides: (id, sec) => { log.reorder = { id, sec }; },
    selectSlideBox: () => {},
    _lcdFlashEl: () => {},
    autoSaveOrder: () => { log.saved++; },
    _lcdUndo: () => {},
    showToast: (m, t) => { log.toast = { m, t }; }
  };
  const names = Object.keys(env);
  // The real decision functions, not stubs: where it breaks is the point.
  // A reading's reference is kept across the split by _lcdScrMarkOf /
  // _lcdScrMarkPut (gotcha 252). This harness is about WHERE the split
  // falls, so they are stubbed here; that they keep the reference is run in
  // tools/slide-header-and-title-harness.js.
  const scrStubs = 'function _lcdScrMarkOf() { return null; }' +
                   'function _lcdScrMarkPut() {}';
  new Function(...names,
    scrStubs + splitPointSrc + splitLineSrc + longBoxSrc + splitSrc + '\nlcdSplitLongSlide();')
    (...names.map(n => env[n]));
  return log;
}

if (splitSrc && longBoxSrc) {
  // A liturgy slide of six lines: broken in the middle, both halves kept.
  let r = runSplit(makeBox(['one', 'two', 'three', 'four', 'five', 'six'],
    { 'data-liturgy-id': 'doc_2', 'data-section': 'wo-section-doc1' }));
  check('it writes the first half back into the slide', !!r.wrote, r.wrote);
  check('...and the second into a new slide after it', !!r.added, r.added);
  if (r.wrote && r.added) {
    const before = String(r.wrote.value).split(/<br>|\n/);
    const after = String(r.added.text).split(/<br>|\n/);
    check('...keeping every line, in order',
      before.concat(after).join('|') === 'one|two|three|four|five|six',
      before.concat(after).join('|'));
  }
  check('...as one undo step', r.undo === 1, r.undo);
  check('...and it saves', r.saved === 1, r.saved);
  check('...and holds the rail\'s scroll before redrawing it (gotcha 73)',
    r.held === 1 && r.rail === 1, r.held + '/' + r.rail);
  check('...and offers Undo', !!r.toast && /Split/.test(r.toast.m), r.toast);
  check('a liturgy slide does not go through the song reorder', r.reorder === null);

  // A song's model has to follow, or the new slide does not survive a reload.
  r = runSplit(makeBox(['a', 'b', 'c', 'd'],
    { 'data-song-id': 'wo-song-1', 'data-section': 'wo-section-2' }));
  check('a song slide puts its model back in order',
    r.reorder && r.reorder.id === 'wo-song-1' && r.reorder.sec === 'wo-section-2', r.reorder);

  // Formatting rides across the break rather than being flattened.
  r = runSplit(makeBox(['<b>one</b>', 'two', 'three', '<i>four</i>'],
    { 'data-liturgy-id': 'x', 'data-section': 's' }));
  check('formatting survives on the first half', r.wrote && r.wrote.kind === 'html', r.wrote);
  check('...and on the second', r.added && /<i>/.test(String(r.added.html)), r.added);

  // Plain words take the plain path, exactly as the caret split does.
  r = runSplit(makeBox(['one', 'two'], { 'data-liturgy-id': 'x', 'data-section': 's' }));
  check('plain words take the text path', r.wrote && r.wrote.kind === 'text', r.wrote);

  // One long line: split inside it rather than refusing.
  r = runSplit(makeBox(['Christ has many services to be done; some are easy, others are difficult.'],
    { 'data-liturgy-id': 'x', 'data-section': 's' }));
  check('a slide of one long line is split inside the line', !!r.added, r.added);
  check('...and still as one undo step', r.undo === 1, r.undo);

  // Nothing to break: say so, change nothing, and leave no undo step behind.
  r = runSplit(makeBox(['Amen'], { 'data-liturgy-id': 'x', 'data-section': 's' }));
  check('a slide with nowhere to break is refused', !r.wrote && !r.added, r.wrote);
  check('...with a word, not in silence', !!r.toast && /nowhere/i.test(r.toast.m), r.toast);
  check('...and no undo step is pushed for it', r.undo === 0, r.undo);

  // A presentation page has no words to split.
  r = runSplit(makeBox(['x', 'y'], { 'data-section': 's' }), { ppt: true });
  check('a presentation page is not offered the split', !r.wrote && !r.added);
}

// ===========================================================================
// 6. The note is wired to the fit, and to the button
// ===========================================================================
console.log('\n6. The note is drawn where the operator is looking');

check('the fit tells it, every time it runs',
  has(/_lcdTellTooLong\(base, fs, room\.full\);/));
check('the note has a row of its own under the projection',
  has(/<div class="lcd-too-long" id="lcdTooLong" hidden><\/div>/));
check('...which takes no height when there is nothing to say',
  has(/\.lcd-too-long\[hidden\] \{ display: none; \}/));
check('...and is styled at the top level of the sheet, not inside an @media',
  (() => {
    const i = SRC.indexOf('.lcd-too-long {');
    if (i < 0) return false;
    const st = SRC.lastIndexOf('<style', i);
    const blk = SRC.slice(st, i);
    return blk.split('{').length === blk.split('}').length;
  })());
check('the button calls the split', has(/onclick="WO\.lcdSplitLongSlide\(\)"/));
// ...and it is drawn, not merely present in a branch nothing reaches.
const tellSrc = fn('_lcdTellTooLong');
check('_lcdTellTooLong is in the source', !!tellSrc);
if (tellSrc && noteSrc && longBoxSrc) {
  const el = { hidden: false, innerHTML: '' };
  // `sizing` stands for _lcdSizing: 0 is "outside a sizing pass", where the
  // note must ask for one itself, and 1 is "inside one", where the pass will
  // take the second look on its own.
  const runTell = (base, fs, box, o) => {
    o = o || {};
    el.hidden = o.wasHidden === undefined ? false : o.wasHidden;
    el.innerHTML = '';
    let sized = 0, flagged = false;
    new Function('document', 'selectedSlideBox', '_isPptPageEl',
      '_lcdSizing', '_lcdTooLongFlipped', '_lcdSizeWorkspaceColumns', '_spy',
      noteSrc + longBoxSrc + tellSrc +
      '\n_lcdTellTooLong(' + base + ', ' + fs + ');' +
      '\n_spy(_lcdTooLongFlipped);')(
      { getElementById: id => (id === 'lcdTooLong' ? el : null), querySelector: () => null },
      box || null, () => false,
      o.sizing || 0, false, () => { sized++; }, f => { flagged = f; });
    return { hidden: el.hidden, html: el.innerHTML, sized, flagged };
  };
  const box = { isConnected: true, getAttribute: () => null };
  let t = runTell(20, 20, box);
  check('a slide that fits leaves the note away', t.hidden && t.html === '', JSON.stringify(t));
  t = runTell(20, 16, box);
  check('a shrunk slide raises it', !t.hidden && /Too long/.test(t.html), t.html);
  check('...saying how far it had to go', /80%/.test(t.html), t.html);
  check('...and offering the split', /lcdSplitLongSlide/.test(t.html), t.html);
  t = runTell(20, 16, null);
  check('with no slide to act on it says so without offering one',
    !t.hidden && /Too long/.test(t.html) && !/lcdSplitLongSlide/.test(t.html), t.html);

  // The note lives INSIDE the box the sizing pass measures, and the fit that
  // raises it runs last in that pass -- so it was being added to a box whose
  // height had already been settled and hung out of the bottom over the Media
  // Tray. Measured on the 31 Dec order: the note at y525-550, its box ending
  // at 528, the tray at 533, the box's content 30px taller than the box.
  t = runTell(20, 16, box, { wasHidden: true, sizing: 0 });
  check('a note that appears asks for the pass that makes room for it',
    t.sized === 1, 'sized ' + t.sized);
  t = runTell(20, 20, box, { wasHidden: false, sizing: 0 });
  check('...and so does one that goes away, which frees the room again',
    t.sized === 1, 'sized ' + t.sized);
  t = runTell(20, 16, box, { wasHidden: false, sizing: 0 });
  check('a note that was already up asks for nothing',
    t.sized === 0 && !t.flagged, 'sized ' + t.sized);
  t = runTell(20, 16, box, { wasHidden: true, sizing: 1 });
  check('inside a pass it flags instead of calling, so it cannot re-enter',
    t.sized === 0 && t.flagged === true, 'sized ' + t.sized + ' flagged ' + t.flagged);
}
// One extra pass and no more: a slide that wanted the note at one of the two
// heights and not at the other would otherwise flip between them for ever.
check('the sizing pass takes the second look itself, once',
  has(/if \(_lcdSizing >= 2\) return;/) &&
  has(/if \(_lcdTooLongFlipped\) \{ _lcdTooLongFlipped = false; _lcdSizeWorkspaceColumns\(\); \}/));
check('...and gives the depth back however it leaves',
  has(/\} finally \{ _lcdSizing--; \}/));
check('...around the real work, which is still one function',
  has(/function _lcdSizeColumnsOnce\(\) \{/));
check('...and the split is exported', has(/\n    lcdSplitLongSlide: lcdSplitLongSlide,/));
// A touch screen never hovers and a 22px pill is not a target (gotcha 28).
check('...and on a phone it is big enough to press',
  has(/@media \(pointer: coarse\) \{\r?\n    \.lcd-too-long__go \{ min-height: 34px;/));
// The wall still shrinks rather than losing a line in front of the
// congregation (gotcha 75) -- what changed is that it no longer does it in
// silence.
check('the wall still shrinks as a last resort',
  has(/while \(textEl\.scrollHeight > maxH && fs > ' \+ LCD_PROJ_MIN_VW/));

// ===========================================================================
// 7. The slide's own alignment (run)
// ===========================================================================
console.log('\n7. Alignment belongs to the slide (run)');

const okSrc = fn('_lcdAlignOk'), ofSrc = fn('_lcdAlignOfBox'), wrSrc = fn('_lcdAlignWrite');
check('_lcdAlignOk is in the source', !!okSrc);
check('_lcdAlignOfBox is in the source', !!ofSrc);
check('_lcdAlignWrite is in the source', !!wrSrc);
if (okSrc && ofSrc) {
  const made = new Function(
    "var _LCD_ALIGNS = { left: 1, center: 1, right: 1 };" + okSrc + ofSrc +
    'return { ok: _lcdAlignOk, of: _lcdAlignOfBox };')();
  check('center and right are alignments',
    made.ok('center') === 'center' && made.ok('right') === 'right');
  // left is the default, so it is kept as nothing rather than as a second
  // way of saying the same thing -- two devices' copies of one slide would
  // otherwise compare unequal over a difference nobody can see.
  check('left is the default, and is kept as nothing', made.ok('left') === '');
  // localStorage and a stored row are both anybody's to write, and this value
  // goes into a style attribute.
  check('anything else is the default, not whatever was stored',
    made.ok('justify') === '' && made.ok('') === '' && made.ok(null) === '' &&
    made.ok('left;color:red') === '');
  check('a box with no alignment has none', made.of({ getAttribute: () => null }) === '');
  check('...and no box at all is not an error', made.of(null) === '');
}
if (wrSrc && okSrc) {
  const attrs = {};
  const box = {
    getAttribute: k => (k in attrs ? attrs[k] : null),
    setAttribute: (k, v) => { attrs[k] = v; },
    removeAttribute: k => { delete attrs[k]; }
  };
  const song = { id: 'wo-song-1', slides: [{}, {}], savedSlides: [{}, {}] };
  const run = (b, a) => new Function('songOrderSections', 'box', 'a',
    "var _LCD_ALIGNS = { left: 1, center: 1, right: 1 };" + okSrc + wrSrc +
    '\n_lcdAlignWrite(box, a);')([song], b, a);
  attrs['data-slide-idx'] = '1'; attrs['data-song-id'] = 'wo-song-1';
  run(box, 'center');
  check('it goes on the box', attrs['data-align'] === 'center', attrs['data-align']);
  check('...and into the slide the save reads',
    song.slides[1].align === 'center' && song.savedSlides[1].align === 'center');
  check('...and only that slide', !song.slides[0].align && !song.savedSlides[0].align);
  run(box, 'left');
  check('going back to left takes it off rather than storing a default',
    attrs['data-align'] === undefined && song.slides[1].align === undefined,
    attrs['data-align'] + ' / ' + song.slides[1].align);
}

console.log('\n7b. ...and is saved with it, and comes back');
check('a song slide carries its alignment into the save',
  has(/slides\.push\(\{ index: slides\.length, content: _c, header: _h, background: _bg, align: _lcdAlignOfBox\(box\) \}\);/));
check('a liturgy slide does too', has(/background: _lbg,\r?\n            align: _lcdAlignOfBox\(box\)/));
check('a reading\'s slides do too', has(/background: _sbg,\r?\n              align: _lcdAlignOfBox\(box\)/));
check('a liturgy slide gets it back on the way in',
  has(/if \(slide\.align\) slideBox\.setAttribute\('data-align', slide\.align\);/));
check('a reading\'s slides do too',
  has(/if \(slide\.align\) scriptureSlides\[idx\]\.setAttribute\('data-align', slide\.align\);/));
check('a song\'s slides do too -- and not only those with a background',
  has(/if \(savedSlide\.align\) \{\r?\n          var _alBox = boxesContainer\.querySelector/));
check('choosing a slide reads its own alignment',
  has(/_currentSlideAlign = _lcdAlignOfBox\(box\) \|\| 'left';/));
check('...and marks the buttons without sending to the wall',
  has(/_lcdAlignMarkButtons\(_currentSlideAlign\);/));
check('setting it writes to the slide and saves',
  has(/_lcdAlignWrite\(_alBox, align\);\r?\n      if \(typeof autoSaveOrder === 'function'\) autoSaveOrder\(\);/));

// ===========================================================================
// 8. All Slides keeps what All Slides wrote
// ===========================================================================
console.log('\n8. The All Slides editor keeps its own work');

check('it builds the slide list from the lines, not from the plain text',
  has(/var _aslSlideData = slideLineArrays\.map\(/));
check('...carrying the formatting', has(/richHtml: _lcdHasRichHtml\(_h\) \? _h : null,/));
check('...and the backgrounds recorded before the rebuild',
  has(/background: \(_groupPins && _groupPins\[idx\]\) \|\| ''/));
check('the song model takes that list', has(/song\.savedSlides = _aslSlideData;\r?\n        song\.slides = _aslSlideData;/));
check('and so does the order\'s own copy', has(/if \(aiItem\) aiItem\.slides = _aslSlideData;/));
// A liturgy is known by two ids and these are not the same one (gotcha 170):
// the editor uses the source id, the stored row is
// `<order>__liturgy_<source>_<section>`. Matching on the id alone found
// nothing for every liturgy item in the order.
check('a liturgy item is found by its source id as well as its row id',
  has(/return i\.itemType === 'liturgy' && i\.sourceId === groupId && i\.sectionId === sectionId;/));
check('...and the old plain-text list is gone',
  !has(/aiItem\.slides = slideTexts\.map/) && !has(/var newSlideData = slideTexts\.map/));

// ===========================================================================
// 9. All Slides is purple, and wears a pencil
// ===========================================================================
console.log('\n9. All Slides: purple, with a pencil');

const PURPLE = /#7c3aed|#6d28d9|124, 58, 237/;
check('the console\'s own All Slides button is purple',
  has(/\.lcd-slide-nav-btn\.lcd-allslides-btn \{\r?\n    background: #7c3aed;/));
check('...and its hover is not the old blue',
  !has(/\.lcd-slide-nav-btn\.lcd-allslides-btn:hover \{ background: #1e3a8a/));
check('the rail\'s buttons are purple',
  (() => { const m = SRC.match(/\n  \.lcd-rail-allslides \{[^}]*\}/); return m && PURPLE.test(m[0]); })());
check('...and so is their hover',
  (() => { const m = SRC.match(/\n  \.lcd-rail-allslides:hover \{[^}]*\}/); return m && PURPLE.test(m[0]); })());
check('the Slide Editor\'s own is purple', has(/\.lcd-mini-btn\.allslides \{ background: #7c3aed;/));
check('...and wears that class', has(/<button class="lcd-mini-btn allslides" id="lcdAllSlidesBtn"/));
check('the liturgy banner\'s is purple', has(/\.wo-all-slides-btn \{ background: #7c3aed;/));
check('the slide header\'s is purple', has(/\.wo-slide-hdr-allslides \{ color: #7c3aed; \}/));
// Every door to the same editor, so none of them is the odd one out.
const pencils = [
  /id="lcdAllSlidesToolBtn"[^>]*><i class="fa-solid fa-pencil"><\/i> All Slides/,
  /id="lcdAllSlidesBtn"[^>]*><i class="fa-solid fa-pencil"><\/i> All Slides/,
  /<i class="fa-solid fa-pencil"><\/i> All Slides &mdash; Edit Content/,
  /title="All Slides"><i class="fa-solid fa-pencil"><\/i><\/button>/,
  /title="View and edit all slides as text"><i class="fa-solid fa-pencil"><\/i> All Slides/,
  /as one text block"><i class="fa-solid fa-pencil"><\/i><\/button>/,
  /\{ icon: 'fa-pencil',\s+label: 'All Slides editor'/,
  /b\('all-slides', 'fa-solid fa-pencil', 'All Slides',/,
  /data-act="el-allslides"[^]*?<i class="fa-solid fa-pencil"><\/i>/,
  /\{ label: 'All Slides: the whole liturgy as one text', icon: 'fa-solid fa-pencil',/,
  /\{ label: 'All Slides: edit as one text', icon: 'fa-solid fa-pencil',/,
  /WO\.sbProjAllSlides\(\)"[^>]*><i class="fa-solid fa-pencil"><\/i>/
];
pencils.forEach((re, i) => check('every All Slides door wears the pencil (' + (i + 1) + ' of ' +
  pencils.length + ')', has(re)));
check('...and none of them still wears the old icon',
  !has(/All Slides"><i class="fa-solid fa-table-cells-large"/) &&
  !has(/fa-align-left"><\/i> All Slides/));

// ===========================================================================
// 10. Apply and Delete, in black
// ===========================================================================
console.log('\n10. Apply and Delete are read in black');

const dark = c => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map(h => parseInt(h, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 70;
};
const light = c => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map(h => parseInt(h, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
};
[['primary', 'Apply'], ['danger', 'Delete']].forEach(([cls, name]) => {
  const m = SRC.match(new RegExp('\\n  \\.lcd-mini-btn\\.' + cls + ' \\{([^}]*)\\}'));
  check(name + '\'s rule is in the source', !!m);
  if (m) {
    const colour = (m[1].match(/(?:^|[;{\s])color:\s*(#[0-9a-f]{3,8})/i) || [])[1];
    const bg = (m[1].match(/background:\s*(#[0-9a-f]{3,8})/i) || [])[1];
    check(name + '\'s words are black', dark(colour), colour);
    // Black on the old translucent ground would not have been readable at all.
    check('...on a ground light enough to read them on', light(bg), bg);
  }
});

// ===========================================================================
console.log('\n' + '='.repeat(68));
console.log('  ' + passed + ' passed, ' + failed + ' failed');
// ===========================================================================
// 9. A size on a slide is a SHARE of the slide, not a pixel count (run)
// ===========================================================================
// Measured on the 31 Dec order: the Slide Editor's pad renders at 16.8px and
// the wall at 101.8px (5.3vw of 1920). So the old menu -- 14 to 60px -- could
// only ever make the words SMALLER on the wall while making them bigger in
// the pad, which is what the operator saw as "I increased the font and it is
// still small". A share means the same thing in both, and unlike a pixel
// count it still shrinks with the fit (gotcha 251).
console.log('\n9. A slide size is a share of the slide (run)');

const keptSrc = (SRC.match(/window\.lhcSizeKept = function[\s\S]*?\};/) || [])[0];
check('lhcSizeKept is in the source', !!keptSrc);
if (keptSrc) {
  const lhcSizeKept = new Function('window', keptSrc + '\nreturn window.lhcSizeKept;')({});
  check('a share is a size the app writes',
    lhcSizeKept('1.25em') && lhcSizeKept('0.75em') && lhcSizeKept('2em'));
  check('...and so are the sizes it already wrote', lhcSizeKept('14pt') && lhcSizeKept('30px'));
  check('a rem is still a stray', !lhcSizeKept('0.95rem') && !lhcSizeKept('1.02rem'));
  check('...and so are a fractional px and a keyword',
    !lhcSizeKept('15.2px') && !lhcSizeKept('xxx-large'));
  check('...and so is a share with more decimals than the app writes',
    !lhcSizeKept('1.2345em'));
}
check('the menu offers shares, not pixels',
  has(/<option value="1\.25em">125%<\/option>/) && !has(/<option value="30px">30<\/option>/));
check('...for the selected words and for the whole slide',
  has(/<optgroup label="Selected words">/) && has(/<optgroup label="Whole slide">/) &&
  has(/<option value="all:1\.5em">150%<\/option>/));
// Each range is pinned by the line it is ON, or the other editor's copy of
// the same numbers answers for it and a mutation to one goes unseen.
check('...and the custom one asks for a percentage, not pixels',
  has(/percentage of this slide/) && has(/pct < 50 \|\| pct > 400\) \{ showToast/));
check('the All Slides editor asks for a percentage too',
  has(/pct < 50 \|\| pct > 400\) return;/) && has(/wo-asl-size-label">%</));
check('...and writes a share, as the Slide Editor does',
  has(/lhcFontSizeCmd\(aslEditor, String\(Math\.round\(pct\) \/ 100\) \+ 'em'\)/));
check('...after clearing what was there, so shares do not compound',
  has(/lhcFontSizeCmd\(aslEditor, ''\);\r?\n        window\.lhcFontSizeCmd\(aslEditor, String/));

const fmtSrc = fn('lcdFmtSize'), setSrc = fn('_lcdSetSize'), allSrc = fn('_lcdSetSlideSize');
check('lcdFmtSize is in the source', !!fmtSrc);
check('_lcdSetSize is in the source', !!setSrc);
check('_lcdSetSlideSize is in the source', !!allSrc);
if (fmtSrc && setSrc && allSrc) {
  const make = () => {
    const made = [], asked = [];
    let selectedAll = false;
    const win = {
      lhcFontSizeCmd: (ed, v) => { made.push(v); return true; },
      getSelection: () => ({ removeAllRanges() {}, addRange() { selectedAll = true; } })
    };
    const doc = { createRange: () => ({ selectNodeContents() {} }) };
    const fmt = new Function('window', 'document', 'asked',
      'var _lcdRestoreSel = function() { return true; };' +
      'var _lcdSaveSel = function() {};' +
      'var _lcdEditorEl = function() { return { focus: function() {} }; };' +
      'var _lcdAskSize = function(all) { asked.push(!!all); };' +
      fmtSrc + '\n' + setSrc + '\n' + allSrc +
      '\nreturn lcdFmtSize;')(win, doc, asked);
    return { fmt, made, asked, all: () => selectedAll };
  };
  let m = make();
  m.fmt({ value: '1.25em', selectedIndex: 1 });
  // Cleared first: a share landing on a share is 1.25em inside 1.25em, which
  // is 1.5625em and nobody asked for it.
  check('a size on the selection clears what was there first',
    m.made.join('|') === '|1.25em', m.made.join('|'));
  check('...and does not reach for the whole slide', m.all() === false);

  m = make();
  m.fmt({ value: 'all:1.5em', selectedIndex: 1 });
  check('the whole slide selects everything and then sets the share',
    m.all() === true && m.made.join('|') === '|1.5em', m.made.join('|'));

  m = make();
  m.fmt({ value: '__default', selectedIndex: 1 });
  check('Default strips the override and writes nothing over it',
    m.made.join('|') === '', m.made.join('|'));

  m = make();
  m.fmt({ value: 'all:__default', selectedIndex: 1 });
  check('...for the whole slide too', m.all() === true && m.made.join('|') === '');

  m = make();
  m.fmt({ value: '__custom', selectedIndex: 1 });
  check('Custom asks, for the selection', m.asked.join() === 'false', m.asked.join());
  m = make();
  m.fmt({ value: 'all:__custom', selectedIndex: 1 });
  check('...and knows when it was asked for the whole slide',
    m.asked.join() === 'true', m.asked.join());

  m = make();
  m.fmt({ value: '', selectedIndex: 0 });
  check('the menu label itself does nothing',
    m.made.length === 0 && m.asked.length === 0 && m.all() === false);
}

console.log('='.repeat(68));
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('\n(--expect-broken: the failures above are the point.)'); process.exit(0); }
  console.log('\n--expect-broken, but everything passed.'); process.exit(1);
}
process.exit(failed ? 1 : 0);
