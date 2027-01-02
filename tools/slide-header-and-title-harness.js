'use strict';
// Harness for the three things the operator marked up on 2027-01-02, on the
// 31 Dec order (gotcha 252):
//
//   1. "Provide a way to add/edit header in slide ... I notice when I hit the
//      'split it' button, the title disappeared and can't be retrieved."
//      A reading's reference is an element of its own inside
//      .wo-slide-content, not part of the slide's words, so the split -- which
//      rewrites that content from the text lines -- destroyed it. Measured on
//      the live order: "Isaiah 30:8-17" on the slide before, and on neither
//      half after.
//   2. "For all songs added (except if it's a medley ...), add a separate
//      slide just before the first lyric slide to show the name of the song."
//      Measured: of six songs in that order, three showed a title first and
//      only because their stored lyrics happen to begin with the title line;
//      "Be Thou My Vision" and "There's a Song in the Air" opened on their
//      first sung line.
//
// The PowerPoint ordering (their third item) is a change of its own.

const fs = require('fs');
const path = require('path');
const { El } = require('./minidom.js');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }

const SRC = fs.readFileSync(INDEX, 'utf8');
const has = re => re.test(SRC);
const fn = name => {
  const block = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^]*?\\n  \\}'));
  if (block) return block[0];
  const one = SRC.match(new RegExp('\\n  function ' + name + '\\([^)]*\\) \\{[^\\r\\n]*\\}'));
  return one ? one[0] : '';
};

let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  ok   ' + label); }
  else { failed++; console.log('  FAIL ' + label + (detail !== undefined ? '  -> ' + detail : '')); }
}

// ===========================================================================
// 1. A reading's reference survives the split (run)
// ===========================================================================
console.log('\n1. The reference is an element, and the split keeps it (run)');

const markOfSrc = fn('_lcdScrMarkOf'), markPutSrc = fn('_lcdScrMarkPut');
check('_lcdScrMarkOf is in the source', !!markOfSrc);
check('_lcdScrMarkPut is in the source', !!markPutSrc);

if (markOfSrc && markPutSrc) {
  const doc = { createElement: tag => new El(tag, '') };
  const env = new Function('document', markOfSrc + markPutSrc +
    '\nreturn { of: _lcdScrMarkOf, put: _lcdScrMarkPut };')(doc);

  // A reading's first passage slide: the reference, then its words.
  const slide = (markCls, markText, lines) => {
    const box = new El('div', 'wo-slide-box');
    const content = new El('div', 'wo-slide-content');
    if (markCls) {
      const m = new El('div', markCls);
      m.textContent = markText;
      content.appendChild(m);
    }
    (lines || []).forEach(t => { const l = new El('div', 'wo-slide-line'); l.textContent = t; content.appendChild(l); });
    box.appendChild(content);
    return box;
  };

  let b = slide('wo-slide-scripture-title', 'Isaiah 30:8-17', ['[8] And now, go']);
  let m = env.of(b);
  check('a first passage slide reads as a title', m && m.kind === 'title' && m.text === 'Isaiah 30:8-17',
    JSON.stringify(m));
  b = slide('wo-slide-scripture-footnote', 'Isaiah 30:8-17', ['[10] who say']);
  m = env.of(b);
  check('a later slide reads as a footnote', m && m.kind === 'footnote', JSON.stringify(m));
  check('a slide with no reference reads as none', env.of(slide('', '', ['Amen.'])) === null);
  check('nothing at all does not throw', env.of(null) === null);

  // Putting one back, where the renderer puts each.
  b = slide('', '', ['[8] And now, go']);
  env.put(b, { kind: 'title', text: 'Isaiah 30:8-17' });
  let kids = b.querySelector('.wo-slide-content').children.map(c => c.className);
  check('a title goes in FRONT of the words', kids[0] === 'wo-slide-scripture-title', kids.join('|'));
  b = slide('', '', ['[10] who say']);
  env.put(b, { kind: 'footnote', text: 'Isaiah 30:8-17' });
  kids = b.querySelector('.wo-slide-content').children.map(c => c.className);
  check('a footnote goes AFTER them', kids[kids.length - 1] === 'wo-slide-scripture-footnote', kids.join('|'));
  // Never two.
  b = slide('wo-slide-scripture-title', 'Old', ['x']);
  env.put(b, { kind: 'title', text: 'New' });
  const marks = b.querySelector('.wo-slide-content').children
    .filter(c => /scripture-(title|footnote)/.test(c.className));
  check('putting one back replaces the one there, never doubling it',
    marks.length === 1 && marks[0].textContent === 'New', marks.map(x => x.textContent).join('|'));
  b = slide('wo-slide-scripture-title', 'Old', ['x']);
  env.put(b, null);
  check('and no mark takes the one there off',
    !b.querySelector('.wo-slide-scripture-title'));
}

// The split itself: read BEFORE the rewrite (it replaces the whole content),
// put back on the half that keeps it, and the new half carries the footnote.
const splitSrc = fn('lcdSplitLongSlide');
check('the split reads the reference before it rewrites the slide',
  /var scrMark = _lcdScrMarkOf\(box\);/.test(splitSrc) &&
  splitSrc.indexOf('var scrMark') < splitSrc.indexOf('_lcdWriteSlideHtml(box,'),
  splitSrc.indexOf('var scrMark') + ' vs ' + splitSrc.indexOf('_lcdWriteSlideHtml(box,'));
check('...puts it back on the half that keeps it',
  /if \(scrMark\) _lcdScrMarkPut\(box, scrMark\);/.test(splitSrc));
check('...and gives the new half the footnote, which is what a later slide shows',
  /_lcdScrMarkPut\(newBox, \{ kind: 'footnote', text: scrMark\.text \}\)/.test(splitSrc));
// The reason it was lost at all.
check('the slide writer still replaces the whole content, which is why',
  /content\.innerHTML = parts\.map/.test(fn('_lcdWriteSlideHtml')));

// ===========================================================================
// 2. A slide's own title replaces the reading's reference
// ===========================================================================
console.log('\n2. One header per slide, whichever kind it is');

check('a slide carrying its own title is drawn without the reference',
  has(/_slideTitleOf\(String\(sl\.text \|\| ''\)\.split\('\\n'\)\[0\]\)/) &&
  has(/\[0\]\)\) \{\r?\n        return open \+ '<div class="wo-slide-content">' \+ linesHtml \+ '<\/div><\/div>';/));
check('the title question offers the reference as what is being edited',
  /var _m = _lcdScrMarkOf\(_lcdActiveSlide\.box\);/.test(fn('lcdSlideTitle')));
// `had` is what gets shifted off the words, so it must stay the marker line
// and not become the reference, or the first line of the reading would go.
check('and the button says what it does', has(/<i class="fa-solid fa-heading"><\/i> Title<\/button>/));

// ===========================================================================
// 3. A song's title slide (run)
// ===========================================================================
console.log('\n3. Every song added opens on its name (run)');

const kindSrc = fn('_woTitleSlideKind'), withSrc = fn('_woWithTitleSlide');
check('_woTitleSlideKind is in the source', !!kindSrc);
check('_woWithTitleSlide is in the source', !!withSrc);

if (kindSrc && withSrc) {
  const titleLine = "function _slideTitleLine(t) { return '\\u2261 ' + String(t == null ? '' : t).trim() + ' \\u2261'; }";
  const titleOf = "function _slideTitleOf(l) { var m = /^\\u2261\\s*(.+?)\\s*\\u2261$/.exec(String(l == null ? '' : l).trim()); return m ? m[1].trim() : ''; }";
  const api = new Function(titleLine + titleOf + kindSrc + withSrc +
    '\nreturn { kind: _woTitleSlideKind, withT: _woWithTitleSlide };')();
  const lines = a => a.map(x => (x.lines || [])[0]);

  check('a projected title reads as one', api.kind('\u2261 Abide With Me \u2261', 'Abide With Me') === 'line');
  check('the bare title reads as bare', api.kind('Abide With Me', 'Abide With Me') === 'bare');
  check('...case and spacing aside', api.kind('  abide with me ', 'Abide With Me') === 'bare');
  check('a sung line reads as neither', api.kind('Abide with me, fast falls', 'Abide With Me') === '');
  check('no title means no verdict', api.kind('anything', '') === '');

  check('a song with no title slide is given one',
    JSON.stringify(lines(api.withT([{ header: 'Verse 1', lines: ['Abide with me'] }], 'Abide With Me'))) ===
    JSON.stringify(['\u2261 Abide With Me \u2261', 'Abide with me']));
  // The one that bit: a song whose first SUNG line is its own title would
  // have had that line eaten by the promotion. A [Verse 1] marker on the
  // slide says plainly that it is a verse.
  check('...and its first sung line is kept even when it IS the title',
    lines(api.withT([{ header: 'Verse 1', lines: ['Abide With Me'] }], 'Abide With Me')).length === 2);
  check('a slide that is the title and nothing else is promoted, not doubled',
    JSON.stringify(lines(api.withT([{ header: '', lines: ['Abide With Me'] }, { header: '', lines: ['x'] }], 'Abide With Me'))) ===
    JSON.stringify(['\u2261 Abide With Me \u2261', 'x']));
  check('...but not when there are more words on it',
    lines(api.withT([{ header: '', lines: ['Abide With Me', 'fast falls'] }], 'Abide With Me')).length === 2);
  check('a song that already opens on its title is left alone',
    api.withT([{ header: '', lines: ['\u2261 T \u2261'] }, { header: '', lines: ['y'] }], 'T').length === 2);
  check('...so asking twice gives one title slide, not two',
    api.withT(api.withT([{ header: '', lines: ['y'] }], 'T'), 'T').length === 2);
  check('a song with no title is left alone',
    api.withT([{ header: '', lines: ['y'] }], '').length === 1);
  check('and nothing at all does not throw', api.withT(null, 'T').length === 1);
}

// Where it is given, and where it is NOT.
check('only a song with no saved slides is given one',
  has(/slides = parseLyricsIntoSlides\(songSection\.lyrics\);\r?\n      if \(!_woInMedley\(songSection\.id\)\) slides = _woWithTitleSlide\(slides, songSection\.title\);/));
check('...which is a song being added, never one already in a service',
  has(/var hasSavedSlides = songSection\.savedSlides && songSection\.savedSlides\.length > 0;/));
check('a medley reads straight through, so its songs get none',
  /_woMedleys\(\)/.test(fn('_woInMedley')));
// The words never held the title slide, so a re-split from them would drop it.
check('a re-split keeps the title slide', has(/var _keepTitle = _woTitleSlideKind/));
check('...and reads each slide\'s old header and background one along',
  has(/var was = _old\[idx \+ _off\] \|\| \{\};/) &&
  has(/var _off = _keepTitle \? 1 : 0;/));
check('...putting it back in front and renumbering', has(/newSavedSlides\.unshift\(\{ index: 0, content: _old\[0\]\.content,/));

// The way to ask for one on a song already in a service.
const btnSrc = fn('songTitleSlide');
check('songTitleSlide is in the source', !!btnSrc);
check('the song banner offers it', has(/class="wo-song-title-btn"/));
check('it is one undo step', /_lcdPushUndo\(\);/.test(btnSrc));
// Inserting a slide shifts every later slide's place, and a background is
// keyed by that place (gotcha 141).
check('...and re-pins the section\'s backgrounds around the insert',
  /_lcdCaptureSectionBgs\(sectionId\)/.test(btnSrc) && /_lcdRestoreSectionBgs\(sectionId, bgs\)/.test(btnSrc));
check('pressing it again takes the title slide off', /if \(kind === 'line'\)/.test(btnSrc));
check('...but never leaves a song with no slides at all',
  /if \(boxes\.length < 2\)/.test(btnSrc));
check('and the rail keeps its place while it redraws',
  /_lcdRailHoldScroll\(\);/.test(btnSrc));

// RUN, because the danger is silent: take the reference for a marker line
// and `parts.shift()` throws the reading's first verse away instead.
const titleFnSrc = fn('lcdSlideTitle');
check('lcdSlideTitle is in the source', !!titleFnSrc);
if (titleFnSrc && markOfSrc) {
  const runTitle = async (padLines, markText, answer) => {
    const ed = { innerHTML: padLines.join('<br>') };
    const content = new El('div', 'wo-slide-content');
    if (markText) {
      const mk = new El('div', 'wo-slide-scripture-title');
      mk.textContent = markText;
      content.appendChild(mk);
    }
    const box = new El('div', 'wo-slide-box');
    box.appendChild(content);
    let asked = null;
    const win = { customPrompt: (t, m, d) => { asked = d; return Promise.resolve(answer); } };
    // lcdSlideTitle probes a line with innerHTML -> textContent, and minidom
    // has no text nodes, so an El probe reads back empty and the title on the
    // slide would never be found. A real element strips the tags; so does this.
    const doc = { createElement: () => {
      let html = '';
      return {
        set innerHTML(v) { html = String(v == null ? '' : v); },
        get innerHTML() { return html; },
        get textContent() { return html.replace(/<[^>]*>/g, ''); }
      };
    } };
    const go = new Function('window', 'document', 'ed', 'box',
      'var _lcdActiveSlide = { box: box };' +
      'var _lcdEditorUnlocked = true;' +
      'function _lcdEditorEl() { return ed; }' +
      'function lcdUnlockEditor() {}' +
      'function lcdOnLyricsTextareaInput() {}' +
      'function showToast() {}' +
      "function escapeHtml(x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }" +
      "function _slideTitleOf(l) { var m = /^\\u2261\\s*(.+?)\\s*\\u2261$/.exec(String(l == null ? '' : l).trim()); return m ? m[1].trim() : ''; }" +
      "function _slideTitleLine(t) { return '\\u2261 ' + String(t == null ? '' : t).trim() + ' \\u2261'; }" +
      markOfSrc + titleFnSrc + '\nreturn lcdSlideTitle;')(win, doc, ed, box);
    go();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    return { asked, lines: String(ed.innerHTML).split(/<br\s*\/?>/i) };
  };
  (async () => {
    // A reading: the reference is NOT one of the words, so the verse stays.
    let r = await runTitle(['[8] And now, go', '[9] For they are'], 'Isaiah 30:8-17', 'The Word of the Lord');
    check('the question offers the reference it is replacing', r.asked === 'Isaiah 30:8-17', r.asked);
    check('...and setting a title keeps every line of the reading',
      r.lines.length === 3 && /The Word of the Lord/.test(r.lines[0]) && /\[8\]/.test(r.lines[1]),
      JSON.stringify(r.lines));
    // An ordinary slide with a title already: that line IS replaced.
    r = await runTitle(['\u2261 Old \u2261', 'words'], '', 'New');
    check('a title already on the slide is replaced, not added to',
      r.lines.length === 2 && /New/.test(r.lines[0]) && r.lines[1] === 'words', JSON.stringify(r.lines));
    check('...and it is what the question offers', r.asked === 'Old', r.asked);
    // Emptying it takes the marker line off.
    r = await runTitle(['\u2261 Old \u2261', 'words'], '', '');
    check('emptying it takes the title line off', r.lines.length === 1 && r.lines[0] === 'words',
      JSON.stringify(r.lines));
    finish();
  })();
} else { finish(); }

function finish() {
  console.log('\n' + '='.repeat(68));
  console.log(passed + ' passed, ' + failed + ' failed');
  if (EXPECT_BROKEN) {
    if (failed > 0) { console.log('\n(--expect-broken: the failures above are the point.)'); process.exit(0); }
    console.log('\n--expect-broken, but everything passed.'); process.exit(1);
  }
  process.exit(failed ? 1 : 0);
}
