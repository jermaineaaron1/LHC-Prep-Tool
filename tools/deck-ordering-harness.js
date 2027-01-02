'use strict';
// Harness for a presentation as an ordinary part of its section (2027-01-02).
//
// WHY THIS EXISTS
// From the operator: "Added slides can't go below (after) the powerpoint
// slides. Can you help to enable moving latching a slide after the
// powerpoint? And also allow a custom slide (blank, scripture reading,
// liturgy, songs, etc.) added in the app to go in between the powerpoint
// slides?"
//
// Measured on the live 31 Dec order before the change: in its Sermon section
// the rail showed two liturgy rows, both movable, and the deck's row --
// .lcd-rail-ppt-group -- with no data-item-id and no drag handle at all. The
// deck was the ONE part of a section that could not be moved, and
// _renderPptFilmstrip appends it at the end of its section on every draw, so
// a slide put after it went back in front of it on the next render.
//
// Two things had to be true for a deck to join the section's one order
// (gotcha 154):
//   - it needs a STABLE token. Its item id will not do: the collector builds
//     it from the deck's own sortOrder ('slides_<section>_<n>'), so the id
//     changes the moment the deck moves. A run is named by its section and
//     its number instead.
//   - a deck cut in two has to be TWO parts, or a slide can never stand
//     between its pages. A cut is a page index in the one store entry, so
//     the deck is still one deck with one row, and an older copy of the app
//     draws it as one run and loses nothing.
//
// What is RUN rather than matched:
//   - the whole run model: _pptCutsOf, _pptRuns, _pptRunOfPage and the token
//     helpers. A wrong answer here silently mis-orders a service.
//   - _woPartTok for a deck, which is the token the section stores.
//   - _lbdFirstRunOnly: the page, the share and the export draw one row per
//     item, so a second row of one id would break the cursor and the drag.
//   - _lcdGroupTok, what a DRAWN deck part is called -- the screen and the
//     stored order have to agree or the layout silently gives up.
//   - _lcdItemNodes / _lcdSectionItemIds for a deck, the nodes a run owns.
//   - _lcdItemForBox, so a deck's page is a drop target.
//   - _lcdItemToSection refusing to carry a deck out of its section.
//   - _woMixOrder over refs that include two runs.
//   - pptSplitHere / pptJoinRun end to end against stubs.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/deck-ordering-harness.js [file] [--expect-broken]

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
// A DOM stub: the schedule is a flat list of sibling children, which is what
// _lcdItemNodes and _lcdPartGroups both walk.
// ===========================================================================
function mkEl(tag, cls, attrs) {
  const el = {
    tagName: tag.toUpperCase(), _cls: (cls || '').split(' ').filter(Boolean),
    _attrs: Object.assign({}, attrs || {}), parentNode: null, childNodes: [],
    id: (attrs && attrs.id) || '', nodeType: 1
  };
  el.classList = {
    contains: c => el._cls.indexOf(c) >= 0,
    add: c => { if (el._cls.indexOf(c) < 0) el._cls.push(c); },
    remove: c => { const i = el._cls.indexOf(c); if (i >= 0) el._cls.splice(i, 1); }
  };
  Object.defineProperty(el, 'className', { get() { return el._cls.join(' '); } });
  el.getAttribute = n => (n in el._attrs ? el._attrs[n] : null);
  el.setAttribute = (n, v) => { el._attrs[n] = v; };
  el.appendChild = n => { n.parentNode = el; el.childNodes.push(n); return n; };
  Object.defineProperty(el, 'children', { get() { return el.childNodes.slice(); } });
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
    for (let n = el; n; n = n.parentNode) for (const p of parts) if (matchesDesc(n, p)) return n;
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
  el.querySelector = sel => el.querySelectorAll(sel)[0] || null;
  return el;
}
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

// The run model, sliced once and shared: nearly everything below needs it.
const RUNSRC = ['_pptCutsOf', '_pptRuns', '_pptRunOfPage', '_pptRunTok', '_pptRunItemId',
                '_pptRunOfItemId', '_pptDeckOf'].map(fn).join('\n');
const RUNPFX = (SRC.match(/\n  var _PPT_RUN_PFX = '[^']*';/) || [''])[0];

function runModel(store) {
  return new Function('currentSermonSlides',
    RUNPFX + RUNSRC + '\nreturn { cuts: _pptCutsOf, runs: _pptRuns, runOfPage: _pptRunOfPage,' +
    ' tok: _pptRunTok, itemId: _pptRunItemId, runOfItemId: _pptRunOfItemId, deck: _pptDeckOf };')(store || {});
}

// ===========================================================================
// 1. The run model (run)
// ===========================================================================
console.log('\n1. A deck in runs (run)');
check('the run helpers are in the source', !!RUNSRC.trim() && !!RUNPFX);

const M = RUNSRC.trim() ? runModel({}) : null;
if (M) {
  const deck = n => ({ slides: Array.from({ length: n }, (_, i) => ({ name: 'p' + i })) });
  const withCuts = (n, cuts) => Object.assign(deck(n), { cuts: cuts });
  const shape = d => M.runs(d).map(r => r.from + '-' + r.to).join(' ');

  check('a deck with no cut is one run', shape(deck(6)) === '0-6', shape(deck(6)));
  check('a cut at 3 gives two runs', shape(withCuts(6, [3])) === '0-3 3-6', shape(withCuts(6, [3])));
  check('two cuts give three runs', shape(withCuts(6, [2, 4])) === '0-2 2-4 4-6', shape(withCuts(6, [2, 4])));
  check('the runs are numbered from 0', M.runs(withCuts(6, [3])).map(r => r.k).join(',') === '0,1');
  // A deck with nothing in it has NO runs, so nothing downstream has to test
  // for an empty one.
  check('a deck with no pages has no runs', M.runs(deck(0)).length === 0);
  check('a deck of one page cannot be cut', M.cuts(withCuts(1, [1])).length === 0);

  // Every way a stored cut list can be wrong. These come from a jsonb column
  // anyone with the page's key can write, so none of them may make a run.
  check('a cut at 0 is no cut (the deck starts there)', M.cuts(withCuts(6, [0])).length === 0);
  check('a cut past the last page is dropped', M.cuts(withCuts(6, [6, 9])).length === 0);
  check('a cut at the last page is kept', M.cuts(withCuts(6, [5])).join() === '5');
  check('a repeated cut counts once', M.cuts(withCuts(6, [3, 3])).join() === '3');
  check('the cuts come back sorted', M.cuts(withCuts(9, [6, 2, 4])).join() === '2,4,6');
  check('a cut that is not a number is dropped', M.cuts(withCuts(6, ['x', null, 3])).join() === '3');
  check('a cut given as text is read', M.cuts(withCuts(6, ['3'])).join() === '3');
  check('cuts that are not a list are none', M.cuts({ slides: [1, 2, 3], cuts: 'nope' }).length === 0);

  // Which run a page is in -- what a page's rail row and its drop target need.
  const d2 = withCuts(6, [3]);
  check('page 0 is in run 0', M.runOfPage(d2, 0) === 0);
  check('page 2 is in run 0', M.runOfPage(d2, 2) === 0);
  check('page 3 starts run 1', M.runOfPage(d2, 3) === 1);
  check('page 5 is in run 1', M.runOfPage(d2, 5) === 1);
  check('a page off the end falls back to run 0', M.runOfPage(d2, 99) === 0);

  // The token. Run 0 keeps the bare form, so a deck that was never split
  // reads and writes exactly as it did before runs existed.
  check('run 0 tokens as the bare section', M.tok('secA', 0) === 'p:secA', M.tok('secA', 0));
  check('a later run carries its number', M.tok('secA', 2) === 'p:secA#2', M.tok('secA', 2));
  check('no run is run 0', M.tok('secA') === 'p:secA', M.tok('secA'));
  check('two sections never share a token', M.tok('secA', 1) !== M.tok('secB', 1));

  check('a run item id round-trips', M.runOfItemId(M.itemId(2)) === 2, M.itemId(2));
  check('run 0 round-trips too', M.runOfItemId(M.itemId(0)) === 0);
  // An id that is not a deck's must not read as run 0, or a song's row and a
  // deck's would resolve to the same thing.
  check('a song id is not a run', M.runOfItemId('wo-song-123') === -1);
  check('an empty id is not a run', M.runOfItemId('') === -1);
  check('a deck id with no number is not a run', M.runOfItemId('ppt:') === -1);
  // A liturgy's source id is the dangerous one: 'doc_1' read without the
  // prefix test gives run 1, so a liturgy's rail row would resolve to a
  // deck's second part.
  check('a liturgy source id is not a run', M.runOfItemId('doc_1') === -1, M.runOfItemId('doc_1'));
  check('...nor one that only looks like a number', M.runOfItemId('abcd7') === -1);
}

// A deck is only a deck when it has pages: _pptDeckOf is what every caller
// asks, so an empty entry must read as none.
const MD = RUNSRC.trim() ? runModel({ s1: { slides: [{}, {}] }, s2: { slides: [] }, s3: null }) : null;
if (MD) {
  check('a section with pages has a deck', !!MD.deck('s1'));
  check('a section whose deck is empty has none', MD.deck('s2') === null);
  check('a section with no entry has none', MD.deck('s3') === null);
  check('no section has no deck', MD.deck('') === null);
}

// ===========================================================================
// 2. The token the section stores (run)
// ===========================================================================
console.log('\n2. A deck part\'s token (run)');
const tokSrc = fn('_woPartTok');
check('_woPartTok is in the source', !!tokSrc);
if (tokSrc && RUNSRC.trim()) {
  const tok = new Function('currentSermonSlides', RUNPFX + RUNSRC + tokSrc + '\nreturn _woPartTok;')({});
  check('a song tokens by its entry', tok({ song: { id: 'sng1' } }) === 's:sng1');
  check('a liturgy tokens by its source', tok({ it: { itemType: 'liturgy', sourceId: 'doc_1' } }) === 'l:doc_1');
  check('a text tokens by its item id', tok({ it: { itemType: 'content', id: 'c1' } }) === 'i:c1');
  // The point of the whole design: a deck is named by its section and run,
  // so the token survives the deck moving (which renames its item id).
  check('a deck tokens by its section', tok({ it: { itemType: 'slides', id: 'slides_secA_4', sectionId: 'secA' } }) === 'p:secA',
    tok({ it: { itemType: 'slides', id: 'slides_secA_4', sectionId: 'secA' } }));
  check('...and not by its id, which moves with it',
    tok({ it: { itemType: 'slides', id: 'slides_secA_4', sectionId: 'secA' } }) ===
    tok({ it: { itemType: 'slides', id: 'slides_secA_11', sectionId: 'secA' } }));
  check('a later run tokens with its number',
    tok({ it: { itemType: 'slides', id: 'x', sectionId: 'secA' }, run: 1 }) === 'p:secA#1');
}

// ===========================================================================
// 3. The page, the share and the export draw a deck once (run)
// ===========================================================================
console.log('\n3. One row per deck where a view keys rows by id (run)');
const firstSrc = fn('_lbdFirstRunOnly');
check('_lbdFirstRunOnly is in the source', !!firstSrc);
if (firstSrc) {
  const only = new Function(firstSrc + '\nreturn _lbdFirstRunOnly;')();
  const deckRef = run => ({ it: { itemType: 'slides', id: 'deck1', sectionId: 'secA' }, run: run });
  const song = id => ({ song: { id: id } });
  const lit = id => ({ it: { itemType: 'liturgy', id: id, sourceId: id } });

  const kept = only([deckRef(0), deckRef(1)]);
  check('two runs of one deck draw once', kept.length === 1 && kept[0].run === 0, kept.length);
  // They are not always next to each other: a part dropped between them is
  // exactly what this feature is for.
  const split = only([deckRef(0), song('s1'), deckRef(1), lit('l1')]);
  check('...even with a part between them', split.length === 3, split.map(r => r.song ? 'song' : r.it.itemType).join());
  check('...and everything else is kept in order',
    split.map(r => r.song ? 'song' : r.it.itemType).join() === 'slides,song,liturgy');
  check('two DIFFERENT decks both draw', only([
    { it: { itemType: 'slides', id: 'd1', sectionId: 'a' } },
    { it: { itemType: 'slides', id: 'd2', sectionId: 'b' } }]).length === 2);
  check('a sequence with no deck is untouched', only([song('s'), lit('l')]).length === 2);
  check('nothing in is nothing out', only([]).length === 0 && only(null).length === 0);
}

// ===========================================================================
// 4. What a DRAWN deck part is called (run)
// ===========================================================================
console.log('\n4. The schedule and the stored order agree (run)');
const gtokSrc = fn('_lcdGroupTok');
check('_lcdGroupTok is in the source', !!gtokSrc);
if (gtokSrc && tokSrc && RUNSRC.trim()) {
  const gtok = new Function('currentSermonSlides',
    RUNPFX + RUNSRC + tokSrc + gtokSrc + '\nreturn _lcdGroupTok;')({});
  const g = el => gtok({ el: el, c: 'i' }, []);
  const banner = (sec, run) => mkEl('div', 'wo-ppt-banner-bar',
    { 'data-ppt-section': sec, 'data-ppt-run': String(run) });
  check('a deck banner is its run\'s token', g(banner('secA', 0)) === 'p:secA', g(banner('secA', 0)));
  check('a second run\'s banner is its own', g(banner('secA', 1)) === 'p:secA#1', g(banner('secA', 1)));
  // A banner drawn before runs existed carries no data-ppt-run; it is run 0.
  check('a banner with no run is run 0',
    g(mkEl('div', 'wo-ppt-banner-bar', { 'data-ppt-section': 'secA' })) === 'p:secA');
  // ...and the deck branch must come BEFORE the data-item-id lookup, or a
  // banner that also carried an item id would resolve against the items.
  check('the deck branch is asked before the item lookup',
    gtokSrc.indexOf("wo-ppt-banner-bar") < gtokSrc.indexOf("data-item-id"));
}

// ===========================================================================
// 5. The nodes a run owns (run)
// ===========================================================================
console.log('\n5. The nodes one run owns (run)');
const nodesSrc = fn('_lcdItemNodes');
const idsSrc = fn('_lcdSectionItemIds');
check('_lcdItemNodes is in the source', !!nodesSrc);
check('_lcdSectionItemIds is in the source', !!idsSrc);

function buildSection() {
  const c = mkEl('div', '', { id: 'secA-boxes' });
  const add = (cls, attrs) => c.appendChild(mkEl('div', cls, attrs || {}));
  const made = { c: c };
  made.litBanner = add('wo-liturgy-banner-bar', { 'data-liturgy-id': 'L1' });
  made.litSlide = add('wo-content-box wo-slide-box', { 'data-liturgy-id': 'L1' });
  made.litAdd = add('wo-add-slide-row', { 'data-liturgy-id': 'L1' });
  made.b0 = add('wo-ppt-banner-bar', { 'data-ppt-section': 'secA', 'data-ppt-run': '0' });
  made.p0 = add('wo-content-box wo-slide-box wo-ppt-page', { 'data-ppt-section': 'secA', 'data-ppt-run': '0', 'data-ppt-idx': '0' });
  made.p1 = add('wo-content-box wo-slide-box wo-ppt-page', { 'data-ppt-section': 'secA', 'data-ppt-run': '0', 'data-ppt-idx': '1' });
  made.b1 = add('wo-ppt-banner-bar', { 'data-ppt-section': 'secA', 'data-ppt-run': '1' });
  made.p2 = add('wo-content-box wo-slide-box wo-ppt-page', { 'data-ppt-section': 'secA', 'data-ppt-run': '1', 'data-ppt-idx': '2' });
  made.pptAdd = add('wo-add-slide-row wo-ppt-add-row', {});
  return made;
}

if (nodesSrc && RUNSRC.trim()) {
  const nodes = new Function('currentSermonSlides', RUNPFX + RUNSRC + nodesSrc + '\nreturn _lcdItemNodes;')({});
  const S = buildSection();
  const r0 = nodes(S.c, 'ppt', 'ppt:0');
  const r1 = nodes(S.c, 'ppt', 'ppt:1');
  check('run 0 is its banner and its own pages', r0.length === 3 && r0[0] === S.b0 && r0[2] === S.p1, r0.length);
  check('...and stops at the next run\'s banner', r0.indexOf(S.b1) < 0 && r0.indexOf(S.p2) < 0);
  // Only the LAST run has the Add row trailing it, which is how the existing
  // song and liturgy branches decide it too.
  check('the last run takes the Add row', r1.indexOf(S.pptAdd) >= 0, r1.length);
  check('an earlier run does not', r0.indexOf(S.pptAdd) < 0);
  check('a run that is not there owns nothing', nodes(S.c, 'ppt', 'ppt:7').length === 0);
  check('an id that is not a run owns nothing', nodes(S.c, 'ppt', 'wo-song-1').length === 0);
  // The liturgy branch must be untouched by all of this.
  const lit = nodes(S.c, 'liturgy', 'L1');
  check('a liturgy still owns its own block', lit.length === 3 && lit[0] === S.litBanner, lit.length);
}

if (idsSrc && RUNSRC.trim()) {
  const ids = new Function('currentSermonSlides', RUNPFX + RUNSRC + idsSrc + '\nreturn _lcdSectionItemIds;')({});
  const S = buildSection();
  check('the section\'s runs come back in order',
    ids(S.c, 'ppt').join() === 'ppt:0,ppt:1', ids(S.c, 'ppt').join());
  check('a liturgy is still listed by its source id', ids(S.c, 'liturgy').join() === 'L1');
}

// ===========================================================================
// 6. A deck's page is a drop target (run)
// ===========================================================================
console.log('\n6. A deck\'s page resolves to its run (run)');
const forBoxSrc = fn('_lcdItemForBox');
check('_lcdItemForBox is in the source', !!forBoxSrc);
if (forBoxSrc && RUNSRC.trim()) {
  const store = { secA: { slides: [{}, {}, {}, {}, {}, {}], cuts: [3] } };
  const forBox = new Function('currentSermonSlides', RUNPFX + RUNSRC + forBoxSrc + '\nreturn _lcdItemForBox;')(store);
  const page = (run, idx) => mkEl('div', 'wo-content-box wo-slide-box wo-ppt-page',
    { 'data-ppt-section': 'secA', 'data-ppt-run': String(run), 'data-ppt-idx': String(idx) });
  const a = forBox(page(0, 1));
  check('a page of run 0 is run 0', a && a.kind === 'ppt' && a.id === 'ppt:0' && a.sec === 'secA', JSON.stringify(a));
  const b = forBox(page(1, 4));
  check('a page of run 1 is run 1', b && b.id === 'ppt:1', JSON.stringify(b));
  // The rail's own entry for a deck page is { ppt, sectionId, idx } -- a plain
  // object with no getAttribute, so it is answered before anything asks for
  // one. Without this branch a deck page's rail row resolved to null and was
  // no drop target at all.
  const c = forBox({ ppt: true, sectionId: 'secA', idx: 4 });
  check('a rail entry for a page resolves by the CUTS', c && c.id === 'ppt:1', JSON.stringify(c));
  const d = forBox({ ppt: true, sectionId: 'secA', idx: 0 });
  check('...and an early page to run 0', d && d.id === 'ppt:0', JSON.stringify(d));
  check('the rail entry is answered before any attribute is asked for',
    forBoxSrc.indexOf('box.ppt') < forBoxSrc.indexOf('box.getAttribute'));
  // A song and a liturgy are unchanged.
  const song = mkEl('div', 'wo-slide-box', { 'data-song-id': 'sng1', 'data-section': 'secA' });
  const s = forBox(song);
  check('a song box is still a song', s && s.kind === 'song' && s.id === 'sng1', JSON.stringify(s));
  const scr = mkEl('div', 'wo-slide-box', { 'data-song-id': 'x', 'data-source': 'scripture' });
  check('a reading is still no target', forBox(scr) === null);
  check('nothing is nothing', forBox(null) === null);
}

// ===========================================================================
// 7. The rail row carries the drag (run)
// ===========================================================================
console.log('\n7. The deck\'s rail row (run)');
const rowSrc = fn('_lcdBuildPptGroupRow');
check('_lcdBuildPptGroupRow is in the source', !!rowSrc);
if (rowSrc && RUNSRC.trim()) {
  const row = new Function('escapeHtml', 'escapeJsArg',
    RUNPFX + RUNSRC + rowSrc + '\nreturn _lcdBuildPptGroupRow;')(
      s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
      s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

  const one = row('secA', 'Sermon.pptx', 6, 0, 1);
  check('the row says which kind it is', /data-item-kind="ppt"/.test(one));
  check('the row carries its run as its id', /data-item-id="ppt:0"/.test(one), one.slice(0, 120));
  check('the row carries its section', /data-item-sec="secA"/.test(one));
  check('an uncut deck is named plainly', /Sermon\.pptx</.test(one) && !/part 1 of/.test(one));
  check('an uncut deck keeps the Remove button', /removePptFile/.test(one) && !/pptJoinRun/.test(one));

  const first = row('secA', 'Sermon.pptx', 3, 0, 2);
  const second = row('secA', 'Sermon.pptx', 3, 1, 2);
  check('a cut deck names its parts', /part 1 of 2/.test(first) && /part 2 of 2/.test(second));
  check('the two runs have different ids', /data-item-id="ppt:1"/.test(second));
  // Remove takes the WHOLE presentation, which read as "remove part 2" when
  // it stood on part 2's row. Part 2 offers Join instead.
  check('only the first part offers Remove', /removePptFile/.test(first) && !/removePptFile/.test(second));
  check('a later part offers Join', /pptJoinRun\('secA',1\)/.test(second), second.slice(0, 200));
  check('the first part offers no Join', !/pptJoinRun/.test(first));
  // A file name is somebody's to type, so both the attribute and the JS
  // string it lands in have to be escaped (gotcha 47).
  const nasty = row("sec'A", 'Mother"s <b>Day</b>.pptx', 2, 0, 1);
  check('a quote in the name cannot end the attribute', !/="[^"]*"[^ >]*"/.test(nasty.split('>')[0] + '>'));
  check('a quote in the section cannot end the JS string', /sec\\'A/.test(nasty), nasty.slice(0, 200));
  check('the name is escaped in the row\'s text', /Mother&quot;s &lt;b&gt;Day/.test(nasty) || /Mother"s &lt;b&gt;Day/.test(nasty));
}

// ===========================================================================
// 8. A deck stays in its own section (run)
// ===========================================================================
console.log('\n8. A deck cannot be carried out of its section (run)');
const toSecSrc = fn('_lcdItemToSection');
check('_lcdItemToSection is in the source', !!toSecSrc);
if (toSecSrc) {
  const said = [];
  let songMoved = 0, litMoved = 0;
  const toSec = new Function('document', 'showToast', '_lcdSongToSection', '_lcdLiturgyToSection', '_lcdItemReorder',
    toSecSrc + '\nreturn _lcdItemToSection;')(
      { getElementById: () => ({}) },
      (m) => said.push(m),
      () => { songMoved++; return true; },
      () => { litMoved++; return true; },
      () => {});
  const out = toSec({ kind: 'ppt', id: 'ppt:0', sec: 'secA' }, 'secB', null);
  check('a deck is refused', out === false, out);
  check('...with a word that says what to do instead',
    said.length === 1 && /presentation stays in its own section/i.test(said[0]), said[0]);
  check('...and nothing is moved', songMoved === 0 && litMoved === 0);
  // The refusal must come BEFORE either mover, or the deck's store entry is
  // left behind in the old section while its nodes go.
  check('the refusal is asked before the movers',
    toSecSrc.indexOf("from.kind === 'ppt'") < toSecSrc.indexOf('_lcdSongToSection'));
  toSec({ kind: 'song', id: 's1', sec: 'secA' }, 'secB', null);
  check('a song still moves', songMoved === 1);
  toSec({ kind: 'liturgy', id: 'l1', sec: 'secA' }, 'secB', null);
  check('a liturgy still moves', litMoved === 1);
}

// ===========================================================================
// 9. Two runs in the section's one order (run)
// ===========================================================================
console.log('\n9. The section\'s order holds both runs (run)');
const mixSrc = fn('_woMixOrder');
check('_woMixOrder is in the source', !!mixSrc);
if (mixSrc && tokSrc && RUNSRC.trim()) {
  const mix = new Function('currentSermonSlides',
    RUNPFX + RUNSRC + tokSrc + mixSrc + '\nreturn _woMixOrder;')({});
  const deck = { itemType: 'slides', id: 'slides_secA_4', sectionId: 'secA' };
  const r0 = { it: deck, label: '', run: 0 }, r1 = { it: deck, label: '', run: 1 };
  const lit = { it: { itemType: 'liturgy', id: 'L1', sourceId: 'doc_1' }, label: '' };
  const song = { song: { id: 'sng1' } };

  // The whole point: a liturgy part standing BETWEEN the deck's two runs.
  const got = mix([song], [r0, lit, r1], ['p:secA', 'l:doc_1', 'p:secA#1', 's:sng1']);
  const name = r => r.song ? 'song' : (r.it.itemType === 'slides' ? 'deck' + (r.run || 0) : 'lit');
  check('a part can stand between two runs',
    got.map(name).join() === 'deck0,lit,deck1,song', got.map(name).join());

  // A song after the deck -- "Added slides can't go below the powerpoint".
  const after = mix([song], [r0], ['p:secA', 's:sng1']);
  check('a song can stand after the deck', after.map(name).join() === 'deck0,song', after.map(name).join());
  // ...and before it, which is what the section did by itself before.
  const before = mix([song], [r0], ['s:sng1', 'p:secA']);
  check('...and before it', before.map(name).join() === 'song,deck0', before.map(name).join());

  // With no stored order the songs come first, exactly as a section always
  // behaved: nothing about a deck changes that.
  const plain = mix([song], [r0, lit], null);
  check('with no stored order the songs still come first',
    plain.map(name).join() === 'song,deck0,lit', plain.map(name).join());

  // A stored order naming a run the deck no longer has (it was joined again)
  // must not lose the deck.
  const joined = mix([], [r0], ['p:secA', 'p:secA#1']);
  check('a token for a run that has gone drops out', joined.map(name).join() === 'deck0', joined.map(name).join());
  // ...and a run the stored order has never heard of still gets a place.
  const fresh = mix([], [r0, r1], ['p:secA']);
  check('a new run still takes a place', fresh.length === 2, fresh.map(name).join());
}

// ===========================================================================
// 9b. A section holding a deck keeps its order at all (run)
// ===========================================================================
console.log('\n9b. A section with a deck is never "plain" (run)');
const plainSrc = fn('_woMixPlain');
check('_woMixPlain is in the source', !!plainSrc);
if (plainSrc) {
  const plain = new Function(plainSrc + '\nreturn _woMixPlain;')();
  const song = id => ({ song: { id: id } });
  const lit = id => ({ it: { itemType: 'liturgy', id: id, sourceId: id } });
  const deck = run => ({ it: { itemType: 'slides', id: 'd1', sectionId: 'secA' }, run: run });

  // Every existing answer is unchanged.
  check('songs then the rest is plain', plain([song('a'), lit('l')]) === true);
  check('a song after a part is not', plain([lit('l'), song('a')]) === false);
  check('nothing is plain', plain([]) === true && plain(null) === true);
  check('liturgy alone is plain', plain([lit('a'), lit('b')]) === true);

  // A deck is the exception, and it is the whole reason a section of liturgy
  // alone can need `parts`: every other part carries its own place, a deck
  // carries none and is collected last whatever the schedule shows.
  check('a deck last in its section is plain', plain([lit('a'), deck(0)]) === true);
  check('a deck NOT last is not plain', plain([deck(0), lit('a')]) === false,
    plain([deck(0), lit('a')]));
  check('a deck between two parts is not plain', plain([lit('a'), deck(0), lit('b')]) === false);
  check('a deck cut in two is never plain', plain([lit('a'), deck(0), deck(1)]) === false);
  check('...even with both runs at the end', plain([deck(0), deck(1)]) === false);
  check('a deck alone is plain', plain([deck(0)]) === true);
  // The song rule still wins where it applies.
  check('a song after a deck is not plain', plain([deck(0), song('a')]) === false);
}

// ===========================================================================
// 9c. ...and the deck is left where its token puts it (run)
// ===========================================================================
console.log('\n9c. A deck keeps the place its token gives it (run)');
if (mixSrc && tokSrc && RUNSRC.trim()) {
  const mix = new Function('currentSermonSlides',
    RUNPFX + RUNSRC + tokSrc + mixSrc + '\nreturn _woMixOrder;')({});
  const deckIt = { itemType: 'slides', id: 'slides_secA_9', sectionId: 'secA' };
  const r0 = { it: deckIt, label: '', run: 0 }, r1 = { it: deckIt, label: '', run: 1 };
  const litA = { it: { itemType: 'liturgy', id: 'A', sourceId: 'A' }, label: '' };
  const litB = { it: { itemType: 'liturgy', id: 'B', sourceId: 'B' }, label: '' };
  const name = r => r.song ? 'song' : (r.it.itemType === 'slides' ? 'DECK' + (r.run || 0) : 'lit' + r.it.sourceId);

  // This is the fault that made the whole feature look broken. The last pass
  // of _woMixOrder lets each kind's own list override the tokens, so that a
  // reorder by something that knows nothing of `parts` is followed. A deck
  // has no place in that list -- the collector numbers it after every other
  // part of its section -- so the list ALWAYS disagreed with a `parts` that
  // did not put the deck last, and the list always won: the deck snapped
  // back to the end on every redraw.
  const got = mix([], [litA, litB, r0], ['p:secA', 'l:A', 'l:B']);
  check('a deck stays first when the tokens say so', got.map(name).join() === 'DECK0,litA,litB',
    got.map(name).join());
  const two = mix([], [litA, litB, r0, r1], ['p:secA', 'p:secA#1', 'l:A', 'l:B']);
  check('...and so do both of its runs', two.map(name).join() === 'DECK0,DECK1,litA,litB',
    two.map(name).join());
  const between = mix([], [litA, litB, r0, r1], ['p:secA', 'l:A', 'p:secA#1', 'l:B']);
  check('...with a part between them', between.map(name).join() === 'DECK0,litA,DECK1,litB',
    between.map(name).join());
  // The pass still does its job for everything else: a liturgy list put in
  // another order by _lcdWriteItemOrder is followed over a stale token list.
  const stale = mix([], [litB, litA, r0], ['p:secA', 'l:A', 'l:B']);
  check('a liturgy list reordered elsewhere still wins', stale.map(name).join() === 'DECK0,litB,litA',
    stale.map(name).join());
}

// ===========================================================================
// 10. Cutting and joining (run)
// ===========================================================================
console.log('\n10. Split here and Join (run)');
const setCutsSrc = fn('_pptSetCuts');
const splitSrc = fn('pptSplitHere');
const joinSrc = fn('pptJoinRun');
check('_pptSetCuts is in the source', !!setCutsSrc);
check('pptSplitHere is in the source', !!splitSrc);
check('pptJoinRun is in the source', !!joinSrc);

function cutRig(deckCuts) {
  const log = { undo: 0, render: 0, lay: 0, keep: 0, saved: 0, held: 0, rail: 0, toast: null, bg: 0, seq: [] };
  const store = { secA: { fileName: 'S.pptx', slides: [{}, {}, {}, {}, {}, {}], cuts: deckCuts } };
  const api = new Function('currentSermonSlides', 'document', 'showToast', '_lcdPushUndo',
    '_lcdCaptureSectionBgs', '_lcdRestoreSectionBgs', '_renderPptFilmstrip', '_lcdApplyMixDom', '_lcdKeepMixFromDom',
    'autoSaveOrder', '_lcdRailHoldScroll', '_lcdRenderCompactRail', '_lcdUndo', 'log',
    RUNPFX + RUNSRC + setCutsSrc + splitSrc + joinSrc +
    '\nreturn { set: _pptSetCuts, split: pptSplitHere, join: pptJoinRun };')(
      store,
      { getElementById: () => ({}) },
      (m, k, o) => { log.toast = { m: m, k: k, o: o }; },
      () => { log.undo++; },
      () => { log.bg++; return {}; },
      () => {},
      () => { log.render++; log.seq.push('render'); },
      () => { log.lay++; log.seq.push('lay'); },
      () => { log.keep++; log.seq.push('keep'); },
      () => { log.saved++; },
      () => { log.held++; },
      () => { log.rail++; },
      () => {},
      log);
  return { api: api, store: store, log: log };
}

if (setCutsSrc && splitSrc && joinSrc && RUNSRC.trim()) {
  let rig = cutRig([]);
  rig.api.split('secA', 3);
  check('a split records the cut', (rig.store.secA.cuts || []).join() === '3', JSON.stringify(rig.store.secA.cuts));
  check('...as one undo step', rig.log.undo === 1, rig.log.undo);
  check('...redraws the deck', rig.log.render === 1);
  check('...keeps the section\'s backgrounds across the redraw', rig.log.bg === 1);
  // Without this the cut is drawn and then forgotten: nothing records that
  // the section now has two deck parts, so a reload puts them back as one
  // and anything dropped between them loses its place.
  check('...records the parts the section now has', rig.log.keep === 1, rig.log.keep);
  // The draw appends the deck at the end of its section. Without applying the
  // section's own order again first, a deck standing second went to the
  // bottom on every cut and every join -- and the recording made that true.
  check('...puts the deck back where the section\'s order has it, before recording',
    rig.log.seq.join() === 'render,lay,keep', rig.log.seq.join());
  check('...saves', rig.log.saved === 1);
  check('...holds the rail\'s scroll before redrawing it (gotcha 73)', rig.log.held === 1 && rig.log.rail === 1);
  check('...and offers an Undo', !!rig.log.toast && !!rig.log.toast.o && rig.log.toast.o.action === 'Undo',
    JSON.stringify(rig.log.toast && rig.log.toast.o));
  check('...saying how many parts there are', /2 parts/.test(rig.log.toast.m), rig.log.toast.m);

  // The deck's own start is not a cut, and neither is past its end.
  rig = cutRig([]);
  rig.api.split('secA', 0);
  check('a split at the first page changes nothing', (rig.store.secA.cuts || []).length === 0 && rig.log.undo === 0);
  check('...and says so', !!rig.log.toast && /cannot start there/i.test(rig.log.toast.m), rig.log.toast && rig.log.toast.m);
  rig = cutRig([]);
  rig.api.split('secA', 6);
  check('a split past the last page changes nothing', (rig.store.secA.cuts || []).length === 0 && rig.log.undo === 0);

  // Splitting where a part already starts is a no-op, not a second cut.
  rig = cutRig([3]);
  rig.api.split('secA', 3);
  check('splitting at an existing part start changes nothing',
    (rig.store.secA.cuts || []).join() === '3' && rig.log.undo === 0, JSON.stringify(rig.store.secA.cuts));
  check('...and says a part already starts there', /already starts/i.test(rig.log.toast.m), rig.log.toast.m);

  // Joining is the exact way back.
  rig = cutRig([3]);
  rig.api.join('secA', 1);
  check('joining run 1 takes its cut away', (rig.store.secA.cuts || []).length === 0, JSON.stringify(rig.store.secA.cuts));
  check('...as one undo step', rig.log.undo === 1);
  check('...and says the deck is one part again', /one part again/i.test(rig.log.toast.m), rig.log.toast.m);

  rig = cutRig([2, 4]);
  rig.api.join('secA', 2);
  check('joining the middle of three takes only its own cut',
    (rig.store.secA.cuts || []).join() === '2', JSON.stringify(rig.store.secA.cuts));

  // Run 0 has nothing before it to join onto.
  rig = cutRig([3]);
  rig.api.join('secA', 0);
  check('run 0 cannot be joined', (rig.store.secA.cuts || []).join() === '3' && rig.log.undo === 0);
  rig = cutRig([3]);
  rig.api.join('secA', 9);
  check('a run that is not there cannot be joined', (rig.store.secA.cuts || []).join() === '3' && rig.log.undo === 0);

  // A no-op must leave no undo step behind, or the operator's Ctrl+Z undoes
  // something they did not do.
  rig = cutRig([3]);
  const before = JSON.stringify(rig.store.secA.cuts);
  rig.api.set('secA', [3]);
  check('setting the cuts it already has changes nothing',
    JSON.stringify(rig.store.secA.cuts) === before && rig.log.undo === 0 && rig.log.render === 0);

  // A section with no deck is not a crash.
  rig = cutRig([]);
  rig.api.split('secB', 2);
  check('a section with no deck cannot be split', rig.log.undo === 0 && rig.log.render === 0);
}

// ===========================================================================
// 11. Drawn, saved and restored (source)
// ===========================================================================
console.log('\n11. Drawn, saved and restored (source)');
const renderSrc = fn('_renderPptFilmstrip');
check('the deck is drawn run by run', /_pptRuns\(slidesData\)/.test(renderSrc) &&
  /runs\.forEach\(function\(run\)/.test(renderSrc));
check('every banner says which run it is', /data-ppt-run="' \+ run\.k \+ '"/.test(renderSrc));
check('every page says which run it is', /data-ppt-run="' \+ run\.k \+ '"/.test(renderSrc) &&
  /for \(var i = run\.from; i < run\.to; i\+\+\)/.test(renderSrc));
check('a page that starts a run is offered no split', /\(i > run\.from\)/.test(renderSrc));
check('the split button calls pptSplitHere', /WO\.pptSplitHere/.test(renderSrc));
check('a later run offers Join', /WO\.pptJoinRun/.test(renderSrc));
// A redraw happens on every reorder. Projecting page 1 from one would take
// the wall off whatever the operator had put there (gotcha 93).
check('a redraw does not steal the projection',
  /if \(!container\.querySelector\('\.wo-ppt-page\.selected/.test(renderSrc), renderSrc.slice(-420));
check('one Add row for the deck, after its last part',
  /if \(runs\.length\) \{[^]*?wo-ppt-add-row/.test(renderSrc));

check('the cut list is saved with the deck', has(/\n\s+cuts: _pptCutsOf\(_pd\),/));
check('...and restored when the order is loaded',
  has(/cuts: Array\.isArray\(item\.content\.cuts\) \? item\.content\.cuts : \[\]/));

// ===========================================================================
// 12. Wiring (source)
// ===========================================================================
console.log('\n12. Wiring (source)');
check('the drag picks a deck\'s row up',
  has(/_lcdPtrLevel[^]*?lcd-rail-ppt-group\[data-item-id\]/));
check('a deck\'s row gets the grab cursor',
  has(/lcd-rail-ppt-group\[data-item-id\]'\)\)\s*\r?\n\s*\.forEach\(function\(row\) \{ row\.classList\.add\('lcd-rail-movable'\); \}\);/));
check('...and has a grab cursor to get', has(/\.lcd-rail-ppt-group\.lcd-rail-movable \{ cursor: grab; \}/));
check('a deck\'s block of rows is found', has(/\.lcd-rail-item-group' \+ _sel \+ ', \.lcd-rail-ppt-group' \+ _sel/));
check('a point in a deck\'s rows resolves to it',
  has(/_lcdItemAtEl[^]*?lcd-rail-item-group\[data-item-id\], \.lcd-rail-ppt-group\[data-item-id\]/));
check('the rail scrolls back to a moved deck',
  has(/#lcdCompactRail \.lcd-rail-item-group' \+ sel \+\s*\r?\n\s*', #lcdCompactRail \.lcd-rail-ppt-group' \+ sel/));
check('the rail row is given its run and how many there are',
  has(/_lcdBuildPptGroupRow\(_pSec, _pName, _pCount, _pRun, _pRuns\)/));
check('...counting only that run\'s pages',
  has(/\[data-ppt-run="' \+ _pRun \+ '"\]'\)\.length/));
check('a move of a deck says so', has(/'Presentation moved'/));
check('the page draws a deck once', has(/seq = _lbdFirstRunOnly\(so\.seq\)/));
check('the share draws a deck once', has(/_lbdFirstRunOnly\(so\.seq\)\.forEach\(function\(o\)/));
check('the export draws a deck once', has(/_lbdFirstRunOnly\(so\.seq\)\.forEach\(function\(x\)/));
check('a deck is expanded into one ref per run', has(/runs\.forEach\(function\(rn\) \{ ordered\.push\(\{ it: it, label: '', run: rn\.k \}\); \}\);/));
check('the cursor key tells two runs apart', has(/'item:' \+ \(\(r\.it && r\.it\.id\) \|\| ''\) \+ \(r\.run \? '#' \+ r\.run : ''\)/));
check('Split and Join are reachable from the page', has(/pptSplitHere: pptSplitHere,/) && has(/pptJoinRun: pptJoinRun,/));
check('the split button has a style of its own', has(/\.wo-slide-box-split \{/));

// ===========================================================================
console.log('\n==================================================================');
console.log(passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed === 0) { console.log('EXPECTED FAILURES, got none -- the harness proves nothing.'); process.exit(1); }
  console.log('(--expect-broken: ' + failed + ' failed as expected)');
  process.exit(0);
}
process.exit(failed ? 1 : 0);
