#!/usr/bin/env node
//
// A banner for EVERY change from another device, and one liturgist per part.
// ===========================================================================
//
// From the operator (2026-12-17), after seeing the multi-device sync of #635
// working: "make every change show the banner. Also make sure we don't get
// clashes and overwriting of input from other users."
//
// Asked about the one case that reverses -- on 2026-11-11 they chose that a
// correction from another device reach the projector screen AT ONCE, mid
// service -- they kept it for the live slide alone: "banner everywhere,
// except the live slide". And asked how the Liturgy Builder should behave
// when two people type the same part: "lock the part, like the rest of the
// app", which is what the Songbook (a song) and the LCD (a slide) already do.
//
// WHAT THIS CHECKS, AND HOW
//
// The split and the lock predicates are pure, so they are RUN rather than
// matched: a wrong answer here is silent, and shows up as somebody's words
// disappearing a week later. The wiring that cannot be run -- which list goes
// to the banner, where the claim sits in the input handler -- is matched
// against STATEMENTS, never against a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/sync-banner-lock-harness.js [file] [--expect-broken]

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
  else { failed++; console.log('  FAIL ' + label + (detail ? '\n       ' + detail : '')); }
}

// ===========================================================================
// 1. Which ids belong to the slide on the wall
// ===========================================================================
console.log('\n1. The live slide\'s own ids (run)');

const splitSrc = fn('_orderSyncLiveSplit');
check('_orderSyncLiveSplit is in the source', !!splitSrc);
if (splitSrc) {
  const split = new Function(splitSrc + 'return _orderSyncLiveSplit;')();
  // domKey is what _orderSyncLocate answers with and what
  // _orderSyncSelectedKey reads off the selected box -- the same fact.
  const locate = id => ({ a: { domKey: 'doc_1' }, b: { domKey: 'doc_2' },
                          c: { domKey: '' } }[id] || null);

  let r = split(['a', 'b'], 'doc_1', locate);
  check('the live item\'s id is applied, the rest wait',
    JSON.stringify(r) === JSON.stringify({ live: ['a'], rest: ['b'] }), JSON.stringify(r));

  // Nothing on the wall: the exception does not apply, so everything waits.
  r = split(['a', 'b'], '', locate);
  check('nothing on air means nothing is applied',
    r.live.length === 0 && r.rest.length === 2, JSON.stringify(r));

  // An id the screen cannot place is not the live slide, whatever it is.
  r = split(['zz'], 'doc_1', () => null);
  check('an id the screen cannot place waits', r.live.length === 0 && r.rest[0] === 'zz');

  // A locate with an EMPTY domKey must not match an empty liveKey by accident.
  r = split(['c'], '', locate);
  check('an empty key matches nothing', r.live.length === 0);

  r = split(null, 'doc_1', locate);
  check('no ids at all is not an error', r.live.length === 0 && r.rest.length === 0);
}

const onAir = fn('_orderSyncOnAirKey');
check('_orderSyncOnAirKey is in the source', !!onAir);
check('...and it is the SELECTED slide, only while something is on the wall',
  /_lcdOnAir\(\)/.test(onAir) && /_orderSyncSelectedKey\(\)/.test(onAir));
// typeof, as the rest of the tick does: these live in one script block today,
// and a bare call would throw every tick if anyone ever split them.
check('...asked the way the rest of the tick asks it',
  /typeof _lcdOnAir === 'function'/.test(onAir));

const onAirSec = fn('_orderSyncOnAirSection');
check('_orderSyncOnAirSection reads the container, not data-section',
  /id\$="-boxes"/.test(onAirSec) && !/getAttribute\('data-section'\)/.test(onAirSec),
  onAirSec.slice(0, 120));

// ===========================================================================
// 2. What the tick does with them
// ===========================================================================
console.log('\n2. Everything else raises the banner');

const tick = fn('_orderSyncTick') || '';
check('the tick works out the live slide before anything else',
  /var liveKey = _orderSyncOnAirKey\(\);/.test(tick) &&
  /var eSplit  = _orderSyncLiveSplit\(edited, liveKey, _orderSyncLocate\);/.test(tick));
// Only EDITED ids, and only the live ones. An addition has no slide on the
// wall yet; a removal there would blank it; a move is a position.
check('only the live slide\'s edits are applied, and nothing else',
  /_orderSyncApplyDelta\(res\.items, \[\], \[\], eSplit\.live, \[\]\)/.test(tick));
check('...and only when there are any', /if \(eSplit\.live\.length\) \{/.test(tick));
// A BACKGROUND is the one thing that no longer waits behind the banner.
// The operator asked for it on 2027-01-02 -- "it will instantly change the
// background without reloading" -- and it is safe where words are not: it
// cannot destroy a line somebody is typing, and _orderSyncAdoptBgs leaves
// alone any section changed here and not yet saved. Everything else still
// keeps the rule this harness was written for.
check('every changed section\'s background is taken, not just the live one',
  /var wantBg = tplD\.bgs\.slice\(\);/.test(tick) &&
  /_orderSyncAdoptBgs\(oid, tpl, wantBg\)/.test(tick));
// The applied branch used to return. It must not: what it could not take
// still has to be announced, in the same pass.
check('the applied branch no longer swallows the rest',
  /_orderSyncFlash\(_tgt\);\r?\n      \} else if \(tookBg\.length\) \{/.test(tick));
check('the banner is told what is LEFT, not what changed',
  /_orderSyncShowBanner\(added\.length, eSplit\.rest\.length, moved\.length, removed\.length, sig,/.test(tick));
check('...and the backgrounds it still has to mention are the untaken ones',
  /var restBg = tplD\.bgs\.filter\(function\s*\(x\) \{ return tookBg\.indexOf\(x\) === -1; \}\)/.test(tick) &&
  /var restD = \{ bgs: restBg, shape: tplD\.shape \};/.test(tick) &&
  /\n                           restD\);/.test(tick));
check('...and where it takes the reader is worked out from the rest too',
  /_orderSyncTargetFor\(res\.items, added, eSplit\.rest, moved, seen\)/.test(tick));
check('nothing left over clears the notice rather than raising an empty one',
  /!eSplit\.rest\.length && !restBg\.length && !tplD\.shape\) \{/.test(tick));

// The notice is still never drawn over a projection (gotcha 81): the page IS
// the output when the presenter overlay is up, so it waits for that to end --
// the tick keeps running while on air, so it comes up within one tick.
check('the notice is still kept off a projected screen',
  /if \(_orderSyncProjecting\(\)\) return;/.test(fn('_orderSyncShowBanner') || ''));

// ===========================================================================
// 3. One part, named the same from either side
// ===========================================================================
console.log('\n3. The part key (run)');

const keySrc = fn('_edPartKey') + fn('_edPartKeyFromBox') + fn('_edSlicePrefix') +
               fn('edIsPrefixLockedByOther') + fn('edPartHeldByOther') + fn('edIsLockedByOther');
check('the part-key helpers are in the source',
  !!fn('_edPartKey') && !!fn('_edPartKeyFromBox') && !!fn('edPartHeldByOther'));
if (fn('_edPartKey') && fn('edPartHeldByOther')) {
  const locks = {};
  const env = new Function('_edLocks', 'ED_LOCK_TTL',
    keySrc + 'return { partKey: _edPartKey, fromBox: _edPartKeyFromBox, ' +
    'slice: _edSlicePrefix, held: edPartHeldByOther, prefix: edIsPrefixLockedByOther };'
  )(locks, 8000);

  const key = env.partKey('wo-section-sp0', '', 'doc_1');
  check('a part is its section, its song and its liturgy source',
    key === 'part:wo-section-sp0||doc_1', key);

  // The LCD builds its slide key from the same three attributes, so a box of
  // that part must answer the same part key -- or the two lock each other out
  // of nothing, which looks protected and is not.
  const box = { getAttribute: a => ({ 'data-section': 'wo-section-sp0',
                                      'data-song-id': '', 'data-liturgy-id': 'doc_1' }[a]) };
  check('...and a slide box of that part answers the same key',
    env.fromBox(box) === key, env.fromBox(box));
  check('a box that is not there answers nothing', env.fromBox(null) === '');

  // _edSlideKey is the part key plus '|<index>', so this prefix finds a slide
  // of the part held in the console.
  const slideKeyOfThatPart = 'lcd:wo-section-sp0||doc_1|3';
  check('the slide prefix is the part key, re-pointed at lcd:',
    slideKeyOfThatPart.indexOf(env.slice(key)) === 0, env.slice(key));

  check('a free part is held by nobody', env.held(key) === false);
  locks[key] = { at: Date.now(), owner: 'them' };
  check('...the part\'s own key is seen', env.held(key) === true);
  delete locks[key];
  locks[slideKeyOfThatPart] = { at: Date.now(), owner: 'them' };
  check('...and so is one of its slides, held in the console', env.held(key) === true);
  // A slide of ANOTHER part must not read as this one held.
  delete locks[slideKeyOfThatPart];
  locks['lcd:wo-section-sp0||doc_2|0'] = { at: Date.now(), owner: 'them' };
  check('...but a slide of another part is not this part', env.held(key) === false);
  // An expired lock is nobody holding it.
  delete locks['lcd:wo-section-sp0||doc_2|0'];
  locks[slideKeyOfThatPart] = { at: Date.now() - 60000, owner: 'them' };
  check('a lock nobody has refreshed has lapsed', env.held(key) === false);
  check('nothing is never held', env.held('') === false);
}

// ===========================================================================
// 4. The Liturgy Builder holds the part it is typing in
// ===========================================================================
console.log('\n4. One liturgist per part (run)');

const pkOf = fn('_lbdPartKeyOf');
check('_lbdPartKeyOf is in the source', !!pkOf);
if (pkOf && fn('_edPartKey')) {
  const items = { 'ord__liturgy_doc_1_sec0': { id: 'ord__liturgy_doc_1_sec0', sourceId: 'doc_1' },
                  'ord__text_9': { id: 'ord__text_9' } };
  const env = new Function('_lbdItem',
    fn('_edPartKey') + pkOf + 'return _lbdPartKeyOf;')(id => items[id]);
  check('a song part is keyed by its entry, as the LCD keys its box',
    env({ sec: 's1', song: 'wo-song-7', item: '' }) === 'part:s1|wo-song-7|');
  // The LCD's data-liturgy-id is the SOURCE id (gotcha 170), so the builder
  // has to send the source, not the order item id.
  check('a liturgy part is keyed by its SOURCE, not its row id',
    env({ sec: 'sec0', song: '', item: 'ord__liturgy_doc_1_sec0' }) === 'part:sec0||doc_1');
  check('...and a part with no source falls back to its own id',
    env({ sec: 'sec0', song: '', item: 'ord__text_9' }) === 'part:sec0||ord__text_9');
  check('nothing to key is no key', env({ sec: 's', song: '', item: '' }) === '' && env(null) === '');
}

const holdSrc = fn('_lbdHoldPart');
check('_lbdHoldPart is in the source', !!holdSrc);
if (holdSrc && pkOf) {
  function build(heldByOther, claimOk) {
    const calls = { claimed: [], released: [], refused: 0, marked: 0 };
    const env = new Function(
      '_LBD_LOCK_FIELDS', '_lbdPartKeyOf', 'edPartHeldByOther', 'edTryClaim',
      '_lbdLetGoPart', '_lbdPartRefused', '_lbdMarkParts', 'calls',
      'var _lbdHeld = "";' + holdSrc +
      'return { hold: _lbdHoldPart, held: function() { return _lbdHeld; } };'
    )({ slide: 1, 'content-text': 1 },
      c => (c && c.item) ? 'part:' + c.item : '',
      () => heldByOther,
      k => { if (!claimOk) return false; calls.claimed.push(k); return true; },
      () => { calls.released.push(1); },
      () => { calls.refused++; },
      () => { calls.marked++; },
      calls);
    return { env, calls };
  }
  let b = build(false, true);
  check('typing in a free part takes it',
    b.env.hold({}, { item: 'p1' }, 'slide') === true && b.calls.claimed[0] === 'part:p1');
  check('...and the part is marked as this device\'s', b.calls.marked > 0);

  // The cursor moving between the slides OF ONE PART must not re-claim.
  const before = b.calls.claimed.length;
  b.env.hold({}, { item: 'p1' }, 'slide');
  check('moving between that part\'s slides does not claim again',
    b.calls.claimed.length === before);

  b = build(true, true);
  check('a part somebody else has is refused',
    b.env.hold({}, { item: 'p1' }, 'slide') === false && b.calls.refused === 1);
  check('...and nothing is claimed for it', b.calls.claimed.length === 0);

  b = build(false, false);
  check('a claim that loses the race is refused too',
    b.env.hold({}, { item: 'p1' }, 'slide') === false && b.calls.refused === 1);

  // A note, a title or a search box is nobody else's words to lose.
  b = build(true, true);
  check('only the words are locked, not notes or titles',
    b.env.hold({}, { item: 'p1' }, 'song-notes') === true &&
    b.env.hold({}, { item: 'p1' }, 'item-title') === true &&
    b.calls.refused === 0);
  check('a part with no key of its own is never blocked',
    build(true, true).env.hold({}, { sec: 's' }, 'slide') === true);
}

// ===========================================================================
// 5. Where it is wired in
// ===========================================================================
console.log('\n5. Every way in');

const onInput = fn('_lbdOnInput') || '';
// Before anything is written to the order: the keystroke has already landed
// in the DOM, so a refusal has to undo it rather than merely stop the save.
check('the part is taken before the builder writes a keystroke',
  /if \(!_lbdHoldPart\(el, c, f\)\) return;/.test(onInput) &&
  onInput.indexOf('_lbdHoldPart') < onInput.indexOf("f === 'svc-notes'"));

const refused = fn('_lbdPartRefused') || '';
check('a refused keystroke is undone, not left on the page',
  /lbdRender\(\);/.test(refused) && /el\.blur\(\)/.test(refused));
check('...and the person is told why', /showToast\(/.test(refused));

const onOut = fn('_lbdOnFocusOut') || '';
check('the part is let go only when the cursor really leaves it',
  /_lbdPartKeyOf\(_lbdCtx\(a\)\) === _lbdHeld/.test(onOut) &&
  /if \(!still\) _lbdLetGoPart\(\);/.test(onOut));
check('leaving the builder lets the part go',
  /if \(!on\) \{\r?\n      _lbdLetGoPart\(\);/.test(fn('_lbdSetActive') || ''));

check('every render marks the parts somebody else is in',
  /_lbdBindHeads\(host\);\r?\n    _lbdMarkParts\(\);/.test(fn('lbdRender') || ''));
// A lock arriving must grey the part at once, not at the next render.
check('...and so does a lock arriving from another device',
  /typeof _lbdMarkParts === 'function'\) _lbdMarkParts\(\);/.test(fn('_edApplyLockUI') || ''));

const mark = fn('_lbdMarkParts') || '';
// The page is <article class="lbw-page"> with no id: asking for one returned
// early every time and nothing was ever marked.
check('the mark looks the parts up under the builder, which exists',
  /\$\('woLiturgyBuilder'\)/.test(mark) && !/getElementById\('lbwPage'\)/.test(mark));
check('...and takes the caret away, so the lock is not only a picture of one',
  /setAttribute\('contenteditable', 'false'\)/.test(mark) && /el\.blur\(\)/.test(mark));
check('...and gives it back when they let go',
  /el\.setAttribute\('contenteditable', el\.getAttribute\('data-lbd-ce'\)\)/.test(mark));

// The console must see a part the builder holds, or one person can type in
// each and the last save wins -- the very thing this closes.
check('the LCD\'s slide editor respects a part held in the builder',
  /if \(edIsLockedByOther\(_edPartKeyFromBox\(box\)\)\) \{/.test(fn('editSlideBox') || ''));
check('...and so does its first keystroke',
  /var _edPart = _edPartKey\(_lcdActiveSlide\.sectionId, _lcdActiveSlide\.songId, _lcdActiveSlide\.liturgyId\);/.test(SRC) &&
  /edIsLockedByOther\(_edPart\) \|\| !edTryClaim\(_edKey, 'editing this slide'\)/.test(SRC));

check('a held part says so on the page', has(/\.lbw-el\.is-ed-other::after \{/));
check('...and the one this device holds is marked differently',
  has(/\.lbw-el\.is-ed-mine \{/));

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
