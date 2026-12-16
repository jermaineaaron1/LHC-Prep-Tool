'use strict';
// Harness: a chord chart drawn in segments is pasted as chord over words
// (gotcha 182).
//
// WHY THIS EXISTS
// The operator (2026-12-16), pasting a song from worshiptogether.com into the
// Lyrics & Chords editor on a phone, got every chord on a line of its own over
// a chunk of words: "O / Eb / come, all ye / Bbsus / faithful". That site draws
// a line as segments -- a chord, then the words under it -- and a copy gives
// one segment a line. Measured on the site (2026-12-16, desk and a 375px
// frame alike): a line of spaces starts a line with no chord at its start, a
// chord after a space starts a line on that chord, every other chord comes
// before its chunk; and the copied HTML is .chord-pro-line >
// .chord-pro-segment > .chord-pro-note + .chord-pro-lyric.
//
// The fixtures are public-domain hymns (O Come All Ye Faithful, Oakeley 1841;
// O Come O Come Emmanuel, Neale 1851) set out in that shape -- never the
// site's own songs.
//
// USAGE
//   node tools/paste-chord-chart-harness.js [path/to/Index.html] [--expect-broken]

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
if (EXPECT_BROKEN) {
  if (!fn('lhcChartFromSegments')) { console.log('--expect-broken: a chart drawn in segments is pasted as it comes, as expected.'); process.exit(0); }
  console.log('--expect-broken given, but the chart is rebuilt.'); process.exit(1);
}
if (!fn('lhcChartFromSegments')) { console.log('FAIL  lhcChartFromSegments is missing'); process.exit(1); }

// A small HTML reader for the chart's markup: elements with classes and text.
function parseHtml(html) {
  const root = { cls: [], kids: [] };
  const stack = [root];
  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m;
  while ((m = re.exec(html))) {
    if (m[4] != null) { stack[stack.length - 1].kids.push({ text: m[4].replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&') }); continue; }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const cm = /class="([^"]*)"/.exec(m[3] || '');
    const el = { cls: cm ? cm[1].split(/\s+/) : [], kids: [] };
    stack[stack.length - 1].kids.push(el);
    if (!/\/$/.test(m[3] || '') && !/^(br|img|meta)$/i.test(m[2])) stack.push(el);
  }
  const textOf = e => e.text != null ? e.text : e.kids.map(textOf).join('');
  const all = (e, out) => { (e.kids || []).forEach(k => { if (k.cls) { out.push(k); all(k, out); } }); return out; };
  const wrap = e => ({
    get textContent() { return textOf(e); },
    querySelectorAll: sel => all(e, []).filter(k => k.cls.indexOf(sel.slice(1)) >= 0).map(wrap),
    querySelector: sel => { const r = all(e, []).filter(k => k.cls.indexOf(sel.slice(1)) >= 0); return r.length ? wrap(r[0]) : null; },
  });
  return wrap(root);
}
function DOMParser() {}
DOMParser.prototype.parseFromString = function(h) { return parseHtml(h); };

const env = new Function('DOMParser', `
  var window = {};
  ${(LF.match(/var CHORD_TOKEN_RE = [^\n]*\n/) || [''])[0]}
  ${fn('lhcChordAscii')}
  ${fn('isChordToken')}
  var _LHC_SECTION_NAMES = ${(LF.match(/var _LHC_SECTION_NAMES = ([^;]*);/) || [0, '[]'])[1]};
  ${fn('lhcSectionTag')}
  ${fn('_lhcSegChord')}
  ${fn('_lhcSegRow')}
  ${fn('_lhcSegLines')}
  ${fn('lhcChartFromHtml')}
  ${fn('lhcChartFromSegments')}
  ${fn('lhcChartPaste')}
  return { seg: lhcChartFromSegments, html: lhcChartFromHtml, paste: lhcChartPaste, row: _lhcSegRow, tag: lhcSectionTag, chord: _lhcSegChord };`)(DOMParser);

// A chart as segments, and as the site's copy serialises it.
const CHART = [
  { head: 'Verse 1' },
  [['', 'O '], ['Eb', 'come, all ye '], ['Bbsus', 'faithful']],
  [['Eb', 'Joyful and tri'], ['Eb', 'um-'], ['Bb/D', 'phant']],
  [['', 'O '], ['Cm7', 'come ye, o '], ['Bb', 'come ye to '], ['F', 'Beth'], ['Bb', 'lehem']],
  [['', 'Sing, choirs of an'], ['Cm7sus', 'gels, '], ['F', 'sing in ex'], ['Bbmaj7', 'ul'], ['Eb', 'tation']],
  { head: 'Chorus' },
  [['', 'O '], ['Eb', 'come, let us a'], ['Ab', 'dore Him'], ['Eb/G', '']],
  { head: 'Verse 2' },
  [['', 'Em'], ['Cm', 'manuel shall '], ['Gm', 'come to thee']],
];
function asCopied(chart) {
  const out = [];
  chart.forEach(r => {
    if (r.head) { out.push('  '); out.push(r.head + '  '); return; }
    r.forEach((s, i) => {
      if (i === 0) out.push(s[0] ? ' ' + s[0] + ' ' : '  ');
      else out.push(s[0] + ' ');
      if (s[1] != null && s[1] !== '') out.push(s[1]);
    });
  });
  return out.join('\n');
}
function asHtml(chart) {
  return '<div class="chord-pro-disp">' + chart.map(r => r.head
    ? '<div class="chord-pro-line"><div class="chord-pro-segment"><div class="chord-pro-note">&nbsp;</div><div class="chord-pro-lyric">' + r.head + '</div></div></div>'
    : '<div class="chord-pro-line">' + r.map(s => '<div class="chord-pro-segment"><div class="chord-pro-note">' + (s[0] ? s[0] + ' ' : '&nbsp;') + '</div><div class="chord-pro-lyric">' + s[1] + '</div></div>').join('') + '</div>').join('') + '</div>';
}
// Where each chord sits: [chord, column].
function chordsAt(chordLine) { const out = []; String(chordLine || '').replace(/\S+/g, (t, i) => { out.push([t, i]); return t; }); return out; }

console.log('\n1. From the plain text a copy gives');
const copied = asCopied(CHART);
const got = env.seg(copied);
check('the shape is recognised', got != null);
const L = (got || '').split('\n');
check('section headings stay on lines of their own', ['Verse 1', 'Chorus', 'Verse 2'].every(h => L.indexOf(h) >= 0));
const at = (words) => L.indexOf(words);
const w1 = at('O come, all ye faithful');
check('a line\'s words are one line again', w1 > 0);
check('  its chords on the line over it, each over its chunk', chordsAt(L[w1 - 1]), [['Eb', 2], ['Bbsus', 15]]);
const w2 = at('Joyful and trium-phant');
check('a line starting on a chord (a chord after a space)', w2 > 0 && chordsAt(L[w2 - 1])[0][1] === 0);
check('  a word split across chords is never padded apart', chordsAt(L[w2 - 1]).map(c => c[1]), [0, 14, 17]);
check('  a long chord over a short syllable moves the next chord, not the word', (() => { const i = L.findIndex(l => /^Sing, choirs of angels, +sing in exultation$/.test(l)); const c = i > 0 ? chordsAt(L[i - 1]) : []; return c.length === 4 && c[3][0] === 'Eb' && c[3][1] > c[2][1] + 6; })());
check('a chord with no words after it stays on the line', (() => { const i = at('O come, let us adore Him'); return i > 0 && /Eb\/G$/.test(L[i - 1]); })());
const w4 = at('Emmanuel shall come to thee');
check('"Em" at the start of a line is words, not a chord', w4 > 0 && chordsAt(L[w4 - 1])[0][0] === 'Cm');
check('nothing is left as a chord over a chunk', !L.some((l, i) => env.chord(l) && L[i + 1] && /^\S{1,6} ?$/.test(L[i + 1]) && !env.chord(L[i + 1])));

console.log('\n2. From the copied HTML');
const viaHtml = env.html(asHtml(CHART));
check('the chart in segments is read from its markup', viaHtml != null);
check('  to the same lines as from its plain text', viaHtml, got);
check('HTML that is not such a chart: nothing', env.html('<p>Silent night</p>'), null);
check('the paste takes the HTML first', env.paste('garbage', asHtml(CHART)), got);

console.log('\n3. Everything else is left as it came');
const normal = 'G           D\nAmazing grace how sweet the sound\nEm          C\nThat saved a wretch like me';
check('a chord sheet of chord lines over whole lines', env.seg(normal), null);
check('words alone', env.seg('Silent night\nHoly night\nAll is calm\nAll is bright'), null);
const fewChords = 'C\nOh\nG\nyes\nAm\nwe';
check('a few short lines with chords: not enough to be sure', env.seg(fewChords), null);
check('the paste of anything else is the plain text, untouched', env.paste(normal, ''), normal);

console.log('\n4. Wired');
check('the Lyrics & Chords editor\'s tidy rebuilds it first', /function _lyrPasteTidy\(raw\) \{\n\s*\/\/[^\n]*\n\s*var _seg = typeof lhcChartFromSegments === 'function' \? lhcChartFromSegments\(raw\) : null;\n\s*if \(_seg != null\) raw = _seg;/.test(LF));
check('so does the Add Song paste and the Builder\'s song form (lhcPasteSong)', /function lhcPasteSong\(raw, opts\) \{\n\s*opts = opts \|\| \{\};\n\s*\/\/[^\n]*\n\s*if \(typeof lhcChartFromSegments === 'function'\) \{ var _seg = lhcChartFromSegments\(raw\); if \(_seg != null\) raw = _seg; \}/.test(LF));
check('the editor\'s paste reads the HTML first', /var _h = \(cd\.getData && lhcChartFromHtml\(cd\.getData\('text\/html'\)\)\) \|\| null;\n\s*_lyrPasteInsert\(_h \|\| text, _lyrSelOffsets\(richEditor\)\);/.test(LF));
check('the Add Song box\'s paste reads the HTML first', /_asmPasteHandle\(_h \|\| raw\);/.test(LF));
check('the Builder\'s song form reads the HTML first', /_lbfSongPaste\(_h \|\| raw, ta\.selectionStart, ta\.selectionEnd\);/.test(LF));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
