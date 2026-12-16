'use strict';
// Harness: the Songbooks box closes when a songbook is chosen (gotcha 180).
//
// WHY THIS EXISTS
// The operator (2026-12-16), on a phone screenshot of the Songbooks box still
// over the songbook it had opened: "Once a user selects a songbook, that box
// form should automatically close and show the opened songbook". The box is
// z-index 10006 and the songbook 2200, so the box stayed on top of every
// songbook opened from it, and of the playlist player (9900). And what opens
// FROM it -- Add Songs (10000), New songbook and Rename (customPrompt, 10001),
// the delete confirm (customConfirm, 10001) -- opened hidden behind it.
//
// RUN here: open, close, "chosen" and Escape over a small DOM. Held by their
// source: every opener closes it, the songbook closes it, the CSS lift.
//
// USAGE
//   node tools/songbooks-box-closes-harness.js [path/to/Index.html] [--expect-broken]

const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const LF = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const LINES = LF.split('\n');

let pass = 0, fail = 0;
function check(label, got, want) {
  const ok = arguments.length < 3 ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok && arguments.length >= 3) { console.log('          got  ' + JSON.stringify(got)); console.log('          want ' + JSON.stringify(want)); }
}
function fn(name) {
  const re = new RegExp('^\\s*function ' + name + '\\s*\\(');
  const i = LINES.findIndex(l => re.test(l));
  if (i < 0) return null;
  let depth = 0, started = false; const out = [];
  for (let k = i; k < LINES.length; k++) {
    out.push(LINES[k]);
    for (const ch of LINES[k]) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
const chosen = fn('sfSongbooksChosen');
if (EXPECT_BROKEN) {
  if (!chosen) { console.log('--expect-broken: nothing closes the Songbooks box when a songbook is chosen, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the box closes.'); process.exit(1);
}
if (!chosen) { console.log('FAIL  sfSongbooksChosen is missing'); process.exit(1); }

// A small DOM: class lists, a few elements by id, keydown listeners.
function classList() { const set = new Set(); return { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c), _set: set }; }
function makeDom() {
  const els = { sfSongbooksModal: { id: 'sfSongbooksModal', classList: classList() } };
  const listeners = new Set();
  const document = {
    body: { classList: classList() },
    getElementById: id => els[id] || null,
    querySelectorAll: sel => sel === '.modal-overlay.show' ? Object.values(els).filter(e => e.overlay && e.classList.contains('show')) : [],
    addEventListener: (t, f) => { if (t === 'keydown') listeners.add(f); },
    removeEventListener: (t, f) => { if (t === 'keydown') listeners.delete(f); },
  };
  return { els, document, listeners, key: k => [...listeners].forEach(f => f({ key: k })) };
}
function load(dom) {
  const ctx = { recents: 0, lists: 0 };
  const api = new Function('document', 'ctx', `
    function renderSongbooksList() { ctx.lists++; }
    function _sfRenderRecentBooks() { ctx.recents++; }
    ${fn('sfOpenSongbooks')}
    ${fn('sfCloseSongbooks')}
    ${chosen}
    ${fn('_sfSbKey')}
    return { open: sfOpenSongbooks, close: sfCloseSongbooks, chosen: sfSongbooksChosen };`)(dom.document, ctx);
  return { api, ctx };
}

console.log('\n1. Open, close, chosen');
let dom = makeDom(), L = load(dom);
const shown = () => dom.els.sfSongbooksModal.classList.contains('show');
L.api.open();
check('opening shows the box and says so on the page', [shown(), dom.document.body.classList.contains('sf-sb-open')], [true, true]);
check('  and listens for Escape', dom.listeners.size, 1);
L.api.chosen();
check('a songbook chosen closes it', shown(), false);
check('  the page no longer lifts what opens from it', dom.document.body.classList.contains('sf-sb-open'), false);
check('  and Escape is let go', dom.listeners.size, 0);
check('  and the books opened lately are drawn again', L.ctx.recents, 1);
L.api.chosen();
check('chosen with the box shut does nothing (the openers are called from elsewhere too)', L.ctx.recents, 1);

console.log('\n2. Escape');
dom = makeDom(); L = load(dom); L.api.open();
dom.els.addSongsModalOverlay = { id: 'addSongsModalOverlay', classList: classList() };
dom.key('Escape');
check('Escape under Add Songs is Add Songs\' own: the box stays', shown(), true);
delete dom.els.addSongsModalOverlay;
dom.els.customPromptModal = { id: 'customPromptModal', overlay: true, classList: classList() };
dom.els.customPromptModal.classList.add('show');
dom.key('Escape');
check('Escape under a question is the question\'s', shown(), true);
dom.els.customPromptModal.classList.remove('show');
dom.key('Escape');
check('Escape with nothing over it closes the box', shown(), false);

console.log('\n3. Every way a songbook is chosen');
check('a service row and its Open button', /function openSongbookFromOrder\(orderId\) \{\n\s*if \(window\.sfSongbooksChosen\) window\.sfSongbooksChosen\(\);/.test(LF));
check('a My Songbooks row and its Open button', /function openStandaloneSongbook\(sbId\) \{\n\s*if \(window\.sfSongbooksChosen\) window\.sfSongbooksChosen\(\);/.test(LF));
const play = (LF.match(/window\.playSongbookPlaylist = function[\s\S]*?\n  \};\n/) || [''])[0];
check('the playlist: the box goes before the player opens, on all three ways', (play.match(/if \(window\.sfSongbooksChosen\) window\.sfSongbooksChosen\(\); window\.openPlaylistPlayer\(items\);/g) || []).length, 3);
check('  and never when there is nothing to play', (play.match(/window\.openPlaylistPlayer\(items\)/g) || []).length, 3);
const songbookOpeners = ['openSongbook', '_openSongbookModal'].map(n => fn(n) || '');
check('the songbook itself closes the box, both ways it is shown', songbookOpeners.every(b => /if \(window\.sfSongbooksChosen\) window\.sfSongbooksChosen\(\); if \(window\.sfRecentBooksRedraw\) window\.sfRecentBooksRedraw\(\);/.test(b)));
check('  after the book is remembered, so it is among the lately opened', songbookOpeners.every(b => b.indexOf('_sbRememberOpened') < b.indexOf('sfSongbooksChosen')));
check('both are reachable from the songbook\'s script', /window\.sfSongbooksChosen = sfSongbooksChosen;\n\s*window\.sfRecentBooksRedraw = _sfRenderRecentBooks;/.test(LF));

console.log('\n4. What opens from the box shows above it');
const css = (LF.match(/body\.sf-sb-open #customPromptModal,\n\s*body\.sf-sb-open #customConfirmModal,\n\s*body\.sf-sb-open \.add-songs-modal-overlay \{ z-index: (\d+) !important; \}/) || [])[1];
const boxZ = +(LF.match(/<div id="sfSongbooksModal" class="modal-overlay" style="z-index:(\d+);"/) || [])[1];
check('New songbook, Rename, the delete confirm and Add Songs are lifted above the box', !!css && +css > boxZ);
check('  only while it is open (a body class), so nothing else changes', /if \(document\.body\) document\.body\.classList\.add\('sf-sb-open'\);/.test(fn('sfOpenSongbooks') || '') && /if \(document\.body\) document\.body\.classList\.remove\('sf-sb-open'\);/.test(fn('sfCloseSongbooks') || ''));
check('  and still under the app\'s delete question (10060)', +css < 10060);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
