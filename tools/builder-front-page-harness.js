'use strict';
// Harness for gotcha 178 (2026-12-16). From the operator, on the builder's
// front page with "Drag to reorder", "Add", "Double tap to open" and "Song
// editor" written over its overview:
//   1. "make all the spaces and fonts smaller by 3px so that more content
//      can be seen"
//   2. "Each section allows the user to drag and drop subsections"
//   3. "Allow to add more into the sections"
//   4. "Double tapping on any of the individual sections will open the
//      editor for that section ... in a more focused window ... save or
//      cancel"
//   5. "Do the same for songs as well, the user can copy and paste from
//      online the chords, lyrics or chords and lyrics. They can even edit
//      the arrangement from there"
//
//   1. The look: every font and space of the page 3px smaller.
//   2. The overview's rows: a part a line, its key, its grip, a + a row.
//   3. A part dragged in the overview: the drop is the page's own move.
//   4. A part tapped twice opens its window (the overview and the page).
//   5. A part's window: split, join, save, a reading's new reference.
//   6. A song's window: the paste, the key, the arrangement, the save.
//   7. Wired in.
//   8. A part's bin, in the overview and the Liturgy Book's contents (the
//      operator, 2026-12-16: "I want to be able to delete, reorder from
//      both inside the liturgy book and the builder").
//
// USAGE
//   node tools/builder-front-page-harness.js
//   node tools/builder-front-page-harness.js <file> --expect-broken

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
const fns = names => names.map(n => { const f = fn(n); if (!f) throw new Error('missing: ' + n); return f; }).join('\n');

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) {
  try { f(); } catch (e) { check(label, false, String(e && e.stack || e)); }
}
const ESC = "function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;'); }\n" + fn('_lbdEsc');
const block = (id) => (SRC.match(new RegExp('<style id="' + id + '">([\\s\\S]*?)</style>')) || [])[1] || '';

// ------------------------------------------------------------ 1. the look
console.log('\n1. The page: every font and space 3px smaller');
const look = block('lbw-doc-look-css');
const has = (re) => re.test(look);
check('the words 15px on a 22.3px lead (were 18px / 25.3px), the overview\'s rows too',
  has(/color: var\(--lbw-d-ink\); font: 15px\/22\.3px var\(--lbw-doc\); \}/) && has(/\.lbw \.lbw-ov-row \{[^}]*font: 15px\/22\.3px var\(--lbw-doc\)/) && !/18px\/25\.3px/.test(look));
check('...the title 31.7px, a section\'s heading 19.7px / 25px, the overview\'s heading too',
  has(/\.lbw-doc-title \{ margin: 9px 0 0; font: 700 31\.7px\/1\.19/) && has(/\.lbw-h-title \{[^}]*font: 700 19\.7px\/25px/) && has(/\.lbw-h-num \{[^}]*font: 700 19\.7px\/25px/) &&
  has(/text-align: left; font: 700 19\.7px\/25px var\(--lbw-doc\); color: var\(--lbw-d-green\)/) && !/22\.7px\/28px/.test(look));
check('...a part\'s name 16.3px, its kind 9.7px, its line 23.7px, notes 13.7px',
  has(/\.lbw-el-title \{ font: 700 16\.3px\/23\.7px/) && has(/font: 700 9\.7px\/23\.7px var\(--lbw-doc-ui\)/) && has(/min-height: 23\.7px; flex-wrap: wrap; font: 15px\/23\.7px/) &&
  has(/font: italic 13\.7px\/19\.7px var\(--lbw-doc\)/) && !/26\.7px/.test(look));
check('...the spaces: the page\'s margins, between sections, parts, overview rows and paragraphs',
  has(/\.lbw--xl \.lbw-page, \.lbw--lg \.lbw-page \{ padding: 61px 82px 53px; \}/) && has(/\.lbw-page \.lbw-sec \{ margin: 13px 0 5px;/) &&
  has(/\.lbw-page \.lbw-el \{ margin: 0 -10px 2px;/) && has(/\.lbw-ov-rows > li \+ li \{ margin-top: 1px; \}/) && has(/\.lbw-ln\.is-gap \{ line-height: 5px; \}/) &&
  has(/\.lbw-page \.lbw-sec-body \{ padding: 9px 0 0; \}/));
check('...on a phone too', has(/\.lbw--sm \.lbw-page \.lbw-text \{ font-size: 14\.5px; line-height: 21\.5px; \}/) && has(/\.lbw--sm \.lbw-page \.lbw-h-num, \.lbw--sm \.lbw-page \.lbw-h-title \{ font-size: 17px; line-height: 23px; \}/));
const ldSeg = (SRC.match(/\/\* The design's sizes on the builder's page[\s\S]*?\/\* The Design panel over the builder\. \*\//) || [''])[0];
check('a page with a design: each of the design\'s sizes 3px smaller there too',
  ['kicker', 'title', 'sub', 'head', 'part', 'meta', 'kind', 'words', 'label', 'note', 'ovh', 'ov'].every(k => ldSeg.indexOf('font-size: calc(var(--ld-' + k + '-s) - 3px)') >= 0) &&
  !/font-size: var\(--ld-[a-z]+-s\);/.test(ldSeg));
check('the outline beside the page: its rows 3px tighter',
  /min-height: 31px; padding: 2px 8px 2px 18px;\r?\n\s*border: 0; border-radius: 8px; background: none; color: #24322a; font-size: 12px;/.test(SRC));

// ------------------------------------------------------------ 2. the rows
console.log('\n2. The overview: a part a line, a grip, a + a row');
run('the rows', () => {
  const env = new Function(`
    var list = [{ id: 'sA', title: 'Gathering' }, { id: 'sB', title: 'Mother\\'s "Day"' }, { id: 'sC', title: 'Sending' }];
    function _woSectionList() { return list; }
    function _lbdExportModel() { return { sections: [
      { num: 1, title: 'Gathering', parts: [{ kind: 'Song', title: 'Joy to the World', id: 'e1', type: 'song' }, { kind: 'Prayer', title: 'Opening "Prayer"', id: 'i1', type: 'liturgy' }] },
      { num: 2, title: 'Mother\\'s "Day"', parts: [{ kind: 'Gospel', title: 'Luke 2:1-20', verses: true, id: 'r1', type: 'scripture', slot: true }, { kind: '', title: '', id: 'blank', type: 'content' }] },
      { num: 3, title: 'Sending', parts: [] }] }; }
    function _lbdOvLabel(p) { var t = String(p.title || '').trim(), k = String(p.kind || '').trim(); if (p.verses && t && k) return k + ': ' + t; return t || k; }
    ${ESC}
    ${fns(['_lbdOvPartHtml', '_lbdOvRowsHtml'])}
    return _lbdOvRowsHtml;`);
  const html = env()();
  const lis = html.split('</li>').filter(x => x.indexOf('<li') >= 0);
  check('a row a section, its number and name one button that goes there',
    lis.length === 3 && /<button type="button" class="lbw-ov-go" data-act="ov-go" data-ov-sec="sA" title="Go to Gathering"><span class="lbw-ov-n">1\.<\/span><span class="lbw-ov-name">Gathering<\/span><\/button>/.test(lis[0]), lis[0]);
  check('each part a line of its own, named by its key', /<span class="lbw-ovp lbw-ovp--song lbw-ovp--del" data-ov-part="song:e1" tabindex="0" role="button"/.test(lis[0]) && /data-ov-part="item:i1"/.test(lis[0]));
  check('...a song marked as one; a part\'s name escaped', /<i class="fa-solid fa-music lbw-ovp-i"/.test(lis[0]) && /<span class="lbw-ovp-t">Opening &quot;Prayer&quot;<\/span>/.test(lis[0]));
  check('...every part has a grip but a reading in its template slot', (lis[0].match(/data-grip="ovp"/g) || []).length === 2 && !/data-grip="ovp"/.test(lis[1]) && /data-ov-part="item:r1"/.test(lis[1]));
  check('...a part with nothing to name is not a line', !/item:blank/.test(lis[1]));
  check('a + on every row adds to that section', lis.every((l, i) => new RegExp('<button type="button" class="lbw-ov-add" data-act="ov-add" data-ov-sec="s' + 'ABC'[i] + '" aria-haspopup="menu"').test(l)));
  check('...inside the row\'s parts, which carry the section\'s id', /<span class="lbw-ov-parts" data-ov-parts="sC"><button type="button" class="lbw-ov-add"/.test(lis[2]));
  check('...a name with quotes stays in its attribute', /aria-label="Add to Mother&#39;s &quot;Day&quot;"/.test(lis[1]), lis[1].slice(0, 500));
});

// ------------------------------------------------------------ 3. the drag
console.log('\n3. A part dragged in the overview: the page\'s own moves');
run('merge', () => {
  const M = new Function(fn('_lbdOvpMerge') + '\nreturn _lbdOvpMerge;')();
  const j = a => a.join(' ');
  check('the parts shown take the order shown; one the overview left out keeps its place',
    j(M(['a', 'h', 'b', 'c'], ['c', 'a', 'b'])) === 'c h a b', j(M(['a', 'h', 'b', 'c'], ['c', 'a', 'b'])));
  check('...a part come from another section takes its place among them', j(M(['a', 'h', 'b'], ['a', 'X', 'b'])) === 'a h X b');
  check('...nothing changed, nothing moves', j(M(['a', 'h', 'b'], ['a', 'b'])) === 'a h b');
  check('...into an empty section', j(M([], ['X'])) === 'X');
});
run('drop', () => {
  const calls = [];
  const D = new Function('calls', `
    var seqs = { s1: ['song:e1', 'item:h', 'item:i1'], s2: ['item:i2'] };
    function _lbdSeqOf(id) { return (seqs[id] || []).map(function(k) { return { k: k }; }); }
    function _lbdRefKey(r) { return r.k; }
    function _lbdElMoveMixed(sec, a, b, key) { calls.push(['mix', sec, a.join(' '), b.join(' '), key]); return a.join() !== b.join(); }
    function _lbdElSongAcross(id, from, to, there) { calls.push(['song', id, from, to, there.join(' ')]); return { id: id }; }
    function _lbdElItemAcross(id, to, there) { calls.push(['item', id, to, there.join(' ')]); return null; }
    ${fns(['_lbdOvpMerge', '_lbdOvpRefs', '_lbdOvpDrop'])}
    return _lbdOvpDrop;`)(calls);
  let r = D('item:i1', 's1', 's1', ['song:e1', 'item:i1'], ['item:i1', 'song:e1']);
  check('within its section: its one order, the part let go named', r === true && calls[0][0] === 'mix' && calls[0][1] === 's1' &&
    calls[0][2] === 'song:e1 item:h item:i1' && calls[0][3] === 'item:i1 item:h song:e1' && calls[0][4] === 'item:i1', JSON.stringify(calls[0]));
  r = D('song:e1', 's1', 's2', ['song:e1', 'item:i1'], ['song:e1', 'item:i2']);
  check('a song into another section: the Songbook\'s move, where it was let go', r === true && calls[1][0] === 'song' && calls[1][1] === 'e1' && calls[1][2] === 's1' && calls[1][3] === 's2' && calls[1][4] === 'song:e1 item:i2', JSON.stringify(calls[1]));
  r = D('item:i1', 's1', 's2', ['song:e1', 'item:i1'], ['item:i2', 'item:i1']);
  check('...any other part: the builder\'s own rules, and a refusal moves nothing', r === false && calls[2][0] === 'item' && calls[2][1] === 'i1' && calls[2][3] === 'item:i2 item:i1', JSON.stringify(calls[2]));
  check('...nothing to go on, nothing done', D('', 's1', 's1', [], []) === false && D('item:x', 's1', '', [], []) === false && calls.length === 3);
});
const endFn = fn('_lbdOvpEnd');
check('the drop is let go of as a drag: its click swallowed, the overview drawn again when nothing moved',
  /_lbdSuppressClick = Date\.now\(\);/.test(endFn) && /var moved = drop \? _lbdOvpDrop\(d\.key, d\.from, d\.box\.getAttribute\('data-ov-parts'\), d\.refs0, _lbdOvpShown\(d\.box\)\) : false;/.test(endFn) &&
  /if \(!moved\) lbdRender\(\);/.test(endFn) && /if \(!d \|\| !d\.on\) return;/.test(endFn));
check('...it goes among the parts of the row under the pointer, before the first whose middle is below it',
  /var c = _lbdDropSlot\(others\.map\(function\(x\) \{ var b = x\.getBoundingClientRect\(\); return b\.top \+ b\.height \/ 2; \}\), d\.y\);/.test(fn('_lbdOvpPlace')) &&
  /var ref = others\[c\] \|\| box\.querySelector\('\.lbw-ov-add'\) \|\| null;/.test(fn('_lbdOvpPlace')));
check('...it moves only once the pointer has gone 6px', /if \(Math\.abs\(d\.y - d\.y0\) < 6 && Math\.abs\(d\.x - d\.x0\) < 6\) return;/.test(fn('_lbdOvpMove')));

// ------------------------------------------------------------ 4. tapped twice
console.log('\n4. A part tapped twice opens its window');
run('the overview\'s parts', () => {
  const ctx = { clock: 0, opened: [], timers: [], toasts: [] };
  const T = new Function('ctx', `
    var Date = { now: function() { return ctx.clock; } };
    function setTimeout(f) { ctx.timers.push(f); return 1; }
    var localStorage = { getItem: function() { return null; }, setItem: function() {} };
    function showToast(m) { ctx.toasts.push(m); }
    function lbdEditPart(k) { ctx.opened.push(k); }
    var _lbdOvTap = null;
    ${fn('_lbdOvPartTap')}
    return _lbdOvPartTap;`)(ctx);
  const part = (k) => { const cl = new Set(); return { getAttribute: () => k, closest: () => null, classList: { add: c => cl.add(c), remove: c => cl.delete(c), has: c => cl.has(c) } }; };
  const tap = (el, at, x) => { ctx.clock = at; return T({ clientX: x || 100, clientY: 40 }, el); };
  const a = part('item:i1'), b = part('song:e1');
  const r1 = tap(a, 1000), r2 = tap(a, 1300);
  check('twice within 400ms opens it, once only marks it', r1 === false && r2 === true && ctx.opened.join() === 'item:i1' && a.classList.has('is-picked'));
  tap(a, 5000); tap(a, 5500); tap(a, 8000); tap(b, 8100); tap(b, 9000); tap(b, 9100, 170);
  check('...not half a second apart, two parts, or 70px apart', ctx.opened.length === 1, JSON.stringify(ctx.opened));
  ctx.timers.forEach(f => f());
  check('...a part tapped only once, the first time on a device, says what it can do', ctx.toasts.length === 1 && /Double-tap a part to edit it/.test(ctx.toasts[0]));
});
run('the page\'s parts', () => {
  const opened = [];
  const D = new Function('opened', 'var Date = { now: function() { return opened.clock; } };' +
    'function lbdEditPart(k) { opened.push(k); }' +
    'var _lbdTap = null;\n' + fn('_lbdDoubleTap') + '\nreturn _lbdDoubleTap;')(opened);
  const el = (a) => ({ getAttribute: k => (k in a ? a[k] : null) });
  const t = (e) => ({ closest: s => (s === '.lbw-el' ? e : null) });
  const tap = (e, at) => { opened.clock = at; return D({ clientX: 10, clientY: 10 }, t(e)); };
  tap(el({ 'data-song': 's1' }), 100); tap(el({ 'data-song': 's1' }), 300);
  tap(el({ 'data-item': 'i7' }), 900); tap(el({ 'data-item': 'i7' }), 1100);
  check('a part double-tapped on the page opens the same window, a song\'s or a part\'s', opened.join() === 'song:s1,item:i7', JSON.stringify(opened));
});
run('which window', () => {
  const ctx = { log: [] };
  const E = new Function('ctx', `
    var currentOrderData = { id: 'o1' }, _lbf = null, _ldocFlSel = '';
    var items = { i1: { id: 'i1', itemType: 'liturgy' }, v1: { id: 'v1', itemType: 'video', title: 'Clip' } };
    function _lbdItem(id) { return items[id] || null; }
    function _lbdFlushTyping() {} function _lbdCloseMenu() {}
    function _lbfSongOpen(id) { ctx.log.push('song ' + id); return true; }
    function _lbfPartOpen(it) { ctx.log.push('part ' + it.id); return true; }
    function showToast(m) { ctx.log.push('toast ' + m); }
    ${fn('lbdEditPart')}
    return { go: lbdEditPart, busy: function() { _lbf = {}; } };`)(ctx);
  E.go('song:e1'); E.go('item:i1'); E.go('item:v1'); E.go('item:gone'); E.go('nonsense');
  check('a song its song window, a liturgy its part window, a video a word, nothing else',
    ctx.log.length === 3 && ctx.log[0] === 'song e1' && ctx.log[1] === 'part i1' && /^toast .*Clip.* LCD Projection/.test(ctx.log[2]), JSON.stringify(ctx.log));
  E.busy(); E.go('item:i1');
  check('...never a second window over the first', ctx.log.length === 3);
});

// ------------------------------------------------------------ 5. a part's window
console.log('\n5. A part\'s window');
run('split and join', () => {
  const S = new Function(fns(['_lbfSplitAt', '_lbfJoinAt']) + '\nreturn { split: _lbfSplitAt, join: _lbfJoinAt };')();
  let r = S.split(['L: The Lord be with you.\nC: And also with you.', 'Two'], 0, 24);
  check('Shift+Enter cuts the slide at the cursor, what is after a new slide straight after it',
    JSON.stringify(r.slides) === JSON.stringify(['L: The Lord be with you.', 'C: And also with you.', 'Two']) && r.focus === 1 && r.caret === 0, JSON.stringify(r));
  r = S.join(['One', 'Two', 'Three'], 1);
  check('Backspace at a slide\'s start joins it to the one before, the cursor where they meet',
    JSON.stringify(r.slides) === JSON.stringify(['One\nTwo', 'Three']) && r.focus === 0 && r.caret === 4, JSON.stringify(r));
  check('...the first slide has nothing to join', S.join(['One'], 0) === null);
  r = S.split(['abc'], 0, 3);
  check('...at the very end, an empty slide to type in', JSON.stringify(r.slides) === JSON.stringify(['abc', '']));
});
run('the save', () => {
  const mk = (it, st, v) => {
    const ctx = { log: [], changes: 0 };
    const P = new Function('ctx', 'it', 'st', 'v', `
      var currentOrderData = { id: 'o1', allItems: [it] }, _lbf = st;
      function _lbdItem(id) { return id === it.id ? it : null; }
      function _woLcdInPage() { return false; }
      function _lbfReadPart() { return v; }
      function _lbfClose(f) { ctx.log.push('close'); _lbf = null; }
      function showToast(m, k, o) { ctx.log.push('toast ' + m + (o && o.action ? ' [' + o.action + ']' : '')); }
      function lbdSetReading(id, ref) { ctx.log.push('reading ' + id + ' ' + ref); }
      function lbdUndo() {}
      function _lbdChange(f) { ctx.changes++; return f() !== false; }
      function _lbdPfx() { return 'o1__'; } function _lbdUid() { return 'u'; }
      ${fns(['_lbdAsNorm', '_lbdRenumber', '_lbdInsertItem', '_lbdAsPut', '_woRefTidy', '_woRefKey', '_woReadingRef', '_lbfPartSave'])}
      _lbfPartSave();`);
    P(ctx, it, st, v);
    return ctx;
  };
  const lit = () => ({ id: 'i1', itemType: 'liturgy', title: 'Opening Prayer', sectionId: 's1', slides: [{ index: 0, content: 'All: O God, make us glad.', richHtml: '<b>All:</b> O God, make us glad.', background: 'bg1' }] });
  let it = lit(), c = mk(it, { kind: 'part', id: 'i1', label: 'Prayer' }, { t: ' Opening Prayer (Christmas Eve) ', s: ['All: O God, make us glad.', '', 'Amen.'] });
  check('Save: the name and the slides onto the part, one Builder step, Undo on its toast',
    c.changes === 1 && it.title === 'Opening Prayer (Christmas Eve)' && it.slides.length === 2 && it.slides[1].content === 'Amen.' && c.log[0] === 'close' && /Saved .*\[Undo\]/.test(c.log[1]), JSON.stringify([it, c.log]));
  check('...a slide left as it was keeps its formatting and background; an empty slide between is dropped',
    it.slides[0].richHtml === '<b>All:</b> O God, make us glad.' && it.slides[0].background === 'bg1');
  it = lit(); c = mk(it, { kind: 'part', id: 'i1', label: 'Prayer' }, { t: 'Opening Prayer', s: ['All: O God, make us glad.  '] });
  check('...nothing changed: nothing recorded, and it says so', it.title === 'Opening Prayer' && it.slides[0].richHtml && /Nothing changed/.test(c.log.join()), JSON.stringify(c.log));
  const rd = () => ({ id: 'r1', itemType: 'scripture', title: 'John 1:1-5', content: { reference: 'John 1:1-5', subLabel: 'Gospel' }, sectionId: 's2', slides: [{ index: 0, content: '[1] In the beginning' }] });
  it = rd(); c = mk(it, { kind: 'part', id: 'r1', label: 'Gospel', reading: true }, { t: 'Luke 2:1-20', s: ['changed words'] });
  check('a reading given another reference is looked up (the Roster first), its words here not kept',
    c.changes === 0 && c.log.indexOf('reading r1 Luke 2:1-20') >= 0 && it.slides[0].content === '[1] In the beginning', JSON.stringify(c.log));
  it = rd(); c = mk(it, { kind: 'part', id: 'r1', label: 'Gospel', reading: true }, { t: 'John  1 : 1-5', s: ['[1] In the beginning was the Word'] });
  check('...the same passage written another way is no new reference: its words are put on it',
    c.changes === 1 && it.slides[0].content === '[1] In the beginning was the Word' && c.log.join().indexOf('reading') < 0, JSON.stringify(c.log));
  const tx = { id: 't1', itemType: 'content', content: { text: 'Welcome' }, sectionId: 's1', slides: [] };
  c = mk(tx, { kind: 'part', id: 't1', label: 'Text slide', text: true }, { t: '', s: ['Welcome to the service', 'Please stand'] });
  check('a text part: its words, and a second slide a text part of its own after it', c.changes === 1 && tx.content.text === 'Welcome to the service', JSON.stringify(tx));
});
const partOpen = fn('_lbfPartOpen');
check('the window opens on the part\'s own words, and on a touch screen waits for a tap (no keyboard over it)',
  /: \(Array\.isArray\(it\.slides\) && it\.slides\.length \? it\.slides : \[\{ content: '' \}\]\)\.map\(function\(x\) \{ return _lbdAsNorm\(x && x\.content\); \}\);/.test(partOpen) &&
  /if \(!_lbdTouchKeys\(\)\) setTimeout\(/.test(partOpen));
check('...Shift+Enter or Ctrl+Enter splits, Backspace at a slide\'s start joins',
  /if \(e\.key === 'Enter' && \(e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey\)\) \{/.test(fn('_lbfKey')) &&
  /if \(e\.key === 'Backspace' && i > 0 && t\.selectionStart === 0 && t\.selectionEnd === 0\) \{/.test(fn('_lbfKey')));
run('closing', () => {
  const ctx = { asked: 0, released: [], answer: false };
  const C = new Function('ctx', `
    var _lbf = null, document = { documentElement: { classList: { remove: function() {} } }, removeEventListener: function() {} };
    var el = { classList: { remove: function() {} }, innerHTML: 'x' };
    function $(id) { return el; }
    function clearTimeout() {}
    function _lbfDirty() { return ctx.dirty; }
    function _sbEditRelease(b) { ctx.released.push(b); }
    function _lbfDocKey() {}
    var window = { lhcAskToast: function(o) { ctx.asked++; ctx.title = o.title; return { then: function(f) { f(ctx.answer); } }; } };
    ${fns(['_lbfClose'])}
    return { close: _lbfClose, set: function(s) { _lbf = s; }, open: function() { return !!_lbf; } };`)(ctx);
  C.set({ kind: 'song', base: 'lib1' }); ctx.dirty = true; C.close(false);
  check('with changes not saved it asks first; Keep editing keeps the window', ctx.asked === 1 && C.open() && /Close without saving/.test(ctx.title));
  ctx.answer = true; C.close(false);
  check('...Discard closes it, and a song\'s hold is let go', !C.open() && ctx.released.join() === 'lib1');
  C.set({ kind: 'part' }); ctx.dirty = false; C.close(false);
  check('...nothing changed, it just closes', !C.open() && ctx.asked === 2);
});

// ------------------------------------------------------------ 6. a song's window
console.log('\n6. A song\'s window');
run('the paste', () => {
  const window = { lhcPasteSong: (raw, o) => ({ lyrics: '[Verse 1]\nG\nWords', key: 'G', sections: 1, chordLines: 1, dropped: { ui: 2, copyright: 1 }, title: o.title }) };
  const P = new Function('window', fn('_lbfPastePlan') + '\nreturn _lbfPastePlan;')(window);
  let p = P('old words', 0, 9, 'RAW', 'Angels');
  check('a paste over everything chosen takes the place of everything, tidied', p.all && p.text === '[Verse 1]\nG\nWords' && p.caret === 0);
  p = P('', 0, 0, 'RAW', 'Angels');
  check('...and so into an empty box', p.all && p.text === '[Verse 1]\nG\nWords');
  p = P('ab\ncd', 3, 3, 'RAW\r\n', 'Angels');
  check('...else at the cursor, the cursor after it, and what was there kept to put back', !p.all && p.text === 'ab\n[Verse 1]\nG\nWordscd' && p.caret === 20 && p.before === 'ab\ncd' && p.a === 3 && p.raw === 'RAW\n', JSON.stringify(p));
  const N = new Function(fns(['_lbfKeySteps', '_lbfPasteNoteText']) + '\nreturn _lbfPasteNoteText;')();
  const say = N({ sections: 3, chordLines: 12, dropped: { ui: 2, copyright: 1 }, key: 'G' }, 'A');
  check('it says what it tidied, and when the page\'s key is not the one sung',
    /3 sections, 12 lines of chords/.test(say) && /Left out 1 copyright line and 2 of the site/.test(say) && /The page says key G; this service sings it in A\./.test(say), say);
  check('...the same note however spelt is no other key', !/page says/.test(N({ key: 'A#', dropped: {} }, 'Bb')));
});
run('the key', () => {
  const K = new Function(fn('_lbfKeySteps') + '\nreturn _lbfKeySteps;')();
  check('the steps between two keys, the short way', K('G', 'A') === 2 && K('A', 'G') === -2 && K('C', 'F#') === 6 && K('Bb', 'A#') === 0 && K('Am', 'C') === 3 && K('E\u266d', 'D') === -1 && K('', 'A') === 0 && K('X', 'A') === 0,
    [K('G', 'A'), K('A', 'G'), K('C', 'F#'), K('Bb', 'A#'), K('Am', 'C'), K('E\u266d', 'D')].join());
});
check('Move the chords to the key sung: the pasted chord lines moved by those steps, as the Songbook shows a key',
  /moved = _sbLyrShown\(lines, steps\)\.join\('\\n'\);/.test(fn('_lbfPasteToKey')) && /steps = p \? _lbfKeySteps\(p\.info\.key, st\.w\.key\) : 0;/.test(fn('_lbfPasteToKey')));
check('a paste of more than a line is the window\'s own; a word or a line the browser\'s',
  /if \(raw\.replace\(\/\\r\/g, ''\)\.replace\(\/\\n\+\$\/, ''\)\.indexOf\('\\n'\) < 0\) return;/.test(fn('_lbfPaste')) && /e\.preventDefault\(\);[\s\S]{0,260}_lbfSongPaste\(_h \|\| raw, ta\.selectionStart, ta\.selectionEnd\);/.test(fn('_lbfPaste')));
run('the arrangement', () => {
  const A = new Function(`
    function isChordLineGlobal(l) { var t = String(l || '').trim().split(/\\s+/); return !!t[0] && t.every(function(x) { return /^[A-G][#b]?m?7?$/.test(x); }); }
    ${fns(['_lcdIsLyricMarker', '_lcdLyricBlocks', '_lcdBlocksText', '_lcdMoveBlock', '_lbfArrIdx', '_lbfArrMove', '_lbfArrRepeat', '_lbfArrDrop', '_lbfArrList'])}
    return { move: _lbfArrMove, rep: _lbfArrRepeat, drop: _lbfArrDrop, list: _lbfArrList };`)();
  const song = 'Intro words\n\n[Verse 1]\nG     D\nAngels we have heard on high\n\n[Chorus]\nEm   C\nGloria\n\n[Verse 2]\nC    G\nShepherds why';
  const labels = t => A.list(t).map(x => x.label).join(' > ');
  check('its sections in the order sung, each with its first line of words (not its chords)',
    labels(song) === 'Verse 1 > Chorus > Verse 2' && A.list(song)[0].first === 'Angels we have heard on high', JSON.stringify(A.list(song)));
  let t = A.move(song, 2, 1);
  check('a section moved takes its chords with it; what is before the first section stays first',
    labels(t) === 'Verse 1 > Verse 2 > Chorus' && /\[Verse 2\]\nC    G\nShepherds why/.test(t) && t.indexOf('Intro words') === 0, t);
  t = A.rep(song, 1);
  check('Repeat sings it again straight after, chords and all', labels(t) === 'Verse 1 > Chorus > Chorus > Verse 2' && (t.match(/Em   C\nGloria/g) || []).length === 2, t);
  t = A.drop(song, 0);
  check('the bin takes it out', labels(t) === 'Chorus > Verse 2' && t.indexOf('Angels') < 0);
  check('...nothing to move, nothing done', A.move(song, 0, 0) === null && A.rep(song, 9) === null && A.drop(song, 9) === null);
});
run('the save', () => {
  const mk = (o) => {
    const ctx = { log: [], written: [], changes: 0 };
    new Function('ctx', 'o', `
      var _lbf = { kind: 'song', id: 'e1', title: 'Angels', w: { stored: o.stored, shown: o.shown, steps: o.steps, key: 'A' } };
      var sg = { id: 'e1', title: 'Angels' };
      var window = { lhcNormaliseSectionTags: function(t) { return t.replace(/^Chorus:$/m, '[Chorus]'); } };
      function _lbdSong(id) { return id === 'e1' ? sg : null; }
      function _woLcdInPage() { return false; }
      function _lbfSongText() { return o.typed; }
      function _woLibSongWords() { return { stored: o.now == null ? o.stored : o.now }; }
      function _sbEditMayWrite() { ctx.log.push('may'); return !o.held; }
      function _sbNpMap(shown, stored, typed, steps) { ctx.log.push('map ' + steps); return typed.map(function(l) { return l === 'A' ? 'G' : l; }); }
      function _lbdChange(f) { ctx.changes++; ctx.inside = true; var r = f(); ctx.inside = false; return r !== false; }
      function _sbSetCopyWords(s, w) { ctx.written.push([s.id, w, !!ctx.inside]); }
      function _lbfClose() { ctx.log.push('close'); }
      function showToast(m, k, x) { ctx.log.push('toast ' + m + (x && x.action ? ' [' + x.action + ']' : '')); }
      function lbdUndo() {}
      ${fns(['_sbNormWords', '_woLibSongBack', '_lbfSongSave'])}
      _lbfSongSave();`)(ctx, o);
    return ctx;
  };
  let c = mk({ stored: '[Verse 1]\nG\nAngels', shown: '[Verse 1]\nG\nAngels', steps: 0, typed: '[Verse 1]\nG\nAngels we have heard\nChorus:\nGloria' });
  check('Save: this service\'s copy written once, inside one Builder step, section names made brackets, Undo on its toast',
    c.changes === 1 && c.written.length === 1 && c.written[0][0] === 'e1' && c.written[0][1] === '[Verse 1]\nG\nAngels we have heard\n[Chorus]\nGloria' && c.written[0][2] &&
    c.log.indexOf('close') >= 0 && /for this service \[Undo\]/.test(c.log.join()), JSON.stringify(c));
  c = mk({ stored: 'X', shown: 'X', steps: 0, typed: 'X  ' });
  check('...nothing changed: nothing written', c.changes === 0 && c.written.length === 0 && /Nothing changed/.test(c.log.join()));
  c = mk({ stored: 'X', shown: 'X', steps: 0, typed: 'Y', now: 'Z' });
  check('...the words changed somewhere else since it opened: refused, the window left open with its text',
    c.written.length === 0 && c.log.indexOf('close') < 0 && /changed somewhere else/.test(c.log.join()));
  c = mk({ stored: 'X', shown: 'X', steps: 0, typed: 'Y', held: true });
  check('...another device editing the song: refused (the Songbook editors\' own hold)', c.written.length === 0 && c.log.indexOf('may') >= 0 && c.log.indexOf('close') < 0);
  c = mk({ stored: 'G\nAngels', shown: 'A\nAngels', steps: 2, typed: 'A\nAngels!' });
  check('...shown in the key sung, put back into the copy\'s own key (the Songbook editor\'s rule)',
    c.log.indexOf('map 2') >= 0 && c.written[0] && c.written[0][1] === 'G\nAngels!', JSON.stringify(c));
});
const sOpen = fn('_lbfSongOpen');
check('the song\'s window: its words as shown in the key sung, held against other devices while it is open',
  /var w = _woLibSongWords\(s\);/.test(sOpen) && /if \(!_sbEditClaim\(s\)\) return false;/.test(sOpen) && /ta\.value = w\.shown;/.test(sOpen) &&
  /if \(st\.kind === 'song' && st\.base\) _sbEditRelease\(st\.base\);/.test(fn('_lbfClose')));
check('...Paste a song reads the clipboard where the browser allows, else chooses everything for Ctrl+V',
  /navigator\.clipboard\.readText\(\)\.then\(/.test(fn('_lbfPasteAll')) && /ta\.setSelectionRange\(0, ta\.value\.length\);/.test(fn('_lbfPasteAll')));
check('...the full Lyrics & Chords editor lent, its words handed back here', /window\.lhcLyricsLend\(\{ title: st\.title/.test(fn('_lbfFullEditor')) &&
  /save: function\(t\) \{ if \(_lbf === st\) _lbfSongSet\(/.test(fn('_lbfFullEditor')));
check('a tap outside closes it only when the press began outside: a drag selecting words that ends there does not',
  /_lbfBdDown = e\.target === e\.currentTarget;/.test(fn('_lbfDown')) && /if \(e\.target === el\) \{ if \(_lbfBdDown\) _lbfClose\(false\); _lbfBdDown = false; return; \}/.test(fn('_lbfClick')));
check('...Songbook closes the window (asking first) and opens the song there',
  /else if \(act === 'songbook'\) \{ var sid = _lbf\.id; _lbfClose\(false, function\(\) \{ soOpenInSongbook\(sid\); \}\); \}/.test(fn('_lbfClick')));

// ------------------------------------------------------------ 7. wired in
console.log('\n7. Wired in');
const click = fn('_lbdOnClick');
check('a click on a part in the overview is the tap, before the page\'s double-tap',
  /var ovp = t\.closest\('\.lbw-ov \[data-ov-part\]'\);\r?\n\s*if \(ovp && !t\.closest\('\[data-grip\]'\) && !t\.closest\('\[data-act\]'\)\) \{ _lbdOvPartTap\(e, ovp\); return; \}\r?\n\s*if \(_lbdDoubleTap\(e, t\) \|\| _lbdHeadDoubleTap\(e, t\)\) return;/.test(click));
check('...the click a drag in the overview ends in is not a click', /if \(Date\.now\(\) - _lbdSuppressClick < 450 && t\.closest\('\.lbw-ov'\)\) \{ e\.preventDefault\(\); return; \}/.test(click));
check('the + adds last in its section: the cursor let go, the Insert menu (a phone its sheet)',
  /case 'ov-add':\r?\n\s*var oas = btn\.getAttribute\('data-ov-sec'\);\r?\n\s*_lbdSetCur\(oas, ''\);/.test(click) &&
  /if \(_lbdPhone\(\)\) _lbdOpenInsertSheet\(oas\);\r?\n\s*else _lbdOpenMenu\(btn, 'Add to ' \+ _lbdSecTitle\(oas\), _lbdInsertItems\(oas\)\);/.test(click));
check('a part\'s grip in the overview picks it up, before anything else does',
  /if \(_lbdOvP\) return;\r?\n\s*var opg = t\.closest\('\.lbw-ov \[data-grip="ovp"\]'\);\r?\n\s*if \(opg\) \{ _lbdOvpDown\(e, opg\); return; \}/.test(fn('_lbdOnPointerDown')));
check('...nothing redraws under it; Escape lets it go; a part renamed waits',
  /\|\| \(_lbdOvP && _lbdOvP\.on\) \|\| _lbdOvD\) return;/.test(fn('lbdRender')) &&
  /if \(e\.key === 'Escape' && _lbdOvP && _lbdOvP\.on\) \{ e\.preventDefault\(\); _lbdOvpEnd\(false\); return; \}/.test(fn('_lbdOnDocKey')) &&
  /&& !_lbdOvP\) ol\.innerHTML = _lbdOvRowsHtml\(\);/.test(fn('_lbdOvSoon')));
check('the window counts as a dialog: the builder\'s Ctrl+Z and Escape leave it be', /\|\| _lbdSheetState \|\| _lbdMenu \|\| _lbf\);/.test(fn('_lbdModalOpen')) &&
  /!_lbdSheetState && !_lbf\) \{ _lbdCloseDrawer\(\); return; \}/.test(fn('_lbdOnDocKey')));
check('...Escape asks to close it, Ctrl+S saves; not under the lent editor or a question',
  /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); _lbfClose\(false\); return; \}/.test(fn('_lbfDocKey')) &&
  /\(e\.key === 's' \|\| e\.key === 'S'\)\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); _lbfSave\(\); \}/.test(fn('_lbfDocKey')) &&
  /if \(document\.getElementById\('lhcAskToast'\)\) return;/.test(fn('_lbfDocKey')) && /lend\.classList\.contains\('show'\)\) return;/.test(fn('_lbfDocKey')));
check('a part reached by Tab opens on Enter', /if \(ovk && el === ovk && \(e\.key === 'Enter' \|\| e\.key === ' '\)\) \{ e\.preventDefault\(\); lbdEditPart\(ovk\.getAttribute\('data-ov-part'\)\); return; \}/.test(fn('_lbdOnKeyDown')));
const front = block('lbw-front-css');
check('the look: a part\'s grip drags under a finger; the window in front of the builder, the lent editor over it',
  /\.lbw-ovp-grip \{[^}]*touch-action: none;/.test(front) && /\.lbf-backdrop \{[^}]*z-index: 3550;/.test(front) && /\.lbw-ovp\.is-lifted \{[^}]*pointer-events: none;/.test(front) &&
  SRC.indexOf('<style id="lbw-front-css">') > SRC.indexOf('<style id="lbw-doc-look-css">'));
check('...a hidden note is hidden, and the song\'s panes keep their [hidden]',
  /\.lbf-pnote\[hidden\], \.lbf-note\[hidden\] \{ display: none; \}/.test(front) && /\.lbf-pane\[hidden\] \{ display: none !important; \}/.test(front));
check('...a phone: the window the whole screen, its buttons on one line', /\.lbf, \.lbf--song \{ width: 100%; max-height: none; height: 100vh; height: 100dvh; border-radius: 0; \}/.test(front) &&
  /\.lbf-foot \{ flex-wrap: nowrap;/.test(front));

// ------------------------------------------------------------ 8. a part's bin
console.log('\n8. A part\'s bin, in the overview and the Liturgy Book');
run('the overview\'s bins', () => {
  const env = new Function(`
    var list = [{ id: 'sA', title: 'Gathering' }, { id: 'sB', title: 'Readings' }];
    function _woSectionList() { return list; }
    function _lbdExportModel() { return { sections: [
      { num: 1, title: 'Gathering', parts: [{ kind: 'Song', title: 'Joy to the World', id: 'e1', type: 'song' }, { kind: 'Prayer', title: 'Opening "Prayer"', id: 'i1', type: 'liturgy' }] },
      { num: 2, title: 'Readings', parts: [{ kind: 'Gospel', title: 'Luke 2:1-20', verses: true, id: 'r1', type: 'scripture', slot: true }] }] }; }
    function _lbdOvLabel(p) { var t = String(p.title || '').trim(), k = String(p.kind || '').trim(); if (p.verses && t && k) return k + ': ' + t; return t || k; }
    ${ESC}
    ${fns(['_lbdOvPartHtml', '_lbdOvRowsHtml'])}
    return { rows: _lbdOvRowsHtml, part: _lbdOvPartHtml };`);
  const E = env();
  const lis = E.rows().split('</li>').filter(x => x.indexOf('<li') >= 0);
  const bins = l => (l.match(/<button type="button" class="lbw-ovp-del" data-act="ovp-del" title="Remove from the order"/g) || []).length;
  check('every part in a section has a bin, a reading in its slot too', bins(lis[0]) === 2 && bins(lis[1]) === 1);
  check('...the bin inside its part, after its name', /<span class="lbw-ovp-t">Joy to the World<\/span><button type="button" class="lbw-ovp-del"[^>]*><i class="fa-regular fa-trash-can" aria-hidden="true"><\/i><\/button><\/span>/.test(lis[0]), lis[0]);
  check('...named for its part, quotes kept in the attribute', /aria-label="Remove Opening &quot;Prayer&quot;"/.test(lis[0]));
  check('...carrying no data-ov-part of its own: the drag lists a section\'s parts by it', (lis[0].match(/data-ov-part=/g) || []).length === 2 && (lis[1].match(/data-ov-part=/g) || []).length === 1);
  check('a part in no section has no bin', !/lbw-ovp-del/.test(E.part({ kind: 'Song', title: 'Waiting', id: 'w1', type: 'song' }, false)) &&
    /lbw-ovp-del/.test(E.part({ kind: 'Song', title: 'Placed', id: 'w2', type: 'song' }, true)));
});

run('a part\'s key, removed', () => {
  const env = new Function(`
    var calls = [];
    function _lbdSong(id) { return id === 'e1' || id === 'a:b' ? { id: id } : null; }
    function _lbdItem(id) { return id === 'i1' || id === 'x:y' ? { id: id } : null; }
    function lbdUnplaceSong(id, sec) { calls.push(['song', id, sec]); }
    function lbdRemoveItem(id) { calls.push(['item', id]); }
    ${fns(['_lbdRemovePartKey'])}
    return { go: _lbdRemovePartKey, calls: calls };`);
  const E = env();
  const r1 = E.go('song:e1', 'sA');
  check('a song goes as its menu\'s Remove takes it: from that section', r1 === true && JSON.stringify(E.calls[0]) === '["song","e1","sA"]', JSON.stringify(E.calls));
  const r2 = E.go('item:i1', 'sA');
  check('anything else as its Remove takes it', r2 === true && JSON.stringify(E.calls[1]) === '["item","i1"]');
  const r3 = E.go('item:x:y'), r4 = E.go('song:a:b');
  check('...an id with a colon in it is the whole id', r3 && r4 && E.calls[2][1] === 'x:y' && E.calls[3][1] === 'a:b' && E.calls[3][2] === '');
  const n = E.calls.length;
  const nos = [E.go('song:gone', 'sA'), E.go('item:gone'), E.go(''), E.go('item:'), E.go(':i1'), E.go('page:i1'), E.go(null)];
  check('a part not in the order, or no key, removes nothing', nos.every(x => x === false) && E.calls.length === n, JSON.stringify(E.calls.slice(n)));
});

// A stand-in element: closest() answers from a table of selectors.
function el(attrs, up) {
  return { getAttribute: k => (attrs && k in attrs ? attrs[k] : null), closest: sel => (up && up[sel]) || null, classList: { add() {}, remove() {}, contains() { return false; } } };
}
run('the overview\'s click: a bin removes its part, the part is still tapped', () => {
  const env = new Function(`
    var removed = [], tapped = [], _lbdSuppressClick = 0, _lbdTapY = 0;
    function _lbdCtx() { return {}; }
    function _lbdSetCur() {}
    function _lbdOvPartTap(e, p) { tapped.push(p); return false; }
    function _lbdDoubleTap() { return false; }
    function _lbdHeadDoubleTap() { return false; }
    function _lbdRemovePartKey(k, s) { removed.push([k, s]); return true; }
    ${fns(['_lbdOnClick'])}
    return { click: _lbdOnClick, removed: removed, tapped: tapped };`);
  const E = env();
  const parts = el({ 'data-ov-parts': 'sA' });
  const part = el({ 'data-ov-part': 'song:e1' }, { '[data-ov-parts]': parts });
  const bin = el({ 'data-act': 'ovp-del' }, { '[data-ov-part]': part, '[data-ov-parts]': parts });
  bin.closest = (sel) => ({ '.lbw-ov [data-ov-part]': part, '[data-act]': bin, '[data-ov-part]': part, '[data-ov-parts]': parts })[sel] || null;
  E.click({ target: bin, preventDefault() {} });
  check('a click on a part\'s bin removes that part, from its section', JSON.stringify(E.removed) === '[["song:e1","sA"]]', JSON.stringify(E.removed));
  check('...and is not a tap on the part', E.tapped.length === 0);
  const txt = el({}, { '.lbw-ov [data-ov-part]': part });
  E.click({ target: txt, preventDefault() {}, clientX: 1, clientY: 1 });
  check('a click on the part\'s name is still the tap', E.tapped.length === 1 && E.removed.length === 1);
});

run('the Liturgy Book\'s contents: a bin on each part', () => {
  const book = fn('renderLiturgyBookLive');
  check('every part\'s line in the contents carries a bin, named for it',
    /rightHtml \+= '<button type="button" class="lb2-idx-pdel" title="Remove from the order" aria-label="' \+ escapeHtml\('Remove ' \+ label\) \+ '"><i class="fa-regular fa-trash-can"><\/i><\/button>';\r?\n\s*rightHtml \+= '<\/div>';/.test(book));
  const env = new Function(`
    var removed = [], items = [], _lb2PSup = 0, _lb2Locked = false, _lb2Ed = null, _lb2SongTap = null;
    function _lbdRemovePartKey(k, s) { removed.push([k, s]); return true; }
    function _lb2ItemClick(r) { items.push(r); }
    function _lb2StartItemRename() { items.push('rename'); }
    ${fns(['_lb2OnClick'])}
    return { click: _lb2OnClick, removed: removed, items: items, lock: function(v) { _lb2Locked = v; } };`);
  const E = env();
  const row = el({ 'data-part': 'item:i1', 'data-item': 'i1' });
  const tr = el({ 'data-sec': 'sB' });
  const bin = el({}, { '.lb2-idx-item[data-part]': row, 'tr[data-sec]': tr });
  const t = el({}, { '.lb2-idx-pdel': bin, '.lb2-idx-item': row, '.lb2-idx-iren': null });
  E.click({ target: t, clientX: 0, clientY: 0 });
  check('a click on a part\'s bin removes that part, from its section', JSON.stringify(E.removed) === '[["item:i1","sB"]]', JSON.stringify(E.removed));
  check('...and does not go to its page', E.items.length === 0);
  E.lock(true);
  E.click({ target: t, clientX: 0, clientY: 0 });
  check('...not while the book is read only (full screen, before a hold)', E.removed.length === 1 && E.items.length === 0);
  E.lock(false);
  const t2 = el({}, { '.lb2-idx-item': row });
  E.click({ target: t2, clientX: 0, clientY: 0 });
  check('a click elsewhere on the line still goes to its page', E.items.length === 1 && E.removed.length === 1);
});

const front2 = block('lbw-front-css');
check('the look: a part\'s bin at its right end, faint at rest, hidden while a part or section moves',
  /\.lbw-ov-parts > \.lbw-ovp--del \{ padding-right: 26px; \}/.test(front2) && /\.lbw \.lbw-ovp-del \{[^}]*position: absolute; right: 0;[^}]*opacity: \.55;/.test(front2) &&
  /\.lbw-ov-rows\.is-psorting \.lbw-ovp-del, \.lbw-ov-rows\.is-sorting \.lbw-ovp-del \{ visibility: hidden; \}/.test(front2));
check('...a part\'s grip seen at rest, so a desk can tell it moves (after the rule that hides it, before a touch screen\'s)',
  front2.search(/\.lbw-ovp-grip \{ opacity: \.45; \}/) > front2.search(/\.lbw-ovp-grip \{\r?\n/) && front2.search(/\.lbw-ovp-grip \{\r?\n/) > 0 &&
  front2.search(/\.lbw-ovp-grip \{ opacity: \.45; \}/) < front2.search(/\.lbw-ovp-grip \{ opacity: \.8; \}/));
check('the book: its bins and grips seen at rest, gone while it is read only',
  /\.lb2-locked \.lb2-idx-pdel \{ display: none; \}/.test(SRC) && /@media \(hover: hover\) \{ \.lb2-idx-pgrip \{ opacity: \.45; \} \}/.test(SRC) &&
  SRC.search(/@media \(hover: hover\) \{ \.lb2-idx-pgrip \{ opacity: \.45; \} \}/) > SRC.search(/@media \(hover: none\) \{ \.lb2-idx-pgrip \{ opacity: 0\.8; \} \}/));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  console.log(fail > 0 ? 'Expected-broken run: failures found, as they should be.' : 'Expected-broken run found nothing wrong.');
  process.exit(fail > 0 ? 0 : 1);
}
process.exit(fail > 0 ? 1 : 0);
