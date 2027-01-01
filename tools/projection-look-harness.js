'use strict';
// Harness for the LCD projection's three complaints of 2026-12-15.
//
// WHY THIS EXISTS -- the operator, with three marked-up screenshots:
//   1. "When the tray is open the words in the projection window preview gets
//      cutoff. I want the words to be shrinked to fit. Cater according to
//      whether it's an opened tray, smaller cropped window, mobile. Make sure
//      all the words within that slide can be seen"
//   2. "For the fonts, can you make all the letters bold and have a shadow to
//      give the texts a more pop out effect"
//   3. "When multiple users are in the same LCD projection order, the other
//      devices don't see the change unless they refresh the whole entire app
//      ... a banner refresh will appear ... After refreshing it will direct
//      the user to the most recently change part, auto focus on that,
//      highlight it for a good 3 seconds"
//
// MEASURED before anything was changed, in the read-only preview against the
// live 29 Nov order, because two of the three were not what they looked like:
//   - the longest slide drew 585px of words into a 178px safe zone: 407px of
//     it clipped away on a desk, 217px on a 375px phone. .wo-preview-screen
//     is a centred flex container, so a child taller than it overflows BOTH
//     ways and is cut top and bottom -- which is why the FIRST line was the
//     one the operator noticed missing.
//   - a TEXT change from another device already arrived and was applied in
//     place; what it lacked was any way to find what moved. But a BACKGROUND
//     change produced nothing at all -- four ticks, no toast, no notice,
//     nothing pending -- and so did a section renamed on another device. The
//     poll compared `order_items` and nothing else.
//   - and SBQ.loadOrder answers { order, items, backgrounds, sectionStates }:
//     the template is on res.ORDER. _orderSyncTick read res.template, which
//     is always undefined, so the typing hold had never held and the section
//     part order (gotcha 154) had never been adopted from a poll.
//
// What is RUN rather than matched: every pure decision (the fit, the template
// signature and its diff, the look upgrade), the background adoption against
// a stand-in order, the fit against a stand-in DOM, the rail row lookup
// including a reading, and the flash.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/projection-look-harness.js [file] [--expect-broken]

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
// 1. The preview's size is decided, not fixed
// ===========================================================================
console.log('\n1. The words are a fraction of the box (run)');

const baseSrc = fn('_lcdProgramBase');
const fitSrc = fn('_lcdProgramFitSize');
const minSrc = SRC.match(/var LCD_PROG_MIN_PX = (\d+);/);
check('_lcdProgramBase is in the source', !!baseSrc);
check('_lcdProgramFitSize is in the source', !!fitSrc);
check('there is a floor, so the words never vanish', !!minSrc);
// ...and it has to be a SIZE, not merely a number the rest of this file
// reads back. Every check below takes the floor from the source, so a
// floor of 0 would make them all agree with each other and still let the
// words shrink away to nothing.

const MIN = minSrc ? Number(minSrc[1]) : 6;
check('...and the floor is a size somebody could still read', MIN >= 4, MIN);
// The projected size, its old value and the wall's own shrink step, read from
// the page so the harness cannot drift from it.
const num = n => Number((SRC.match(new RegExp('var ' + n + ' = ([0-9.]+);')) || [])[1]);
const VW = num('LCD_PROJ_VW'), VW_WAS = num('LCD_PROJ_VW_WAS');
const STEP = num('LCD_PROJ_STEP_VW'), MINVW = num('LCD_PROJ_MIN_VW');
check('the projected size is one named constant', VW > 0, VW);
check('...and what it used to be is named too, for the one-time move', VW_WAS > VW,
  VW_WAS + ' -> ' + VW);
check('the wall\'s shrink step and floor are named', STEP > 0 && MINVW > 0, STEP + ' / ' + MINVW);
let programBase = null, programFit = null;
if (baseSrc && fitSrc && minSrc) {
  const made = new Function(
    'var LCD_PROG_MIN_PX = ' + MIN + ';var LCD_PROJ_VW = ' + VW + ';' + baseSrc + fitSrc +
    'return { base: _lcdProgramBase, fit: _lcdProgramFitSize };')();
  programBase = made.base; programFit = made.fit;
}

if (programBase) {
  // The wall draws at textSettings.fontSize vw of the window, so the preview
  // draws at the same percentage of ITS width. That is the whole of what
  // makes it a preview rather than a thumbnail.
  check('6.5% of a 294px box is 19.11px', Math.round(programBase(294, 6.5) * 100) / 100 === 19.11,
    programBase(294, 6.5));
  check('6.5% of a 206px phone box is 13.4px', Math.round(programBase(206, 6.5) * 10) / 10 === 13.4,
    programBase(206, 6.5));
  check('a bigger Text settings size gives bigger preview words',
    programBase(294, 9) > programBase(294, 6.5));
  check('no size given falls back to the projector default', programBase(200) === programBase(200, VW));
  // A percentage of nothing would be nothing; falling back to the projector's
  // own default is the one answer that still previews something.
  check('a nonsense percentage falls back rather than zeroing the words',
    programBase(200, 0) === programBase(200, VW) && programBase(200, -3) === programBase(200, VW),
    programBase(200, 0));
  check('a box of nothing still gives the floor', programBase(0, 6.5) === MIN);
}

if (programFit) {
  // measure(px) stands in for the browser: k px of text per px of size.
  const linear = k => (px => px * k);
  check('a slide that already fits is not shrunk', programFit(20, 200, linear(5)) === 20);
  check('a slide that does not fit is shrunk until it does',
    programFit(20, 100, linear(5)) <= 20 && linear(5)(programFit(20, 100, linear(5))) <= 100);
  check('...and not below the floor', programFit(20, 1, linear(50)) === MIN);
  check('an unmeasurable height leaves the size alone', programFit(20, 0, linear(50)) === 20);
  let calls = 0;
  programFit(400, 10, px => { calls++; return px * 50; });
  check('it converges rather than stepping for ever', calls < 85, calls);
  // The wall steps by LCD_PROJ_STEP_VW and stops at LCD_PROJ_MIN_VW, so the
  // preview does too -- in this box's pixels. A factor of its own landed a
  // step away from the wall, and the preview is what the size is judged from.
  const W = 1000, step = W * STEP / 100, floor = W * MINVW / 100;
  const base = programBase(W, VW);
  // 9 lines of 2.2x the size: fits only at or under 48px.
  const nine = px => px * 2.2 * 9;
  const got = programFit(base, 950, nine, step, floor);
  const want = (function () { let f = base; while (nine(f) > 950 && f > floor) f = Math.max(floor, f - step); return f; })();
  check('the preview shrinks by the wall\'s own step', got === want, got + ' / ' + want);
  check('...and lands on a whole number of steps from the size set',
    Math.abs((base - got) / step - Math.round((base - got) / step)) < 1e-9, (base - got) / step);
  check('...and stops at the wall\'s floor, not its own',
    programFit(base, 1, px => px * 9999, step, floor) === Math.max(MIN, floor),
    programFit(base, 1, px => px * 9999, step, floor));
}

// ===========================================================================
// 2. Which box the words have to fit in
// ===========================================================================
console.log('\n2. The room is the safe zone, not the screen (run)');

const roomSrc = fn('_lcdProgramRoom');
check('_lcdProgramRoom is in the source', !!roomSrc);

function runRoom(box, content) {
  const styles = new Map();
  styles.set(box, box.css); if (content) styles.set(content, content.css);
  return new Function('getComputedStyle', 'box', 'content',
    roomSrc + '\nreturn _lcdProgramRoom(box, content);')(
      el => styles.get(el) || {}, box, content);
}
if (roomSrc) {
  // The measured case: a 354x198 screen with 30px of padding and a 5%
  // barrier. _applyBarrierToEl makes .wo-preview-content `position:absolute`
  // with the barrier as percentage offsets, so ITS client box is the safe
  // zone -- 318x178, where screen-minus-padding says 294x138.
  const box = {
    clientWidth: 354, clientHeight: 198,
    css: { paddingLeft: '30px', paddingRight: '30px', paddingTop: '30px', paddingBottom: '30px' }
  };
  const abs = {
    clientWidth: 318, clientHeight: 178,
    css: { position: 'absolute', paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' }
  };
  const r = runRoom(box, abs);
  check('a barrier box is measured as itself', r.w === 318 && r.h === 178, JSON.stringify(r));
  check('...and the PERCENTAGE is still of the whole width', r.full === 354, r.full);
  // Enough to shrink a slide that already fitted: 138 against 178.
  check('...which is 40px more height than the screen minus its padding', r.h - 138 === 40);

  const stat = {
    clientWidth: 0, clientHeight: 0,
    css: { position: 'static', paddingLeft: '4px', paddingRight: '4px', paddingTop: '4px', paddingBottom: '4px' }
  };
  const r2 = runRoom(box, stat);
  check('with no barrier the screen is measured instead', r2.w === 286 && r2.h === 130, JSON.stringify(r2));
  check('a negative room is clamped, never handed on', runRoom(
    { clientWidth: 10, clientHeight: 10, css: { paddingLeft: '30px', paddingRight: '30px', paddingTop: '30px', paddingBottom: '30px' } },
    stat).h === 0);
}

// ===========================================================================
// 3. The fit writes a property, never an inline size
// ===========================================================================
console.log('\n3. The fit drives the custom property (run)');

const fitTextSrc = fn('_lcdFitProgramText');
check('_lcdFitProgramText is in the source', !!fitTextSrc);

function runFitText(opts) {
  const log = { set: [], removed: 0, inline: 0 };
  const inner = {
    style: { set fontSize(v) { log.inline++; }, get fontSize() { return ''; } },
    get scrollHeight() {
      return opts.heightFor(log.set.length ? parseFloat(log.set[log.set.length - 1]) : 20);
    }
  };
  const content = opts.content === null ? null : {
    clientWidth: opts.roomW, clientHeight: opts.roomH,
    css: { position: 'absolute', paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' },
    querySelector: () => (opts.noInner ? null : inner)
  };
  const box = {
    clientWidth: opts.boxW, clientHeight: opts.boxH,
    css: { paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' },
    querySelector: () => content,
    style: {
      setProperty: (k, v) => { if (k === '--lcd-prog-fs') log.set.push(v); },
      removeProperty: k => { if (k === '--lcd-prog-fs') log.removed++; }
    }
  };
  const styles = new Map([[box, box.css]]); if (content) styles.set(content, content.css);
  // _lcdTellTooLong is stubbed: its own element is not in this stand-in, so
  // the real one returns at its first line. The note has its own checks.
  const out = new Function('document', 'getComputedStyle', 'textSettings',
    'var LCD_PROG_MIN_PX = ' + MIN + ';var LCD_PROJ_VW = ' + VW +
    ';var LCD_PROJ_STEP_VW = ' + STEP + ';var LCD_PROJ_MIN_VW = ' + MINVW + ';' +
    'function _lcdTellTooLong() {}' + (baseSrc || '') + (fitSrc || '') + roomSrc + fitTextSrc +
    '\nreturn _lcdFitProgramText();')(
      { getElementById: id => (id === 'lcdProgramOutput' ? (opts.noBox ? null : box) : null) },
      el => styles.get(el) || {},
      opts.settings || { fontSize: VW });
  return { out, log };
}
if (fitTextSrc && roomSrc && baseSrc && fitSrc) {
  let r = runFitText({ boxW: 354, boxH: 198, roomW: 318, roomH: 178, heightFor: px => px * 6 });
  check('a slide that fits keeps the box\'s own fraction',
    Math.round(parseFloat(r.log.set[r.log.set.length - 1])) === Math.round(354 * VW / 100),
    r.log.set.slice(-1));
  check('...written as the property', r.log.set.length > 0 && /px$/.test(r.log.set[0]));
  // THE WHOLE REASON the loop writes the property: the phone's rule carries
  // !important, and a plain inline font-size loses to it -- a loop that set
  // one would measure the same height at every size and run to the floor.
  check('...and never as an inline font-size', r.log.inline === 0, r.log.inline);

  r = runFitText({ boxW: 354, boxH: 198, roomW: 318, roomH: 178, heightFor: px => px * 16 });
  const last = parseFloat(r.log.set[r.log.set.length - 1]);
  check('a slide too tall is shrunk until it fits', last * 16 <= 178 && last > MIN, last);
  check('...by measuring at each size it tries', r.log.set.length > 2, r.log.set.length);

  r = runFitText({ boxW: 354, boxH: 198, roomW: 318, roomH: 178, noInner: true, heightFor: () => 0 });
  check('a box showing no words gives the size back', r.log.removed === 1 && r.out === null);
  check('...and writes nothing', r.log.set.length === 0);

  r = runFitText({ noBox: true, heightFor: () => 0 });
  check('no console at all is not an error', r.out === null);

  // The operator named three cases and they are one case: the box got smaller.
  // The three boxes are the ones measured in the browser: the tray open, the
  // tray collapsed, and a 375px phone.
  const deskOpen = runFitText({ boxW: 354, boxH: 198, roomW: 318, roomH: 178, heightFor: px => px * 8 });
  const deskClosed = runFitText({ boxW: 408, boxH: 229, roomW: 367, roomH: 206, heightFor: px => px * 8 });
  const phone = runFitText({ boxW: 229, boxH: 128, roomW: 206, roomH: 115, heightFor: px => px * 8 });
  const n = x => parseFloat(x.log.set[x.log.set.length - 1]);
  check('the tray open gives smaller words than the tray shut', n(deskOpen) < n(deskClosed),
    n(deskOpen) + ' vs ' + n(deskClosed));
  check('a phone gives smaller words than a desk', n(phone) < n(deskOpen));
  check('and in all three the slide fits',
    n(deskOpen) * 8 <= 178 && n(deskClosed) * 8 <= 206 && n(phone) * 8 <= 115);
  // The same slide on every one of the three is the SAME fraction of the box
  // once it fits, because the fit steps in the box's own vw. A slide that
  // fits outright is the plain fraction.
  const fits = x => parseFloat(x.log.set[x.log.set.length - 1]);
  const a = runFitText({ boxW: 354, boxH: 198, roomW: 318, roomH: 178, heightFor: px => px * 4 });
  const b = runFitText({ boxW: 708, boxH: 396, roomW: 636, roomH: 356, heightFor: px => px * 4 });
  check('a box twice the size gives words twice the size', Math.abs(fits(b) - fits(a) * 2) < 0.01,
    fits(a) + ' / ' + fits(b));
}

check('the fit runs when the box is last resized, after the tray has its share',
  has(/\/\/ The box has its final size only now[^]{0,120}\r?\n    _lcdFitProgramText\(\);/));
check('...and after every payload the preview is given',
  has(/\r?\n    _lcdFitProgramText\(\);\r?\n  \}\r?\n\r?\n  \/\/ Position the safe-zone/));
check('the stylesheet reads the property, with today\'s value as the fallback',
  has(/\.wo-preview-inner \{[^}]*font-size: var\(--lcd-prog-fs, 1\.3rem\);/));
check('...and the phone rule reads it too, keeping its !important',
  has(/font-size: var\(--lcd-prog-fs, min\(5\.31vw, 1\.664vh\)\) !important;/));

// ===========================================================================
// 4. Bold, and a shadow, on all three surfaces
// ===========================================================================
console.log('\n4. The look (run)');

const shadowConst = SRC.match(/var LCD_PROJ_SHADOW = '([^']+)';/);
const shadowVar = SRC.match(/--lhc-proj-shadow: ([^;]+);/);
check('the shadow is defined once as a custom property', !!shadowVar);
check('...and the projector carries the same value as a literal', !!shadowConst);
check('...and the two agree', !!shadowConst && !!shadowVar && shadowConst[1] === shadowVar[1].trim(),
  shadowConst && shadowVar ? shadowConst[1] + ' vs ' + shadowVar[1].trim() : 'missing');
// In EM, so one value serves a 125px wall and a 14px preview. A px shadow
// written for the projector is a smear at preview size.
check('...and it is written in em, so it scales with the words',
  !!shadowVar && /em/.test(shadowVar[1]) && !/\dpx/.test(shadowVar[1]), shadowVar && shadowVar[1]);
check('the projector stylesheet uses the constants, not copies',
  has(/\.projection-text \{ font-size: ' \+ LCD_PROJ_VW \+ 'vw;[^\r\n]*?text-shadow: ' \+ LCD_PROJ_SHADOW \+ ';/));
// The projector cannot read a global of ours, so its fit loop is built from
// the same two numbers rather than carrying its own copy of them.
check('...and so does the projector\'s own fit loop',
  has(/fs > ' \+ LCD_PROJ_MIN_VW \+ '\)/) &&
  has(/fs - ' \+ LCD_PROJ_STEP_VW \+ '\)/) &&
  has(/var fs = s\.fontSize \|\| ' \+ LCD_PROJ_VW \+ ';/));
check('the preview wears it', has(/\.wo-preview-inner \{[^}]*text-shadow: var\(--lhc-proj-shadow\);/));
check('the presenter overlay wears it', has(/\.wofs-inner \{[^}]*text-shadow: var\(--lhc-proj-shadow\);/));
check('...and so does its container', has(/\.wo-fullscreen-content \{[^}]*text-shadow: var\(--lhc-proj-shadow\);/));

check('bold is the default', has(/\r?\n    bold: true,\r?\n    italic: false,/));
check('...and Reset gives the current look rather than the one before it',
  has(/\r?\n      bold: true,\r?\n      italic: false,\r?\n      titleColor: '',\r?\n      lookV: LOOK_V/) &&
  has(/\$\('woBoldBtn'\)\.classList\.add\('active'\);/));

const upSrc = fn('_textLookUpgrade');
check('_textLookUpgrade is in the source', !!upSrc);
if (upSrc) {
  const LOOKV = Number((SRC.match(/var LOOK_V = (\d+);/) || [])[1]);
  const up = new Function('var LOOK_V = ' + LOOKV + ';var LCD_PROJ_VW = ' + VW +
    ';var LCD_PROJ_VW_WAS = ' + VW_WAS + ';' + upSrc + 'return _textLookUpgrade;')();
  check('there is a look version', LOOKV >= 2, LOOKV);
  // A device that had ever pressed Apply carries the whole object, bold:false
  // and all -- the old default, saved by anyone who merely moved the size
  // slider. Changing the default alone would leave exactly the people who use
  // the dialog on the old look.
  check('settings saved before this are given the new look once',
    JSON.stringify(up({ fontSize: 8, bold: false })) === JSON.stringify({ bold: true, lookV: LOOKV }));
  // ...and the SIZE moves only for a device still carrying exactly the old
  // default. A size somebody chose for their own projector is not that.
  check('a device still on the old default size is moved to the new one',
    up({ fontSize: VW_WAS, bold: true }).fontSize === VW, JSON.stringify(up({ fontSize: VW_WAS })));
  check('...and a size somebody chose is left alone',
    up({ fontSize: 8 }).fontSize === undefined && up({ fontSize: 4 }).fontSize === undefined);
  check('...and a device with no size stored is not given one',
    up({ bold: false }).fontSize === undefined);
  check('...and only once: after the stamp the choice is theirs',
    up({ bold: false, lookV: LOOKV }) === null);
  check('a device with nothing stored is not upgraded, it just has the default',
    up(null) === null && up(undefined) === null);
  check('a newer stamp is left alone', up({ lookV: LOOKV + 1, bold: false }) === null);
}
check('the upgrade runs on the way in, and is kept', has(
  /var up = _textLookUpgrade\(was\);\r?\n        if \(up\) \{\r?\n          Object\.keys\(up\)\.forEach[^]*?saveTextSettings\(\);/));

// The preview and the overlay never read the settings at all: the preview had
// no weight and no colour, and the overlay -- which IS the output where the
// projection window cannot be opened (gotcha 75) -- had neither either.
check('the preview wears the wall\'s family, colour, weight and style',
  has(/window\.lhcApplyBold\(innerEl, textSettings\.bold\);/) &&
  has(/innerEl\.style\.fontFamily = textSettings\.fontFamily;/) &&
  has(/innerEl\.style\.color = textSettings\.color;/));
// On the WORDS, not the box round them: .wo-preview-inner sets `color: white`
// of its own, and a class rule on the element beats a colour inherited from
// its parent. That rule stays, because the Liturgy page's own LCD preview
// wears this class in a black box and sets no colour at all.
check('...written on the words, where it is not beaten by the shared rule',
  has(/\.wo-preview-inner \{[^}]*color: white;/));
check('the presenter overlay wears them too',
  has(/window\.lhcApplyBold\(textEl, textSettings\.bold\);/) &&
  has(/textEl\.style\.fontFamily = textSettings\.fontFamily;/));
check('...and the preview still takes its SIZE from the fit, not from the wall',
  !has(/innerEl\.style\.fontSize = textSettings\.fontSize/) &&
  !has(/contentEl\.style\.fontSize = textSettings\.fontSize/));

// ===========================================================================
// 5. What the poll compares
// ===========================================================================
console.log('\n5. The half of an order that is not an item (run)');

const sigSrc = fn('_orderSyncTplSig');
const diffSrc = fn('_orderSyncTplDiff');
const hashSrc = fn('_orderSyncHash');
check('_orderSyncTplSig is in the source', !!sigSrc);
check('_orderSyncTplDiff is in the source', !!diffSrc);

let tplSig = null, tplDiff = null;
if (sigSrc && diffSrc && hashSrc) {
  const made = new Function(hashSrc + sigSrc + diffSrc +
    'return { sig: _orderSyncTplSig, diff: _orderSyncTplDiff };')();
  tplSig = made.sig; tplDiff = made.diff;
}
if (tplSig) {
  const A = {
    sectionBackgrounds: { s1: { 0: { url: 'a' } }, s2: { 0: { url: 'b' } } },
    sectionLayout: [{ id: 's1', title: 'Invocation' }, { id: 's2', title: 'Kyrie' }]
  };
  const a = tplSig(A);
  check('one entry per section\'s backgrounds, so a change can be named',
    Object.keys(a).sort().join() === 'bg:s1,bg:s2,sections', Object.keys(a).sort().join());

  const bgChanged = JSON.parse(JSON.stringify(A));
  bgChanged.sectionBackgrounds.s2 = { 0: { url: 'OTHER DEVICE' } };
  let d = tplDiff(a, tplSig(bgChanged));
  check('a background set on another device is seen', d.bgs.join() === 's2', JSON.stringify(d));
  check('...and is not mistaken for the shape of the order changing', d.shape === false);

  const renamed = JSON.parse(JSON.stringify(A));
  renamed.sectionLayout[0].title = 'RENAMED ELSEWHERE';
  d = tplDiff(a, tplSig(renamed));
  check('a section renamed on another device is seen', d.shape === true && !d.bgs.length);

  const added = JSON.parse(JSON.stringify(A));
  added.sectionLayout.push({ id: 's3', title: 'New' });
  check('a section added is seen', tplDiff(a, tplSig(added)).shape === true);
  const removed = JSON.parse(JSON.stringify(A));
  removed.sectionLayout.pop();
  check('a section removed is seen', tplDiff(a, tplSig(removed)).shape === true);
  const movedSec = {
    sectionBackgrounds: A.sectionBackgrounds,
    sectionLayout: [A.sectionLayout[1], A.sectionLayout[0]]
  };
  check('sections re-ordered are seen', tplDiff(a, tplSig(movedSec)).shape === true);

  const bgGone = JSON.parse(JSON.stringify(A));
  delete bgGone.sectionBackgrounds.s1;
  check('a background REMOVED is seen as well as one set',
    tplDiff(a, tplSig(bgGone)).bgs.join() === 's1');

  check('nothing changed is nothing to say',
    tplDiff(a, tplSig(JSON.parse(JSON.stringify(A)))).bgs.length === 0 &&
    tplDiff(a, tplSig(JSON.parse(JSON.stringify(A)))).shape === false);

  // `parts` is adopted quietly a few lines earlier (gotcha 154); hashing it
  // here would raise a notice for a change that has already been applied.
  const partsOnly = JSON.parse(JSON.stringify(A));
  partsOnly.sectionLayout[0].parts = ['s:one', 'l:two'];
  d = tplDiff(a, tplSig(partsOnly));
  check('a section\'s part ORDER is not in this signature', d.shape === false && !d.bgs.length);

  check('a template that is missing entirely does not throw',
    !!tplSig(null) && tplDiff(null, a).bgs.length === 0);
}

// ===========================================================================
// 6. Another device's backgrounds, taken in place
// ===========================================================================
console.log('\n6. Taking a background (run)');

const adoptSrc = fn('_orderSyncAdoptBgs');
check('_orderSyncAdoptBgs is in the source', !!adoptSrc);

function runAdopt(opts) {
  const log = { painted: 0, projected: 0, cleared: 0, saved: null };
  const live = opts.live;
  const base = {}; base[opts.oid] = { sectionBackgrounds: opts.base || {} };
  const out = new Function(
    'sectionBackgrounds', 'SBQ', 'localStorage', '_slideBgKey', 'currentOrderData',
    'updateSlideBgIndicators', 'document', 'selectSlideBox', '__log', 'oid', 'tpl', 'want',
    'var _lcdProjected = "something";' + adoptSrc +
    '\nvar r = _orderSyncAdoptBgs(oid, tpl, want);' +
    '\n__log.cleared = (_lcdProjected === null) ? 1 : 0; return r;')(
      live,
      { _tplBase: base },
      { setItem: (k, v) => { log.saved = v; } },
      () => 'k',
      opts.currentOrderData === undefined ? { template: {} } : opts.currentOrderData,
      () => { log.painted++; },
      { querySelector: () => (opts.selected === false ? null : { tag: 'box' }) },
      () => { log.projected++; },
      log, opts.oid, opts.tpl, opts.want);
  return { took: out, live, log };
}
if (adoptSrc) {
  // The same rule _orderSyncAdoptParts uses (gotcha 94).
  let r = runAdopt({
    oid: 'o1', live: { s1: { 0: 'mine' } },
    base: { s1: { 0: 'mine' } },
    tpl: { sectionBackgrounds: { s1: { 0: 'theirs' } } }, want: ['s1']
  });
  check('a section this device has not touched takes the stored value',
    r.took.join() === 's1' && JSON.stringify(r.live.s1) === JSON.stringify({ 0: 'theirs' }));
  check('...and the wall is sent the slide again', r.log.projected === 1 && r.log.cleared === 1);
  check('...and the slide indicators are repainted', r.log.painted === 1);
  check('...and the device keeps its own copy', !!r.log.saved);

  r = runAdopt({
    oid: 'o1', live: { s1: { 0: 'CHANGED HERE' } },
    base: { s1: { 0: 'mine' } },
    tpl: { sectionBackgrounds: { s1: { 0: 'theirs' } } }, want: ['s1']
  });
  check('a section changed here and not yet saved is NOT overwritten by the poll',
    r.took.length === 0 && JSON.stringify(r.live.s1) === JSON.stringify({ 0: 'CHANGED HERE' }));
  check('...and nothing is repainted or re-sent for it', r.log.painted === 0 && r.log.projected === 0);

  r = runAdopt({
    oid: 'o1', live: { s1: { 0: 'mine' } }, base: { s1: { 0: 'mine' } },
    tpl: { sectionBackgrounds: {} }, want: ['s1']
  });
  check('a background REMOVED on another device is removed here',
    r.took.join() === 's1' && r.live.s1 === undefined);

  r = runAdopt({
    oid: 'o1', live: {}, base: {},
    tpl: { sectionBackgrounds: { s9: { 0: 'new' } } }, want: ['s9']
  });
  check('a background NEW on another device arrives', JSON.stringify(r.live.s9) === JSON.stringify({ 0: 'new' }));

  r = runAdopt({ oid: 'o1', live: { s1: 1 }, base: {}, tpl: null, want: ['s1'] });
  check('a reading with no template changes nothing', r.took.length === 0);
}

// ===========================================================================
// 7. The template was being read off the wrong object
// ===========================================================================
console.log('\n7. res.order.template');

// SBQ.loadOrder answers { order, items, backgrounds, sectionStates }. Measured
// against the live 29 Nov order: res.template undefined, res.order.template
// carrying twelve keys.
check('the tick reads the template off res.order', has(
  /var tpl = \(res\.order && res\.order\.template\) \|\| null;/));
check('...and the typing hold is given it', has(/_lbdTypingHeld\(tpl && tpl\.lbdTyping, _edClientId/));
check('...and so is the part-order adoption', has(/_orderSyncAdoptParts\(oid, tpl\)/));
check('nothing still reads res.template', !has(/_lbdTypingHeld\(res\.template/) &&
  !has(/_orderSyncAdoptParts\(oid, res\.template/));

check('the second baseline travels with the first', has(
  /function _orderSyncNote\(orderId, items, tpl\) \{[^]*?if \(tpl\) _orderSyncSeenTpl\[orderId\] = _orderSyncTplSig\(tpl\);/));
check('...and a load hands the template over', has(/_orderSyncNote\(order\.id, order\.allItems, order\.template\);/));
check('...and so does a save', has(/_orderSyncNote\(result\.id, orderPayload\.items \|\| \[\],\r?\n *result\.template \|\| orderPayload\.template\);/));
check('...and a reload drops both', has(/delete _orderSyncSeen\[oid\];[^]{0,60}\r?\n    delete _orderSyncSeenTpl\[oid\];/));
// A caller with no template must not be able to record "this order has no
// backgrounds and no sections", which the next tick would read as another
// device having removed them.
check('a caller with no template records nothing rather than an empty one',
  has(/\/\/ Only when a template really came with it\./));
// ...and the same hazard from the other side: a reading with every item gone
// is a failed read (gotcha 169), so its template is no more trustworthy than
// its items. Seeded from one, the next tick would report every background and
// every section as something another device had just removed.
check('the template baseline is seeded AFTER the failed-read guard',
  has(/if \(_orderSyncAllGone\([^]{0,900}?if \(!_orderSyncSeenTpl\[oid\]\) _orderSyncSeenTpl\[oid\] = liveTpl;/) &&
  !has(/if \(!seen\) \{ _orderSyncSeen\[oid\] = live; _orderSyncSeenTpl/));

check('both differences are one decision', has(
  /if \(!added\.length && !removed\.length && !edited\.length && !moved\.length &&\r?\n *!tplD\.bgs\.length && !tplD\.shape\)/));
check('...and one signature, so it is confirmed across two ticks like the rest',
  has(/'\|' \+ tplD\.bgs\.join\(','\) \+ '\|' \+ \(tplD\.shape \? 'S' : ''\);/));
// _orderSyncApplyDelta re-pins each slide's background by its place (gotcha
// 94), so taking them afterwards would put the old ones back.
check('backgrounds are taken BEFORE any redraw',
  SRC.indexOf('var tookBg = [];') > 0 &&
  SRC.indexOf('var tookBg = [];') < SRC.indexOf("// The live slide's own words, and nothing else."));
// ...and the branch can actually run. The position alone was no guard: with
// the condition replaced by a constant the order stayed right and nothing
// was ever taken.
check('...and only when there is one to take and the screen is free',
  has(/if \(wantBg\.length && !_orderSyncScreenBusy\(\)\) \{\r?\n *try \{ tookBg = _orderSyncAdoptBgs\(oid, tpl, wantBg\); \}/));
check('the notice says when the sections changed', has(/parts\.push\('the sections changed'\);/));
check('...and when a background did', has(/parts\.push\(_orderSyncBgDesc\(tplD\.bgs\) \+ ' changed'\);/));
check('...and it is given the difference to say it from', has(
  /_orderSyncTargetFor\(res\.items, added, eSplit\.rest, moved, seen\),\r?\n *restD\);/));

const descSrc = fn('_orderSyncBgDesc');
if (descSrc) {
  const d = new Function(descSrc + 'return _orderSyncBgDesc;')();
  check('one background is "a background"', d(['s1']) === 'a background');
  check('two are counted', d(['s1', 's2']) === '2 backgrounds');
  check('none says nothing', d([]) === '' && d(null) === '');
}

// ===========================================================================
// 8. Showing the operator what changed
// ===========================================================================
console.log('\n8. Focus and a three-second light (run)');

const msM = SRC.match(/var ORDER_SYNC_FLASH_MS = (\d+);/);
check('three seconds, as asked for', !!msM && Number(msM[1]) === 3000, msM && msM[1]);

const flashSrc = fn('_lcdFlashEl');
check('_lcdFlashEl is in the source', !!flashSrc);
if (flashSrc) {
  const made = (ms) => {
    const log = { added: 0, removed: 0, prop: null, timers: [] };
    const el = {
      offsetWidth: 1,
      classList: {
        add: c => { if (c === 'lcd-rail-just-moved') log.added++; },
        remove: c => { if (c === 'lcd-rail-just-moved') log.removed++; }
      },
      style: { setProperty: (k, v) => { if (k === '--lcd-rail-flash') log.prop = v; } }
    };
    new Function('setTimeout', 'el', 'ms', flashSrc + '\n_lcdFlashEl(el, ms);')(
      (f, t) => { log.timers.push(t); }, el, ms);
    return log;
  };
  let l = made(3000);
  check('the element carries its own duration', l.prop === '3000ms', l.prop);
  check('...and the class is restarted, not just added', l.added === 1 && l.removed === 1);
  check('...and taken off after it', l.timers.join() === '3060', l.timers.join());
  check('a drag landing still gets its own 1.8s', made().prop === '1800ms');
  check('nonsense is not written as a duration', made(-5).prop === '1800ms');
}
check('the animation takes its length from the element',
  has(/\.lcd-rail-just-moved \{ animation: lcdRailJustMoved var\(--lcd-rail-flash, 1\.8s\) ease-out 1; \}/));
check('the rail\'s focus takes a duration', has(/function _lcdRailFocusOn\(find, ms\) \{/));
check('...and the re-finds ask for the time still to run, so it ends when it should',
  has(/_lcdFlashEl\(now, Math\.max\(200, hold - ms2\)\);/));
// A reload rebuilds the rail several times; a mark put on one node is gone
// within half a second -- measured, the three-second light showed for ~600ms.
check('the reveal lights through that focus, not a mark on one node',
  has(/_lcdRevealRow\(row\);[^]{0,600}?if \(typeof _lcdRailFocusOn === 'function'\) \{\r?\n *_lcdRailFocusOn\(_orderSyncRowFinder\(target\), ORDER_SYNC_FLASH_MS\);/));
check('...and so does the re-assert, which runs after another rebuild',
  has(/_lcdRevealRow\(r2\);[^]{0,300}?_lcdRailFocusOn\(_orderSyncRowFinder\(target\), ORDER_SYNC_FLASH_MS\);/));
check('an in-place patch shows where it was', has(/_orderSyncFlash\(_tgt\);/));
// The slide in front of the operator is the congregation's; a poll does not
// move it. The reveal after an explicit Reload does, which is what was asked.
check('...without moving the selection',
  has(/projecting slide is the congregation's and is not moved by a poll/));
check('a background change shows its SECTION, since that is what it belongs to',
  has(/_orderSyncFlashSections\(tookBg\);/));

// ===========================================================================
// 9. The reveal reaches a reading
// ===========================================================================
console.log('\n9. A reading can be shown (run)');

const rowForSrc = fn('_orderSyncRailRowFor');
check('_orderSyncRailRowFor is in the source', !!rowForSrc);
function runRowFor(key, idx, title, rows) {
  const map = {};
  const els = rows.map((r, i) => {
    const id = 'row' + i;
    map[id] = { nodeType: 1, getAttribute: a => (r[a] === undefined ? null : r[a]) };
    return { id };
  });
  return new Function('_lcdRailRowMap', 'document', 'key', 'idx', 'title',
    rowForSrc + '\nreturn _orderSyncRailRowFor(key, idx, title);')(
      map, { querySelectorAll: () => els }, key, idx, title);
}
if (rowForSrc) {
  const rows = [
    { 'data-liturgy-id': 'lit1', 'data-slide-idx': '0' },
    { 'data-liturgy-id': 'lit1', 'data-slide-idx': '1' },
    // A reading's slides carry NEITHER key and no slide index at all: they
    // are drawn by the scripture renderer, which stamps the passage instead.
    { 'data-source': 'scripture', 'data-scripture-title': 'Isaiah 40:3-5' },
    { 'data-source': 'scripture', 'data-scripture-title': 'Isaiah 40:3-5' },
    { 'data-source': 'scripture', 'data-scripture-title': 'Isaiah 40:3-5' },
    { 'data-song-id': 'song1', 'data-slide-idx': '0' }
  ];
  check('a liturgy slide is found by its key and index', runRowFor('lit1', 1, '', rows) === 'row1');
  check('a song is found', runRowFor('song1', 0, '', rows) === 'row5');
  check('a reading is found by its passage', runRowFor('scr-item', 1, 'Isaiah 40:3-5', rows) === 'row3');
  check('...counted in the order the rail draws them', runRowFor('scr-item', 2, 'Isaiah 40:3-5', rows) === 'row4');
  check('...its first row when no slide is named', runRowFor('scr-item', null, 'Isaiah 40:3-5', rows) === 'row2');
  check('...and its last when the index is past the end', runRowFor('scr-item', 9, 'Isaiah 40:3-5', rows) === 'row4');
  check('another passage is not taken for it', runRowFor('scr-item', 0, 'Mark 1:1-3', rows) === null);
  check('with no title a reading is not guessed at', runRowFor('scr-item', 0, '', rows) === null);
  // An empty key would otherwise match every keyless box in the rail.
  check('an empty key matches nothing', runRowFor('', 0, '', rows) === null);
  check('a key that is simply not there is null', runRowFor('nope', 0, '', rows) === null);
}
check('every caller hands the passage on',
  (SRC.match(/_orderSyncRailRowFor\([^)]*target\.title\)/g) || []).length >= 5,
  (SRC.match(/_orderSyncRailRowFor\([^)]*target\.title\)/g) || []).length);
check('the slide-box reveal finds a reading too', has(/_orderSyncScrBox\(target\);/));

// ===========================================================================
// 10. Bolder than bold
// ===========================================================================
console.log('\n10. Bolder than bold (run)');

// Georgia ships 400 and 700 and no 800, so when the operator asked for
// BOLDER on 2026-12-16 font-weight had nothing left to give. The letters are
// thickened with a stroke in their own colour instead.
const strokeGlobal = SRC.match(/window\.LHC_PROJ_STROKE = '([^']+)';/);
const strokeConst  = SRC.match(/var LCD_PROJ_STROKE = '([^']+)';/);
check('the stroke width is a global', !!strokeGlobal);
check('...and the projector carries the same value as a literal', !!strokeConst);
check('...and the two agree', !!strokeGlobal && !!strokeConst && strokeGlobal[1] === strokeConst[1],
  strokeGlobal && strokeConst ? strokeGlobal[1] + ' vs ' + strokeConst[1] : 'missing');
// In em for the same reason the shadow is: one value for a 125px wall and a
// 10px preview.
check('...and it is written in em', !!strokeGlobal && /em$/.test(strokeGlobal[1]), strokeGlobal && strokeGlobal[1]);

const strokeFn = SRC.match(/window\.lhcProjStroke = function[^]*?\n};/);
const applyFn  = SRC.match(/window\.lhcApplyBold = function[^]*?\n};/);
check('lhcProjStroke is in the source', !!strokeFn);
check('lhcApplyBold is in the source', !!applyFn);
if (strokeFn && applyFn) {
  const win = { LHC_PROJ_STROKE: strokeGlobal ? strokeGlobal[1] : '0.018em' };
  new Function('window', strokeFn[0] + applyFn[0])(win);
  check('bold gets a stroke in the text\'s own colour',
    win.lhcProjStroke(true) === win.LHC_PROJ_STROKE + ' currentColor', win.lhcProjStroke(true));
  // It rides on bold, so Text settings > Bold off still means thin letters.
  check('...and not bold gets none', win.lhcProjStroke(false) === '0');

  function el() {
    const props = {};
    return { props, style: { setProperty: (k, v) => { props[k] = v; } } };
  }
  const a = el(); win.lhcApplyBold(a, true);
  check('lhcApplyBold sets the weight and the stroke together',
    a.style.fontWeight === 'bold' && a.props['-webkit-text-stroke'] === win.LHC_PROJ_STROKE + ' currentColor',
    JSON.stringify([a.style.fontWeight, a.props['-webkit-text-stroke']]));
  const b = el(); win.lhcApplyBold(b, false);
  check('...and takes both off again',
    b.style.fontWeight === 'normal' && b.props['-webkit-text-stroke'] === '0');
  let threw = false;
  try { win.lhcApplyBold(null, true); win.lhcApplyBold({}, true); } catch (e) { threw = true; }
  check('...and an element that is not there is not an error', !threw);
}

// One function, because six call sites each saying "bold or normal" is how
// the shadow came to differ between the wall, the overlay and the preview.
check('every surface that bolds the projected words goes through it',
  (SRC.match(/window\.lhcApplyBold\(/g) || []).length === 4,
  (SRC.match(/window\.lhcApplyBold\(/g) || []).length);
check('...and none of them still writes the weight on its own',
  !has(/(innerEl|textEl|screen|preview)\.style\.fontWeight = \w+(\.\w+)*\.?bold \? 'bold' : 'normal'/));

// The projector document cannot read a window global, so the value is baked
// in -- but from the constant, never typed a second time.
check('the projector bakes the stroke from the constant',
  (SRC.match(/LCD_PROJ_STROKE \+ ' currentColor"/g) || []).length === 2,
  (SRC.match(/LCD_PROJ_STROKE \+ ' currentColor"/g) || []).length);
check('...for the slide it draws and for a settings change',
  has(/style \+= "-webkit-text-stroke:" \+ \(s\.bold \?/) &&
  has(/textEl\.style\.setProperty\("-webkit-text-stroke", s\.bold \?/));

// paint-order puts the stroke under the fill, so it widens the glyph without
// closing up its counters. A browser without it draws the stroke centred,
// which is the same look a shade thinner -- measured side by side at
// 1920x1080 and indistinguishable, so no fallback is needed.
check('paint-order on .projection-text',
  has(/\.projection-text \{[^}]*paint-order: stroke fill;/));
['.wo-preview-inner', '.wofs-inner', '.wo-fullscreen-content'].forEach(function(sel) {
  const re = new RegExp(sel.replace('.', '\\.') + ' \\{[^}]*paint-order: stroke fill;');
  check('paint-order on ' + sel, re.test(SRC));
});

// Three layers: a drop that lifts the words off the picture, a tight opaque
// seal on the glyph's edge, and a wider soft one that carries it over a
// sunlit lake. One layer could not do all three.
check('the shadow carries the words over a bright photograph',
  !!shadowVar && shadowVar[1].split('),').length >= 3, shadowVar && shadowVar[1]);

// ===========================================================================
console.log('\n' + '='.repeat(64));
console.log('  ' + passed + ' passed, ' + failed + ' failed');
console.log('='.repeat(64) + '\n');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures are the point)'); process.exit(0); }
  console.log('(--expect-broken: nothing failed, so this proves nothing)');
  process.exit(1);
}
process.exit(failed ? 1 : 0);
