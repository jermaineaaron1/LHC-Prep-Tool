'use strict';
// Harness for adding a song from LCD Projection, and for the Add-a-Song
// form's two editors being one (2027-01-02).
//
// WHY THIS EXISTS
// Two of the operator's asks:
//   2. "When adding a song through the LCD section, make sure it also adds to
//      the liturgy builder and songbook at the correct position in the
//      liturgy"
//   3. "when copying and pasting in the preview window, it doesn't save well.
//      But when I open the editor and paste it there, then only will it save
//      properly. These 2 editors should reflect each other and save properly"
//
// (2) The LCD's song popup had a path of its own, addSongDirectly, written
// before the rules the rest of the app now keeps. Besides the ordering, it
// did something worse: for a song already in the order it wrote
// existingInOrder.sectionId = targetSectionId, which MOVES the song out of
// the section it was already sung in -- where every other way in makes a
// COPY (gotcha 55). It now goes through _woAddSongToSection, the one path.
// And that path recorded the section's order only for a section that already
// had one, so a song added from the LCD sat last on the schedule and FIRST
// in the Builder and the Songbook, which draw songs first by default.
//
// (3) Measured in the preview before the change: type into the paste box and
// read the hidden field the save reads, and it still held the words as they
// were -- the box commits on a 250ms debounce. And the Preview pane HIDES
// the box, so a paste while it showed landed nowhere at all.
//
// What is RUN rather than matched:
//   - _asmPasteFlush: it must cancel the debounce AND commit.
//   - addSongDirectly's section branch, against stubs, including that it
//     never writes sectionId on a song already in the order.
//
// Source checks here match STATEMENTS, never a word a comment might also use
// (CLAUDE.md gotcha 82).
//
// USAGE
//   node tools/add-song-paths-harness.js [file] [--expect-broken]

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
// Both indentations: the form's helpers are at the top level of their script
// block (they are globals, which is how the save in another block reaches
// them); the order's are inside the WO IIFE.
const fn = name => {
  for (const pad of ['  ', '']) {
    const a = SRC.indexOf('\n' + pad + 'function ' + name + '(');
    if (a < 0) continue;
    const z = SRC.indexOf('\n' + pad + '}', a);
    if (z >= 0) return SRC.slice(a, z + pad.length + 2);
  }
  return '';
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

// ===========================================================================
// 1. The box goes in before anything reads the words (run)
// ===========================================================================
console.log('\n1. One flush, and everything that reads calls it (run)');
const flushSrc = fn('_asmPasteFlush');
check('_asmPasteFlush is in the source', !!flushSrc);
if (flushSrc) {
  const log = { cleared: [], commits: 0 };
  const api = new Function('clearTimeout', '_asmPasteCommit', 'window', 'log', `
    var _asmPasteTimer = 7;
    ${flushSrc}
    return { flush: _asmPasteFlush, timer: function() { return _asmPasteTimer; } };`)(
      (t) => log.cleared.push(t), () => { log.commits++; }, {}, log);
  api.flush();
  check('the waiting commit is cancelled', log.cleared.join() === '7', log.cleared.join());
  check('...and the words are committed now', log.commits === 1);
  check('...and the timer is forgotten, so a second flush cancels nothing',
    api.timer() === null, api.timer());
  api.flush();
  check('a second flush still commits', log.commits === 2);
  check('...and cancels nothing that is not waiting', log.cleared.length === 1, log.cleared.join());
}

// The three readers. The save is in ANOTHER script block from the form's
// helpers, so it reaches the flush through window (they are globals).
check('the save flushes the box before reading the hidden field',
  /if \(typeof window\._asmPasteFlush === 'function'\) window\._asmPasteFlush\(\);/.test(fn('saveNewSong')));
check('...before it reads anything',
  fn('saveNewSong').indexOf('_asmPasteFlush') < fn('saveNewSong').indexOf("$('newSongLyricsData')"));
check('the full editor flushes, so it opens on what is in the box',
  /if \(mode === 'new' && typeof _asmPasteFlush === 'function'\) _asmPasteFlush\(\);/.test(fn('openLyricsEditor')));
check('...and the flush is exported for the other block', has(/window\._asmPasteFlush = _asmPasteFlush;/));
check('showing the Preview pane flushes too',
  has(/if \(typeof _asmPasteFlush === 'function'\) _asmPasteFlush\(\);\r?\n  var prev = which === 'preview';/));
check('the debounce and the blur both go through the flush',
  has(/_asmPasteTimer = setTimeout\(_asmPasteFlush, 250\);/) &&
  has(/box\.addEventListener\('blur', function\(\) \{ _asmPasteFlush\(\); \}\);/));
check('...and the timer is no longer a local the flush cannot reach',
  !has(/box\.addEventListener\('blur', function\(\) \{ clearTimeout\(t\); _asmPasteCommit\(\); \}\);/));

// ===========================================================================
// 2. A paste onto the Preview pane is a paste into the box (source)
// ===========================================================================
console.log('\n2. The preview is the same editor (source)');
const initSrc = fn('_asmPasteInit');
check('the form listens for a paste of its own', /modal\.addEventListener\('paste', function\(e\) \{/.test(initSrc));
check('...only while the preview is showing',
  /var pv = _asmPasteEl\('newSongPastePreview'\);\r?\n\s*if \(!pv \|\| pv\.hidden\) return;/.test(initSrc));
// A paste into the title or the link field is that field's.
check('...and never one aimed at a field of its own',
  /if \(t && t\.closest && t\.closest\('input, textarea, \[contenteditable="true"\]'\)\) return;/.test(initSrc));
check('it switches back to Edit so the words can be seen',
  /asmPastePane\('edit'\);\r?\n\s*var _h = \(cd\.getData && lhcChartFromHtml/.test(initSrc));
check('...and goes through the same handler as a paste into the box',
  (initSrc.match(/_asmPasteHandle\(_h \|\| raw\);/g) || []).length === 2,
  (initSrc.match(/_asmPasteHandle\(_h \|\| raw\);/g) || []).length);
check('a chart drawn in segments still comes back exactly (gotcha 182)',
  /lhcChartFromHtml\(cd\.getData\('text\/html'\)\)/.test(initSrc));

// ===========================================================================
// 3. The LCD adds a song the one way (run)
// ===========================================================================
console.log('\n3. Adding a song from LCD Projection (run)');
const addSrc = fn('addSongDirectly');
check('addSongDirectly is in the source', !!addSrc);
if (addSrc) {
  function rig(opts) {
    opts = opts || {};
    const log = { addTo: null, said: [], closed: 0, sectionModal: 0, pushed: 0 };
    const song = { id: 'song_1', title: 'O Little Town' };
    const existing = opts.existing
      ? { id: 'entry_1', songId: 'song_1', title: 'O Little Town', sectionId: 'secA' } : null;
    const order = existing ? [existing] : [];
    const api = new Function('window', '$', 'songOrderSections', '_woAddSongToSection',
      'closeSongPopup', 'showToast', 'openSectionModal', '_woBuildSongSectionEntry',
      'addSongToServiceSection', '_lcdOrderOverrides', 'log',
      addSrc + '\nreturn addSongDirectly;')(
        { LHC_STATE: { songs: [song] } },
        () => ({ getAttribute: () => opts.section || null }),
        order,
        opts.noPath ? undefined : function(sec, lib) { log.addTo = { sec, lib: lib && lib.id }; return opts.refused ? null : { id: 'new_1' }; },
        () => { log.closed++; },
        (m) => { log.said.push(m); },
        () => { log.sectionModal++; },
        (s, sec) => ({ id: 'built_1', songId: s.id, sectionId: sec }),
        () => {},
        () => ({}),
        log);
    return { api, log, existing, order };
  }

  let r = rig({ section: 'secB' });
  r.api('song_1');
  check('a song goes through the one add path',
    r.log.addTo && r.log.addTo.sec === 'secB' && r.log.addTo.lib === 'song_1', JSON.stringify(r.log.addTo));
  check('...the popup closes', r.log.closed === 1);
  check('...and it says so', /added to section/.test(r.log.said.join(' ')), r.log.said.join(' '));

  // The heart of it: a song already in the order keeps the section it was
  // already sung in. The old path moved it.
  r = rig({ section: 'secB', existing: true });
  r.api('song_1');
  check('a song already in the order is not moved out of its section',
    r.existing.sectionId === 'secA', r.existing.sectionId);
  check('...and the add path is still the one asked', !!r.log.addTo);
  check('...and nothing is pushed onto the list by hand', r.order.length === 1, r.order.length);

  // A section that already sings it says so itself, so there is no second word.
  r = rig({ section: 'secB', refused: true });
  r.api('song_1');
  check('a refused add says nothing of its own', r.log.said.length === 0, r.log.said.join(' '));
  check('...but the popup still closes', r.log.closed === 1);

  // Not from a section: the Song Order assignment dialog, as before.
  r = rig({ section: null });
  r.api('song_1');
  check('with no section it still opens the assignment dialog', r.log.sectionModal === 1);
  check('...and does not add to a section', r.log.addTo === null);
}

// ===========================================================================
// 4. ...and the section records where the song really is (source)
// ===========================================================================
console.log('\n4. The Builder and the Songbook agree with the schedule (source)');
const woAddSrc = fn('_woAddSongToSection');
check('the section\'s order is recorded whatever it was in',
  /\n    _woSecPut\(secId, _lbdSeqOf\(secId\)\.filter\(function\(r\) \{ return r\.song !== entry; \}\)\.concat\(\[\{ song: entry \}\]\)\);/.test(woAddSrc),
  woAddSrc.slice(-420));
check('...and no longer only for a section that already had one',
  !/if \(_woSecMix\(secId\)\) _woSecPut\(secId, _lbdSeqOf/.test(woAddSrc));
// _woSecKeep throws the order away again when it is the songs-first one, so
// a section that needs none still keeps none.
check('a section that needs no order of its own still keeps none',
  has(/if \(_woMixPlain\(seq\)\) delete lay\[i\]\.parts;/));
check('the song is still drawn into the schedule last',
  /if \(\$\(secId \+ '-boxes'\)\) addSongToServiceSection\(secId, entry, true, true\);/.test(woAddSrc));
check('...and the order is saved', /\n    autoSaveOrder\(\);/.test(woAddSrc));

// ===========================================================================
console.log('\n==================================================================');
console.log(passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  if (failed === 0) { console.log('EXPECTED FAILURES, got none -- the harness proves nothing.'); process.exit(1); }
  console.log('(--expect-broken: ' + failed + ' failed as expected)');
  process.exit(0);
}
process.exit(failed ? 1 : 0);
