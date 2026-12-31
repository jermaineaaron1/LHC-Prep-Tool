#!/usr/bin/env node
//
// ALL on every background, and the text part with no words.
// ===========================================================================
//
// From the operator (2026-12-31), with three screenshots of the 31 Dec
// Watchnight order open in LCD Projection:
//
//   1. "The 'All' seems to only apply to some of the pictures, I want all of
//      it to have that function to apply to the selection of slides" -- with
//      the ALL badge circled on a Media Tray picture, and "All ?" written
//      beside a tile in the Projection Backgrounds window, which had none.
//   2. "I keep having that banner and it happens every time I do an action.
//      Who else is editing the same order as me? Why does it keep appearing?"
//
// WHAT THE SECOND ONE WAS
//
// Nobody else. order_items held one row -- a text part made at 04:37 UTC with
// content { text: "" } and no slides -- that the app can no longer reach:
//   * the schedule's load skips a content item with no words, so it is never
//     drawn and the DOM collector never sees it;
//   * the serviceSectionItems collector skips it for the same reason;
//   * so no payload ever carries a content row, and the prune spares the
//     whole KIND rather than read "none of this kind" as a deletion
//     (gotcha 122) -- the right default, the wrong answer here.
// Every save therefore re-recorded the sync baseline WITHOUT it, and the next
// poll found it in the database and called it an item another device had just
// added. Every action, for ever.
//
// WHAT THIS CHECKS, AND HOW
//
// The four decisions are pure and are RUN, over the real row shapes read from
// production on 2026-12-31 -- including a standalone songbook's song entries,
// which are ALSO item_type 'content' with no words and must never be taken
// for junk. The wiring that cannot be run is matched against STATEMENTS, not
// against a word a comment might also use (gotcha 82).
//
// USAGE
//   node tools/bg-all-and-empty-part-harness.js [file] [--expect-broken]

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
// 1. A background named either way
// ===========================================================================
console.log('\n1. _lcdBgFromKey: a media id, or a type:value key (run)');

const keySrc = fn('_lcdBgFromKey');
check('_lcdBgFromKey is in the source', !!keySrc);
if (keySrc) {
  // The tray's own list, as the page holds it.
  const saved = [
    { id: 'bg_1764', type: 'image', name: 'nativity.jpg' },
    { id: 'bg_1765', type: 'video', name: 'Patio video.mp4' }
  ];
  const bgFromKey = new Function('savedBackgrounds',
    keySrc + 'return _lcdBgFromKey;')(saved);

  // The six built-in colours, exactly as _woDefaultBackgrounds writes them.
  const colours = [
    'solid:#000000', 'solid:#1a1a2e', 'solid:#16213e', 'solid:#1a1a1a',
    'gradient:linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
    'gradient:linear-gradient(135deg, #0f2b1e 0%, #1a1a2e 100%)'
  ];
  check('every built-in colour resolves',
    colours.every(k => {
      const r = bgFromKey(k);
      return r && r.type === k.slice(0, k.indexOf(':')) && r.value === k.slice(k.indexOf(':') + 1);
    }));

  const grad = bgFromKey('gradient:linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)');
  check('a gradient keeps its whole value',
    grad.value === 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)', JSON.stringify(grad));
  // The split is at the FIRST colon. None of today's six colours carries a
  // second one, but a value can -- a data: URL, or a url() inside a gradient
  // -- and splitting on every colon would hand back a fragment of it.
  const url = bgFromKey('image:data:image/png;base64,iVBORw0KGgo=');
  check('a value with colons of its own survives whole',
    url && url.type === 'image' && url.value === 'data:image/png;base64,iVBORw0KGgo=',
    JSON.stringify(url));

  // The Projection Backgrounds window applies an upload as type:id.
  check('an uploaded picture, as the window names it',
    JSON.stringify(bgFromKey('image:bg_1764')) === JSON.stringify({ type: 'image', value: 'bg_1764' }));
  check('a video the same way',
    JSON.stringify(bgFromKey('video:bg_1765')) === JSON.stringify({ type: 'video', value: 'bg_1765' }));

  // The Media Tray applies an upload by its bare id. That form still works,
  // or every tile that DID have ALL would lose it.
  check('a bare media id still resolves, as the tray passes it',
    JSON.stringify(bgFromKey('bg_1764')) === JSON.stringify({ type: 'image', value: 'bg_1764' }));
  check('a media id the library does not have is nothing', bgFromKey('bg_nope') === null);
  check('nothing is nothing', bgFromKey('') === null && bgFromKey(null) === null);
  check('a key with no value is nothing', bgFromKey('solid:') === null);
}

// ===========================================================================
// 2. ALL is drawn on every background, and reachable without a hover
// ===========================================================================
console.log('\n2. Where the ALL badge is drawn');

check('the tray\'s built-in colours carry ALL',
  has(/lcd-media-colour[^]{0,700}?lcd-media-all" onclick="WO\.lcdApplyMediaScope\(event,/));
check('the tray\'s uploads still carry ALL',
  has(/allBtn = \(tab === 'background' && !isOrphan\)[^]{0,200}?lcdApplyMediaScope/));
check('the Projection Backgrounds window builds an ALL button',
  has(/wo-bg-all" onclick="event\.stopPropagation\(\); WO\.lcdApplyMediaScope\(event, /));
check('...on the built-in colours there', has(/_bgAllFor\(c\.bg\)/));
check('...and on every uploaded item', has(/_bgAllFor\(bg\.type \+ ':' \+ bg\.id\)/));
check('the window\'s key is escaped for its JS string (gotcha 47)',
  has(/_bgAllFor[^]{0,900}?escapeJsArg\(key\)/));
check('it is only drawn when there is a slide to scope from',
  has(/ok = !!_lcdScopeOf\(box\)/) && has(/return ok \? \('<button class="wo-bg-all"/));
check('the window says ALL is there', /<strong>ALL<\/strong> for this subsection or section/.test(SRC));

check('.wo-bg-all has a style of its own', has(/\n  \.wo-bg-all \{/));
check('...shown on hover', has(/\.wo-bg-item:hover \.wo-bg-all \{ display: inline-flex/));
// A touch screen never hovers, so on a tablet ALL and the x were simply not
// there at all (gotcha 28).
const touch = SRC.match(/@media \(hover: none\) \{[^]*?\n  \}/g) || [];
const touchBlock = touch.find(b => /lcd-media-all/.test(b)) || '';
check('a touch screen gets ALL without hovering', !!touchBlock);
check('...in the tray and in the window',
  /\.lcd-media-item \.lcd-media-all/.test(touchBlock) && /\.wo-bg-item \.wo-bg-all/.test(touchBlock));
check('...and the x with it', /lcd-media-del/.test(touchBlock) && /wo-bg-delete/.test(touchBlock));

// ===========================================================================
// 3. What ALL writes
// ===========================================================================
console.log('\n3. The background the scope applies');

// _lcdBgScope now holds a normalised { type, value }, so the write is its
// value -- not held.bg.id, which a colour has none of.
check('the applied background is the resolved value, not a media id',
  has(/var norm = \{ type: held\.bg\.type, value: held\.bg\.value \};/));
check('...and the scope holds what _lcdBgFromKey answered',
  has(/var bg = _lcdBgFromKey\(bgKey\);/) && has(/_lcdBgScope = \{ bg: bg, scope: scope \};/));
check('the Backgrounds window closes once it has applied',
  has(/bgm\.classList\.contains\('show'\)[^]{0,60}?closeBackgroundModal\(\)/));
check('the two scopes are unchanged: the subsection and the section',
  has(/row\('item', 'fa-layer-group'/) && has(/row\('section', 'fa-folder-open'/));

// ===========================================================================
// 4. A text part with no words
// ===========================================================================
console.log('\n4. _woEmptyPart, over the real rows (run)');

const emptySrc = fn('_woEmptyPart');
check('_woEmptyPart is in the source', !!emptySrc);
if (emptySrc) {
  const emptyPart = new Function(emptySrc + 'return _woEmptyPart;')();

  // THE ONE THE OPERATOR MET. Read from production on 2026-12-31:
  // order_1798258917967__content_wo-section-tr9_my8r0tp8frn5, made 04:37 UTC.
  const junk31 = { id: 'order_1798258917967__content_wo-section-tr9_my8r0tp8frn5',
    itemType: 'content', sectionId: 'wo-section-tr9', sourceId: '', title: '',
    content: { text: '' }, customizations: {}, slides: [] };
  check('the 31 Dec row is an empty text part', emptyPart(junk31) === true);

  // And its twin on the 20 Dec order, from the same read.
  const junk20 = { id: 'order_1796474952932__content_wo-section-doc5_mxrhqenjdyzn',
    itemType: 'content', sectionId: 'wo-section-doc5', sourceId: '', title: '',
    content: { text: '' }, customizations: {}, slides: [] };
  check('the 20 Dec row too', emptyPart(junk20) === true);

  check('whitespace alone is still no words',
    emptyPart(Object.assign({}, junk31, { content: { text: '   \n ' } })) === true);

  // A STANDALONE SONGBOOK'S SONG ENTRIES are also item_type 'content' and
  // also carry no words: theirs live in content.sbLinks and the rest. Taking
  // one of these for junk would delete a songbook's songs.
  const sbsong = { id: 'sbsong_song_1793112992883_6', itemType: 'content', sectionId: '',
    sourceId: '', title: '',
    content: { sbLinks: [], customDocs: [], customYoutube: [], sbLyricsColumns: 1, textAnnotations: [] },
    customizations: { annotations: [], imgAnnotations: {}, liturgistNotes: '', transposeSteps: 4, customRichLyrics: null },
    slides: [] };
  check('a standalone songbook\'s song entry is NOT an empty text part',
    emptyPart(sbsong) === false);
  check('...nor one that somehow had a section', emptyPart(Object.assign({}, sbsong, { sectionId: 'x' })) === false);

  check('a text part with words is kept',
    emptyPart(Object.assign({}, junk31, { content: { text: 'Please stand' } })) === false);
  check('a text part with slides is kept, however empty its text',
    emptyPart(Object.assign({}, junk31, { slides: [{ index: 0, content: 'Please stand' }] })) === false);
  check('a content item carrying anything else is kept',
    emptyPart(Object.assign({}, junk31, { content: { text: '', sbLinks: [] } })) === false);
  check('a liturgy part is never one', emptyPart(Object.assign({}, junk31, { itemType: 'liturgy' })) === false);
  check('a song is never one', emptyPart(Object.assign({}, junk31, { itemType: 'song' })) === false);
  check('a part with no section is never one', emptyPart(Object.assign({}, junk31, { sectionId: '' })) === false);
  check('nothing is never one', emptyPart(null) === false && emptyPart({}) === false);
  check('a content item with no content object is kept',
    emptyPart(Object.assign({}, junk31, { content: null })) === false);
}

// ===========================================================================
// 5. It is left out of the order, and remembered
// ===========================================================================
console.log('\n5. The load leaves it out');

check('_absorbOrderItem skips an empty text part',
  has(/\} else if \(item\.itemType === 'content'\) \{\r?\n      if \(_woEmptyPart\(item\)\) \{/));
check('...and remembers it with the signature it had',
  has(/completeOrder\._emptyParts[^]{0,120}?\[item\.id\] = _orderSyncItemSig\(item\);/));
check('loadOrder hands the set to the module', has(/_woDropEmpty\[result\.order\.id\] = completeOrder\._emptyParts \|\| \{\};/));
check('...and does not cache it on the order', has(/delete completeOrder\._emptyParts;/));
check('allItems is the stored list without them',
  has(/completeOrder\.allItems = \(result\.items \|\| \[\]\)\.filter\(function\(it\) \{ return !_woEmptyPart\(it\); \}\);/));
// A row left out of allItems is still a row this device has READ. Without
// this the prune's "never delete what this client never saw" rail spares it
// as another device's work and the save removes nothing.
check('the dropped ids are still noted as known',
  has(/SBQ\._noteKnownItems\(order\.id, Object\.keys\(_woDropEmpty\[order\.id\] \|\| \{\}\)\);/));
check('the builder\'s own tidy names what it drops',
  has(/_woNoteDropEmpty\(itemId, it\);[^]{0,200}?_lbdChange\(function\(\) \{[^]{0,160}?x\.id !== itemId/));
check('a note is keyed by the open order', has(/function _woNoteDropEmpty\(id, it\) \{[^]{0,200}?currentOrderData && currentOrderData\.id/));

// ===========================================================================
// 6. Which ids a save may name
// ===========================================================================
console.log('\n6. _woDropIdsFor (run)');

const forSrc = fn('_woDropIdsFor');
check('_woDropIdsFor is in the source', !!forSrc);
if (forSrc) {
  const dropIdsFor = new Function(forSrc + 'return _woDropIdsFor;')();
  const set = { a: 'sig-a', b: 'sig-b' };
  check('both are named when the payload carries neither',
    JSON.stringify(dropIdsFor(set, [{ id: 'z' }])) === JSON.stringify({ a: true, b: true }));
  // An id that is back in the order is not being dropped, whatever this
  // device decided when it loaded.
  check('an id the payload carries is not named',
    JSON.stringify(dropIdsFor(set, [{ id: 'a' }])) === JSON.stringify({ b: true }));
  check('no set means nothing is named',
    JSON.stringify(dropIdsFor(null, [{ id: 'a' }])) === '{}');
  check('no items is not a crash',
    JSON.stringify(dropIdsFor(set, null)) === JSON.stringify({ a: true, b: true }));
}

check('the save computes the list', has(/var _allowDropIds = _woDropIdsFor\(_woDropEmpty\[currentOrderData && currentOrderData\.id\], items\);/));
check('...and carries it in the payload', has(/\n      allowDropIds: _allowDropIds,/));
// A replay's permissions died with the page it was written on (gotcha 95).
check('a crash-journal replay never inherits it', has(/delete payload\.allowDropIds;/));

// ===========================================================================
// 7. The prune
// ===========================================================================
console.log('\n7. _mayPruneRow (run)');

const pruneSrc = (SRC.match(/\n  _mayClearKind: function[^]*?\n  \},\r?\n/) || [''])[0] +
                 (SRC.match(/\n  _mayPruneRow: function[^]*?\n  \},\r?\n/) || [''])[0];
check('_mayPruneRow is in the source', /_mayPruneRow: function/.test(SRC));
if (/_mayPruneRow: function/.test(SRC) && /_mayClearKind: function/.test(SRC)) {
  const SBQ = {};
  new Function('SBQ', 'Object.assign(SBQ, {' + pruneSrc + '});')(SBQ);
  const kinds = { song: true, liturgy: true, scripture: true };   // no `content`

  // The case that made the banner: one content row, its kind missing from
  // the payload, nobody having pressed a remove button.
  check('without a name, a kind nobody carries is still kept',
    SBQ._mayPruneRow('junk', 'content', kinds, {}, false, {}) === false);
  check('named by id, that same row may go',
    SBQ._mayPruneRow('junk', 'content', kinds, {}, false, { junk: true }) === true);
  // The naming is per ROW, not per kind: another content row this device did
  // not name is still protected.
  check('another row of the same kind is still kept',
    SBQ._mayPruneRow('other', 'content', kinds, {}, false, { junk: true }) === false);
  check('the kind rule is untouched: a kind in the payload is prunable',
    SBQ._mayPruneRow('x', 'song', kinds, {}, false, {}) === true);
  check('...a kind the operator cleared is prunable',
    SBQ._mayPruneRow('x', 'content', kinds, { content: true }, false, {}) === true);
  check('...and allowEmptyItems still overrides everything',
    SBQ._mayPruneRow('x', 'content', kinds, {}, true, {}) === true);
  check('no drop list is not a crash',
    SBQ._mayPruneRow('x', 'content', kinds, {}, false, null) === false);
}

check('the prune asks the one question', has(/if \(!SBQ\._mayPruneRow\(x\.id, x\.item_type, _kindsInPayload, _mayClear, _clearAll, _mayDrop\)\) \{/));
check('...and reads the list off the payload', has(/var _mayDrop = payload\.allowDropIds \|\| \{\};/));
// The row still has to be one this client has READ: naming it does not
// override the rail that spares another device's work.
check('the "never delete what we never saw" rail still runs after it',
  has(/_mayPruneRow[^]{0,700}?if \(!seen \|\| seen\[x\.id\]\) stale\.push\(x\.id\);/));

// ===========================================================================
// 8. ...and the poll stops calling it somebody else's addition
// ===========================================================================
console.log('\n8. _orderSyncDropAdded (run)');

const addedSrc = fn('_orderSyncDropAdded');
check('_orderSyncDropAdded is in the source', !!addedSrc);
if (addedSrc) {
  const dropAdded = new Function(addedSrc + 'return _orderSyncDropAdded;')();

  const live = { junk: { sig: 'E' }, real: { sig: 'R' } };
  let drop = { junk: 'E' };
  check('the row left out is not reported',
    JSON.stringify(dropAdded(['junk', 'real'], live, drop)) === JSON.stringify(['real']));
  check('...and is still left out next time', drop.junk === 'E');

  // Somebody has typed into it on another device. It is an addition now.
  drop = { junk: 'E' };
  const live2 = { junk: { sig: 'WORDS' } };
  check('a row that no longer matches IS reported',
    JSON.stringify(dropAdded(['junk'], live2, drop)) === JSON.stringify(['junk']));
  check('...and the drop is forgotten, so the save will not delete it',
    drop.junk === undefined);

  check('an order with nothing dropped is untouched',
    JSON.stringify(dropAdded(['a', 'b'], live, null)) === JSON.stringify(['a', 'b']));
  check('nothing added is nothing reported',
    JSON.stringify(dropAdded([], live, { junk: 'E' })) === '[]');
}

check('the tick runs it over `added`', has(/added = _orderSyncDropAdded\(added, live, _woDropEmpty\[oid\]\);/));
// It has to come before the "nothing changed" test, or a dropped row alone
// would still raise the banner.
check('...before the test for no change at all',
  has(/added = _orderSyncDropAdded[^]{0,900}?if \(!added\.length && !removed\.length/));

// ===========================================================================
console.log('\n' + '='.repeat(68));
console.log(passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed > 0) { console.log('\nEXPECTED FAILURES (negative control) — ok'); process.exit(0); }
  console.log('\nExpected failures and found none — the control is not controlling.');
  process.exit(1);
}
process.exit(failed ? 1 : 0);
