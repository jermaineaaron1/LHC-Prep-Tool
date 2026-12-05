'use strict';
// Harness for a song's words and chords changed from the Liturgy Library
// (2026-12-05). From the operator, after converting the 3rd Sunday of
// Advent's liturgy:
//
//   "For the songs added I would like to be able to change the lyrics and
//    chords too from the conversion panel and the show liturgy window"
//
// Both windows hold a DRAFT and save it whole, so the Lyrics & Chords editor
// is LENT to them (lhcLyricsLend): it opens dressed as the Songbook's and
// hands its words back rather than saving them anywhere.
//
//   - Convert's review: a song's words are what the Liturgy App File keeps
//     (the verses printed, or the whole song). Edited, they are the copy's
//     own words in the file (_cvSongSet); edited to the library's exactly,
//     the whole song again; Put back as printed undoes it.
//   - Show liturgy (the service page's #spPad): a song is no longer a locked
//     row. Its words open in the key SUNG (WO.libSongWords), are kept in the
//     draft (one Undo step), and Save sends them with everything else
//     (plan.songs) to WO.libPad, which puts them back into the copy's own
//     key (_woLibSongBack, the Songbook editor's rule) and writes them as the
//     Songbook's editor does (_sbSetCopyWords: the words, the LCD's slides,
//     the saves) -- refused whole when the stored words changed since the
//     window opened, or someone is editing the song in a Songbook.
//
// USAGE
//   node tools/liturgy-song-words-harness.js
//   node tools/liturgy-song-words-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n');

// A function's source, at the top level of the page (indent '') or of a
// module (indent '  ').
function extract(name, indent) {
  const re = new RegExp('^' + indent + 'function ' + name + '\\s*\\(');
  const startIdx = lines.findIndex(l => re.test(l));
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
const fn = n => { try { return extract(n, '  '); } catch (e) { return ''; } };
const gfn = n => { try { return extract(n, ''); } catch (e) { return ''; } };
const line = re => { const m = SRC.match(re); return m ? m[0] : ''; };

let pass = 0, fail = 0;
function check(label, ok, detail) {
  if (ok) { pass++; console.log('  PASS  ' + label); }
  else { fail++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
}
function finish() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (EXPECT_BROKEN) {
    if (fail > 0) { console.log('(--expect-broken: failures were expected, and there were some)'); process.exit(0); }
    console.log('(--expect-broken: expected failures, found none)'); process.exit(1);
  }
  process.exit(fail ? 1 : 0);
}
const safe = f => { try { return f(); } catch (e) { return undefined; } };

// A chord line and a transposition, small but honest: enough for "D  A" up
// two semitones to be "E  B", and back.
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const isChord = l => /^\s*([A-G][#b]?m?7?)(\s+[A-G][#b]?m?7?)*\s*$/.test(String(l || ''));
const moveChords = (l, st) => String(l).replace(/[A-G]#?/g, n => NOTES[(NOTES.indexOf(n) + st + 120) % 12]);

// ---------------------------------------------------------------- 1. the editor, lent
console.log('\n1. The Lyrics & Chords editor, lent to a window');
try {
  const log = [];
  const mkEl = id => ({ id, value: '', textContent: '', style: {}, cls: new Set(),
    get classList() { const c = this.cls; return { add: x => c.add(x), remove: x => c.delete(x), contains: x => c.has(x) }; },
    focus() { log.push('focus ' + id); } });
  const els = { lyricsEditorModal: mkEl('modal'), lyricsEditorTextarea: mkEl('ta'), lyricsRichEditor: mkEl('rich'), lyricsEditorSongTitle: mkEl('title'), transposeKey: mkEl('tk') };
  const document = { getElementById: id => els[id] || null };
  const window = { WO: { sbSaveLyricsFromModal: () => { log.push('songbook save'); return true; } } };
  const env = { document, window,
    renderRichEditor: t => log.push('rich ' + JSON.stringify(t)), lhcCaretToStart: () => log.push('caret'),
    updateLyricsLivePreview: () => {}, renderLyricsEditorDocs: m => log.push('docs ' + m),
    lhcNormaliseSectionTags: t => String(t).replace(/^Verse:$/gm, '[Verse]') };
  const keys = Object.keys(env);
  const body = 'var currentLyricsMode = "new", songData = {}, currentSlideIndex = 3, originalLyrics = "x", currentTransposeSemitones = 2, lyricsHistory = [], lyricsHistoryIndex = -1;\n' +
    gfn('closeLyricsEditor') + '\n' + gfn('saveLyricsEditor') + '\n' + line(/^var _lyricsLent = null;/m) + '\n' + gfn('lhcLyricsLend') +
    '\nreturn { lend: lhcLyricsLend, save: saveLyricsEditor, close: closeLyricsEditor, mode: function() { return currentLyricsMode; }, lent: function() { return _lyricsLent; }, data: function() { return songData; } };';
  const E = new Function(...keys, body)(...keys.map(k => env[k]));
  let saved = [], closed = 0, answer = true;
  const h = { title: 'Thou Didst Leave', words: 'D  A\r\nThou didst leave', font: 'Roboto Mono', save: t => { saved.push(t); return answer; }, closed: () => { closed++; } };
  const ok = E.lend(h);
  const M = els.lyricsEditorModal;
  check('lent: the editor opens, dressed as the Songbook\'s (its look, no slide preview), on the words handed in',
    ok === true && E.mode() === '__lend__' && M.cls.has('show') && M.cls.has('lyrics-editor-modal--sb') && M.cls.has('lyrics-editor-modal--sheet') &&
    els.lyricsEditorTextarea.value === 'D  A\nThou didst leave' && log.indexOf('rich "D  A\\nThou didst leave"') >= 0 &&
    els.lyricsEditorSongTitle.textContent === 'Thou Didst Leave' && els.lyricsRichEditor.style.fontFamily === 'Roboto Mono' && log.indexOf('caret') >= 0 &&
    log.indexOf('docs __lend__') >= 0 && E.data().__lend__.lyrics === 'D  A\nThou didst leave', JSON.stringify(log));
  els.lyricsEditorTextarea.value = 'Verse:\nE  B\nThou didst leave';
  answer = false;
  E.save();
  check('Save refused by the window (false): the editor stays open, still lent, nothing closed',
    saved.length === 1 && M.cls.has('show') && E.mode() === '__lend__' && closed === 0 && E.lent() === h, JSON.stringify(saved));
  answer = true;
  E.save();
  check('Save: the words go back to the window -- section tags written as brackets, as every save does -- and the editor closes and lets go',
    saved.length === 2 && saved[1] === '[Verse]\nE  B\nThou didst leave' && !M.cls.has('show') && E.mode() === 'new' && closed === 1 && E.lent() === null &&
    log.indexOf('songbook save') < 0, JSON.stringify(saved));
  E.lend(h);
  E.close();
  check('Cancel: the window is told it closed, and is handed no words', saved.length === 2 && closed === 2 && E.mode() === 'new' && E.lent() === null);
  check('the editor is lent page-wide (window.lhcLyricsLend)', /^window\.lhcLyricsLend = lhcLyricsLend;/m.test(SRC));
} catch (e) { check('the lent editor runs', false, e.stack); }

// ---------------------------------------------------------------- 2. Convert's review
console.log('\n2. Convert\'s review: a song\'s words, edited before it is saved');
try {
  const LIB = '[Verse 1]\nD  A\nThou didst leave Thy throne\n\n[Verse 2]\nBethlehem\'s home\n\n[Verse 3]\nHeaven\'s arches rang';
  const PRINTED = '[Verse 1]\nD  A\nThou didst leave Thy throne\n\n[Verse 2]\nBethlehem\'s home';
  const D = { draws: 0, lent: null };
  const window = { lhcLyricsLend: h => { D.lent = h; return true; }, WO: { sbFontGrid: () => 'Courier Prime' } };
  const body = 'var _cv = null;\nfunction _cvDraw() { D.draws++; }\nfunction _lfE(x) { return String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }\n' +
    ['_cvSongSet', '_cvSongWordsHtml', 'cvSongEdit', 'cvSongBack'].map(fn).join('\n') +
    '\nreturn { set: _cvSongSet, html: _cvSongWordsHtml, edit: cvSongEdit, back: cvSongBack, cv: function(c) { if (c !== undefined) _cv = c; return _cv; } };';
  const C = new Function('window', 'D', body)(window, D);
  const p = { kind: 'song', songId: 's1', title: 'Thou Didst Leave Thy Throne', lyrics: PRINTED, verses: ['Verse 1', 'Verse 2'], asPrinted: false, libLyrics: LIB };
  const cv = { secs: [{ parts: [p] }] };
  C.cv(cv);
  const h0 = C.html(p, 0, 0);
  check('a song from the library: what the file keeps, and Edit words & chords; no Put back yet',
    /The words it keeps<\/summary><pre>\[Verse 1\]/.test(h0) && /LiturgyModule\.cvSongEdit\(\+this\.dataset\.i, \+this\.dataset\.j\)/.test(h0) && /Edit words &amp; chords/.test(h0) && !/Put back as printed/.test(h0), h0);
  C.edit(0, 0);
  check('Edit opens the Lyrics & Chords editor on the words the file keeps, in the Songbook\'s chord face',
    D.lent && D.lent.words === PRINTED && /Thou Didst Leave Thy Throne/.test(D.lent.title) && D.lent.font === 'Courier Prime');
  const EDITED = '[Verse 1]\nE  B\nThou didst leave Thy throne\n\n[Verse 2]\nBethlehem\'s home';
  const r = D.lent.save(EDITED);
  check('...saved there: the file keeps those words, marked changed here, the verses read again, the review drawn again',
    r === true && p.lyrics === EDITED && p.edited === true && p.verses.join() === 'Verse 1,Verse 2' && p.printed && p.printed.lyrics === PRINTED && D.draws === 1, JSON.stringify(p));
  const h1 = C.html(p, 0, 0);
  check('...and the review says so, with Put back as printed', /E  B/.test(h1) && /LiturgyModule\.cvSongBack\(\+this\.dataset\.i, \+this\.dataset\.j\)">Put back as printed/.test(h1), h1);
  C.back(0, 0);
  check('Put back as printed: the words printed again, nothing marked', p.lyrics === PRINTED && p.edited === false && !p.printed && !/Put back as printed/.test(C.html(p, 0, 0)) && D.draws === 2);
  C.edit(0, 0);
  D.lent.save(LIB + '  \n');
  check('edited to the song library\'s words exactly (trailing spaces aside): the whole song again (no words of its own), and marked changed',
    p.lyrics === '' && p.edited === true && p.verses.length === 0 && /The whole song, as the song library has it<\/summary><pre>\[Verse 1\]/.test(C.html(p, 0, 0)), JSON.stringify(p));
  C.edit(0, 0);
  D.lent.save(PRINTED);
  check('edited back to the printed words: nothing marked changed, as it was', p.lyrics === PRINTED && p.edited === false && !p.printed);
  const whole = { kind: 'song', songId: 's1', title: 'Thou Didst Leave Thy Throne', lyrics: '', verses: [], libLyrics: LIB };
  C.cv({ secs: [{ parts: [whole] }] });
  C.edit(0, 0);
  check('a song taken whole opens on the library\'s words', D.lent.words === LIB);
  D.lent.save(LIB);
  check('...saved unchanged: still the whole song, nothing marked', whole.lyrics === '' && whole.edited === false && !whole.printed);
  C.edit(0, 0);
  D.lent.save(PRINTED);
  check('...two verses kept: they are its words now', whole.lyrics === PRINTED && whole.edited === true && whole.verses.join() === 'Verse 1,Verse 2');
  const asP = { kind: 'song', songId: 's1', title: 'T', lyrics: 'Words as printed', asPrinted: true, libLyrics: LIB };
  C.set(asP, 'Words as printed, changed');
  check('words kept as printed (no verse matched), edited: no longer as printed', asP.asPrinted === false && asP.edited === true);
  C.cv({ secs: [{ parts: [asP] }] });
  C.back(0, 0);
  check('...Put back: as printed again', asP.asPrinted === true && asP.lyrics === 'Words as printed' && asP.edited === false);
  C.cv({ secs: [{ parts: [p] }] });
  C.edit(0, 0);
  const late = D.lent;
  C.cv({ secs: [{ parts: [] }] });
  const before = p.lyrics;
  late.save('Something else');
  check('a review closed or started again meanwhile is not touched', p.lyrics === before);
  const notLib = { kind: 'song', songId: '', title: 'X' };
  C.cv({ secs: [{ parts: [notLib] }] });
  D.lent = null;
  C.edit(0, 0);
  check('a song not in the library (left out) is not edited', D.lent === null);
  check('the review shows the words and the button for a song from the library', /\(p\.kind === 'song' && p\.songId \? _cvSongWordsHtml\(p, i, j\) : ''\)/.test(fn('_cvDraw')) &&
    /p\.edited \? 'In the song library · its words and chords changed here'/.test(fn('_cvDraw')));
  check('the library\'s words are handed to the review with the song', /if \(libSong\) part\.libLyrics = String\(libSong\.lyrics \|\| ''\);/.test(fn('_cvSongPart')));
  check('...and only the words it keeps are saved in the file (a song entry\'s customLyrics)', /if \(p\.lyrics\) sg\.customLyrics = String\(p\.lyrics\);/.test(fn('_woDocLiturgy')));
  check('LiturgyModule hands the review its two buttons', /cvSongEdit: cvSongEdit, cvSongBack: cvSongBack,/.test(SRC));
} catch (e) { check('the review\'s song edit runs', false, e.stack); }

// ---------------------------------------------------------------- 3. WO: a copy's words
console.log('\n3. WO: a service\'s copy of a song, shown in the key sung and put back in its own');
let W = null;
try {
  const library = { s1: { id: 's1', lyrics: 'D\nLibrary words' } };
  const songs = [
    { id: 'g1', songId: 's1', title: 'Hymn', customLyrics: 'D  A\nThou didst leave', lyrics: 'D  A\nThou didst leave', transposeSteps: 2, serviceSections: ['a'] },
    { id: 'g2', songId: 's1', title: 'Hymn', customLyrics: '', lyrics: 'G\nIts own', transposeSteps: 0 } ];
  const log = [];
  const S = { locked: false, steps: {} };
  const order = { id: 'o', template: { serviceLiturgy: { id: 'F' } }, sectionLayout: [{ id: 'a', title: 'Gather' }], allItems: [] };
  const env = { songOrderSections: songs, isChordLineGlobal: isChord, sbTransposeChordLine: moveChords, sbTransposeSteps: S.steps,
    _lbdLibSong: id => library[id] || null, _sbSungKey: s => 'key+' + (s.transposeSteps || 0),
    _sbmFontGrid: () => 'mono', _sbBaseSongId: s => s.songId, _sbEditKey: b => 'sbedit:' + b, _sbEditWho: () => 'Ada',
    edIsLockedByOther: () => S.locked, _sbSetCopyWords: (sg, w) => { log.push('words ' + sg.id + ' ' + JSON.stringify(w)); sg.customLyrics = w; sg.lyrics = w; },
    _lbdIsActive: () => true, _woLcdInPage: () => false, _lbdPfx: () => 'p_', _lbdUid: () => 'u1', _woStripNum: t => t,
    _woSectionList: () => order.sectionLayout.map(x => ({ id: x.id })), _soSaveSettled: () => { log.push('save'); return Promise.resolve(true); },
    _lbdChange: f => { log.push('change'); return f() !== false; }, _lbdClearClearedFor: () => {}, _lbdNoteCleared: () => {}, _lbdSortSongsByService: () => {},
    _woSongSectionIds: sg => sg.serviceSections || [], _lbdUnplaceSong: () => {}, _woUserClearedTypes: {} };
  const keys = Object.keys(env);
  W = new Function(...keys, 'var currentOrderData = null;\n' +
    ['_sbmStepsOf', '_sbLyrShown', '_sbNpMap', '_sbNormWords', '_woLibSongWords', '_woLibSongBack', '_woLibHeld', '_woLibKeepBg', '_woLibSlides', '_woPadTexts', '_woLibPad'].map(fn).join('\n') +
    '\nreturn { words: _woLibSongWords, back: _woLibSongBack, pad: _woLibPad, hold: function(o) { currentOrderData = o; } };')(...keys.map(k => env[k]));
  W.hold(order);
  const w1 = W.words({ id: 'g1' });
  check('the Builder\'s entry: its own words as stored, shown in the key sung (+2: D A -> E B), the steps, the key',
    w1.stored === 'D  A\nThou didst leave' && w1.shown === 'E  B\nThou didst leave' && w1.steps === 2 && w1.key === 'key+2', JSON.stringify(w1));
  S.steps.g1 = 4;
  check('...a key moved on this device (the Songbook\'s steps) is the key it is shown in', W.words({ id: 'g1' }).shown === 'F#  C#\nThou didst leave');
  delete S.steps.g1;
  const st = W.words({ id: 'x', sourceId: 's1', customizations: { transposeSteps: 2, masterLyrics: 'G\nStored words' }, content: {} });
  check('a stored order item (the Builder does not hold the order): its words and steps from what is stored', st.stored === 'G\nStored words' && st.shown === 'A\nStored words' && st.steps === 2, JSON.stringify(st));
  const own = W.words({ id: 'y', sourceId: 's1', customizations: { customLyrics: 'C\nIts own words', masterLyrics: 'G\nLibrary' } });
  check('...its own words before the library\'s', own.stored === 'C\nIts own words' && own.steps === 0 && own.shown === own.stored);
  check('...with no words stored at all, the library song\'s', W.words({ id: 'z', sourceId: 's1' }).stored === 'D\nLibrary words');
  check('...a live entry with no words of its own: the words it has (its lyrics)', W.words({ id: 'g2' }).stored === 'G\nIts own');
  check('back in the copy\'s own key: with no steps, as typed', W.back({ words: 'X\r\nY', steps: 0 }) === 'X\nY');
  check('...with steps: a line shown goes back as stored, words typed as typed',
    W.back({ words: 'E  B\nThou didst leave us', shown: 'E  B\nThou didst leave', stored: 'D  A\nThou didst leave', steps: 2 }) === 'D  A\nThou didst leave us');
  check('...and a chord line typed or changed is moved back by the steps',
    W.back({ words: 'F#  B\nThou didst leave', shown: 'E  B\nThou didst leave', stored: 'D  A\nThou didst leave', steps: 2 }) === 'E  A\nThou didst leave');
} catch (e) { check('the copy\'s words run', false, e.stack); }

console.log('\n4. WO.libPad: the window\'s songs saved with the rest');
(async () => {
  try {
    if (!W) throw new Error('section 3 did not build');
    const songsOf = () => null;
    // The world of section 3 again, with a log to read.
    const library = { s1: { id: 's1', lyrics: 'D\nLibrary words' } };
    const songs = [{ id: 'g1', songId: 's1', title: 'Hymn', customLyrics: 'D  A\nThou didst leave', lyrics: 'D  A\nThou didst leave', transposeSteps: 2, serviceSections: ['a'] }];
    const log = [];
    const S = { locked: false };
    const order = { id: 'o', template: { serviceLiturgy: { id: 'F' } }, sectionLayout: [{ id: 'a', title: 'Gather' }],
      allItems: [{ id: 'o1', itemType: 'liturgy', sourceId: 'doc_1', title: 'Invocation', sectionId: 'a', slides: [{ index: 0, content: 'L: In the name' }] }] };
    const env = { songOrderSections: songs, isChordLineGlobal: isChord, sbTransposeChordLine: moveChords, sbTransposeSteps: {},
      _lbdLibSong: id => library[id] || null, _sbSungKey: () => 'E', _sbBaseSongId: s => s.songId, _sbEditKey: b => 'sbedit:' + b, _sbEditWho: () => 'Ada',
      edIsLockedByOther: k => { log.push('lock? ' + k); return S.locked; }, _sbSetCopyWords: (sg, w) => { log.push('words ' + sg.id + ' ' + JSON.stringify(w)); sg.customLyrics = w; sg.lyrics = w; },
      _lbdIsActive: () => true, _woLcdInPage: () => false, _lbdPfx: () => 'p_', _lbdUid: () => 'u1', _woStripNum: t => t,
      _woSectionList: () => order.sectionLayout.map(x => ({ id: x.id })), _soSaveSettled: () => { log.push('save'); return Promise.resolve(true); },
      _lbdChange: f => { log.push('change'); return f() !== false; }, _lbdClearClearedFor: () => {}, _lbdNoteCleared: () => {}, _lbdSortSongsByService: () => {},
      _woSongSectionIds: sg => sg.serviceSections || [], _lbdUnplaceSong: () => {}, _woUserClearedTypes: {} };
    const keys = Object.keys(env);
    const X = new Function(...keys, 'var currentOrderData = null;\n' +
      ['_sbmStepsOf', '_sbLyrShown', '_sbNpMap', '_sbNormWords', '_woLibSongWords', '_woLibSongBack', '_woLibHeld', '_woLibKeepBg', '_woLibSlides', '_woPadTexts', '_woLibPad'].map(fn).join('\n') +
      '\nreturn { pad: _woLibPad, hold: function(o) { currentOrderData = o; } };')(...keys.map(k => env[k]));
    X.hold(order);
    const song = { id: 'g1', words: 'E  B\nThou didst leave Thy throne', shown: 'E  B\nThou didst leave', stored: 'D  A\nThou didst leave', steps: 2 };
    const res = await X.pad('o', { origId: 'F', songs: [song], edits: [{ id: 'o1', texts: ['L: In the name of the Father'] }] });
    check('a song\'s words go in with the rest, in ONE change (one Undo), back in the copy\'s own key, written as the Songbook\'s editor writes them; the save waited on',
      res && res.saved === true && res.n === 2 && log.filter(l => l === 'change').length === 1 && log.indexOf('words g1 "D  A\\nThou didst leave Thy throne"') > log.indexOf('change') &&
      log[log.length - 1] === 'save' && songs[0].customLyrics === 'D  A\nThou didst leave Thy throne' && order.allItems[0].slides[0].content === 'L: In the name of the Father', JSON.stringify(log));
    check('...asked whether anybody is editing the song in a Songbook (the song\'s own hold)', log.indexOf('lock? sbedit:s1') >= 0);
    log.length = 0;
    let err = null;
    try { await X.pad('o', { origId: 'F', songs: [Object.assign({}, song, { stored: 'D  A\nThou didst leave' })], edits: [{ id: 'o1', texts: ['L: Changed again'] }] }); } catch (e) { err = e; }
    check('words changed somewhere else since the window opened: refused whole, before anything changes',
      err && err.code === 'changed' && /were changed somewhere else since the window was opened/.test(err.message) && log.indexOf('change') < 0 &&
      order.allItems[0].slides[0].content === 'L: In the name of the Father', err && err.message);
    log.length = 0; err = null;
    S.locked = true;
    const cur = { id: 'g1', words: 'E  B\nNew', shown: 'E  B\nThou didst leave Thy throne', stored: 'D  A\nThou didst leave Thy throne', steps: 2 };
    try { await X.pad('o', { origId: 'F', songs: [cur] }); } catch (e) { err = e; }
    check('someone editing the song in a Songbook: refused whole, saying who', err && err.code === 'held' && /^Ada is editing “Hymn”/.test(err.message) && log.indexOf('change') < 0, err && err.message);
    S.locked = false; log.length = 0;
    const same = await X.pad('o', { origId: 'F', songs: [{ id: 'g1', words: 'E  B\nThou didst leave Thy throne  ', shown: 'E  B\nThou didst leave Thy throne', stored: 'D  A\nThou didst leave Thy throne', steps: 2 }] });
    check('words that come back the same (trailing spaces aside) write nothing', same.same === true && !log.some(l => /^words/.test(l)), JSON.stringify(log));
    const gone = await X.pad('o', { origId: 'F', songs: [{ id: 'nope', words: 'x', shown: '', stored: '', steps: 0 }] });
    check('a song no longer in the order is passed over', gone.same === true);
    check('WO hands the page a copy\'s words and the chord face', /libSongWords: _woLibSongWords, sbFontGrid: function\(\) \{ return _sbmFontGrid\(\); \},/.test(SRC));
  } catch (e) { check('WO.libPad\'s songs run', false, e.stack); }
  pad();
})();

// ---------------------------------------------------------------- 5. Show liturgy's window
function pad() {
  console.log('\n5. Show liturgy\'s window: a song\'s words in the draft');
  try {
    const names = ['_spOutline', '_spoSlidesOf', '_spCompare', '_spCompareSecs', '_spCmpCounts', '_spCmpBits', '_spPadFrom', '_spPadClone', '_spPadSid', '_spPadPid', '_spPadSec', '_spPadWords',
      '_spPadItems', '_spPadCmp', '_spPadSecState', '_spPadBack', '_spPadInsertGone', '_spPadSortParts', '_spPadPlaceSec', '_spPadRevertSec', '_spPadRevertPart', '_spPadPutSec',
      '_spPadPutPart', '_spPadReorder', '_spPadReset', '_spPadPlan', '_spPadSongChanged', '_spPadSongHtml', '_spPadSongsIn', '_spPadSongIn', '_spPadDo', 'spoPadSong', 'spoPadSongBack'];
    const D = { lent: null, draws: 0 };
    const window = { WO: { libSongWords: it => it.id === 'g1' ? { stored: 'D  A\nThou didst leave', shown: 'E  B\nThou didst leave', steps: 2, key: 'E' } : null, sbFontGrid: () => 'mono' },
      lhcLyricsLend: h => { D.lent = h; return true; } };
    const X = new Function('window', 'D', "var SP_PAD_TYPE = { liturgy: 'liturgy', reading: 'scripture', text: 'content', song: 'song' };\n" +
      line(/  var SP_PAD_ICON = [^\n]*;/) + '\n' + line(/  var SP_PAD_LABEL = [^\n]*;/) + '\n' +
      'var _spPad = null;\nfunction _spPadDraw() { D.draws++; }\nfunction _lfE(x) { return String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }\n' +
      names.map(fn).join('\n') + '\nreturn {' + names.map(n => n + ': ' + n).join(', ') + ', set: function(p) { _spPad = p; }, get: function() { return _spPad; } };')(window, D);
    const items = [
      { id: 'o1', itemType: 'liturgy', sourceId: 'doc_1', title: 'Invocation', sectionId: 'a', slides: [{ content: 'L: In the name' }] },
      { id: 'g1', itemType: 'song', title: 'Thou Didst Leave', sectionId: 'a', customizations: { serviceSections: ['a'] } },
      { id: 'g9', itemType: 'song', title: 'Waiting', sectionId: '', customizations: { serviceSections: [] } } ];
    const ol = { items, secs: X._spOutline([{ id: 'a', title: 'Gather' }], items) };
    const base = X._spPadFrom(ol);
    const sp = base.secs[0].parts.find(p => p.kind === 'song');
    check('the draft: a song carries its words as shown (the key sung), as they were, as stored, the steps and the key',
      sp && sp.words === 'E  B\nThou didst leave' && sp.was === sp.words && sp.stored === 'D  A\nThou didst leave' && sp.steps === 2 && sp.sung === 'E' &&
      base.secs[0].parts.find(p => p.kind === 'liturgy').words === undefined, JSON.stringify(sp));
    check('...a song the order lacks words for carries none (nothing to edit)', base.loose.length === 1 && base.loose[0].words === undefined);
    const p0 = X._spPadPlan(base, X._spPadClone(base));
    check('nothing changed: no songs in the plan, nothing to save', p0.songs.length === 0 && p0.any === false, JSON.stringify(p0));
    const d1 = X._spPadClone(base);
    d1.secs[0].parts.find(p => p.kind === 'song').words = 'E  B\nThou didst leave Thy throne';
    const p1 = X._spPadPlan(base, d1);
    check('a song\'s words changed: the plan carries them (id, words, what was shown, what is stored, the steps), and there is something to save',
      p1.any === true && p1.songs.length === 1 && p1.songs[0].id === 'g1' && p1.songs[0].words === 'E  B\nThou didst leave Thy throne' &&
      p1.songs[0].shown === 'E  B\nThou didst leave' && p1.songs[0].stored === 'D  A\nThou didst leave' && p1.songs[0].steps === 2 &&
      !p1.edits.length && !p1.fresh.length && !p1.remove.length, JSON.stringify(p1));
    const d2 = X._spPadClone(base);
    d2.secs[0].parts.find(p => p.kind === 'song').words = 'E  B  \nThou didst leave\n';
    check('...trailing spaces alone are no change', X._spPadPlan(base, d2).songs.length === 0);
    const two = X._spPadClone(d1);
    two.secs.push({ key: 's:b', id: 'b', title: 'Send', entry: null, parts: [X._spPadClone(two.secs[0].parts.find(p => p.kind === 'song'))] });
    check('...a song listed in two sections (stored the old way) is in the plan once', X._spPadPlan(base, two).songs.length === 1);
    const P = { base, draft: X._spPadClone(base), undo: [], redo: [], busy: false };
    X.set(P);
    X.spoPadSong('p:g1');
    check('Words & chords opens the Lyrics & Chords editor on the words in the key sung, saying so',
      D.lent && D.lent.words === 'E  B\nThou didst leave' && /Thou Didst Leave/.test(D.lent.title) && /chords in E/.test(D.lent.title) && D.lent.font === 'mono', D.lent && D.lent.title);
    const h = D.lent;
    h.save('E  B\nThou didst leave Thy throne');
    const q = X._spPadSongIn(P.draft, 'p:g1');
    check('...saved there: the draft takes the words as ONE Undo step and is drawn again; nothing is sent until the window\'s Save',
      q.words === 'E  B\nThou didst leave Thy throne' && P.undo.length === 1 && D.draws === 1 && X._spPadPlan(P.base, P.draft).songs.length === 1);
    h.save('E  B\nThou didst leave Thy throne');
    check('...the same words again make no step', P.undo.length === 1);
    const hS = X._spPadSongHtml(q);
    check('a song changed shows it: Words changed, the way back, and the editor',
      /spp-part--song is-changed/.test(hS) && /Words changed/.test(hS) && /LiturgyModule\.spoPadSongBack\(this\.dataset\.k\)/.test(hS) && /LiturgyModule\.spoPadSong\(this\.dataset\.k\)/.test(hS), hS);
    X.spoPadSongBack('p:g1');
    const q2 = X._spPadSongIn(P.draft, 'p:g1');
    const hU = X._spPadSongHtml(q2);
    check('Put the words back: as they were, one more Undo step; the row says whose words they are and the key sung',
      q2.words === q2.was && P.undo.length === 2 && !/is-changed/.test(hU) && /This service’s words and chords · sung in E/.test(hU) && !/spoPadSongBack/.test(hU), hU);
    P.busy = true; D.lent = null;
    X.spoPadSong('p:g1');
    check('while saving, the editor does not open', D.lent === null);
    P.busy = false;
    X.spoPadSong('p:g1');
    const hLate = D.lent;
    X.set({ base, draft: X._spPadClone(base), undo: [], redo: [], busy: false });
    hLate.save('Something else');
    check('a window closed meanwhile is not touched', X._spPadSongIn(X.get().draft, 'p:g1').words === 'E  B\nThou didst leave');
    check('...a song with no words to edit has no editor button', !/spoPadSong\(/.test(X._spPadSongHtml(base.loose[0])));
    check('the window draws a song as its own row, in a section or in none', /if \(p\.kind === 'song'\) return _spPadSongHtml\(p\);/.test(fn('_spPadPartHtml')) &&
      /if \(p\.kind === 'song'\) return _spPadSongHtml\(p\);\s*return '<div class="spp-part spp-part--lock">/.test(fn('_spPadDraw')));
    check('LiturgyModule hands the window its two buttons', /spoPadSong: spoPadSong, spoPadSongBack: spoPadSongBack,/.test(SRC));
  } catch (e) { check('the window\'s songs run', false, e.stack); }
  finish();
}
