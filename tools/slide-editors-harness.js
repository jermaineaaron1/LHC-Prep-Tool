'use strict';
// Harness for the two slide editors after 2026-12-15.
//
// WHY THIS EXISTS
// From the operator, on marked-up screenshots of the All Slides editor and
// the individual Slide Editor:
//   1. "I want to be able to make new slide spaces by hitting enter twice not
//      just on empty lines but also when the user places the cursor at the end
//      of the sentence. And if the user does it mid sentence, the entire lines
//      after that will be push down into the next slide"
//   2. "Please allow for custom size font and also to restore to default in
//      the all slides editor and also the individual slide editor."
//   3. "Can you make the design of the All Slide editor to conform to the
//      window style of the individual slide?"
//
// Measured on the 24 Dec order BEFORE the change: double-Enter at the end of
// a line already broke the slide (the first Enter leaves an empty block and
// the empty-line rule breaks it), but MID-SENTENCE it did not -- the second
// Enter landed on a block with words in it and the browser just made another
// paragraph. That is the gap, and section 1 is about it.
//
// What is RUN rather than matched:
//   - _aslEnterPlan, the rule for what a press of Enter means.
//   - window.lhcFontSizeCmd and window.lhcFontSizeLift, over a small DOM with
//     a stand-in execCommand that wraps the selection the way Chrome does.
//     The LIFT is the piece that is silent when it is wrong: without it,
//     "Default" on part of a sized run unwraps the marker and leaves the
//     words inheriting the size from the span they still sit inside, which
//     looks exactly like a button that does nothing.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/slide-editors-harness.js                 # ../Index.html
//   node tools/slide-editors-harness.js path/to/file.html
//   node tools/slide-editors-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = (name, indent) => {
  const pad = indent || '  ';
  const m = SRC.match(new RegExp('\\n' + pad + 'function ' + name + '\\([^)]*\\) \\{[^]*?\\n' + pad + '\\}'));
  return m ? m[0] : '';
};
const glob = name => {
  const m = SRC.match(new RegExp('\\nwindow\\.' + name + ' = function[^]*?\\n\\};'));
  return m ? m[0] : '';
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

// ===========================================================================
// 1. What a press of Enter means
// ===========================================================================
console.log('\n1. The Enter rule (run)');

const planSrc = fn('_aslEnterPlan');
check('_aslEnterPlan is in the source', !!planSrc);
const msSrc = SRC.match(/\n  var ASL_DBL_MS = (\d+);/);
check('ASL_DBL_MS is a module-level number', !!msSrc, msSrc && msSrc[1]);
// The window is PINNED, not just read: the rule below is run with whatever
// the source says, so without this a window of a minute -- which would make
// two Enters either side of a phone call 'twice' -- passed every check.
check('...and it is a window a person would call "twice", not a stretch of minutes',
  !!msSrc && Number(msSrc[1]) >= 400 && Number(msSrc[1]) <= 4000, msSrc && msSrc[1]);

let plan = null, DBL = 1500;
if (planSrc && msSrc) {
  DBL = Number(msSrc[1]);
  plan = new Function('ASL_DBL_MS', planSrc + '\nreturn _aslEnterPlan;')(DBL);
}

if (plan) {
  // An empty line has always broken the slide on ONE press. That is also what
  // makes "Enter at the end of a sentence, then Enter again" work: the first
  // Enter leaves an empty block behind for the second to land on.
  check('an empty line breaks the slide on one press', plan('', -1) === 'break');
  check('...a line of spaces counts as empty', plan('   ', -1) === 'break');
  check('...a zero-width space counts as empty', plan('\u200B', -1) === 'break');
  check('...a non-breaking space counts as empty', plan('\u00a0\u00a0', -1) === 'break');
  check('...and a browser newline in an empty block counts as empty', plan('\n', -1) === 'break');

  // One Enter on a line with words is still just a new line.
  check('one Enter on a line of words is an ordinary new line', plan('Date : 24 December', -1) === 'line');

  // The second Enter in a row splits wherever the cursor is -- the request.
  check('a second Enter within the window splits the slide', plan('Date : 24 December', 200) === 'split');
  check('...right at the edge of the window still splits', plan('words', DBL - 1) === 'split');
  check('...past the window it is an ordinary new line again', plan('words', DBL + 1) === 'line');
  check('a lone Enter after some other key is an ordinary new line', plan('words', -1) === 'line');

  // An empty line wins over the run: it is the older, single-press rule, and
  // without that order a second Enter on an empty line would try to SPLIT an
  // empty block instead of making the break.
  check('an empty line breaks even as the second Enter in a row', plan('', 50) === 'break');

  check('nothing at all is treated as empty, not as a crash', plan(null, -1) === 'break');
}

// The listener has to ask it, and only for a plain Enter.
const aslKey = SRC.match(/aslEditor\.addEventListener\('keydown', function\(e\) \{[^]*?\n      \}\);/);
const aslKeySrc = aslKey ? aslKey[0] : '';
check('the keydown listener asks _aslEnterPlan', /_aslEnterPlan\(/.test(aslKeySrc));
check('...a modified Enter is left to the browser, and ends the run',
  /if \(e\.key !== 'Enter' \|\| e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey\) \{ _aslEnterAt = 0; return; \}/.test(aslKeySrc));
check('...a click in the words ends the run too',
  has(/aslEditor\.addEventListener\('mousedown', function\(\) \{ _aslEnterAt = 0; \}\);/));
check('the split and the break are both prevented defaults',
  (aslKeySrc.match(/e\.preventDefault\(\)/g) || []).length >= 2);

// The split itself: what it must NOT have to do is move the blocks that
// follow -- they are siblings, so an HR straight after this block already
// leaves them on the new slide's side of it.
const splitSrc = SRC.match(/\n      function _aslSplitAtCaret\(block, range\) \{[^]*?\n      \}/);
const split = splitSrc ? splitSrc[0] : '';
check('the split carries the rest of THIS block over', /tail\.setEnd\(block, block\.childNodes\.length\)/.test(split));
check('...and puts the break straight after the block', /block\.insertAdjacentElement\('afterend', hr\)/.test(split));
check('...a cursor at the start of a line moves the whole line, leaving no blank behind',
  /head\.setStart\(block, 0\)/.test(split) && /insertAdjacentElement\('beforebegin', _aslNewBreak\(\)\)/.test(split));
// ...and the branch is reached by asking, not by a constant: turned off, the
// two statements above are still there and the blank line is back.
check('...and that is decided by what is before the cursor',
  /if \(!head\.toString\(\)\.length && !head\.cloneContents\(\)\.querySelector\('img, br'\)\) \{/.test(split));
check('...a selection is replaced, not left in both slides', /if \(!range\.collapsed\) range\.deleteContents\(\);/.test(split));

// ===========================================================================
// 2. A size, and the way back to the editor's own size
// ===========================================================================
console.log('\n2. Font size and "restore to default" (run)');

const cmdSrc = glob('lhcFontSizeCmd');
const liftSrc = glob('lhcFontSizeLift');
check('window.lhcFontSizeCmd is in the source', !!cmdSrc);
check('window.lhcFontSizeLift is in the source', !!liftSrc);

// --- a small DOM, enough for the rewrite ---------------------------------
// Only what these two functions touch. Text nodes are nodeType 3; elements
// carry a style object with removeProperty, because that is how a size is
// taken off.
function mkText(t) { return { nodeType: 3, textContent: t, parentNode: null, childNodes: [] }; }
function mkEl(tag, attrs) {
  const el = {
    nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], parentNode: null,
    _attrs: Object.assign({}, attrs || {}),
    style: (function () {
      const st = { fontSize: '' };
      st.removeProperty = function (p) { if (p === 'font-size') st.fontSize = ''; };
      return st;
    })(),
    hasAttribute: function (n) { return Object.prototype.hasOwnProperty.call(el._attrs, n); },
    removeAttribute: function (n) { delete el._attrs[n]; },
    getAttribute: function (n) { return el._attrs[n]; },
    get firstChild() { return el.childNodes[0] || null; },
    get lastChild() { return el.childNodes[el.childNodes.length - 1] || null; },
    appendChild: function (n) { detach(n); n.parentNode = el; el.childNodes.push(n); return n; },
    insertBefore: function (n, ref) {
      detach(n); n.parentNode = el;
      const i = ref ? el.childNodes.indexOf(ref) : -1;
      if (i < 0) el.childNodes.push(n); else el.childNodes.splice(i, 0, n);
      return n;
    },
    removeChild: function (n) {
      const i = el.childNodes.indexOf(n);
      if (i >= 0) { el.childNodes.splice(i, 1); n.parentNode = null; }
      return n;
    },
    replaceChild: function (nu, old) {
      const i = el.childNodes.indexOf(old);
      if (i >= 0) { detach(nu); el.childNodes[i] = nu; nu.parentNode = el; old.parentNode = null; }
      return old;
    },
    cloneNode: function () { const c = mkEl(tag, el._attrs); c.style.fontSize = el.style.fontSize; return c; },
    querySelectorAll: function (sel) {
      const out = [];
      (function walk(n) {
        n.childNodes.forEach(function (k) {
          if (k.nodeType !== 1) return;
          if (sel === '*') out.push(k);
          else if (sel === 'font[size="7"]' && k.tagName === 'FONT' && k.getAttribute('size') === '7') out.push(k);
          walk(k);
        });
      })(el);
      return out;
    }
  };
  if (attrs && attrs.style) el.style.fontSize = attrs.style;
  return el;
}
function detach(n) { if (n.parentNode) n.parentNode.removeChild(n); }
function text(n) {
  if (n.nodeType === 3) return n.textContent;
  return n.childNodes.map(text).join('');
}
// The size a word ends up at: the nearest ancestor with an inline size.
function sizeOf(root, word) {
  let hit = null;
  (function walk(n) {
    if (hit) return;
    if (n.nodeType === 3) { if (n.textContent.indexOf(word) >= 0) hit = n; return; }
    n.childNodes.forEach(walk);
  })(root);
  if (!hit) return 'MISSING';
  let p = hit.parentNode;
  while (p) { if (p.style && p.style.fontSize) return p.style.fontSize; p = p.parentNode; }
  return 'default';
}

// Chrome's own behaviour for the sentinel: with styleWithCSS off, fontSize=7
// wraps the selected run in <font size="7"> INSIDE whatever it already sits
// in. That nesting is the whole reason the lift exists.
function runCmd(editor, sel, px) {
  const win = {
    getSelection: function () { return { removeAllRanges: function () {}, addRange: function () {} }; }
  };
  const doc = {
    createElement: function (t) { return mkEl(t); },
    createRange: function () { return { setStartBefore: function () {}, setEndAfter: function () {} }; },
    queryCommandState: function () { return false; },
    execCommand: function (cmd, _ui, val) {
      if (cmd !== 'fontSize' || val !== '7') return true;
      // wrap sel.nodes (text nodes, already split) in a <font size="7">
      const first = sel[0];
      const holder = first.parentNode;
      const font = mkEl('font', { size: '7' });
      holder.insertBefore(font, first);
      sel.forEach(function (n) { font.appendChild(n); });
      return true;
    }
  };
  const api = {};
  new Function('window', 'document', liftSrc + '\n' + cmdSrc)(api, doc);
  return api.lhcFontSizeCmd(editor, px);
}

if (cmdSrc && liftSrc) {
  // (a) setting a size on plain words
  let ed = mkEl('div');
  let p = mkEl('p'); ed.appendChild(p);
  let a = mkText('LUTHER '), b = mkText('HOUSE'), c = mkText(' CHAPEL');
  [a, b, c].forEach(n => p.appendChild(n));
  runCmd(ed, [b], '40px');
  check('setting a size wraps the words in a span that carries it', sizeOf(ed, 'HOUSE') === '40px', sizeOf(ed, 'HOUSE'));
  check('...and leaves the words either side alone', sizeOf(ed, 'LUTHER') === 'default' && sizeOf(ed, 'CHAPEL') === 'default');
  check('...without losing a character', text(ed) === 'LUTHER HOUSE CHAPEL', text(ed));
  check('...and the sentinel is gone', ed.querySelectorAll('font[size="7"]').length === 0);

  // (b) clearing a size the editor itself put there
  ed = mkEl('div'); p = mkEl('p'); ed.appendChild(p);
  const span = mkEl('span', { style: '40px' }); p.appendChild(span);
  const w = mkText('HOUSE'); span.appendChild(w);
  runCmd(ed, [w], '');
  check('clearing takes the size off the words', sizeOf(ed, 'HOUSE') === 'default', sizeOf(ed, 'HOUSE'));
  check('...and leaves no inline size behind at all',
    ed.querySelectorAll('*').every(e => !e.style.fontSize), 'one is left');
  check('...without losing a character', text(ed) === 'HOUSE', text(ed));

  // (c) THE case the lift is for: clearing PART of a sized run. Without the
  // lift the marker unwraps inside the 40px span and the words keep
  // inheriting 40px -- a Default button that visibly does nothing.
  ed = mkEl('div'); p = mkEl('p'); ed.appendChild(p);
  const big = mkEl('span', { style: '40px' }); p.appendChild(big);
  const t1 = mkText('LUTHER '), t2 = mkText('HOUSE'), t3 = mkText(' CHAPEL');
  [t1, t2, t3].forEach(n => big.appendChild(n));
  runCmd(ed, [t2], '');
  check('clearing part of a sized run frees just those words',
    sizeOf(ed, 'HOUSE') === 'default', sizeOf(ed, 'HOUSE'));
  check('...and the words either side keep the size', 
    sizeOf(ed, 'LUTHER') === '40px' && sizeOf(ed, 'CHAPEL') === '40px',
    sizeOf(ed, 'LUTHER') + '/' + sizeOf(ed, 'CHAPEL'));
  check('...without losing a character', text(ed) === 'LUTHER HOUSE CHAPEL', text(ed));

  // (d) a size nested two deep still comes off
  ed = mkEl('div'); p = mkEl('p'); ed.appendChild(p);
  const outer = mkEl('span', { style: '40px' }); p.appendChild(outer);
  const inner = mkEl('span', { style: '12px' }); outer.appendChild(inner);
  const t4 = mkText('HOUSE'); inner.appendChild(t4);
  runCmd(ed, [t4], '');
  check('a size nested inside another still clears to the default',
    sizeOf(ed, 'HOUSE') === 'default', sizeOf(ed, 'HOUSE'));

  // (f) a sized span INSIDE the selection. The lift only frees the wrapper
  // from its ANCESTORS; a span the selection swallows is the strip's job, and
  // without it that word keeps its size while everything round it is freed.
  ed = mkEl('div'); p = mkEl('p'); ed.appendChild(p);
  const pre = mkText('LUTHER '), mid = mkEl('span', { style: '40px' }), post = mkText(' CHAPEL');
  p.appendChild(pre); p.appendChild(mid); p.appendChild(post);
  mid.appendChild(mkText('HOUSE'));
  runCmd(ed, [pre, mid, post], '');
  check('clearing a run that swallows a sized word frees that word too',
    sizeOf(ed, 'HOUSE') === 'default', sizeOf(ed, 'HOUSE'));
  check('...and the rest of the run with it',
    sizeOf(ed, 'LUTHER') === 'default' && sizeOf(ed, 'CHAPEL') === 'default');
  check('...without losing a character', text(ed) === 'LUTHER HOUSE CHAPEL', text(ed));

  // (e) nothing selected: the command must not claim it did something
  ed = mkEl('div'); p = mkEl('p'); ed.appendChild(p);
  const api2 = {};
  new Function('window', 'document', liftSrc + '\n' + cmdSrc)(api2, {
    createElement: t => mkEl(t), createRange: () => ({ setStartBefore() {}, setEndAfter() {} }),
    queryCommandState: () => false, execCommand: () => true
  });
  check('with nothing marked it reports that it did nothing', api2.lhcFontSizeCmd(ed, '20px') === false);
  check('...and a missing editor is answered, not thrown at', api2.lhcFontSizeCmd(null, '20px') === false);
}

// styleWithCSS is per DOCUMENT and sticky: with it on, fontSize writes a span
// and the sentinel is never found. Bold turns it on, so without this the next
// size pick after a Bold did nothing at all.
check('the sentinel forces styleWithCSS off first',
  /execCommand\('styleWithCSS', false, false\)/.test(cmdSrc));
check('...and puts it back as it was', /execCommand\('styleWithCSS', false, !!wasCss\)/.test(cmdSrc));
check('the rewritten nodes are re-selected, so the next press lands somewhere',
  /setStartBefore\(kept\[0\]\)/.test(cmdSrc) && /setEndAfter\(kept\[kept\.length - 1\]\)/.test(cmdSrc));

// ===========================================================================
// 3. Both editors offer it
// ===========================================================================
console.log('\n3. Both editors offer a custom size and a way back');

const sizeFn = fn('lcdFmtSize');
// The menu became shares of the slide's own size on 2027-01-01, in two
// groups -- the selected words and the whole slide -- because its pixels
// could only ever shrink the words on the wall (gotcha 251).
check('the Slide Editor size dropdown offers a custom size',
  has(/<option value="__custom">Custom/));
check('...and a way back to the default', has(/<option value="__default">Default<\/option>/));
check('...and the same two for the whole slide, which needs no selection',
  has(/<option value="all:__custom">Custom/) && has(/<option value="all:__default">Default<\/option>/));
check('lcdFmtSize routes the custom pick to the question',
  /if \(size === '__custom'\) \{ _lcdAskSize\(all\); return; \}/.test(sizeFn));
check('...telling it which of the two halves asked',
  /var all = size\.indexOf\('all:'\) === 0;/.test(sizeFn));
check('...and the default pick to an empty size',
  /var em = size === '__default' \? '' : size;/.test(sizeFn));
check('both go through the shared helper, not a second copy of the rewrite',
  /window\.lhcFontSizeCmd\(ed, em\)/.test(fn('_lcdSetSize')));
check('the Slide Editor no longer carries its own sentinel rewrite',
  !/font\[size="7"\]/.test(sizeFn) && !/font\[size="7"\]/.test(fn('_lcdSetSize')));
const askSrc = fn('_lcdAskSize');
check('the question holds a sane size', /pct < 50 \|\| pct > 400/.test(askSrc));
check('...and asks for a share, not pixels, so it means one thing on the wall',
  /percentage of this slide/.test(askSrc) && /\+ 'em'/.test(askSrc));
check('...and cancelling it changes nothing', /if \(v === null \|\| v === undefined \|\| v === ''\) return;/.test(askSrc));

check('the All Slides editor has a Default button', has(/id="woAslSizeDefault"/));
check('...which clears rather than writing another size',
  has(/woAslSizeDefault'\)\.addEventListener\('mousedown', function\(e\) \{[^]*?lhcFontSizeCmd\(aslEditor, ''\);/));
check('...and its size box goes through the shared helper too',
  has(/woAslFontSize'\)\.addEventListener\('change', function\(\) \{[^]*?lhcFontSizeCmd\(aslEditor, String\(Math\.round\(pct\) \/ 100\) \+ 'em'\);/));
check('...with the same 50-400 bounds as the Slide Editor',
  has(/if \(!pct \|\| pct < 50 \|\| pct > 400\) return;/));
check('the px box no longer reads "px px"', !has(/id="woAslFontSize"[^>]*placeholder="px"/));

// ===========================================================================
// 4. The All Slides window is dressed as the Slide Editor's
// ===========================================================================
console.log('\n4. One window style for both editors');

check('the LCD tokens resolve inside it, or every colour here is nothing',
  has(/\.lcd-editor-pop,\r?\n  #woAllSlidesModal \{/));
check('it is a centred overlay, like the Slide Editor window',
  has(/#woAllSlidesModal \{\r?\n    inset: 0; display: none; align-items: center; justify-content: center;/));
check('...with the same dim backdrop', has(/#woAllSlidesModal \{[^]*?background: rgba\(6, 11, 22, 0\.72\);/));
check('...the same window size and radius',
  has(/#woAllSlidesModal \.wo-all-slides-modal \{[^]*?width: min\(880px, 94vw\); max-height: 92vh;/));
check('...and the same pop-in', has(/#woAllSlidesModal \.wo-all-slides-modal \{[^]*?animation: lcdEditorPopIn/));
check('reduced motion turns the pop-in off',
  has(/@media \(prefers-reduced-motion: reduce\) \{\r?\n    #woAllSlidesModal \.wo-all-slides-modal \{ animation: none; \}/));
check('the header is the navy band the Slide Editor header is',
  has(/#woAllSlidesModal \.wo-all-slides-header \{[^]*?background: var\(--lcd-navy-800/));
check('the words sit on the slide ground, as they do in the Slide Editor',
  has(/#woAllSlidesModal \.wo-all-slides-editor \{[^]*?background: var\(--lcd-navy-950/));
check('...so the slide break is gold on it, not green on white',
  has(/#woAllSlidesModal hr\.asl-slide-break \{ border-top: 2px dashed var\(--lcd-gold-500/));
check('...and its "New Slide" label is punched through the dark ground',
  has(/#woAllSlidesModal hr\.asl-slide-break::after \{[^]*?background: var\(--lcd-navy-950/));
check('the window has a kicker, as the Slide Editor header has one',
  has(/class="wo-asl-kicker"><i class="fa-solid fa-pencil"><\/i> All Slides/));

// One placement, not three: the trigger-anchored popup maths and the phone's
// own full-screen branch both went, or they could disagree with each other.
const openSrc = fn('openAllSlidesModal');
check('it is shown as a flex overlay', /modal\.style\.display = 'flex';/.test(openSrc));
check('...with no trigger-anchored placement left', !/rect\.bottom \+ popupH/.test(openSrc));
check('...and no separate phone branch', !/window\.innerWidth <= 768/.test(openSrc));
check('...so nothing writes a pixel width onto the window any more',
  !/\.wo-all-slides-modal'\)\.style\.width/.test(openSrc));
check('the hint says what the operator asked for',
  has(/Press <strong>Enter twice<\/strong> to start a new slide/));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(failed ? 1 : 0);
