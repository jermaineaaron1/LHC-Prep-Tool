'use strict';
// Regression harness for the Songs page's layout: the way into the
// songbooks, and the shape of the catalogue beside them.
//
// WHY THIS EXISTS
// The songbooks were a band at the FOOT of the Songs page, under the
// whole catalogue, reached by scrolling (or, on a phone, by a tab that
// hid the catalogue). On 2026-12-14 the operator asked for a dialogue
// instead, with the ones opened lately on the page above the button.
//
// THE DANGEROUS DIRECTION
// The dialogue is at BODY level, outside #songFinderView, and that is
// not a tidiness choice: that section permanently carries .view-entering,
// whose entrance animation ends on a transform, and a transformed
// ancestor becomes the containing block of anything position:fixed
// inside it -- so a .modal-overlay built in there is laid out against
// the section rather than the viewport. It is the same trap
// _lpSyncModalParent portals the song workspace out of, and it fails by
// drawing the dialogue in the wrong place rather than by throwing.
//
// The other silent failure is Escape: the dialogue opens Create
// Songbook, Rename and a delete confirm from inside itself, and an
// Escape handler that does not ask what is on top closes the dialogue
// out from under them.
//
// USAGE
//   node tools/songbooks-ribbon-harness.js                 # ../Index.html
//   node tools/songbooks-ribbon-harness.js path/to/file.html
//   node tools/songbooks-ribbon-harness.js <file> --expect-broken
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

const raw = fs.readFileSync(INDEX, 'utf8');
const lines = raw.split('\n');

function extract(pattern, name) {
  const startIdx = lines.findIndex(l => pattern.test(l));
  if (startIdx < 0) throw new Error('not found: ' + name);
  let depth = 0, started = false, out = [];
  for (let i = startIdx; i < lines.length; i++) {
    out.push(lines[i].replace(/\r$/, ''));
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('no close for ' + name);
}

const results = [];
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  results.push(ok);
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok) {
    console.log('          got  ' + JSON.stringify(got));
    console.log('          want ' + JSON.stringify(want));
  }
}

let openSrc, closeSrc, keySrc, goSrc, jumpSrc, countSrc;
try {
  openSrc = extract(/^  function sfOpenSongbooks\(/, 'sfOpenSongbooks');
  closeSrc = extract(/^  function sfCloseSongbooks\(/, 'sfCloseSongbooks');
  keySrc = extract(/^  function _sfSbKey\(/, '_sfSbKey');
  goSrc = extract(/^  function sfGoToSongbooks\(/, 'sfGoToSongbooks');
  jumpSrc = extract(/^  function sfJumpSongbookCol\(/, 'sfJumpSongbookCol');
  countSrc = extract(/^  function _sfSetSongbookCounts\(/, '_sfSetSongbookCounts');
} catch (e) {
  if (EXPECT_BROKEN) {
    console.log('--expect-broken: ' + e.message + ', as expected.');
    process.exit(0);
  }
  throw e;
}

// ---------------------------------------------------------------------------
// A page with the pieces these functions reach for.
// ---------------------------------------------------------------------------
function makePage() {
  const doc = makeDocument();
  const modal = new El('div', 'modal-overlay', { id: 'sfSongbooksModal' });
  const body = new El('div', 'sfsb-body', { id: 'sfSongbooksBody' });
  const booksHdr = new El('div', 'sb-col-header songs-col');
  const ordersHdr = new El('div', 'sb-col-header orders-col');
  booksHdr.offsetTop = 400;
  ordersHdr.offsetTop = 40;
  body.appendChild(ordersHdr);
  body.appendChild(booksHdr);
  modal.appendChild(body);
  ['sfSongbooksJumpCount', 'sfSbCountBooks', 'sfSbCountOrders'].forEach(function (id) {
    doc.root.appendChild(new El('span', '', { id: id }));
  });
  doc.root.appendChild(modal);
  const log = { scrolled: [], rendered: 0, chips: 0, keys: [] };
  body.scrollTo = o => log.scrolled.push('body:' + o.top);
  doc.addEventListener = (ev, fn) => log.keys.push('+' + ev);
  doc.removeEventListener = (ev, fn) => log.keys.push('-' + ev);
  return { doc, modal, body, log };
}

function run(page) {
  return new Function('document', 'renderSongbooksList', '_sfRenderRecentBooks', 'window',
    openSrc + '\n' + closeSrc + '\n' + keySrc + '\n' + goSrc + '\n' + jumpSrc + '\n' + countSrc +
    '\nreturn { open: sfOpenSongbooks, close: sfCloseSongbooks, key: _sfSbKey,' +
    ' go: sfGoToSongbooks, jump: sfJumpSongbookCol, counts: _sfSetSongbookCounts };'
  )(page.doc, () => { page.log.rendered++; }, () => { page.log.chips++; }, {});
}

// ---------------------------------------------------------------------------
console.log('\nthe songbooks, in a dialogue');
{
  const page = makePage();
  const S = run(page);
  S.open();
  check('the button opens it', page.modal.classList.contains('show'), true);
  // Drawn on every open: a songbook made or renamed while it was shut would
  // otherwise be missing from a list rendered once.
  check('  and the list is drawn then, not once', page.log.rendered, 1);
  check('  with Escape listened for while it is up', page.log.keys, ['+keydown']);
  S.close();
  check('closing hides it', page.modal.classList.contains('show'), false);
  check('  and stops listening', page.log.keys, ['+keydown', '-keydown']);
  // A book opened from in here is one of the lately-opened ones now.
  check('  and the chips above the button are drawn again', page.log.chips, 1);
}
{
  const page = makePage();
  const S = run(page);
  S.open();
  S.key({ key: 'a' });
  check('a key that is not Escape leaves it open', page.modal.classList.contains('show'), true);
  S.key({ key: 'Escape' });
  check('Escape closes it', page.modal.classList.contains('show'), false);
}
{
  // Create Songbook, Rename and the delete confirm all open from inside
  // this one. Escape belongs to whichever is on top.
  const page = makePage();
  const S = run(page);
  S.open();
  const over = new El('div', 'modal-overlay show', { id: 'createSongbookModal' });
  page.doc.root.appendChild(over);
  S.key({ key: 'Escape' });
  check('Escape belongs to the dialogue over it', page.modal.classList.contains('show'), true);
  over.classList.remove('show');
  S.key({ key: 'Escape' });
  check('  and comes back once that one has gone', page.modal.classList.contains('show'), false);
}
{
  // Every other caller asks for "the songbooks" by the old name.
  const page = makePage();
  const S = run(page);
  S.go();
  check('the old name still opens it', page.modal.classList.contains('show'), true);
}
{
  const page = makePage();
  const S = run(page);
  S.jump('orders');
  S.jump('songs');
  // The BODY scrolls, not the page: scrollIntoView would move the page
  // behind the dialogue as well, which is visible and wrong.
  check('the ribbon places either column in the dialogue body',
    page.log.scrolled, ['body:32', 'body:392']);
  S.jump('nonsense');
  check('  and an unknown one lands on the songbooks, not nowhere',
    page.log.scrolled[2], 'body:392');
}

console.log('\nthe counts, which say it is a place and not a verb');
{
  const page = makePage(false);
  const S = run(page);
  const read = () => ['sfSongbooksJumpCount', 'sfSbCountBooks', 'sfSbCountOrders']
    .map(id => page.doc.getElementById(id).textContent);
  S.counts(3, 8);
  check('the pill totals both lists, the chips count their own', read(), ['11', '3', '8']);
  S.counts(0, 0);
  // An empty badge is hidden by CSS rather than drawn as a grey zero.
  check('nothing to count, nothing written', read(), ['', '', '']);
  S.counts(2, 0);
  check('one empty list still leaves the other counted', read(), ['2', '2', '']);
}

console.log('\nthe markup and the band');
check('the pill is in the catalogue header',
  /<button class="lhc-pill-button" id="sfSongbooksJump" onclick="sfOpenSongbooks\(\)"/.test(raw), true);
// The ones opened lately sit on the line ABOVE the button that opens the
// rest -- which is what the operator drew. From 769px the hero is a grid
// and #sfCommandTopRow is display:contents, so this is a GRID ROW, not DOM
// order: the chips come after the buttons in the markup. They cannot live
// inside #sfCommandActions, which is flex-wrap:nowrap there -- a chip row in
// it does not wrap, it stands beside the buttons and takes width off the
// search box.
check('  with the lately-opened chips in a row over it',
  /#songFinderView #sfCommandHeader\.sf-has-recents \{\s*grid-template-areas:"copy copy" "recent recent" "search actions";/
    .test(raw.replace(/\r/g, '')) &&
  /#songFinderView\.sf-ml #sfRecentBooks\.has-books \{ grid-area:recent;/.test(raw), true);
check('  and outside the button row, which does not wrap',
  raw.indexOf('id="sfRecentBooks"') > raw.indexOf('id="openAddSongBtn"'), true);
// The row is only in the template while there are books: an empty one still
// takes the 9px row gap.
check('  the hero is told, so an empty row is never in the template',
  /hero\.classList\.add\('sf-has-recents'\)/.test(raw) && /hero\.classList\.remove\('sf-has-recents'\)/.test(raw), true);
// Body level, not inside the view: see the header.
check('the dialogue is outside #songFinderView',
  raw.indexOf('id="sfSongbooksModal"') > raw.indexOf('id="worshipRosterView"'), true);
check('  and the band at the foot of the page has gone',
  /id="sfSongbooksCard"/.test(raw), false);
// Navigation first, then the view controls, then the one button that
// creates something.
check('  ahead of the view controls',
  raw.indexOf('id="sfSongbooksJump"') < raw.indexOf('id="allSongsBtn"'), true);
check('  and ahead of Add Song',
  raw.indexOf('id="sfSongbooksJump"') < raw.indexOf('id="openAddSongBtn"'), true);
check('the dialogue is headed by the ribbon, not a bare title',
  /id="sfSongbooksModal"[\s\S]{0,900}<div class="sf-sb-ribbon">/.test(raw), true);
// .modal-content is itself the scroller at max-height:90vh, so without this
// the heading and the ribbon scroll away with the list and the two jump
// chips point at headers nobody can see.
check('  and the body is what scrolls, not the dialogue',
  /#sfSongbooksModal \.sfsb-content \{[^}]*overflow: hidden/.test(raw) &&
  /#sfSongbooksModal \.sfsb-body \{[^}]*overflow-y: auto/.test(raw), true);

const css = raw.replace(/\r/g, '');
const rule = sel => {
  const i = css.indexOf(sel + ' {');
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i) + 1);
};
// .lhc-card declares no padding at all on a desktop and 10px on a phone,
// so a guessed inset overhung the card by 17px each side. Measured.
check('the band does not guess the card its padding',
  /margin:\s*-/.test(rule('.sf-sb-ribbon')), false);
check('an empty count badge is not drawn as a grey zero',
  /\.sf-jump-count:empty.*\{ display: none; \}/.test(css.replace(/\s*\n\s*/g, ' ')), true);
// Three names wrapped took three rows off the top of a phone's library.
check('the chips are one line that scrolls on a phone',
  /#songFinderView\.sf-ml #sfRecentBooks\.has-books \{[^}]*flex-wrap:nowrap;overflow-x:auto/
    .test(css.replace(/\s*\n\s*/g, ' ').replace(/; /g, ';')), true);

console.log('\nthe catalogue in two columns');
// Asked of the LIST's width, not the window's -- and that is the whole
// point, not a style preference. The window is the wrong question twice
// over: the sidebar takes 340px of it, and when a song is opened the
// catalogue becomes a 400px rail beside the workspace. A viewport rule
// would still say "wide" there and split a rail down the middle.
const CQ = /@container sfcatalogue \(min-width: (\d+)px\) \{([\s\S]{0,900}?)\n  \}/.exec(css);
check('the split is a container query', !!CQ, true);
check('  and the catalogue card is the container it asks about',
  /#songFinderView #sfSongListCard \{ container-type:inline-size;container-name:sfcatalogue; \}/.test(css), true);
check('  no viewport rule splits the list behind its back',
  /@media[^@]{0,400}#songListContainer \{[^}]*grid-template-columns/.test(css), false);
check('two columns, evenly',
  /grid-template-columns:1fr 1fr/.test(CQ ? CQ[2] : ''), true);
// The A-Z letters are wayfinding for the whole list, not for one column.
check('the A-Z letters span both',
  /#songListContainer > \.song-atlas-section-header \{ grid-column:1 \/ -1; \}/.test(CQ ? CQ[2] : ''), true);
// 307px of every item goes on the monogram, the row of actions, the gaps
// and the padding whatever the width. Below ~1120 the title is the part
// that gives, and an ellipsis where the song's name should be is worse
// than a long page.
check('the threshold leaves a title room to be read',
  CQ && parseInt(CQ[1], 10) >= 1100, true);

const passed = results.filter(Boolean).length;
console.log('\n' + '='.repeat(58));
console.log(passed + '/' + results.length + ' checks passed');
if (EXPECT_BROKEN && passed === results.length) {
  console.log('\nBUT --expect-broken was given and everything passed.');
  process.exit(1);
}
process.exit(passed === results.length ? 0 : 1);
