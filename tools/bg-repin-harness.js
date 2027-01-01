'use strict';
// Regression harness for the per-slide background re-pinning in LCD Projection.
//
// WHY THIS EXISTS
// `orders.template.sectionBackgrounds` is keyed by section id then by *local
// slide index*. Because the key is positional, any insert, delete or reorder
// renumbers every slide after the change point, and a path that mutates slides
// without re-pinning silently moves backgrounds onto the wrong slides. That is
// a data bug you cannot see on screen -- the DOM still looks right -- so it
// needs a test rather than an eyeball.
//
// HOW IT WORKS
// It does not reimplement the functions. It slices their REAL source text out
// of Index.html by brace balance and executes that text against tools/minidom.js
// with the module-level dependencies stubbed. So the code under test is the
// shipped code; if someone edits these functions, this runs the edited version.
//
// USAGE
//   node tools/bg-repin-harness.js                  # checks ../Index.html
//   node tools/bg-repin-harness.js path/to/file.html
//   node tools/bg-repin-harness.js <file> --expect-broken
//
// --expect-broken is the negative control: it asserts the fix is ABSENT and is
// meant to be pointed at pre-fix source (e.g. `git show <rev>:Index.html > x`).
// A harness that passes on broken code proves nothing, so if you extend this,
// keep checking that it still fails without the fix.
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

const lines = fs.readFileSync(INDEX, 'utf8').split('\n');

// Slice a top-level `  function NAME(` out of the WO IIFE by brace balance.
function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
  if (startIdx < 0) throw new Error('function not found in ' + path.basename(INDEX) + ': ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i]);
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return { text: out.join('\n'), line: startIdx + 1 };
  }
  throw new Error('unbalanced braces while extracting: ' + name);
}

const NAMES = ['_lcdCaptureSectionBgs', '_lcdRestoreSectionBgs',
               'removeLiturgyFromSection', 'removeSongFromSection'];
const fns = {};
for (const n of NAMES) fns[n] = extractFn(n);
// The item-and-place helper the capture uses since 2026-11-13 (gotcha 94); absent before.
let bgItemHelper = ''; try { bgItemHelper = (extractFn('_lcdBgItemOf') || {}).text || ''; } catch (e) { bgItemHelper = ''; }

console.log('Extracted from ' + path.basename(INDEX) + ':');
for (const n of NAMES) console.log('  ' + n + ' @ line ' + fns[n].line);

for (const n of ['removeLiturgyFromSection', 'removeSongFromSection']) {
  const t = fns[n].text;
  for (const need of ['_lcdPushUndo()', '_lcdCaptureSectionBgs(', '_lcdRestoreSectionBgs(']) {
    const has = t.includes(need);
    if (!EXPECT_BROKEN && !has) throw new Error(n + ' is missing ' + need);
    if (EXPECT_BROKEN && has) throw new Error(n + ' unexpectedly already has ' + need);
  }
}
console.log(EXPECT_BROKEN
  ? '  (confirmed pre-fix: neither remove path has PushUndo/Capture/Restore)\n'
  : '  (both remove paths contain PushUndo + Capture + Restore)\n');

// Sandbox the extracted source runs inside. Every module-level dependency the
// functions reach for is stubbed here; add to this list if the functions grow.
function makeEnv() {
  const doc = makeDocument();
  const env = {
    document: doc,
    Array, Object, JSON, console,
    sectionBackgrounds: {},
    serviceSectionSongs: {},
    currentOrderData: { clearedSections: [] },
    // Set by the remove buttons to record that the operator, rather than a
    // failed collection, emptied a category. saveCurrentOrder reads it to
    // decide whether a save may clear a whole item type.
    _woUserClearedTypes: {},
    // Songs the operator took out of a section, so the next save does not
    // restore them from the previously-saved section.
    _woSongsTakenOutOfSections: {},
    // The master song list the collector reads first. Removing a song from a
    // section clears that entry's own sectionId as well as recording it above.
    songOrderSections: [],
    undoPushes: 0,
    saves: 0,
    toasts: [],
    $: id => doc.getElementById(id),
    showToast: (m) => env.toasts.push(m),
    autoSaveOrder: () => { env.saves++; },
    saveSlideBackgrounds: () => { env.saves++; },
    _lcdPushUndo: () => { env.undoPushes++; },
    getBackgroundForSlideInSection: (sid, i) => {
      const m = env.sectionBackgrounds[sid];
      return m && m[i] ? m[i] : null;
    },
    event: { stopPropagation() {} }
  };
  const body = bgItemHelper + '\n\n' + NAMES.map(n => fns[n].text).join('\n\n') +
    '\n; return { removeLiturgyFromSection, removeSongFromSection,' +
    ' _lcdCaptureSectionBgs, _lcdRestoreSectionBgs };';
  const keys = Object.keys(env);
  const api = new Function(...keys, body)(...keys.map(k => env[k]));
  return { env, api };
}

// Build one section containing the given groups, in order.
function buildSection(env, sectionId, groups) {
  const c = new El('div', 'wo-content-boxes', { id: sectionId + '-boxes' });
  env.document.root.appendChild(c);
  groups.forEach(g => {
    const idAttr = g.kind === 'liturgy' ? 'data-liturgy-id' : 'data-song-id';
    const bannerCls = g.kind === 'liturgy' ? 'wo-liturgy-banner-bar' : 'wo-song-banner';
    const banner = new El('div', bannerCls, { [idAttr]: g.id });
    c.appendChild(banner);
    g.banner = banner;
    for (let i = 0; i < g.slides; i++) {
      c.appendChild(new El('div', 'wo-slide-box' + (g.kind === 'liturgy' ? ' wo-liturgy-slide' : ''),
        { [idAttr]: g.id, 'data-section': sectionId }));
    }
    c.appendChild(new El('div', 'wo-add-slide-row', { [idAttr]: g.id }));
  });
  return c;
}

const results = [];
function check(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  const ok = a === e;
  results.push(ok);
  console.log((ok ? '  PASS  ' : '  FAIL  ') + label);
  if (!ok) console.log('          expected ' + e + '\n          actual   ' + a);
}

// 1 - the originally reported reproduction
console.log('Scenario 1 - remove the last liturgy item (owns slide index 5)');
{
  const { env, api } = makeEnv();
  const SID = 'sec1';
  const groups = [
    { kind: 'liturgy', id: 'litA', slides: 3 },
    { kind: 'liturgy', id: 'litB', slides: 2 },
    { kind: 'liturgy', id: 'litC', slides: 1 }
  ];
  const c = buildSection(env, SID, groups);
  env.sectionBackgrounds[SID] = { 2: 'bg-two.jpg', 5: 'bg-five.jpg' };

  check('precondition: 6 slides', c.querySelectorAll('.wo-slide-box').length, 6);
  api.removeLiturgyFromSection(groups[2].banner, SID, 'litC');
  check('5 slides remain', c.querySelectorAll('.wo-slide-box').length, 5);
  check('bg map re-pinned to {2}', env.sectionBackgrounds[SID], { 2: 'bg-two.jpg' });
  check('stale #5 entry gone', Object.keys(env.sectionBackgrounds[SID] || {}), ['2']);
  check('_lcdPushUndo called once', env.undoPushes, 1);
}

// 2 - middle removal shifts later slides down
console.log('\nScenario 2 - remove a middle liturgy group (indices shift down)');
{
  const { env, api } = makeEnv();
  const SID = 'sec2';
  const groups = [
    { kind: 'liturgy', id: 'litA', slides: 3 },
    { kind: 'liturgy', id: 'litB', slides: 2 },
    { kind: 'liturgy', id: 'litC', slides: 1 }
  ];
  const c = buildSection(env, SID, groups);
  env.sectionBackgrounds[SID] = { 2: 'bg-two.jpg', 5: 'bg-five.jpg' };

  api.removeLiturgyFromSection(groups[1].banner, SID, 'litB');
  check('4 slides remain', c.querySelectorAll('.wo-slide-box').length, 4);
  check('bg follows its slide 5->3', env.sectionBackgrounds[SID], { 2: 'bg-two.jpg', 3: 'bg-five.jpg' });
  check('_lcdPushUndo called once', env.undoPushes, 1);
}

// 3 - the song path has its own copy of this logic
console.log('\nScenario 3 - remove a middle SONG group (indices shift down)');
{
  const { env, api } = makeEnv();
  const SID = 'sec3';
  const groups = [
    { kind: 'song', id: 'songA', slides: 3 },
    { kind: 'song', id: 'songB', slides: 2 },
    { kind: 'song', id: 'songC', slides: 1 }
  ];
  const c = buildSection(env, SID, groups);
  env.sectionBackgrounds[SID] = { 2: 'bg-two.jpg', 5: 'bg-five.jpg' };
  env.serviceSectionSongs[SID] = [{ id: 'songA' }, { id: 'songB' }, { id: 'songC' }];

  api.removeSongFromSection(groups[1].banner, SID, 'songB');
  check('4 slides remain', c.querySelectorAll('.wo-slide-box').length, 4);
  check('bg follows its slide 5->3', env.sectionBackgrounds[SID], { 2: 'bg-two.jpg', 3: 'bg-five.jpg' });
  check('_lcdPushUndo called once', env.undoPushes, 1);
  check('song dropped from serviceSectionSongs',
    env.serviceSectionSongs[SID].map(s => s.id), ['songA', 'songC']);
}

// 4 - emptying a section must clear the key, not leave an empty object
console.log('\nScenario 4 - remove the only group (section empties, map cleared)');
{
  const { env, api } = makeEnv();
  const SID = 'sec4';
  const groups = [{ kind: 'liturgy', id: 'litOnly', slides: 3 }];
  const c = buildSection(env, SID, groups);
  env.sectionBackgrounds[SID] = { 0: 'a.jpg', 2: 'c.jpg' };

  api.removeLiturgyFromSection(groups[0].banner, SID, 'litOnly');
  check('0 slides remain', c.querySelectorAll('.wo-slide-box').length, 0);
  check('section key deleted entirely', env.sectionBackgrounds[SID], undefined);
  check('placeholder box restored', c.querySelectorAll('.wo-content-box').length, 1);
  check('clearedSections recorded', env.currentOrderData.clearedSections.length, 1);
}

// 5 - a section with no pins must not gain one
console.log('\nScenario 5 - section with no backgrounds stays absent from the map');
{
  const { env, api } = makeEnv();
  const SID = 'sec5';
  const groups = [
    { kind: 'liturgy', id: 'litA', slides: 2 },
    { kind: 'liturgy', id: 'litB', slides: 2 }
  ];
  buildSection(env, SID, groups);

  api.removeLiturgyFromSection(groups[0].banner, SID, 'litA');
  check('no section key created', Object.keys(env.sectionBackgrounds), []);
  check('_lcdPushUndo still called', env.undoPushes, 1);
}

// ---------------------------------------------------------------------------
// The INDICATOR reads the same positional key, and got it wrong
// ---------------------------------------------------------------------------
// Same subject as everything above: sectionBackgrounds is keyed by a slide's
// place in its section. updateSlideBgIndicators computed that place by
// counting only the boxes that HAVE a background button, and grouped them by
// the data-section attribute rather than by the section's own container.
//
// A reading's slides carry no button (_woScriptureGroupHtml builds none), so
// they took up no index and every LATER slide in that section painted a
// neighbour's background. Measured in the browser on the 24 Dec order before
// the fix: a background on the reading's FIRST slide lit the button of the
// slide AFTER the reading, which had none of its own.
//
// NOTE on the negative control: this file's --expect-broken flag is pinned to
// the much older re-pin fix above (it throws early if the remove paths already
// have PushUndo/Capture/Restore), so it cannot be used for this one. The
// control for this section is a PLAIN run against pre-fix source, which exits
// 1 with exactly these checks failing.
console.log('\nThe indicator reads a slide\'s own place, not the n-th button');

{
  const ind = extractFn('updateSlideBgIndicators');
  const doc = makeDocument();
  // minidom parses ".class" and "tag[attr=val]"; the function asks for
  // '#woWorshipOrder [id$="-boxes"]', so that one selector is answered here.
  const containers = [];
  doc.querySelectorAll = sel => {
    if (/\[id\$="-boxes"\]/.test(sel)) return containers;
    return doc.root.querySelectorAll(sel);
  };
  const env = {
    document: doc,
    Array, Object, JSON, console,
    sectionBackgrounds: {},
    savedBackgrounds: [],
    hasExplicitBackground: (sid, i) => !!(env.sectionBackgrounds[sid] && env.sectionBackgrounds[sid][i]),
    getBackgroundForSlideInSection: (sid, i) => {
      const m = env.sectionBackgrounds[sid];
      return m && m[i] ? m[i] : null;
    }
  };
  const keys = Object.keys(env);
  const paint = new Function(...keys, ind.text + '\n; return updateSlideBgIndicators;')(...keys.map(k => env[k]));

  // A section as the 24 Dec order has it: a seven-slide reading with no
  // background buttons, then one ordinary slide that has one.
  function section(id, pattern) {
    const c = new El('div', 'wo-content-boxes', { id: id + '-boxes' });
    doc.root.appendChild(c);
    containers.push(c);
    const btns = pattern.split('').map(ch => {
      const box = new El('div', 'wo-slide-box', { 'data-section': id });
      let btn = null;
      if (ch === 'B') { btn = new El('button', 'wo-slide-bg-btn', {}); box.appendChild(btn); }
      c.appendChild(box);
      return btn;
    });
    return btns;
  }

  const SEC = 'wo-section-reading';
  const btns = section(SEC, '-------B');
  const last = btns[7];

  env.sectionBackgrounds[SEC] = { 0: { type: 'solid', value: '#000000' } };
  paint();
  check('a background on the reading does NOT light the slide after it',
    last.classList.contains('has-bg'), false);
  check('...and that button says it has none', last.title, 'Set background for this slide');

  env.sectionBackgrounds[SEC] = { 7: { type: 'solid', value: '#123456' } };
  paint();
  check('a background on that slide DOES light it', last.classList.contains('has-bg'), true);
  check('...and it paints its own colour', last.style.background, '#123456');

  env.sectionBackgrounds[SEC] = {};
  paint();
  check('cleared, it goes dark again', last.classList.contains('has-bg'), false);

  // A section with no reading in it is unchanged by all this.
  const plain = section('wo-section-plain', 'BBB');
  env.sectionBackgrounds['wo-section-plain'] = { 1: { type: 'solid', value: '#abcdef' } };
  paint();
  check('in an ordinary section only the slide that has one lights up',
    plain.map(b => b.classList.contains('has-bg')), [false, true, false]);

  // Two sections are counted apart, which the data-section grouping did get
  // right -- it is kept right by walking each container.
  check('and the reading section is still correct beside it',
    btns[7].classList.contains('has-bg'), false);

  // A box with no data-section attribute at all: insertScriptureIntoBox
  // stamps none, and those used to be filed under one undefined key.
  const noAttr = new El('div', 'wo-content-boxes', { id: 'wo-section-noattr-boxes' });
  doc.root.appendChild(noAttr); containers.push(noAttr);
  const nb = [];
  for (let i = 0; i < 3; i++) {
    const box = new El('div', 'wo-slide-box', {});     // no data-section
    const btn = new El('button', 'wo-slide-bg-btn', {});
    box.appendChild(btn); noAttr.appendChild(box); nb.push(btn);
  }
  env.sectionBackgrounds['wo-section-noattr'] = { 2: { type: 'solid', value: '#ff0000' } };
  paint();
  check('a slide with no data-section is still placed by its container',
    nb.map(b => b.classList.contains('has-bg')), [false, false, true]);

  // A container whose id is only "-boxes" names no section. It is skipped
  // rather than keyed on the empty string, which would let one stray node
  // pick up whatever sectionBackgrounds[''] happened to hold.
  const nameless = new El('div', 'wo-content-boxes', { id: '-boxes' });
  doc.root.appendChild(nameless); containers.push(nameless);
  const strayBox = new El('div', 'wo-slide-box', {});
  const strayBtn = new El('button', 'wo-slide-bg-btn', {});
  strayBox.appendChild(strayBtn); nameless.appendChild(strayBox);
  env.sectionBackgrounds[''] = { 0: { type: 'solid', value: '#00ff00' } };
  paint();
  check('a container that names no section is left alone',
    strayBtn.classList.contains('has-bg'), false);
}

// ---------------------------------------------------------------------------
// ONE way to number a slide in its section (2027-01-02, gotcha 248)
// ---------------------------------------------------------------------------
// sectionBackgrounds is keyed by a slide's place in its section, and that
// number was worked out two ways. _setBgForBoxes, _setBgAllSlidesInSection,
// updateSlideBgIndicators and _lcdCaptureSectionBgs count a box's position
// among the .wo-slide-box children of its own section's container;
// selectSlideBox and _woComputeSlideLocalIndex filtered every .wo-slide-box
// in the DOCUMENT by its data-section attribute.
//
// A reading's slide boxes carry no data-section (gotcha 141), so that filter
// ran across section boundaries and the number climbed past the section's own
// length. Measured on production, 2027-01-01: the 24 Dec order held 17
// background keys numbered up to 18 for a 10-slide section, and 31 Dec's doc1
// held keys 9 to 18 for 16 slides -- numbers the section-wide path cannot
// produce. A key past the end is read by nothing, so the slides at the END of
// a section stay black, which is what "applying a picture to the whole
// section leaves the last slide blank" was.
console.log('\nOne way to number a slide in its section');
{
  // Absent before the fix, so the slicer must not be allowed to throw.
  const tryFn = n => { try { return (extractFn(n) || {}).text || ''; } catch (e) { return ''; } };
  const placeSrc = tryFn('_lcdSlidePlace');
  check('_lcdSlidePlace is in the source', !!placeSrc, true);
  const localSrc = tryFn('_woComputeSlideLocalIndex');
  check('_woComputeSlideLocalIndex is in the source', !!localSrc, true);
  if (placeSrc && localSrc) {
    const doc = makeDocument();
    // Two sections, each holding a reading's slides -- the shape
    // _woReadingSecs makes, a section per reading (gotcha 104). None of these
    // boxes carries data-section.
    const mk = (id, n) => {
      const c = new El('div', null, { id: id + '-boxes' });
      const boxes = [];
      for (let i = 0; i < n; i++) {
        const b = new El('div', 'wo-slide-box', { 'data-source': 'scripture' });
        c.appendChild(b); boxes.push(b);
      }
      doc.root.appendChild(c);
      return boxes;
    };
    const A = mk('secA', 3), B = mk('secB', 2);
    const env = new Function('document', placeSrc + localSrc +
      'return { place: _lcdSlidePlace, local: _woComputeSlideLocalIndex };')(doc);

    // What the OLD filter did on this very DOM, run here so the number in
    // the note above is checked rather than remembered: with no
    // data-section to tell them apart, the second section's boxes carried
    // on counting from the first's.
    const allBoxes = doc.root.querySelectorAll('.wo-slide-box');
    const oldWay = b => allBoxes.filter(x =>
      x.getAttribute('data-section') === b.getAttribute('data-section')).indexOf(b);
    check('the old document-wide filter ran past the first section',
      B.map(oldWay).join(','), '3,4');
    check('the first section numbers its own slides from 0',
      A.map(env.place).join(','), '0,1,2');
    // THE BUG: the old filter carried on counting from the first section.
    check('...and so does the second, rather than carrying on from the first',
      B.map(env.place).join(','), '0,1');
    check('a number never runs past its own section\'s length',
      A.concat(B).every(b => env.place(b) < (b.parentNode.children.length)), true);
    check('the per-slide drop uses the same number as the section-wide write',
      A.concat(B).map(env.local).join(','), A.concat(B).map(env.place).join(','));

    // A box that carries data-section is unchanged: its place is still its
    // position in its own container.
    const c3 = new El('div', null, { id: 'secC-boxes' });
    const withAttr = [];
    for (let i = 0; i < 4; i++) {
      const b = new El('div', 'wo-slide-box', { 'data-section': 'secC', 'data-song-id': 'song1' });
      c3.appendChild(b); withAttr.push(b);
    }
    doc.root.appendChild(c3);
    check('an ordinary slide is numbered as it always was',
      withAttr.map(env.place).join(','), '0,1,2,3');

    // A section that mixes a reading with a song -- a Gospel Acclamation in
    // the Scripture Readings section -- numbers straight through.
    const c4 = new El('div', null, { id: 'secD-boxes' });
    const mixed = [];
    [['scripture', null], ['scripture', null], ['song', 'secD'], ['song', 'secD']].forEach(p => {
      const at = p[1] ? { 'data-section': p[1], 'data-song-id': 's' } : { 'data-source': 'scripture' };
      const b = new El('div', 'wo-slide-box', at);
      c4.appendChild(b); mixed.push(b);
    });
    doc.root.appendChild(c4);
    check('a reading and a song in one section are numbered straight through',
      mixed.map(env.place).join(','), '0,1,2,3');

    // A box nothing owns cannot be numbered, and must not guess.
    const orphan = new El('div', 'wo-slide-box', {});
    check('a box in no section container answers 0 rather than throwing',
      env.place(orphan), 0);
    check('...and so does nothing at all', env.place(null), 0);
    // A wrapper that sits in a section but is not a slide of it --
    // selectSlideBox is handed those (a scripture banner passes its own
    // next sibling). It must answer 0, not the -1 indexOf gives.
    const notASlide = new El('div', 'wo-content-box', {});
    c3.appendChild(notASlide);
    check('a box in a section that is not one of its slides answers 0',
      env.place(notASlide), 0);
  }
}

// The read the projector uses has to be that same number, or a background is
// written at one key and looked up at another.
{
  const src = fs.readFileSync(INDEX, 'utf8');
  check('selectSlideBox asks for the slide\'s place',
    /currentLocalSlideIdx = _lcdSlidePlace\(box\);/.test(src), true);
  check('...and no longer filters the whole document by data-section',
    /allSlideBoxes\.filter\(function \(?b\)? \{ return b\.getAttribute\('data-section'\) === sectionId; \}\)/.test(src), false);
}

console.log('\n================================');
const passed = results.filter(Boolean).length;
console.log(passed + '/' + results.length + ' checks passed');
if (passed !== results.length) process.exit(1);
