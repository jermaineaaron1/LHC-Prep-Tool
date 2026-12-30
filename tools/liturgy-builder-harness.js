'use strict';
// Harness for the order of worship as data: the Liturgy Builder and what it
// shares with the other views.
//
// WHY THIS EXISTS
// The Liturgy Builder edits an order without the LCD schedule on screen, and
// everything it writes reaches the projection only by surviving a save made
// from outside that schedule and a rebuild of it afterwards. Three things
// along that road were quietly wrong before the builder existed:
//
//   * a reading was rebuilt from its own joined text every time the LCD
//     schedule was drawn, so it gained a response slide per load -- one
//     stored Gospel had twenty-six;
//   * a text box saved from outside the schedule got an id from its position,
//     so the next save wrote it twice;
//   * every view decided for itself which section a song belonged to, and
//     two of them listed one song under two sections of the same kind.
//
// Each is checked here against the shipped functions, sliced out of
// Index.html by brace balance and run with their dependencies stubbed.
//
// USAGE
//   node tools/liturgy-builder-harness.js
//   node tools/liturgy-builder-harness.js path/to/file.html
//   node tools/liturgy-builder-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the fix.
// Exit code 0 = all checks passed, 1 = something failed.

const fs = require('fs');
const path = require('path');
const { makeDocument } = require('./minidom.js');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');

if (!fs.existsSync(INDEX)) {
  console.error('No such file: ' + INDEX);
  process.exit(1);
}

const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name, optional) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
  if (startIdx < 0) {
    if (optional) return null;
    throw new Error('function not found in ' + path.basename(INDEX) + ': ' + name);
  }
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

// A one-line `var NAME = ...;` inside the module.
function extractVar(name, optional) {
  const l = lines.find(x => new RegExp('^  var ' + name + '\\s*=').test(x));
  if (!l) {
    if (optional) return null;
    throw new Error('var not found in ' + path.basename(INDEX) + ': ' + name);
  }
  return l;
}

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}

function escapeHtml(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ---------------------------------------------------------------------------
// The helpers under test, evaluated together in one scope. `exportsExtra`
// names more of that scope to hand back -- a setter for module state.
// ---------------------------------------------------------------------------
function buildModule(fnTexts, prelude, exportsExtra) {
  const names = fnTexts.map(t => (/function\s+([A-Za-z0-9_$]+)/.exec(t) || [])[1]).filter(Boolean)
    .concat(exportsExtra || []);
  return (prelude || '') + '\n' + fnTexts.join('\n') + '\n' +
    'return {' + names.map(n => n + ':' + n).join(',') + '};';
}

const ORDER_STRUCTURES = {
  traditional: [
    { title: '1. Invocation', serviceSectionId: 'welcome' },
    { title: '2. Confession', serviceSectionId: 'opening-prayer' },
    { title: '3. Entrance Hymn', serviceSectionId: 'preparation' },
    { title: '4. Prayer of the Day', serviceSectionId: 'opening-prayer' },
    { title: '5. Scripture Readings', type: 'group', subsections: ['First Reading', 'Psalm Reading', 'Second Reading', 'Gospel Reading'], serviceSectionId: 'scripture' }
  ]
};

let sectionTools = null;
try {
  const fns = ['_woStripNum', '_woSectionList', '_woSongSectionIds', '_woSectionItems', '_woUniqueItems', '_woDedupeItems', '_woSSIFromItems']
    .map(n => extractFn(n));
  const fnText = buildModule(fns,
    'var orderStructures = ctx.orderStructures; var currentOrderType = "traditional";' +
    'var currentOrderData = null; function __set(o) { currentOrderData = o; }', ['__set']);
  sectionTools = new Function('ctx', fnText)({ orderStructures: ORDER_STRUCTURES });
} catch (e) {
  sectionTools = null;
  console.log('  (section helpers not present: ' + e.message.split('\n')[0] + ')');
}

console.log('\nSections and songs');
if (!sectionTools) {
  check('the shared section helpers exist', false, 'no _woSectionList / _woSongSectionIds in this source');
} else {
  const T = sectionTools;
  // Template order, no layout yet.
  T.__set({ sectionLayout: [] });
  const tplList = T._woSectionList();
  check('with no layout the template supplies the sections, ordinals stripped',
    tplList.length === 5 && tplList[0].id === 'wo-section-0' && tplList[0].title === 'Invocation',
    JSON.stringify(tplList[0]));

  // A layout that renamed, moved, removed and added sections.
  T.__set({ sectionLayout: [
    { id: 'wo-section-0', title: '1. Invocation', serviceSectionId: 'welcome' },
    { id: 'wo-section-3', title: 'Prayer of the Day', serviceSectionId: 'opening-prayer' },
    { id: 'wo-section-1', title: 'Confession', serviceSectionId: 'opening-prayer', notes: 'Kneel' },
    { id: 'wo-section-1790000000000', title: 'Baptism', serviceSectionId: '' }
  ] });
  const list = T._woSectionList();
  check('the layout is the section list, in its own order',
    list.map(s => s.id).join(',') === 'wo-section-0,wo-section-3,wo-section-1,wo-section-1790000000000');
  check('a section keeps its notes', list[2].notes === 'Kneel');

  const ids = (song) => T._woSongSectionIds(song, list).join(',');
  check('a song stored against a section id is in exactly that section',
    ids({ serviceSections: ['wo-section-1'] }) === 'wo-section-1');
  check('two sections of one kind do not both claim a song placed in one of them',
    ids({ serviceSections: ['wo-section-3'] }) === 'wo-section-3');
  check('a bare section kind goes to the FIRST section of that kind (as the LCD places it)',
    ids({ serviceSections: ['opening-prayer'] }) === 'wo-section-3');
  check('an id for a section no longer in the order places the song nowhere',
    ids({ serviceSections: ['wo-section-2'] }) === '');
  check('a song with no list falls back to its sectionId',
    ids({ serviceSections: [], sectionId: 'wo-section-1790000000000' }) === 'wo-section-1790000000000');
  check('a song in two sections is in both, in its own order',
    ids({ serviceSections: ['wo-section-1790000000000', 'wo-section-0'] }) === 'wo-section-1790000000000,wo-section-0');
  check('a blank page is in no section', ids({ itemType: 'blank', sectionId: 'wo-section-0' }) === '');

  // Items: each once, liturgy once per source.
  T.__set({ sectionLayout: [], allItems: [
    { id: 'a', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'b', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'a', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'c', itemType: 'scripture', sectionId: 's1' },
    { id: 'd', itemType: 'song', sectionId: 's1' },
    { id: 'e', itemType: 'liturgy', sectionId: 's2', sourceId: 'L1' }
  ] });
  check('a section lists each item once and no songs',
    T._woSectionItems('s1').map(i => i.id).join(',') === 'a,c');
  const ord = { allItems: [
    { id: 'a', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'b', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'a', itemType: 'liturgy', sectionId: 's1', sourceId: 'L1' },
    { id: 'e', itemType: 'liturgy', sectionId: 's2', sourceId: 'L1' }
  ] };
  T.__set(ord);
  T._woDedupeItems();
  check('deduplication keeps the first of each, as the save does',
    ord.allItems.map(i => i.id).join(',') === 'a,e');

  const ssi = T._woSSIFromItems([
    { id: 'x', itemType: 'scripture', sectionId: 's9', title: 'John 3:16', content: { subLabel: 'Gospel' }, slides: [{ content: 'For God so loved' }] },
    { id: 'y', itemType: 'content', sectionId: 's9', content: { text: 'Please stand' } }
  ]);
  check('serviceSectionItems carries a reading with its slot',
    ssi.s9 && ssi.s9[0].type === 'scripture' && ssi.s9[0].subLabel === 'Gospel');
  check('serviceSectionItems carries a text box under its own id',
    ssi.s9 && ssi.s9[1].type === 'content' && ssi.s9[1].id === 'y');
}

// ---------------------------------------------------------------------------
// A text box saved from outside the LCD schedule keeps its id
// ---------------------------------------------------------------------------
console.log('\nSaving away from the schedule');
(function() {
  const collectSrc = extractFn('collectOrderItems');
  let uniqueSrc = '';
  try { uniqueSrc = extractFn('_woUniqueItems'); } catch (e) { uniqueSrc = 'function _woUniqueItems(l) { return l; }'; }
  const box = { id: 'o1__content_s1_7', type: 'content', sectionId: 's1', text: 'Please be seated' };
  function collect(ssiList) {
    const ctx = {
      document: makeDocument(),
      window: { serviceSectionItems: { 's1': ssiList } },
      currentOrderData: { id: 'o1', allItems: [{ id: 'o1__content_s1_7', itemType: 'content', sectionId: 's1', content: { text: 'Please be seated' } }] }
    };
    const fn = new Function('document', 'window', 'currentOrderData',
      'var songOrderSections = []; var console = { log: function() {} };' +
      'function $(id) { return document.getElementById(id); }' +
      'var _woSongsTakenOutOfSections = {}; var songOriginalLyrics = {}; var songTransposeSemitones = {};' +
      'var sbTextAnnots = {}; var songOriginalRichLyrics = {}; var currentSermonSlides = {};' +
      uniqueSrc + '\n' + collectSrc + '\nreturn collectOrderItems();');
    return fn(ctx.document, ctx.window, ctx.currentOrderData).filter(i => i.itemType === 'content');
  }
  const content = collect([box]);
  check('one text box in, one text box out', content.length === 1,
    'collected ' + content.length + ': ' + content.map(c => c.id).join(', '));
  check('and it keeps the id it was stored under', content[0] && content[0].id === 'o1__content_s1_7');
  // After a save made away from the schedule, every item used to come back
  // listed twice; the LCD then drew each text box twice and saved both.
  const twice = collect([box, Object.assign({}, box)]);
  check('a text box listed twice is collected once', twice.length === 1,
    'collected ' + twice.length);
})();

// ---------------------------------------------------------------------------
// A part saved with no slides (2026-12-21, the 25 Dec order): its loaded
// content is an object, never words, and splitting it threw -- the Builder and
// LCD Projection would not open at all.
// ---------------------------------------------------------------------------
console.log('\nA part with no slides');
(function() {
  const collectSrc = extractFn('collectOrderItems');
  let uniqueSrc = '';
  try { uniqueSrc = extractFn('_woUniqueItems'); } catch (e) { uniqueSrc = 'function _woUniqueItems(l) { return l; }'; }
  const lit = { id: 'o1__liturgy_lit-9_s1', type: 'liturgy', sourceId: 'lit-9', title: 'Offering', sectionId: 's1', slides: [], content: {} };
  const scr = { id: 'o1__scripture_s1_2', type: 'scripture', title: 'John 1:1-14', sectionId: 's1', slides: [], content: { reference: 'John 1:1-14', subLabel: 'Gospel' } };
  const old = { id: 'o1__liturgy_lit-8_s1', type: 'liturgy', sourceId: 'lit-8', title: 'Kyrie', sectionId: 's1', content: 'Lord, have mercy\n═══════════════════════════════════\nChrist, have mercy' };
  let out = null, err = '';
  try {
    const fn = new Function('document', 'window', 'currentOrderData',
      'var songOrderSections = []; var console = { log: function() {} };' +
      'function $(id) { return document.getElementById(id); }' +
      'var _woSongsTakenOutOfSections = {}; var songOriginalLyrics = {}; var songTransposeSemitones = {};' +
      'var sbTextAnnots = {}; var songOriginalRichLyrics = {}; var currentSermonSlides = {};' +
      uniqueSrc + '\n' + collectSrc + '\nreturn collectOrderItems();');
    out = fn(makeDocument(), { serviceSectionItems: { s1: [lit, scr, old] } }, { id: 'o1', allItems: [] });
  } catch (e) { err = String(e && e.message || e); }
  check('a liturgy and a reading saved with no slides do not stop the order opening', !!out, err);
  const by = t => (out || []).find(i => i.title === t);
  check('...both are kept, with no slides', by('Offering') && by('Offering').slides.length === 0 && by('John 1:1-14') && by('John 1:1-14').slides.length === 0,
    JSON.stringify((out || []).map(i => [i.title, (i.slides || []).length])));
  check('...and a part whose words are still text is split into its slides as before', by('Kyrie') && by('Kyrie').slides.length === 2);
})();

// ---------------------------------------------------------------------------
// Readings: the LCD's insert is unchanged, and a restore draws what was saved
// ---------------------------------------------------------------------------
console.log('\nReadings');
function scriptureModule(src) {
  const L = src.split('\n');
  const get = (name) => {
    const i = L.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
    if (i < 0) return null;
    let depth = 0, started = false, out = [];
    for (let k = i; k < L.length; k++) {
      out.push(L[k]);
      for (const ch of L[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
      if (started && depth === 0) return out.join('\n');
    }
    return null;
  };
  const getVar = (name) => L.find(x => new RegExp('^  var ' + name + '\\s*=').test(x)) || '';
  // _slideTitleOf travels with _slideLineHtml: a slide's own title is an
  // ordinary line the builder draws as a title, so slicing the line builder
  // without it is a ReferenceError the moment a reading is drawn.
  const parts = ['insertScriptureIntoBox', 'addScriptureToSection', '_buildSlideBoxHeader',
    '_slideTitleOf', '_slideTitleLine', '_slideLineHtml',
    '_woScriptureSlides', '_woScriptureSlideKind', '_woScriptureFromSaved', '_woScriptureGroupHtml', '_woScripturePlanHasBg']
    .map(get).filter(Boolean);
  const vars = ['_BLANK_SLIDE_LINE', '_SLIDE_TITLE_RE', '_SCR_ALLELUIA', '_SCR_GOSPEL_RESPONSE', '_SCR_READING_RESPONSE'].map(getVar).join('\n');
  const body =
    'var escapeHtml = ctx.escapeHtml; var document = ctx.document;' +
    'function updatePreview() {} function autoSaveOrder() {} function updateSlideBgIndicators() {}' +
    vars + '\n' + parts.join('\n') +
    '\nreturn { insert: insertScriptureIntoBox, add: addScriptureToSection };';
  return new Function('ctx', body)({ escapeHtml: escapeHtml, document: { getElementById: function(id) { return ctx2.byId[id] || null; } } });
}
// A box and a container that record what is put next to or into them.
const ctx2 = { byId: {} };
function slot(subLabel, section) {
  const box = { html: '', removed: false, dataset: { subLabel: subLabel || '', section: section || 'wo-section-4' } };
  box.insertAdjacentHTML = function(pos, h) { box.html += h; };
  box.remove = function() { box.removed = true; };
  return box;
}
function container(id) {
  const c = { html: '', querySelector: function() { return null; } };
  c.insertAdjacentHTML = function(pos, h) { c.html += h; };
  ctx2.byId[id + '-boxes'] = c;
  return c;
}

const PASSAGE = '[16] But Jesus said, "They need not go away."\n[17] They said to him, "We have only five loaves."\n[18] And he said, "Bring them here to me."';
const PSALM = '[1] Vindicate me, O LORD,\n[2] Prove me, O LORD, and try me;\n[3] For your steadfast love is before my eyes';

const NEW = scriptureModule(SRC);
const cases = [
  ['Gospel with the Alleluia', 'Gospel Reading', 'Matthew 14:16-18', PASSAGE, true],
  ['Gospel without it', 'Gospel', 'Matthew 14:16-18', PASSAGE, false],
  ['First Reading', 'First Reading', 'Isaiah 5:1-7', PASSAGE, false],
  ['Psalm Reading', 'Psalm Reading', 'Psalm 26:1-3', PSALM, false],
  ['Psalm', 'Psalm', 'Psalm 26:1-3', PSALM, false],
  ['an unlabelled slot', '', 'Romans 12:9', PASSAGE, false]
];

// What the LCD's insert drew for each case BEFORE the slide plan was shared
// with the Liturgy Builder (commit 77235e3), as sha256 prefixes. A new
// reading must still draw byte for byte the same; only the restore changed.
const GOLDEN = {
  'Gospel with the Alleluia': '8e1941e43b4bd9ff',
  'Gospel without it': 'f015d9d0f903dd1a',
  'First Reading': '133f323a480a63d8',
  'Psalm Reading': 'a1563a8d90a9bcfc',
  'Psalm': '491099acd87148a9',
  'an unlabelled slot': '4a8ecb8d96e369c5',
  'from a section header': '137e18bd91195eb0'
};
const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex').slice(0, 16);
cases.forEach(function(c) {
  const b = slot(c[1]);
  b.dataset.section = 'wo-section-4';
  NEW.insert(b, { title: c[2], content: c[3], singAlleluia: c[4] });
  check('a new reading draws exactly as before: ' + c[0], sha(b.html) === GOLDEN[c[0]], 'got ' + sha(b.html));
});
(function() {
  const c = container('sec');
  NEW.add('sec', { title: 'Romans 12:9', content: PASSAGE });
  check('a reading added from a section header draws exactly as before',
    sha(c.html) === GOLDEN['from a section header'], 'got ' + sha(c.html));
})();

// Slide texts as the DOM collector would read them back: one per box, the
// heading and footnote excluded.
function readBack(html) {
  const boxes = html.split('<div class="wo-slide-box"').slice(1);
  return boxes.map(function(b) {
    const ls = [];
    const re = /<div class="wo-slide-line"[^>]*>([^<]*)<\/div>/g;
    let m;
    while ((m = re.exec(b))) ls.push(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    return { content: ls.join('\n') };
  });
}

(function() {
  const first = slot('Gospel Reading');
  NEW.insert(first, { title: 'Matthew 14:16-18', content: PASSAGE, singAlleluia: true });
  const saved1 = readBack(first.html);
  const again = slot('Gospel Reading');
  NEW.insert(again, { title: 'Matthew 14:16-18', content: saved1.map(s => s.content).join('\n'), savedSlides: saved1 });
  const saved2 = readBack(again.html);
  const third = slot('Gospel Reading');
  NEW.insert(third, { title: 'Matthew 14:16-18', content: saved2.map(s => s.content).join('\n'), savedSlides: saved2 });
  const saved3 = readBack(third.html);
  const responses = (s) => s.filter(x => /^P: This is the Gospel of our Lord/.test(x.content)).length;
  check('a reading drawn back from its saved slides gains nothing (3 loads)',
    JSON.stringify(saved1) === JSON.stringify(saved3) && responses(saved3) === 1,
    'slides ' + saved1.length + ' -> ' + saved2.length + ' -> ' + saved3.length + ', responses ' + responses(saved3));
  check('and keeps its Alleluia, passage and response in order',
    /^Alleluia Lord/.test(saved3[0].content) && /^P: The Gospel is according to/.test(saved3[1].content) &&
    /^P: This is the Gospel/.test(saved3[saved3.length - 1].content));

  const psalm1 = slot('Psalm Reading');
  NEW.insert(psalm1, { title: 'Psalm 26:1-3', content: PSALM });
  const ps1 = readBack(psalm1.html);
  const psalm2 = slot('Psalm Reading');
  NEW.insert(psalm2, { title: 'Psalm 26:1-3', content: ps1.map(s => s.content).join('\n'), savedSlides: ps1 });
  const ps2 = readBack(psalm2.html);
  check('a Psalm drawn back is not prefixed L:/C: a second time',
    JSON.stringify(ps1) === JSON.stringify(ps2) && !/L: L: |C: C: |L: C: |C: L: /.test(JSON.stringify(ps2)),
    JSON.stringify(ps2).slice(0, 200));

  // The order damaged in the wild: a Gospel stored with 26 responses.
  const damaged = [{ content: '[16] But Jesus said' }, { content: '[18] And he said' }];
  for (let i = 0; i < 26; i++) damaged.push({ content: 'P: This is the Gospel of our Lord\nC: Praise to You, O Christ' });
  const healed = slot('Gospel');
  NEW.insert(healed, { title: 'Matthew 14:16-19', content: '', savedSlides: damaged });
  const hs = readBack(healed.html);
  check('a reading stored with twenty-six responses comes back with one',
    hs.length === 3 && /^P: This is the Gospel/.test(hs[2].content), 'slides: ' + hs.length);
  check('the response keeps its own heading, not the reference',
    /data-scripture-title="Gospel Response"/.test(healed.html) && /<div class="wo-slide-scripture-title">Gospel Response<\/div>/.test(healed.html));

  const bg = slot('First Reading');
  NEW.insert(bg, { title: 'Isaiah 5:1', content: '', savedSlides: [{ content: 'One\nTwo', background: 'https://x/bg.jpg' }, { content: 'P: The Word of the Lord\nC: Thanks be to God' }] });
  check('a saved background comes back on its own slide', /data-background="https:\/\/x\/bg.jpg"/.test(bg.html));
})();

// ---------------------------------------------------------------------------
// The builder's model: what it writes is what the other views read
// ---------------------------------------------------------------------------
console.log('\nThe Liturgy Builder');
(function() {
  let B;
  try {
    const fns = ['_captureCurrentLayout', '_woStripNum', '_woSectionList', '_woTemplateFor', '_woEnsureLayout',
      '_woSongSectionIds', '_woScriptureSlides', '_lbdSortSongsByService', '_lbdLiturgyItem', '_lbdReadingItem',
      '_lbdPfx', '_lbdUid'].map(n => extractFn(n));
    const vars = ['_LBD_SLIDE_BREAK', '_SCR_ALLELUIA', '_SCR_GOSPEL_RESPONSE', '_SCR_READING_RESPONSE'].map(n => extractVar(n));
    const text = buildModule(fns,
      vars.join('\n') +
      '\nvar orderStructures = ctx.orderStructures; var currentOrderType = "traditional";' +
      'var currentOrderData = null; var songOrderSections = []; var document = ctx.document;' +
      'function __set(o, songs) { currentOrderData = o; if (songs) songOrderSections = songs; }' +
      'function __songs() { return songOrderSections; }', ['__set', '__songs']);
    B = (ctx) => new Function('ctx', text)(ctx);
  } catch (e) {
    check('the builder\'s model functions exist', false, e.message.split('\n')[0]);
    return;
  }

  // A schedule on screen, as the LCD draws it: two sections, one renamed.
  const doc = makeDocument();
  [['wo-section-0', '1. Invocation', 'welcome'], ['wo-section-1790000000000', 'Welcome', '']].forEach(function(d) {
    const sec = new (require('./minidom.js').El)('div', 'wo-worship-section', { id: d[0], 'data-service-section-id': d[2] });
    const t = new (require('./minidom.js').El)('div', 'wo-section-title');
    t.textContent = d[1];
    sec.appendChild(t);
    doc.root.appendChild(sec);
  });
  const docWithSchedule = {
    querySelectorAll: function(sel) { return doc.querySelectorAll(sel); },
    querySelector: function(sel) { return sel === '#woWorshipOrder .wo-worship-section' ? doc.querySelector('.wo-worship-section') : doc.querySelector(sel); }
  };
  const M = B({ orderStructures: ORDER_STRUCTURES, document: docWithSchedule });
  const order = { sectionLayout: [
    { id: 'wo-section-0', title: 'Invocation', serviceSectionId: 'welcome', notes: 'Pastor at the font' },
    { id: 'wo-section-9', title: 'Gone', serviceSectionId: '', notes: 'never mind' }
  ] };
  M.__set(order);
  M._captureCurrentLayout();
  check('capturing the schedule keeps a section\'s notes',
    order.sectionLayout[0].notes === 'Pastor at the font', JSON.stringify(order.sectionLayout[0]));
  check('and drops a section no longer on screen, notes and all',
    order.sectionLayout.length === 2 && !order.sectionLayout.some(l => l.id === 'wo-section-9'));

  // No schedule on screen: the template is the truth, ordinals stripped.
  const empty = { querySelectorAll: () => [], querySelector: () => null };
  const M2 = B({ orderStructures: ORDER_STRUCTURES, document: empty });
  const fresh = { sectionLayout: [] };
  M2.__set(fresh);
  M2._woEnsureLayout();
  check('a fresh order\'s layout is made from its template',
    fresh.sectionLayout.length === 5 && fresh.sectionLayout[4].id === 'wo-section-4' && fresh.sectionLayout[4].serviceSectionId === 'scripture');
  check('without the template\'s "5. " ordinals', fresh.sectionLayout[4].title === 'Scripture Readings', fresh.sectionLayout[4].title);

  // The running order of songs follows the service, stably.
  const songs = [
    { id: 'a', title: 'A', serviceSections: ['wo-section-3'] },
    { id: 'b', title: 'B', serviceSections: ['wo-section-1'] },
    { id: 'c', title: 'C', serviceSections: [] },
    { id: 'd', title: 'D', serviceSections: ['wo-section-1'] },
    { id: 'e', title: 'E', serviceSections: ['wo-section-3', 'wo-section-0'] }
  ];
  M2.__set({ sectionLayout: [] }, songs);
  M2._lbdSortSongsByService();
  check('songs run in service order, section by section, stably, unplaced last',
    M2.__songs().map(s => s.id).join('') === 'ebdac', M2.__songs().map(s => s.id).join(''));
  check('the running order is sorted in place (other views hold the same array)', M2.__songs() === songs);

  // A liturgy from the library becomes one item with the collector's id.
  M2.__set({ id: 'order_1', sectionLayout: [] }, []);
  const BREAK = new Array(36).join('═');
  const lit = M2._lbdLiturgyItem('wo-section-0', 'lit-9', { title: 'Kyrie', type: 'liturgy', content: 'L: Lord, have mercy\n' + BREAK + '\nC: Christ, have mercy' });
  check('a library liturgy keeps the id both collectors give it',
    lit.id === 'order_1__liturgy_lit-9_wo-section-0' && lit.sourceId === 'lit-9');
  check('and its slides split where the library splits them',
    lit.slides.length === 2 && lit.slides[1].content === 'C: Christ, have mercy');
  const blank = M2._lbdLiturgyItem('wo-section-0', 'lbd_x', { title: 'New liturgy', content: '' });
  check('a liturgy written from nothing starts with one empty slide', blank.slides.length === 1 && blank.slides[0].content === '');

  // A reading is planned exactly as the LCD's own insert plans it.
  const r = M2._lbdReadingItem('wo-section-4', { title: 'Matthew 14:16-18', subLabel: 'Gospel Reading', text: PASSAGE, singAlleluia: true });
  const plan = M2._woScriptureSlides('Gospel Reading', 'Matthew 14:16-18', PASSAGE, true);
  check('a reading added in the builder carries the LCD\'s own slide plan',
    JSON.stringify(r.slides.map(s => s.content)) === JSON.stringify(plan.map(s => s.text)) && r.content.subLabel === 'Gospel Reading');
})();

// ---------------------------------------------------------------------------
// Names written into attributes are escaped, quotes included
// ---------------------------------------------------------------------------
// The WO module's own escapeHtml goes through textContent / innerHTML, which
// escapes & < > and leaves quotes alone. The builder writes song, liturgy and
// section names into title=, aria-label= and value=, so _lbdEsc must escape
// the quotes itself: a name with a double quote in it otherwise ends the
// attribute and starts one of its own.
console.log('[escaping]');
(function() {
  let esc;
  try {
    const fn = extractFn('_lbdEsc');
    // As the WO module's escapeHtml behaves: & < > only.
    const woEscape = 'function escapeHtml(t) { if (!t) return ""; return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }';
    esc = new Function(woEscape + fn + ' return _lbdEsc;')();
  } catch (e) {
    check('the builder has its own escaper', false, e.message.split('\n')[0]);
    return;
  }
  const hostile = 'Hymn" onmouseover="alert(1)" x=\'';
  const out = esc(hostile);
  check('a double quote in a name cannot end an attribute', out.indexOf('"') === -1, out);
  check('nor can a single quote', out.indexOf("'") === -1, out);
  check('and the name still reads the same once parsed',
    out.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&') === hostile, out);
  check('nothing at all comes out as nothing', esc(null) === '' && esc(undefined) === '');
})();

// ---------------------------------------------------------------------------
// This date's readings, put in by themselves when an upcoming order opens.
// A reading on the roster and not in the order goes in; one the order has
// had from the roster, and somebody took out, stays out -- unless the roster
// now names a different passage. A past order is never touched.
// ---------------------------------------------------------------------------
console.log('\n[readings put in by themselves]');
(function() {
  let R;
  try {
    R = new Function(buildModule([
      extractFn('_monthFromDateStr'), extractFn('_woYearMade'), extractFn('_yearForOrder'), extractFn('_woReadingsNoted'),
      extractFn('_woReadingsTodo'), extractFn('_woNoteReadings'), extractFn('_woReadingTitles'), extractFn('_woOrderIsUpcoming'),
      // _woOrderWhen was split out of _woOrderIsUpcoming when the auto-warm
      // needed to SORT services by date, not just ask yes or no.
      extractFn('_woOrderWhen')
    ], "var _RFR_MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']; var STATE = { rosterYear: 2026 };"))();
  } catch (e) {
    check('the automatic readings helpers exist', false, e.message.split('\n')[0]);
    return;
  }
  const W = ['reading1', 'psalm', 'reading2', 'gospel'].map(r => ({ role: r, label: r }));
  const roster = { reading1: 'Revelation 7:9-17', psalm: 'Psalm 34:1-10, 22', reading2: '1 John 3:1-3', gospel: 'Matthew 5:1-12' };
  const roles = l => l.map(w => w.role).join(',');
  check('an order with none gets all four', roles(R._woReadingsTodo(W, roster, {}, {})) === 'reading1,psalm,reading2,gospel');
  check('an order missing one gets that one', roles(R._woReadingsTodo(W, roster, { reading1: 1, psalm: 1, gospel: 1 }, {})) === 'reading2');
  check('one the roster does not have is not asked for', roles(R._woReadingsTodo(W, { gospel: 'John 1:1-5' }, {}, {})) === 'gospel');
  check('one the order had from the roster and somebody took out stays out',
    roles(R._woReadingsTodo(W, roster, { reading1: 1, psalm: 1, gospel: 1 }, { reading2: '1 John 3:1-3' })) === '');
  check('the same reference however it is spaced or cased is the same reading',
    roles(R._woReadingsTodo(W, roster, { reading1: 1, psalm: 1, gospel: 1 }, { reading2: ' 1 john  3:1-3 ' })) === '');
  check('but a different passage on the roster is a new reading, and goes in',
    roles(R._woReadingsTodo(W, roster, { reading1: 1, psalm: 1, gospel: 1 }, { reading2: '1 John 4:7-12' })) === 'reading2');
  check('a note in the Roster\'s words tidied, or with an en dash or "Psalms", is the same passage and stays out',
    roles(R._woReadingsTodo(W, { reading2: '1 John 3:1-3', psalm: 'Psalm 96', gospel: 'John 1:1-5, 9-14' }, {}, { reading2: '1 John 3:1\u20133', psalm: 'Psalms 96', gospel: 'John 1:1-5,9-14' })) === '');
  const o = { template: { rosterReadings: { psalm: 'Psalm 1' } } };
  R._woNoteReadings(o, [{ role: 'reading1' }, { role: 'gospel' }], roster);
  check('what an order had is noted on it, by role, with the roster\'s reference, keeping what was noted before',
    JSON.stringify(o.template.rosterReadings) === JSON.stringify({ psalm: 'Psalm 1', reading1: 'Revelation 7:9-17', gospel: 'Matthew 5:1-12' }),
    JSON.stringify(o.template.rosterReadings));
  const bare = {}; R._woNoteReadings(bare, [{ role: 'psalm' }], roster);
  check('an order with no template yet gets one', bare.template && bare.template.rosterReadings.psalm === 'Psalm 34:1-10, 22');
  const now = new Date(2026, 10, 1, 15, 30);
  check('a service today is upcoming, all day', R._woOrderIsUpcoming({ serviceDate: 'Nov 1', title: 'Service - Nov 1' }, now) === true);
  check('next week is upcoming', R._woOrderIsUpcoming({ serviceDate: 'Nov 8', title: 'Service - 8 Nov 2026' }, now) === true);
  check('last week is a record, not touched', R._woOrderIsUpcoming({ serviceDate: 'Oct 25', title: 'Service - 25 Oct 2026' }, now) === false);
  check('the year in the title wins over the roster\'s', R._woOrderIsUpcoming({ serviceDate: 'Nov 8', title: 'Service - 8 Nov 2025' }, now) === false);
  check('an order with no service date is left alone', R._woOrderIsUpcoming({ serviceDate: '', title: 'Christmas' }, now) === false &&
    R._woOrderIsUpcoming({ serviceDate: 'TBC' }, now) === false);
})();

(function() {
  const has = re => re.test(SRC);
  check('opening the builder or LCD Projection puts them in',
    has(/lbdRender\(\);\r?\n\s*_woAutoReadings\('liturgy'\);/) && has(/_lcdUpdateProgramBarrier\(\);\r?\n\s*_woAutoReadings\('service'\);/));
  check('the builder\'s fill never edits the data under the LCD schedule (gotcha 35)',
    has(/if \(_woLcdInPage\(\)\) return 0;\r?\n\s*var added = 0, labels = \[\];/));
  check('and puts them in by itself only where the order has a place for readings',
    has(/if \(opts\.auto && !secId\) return 0;/) && has(/var sid = _lbdScriptureSection\(!opts\.auto\);/));
  check('the LCD\'s fill leaves out what was taken out, and notes what it dealt with',
    has(/wanted = _woReadingsTodo\(wanted, byRole, null, _woReadingsNoted\(currentOrderData\)\);/) &&
    has(/_woNoteReadings\(currentOrderData, dealt, byRole\);/));
  check('a standalone songbook is never given readings', has(/if \(!o \|\| !o\.id \|\| _sbStandaloneId \|\| String\(o\.id\)\.indexOf\('standalone_'\) === 0\) return;/));
})();

// ---------------------------------------------------------------------------
// Service liturgies: a whole liturgy kept for its occasion, used whole by a
// later year's order of the same kind, and saved over or copied.
// ---------------------------------------------------------------------------
console.log('\n[service liturgies]');
(function() {
  let V;
  try {
    V = new Function(buildModule([extractFn('_woStripNum'), extractFn('_svlOccasionFor'), extractFn('_svlSnapshotOf'),
      extractFn('_svlOutline'), extractFn('_svlCounts')]))();
  } catch (e) {
    check('the service liturgy helpers exist', false, e.message.split('\n')[0]);
    return;
  }
  const occ = (d, t) => V._svlOccasionFor(d, t || 'traditional');
  check('the Day of Pentecost is Pentecost', occ('Day of Pentecost') === 'pentecost' && occ('Pentecost Sunday') === 'pentecost');
  check('a Sunday after Pentecost is an ordinary Sunday', occ('5th Sunday after Pentecost') === 'ordinary-traditional' &&
    occ('3rd Sunday after Pentecost', 'contemporary') === 'ordinary-contemporary');
  // Since 2026-11-15 the seasons are collections of their own (the operator
  // chose it): Easter's Sundays are the Easter Season, Easter Day is Easter.
  check('Holy Trinity is not Pentecost; Easter Day is Easter, its Sundays the Easter Season', occ('The Holy Trinity') === 'holy-trinity' &&
    occ('Easter Sunday') === 'easter' && occ('Resurrection of Our Lord') === 'easter' &&
    occ('2nd Sunday of Easter') === 'easter-season' && occ('3rd Sunday after Easter') === 'easter-season');
  check('Lent\'s Sundays are Lent; Ash Wednesday, Palm Sunday and a Lenten midweek are not', occ('1st Sunday in Lent') === 'lent' && occ('5th Sunday in Lent') === 'lent' &&
    occ('Ash Wednesday') === 'ash-wednesday' && occ('Palm Sunday') === 'palm-sunday' && occ('Lenten Midweek') !== 'lent');
  check('Epiphany\'s Sundays, the Baptism of our Lord and the Transfiguration are Epiphany', occ('2nd Sunday after Epiphany') === 'epiphany' &&
    occ('Baptism of Our Lord') === 'epiphany' && occ('Transfiguration of Our Lord') === 'epiphany' && occ('The Epiphany of Our Lord') === 'epiphany');
  check('the days of Holy Week and Christmas are told apart', occ('Palm Sunday') === 'palm-sunday' && occ('Maundy Thursday') === 'maundy-thursday' &&
    occ('Good Friday') === 'good-friday' && occ('Christmas Eve') === 'christmas-eve' && occ('Christmas Day') === 'christmas-day');
  check('a day it does not know, or none, is the ordinary service of its kind', occ('All Saints Sunday') === 'ordinary-traditional' && occ('', 'contemporary') === 'ordinary-contemporary');

  const order = {
    sectionLayout: [{ id: 'wo-section-0', title: '1. Invocation' }, { id: 'wo-section-6', title: 'Scripture Readings', notes: 'Read slowly' }],
    clearedSections: ['wo-section-3'],
    allItems: [
      { id: 'o__lit1', itemType: 'liturgy', sectionId: 'wo-section-0', title: 'Invocation', slides: [{ content: 'In the name of the Father' }] },
      { id: 'o__lit1', itemType: 'liturgy', sectionId: 'wo-section-0', title: 'Invocation', slides: [] },
      { id: 'o__sc1', itemType: 'scripture', sectionId: 'wo-section-6', title: 'Acts 2:1-21' },
      { id: 'o__song1', itemType: 'song', title: 'kept apart' }
    ],
    template: { serviceNotes: 'Red paraments' }
  };
  const songs = [{ songId: 's1', title: 'Spirit of God', transposeSteps: '2', serviceSections: ['wo-section-6'], liturgistNotes: 'Verse 1 only' },
                 { itemType: 'blank', songId: '' }, { title: 'no song id' }];
  const snap = V._svlSnapshotOf(order, songs, s => s.serviceSections);
  check('it keeps the sections, as they are, with their notes', snap.sectionLayout.length === 2 && snap.sectionLayout[1].notes === 'Read slowly' && snap.clearedSections[0] === 'wo-section-3');
  check('and every liturgy and reading once, but no song item', snap.items.map(i => i.id).join(',') === 'o__lit1,o__sc1', snap.items.map(i => i.id).join(','));
  check('the songs by library id, section and key, and nothing that is not a song', snap.songs.length === 1 &&
    snap.songs[0].songId === 's1' && snap.songs[0].transposeSteps === 2 && snap.songs[0].sections[0] === 'wo-section-6' && snap.songs[0].liturgistNotes === 'Verse 1 only');
  check('and the notes for the whole service', snap.serviceNotes === 'Red paraments');
  check('a copy, not the order\'s own objects', snap.items[0] !== order.allItems[0] && snap.sectionLayout[0] !== order.sectionLayout[0]);
  const out = V._svlOutline(snap);
  check('its outline: each section, without its number, and what is in it', out[0].title === 'Invocation' && out[0].items[0].kind === 'liturgy' &&
    out[1].items.map(x => x.kind + ':' + x.title).join(',') === 'reading:Acts 2:1-21,song:Spirit of God', JSON.stringify(out));
  const c = V._svlCounts(snap);
  check('and its counts', c.sections === 2 && c.liturgy === 1 && c.readings === 1 && c.songs === 1);
  check('an empty or broken one is nothing, not a crash', V._svlOutline(null).length === 0 && V._svlCounts(undefined).sections === 0);
})();

(function() {
  const has = re => re.test(SRC);
  check('using one replaces the order\'s liturgy as one undoable change, each item with an id of this order',
    has(/var ok = _lbdChange\(function\(\) \{[\s\S]{0,900}?\n\s*currentOrderData\.sectionLayout = JSON\.parse\(JSON\.stringify\(d\.sectionLayout \|\| \[\]\)\);/) &&
    has(/\.map\(function\(it\) \{ it\.id = _lbdPfx\(\) \+ 'svl_' \+ _lbdUid\(\); return it; \}\);/));
  check('its readings and songs come only when asked; else this date\'s readings come from the roster, in the same undo step',
    has(/filter\(function\(it\) \{ return readings \|\| it\.itemType !== 'scripture'; \}\)/) && has(/if \(songs\) \(d\.songs \|\| \[\]\)\.forEach/) &&
    has(/if \(n && _lbdUndoStack\.length === mark \+ 1\) _lbdUndoStack\.splice\(mark, 1\);/));
  // (Since 2026-11-08 a past service is loaded the same way as a saved
  // liturgy: tools/builder-load-liturgy-harness.js.)
  check('only by an order of the kind it was made for', has(/if \(x\.type !== _svlOrderType\(\)\) \{ showToast\('That liturgy was made for another kind of service'/));
  check('the order remembers where its liturgy came from, and undo forgets it with the rest',
    has(/\? \{ fromOrder: x\.id, title: x\.title, occasion: x\.occasion, year: x\.year \}\r?\n\s*: \{ id: x\.id, title: x\.title, occasion: x\.occasion, year: x\.year \};/) &&
    has(/svl: JSON\.stringify\(\(o\.template && o\.template\.serviceLiturgy\) \|\| null\),/) && has(/if \(svl\) currentOrderData\.template\.serviceLiturgy = svl; else delete currentOrderData\.template\.serviceLiturgy;/));
  check('saving over the one it came from, or as a copy, and read back before it is reported',
    has(/\? sup\.from\('service_liturgies'\)\.update\(row\)\.eq\('id', from\.id\)\.select\(\) : sup\.from\('service_liturgies'\)\.insert\(row\)\.select\(\);/) &&
    has(/return sup\.from\('service_liturgies'\)\.select\('id'\)\.eq\('id', saved\.id\)/));
  check('the occasions are the Liturgy page\'s own', has(/getOccasions: function\(\) \{ return OCCASIONS\.map\(/));
  // (Save / Load became a Save button and a Load menu on 2026-11-09.)
  check('it is offered as Save in the ribbon, on a phone\'s Add sheet, and in More', has(/b\('save-liturgy', 'fa-solid fa-floppy-disk', 'Save', /) &&
    has(/\['save-liturgy', 'fa-solid fa-floppy-disk', 'Save liturgy'\]/) && has(/label: 'Save This Liturgy…'/));
  check('Add to Order starts closed, and an old saved "open" does not count',
    has(/var _lbdLibOn = false;/) && has(/if \(typeof p\.lib === 'boolean' && p\.libV === 2\) _lbdLibOn = p\.lib;/));
  check('Liturgy holds what the Liturgies menu did, and that menu is gone',
    has(/case 'ins-liturgy': _lbdOpenLitMenu\(btn\); break;/) && !has(/b\('menu-liturgies'/));
  check('Shift+Enter: a new slide is not tidied away while the cursor is in it',
    has(/if \(_lbdIsActive\(\) && !_lbdFocusIn\(c\.item\)\) _lbdDropEmptySlides\(c\.item\);/));
  check('and in a text slide the words after the cursor go on to a new one',
    has(/if \(e\.key === 'Enter' && f === 'content-text' && \(e\.ctrlKey \|\| e\.metaKey \|\| e\.shiftKey\)\) \{/) && has(/function _lbdBreakText\(el\) \{/));
  // All Slides: the whole liturgy, or one part, as one text.
  check('All Slides is in the ribbon, a phone\'s More, each part\'s own button and its options',
    has(/b\('all-slides', 'fa-solid fa-align-left', 'All Slides', /) && has(/case 'all-slides': lbdAllSlides\(\); break;/) &&
    has(/case 'el-allslides': lbdAllSlides\(c\.item\); break;/) && has(/data-act="el-allslides"/) &&
    has(/\{ label: 'All Slides: the whole liturgy as one text', icon: 'fa-solid fa-align-left', run: function\(\) \{ lbdAllSlides\(\); \} \}/) &&
    has(/run: function\(\) \{ lbdAllSlides\(it\.id\); \} \}\);/));
  const asNames = ['_lbdAsNorm', '_lbdAsSlides', '_lbdAsText', '_lbdAsParse'];
  const asSrc = asNames.map(n => extractFn(n, true));
  check('the text and its reading back are functions of their own', asSrc.every(Boolean));
  if (asSrc.every(Boolean)) {
    const A = new Function(asSrc.join('\n') + '\nreturn {' + asNames.join(',') + '};')();
    const entries = [
      { type: 'section', head: '1. Invocation' },
      { type: 'item', id: 'i1', head: 'Liturgy: Invocation', slides: ['L: In the Name\n\nC: Amen.', 'L: Almighty God'] },
      { type: 'section', head: '2. Praise' },
      { type: 'song', id: 's1', head: 'Song: Come', title: 'Come' },
      { type: 'item', id: 't1', head: 'Text', slides: ['Welcome'] }
    ];
    const text = A._lbdAsText(entries);
    check('the text: "#" a section, "##" a part, "---" between slides, a song by name alone',
      text === '# 1. Invocation\n## Liturgy: Invocation\nL: In the Name\n\nC: Amen.\n---\nL: Almighty God\n\n# 2. Praise\n## Song: Come\n\n## Text\nWelcome', JSON.stringify(text));
    const back = A._lbdAsParse(text, entries);
    check('...and read back, each part has its own words again',
      !back.error && back.parts.length === 3 && JSON.stringify(back.parts[0].slides) === JSON.stringify(entries[1].slides) &&
      back.parts[1].type === 'song' && JSON.stringify(back.parts[2].slides) === JSON.stringify(['Welcome']), JSON.stringify(back));
    const edited = A._lbdAsParse(text.replace('L: Almighty God', 'L: Almighty God,\n---\nwho knows our hearts').replace('## Liturgy: Invocation', '## Liturgy: The Invocation'), entries);
    check('...a new "---" is a new slide, and a heading\'s new name is read', !edited.error && edited.parts[0].slides.length === 3 && edited.parts[0].head === 'Liturgy: The Invocation');
    check('...a heading taken out is refused, not guessed at', !!A._lbdAsParse(text.replace('## Text\n', ''), entries).error);
    check('...and so are words under a song, which are kept in the Songbook', /Songbook/.test(A._lbdAsParse(text.replace('## Song: Come\n', '## Song: Come\nla la\n'), entries).error || ''));
    check('...and words under a section but no part', !!A._lbdAsParse('# 1. Invocation\nstray words\n' + text.split('\n').slice(1).join('\n'), entries).error);
  }
  const putSrc = extractFn('_lbdAsPut', true), insSrc = extractFn('_lbdInsertItem', true), renSrc = extractFn('_lbdRenumber', true);
  if (putSrc && insSrc && renSrc && asSrc.every(Boolean)) {
    const P = new Function('var currentOrderData = { id: "o1", allItems: [] };\nfunction _lbdPfx() { return "o1__"; }\nvar _n = 0; function _lbdUid() { return "u" + (++_n); }\n' +
      asSrc.join('\n') + '\n' + insSrc + '\n' + renSrc + '\n' + putSrc + '\nreturn { put: _lbdAsPut, data: function() { return currentOrderData; } };')();
    const A0 = { index: 0, content: 'A', richHtml: '<b>A</b>', background: 'bg-a' }, B0 = { index: 1, content: 'B', richHtml: null, background: 'bg-b' }, C0 = { index: 2, content: 'C', richHtml: null, background: '' };
    const lit = { id: 'l1', itemType: 'liturgy', title: 'Invocation', sectionId: 's', slides: [A0, B0, C0] };
    const ch = P.put(lit, { head: 'Liturgy: Invocation', slides: ['A', 'X', 'C'] });
    check('Apply keeps an unchanged slide as it was (its formatting too), and a changed one keeps its background, as plain words',
      ch && lit.slides[0] === A0 && lit.slides[2] === C0 && lit.slides[1].content === 'X' && lit.slides[1].richHtml === null && lit.slides[1].background === 'bg-b');
    const lit2 = { id: 'l2', itemType: 'liturgy', title: 'Gloria', sectionId: 's', slides: [A0, C0] };
    P.put(lit2, { head: 'Liturgy: Gloria in Excelsis', slides: ['C', 'A'] });
    check('...a slide moved is the same slide, and a new name is the part\'s title', lit2.slides[0] === C0 && lit2.slides[1] === A0 && lit2.title === 'Gloria in Excelsis' && lit2.slides[0].index === 0);
    const same = { id: 'l3', itemType: 'liturgy', title: 'Creed', sectionId: 's', slides: [{ index: 0, content: 'We believe  \n', background: '' }] };
    check('...and words unchanged but for trailing spaces are not a change', P.put(same, { head: 'Liturgy: Creed', slides: ['We believe'] }) === false);
    const d = P.data(), tx = { id: 'o1__content_s_1', itemType: 'content', sectionId: 's', content: { text: 'Welcome' }, slides: [] };
    d.allItems.push(tx);
    P.put(tx, { head: 'Text', slides: ['Welcome!', 'Notices'] });
    check('a text part given two slides becomes two text parts, the new one straight after it',
      tx.content.text === 'Welcome!' && d.allItems.length === 2 && d.allItems[1].itemType === 'content' && d.allItems[1].content.text === 'Notices' && d.allItems[1].sectionId === 's');
  }
  check('Apply is one undoable change, and none at all when nothing changed',
    has(/_lbdChange\(function\(\) \{\r?\n\s*p\.parts\.forEach\(function\(part\) \{\r?\n\s*if \(part\.type !== 'item'\) return;\r?\n\s*var it = _lbdItem\(part\.id\);\r?\n\s*if \(it && _lbdAsPut\(it, part\)\) changed\+\+;\r?\n\s*\}\);\r?\n\s*if \(!changed\) return false;/));
  check('closing All Slides with changes not applied asks first, with its own words',
    has(/_lbdSheetDismiss\(\); return; \}\r?\n\s*var btn = e\.target\.closest/) && has(/if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); _lbdSheetDismiss\(\); return; \}/) &&
    has(/_sbVerAsk\('Close without applying\?', 'The changes made here will be lost\.', 'Discard changes'\)/));
  check('on a touch screen Enter is the slide break, before it can become a new line',
    has(/window\.matchMedia\('\(hover: none\) and \(pointer: coarse\)'\)\.matches/) &&
    has(/if \(e\.key === 'Enter' && !e\.ctrlKey && !e\.metaKey && !e\.altKey && _lbdTouchKeys\(\)\) \{\r?\n\s*e\.preventDefault\(\);\r?\n\s*_lbdKeyDoneAt = Date\.now\(\);\r?\n\s*if \(e\.shiftKey\) _lbdNewLineAtCaret\(\);\r?\n\s*else if \(f === 'slide'\) _lbdBreakAt\(el\);\r?\n\s*else _lbdBreakText\(el\);/) &&
    SRC.indexOf("_lbdTouchKeys()) {") < SRC.indexOf("if (e.key === 'Enter' && f === 'slide' && !e.altKey) { e.preventDefault(); _lbdLineBreak(); return; }"));
  check('...and an Android keyboard\'s Enter and Backspace, which keydown cannot read, are caught as they would act, never twice',
    has(/host\.addEventListener\('beforeinput', _lbdOnBeforeInput\);/) &&
    has(/if \(Date\.now\(\) - _lbdKeyDoneAt < 400\) \{ e\.preventDefault\(\); return; \}/) &&
    has(/if \(it === 'insertParagraph'\) \{\r?\n\s*e\.preventDefault\(\);\r?\n\s*if \(f === 'slide'\) _lbdBreakAt\(el\); else _lbdBreakText\(el\);/) &&
    has(/if \(car && car\.collapsed && car\.start === 0 && c\.idx > 0\) \{ e\.preventDefault\(\); _lbdMergeAt\(c\.item, c\.idx\); \}/));
  check('a New line key on the formatting bar and over the phone\'s keyboard, shown only on a touch screen',
    has(/fb\('ins-line', /) && has(/kb\('ins-line', /) && has(/case 'ins-line': _lbdNewLineAtCaret\(\); break;/) &&
    has(/\.lbw-fb\[data-act="ins-line"\], \.lbw-kb-b\[data-act="ins-line"\] \{ display: none; \}\r?\n@media \(hover: none\) and \(pointer: coarse\) \{\r?\n\s*\.lbw-fb\[data-act="ins-line"\], \.lbw-kb-b\[data-act="ins-line"\] \{ display: inline-flex; \}/));
  check('Add a song offers a new song: in its head, and when a search finds nothing, titled with the search',
    has(/'<button type="button" class="lbd-head-btn" data-sact="new-song"/) &&
    has(/if \(!rows\.length && q\) box\.insertAdjacentHTML\('beforeend',\r?\n\s*'<button type="button" class="lbd-write" data-sact="new-song">/) &&
    has(/\} else if \(act === 'new-song'\) \{\r?\n\s*var nsSec = st\.sectionId, nsAfter = st\.after, nsTitle = String\(st\.q \|\| ''\)\.trim\(\), nsWait = !!st\.wait;\r?\n\s*_lbdCloseSheet\(\);\r?\n\s*_lbdNewSong\(nsSec, nsAfter, nsTitle, nsWait\);/));
  check('...the saved song goes into the section it was asked from, only while that order is in the builder',
    has(/window\._lhcNewSongThen = function\(songId\) \{\r?\n\s*if \(!currentOrderData \|\| currentOrderData\.id !== orderId \|\| !_lbdIsActive\(\)\) \{/) &&
    has(/if \(_lbdAddSong\(secId, lib, after\) !== false\) showToast\(/));
  check('...the Add Song form hands it over once the library has it, taken before the form closes',
    has(/var _then = window\._lhcNewSongThen;\r?\n\s*window\._lhcNewSongThen = null;/) &&
    SRC.indexOf('var _then = window._lhcNewSongThen;') > 0 &&
    SRC.indexOf('var _then = window._lhcNewSongThen;') < SRC.indexOf("closeModal('addSongModal');", SRC.indexOf('var _then = window._lhcNewSongThen;')) &&
    // Since 2026-12-30 the hand-over is its own function, run whether or not
    // the library could be read again (gotcha 237).
    has(/try \{ _then\(songData\.id\); \} catch \(e\) \{ console\.error\(e\); \}/) &&
    has(/loadSongs\(\)\.then\(_hand, function\(err\) \{/));
  check('...and a form closed without saving hands nothing over',
    has(/if \(modalId === 'addSongModal'\) window\._lhcNewSongThen = null;/));
  check('the pickers\' rows are told apart by a firmer border',
    has(/\.lbd-result \{\r?\n\s*display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 12px; text-align: left;\r?\n\s*border: 2px solid #d6e4da;/));
  // Sharing the liturgy on WhatsApp: the message itself, run.
  const msgSrc = extractFn('_lbdShareMessage', true), headSrc = extractFn('_lbdShareHead', true), hasDateSrc = extractFn('_lbdTitleHasDate', true);
  check('the liturgy\'s WhatsApp message is built by a pure function', !!(msgSrc && headSrc && hasDateSrc));
  if (msgSrc && headSrc && hasDateSrc) {
    const msg = new Function(hasDateSrc + '\n' + headSrc + '\n' + msgSrc + '\nreturn _lbdShareMessage;')();
    const head = new Function(hasDateSrc + '\n' + headSrc + '\nreturn _lbdShareHead;')();
    const sections = [
      { title: '1. Invocation', lines: [{ text: 'Invocation', words: 'L: In the Name of the Father.\n\nC: Amen.' }] },
      { title: '4. Praise', lines: [{ text: '\u266a Medley: A (D) + B (G)', words: '' }] },
      { title: '6. Readings', lines: [{ text: 'Gospel: Matthew 25:1-13', words: '' }] },
      { title: '8. Sermon', lines: [] }
    ];
    const outline = msg({ title: 'Service - 24 Dec 2026', sub: 'Thursday, 24 December 2026 · Christmas Eve', date: '24 Dec 2026', occasion: 'Christmas Eve',
      sections: sections, link: 'https://x/?order=o1&view=builder' });
    check('a link to the order of service: "The Liturgy for <service - date - occasion>." in bold, one line, then the link, and nothing else',
      outline === '*The Liturgy for Service - 24 Dec 2026 - Christmas Eve.*\nClick link to open full\nhttps://x/?order=o1&view=builder', JSON.stringify(outline));
    check('...the date added when the service\'s name has none, and the day left out when the name says it',
      head('Christmas Eve Candlelight', '24 Dec 2026', 'Christmas Eve') === 'Christmas Eve Candlelight - 24 Dec 2026' &&
      head('Lessons and Carols.', '20 Dec 2026', '') === 'Lessons and Carols - 20 Dec 2026', head('Christmas Eve Candlelight', '24 Dec 2026', 'Christmas Eve'));
    check('...a name that already has its date, however written, is not given it again',
      ['Service - 24 Dec 2026', 'Service - Nov 8', 'Carols 24/12', 'Service 2026-12-24', 'Advent Sunday 29th November'].every((t) => head(t, '9 Sep 2027', '') === t.replace(/[\s.]+$/, '')),
      ['Service - 24 Dec 2026', 'Service - Nov 8', 'Carols 24/12'].map((t) => head(t, '9 Sep 2027', '')).join(' | '));
    check('...a month in a word is no date ("Service of May praise"), and asterisks cannot break the bold',
      head('Service of May praise', '3 May 2027', '') === 'Service of May praise - 3 May 2027' && head('*Bold* Service', '1 Jan 2027', 'Watchnight') === 'Bold Service - 1 Jan 2027 - Watchnight' &&
      head('', '', '') === 'Order of Worship', head('*Bold* Service', '1 Jan 2027', 'Watchnight'));
    check('...and the sender passes the short date and the day, and the old lines are gone',
      has(/var occ = _lbdOccasion\(\), sub = \[_lbdLongDate\(o\), occ\]\.filter\(Boolean\)\.join\(' · '\);/) &&
      has(/sub: sub, date: _lbdShortDate\(o\), occasion: occ, words: !!words,/) && !has(/'The order of service, in the Liturgy Builder:'/));
    const sdSrc = extractFn('_lbdShortDate', true), sdayVar = extractVar('_LBD_MON3', true);
    check('the short date is written out by hand: "24 Dec 2026"', !!(sdSrc && sdayVar) &&
      new Function('_lbdServiceDay', sdayVar + '\n' + sdSrc + '\nreturn _lbdShortDate;')(() => new Date(2026, 11, 24))({ serviceDate: 'Dec 24' }) === '24 Dec 2026');
    const words = msg({ title: 'Service - Nov 8', words: true, sections: sections, link: 'https://x/?order=o1&view=liturgy' });
    check('every word: each part by name and then its words, a reading by its reference, and no run of empty lines',
      words.indexOf('*1. Invocation*\n_Invocation_\nL: In the Name of the Father.\n\nC: Amen.\n\n*4. Praise*\n\u266a Medley') > 0 &&
      words.indexOf('Gospel: Matthew 25:1-13') > 0 && !/\n\n\n/.test(words) && words.indexOf('Open it in the Liturgy Book: https://x/?order=o1&view=liturgy') > 0, words);
  }
  check('WhatsApp is in the ribbon after Save / Load, in a phone\'s More, and the Liturgy Book\'s Share opens it',
    has(/b\('share-wa', 'fa-brands fa-whatsapp', 'WhatsApp' \+ dd, /) && has(/case 'share-wa': _lbdShareMenu\(btn\); break;/) &&
    has(/\{ label: 'WhatsApp: a link to the order of service', icon: 'fa-brands fa-whatsapp', run: function\(\) \{ lbdShareWhatsApp\(false\); \} \}/) &&
    has(/function lb2Share\(btn\) \{ _lbdShareMenu\(btn \|\| /) && !has(/showToast\('Share coming soon'/));
  // A section's parts are one order now (gotcha 154): the songs that stand
  // together are a line each, a medley one line.
  check('...its parts in the page\'s order: each run of songs (a medley as one, in the key sung) where it stands among the rest',
    has(/_woUnits\(_woRunWithMedleys\(run, md\), md\)\.forEach\(function\(u\) \{\r?\n\s*var bits = u\.items\.map\(function\(s\) \{ var k = _sbSungKey\(s\);/) &&
    has(/\(so\.seq \|\| \[\]\)\.forEach\(function\(o\) \{\r?\n\s*if \(o\.song\) \{ run\.push\(o\.song\); return; \}/) &&
    has(/items\.forEach\(function\(it\) \{ if \(!used\[it\.id\]\) ordered\.push\(\{ it: it, label: '' \}\); \}\);/));
  check('...every word ending with a link to its Liturgy Book, the order of service a link to the builder, and the deep links open them',
    has(/return base \+ '\?order=' \+ encodeURIComponent\(currentOrderData\.id\) \+ '&view=' \+ \(view \|\| 'liturgy'\);/) &&
    has(/sections: words \? _lbdShareSections\(\) : \[\], link: _lbdShareUrl\(words \? 'liturgy' : 'builder'\) \}\);/) &&
    has(/\} else if \(deepView === 'liturgy'\) \{/) && has(/window\.WO\.openLiturgyBook\(\);\r?\n\s*\}\r?\n\s*\}, 500\);/) &&
    has(/\} else if \(deepView === 'builder'\) \{/) && has(/window\.WO\.selectOrder\('liturgy'\);\r?\n\s*\}\r?\n\s*\}, 500\);/));
  check('...saving first anything still waiting, so the link opens what was shared',
    has(/function lbdShareWhatsApp\(words\) \{\r?\n[^\n]*\r?\n[^\n]*\r?\n\s*if \(_autoSaveTimer\) \{ clearTimeout\(_autoSaveTimer\); _autoSaveTimer = null; try \{ saveCurrentOrder\(true\); \} catch \(e\) \{\} \}/));
  check('a long message goes by a phone\'s share sheet, or is copied with WhatsApp opened, not crammed into a link',
    has(/if \(text\.length <= 3500\) \{ window\.open\(window\.lhcWhatsAppUrl\(text\), '_blank', 'noopener'\); return; \}/) &&
    has(/if \(touch && navigator\.share\) \{ navigator\.share\(\{ text: text \}\)\.catch\(function\(\) \{\}\); return; \}/) &&
    has(/copied = document\.execCommand\('copy'\);/));
  // (2026-12-12, gotcha 153: a phone's is in the first row of the header's ⋯.)
  check('the Songbook has WhatsApp first of its desk top bar\'s buttons, before the Inbox, and first in a phone\'s More after Share',
    has(/'<div class="sbm-top__right">' \+\r?\n[^\n]*\r?\n\s*'<button class="sbm-top__wa" onclick="WO\.sbShareWhatsApp\(\)"/) &&
    has(/q\('fa-brands fa-whatsapp', 'WhatsApp', 'WO\.sbmCloseSheet\(\);WO\.sbShareWhatsApp\(\)', '#16a34a'\)/));
  // Export: the whole liturgy as a PDF or a Word document.
  check('Export is in the ribbon beside WhatsApp, and in a phone\'s More: a PDF or a Word document',
    has(/b\('menu-export', 'fa-solid fa-file-arrow-down', 'Export' \+ dd, /) && has(/case 'menu-export': _lbdExportMenu\(btn\); break;/) &&
    has(/\{ label: 'Export: a PDF document', icon: 'fa-regular fa-file-pdf', run: function\(\) \{ lbdExport\('pdf'\); \} \}/) &&
    has(/\{ label: 'Export: a Word document', icon: 'fa-regular fa-file-word', run: function\(\) \{ lbdExport\('docx'\); \} \}/));
  const paraSrc = extractFn('_lbdExportParas', true), spkVar = extractVar('_LBD_SPK', true), pplVar = extractVar('_LBD_SPK_PEOPLE', true);
  check('the words are read into paragraphs of lines, each with its speaker', !!(paraSrc && spkVar && pplVar));
  if (paraSrc && spkVar && pplVar) {
    const paras = new Function('isChordLineGlobal', spkVar + '\n' + pplVar + '\n' + paraSrc + '\nreturn _lbdExportParas;')(l => /^[A-G][#b]?m?(\s+[A-G][#b]?m?)*\s*$/.test(l.trim()));
    const lit = paras(['L: The Lord be with you\n  \nC: And also with you.', 'Prayer of The Day\n  \nL: Let us pray\n  \nC :', 'Grant us your peace.']);
    const flat = lit.reduce((a, p) => a.concat(p.lines), []);
    const line = t => flat.find(l => l.text === t) || {};
    check('a speaker is named once and the people\'s lines are theirs',
      line('The Lord be with you').who === 'L' && !line('The Lord be with you').people && line('And also with you.').people);
    check('...a slide that names its own speakers starts afresh, so its title is nobody\'s',
      line('Prayer of The Day').who === '' && !line('Prayer of The Day').people && !line('Prayer of The Day').indent);
    check('...and a name with no words after it ("C :") carries nothing into the next slide',
      !line('Grant us your peace.').people && !line('Grant us your peace.').indent);
    const conf = paras(['C: we confess that we are in bondage to sin', 'We have sinned against You in thought, word and deed,']).reduce((a, p) => a.concat(p.lines), []);
    check('...but the people\'s confession runs on into a slide that names nobody', conf.length === 2 && conf[1].people && conf[1].who === '');
    const song = paras(['[Verse]\nD G D\nCome, now is the time to worship\n\n[Chorus]\nOne day every tongue'], { song: true });
    check('a song\'s section names become labels and its chord lines are left out',
      JSON.stringify(song.map(p => p.label || p.lines.map(l => l.text).join('/'))) === JSON.stringify(['Verse', 'Come, now is the time to worship', 'Chorus', 'One day every tongue']), JSON.stringify(song));
  }
  const pdfText = extractFn('_lbdPdfText', true);
  if (pdfText) {
    const T = new Function(pdfText + '\nreturn _lbdPdfText;')();
    check('the PDF keeps the Windows Latin set (quotes, dashes) and changes or drops what its fonts cannot draw',
      T('\u201cA\u201d \u2013 B \u2014 \u2018c\u2019 \u266a \u2192 \u00e9 \u2026') === '\u201cA\u201d \u2013 B \u2014 \u2018c\u2019  -> \u00e9 \u2026', JSON.stringify(T('\u201cA\u201d \u2013 B \u2014 \u2018c\u2019 \u266a \u2192 \u00e9 \u2026')));
  }
  const docxNames = ['_lbdX', '_lbdDocxRun', '_lbdDocxP', '_lbdVerseRuns', '_lbdExportCol', '_lbdDocxXml', '_lbdDocxStyles'];
  const docxSrc = docxNames.map(n => extractFn(n, true));
  check('the Word document is written by its own functions', docxSrc.every(Boolean));
  if (docxSrc.every(Boolean)) {
    // The helpers the export gained on 2026-12-09, when the source has them.
    const docxExtra = ['_lbdSpeakerCol', '_lbdDocxPt', '_lbdOvLabel', '_lbdDocxLines', '_lbdDocxOvCols', '_lbdDocxOvScale', '_lbdDocxOv', '_lbdDocxKeeps'].map(n => extractFn(n, true)).filter(Boolean).concat([extractVar('_LBD_GEORGIA_B', true)].filter(Boolean));
    const D = new Function(docxExtra.concat(docxSrc).join('\n') + '\nreturn {' + docxNames.join(',') + '};')();
    const model = { service: 'Nov 8 & "Test" <draft>', date: 'Sunday, 8 November 2026', occasion: 'Pentecost 24', notes: 'Banner',
      sections: [
        { num: 1, title: 'Invocation', notes: 'Stand', parts: [{ kind: 'Liturgy', title: 'Invocation', paras: [{ label: '', lines: [{ who: 'L', people: false, indent: true, text: 'In the Name' }, { who: 'C', people: true, indent: true, text: 'Amen.' }] }] }] },
        { num: 2, title: 'Praise', notes: '', parts: [{ kind: 'Song', title: 'Come', meta: 'Key D', notes: 'Soft', paras: [{ label: 'Verse', lines: [] }, { label: '', lines: [{ who: '', people: false, indent: false, text: 'Come, now' }] }] }] },
        { num: 3, title: 'Readings', notes: '', parts: [{ kind: 'Gospel', title: 'Matthew 25', verses: true, paras: [{ label: '', lines: [{ who: '', people: false, indent: false, text: '[1] Then the kingdom' }] }] }] },
        { num: 4, title: 'Sermon', notes: '', parts: [] },
        { num: 5, title: 'Welcome', notes: '', parts: [{ kind: 'Text', title: '', paras: [{ label: '', lines: [{ who: '', people: false, indent: false, text: 'Hello' }] }] }] }
      ] };
    const xml = D._lbdDocxXml(model), sty = D._lbdDocxStyles();
    // The children of a w:pPr or w:rPr, in the order they appear (one level down).
    const kids = body => { const out = []; let depth = 0; const re = /<(\/?)w:([A-Za-z]+)[^>]*?(\/?)>/g; let m; while ((m = re.exec(body))) { if (m[1]) { depth--; continue; } if (!depth) out.push(m[2]); if (!m[3]) depth++; } return out; };
    const PPR = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
    const RPR = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
    const badOrder = (text, tag, seq) => { const bad = []; const re = new RegExp('<w:' + tag + '>([\\s\\S]*?)</w:' + tag + '>', 'g'); let m; while ((m = re.exec(text))) { const k = kids(m[1]), at = k.map(x => seq.indexOf(x)); if (at.some(i => i < 0) || at.some((v, i) => i && v < at[i - 1])) bad.push(k.join(',')); } return bad; };
    const bad = badOrder(xml, 'pPr', PPR).concat(badOrder(sty, 'pPr', PPR), badOrder(xml, 'rPr', RPR), badOrder(sty, 'rPr', RPR));
    check('every paragraph\'s and run\'s formatting lists its settings in the order Word\'s schema demands', bad.length === 0, bad.join(' | '));
    check('...the sections (and the overview) are Word\'s own Heading 1, the parts Heading 2, the speakers\' lines hang from a tab',
      (xml.match(/<w:pStyle w:val="Heading1"\/>/g) || []).length === 6 && (xml.match(/<w:pStyle w:val="Heading2"\/>/g) || []).length === 3 &&
      /<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"\/>/.test(sty) && /<w:ind w:left="680" w:hanging="680"\/>/.test(sty) &&
      /<w:pStyle w:val="LbdLine"\/>(?:<w:keepNext\/>)?<\/w:pPr><w:r><w:rPr><w:b\/><w:color w:val="14532D"\/><\/w:rPr><w:t xml:space="preserve">L:<\/w:t><\/w:r><w:r><w:tab\/><\/w:r>/.test(xml));
    check('...a verse number is raised, a plain text slide has no heading of its own, and names are escaped',
      /<w:vertAlign w:val="superscript"\/><\/w:rPr><w:t xml:space="preserve">1<\/w:t>/.test(xml) && xml.indexOf('>Text<', xml.indexOf('</w:tbl>')) === -1 &&
      xml.indexOf('Nov 8 &amp; &quot;Test&quot; &lt;draft&gt;') > 0 && xml.indexOf('<draft>') === -1);
    check('...on A4, with a footer that numbers the pages',
      /<w:sectPr><w:footerReference w:type="default" r:id="rId2"\/><w:pgSz w:w="11906" w:h="16838"\/>/.test(xml) &&
      has(/<w:fldSimple w:instr=" PAGE ">/) && has(/<w:fldSimple w:instr=" NUMPAGES ">/));
  }
  check('the PDF is A4 and compressed; the .docx is deflated, under Word\'s own type',
    has(/var doc = new J\(\{ unit: 'pt', format: 'a4', compress: true \}\);/) &&
    has(/zip\.generateAsync\(\{ type: 'blob', compression: 'DEFLATE', compressionOptions: \{ level: 6 \}, mimeType: 'application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document' \}\)/));
  const MIG = path.join(__dirname, '..', 'migrations', '2026-11-01_service_liturgies.sql');
  const sql = fs.existsSync(MIG) ? fs.readFileSync(MIG, 'utf8') : '';
  check('the migration makes the table, readable through the app\'s key',
    /create table if not exists public\.service_liturgies/.test(sql) && /occasion_id\s+text not null/.test(sql) && /data\s+jsonb not null/.test(sql) &&
    /create policy "anon_all_service_liturgies"/.test(sql));
})();

// ---------------------------------------------------------------------------
// The export lays nothing over anything, 2pt larger (2026-12-09, the operator)
// ---------------------------------------------------------------------------
// "Service - 24 Dec 2026 · Order of Worship" came out of Export with
// "Pastor:" printed over "So let us put aside..." and "Congregation:" over
// "Lord, have mercy": the speakers' column was a fixed 30pt, and those names
// are two and three times that. "Can you ensure that no texts get clashed at
// all and also increase the font size by 2px overall."
//
// The real _lbdExportPdf is run against a jsPDF stand-in that records every
// piece of text it is asked to draw -- where, at what size, and how wide by
// the same measure the layout itself was given -- and every page is checked
// for any two pieces that overlap. The stand-in's widths are rough Times
// widths, not jsPDF's own; what matters is that the layout measures with
// them rather than assuming.
console.log('\nThe export: nothing drawn over anything, every size 2pt larger');
(function() {
  const need = ['_lbdPdfText', '_lbdVerseRuns', '_lbdExportCol', '_lbdExportPdf'].map(n => extractFn(n, true));
  const extra = ['_lbdSpeakerCol', '_lbdOvLabel'].map(n => extractFn(n, true)).filter(Boolean);
  const paraSrc = extractFn('_lbdExportParas', true), spkVar = extractVar('_LBD_SPK', true), pplVar = extractVar('_LBD_SPK_PEOPLE', true);
  if (!need.every(Boolean) || !(paraSrc && spkVar && pplVar)) { check('the PDF is laid out by its own functions', false); return; }
  const paras = new Function('isChordLineGlobal', spkVar + '\n' + pplVar + '\n' + paraSrc + '\nreturn _lbdExportParas;')(l => /^[A-G][#b]?m?(\s+[A-G][#b]?m?)*\s*$/.test(l.trim()));

  // Rough Times widths, in ems; bold a little wider, Helvetica wider still.
  const em = (ch, f, st) => {
    let e = /[A-Z]/.test(ch) ? (ch === 'W' || ch === 'M' ? 0.9 : ch === 'I' ? 0.4 : 0.72)
      : /[a-z]/.test(ch) ? ('iljt'.indexOf(ch) >= 0 ? 0.3 : 'mw'.indexOf(ch) >= 0 ? 0.75 : 0.5)
      : /[0-9]/.test(ch) ? 0.5 : ch === ' ' ? 0.25 : 0.35;
    if (/bold/.test(st)) e *= 1.07;
    if (f === 'helvetica') e *= 1.12;
    return e;
  };
  const W = 595.28, H = 841.89, L = 64, R = W - 64, FOOT = H - 46;
  function runPdf(model) {
    const draws = [], lines = [];
    draws.lines = lines;
    function Doc() {
      const d = this;
      d.pages = 1; d.page = 1; d.f = 'times'; d.st = 'normal'; d.sz = 16; d.dc = [0, 0, 0]; d.lw = 1;
      d.internal = { pageSize: { getWidth: () => W, getHeight: () => H } };
      d.setProperties = () => {}; d.setTextColor = () => {};
      d.setDrawColor = (...c) => { d.dc = c; }; d.setLineWidth = w => { d.lw = w; };
      d.line = (x1, y1, x2, y2) => { lines.push({ page: d.page, x1, y1, x2, y2, color: d.dc, width: d.lw }); };
      d.setFont = (f, st) => { d.f = f; d.st = st || 'normal'; };
      d.setFontSize = s => { d.sz = s; };
      d.getTextWidth = t => String(t).split('').reduce((a, ch) => a + em(ch, d.f, d.st), 0) * d.sz;
      d.text = (t, x, y, o) => {
        t = String(t);
        draws.push({ page: d.page, t, x, y, size: d.sz, f: d.f, st: d.st, w: d.getTextWidth(t) + (o && o.charSpace ? o.charSpace * t.length : 0) });
      };
      d.addPage = () => { d.pages++; d.page = d.pages; };
      d.getNumberOfPages = () => d.pages;
      d.setPage = n => { d.page = n; };
      d.output = () => 'blob';
    }
    const fn = new Function('window', 'showToast', extra.concat(need).join('\n') + '\nreturn _lbdExportPdf;');
    fn({ jspdf: { jsPDF: Doc } }, () => {})(model);
    return draws;
  }
  const box = d => ({ page: d.page, t: d.t, x0: d.x, x1: d.x + d.w, top: d.y - 0.75 * d.size, bot: d.y + 0.25 * d.size, foot: Math.abs(d.y - (H - 32)) < 0.01 });
  function clashes(draws) {
    const out = [], bs = draws.filter(d => /\S/.test(d.t)).map(box), e = 0.01;
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.page === b.page && a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.top < b.bot - e && b.top < a.bot - e) out.push('p' + a.page + ' "' + a.t + '" / "' + b.t + '"');
    }
    return out;
  }
  const P = (kind, title, texts, more) => Object.assign({ kind, title, notes: '', paras: paras(texts, kind === 'Song' ? { song: true } : undefined) }, more || {});
  const confession = P('Liturgy', 'CONFESSION OF SINS', ['Pastor: So let us put aside the deeds of darkness and put on the Armor of light. Brothers and Sisters in Christ, in obedience to God, we confess our sins now before Him. (moment of silence)']);
  const prayer = P('Prayer', 'Prayer of Confession', ['L: O God, we live in darkness, ignoring the power of the light of the world\nCongregation: Lord, have mercy\n\nL: We live in ignorance, failing to acknowledge the wisdom of your word.\nCongregation: Christ, have mercy.\n\nL: We live in turmoil, shunning the peace that passes all understanding.\nCongregation: Christ, have mercy\nand grant us your peace\n\nL: May Christ come to enlighten our hearts and to grant us True Wisdom and Peace']);
  const model = {
    service: 'Service - 24 Dec 2026 - Christmas Eve Candlelight Service of Lessons and Carols with Holy Communion and the Lighting of the Christ Candle',
    date: 'Thursday, 24 December 2026', occasion: 'Christmas Eve',
    notes: 'Candles are handed out at the door. The ushers light the first candle from the Christ Candle during the last carol; the lights are dimmed for Silent Night and raised again for the blessing.',
    sections: [
      { num: 1, title: 'Confession of Sins', notes: 'Kneel, or sit, as you are able.', parts: [confession] },
      { num: 2, title: 'Prayer of Confession', notes: '', parts: [prayer, prayer, prayer] },
      { num: 3, title: 'Scripture Readings: the Prophecy, the Promise, and the Birth of the Christ Child in Bethlehem of Judea', notes: '', parts: [
        P('Gospel', 'Luke 2:1-20', ['[1] In those days a decree went out from Caesar Augustus that all the world should be registered. [2] This was the first registration when Quirinius was governor of Syria. [18] And all who heard it wondered at what the shepherds told them.'], { verses: true })] },
      { num: 4, title: 'Hymn', notes: '', parts: [P('Song', 'Silent Night', ['[Verse 1]\nC G C\nSilent night, holy night, all is calm, all is bright\n\n[Verse 2]\nShepherds quake at the sight'], { meta: 'Key C · Franz Gruber', notes: 'Candles lit from verse 3' })] },
      { num: 5, title: 'Links', notes: '', parts: [P('Text', '', ['Find the carols at https://example.org/' + 'carols-and-lessons-'.repeat(14) + 'end'])] },
      { num: 6, title: 'Absolution', notes: '', parts: [confession, prayer, confession, prayer] }
    ]
  };
  const draws = runPdf(model);
  const pages = Math.max.apply(null, draws.map(d => d.page));
  const cl = clashes(draws);
  check('the PDF draws no text over other text on any page -- "Pastor:" and "Congregation:" beside their words, the footer beside the page number',
    pages >= 2 && cl.length === 0, pages + ' pages; ' + cl.length + ' clashes: ' + cl.slice(0, 4).join(' | '));
  const out = draws.filter(d => /\S/.test(d.t)).map(box).filter(b => b.x0 < L - 0.01 || b.x1 > R + 0.01 || (!b.foot && b.bot > FOOT));
  check('...nothing past either margin -- a word too long for a line is broken -- and nothing drawn into the footer',
    out.length === 0, out.slice(0, 3).map(b => 'p' + b.page + ' "' + b.t.slice(0, 30) + '" x ' + b.x0.toFixed(1) + '-' + b.x1.toFixed(1) + ' bottom ' + b.bot.toFixed(1)).join(' | '));

  // One part: its speakers' words start at one column, past its widest name.
  const one = runPdf({ service: 'S', date: '', occasion: '', notes: '', sections: [{ num: 1, title: 'Prayer', notes: '', parts: [prayer] }] });
  const lab = one.filter(d => /^(L|Congregation):$/.test(d.t));
  const firstWord = l => one.filter(d => d.page === l.page && Math.abs(d.y - l.y) < 0.01 && d.x > l.x && /\S/.test(d.t)).sort((a, b) => a.x - b.x)[0];
  const xs = lab.map(firstWord).map(d => d ? d.x : -1);
  const cont = one.find(d => d.t === 'and');
  const widest = Math.max.apply(null, lab.map(d => d.w));
  check('a part\'s lines line up: every speaker\'s words start at one column, clear of its widest name ("Congregation:") by a gap',
    lab.length === 7 && xs.every(x => x === xs[0]) && xs[0] >= L + widest + 6 && !!cont && cont.x === xs[0],
    'labels ' + lab.length + ', word x ' + xs.map(x => x.toFixed(1)).join(',') + ', widest name ' + widest.toFixed(1) + ', continuation x ' + (cont ? cont.x.toFixed(1) : 'none'));

  // A name too wide for any column: on a line of its own, its words under it.
  const longWho = { kind: 'Liturgy', title: 'Response', notes: '', paras: [{ label: '', lines: [
    { who: 'L', people: false, indent: true, text: 'The Lord be with you.' },
    { who: 'TheWholeCongregationOfTheFaithfulGathered', people: true, indent: true, text: 'Thanks be to God.' }] }] };
  const lw = runPdf({ service: 'S', date: '', occasion: '', notes: '', sections: [{ num: 1, title: 'Response', notes: '', parts: [longWho] }] });
  const lName = lw.find(d => /^TheWhole/.test(d.t)), lWord = lw.find(d => d.t === 'Thanks'), lFirst = lw.find(d => d.t === 'The' && d.x > L);
  check('a name too wide for any column goes on a line of its own, its words starting under it at the part\'s column',
    !!lName && !!lWord && !!lFirst && lWord.y > lName.y && lWord.x === lFirst.x && lWord.x < L + 160 && clashes(lw).length === 0,
    JSON.stringify({ name: lName && [lName.x, lName.y], words: lWord && [lWord.x, lWord.y], col: lFirst && lFirst.x }));

  // A section's number never runs into its name, however many there are.
  const many = runPdf({ service: 'S', date: '', occasion: '', notes: '', sections: Array.from({ length: 105 }, (_, i) => ({ num: i + 1, title: 'Hymn of Praise', notes: '', parts: [] })) });
  const nums = many.filter(d => /^\d+\.$/.test(d.t) && d.size === 17);
  const tight = nums.filter(n => { const t = many.find(d => d.page === n.page && Math.abs(d.y - n.y) < 1 && d.t === 'Hymn'); return !t || t.x < n.x + n.w + 6; });
  check('a section\'s name starts clear of its number, at 105 sections as at 1', nums.length === 105 && tight.length === 0,
    nums.length + ' numbers, ' + tight.length + ' too close: ' + tight.slice(0, 3).map(n => n.t).join(' '));

  // A part's kind stands clear of its title: its three spaces are kept, not
  // folded into one ("PRAYERPrayer of Confession" on the first real run).
  const kinds = draws.filter(d => d.t === 'LITURGY' || d.t === 'PRAYER');
  const kindGaps = kinds.map(k => { const t = draws.filter(d => d.page === k.page && Math.abs(d.y - k.y) < 0.01 && d.x > k.x && /\S/.test(d.t)).sort((a, b) => a.x - b.x)[0]; return t ? t.x - (k.x + k.w) : -1; });
  const metaGap = (() => { const k = draws.find(d => d.t === 'Night' && d.size > 14); const t = k && draws.find(d => d.page === k.page && Math.abs(d.y - k.y) < 0.01 && d.t === 'Key'); return k && t ? t.x - (k.x + k.w) : -1; })();
  check('a part\'s kind (LITURGY, PRAYER) stands a clear gap from its title, and its meta from the title too',
    kinds.length >= 4 && kindGaps.every(g => g >= 6) && metaGap >= 6, 'gaps ' + kindGaps.map(g => g.toFixed(1)).join(',') + ', meta ' + metaGap.toFixed(1));

  // Every size is 2pt larger.
  const sizeOf = (pred) => { const d = draws.find(pred); return d ? Math.round(d.size * 100) / 100 : null; };
  // The body is the pages after the overview: from the first part's kind.
  const bodyPage = (draws.find(d => d.t === 'LITURGY') || { page: 1 }).page, inBody = d => d.page >= bodyPage;
  const got = {
    kicker: sizeOf(d => d.t === 'ORDER OF WORSHIP'), title: sizeOf(d => d.page === 1 && d.t === 'Service' && d.y < 200),
    sub: sizeOf(d => d.t === 'Thursday,'), head: sizeOf(d => inBody(d) && d.t === '1.'), kind: sizeOf(d => d.t === 'LITURGY'),
    part: sizeOf(d => inBody(d) && d.t === 'CONFESSION'), meta: sizeOf(d => inBody(d) && d.t === 'Gruber'), label: sizeOf(d => inBody(d) && d.t === 'Verse'),
    note: sizeOf(d => inBody(d) && d.t === 'Kneel,'), body: sizeOf(d => inBody(d) && d.t === 'mercy'), speaker: sizeOf(d => d.t === 'Congregation:'),
    verse: sizeOf(d => inBody(d) && d.t === '18'), foot: sizeOf(d => /^Page 1 of \d+$/.test(d.t))
  };
  const want = { kicker: 10.5, title: 26, sub: 14, head: 17, kind: 9.5, part: 14.5, meta: 12, label: 12, note: 12.5, body: 14, speaker: 14, verse: 8.68, foot: 10.5 };
  check('every size in the PDF: body and speakers Times 14 (13.5 until 2026-12-18, gotcha 195), title 26, headings 17, parts 14.5, notes 12.5, labels 12, footer 10.5...',
    JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));

  // The overview (the operator, 2026-12-09: "add the overview worship of
  // order in the first page. I want it numbered as well ... make sure all of
  // it fits in one to two pages max, but make sure the text doesn't cut
  // off"): every section from the first page, numbered as the pages after it
  // number them, what is in it beside it; two pages at most, nothing cut;
  // the liturgy on the page after it.
  const ovOf = ds => {
    const head = ds.find(d => d.t === 'Overview' && d.size === 17);
    const bp = (ds.find(d => d.t === '1.' && d.size === 17) || {}).page;
    const list = head && bp ? ds.filter(d => Math.abs(d.y - (H - 32)) > 0.01 && /\S/.test(d.t) && ((d.page === head.page && d.y > head.y) || (d.page > head.page && d.page < bp))) : [];
    return { head, bp, list, pages: list.length ? Math.max.apply(null, list.map(d => d.page)) : 0, nums: list.filter(d => /^\d+\.$/.test(d.t)) };
  };
  const hasWords = (list, text) => { const have = new Set(list.map(d => d.t)); return String(text).split(/\s+/).filter(Boolean).every(w => have.has(w)); };
  const ov = ovOf(draws);
  check('the first page has the overview: every section numbered 1-6 as the pages after it number them, each name whole -- a long one wrapped, never cut -- and what is in it beside it',
    !!ov.head && ov.head.page === 1 && ov.nums.map(d => d.t).join(' ') === '1. 2. 3. 4. 5. 6.' &&
    model.sections.every(sec => hasWords(ov.list, sec.title)) && !ov.list.some(d => /…/.test(d.t)) &&
    ['CONFESSION', 'Silent', 'Night', 'Gospel:', 'Luke', 'Text'].every(w => ov.list.some(d => d.t === w)),
    JSON.stringify({ head: ov.head && ov.head.page, nums: ov.nums.map(d => d.t), missing: model.sections.filter(sec => !hasWords(ov.list, sec.title)).map(s => s.num) }));
  check('...and the liturgy starts on the page after it, its own numbers where they were',
    !!ov.head && !!ov.bp && ov.bp === ov.pages + 1 && ov.pages <= 2 && draws.filter(d => d.t === '1.' && d.size === 17).length === 1,
    'overview to page ' + ov.pages + ', the liturgy from page ' + ov.bp);
  // A service a little too long for the first page comes down in size to
  // stay on it (not below 80%, 10.8pt).
  const medM = { service: 'S', date: '', occasion: '', notes: '', sections: Array.from({ length: 26 }, (_, i) => ({ num: i + 1, title: 'Prayer ' + (i + 1), notes: '',
    parts: [P('Liturgy', 'Response', ['L: Amen'])] })) };
  const med = runPdf(medM), mov = ovOf(med), msz = mov.nums.length ? mov.nums[0].size : 0;
  check('...a service a little long for the first page stays on it: its overview comes down in size (not below 11.2pt)',
    mov.pages === 1 && msz < 14 && msz >= 11.2 && mov.nums.length === 26 && mov.bp === 2 && clashes(med).length === 0,
    JSON.stringify({ pages: mov.pages, size: msz, nums: mov.nums.length }));
  // A long service: its overview comes down in size to stay in two pages.
  const longTitle = i => 'Section ' + (i + 1) + ': the Prayers of the People and the Great Thanksgiving with the Lighting of the Candles';
  const bigM = { service: 'S', date: '', occasion: '', notes: '', sections: Array.from({ length: 36 }, (_, i) => ({ num: i + 1, title: i === 5 ? longTitle(i) : 'Hymn of Praise ' + (i + 1), notes: '',
    parts: [P('Song', 'O Come, All Ye Faithful', ['O come']), P('Gospel', 'Luke 2:1-20', ['[1] In those days'], { verses: true })] })) };
  const big = runPdf(bigM), bov = ovOf(big), bsz = bov.nums.length ? bov.nums[0].size : 0;
  const lastWords = bigM.sections.every(sec => hasWords(bov.list, sec.title)) && bov.list.some(d => d.t === 'Candles');
  check('...a long service\'s overview stays in two pages: its size comes down (not below 9.8pt), and no section, name or word of one is dropped',
    bov.pages === 2 && bsz < 14 && bsz >= 9.8 && bov.nums.length === 36 && bov.nums.every((d, i) => d.t === (i + 1) + '.') && lastWords && clashes(big).length === 0,
    JSON.stringify({ pages: bov.pages, size: bsz, nums: bov.nums.length, words: lastWords, clashes: clashes(big).slice(0, 2) }));
  // Too long even at 70%: it runs on rather than lose a line.
  const hugeM = { service: 'S', date: '', occasion: '', notes: '', sections: Array.from({ length: 130 }, (_, i) => ({ num: i + 1, title: 'Hymn of Praise ' + (i + 1), notes: '',
    parts: [P('Song', 'Joy to the World', ['Joy']), P('Liturgy', 'Response', ['L: Amen'])] })) };
  const huge = runPdf(hugeM), hov = ovOf(huge);
  check('...and one too long even at 70% (9.8pt) runs on to a third page rather than lose a line',
    hov.pages >= 3 && hov.nums.length === 130 && hov.nums[0].size === 9.8 && hov.nums.every((d, i) => d.t === (i + 1) + '.') && clashes(huge).length === 0,
    JSON.stringify({ pages: hov.pages, nums: hov.nums.length, size: hov.nums[0] && hov.nums[0].size }));
  // The Readings page's export is no order of worship, and has none.
  const rd = runPdf(Object.assign({}, bigM, { overview: false, sections: bigM.sections.slice(0, 2) }));
  check('the Readings page\'s export has no overview (it is no order of worship)',
    !rd.some(d => d.t === 'Overview') && (rd.find(d => d.t === '1.' && d.size === 17) || {}).page === 1 &&
    /var model = \{ service: m\.service \|\| '', date: m\.date \|\| '', occasion: m\.occasion \|\| '', notes: '', overview: false,/.test(SRC));

  // The overview's line after every section is plain to see (the operator,
  // 2026-12-09: "Please add borderlines after each section"): a darker
  // line, the width of the page, under every one of its rows.
  const ovLines = (draws.lines || []).filter(l => l.page <= (ov.pages || 0) && Math.abs(l.x1 - L) < 0.01 && Math.abs(l.x2 - R) < 0.01 && Math.abs(l.y1 - l.y2) < 0.01 &&
    l.y1 > (ov.head ? ov.head.y + 8 : 1e9) && Math.max.apply(null, l.color) <= 160 && l.width >= 0.6);
  check('the overview has a plain line after every section (darker than the old faint one, the page\'s width)',
    ovLines.length === model.sections.length, ovLines.length + ' lines for ' + model.sections.length + ' sections');

  // Where a part breaks across pages (the operator, 2026-12-09: "Try not to
  // separate these sections as much as possible ... Either make the font
  // smaller so it all fits in one page or separate half of the section to
  // both pages (and not just one or two words)"). Sixty parts of 1 to 12
  // lines, each line its own short words, so every line of the PDF can be
  // told whose it is: no part is left with fewer than 3 lines before a break
  // or fewer than half its lines (or 6) after one; a part drawn smaller is
  // whole on its page and not under 85% (11.47pt); a part's heading, and its
  // section's, are on the page its first line is.
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const kSecs = Array.from({ length: 60 }, (_, i) => {
    const n = 1 + rnd(12), paras = [];
    let left = n, j = 0;
    while (left > 0) {
      const take = Math.min(left, 1 + rnd(3)), ls = [];
      for (let t = 0; t < take; t++, j++) ls.push((t ? '' : (j % 2 ? 'C: ' : 'L: ')) + 'Z' + i + ' holy is the Lord');
      paras.push(ls.join('\n'));
      left -= take;
    }
    return { num: i + 1, title: 'S' + i, notes: '', n, parts: [P('Liturgy', 'T' + i, [paras.join('\n\n')])] };
  });
  const kd = runPdf({ service: 'S', date: '', occasion: '', notes: '', overview: false, sections: kSecs });
  let splitN = 0, squeezed = 0;
  const kBad = [];
  kSecs.forEach((sec, i) => {
    const ls = kd.filter(d => d.t === 'Z' + i), pages = Array.from(new Set(ls.map(d => d.page))).sort((a, b) => a - b);
    const onFirst = ls.filter(d => d.page === pages[0]).length, size = ls.length ? ls[0].size : 0;
    const title = kd.find(d => d.t === 'T' + i), num = kd.find(d => d.t === (i + 1) + '.' && d.size === 17);
    if (ls.length !== sec.n) kBad.push(i + ': ' + ls.length + ' of ' + sec.n + ' lines drawn');
    if (pages.length > 2 || (pages.length === 2 && pages[1] !== pages[0] + 1)) kBad.push(i + ': on pages ' + pages.join(','));
    if (pages.length === 2) {
      splitN++;
      if (onFirst < 3 || sec.n - onFirst < Math.min(Math.ceil(sec.n / 2), 6)) kBad.push(i + ': ' + onFirst + ' + ' + (sec.n - onFirst) + ' of ' + sec.n);
    }
    if (size < 13.5) { squeezed++; if (pages.length !== 1 || size < 11.47 || ls.some(d => d.size !== size)) kBad.push(i + ': drawn at ' + size + ' over ' + pages.length + ' pages'); }
    if (!title || !num || title.page !== pages[0] || num.page !== pages[0]) kBad.push(i + ': its heading on another page than its first line');
  });
  check('no part is split leaving fewer than 3 of its lines before the break or fewer than half its lines (or 6) after it; a part drawn smaller is whole, at 11.47pt or more',
    kBad.length === 0 && splitN > 0 && squeezed > 0, kBad.slice(0, 4).join(' | ') + ' (' + splitN + ' split, ' + squeezed + ' smaller)');
  check('...every part\'s heading and its section\'s are on the page its first line is, and nothing clashes or runs into the footer',
    clashes(kd).length === 0 && !kd.filter(d => /\S/.test(d.t)).map(box).some(b => !b.foot && b.bot > FOOT), clashes(kd).slice(0, 2).join(' | '));
  // The two the operator marked: a Benediction of 9 lines with 7 lines' room
  // left, and a prayer of 4 lines and its "Amen." with 4 lines' room.
  const filler = n => P('Liturgy', 'Filler', [Array.from({ length: n }, (_, j) => (j ? '' : 'L: ') + 'Fill holy is the Lord').join('\n')]);
  const bene = P('Liturgy', 'Benediction', ['P: Zb1 The Lord bless you\nZb2 The Lord make His face\nZb3 and be gracious\n\nP: Zb4 The Lord look upon you\nZb5 and grant you peace\n\nP: Zb6 In the name of the Father\nZb7 and of the Son\nZb8 and of the Holy Spirit\n\nA: Zb9 Amen, Amen, A-men.']);
  const tail = (d, re) => { const ls = d.filter(x => re.test(x.t)), last = Math.max.apply(null, ls.map(x => x.page)); return { n: ls.length, onLast: ls.filter(x => x.page === last).length, pages: new Set(ls.map(x => x.page)).size, size: ls[0] && ls[0].size }; };
  const fills = Array.from({ length: 40 }, (_, i) => i + 4).map(f => tail(runPdf({ service: 'S', date: '', occasion: '', notes: '', overview: false,
    sections: [{ num: 1, title: 'Before', notes: '', parts: [filler(f)] }, { num: 2, title: 'Benediction', notes: '', parts: [bene] }] }), /^Zb\d$/));
  check('...a Benediction near the foot of a page never leaves one or two of its lines over the page: it is drawn smaller to stay whole, or split nearer half and half, at the end of a speaker\'s lines',
    fills.every(t => t.n === 9 && (t.pages === 1 || (t.onLast >= 5 && [3, 5, 8].indexOf(t.n - t.onLast) >= 0))), JSON.stringify(fills.filter(t => t.pages > 1)));

  // The Word document: the same sizes, 4 half-points up; a speakers' tab as
  // wide as the part's widest name; a heading's tab past the widest number.
  const docxNames = ['_lbdX', '_lbdDocxRun', '_lbdDocxP', '_lbdVerseRuns', '_lbdExportCol', '_lbdDocxXml', '_lbdDocxStyles'];
  const dsrc = docxNames.map(n => extractFn(n, true));
  if (!dsrc.every(Boolean)) { check('the Word document is written by its own functions', false); return; }
  const dextra = ['_lbdSpeakerCol', '_lbdDocxPt', '_lbdOvLabel', '_lbdDocxLines', '_lbdDocxOvCols', '_lbdDocxOvScale', '_lbdDocxOv', '_lbdDocxKeeps'].map(n => extractFn(n, true)).filter(Boolean).concat([extractVar('_LBD_GEORGIA_B', true)].filter(Boolean));
  const D = new Function(dextra.concat(dsrc).join('\n') + '\nreturn {' + docxNames.join(',') + '};')();
  const sty = D._lbdDocxStyles();
  const szOf = id => { const m = new RegExp('w:styleId="' + id + '">[\\s\\S]*?<w:sz w:val="(\\d+)"').exec(sty); return m ? +m[1] : null; };
  const dsz = { body: (/<w:rPrDefault><w:rPr>[\s\S]*?<w:sz w:val="(\d+)"/.exec(sty) || [])[1] | 0, kicker: szOf('LbdKicker'), title: szOf('Title'), sub: szOf('Subtitle'),
    h1: szOf('Heading1'), h2: szOf('Heading2'), label: szOf('LbdLabel'), note: szOf('LbdNote'), foot: szOf('Footer') };
  const dxml = D._lbdDocxXml({ service: 'S', date: '', occasion: '', notes: '', sections: Array.from({ length: 19 }, (_, i) => ({ num: i + 1, title: 'Part ' + (i + 1), notes: '',
    parts: i === 0 ? [prayer] : i === 1 ? [longWho] : i === 2 ? [P('Song', 'Come', ['Come, now'], { meta: 'Key D' })] : i === 3 ? [P('Liturgy', 'Invocation', ['L: In the Name\nC: Amen.'])] : [] })) });
  const kindSz = (/<w:caps\/><w:color w:val="6B7280"\/><w:spacing w:val="20"\/><w:sz w:val="(\d+)"\/>/.exec(dxml) || [])[1] | 0;
  const metaSz = (/<w:i\/><w:color w:val="6B7280"\/><w:sz w:val="(\d+)"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">   Key D/.exec(dxml) || [])[1] | 0;
  check('every size in the Word document: body Times New Roman 28 half-points (14pt, gotcha 195), title 52, headings 34 and 29, notes 25, labels 24, footer 20...',
    JSON.stringify(dsz) === JSON.stringify({ body: 28, kicker: 21, title: 52, sub: 28, h1: 34, h2: 29, label: 24, note: 25, foot: 20 }) && kindSz === 19 && metaSz === 24,
    JSON.stringify(dsz) + ' kind ' + kindSz + ' meta ' + metaSz);
  // "Congregation:" in Georgia Bold at 13.5pt is about 99pt; with the gap, 107pt.
  const cong = /<w:pStyle w:val="LbdLine"\/>(?:<w:keepNext\/>)?<w:tabs><w:tab w:val="clear" w:pos="680"\/><w:tab w:val="left" w:pos="(\d+)"\/><\/w:tabs>(?:<w:spacing[^>]*\/>)?<w:ind w:left="(\d+)" w:hanging="(\d+)"\/><\/w:pPr><w:r><w:rPr><w:b\/><w:color w:val="14532D"\/><\/w:rPr><w:t xml:space="preserve">Congregation:<\/w:t>/.exec(dxml);
  check('the .docx\'s speakers\' tab is wide enough for "Congregation:", its hanging indent with it, and a part of L: and C: keeps the style\'s',
    !!cong && +cong[1] >= 2120 && cong[1] === cong[2] && cong[2] === cong[3] && /<w:ind w:left="680" w:hanging="680"\/>/.test(sty) &&
    /<w:pStyle w:val="LbdLine"\/>(?:<w:keepNext\/>)?<\/w:pPr><w:r><w:rPr><w:b\/><w:color w:val="14532D"\/><\/w:rPr><w:t xml:space="preserve">L:<\/w:t><\/w:r><w:r><w:tab\/><\/w:r><w:r><w:t xml:space="preserve">In the Name/.test(dxml),
    cong ? cong.slice(1).join(',') : 'no wide tab before Congregation:');
  check('...a name too wide for any column is followed by a line break, not a tab, so its words start under it',
    /TheWholeCongregationOfTheFaithfulGathered:<\/w:t><\/w:r><w:r><w:br\/><\/w:r><w:r><w:rPr><w:b\/><\/w:rPr><w:t xml:space="preserve">Thanks be to God\./.test(dxml));
  const ht = /<w:pStyle w:val="Heading1"\/><w:tabs><w:tab w:val="left" w:pos="(\d+)"\/><\/w:tabs><\/w:pPr>/.exec(dxml);
  check('...and a section\'s name starts at a tab past the widest number ("19." is wider than the old 480)',
    !!ht && +ht[1] >= 640 && (dxml.match(/<w:tab w:val="left" w:pos="\d+"\/><\/w:tabs><\/w:pPr><w:r><w:t xml:space="preserve">\d+\.<\/w:t>/g) || []).length === 19 &&
    !/<w:tabs>/.test((/w:styleId="Heading1">([\s\S]*?)<\/w:style>/.exec(sty) || ['', '<w:tabs>'])[1]),
    ht ? ht[1] : 'no tab on the heading');
  // The Word document's overview: the same, as a table, then a page break.
  const ovTbl = x => (/<w:pStyle w:val="Heading1"\/><\/w:pPr><w:r><w:t xml:space="preserve">Overview<\/w:t><\/w:r><\/w:p>(<w:tbl>[\s\S]*?<\/w:tbl>)(?:<w:p><w:pPr><w:pBdr>[\s\S]*?<\/w:p>)?<w:p><w:r><w:br w:type="page"\/><\/w:r><\/w:p>/.exec(x) || [])[1] || '';
  const tbl = ovTbl(dxml);
  const tnums = (tbl.match(/<w:color w:val="14532D"\/><w:sz w:val="\d+"\/><w:szCs w:val="\d+"\/><\/w:rPr><w:t xml:space="preserve">(\d+)\.<\/w:t>/g) || []).map(t => +/>(\d+)\.</.exec(t)[1]);
  check('the Word document opens with the same overview: a table of every section, numbered as the pages after it, what is in it beside it, then a big double rule in gold (gotcha 149) and a page break',
    !!tbl && (tbl.match(/<w:tr>/g) || []).length === 19 && tnums.join() === Array.from({ length: 19 }, (_, i) => i + 1).join() &&
    ['Prayer of Confession', 'Response', 'Come', 'Invocation', 'Part 19'].every(t => tbl.indexOf('>' + t + '<') > 0) &&
    dxml.indexOf('</w:tbl><w:p><w:pPr><w:pBdr><w:top w:val="double" w:sz="24" w:space="1" w:color="B88E2F"/></w:pBdr><w:spacing w:before="200" w:after="0"/></w:pPr></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p>') > 0 &&
    dxml.indexOf('</w:tbl><w:p><w:pPr><w:pBdr>') < dxml.indexOf('<w:t xml:space="preserve">Part 1</w:t></w:r></w:p>', dxml.indexOf('</w:tbl>')) &&
    /w:styleId="LbdOv"><w:name w:val="Overview line"\/>/.test(sty),
    'rows ' + (tbl.match(/<w:tr>/g) || []).length + ', numbers ' + tnums.join(','));
  const dkids = body => { const out = []; let depth = 0; const re = /<(\/?)w:([A-Za-z]+)[^>]*?(\/?)>/g; let mm; while ((mm = re.exec(body))) { if (mm[1]) { depth--; continue; } if (!depth) out.push(mm[2]); if (!mm[3]) depth++; } return out; };
  const dbad = (text, tag, seq) => { const bad = []; const re = new RegExp('<w:' + tag + '>([\\s\\S]*?)</w:' + tag + '>', 'g'); let mm; while ((mm = re.exec(text))) { const k = dkids(mm[1]), at = k.map(x => seq.indexOf(x)); if (at.some(i => i < 0) || at.some((v, i) => i && v < at[i - 1])) bad.push(tag + ':' + k.join(',')); } return bad; };
  const TBLPR = ['tblStyle', 'tblpPr', 'tblOverlap', 'bidiVisual', 'tblStyleRowBandSize', 'tblStyleColBandSize', 'tblW', 'jc', 'tblCellSpacing', 'tblInd', 'tblBorders', 'shd', 'tblLayout', 'tblCellMar', 'tblLook', 'tblCaption', 'tblDescription'];
  const TCPR = ['cnfStyle', 'tcW', 'gridSpan', 'hMerge', 'vMerge', 'tcBorders', 'shd', 'noWrap', 'tcMar', 'textDirection', 'tcFitText', 'vAlign', 'hideMark'];
  const TRPR = ['cnfStyle', 'divId', 'gridBefore', 'gridAfter', 'wBefore', 'wAfter', 'cantSplit', 'trHeight', 'tblHeader', 'tblCellSpacing', 'jc', 'hidden'];
  const SIDES = ['top', 'start', 'left', 'bottom', 'end', 'right', 'insideH', 'insideV', 'tl2br', 'tr2bl'];
  const tbad = dbad(tbl, 'tblPr', TBLPR).concat(dbad(tbl, 'tcPr', TCPR), dbad(tbl, 'trPr', TRPR), dbad(tbl, 'tblCellMar', SIDES), dbad(tbl, 'tcBorders', SIDES));
  check('...its table lists each setting in the order Word\'s schema demands, every cell holds a paragraph, and the grid is the page\'s width',
    !!tbl && tbad.length === 0 && (tbl.match(/<w:tc>/g) || []).length === 57 && !/<w:tc><w:tcPr>[\s\S]*?<\/w:tcPr><\/w:tc>/.test(tbl) &&
    (() => { const g = (/<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/.exec(tbl) || ['', ''])[1].match(/w:w="(\d+)"/g) || []; return g.length === 3 && g.reduce((a, t) => a + +/\d+/.exec(t)[0], 0) === 9412; })(),
    tbad.join(' | '));
  const ovSz = x => +((/<w:tbl>[\s\S]*?<w:color w:val="14532D"\/><w:sz w:val="(\d+)"\/>/.exec(x) || [])[1] || 0);
  const bigX = D._lbdDocxXml(bigM), hugeX = D._lbdDocxXml(hugeM), medX = D._lbdDocxXml(medM);
  check('...on the first page when it fits there at 80% or more, else two pages at most: a long service\'s table comes down in size (not below 70%), one too long runs on at 70%, and no section is dropped',
    ovSz(dxml) === 28 && ovSz(medX) < 28 && ovSz(medX) >= 22 && ovSz(bigX) < 22 && ovSz(bigX) >= 20 && ovSz(hugeX) === 20 &&
    (ovTbl(bigX).match(/<w:tr>/g) || []).length === 36 && (ovTbl(hugeX).match(/<w:tr>/g) || []).length === 130 &&
    bigM.sections.every(sec => ovTbl(bigX).indexOf('>' + sec.title + '<') > 0),
    'sizes ' + [ovSz(dxml), ovSz(medX), ovSz(bigX), ovSz(hugeX)].join(', '));
  check('...and the Readings page\'s Word export has none', !ovTbl(D._lbdDocxXml(Object.assign({}, bigM, { overview: false }))) && !/<w:tbl>/.test(D._lbdDocxXml(Object.assign({}, bigM, { overview: false }))));
  // Word keeps a part's paragraphs together by the PDF's rules, as far as
  // keep-with-next can: 3 lines at least before a break, half the part (or
  // 6 lines) after it; a part too short for both is kept whole.
  const KS = (() => { const f = extractFn('_lbdDocxKeeps', true); return f ? new Function(f + '\nreturn _lbdDocxKeeps;')() : null; })();
  const ks = a => KS ? KS(a).map(b => b ? 'K' : '-').join('') : '';
  check('Word keeps a part\'s paragraphs with the next where a break would leave fewer than 3 lines before it or fewer than half the part (or 6) after it',
    !!KS && ks([1, 1, 1, 1, 1, 1, 1, 1, 1]) === 'KK--KKKK-' && ks([4, 1]) === 'K-' && ks([1, 1]) === 'K-' && ks([1]) === '-' &&
    ks(Array.from({ length: 20 }, () => 1)) === 'KK' + '-'.repeat(12) + 'KKKKK-' && ks([2, 2, 2, 2]) === 'K-K-',
    [ks([1, 1, 1, 1, 1, 1, 1, 1, 1]), ks([4, 1]), ks(Array.from({ length: 20 }, () => 1)), ks([2, 2, 2, 2])].join(' '));
  const beneX = D._lbdDocxXml({ service: 'S', date: '', occasion: '', notes: '', overview: false, sections: [{ num: 1, title: 'Benediction', notes: '',
    parts: [P('Liturgy', 'Benediction', ['P: The Lord bless you\nThe Lord make His face\nand be gracious\n\nP: The Lord look upon you\nand grant you peace\n\nP: In the name of the Father\nand of the Son\nand of the Holy Spirit\n\nA: Amen, Amen, A-men.'])] }] });
  const bk = (beneX.match(/<w:p><w:pPr><w:pStyle w:val="Lbd(?:Line|Body)"\/>(<w:keepNext\/>)?/g) || []).map(t => /keepNext/.test(t) ? 'K' : '-').join('');
  // A paragraph is counted by the lines it takes in Word: a prayer of about
  // 8 lines before six short ones keeps only the six with each other.
  const longX = D._lbdDocxXml({ service: 'S', date: '', occasion: '', notes: '', overview: false, sections: [{ num: 1, title: 'Prayer', notes: '',
    parts: [P('Liturgy', 'Prayer', ['L: ' + 'O God of mercy and of grace, '.repeat(14) + '\n\nC: Amen.\n\nL: One\n\nC: Two\n\nL: Three\n\nC: Four\n\nL: Five'])] }] });
  const lk = (longX.match(/<w:p><w:pPr><w:pStyle w:val="Lbd(?:Line|Body)"\/>(<w:keepNext\/>)?/g) || []).map(t => /keepNext/.test(t) ? 'K' : '-').join('');
  check('...so the Benediction\'s "Amen" and the lines before it go over the page together, a long paragraph counts by its lines, and every paragraph has Word\'s widow control',
    bk === 'KK--KKKK-' && lk === '-KKKKK-' && /<w:pPrDefault><w:pPr><w:widowControl\/>/.test(sty), bk + ' ' + lk);
  check('...and the overview\'s line after every section is plain to see (968C76, 0.75pt)',
    /<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="968C76"\/><\/w:tcBorders>/.test(tbl) && tbl.indexOf('E5E1D6') < 0);
  // The export's title is the order's name, changed by Rename on the
  // Orders list. When that order is open in the editor, the open copy
  // takes the new name too -- its next autosave wrote the old one back.
  const renameSrc = extractFn('editOrderTitle', true);
  const renameRun = (openId) => {
    const env = { saved: [{ id: 'o1', title: 'Service - 24 Dec 2026' }], open: { id: openId, title: 'Old', orderName: 'Old' } };
    const now = v => ({ then(cb) { cb(v); return { catch() {} }; } });   // a promise that has already answered
    const f = new Function('window', 'SBQ', 'localStorage', 'renderSavedOrders', 'showToast', 'env',
      'var savedOrders = env.saved, currentOrderData = env.open;\n' + renameSrc + '\nreturn editOrderTitle;');
    f({ customPrompt: () => now('Christmas Eve Candlelight Service') }, { renameOrder: () => now({ success: true }) }, { setItem() {} }, () => {}, () => {}, env)(0);
    return env;
  };
  const rOpen = renameSrc ? renameRun('o1') : null, rOther = renameSrc ? renameRun('o2') : null;
  check('renaming an order on the Orders list renames the copy open in the editor too (so the export\'s title follows, and no save puts the old name back), and no other order',
    !!rOpen && rOpen.open.title === 'Christmas Eve Candlelight Service' && rOpen.open.orderName === 'Christmas Eve Candlelight Service' &&
    rOpen.saved[0].title === 'Christmas Eve Candlelight Service' && rOther.open.title === 'Old' && rOther.open.orderName === 'Old',
    rOpen ? JSON.stringify([rOpen.open, rOther.open]) : 'no editOrderTitle');
})();

// ---------------------------------------------------------------------------
// A song taken out of its section stays out (2026-11-19, the operator)
// ---------------------------------------------------------------------------
// "Take out of this section" left the song in the order with no section, and
// the next save started with snapshotCurrentState, which fills a missing
// sectionId in from the last save -- and set it back on the song itself. The
// builder drew it in its old section again and the save stored it there; the
// song "kept coming back", and adding it to another section made a second
// copy. Removing it in the Songbook stuck, because that deletes the entry.
console.log('\nA song taken out of its section');
(function() {
  const collectSrc = extractFn('collectOrderItems');
  const snapSrc = extractFn('snapshotCurrentState');
  let uniqueSrc = '', ssiSrc = '';
  try { uniqueSrc = extractFn('_woUniqueItems'); } catch (e) { uniqueSrc = 'function _woUniqueItems(l) { return l; }'; }
  try { ssiSrc = extractFn('_woSSIFromItems'); } catch (e) { ssiSrc = 'function _woSSIFromItems() { return {}; }'; }
  function run(taken) {
    const song = { id: 'sg1', songId: 'lib1', title: 'Crown Him With Many Crowns', serviceSections: [], sectionId: '' };
    const order = { id: 'o1', allItems: [
      { id: 'sg1', itemType: 'song', sectionId: 'wo-section-3', sourceId: 'lib1', title: 'Crown Him With Many Crowns', slides: [] },
      { id: 'o1__liturgy_x_wo-section-0', itemType: 'liturgy', sectionId: 'wo-section-0', sourceId: 'x', slides: [] }
    ] };
    const fn = new Function('document', 'window', 'currentOrderData', 'songOrderSections', '_woSongsTakenOutOfSections',
      'var console = { log: function() {}, warn: function() {} }; var editingSlideBox = null;' +
      'function saveSlideEdit() {} function _captureCurrentLayout() {}' +
      'function $(id) { return document.getElementById(id); }' +
      'var songOriginalLyrics = {}; var songTransposeSemitones = {};' +
      'var sbTextAnnots = {}; var songOriginalRichLyrics = {}; var currentSermonSlides = {};' +
      uniqueSrc + '\n' + ssiSrc + '\n' + collectSrc + '\n' + snapSrc + '\nsnapshotCurrentState();');
    fn(makeDocument(), { serviceSectionItems: {} }, order, [song], taken ? { sg1: true } : {});
    const stored = order.allItems.find(i => i.id === 'sg1');
    return { song, stored, kept: order.allItems.some(i => i.itemType === 'liturgy') };
  }
  const out = run(true);
  check('a song taken out keeps no section on itself after the save\'s snapshot', out.song.sectionId === '' && out.song.serviceSections.length === 0,
    'sectionId ' + JSON.stringify(out.song.sectionId));
  check('...and the items the save writes have it in no section', !!out.stored && !out.stored.sectionId,
    'stored ' + JSON.stringify(out.stored && out.stored.sectionId));
  const back = run(false);
  check('a song the screen simply has not drawn still gets its section from the last save (Song Order\'s case)',
    back.song.sectionId === 'wo-section-3' && back.stored && back.stored.sectionId === 'wo-section-3' && back.kept);
  check('the toasts no longer send anybody to Song Order (retired)',
    !/stays in Song Order|stay in Song Order|songs stay\x27\) \+ \x27 in Song Order/.test(SRC));
})();

// ---------------------------------------------------------------------------
// Taking a song out of a section removes it (2026-11-19, the operator)
// ---------------------------------------------------------------------------
// "Make taking a song out of a section remove it entirely": it used to wait
// at the foot of the page, in no section, and was still in the Songbook.
console.log('\nTaking a song out of a section removes it');
(function() {
  const src = ['lbdUnplaceSong', '_lbdUnplaceSong', '_woSongSectionIds', '_lbdRemovedToast', '_lbdUndoBanner'].map(n => extractFn(n)).join('\n');
  function run(songs, songId, secId, answer) {
    const toasts = [], cleared = {}, taken = {}, asked = [];
    const list = [{ id: 's0', title: 'Invocation' }, { id: 's3', title: 'Praise & Worship' }];
    const fn = new Function('songs', 'toasts', 'cleared', 'taken', 'list', 'asked', 'answer',
      'var songOrderSections = songs; var _woUserClearedTypes = cleared; var _woSongsTakenOutOfSections = taken; var changes = 0;' +
      'function _lbdAskRemove(t, m) { asked.push(t + " | " + m); return { then: function(f) { f(answer !== false); } }; }' +
      'function _lbdFsAdopt() {} var document = { getElementById: function() { return null; } };' +
      'function _woSectionList() { return list; }' +
      'function _lbdSong(id) { for (var i = 0; i < songOrderSections.length; i++) if (songOrderSections[i].id === id) return songOrderSections[i]; return null; }' +
      'function _lbdChange(f) { changes++; f(); return true; }' +
      'function showToast(m, t, o) { toasts.push({ m: m, undo: !!(o && o.action === "Undo"), ms: o && o.duration, close: !!(o && o.close) }); }' +
      'function lbdUndo() {}' + src +
      '\nlbdUnplaceSong(' + JSON.stringify(songId) + ', ' + JSON.stringify(secId) + ');' +
      'return { songs: songOrderSections, changes: changes };');
    const r = fn(songs, toasts, cleared, taken, list, asked, answer);
    return Object.assign(r, { toasts, cleared, asked });
  }
  const one = run([{ id: 'a', title: 'Crown Him With Many Crowns', serviceSections: ['s3'], sectionId: 's3' },
                   { id: 'b', title: 'Make A Joyful Noise', serviceSections: ['s3'], sectionId: 's3' }], 'a', 's3');
  check('the song goes from the order, as the Songbook\'s remove does -- not to the foot of the page',
    one.songs.length === 1 && one.songs[0].id === 'b' && one.changes === 1, JSON.stringify(one.songs.map(x => x.id)));
  check('...in one step with Undo, and a save may clear the last song',
    one.toasts.length === 1 && one.toasts[0].undo && /^Removed “Crown Him With Many Crowns” from the order$/.test(one.toasts[0].m) && one.cleared.song === true,
    JSON.stringify(one.toasts));
  check('...asked first, by name (2026-12-16: "always ask the user whether to confirm")',
    one.asked.length === 1 && /^Remove “Crown Him With Many Crowns” from the order\? \| /.test(one.asked[0]), JSON.stringify(one.asked));
  check('...its Undo stays ten seconds, with an x to close it sooner', one.toasts[0].ms === 10000 && one.toasts[0].close === true, JSON.stringify(one.toasts));
  const kept = run([{ id: 'a', title: 'Crown Him', serviceSections: ['s3'], sectionId: 's3' }], 'a', 's3', false);
  check('...Keep it removes nothing and says nothing', kept.songs.length === 1 && kept.changes === 0 && kept.toasts.length === 0 && !kept.cleared.song);
  const old = run([{ id: 'a', title: 'Crown Him', serviceSections: ['s0', 's3'], sectionId: 's0' }], 'a', 's3');
  check('an entry stored the old way, in two sections at once, only leaves this one',
    old.songs.length === 1 && JSON.stringify(old.songs[0].serviceSections) === '["s0"]' && /taken out of this section/.test(old.toasts[0].m) && !old.cleared.song);
  check('its menu says what it does: Remove from the order, a bin, in red',
    /menu\.push\('-', \{ label: 'Remove from the order', icon: 'fa-solid fa-trash-can', danger: true, run: function\(\) \{ lbdUnplaceSong\(s\.id, c\.sec\); \} \}\);/.test(SRC) &&
    !/label: 'Take out of this section'/.test(SRC));
})();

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
