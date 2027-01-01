'use strict';
// Harness for the LCD Projection console after the Slide Editor became a
// window (2026-11-15). Replaces tools/lcd-editor-rollup-harness.js, whose
// whole subject -- the editor panel rolling up to its title bar inside the
// outputs row -- no longer exists.
//
// WHY THIS EXISTS
// From the operator, on a marked-up screenshot of the console:
//   1. the Media Tray 5px taller and a brighter white, so it shows its
//      thumbnails better;
//   2. the Slide Editor panel gone from the outputs row and opened instead
//      as a popup, by a double-click or double-tap on a slide or on the
//      projection, with the freed space divided between the Service
//      Schedule and the projection;
//   3. Barrier moved next to the Songbook button;
//   4. All Slides on every section heading AND on every song's or liturgy
//      item's heading.
//
// What is RUN rather than matched:
//   - _lcdBandSplit, the arithmetic that divides the vertical band between
//     the projection and the tray. It is the piece that silently went wrong
//     twice while this was built: first the projection took the whole column
//     and pushed the tray 203px below the fold, then the tray was clamped to
//     the stylesheet's min-height and showed 0 of its 8 thumbnails.
//   - the window's open/shut state machine, including the backdrop rule that
//     tells "a click away" from "a drag that started inside".
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/lcd-editor-popup-harness.js                 # ../Index.html
//   node tools/lcd-editor-popup-harness.js path/to/file.html
//   node tools/lcd-editor-popup-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the change
// (`git show origin/master:Index.html > x`).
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

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = name => {
  const m = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  return m ? m[0] : '';
};

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (detail ? '\n       ' + String(detail).slice(0, 400) : '')); }
}

// ---------------------------------------------------------------------------
// 1. The band: the projection and the Media Tray share one vertical slice
// ---------------------------------------------------------------------------
console.log('How the projection and the Media Tray divide the band');

const splitSrc = fn('_lcdBandSplit');
if (splitSrc) {
  const FLOOR = SRC.match(/var LCD_TRAY_FLOOR = (\d+);/);
  const MINH = SRC.match(/var LCD_MIN_SCREEN_H = (\d+);/);
  const OUTMIN = SRC.match(/var LCD_OUTPUTS_MIN = (\d+);/);
  const SLACK = SRC.match(/var LCD_ROW_SLACK = (\d+);/);
  const SHARE = SRC.match(/var LCD_TRAY_SHARE = ([\d.]+);/);
  check('every figure is a named constant, not a number in the arithmetic',
    !!(FLOOR && MINH && OUTMIN && SLACK && SHARE),
    [FLOOR, MINH, OUTMIN, SLACK, SHARE].map(m => m && m[1]).join(' '));

  const floorN = FLOOR ? Number(FLOOR[1]) : 0;
  const minhN = MINH ? Number(MINH[1]) : 0;
  const outminN = OUTMIN ? Number(OUTMIN[1]) : 0;
  const slackN = SLACK ? Number(SLACK[1]) : 0;
  const shareN = SHARE ? Number(SHARE[1]) : 0;

  const split = new Function(
    'var LCD_TRAY_FLOOR = ' + floorN + ';' +
    'var LCD_MIN_SCREEN_H = ' + minhN + ';' +
    'var LCD_OUTPUTS_MIN = ' + outminN + ';' +
    'var LCD_ROW_SLACK = ' + slackN + ';' +
    'var LCD_TRAY_SHARE = ' + shareN + ';' +
    splitSrc + '\nreturn _lcdBandSplit;')();

  // THE GUARANTEE THIS FUNCTION EXISTS FOR (gotcha 250): the row and the tray
  // together never ask for more of the band than there is. The tray's share is
  // reserved first, so a row that outgrows its budget is spending the tray's
  // pixels and pushing its tiles below the fold.
  //
  // It used to have no such check: the +10 of slack was added to the row AFTER
  // its budget had been worked out, so every capped case overflowed by exactly
  // 10, and a band too short for the projection's floor overflowed by far more.
  let worst = null, worstCase = null;
  for (let avail = floorN + outminN; avail <= 1200; avail += 7) {
    for (const want of [40, 145, 208, 289, 294, 420, 2000]) {
      for (const chrome of [-10, 0, 60, 119, 146, 147, 190]) {
        for (const sh of [0, 130, 180, 287, 393, 397, 426, 900]) {
          const r = split(avail, want, chrome, sh);
          const over = r.rowH + r.tray - avail;
          if (worst === null || over > worst) { worst = over; worstCase = [avail, want, chrome, sh, JSON.stringify(r)]; }
        }
      }
    }
  }
  // The floors are the one thing it cannot make fit: a band under
  // LCD_TRAY_FLOOR + LCD_OUTPUTS_MIN together cannot hold them, and there the
  // total is exactly those floors and the console scrolls, as it always has.
  // Both sweeps therefore start where the band can hold them.
  check('the row and the tray never ask for more band than there is',
    worst <= 0, 'worst overflow ' + worst + ' at ' + JSON.stringify(worstCase));

  // THE TWO CASES MEASURED IN THE BROWSER on the 31 Dec order, 1900px wide.
  // A band of 815 holds both; a band of 495 cannot, and the projection gives.
  const roomy = split(815, 294, 147, 397);
  check('on a band that holds both, the tray gets every pixel its content asks for',
    roomy.tray === 294, JSON.stringify(roomy));
  check('...and the projection takes the rest of the band, to the pixel',
    roomy.rowH + roomy.tray === 815, JSON.stringify(roomy));
  check('...with its screen capped to what the row can actually show',
    roomy.capped === true && roomy.screen === roomy.rowH - 147 - slackN, JSON.stringify(roomy));

  const cramped = split(495, 289, 147, 393);
  check('on a band that cannot hold both, the tray is no worse off than it was (208)',
    cramped.tray >= 208, JSON.stringify(cramped));
  check('...the band is still spent exactly, not overrun',
    cramped.rowH + cramped.tray === 495, JSON.stringify(cramped));
  check('...and the projection is the one that gave',
    cramped.screen <= minhN, 'screen=' + cramped.screen + ' floor=' + minhN);

  // THE TRAY IS SERVED FIRST, and what it is served is what its CONTENT needs
  // -- not a fixed fraction of the band. The ceiling was 0.42 of the band until
  // 2027-01-01, measured when that was the tray's chrome plus one row of 16:9
  // tiles; the shared folder outgrew it and the tiles were being cut off.
  const served = split(900, 420, 147, 500);
  check('the tray asks for its content height, not a fixed share of the band',
    served.tray === 420, JSON.stringify(served));
  // ...and never more than that, however much band there is.
  const lots = split(1200, 208, 147, 500);
  check('...and never more than its content, however much band there is',
    lots.tray === 208, JSON.stringify(lots));
  const emptyTray = split(620, 40, 146, 426);
  const fullTray = split(620, 237, 146, 426);
  check('a nearly-empty tray is not padded out to the floor', emptyTray.tray === 40, JSON.stringify(emptyTray));
  check('...and the projection gets the room the tray did not want',
    emptyTray.screen > fullTray.screen, 'empty=' + emptyTray.screen + ' full=' + fullTray.screen);

  // LCD_TRAY_SHARE is the guard against a shared folder grown huge: the tray
  // may take most of the band, never all of it.
  const huge = split(900, 5000, 147, 500);
  check('a folder grown huge cannot swallow the whole band',
    huge.tray <= Math.round(900 * shareN) && huge.rowH >= outminN, JSON.stringify(huge));

  // The projection's floor is a PREFERENCE that binds wherever the band allows
  // it, and yields only where honouring it would push the tray off.
  let floorHeld = true, floorCase = null;
  for (let avail = 300; avail <= 1200; avail += 11) {
    const r = split(avail, 289, 147, 900);
    const couldHoldBoth = avail - Math.max(outminN, 147 + minhN + slackN) >= floorN;
    if (couldHoldBoth && r.screen < minhN) { floorHeld = false; floorCase = [avail, JSON.stringify(r)]; }
  }
  check('the projection keeps its floor wherever the band can pay for it',
    floorHeld, JSON.stringify(floorCase));

  // WHAT THE ROW DOES WITH ITS BUDGET. The final clamp absorbs any earlier
  // mistake in choosing the screen, so this is the only thing that pins it:
  // the row takes its WHOLE budget unless the screen is smaller than the room
  // it has, in which case the row is content-sized and the rest of the band
  // simply goes unused (the tray already had everything it asked for).
  let budgetOk = true, budgetCase = null;
  for (let avail = floorN + outminN; avail <= 1200; avail += 9) {
    for (const chrome of [0, 60, 146, 190]) {
      for (const sh of [0, 130, 180, 397, 900]) {
        const r = split(avail, 289, chrome, sh);
        const rowBudget = avail - r.tray;
        const room = rowBudget - chrome - slackN;
        const wantRow = (sh > 0 && sh < room)
          ? Math.max(outminN, chrome + sh + slackN)
          : Math.max(outminN, rowBudget);
        const wantCapped = sh > 0 && sh > room;
        if (r.rowH !== wantRow || r.capped !== wantCapped) {
          budgetOk = false;
          budgetCase = [avail, chrome, sh, JSON.stringify(r), 'wanted rowH ' + wantRow + ' capped ' + wantCapped];
        }
      }
    }
  }
  check('the row takes its whole budget unless the screen is smaller than its room',
    budgetOk, JSON.stringify(budgetCase));

  // The tray's own floor holds wherever its content asks for that much.
  let trayFloorOk = true, trayFloorCase = null;
  for (let avail = floorN + outminN; avail <= 1200; avail += 11) {
    for (const chrome of [0, 146, 190]) {
      const r = split(avail, 289, chrome, 900);
      if (r.tray < floorN) { trayFloorOk = false; trayFloorCase = [avail, chrome, JSON.stringify(r)]; }
    }
  }
  check('the tray never falls below its own floor while its content wants that much',
    trayFloorOk, JSON.stringify(trayFloorCase));

  // LCD_TRAY_SHARE is pinned by VALUE, not read back from the source: a check
  // that recomputes its bound from the constant agrees with any value at all,
  // including 1, which lets a grown folder take the whole band (gotcha 124).
  check('the tray may take most of the band but never all of it',
    shareN > 0 && shareN <= 0.7, 'LCD_TRAY_SHARE=' + shareN);

  // The clamp fires only on a band under the two floors -- the one case that
  // cannot be made to fit -- so that is where its own arithmetic is checked.
  for (const chrome of [146, 190, 260]) {
    const squeezed = split(floorN + outminN - 40, 289, chrome, 900);
    const budget = (floorN + outminN - 40) - squeezed.tray;
    check('on a band under both floors the row is its budget or the floor, whichever is larger',
      squeezed.rowH === Math.max(outminN, budget), JSON.stringify(squeezed) + ' budget ' + budget);
    check('...and the screen it reports is the one that row can draw',
      squeezed.screen === Math.max(1, squeezed.rowH - chrome - slackN), JSON.stringify(squeezed));
  }

  // A screen SMALLER than the room it has must not be inflated to fill it.
  const small = split(820, 237, 146, 180);
  check('a screen already smaller than its room is left alone, never stretched',
    small.capped === false && small.screen === 180, JSON.stringify(small));

  // The screen the caller pins the width from is the screen the row can draw:
  // reporting one the row has no space for puts the picture outside its box,
  // which is what #707 did by measuring the box from a hidden child.
  let agrees = true, agreeCase = null;
  for (let avail = floorN + outminN; avail <= 1100; avail += 13) {
    for (const chrome of [0, 60, 146, 190]) {
      const r = split(avail, 289, chrome, 900);
      // screen is floored at 1: where the chrome alone fills the row's budget
      // there is no room for a picture at all, and that last pixel is the floor
      // rather than a disagreement. Real chrome is ~147 and never reaches this.
      if (r.screen <= 1) continue;
      if (r.rowH < chrome + r.screen + slackN) { agrees = false; agreeCase = [avail, chrome, JSON.stringify(r)]; }
    }
  }
  check('the screen it reports always fits the row it reports',
    agrees, JSON.stringify(agreeCase));

} else {
  check('the band arithmetic is a pure function of its own (_lcdBandSplit)', false);
}

console.log('\nThe projection box is measured from its last DRAWN child');
// #707 appended the "too long for the screen" note as the box's last child.
// With `hidden` on it the element has no box at all, so its rect is a zero one
// at the document's ORIGIN -- and `thatRect.bottom - box.top` then comes out
// NEGATIVE. Measured on the 31 Dec order at 1900x720 that read natural -217
// and boxChrome -610 against a true 119, and the band was split from those
// figures: the screen was never capped, so the projection's own picture was
// cut off inside its box (146px of it) and the tray lost its tiles.
const walkSrc = (SRC.match(/var progLast = progBox[\s\S]{0,260}?\n        \}/) || [])[0];
if (walkSrc) {
  const walk = new Function('progBox',
    walkSrc + '\nreturn progLast;');
  const drawn = { className: 'lcd-program-status', getClientRects: () => [{}] };
  const hidden = { className: 'lcd-too-long', getClientRects: () => [], previousElementSibling: drawn };
  check('a hidden last child is stepped over, not measured from',
    walk({ lastElementChild: hidden }) === drawn, 'picked ' + (walk({ lastElementChild: hidden }) || {}).className);
  check('...and a drawn last child is used as it always was',
    walk({ lastElementChild: drawn }) === drawn, 'picked ' + (walk({ lastElementChild: drawn }) || {}).className);
  const allHidden = { className: 'a', getClientRects: () => [], previousElementSibling: null };
  check('...and a box whose children are all hidden measures nothing at all',
    walk({ lastElementChild: allHidden }) === null, String(walk({ lastElementChild: allHidden })));
  check('a box with no children at all is handled',
    walk({ lastElementChild: null }) === null, String(walk({ lastElementChild: null })));
} else {
  check('the walk back to the last drawn child is its own statement', false);
}
// ...and the measurement must READ that child, not lastElementChild again.
check('the box height is measured from the drawn child, never lastElementChild',
  /progLast\.getBoundingClientRect\(\)\.bottom/.test(SRC) &&
  !/progBox\.lastElementChild\.getBoundingClientRect/.test(SRC),
  'progLast used: ' + /progLast\.getBoundingClientRect\(\)\.bottom/.test(SRC));
check('...and the note that caused it is still hidden with [hidden], not by height',
  /\.lcd-too-long\[hidden\] \{ display: none; \}/.test(SRC));

console.log('\nThe +5px the operator asked for is in every rule that caps the row');
// Four rules decide how tall the Media Tray may be, and the SMALLEST wins.
// Move one and nothing changes on screen, which is the whole failure mode:
// the change lands in the script and the stylesheet quietly overrides it.
// So these are checked by their exact values, each 5 more than it was.
const floorVal = (SRC.match(/var LCD_TRAY_FLOOR = (\d+);/) || [])[1];
check('the base floor is 145, up from 140',
  has(/\.lcd-lower-row \{ display: flex; gap: var\(--lcd-space-4\); margin-top: var\(--lcd-space-3\); min-height: 145px; \}/));
check('the stacked band below 1201px is 137, up from 132',
  has(/\.lcd-lower-row \{ flex: 0 0 auto; min-height: 137px; margin-top: 6px; \}/));
check('full screen allows 215, up from 210 -- on the row and on the panel inside it',
  has(/body\.lcd-workspace-fullscreen \.lcd-lower-row \{ flex: 0 0 auto; max-height: 215px; \}/) &&
  has(/body\.lcd-workspace-fullscreen \.lcd-media-panel \{ max-height: 215px; overflow-y: auto; \}/));
check('...and the script guarantees at least the base floor, so the stylesheet never decides it',
  !!floorVal && Number(floorVal) >= 145, 'LCD_TRAY_FLOOR=' + floorVal);

console.log('\nThe Media Tray reads as paper, not parchment');
check('the panel and its body are white, so a thumbnail is not tinted by what is behind it',
  has(/\.lcd-media-panel \{\r?\n\s*background: #ffffff;/) &&
  has(/\.lcd-media-panel \.lcd-panel-body \{ background: #ffffff; \}/));
check('...and its header band is lightened to match',
  has(/\.lcd-media-panel \.lcd-panel-header \{\r?\n\s*background: linear-gradient\(180deg, #ffffff, #f6f2e9\);/));

// ---------------------------------------------------------------------------
// 2. The Slide Editor is a window
// ---------------------------------------------------------------------------
console.log('\nThe Slide Editor left the outputs row');
check('the panel lives inside the popup, not in the row',
  has(/<div class="lcd-editor-pop" id="lcdEditorPop"/) &&
  /<div class="lcd-editor-pop__win"[^>]*>\r?\n\s*<div class="lcd-panel lcd-lyrics-panel">/.test(SRC),
  'panel is not inside .lcd-editor-pop__win');
check('...so the projection has the whole row at every width that used to split it',
  has(/\.lcd-outputs-row \.lcd-program-box \{ flex: 1 1 100%; min-width: 280px; \}/) &&
  !has(/\.lcd-outputs-row[^{]*\.lcd-lyrics-panel \{ flex: 1 1 (?:50|60|42)%/) &&
  !has(/\.lcd-outputs-row > \.lcd-lyrics-panel \{\r?\n\s*flex: 1 1 42%;/));
check('the roll-up went with the column it was invented for',
  !has(/_lcdApplyEditorRoll/) && !has(/lcd-editor-rolled/) && !has(/@keyframes lcdEditorUnroll/));
const TOKEN_RULE = (SRC.match(/\n((?:  [^\r\n{]+,\r?\n)*  [^\r\n{]+) \{\r?\n\s*--lcd-ivory:/) || [])[1] || '';
const TOKEN_SELS = TOKEN_RULE.split(',').map(x => x.trim()).filter(Boolean);
check('the LCD palette is defined on the window too -- these are SCOPED custom properties',
  TOKEN_SELS.indexOf('.lcd-editor-pop') >= 0,
  'without this the panel renders with a transparent header and body; selectors: ' + JSON.stringify(TOKEN_SELS));
check('...and on the console itself, which is where they started',
  TOKEN_SELS.indexOf('.wo-main-content:not(.wo-song-order)') >= 0, JSON.stringify(TOKEN_SELS));
check('...and the window carries a surface of its own, not just the panel\'s',
  has(/\.lcd-editor-pop__win \{[^}]*background: var\(--lcd-ivory, #f7f3ea\);/));
check('the phone rule that hid the editor stops at the window\'s edge',
  has(/#worshipOrderView\.lcd-mode \.lcd-outputs-row \.lcd-lyrics-panel \{ display: none !important; \}/) &&
  !has(/#worshipOrderView\.lcd-mode \.lcd-lyrics-panel \{ display: none !important; \}/));

console.log('\nOpening and shutting it');
const openSrc = fn('_lcdOpenEditorPop');
const closeSrc = fn('lcdCloseEditorPop');
const downSrc = fn('lcdEditorPopDown');
const bdSrc = fn('lcdEditorPopBackdrop');
const applySrc = fn('lcdPopApply');
if (openSrc && closeSrc && downSrc && bdSrc && applySrc) {
  const make = (applyResult) => {
    const S = { asked: null, guard: true, applyResult: applyResult, locked: 0 };
    const pop = { id: 'lcdEditorPop', style: { display: 'none' } };
    const bodyCls = new Set();
    const doc = {
      getElementById: id => (id === 'lcdEditorPop' ? pop : null),
      body: { classList: { add: c => bodyCls.add(c), remove: c => bodyCls.delete(c), contains: c => bodyCls.has(c) } },
    };
    const api = new Function('document', 'S', [
      'var _lcdEditorUnlocked = true, _lcdPopOn = false, _lcdPopDownOnBd = false;',
      'function _lcdDraftGuard(then) { if (S.guard) return true; S.asked = then; return false; }',
      'function _lcdApplyEditorLock() { S.locked++; }',
      'function _lcdApplySlideEdit() { return S.applyResult; }',
      openSrc, closeSrc, downSrc, bdSrc, applySrc,
      'return { open: _lcdOpenEditorPop, close: lcdCloseEditorPop, down: lcdEditorPopDown,',
      '  backdrop: lcdEditorPopBackdrop, apply: lcdPopApply, shown: function(){ return document.getElementById("lcdEditorPop").style.display; } };',
    ].join('\n'))(doc, S);
    return { api, S, bodyCls };
  };

  let t = make(true);
  t.api.open();
  check('opening it shows the window and marks the body', t.api.shown() === 'flex' && t.bodyCls.has('lcd-editor-pop-on'));
  t.api.close();
  check('...and shutting it hides the window and clears the mark', t.api.shown() === 'none' && !t.bodyCls.has('lcd-editor-pop-on'));

  // Held words: every ordinary way out asks first and shuts nothing yet.
  t = make(true); t.api.open(); t.S.guard = false;
  t.api.close();
  check('with words held, Esc / the X / the backdrop ask first and the window stays',
    t.api.shown() === 'flex' && typeof t.S.asked === 'function');
  t.S.asked();                                  // the operator answers Save or Discard
  check('...and it shuts once the question is answered', t.api.shown() === 'none');

  // force bypasses the question: only internal callers use it.
  t = make(true); t.api.open(); t.S.guard = false;
  t.api.close(true);
  check('a forced close never asks -- that is the path a non-editable slide takes',
    t.api.shown() === 'none' && t.S.asked === null);

  // The backdrop rule.
  t = make(true); t.api.open();
  t.api.down({ target: { id: 'lcdEditorPop' } });
  t.api.backdrop({ target: { id: 'lcdEditorPop' } });
  check('a press AND release on the backdrop is a click away: it shuts', t.api.shown() === 'none');

  t = make(true); t.api.open();
  t.api.down({ target: { id: 'lcd-editor-pop__win' } });        // started inside
  t.api.backdrop({ target: { id: 'lcdEditorPop' } });            // released outside
  check('...but a drag that STARTED inside does not -- selecting a long line must not shut it',
    t.api.shown() === 'flex');

  t = make(true); t.api.open();
  t.api.down({ target: { id: 'lcdEditorPop' } });
  t.api.backdrop({ target: { id: 'somethingElse' } });           // released on the window
  check('...nor a press on the backdrop released inside the window', t.api.shown() === 'flex');

  // Apply is the window's "done".
  t = make(true); t.api.open(); t.api.apply();
  check('Apply saves and shuts', t.api.shown() === 'none');
  t = make(false); t.api.open(); t.api.apply();
  check('...and a refused save (another device holds the slide) leaves it open with the words in it',
    t.api.shown() === 'flex');
} else {
  check('the window has open / close / backdrop / apply of its own', false,
    [openSrc, closeSrc, downSrc, bdSrc, applySrc].map(s => s.length).join(','));
}

console.log('\nThe ways in');
const bindSrc = fn('_lcdBindEditorOpeners');
check('a double-click on a slide in the rail, or on the projection, opens it',
  /if \(t\.closest\('#lcdCompactRail \.lcd-rail-slide-row'\) \|\| t\.closest\('#lcdProgramOutput'\)\) \{\r?\n\s*lcdUnlockEditor\(\);/.test(bindSrc));
check('...and so do two TAPS on the same two, which a touch screen needs (gotcha 28)',
  /document\.addEventListener\('touchend'/.test(bindSrc) &&
  /now - _tapAt < 350 && Math\.abs\(p\.clientX - _tapX\) < 32/.test(bindSrc) &&
  /_tapAt = 0;\r?\n\s*lcdUnlockEditor\(\);/.test(bindSrc));
check('Esc shuts it, but never while the question owns Esc',
  /if \(e\.key !== 'Escape' \|\| !_lcdPopOn\) return;\r?\n\s*if \(document\.getElementById\('lcdDraftAsk'\)\) return;/.test(bindSrc));
const unlockSrc = fn('lcdUnlockEditor');
check('opening the pad opens the window, and refuses on a slide with no text to edit',
  /if \(!_lcdEditorAvailable\) \{ showToast\('This slide has no text to edit', 'warning'\); return; \}/.test(unlockSrc) &&
  /_lcdOpenEditorPop\(\);/.test(unlockSrc));
check('a slide the editor cannot work on shuts a window already open over it',
  /_lcdEditorAvailable = !!on;\r?\n\s*if \(!_lcdEditorAvailable\) lcdCloseEditorPop\(true\);/.test(fn('_lcdSetEditorVisible')));
check('Apply in the window goes through lcdPopApply, so it shuts when it saves',
  has(/onclick="WO\.lcdPopApply\(\)" title="Apply your changes to this slide and close the editor"/));
check('...and the window has a close of its own',
  has(/<button class="lcd-mini-btn lcd-pop-close" onclick="WO\.lcdCloseEditorPop\(\)"/));

// ---------------------------------------------------------------------------
// 3. Barrier beside Songbook
// ---------------------------------------------------------------------------
console.log('\nBarrier, beside Songbook');
check('it is in the console\'s own controls row, right after Songbook',
  /<button class="wo-bg-btn" id="lcdProjVerBtn"[^]*?<button class="wo-barrier-btn" id="woBarrierBtn"/.test(SRC) &&
  !/<span class="lcd-fmt-group">[^]*?id="woBarrierBtn"/.test(SRC),
  'Barrier must not be left in the Slide Editor ribbon');
check('...keeping its id and handler, so the Barrier dialog is reached exactly as before',
  has(/id="woBarrierBtn" onclick="WO\.openBarrierEditor\(\)"/));

// ---------------------------------------------------------------------------
// 4. All Slides on the headings
// ---------------------------------------------------------------------------
console.log('\nAll Slides, named from the heading it belongs to');
// The rail's work lives in _lcdRenderCompactRailBody; the function that
// every caller still names is a thin wrapper that discards the mutation
// records its own render made (CLAUDE.md gotcha 249).
const railSrc = fn('_lcdRenderCompactRailBody');
check('every section heading carries one',
  /var addBtns = '<button class="lcd-rail-allslides" onclick="event\.stopPropagation\(\); WO\.lcdSectionAllSlides\(/.test(railSrc));
check('...and so does every song\'s and liturgy item\'s heading',
  /WO\.lcdItemAllSlides\(/.test(fn('_lcdBuildItemGroupRow')) &&
  /_lcdBuildItemGroupRow\('song', groupTitle, _songBoxes\.length, songId, sectionId\)/.test(railSrc) &&
  /_lcdBuildItemGroupRow\('liturgy', litTitle, _litBoxes\.length, liturgyId, sectionId\)/.test(railSrc));
check('ids in those inline handlers go through escapeJsArg (gotcha 47)',
  /WO\.lcdSectionAllSlides\(\\'' \+ escapeJsArg\(sectionId\)/.test(railSrc) &&
  /escapeJsArg\(kind\)[^]*?escapeJsArg\(groupId\)[^]*?escapeJsArg\(sectionId\)/.test(fn('_lcdBuildItemGroupRow')));
check('both ask before they redraw, so held words are never lost to them',
  /if \(!_lcdDraftGuard\(function\(\) \{ lcdSectionAllSlides\(sectionId\); \}\)\) return;/.test(fn('lcdSectionAllSlides')) &&
  /if \(!_lcdDraftGuard\(function\(\) \{ lcdItemAllSlides\(kind, groupId, sectionId\); \}\)\) return;/.test(fn('lcdItemAllSlides')));
check('the ITEM button opens that item, which is the only way to reach the second one in a section',
  /openAllSlidesModal\(kind, groupId, sectionId\);/.test(fn('lcdItemAllSlides')));
check('neither is hover-only: a hover control cannot be pressed on a touch screen',
  has(/\.lcd-rail-allslides \{/) &&
  !has(/\.lcd-rail-section-header:hover \.lcd-rail-allslides|\.lcd-rail-allslides \{[^}]*opacity:\s*0\s*[;}]/));
check('...and both are exported for their inline handlers',
  has(/lcdSectionAllSlides: lcdSectionAllSlides,/) && has(/lcdItemAllSlides: lcdItemAllSlides,/));

// ---------------------------------------------------------------------------
// 5. The freed width
// ---------------------------------------------------------------------------
console.log('\nThe freed column, divided');
// Fixed mode is the default AND the last word in the column block, so its
// rule is the one to read -- matched by its own selector, not by shape: the
// responsive bands above it use the same shape and the first match was one
// of those.
const fixedTracks = SRC.match(
  /body\.lcd-fixed-layout \.wo-main-content:not\(\.wo-song-order\) \{\r?\n\s*display: grid;\r?\n\s*grid-template-columns: minmax\(\d+px, ([\d.]+)fr\) minmax\(\d+px, ([\d.]+)fr\) minmax\(\d+px, ([\d.]+)fr\);/);
check('the Service Schedule\'s track grew with the Slide Editor gone',
  !!fixedTracks && Number(fixedTracks[2]) >= 38, fixedTracks && fixedTracks[0]);
check('...and the projection keeps the larger share of the two it is divided between',
  !!fixedTracks && Number(fixedTracks[3]) > Number(fixedTracks[2]), fixedTracks && fixedTracks[0]);
// Every responsive band moved with it, or the console splits the freed
// column in one layout mode and not the other.
const otherBands = (SRC.match(/grid-template-columns: (?:44px|minmax\([^)]*\)) minmax\([^)]*, ([\d.]+)fr\) minmax\([^)]*, ([\d.]+)fr\);/g) || [])
  .map(s => s.match(/([\d.]+)fr\) minmax\([^)]*, ([\d.]+)fr\);$/)).filter(Boolean)
  .map(m => [Number(m[1]), Number(m[2])]);
check('...in every width band, not only in Fixed mode',
  otherBands.length >= 4 && otherBands.every(([sched, proj]) => sched / (sched + proj) >= 0.33),
  JSON.stringify(otherBands));
check('the projection screen is centred when the band caps its width',
  has(/margin-left: auto; margin-right: auto;/) &&
  /\.lcd-program-box \.lcd-program-screen \{[^}]*margin-left: auto; margin-right: auto;/.test(SRC.replace(/\r?\n/g, ' ')));

console.log('\nThe Song Library tab in Fixed layout (carried over from the roll-up harness)');
check('the "show the library" tab shows only while the library is shut',
  has(/body\.lcd-fixed-layout \.wo-main-content:not\(\.wo-song-order\)\.lcd-library-hidden #lcdLibReopen \{ display: flex; \}/) &&
  has(/body\.lcd-fixed-layout \.wo-main-content:not\(\.wo-song-order\):not\(\.lcd-library-hidden\) #lcdLibReopen \{ display: none; \}/));
check('...never beside an open library, where it took the schedule\'s column',
  !has(/body\.lcd-fixed-layout \.wo-main-content:not\(\.wo-song-order\) #lcdLibReopen \{ display: flex; \}/));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(failed ? 1 : 0);
