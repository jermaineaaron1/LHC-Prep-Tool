'use strict';
// Harness for gotcha 149 (2026-12-11). From the operator, on the builder's
// overview: "O Come Al Ye Faithfu" still read so after its spelling was put
// right in the song library -- "Ensure all content receives the updates.
// Chords, lyrics, titles, descriptions" -- with the overview's rows marked
// "Drag drop reorder", "Delete" and "Add section", and "Add a big double
// borderline after overview ... to the Liturgy book and the PDF and Word".
//
//   1. What a copy takes from its library song (pure).
//   2. The sync: titles always, words only for a service to come or a
//      songbook, kept with the order, the LCD told.
//   3. The builder's overview: grip, bin, a + between the rows.
//   4. Its rows dragged: the drop is the section's own move.
//   5. The double rule: the builder, the book, its pages, Word, the plain PDF.
//
// USAGE
//   node tools/library-follow-harness.js
//   node tools/library-follow-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

function extractFn(name) {
  const startIdx = lines.findIndex(l => new RegExp('^  function ' + name + '\\s*\\(').test(l));
  if (startIdx < 0) throw new Error('function not found: ' + name);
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
const fn = n => { try { return extractFn(n); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) {
  try { f(); } catch (e) { check(label, false, String(e && e.stack || e)); }
}

// ------------------------------------------------------------ 1. what a copy takes
console.log('\n1. What a copy takes from its library song');
run('the rule', () => {
  const F = new Function(fn('_svlOwnWords') + '\n' + fn('_woLibFollow') + '\nreturn _woLibFollow;')();
  const lib = { id: 's1', title: 'O Come All Ye Faithful', artist: 'Wade', lyrics: '[Verse 1]\n  G     D\nO come all ye faithful\n' };
  const old = '[Verse 1]\n  G     D\nO come al ye faithfu\n';
  const copy = (o) => Object.assign({ id: 'c1', songId: 's1', title: 'O Come Al Ye Faithfu', artist: 'Wade', masterLyrics: old, lyrics: old, customLyrics: '' }, o || {});
  let p = F(copy(), lib, true);
  check('a copy with no words of its own takes the title, and the words and chords',
    !!p && p.title === 'O Come All Ye Faithful' && p.words === lib.lyrics && p.artist === undefined, JSON.stringify(p));
  p = F(copy(), lib, false);
  check('...in a past service only the title: what was sung there stays as it was', !!p && p.title && p.words === undefined, JSON.stringify(p));
  p = F(copy({ customLyrics: 'Our own words\n' }), lib, true);
  check('...words of its own are kept, the title is not', !!p && p.title && p.words === undefined, JSON.stringify(p));
  p = F(copy({ versionId: 'v1' }), lib, true);
  check('...a copy on a version sings that version', !!p && p.words === undefined);
  p = F(copy({ customLyrics: old }), lib, true);
  check('...words that are only its master (a transposed copy keeps them so) are not its own', !!p && p.words === lib.lyrics);
  p = F(copy({ title: lib.title, masterLyrics: lib.lyrics + '   \n', lyrics: lib.lyrics }), lib, true);
  check('...nothing to take when the title and words are the library\'s (spaces at a line\'s end aside)', p === null, JSON.stringify(p));
  p = F(copy({ title: lib.title }), Object.assign({}, lib, { lyrics: '' }), true);
  check('...a library song with no words empties no copy', p === null, JSON.stringify(p));
  p = F(copy({ title: lib.title, artist: '' }), lib, true);
  check('...the artist follows as the title does', !!p && p.artist === 'Wade');
  check('...a notes page and a copy of no library song are left alone',
    F({ itemType: 'blank', title: 'x' }, lib, true) === null && F(copy(), null, true) === null);
  p = F(copy({ title: 'Kept' }), Object.assign({}, lib, { title: '   ' }), true);
  check('...a library song with no title leaves the copy\'s', !!p && p.title === undefined);
});

// ------------------------------------------------------------ 2. the sync
console.log('\n2. The sync, as an order opens and the library reloads');
run('the sync', () => {
  const names = ['_woLinkList', '_woSyncLibLinks', '_woLibFollowsWords', '_woLibFollow', '_woLibTake', '_svlOwnWords', '_woLibAsk', '_woAskHash'];
  const missing = names.filter(n => !fn(n));
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const env = new Function('ctx', `
    var window = ctx.window, songOrderSections = ctx.songs, currentOrderData = ctx.order, _sbStandaloneId = ctx.standalone || null, _woLibFollowed = 0;
    function _woOrderIsUpcoming(o) { return !!(o && o.upcoming); }
    function autoSaveOrder() { ctx.saves++; }
    function _woWordsFollow(s, before) { ctx.follow.push([s.id, before, s.lyrics]); }
    function $(id) { return id === 'lcdCompactRail' && ctx.lcd ? {} : null; }
    function _lcdRecordSongbookEdit(id, a, b) { ctx.lcdLog.push([id, a, b]); }
    // The words wait as an ask since 2026-12-22 (gotcha 204).
    function _woAskSet(o, kind, list) { ctx.asks = list.map(function(a) { a.kind = kind; return a; }); }
    function _lbdIsActive() { return false; } function _sbmBookOpen() { return false; } function showToast() {}
    ${names.map(fn).join('\n')}
    return { sync: _woSyncLibLinks, followed: function() { return _woLibFollowed; } };`);
  const lib = [{ id: 's1', title: 'O Come All Ye Faithful', lyrics: 'NEW words\n', youtube: [], attachments: [] }];
  const mkCopy = () => ({ id: 'c1', songId: 's1', title: 'O Come Al Ye Faithfu', masterLyrics: 'OLD words\n', lyrics: 'OLD words\n', customLyrics: '',
    hasCustomLyrics: false, richLyrics: '<b>OLD</b>', customRichLyrics: '<b>OLD</b>', youtube: [], attachments: [] });
  const mk = (o) => Object.assign({ window: { LHC_STATE: { songs: lib } }, saves: 0, follow: [], lcdLog: [] }, o);

  let c = mkCopy(), ctx = mk({ songs: [c], order: { id: 'o1', upcoming: true }, lcd: true }), E = env(ctx);
  let n = E.sync();
  check('a service to come: the title is put right at once; the words are only ASKED about (gotcha 204)',
    n === 1 && c.title === 'O Come All Ye Faithful' && c.lyrics === 'OLD words\n' && c.richLyrics === '<b>OLD</b>' && !ctx.follow.length &&
    (ctx.asks || []).length === 1 && ctx.asks[0].kind === 'song' && /^song\|c1\|/.test(ctx.asks[0].key) && /O Come All Ye Faithful/.test(ctx.asks[0].title) && ctx.saves === 1, JSON.stringify([c, ctx.asks]));
  ctx.asks[0].run();
  check('...and its Update takes the words, their old formatting let go',
    n === 1 && c.title === 'O Come All Ye Faithful' && c.masterLyrics === 'NEW words\n' && c.lyrics === 'NEW words\n' && c.customLyrics === '' &&
    c.hasCustomLyrics === false && c.richLyrics === null && c.customRichLyrics === '', JSON.stringify(c));
  check('...its slides follow the words, and LCD Projection marks what changed',
    JSON.stringify(ctx.follow) === JSON.stringify([['c1', 'OLD words\n', 'NEW words\n']]) &&
    JSON.stringify(ctx.lcdLog) === JSON.stringify([['c1', 'OLD words\n', 'NEW words\n']]), JSON.stringify([ctx.follow, ctx.lcdLog]));
  check('...kept with the order (the title saved, then the words), and the builder and the book are told', ctx.saves === 2 && E.followed() === 2, ctx.saves + ' / ' + E.followed());
  n = E.sync();
  check('...run again it changes nothing, saves nothing and asks nothing', n === 0 && ctx.saves === 2 && !ctx.asks.length);

  c = mkCopy(); ctx = mk({ songs: [c], order: { id: 'o2', upcoming: false } }); E = env(ctx);
  E.sync();
  check('a past service: the title put right on the screen, its words as they were sung, nothing saved',
    c.title === 'O Come All Ye Faithful' && c.lyrics === 'OLD words\n' && ctx.follow.length === 0 && ctx.saves === 0 && E.followed() === 1);

  c = mkCopy(); ctx = mk({ songs: [c], order: { id: 'standalone_sb1', upcoming: false }, standalone: 'sb1' }); E = env(ctx);
  E.sync();
  check('a songbook is asked too, and Update takes the words', c.lyrics === 'OLD words\n' && ctx.asks.length === 1 && (ctx.asks[0].run(), c.lyrics === 'NEW words\n') && ctx.saves === 2);

  c = mkCopy(); ctx = mk({ songs: [], order: { id: 'o3', upcoming: true } }); E = env(ctx);
  E.sync([c]);
  check('a list handed in is changed but not saved as the open order', c.title === 'O Come All Ye Faithful' && ctx.saves === 0 && E.followed() === 0);

  c = mkCopy(); ctx = mk({ songs: [c], order: { id: 'o4', upcoming: true } }); ctx.window.LHC_STATE.songs = []; E = env(ctx);
  check('with the library not loaded it waits', E.sync() === 0 && c.title === 'O Come Al Ye Faithfu');
});
const refresh = (SRC.match(/lcdRefreshLibrary: function\(\) \{[\s\S]*?_lcdResetLyricStatusCache\(\);/) || [''])[0];
check('the library reloaded with the builder or the book open: they are drawn again',
  /if \(_woLibFollowed\) \{\r?\n\s*_woLibFollowed = 0;\r?\n\s*if \(_lbdIsActive\(\)\) lbdRender\(\);\r?\n\s*_lb2Rerender\(false\);/.test(refresh));
check('it runs as an order opens', /\/\/ \(gotcha 149\)\.\r?\n\s*_woSyncLibLinks\(\);\r?\n\s*serviceSectionSongs = order\.serviceSectionSongs/.test(SRC));

// ------------------------------------------------------------ 3. the overview's rows
console.log('\n3. The builder\'s overview: a grip, a bin, a + between the rows');
run('the rows', () => {
  const env = new Function(`
    var list = [{ id: 'sA', title: 'Gathering' }, { id: 'sB', title: 'Mother\\'s "Day"' }, { id: 'sC', title: 'Sending' }];
    function _woSectionList() { return list; }
    function _lbdExportModel() { return { sections: list.map(function(s, i) { return { num: i + 1, title: s.title, parts: [{ t: 'Part ' + i }] }; }) }; }
    function _lbdOvLabel(p) { return p.t; }
    function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
    ${fn('_lbdEsc')}
    ${fn('_lbdOvPartHtml')}
    ${fn('_lbdOvRowsHtml')}
    return _lbdOvRowsHtml;`);
  const html = env()();
  const lis = html.split('</li>').filter(x => x.indexOf('<li') >= 0);
  check('a row each, named by its section', lis.length === 3 && /data-ov-li="sA"/.test(lis[0]) && /data-ov-li="sC"/.test(lis[2]), html.slice(0, 300));
  check('...its grip drags it', lis.every(l => /<span class="lbw-ov-grip" data-grip="ov" title="Drag to move this section"/.test(l)));
  check('...its bin removes it', lis.every((l, i) => new RegExp('<button type="button" class="lbw-ov-del" data-act="ov-del" data-ov-sec="s' + 'ABC'[i] + '"').test(l)));
  const at = lis.map(l => (l.match(/data-act="sec-ins-at" data-at="(\d+)"/g) || []).map(x => +/\d+/.exec(x)[0]).join(','));
  check('...a + adds a section after it, and one over the first adds before it', at.join(' ') === '0,1 2 3', at.join(' '));
  check('...a name with quotes stays in its attribute', /aria-label="Remove Mother&#39;s &quot;Day&quot;"/.test(lis[1]), lis[1].slice(0, 400));
});
check('the bin removes the section as its own Remove does (asked first when it holds anything, one Undo)',
  /case 'ov-del': lbdRemoveSection\(btn\.getAttribute\('data-ov-sec'\)\); break;/.test(fn('_lbdOnClick')));
check('the overview\'s grip is taken before a section\'s or a part\'s',
  /var og = t\.closest\('\.lbw-ov \[data-grip="ov"\]'\);\r?\n\s*if \(og\) \{ _lbdOvDown\(e, og\); return; \}[\s\S]{0,700}?var eg = /.test(fn('_lbdOnPointerDown')) &&
  /if \(_lbdPD \|\| _lbdED \|\| _lbdOvD \|\| _lbdSD\) return;/.test(fn('_lbdOnPointerDown')));
check('...and the page is not drawn again under it', /\|\| _lbdOvD \|\| \(_lbdSD && _lbdSD\.on\)\) return;/.test(fn('lbdRender')));
check('the overview ends in the double rule', /'<div class="lbw-ov-end" aria-hidden="true"><\/div>' \+\r?\n\s*'<\/nav>'/.test(fn('_lbdOverviewHtml')));

// ------------------------------------------------------------ 4. dragging a row
console.log('\n4. A row dragged: the drop is the section\'s own move');
run('the drag', () => {
  const names = ['_lbdOvLis', '_lbdOvDown', '_lbdOvMove', '_lbdOvEdge', '_lbdOvUp', '_lbdOvCancel', '_lbdOvEnd'];
  const missing = names.filter(n => !fn(n));
  if (missing.length) throw new Error('missing: ' + missing.join(', '));
  const mkList = (ids) => {
    const ol = { children: [], classList: cls() };
    function cls() { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), has: c => s.has(c) }; }
    ids.forEach(id => {
      const num = { textContent: '' };
      const li = { id, parentNode: ol, classList: cls(), getAttribute: k => (k === 'data-ov-li' ? id : null),
        querySelector: q => (q === '.lbw-ov-n' ? num : null), num,
        closest: q => (q === 'li[data-ov-li]' ? li : null) };
      Object.defineProperty(li, 'nextSibling', { get: () => ol.children[ol.children.indexOf(li) + 1] || null });
      ol.children.push(li);
    });
    ol.insertBefore = (el, ref) => {
      ol.children.splice(ol.children.indexOf(el), 1);
      const i = ref ? ol.children.indexOf(ref) : ol.children.length;
      ol.children.splice(i < 0 ? ol.children.length : i, 0, el);
    };
    ol.order = () => ol.children.map(x => x.id).join('');
    ol.nums = () => ol.children.map(x => x.num.textContent).join(' ');
    return ol;
  };
  const env = new Function('ctx', `
    var _lbdOvD = null, document = ctx.document, window = ctx.window;
    function setInterval() { return 7; } function clearInterval() {}
    function _lbdMoveSectionTo(a, b, after) { ctx.moves.push([a, b, after]); return true; }
    function _lbdSecMoved(id) { ctx.banners.push(id); }
    function _ovFocus(list, on) { ctx.focus = (ctx.focus || []).concat([on]); }
    function lbdRender() { ctx.renders++; }
    ${names.map(fn).join('\n')}
    return { down: _lbdOvDown, move: _lbdOvMove, end: _lbdOvEnd, up: _lbdOvUp, cancel: _lbdOvCancel, held: function() { return _lbdOvD; } };`);
  const mk = (ids) => {
    const ol = mkList(ids);
    const ctx = { moves: [], banners: [], renders: 0, listeners: [], under: null,
      document: { addEventListener: (t) => ctx.listeners.push('+' + t), removeEventListener: (t) => ctx.listeners.push('-' + t), elementFromPoint: () => ctx.under },
      window: { innerHeight: 800, scrollBy: () => {} } };
    return { ol, ctx, E: env(ctx) };
  };
  const ev = (y) => ({ clientX: 10, clientY: y, preventDefault() {} });
  const grip = li => ({ closest: () => li });

  let t = mk(['A', 'B', 'C', 'D']);
  t.E.down(ev(100), grip(t.ol.children[0]));
  check('picked up by its grip: lifted, the others make room, the pointer followed', !!t.E.held() && t.ol.children[0].classList.has('is-lifted') &&
    t.ol.classList.has('is-sorting') && t.ctx.listeners.join() === '+pointermove,+pointerup,+pointercancel');
  t.ctx.under = t.ol.children[2];
  t.E.move(ev(300));
  check('...past a row it goes after it, every row numbered as it now stands', t.ol.order() === 'BCAD' && t.ol.nums() === '1. 2. 3. 4.', t.ol.order() + ' ' + t.ol.nums());
  t.E.up();
  check('...let go, the banner asks whether to put it back (2026-12-16)', JSON.stringify(t.ctx.banners) === '["A"]', JSON.stringify(t.ctx.banners));
  check('...let go: one move, before the row now after it', JSON.stringify(t.ctx.moves) === '[["A","D",false]]' && t.ctx.renders === 0 &&
    !t.ol.classList.has('is-sorting') && t.E.held() === null, JSON.stringify(t.ctx.moves));

  t = mk(['A', 'B', 'C']);
  t.E.down(ev(100), grip(t.ol.children[0]));
  t.ctx.under = t.ol.children[2];
  t.E.move(ev(300));
  t.E.end(true);
  check('...dropped last: after the row before it', JSON.stringify(t.ctx.moves) === '[["A","C",true]]', JSON.stringify(t.ctx.moves));

  t = mk(['A', 'B', 'C']);
  t.E.down(ev(100), grip(t.ol.children[2]));
  t.ctx.under = t.ol.children[0];
  t.E.move(ev(10));
  t.E.end(true);
  check('...dragged up to the top: before the first', JSON.stringify(t.ctx.moves) === '[["C","A",false]]', JSON.stringify(t.ctx.moves));

  t = mk(['A', 'B', 'C']);
  t.E.down(ev(100), grip(t.ol.children[1]));
  t.E.end(true);
  check('a row let go where it was moves nothing, and the overview is drawn as it was', t.ctx.moves.length === 0 && t.ctx.renders === 1 && t.ctx.banners.length === 0);

  t = mk(['A', 'B', 'C']);
  t.E.down(ev(100), grip(t.ol.children[0]));
  t.ctx.under = t.ol.children[2];
  t.E.move(ev(300));
  t.E.cancel();
  check('a drag cancelled moves nothing', t.ctx.moves.length === 0 && t.ctx.renders === 1 && t.ctx.listeners.slice(-3).join() === '-pointermove,-pointerup,-pointercancel');
});

// ------------------------------------------------------------ 5. the double rule
console.log('\n5. A big double rule after the overview, everywhere');
run('the book\'s pages', () => {
  const F = new Function(fn('_ldocEsc').replace('_lbdEsc', 'esc') + '\nfunction esc(s) { return String(s); }\nfunction _ldocOvLabel(p) { return p.t; }\n' + fn('_ldocOvHtml') + '\nreturn _ldocOvHtml;')();
  const h = F({ sections: [{ num: 1, title: 'A', parts: [] }, { num: 2, title: 'B', parts: [] }] });
  check('the printed pages: the rule closes the overview, its last row kept with it over a page\'s end',
    /<\/tbody><\/table><div class="ldoc-ov-end ldoc-b" aria-hidden="true"><\/div><\/div>$/.test(h) &&
    (h.match(/ldoc-ov-row ldoc-b ldoc-keep/g) || []).length === 1 && h.indexOf('ldoc-ov-row ldoc-b ldoc-keep') > h.lastIndexOf('ldoc-ov-row ldoc-b"'), h);
});
check('the book on the screen', /<\/tbody><\/table><div class="ldoc-ov-end" aria-hidden="true"><\/div><\/div>';/.test(fn('renderLiturgyBookLive')));
check('Word: a double border in the design\'s gold, before the page break',
  /'<w:p><w:pPr><w:pBdr><w:top w:val="double" w:sz="24" w:space="1" w:color="' \+ \(\(X && X\.gold\) \|\| 'B88E2F'\) \+ '"\/><\/w:pBdr><w:spacing w:before="200" w:after="0"\/><\/w:pPr><\/w:p>' \+\r?\n\s*'<w:p><w:r><w:br w:type="page"\/><\/w:r><\/w:p>';/.test(fn('_lbdDocxOv')) &&
  /function _lbdDocxOv\(m, X\)/.test(SRC) && /_lbdDocxOv\(m, X\) : '';/.test(fn('_lbdDocxXml')));
check('the plain PDF (when the designed one cannot be made): two gold lines before the page turns',
  /doc\.line\(L, y, R, y\); doc\.line\(L, y \+ 5, R, y \+ 5\);\r?\n\s*doc\.addPage\(\); y = TOP;/.test(SRC));
check('the look: nine pixels of double rule in the design\'s gold, on the screen and the page',
  /\.lbw \.lbw-ov-end \{ height: 0; margin: 13px 0 0; border-top: 9px double var\(--ld-gold, var\(--lbw-d-gold\)\); \}/.test(SRC) &&
  /\.ldoc \.ldoc-ov-end \{ height: 0; margin: 14px 0 0; border-top: 9px double var\(--ld-gold, #b88e2f\); \}/.test(SRC));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  console.log(fail > 0 ? 'Expected-broken run: failures found, as they should be.' : 'Expected-broken run found nothing wrong.');
  process.exit(fail > 0 ? 0 : 1);
}
process.exit(fail ? 1 : 0);
