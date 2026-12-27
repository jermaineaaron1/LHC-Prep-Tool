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
  ['reader', 'which line of the sheet a part is from is lost', "else q.lines.push({ t: Math.max(0, e.at - t0), l: D.sys.indexOf(e.B.SY), x: [u, w] });", ""],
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
  ['words', 'the lines are taken in the order they come', "const n = Number.isInteger(q.n) ? (q.n as number) - 1 : i;", "const n = i;"],
  ['words', 'a line past the end is an error', "    if (n < 0 || n >= count || !Array.isArray(q.rows)) return;\n", "    if (!Array.isArray(q.rows)) return;\n"],
  ['words', 'a place off the picture is kept', "x: Math.max(0, Math.min(1000, p.x))", "x: p.x"],
  ['words', 'an empty line in the answer is an error', "const q = (l || {}) as", "const q = l as"],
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
  return new Promise((r) => execFile('node', [HARNESS, '--' + which + '=' + file], (e) => { out[i] = e ? ['ok    ', what] : ['MISSED', what]; r(); }));
};
(async () => {
  let at = 0;
  const lane = async () => { while (at < CASES.length) await run(at++); };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(4, os.cpus().length - 1)) }, lane));
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  out.forEach((o) => console.log('  ' + o[0] + ' ' + o[1]));
  if (out[0][0] === 'MISSED') console.log('\nCase 0 was missed: the harness is not reading --reader. None of the rest means anything.');
  const bad = out.filter((o) => o[0] !== 'ok    ').length;
  console.log('\n' + CASES.length + ' cases: ' + (CASES.length - bad) + ' caught, ' + bad + ' missed or stale');
  process.exit(bad ? 1 : 0);
})();
