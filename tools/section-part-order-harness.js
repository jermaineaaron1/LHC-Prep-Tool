'use strict';
// Harness for a section's parts in ONE order (2026-12-13, CLAUDE.md gotcha
// 154). From the operator, on the 25 Dec liturgy: "I added a song within one
// of the liturgy parts ... I intended the later added song to be in the
// bottom of the section but it sits now at the top. What supposed to happen
// is that the Liturgy should sit up first and then the song follows. I want
// to be able to drag and drop to reorder the subsections (whether it's a
// song or liturgy or anything) ... Also, I want to be able to add
// subsections within a section easily".
//
// Songs and the other parts are two lists (songOrderSections, allItems) and
// every view drew a section's songs first. Now:
//   1. A section put in another order keeps it on its layout entry
//      (`parts`, tokens), read by _woMixOrder -- robust to ids a save from
//      LCD Projection renumbers, to parts added or taken out, and to a list
//      reordered by code that knows nothing of it.
//   2. The Builder draws, drags, steps and adds in that order; + Add sits at
//      every section's foot.
//   3. The Liturgy Book's contents drag a part by its grip and add with + Add.
//   4. The export, the share, the Library's PDF and outline, and LCD
//      Projection's schedule follow it; another device's order reaches a
//      projecting screen.
//
// USAGE
//   node tools/section-part-order-harness.js
//   node tools/section-part-order-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const files = args.filter(a => !a.startsWith('--'));
const INDEX = files[0] || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');

function extractFrom(text, startRe) {
  const ls = text.split('\n');
  const startIdx = ls.findIndex(l => startRe.test(l));
  if (startIdx < 0) throw new Error('not found: ' + startRe);
  let depth = 0, started = false;
  const out = [];
  for (let i = startIdx; i < ls.length; i++) {
    out.push(ls[i]);
    for (const ch of ls[i]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('unbalanced braces: ' + startRe);
}
const fn = n => { try { return extractFrom(SRC, new RegExp('^  function ' + n + '\\s*\\(')); } catch (e) { return ''; } };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + String(detail).slice(0, 500) : '')); }
}
function run(label, f) { try { f(); } catch (e) { check(label, false, e && e.stack || e); } }

if (!fn('_woMixOrder')) {
  if (EXPECT_BROKEN) { console.log('--expect-broken: no section order in this source, as expected.'); process.exit(0); }
  console.log('FAIL _woMixOrder is not in ' + path.basename(INDEX)); process.exit(1);
}

const PURE = ['_woPartTok', '_woMixOrder', '_woMixRuns', '_woMixPlain', '_woMixStep'].map(fn).join('\n');
const P = new Function(PURE + '\nreturn { tok: _woPartTok, order: _woMixOrder, runs: _woMixRuns, plain: _woMixPlain, step: _woMixStep };')();

const S = id => ({ song: { id } });
const L = (src, id) => ({ it: { id: id || ('o__liturgy_' + src + '_sec'), itemType: 'liturgy', sourceId: src } });
const T = id => ({ it: { id, itemType: 'content' } });
const names = seq => seq.map(r => r.song ? r.song.id : (r.it.sourceId || r.it.id)).join(',');

// ------------------------------------------------------------------ 1. pure
console.log('\n1. One order from two lists');
run('pure', () => {
  const s1 = S('s1'), s2 = S('s2'), a = L('A'), b = L('B'), t = T('t1');
  check('a token says what a part is: a song by its entry, a liturgy by its source, anything else by its id',
    P.tok(s1) === 's:s1' && P.tok(a) === 'l:A' && P.tok(t) === 'i:t1' && P.tok(null) === '');
  check('with no order kept, the songs first, as always', names(P.order([s1], [a, b], null)) === 's1,A,B' && names(P.order([s1], [a], [])) === 's1,A');
  check('the 25 Dec section: the liturgy first, then the song', names(P.order([s1], [a], ['l:A', 's:s1'])) === 'A,s1');
  check('a song between two parts', names(P.order([s1], [a, b], ['l:A', 's:s1', 'l:B'])) === 'A,s1,B');
  // A save from LCD Projection numbers a text's id again: its token names
  // nothing, and the text takes that place.
  const t2 = T('o__content_sec_9');
  check('a part whose id a save numbered again takes the place its old token held',
    names(P.order([s1], [a, t2], ['l:A', 'i:o__content_sec_3', 's:s1'])) === 'A,o__content_sec_9,s1');
  check('a part taken out: its place goes, the others keep theirs',
    names(P.order([s1], [b], ['l:A', 's:s1', 'l:B'])) === 's1,B');
  check('a song added after another song stands after it, not at the top',
    names(P.order([s1, s2], [a], ['l:A', 's:s1'])) === 'A,s1,s2');
  check('...and the first of its kind takes that place too, not the place before the next of its kind',
    names(P.order([s1], [t2, a], ['i:o__content_sec_3', 's:s1', 'l:A'])) === 'o__content_sec_9,s1,A');
  check('a part added with nothing of its kind before it goes before the next one of its kind',
    names(P.order([s1], [t, a], ['l:A', 's:s1'])) === 't1,A,s1');
  check('a list put in another order by something that knows nothing of the order is followed',
    names(P.order([s1], [b, a], ['l:A', 's:s1', 'l:B'])) === 'B,s1,A');
  check('a token twice counts once', names(P.order([s1], [a], ['l:A', 'l:A', 's:s1'])) === 'A,s1');
  const m1 = S('m1'), m2 = S('m2');
  const md = [{ id: 'md', songs: ['m1', 'm2'] }];
  check('a medley stands together whatever came between',
    names(P.runs([m1, a, m2, b], md)) === 'm1,m2,A,B' && names(P.runs([a, m1, m2], md)) === 'A,m1,m2');
  check('songs first is the plain order; anything else is not',
    P.plain([s1, s2, a, b]) && P.plain([a, b]) && P.plain([s1]) && P.plain([]) && !P.plain([a, s1]) && !P.plain([s1, a, s2]));
  const seq = [s1, a, m1, m2, b];
  check('one place up past a part of another kind', names(P.step(seq, 1, -1, md)) === 'A,s1,m1,m2,B');
  check('a song in a medley changes places within it', names(P.step(seq, 2, 1, md)) === 's1,A,m2,m1,B');
  check('...and at its medley\'s end the medley moves as one past anything else',
    names(P.step(seq, 3, 1, md)) === 's1,A,B,m1,m2' && names(P.step([s1, m1, m2, b], 1, -1, md)) === 'm1,m2,s1,B' &&
    names(P.step([s1, b, m1, m2], 2, -1, md)) === 's1,m1,m2,B');
  check('nowhere to go: none', P.step(seq, 0, -1, md) === null && P.step(seq, 4, 1, md) === null);
});

// ------------------------------------------------------------- 2. the model
console.log('\n2. Kept on the section, written as the Builder changes it');
function kit(opts) {
  const ctx = {
    order: { id: 'o1', sectionLayout: opts.layout, allItems: opts.items, template: {} },
    songs: opts.songs, medleys: opts.medleys || [], cur: opts.cur || { sec: '', el: '' }, mixEnd: false
  };
  const body = `
    var currentOrderData = ctx.order, songOrderSections = ctx.songs;
    var _lbdCurSec = ctx.cur.sec, _lbdCurEl = ctx.cur.el, _lbdMixEnd = false;
    function _woSectionList() { return currentOrderData.sectionLayout.map(function(l) { return { id: l.id, title: l.title, serviceSectionId: '' }; }); }
    function _woEnsureLayout() { return currentOrderData.sectionLayout; }
    function _woSongSectionIds(s) { return s.sec ? [s.sec] : []; }
    function _woSectionItems(sec) { return currentOrderData.allItems.filter(function(x) { return x.sectionId === sec && x.itemType !== 'song'; }); }
    function _woMedleys() { return ctx.medleys; }
    function _woMedleyOf(id, md) { var all = md || ctx.medleys; for (var i = 0; i < all.length; i++) { var at = all[i].songs.indexOf(id); if (at !== -1) return { medley: all[i], at: at, n: all[i].songs.length }; } return null; }
    function _lbdSlotLabels() { return []; }
    function _roleForSlotLabel() { return ''; }
    ${['_woRunWithMedleys', '_woWriteSeq', '_woPartTok', '_woMixOrder', '_woMixRuns', '_woMixPlain', '_woSecMix', '_woSecKeep', '_woSecPut',
       '_lbdSecOrder', '_lbdSeqOf', '_lbdRefKey', '_lbdMixAdd', '_lbdSecApplyRefs', '_woMixStep', '_lbdStepOf'].map(fn).join('\n')}
    return {
      seq: function(sec) { return _lbdSeqOf(sec); },
      apply: _lbdSecApplyRefs, add: function(sec, ref, end) { _lbdMixEnd = !!end; try { return _lbdMixAdd(sec, ref); } finally { _lbdMixEnd = false; } },
      step: _lbdStepOf, put: _woSecPut, keep: _woSecKeep
    };`;
  return new Function('ctx', body)(ctx);
}
const mkSong = (id, sec) => ({ id, sec, title: id });
const mkLit = (src, sec) => ({ id: 'o1__liturgy_' + src + '_' + sec, itemType: 'liturgy', sourceId: src, sectionId: sec, title: src, sortOrder: 0 });
const mkText = (id, sec) => ({ id, itemType: 'content', sectionId: sec, content: { text: id }, sortOrder: 0 });

run('the 25 Dec section', () => {
  const layout = [{ id: 'S1', title: 'Gathering' }, { id: 'S2', title: 'Lighting of the Advent Wreath' }];
  const songs = [mkSong('hymn', 'S1'), mkSong('thou', 'S2')];
  const items = [mkLit('wreath', 'S2'), mkLit('inv', 'S1')];
  const K = kit({ layout, songs, items });
  check('before: the song first, as every view drew it', names(K.seq('S2')) === 'thou,wreath');
  const ok = K.apply('S2', ['item:o1__liturgy_wreath_S2', 'song:thou'], 'song:thou');
  check('dragged below the liturgy, the section keeps that order', ok === true && names(K.seq('S2')) === 'wreath,thou' &&
    JSON.stringify(layout[1].parts) === JSON.stringify(['l:wreath', 's:thou']), JSON.stringify(layout[1]));
  check('...and the other section keeps no order of its own', !('parts' in layout[0]) && names(K.seq('S1')) === 'hymn,inv');
  K.apply('S2', ['song:thou', 'item:o1__liturgy_wreath_S2'], 'song:thou');
  check('dragged back to songs first, the kept order goes', !('parts' in layout[1]) && names(K.seq('S2')) === 'thou,wreath');
});

run('adding where Insert was asked for', () => {
  const layout = [{ id: 'S', title: 'Gathering' }];
  const songs = [mkSong('a', 'S')];
  const items = [mkLit('inv', 'S'), mkLit('conf', 'S')];
  const K = kit({ layout, songs, items, cur: { sec: 'S', el: 'item:o1__liturgy_inv_S' } });
  songs.push(mkSong('new', 'S'));
  K.add('S', { song: songs[1] });
  check('a song added with the cursor on a liturgy part goes after that part', names(K.seq('S')) === 'a,inv,new,conf', names(K.seq('S')));
  const K2 = kit({ layout: [{ id: 'S', title: 'x' }], songs: [mkSong('a', 'S'), mkSong('b', 'S')], items: [mkLit('inv', 'S')] });
  K2.add('S', { song: { id: 'b' } });
  check('a song added with the cursor nowhere goes last -- below the liturgy', names(K2.seq('S')) === 'a,inv,b', names(K2.seq('S')));
  const lay3 = [{ id: 'S', title: 'x' }], it3 = [mkLit('inv', 'S')];
  const K3 = kit({ layout: lay3, songs: [mkSong('a', 'S'), mkSong('b', 'S')], items: it3, cur: { sec: 'S', el: 'song:a' } });
  K3.add('S', { song: { id: 'b' } }, true);
  check('from the Songbook it goes last whatever the cursor says', names(K3.seq('S')) === 'a,inv,b');
  const lay4 = [{ id: 'S', title: 'x' }], it4 = [mkLit('inv', 'S'), mkText('t1', 'S')];
  const K4 = kit({ layout: lay4, songs: [mkSong('a', 'S'), mkSong('c', 'S')], items: it4, cur: { sec: 'S', el: 'song:a' } });
  K4.add('S', { it: it4[1] });
  check('a text added with the cursor on a song goes after that song', names(K4.seq('S')) === 'a,t1,c,inv', names(K4.seq('S')));
  const lay5 = [{ id: 'S', title: 'x' }];
  const K5 = kit({ layout: lay5, songs: [mkSong('a', 'S'), mkSong('b', 'S')], items: [mkLit('inv', 'S')], cur: { sec: 'S', el: 'song:a' } });
  K5.add('S', { song: { id: 'b' } });
  check('a section that stays songs first keeps no order of its own', names(K5.seq('S')) === 'a,b,inv' && !('parts' in lay5[0]));
  const lay6 = [{ id: 'S', title: 'x' }];
  const K6 = kit({ layout: lay6, songs: [mkSong('m1', 'S'), mkSong('m2', 'S'), mkSong('n', 'S')], items: [mkLit('inv', 'S')],
    medleys: [{ id: 'md', songs: ['m1', 'm2'] }], cur: { sec: 'S', el: 'song:m1' } });
  K6.add('S', { song: { id: 'n' } });
  check('after a song in a medley it goes after the whole medley', names(K6.seq('S')) === 'm1,m2,n,inv');
});

run('a medley made after a section was put in order', () => {
  const layout = [{ id: 'S', title: 'x', parts: ['s:m1', 'l:inv', 's:m2'] }];
  const K = kit({ layout, songs: [mkSong('m1', 'S'), mkSong('m2', 'S')], items: [mkLit('inv', 'S')], medleys: [{ id: 'md', songs: ['m1', 'm2'] }] });
  check('its songs stand together where its first song stands', names(K.seq('S')) === 'm1,m2,inv', names(K.seq('S')));
});

run('dragging with a medley', () => {
  const layout = [{ id: 'S', title: 'x' }];
  const songs = [mkSong('m1', 'S'), mkSong('m2', 'S'), mkSong('x', 'S')];
  const items = [mkLit('inv', 'S')];
  const K = kit({ layout, songs, items, medleys: [{ id: 'md', songs: ['m1', 'm2'] }] });
  K.apply('S', ['song:m2', 'song:x', 'item:o1__liturgy_inv_S', 'song:m1'], 'song:m1');
  check('a song of a medley let go elsewhere takes its medley with it', names(K.seq('S')) === 'x,inv,m1,m2', names(K.seq('S')));
  const lay2 = [{ id: 'S', title: 'x' }];
  const songs2 = [mkSong('m1', 'S'), mkSong('m2', 'S')];
  const K2 = kit({ layout: lay2, songs: songs2, items: [mkLit('inv', 'S')], medleys: [{ id: 'md', songs: ['m1', 'm2'] }] });
  K2.apply('S', ['song:m2', 'song:m1', 'item:o1__liturgy_inv_S'], 'song:m2');
  check('...let go among its own medley, it orders the medley', songs2.map(s => s.id).join() === 'm2,m1' && !('parts' in lay2[0]));
});

run('the part a section did not show, and the songs of other sections', () => {
  const layout = [{ id: 'A', title: 'a' }, { id: 'B', title: 'b' }];
  const songs = [mkSong('a1', 'A'), mkSong('b1', 'B'), mkSong('a2', 'A')];
  const items = [mkLit('x', 'A'), mkLit('y', 'B')];
  const K = kit({ layout, songs, items });
  K.apply('A', ['item:o1__liturgy_x_A', 'song:a2', 'song:a1'], 'song:a2');
  check('a section put in order moves only its own songs, in the places they held', songs.map(s => s.id).join() === 'a2,b1,a1' && names(K.seq('A')) === 'x,a2,a1');
  check('the step a menu takes is refused for a reading in its slot, and offered for the rest',
    K.step('A', 'song:a1', 1) === null && names(K.step('A', 'song:a1', -1)) === 'x,a1,a2');
});

run('the other parts keep the places they held', () => {
  const layout = [{ id: 'A', title: 'a' }];
  const items = [Object.assign(mkLit('p', 'A'), { sortOrder: 2 }), Object.assign(mkLit('q', 'A'), { sortOrder: 5 })];
  const K = kit({ layout, songs: [mkSong('s', 'A')], items });
  K.apply('A', ['item:o1__liturgy_q_A', 'song:s', 'item:o1__liturgy_p_A'], 'item:o1__liturgy_q_A');
  check('two liturgy parts put the other way round: each place keeps its sortOrder, so the order saves as it shows',
    names(K.seq('A')) === 'q,s,p' && items[0].sourceId === 'q' && items[0].sortOrder === 2 && items[1].sortOrder === 5, JSON.stringify(items));
});

// ------------------------------------------------------------- 3. LCD DOM
console.log('\n3. LCD Projection lays its schedule out by it');
function el(cls, attrs, kids) {
  const e = { classList: { _s: new Set(cls.split(' ')), contains(c) { return this._s.has(c); } }, attrs: attrs || {}, kids: kids || [], parentNode: null,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    querySelector(sel) { const want = sel.replace(/^\./, ''); return this.kids.find(k => k.classList.contains(want)) || null; } };
  return e;
}
function box(children) {
  const c = { children: [] };
  c.insertBefore = function(n, ref) {
    const i = this.children.indexOf(n); if (i >= 0) this.children.splice(i, 1);
    const at = ref ? this.children.indexOf(ref) : -1;
    if (at < 0) this.children.push(n); else this.children.splice(at, 0, n);
    n.parentNode = this;
  };
  children.forEach(n => { c.children.push(n); n.parentNode = c; });
  Object.defineProperty(c, 'kids', { get() { return this.children; } });
  children.forEach(n => {
    Object.defineProperty(n, 'nextSibling', { configurable: true, get() { const p = this.parentNode.children; return p[p.indexOf(this) + 1] || null; } });
  });
  return c;
}
run('LCD', () => {
  const sb = el('wo-song-banner', { 'data-song-id': 'thou' }), s1 = el('wo-content-box wo-slide-box'), s2 = el('wo-content-box wo-slide-box'), sa = el('wo-add-slide-row');
  const lb = el('wo-liturgy-banner-bar', { 'data-liturgy-id': 'wreath' }), l1 = el('wo-content-box wo-slide-box'), la = el('wo-add-slide-row');
  const c = box([sb, s1, s2, sa, lb, l1, la]);
  const layout = [{ id: 'S2', title: 'Wreath', parts: ['l:wreath', 's:thou'] }];
  const ctx = { order: { sectionLayout: layout, allItems: [mkLit('wreath', 'S2')] }, songs: [mkSong('thou', 'S2')], doc: { 'S2-boxes': c } };
  const L = new Function('ctx', `
    var currentOrderData = ctx.order, songOrderSections = ctx.songs, _lbdCurSec = '', _lbdCurEl = '';
    var document = { getElementById: function(id) { return ctx.doc[id] || null; } };
    function _woSectionList() { return currentOrderData.sectionLayout.map(function(l) { return { id: l.id, title: l.title }; }); }
    function _woEnsureLayout() { return currentOrderData.sectionLayout; }
    function _woSongSectionIds(s) { return [s.sec]; }
    function _woSectionItems(sec) { return currentOrderData.allItems.filter(function(x) { return x.sectionId === sec; }); }
    function _woMedleys() { return []; }
    function _lbdSlotLabels() { return []; }
    function _roleForSlotLabel() { return ''; }
    ${['_woRunWithMedleys', '_woWriteSeq', '_woPartTok', '_woMixOrder', '_woMixRuns', '_woMixPlain', '_woSecMix', '_woSecKeep',
       '_lbdSecOrder', '_lbdSeqOf', '_lcdPartHead', '_lcdPartGroups', '_lcdGroupTok', '_lcdApplyMixDom', '_lcdKeepMixFromDom'].map(fn).join('\n')}
    return { apply: _lcdApplyMixDom, keep: _lcdKeepMixFromDom, groups: _lcdPartGroups };`)(ctx);
  check('the schedule is cut into its parts: a banner, its slides and its Add Slide row', L.groups(c).map(g => g.c + g.nodes.length).join() === 's4,i3');
  check('a section kept in an order of its own is laid out by it, each part whole',
    L.apply('S2') === true && c.children.map(n => n === lb ? 'L' : n === sb ? 'S' : '.').join('') === 'L..S...');
  check('...and laying it out again changes nothing', L.apply('S2') === false);
  c.insertBefore(sb, lb); c.insertBefore(s1, lb); c.insertBefore(s2, lb); c.insertBefore(sa, lb);
  check('a move on the rail is kept as the section\'s order -- here back to songs first, so nothing is kept',
    L.keep('S2') === true && !('parts' in layout[0]));
  layout[0].parts = ['l:wreath', 's:thou'];
  const ph = el('wo-content-box', {}, [el('wo-content-placeholder')]);
  const c2 = box([sb, s1, ph, lb, l1]);
  ctx.doc['S2-boxes'] = c2;
  check('an empty slot or a placeholder among the parts leaves the section as it was drawn', L.apply('S2') === false && c2.children[0] === sb);
  const c3 = box([sb, s1]);
  ctx.doc['S2-boxes'] = c3;
  check('a schedule that does not hold every part is left alone', L.apply('S2') === false);
  // A text whose words were typed on the LCD and that carries no id: the
  // schedule cannot name it, and it takes the next of its kind not placed.
  delete layout[0].parts;
  ctx.order.allItems = [{ id: 'o__content_S2_3', itemType: 'content', sectionId: 'S2', content: { text: 'Welcome' } }];
  const tb = el('wo-content-box', {}, [Object.assign(el('wo-content-text'), { textContent: 'Welcome, everyone' })]);
  const c4 = box([tb, sb, s1]);
  ctx.doc['S2-boxes'] = c4;
  check('a text the schedule cannot name keeps its place: before the song, as it stands',
    L.keep('S2') === true && JSON.stringify(layout[0].parts) === '["i:o__content_S2_3","s:thou"]', JSON.stringify(layout[0]));
});

// --------------------------------------------------------------- 4. sync
console.log('\n4. Another device\'s order reaches a projecting screen');
run('sync', () => {
  const mk = (local, base) => {
    const ctx = { order: { sectionLayout: local }, SBQ: { _tplBase: { o1: { sectionLayout: base } } } };
    return { ctx, A: new Function('ctx', 'var currentOrderData = ctx.order, SBQ = ctx.SBQ;\n' + fn('_orderSyncAdoptParts') + '\nreturn _orderSyncAdoptParts;')(ctx) };
  };
  let k = mk([{ id: 'S', title: 'x' }], [{ id: 'S', title: 'x' }]);
  check('an order another device kept is taken here', k.A('o1', { sectionLayout: [{ id: 'S', parts: ['l:a', 's:b'] }] }) === true &&
    JSON.stringify(k.ctx.order.sectionLayout[0].parts) === '["l:a","s:b"]' && JSON.stringify(k.ctx.SBQ._tplBase.o1.sectionLayout[0].parts) === '["l:a","s:b"]');
  k = mk([{ id: 'S', parts: ['l:a', 's:b'] }], [{ id: 'S', parts: ['l:a', 's:b'] }]);
  check('...and one it let go of goes here too', k.A('o1', { sectionLayout: [{ id: 'S' }] }) === true && !('parts' in k.ctx.order.sectionLayout[0]));
  k = mk([{ id: 'S', parts: ['s:b', 'l:a', 's:c'] }], [{ id: 'S' }]);
  check('a section put in order here and not saved yet is left as it is', k.A('o1', { sectionLayout: [{ id: 'S', parts: ['l:a', 's:b'] }] }) === false &&
    JSON.stringify(k.ctx.order.sectionLayout[0].parts) === '["s:b","l:a","s:c"]');
  check('the same order is no change', mk([{ id: 'S', parts: ['l:a'] }], [{ id: 'S', parts: ['l:a'] }]).A('o1', { sectionLayout: [{ id: 'S', parts: ['l:a'] }] }) === false);
});

// ------------------------------------------------------------- 5. wiring
console.log('\n5. Every view reads the one order');
const has = (name, re, label) => check(label || (name + ' ' + re), re.test(fn(name)), fn(name).slice(0, 300));
has('_lbdSecOrder', /return \{ songs: songs, ordered: ordered, seq: _woMixRuns\(_woMixOrder\(sRefs, ordered, _woSecMix\(sec\.id\)\), md\) \};/, 'a section\'s order is read in one place, _lbdSecOrder\'s seq');
has('_lbdSectionHtml', /seq\.forEach\(function\(r, k\) \{\s*if \(k === at\) body \+= openRow;\s*body \+= r\.song \? _lbdSongHtml\(r\.song, sec\) : _lbdItemHtml\(r\.it, sec, r\.label \|\| ''\);/, 'the Builder draws a section in its order, the empty reading slots after the readings that fill slots');
has('_lbdSectionHtml', /class="lbw-sec-add" data-act="sec-add-end"/, '+ Add at every section\'s foot');
check('...which adds last there: the cursor is let go of, then the Insert menu (a phone, its sheet)',
  /case 'sec-add-end':\s*_lbdSetCur\(c\.sec, ''\);\s*if \(_lbdPhone\(\)\) _lbdOpenInsertSheet\(c\.sec\);\s*else _lbdOpenMenu\(btn, 'Add to ' \+ _lbdSecTitle\(c\.sec\), _lbdInsertItems\(c\.sec\)\);/.test(SRC));
check('every Insert places what it added', /placed = existing;\s*_lbdMixAdd\(secId, \{ song: existing \}\);/.test(fn('_lbdAddSong')) &&
  /placed = entry;\s*_lbdMixAdd\(secId, \{ song: entry \}\);/.test(fn('_lbdAddSong')) &&
  /_lbdMixAdd\(secId, \{ it: item \}\);/.test(fn('_lbdAddLiturgy')) && /_lbdMixAdd\(secId, \{ it: item \}\);/.test(fn('lbdNewLiturgy')) &&
  /_lbdMixAdd\(secId, \{ it: item \}\);/.test(fn('_lbdAddReading')) && /_lbdMixAdd\(secId, \{ it: item \}\);/.test(fn('lbdAddText')));
// The LCD's half is recorded whatever order the section was in: guarded by
// _woSecMix it was recorded only for a section that already had one, so a
// song added from LCD Projection sat last on the schedule and FIRST in the
// Builder and the Songbook, which draw songs first by default (gotcha 255).
check('a song added from the Songbook goes last', /_lbdMixEnd = true;\s*try \{ return _lbdAddSong\(secId, libSong, null\) \|\| null; \} finally \{ _lbdMixEnd = false; \}/.test(fn('_woAddSongToSection')) &&
  /\n    _woSecPut\(secId, _lbdSeqOf\(secId\)\.filter/.test(fn('_woAddSongToSection')));
check('a part is dragged among every part of its section', /querySelectorAll\('\.lbw-el\[data-drag\]'\)/.test(fn('_lbdElGroup')) &&
  /moved = _lbdElMoveMixed\(d\.sec, d\.refs0, order, d\.key\);/.test(fn('_lbdElEnd')) &&
  /var res = d\.kind === 'song' \? _lbdElSongAcross\(d\.id, d\.sec, toSec, there\) : _lbdElItemAcross\(d\.id, toSec, there\);/.test(fn('_lbdElEnd')));
check('...into another section, where it was let go there', /_lbdSecApplyRefs\(toSec, there, 'song:' \+ id\);/.test(fn('_lbdElSongAcross')) &&
  /_lbdSecApplyRefs\(toSec, there, oldKey, remap\);/.test(fn('_lbdElItemAcross')));
check('Move up / Move down pass any part of the section', /run: function\(\) \{ lbdStepPart\(c\.sec, sk, -1\); \}/.test(SRC) && /run: function\(\) \{ lbdStepPart\(it\.sectionId, ik, 1\); \}/.test(SRC));
check('Move to section puts a part last there', /_lbdSecApplyRefs\(toSec, null, 'song:' \+ s\.id\);/.test(fn('lbdMoveSongToSection')) &&
  /_lbdSecApplyRefs\(toSec, null, 'item:' \+ it\.id\);/.test(fn('lbdMoveItemToSection')));
check('the export (the Liturgy Book, its PDF and Word) walks the order', /_lbdFirstRunOnly\(so\.seq\)\.forEach\(function\(x\) \{/.test(fn('_lbdExportModel')) &&
  /slot: !!x\.label/.test(fn('_lbdExportModel')));
check('the WhatsApp liturgy walks it, songs that stand together on one line each', /_lbdFirstRunOnly\(so\.seq\)\.forEach\(function\(o\) \{\s*if \(o\.song\) \{ run\.push\(o\.song\); return; \}\s*flush\(\);/.test(fn('_lbdShareSections')));
check('the Library\'s PDF from the stored rows follows the stored order', /parts = _woMixOrder\(sP, iP, sec\.parts\)\.map\(function\(r\) \{ return r\.p; \}\);/.test(fn('_woLibExportModel')) &&
  /parts: Array\.isArray\(sec\.parts\) && sec\.parts\.length \? sec\.parts\.slice\(\) : null/.test(fn('_woSectionsOf')));
check('...and so does its outline', /x\.parts = mixOrder\(sP, iP, mixOf\[x\.id\]\)\.map/.test(fn('_spOutline')) && /\n    mixOrder: _woMixOrder,\r?\n/.test(SRC) &&
  /parts: _woSecMix\(x\.id\)/.test(fn('_woLibOutlineOf')));
check('LCD Projection lays a section out by it when the schedule is drawn, and again when the Liturgy module catches up',
  /\/\/ Each section kept in an order of its own, laid out by it \(gotcha 154\)\.\r?\n\s*_lcdApplyMixAll\(\);\r?\n\r?\n\s*\/\/ Auto-expand sections/.test(SRC) &&
  /_gapFillLiturgy\(\);\r?\n\s*_lcdApplyMixAll\(\);/.test(SRC));
check('...after another device\'s rows are put in place, and when a merged save brings a layout',
  /_orderSyncReorderSection\(sec, wantOrder\[sec\]\);\r?\n\s*\}\);\r?\n\s*_lcdApplyMixAll\(\);/.test(fn('_orderSyncApplyDelta')) &&
  /if \(_woLcdInPage\(\)\) _lcdApplyMixAll\(\);/.test(fn('_woTplAdopt')));
// This check used to pin `_orderSyncAdoptParts(oid, res.template)` -- and
// SBQ.loadOrder answers { order, items, ... }, so res.template is ALWAYS
// undefined and the adoption had never once run. The check was holding the
// dead code dead. It now pins the call AND where the template comes from.
check('...and when only the order changed on another device (no row does)',
  /if \(!_orderSyncScreenBusy\(\) && _orderSyncAdoptParts\(oid, tpl\) && _woLcdInPage\(\)\) _lcdApplyMixAll\(\);/.test(SRC) &&
  /var tpl = \(res\.order && res\.order\.template\) \|\| null;/.test(SRC));
check('the rail moves a song and a liturgy part among each other, and keeps that order',
  !/return from\.kind === to\.kind;/.test(fn('_lcdItemDropOk')) && /_lcdKeepMixFromDom\(from\.sec\);/.test(fn('_lcdItemReorder')) &&
  /_lcdKeepMixFromDom\(sectionId\);/.test(fn('_lcdInsertSongIntoSection')) && /_lcdKeepMixFromDom\(toSec\);/.test(fn('_lcdSongToSection')) &&
  /_lcdKeepMixFromDom\(toSec\);/.test(fn('_lcdLiturgyToSection')));
check('the Liturgy Book\'s contents: a grip on each part (not a reading in its slot), + Add on each section',
  /' data-part="' \+ escapeHtml\(\(p\.type === 'song' \? 'song:' : 'item:'\) \+ p\.id\) \+ '">'/.test(SRC) &&
  /if \(!p\.slot\) rightHtml \+= '<span class="lb2-idx-pgrip"/.test(SRC) && /class="lb2-idx-addpart" data-sec="/.test(SRC));
check('...the grip starts a part\'s drag, its drop is the Builder\'s own move',
  /var pgrip = t\.closest && t\.closest\('\.lb2-idx-pgrip'\);\s*if \(pgrip && !_lb2Locked\) \{ _lb2PDown\(e, pgrip\); return; \}/.test(fn('_lb2OnDown')) &&
  /if \(toSec === d\.sec\) \{ moved = _lbdElMoveMixed\(d\.sec, d\.refs0, refs, d\.key\); if \(moved\) _lbdPartMoved\(d\.key\); \}/.test(fn('_lb2PEnd')) &&
  /moved = !!\(song \? _lbdElSongAcross\(id, d\.sec, toSec, refs\) : _lbdElItemAcross\(id, toSec, refs\)\);/.test(fn('_lb2PEnd')));
check('...the click a drag ends in is not a click, and + Add adds last in that section',
  /if \(_lb2PSup && Date\.now\(\) - _lb2PSup < 500\) \{ _lb2PSup = 0; return; \}/.test(fn('_lb2OnClick')) &&
  /run: function\(\) \{ _lbdSetCur\(secId, ''\); _lbdInsert\(k\[0\], secId\); \}/.test(fn('lb2AddPart')));
check('the new controls are styled, hidden while locked and while sorting',
  /\.lb2-locked \.lb2-idx-pgrip, \.lb2-locked \.lb2-idx-addpart \{ display: none; \}/.test(SRC) &&
  /\.lbw-page\.is-sorting \.lbw-sec-add, \.lbw-page\.is-el-sorting \.lbw-sec-add \{ display: none; \}/.test(SRC));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail === 0) { console.log('--expect-broken: nothing failed, so this source already has it (or the harness has no teeth)'); process.exit(1); }
  console.log('--expect-broken: failures above are the expected ones');
  process.exit(0);
}
process.exit(fail ? 1 : 0);
