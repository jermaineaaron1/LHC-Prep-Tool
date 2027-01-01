#!/usr/bin/env node
//
// The LCD console stopped spinning while a slide was being edited.
// ===========================================================================
//
// From the operator (2027-01-02), on the 31 Dec order: editing a slide's font
// "blinks violently and then reverts back to the original font size", and
// adding a slide after a PowerPoint made the "editing" badge "violently
// shake and I can't select on anything else until the system reverts".
//
// THE LOOP, measured in the browser on that order before anything changed:
//
//   _lcdRenderCompactRail()
//     -> edRefreshLockUI()
//          clears every marked element   <- a real class change on a
//          then re-applies every mark       .wo-slide-box inside
//                                           #woWorshipOrder
//     -> the rail's own MutationObserver watches that subtree for class
//        changes, excluding only #lcdCompactRail and #lcdScheduleHeader
//     -> 120ms later it renders again -> ... for as long as the lock is held
//
// ~5,000 rail mutations every 5 seconds, about six renders a second, the
// badges flickering and nothing else clickable. 0 after the fix, with the
// badge still correct.
//
// TWO CHANGES, and the harness checks them separately because they guard
// different things:
//
//  1. edRefreshLockUI applies FIRST and then clears only what is no longer
//     marked. _edMark already returns early when an element's state has not
//     changed, so an unchanged box is not written to at all. That is the
//     root: the lock UI should not rewrite the DOM when nothing has changed.
//
//  2. _lcdRenderCompactRail throws away the mutation records its own render
//     made. The observer's exemption list had already been outgrown once --
//     it names the two places the render was known to write, and the lock
//     badges were added later. A list of exceptions has to be kept in step
//     with every writer for ever; taking the records says it once.
//
// WHAT THIS CHECKS, AND HOW
//
// The mark bookkeeping is run against a stand-in DOM that records every
// class write, because "does this write when nothing changed" is exactly the
// question, and no amount of reading the source answers it. The wiring that
// cannot be run is matched against STATEMENTS, never a word a comment might
// also use (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/lcd-edit-loop-harness.js [file] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const fnSrc = name => {
  const m = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  return m ? m[0] : '';
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail === undefined ? '' : '  -> ' + JSON.stringify(detail))); }
}
function section(t) { console.log('\n' + t); }

// ---------------------------------------------------------------------------
// A stand-in element that records every class write, including the no-ops a
// real DOMTokenList would not report. The whole bug is a pair of writes that
// need not have happened, so the count is the measurement.
// ---------------------------------------------------------------------------
function makeEl(tag, cls) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    _cls: new Set(String(cls || '').split(' ').filter(Boolean)),
    writes: 0,          // every add/remove/toggle call that CHANGED something
    calls: 0,           // every call, changed or not
    children: [],
    parentNode: null,
  };
  el.classList = {
    contains: c => el._cls.has(c),
    add(c) { el.calls++; if (!el._cls.has(c)) { el._cls.add(c); el.writes++; } },
    remove(c) { el.calls++; if (el._cls.has(c)) { el._cls.delete(c); el.writes++; } },
    toggle(c, force) {
      el.calls++;
      const want = force === undefined ? !el._cls.has(c) : !!force;
      if (want === el._cls.has(c)) return want;
      if (want) el._cls.add(c); else el._cls.delete(c);
      el.writes++;
      return want;
    },
  };
  el.appendChild = n => { n.parentNode = el; el.children.push(n); return n; };
  el.removeChild = n => {
    const i = el.children.indexOf(n);
    if (i >= 0) el.children.splice(i, 1);
    n.parentNode = null;
    return n;
  };
  el.querySelector = () => null;
  Object.defineProperty(el, 'className', { get: () => [...el._cls].join(' ') });
  return el;
}

// ---------------------------------------------------------------------------
// The real _edMark and edRefreshLockUI, over a scripted _edApplyLockUI: what
// matters is the order of the two (apply, then clear what is left), not what
// the apply walks.
// ---------------------------------------------------------------------------
function build(opts) {
  const o = opts || {};
  const src = fnSrc('_edMark') + '\n' + fnSrc('edRefreshLockUI');
  if (!/function _edMark/.test(src) || !/function edRefreshLockUI/.test(src)) return null;
  const sandbox = {
    _edMarkedEls: [],
    _edMarkRound: 0,
    document: {
      createElement: t => {
        const e = makeEl(t);
        Object.defineProperty(e, 'innerHTML', { set(v) { e._html = v; }, get() { return e._html || ''; } });
        return e;
      },
    },
    // scripted: mark exactly the elements the caller says are held now
    plan: o.plan || [],
    _sbmMarkEditTile() {},
    _lbdMarkParts() {},
  };
  const body =
    src +
    '\nfunction _edApplyLockUI() {' +
    '  plan.forEach(function(p) { _edMark(p.el, p.state, null, p.text); });' +
    '}' +
    '\nreturn { edRefreshLockUI: edRefreshLockUI, _edMark: _edMark, plan: plan,' +
    '         marked: function(){ return _edMarkedEls; } };';
  const keys = Object.keys(sandbox);
  const f = new Function(...keys, body);
  return f(...keys.map(k => sandbox[k]));
}

section('The source is there to run');
const markSrc = fnSrc('_edMark');
const refreshSrc = fnSrc('edRefreshLockUI');
check('_edMark is in the source', !!markSrc);
check('edRefreshLockUI is in the source', !!refreshSrc);

section('A mark that has not changed is not written again');
{
  const box = makeEl('div', 'wo-slide-box');
  const env = build({ plan: [{ el: box, state: 'mine', text: 'You are editing' }] });
  check('the sandbox built', !!env);
  if (env) {
    env.edRefreshLockUI();                       // first paint
    const afterFirst = { writes: box.writes, cls: box.className };
    box.writes = 0; box.calls = 0;
    env.edRefreshLockUI();                       // the next render, nothing changed
    env.edRefreshLockUI();                       // and the one after that
    check('the first paint marks it', /ed-editing/.test(afterFirst.cls), afterFirst);
    check('...and two more renders write NOTHING to it', box.writes === 0, box.writes);
    // The call count matters too: a no-op classList.toggle fires no mutation
    // record, but _edMark's own early return is what keeps it cheap.
    check('...and do not even reach its classList', box.calls === 0, box.calls);
    check('it is still marked', /ed-editing/.test(box.className));
    check('...and still in the bookkeeping list once',
      env.marked().filter(e => e === box).length === 1, env.marked().length);
  }
}

section('A mark that is no longer held IS cleared');
{
  const box = makeEl('div', 'wo-slide-box');
  const env = build({ plan: [{ el: box, state: 'mine', text: 'You are editing' }] });
  if (env) {
    env.edRefreshLockUI();
    check('marked to begin with', /ed-editing/.test(box.className));
    check('the badge was added', box.children.length === 1, box.children.length);
    env.plan.length = 0;                        // the lock went
    env.edRefreshLockUI();
    check('the class is taken off', !/ed-editing/.test(box.className), box.className);
    check('...and the badge with it', box.children.length === 0, box.children.length);
    check('...and it leaves the bookkeeping list', env.marked().indexOf(box) === -1, env.marked().length);
  }
}

section('An element detached by a re-render is cleared, not left with a badge');
{
  // The case the old clear-everything existed for: a rail row that the render
  // has replaced. _edApplyLockUI never visits it again, so only the sweep at
  // the end of edRefreshLockUI can clear it.
  const gone = makeEl('div', 'lcd-rail-slide-row');
  const fresh = makeEl('div', 'lcd-rail-slide-row');
  const env = build({ plan: [{ el: gone, state: 'mine', text: 'Editing' }] });
  if (env) {
    env.edRefreshLockUI();
    check('the old row is marked', /ed-editing/.test(gone.className));
    env.plan.length = 0;
    env.plan.push({ el: fresh, state: 'mine', text: 'Editing' });
    env.edRefreshLockUI();
    check('the new row is marked', /ed-editing/.test(fresh.className));
    check('...and the replaced one is cleared', !/ed-editing/.test(gone.className), gone.className);
    check('...and does not keep a badge nothing could clear', gone.children.length === 0, gone.children.length);
  }
}

section('A state that really changes is still written');
{
  const box = makeEl('div', 'wo-slide-box');
  const env = build({ plan: [{ el: box, state: 'mine', text: 'You are editing' }] });
  if (env) {
    env.edRefreshLockUI();
    box.writes = 0;
    env.plan[0].state = 'other';
    env.plan[0].text = 'Someone is editing';
    env.edRefreshLockUI();
    check('mine -> other is written', box.writes > 0, box.writes);
    check('...as the locked class', /ed-locked/.test(box.className));
    check('...and not still as mine', !/ed-editing/.test(box.className), box.className);
  }
}

section('edRefreshLockUI applies before it clears');
{
  // Order is the whole fix: clearing first is what wrote twice per render.
  const i = refreshSrc.indexOf('_edApplyLockUI()');
  const j = refreshSrc.indexOf('prev.forEach');
  check('_edApplyLockUI is called', i > -1);
  check('prev is swept', j > -1);
  check('...and the apply comes first', i > -1 && j > -1 && i < j, { apply: i, sweep: j });
  check('it no longer empties the list up front',
    !/_edMarkedEls\.length = 0;/.test(refreshSrc));
  check('the sweep skips anything the apply visited this round',
    /el\._edRound === round\) return;/.test(refreshSrc));
  check('...and the round is taken before the apply runs',
    refreshSrc.indexOf('++_edMarkRound') > -1 &&
    refreshSrc.indexOf('++_edMarkRound') < refreshSrc.indexOf('_edApplyLockUI()'));
  check('_edMark stamps the round even when it changes nothing',
    markSrc.indexOf('_edRound = _edMarkRound') > -1 &&
    markSrc.indexOf('_edRound = _edMarkRound') < markSrc.indexOf("=== state) return;"));
  check('...so membership of the list is no longer mistaken for being held',
    !/_edMarkedEls\.indexOf\(el\) !== -1\) return;/.test(refreshSrc));
  check('...and clears the rest through _edMark, so the bookkeeping stays true',
    /_edMark\(el, ''\);/.test(refreshSrc));
}

section('The rail render throws away its own mutation records');
{
  const wrapper = fnSrc('_lcdRenderCompactRail');
  const body = fnSrc('_lcdRenderCompactRailBody');
  // Matched exactly, not merely "the name appears": the call has to be
  // unconditional, or the rail quietly stops being drawn at all.
  check('the render is a wrapper that always calls the body',
    /try \{ _lcdRenderCompactRailBody\(\); \}/.test(wrapper), wrapper.slice(0, 90));
  check('...with the body kept whole', /root\.querySelectorAll\('\.wo-worship-section'\)/.test(body));
  check('it takes the records', /_lcdRailObserver\.takeRecords\(\)/.test(wrapper));
  check('...in a finally, so an early return cannot skip it', /finally \{/.test(wrapper));
  check('...guarded, in case the observer was never set up', /if \(_lcdRailObserver\)/.test(wrapper));
  check('every caller still calls the same name',
    (SRC.match(/_lcdRenderCompactRail\(\)/g) || []).length > 20);
  // The body must still do the work the loop was made of, or this would be a
  // fix that simply stopped rendering.
  check('the body still refreshes the lock UI', /edRefreshLockUI\(\)/.test(body));
  check('the body still upgrades the banners', /_upgradeScriptureBanners\(root\)/.test(body));
}

section('The observer still does its job');
{
  const obs = SRC.match(/_lcdRailObserver = new MutationObserver[^]*?\}\);/);
  const text = obs ? obs[0] : '';
  check('the observer is still there', !!text);
  check('...still watching the schedule for class changes',
    /attributeFilter: \['class'\]/.test(SRC));
  check('...and still debounces rather than rendering inline',
    /setTimeout\(_lcdRenderCompactRail, 120\)/.test(SRC));
}

console.log('\n================================');
const total = passed + failed;
if (EXPECT_BROKEN) {
  console.log(failed ? 'EXPECTED FAIL: ' + failed + ' of ' + total + ' failed, as it should on pre-fix source'
                     : 'UNEXPECTED: everything passed on source that should be broken');
  process.exit(failed ? 0 : 1);
}
console.log(passed + '/' + total + ' checks passed');
process.exit(failed ? 1 : 0);
