'use strict';
// Harness for the Songs page as a music library, and for adding a song by
// pasting it (gotcha 156).
//
// WHY THIS EXISTS
// The operator, 2026-12-13, with two drawings: the Songs page "more concise
// and more artful ... almost like Spotify and other worship music libraries
// that helps people in glance to look for songs relevant for the worship
// preparation", and adding a song "very simple and straightforward,
// especially when copy and pasting the songs from online", with an animated
// guide.
//
// WHAT IS EASY TO GET WRONG
//   - A chord sheet copied from a website is NOT a song: it carries the
//     site's buttons ("Print", "Transpose"), its heading ("X Chords by Y"),
//     "Key: G" lines, copyright lines that would go up on the wall, NBSPs
//     and tabs that move every chord off its letter, and ChordPro's
//     "[G]Amazing" inline chords. lhcPasteSong takes each out or puts it
//     right; the chord rows' own spacing must come through exactly
//     (gotcha 38). A cue such as "Chorus x2" is wrapped in brackets so the
//     projection's parenthetical strip keeps it off the screen (gotcha 90).
//   - The heading is guessed only from what a heading looks like, and never
//     over a title already typed: a song whose first line is its first
//     lyric must keep it.
//   - A paste fills only EMPTY fields, and "Paste exactly as copied" puts
//     back the raw words and empties the fields that paste filled.
//   - "This Sunday" is the coming SERVICE: Christmas Eve, Ash Wednesday,
//     Maundy Thursday and Good Friday come before the Sunday after them.
//   - The covers are drawn from the song's id, so a song looks the same
//     every time and two songs of one kind still look like two songs.
//   - Hymns and Contemporary do not overlap; an empty shelf is not drawn,
//     except All Songs and My Favourites.
//   - Coming services go through WO's year rule (gotcha 100), never today's
//     year, and leave a songbook's standalone_ pseudo-order out.
//   - An empty search box used to EMPTY the list ("start typing"); a
//     library shows its music.
//
// USAGE
//   node tools/song-finder-library-harness.js                # ../Index.html
//   node tools/song-finder-library-harness.js path/to/file.html
//   node tools/song-finder-library-harness.js <file> --expect-broken
//
// --expect-broken is the negative control, for source from before the
// change (`git show 4ad076c:Index.html > x`): it must fail there.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
if (!fs.existsSync(INDEX)) { console.error('No such file: ' + INDEX); process.exit(1); }
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n').map(l => l.replace(/\r$/, ''));

let passed = 0, failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed++; else failed++;
  console.log((ok ? '  ok    ' : '  FAIL  ') + label);
  if (!ok) {
    console.log('          got  ' + JSON.stringify(got));
    console.log('          want ' + JSON.stringify(want));
  }
}

function fnAt(name, indent) {
  const re = new RegExp('^' + indent + 'function ' + name + '\\s*\\(');
  const i = lines.findIndex(l => re.test(l));
  if (i < 0) throw new Error('not found: ' + name);
  let depth = 0, started = false;
  const out = [];
  for (let k = i; k < lines.length; k++) {
    out.push(lines[k]);
    for (const ch of lines[k]) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  throw new Error('no close for ' + name);
}
const topFn = n => fnAt(n, '');
const modFn = n => fnAt(n, '  ');
function lineOf(re) {
  const l = lines.find(x => re.test(x));
  if (!l) throw new Error('no line ' + re);
  return l;
}
// The lines from the one matching `from` up to (not including) `to`.
function span(from, to) {
  const a = lines.findIndex(l => from.test(l));
  if (a < 0) throw new Error('no start ' + from);
  const b = lines.findIndex((l, i) => i > a && to.test(l));
  if (b < 0) throw new Error('no end ' + to);
  return lines.slice(a, b).join('\n');
}

let G, C, P;
try {
  // The global helpers, over the real chord chain and section tags.
  G = new Function('window', [
    lineOf(/^var CHORD_TOKEN_RE = /), lineOf(/^(var|const) CHORD_NOTES\b/), lineOf(/^(var|const) FLAT_TO_SHARP\b/),
    topFn('lhcChordAscii'), topFn('isChordToken'), topFn('isChordLineGlobal'),
    span(/^var _LHC_SECTION_NAMES = \{/, /^window\.lhcSongFamily = lhcSongFamily;/),
    'return { key: lhcKeyOption, paste: lhcPasteSong, season: lhcSeasonOn, easter: _lhcEaster, tok: isChordToken,',
    '  art: lhcSongArt, fam: lhcSongFamily, tags: lhcNormaliseSectionTags, chordLine: isChordLineGlobal };'
  ].join('\n'))({});

  // The library's own pure helpers, from the core module.
  C = new Function('window', [
    'var _SF_LEAD = /^[\\s!-\\/:-@\\[-`{-~\\u2018-\\u201f]+/;',
    modFn('_sfTitleKey'),
    span(/^  var _SF_SEASONS = \[/, /^  function _sfSplit\(/),
    modFn('_sfSplit'), modFn('_sfSeasonFam'), modFn('_sfNowArt'), modFn('_sfThemesInUse'),
    modFn('_sfShelfKeep'), modFn('_sfShelfExact'), modFn('_sfShelves'),
    lineOf(/^  var _SF_KEY_ORDER = /),
    modFn('_sfKeyGroup'), modFn('_sfKeyRank'), modFn('_sfForTab'), modFn('_sfGroupOf'),
    modFn('_sfComingOrders'),
    'return { keep: _sfShelfKeep, exact: _sfShelfExact, shelves: _sfShelves, keyGroup: _sfKeyGroup,',
    '  forTab: _sfForTab, groupOf: _sfGroupOf, coming: _sfComingOrders };'
  ].join('\n'))({});
  P = span(/^var _asmPasteLast = null;/, /^\/\/ A link: a video goes to the song's media/);
} catch (e) {
  if (EXPECT_BROKEN) { console.log('--expect-broken: ' + e.message + ', as expected.'); process.exit(0); }
  throw e;
}

// ── 1. a key read off a page ─────────────────────────────────────────────
console.log('\na key, as the form names it');
check('Bb is the form\'s A#', G.key('Bb'), 'A#');
check('"B flat" too', G.key('B flat'), 'A#');
check('Ebm is D#m', G.key('Ebm'), 'D#m');
check('"F# minor" is F#m', G.key('F# minor'), 'F#m');
check('the sharp sign is read', G.key('C♯'), 'C#');
check('"G major" is G', G.key('G major'), 'G');
check('Cb is B (the form has no Cb)', G.key('Cb'), 'B');
check('a word that is not a key is nothing', G.key('Hm'), '');
check('nothing is nothing', G.key(null), '');

// ── 2. a chord sheet copied from a website ───────────────────────────────
console.log('\na chord sheet copied from a website');
const NB = ' ';
const web = [
  'Lantern Hill Chords by Ada Example',
  'Transpose', 'Print', 'Autoscroll',
  'Key: Bb', 'Capo: 1', 'Tempo: 72 bpm', 'Time: 6/8',
  '',
  'Verse 1:',
  'G' + NB.repeat(10) + 'C' + NB.repeat(6) + 'G',
  'Sing of the lantern on the hill',
  '', '', '',
  'Chorus x2',
  '[G]Light the [D]way',
  '',
  'CCLI Song # 1234567',
  '© 2020 Example Music'
].join('\r\n');
const r = G.paste(web);
check('the heading gives the title', r.title, 'Lantern Hill');
check('  and the artist', r.artist, 'Ada Example');
check('  and is taken off the words', r.titleFrom, 'heading');
check('the key line is read as the form\'s key', r.key, 'A#');
check('the tempo', r.bpm, '72');
check('the time signature', r.time, '6/8');
check('the capo is noted, not kept in the words', r.capo, '1');
check('the website\'s buttons are counted', r.dropped.ui, 3);
check('the copyright lines are counted', r.dropped.copyright, 2);
check('the words come out as the band reads them', r.lyrics, [
  '[Verse 1]',
  'G          C      G',
  'Sing of the lantern on the hill',
  '',
  '(Chorus x2)',
  'G         D',
  'Light the way'
].join('\n'));
check('a section was marked', r.sections, 1);
check('inline chords were found', r.chordPro, true);
check('two chord lines', r.chordLines, 2);

console.log('\nthe parts of it, one by one');
check('a NBSP is a space, so a chord keeps its column',
  G.paste('C' + NB + NB + NB + 'G\nAmazing grace').lyrics, 'C   G\nAmazing grace');
check('a tab goes to the next column of four',
  G.paste('C\tG\tD\nOne two three four five').lyrics, 'C   G   D\nOne two three four five');
check('a chord row\'s spacing comes through exactly',
  G.paste('G              G7  C         G\nAmazing grace, how sweet the sound').lyrics,
  'G              G7  C         G\nAmazing grace, how sweet the sound');
check('[G]word is a chord over its word',
  G.paste('[G]Amazing [C]grace').lyrics, 'G       C\nAmazing grace');
check('two inline chords never touch',
  G.paste('[G][C]Glory').lyrics, 'G C\nGlory');
check('a bracket that is not a chord is left as it is',
  G.paste('Sing [softly] now').lyrics, 'Sing [softly] now');
check('"Repeat Chorus" is a cue, in brackets', G.paste('Repeat Chorus').lyrics, '(Repeat Chorus)');
check('"Chorus x2" too', G.paste('Chorus x2').lyrics, '(Chorus x2)');
check('  and "(Bridge)" stays as it is', G.paste('(Bridge)').lyrics, '(Bridge)');
check('"Verse 2 :" is a section marker', G.paste('Verse 2 :\nWords').lyrics, '[Verse 2]\nWords');
check('a lyric that starts with a section\'s word is still a lyric',
  G.paste('Chorus of angels sing').lyrics, 'Chorus of angels sing');
check('two blank lines are one, and none at the ends',
  G.paste('\n\nOne\n\n\n\nTwo\n\n').lyrics, 'One\n\nTwo');
check('indentation the whole song shares goes, its chords stay over their words',
  G.paste('    G     C\n    Amazing grace').lyrics, 'G     C\nAmazing grace');
check('[ch] tags from a chord site are taken off',
  G.paste('[ch]G[/ch]\nAmazing').lyrics, 'G\nAmazing');
check('"No capo" is left out', G.paste('No capo\nAmazing grace').lyrics, 'Amazing grace');
check('a tempo of 900 is no tempo', G.paste('Tempo: 900\nWords').bpm, '');

console.log('\nChordPro');
const cp = G.paste('{title: Lantern Hill}\n{artist: Ada Example}\n{key: F#m}\n{soc}\n[A]Light the [E]way\n{eoc}');
check('{title} is the title', cp.title, 'Lantern Hill');
check('{artist} the artist', cp.artist, 'Ada Example');
check('{key} the key', cp.key, 'F#m');
check('{soc} opens a chorus', cp.lyrics, '[Chorus]\nA         E\nLight the way');

console.log('\nthe heading, and when it is not one');
const by = G.paste('Lantern Hill\nby Ben Sample\n\nVerse\nC\nWords here');
check('a first line then "by ..." is title and artist', [by.title, by.artist], ['Lantern Hill', 'Ben Sample']);
check('  and both lines are taken off', by.lyrics, '[Verse]\nC\nWords here');
check('the title already typed is taken off the top',
  [G.paste('Lantern Hill\n\nC  G\nWords', { title: 'lantern  HILL' }).lyrics,
   G.paste('Lantern Hill\n\nC  G\nWords', { title: 'lantern  HILL' }).titleFrom], ['C  G\nWords', 'same']);
const lone = G.paste('Amazing Grace\n\nG      C\nAmazing grace\nHow sweet\nThe sound\nThat saved');
check('a short line on its own over a song is its title', lone.title, 'Amazing Grace');
check('  and comes off', lone.lyrics.split('\n')[0], 'G      C');
check('not over a title already typed',
  G.paste('Amazing Grace\n\nG      C\nAmazing grace\nHow sweet\nThe sound\nThat saved', { title: 'Something Else' }).lyrics.split('\n')[0],
  'Amazing Grace');
check('not when the song is too short to be sure',
  G.paste('Saved by grace\n\nI am saved').title, '');
check('a first lyric with a line straight under it is a lyric',
  G.paste('Saved by grace\nG\nI am saved').lyrics, 'Saved by grace\nG\nI am saved');
check('a first chord line is never a heading',
  G.paste('G   C\n\nWords\nmore\nmore\nmore').title, '');
check('the saved words go through the app\'s own section rule',
  G.tags(G.paste('Verse:\nOne').lyrics), '[Verse]\nOne');

// ── 3. the coming service ────────────────────────────────────────────────
console.log('\nthe coming service, worked out from the date');
const on = d => G.season(new Date(d + 'T12:00:00'));
const SEASONS = [
  ['2026-11-29', '1st Sunday of Advent', 'advent'],
  ['2026-12-13', '3rd Sunday of Advent', 'advent'],
  ['2026-12-16', '4th Sunday of Advent', 'advent'],
  ['2026-12-21', 'Christmas Eve', 'christmas'],
  ['2026-12-27', 'Christmas', 'christmas'],
  ['2027-01-03', 'Christmas', 'christmas'],
  ['2027-01-10', 'Epiphany', 'epiphany'],
  ['2027-02-07', 'Transfiguration', 'epiphany'],
  ['2027-02-08', 'Ash Wednesday', 'lent'],
  ['2027-02-14', '1st Sunday in Lent', 'lent'],
  ['2027-03-14', '5th Sunday in Lent', 'lent'],
  ['2027-03-21', 'Palm Sunday', 'holyweek'],
  ['2027-03-22', 'Maundy Thursday', 'holyweek'],
  ['2027-03-26', 'Good Friday', 'holyweek'],
  ['2027-03-28', 'Easter Day', 'easter'],
  ['2027-04-04', '2nd Sunday of Easter', 'easter'],
  ['2027-05-16', 'Day of Pentecost', 'pentecost'],
  ['2027-05-23', 'Holy Trinity Sunday', 'trinity'],
  ['2027-07-04', 'Sunday after Pentecost', 'ordinary'],
  ['2026-10-25', 'Reformation Sunday', 'reformation'],
  ['2026-11-22', 'Christ the King Sunday', 'christking']
];
SEASONS.forEach(([d, name, key]) => check(d + ' is ' + name, [on(d).name, on(d).key], [name, key]));
check('Easter 2027 is 28 March', G.easter(2027).toDateString(), new Date(2027, 2, 28).toDateString());
check('Easter 2026 is 5 April', G.easter(2026).toDateString(), new Date(2026, 3, 5).toDateString());
check('a song tagged for any Sunday of Advent suits Advent', on('2026-12-13').match.test('Advent 1st Sunday'), true);
check('the exact Sunday\'s own tag is its form value', on('2026-12-13').tags, ['Advent 3rd Sunday']);
check('Lent takes its weekday services too', ['Lent', 'Maundy Thursday', 'Good Friday'].every(v => on('2027-03-07').match.test(v)), true);
check('Christmas is not Advent', on('2026-12-27').match.test('Advent 1st Sunday'), false);

// ── 4. the covers ────────────────────────────────────────────────────────
console.log('\na cover for every song');
const hymn = { id: 'song_1', title: 'Lantern Hill', style: 'Traditional Hymn', season: '' };
const adv = { id: 'song_2', title: 'Lantern Hill', style: 'Contemporary', season: 'Advent 2nd Sunday, Christmas' };
check('a song\'s first season decides its family', G.fam(adv), 'advent');
check('"All Seasons" is no season', G.fam({ season: 'All Seasons', style: 'Contemporary' }), '');
check('a hymn is a hymn', G.fam(hymn), 'hymn');
check('Good Friday is Lent', G.fam({ season: 'Good Friday' }), 'lent');
check('the same song draws the same cover', G.art(adv) === G.art(adv), true);
check('two songs of one kind are drawn apart',
  G.art({ id: 'song_3', style: 'Contemporary' }) !== G.art({ id: 'song_4', style: 'Contemporary' }), true);
check('the cover says its family', /sf-art--advent/.test(G.art(adv)) && /sf-art--hymn/.test(G.art(hymn)), true);
check('a song of no family takes a mixed palette', /sf-art--mix/.test(G.art({ id: 'x', style: 'Contemporary' })), true);
check('the cover carries no title (nothing to escape)', G.art(adv).indexOf('Lantern') < 0, true);
check('it is hidden from a screen reader', /aria-hidden="true"/.test(G.art(adv)), true);

// ── 5. the shelves and tabs ──────────────────────────────────────────────
console.log('\nthe shelves');
const advNow = on('2026-12-13');
const SONGS = [
  { id: 'a', title: 'Amazing Grace', style: 'Traditional Hymn', season: 'All Seasons', key: 'G' },
  { id: 'b', title: 'Be Thou My Vision', style: 'Contemporary Hymn', season: '', key: 'D' },
  { id: 'c', title: 'Come Thou Long', style: 'Contemporary', season: 'Advent 3rd Sunday', key: 'F' },
  { id: 'd', title: 'Doxology', style: 'Contemporary', season: 'Advent 1st Sunday', key: 'Am' },
  { id: 'e', title: '"Every Praise"', style: 'Gospel', season: 'Easter', key: '' },
  { id: 'f', title: '10,000 Reasons', style: 'Contemporary', season: 'Ordinary Sunday', key: 'Bb' }
];
const ids = (shelf, ctx) => SONGS.filter(s => C.keep(s, shelf, ctx || { favs: ['b'], now: advNow })).map(s => s.id);
check('Hymns are every hymn, contemporary hymns too', ids('hymns'), ['a', 'b']);
check('Contemporary leaves the hymns out', ids('contemporary'), ['c', 'd', 'f']);
// The generic Seasonal card went on 2026-12-14 (gotcha 159): a card per
// season says the same thing and says which, and "All Seasons" and "Ordinary
// Sunday" fall out of every one of them without being counted out by hand.
check('a season card takes every value of its family', ids('season:advent'), ['c', 'd']);
check('  and leaves "All Seasons" and ordinary Sundays out', ids('season:easter'), ['e']);
check('Favourites are this device\'s', ids('favs'), ['b']);
check('This Sunday is the coming season\'s', ids('now'), ['c', 'd']);
check('  with no season known it holds nothing', ids('now', { favs: [], now: null }), []);
check('no shelf keeps everything', ids(''), ['a', 'b', 'c', 'd', 'e', 'f']);
check('the exact Sunday\'s songs are known', SONGS.filter(s => C.exact(s, advNow)).map(s => s.id), ['c']);
const sh = C.shelves(SONGS, advNow, []);
check('the library\'s own row, in order', sh.filter(x => x.row === 'main').map(s => s.key), ['', 'now', 'hymns', 'contemporary', 'favs']);
check('  counted', sh.filter(x => x.row === 'main').map(s => s.n), [6, 2, 2, 3, 0]);
check('  then the church year, every season whether or not it has songs',
  sh.filter(x => x.row === 'season').length, 9);
check('  This Sunday is named for it', [sh[1].label, sh[1].sub], ['Advent', '3rd Sunday of Advent · 13 Dec']);
const few = C.shelves([SONGS[0]], on('2027-07-04'), []);
check('an empty shelf is not drawn, but All Songs and Favourites are',
  few.filter(s => s.row === 'main').map(s => s.key), ['', 'hymns', 'favs']);

console.log('\nthe tabs');
check('a key is its root and its kind', ['G', 'Am', 'Bb', 'F#m', 'Cmaj7', ''].map(C.keyGroup),
  ['G major', 'A minor', 'Bb major', 'F# minor', 'C major', 'No key set']);
check('By Key is the circle\'s order, majors first, no key last',
  C.forTab(SONGS, 'key').map(s => s.id), ['b', 'c', 'a', 'f', 'd', 'e']);
check('  and keeps the list\'s order within a key',
  C.forTab([{ id: 1, key: 'G' }, { id: 2, key: 'C' }, { id: 3, key: 'G' }], 'key').map(s => s.id), [2, 1, 3]);
check('any other tab keeps the list as sorted', C.forTab(SONGS, 'az'), SONGS);
check('A-Z heads a song by its first letter, past a quote',
  SONGS.map(s => C.groupOf(s, 'az')), ['A', 'B', 'C', 'D', 'E', '#']);
check('All Songs has no headings', C.groupOf(SONGS[0], 'all'), null);

console.log('\nthe coming services');
const WHEN = o => o.t;
const ORDERS = [
  { id: 'o1', t: new Date(2026, 11, 20).getTime() },
  { id: 'standalone_x', t: new Date(2026, 11, 14).getTime() },
  { id: 'o2', t: new Date(2026, 11, 13).getTime() },
  { id: 'o3', t: new Date(2026, 11, 6).getTime() },
  { id: 'o4', t: NaN },
  { id: 'o5', t: new Date(2026, 11, 24).getTime() },
  { id: 'o6', t: new Date(2027, 0, 3).getTime() }
];
const now = new Date(2026, 11, 13, 15, 0).getTime();
check('the soonest three, today\'s included, a songbook and the past left out',
  C.coming(ORDERS, WHEN, now, 3).map(x => x.o.id), ['o2', 'o1', 'o5']);
check('no year rule, nothing said', C.coming(ORDERS, null, now, 3), []);

// ── 6. the paste box ─────────────────────────────────────────────────────
console.log('\nthe paste box');
function fakeDom() {
  const els = {};
  const mk = (id, extra) => (els[id] = Object.assign({
    id, value: '', tagName: 'INPUT', hidden: false, innerHTML: '', selectionStart: 0, selectionEnd: 0,
    events: [], dispatchEvent(e) { this.events.push(e.type); },
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    querySelectorAll() { return []; }, classList: { toggle() {} }, focus() {}
  }, extra || {}));
  mk('newSongPasteBox', { tagName: 'TEXTAREA' });
  mk('newSongTitle'); mk('newSongArtist'); mk('newSongBpm');
  mk('newSongKey', { tagName: 'SELECT', options: ['', 'G', 'A#', 'F#m'].map(v => ({ value: v })) });
  mk('newSongTimeSignature', { tagName: 'SELECT', options: ['', '4/4', '3/4'].map(v => ({ value: v })) });
  mk('newSongPastePreview', { hidden: true }); mk('newSongPasteNote', { hidden: true });
  return els;
}
function runPaste(setup) {
  const els = fakeDom();
  if (setup) setup(els);
  const saved = [];
  const doc = { getElementById: id => els[id] || null, querySelectorAll: () => [] };
  const api = new Function('document', 'window', 'lhcPasteSong', 'lhcNormaliseSectionTags', 'isChordLineGlobal',
    '_asmSetNewLyrics', 'escapeHtml', 'Event', P +
    '\nreturn { handle: _asmPasteHandle, asCopied: window.asmPasteAsCopied, html: _asmPastePreviewHtml };')(
    doc, {}, G.paste, G.tags, G.chordLine, t => saved.push(t),
    s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    function Event(type) { this.type = type; });
  return { els, saved, api };
}
let T = runPaste();
T.api.handle(web);
check('the box holds the tidied words', T.els.newSongPasteBox.value, r.lyrics);
check('  and the song takes them, section tags as the app writes them', T.saved[T.saved.length - 1], G.tags(r.lyrics));
check('empty fields are filled', [T.els.newSongTitle.value, T.els.newSongArtist.value, T.els.newSongKey.value, T.els.newSongBpm.value],
  ['Lantern Hill', 'Ada Example', 'A#', '72']);
check('  and told so', T.els.newSongTitle.events.indexOf('input') >= 0, true);
check('a time the form does not offer is not forced in', T.els.newSongTimeSignature.value, '');
check('the note says what was done', /Tidied:/.test(T.els.newSongPasteNote.innerHTML) && /Filled in: title, artist, key, tempo/.test(T.els.newSongPasteNote.innerHTML), true);
check('  and offers it back as copied', /Paste exactly as copied/.test(T.els.newSongPasteNote.innerHTML), true);
T.api.asCopied();
check('"as copied" puts back the raw words', T.els.newSongPasteBox.value, web.replace(/\r\n/g, '\n'));
check('  and empties the fields that paste filled', [T.els.newSongTitle.value, T.els.newSongArtist.value, T.els.newSongKey.value, T.els.newSongBpm.value], ['', '', '', '']);

T = runPaste(els => { els.newSongTitle.value = 'My Own Name'; els.newSongKey.value = 'G'; });
T.api.handle(web);
check('a field already typed is never written over', [T.els.newSongTitle.value, T.els.newSongKey.value], ['My Own Name', 'G']);

T = runPaste(els => { const b = els.newSongPasteBox; b.value = 'One\n\nThree'; b.selectionStart = 5; b.selectionEnd = 5; });
T.api.handle('Two');
check('a paste into words already there goes where the cursor is', T.els.newSongPasteBox.value, 'One\n\nTwoThree');
check('  and the cursor ends after it', T.els.newSongPasteBox.selectionStart, 8);

T = runPaste();
T.api.handle('Plain words');
check('words that needed nothing offer no "as copied"', /Paste exactly as copied/.test(T.els.newSongPasteNote.innerHTML), false);
check('the preview colours a chord line, a tag, a cue and words',
  T.api.html('[Verse 1]\nG    C\nAmazing grace\n\n(Chorus x2)'),
  '<div class="pv-tag"><span>Verse 1</span></div><div class="pv-ch">G    C</div><div class="pv-w">Amazing grace</div><div class="pv-gap"></div><div class="pv-cue">(Chorus x2)</div>');
check('  and escapes what it shows', /&lt;b&gt;/.test(T.api.html('<b>bold</b>')), true);

// ── 7. the page, wired ───────────────────────────────────────────────────
console.log('\nthe page, wired');
const renderSongs = modFn('renderSongs');
check('an empty search box no longer empties the library', /if \(!q && !forceShow\)/.test(renderSongs), false);
check('  the list is drawn by the library\'s own lister', /_sfListHtml\(songsToShow\)/.test(renderSongs), true);
check('  and the shelves, tabs and rail with it', /_sfRenderChrome\(filtered\.length\)/.test(renderSongs), true);
check('the shelf filter runs before the sort', /_sfShelfKeep\(s, f\.shelf/.test(modFn('applyFiltersAndSort')), true);
check('WO lends its year rule, not a copy of it', /orderWhen: _woOrderWhen,/.test(SRC), true);
['sfShelves', 'sfTabsRow', 'sfSideRail', 'asmGuide', 'asmPaste', 'newSongPasteBox', 'newSongLinkInput', 'newSongDupes', 'newSongPastePreview']
  .forEach(id => check('#' + id + ' is on the page', SRC.indexOf('id="' + id + '"') >= 0, true));
check('the page is the Music Library', /<section id="songFinderView" class="sf-ml"/.test(SRC), true);
// (2026-12-24) "Swap the places between the songs and the categories. The
// individual songs should take priority." Three rows of cards above the
// catalogue put the first song 888px down a 1500x900 screen.
check('the songs come before the categories in the page',
  SRC.indexOf('id="sfResultsGrid"') < SRC.indexOf('id="sfShelves"'), true);
// ...which means a card chosen at the foot changes a list that is off the
// TOP of the screen, where before it was off the bottom. Either way now.
check('  a category chosen brings the catalogue back into view, either way',
  /if \(ct < 0 \|\| ct > window\.innerHeight \* 0\.85\) card\.scrollIntoView/.test(modFn('sfShelf')), true);
// "When clicking into a song ... make the top of the box sit at the edge of
// the screen" -- the panel is drawn inline only at 1080px and up; below it
// the same element is a fixed overlay and the page behind does not move.
check('a song opens with its own panel at the top of the screen',
  /_lpScrollPanelToTop\(\);/.test(modFn('openLyricsPreviewModal')), true);
const lpTop = (() => { try { return topFn('_lpScrollPanelToTop') || ''; } catch (e) { return ''; } })();
check('  only where that panel is drawn inline in the page',
  /if \(!modal \|\| !panel \|\| modal\.parentNode !== panel\) return;/.test(lpTop), true);
check('  after two frames: opening narrows the list and the page relayouts',
  /requestAnimationFrame\(function\(\) \{\s*\n?\s*requestAnimationFrame/.test(lpTop.replace(/\r/g, '')), true);
check('  the scroll Back puts the page to is captured before this runs',
  modFn('openLyricsPreviewModal').indexOf('STATE._sfScrollRestore = {') < modFn('openLyricsPreviewModal').indexOf('_lpScrollPanelToTop();'), true);
check('the search says what it searches', /Search songs by the start of their title/.test(SRC), true);
check('Ctrl+K focuses it as / does', /var ck = \(e\.ctrlKey \|\| e\.metaKey\) && !e\.altKey && \(e\.key === 'k' \|\| e\.key === 'K'\);\s*if \(!ck && /.test(SRC), true);
const chooser = SRC.slice(SRC.indexOf('asc-content--ml'), SRC.indexOf('asc-content--ml') + 6000);
['addSongPaste()', 'addSongFromLink()', 'lhcSongGuideOpen('].forEach(h => check('the chooser offers ' + h, chooser.indexOf(h) >= 0, true));
check('a pasted song\'s words reach the box from the full editor',
  /currentLyricsMode === 'new' && typeof _asmPasteSync === 'function'\) _asmPasteSync\(lyrics\);/.test(topFn('saveLyricsEditor')), true);
check('every way the form sets its words fills the box', /_asmPasteSync\(text\);/.test(topFn('_asmSetNewLyrics')), true);
const openForm = SRC.slice(SRC.indexOf('window.openAddSongForm = function('), SRC.indexOf('window.openAddSongForm = function(') + 2500);
check('a form opened again starts empty', /_asmPasteReset\(\);/.test(openForm), true);
check('a click outside a form with words in it asks first', /_asmHasWork\(\)[\s\S]{0,200}lhcAskToast/.test(topFn('_asmPasteInit')), true);

console.log('\nthe guide');
const pasteFn = SRC.slice(SRC.indexOf('window.addSongPaste = function('), SRC.indexOf('window.addSongFromLink = function('));
check('first time on a device, Paste plays the guide first', /if \(!_sgSeen\(\)\) \{ lhcSongGuideOpen\(go\); return; \}/.test(pasteFn), true);
check('  "first time" is kept on the device', /var _SG_SEEN_KEY = 'lhc_song_guide_seen_v1';/.test(SRC) && /localStorage\.getItem\(_SG_SEEN_KEY\) === '1'/.test(topFn('_sgSeen')), true);
// The guide is a real case (gotcha 158): Google, the results weighed, Ultimate
// Guitar opened, the song selected as on a phone -- its first section heading
// held, the lower handle dragged to its last line, Copy tapped -- then held and
// pasted into Add Song, named and saved.
const FR = new Function(span(/^var _SG_QUERY = /, /^function _sgStage\(/) + '\nreturn [_SG_QUERY, _SG_FRAMES];')();
const QUERY = FR[0], FRAMES = FR[1];
const CAPS = new Function(span(/^var _SG_CAPS = \[/, /^var _SG_PRE = \[/) + '\nreturn _SG_CAPS;')();
const at = FRAMES.map(f => f[0]);
const opt = f => f[4] || {};
const has = (f, c) => (' ' + f[2] + ' ').indexOf(' ' + c + ' ') >= 0;
const first = test => FRAMES.findIndex(test);
check('the frames run in time order', at.every((t, i) => !i || t > at[i - 1]), true);
check('the guide runs between twenty and thirty-five seconds', at[at.length - 1] >= 20000 && at[at.length - 1] <= 35000, true);
check('  through all four steps, in order', FRAMES.map(f => f[1]).filter((v, i, a) => a.indexOf(v) === i), [1, 2, 3, 4]);
check('every frame is in one scene of the browser', FRAMES.every(f => ['sc-home', 'sc-res', 'sc-ug'].filter(c => has(f, c)).length === 1), true);
check('  Google, then its results, then the chord site, then Add Song',
  ['sc-home', 'sc-res', 'sc-ug', 'is-app'].map(c => first(f => has(f, c))).every((v, i, a) => v >= 0 && (!i || v > a[i - 1])), true);
check('what is typed into Google is the operator\'s own search', QUERY, 'amazing grace chords');
const typed = first(f => opt(f).type && opt(f).type[0] === 'gq' && opt(f).type[1] === QUERY), gbtn = first(f => f[3] === 'gbtn');
check('  typed into the box, then Google Search tapped, before the results come',
  typed >= 0 && typed < gbtn && has(FRAMES[gbtn + 1], 'is-tap') && gbtn + 1 < first(f => has(f, 'sc-res')), true);
const res = FRAMES.filter(f => has(f, 'sc-res'));
check('the finger weighs the third result, the second, then the first',
  res.map(f => opt(f).hover).filter((v, i, a) => v && a.indexOf(v) === i), ['r3', 'r2', 'r1']);
check('  and taps the first', res.filter(f => has(f, 'is-tap')).map(f => opt(f).hover), ['r1']);
check('the guide says any chord site works, and that Ultimate Guitar is the easiest',
  CAPS.some(c => /Any of them works; Ultimate Guitar is the easiest to copy from/.test(c)), true);
const scrollAt = first(f => opt(f).scroll === 'refrain'), holdAt = first(f => has(f, 'is-hold') && !has(f, 'is-app'));
const selAt = first(f => opt(f).sel), dragAt = first(f => opt(f).drag), copyAt = first(f => f[3] === 'copy'), appAt = first(f => has(f, 'is-app'));
check('the page scrolls to the song, then the finger holds its first section heading',
  scrollAt >= 0 && scrollAt < holdAt && FRAMES[holdAt - 1][3] === 'refrain', true);
check('  which selects it, with the phone\'s menu; then the lower handle is dragged',
  holdAt < selAt && has(FRAMES[selAt], 'is-menu') && selAt < dragAt && FRAMES[dragAt - 1][3] === 'hdlb' && !has(FRAMES[dragAt], 'is-menu'), true);
check('  then Copy is tapped from the menu, before Add Song',
  dragAt < copyAt && has(FRAMES[copyAt], 'is-menu') && has(FRAMES[copyAt + 1], 'is-tap') && has(FRAMES[copyAt + 1], 'is-menu') && copyAt < appAt, true);
check('the selection starts at the first section heading',
  /d\[0\] === 'T' && d\[1\] === '\[Refrain\]' \? ' data-sg="refrain"'/.test(topFn('_sgBuild')) && /all\.indexOf\(_sgEl\('refrain'\)\)/.test(topFn('_sgSongLines')), true);
check('  and the drag ends on the song\'s last line',
  /if \(!ms\) \{ tick\(lines\.length - 1\); return; \}/.test(topFn('_sgDrag')) && /Math\.round\(ms \* \(k \+ 1\) \/ lines\.length\)/.test(topFn('_sgDrag')), true);
const boxHold = first(f => has(f, 'is-app') && has(f, 'is-hold')), pasteAt = first(f => f[3] === 'paste');
check('in Add Song the finger holds Lyrics & Chords, then taps Paste',
  boxHold > appAt && opt(FRAMES[boxHold]).focus === 'box' && boxHold < pasteAt && has(FRAMES[pasteAt], 'is-pmenu') && has(FRAMES[pasteAt + 1], 'is-tap'), true);
check('  the words are pasted, then tidied, then saved',
  ['is-pasted', 'is-tidy', 'is-saved'].map(c => first(f => has(f, c))).every((v, i, a) => v > pasteAt && (!i || v > a[i - 1])), true);
check('the title and the artist are typed after the paste, before Save',
  ['title', 'artist'].map(k => first(f => opt(f).type && opt(f).type[0] === k)).every(i => i > first(f => has(f, 'is-tidy')) && i < first(f => has(f, 'is-saving'))), true);

console.log('\nthe song in the guide: Amazing Grace, its traditional words');
const SONG = new Function(span(/^var _SG_SONG = \[/, /^var _sgTimers = /) + '\nreturn _SG_SONG;')();
const bad = SONG.filter(d => {
  if (d[0] === 'T') return d.length !== 2 || !/^\[[A-Za-z0-9 ]+\]$/.test(d[1]);
  if (d[0] === 'C') return d.length < 3 || d.length % 2 !== 1 || d.some((x, i) => i && (i % 2 ? typeof x !== 'number' : !G.tok(x)));
  if (d[0] === 'L') return d.length !== 2 || typeof d[1] !== 'string' || !d[1].trim();
  if (d[0] === 'B') return d.length !== 1;
  return true;
});
check('every line is a section tag, chords at columns, a line of words or a blank', bad, []);
check('  it starts at its first section heading, [Refrain], as the operator\'s selection does', SONG[0], ['T', '[Refrain]']);
check('  its first line is the hymn\'s own', (SONG.find(d => d[0] === 'L') || [])[1], 'Amazing Grace, how sweet the sound');
// "Amazing Grace (My Chains Are Gone)" adds a chorus under copyright; none of
// its tell-tale words may be in the guide's song.
check('  never the chorus under copyright', SONG.filter(d => d[0] === 'L' && /\b(chains|ransomed|flood|unending)\b/i.test(d[1])).length, 0);
check('  every chord row sits over a line of words, inside it',
  SONG.every((d, i) => d[0] !== 'C' || (SONG[i + 1] && SONG[i + 1][0] === 'L' && d[d.length - 2] < SONG[i + 1][1].length)), true);
check('the tidy note counts the sections the song has', /secs \+ ' sections marked<\/div>/.test(topFn('_sgBuild')) && SONG.filter(d => d[0] === 'T').length, 5);

console.log('\nthe guide plays');
const play = topFn('_sgPlay');
check('reduced motion shows the last frame, still', /prefers-reduced-motion[\s\S]{0,300}sg--still/.test(play), true);
check('  by putting every frame\'s end state in place at once', /if \(still\) \{ _SG_FRAMES\.forEach\(function\(f\) \{ _sgShow\(f, true\); \}\); return; \}/.test(play), true);
check('Replay starts from nothing typed, selected or scrolled', /_sgStop\(\);\s*_sgReset\(\);/.test(play), true);
check('  the selection\'s handles go with it', /\.sg-hdl'\)\.forEach\(function\(h\) \{ h\.style\.display = 'none'; \}\)/.test(topFn('_sgReset')), true);
check('the finger lands on what it points at, measured, at any size', /getBoundingClientRect\(\)/.test(topFn('_sgCursorTo')) && /Array\.isArray\(key\)/.test(topFn('_sgCursorTo')), true);

// A phone shows what a desk shows (the operator, 2026-12-14): the scene is
// laid out once, at a desk's size, and scaled to the stage.
console.log('\nthe same on a phone as on a desk');
const gcss = SRC.slice(SRC.indexOf('/* ── the guide (gotcha 158)'), SRC.indexOf('<style id="sf-songbooks-modal-css">'));
const sceneRule = (gcss.match(/\.sg-scene \{([^}]*)\}/) || [])[1] || '';
check('the scene has one size of its own, in pixels', /width:\d+px; height:\d+px/.test(sceneRule) && /font-size:[\d.]+px/.test(sceneRule), true);
check('  scaled from its top left corner', /transform-origin:0 0/.test(sceneRule), true);
check('  nothing in the guide is sized by the screen\'s width', /cqw|\bvw\b/.test(gcss), false);
const phone = (gcss.match(/@media \(max-width:640px\) \{([\s\S]*?)\n  \}/) || [])[1] || '';
check('a phone\'s own rules change only the frame round the scene', phone.length > 0 && !/\.sg-(scene|web|app|ug|g-|r-|paste|cursor|stage\.)/.test(phone) && !/aspect-ratio/.test(phone), true);
check('the markup puts the whole scene inside it', /<div class="sg-stage" id="sgStage"[^>]*><div class="sg-scene">/.test(SRC), true);
{
  // _sgFit over a stand-in stage of a phone's width
  const scene = { offsetWidth: 880, style: {} };
  const stage = { clientWidth: 346, querySelector: () => scene };
  new Function('_sgStage', topFn('_sgFit') + '\n_sgFit();')(() => stage);
  check('_sgFit scales the scene to the stage\'s width', scene.style.transform, 'scale(' + (346 / 880) + ')');
  // _sgCursorOn places the finger as a share of the scene, not in its pixels
  let at = null;
  const box = { left: 10, top: 200, width: 346, height: 194.625 };
  new Function('_sgStage', '_sgCursorAt', topFn('_sgCursorOn') + '\n_sgCursorOn(10 + 173, 200 + 97.3125);')(
    () => ({ querySelector: () => ({ getBoundingClientRect: () => box }) }), (x, y) => { at = [x, y]; });
  check('the finger is placed by share of the scene, whatever its scale', at, ['50%', '50%']);
}
check('every measured place goes through it', /_sgCursorOn\(/.test(topFn('_sgCursorTo')) && /_sgCursorOn\(/.test(topFn('_sgDrag')) && !/'px'/.test(topFn('_sgCursorTo') + topFn('_sgDrag')), true);
check('the guide fits itself when it opens and when the stage changes size', /_sgFit\(\);\s*_sgPlay\(\);/.test(SRC) && /new ResizeObserver\(_sgFit\)/.test(SRC), true);

// ── 8. the look ──────────────────────────────────────────────────────────
console.log('\nthe look');
const css = SRC.slice(SRC.indexOf('<style id="sf-music-library-css">'), SRC.indexOf('</style>', SRC.indexOf('<style id="sf-music-library-css">')));
check('the dark look is the Songs page\'s alone', css.length > 0 && !/(^|\n)\s*body\s*\{/.test(css), true);
check('the open song keeps the light page\'s ink', /#songFinderView\.sf-ml #sfWorkspacePanel[^{]*\{[^}]*--sf-ink:#0d2314/.test(css), true);
check('a card lifts on hover past the stagger\'s inline transform', /\.sf-card:hover[^{]*\{[^}]*transform:[^;]*!important/.test(css), true);
check('no regex lookbehind in the new code (Safari before 16.4)', /\(\?<[=!]/.test(span(/^var _LHC_SECTION_NAMES = \{/, /^window\.lhcSongFamily/)) , false);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (EXPECT_BROKEN) {
  console.log(failed ? '--expect-broken: failures, as expected.' : 'BUT --expect-broken was given and everything passed.');
  process.exit(failed ? 0 : 1);
}
process.exit(failed ? 1 : 0);
