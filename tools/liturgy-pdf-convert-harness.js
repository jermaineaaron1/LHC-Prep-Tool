'use strict';
// Harness for a PDF liturgy read as printed (2026-12-04, gotcha 131).
//
// From the operator, a screenshot of Convert to a Liturgy App File ending in
// "Reading this liturgy took longer than the page can wait (about a minute)",
// Google's lighter model busy and the other cut off. The document, "2026 2nd
// Advent Liturgy (1).pdf", is 7 pages with every word in its text layer, and
// it was sent to Google whole with the AI asked to write every word back as
// slides. Now a PDF that has its words is read in the browser exactly, and the
// AI is asked only for the outline -- which paragraph is each heading, where
// each part starts and ends, what is a stage direction -- by number.
//
//   1. Lines from the real pdf.js capture: small capitals and a superscript
//      on one baseline, pieces in any order, bold and italic by font name.
//   2. Paragraphs: page numbers and running heads gone, wrapped lines joined,
//      short lines kept, a new paragraph for each speaker; every word kept.
//   3. Slides the size the church's are, words never changed.
//   4. The outline put together: words only from the paragraphs, what the
//      outline left out kept out, what it forgot never dropped.
//   5. The wiring: a PDF goes this way, a scan goes whole, readings in
//      capitals are recognised, no lookbehind.
//   6. The server: an outline mode that writes no words and fetches nothing.
//
// USAGE
//   node tools/liturgy-pdf-convert-harness.js
//   node tools/liturgy-pdf-convert-harness.js <Index.html> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const ROUTE = path.join(__dirname, '..', 'app', 'api', 'parse-liturgy', 'route.ts');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const RSRC = fs.existsSync(ROUTE) ? fs.readFileSync(ROUTE, 'utf8') : '';
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent2-liturgy.pdfjs.json'), 'utf8'));

function extractFrom(text, startRe) {
  const ls = text.split('\n');
  const startIdx = ls.findIndex(l => startRe.test(l));
  if (startIdx < 0) throw new Error('not found: ' + startRe);
  let depth = 0, started = false, out = [];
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
const line = re => { const m = SRC.match(re); return m ? m[0] : ''; };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
const none = () => { throw new Error('missing'); };
const safe = f => { try { return f(); } catch (e) { return undefined; } };

const CONSTS = [/  var CV_PDF_MIN_LETTERS = [^\n]*;/, /  var CV_SLIDE_MAX = [^\n]*;/, /  var CV_SLIDE_LINES = [^\n]*;/,
  /  var CV_PDF_SPEAKER = [^\n]*;/, /  var CV_BOOKS = [^\n]*;/].map(line);
const NAMES = ['_cvPdfLines', '_cvPdfWrapped', '_cvPdfParas', '_cvParaMark', '_cvPieces', '_cvPackSlides', '_cvFromOutline', '_cvBook', '_cvRefOf'];
let L = {};
try {
  const bodies = NAMES.map(fn);
  const have = NAMES.filter((n, i) => bodies[i]);
  L = new Function(CONSTS.filter(Boolean).join('\n') + '\n' + bodies.filter(Boolean).join('\n') +
    '\nreturn {' + have.map(n => n + ': ' + n).join(', ') + '};')();
} catch (e) { console.log('  (could not build the functions: ' + e.message + ')'); }
const F = name => (typeof L[name] === 'function' ? L[name] : none);

const ITEMS = FX.items.map(a => ({ page: a[0], str: a[1], x: a[2], y: a[3], w: a[4], font: a[5], size: a[6] }));
const lines = safe(() => F('_cvPdfLines')(ITEMS, FX.fonts)) || [];
const paras = safe(() => F('_cvPdfParas')(lines)) || [];
const words = s => String(s || '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

// ── 1. Lines ─────────────────────────────────────────────────────────────
console.log('\n1. Lines from the real capture');
const texts = lines.map(l => l.text);
check('small capitals on one baseline are one line: "2ND ADVENT LITURGY"', texts[0] === '2ND ADVENT LITURGY', texts[0]);
check('"GATHERING" is one word, not "G ATHERING"', texts.includes('GATHERING'));
check('a heading in small capitals keeps its spaces: "BRIEF ORDER FOR CONFESSION & FORGIVENESS"', texts.includes('BRIEF ORDER FOR CONFESSION & FORGIVENESS'));
check('a superscript joins its line: "MEAL (1ST AND 3RD SUNDAYS ONLY)"', texts.includes('MEAL (1ST AND 3RD SUNDAYS ONLY)'));
check('a reference in small capitals: "ISAIAH 11:1–10"', texts.includes('ISAIAH 11:1–10'));
check('pieces of one line in two fonts are one line: "L: This candle reminds us of peace..."', texts.some(t => /^L: This candle reminds us of peace\./.test(t)));
const amen = lines.find(l => l.text === 'C: Amen.');
const stand = lines.find(l => l.text === 'Stand');
const rubric = lines.find(l => /^Silence for reflection/.test(l.text));
const plainP = lines.find(l => /^P: In the name of the Father/.test(l.text));
check('bold from the font\'s name (Cambria-Bold): the people\'s "C: Amen."', !!amen && amen.b === true && amen.i === false);
check('bold italic (Cambria-BoldItalic): "Stand"', !!stand && stand.b && stand.i);
check('italic (Cambria-Italic): a rubric', !!rubric && rubric.i && !rubric.b);
check('a plain line is neither', !!plainP && !plainP.b && !plainP.i);
const shuffled = ITEMS.slice().sort((a, b) => ((a.x * 7 + a.y * 13) % 17) - ((b.x * 7 + b.y * 13) % 17));
const again = safe(() => F('_cvPdfLines')(shuffled, FX.fonts)) || [];
check('items in any order give the same lines (pdf.js does not promise reading order)', again.length === lines.length && again.every((l, i) => l.text === lines[i].text));

// ── 2. Paragraphs ────────────────────────────────────────────────────────
console.log('\n2. Paragraphs');
check('172 paragraphs from the 7 pages', paras.length === 172, String(paras.length));
check('no page number is a paragraph', !paras.some(p => /^\d{1,3}$/.test(p.text)));
const pText = paras.map(p => p.text);
check('a prayer wrapped over four lines is one paragraph, word for word',
  pText.includes('P: Almighty God, to whom all hearts are open, all desires known, and from whom no secrets are hid: Cleanse the thoughts of our hearts by the inspiration of your Holy Spirit, that we may perfectly love you and worthily magnify your holy name, through Jesus Christ our Lord.'));
check('a first line indented joins the lines under it (a rubric)', pText.some(t => /^The minister leads the congregation in the invocation\. The sign of the cross may be made by all/.test(t)));
check('the creed\'s short lines stay lines of their own', ['For us and for our salvation', 'he came down from heaven:', 'by the power of the Holy Spirit'].every(t => pText.includes(t)));
check('a hymn\'s lines stay lines of their own', ['Thou didst leave Thy throne and Thy kingly crown,', 'When Thou camest to earth for me;'].every(t => pText.includes(t)));
check('"and leads his people..." joins the canticle it wrapped from ("and" did not fit, though it nearly did)',
  pText.some(t => /He re-calls his promises and leads his people forth/.test(t)));
check('the people\'s bold "C: Amen" is not joined to the minister\'s plain line', pText.includes('C: Amen') && pText.includes('C: Amen.'));
check('a new speaker starts a new paragraph (no paragraph holds "C:" after its start)', !paras.some(p => / (L|P|C|A): [A-Z]/.test(p.text.slice(3))));
check('space above a paragraph is marked ("GATHERING", "Kneel/Sit")', (paras[1] || {}).gap === true && (paras.find(p => p.text === 'Kneel/Sit') || {}).gap === true);
check('lines a paragraph apart with less space are not (the Congregational Response, 22pt apart)',
  (paras.find(p => /^C: May the light of Christ/.test(p.text)) || {}).gap === false);
const srcWords = [].concat(...lines.filter(l => !/^\d{1,3}$/.test(l.text)).map(l => words(l.text)));
const paraWords = [].concat(...paras.map(p => words(p.text)));
check('every word of the PDF is kept, in order (page numbers aside)', srcWords.length > 1500 && srcWords.join(' ') === paraWords.join(' '),
  srcWords.length + ' words in the PDF, ' + paraWords.length + ' in the paragraphs');
check('a paragraph is marked for the AI by how it is set', !!safe(() => F('_cvParaMark')({ text: 'C: Amen.', b: true, i: false }) === '[B] C: Amen.' &&
  F('_cvParaMark')({ text: 'Stand', b: true, i: true }) === '[BI] Stand' && F('_cvParaMark')({ text: 'x', b: false, i: false }) === 'x'));
// A speaker straight under a line that runs to the margin, in the same type:
// only the name before its colon keeps the two apart.
const spk = safe(() => F('_cvPdfParas')([
  { page: 1, text: 'P: Lord God, we come before you with thankful hearts and ask that you hear us now as', x: 90, end: 519, y: 700, size: 12, b: false, i: false },
  { page: 1, text: 'we pray for all people.', x: 90, end: 205, y: 686, size: 12, b: false, i: false },
  { page: 1, text: 'P: Merciful Father, receive the prayers of your people and keep us in your grace all', x: 90, end: 518, y: 672, size: 12, b: false, i: false },
  { page: 1, text: 'A: Amen.', x: 90, end: 135, y: 658, size: 12, b: false, i: false },
  { page: 1, text: 'P: Into your hands, O Lord, we commend all for whom we pray, trusting in your mercy all', x: 90, end: 520, y: 644, size: 12, b: false, i: false },
  { page: 1, text: 'men and women: all who call upon your name.', x: 90, end: 300, y: 630, size: 12, b: false, i: false }])) || [];
check('a new speaker under a full line starts a paragraph; a wrapped line beginning "men and women:" is not the speaker "Men:"',
  spk.length === 4 && spk[2].text === 'A: Amen.' && /trusting in your mercy all men and women: all who call/.test(spk[3].text), JSON.stringify(spk.map(p => p.text)));
// Running heads: the same line at the same place on most pages goes; the same
// words in the body stay.
const withHead = [];
for (let pg = 1; pg <= 4; pg++) {
  withHead.push({ page: pg, text: 'Luther House Chapel', x: 90, end: 190, y: 760, size: 10, b: false, i: false });
  withHead.push({ page: pg, text: 'P: The Lord be with you.', x: 90, end: 200, y: 700, size: 12, b: false, i: false });
  withHead.push({ page: pg, text: 'Luther House Chapel', x: 90, end: 190, y: 680, size: 12, b: true, i: false });
  withHead.push({ page: pg, text: String(pg), x: 300, end: 306, y: 30, size: 12, b: false, i: false });
}
const hp = safe(() => F('_cvPdfParas')(withHead)) || [];
check('a running head on every page is left out; the same words in the body stay',
  hp.filter(p => p.text === 'Luther House Chapel').length === 4 && hp.length === 8, JSON.stringify(hp.map(p => p.text)));

// ── 3. Slides ────────────────────────────────────────────────────────────
console.log('\n3. Slides');
const MAX = Number((CONSTS[1].match(/= (\d+)/) || [])[1]) || 150;
check('a slide holds about what the church\'s do (150 characters; theirs are 83 at the median, 133 at p90)', MAX === 150);
const long = (paras.find(p => /^C: we confess that we are in bondage/.test(p.text)) || { text: '' }).text;
const pcs = safe(() => F('_cvPieces')(long, MAX)) || [];
check('a long paragraph is cut at its sentences, every piece within a slide', pcs.length >= 4 && pcs.every(x => x.length <= MAX), JSON.stringify(pcs));
check('cutting changes no word', words(pcs.join(' ')).join(' ') === words(long).join(' '));
const prayer = 'L: We give you thanks, almighty God, that you have refreshed us through the healing power of this gift of life; and we pray that in your mercy you would strengthen us, through this gift, in faith toward you and in fervent love toward one another; for the sake of Jesus Christ our Lord.';
const pp = safe(() => F('_cvPieces')(prayer, MAX)) || [];
check('one long sentence is cut into even pieces at its commas, none left over a slide', pp.length === 3 && pp.every(x => x.length <= MAX && x.length > 60), JSON.stringify(pp.map(x => x.length)));
check('a piece is cut after its comma or semicolon, never inside a word', pp.slice(0, -1).every(x => /[,;:]$/.test(x)));
const slides = safe(() => F('_cvPackSlides')([
  { text: 'P: In the name of the Father, and of the + Son, and of the Holy Spirit.', gap: true },
  { text: 'C: Amen.', gap: false },
  { text: 'P: The Lord be with you.', gap: true },
  { text: 'C: And also with you.', gap: false }])) || [];
check('lines without space between them share a slide; space above starts the next',
  slides.length === 2 && slides[0] === 'P: In the name of the Father, and of the + Son, and of the Holy Spirit.\nC: Amen.', JSON.stringify(slides));
const creed = paras.slice(paras.findIndex(p => p.text === 'For us and for our salvation'), paras.findIndex(p => p.text === 'and his kingdom will have no end.') + 1);
const cs = safe(() => F('_cvPackSlides')(creed)) || [];
check('short lines stay lines on a slide, at most four to one', cs.length >= 3 && cs.every(s => s.split('\n').length <= 4) && cs[0].split('\n')[0] === 'For us and for our salvation', JSON.stringify(cs));
check('packing changes no word', words(cs.join(' ')).join(' ') === words(creed.map(p => p.text).join(' ')).join(' '));

// ── 4. The outline put together ──────────────────────────────────────────
console.log('\n4. The outline put together');
const P = n => paras.findIndex(p => (n === 'C:' ? p.text === n : p.text.indexOf(n) === 0)) + 1;
const outline = {
  title: '2nd Advent Liturgy',
  sections: [
    { title: 'Gathering', at: 2, parts: [
      { kind: 'liturgy', title: 'Invocation', from: P('P: In the name of the Father'), to: P('P: In the name of the Father') + 1 },
      { kind: 'song', title: 'Thou Didst Leave Thy Throne', from: P('C:'), to: P('C:') + 2 } ] },
    { title: 'Word', at: P('WORD'), parts: [
      { kind: 'reading', title: 'Isaiah 11:1-10', from: P('ISAIAH'), to: P('ISAIAH') },
      { kind: 'liturgy', title: 'Nicene Creed', from: P('C: We believe in one God'), to: P('C: We believe in one God') + 3 },
      { kind: 'liturgy', title: 'Twice', from: P('C: We believe in one God'), to: P('C: We believe in one God') + 1 },
      { kind: 'oops', title: 'Bad numbers', from: 9999, to: -3 } ] } ],
  omit: [1, 3, 4, 9999]
};
const res = safe(() => F('_cvFromOutline')(paras, outline)) || { sections: [] };
const gat = res.sections.find(s => s.title === 'Gathering') || { parts: [] };
const inv = gat.parts.find(p => p.title === 'Invocation');
check('a part\'s slides are its paragraphs\' words, exactly', !!inv && inv.slides[0] === 'P: In the name of the Father, and of the + Son, and of the Holy Spirit.\nC: Amen.', inv && JSON.stringify(inv.slides[0]));
check('a heading paragraph is not words', !res.sections.some(s => s.parts.some(p => p.slides.some(t => /^GATHERING$/m.test(t)))));
check('a paragraph the outline leaves out stays out ("Stand", the rubric)', !JSON.stringify(gat).includes('Stand') && !JSON.stringify(res).includes('The minister leads the congregation'));
const song = gat.parts.find(p => p.kind === 'song');
check('a song has no slides: its words are the Songbook\'s', !!song && song.slides.length === 0);
const after = gat.parts[gat.parts.indexOf(song) + 1];
check('words the outline put nowhere are never dropped: after a song they are a part of their own', !!after && after.kind === 'liturgy' && /Thy holy nativity/.test(after.slides.join(' ')));
const between = gat.parts.find(p => p.title === 'Invocation');
check('words the outline forgot after a liturgy part join it (the Confession after the Invocation)', !!between && /Almighty God, to whom all hearts are open/.test(between.slides.join(' ')));
const word = res.sections.find(s => s.title === 'Word') || { parts: [] };
const twice = word.parts.find(p => p.title === 'Twice');
check('a paragraph two parts claim goes to the first only', !twice && (word.parts.find(p => p.title === 'Nicene Creed') || { slides: [] }).slides.length > 0);
check('a reading keeps its reference and no slides', (word.parts.find(p => p.kind === 'reading') || {}).title === 'Isaiah 11:1-10');
check('numbers outside the paragraphs are ignored, and an unknown kind is liturgy', !JSON.stringify(res).includes('Bad numbers') && !word.parts.some(p => p.kind === 'oops'));
const allSlides = [].concat(...res.sections.map(s => [].concat(...s.parts.map(p => p.slides))));
const sw = words(allSlides.join(' '));
check('every word on a slide is the PDF\'s', sw.every(w => paraWords.includes(w)));
const lead = safe(() => F('_cvFromOutline')([{ text: 'Advent Liturgy', gap: true }, { text: 'Welcome to worship.', gap: true }, { text: 'Gathering', gap: true }, { text: 'P: Grace to you.', gap: true }],
  { title: 'Advent Liturgy', sections: [{ title: 'Gathering', at: 3, parts: [{ kind: 'liturgy', title: 'Greeting', from: 4, to: 4 }] }], omit: [] })) || { sections: [] };
check('words before the first heading are kept as a section of their own; the title alone is not',
  lead.sections.length === 2 && lead.sections[0].title === 'Before the first heading' && lead.sections[0].parts[0].slides[0] === 'Welcome to worship.', JSON.stringify(lead.sections));
const gapped = safe(() => F('_cvFromOutline')([{ text: 'Prayers', gap: true }, { text: 'P: Let us pray.', gap: true }, { text: 'After each petition:', gap: true }, { text: 'P: Lord, in your mercy,', gap: false }, { text: 'C: hear our prayer.', gap: false }],
  { sections: [{ title: 'Prayers', at: 1, parts: [{ kind: 'liturgy', title: 'Prayers', from: 2, to: 5 }] }], omit: [3] })) || { sections: [] };
const gp = ((gapped.sections[0] || {}).parts || [])[0] || { slides: [] };
check('a rubric left out between two lines starts a new slide (a new moment in the service)', gp.slides.length === 2 && gp.slides[1] === 'P: Lord, in your mercy,\nC: hear our prayer.', JSON.stringify(gp.slides));

// ── 5. The wiring ────────────────────────────────────────────────────────
console.log('\n5. The wiring');
const conv = fn('spConvert'), read = fn('_cvRead'), draw = fn('_cvDraw');
check('a PDF is read as printed', /ext === 'pdf' \? 'pdf' : 'ai'/.test(conv));
check('its paragraphs are sent, not the file', /cv\.how === 'pdf'[\s\S]{0,900}_cvAsk\(\{ paras: paras\.map\(_cvParaMark\) \}\)/.test(read));
check('and the answer is put together from them', /\.then\(function\(j\) \{ return _cvFromOutline\(paras, j\); \}\)/.test(read));
check('a scan, with too few letters to copy, goes to the AI whole', /rd\.letters < Math\.max\(CV_PDF_MIN_LETTERS, 60 \* \(rd\.pages \|\| 1\)\)[\s\S]{0,120}cv\.how = 'ai'; cv\.scan = true;[\s\S]{0,80}_cvAsk\(\{ url: cv\.url \}\)/.test(read));
check('the PDF is read with the font names (getOperatorList loads them)', /getOperatorList\(\)/.test(fn('_cvPdfRead')) && /pg\.commonObjs\.get\(f\)/.test(fn('_cvPdfRead')));
check('the window says the words are the PDF\'s, and offers the whole-PDF reading', /copied from the PDF exactly as printed/.test(draw) && /LiturgyModule\.cvHow\(\\'ai\\'\)">Let the AI read the whole PDF instead/.test(draw));
check('a reference in capitals is a reference', safe(() => F('_cvRefOf')('ISAIAH 11:1–10')) === 'Isaiah 11:1-10' && safe(() => F('_cvRefOf')('PSALM 72: 1-7, 18-19')) === 'Psalm 72:1-7, 18-19');
check('"The Gospel is announced - LUKE 3:7-14"', safe(() => F('_cvRefOf')('The Gospel is announced - LUKE 3:7–14')) === 'Luke 3:7-14');
check('"III JOHN 1:2" keeps its number', safe(() => F('_cvRefOf')('III JOHN 1:2')) === '3 John 1:2');
const NEW = NAMES.slice(0, 7).map(fn).join('\n');
check('no regex lookbehind in the new code (Safari before 16.4 refuses the whole script, gotcha 71)', NEW.length > 1000 && !/\(\?<[=!]/.test(NEW));

// ── 6. The server ────────────────────────────────────────────────────────
console.log('\n6. The server');
const schema = (RSRC.match(/const OUTLINE_SCHEMA = \{[\s\S]*?\n\};/) || [''])[0];
check('the outline asks for numbers: at, from, to, omit', /at: \{ type: Type\.INTEGER/.test(schema) && /from: \{ type: Type\.INTEGER/.test(schema) && /omit: \{/.test(schema));
check('and never for the words (no slides in it)', schema.length > 500 && !/slides/.test(schema));
check('the AI is told not to copy any words', /do NOT copy, ' \+\s*'retype or return any of them/.test(RSRC));
check('paragraphs are checked before anything is asked', /list\.length > MAX_PARAS \|\| total > MAX_PARA_CHARS \|\| !list\.every\(\(p\) => typeof p === 'string'\)/.test(RSRC));
const outlineBranch = (RSRC.match(/if \(outline\) \{\n?\r?\n?\s*const list = paras as string\[\];[\s\S]*?\} else \{/) || [''])[0];
check('the outline fetches nothing (the storage check is for a url)', outlineBranch.length > 50 && !/fetch\(/.test(outlineBranch));
check('the schema is chosen by the mode', /responseSchema: outline \? OUTLINE_SCHEMA : LITURGY_SCHEMA/.test(RSRC));
check('the answer is numbers checked against the paragraphs, marked as an outline', /const num = \(v: unknown\) => \{ const k = Math\.round\(Number\(v\)\); return k >= 1 && k <= n \? k : null; \};/.test(RSRC) &&
  /NextResponse\.json\(\{ outline: true, title:/.test(RSRC));

// ── 7. A slow model ──────────────────────────────────────────────────────
// Live, 2026-12-04, the first Convert after the outline went in: the lighter
// model answered "high demand" (503) and the main model, asked next, ran 53s
// without finishing. Measured on a preview the same hour: the lighter model
// wrote this outline in 3-4s five times out of five; the main model wrote about
// 20 tokens a second and never finished it, at any thinking setting. So an
// outline's try is cut short, and a try cut short goes on to the other model
// and round again, as a busy one does -- a whole liturgy's try still runs to
// the deadline, where a long wait means a long answer being written.
(async () => {
  console.log('\n7. A slow model');
  const RETRY = path.join(__dirname, '..', 'app', 'api', '_lib', 'aiRetry.ts');
  let R = null;
  try {
    const ts = require('typescript');
    const js = ts.transpileModule(fs.readFileSync(RETRY, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', js)(mod, mod.exports, require);
    R = mod.exports;
  } catch (e) { console.log('  (aiRetry.ts could not be compiled: ' + e.message + ')'); }
  const lit = re => { const m = RSRC.match(re); try { return m ? new Function('return ' + m[1])() : null; } catch (e) { return null; } };
  const TRY = lit(/const OUTLINE_TRY_MS = (\d+);/), OPTS = lit(/const OUTLINE_RETRY = (\{[^;]*\});/);
  const DEADLINE = lit(/const DEADLINE_MS = (\d+);/), MIN_TRY = lit(/const MIN_TRY_MS = (\d+);/);
  check('an outline\'s try has a limit of its own, well inside the deadline', typeof TRY === 'number' && TRY >= 8000 && TRY <= 20000 && TRY < DEADLINE, String(TRY));
  check('a try cut short goes on to the other model, round again, for an outline only',
    !!OPTS && OPTS.cutOffIsBusy === true && OPTS.rounds >= 4 &&
    /const tryMs = outline \? OUTLINE_TRY_MS : DEADLINE_MS;/.test(RSRC) &&
    /AbortSignal\.timeout\(Math\.max\(1000, Math\.min\(left\(\), tryMs\)\)\)/.test(RSRC) &&
    /\{ budgetMs: left\(\) - MIN_TRY_MS, \.\.\.\(outline \? OUTLINE_RETRY : \{\}\) \}/.test(RSRC));
  if (R && R.withBusyRetry) {
    const BUSY = Object.assign(new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'), { status: 503 });
    const CUT = Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    // Each model's answers in turn, the clock moved as long as each took: a
    // busy answer 0.7s, a try cut short the outline's limit, an answer 3.5s.
    const run = async (said, opts) => {
      const calls = [], waits = [];
      let t = 0;
      const out = await R.withBusyRetry(['lite', 'flash'], async (model) => {
        calls.push(model);
        const a = said[model].length > 1 ? said[model].shift() : said[model][0];
        if (a === CUT) { t += TRY || 15000; throw CUT; }
        if (a instanceof Error) { t += 700; throw a; }
        t += 3500;
        return a;
      }, Object.assign({ sleep: async (ms) => { waits.push(ms); t += ms; }, now: () => t }, opts)).then(v => v, e => ({ err: e }));
      return { out, calls, waits, t };
    };
    const budget = (DEADLINE || 54000) - (MIN_TRY || 8000);
    let r = await run({ lite: [BUSY, 'outline'], flash: [CUT] }, Object.assign({ budgetMs: budget }, OPTS));
    check('the lighter model busy, the main one too slow: the lighter one is asked again, and answers',
      r.out.model === 'lite' && r.out.value === 'outline' && r.calls.join() === 'lite,flash,lite' && r.waits.length === 1, r.calls.join() + ' ' + JSON.stringify(r.out.err && r.out.err.reasons));
    r = await run({ lite: [BUSY, BUSY, 'outline'], flash: [CUT] }, Object.assign({ budgetMs: budget }, OPTS));
    check('...on its third try too, inside the deadline (the main model never answering)',
      r.out.model === 'lite' && r.calls.filter(m => m === 'lite').length === 3 && r.t <= (DEADLINE || 54000), r.calls.join() + ' at ' + r.t + 'ms');
    r = await run({ lite: [CUT], flash: [CUT] }, Object.assign({ budgetMs: budget }, OPTS));
    check('every try too slow: "too slow" in the end, with what each said, no try started past the budget',
      r.out.err && r.out.err.busy === true && r.out.err.slow === true && r.calls.length >= 3 &&
      (r.out.err.reasons || []).every(x => /no answer in time/.test(x)) && r.t - (TRY || 15000) <= budget,
      r.calls.join() + ' ' + JSON.stringify(r.out.err && r.out.err.reasons));
    r = await run({ lite: [BUSY], flash: [BUSY] }, Object.assign({ budgetMs: budget }, OPTS));
    check('busy every time is still "busy", not "too slow"', r.out.err && r.out.err.busy === true && r.out.err.slow === false);
    r = await run({ lite: [CUT], flash: ['liturgy'] }, { budgetMs: budget });
    check('a whole liturgy cut off still ends the run (a long answer was being written)',
      r.out.err && r.out.err.slow === true && r.calls.join() === 'lite');
  } else check('the retry is there', false);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) { console.log(fail > 0 ? '(expected failures: OK)' : 'expected failures but none'); process.exit(fail > 0 ? 0 : 1); }
  process.exit(fail ? 1 : 0);
})();
