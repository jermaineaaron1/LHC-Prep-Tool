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
//      outline left out kept out, what it forgot never dropped -- each part a
//      section of its own, the instructions its note (2026-12-04).
//   4b. The three outlines Google gave on a preview, with the library's own
//      hymn: the Pastor's line kept, the blue instructions notes, the hymn in
//      its place with the two verses printed, the places for hymns kept.
//   4c. A hymn's verses, and a song the library lacks.
//   4d. A hymn the outline left inside a part of words.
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
  /  var CV_PDF_SPEAKER = [^\n]*;/, /  var CV_BOOKS = [^\n]*;/, /  var CV_PLACE = [^\n]*;/, /  var CV_READ_SEC = [^\n]*;/].map(line);
const NAMES = ['_cvPdfLines', '_cvPdfWrapped', '_cvPdfParas', '_cvParaMark', '_cvPieces', '_cvPackSlides', '_cvFromOutline', '_cvBook', '_cvRefOf',
  '_cvPlaceName', '_cvWordKey', '_cvSongPrinted', '_cvPrintedLyrics', '_cvSongVerses', '_cvSongByWords', '_cvSongPart', '_cvSongId', '_cvSongOf'];
// The page's own section-label reader and chord test, at the top level of the
// page (window.lhcSectionTag; isChordLineGlobal over its chord chain).
const topFn = n => { try { return extractFrom(SRC, new RegExp('^function ' + n + '\\s*\\(')); } catch (e) { return ''; } };
const GLOBALS = [(SRC.match(/^var _LHC_SECTION_NAMES = \{[\s\S]*?\};/m) || [''])[0], (SRC.match(/^var CHORD_TOKEN_RE = [^\n]*/m) || [''])[0],
  topFn('lhcChordAscii'), topFn('isChordToken'), topFn('isChordLineGlobal'), topFn('lhcSectionTag'),
  'window.lhcSectionTag = typeof lhcSectionTag === "function" ? lhcSectionTag : undefined;'].join('\n');
let L = {};
try {
  const bodies = NAMES.map(fn);
  const have = NAMES.filter((n, i) => bodies[i]);
  L = new Function('window', GLOBALS + '\n' + CONSTS.filter(Boolean).join('\n') + '\n' + bodies.filter(Boolean).join('\n') +
    '\nreturn {' + have.map(n => n + ': ' + n).concat(['isChord: typeof isChordLineGlobal === "function" ? isChordLineGlobal : null']).join(', ') + '};')({});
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
const secOf = t => res.sections.find(s => s.title === t) || { parts: [], notes: '' };
const all = [].concat(...res.sections.map(s => s.parts));
// Each part a section of its own (the operator chose it, 2026-12-04).
check('each part is a section of its own; a heading over several is not a section',
  ['Invocation', 'Thou Didst Leave Thy Throne', 'Isaiah 11:1-10', 'Nicene Creed'].every(t => res.sections.some(s => s.title === t)) &&
  !res.sections.some(s => s.title === 'Word') && res.sections.indexOf(secOf('Gathering')) !== 0 && res.sections.every(s => s.parts.length <= 1), res.sections.map(s => s.title).join(' | '));
const inv = secOf('Invocation').parts[0];
check('a part\'s slides are its paragraphs\' words, exactly', !!inv && inv.slides[0] === 'P: In the name of the Father, and of the + Son, and of the Holy Spirit.\nC: Amen.', inv && JSON.stringify(inv.slides[0]));
check('a heading paragraph is not words', !all.some(p => p.slides.some(t => /^GATHERING$/m.test(t))));
check('a paragraph the outline leaves out is never on a slide ("Stand", the rubric)', !!inv && !inv.slides.some(t => /^Stand$/m.test(t)) && !all.some(p => p.slides.some(t => /The minister leads the congregation/.test(t))));
check('...it is the note of the section it leads into, after the heading over it',
  /^GATHERING\nStand\nThe minister leads the congregation in the invocation/.test(secOf('Invocation').notes), JSON.stringify(secOf('Invocation').notes));
const songSec = secOf('Thou Didst Leave Thy Throne'), song = songSec.parts[0];
check('a song has no slides: its words are the Songbook\'s; its printed lines go with it', !!song && song.kind === 'song' && song.slides.length === 0 &&
  (song.lines || []).indexOf('VERSE 1:') !== -1, song && JSON.stringify(song.lines));
const after = res.sections[res.sections.indexOf(songSec) + 1] || { parts: [] };
check('words the outline put nowhere are never dropped: after a song they are a section of their own', (after.parts[0] || {}).kind === 'liturgy' && /Thy holy nativity/.test(after.parts[0].slides.join(' ')));
check('words the outline forgot after a liturgy part join it (the Confession after the Invocation)', !!inv && /Almighty God, to whom all hearts are open/.test(inv.slides.join(' ')));
check('a paragraph two parts claim goes to the first only', !res.sections.some(s => s.title === 'Twice') && (secOf('Nicene Creed').parts[0] || { slides: [] }).slides.length > 0);
check('a reading keeps its reference and no slides', (secOf('Isaiah 11:1-10').parts[0] || {}).kind === 'reading' && secOf('Isaiah 11:1-10').parts[0].slides.length === 0);
check('numbers outside the paragraphs are ignored, and an unknown kind is liturgy', !JSON.stringify(res).includes('Bad numbers') && !all.some(p => p.kind === 'oops'));
const allSlides = [].concat(...res.sections.map(s => [].concat(...s.parts.map(p => p.slides))));
const sw = words(allSlides.join(' '));
check('every word on a slide is the PDF\'s', sw.every(w => paraWords.includes(w)));
const lead = safe(() => F('_cvFromOutline')([{ text: 'Advent Liturgy', gap: true }, { text: 'Welcome to worship.', gap: true }, { text: 'Gathering', gap: true }, { text: 'P: Grace to you.', gap: true }],
  { title: 'Advent Liturgy', sections: [{ title: 'Gathering', at: 3, parts: [{ kind: 'liturgy', title: 'Greeting', from: 4, to: 4 }] }], omit: [] })) || { sections: [] };
check('words before the first heading are kept as a section of their own; the title alone is not; the heading is the next one\'s note',
  lead.sections.length === 2 && lead.sections[0].title === 'Before the first heading' && lead.sections[0].parts[0].slides[0] === 'Welcome to worship.' &&
  lead.sections[1].title === 'Greeting' && lead.sections[1].notes === 'Gathering', JSON.stringify(lead.sections));
const gapped = safe(() => F('_cvFromOutline')([{ text: 'Prayers', gap: true }, { text: 'P: Let us pray.', gap: true }, { text: 'After each petition:', gap: true }, { text: 'P: Lord, in your mercy,', gap: false }, { text: 'C: hear our prayer.', gap: false }],
  { sections: [{ title: 'Prayers', at: 1, parts: [{ kind: 'liturgy', title: 'Prayers', from: 2, to: 5 }] }], omit: [3] })) || { sections: [] };
const gp = ((gapped.sections[0] || {}).parts || [])[0] || { slides: [] };
check('a rubric left out between two lines starts a new slide (a new moment in the service), and is the note',
  gp.slides.length === 2 && gp.slides[1] === 'P: Lord, in your mercy,\nC: hear our prayer.' && (gapped.sections[0] || {}).notes === 'After each petition:', JSON.stringify(gapped.sections));

// ── 4b. The 2nd Advent liturgy, as Google outlined it ────────────────────
// Live, 2026-12-04, after the outline went in: "some parts omitted. Such as
// the Pastors part in between those blue wordings ... the worship team should
// be able to see it [the instructions] ... the song, Thou Didst Leave Thy
// Throne song is completely omitted where the liturgy has included just 2
// verses". Three outlines Google gave for this PDF on a preview the same day,
// and the song library's own hymn (four verses).
console.log('\n4b. The 2nd Advent liturgy, as Google outlined it');
const HYMN = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'thou-didst-leave-thy-throne.json'), 'utf8'));
[1, 2, 3].forEach(k => {
  const o = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent2-outline-' + k + '.json'), 'utf8'));
  const r = safe(() => F('_cvFromOutline')(paras, o)) || { sections: [] };
  const S = r.sections, find = re => S.findIndex(s => re.test(s.title)), slides = [].concat(...S.map(s => [].concat(...s.parts.map(p => p.slides))));
  const w = find(/Advent Wreath/), h = find(/Thou Didst Leave/), cr = find(/^Congregational Response$/);
  const wr = S[w] || { parts: [], notes: '' };
  check(k + ': the Pastor\'s "P: In this season of preparation..." is kept, first in the lighting of the wreath (Google left it out)',
    /^P: In this season of preparation/.test(((wr.parts[0] || {}).slides || [])[0] || '') && o.omit.indexOf(20) !== -1);
  check(k + ': the blue instructions around it are the wreath\'s note, never a slide',
    /The advent wreath developed/.test(wr.notes) && /The Leader explains the candle/.test(wr.notes) &&
    !slides.some(t => /The advent wreath developed|The Leader explains the candle|^Stand$|^Kneel\/Sit$/m.test(t)));
  const hp = ((S[h] || {}).parts || [])[0] || {};
  const sp = safe(() => F('_cvSongPart')(hp, [HYMN], L.isChord)) || {};
  check(k + ': the hymn is in its place, after the wreath and before the Congregational Response, from the song library',
    w >= 0 && h === w + 1 && cr === h + 1 && sp.kind === 'song' && sp.songId === HYMN.id, [w, h, cr, sp.songId].join());
  check(k + ': it keeps the two verses the liturgy prints, each with its chorus, chords and all',
    JSON.stringify(sp.verses) === '["Verse 1","Verse 2"]' && /^\[Verse 1\]\nD {11}A7/.test(sp.lyrics || '') && /Heaven’s arches rang/.test(sp.lyrics || '') &&
    (sp.lyrics.match(/O come to my heart, Lord Jesus/g) || []).length === 2 && !/\[Verse 3\]|Thou camest, O Lord, with the living word/.test(sp.lyrics), JSON.stringify(sp.verses));
  const place = t => S.find(s => s.title === t && s.place && !s.parts.length);
  check(k + ': the places the order prints for a hymn or the sermon are sections, in order, with nothing in them yet',
    ['Opening Hymn', 'Hymn of Preparation', 'The Sermon', 'Hymn of Response', 'Hymn'].every(place) &&
    S.indexOf(place('The Sermon')) > find(/^Gospel Response$/) && S.indexOf(place('The Sermon')) < find(/Nicene Creed/));
  check(k + ': a heading over several parts is the note of the first ("GATHERING", "MEAL (1ST AND 3RD SUNDAYS ONLY)")',
    /^GATHERING\n/.test((S[find(/^Invocation$/)] || {}).notes || '') && /^MEAL \(1ST AND 3RD SUNDAYS ONLY\)/.test((S[find(/Great Thanksgiving/)] || {}).notes || ''));
  check(k + ': a line spoken inside a reading\'s range is kept ("C: Glory to you, O Lord.")', slides.some(t => /^C: Glory to you, O Lord\.$/m.test(t)));
  // Printed as prose under "C:", it is the people's words, kept as they are
  // printed, speaker and all (since 2026-12-05; a song part the library
  // lacks is still kept as words by _cvSongPart, 4c).
  const canticle = S.find(s => /Post-Communion Canticle/.test(s.title)) || { parts: [] };
  const cp0 = canticle.parts[0] || {};
  const cp = cp0.kind === 'song' ? (safe(() => F('_cvSongPart')(cp0, [HYMN], L.isChord)) || {}) : cp0;
  check(k + ': a sung canticle the library lacks keeps its printed words, as slides, under its own name',
    cp.kind === 'liturgy' && /^(C: )?Thank the Lord and sing his praise/.test((cp.slides || [])[0] || '') && /Post-Communion Canticle/.test(cp.title || ''), cp.title + ' ' + ((cp.slides || [])[0] || '').slice(0, 40));
  check(k + ': the title and a bare "C:" are neither notes nor slides; every word on a slide is the PDF\'s',
    !S.some(s => /2ND ADVENT LITURGY|^C:$/m.test(s.notes)) && !slides.some(t => /2ND ADVENT LITURGY/.test(t)) && words(slides.join(' ')).every(x => paraWords.includes(x)));
});

// ── 4c. A hymn's verses, and a song the library lacks ─────────────────────
console.log('\n4c. A hymn\'s verses, and a song the library lacks');
const st = (...xs) => xs.map(([tag, ...lines]) => ({ tag, lines }));
const SEP = '[Verse 1]\nG     C\nAmazing grace how sweet the sound\n[Chorus]\nMy chains are gone I have been set free\n[Verse 2]\nTwas grace that taught my heart to fear\n[Verse 3]\nThrough many dangers toils and snares';
check('a chorus the song keeps apart is sung where the liturgy prints it, each time',
  safe(() => F('_cvSongVerses')(SEP, st(['[Verse 1]', 'Amazing grace, how sweet the sound'], ['[Chorus]', 'My chains are gone, I have been set free'], ['[Verse 2]', 'Twas grace that taught my heart to fear'], ['[Chorus]', 'My chains are gone, I have been set free']), L.isChord)) ===
  '[Verse 1]\nG     C\nAmazing grace how sweet the sound\n\n[Chorus]\nMy chains are gone I have been set free\n\n[Verse 2]\nTwas grace that taught my heart to fear\n\n[Chorus]\nMy chains are gone I have been set free');
check('every verse in order is the whole song: no words of its own', safe(() => F('_cvSongVerses')(HYMN.lyrics, st(['', 'Thou didst leave Thy throne and Thy kingly crown'], ['', 'Heaven’s arches rang when the angels sang'], ['', 'Thou camest, O Lord'], ['', 'When the heavens shall ring, and the angels sing']), L.isChord)) === '');
check('words the library does not have are kept as printed, with their labels as markers',
  safe(() => F('_cvSongVerses')(HYMN.lyrics, st(['', 'Thou didst leave Thy throne and all Thy glory too']), L.isChord)) === null &&
  safe(() => F('_cvSongPart')({ kind: 'song', title: 'Thou Didst Leave Thy Throne', lines: ['VERSE 1:', 'Thou didst leave Thy throne and all Thy glory too', 'For me and all the world'] }, [HYMN], L.isChord).lyrics) ===
    '[Verse 1]\nThou didst leave Thy throne and all Thy glory too\nFor me and all the world');
check('a hymn the order calls by another name is found by its first line; two songs with it, neither',
  safe(() => F('_cvSongPart')({ kind: 'song', title: 'Hymn', lines: ['Thou didst leave Thy throne and Thy kingly crown,', 'When Thou camest to earth for me;'] }, [HYMN], L.isChord).songId) === HYMN.id &&
  safe(() => F('_cvSongByWords')(st(['', 'Thou didst leave Thy throne and Thy kingly crown']), [HYMN, Object.assign({}, HYMN, { id: 'other' })], L.isChord)) === '');
const nl = safe(() => F('_cvSongPart')({ kind: 'song', title: 'Gathering Canticle', lines: ['VERSE 1:', 'Thank the Lord and sing his praise, tell everyone what he has done.', 'Let everyone who seeks the Lord rejoice and proudly bear his name.'] }, [HYMN], L.isChord)) || {};
check('a sung part the song library lacks keeps its printed words, as slides under its name',
  nl.kind === 'liturgy' && nl.fromSong === true && nl.title === 'Gathering Canticle' && /^Thank the Lord and sing his praise/.test((nl.slides || [])[0] || ''));
const ph = safe(() => F('_cvSongPart')({ kind: 'song', title: 'Opening Hymn', lines: ['Opening Hymn'] }, [HYMN], L.isChord)) || {};
check('a song only named ("Opening Hymn") is a place, not words', ph.kind === 'song' && !ph.songId && ph.use === false && !ph.lyrics);
check('printed lines: the song\'s own name, a bare "C:" and labels are not words; under 40 letters is a song named',
  JSON.stringify(safe(() => F('_cvSongPrinted')(['Thou Didst Leave Thy Throne', 'C:', 'VERSE 1:', 'C: Thou didst leave Thy throne and Thy kingly crown,'], 'Thou Didst Leave Thy Throne'))) ===
    '[{"tag":"[Verse 1]","lines":["Thou didst leave Thy throne and Thy kingly crown,"]}]' &&
  safe(() => F('_cvSongPrinted')(['O come, Lord'], 'X')).length === 0);
check('a place is a short heading naming something sung or preached; an instruction is not',
  safe(() => F('_cvPlaceName')('Opening Hymn')) === 'Opening Hymn' && safe(() => F('_cvPlaceName')('The Sermon.')) === 'The Sermon' &&
  safe(() => F('_cvPlaceName')('The Post-Communion canticle or appropriate hymn is sung.')) === '' && safe(() => F('_cvPlaceName')('C: Hymn')) === '' &&
  safe(() => F('_cvPlaceName')('Stand')) === '');

// ── 4d. A hymn the outline left inside a part of words ───────────────────
// Live, 2026-12-04, the first Convert after the change above: Google marked
// no song this time, and the hymn's sixteen lines -- with the Congregational
// Response after them -- went into the lighting of the wreath as twenty-one
// slides. The outline below is outline 1 as Google gave that one: the wreath
// from 22 to 51, no song part, nothing between them omitted.
console.log('\n4d. A hymn the outline left inside a part of words');
const LIVE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent2-outline-1.json'), 'utf8'));
LIVE.sections[0].parts = LIVE.sections[0].parts.filter(p => !/Thou Didst Leave|Advent Response/.test(p.title));
LIVE.sections[0].parts.find(p => /Advent Wreath/.test(p.title)).to = 51;
LIVE.omit = LIVE.omit.filter(k => k < 28 || k > 45);
const songOf = lines => safe(() => F('_cvSongOf')(lines, [HYMN], L.isChord)) || null;
const lv = safe(() => F('_cvFromOutline')(paras, LIVE, { songOf })) || { sections: [] };
const LS = lv.sections, lfind = re => LS.findIndex(s => re.test(s.title));
const lw = lfind(/Advent Wreath/), lh = lfind(/Thou Didst Leave/), lcr = lfind(/^Congregational Response$/);
const lsp = safe(() => F('_cvSongPart')(((LS[lh] || {}).parts || [])[0] || {}, [HYMN], L.isChord)) || {};
check('the hymn inside the wreath\'s part is a section of its own, in its place, from the song library',
  lw >= 0 && lh === lw + 1 && lcr === lh + 1 && lsp.songId === HYMN.id && JSON.stringify(lsp.verses) === '["Verse 1","Verse 2"]', [lw, lh, lcr, lsp.songId, JSON.stringify(lsp.verses)].join(' '));
const wSlides = (((LS[lw] || {}).parts || [])[0] || {}).slides || [];
check('the wreath keeps only its own words: no hymn line and no Congregational Response on its slides',
  wSlides.length > 0 && /^P: In this season of preparation/.test(wSlides[0]) && !wSlides.some(t => /Thou didst leave|VERSE 1|O come to my heart|We light this candle/.test(t)), wSlides.length + ' slides');
check('what came after the hymn in that part is a part of its own, under its printed heading',
  /^L: We light this candle/.test(((((LS[lcr] || {}).parts || [])[0] || {}).slides || [])[0] || ''));
// With no song library to ask, two verse or chorus names are enough, and the
// heading just before somebody speaks is not the hymn's.
const lv0 = safe(() => F('_cvFromOutline')(paras, LIVE)) || { sections: [] };
const h0 = lv0.sections.find(s => s.parts.length === 1 && s.parts[0].kind === 'song' && s.parts[0].lines && s.parts[0].lines.some(t => /Thou didst leave/.test(t))) || { parts: [{}] };
const sp0 = safe(() => F('_cvSongPart')(h0.parts[0], [HYMN], L.isChord)) || {};
check('with no library, its verse names make it a song ("Hymn"), found later by its first line and named for it',
  h0.parts[0].title === 'Hymn' && sp0.songId === HYMN.id && sp0.title === 'Thou Didst Leave Thy Throne' && !h0.parts[0].lines.includes('Congregational Response'),
  JSON.stringify(h0.parts[0].lines));
// What is not a hymn: a prayer after "Let us pray", a creed opening with a
// song's words, one verse name, a bracketed rubric.
const PP = (...xs) => xs.map(t => ({ text: t, b: false, i: false }));
const one = (pp, opt) => (safe(() => F('_cvFromOutline')(pp, { title: '', omit: [], sections: [{ title: 'X', at: 0, parts: [{ kind: 'liturgy', title: 'X', from: 1, to: pp.length }] }] }, opt)) || { sections: [] })
  .sections.map(s => s.parts.map(p => p.kind).join('+')).join(' | ');
const CREEDSONG = { id: 'cs', title: 'We Believe', lyrics: 'We believe in one God the Father almighty\nAnd in His Son our Lord\nWe believe' };
const creed4d = PP('L: Let us confess our faith.', 'C:', 'We believe in one God, the Father almighty,', 'maker of heaven and earth,', 'of all that is, seen and unseen.', 'We believe in one Lord, Jesus Christ,', 'the only Son of God, eternally begotten of the Father.');
check('a creed that opens with a song\'s words is not that song: most of its lines are not the song\'s',
  one(creed4d, { songOf: l => safe(() => F('_cvSongOf')(l, [CREEDSONG], L.isChord)) }) === 'liturgy');
check('the lines under "L: Let us pray." are the leader\'s prayer, never a song',
  one(PP('L: Let us pray.', 'Thou didst leave Thy throne and Thy kingly crown,', 'When Thou camest to earth for me;', 'But in Bethlehem’s home was there found no room', 'For Thy holy nativity.'), { songOf }) === 'liturgy');
check('one verse name alone, with no library, is not enough; a bracketed rubric is no verse name',
  one(PP('C:', 'Verse:', 'Lord have mercy upon us and grant us your peace this day', 'Christ have mercy upon us and grant us your peace this day')) === 'liturgy' &&
  one(PP('C:', '[Silence]', 'Lord have mercy upon us and grant us your peace this day', '[Pause]', 'Christ have mercy upon us and grant us your peace this day')) === 'liturgy');
const so = safe(() => F('_cvSongOf')(['C:', 'VERSE 1:', 'Thou didst leave Thy throne and Thy kingly crown,'], [HYMN], L.isChord)) || {};
check('the song a run of lines is: its library title, and its words without chords or labels',
  so.id === HYMN.id && so.title === 'Thou Didst Leave Thy Throne' && /^Thou didst leave Thy throne/.test(so.words || '') && !/\[|\bA7\b|\bBm\b/.test(so.words || '') &&
  safe(() => F('_cvSongOf')(['Lord have mercy upon us all'], [HYMN], L.isChord)) === null, JSON.stringify(so).slice(0, 160));

// ── 4e. The 3rd Advent liturgy, as Google outlined it ────────────────────
// 2026-12-05, before the operator converted it: "the format is more or less
// the same for the 2nd Sunday". It is, with differences the three outlines
// Google gave for it on the live site showed up: two made "The Sermon.", "The
// offering is taken." or "Announcements" a slide (italics nobody says are the
// leaders' instructions); one called the hymn "VERSE 1", for the line over
// it; one marked the Prayer of the Day -- "A:" on a line of its own, then the
// prayer -- a song, "Opening Song", for the heading over it; and the bare
// "A:" stood alone on its slide. The whole Apostles' Creed is in bold
// italics, the face of "Stand", and must stay words.
console.log('\n4e. The 3rd Advent liturgy, as Google outlined it');
const FX3 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent3-liturgy.pdfjs.json'), 'utf8'));
const paras3 = safe(() => F('_cvPdfParas')(F('_cvPdfLines')(FX3.items.map(a => ({ page: a[0], str: a[1], x: a[2], y: a[3], w: a[4], font: a[5], size: a[6] })), FX3.fonts))) || [];
const paraWords3 = [].concat(...paras3.map(p => words(p.text)));
check('the 3rd Sunday reads as 128 paragraphs, the bare "A:" one of them', paras3.length === 128 && paras3.some(p => p.text === 'A:'), String(paras3.length));
const songOf3 = lines => safe(() => F('_cvSongOf')(lines, [HYMN], L.isChord)) || null;
[1, 2, 3].forEach(k => {
  const o = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent3-outline-' + k + '.json'), 'utf8'));
  const r = safe(() => F('_cvFromOutline')(paras3, o, { songOf: songOf3 })) || { sections: [] };
  const S = r.sections, find = re => S.findIndex(s => re.test(s.title)), slides = [].concat(...S.map(s => [].concat(...s.parts.map(p => p.slides))));
  check(k + ': no instruction in italics is a slide: not "The Sermon.", "The offering is taken.", "Announcements", nor a hymn\'s place',
    slides.length > 40 && !slides.some(t => /The Sermon\.|The offering is taken|^Announcements$|After the reading the minister|The doxology is sung|^Opening Song$|^Hymn of (Preparation|Response)$|^Closing Hymn$|The minister blesses|The prayers conclude/m.test(t)));
  const once = t => S.filter(s => s.title === t).length === 1;
  const place = t => S.find(s => s.title === t && s.place && !s.parts.length);
  check(k + ': each place the order prints is one section, in order: Opening Song, Hymn of Preparation, The Sermon, Hymn of Response, Announcements, Closing Hymn',
    ['Opening Song', 'Hymn of Preparation', 'The Sermon', 'Hymn of Response', 'Announcements', 'Closing Hymn'].every(once) && place('The Sermon') && place('Announcements') &&
    ['Opening Song', 'Hymn of Preparation', 'The Sermon', 'Hymn of Response', 'Announcements', 'Closing Hymn'].map(t => S.findIndex(s => s.title === t)).every((v, i, a) => !i || v > a[i - 1]),
    S.map(s => s.title).join(' | '));
  const h = find(/Thou Didst Leave/);
  const sp = safe(() => F('_cvSongPart')(((S[h] || {}).parts || [])[0] || {}, [HYMN], L.isChord)) || {};
  check(k + ': the hymn is under its own name, never "VERSE 1", after the wreath, with the three verses printed and each its chorus',
    h === find(/Advent Wreath/) + 1 && find(/^VERSE/i) === -1 && sp.songId === HYMN.id && JSON.stringify(sp.verses) === '["Verse 1","Verse 2","Verse 3"]' &&
    (sp.lyrics.match(/O come to my heart, Lord Jesus/g) || []).length === 3 && !/When the heavens shall ring/.test(sp.lyrics), JSON.stringify(sp.verses));
  const pr = S.find(s => s.parts.some(p => p.kind === 'liturgy' && p.slides.some(t => /Stir up the wills/.test(t)))) || { parts: [] };
  const ps = (pr.parts[0] || {}).slides || [];
  check(k + ': the Prayer of the Day is liturgy, not "Opening Song": "L: Let us pray", then "A: Stir up the wills..." on one line',
    /^Prayer( of the Day)?$/.test(pr.title) && /^L: Let us pray/.test(ps[0] || '') && ps.some(t => /^A: Stir up the wills of your faithful people/m.test(t)) &&
    !slides.some(t => /^A:$/m.test(t)) && S.indexOf(pr) === S.findIndex(s => s.title === 'Opening Song') + 1, pr.title + ' ' + JSON.stringify(ps).slice(0, 120));
  const cr = S[find(/Apostles/)] || { parts: [] }, crs = ((cr.parts[0] || {}).slides || []).join('\n');
  check(k + ': the Apostles\' Creed, in bold italics, is every line words: from "C: I believe in God" to "and the life everlasting. Amen"',
    /^C: I believe in God, the Father almighty/.test(crs) && /He descended into hell\./.test(crs) && /I believe in the Holy Spirit,/.test(crs) && /and the life everlasting\. Amen$/.test(crs));
  check(k + ': the readings, in order: Isaiah 35:1-10, Psalm 146, Luke 1:46-55',
    S.filter(s => s.parts.some(p => p.kind === 'reading')).map(s => s.parts[0].title).join(' | ').replace(/[\u2013]/g, '-') === 'Isaiah 35:1-10 | Psalm 146 | Luke 1:46-55');
  check(k + ': "The offering is taken." is a note, of the section after the Peace; "Stand" and "Sit" notes, never slides',
    /The offering is taken\./.test((S[find(/Peace/) + 1] || {}).notes || '') && !slides.some(t => /^(Stand|Sit|Kneel\/Sit)$/m.test(t)));
  check(k + ': a section\'s printed name is no note of it when only "&" and "and" differ',
    !/BRIEF ORDER/.test((S[find(/Confession/)] || {}).notes || ''));
  check(k + ': every word on a slide is the PDF\'s', words(slides.join(' ')).every(x => paraWords3.includes(x)));
});
const pk = (...xs) => safe(() => F('_cvPackSlides')(xs.map(x => typeof x === 'string' ? { text: x } : x))) || [];
check('a speaker on a line of their own says the line under it; not over a verse\'s name, a speaker, or across space',
  JSON.stringify(pk('A:', 'Stir up the wills of your faithful people.')) === '["A: Stir up the wills of your faithful people."]' &&
  JSON.stringify(pk('C:', 'VERSE 1:', 'Thou didst leave')) === '["C:\\nVERSE 1:\\nThou didst leave"]' &&
  JSON.stringify(pk('C:', 'L: Let us pray.')) === '["C:\\nL: Let us pray."]' &&
  JSON.stringify(pk('C:', { text: 'Amen.', gap: true })) === '["C:","Amen."]');
check('Announcements is a place in the order of service', safe(() => F('_cvPlaceName')('Announcements')) === 'Announcements');
// Live, 2026-12-05: the outline the operator's conversion got left the bare
// "A:" out, and the Prayer of the Day lost who prays it.
const oA = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'advent3-outline-2.json'), 'utf8'));
const pA = oA.sections[0].parts.find(p => /Prayer of the Day/.test(p.title));
pA.from = 62; oA.omit = oA.omit.concat([60, 61]);
const rA = safe(() => F('_cvFromOutline')(paras3, oA, { songOf: songOf3 })) || { sections: [] };
const sA = ((rA.sections.find(s => /Prayer of the Day/.test(s.title)) || { parts: [{}] }).parts[0] || {}).slides || [];
check('a speaker on a line of their own, left out by the outline, straight over a part\'s words is the part\'s: "A: Stir up the wills..."',
  sA.some(t => /^A: Stir up the wills of your faithful people/m.test(t)) && /^L: Let us pray/.test(sA[0] || ''), JSON.stringify(sA).slice(0, 160));
// A part of words holding only a rubric is no part; a "song" printed as
// prose is liturgy, named for itself unless the name is a heading of its own.
const PI = (...xs) => xs.map(([t, i, b]) => ({ text: t, i: !!i, b: !!b }));
const r4e = safe(() => F('_cvFromOutline')(PI(['The Sermon.', 1], ['L: Hear the word.'], ['Opening Song', 1], ['L: Let us pray.'], ['A:', 0, 1], ['Stir up the wills of your faithful people, Lord God, and open our ears to the words of your prophets, that, anointed by your Spirit, we may testify to your light.', 0, 1]),
  { title: '', omit: [], sections: [{ title: 'X', at: 0, parts: [{ kind: 'text', title: 'Sermon', from: 1, to: 1 }, { kind: 'liturgy', title: 'Word', from: 2, to: 2 }, { kind: 'song', title: 'Opening Song', from: 3, to: 6 }] }] })) || { sections: [] };
// A part of words left with nothing is no host for a line the outline forgot.
const e4e = safe(() => F('_cvFromOutline')(PI(['The Sermon.', 1], ['L: Hear the word of the Lord.']), { title: '', omit: [], sections: [{ title: 'X', at: 0, parts: [{ kind: 'text', title: 'Sermon', from: 1, to: 1 }] }] })) || { sections: [] };
check('a line the outline forgot after a part of only a rubric is not put under that part\'s name',
  e4e.sections.map(s => s.title + (s.place ? '*' : '') + ':' + s.parts.map(p => p.kind).join('+')).join(' | ') === 'The Sermon*: | X:liturgy', JSON.stringify(e4e.sections.map(s => [s.title, s.parts.map(p => p.title)])));
// The verse's name printed over a hymn, left out, is the hymn's first line:
// its first verse keeps its marker when the library lacks the song.
const n4e = safe(() => F('_cvFromOutline')(PI(['VERSE 1', 0, 1], ['Some new song line one here today', 0, 1], ['And another line of the new song', 0, 1], ['VERSE 2:', 0, 1], ['Second verse line of the new song', 0, 1]),
  { title: '', omit: [1], sections: [{ title: 'X', at: 0, parts: [{ kind: 'song', title: 'New Song', from: 2, to: 5 }] }] })) || { sections: [] };
check('the verse\'s name printed straight over a hymn is the hymn\'s, and no note',
  JSON.stringify(((n4e.sections[0] || { parts: [{}] }).parts[0] || {}).lines || []).indexOf('["VERSE 1","Some new song') === 0 && !(n4e.sections[0] || {}).notes);
const v4e = safe(() => F('_cvFromOutline')(PI(['VERSE 1', 0, 1], ['Thou didst leave Thy throne and Thy kingly crown,', 0, 1], ['Announcements', 1]),
  { title: '', omit: [1], sections: [{ title: 'X', at: 0, parts: [{ kind: 'liturgy', title: 'Hymn words', from: 2, to: 2 }] }, { title: 'Announcements', at: 3, parts: [] }] })) || { sections: [] };
check('a verse\'s name left out is neither a part\'s heading nor a note; a section\'s own heading is that section, not a place beside it',
  v4e.sections.map(s => s.title + (s.place ? '*' : '') + '[' + s.notes + ']').join(' | ') === 'Hymn words[] | Announcements*[]', JSON.stringify(v4e.sections.map(s => [s.title, s.place, s.notes])));
check('a part of only a rubric is a place; a "song" that is a prayer under a heading of its own is liturgy, named "Prayer", with "Let us pray" in it',
  r4e.sections.map(s => s.title + (s.place ? '*' : '') + ':' + s.parts.map(p => p.kind).join('+')).join(' | ') === 'The Sermon*: | Word:liturgy | Opening Song*: | Prayer:liturgy' &&
  /^L: Let us pray\./.test(((r4e.sections[3] || { parts: [{}] }).parts[0].slides || [])[0] || ''), JSON.stringify(r4e.sections.map(s => [s.title, s.place, s.parts.map(p => p.kind + ':' + p.title)])));

// ── 4f. The review of 2026-12-05 ─────────────────────────────────────────
// A library hymn with no markers, its stanzas set apart by blank lines only
// (taken as one block, every liturgy printing two of its verses sang all of
// them); an instruction printed between a hymn's verses (a lyric, on the
// run where the outline did not leave it out); a PDF the page could not read
// (Try again repeated the same failure, with no way to the AI).
console.log('\n4f. A hymn with no markers, an instruction inside a hymn, a PDF that will not read');
{
  const BARE = 'D        A7\nThou didst leave Thy throne and Thy kingly crown\nG        D\nWhen Thou camest to earth for me\n\n' +
    'D\nHeaven\'s arches rang when the angels sang\nA7       D\nProclaiming Thy royal degree\n\n' +
    'The foxes found rest and the birds their nest\nIn the shade of the forest tree\n\n' +
    'G        D\nThou camest, O Lord, with the living word\nA7       D\nThat should set Thy people free';
  const st = [{ tag: '', lines: ['Thou didst leave Thy throne and Thy kingly crown', 'When Thou camest to earth for me'] },
    { tag: '', lines: ['Thou camest, O Lord, with the living word', 'That should set Thy people free'] }];
  const v = safe(() => F('_cvSongVerses')(BARE, st, L.isChord));
  check('a library hymn with no [Verse] markers keeps only the verses printed, chords and all',
    typeof v === 'string' && /Thou didst leave/.test(v) && /^D {8}A7$/m.test(v) && /living word/.test(v) && !/Heaven/.test(v) && !/foxes/.test(v), JSON.stringify(v));
  const all = [st[0], { tag: '', lines: ['Heaven\'s arches rang when the angels sang'] }, { tag: '', lines: ['The foxes found rest and the birds their nest'] }, st[1]];
  check('...all of them, in order, is the whole song as it is (\'\')', safe(() => F('_cvSongVerses')(BARE, all, L.isChord)) === '');
  check('...and a song of one stanza is the whole song', safe(() => F('_cvSongVerses')('Thou didst leave Thy throne and Thy kingly crown\nWhen Thou camest to earth for me', st.slice(0, 1), L.isChord)) === '');
  check('...a song WITH markers is read by them, as before',
    safe(() => F('_cvSongVerses')('[Verse 1]\n' + BARE.split('\n\n')[0] + '\n\n[Verse 2]\n' + BARE.split('\n\n')[1] + '\n\n[Verse 3]\n' + BARE.split('\n\n')[2] + '\n\n[Verse 4]\n' + BARE.split('\n\n')[3], st, L.isChord)) ===
      '[Verse 1]\n' + BARE.split('\n\n')[0] + '\n\n[Verse 4]\n' + BARE.split('\n\n')[3]);

  const P = [
    { text: 'Hymn of the Day', b: false, i: true, gap: true },
    { text: 'VERSE 1:', b: false, i: false, gap: true },
    { text: 'Thou didst leave Thy throne and Thy kingly crown', b: false, i: false, gap: false },
    { text: 'When Thou camest to earth for me', b: false, i: false, gap: false },
    { text: 'All stand for the last verse.', b: false, i: true, gap: true },
    { text: 'VERSE 4:', b: false, i: false, gap: true },
    { text: 'Thou camest, O Lord, with the living word', b: false, i: false, gap: false },
    { text: 'That should set Thy people free', b: false, i: false, gap: false },
    { text: 'Benediction', b: true, i: false, gap: true },
    { text: 'L: The Lord bless you and keep you.', b: false, i: false, gap: true }];
  const O = { title: null, omit: [], sections: [
    { title: 'Hymn of the Day', at: null, parts: [{ kind: 'song', title: 'Thou Didst Leave Thy Throne', from: 1, to: 8 }] },
    { title: 'Benediction', at: 9, parts: [{ kind: 'liturgy', title: 'Benediction', from: 10, to: 10 }] }] };
  const r = safe(() => F('_cvFromOutline')(P, O, {}));
  const song = r && r.sections.reduce((a, s) => a.concat(s.parts), []).filter(p => p.kind === 'song')[0];
  const notes = r ? r.sections.map(s => s.notes).join('\n') : '';
  check('an italic instruction between a hymn\'s verses is not one of its lines, though the outline did not leave it out',
    !!song && song.lines.indexOf('All stand for the last verse.') === -1 && song.lines.indexOf('Thou camest, O Lord, with the living word') !== -1, song && JSON.stringify(song.lines));
  check('...it is a note for the worship team instead', /All stand for the last verse\./.test(notes), notes);
  check('...and the hymn\'s own italic heading, its first paragraph, is still the hymn\'s', !!song && song.lines[0] === 'Hymn of the Day', song && JSON.stringify(song.lines));

  const draw = fn('_cvDraw');
  check('a PDF that will not read, or holds no order of worship, can still go to the AI whole from the error',
    /\(\(cv\.how === 'word' && !cv\.gdoc\) \|\| cv\.how === 'pdf' \?/.test(draw) && /cv\.how === 'pdf' \? 'Let the AI read the whole PDF' : 'Read it with AI'/.test(draw));
}

// ── 5. The wiring ────────────────────────────────────────────────────────
console.log('\n5. The wiring');
const conv = fn('spConvert'), read = fn('_cvRead'), draw = fn('_cvDraw');
check('a PDF is read as printed', /ext === 'pdf' \? 'pdf' : 'ai'/.test(conv));
check('its paragraphs are sent, not the file', /cv\.how === 'pdf'[\s\S]{0,900}_cvAsk\(\{ paras: paras\.map\(_cvParaMark\) \}\)/.test(read));
check('and the answer is put together from them, the song library asked for a hymn left inside a part',
  /return _cvFromOutline\(paras, j, \{ songOf: function\(lines\) \{ return _cvSongOf\(lines, lib0, isCh\); \} \}\);/.test(read) &&
  /var lib0 = \(window\.LHC_STATE && window\.LHC_STATE\.songs\) \|\| \[\]/.test(read));
check('a scan, with too few letters to copy, goes to the AI whole', /rd\.letters < Math\.max\(CV_PDF_MIN_LETTERS, 60 \* \(rd\.pages \|\| 1\)\)[\s\S]{0,120}cv\.how = 'ai'; cv\.scan = true;[\s\S]{0,80}_cvAsk\(\{ url: cv\.url \}\)/.test(read));
check('the PDF is read with the font names (getOperatorList loads them)', /getOperatorList\(\)/.test(fn('_cvPdfRead')) && /pg\.commonObjs\.get\(f\)/.test(fn('_cvPdfRead')));
check('the window says the words are the PDF\'s, and offers the whole-PDF reading', /copied from the PDF exactly as printed/.test(draw) && /LiturgyModule\.cvHow\(\\'ai\\'\)">Let the AI read the whole PDF instead/.test(draw));
check('a reference in capitals is a reference', safe(() => F('_cvRefOf')('ISAIAH 11:1–10')) === 'Isaiah 11:1-10' && safe(() => F('_cvRefOf')('PSALM 72: 1-7, 18-19')) === 'Psalm 72:1-7, 18-19');
check('"The Gospel is announced - LUKE 3:7-14"', safe(() => F('_cvRefOf')('The Gospel is announced - LUKE 3:7–14')) === 'Luke 3:7-14');
check('"III JOHN 1:2" keeps its number', safe(() => F('_cvRefOf')('III JOHN 1:2')) === '3 John 1:2');
check('the review: a song through _cvSongPart, a one-reading section named for its reading, the notes carried',
  /if \(p\.kind === 'song'\) return _cvSongPart\(p, lib, isChord\);/.test(read) &&
  /if \(one && one\.kind === 'reading' && one\.role && CV_READ_SEC\[one\.role\] && _cvRefOf\(title\)\) title = CV_READ_SEC\[one\.role\];/.test(read) &&
  /notes: s\.notes \|\| '', target: target, include: true, parts: parts/.test(read) &&
  JSON.stringify(safe(() => new Function(line(/  var CV_READ_SEC = [^\n]*;/) + ' return CV_READ_SEC;')())) === '{"reading1":"1st Reading","psalm":"Psalm","reading2":"2nd Reading","gospel":"Gospel Reading"}');
check('the review shows each section\'s note, never on the screen, and what a hymn keeps',
  /class="cv-sec__note"[\s\S]{0,200}Note for the worship team<\/b> <small>not shown on the screen/.test(draw) &&
  /'In the song library · ' \+ \(p\.verses && p\.verses\.length \? p\.verses\.join\(', '\) \+ ', as printed'/.test(draw) &&
  /'Not in the song library: its words kept as '/.test(draw) && /_cvSongWordsHtml\(p, i, j\)/.test(draw) &&
  /\(p\.lyrics \? 'The words it keeps' : 'The whole song, as the song library has it'\) \+ '<\/summary><pre>' \+ _lfE\(w\)/.test(fn('_cvSongWordsHtml')));
check('the save carries the notes', /return \{ title: s\.title, target: s\.target, notes: s\.notes \|\| '', parts: s\.parts\.filter/.test(fn('cvSave')));
const DOCLIT = fn('_woDocLiturgy');
const doc = safe(() => new Function('_woTypeSections', DOCLIT + ' return _woDocLiturgy;')(() => [{ id: 'wo-section-0', title: 'Scripture Readings', serviceSectionId: 'scripture' }])([
  { title: 'Lighting of the Advent Wreath', target: '', notes: 'The advent wreath developed...\nThe Leader explains the candle...', parts: [{ kind: 'liturgy', title: 'Lighting of the Advent Wreath', slides: ['P: In this season of preparation'] }] },
  { title: 'Thou Didst Leave Thy Throne', target: '', notes: '', parts: [{ kind: 'song', title: 'Thou Didst Leave Thy Throne', songId: 's1', lyrics: '[Verse 1]\nThou didst leave' }] },
  { title: 'Opening Hymn', target: '', parts: [] }], 'special')) || {};
check('the saved liturgy keeps a section\'s note, a hymn\'s verses as its own words, and a place with nothing in it',
  (doc.sectionLayout || []).length === 3 && doc.sectionLayout[0].notes === 'The advent wreath developed...\nThe Leader explains the candle...' && !('notes' in doc.sectionLayout[1]) &&
  (doc.songs || [])[0] && doc.songs[0].customLyrics === '[Verse 1]\nThou didst leave' && doc.songs[0].sections[0] === doc.sectionLayout[1].id && doc.sectionLayout[2].title === 'Opening Hymn', JSON.stringify(doc));
check('loading it, the hymn\'s verses are the copy\'s own words (the library\'s stay its master)',
  /if \(sg\.customLyrics\) \{ entry\.lyrics = sg\.customLyrics; entry\.customLyrics = sg\.customLyrics; entry\.hasCustomLyrics = true; \}/.test(fn('_svlApply')));
check('the Load window and the Library\'s preview show the notes, and the hymn\'s own words',
  /notes: String\(sec\.notes \|\| ''\)\.trim\(\),/.test(fn('_svlOutline')) && /class="svl-note">' \+ _lbdEsc\(sec\.notes\)/.test(fn('_svlOutlineHtml')) &&
  /if \(sg\.customLyrics\) texts = \[sg\.customLyrics\];/.test(fn('_svlItemHtml')));
const NEW = NAMES.slice(0, 7).concat(NAMES.slice(9)).map(fn).join('\n');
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
