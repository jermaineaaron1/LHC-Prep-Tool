'use strict';
// Harness for reordering in the LCD Projection rail after 2026-12-15.
//
// WHY THIS EXISTS
// From the operator: "I want to be able to drag both sections and subsections
// and even sub-subsections. Make the dragging and dropping experience good
// and landing is accurate. Ensure that if LCD changes the order than Liturgy
// builder will pickup ... Make sure all things are consistence"; and "When
// clicking and holding, I want the particular item to be highlighted and
// darken the background to give it more attention and then the user hover the
// selected part on to a different section (any part within the section, show
// a ghost preview) and when dropped (i.e. the user lets go to signify the
// change, prompt the user on whether they confirm the change - if yes, apply
// the change, if no cancel it)".
//
// All four levels DID drag already -- with the browser's own drag and drop,
// which is mouse only. A touch screen fires no dragstart at all, so on the
// phone and the tablet a service is run from, nothing in the rail could be
// moved, which from the operator's side is indistinguishable from a change
// that did not carry over. That is the heart of it.
//
// The order itself already travels both ways (gotcha 154: the rail writes
// sectionLayout[].parts, the Builder reads it) and tools/section-part-order-
// harness.js covers that; this harness is about the GESTURE, where it lands,
// and the question on a move between sections.
//
// What is RUN rather than matched:
//   - _lcdPtrLevel, which level the pointer picked up.
//   - _lcdPtrBlock, the rows the held thing owns -- a subsection has to lift
//     as one block or its heading comes loose from its slides.
//   - _lcdPtrAsk, when the question is asked. Wrong either way is bad: asked
//     on every reorder it makes putting four slides in order four questions;
//     never asked, a subsection moves section with no way back but Ctrl+Z.
//   - _lcdPtrDrop, which apply function a drop reaches.
//   - _lcdItemNextIn / _lcdItemFirstIn, the accurate landing.
//   - the arm rules: a finger holds, a finger that moves first is scrolling.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/rail-drag-harness.js [file] [--expect-broken]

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
// A rail, as the real one is built: a flat list of sibling rows, where a
// subsection OWNS the rows after it until the next heading (_lcdItemBlockRows
// walks nextElementSibling for exactly that reason).
// ===========================================================================
function mkEl(tag, cls, attrs) {
  const el = {
    tagName: tag.toUpperCase(), _cls: (cls || '').split(' ').filter(Boolean),
    _attrs: Object.assign({}, attrs || {}), parentNode: null, childNodes: [], id: (attrs && attrs.id) || ''
  };
  el.classList = {
    contains: c => el._cls.indexOf(c) >= 0,
    add: c => { if (el._cls.indexOf(c) < 0) el._cls.push(c); },
    remove: c => { const i = el._cls.indexOf(c); if (i >= 0) el._cls.splice(i, 1); },
    toggle: (c, on) => { on ? el.classList.add(c) : el.classList.remove(c); }
  };
  el.getAttribute = n => (n in el._attrs ? el._attrs[n] : null);
  el.setAttribute = (n, v) => { el._attrs[n] = v; };
  el.removeAttribute = n => { delete el._attrs[n]; };
  el.appendChild = n => { n.parentNode = el; el.childNodes.push(n); return n; };
  Object.defineProperty(el, 'nextElementSibling', {
    get() {
      if (!el.parentNode) return null;
      const k = el.parentNode.childNodes, i = k.indexOf(el);
      return (i >= 0 && k[i + 1]) ? k[i + 1] : null;
    }
  });
  el.matches = sel => matchesOne(el, sel);
  el.closest = sel => {
    const parts = String(sel).split(',').map(x => x.trim()).filter(Boolean);
    for (let n = el; n; n = n.parentNode) {
      for (const p of parts) if (matchesDesc(n, p)) return n;
    }
    return null;
  };
  el.querySelectorAll = sel => {
    const out = [];
    (function walk(n) {
      n.childNodes.forEach(k => {
        String(sel).split(',').map(x => x.trim()).forEach(p => { if (matchesDesc(k, p) && out.indexOf(k) < 0) out.push(k); });
        walk(k);
      });
    })(el);
    return out;
  };
  return el;
}
// `A B` -- B matched on the node, A on an ancestor. Enough for the selectors
// this code uses, and it keeps the #lcdCompactRail scoping real rather than
// quietly dropping it.
function matchesDesc(node, sel) {
  const parts = sel.split(/\s+/).filter(Boolean);
  if (!matchesOne(node, parts[parts.length - 1])) return false;
  for (let i = parts.length - 2; i >= 0; i--) {
    let n = node.parentNode, ok = false;
    while (n) { if (matchesOne(n, parts[i])) { ok = true; node = n; break; } n = n.parentNode; }
    if (!ok) return false;
  }
  return true;
}
function matchesOne(node, sel) {
  if (!node || node.tagName === undefined) return false;
  const re = /(^[a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=("|')(.*?)\5)?\]/g;
  let m, any = false;
  while ((m = re.exec(sel))) {
    any = true;
    if (m[1] && node.tagName !== m[1].toUpperCase()) return false;
    if (m[2] && node.id !== m[2]) return false;
    if (m[3] && !node.classList.contains(m[3])) return false;
    if (m[4]) {
      const v = node.getAttribute(m[4]);
      if (v === null) return false;
      if (m[6] !== undefined && v !== m[6]) return false;
    }
  }
  return any;
}

function buildRail() {
  const rail = mkEl('div', '', { id: 'lcdCompactRail' });
  const add = (cls, attrs, id) => rail.appendChild(mkEl('div', cls, Object.assign({ id: id || '' }, attrs)));
  const made = {};
  made.rail = rail;
  made.secA = add('lcd-rail-section-header', { 'data-section-id': 'secA' });
  made.itemX = add('lcd-rail-item-group', { 'data-item-id': 'x', 'data-item-sec': 'secA', 'data-item-kind': 'liturgy' });
  made.partP1 = add('lcd-rail-part', { 'data-run-item': 'x' });
  made.slide1 = add('lcd-rail-slide-row', {}, 's1');
  made.slide2 = add('lcd-rail-slide-row', {}, 's2');
  made.partP2 = add('lcd-rail-part', { 'data-run-item': 'x' });
  made.slide3 = add('lcd-rail-slide-row', {}, 's3');
  made.itemY = add('lcd-rail-item-group', { 'data-item-id': 'y', 'data-item-sec': 'secA', 'data-item-kind': 'song' });
  made.slide4 = add('lcd-rail-slide-row', {}, 's4');
  made.secB = add('lcd-rail-section-header', { 'data-section-id': 'secB' });
  made.itemZ = add('lcd-rail-item-group', { 'data-item-id': 'z', 'data-item-sec': 'secB', 'data-item-kind': 'liturgy' });
  made.slide5 = add('lcd-rail-slide-row', {}, 's5');
  made.itemW = add('lcd-rail-item-group', { 'data-item-id': 'w', 'data-item-sec': 'secB', 'data-item-kind': 'song' });
  made.btn = made.itemX.appendChild(mkEl('button', 'lcd-rail-item-del'));
  return made;
}

// ===========================================================================
// 1. Which level the pointer picked up
// ===========================================================================
console.log('\n1. Picking a level (run)');

const levelSrc = fn('_lcdPtrLevel');
check('_lcdPtrLevel is in the source', !!levelSrc);

const R = buildRail();
const ROWMAP = { s1: { nodeType: 1 }, s2: { nodeType: 1 }, s3: { nodeType: 1 },
                 s4: { nodeType: 1 }, s5: { nodeType: 1 }, sPlaceholder: {} };
const level = levelSrc ? new Function('_lcdRailRowMap', levelSrc + '\nreturn _lcdPtrLevel;')(ROWMAP) : null;

if (level) {
  const kindOf = el => { const r = level(el); return r ? r.kind + ':' + (r.el === el ? 'self' : 'other') : 'none'; };
  check('a slide row is a slide', kindOf(R.slide1) === 'slide:self', kindOf(R.slide1));
  check('a part badge is a part, not the subsection it is in', kindOf(R.partP1) === 'part:self', kindOf(R.partP1));
  check('a subsection heading is a subsection', kindOf(R.itemX) === 'item:self', kindOf(R.itemX));
  check('a section heading is a section', kindOf(R.secA) === 'section:self', kindOf(R.secA));
  // A button on a row is a button. The rail's rows carry a delete, a tag and
  // a fold; a drag that started on one of those would eat the press.
  check('a button on a row is not a handle', level(R.btn) === null);
  // A rail row whose map entry is a placeholder is not a real slide box --
  // only reorderable rows may be picked up, as the old wiring had it. On a
  // rail of its own: appending it to R would change what the next section's
  // block contains, and the model would be deciding the answer.
  const R2 = buildRail();
  const ghost = R2.rail.appendChild(mkEl('div', 'lcd-rail-slide-row', { id: 'sPlaceholder' }));
  check('a row that is not a real slide box cannot be picked up', level(ghost) === null);
}

// ===========================================================================
// 2. The block a held thing owns
// ===========================================================================
console.log('\n2. What lifts with it (run)');

const blockSrc = fn('_lcdPtrBlock');
check('_lcdPtrBlock is in the source', !!blockSrc);

const itemOfSrc = fn('_lcdItemOf');
const blockRowsSrc = fn('_lcdItemBlockRows');
let block = null;
if (blockSrc && itemOfSrc && blockRowsSrc) {
  // _lcdItemBlockRows looks the heading up in the document; stand that in.
  const doc = { querySelector: sel => {
    const m = /data-item-id="([^"]+)"/.exec(sel), n = /data-item-sec="([^"]+)"/.exec(sel);
    return R.rail.childNodes.filter(k => k.getAttribute('data-item-id') === (m && m[1]) &&
                                         k.getAttribute('data-item-sec') === (n && n[1]))[0] || null;
  } };
  block = new Function('document', 'window', itemOfSrc + '\n' + blockRowsSrc + '\n' + blockSrc + '\nreturn _lcdPtrBlock;')(doc, {});
}
if (block) {
  check('a slide lifts alone', block('slide', R.slide1).length === 1);
  const part = block('part', R.partP1);
  check('a part lifts with the slides it owns, and stops at the next part',
    part.length === 3 && part[0] === R.partP1 && part[2] === R.slide2, part.length);
  const item = block('item', R.itemX);
  check('a subsection lifts with everything under it, to the next heading',
    item.length === 6 && item[0] === R.itemX && item[item.length - 1] === R.slide3, item.length);
  const sec = block('section', R.secA);
  check('a section lifts to the next section heading',
    sec.length === 9 && sec[sec.length - 1] === R.slide4, sec.length);
  check('...and the last section lifts to the end of the rail',
    block('section', R.secB).length === 4, block('section', R.secB).length);
}

// ===========================================================================
// 3. When the question is asked
// ===========================================================================
console.log('\n3. The question on a drop (run)');

const askSrc = fn('_lcdPtrAsk');
check('_lcdPtrAsk is in the source', !!askSrc);

function runAsk(kind, dragItem, target) {
  const itemAtEl = t => {
    const g = t && t.closest && t.closest('.lcd-rail-item-group[data-item-id]');
    return g ? { kind: g.getAttribute('data-item-kind'), id: g.getAttribute('data-item-id'), sec: g.getAttribute('data-item-sec') } : null;
  };
  return new Function('_lcdDragItem', '_lcdItemAtEl', '_lcdSectionName', '_lcdPtrName',
    askSrc + '\nreturn _lcdPtrAsk;')(dragItem, itemAtEl, s => 'Section ' + s, () => 'The Opening')(
      { kind: kind, el: R.itemX }, target);
}
if (askSrc) {
  const X = { kind: 'liturgy', id: 'x', sec: 'secA' };
  check('a subsection dropped in ANOTHER section is confirmed', !!runAsk('item', X, R.itemZ));
  check('...and the question names both sections',
    /Section secA/.test(runAsk('item', X, R.itemZ).message) && /Section secB/.test(runAsk('item', X, R.itemZ).message),
    runAsk('item', X, R.itemZ).message);
  check('...a drop on another section\'s heading is confirmed too', !!runAsk('item', X, R.secB));
  check('a subsection reordered inside its own section is NOT confirmed', runAsk('item', X, R.itemY) === null);
  check('...nor on its own section\'s heading', runAsk('item', X, R.secA) === null);
  // Nothing else can change which section a thing is in, so nothing else asks.
  check('a slide reorder is not confirmed', runAsk('slide', X, R.slide5) === null);
  check('a part reorder is not confirmed', runAsk('part', X, R.partP2) === null);
  check('a section move is not confirmed', runAsk('section', X, R.secB) === null);
  check('a drop on nothing asks nothing', runAsk('item', X, null) === null);
}

// ===========================================================================
// 4. Where a cross-section drop lands
// ===========================================================================
console.log('\n4. Accurate landing (run)');

const nextSrc = fn('_lcdItemNextIn'), firstSrc = fn('_lcdItemFirstIn'), headsSrc = fn('_lcdItemHeadsIn');
check('the landing neighbours are in the source', !!nextSrc && !!firstSrc && !!headsSrc);
if (nextSrc && firstSrc && headsSrc && itemOfSrc) {
  const doc = { querySelectorAll: sel => {
    const m = /data-item-sec="([^"]+)"/.exec(sel);
    return R.rail.childNodes.filter(k => k.getAttribute('data-item-sec') === (m && m[1]) && k.getAttribute('data-item-id'));
  } };
  const api = new Function('document', 'window',
    itemOfSrc + '\n' + headsSrc + '\n' + nextSrc + '\n' + firstSrc +
    '\nreturn { next: _lcdItemNextIn, first: _lcdItemFirstIn };')(doc, {});
  check('the subsection after one is found', (api.next({ id: 'x', sec: 'secA' }) || {}).id === 'y');
  check('...and the last in a section has nothing after it, which means last',
    api.next({ id: 'y', sec: 'secA' }) === null);
  check('the first in a section is found', (api.first('secB') || {}).id === 'z');
  check('...and an empty section has none', api.first('secNone') === null);
}

check('a cross-section drop is given where it was let go',
  has(/if \(from\.sec !== to\.sec\) \{ _lcdItemToSection\(from, to\.sec, below \? _lcdItemNextIn\(to\) : to\); return; \}/));
check('...a drop on a section heading lands at the top of it',
  has(/_lcdItemToSection\(moving, targetSectionId, _lcdItemFirstIn\(targetSectionId\)\);/));
check('...and the reorder that places it does not push a second undo step',
  /_lcdItemReorder\(\{ kind: from\.kind, id: from\.id, sec: toSec \}, before, false, true\)/.test(fn('_lcdItemToSection')));
check('_lcdItemReorder takes that instruction', /function _lcdItemReorder\(from, to, below, quiet\)/.test(fn('_lcdItemReorder')));
check('...and still pushes one when it is the whole move', /if \(!quiet\) _lcdPushUndo\(\);/.test(fn('_lcdItemReorder')));
// Measured in the browser: a cross-section drop said "Liturgy moved to
// Confession" and then "Liturgy moved" -- one action reported twice.
check('...and the placing half does not say its own word either',
  /if \(!quiet\) showToast\(from\.kind === 'song' \? 'Song moved' : from\.kind === 'ppt' \? 'Presentation moved' : 'Liturgy moved', 'success'\);/.test(fn('_lcdItemReorder')));
check('a move refused for a duplicate song says so, so nothing is reordered after it',
  /showToast\('That section already sings[^]*?\n        return false;/.test(SRC));

// ===========================================================================
// 5. Which apply a drop reaches
// ===========================================================================
console.log('\n5. The drop routes to the apply that was already tested (run)');

const dropSrc = fn('_lcdPtrDrop');
check('_lcdPtrDrop is in the source', !!dropSrc);
function runDrop(kind, target) {
  const log = [];
  const f = new Function('lcdRailDrop', '_lcdRunDrop', 'lcdSectionDrop', '_lcdItemRailDrop',
    dropSrc + '\nreturn _lcdPtrDrop;')(
      (e, id) => log.push('slide:' + id), (e, row) => log.push('part'),
      (e, sec) => log.push('section:' + sec), () => log.push('item'));
  f({ kind: kind }, { target: target });
  return log.join(',');
}
if (dropSrc) {
  check('a slide drop reaches the slide reorder', runDrop('slide', R.slide3) === 'slide:s3', runDrop('slide', R.slide3));
  check('a part drop reaches the part reorder', runDrop('part', R.partP2) === 'part');
  check('a subsection dropped on a subsection reaches the item drop', runDrop('item', R.itemY) === 'item');
  check('a subsection dropped on a section heading reaches the section drop',
    runDrop('item', R.secB) === 'section:secB', runDrop('item', R.secB));
  check('a section drop reaches the section drop', runDrop('section', R.secB) === 'section:secB');
  check('a section dropped on anything else does nothing', runDrop('section', R.slide1) === '');
  check('a drop on nothing at all does nothing', runDrop('item', null) === '');
}

// ===========================================================================
// 6. How a drag starts
// ===========================================================================
console.log('\n6. A finger holds; a finger that moves is scrolling');

const downSrc = fn('_lcdPtrDown'), moveSrc = fn('_lcdPtrMove');
check('the pick-up and the move are in the source', !!downSrc && !!moveSrc);
check('a finger holds before it drags', /if \(_lcdPtr\.touch\) _lcdPtr\.holdTimer = setTimeout\(_lcdPtrArm, _LCD_HOLD_MS\);/.test(downSrc));
check('...for the same 380ms the Builder uses', has(/\n  var _LCD_HOLD_MS = 380;/));
check('a finger that moves first is left to scroll',
  /if \(_lcdPtr\.touch\) \{ if \(dx > 10 \|\| dy > 10\) _lcdPtrReset\(\); return; \}/.test(moveSrc));
check('a mouse arms past a small threshold, as draggable did',
  /if \(dx > 5 \|\| dy > 5\) _lcdPtrArm\(\);/.test(moveSrc));
check('a second finger does not start a second drag', /if \(_lcdPtr\) return;/.test(downSrc));
check('a right-click does not start one either', /if \(e\.pointerType === 'mouse' && e\.button !== 0\) return;/.test(downSrc));
check('the page does not scroll under an armed drag', /if \(e\.cancelable\) e\.preventDefault\(\);/.test(moveSrc));
// Chrome decides at touchstart whether a touch may be cancelled, so the
// blocking listener has to be on the row before the touch -- not added when
// the drag arms (gotcha 85 learnt this in the Builder).
check('...and the blocking touchmove is bound per row, before the touch',
  has(/row\.addEventListener\('touchmove', function\(e\) \{\r?\n\s*if \(_lcdPtr && _lcdPtr\.on && e\.cancelable\) e\.preventDefault\(\);\r?\n\s*\}, \{ passive: false \}\);/));
// ...and NOTHING stands between marking the row and binding it. A guard that
// skips the bind until a drag is armed is the same bug in a nicer coat: by
// then the touch has started and Chrome has already decided it is a scroll.
check('...with nothing in between that could defer it',
  /row\.__lcdPtrTouch = true;\r?\n\s*row\.addEventListener\('touchmove'/.test(fn('_lcdWirePointerDrag')));
check('...and the rail is bound once, because it outlives a render',
  /if \(rail\.__lcdPtrBound\) return;\r?\n\s*rail\.__lcdPtrBound = true;/.test(fn('_lcdWirePointerDrag')));
check('a drag that ends on a row does not also count as a tap on it',
  /_lcdPtrUpAt = Date\.now\(\);/.test(fn('_lcdPtrUp')) && /e\.preventDefault\(\); e\.stopPropagation\(\);/.test(fn('_lcdPtrEatClick')));
check('...which matters because a tap on the rail PROJECTS the slide',
  /rail\.addEventListener\('click', _lcdPtrEatClick, true\);/.test(fn('_lcdWirePointerDrag')));

// ===========================================================================
// 7. The browser's own drag is gone from the rail
// ===========================================================================
console.log('\n7. One drag system, not two');

check('the rail no longer sets draggable on its rows',
  !has(/row\.setAttribute\('draggable', 'true'\);/) && !has(/hdr\.setAttribute\('draggable', 'true'\);/));
// Two of the four set it in MARKUP, not with setAttribute, so a check that
// only looks for setAttribute passes while the attribute is still there --
// which is how 24 item headings kept the browser's drag after the first pass.
check('...nor in the markup of a part badge', !has(/<div class="lcd-rail-part" draggable="true"/));
check('...nor in the markup of a subsection heading',
  !/draggable="true"/.test(fn('_lcdBuildItemGroupRow')) &&
  !has(/\(_drag \? ' draggable="true" data-item-kind=/));
check('the native listeners are off the rows',
  !has(/row\.addEventListener\('dragstart'/) && !has(/hdr\.addEventListener\('dragstart'/));
check('...and off the rail itself', !has(/rail\.addEventListener\('dragover', _lcdItemRailOver\);/));
check('but the handlers they used to call are still there, because the pointer layer calls them',
  !!fn('lcdRailDrop') && !!fn('_lcdRunDrop') && !!fn('_lcdItemRailDrop') && !!fn('lcdSectionDrop') &&
  !!fn('lcdRailDragOver') && !!fn('_lcdItemRailOver'));
// Per FUNCTION, not over the whole source: four wire functions add the same
// class, so a global match stays true when one of them stops adding it.
['_lcdWireRailDrag', '_lcdWirePartDrag', '_lcdWireItemDrag', '_lcdWireSectionDrag'].forEach(function(name) {
  check(name + ' marks its own rows as handles',
    /classList\.add\('lcd-rail-movable'\)/.test(fn(name)), fn(name) ? 'no mark' : 'function not found');
});
check('the grab cursor hangs on the class now, not the attribute',
  has(/\.lcd-rail-section-header\.lcd-rail-movable \{ cursor: grab; \}/) &&
  !has(/\.lcd-rail-slide-row\[draggable="true"\]/));
// The media tray drops onto the rail with the BROWSER's drag and drop, on
// #woWorshipOrder's own listeners, and stands down while a rail drag runs.
// Taking the rail's own native listeners off must not have touched that.
check('dropping media onto a slide still works, and still stands down mid-drag',
  /if \(_lcdRailDragging\(\)\) return;/.test(fn('_lcdSetupMediaDropZone')));
check('...and the guard still sees a pointer drag, because it sets the same state',
  /_lcdDragSectionId \|\|/.test(fn('_lcdRailDragging')) && /_lcdDragItem \|\| _lcdDragRunId/.test(fn('_lcdRailDragging')) &&
  /lcdRailDragStart\(ev, el\.id\)/.test(fn('_lcdPtrArm')));

// ===========================================================================
// 8. What it looks like
// ===========================================================================
console.log('\n8. Highlighted, and the rest darkened');

const skinSrc = fn('_lcdPtrSkin');
check('the held row is lifted and the rows it owns come with it',
  /el\.classList\.add\(i === 0 \? 'lcd-rail-lift' : 'lcd-rail-lift-kin'\)/.test(skinSrc));
check('the background is darkened by a scrim, not by fading the console',
  /sc\.id = 'lcdRailScrim'/.test(skinSrc) && has(/#lcdRailScrim \{\r?\n\s*position: fixed; inset: 0;/));
check('...and the rail is raised above it, so what is being moved stays lit',
  has(/body\.lcd-rail-dragging #woWorshipOrder \{ z-index: 901; \}/));
check('the chip says what is in hand', /lcd-drag-chip-kind/.test(fn('_lcdPtrChip')));
// Measured on a phone: a finger arms by holding STILL, so drawing the chip on
// the first move left nothing saying what had been picked up.
check('...from the moment it is picked up, not the first move',
  /_lcdPtrChip\(\);/.test(fn('_lcdPtrArm')));
check('...and its name is the row\'s own, not the row\'s text with its count badge in it',
  /\.lcd-rail-item-group-name, \.lcd-rail-section-title, \.lcd-rail-part-name/.test(fn('_lcdPtrName')));
check('...beside the pointer, never under it',
  /chip\.style\.left = Math\.min\(window\.innerWidth - chip\.offsetWidth - 8, _lcdPtr\.x \+ 16\)/.test(fn('_lcdPtrChip')) &&
  has(/#lcdDragChip \{[^}]*pointer-events: none;/));
check('...and its name is escaped, since a section is named by a person (gotcha 47)',
  /escapeHtml\(_lcdPtrName\(/.test(fn('_lcdPtrChip')));
check('a section being hovered into says so across the whole heading',
  /hdr\.classList\.add\('lcd-rail-sec-target'\)/.test(fn('_lcdPtrSecTarget')));
check('reduced motion takes the movement off', has(/#lcdRailScrim \{ transition: none; \}/));
check('the skin is cleared on a cancelled drag too',
  /_lcdPtrSkin\(false\)/.test(fn('_lcdPtrCancel')) && /_lcdPtrSkin\(false\)/.test(fn('_lcdPtrReset')));
check('the rail edge scrolls, so a long order can be crossed in one drag',
  /sc\.scrollTop -= Math\.max\(6/.test(fn('_lcdPtrEdge')));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
}
process.exit(failed ? 1 : 0);
