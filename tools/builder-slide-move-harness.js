'use strict';
// Harness for two things the operator marked up on 2026-12-22 on the 25 Dec
// order in the Liturgy Builder (gotcha 203):
//
//   1. "I want to be able to delete an individual slide along with it's
//      content and also drag them to any part": every slide of a liturgy or
//      a reading has a grip and a bin; delete asks and offers Undo; a
//      liturgy's slide drags within its part or into any liturgy part, a
//      reading's within its reading; a part keeps at least one slide.
//   2. "Why is that area smaller in font size?": the All Slides editor's own
//      size (0.95rem, 15.2px) had been copied by the browser into the words.
//      A size the app's own tools could not have written -- anything but a
//      whole px or pt -- is left out wherever a slide is drawn (the Builder,
//      the Liturgy Book, the wall), and All Slides stores none.
//
// USAGE
//   node tools/builder-slide-move-harness.js
//   node tools/builder-slide-move-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };
const has = re => re.test(SRC);

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const J = JSON.stringify;

// The page's global size rule, run as the page runs it.
const win = {};
(function() {
  const a = SRC.indexOf('window.lhcSizeKept = function');
  const b0 = SRC.indexOf('window.lhcDropStraySizes = function');
  if (a < 0 || b0 < 0) return;
  const b = SRC.indexOf('\n};', b0) + 3;
  try { new Function('window', SRC.slice(a, b))(win); } catch (e) { console.log('  (could not run the size rule: ' + e.message + ')'); }
})();

// ------------------------------------------------------------ 1. the size rule
console.log('\n1. A size the app could not have written is left out');
{
  const K = win.lhcSizeKept, D = win.lhcDropStraySizes;
  check('the rule is in the page', typeof K === 'function' && typeof D === 'function');
  if (K && D) {
    check('whole px and pt are kept: what the LCD (6-200px) and the Builder (12-60pt) write',
      K('24px') && K(' 18pt ') && K('6px') && K('200px') && K('60pt'));
    // A SHARE joined them on 2027-01-01: the slide editors write em now,
    // because their pixels meant the opposite thing on the wall (gotcha
    // 251). None of the strays this rule exists to catch is an em -- the
    // browser copies the editor's own size in as rem, px or a keyword.
    check('a share is kept too: what both slide editors write',
      K('1em') && K('1.25em') && K('0.75em') && K('2em'));
    check('the editor\'s own sizes are not: 0.95rem, 15.2px, 90%, medium, calc(...)',
      !K('0.95rem') && !K('15.2px') && !K('90%') && !K('medium') && !K('calc(1em + 2px)') && !K(''));
    check('...nor a share with more decimals than either editor writes',
      !K('1.2345em') && !K('1.5rem'));
    check('25 Dec\'s slide 4: its 0.95rem goes, its words stay',
      D('<span style="font-size: 0.95rem;">L: To us a child is born, to us a son is given.</span><br>C: Alleluia') ===
        '<span style="">L: To us a child is born, to us a son is given.</span><br>C: Alleluia');
    check('...a colour beside the stray size stays',
      D('<span style="color: red; font-size: 15.2px">C: Alleluia.</span>') === '<span style="color: red">C: Alleluia.</span>');
    check('...a size chosen in the app stays, in px or pt',
      D('<span style="font-size: 24px; color: red;">a</span><span style="font-size: 18pt">b</span>') ===
        '<span style="font-size: 24px; color: red;">a</span><span style="font-size: 18pt">b</span>');
    check('...a font named in quotes is untouched',
      D('<span style="font-family: &quot;Times&quot;; font-size: medium">x</span>') === '<span style="font-family: &quot;Times&quot;">x</span>');
    check('...words with no size are returned as they are, a tag left open included',
      D('<b>plain</b>') === '<b>plain</b>' && D('<span style="color:red">open') === '<span style="color:red">open');
  }
  // The Builder (and the Liturgy Book, through _lbdRichClean) keep no stray size.
  const rs = fn('_lbdRichStyle'), css = lines.find(l => /^  var _LBD_RICH_CSS = /.test(l));
  if (!rs || !css || !K) check('the Builder\'s formatting reader is in the page', false);
  else {
    const R = new Function('window', css + '\n' + rs + '\nreturn _lbdRichStyle;')(win);
    const span = st => ({ tagName: 'SPAN', style: { getPropertyValue: p => st[p] || '' } });
    check('the Builder draws a slide\'s 0.95rem as the page\'s own size, keeping its colour',
      R(span({ 'font-size': '0.95rem', color: 'red' })) === 'color: red', R(span({ 'font-size': '0.95rem', color: 'red' })));
    check('...and its 24pt as chosen', R(span({ 'font-size': '24pt' })) === 'font-size: 24pt');
  }
  check('the wall, the Program preview and the presenter overlay draw a formatted line without a stray size',
    /if \(\/<\[bBiIuU\]\\b\|<span\|<font\/i\.test\(part\)\) \{\r?\n\s*result\.push\(typeof window !== 'undefined' && window\.lhcDropStraySizes \? window\.lhcDropStraySizes\(part\) : part\);/.test(fn('_projectionHtmlRich')));
  check('All Slides stores no stray size', /var html = window\.lhcDropStraySizes\(node\.innerHTML\);/.test(fn('saveAllSlidesModal')));
}

// ------------------------------------------------------------ 2. where a slide may go
console.log('\n2. Where a slide may go');
if (!fn('_lbdSlOk') || !fn('_lbdSlAt')) check('where a slide may go is decided in the page', false);
else {
  const ok = new Function(fn('_lbdSlOk') + '\nreturn _lbdSlOk;')();
  check('anywhere in its own part', ok('scripture', 'r1', { id: 'r1', itemType: 'scripture' }) && ok('liturgy', 'a', { id: 'a', itemType: 'liturgy' }));
  check('a liturgy\'s slide into any other liturgy part', ok('liturgy', 'a', { id: 'b', itemType: 'liturgy' }));
  check('...but not into a reading, and a reading\'s verses stay in their reading',
    !ok('liturgy', 'a', { id: 'r', itemType: 'scripture' }) && !ok('scripture', 'r1', { id: 'a', itemType: 'liturgy' }) && !ok('liturgy', 'a', null));
  const at = new Function(fn('_lbdSlAt') + '\nreturn _lbdSlAt;')();
  check('the place a finger takes: before the first slide whose middle is below it',
    at([10, 50, 90], 5) === 0 && at([10, 50, 90], 30) === 1 && at([10, 50, 90], 70) === 2 && at([10, 50, 90], 200) === 3);
}

// ------------------------------------------------------------ 3. the move
console.log('\n3. A slide moved');
if (!fn('_lbdSlideMove')) check('a slide can be moved', false);
else {
  const src = fn('_lbdSlideMove') + '\n' + fn('_lbdSlOk');
  function world() {
    const S = (t) => ({ content: t });
    const items = {
      a: { id: 'a', itemType: 'liturgy', title: 'Wreath', slides: [S('a1'), S('a2'), S('a3'), S('a4')] },
      b: { id: 'b', itemType: 'liturgy', title: 'The Opening', slides: [S('b1'), S('b2')] },
      one: { id: 'one', itemType: 'liturgy', title: 'Alone', slides: [S('o1')] },
      r: { id: 'r', itemType: 'scripture', title: 'John 1', slides: [S('r1'), S('r2')] }
    };
    const log = { changes: 0, toasts: [] };
    const M = new Function('_lbdItem', '_lbdChange', '_lbdRenumber', '_lbdOpen', 'showToast', src + '\nreturn _lbdSlideMove;')(
      id => items[id], f => { log.changes++; f(); return true; },
      sl => sl.forEach((s, i) => { s.index = i; }), {}, (m) => log.toasts.push(m));
    return { items, M, log, words: id => items[id].slides.map(s => s.content).join(' ') };
  }
  let w = world();
  let r = w.M('a', w.items.a.slides[1], 'a', 4);
  check('within its part, down: a2 let go below a4', w.words('a') === 'a1 a3 a4 a2' && r && r.idx === 3 && !r.across, w.words('a') + ' ' + J(r));
  check('...renumbered', w.items.a.slides.map(s => s.index).join('') === '0123');
  w = world(); r = w.M('a', w.items.a.slides[0], 'a', 2);
  check('within its part, into the middle: a1 let go between a2 and a3', w.words('a') === 'a2 a1 a3 a4' && r.idx === 1, w.words('a'));
  w = world(); r = w.M('a', w.items.a.slides[3], 'a', 0);
  check('within its part, up: a4 let go above a1', w.words('a') === 'a4 a1 a2 a3' && r.idx === 0);
  w = world(); r = w.M('a', w.items.a.slides[1], 'a', 2);
  check('let go where it was: nothing moves, no Undo step', r === null && w.log.changes === 0 && w.words('a') === 'a1 a2 a3 a4');
  w = world(); r = w.M('a', w.items.a.slides[3], 'b', 1);
  check('into another liturgy part, at the place it was let go', w.words('a') === 'a1 a2 a3' && w.words('b') === 'b1 a4 b2' && r.across && r.title === 'The Opening' && r.idx === 1,
    w.words('a') + ' | ' + w.words('b'));
  check('...one Undo step, the slide the same object (its background and formatting go with it)', w.log.changes === 1 && w.items.b.slides[1].content === 'a4');
  w = world(); r = w.M('one', w.items.one.slides[0], 'b', 0);
  check('a part\'s only slide does not leave it: refused, and said why', r === null && w.words('one') === 'o1' && w.log.toasts.length === 1 && /only this slide/.test(w.log.toasts[0]));
  w = world(); r = w.M('r', w.items.r.slides[0], 'b', 0);
  check('a reading\'s verse is not taken into a liturgy', r === null && w.words('r') === 'r1 r2' && w.words('b') === 'b1 b2');
  w = world(); r = w.M('r', w.items.r.slides[0], 'r', 2);
  check('...but is moved within its reading', w.words('r') === 'r2 r1');
}

// ------------------------------------------------------------ 4. delete
console.log('\n4. A slide deleted');
(async function() {
  const src = fn('lbdDeleteSlide');
  if (!src) check('a slide can be deleted', false);
  else {
  function world(answer) {
    const S = (t) => ({ content: t });
    const items = { a: { id: 'a', itemType: 'liturgy', title: 'The Opening', slides: [S('L: Glory'), S('C: In the tender'), S('L: To us a child')] },
                    one: { id: 'one', itemType: 'liturgy', title: 'Alone', slides: [S('o1')] } };
    const log = { asked: [], toasts: [], removed: [], changes: 0 };
    const D = new Function('_lbdItem', '_lbdAskRemove', '_lbdChange', '_lbdRenumber', '_lbdOpen', '_lbdRemovedToast', 'lbdRemoveItem', src + '\nreturn lbdDeleteSlide;')(
      id => items[id], (t, m) => { log.asked.push(t + ' | ' + m); return Promise.resolve(answer); },
      f => { log.changes++; f(); return true; }, sl => sl.forEach((s, i) => { s.index = i; }), {},
      m => log.toasts.push(m), id => log.removed.push(id));
    return { items, D, log, words: id => items[id].slides.map(s => s.content).join(' / ') };
  }
  let w = world(true);
  w.D('a', 1);
  await new Promise(r => setTimeout(r, 0));
  check('asked first, naming the slide, its words and its part',
    w.log.asked.length === 1 && /Delete slide 2 of “The Opening”/.test(w.log.asked[0]) && /“C: In the tender”/.test(w.log.asked[0]), J(w.log.asked));
  check('...then the slide goes with its words, one Undo step, and the banner says so',
    w.words('a') === 'L: Glory / L: To us a child' && w.log.changes === 1 && /Slide 2 deleted from “The Opening”/.test(w.log.toasts[0] || ''), w.words('a'));
  w = world(false);
  w.D('a', 1);
  await new Promise(r => setTimeout(r, 0));
  check('Keep it: nothing changes', w.words('a') === 'L: Glory / C: In the tender / L: To us a child' && w.log.changes === 0);
  w = world(true);
  w.D('one', 0);
  await new Promise(r => setTimeout(r, 0));
  check('a part\'s only slide: the bin asks to remove the part instead (it would be left with no words)',
    w.log.removed.join() === 'one' && w.log.asked.length === 0 && w.words('one') === 'o1');
  }

  // ---------------------------------------------------------- 5. wiring
  console.log('\n5. The grip, the bin, and what holds still');
  const part = fn('_lbdItemHtml') || SRC;
  check('every slide of an open liturgy or reading carries the grip and the bin', /\(slides\.length \? _lbdSlideTools\(i\) : ''\)/.test(SRC));
  const tools = fn('_lbdSlideTools');
  check('...the grip drags (data-grip="slide"), the bin deletes (data-act="slide-del"), each named for its slide',
    /data-grip="slide"/.test(tools) && /data-act="slide-del"/.test(tools) && /aria-label="Move slide ' \+ \(i \+ 1\)/.test(tools) && /aria-label="Delete slide ' \+ \(i \+ 1\)/.test(tools));
  check('the bin\'s click deletes that slide', /case 'slide-del': lbdDeleteSlide\(c\.item, c\.idx\); break;/.test(SRC));
  const down = fn('_lbdOnPointerDown');
  check('a slide\'s grip is heard before a part\'s and a section\'s (it would drag the section)',
    down.indexOf("[data-grip=\"slide\"]") > 0 && down.indexOf("[data-grip=\"slide\"]") < down.indexOf("[data-grip=\"el\"]") && /if \(slg\) \{ _lbdSlDown\(e, slg\); return; \}/.test(down));
  check('no redraw lands under a slide held', /\|\| \(_lbdSD && _lbdSD\.on\)\) return;/.test(fn('lbdRender')));
  check('the drop moves it and offers Undo, naming the part it went to',
    /_lbdSlideMove\(d\.id, d\.sl, d\.to\.id, d\.to\.at\)/.test(fn('_lbdSlEnd')) && /_lbdUndoBanner\('Slide moved' \+ \(res\.across \?/.test(fn('_lbdSlEnd')));
  check('the click a drag ends in is swallowed', /_lbdSuppressClick = Date\.now\(\);/.test(fn('_lbdSlEnd')));
  check('a finger on the grip drags at once, the page not scrolling under it (touch-action: none)',
    has(/\.lbw \.lbw-sl-tools \.lbw-sl-grip \{ cursor: grab; touch-action: none; \}/));
  check('on hover, or on the slide being typed in -- in the margin on a desk, at its left on a phone',
    has(/\.lbw-page \.lbw-slide:hover > \.lbw-sl-tools, \.lbw-page \.lbw-slide:focus-within > \.lbw-sl-tools \{ opacity: 1; \}/) &&
    has(/\.lbw:not\(\.lbw--sm\) \.lbw-page \.lbw-sl-tools \{ left: -37px;/) && has(/\.lbw--sm \.lbw-page \.lbw-sl-tools \{ left: -31px;/));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail === 0) {
      console.log('--expect-broken: nothing failed, so this source already has the fix (or the harness has no teeth)');
      process.exit(1);
    }
    console.log('--expect-broken: failures above are the expected ones');
    process.exit(0);
  }
  process.exit(fail ? 1 : 0);
})();
