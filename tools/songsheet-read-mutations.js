'use strict';
// Proves tools/songsheet-read-harness.js can fail (gotcha 224).
//
// tools/mutation-test.js breaks Index.html and nothing else; the songsheet
// reader is public/songsheet-reader.js and the words' rows
// app/api/_lib/sheetWords.ts. So, as tools/sw-media-mutations.js does: copy
// one, break one thing in the copy, run the harness against it (--reader,
// --words), expect red.
//
// CASE 0 IS THE TOOL TESTING ITSELF: a harness that ignored --reader would
// pass every case below. If it is missed, that is said first.
//
// Every anchor must occur EXACTLY ONCE (gotcha 124); zero or several is
// reported as stale.
//
// USAGE
//   node tools/songsheet-read-mutations.js [--only=text]
// Exit 0 = every mutation was caught.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const FILES = { reader: read('public/songsheet-reader.js'), words: read('app/api/_lib/sheetWords.ts') };
const HARNESS = path.join(__dirname, 'songsheet-read-harness.js');

// [which file, what is broken, anchor, replacement]
const CASES = [
  ['reader', 'nothing is ever read (case 0: the harness must read --reader)', "      if (q.act === 'hello') return {};\n", "      throw new Error('broken');\n"],
  ['reader', 'the worker\u2019s own name for its desk is a name the reader already has', "    var work = desk();\n    root.onmessage", "    var work = desk(), at = work;\n    root.onmessage"],
  ['reader', 'a page with no music on it is an error', "        if (!pg) return { lines: 0, words: true, crops: [] };\n", ''],
  ['reader', 'words that come later are not looked at', "{ pages[q.page].read = q.rows; D = null; }", "{ pages[q.page].read = q.rows; }"],
  ['reader', 'the pictures of the lines are copied, not handed over', "      root.postMessage(out, ((out.ok && out.ok.crops) || []).map(function (c) { return c.g.buffer; }));", "      root.postMessage(out);"],
  ['reader', 'places the AI gave are taken as they are', "k = .8; k <= 1.56; k += .04", "k = 1; k <= 1.01; k += .04"],
  ['reader', 'a sign out of the key is not said', "if (n.r) x.r = n.r; if (n.g)", "if (n.g)"],
  ['reader', 'the song\u2019s key is not looked at', "    if (mine) { step = ((home - mine.n) * 7 % 12 + 12) % 12; if (step > 6) step -= 12; }\n", ''],
  ['reader', 'the note before the first bar line is an intro', "if (!M[b0].pick && lead >= M[b0].bar * .5 &&", "if (lead >= M[b0].bar * .5 &&"],
  ['reader', 'a section sung again is not found again', "      [after, 0].forEach(function (from, again) {", "      [after].forEach(function (from, again) {"],
  ['reader', 'a section the sheet does not have is put somewhere all the same', "if (r.share > .5 && (!got", "if ((!got"],
  ['reader', 'a bar that does not add up is not marked', "return h >= 0 && B.staves[h].r.c > .8;", "return false;"],
  ['reader', 'the second verse has the first one\u2019s words', "words: (X.W[v] || []).filter(inn).map(mv)", "words: (X.W[0] || []).filter(inn).map(mv)"],
  ['reader', 'the tune has the piano in it', "    if (part === 'tune' && (n > 2 || k < 0 || SY.rows && SY.rows.length)) return [SY.sung || 0, -1];\n", ''],
  ['reader', 'which line of the sheet a part is from is lost', "else q.lines.push({ t: Math.max(0, e.at - t0), l: e.B.SY.line != null ? e.B.SY.line : D.sys.indexOf(e.B.SY), x: [u, w] });", ""],
  ['reader', 'the sheet\u2019s own key is dropped when the song says none', "if (M[i].key !== home || !mine) q.key = keyName(M[i].key, minor);", "if (M[i].key !== home) q.key = keyName(M[i].key, minor);"],
  ['reader', 'letters are read as notes', "if (!P.said || h.s > (h.t === 'w' ? .86 : h.t === 'h' ? .7 : .78)) return false;", "return false;"],
  ['reader', 'a note under a word is a letter', "if (!P.said || h.s > (h.t === 'w' ? .86 : h.t === 'h' ? .7 : .78)) return false;", "if (!P.said) return false;"],
  ['reader', 'grace notes are found and lost', "if (n.g) one.g = n.g; X.N.push(one);", "X.N.push(one);"],
  ['reader', 'growing and dying away are found and lost', "return; X.Y.push({ t: t, w: h.w, e: z });", "return;"],
  ['reader', 'growing is dying away', "K.push({ g: g, w: up ? '<' : '>',", "K.push({ g: g, w: up ? '>' : '<',"],
  ['reader', 'an ending that opens a line is not seen', "(left(B) > e.x - 1.7 * S || !B.b && e.x - left(B) < 12 * S && e.x < right(B) - 2 * S)", "left(B) > e.x - 1.7 * S"],
  ['reader', 'a first ending alone is played once', "Math.max(2, most || (r.verses ? r.rows : 2))", "(most || (r.verses ? r.rows : 2))"],
  ['reader', 'every repeat is written out', "if (!any) return null; var Y", "return null; var Y"],
  ['reader', 'two verses under a repeat are signed, and one of them lost', "if (r.verses || i < 0 ||", "if (i < 0 ||"],
  ['reader', 'a songbook with both times written out has them signed all the same', "if (!two || p.t1 != null && p.t1 > two.at - .01) return;", "if (!two) return;"],
  ['reader', '\u201cD.C. al Fine\u201d is said to the player as well', "if (n.B !== B || D.go && n.words && n.w.split(' ').every(function (w) { return ROAD.test(w); })) return;", "if (n.B !== B) return;"],
  ['reader', 'a quaver alone before the first bar line is a whole bar', "for (var t = first ? 12 : 24;", "for (var t = 24;"],
  ['reader', 'where the bars are on the line is lost', "else { g.x[g.x.length - 1] = u; g.x.push(w); }", ""],
  ['reader', 'the signs of a repeat are taken for dotted notes and nothing else', "['shut', 'from'].forEach(function (w, o) { if", "[].forEach(function (w, o) { if"],
  ['reader', 'the words of a picture are put where they were said to be', "    sight(P, SY, K, up);\n", ""],
  ['reader', 'which row of ink a row of words is goes by how high it was said to be', "Math.min(o.c, 1.5 * len) + .12 * Math.min(9, Math.abs(l.y - r.y) / S)", "3 * Math.abs(l.y - r.y) / S"],
  ['reader', 'letters no larger than a hymnal\u2019s are looked for', "[.45, .57, .7, .85, 1, 1.2, 1.4].forEach(function (k)", "[.45].forEach(function (k)"],
  ['reader', 'dashes between syllables are letters', "b.dash = b.h < .34 * S && b.w > .2 * S || b.h < .28 * S;", "b.dash = false;"],
  ['reader', '\u201cGlo-ry\u201d told as one word is one', "if (r.kind === 'lyrics') L = [].concat.apply(", "if (0) L = [].concat.apply("],
  ['reader', 'a word whose note was not read is dropped', "if (!c && (r.seen || !r.ai)) c = when((t.x + t.x2) / 2); return", "return"],
  ['reader', 'chord names stay where they were said to be', "var rs = K.filter(function (r) { return r.kind !== 'playing'; })", "var rs = K.filter(function (r) { return r.kind === 'lyrics'; })"],
  ['reader', 'a line\u2019s picture is cut half way to the next', "if (c < low) { low = c; best = a + Math.round((y + k) / 2); }", ""],
  ['reader', 'how wide a word is says nothing', "cost = c + 2.4 * Math.abs(lg) + 2.5 * lg * lg + ", "cost = c + "],
  ['reader', 'a verse\u2019s number that is not printed counts as a word missed', "var gone = i < n && numbered(L[i]) ? .4 : 3.2;", "var gone = 3.2;"],
  ['reader', 'a short row beside a full one is not looked at', "best < .06 * out[0].n) break;", "best < .3 * out[0].n) break;"],
  ['reader', 'how it is played is moved as the words were, whatever', "return [x, x + drift(SY, x)]; })", "return [x + drift(SY, x), x + drift(SY, x)]; })"],
  ['reader', 'one word on a line with other things on it is not found', "to ? .25 : 1.1", "1.1"],
  ['reader', 'other things on its line count against an instruction', "if (o.cost - o.rest / len < 1.7 &&", "if (o.cost < 1.7 &&"],
  ['words', 'the lines are taken in the order they come', "const n = Number.isInteger(q.n) ? (q.n as number) - 1 : i;", "const n = i;"],
  ['words', 'a line past the end is an error', "    if (n < 0 || n >= count || !Array.isArray(q.rows)) return;\n", "    if (!Array.isArray(q.rows)) return;\n"],
  ['words', 'a place off the picture is kept', "x: Math.max(0, Math.min(1000, p.x))", "x: p.x"],
  ['words', 'an empty line in the answer is an error', "const q = (l || {}) as", "const q = l as"],
  // two pages in one photo, and the writing the words are in (gotcha 235)
  ['reader', 'the fold between two pages is never looked for', "var cut = gutter(any, nc);", "var cut = -1;"],
  ['reader', 'the staves are followed across the fold all the same', "var out = cut < 0 ? find(0, nc, 0) : find(0, cut, 0).concat(find(cut, nc, 1));", "var out = find(0, nc, 0);"],
  // (systems() has two side tests of its own; they are belt and braces --
  //  two pages' staves never share an x range -- so they have no case here.)
  ['reader', 'a staff is carried on into the facing page', "if (!n || n.side !== s.side || Math.abs(n.mid - s.mid) > near * 1.6) return;", "if (!n || Math.abs(n.mid - s.mid) > near * 1.6) return;"],
  ['reader', 'a line is cropped as far as the line on the other page', "    if (A && A.side !== SY.side) A = null; if (Z && Z.side !== SY.side) Z = null;\n", ''],
  ['reader', 'any gap at all is taken for a fold', "      if ((j - i) * CW < 6 * S) continue;\n", ''],
  ['reader', 'the widest blank band is the fold, wherever it lies', "if (w > best || (w === best && j - i > wide)) { best = w; wide = j - i; at = m; }", "if (j - i > wide) { best = w; wide = j - i; at = m; }"],
  ['reader', 'a band with music on one side only is a fold', "return at >= 0 && best > n * .2 ? at : -1;", "return at;"],
  ['reader', 'the words are read again in Chinese under them', "      if (r.kind === 'title' || chinese(L)) return;", "      if (r.kind === 'title') return;"],
  ['reader', 'a title over the music is sung', "      if (r.kind === 'title' || chinese(L)) return;", "      if (chinese(L)) return;"],
  ['reader', 'a PDF\u2019s row with no two letters together is sung', "!/[a-z]{2}|^[AIO]\\b/.test(rest.map(function (t) { return t.s; }).join(' '))", 'false'],
  ['reader', 'the facing page\u2019s hymn is written out with this one', "songs(pages, want); D = score(pages);", "D = score(pages);"],
  ['reader', 'every line begins a song of its own', "if (!cur || q.t && letters(q.t) !== letters(cur.t)) runs.push(cur = { t: q.t || (cur ? cur.t : ''), L: [] });", "if (!cur || q.t) runs.push(cur = { t: q.t || (cur ? cur.t : ''), L: [] });"],
  ['reader', 'which song was asked for is not looked at', "var w = letters(want), keep = w && runs.filter(", "var w = '', keep = w && runs.filter("],
  ['reader', 'a word over the music is a title', "return letters(w).length > 2 ? w : '';", "return w;"],
  ['reader', 'the sheet is shown as only the lines that were read', "if (!all.length) all = D.sys;", "all = D.sys;"],
  ['reader', 'a line is numbered by its place among the ones read', "l: e.B.SY.line != null ? e.B.SY.line : D.sys.indexOf(e.B.SY)", "l: D.sys.indexOf(e.B.SY)"],
  ['words', 'a title row comes back as words that are sung', "r.kind === 'playing' || r.kind === 'title' ? r.kind : 'lyrics'", "r.kind === 'playing' ? r.kind : 'lyrics'"],
  // bar lines on a leaning page (gotcha 240)
  ['reader', 'the staves must agree on the very same column', "if (Math.abs(z.x - q.x) < 1.4 * q.g && (!m", "if (Math.abs(z.x - q.x) < 0.08 * q.g && (!m"],
  ['reader', 'a column as wide as a notehead counts as a bar line', "      if (r - l + 1 > .62 * g) continue;", "      if (r - l + 1 > 6 * g) continue;"],
  ['reader', 'ink beside the column does not rule it out', "      if (Math.max(lo, hi) >= .3) continue;", "      if (Math.max(lo, hi) >= 9) continue;"],
  ['reader', 'ink on one side alone is enough to call it clear', "      if (Math.max(lo, hi) >= .3) continue;", "      if (Math.min(lo, hi) >= .3) continue;"],
  ['reader', 'a stem that carries on out of the system is a bar line', "      if (past >= .45) continue;", "      if (past >= 99) continue;"],
  ['reader', 'the side facing the next staff is asked too', "spikes(P, col.map(function (f) { return f[k]; }), s, x0, k === 0, k === n - 1)", "spikes(P, col.map(function (f) { return f[k]; }), s, x0, true, true)"],
  ['reader', 'the spikes are never matched across the staves at all', "    var SK = L.map(function (s, k) { return spikes(P,", "    var SK = []; var SKx = L.map(function (s, k) { return spikes(P,"],
  // two voices a second apart (gotcha 242)
  ['reader', 'the merged stem is never cut in two', "    unmerge(st, hd).forEach(function (s) {", "    st.forEach(function (s) {"],
  ['reader', 'a short stem is cut as readily as a long one', "      if (span <= 3 * S) { out.push(s); return; }", "      if (span <= 0) { out.push(s); return; }"],
  ['reader', 'a stem with a head at its own end is cut too', "      if (end || !mid.length) { out.push(s); return; }", "      if (!mid.length) { out.push(s); return; }"],
  ['reader', 'which head is on the left says nothing', "      if (U === D || !(U.x < D.x) || D.x - U.x < .4 * S || D.x - U.x > 1.6 * S) { out.push(s); return; }", "      if (U === D) { out.push(s); return; }"],
  ['reader', 'heads any distance apart are a side-by-side pair', "      if (D.y - U.y > 1.3 * S) { out.push(s); return; }", "      ;"],
  ['reader', 'a half too short to be a stem is cut all the same', "      if (U.y - s.y0 < 1.2 * S || s.y1 - D.y < 1.2 * S) { out.push(s); return; }", "      ;"],
  ['reader', 'the cut is made somewhere other than at the heads', "      out.push({ x: s.x, xa: s.xa, xb: s.xb, y0: s.y0, y1: U.y, sp: 1 });", "      out.push({ x: s.x, xa: s.xa, xb: s.xb, y0: s.y0, y1: s.y0 + 1, sp: 1 });"],
  ['reader', 'a stem shared with the voice beside it may not overshoot its head', "        if (over > (pair ? 2.2 : .9) * S) return null;", "        if (over > .9 * S) return null;"],
  // the metre, line after line (gotcha 244)
  ['reader', "the signature is looked for only after the clef's end", "(ks.n ? ks.x : cl.x2 || x0) - 1.2 * S), tm = timesig(T, tx, Math.round(tx + 7 * S))", "(ks.n ? ks.x : cl.x2 || x0) - .2 * S), tm = timesig(T, tx, Math.round(tx + 6 * S))"],
  ['reader', 'an unprinted change of metre costs the same whatever the line', "(i === j ? 0 : SY.seen ? 1 : 3 + 1.2 * SY.bars.length)", "(i === j ? 0 : SY.seen ? 1 : 3)"],
  ['reader', 'a change of metre costs no more than a printed one', "SY.seen ? 1 : 3 + 1.2 * SY.bars.length", "1"],
];

// --only: the cases whose words hold the text, and case 0, while one is worked on
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).toLowerCase();
if (ONLY) { const keep = CASES.filter((c, i) => !i || c[1].toLowerCase().includes(ONLY)); CASES.length = 0; keep.forEach((c) => CASES.push(c)); console.log('ONLY ' + CASES.length + ' cases: not a green suite.'); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'songsheet-mut-'));
const out = new Array(CASES.length);
const run = (i) => {
  const [which, what, a, b] = CASES[i], src = FILES[which], n = src.split(a).length - 1;
  if (n !== 1) { out[i] = ['STALE ', what + ' (anchor found ' + n + ' times)']; return Promise.resolve(); }
  const file = path.join(tmp, i + (which === 'words' ? '.ts' : '.js'));
  fs.writeFileSync(file, src.split(a).join(b));
  return new Promise((r) => execFile('node', [HARNESS, '--' + which + '=' + file, '--bail'], (e) => { out[i] = e ? ['ok    ', what] : ['MISSED', what]; r(); }));
};
(async () => {
  let at = 0;
  const lane = async () => { while (at < CASES.length) await run(at++); };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(5, os.cpus().length - 2)) }, lane));
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  out.forEach((o) => console.log('  ' + o[0] + ' ' + o[1]));
  if (out[0][0] === 'MISSED') console.log('\nCase 0 was missed: the harness is not reading --reader. None of the rest means anything.');
  const bad = out.filter((o) => o[0] !== 'ok    ').length;
  console.log('\n' + CASES.length + ' cases: ' + (CASES.length - bad) + ' caught, ' + bad + ' missed or stale');
  process.exit(bad ? 1 : 0);
})();
