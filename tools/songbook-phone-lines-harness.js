'use strict';
// Harness for the Songbook song view on a phone (2026-12-13, gotcha 155).
// The operator, after the redesign (gotcha 153), with three phone screenshots:
//   1. every line at the one size ("Thy holy nativity:", 19.5px), a long line
//      split and brought down "wherever appropriate" rather than set smaller,
//      and a line highlighted getting a toolbar for its size and style;
//   2. the change-song buttons more appealing (red back, green on) and a
//      swipe: left to right a song back, right to left a song on;
//   3. medleys easier to build. Asked, they chose links between the songs in
//      the Songs list, ticking the songs then Make, and a simpler sheet; and
//      a line's formatting is seen by everyone in the service.
//
// The pure parts are RUN: where a line breaks (_sbvBreaks), a line's
// formatting (_sbvFmtKeys / _sbvFmtChange / _sbvFmtVars), which way a swipe
// goes (_sbvSwipeDir), what a link does (_sbvLinkPlan), a medley parted
// (_woPartMedley), ticking (sbmMdPick*), the links drawn (_sbmIndexHtml,
// _sbmSideHtml) and the sheet's drag (_mdDropAt).
//
// USAGE
//   node tools/songbook-phone-lines-harness.js
//   node tools/songbook-phone-lines-harness.js <file> --expect-broken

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
const varLine = n => { const l = lines.find(x => new RegExp('^  var ' + n + ' = ').test(x)); return l || ''; };
const has = re => re.test(SRC);
const css = (() => { const a = SRC.indexOf('<style id="sbv-css">'); return a < 0 ? '' : SRC.slice(a, SRC.indexOf('</style>', a)); })();

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function run(label, f) { try { f(); } catch (e) { check(label, false, 'threw: ' + e.message); } }
const ESC = 'function escapeHtml(t) { return String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\'/g, "&#39;"); }\n' +
  'function escapeJsArg(t) { return escapeHtml(String(t == null ? "" : t).replace(/\\\\/g, "\\\\\\\\").replace(/\'/g, "\\\\\'")); }\n';
const unHtml = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// ------------------------------------------------------------ 1. one size, broken where it reads
console.log('\n1. A long line keeps its size and is broken where it reads');
let B = null;
run('the breaks', () => {
  B = new Function(varLine('_SBV_WEAK') + '\n' + varLine('_SBV_LEAD') + '\n' + fn('_sbvBareWord') + '\n' + fn('_sbvBreaks') + '\nreturn _sbvBreaks;')();
});
// A line laid out at 10px a character: its words and where they start and end.
function lay(text) {
  const words = [], re = /\S+/g; let m;
  while ((m = re.exec(text))) words.push({ s: m.index, e: m.index + m[0].length, t: m[0] });
  return { words, ws: words.map(w => w.s * 10), we: words.map(w => w.e * 10) };
}
function rows(text, avail, chords) {
  const L = lay(text), br = B(L.words, L.ws, L.we, chords || [], avail, avail - 16, 8);
  const at = [0].concat(br.map(i => L.words[i].s), [text.length]);
  const out = [];
  for (let k = 0; k < at.length - 1; k++) out.push(text.slice(at[k], at[k + 1]).trim());
  return out;
}
if (B) {
  check('a line that fits is left whole', B(lay('Thy holy nativity:').words, lay('Thy holy nativity:').ws, lay('Thy holy nativity:').we, [], 300, 284, 8).length === 0);
  const r1 = rows('Long time ago in Bethlehem, so the Holy Bible say,', 330);
  check('a long line breaks after its comma, not at the edge', r1.join(' / ') === 'Long time ago in Bethlehem, / so the Holy Bible say,', r1.join(' / '));
  const r2 = rows('Oh my Lord, a golden halo crowned him', 280);
  check('...even when the comma comes early: "Oh my Lord, / a golden halo crowned him"', r2.join(' / ') === 'Oh my Lord, / a golden halo crowned him', r2.join(' / '));
  const r3 = rows('While by the sheep we watched at night', 270);
  check('no comma: a row does not end on a small word ("we"), it starts the next', r3.join(' / ') === 'While by the sheep / we watched at night', r3.join(' / '));
  const r4 = rows('Glad tidings of great joy I bring to you and all mankind', 300);
  check('...and uses no more rows than it must', r4.length === 2, r4.join(' / '));
  check('a row\'s last word is never a weak word when another break is as cheap',
    !/\b(the|a|of|to|my|thy)$/i.test(r4[0]), r4.join(' / '));
  const r5 = rows('Joy to the world the Lord is come let earth receive her King', 280);
  check('...so "the" goes down with its word: "Joy to the world the Lord / is come let earth / receive her King"',
    r5.join(' / ') === 'Joy to the world the Lord / is come let earth / receive her King', r5.join(' / '));
  // A chord set past the words needs its room too: the row breaks before it runs off.
  const L = lay('Joy to the world the Lord is come');
  const wide = B(L.words, L.ws, L.we, [{ c: 0, x: 0, w: 30 }, { c: 26, x: 260, w: 120 }], 330, 314, 8);
  check('a wide chord over the end of the words makes the line break', wide.length === 1, JSON.stringify(wide));
  check('...without it the same words fit', B(L.words, L.ws, L.we, [], 330, 314, 8).length === 0);
  check('a single word is never broken', B(lay('Hallelujah').words, [0], [100], [], 40, 30, 8).length === 0);
}
const wrap = fn('_sbvWrap'), fitIn = fn('_sbmFitChordPairsIn'), setB = fn('_sbvSetBreaks'), fitPlace = fn('_sbvFitPlace');
check('the line is measured from its font (a canvas), never as laid out', /_sbmTextPx\(lyr, text\.slice\(0, k\), 1\)/.test(wrap));
check('the rows after the first are indented, and have room for their chords', /avail - Math\.round\(fs \* 0\.8\)|more = /.test(wrap) &&
  /br\.className = 'sbv-brk'/.test(setB) && /ind\.className = 'sbv-ind'/.test(setB) && /if \(band\) br\.style\.height = band \+ 'px';/.test(setB));
check('a break is an empty span: the line\'s words are never changed', !/textContent\s*=/.test(setB) && /tail\.parentNode\.insertBefore\(br, tail\);/.test(setB));
check('breaks already in place are left alone, or the card\'s watcher loops',
  /if \(lyr\.__sbvBrk === sig && lyr\.querySelectorAll\('\.sbv-brk'\)\.length === offs\.length\) return false;/.test(setB));
check('the serif card is never set smaller to fit: its lines are broken instead, Lyrics Only too',
  /if \(ly\.classList\.contains\('sbv-serif'\)\) \{ if \(ly\.clientWidth\) _sbvFitPlace\(ly\); return; \}\r?\n\s*if \(ly\.classList\.contains\('sbm-lyrics--nochords'\)\) return;/.test(fitIn) &&
  /removeProperty\('--sbm-fit'\)/.test(fitPlace));
check('a chord lands on its own row when the words under it wrap', /__sbvOffs/.test(fn('_sbvPlace')) && /top/.test(fn('_sbvPlace')));
check('every lyric line is 19.5px, times the reader\'s size and the line\'s own',
  /\.wo-lyrics-lyric-line[^{]*\{[^}]*font-size: calc\(19\.5px \* var\(--sbm-lyrics-scale, 1\) \* var\(--sbv-lf, 1\)\)/.test(css));
check('...no longer the shrink-to-fit factor', !/--sbm-fit/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')));
check('a break\'s spans in the stylesheet', /\.sbv-brk \{[^}]*display: ?block/.test(css) && /\.sbv-ind \{[^}]*width: ?0\.8em/.test(css));

// ------------------------------------------------------------ 2. a line's own size and style
console.log('\n2. A line held or selected: its size and style, for the whole service');
let F = null;
run('the format', () => {
  F = new Function(varLine('SBV_FMT_COLORS') + '\n' + fn('_sbvFmtKeys') + '\n' + fn('_sbvFmtChange') + '\n' + fn('_sbvFmtVars') +
    '\nreturn { keys: _sbvFmtKeys, change: _sbvFmtChange, vars: _sbvFmtVars };')();
});
if (F) {
  const K = F.keys(['Glory to God', ' glory  to god', 'In the highest']);
  check('a line is known by its words and which time they come', JSON.stringify(K) === '["glory to god#0","glory to god#1","in the highest#0"]', JSON.stringify(K));
  let f = F.change(null, ['a#0'], 'size', 0.1);
  f = F.change(f, ['a#0'], 'size', 0.1);
  check('bigger, a tenth a press', JSON.stringify(f) === '{"a#0":{"s":1.2}}', JSON.stringify(f));
  let g = null; for (let i = 0; i < 20; i++) g = F.change(g, ['a#0'], 'size', 0.1);
  let h = null; for (let i = 0; i < 20; i++) h = F.change(h, ['a#0'], 'size', -0.1);
  check('...from 70% to 180%, no further', g['a#0'].s === 1.8 && h['a#0'].s === 0.7);
  check('back to its size, nothing is kept', F.change({ 'a#0': { s: 1.1 } }, ['a#0'], 'size', -0.1) === null);
  const mixed = F.change({ 'a#0': { b: 1 } }, ['a#0', 'b#0'], 'b');
  check('bold on lines of which only some are bold: all of them bold', mixed['a#0'].b === 1 && mixed['b#0'].b === 1, JSON.stringify(mixed));
  check('...pressed again: none', F.change(mixed, ['a#0', 'b#0'], 'b') === null);
  check('italic and underline the same', F.change(null, ['a#0'], 'i')['a#0'].i === 1 && F.change(null, ['a#0'], 'u')['a#0'].u === 1);
  check('a colour from the four, and none for any other', F.change(null, ['a#0'], 'c', 'red')['a#0'].c === 'red' && F.change(null, ['a#0'], 'c', 'pink') === null);
  check('Clear takes everything off the lines, and only them',
    JSON.stringify(F.change({ 'a#0': { s: 1.3, b: 1 }, 'z#0': { i: 1 } }, ['a#0'], 'clear')) === '{"z#0":{"i":1}}');
  const v = F.vars({ s: 1.2, b: 1, i: 1, u: 1, c: 'blue' });
  check('what the line\'s rules read', v['--sbv-lf'] === '1.2' && v['--sbv-lf-w'] === '800' && v['--sbv-lf-i'] === 'italic' && v['--sbv-lf-u'] === 'underline' && v['--sbv-lf-c'] === '#1d4ed8', JSON.stringify(v));
  check('...and nothing for a plain line', Object.values(F.vars(null)).every(x => x === ''));
}
check('the size, weight, style, underline and colour are read by the line', /\.wo-lyrics-lyric-line[^{]*\{[^}]*font-weight: var\(--sbv-lf-w, 600\)/.test(css) &&
  /font-style: var\(--sbv-lf-i, normal\)/.test(css) && /text-decoration: var\(--sbv-lf-u, none\)/.test(css) && /color: var\(--sbv-lf-c, var\(--sbv-ink\)\)/.test(css));
check('a line made bigger takes its chords with it', /cl\.style\.setProperty\('--sbv-lf', vars\['--sbv-lf'\]\)/.test(fn('_sbvFmtApply')));
check('the formatting is put on before the lines are broken', /_sbvFmtApply\(root\);\r?\n\s*_sbmFitChordPairs\(\);/.test(SRC));
run('a line with no chords', () => {
  const pair = new Function(fn('_sbmXpPairOf') + '\nreturn _sbmXpPairOf;')();
  check('a line with no chords is picked too, to format it', JSON.stringify(pair(['other', 'lyric', 'chord', 'lyric'], 1)) === '{"a":1,"b":1}');
});
check('...in Lyrics Only as well', !/sbm-lyrics--nochords/.test(fn('_sbmXpPickable')) && !/sbm-lyrics--nochords/.test(fn('_sbmXpOnSel')));
check('the ring says so', /Let go to format this line/.test(SRC) && !/Let go to pick this line/.test(SRC));
const bar = fn('_sbmXpPaint');
check('the bar: size, bold, italic, underline, the colours and Clear', /sbmLineFmt\('size', ?-0\.1\)|'size', -0\.1/.test(SRC) && /WO\.sbmLineFmt\(/.test(SRC) &&
  /'b'/.test(bar) && /'i'/.test(bar) && /'u'/.test(bar) && /SBV_FMT_COLORS/.test(bar) && /'clear'/.test(bar));
check('...and the chords\' ♭ ♯ still there for the lines with chords', /'WO\.sbmXpSel\(-1\)'/.test(bar) && /'WO\.sbmXpSel\(1\)'/.test(bar));
check('Undo puts the formatting back as it was before the bar', /X\.fmtBefore !== undefined/.test(fn('sbmXpSelUndo')) && /X\.fmtBefore === undefined\) X\.fmtBefore =/.test(fn('sbmLineFmt')));
check('a change is the service copy\'s: saved, synced and drawn again',
  /song\.lineFmt = fmt \|\| null;\r?\n\s*sbAutoSave\(\);\r?\n\s*autoSaveOrder\(\);/.test(fn('_sbvFmtSave')));
// Every road a copy's fields travel carries its formatting (gotcha 46's list).
check('...stored with the copy (syncItems, the full save, a standalone book)',
  has(/\{ lineFmt: snap\.lineFmt \|\| null \}/) && has(/lineFmt: songData\.lineFmt \|\| undefined/) && has(/lineFmt:\s+s\.lineFmt \|\| null/));
// The Songbook's Refresh reads it the poll's way since gotcha 194 (below).
check('...read back on every load (the order, the shared link, a standalone book, its refresh)',
  (SRC.match(/lineFmt: cust\.lineFmt \|\| null/g) || []).length >= 2 && has(/lineFmt: saved\.lineFmt \|\| null/) &&
  (SRC.match(/if \(c\.lineFmt !== undefined\) song\.lineFmt = c\.lineFmt \|\| null;/g) || []).length >= 1);
check('...on both polls, the quick sync and the Phone view',
  (SRC.match(/lineFmt:\s+c\.lineFmt \|\| null/g) || []).length >= 1 && (SRC.match(/songs: result\.items\.map\(_sbIncomingOf\), src: 'db'/g) || []).length === 3 &&
  has(/lineFmt:\s+s\.lineFmt \|\| null,/) &&
  has(/\{ k: 'format',\s+label: 'formatting lines', fields: \['lineFmt'\] \}/) && /'lineFmt'/.test(varLine('_SBM_PHONE_FIELDS')));
check('...and another device\'s change is drawn here at once', has(/if \(inc\.lineFmt !== undefined && JSON\.stringify\(inc\.lineFmt \|\| null\) !== JSON\.stringify\(song\.lineFmt \|\| null\)\)/) &&
  /p\.fmt/.test(fn('_sbmRemoteRedraw')));

// ------------------------------------------------------------ 3. changing song
console.log('\n3. The song buttons, and a swipe');
let D = null;
run('the swipe', () => { D = new Function(fn('_sbvSwipeDir') + '\nreturn _sbvSwipeDir;')(); });
if (D) {
  check('left to right: a song back', D(90, 8, 300) === -1);
  check('right to left: a song on', D(-90, 8, 300) === 1);
  check('too short, too slow, or the page scrolling: nothing', D(40, 0, 200) === 0 && D(90, 8, 1200) === 0 && D(90, 70, 300) === 0);
}
const swipe = fn('_sbvSwipeBind');
check('only over the header and the controls card -- never the words', /closest\('\.sbv-head, \.sbv-ctl'\)/.test(swipe));
check('...only a finger: a mouse drags to select', /e\.pointerType === 'mouse'/.test(swipe));
check('...and not while drawing or typing', /_sbmDraw \|\| _sbNp/.test(swipe));
check('a swipe changes song as the arrows do, and says when there is none', /sbmStep\(d\);/.test(swipe) && /That is the last song/.test(swipe) && /That is the first song/.test(swipe));
check('...and the click it ends in is not a press', /_sbvSwipeAt && Date\.now\(\) - _sbvSwipeAt < 450/.test(swipe));
check('the area scrolls up and down but takes the swipe across', /\.sbv-head, ?#sbmRoot \.sbv-ctl \{[^}]*touch-action: pan-y|touch-action: pan-y/.test(css));
check('the new song slides in from the side it came from', /_sbvSwipeIn = delta;/.test(fn('sbmStep')) && /sbv-in-next/.test(fn('_sbvSwipeLand')) && /@keyframes sbvInNext/.test(css));
const nav = fn('_sbvNavHtml');
check('back is red and on is green, each named for the song it goes to',
  /sbv-pager__b--prev/.test(nav) && /sbv-pager__b--next/.test(nav) && /'Back to ' \+ name\(prev\)/.test(nav) && /'On to ' \+ name\(next\)/.test(nav) &&
  /\.sbv-pager__b--prev[^{]*\{[^}]*#d23b2d/.test(css) && /\.sbv-pager__b--next[^{]*\{[^}]*#26995a/.test(css));

// ------------------------------------------------------------ 4. medleys
console.log('\n4. Medleys: a link between two songs, ticking, and a short sheet');
let L = null;
run('the link plan', () => { L = new Function(fn('_sbvLinkPlan') + '\nreturn _sbvLinkPlan;')(); });
if (L) {
  const S = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
  const M = [{ id: 'm1', songs: ['b', 'c'] }];
  check('two loose songs: joined', JSON.stringify(L(S, [], 0)) === '{"op":"join","id":"","songs":["a","b"]}');
  check('a song onto a medley: the medley grows, in sung order', JSON.stringify(L(S, M, 0)) === '{"op":"join","id":"m1","songs":["a","b","c"]}' &&
    JSON.stringify(L(S, M, 2)) === '{"op":"join","id":"m1","songs":["b","c","d"]}');
  check('two medleys side by side: one', JSON.stringify(L(S, [{ id: 'm1', songs: ['a', 'b'] }, { id: 'm2', songs: ['c', 'd'] }], 1)) === '{"op":"join","id":"m1","songs":["a","b","c","d"]}');
  check('the link inside a medley: parted there', JSON.stringify(L(S, [{ id: 'm1', songs: ['a', 'b', 'c', 'd'] }], 1)) === '{"op":"part","id":"m1","before":["a","b"],"after":["c","d"]}');
  check('no song after the last', L(S, M, 4) === null);
}
run('parting', () => {
  const env = { template: { medleys: [{ id: 'm1', songs: ['a', 'b', 'c', 'd'] }, { id: 'm9', songs: ['x', 'y'] }] } };
  const P = new Function('currentOrderData', '_woMedleys', '_sbStandaloneId', '_lbdSong',
    'function _woSongsChange(f) { f(); return true; }\n' + fn('_woPartMedley') + '\nreturn _woPartMedley;')(env, () => env.template.medleys, null, id => ({ songId: 'lib_' + id }));
  P('m1', ['a', 'b'], ['c', 'd']);
  const got = env.template.medleys.map(m => m.id === 'm1' || m.id === 'm9' ? m.id + ':' + m.songs.join('') : 'new:' + m.songs.join('')).sort().join(' ');
  check('parted in the middle: two medleys, the other one untouched', got === 'm1:ab m9:xy new:cd', got);
  P('m1', ['a'], ['b']);
  check('parted to single songs: no medley left of it', env.template.medleys.every(m => m.songs.indexOf('a') < 0), JSON.stringify(env.template.medleys));
  check('...one change, so one Undo', /return _woSongsChange\(function\(\) \{/.test(fn('_woPartMedley')));
});
run('a link press', () => {
  const log = [];
  const env = { cur: {}, meds: [{ id: 'm1', songs: ['b', 'c'] }] };
  const S = ['a', 'b', 'c', 'd'].map(id => ({ id, title: id.toUpperCase() }));
  const link = new Function('currentOrderData', '_sbmSongs', '_woMedleys', '_lbdSong', '_woSaveMedley', '_woPartMedley', '_woAfterSongsChange', 'showToast', '_woUndoOpts', '_mdsKeep', '_sbmRender',
    fn('_sbvLinkPlan') + '\n' + fn('sbmMdLink') + '\nreturn sbmMdLink;')(env.cur, () => S, () => env.meds, id => S.find(s => s.id === id),
    (id, ids) => { log.push('save:' + id + ':' + ids.join('')); }, (id, b, a) => { log.push('part:' + id + ':' + b.join('') + '|' + a.join('')); },
    () => log.push('after'), (m) => log.push('toast:' + m), () => ({}), ids => log.push('keep:' + ids.join('')), () => log.push('render'));
  link('a', 'b');
  check('Join: the medley saved with the song added, said, and kept to sing again', log.join(',') === 'save:m1:abc,after,toast:Medley: A + B + C,keep:abc', log.join(','));
  log.length = 0; link('b', 'c');
  check('Medley (pressed inside one): parted there', log[0] === 'part:m1:b|c', log.join(','));
  log.length = 0; link('a', 'c');
  check('two songs not side by side (the list changed under it): drawn again, nothing joined', log.join(',') === 'render');
});
run('the links drawn', () => {
  const env = { pick: null };
  const meds = [{ id: 'm1', songs: ['b', "c'x"] }];
  const songs = [{ id: 'a', title: 'A', sec: 1 }, { id: 'b', title: 'B', sec: 1 }, { id: "c'x", title: "C's", sec: 1 }, { id: 'd', title: 'D', sec: 2 }, { id: 'e', title: 'E', sec: 2, itemType: 'blank' }];
  const mk = new Function('currentOrderData', '_woMedleys', '_sbmSectionLabel', '_sbmPlaceLabel', '_sbmOrderBook', '_sbmInboxWaiting', '_sbSongHasChoir', 'window', 'STATE', 'env',
    ESC + 'var _sbmReorder = false, _sbmSid = "a", _sbmMdPick = null, _sbmCanAdd = _sbmOrderBook;\n' +
    fn('_woUnits') + '\n' + fn('_woMedleyOf') + '\n' + fn('_sbmMedleyPlaces') + '\n' + fn('_sbmSameSection') + '\n' + fn('_sbmMdOk') + '\n' +
    fn('_sbmMdLinked') + '\n' + fn('_sbmMdLinkHtml') + '\n' + fn('_sbmMdPickBarInner') + '\n' + fn('_sbmMdPickBarHtml') + '\n' +
    fn('_sbmIndexHtml') + '\n' +
    'return function(list) { _sbmMdPick = env.pick; return _sbmIndexHtml(list); };');
  const draw = mk({}, () => meds, s => 'sec' + s.sec, () => '', () => true, () => 0, () => false, {}, {}, env);
  const html = draw(songs);
  const links = html.match(/<div class="sbm-mdlink[^"]*"><button[^>]*>/g) || [];
  check('a link between every two songs side by side in one section', links.length === 2, links.join('\n'));
  check('...Join between loose songs, Medley (pressed) inside one', /aria-pressed="false"/.test(links[0] || '') && /is-linked/.test(links[1] || '') && /aria-pressed="true"/.test(links[1] || ''));
  check('...none across two sections, and none to a blank page', !/Join C/.test(html) && !/and E into/.test(html));
  let got = null;
  try { const m = (links[1] || '').match(/onclick="([^"]*)"/); new Function('WO', unHtml(m[1]))({ sbmMdLink: (a, b) => { got = a + '|' + b; } }); } catch (e) { got = 'threw: ' + e.message; }
  check('a link\'s press reaches the right two songs, an apostrophe included', got === "b|c'x", String(got));
  check('a Medley chip to tick songs', /class="sbm-chip sbm-chip--md" onclick="WO\.sbmMdPickMode\(\)"/.test(html));
  env.pick = ["c'x", 'a'];
  const picking = draw(songs);
  check('ticking: no links, and each song a tick in the order ticked', !/sbm-mdlink/.test(picking) &&
    /data-mdpick="c&#39;x" aria-pressed="true"><span class="n">3<\/span>[\s\S]*?<span class="sbm-mdtick is-on" aria-hidden="true">1<\/span>/.test(picking) &&
    /data-mdpick="a" aria-pressed="true">[\s\S]*?<span class="sbm-mdtick is-on" aria-hidden="true">2<\/span>/.test(picking), picking.slice(0, 600));
  check('...a blank page cannot be ticked', !/data-mdpick="e"/.test(picking));
  check('...and the bar says how many, with Make medley', /class="sbm-mdpickbar"[\s\S]*2 ticked[\s\S]*WO\.sbmMdPickMake\(\)/.test(picking));
});
run('the desk\'s list', () => {
  const side = fn('_sbmSideHtml');
  check('the desk\'s list has the same links: between the songs, and inside a medley\'s box', /link\(x, u\.items\[j \+ 1\], true\)/.test(side) && /link\(u\.items\[u\.items\.length - 1\], nx\.items\[0\], false\)/.test(side));
  check('...and Medley in its header, ticking in place', /class="sbm-side__mdbtn/.test(side) && /data-mdpick="' \+ id \+ '"/.test(side));
});
run('ticking', () => {
  const log = [];
  const T = new Function('_sbmRender', '_sbmMdPickPaint', '_woSaveMedley', '_woAfterSongsChange', 'showToast', '_woUndoOpts', '_mdsKeep', '_lbdSong',
    'var _sbmMdPick = null, _sbmReorder = true;\n' + fn('sbmMdPickMode') + '\n' + fn('sbmMdPickToggle') + '\n' + fn('sbmMdPickMake') +
    '\nreturn { mode: sbmMdPickMode, tog: sbmMdPickToggle, make: sbmMdPickMake, get: function() { return [_sbmMdPick, _sbmReorder]; } };')(
    () => log.push('render'), () => log.push('paint'), (id, ids) => { log.push('save:' + id + ':' + ids.join('')); }, () => log.push('after'),
    m => log.push('toast:' + m), () => ({}), ids => log.push('keep:' + ids.join('')), id => ({ title: id }));
  T.mode();
  check('Medley starts ticking (and leaves Reorder)', JSON.stringify(T.get()) === '[[],false]');
  T.tog('c'); T.tog('a'); T.tog('b'); T.tog('a');
  check('ticks in order; a second press unticks; painted in place', JSON.stringify(T.get()[0]) === '["c","b"]' && log.filter(x => x === 'paint').length === 4 && log.filter(x => x === 'render').length === 1);
  log.length = 0; T.make();
  check('Make: a new medley of the songs in the order ticked, said and kept', log.join(',') === 'save::cb,after,toast:Medley: c + b,keep:cb' && T.get()[0] === null, log.join(','));
});

// ------------------------------------------------------------ 5. the sheet
console.log('\n5. The medley sheet, shorter');
run('the drag', () => {
  const at = new Function(fn('_mdDropAt') + '\nreturn _mdDropAt;')();
  check('a row dragged up above the first: first', at([10, 50, 90, 130], 2, 5) === 0);
  check('...to the bottom: last', at([10, 50, 90, 130], 0, 200) === 3);
  check('...not past its neighbour\'s middle: where it was', at([10, 50, 90, 130], 2, 80) === 2);
});
const ed = fn('_mdEdRender');
check('one list: the ticked songs first, numbered, each with a grip; the rest to tick', /md-rows--rest/.test(ed) && /class="md-grip"/.test(ed) && /class="md-tick/.test(ed));
check('...a few words, not a paragraph', /Tick the songs in the order they are sung\. Drag/.test(ed) && !/Songs in a medley are sung one straight into the next/.test(ed));
check('...the grip dragged, or moved by the arrow keys', /_mdEdDragBind\(\);/.test(ed) && /touch-action: none/.test(SRC.slice(SRC.indexOf('.md-row .md-grip'), SRC.indexOf('.md-row .md-grip') + 300)) &&
  /ArrowUp/.test(fn('mdEdKey')));
check('WO offers them', /sbmMdLink: sbmMdLink, sbmMdPickMode: sbmMdPickMode, sbmMdPickToggle: sbmMdPickToggle, sbmMdPickMake: sbmMdPickMake, mdEdKey: mdEdKey,/.test(SRC));

// ------------------------------------------------------------ 6. the next song's lines
// The operator, 2026-12-13, on a screenshot of lines selected in the medley's
// next song, "can't edit": the song a selection starts in should be the song
// in front, ready for its key and the line bar.
console.log('\n6. Lines chosen in a medley\'s next song bring it to the front');
run('mapping the lines', () => {
  const map = new Function(fn('_sbmXpMapLines') + '\nreturn _sbmXpMapLines;')();
  const from = ['[Verse 1]', '  F    C', 'O Come All Ye Faithful', 'F   C', 'Joyful and triumphant,'];
  check('the same lines at the same place: that place', JSON.stringify(map(from, from.slice(), 3, 4)) === '{"a":3,"b":4}');
  check('...one more line before them there: found where they are', JSON.stringify(map(from, ['x'].concat(from), 3, 4)) === '{"a":4,"b":5}');
  check('...spacing aside', JSON.stringify(map(from, from.map(t => ' ' + t.replace(/ +/g, '  ') + ' '), 2, 2)) === '{"a":2,"b":2}');
  check('...nowhere: none', map(from, ['a', 'b'], 3, 4) === null && map(from, from, 4, 3) === null);
});
const sandbox = () => new Function('ctx', [
  'var document = ctx.document, window = ctx.window;',
  'var _sbmXp = null, _sbmXpPend = null, _sbmXpPendT = 0, _sbmXpDown = false, _sbmDraw = null, _sbNp = null;',
  'function _sbmSong() { return ctx.front; }',
  'function _sbmSongs() { return ctx.songs; }',
  'function _sbmBookOpen() { return true; }',
  'function _sbmXpPaint() { ctx.log.push("paint"); }',
  'function _sbmXpRangeOf() { return ctx.range; }',
  'function _sbmXpPickJoin(X, r) { return r; }',
  'function _sbmXpPairOf(k, i) { return { a: i - 1, b: i }; }',
  'function sbmSelectSong(sid, stay) { ctx.log.push("select " + sid + " " + stay); ctx.swap && ctx.swap(); }',
  'function showToast(m) { ctx.log.push("toast " + m); }',
  'function setTimeout(f, ms) { ctx.log.push("wait " + ms); ctx.timers.push(f); return 1; }',
  'function clearTimeout() {}',
  fn('_sbmXpBlocks'), fn('_sbmXpKinds'), fn('_sbmXpPickable'), fn('_sbmXpCardLy'), fn('_sbmXpBlockOf'),
  fn('_sbmXpLinesIn'), fn('_sbmXpFollowLy'), fn('_sbmXpOnSel'), fn('_sbmXpPendSoon'), fn('_sbmXpMapLines'),
  'var _realToFront = ' + (fn('_sbmXpToFront') || 'function _sbmXpToFront() {}').replace(/^\s*function _sbmXpToFront/, 'function') + ';',
  'function _sbmXpToFront(sid, r, ly) { ctx.log.push("front " + sid + " " + r.a + "-" + r.b); return ctx.realFront ? _realToFront(sid, r, ly) : true; }',
  fn('_sbmXpPick'),
  'return { pickable: _sbmXpPickable, pick: _sbmXpPick, onSel: _sbmXpOnSel, soon: _sbmXpPendSoon, front: function(s, r, l) { return _realToFront(s, r, l); },',
  '  get: function() { return { xp: _sbmXp, pend: _sbmXpPend }; }, set: function(k, v) { if (k === "down") _sbmXpDown = v; if (k === "draw") _sbmDraw = v; } };'
].join('\n'));
// A card of words, made of blocks a node can be found in.
function mkLy(kinds, texts, opt) {
  opt = opt || {};
  const ly = { id: opt.id || '', children: [], classList: { contains: c => c === 'sbm-lyrics' } };
  kinds.forEach((k, i) => {
    const b = { parentNode: ly, textContent: texts[i], classList: { contains: c => (k === 'chord' && c === 'wo-lyrics-chord-line') || (k === 'lyric' && c === 'wo-lyrics-lyric-line') || (k === 'inst' && c === 'sbm-inst') },
      getBoundingClientRect: () => ({ top: (opt.top0 || 0) + i * 30 - (opt.root ? opt.root.scrollTop : 0) }), isConnected: true };
    b.span = { parentNode: b, nodeType: 1, closest: () => b };
    ly.children.push(b);
  });
  return ly;
}
run('a finger: the next song\'s line', () => {
  const ctx = { log: [], timers: [], songs: [{ id: 'A' }, { id: 'B', title: 'O Come All Ye Faithful' }], front: { id: 'A' } };
  const main = mkLy(['other', 'chord', 'lyric'], ['[V]', 'G', 'Thy holy nativity:'], { id: 'sbmLyrics' });
  const fol = mkLy(['other', 'chord', 'lyric'], ['[Verse 1]', 'F C', 'O Come All Ye Faithful']);
  const mainCard = { contains: n => n === main, classList: { contains: () => false }, querySelector: () => main, getAttribute: () => '' };
  const folCard = { contains: () => false, classList: { contains: c => c === 'sbm-card--follow' }, querySelector: q => (q === '.sbm-lyrics' ? fol : null), getAttribute: a => (a === 'data-sbm-song' ? 'B' : null) };
  const choirCard = { contains: () => false, classList: { contains: c => c === 'sbm-card--follow' }, querySelector: () => null, getAttribute: () => 'B' };
  ctx.document = { getElementById: id => (id === 'sbmLyrics' ? main : null) };
  ctx.window = {};
  const M = sandbox()(ctx);
  check('a line of the next song can be picked (the ring offers it)', M.pickable(folCard, fol.children[2].span) === 2);
  check('...not its heading, nor its choir score', M.pickable(folCard, fol.children[0].span) === -1 && M.pickable(choirCard, fol.children[2].span) === -1);
  check('...and the song in front\'s own lines still are', M.pickable(mainCard, main.children[2].span) === 2);
  check('picking it brings that song to the front with the line and its chords', M.pick(folCard, fol.children[2].span) === true && ctx.log.indexOf('front B 1-2') >= 0 && M.get().xp === null);
  ctx.log.length = 0;
  check('...a line of the song in front is picked as before', M.pick(mainCard, main.children[2].span) === true && M.get().xp && M.get().xp.sid === 'A' && ctx.log.indexOf('paint') >= 0 && !ctx.log.some(l => /^front/.test(l)));
});
run('a mouse: chosen, then let go', () => {
  const ctx = { log: [], timers: [], songs: [{ id: 'A' }, { id: 'B' }], front: { id: 'A' }, range: { a: 1, b: 2 } };
  const main = mkLy(['other', 'chord', 'lyric'], ['[V]', 'G', 'Thy holy nativity:'], { id: 'sbmLyrics' });
  const fol = mkLy(['other', 'chord', 'lyric'], ['[Verse 1]', 'F C', 'O Come All Ye Faithful']);
  fol.parentNode = { getAttribute: a => (a === 'data-sbm-song' ? 'B' : null) };
  let inFollow = true, sel = { isCollapsed: false, rangeCount: 1 };
  const node = { nodeType: 1, closest: q => (inFollow && /sbm-card--follow/.test(q) ? fol : null) };
  sel.getRangeAt = () => ({ commonAncestorContainer: inFollow ? node : main });
  main.contains = n => n === main;
  ctx.document = { getElementById: id => (id === 'sbmLyrics' ? main : null), body: { contains: () => true } };
  ctx.window = { getSelection: () => sel };
  const M = sandbox()(ctx);
  M.set('down', true);
  M.onSel();
  check('while the mouse is held: the lines waited on, nothing redrawn', M.get().pend && M.get().pend.sid === 'B' && !ctx.log.some(l => /^(wait|front|select)/.test(l)));
  M.set('down', false);
  M.onSel();
  check('...the choosing paused: taken in a moment', ctx.log.indexOf('wait 450') >= 0);
  ctx.timers.shift()();
  check('...then that song comes to the front with those lines', ctx.log.indexOf('front B 1-2') >= 0 && M.get().pend === null);
  ctx.log.length = 0; ctx.timers.length = 0;
  M.onSel(); M.set('down', true); ctx.timers.shift()();
  check('...not while a mouse is down again', !ctx.log.some(l => /^front/.test(l)));
  M.set('down', false); M.onSel(); sel = { isCollapsed: true, rangeCount: 0 }; ctx.window.getSelection = () => sel; M.onSel();
  check('a selection taken away is forgotten', M.get().pend === null);
  M.onSel(); ctx.timers.forEach(f => f());
  check('...and takes nothing to the front', !ctx.log.some(l => /^front/.test(l)));
  sel = { isCollapsed: false, rangeCount: 1, getRangeAt: () => ({ commonAncestorContainer: main }) }; ctx.window.getSelection = () => sel; inFollow = false;
  ctx.log.length = 0; M.onSel();
  check('lines of the song in front are chosen at once, as before', M.get().xp && M.get().xp.sid === 'A' && M.get().xp.a === 1 && ctx.log.indexOf('paint') >= 0 && M.get().pend === null);
});
run('the song brought to the front', () => {
  const root = { scrollTop: 0 };
  const ctx = { log: [], timers: [], songs: [{ id: 'A' }, { id: 'B', title: 'O Come All Ye Faithful' }], front: { id: 'A' }, realFront: true };
  const texts = ['[Verse 1]', 'F C', 'O Come All Ye Faithful', 'F C', 'Joyful and triumphant,'];
  const fol = mkLy(['other', 'chord', 'lyric', 'chord', 'lyric'], texts, { top0: 300 });
  // In front, an instrument strip comes before the words: it is no line.
  let main = mkLy(['other', 'chord', 'lyric'], ['[V]', 'G', 'Thy holy nativity:'], { id: 'sbmLyrics' });
  const after = mkLy(['inst', 'other', 'chord', 'lyric', 'chord', 'lyric'], ['Intro'].concat(texts), { id: 'sbmLyrics', top0: 500, root });
  ctx.swap = () => { main = after; ctx.front = ctx.songs[1]; };
  ctx.document = { getElementById: id => (id === 'sbmLyrics' ? main : id === 'sbmRoot' ? root : null) };
  let cleared = false;
  ctx.window = { getSelection: () => ({ removeAllRanges: () => { cleared = true; } }) };
  const M = sandbox()(ctx);
  // Lines 3-4 of the next song, the first of them 390px down the screen.
  check('it says yes', M.front('B', { a: 3, b: 4 }, fol) === true);
  check('...that song made the song in front, the screen left where it is', ctx.log.indexOf('select B true') >= 0 && cleared);
  check('...the same lines chosen there', JSON.stringify(M.get().xp) === '{"sid":"B","a":3,"b":4,"net":0,"before":null}' && ctx.log.indexOf('paint') >= 0);
  // 500 + 4*30 = 620 before scrolling; the line was at 300 + 3*30 = 390.
  check('...the first of them kept where it was on the screen', root.scrollTop === 230);
  ctx.timers.forEach(f => f());
  check('...and kept there once its lines are laid out again', root.scrollTop === 230);
  check('...and it is said', ctx.log.some(l => l === 'toast O Come All Ye Faithful is the song in front now'));
  const ctx2 = { log: [], timers: [], songs: [{ id: 'B' }], front: { id: 'A' }, realFront: true };
  const root2 = { scrollTop: 400 }, other = mkLy(['lyric'], ['Something else'], { id: 'sbmLyrics' });
  ctx2.document = { getElementById: id => (id === 'sbmLyrics' ? other : id === 'sbmRoot' ? root2 : null) };
  ctx2.window = { getSelection: () => ({ removeAllRanges() {} }) };
  const M2 = sandbox()(ctx2);
  M2.front('B', { a: 3, b: 4 }, fol);
  check('lines it cannot find there: the song from its top, nothing chosen', root2.scrollTop === 0 && M2.get().xp === null);
});
run('sbmSelectSong', () => {
  const log = [];
  const f = new Function('ctx', 'var _sbmSid, _sbmIndexOpen, _sbStandaloneId = "", currentOrderData = { id: "o" }; var localStorage = { setItem() {} };' +
    'var document = { getElementById: function() { return { scrollTo: function(o) { ctx.push("scroll " + o.top); } }; } };' +
    'function _sbmNoteLastSong() {} function _sbmCloseSheet() {} function _sbmViewClose() {} function _sbmRender() { ctx.push("render"); }\n' + fn('sbmSelectSong') + '\nreturn sbmSelectSong;')(log);
  f('B'); f('C', true);
  check('a song chosen goes to its top; one brought forward by its lines stays where the screen is', JSON.stringify(log) === '["render","scroll 0","render"]');
});
check('a mouse held down is watched for, and letting go takes the lines',
  /document\.addEventListener\('pointerdown', function\(\) \{ _sbmXpDown = true; \}, true\);/.test(fn('_sbmXpHook')) &&
  /_sbmXpDown = false; if \(_sbmXpPend\) _sbmXpPendSoon\(120\);/.test(fn('_sbmXpHook')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (EXPECT_BROKEN) {
  if (fail > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
  console.log('(--expect-broken: expected failures, got none)'); process.exit(1);
}
process.exit(fail ? 1 : 0);
