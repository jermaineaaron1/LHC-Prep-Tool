'use strict';
// Harness for the Music Library's category cards, as the operator asked for
// them on 2026-12-14 with two annotated screenshots:
//   1. "I want a few cards to be added - like Christmas, Easter, Pentecost,
//      Lent. And I want a quick guide in showing how to add songs in the
//      category. The user can simply click a button on the top right hand
//      corner of the box to be shown the guide."
//      (The generic "Seasonal" card was struck out on the screenshot.)
//   2. "Also I want the individual song icons to be smaller so it can fit
//      more songs in the view. Also allow to import a custom picture for the
//      icon for all boxes" -- with "Decrease size" beside a card's height.
//   3. "Could you also add themes as well, like Grace, Joy, Victory (as long
//      the songs has ticked one of the category themes it belongs there)"
// Asked, they chose: pictures on BOTH the category cards and the song covers;
// an animated walkthrough for the guide; and seasons and themes on separate
// rows, each with its own heading.
//
// WHAT IS EASY TO GET WRONG
//   - A card HOLDS the guide button, so it cannot BE a button (gotcha 70's
//     rule, the same one the home nav cards hit). A transparent hit button
//     covers the card; the guide button sits above it.
//   - The guide button must not be IN the grid flow. Stacked over the count
//     it added 19px to every card, and three rows of them push the song list
//     down a phone -- the very thing gotcha 157 had just fixed.
//   - A season FAMILY is per VALUE, not per song: lhcSongFamily answers for a
//     whole song (its first season, falling back to hymn) and cannot place
//     "Good Friday" on a song also tagged Lent.
//   - "All Seasons" and "Ordinary Sunday" belong to no family, so they earn
//     no card. The old Seasonal card had to count them out by hand.
//   - The theme being browsed must stay on the row: chosen from Show all and
//     then cut away, it left its songs on the page with no card marked.
//   - A picture address goes inside a CSS url(), so it is refused rather than
//     escaped when it could end the string or the function.
//   - display_style is written WHOLE, so a song's cover is laid over what is
//     STORED, read fresh -- the Songbook's instrument names and part colours
//     live in the same column (gotcha 92).
//
// USAGE
//   node tools/library-category-cards-harness.js                 # ../Index.html
//   node tools/library-category-cards-harness.js path/to/file.html
//   node tools/library-category-cards-harness.js <file> --expect-broken

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const EXPECT_BROKEN = args.includes('--expect-broken');
const INDEX = args.find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'Index.html');
const SRC = fs.readFileSync(INDEX, 'utf8');
const lines = SRC.split('\n').map(l => l.replace(/\r$/, ''));

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log('  ok    ' + label); }
  else { failed++; console.log('  FAIL  ' + label + (detail !== undefined ? '\n        ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  check(label, a === e, 'got ' + a + '\n        expected ' + e);
}
// Counts [] as well as {}: _SF_SEASONS is an ARRAY of objects, and a
// brace-only count closes on its first element.
function block(i, brackets) {
  let depth = 0, started = false;
  const out = [];
  for (let k = i; k < lines.length; k++) {
    out.push(lines[k]);
    for (const ch of lines[k]) {
      if (ch === '{' || (brackets && ch === '[')) { depth++; started = true; }
      else if (ch === '}' || (brackets && ch === ']')) depth--;
    }
    if (started && depth === 0) return out.join('\n');
  }
  return null;
}
function fn(name) {
  const i = lines.findIndex(l => new RegExp('^\\s*function ' + name + '\\(').test(l));
  return i < 0 ? null : block(i);
}
function decl(re, brackets) {
  const i = lines.findIndex(l => re.test(l));
  return i < 0 ? null : block(i, brackets);
}

// ------------------------------------------------------------ slice and run
const escapeHtml = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
let F = {};
try {
  const seasons = decl(/^\s*var _SF_SEASONS = \[/, true) || '';
  const steps = decl(/^\s*var _CG_STEPS = \{/, true) || '';
  const cut = ['var _SF_THEME_MIN = 2, _SF_THEME_MAX = 12;'];
  const names = ['_sfSplit', '_sfSeasonFam', '_sfNowArt', '_sfThemesInUse', '_sfShelfKeep',
    '_sfShelfExact', '_sfShelves', '_sfThemeCut', '_cgSteps', 'lhcPicUrl', 'lhcSongCover', '_lhcArtHash'];
  const src = [seasons + ';', steps + ';', cut.join('\n'), ...names.map(n => fn(n) || '')].join('\n');
  const give = names.concat(['_SF_SEASONS']).map(n => n + ': typeof ' + n + ' === "function" || typeof ' + n + ' !== "undefined" ? ' + n + ' : null').join(', ');
  F = new Function('escapeHtml', 'window', src + '\nreturn { ' + give + ' };')(escapeHtml, {});
} catch (e) { console.error('could not slice: ' + e.message); }

// Source from before the change has none of this. Say so and stop, rather
// than throwing a stack trace over every later check.
const NEEDED = ['_sfSeasonFam', '_sfThemesInUse', '_sfShelfKeep', '_sfShelves', '_sfThemeCut', '_cgSteps', 'lhcPicUrl'];
const missing = NEEDED.filter(n => typeof F[n] !== 'function');
if (missing.length) {
  console.log('not found: ' + missing.join(', '));
  if (EXPECT_BROKEN) { console.log('--expect-broken: as expected.'); process.exit(0); }
  console.log('0 passed, ' + missing.length + ' failed');
  process.exit(1);
}

const SONGS = [
  { id: 'a', title: 'Joy To The World', season: 'Christmas', theme: 'Joy, Praise', style: 'Traditional Hymn' },
  { id: 'b', title: 'O Come O Come', season: 'Advent 1st Sunday, Advent 2nd Sunday', theme: 'Hope', style: 'Traditional Hymn' },
  { id: 'c', title: 'Were You There', season: 'Good Friday', theme: 'grace', style: 'Traditional Hymn' },
  { id: 'd', title: 'Forty Days', season: 'Lent', theme: 'Repentance; Grace', style: 'Contemporary' },
  { id: 'e', title: 'Anywhere', season: 'All Seasons', theme: 'Victory', style: 'Contemporary' },
  { id: 'f', title: 'Plain Sunday', season: 'Ordinary Sunday', theme: '', style: 'Contemporary Hymn' },
  { id: 'g', title: 'Spirit Come', season: 'Pentecost', theme: 'Victory, Joy', style: 'Contemporary' },
  // "Joyful Noise" holds "Joy": a card that matched anywhere in the list
  // would put this song on the Joy card, and "Advent Carol" on Advent's.
  { id: 'h', title: 'Make A Noise', season: 'Christmastide', theme: 'Joyful Noise', style: 'Contemporary' }
];
const NOW = { key: 'advent', label: 'Advent', name: '2nd Sunday of Advent', date: new Date(2026, 11, 6),
  tags: ['Advent 2nd Sunday'], match: /^advent\b/i };
const keep = (song, shelf, favs) => F._sfShelfKeep(song, shelf, { favs: favs || [], now: NOW });
const on = shelf => SONGS.filter(s => keep(s, shelf)).map(s => s.id);

console.log('a season value belongs to one family, and some belong to none');
eq('Christmas', F._sfSeasonFam ? F._sfSeasonFam('Christmas') : null, 'christmas');
eq('  every Advent Sunday is Advent', ['Advent 1st Sunday', 'Advent 4th Sunday', 'advent'].map(v => F._sfSeasonFam(v)), ['advent', 'advent', 'advent']);
eq('  Lent takes Ash Wednesday, Maundy Thursday and Good Friday', ['Lent', 'Ash Wednesday', 'Maundy Thursday', 'Good Friday'].map(v => F._sfSeasonFam(v)), ['lent', 'lent', 'lent', 'lent']);
eq('  the families are lhcSeasonOn\'s own keys', ['Holy Trinity Sunday', 'Reformation Sunday', 'Christ the King Sunday'].map(v => F._sfSeasonFam(v)), ['trinity', 'reformation', 'christking']);
eq('  "All Seasons" and "Ordinary Sunday" belong to none, so they earn no card',
  ['All Seasons', 'Ordinary Sunday', '', 'Whatever'].map(v => F._sfSeasonFam(v)), ['', '', '', '']);
check('  a song tagged Lent AND Good Friday is on the one Lent card once',
  F._sfSplit('Lent, Good Friday').map(v => F._sfSeasonFam(v)).join() === 'lent,lent');

console.log('\na card is a rule over the songs');
eq('season:christmas', on('season:christmas'), ['a']);
eq('  season:advent takes a song tagged for any of its Sundays', on('season:advent'), ['b']);
eq('  season:lent takes Good Friday as well as Lent', on('season:lent'), ['c', 'd']);
eq('  theme:grace folds the case the song was typed with', on('theme:grace'), ['c', 'd']);
eq('  theme:victory', on('theme:victory'), ['e', 'g']);
eq('  a theme is the WHOLE value, so "Joyful Noise" is not on the Joy card', on('theme:joy'), ['a', 'g']);
eq('  ...and "Christmastide" is not on Christmas\'s', on('season:christmas'), ['a']);
eq('  it earns a card of its own', F._sfThemesInUse(SONGS).map(t => t.key).filter(k => /joy/.test(k)), ['joy', 'joyful noise']);
eq('  hymns is any style with hymn in it', on('hymns'), ['a', 'b', 'c', 'f']);
eq('  contemporary is Contemporary and NOT a hymn, so the two never overlap', on('contemporary'), ['d', 'e', 'g', 'h']);
eq('  the coming service reads the season through its own match', on('now'), ['b']);
eq('  favourites are this device\'s ids', SONGS.filter(s => keep(s, 'favs', ['g', 'a'])).map(s => s.id), ['a', 'g']);
eq('  an empty key is every song', on(''), SONGS.map(s => s.id));
check('  the generic "seasonal" card is gone', !/shelf === 'seasonal'/.test(SRC) && !/key: 'seasonal'/.test(SRC));

console.log('\nthe themes are derived from what the library holds');
const themes = F._sfThemesInUse ? F._sfThemesInUse(SONGS) : [];
eq('biggest first, ties alphabetically whatever case they were typed in',
  themes.map(t => t.label + ':' + t.n), ['grace:2', 'Joy:2', 'Victory:2', 'Hope:1', 'Joyful Noise:1', 'Praise:1', 'Repentance:1']);
check('  the spelling is the first one met, so "grace" and "Grace" are one card',
  themes.filter(t => t.key === 'grace').length === 1 && themes.find(t => t.key === 'grace').label === 'grace');
eq('  an empty theme earns no card', themes.filter(t => !t.key).length, 0);

console.log('\nthe cards, on three rows');
const shelves = F._sfShelves ? F._sfShelves(SONGS, NOW, [], {}) : [];
eq('the library\'s own row', shelves.filter(s => s.row === 'main').map(s => s.label),
  ['All Songs', 'Advent', 'Hymns', 'Contemporary', 'My Favourites']);
eq('  the church year, in its own order, every season whether or not it has songs',
  shelves.filter(s => s.row === 'season').map(s => s.label + ':' + s.n),
  ['Advent:1', 'Christmas:1', 'Epiphany:0', 'Lent:2', 'Easter:0', 'Pentecost:1', 'Holy Trinity:0', 'Reformation:0', 'Christ the King:0']);
eq('  the themes', shelves.filter(s => s.row === 'theme').map(s => s.key), ['theme:grace', 'theme:joy', 'theme:victory', 'theme:hope', 'theme:joyful noise', 'theme:praise', 'theme:repentance']);
eq('  with no songs at all: All Songs, Favourites and the church year',
  F._sfShelves([], NOW, [], {}).map(s => s.key),
  ['', 'favs', 'season:advent', 'season:christmas', 'season:epiphany', 'season:lent',
   'season:easter', 'season:pentecost', 'season:trinity', 'season:reformation', 'season:christking']);
eq('  the coming service shares its season\'s picture', F._sfNowArt(NOW), 'season:advent');
eq('  Holy Week has no card of its own, so it shares Lent\'s', F._sfNowArt({ key: 'holyweek' }), 'season:lent');
eq('  Ordinary Time has no season card, so it keeps its own key', F._sfNowArt({ key: 'ordinary' }), '');
const art = { 'season:christmas': { url: 'https://x.example/c.jpg', path: 'song-covers/c.jpg' } };
eq('  a card carries the picture stored for its key',
  F._sfShelves(SONGS, NOW, [], art).filter(s => s.art).map(s => s.key + '=' + s.art), ['season:christmas=https://x.example/c.jpg']);

console.log('\nthe themes row is cut, and the one being browsed stays on it');
const many = Array.from({ length: 20 }, (_, i) => ({ key: 't' + i, n: i < 14 ? 20 - i : 1 }));
eq('at most twelve, and only themes with two songs or more', F._sfThemeCut(many, false).map(t => t.key),
  ['t0','t1','t2','t3','t4','t5','t6','t7','t8','t9','t10','t11']);
eq('  Show all opens the rest', F._sfThemeCut(many, true).length, 20);
eq('  the theme being browsed is kept, appended when it would be cut',
  F._sfThemeCut(many, false, 't19').map(t => t.key).slice(-2), ['t11', 't19']);
eq('  one already shown is not doubled', F._sfThemeCut(many, false, 't3').filter(t => t.key === 't3').length, 1);
eq('  a library whose every theme has one song still shows cards',
  F._sfThemeCut([{ key: 'a', n: 1 }, { key: 'b', n: 1 }], false).length, 2);

console.log('\na picture address is refused rather than escaped');
eq('a storage address passes', F.lhcPicUrl('https://x.supabase.co/storage/v1/object/public/b/song-covers/1_a%20b.jpg'),
  'https://x.supabase.co/storage/v1/object/public/b/song-covers/1_a%20b.jpg');
eq('  anything that could end the url() is refused',
  ["https://x/a'.jpg", 'https://x/a".jpg', 'https://x/a).jpg', 'https://x/a b.jpg', 'https://x/a\\b.jpg'].map(u => F.lhcPicUrl(u)),
  ['', '', '', '', '']);
eq('  and so is any other scheme', ['javascript:alert(1)', 'data:image/png;base64,AAA', '//x/a.jpg', ''].map(u => F.lhcPicUrl(u)), ['', '', '', '']);
eq('  a song\'s cover is read from display_style', F.lhcSongCover({ display_style: { cover: { url: 'https://x/a.jpg' } } }), 'https://x/a.jpg');
eq('  a song with none, or a bad one, draws its artwork',
  [F.lhcSongCover({}), F.lhcSongCover({ display_style: 'nope' }), F.lhcSongCover({ display_style: { cover: { url: "https://x/'.jpg" } } })], ['', '', '']);

console.log('\nthe guide says which field to tick');
eq('a season card names the value the animation ticks',
  F._cgSteps({ mode: 'field', field: 'Season', value: 'Christmas', label: 'Christmas' }),
  ['Open the song and press Edit details', 'Tick Christmas under Season', 'Save — the song is on the card']);
eq('  Favourites are nobody\'s tag, so its guide is the heart',
  F._cgSteps({ mode: 'fav', label: 'My Favourites' }), ['Find the song in the library', 'Press its heart', 'It is on My Favourites']);
eq('  All Songs has nothing to tick, so its guide is Add Song',
  F._cgSteps({ mode: 'all', label: 'All Songs' }), ['Press Add Song', 'Fill the song in and Save', 'It is in the library']);
check('  Advent\'s rule is about all four Sundays, while the animation ticks one',
  /rule: 'any of the four Advent Sundays'/.test(SRC) && /pick: 'Advent 1st Sunday'/.test(SRC));
check('  and Lent\'s names its three days', /rule: 'Lent, Maundy Thursday or Good Friday'/.test(SRC));

console.log('\nthe card holds a button, so it is not one');
check('the card is a div with a transparent hit button over it',
  /<div class="sf-shelf /.test(SRC) && /class="sf-shelf-hit"/.test(SRC));
check('  the hit button carries the card\'s name and its pressed state',
  /sf-shelf-hit" aria-pressed/.test(SRC) && /class="sf-sr">/.test(SRC));
// On a 56px card the corner IS the middle, so the guide button is centred
// against the right edge -- still pinned, never in the grid flow.
check('  the guide button is pinned, out of the grid flow',
  /\.sf-shelf-q \{\s*\n?\s*position:absolute; top:50%; right:7px; z-index:2; transform:translateY\(-50%\)/.test(SRC.replace(/\r/g, '')));
check('  ...and the count keeps clear of it', /\.sf-shelf-n \{ position:relative; z-index:1; margin-right:19px/.test(SRC));
check('  the row with no heading is the library\'s own', /\{ row: 'main', head: '' \}/.test(SRC));
check('  the other two have headings', /head: 'Seasons of the church year'/.test(SRC) && /\{ row: 'theme', head: 'Themes' \}/.test(SRC));
check('  Show all is on the themes heading, never a card in the scroller', /class="sf-shelfrow__more"/.test(SRC));
check('  a season nobody has tagged yet is dimmed, not missing',
  /\(s\.n \? '' : ' is-sf-empty'\)/.test(SRC) && /\.sf-shelf\.is-sf-empty \{ opacity:\.62; \}/.test(SRC));
check('  every key reaches the handlers escaped for a JS string (gotcha 47)',
  /sfShelf\(\\'' \+ _sfJsq\(s\.key\)/.test(SRC) && /sfShelfGuide\(\\'' \+ _sfJsq\(s\.key\)/.test(SRC));

console.log('\nthe pictures');
check('a card\'s picture is one row per key in song_shelf_art', /from\('song_shelf_art'\)/.test(SRC));
check('  the save reads it back', /The database did not keep the picture/.test(SRC));
check('  with the table absent every card keeps its drawn artwork',
  /_sfArtOk = false/.test(SRC) && /2026-12-14_song_shelf_art\.sql/.test(SRC));
check('  the migration is in the tree', fs.existsSync(path.join(__dirname, '..', 'migrations', '2026-12-14_song_shelf_art.sql')));
// Run it: display_style is written WHOLE, so a cover that does not carry the
// stored keys over blanks the Songbook's instrument names and part colours.
const COVER = (() => {
  const src = fn('_sfSongCoverWrite');
  if (!src) return null;
  const pre = `
    var stored = { recInstruments: 3, recInstrumentNames: { instrumental: 'Piano' }, era: '1980s', cover: { url: 'https://x/old.jpg', path: 'song-covers/old.jpg' } };
    var wrote = null;
    function _sfArtSb() { return { from: function() { return { select: function() { return { eq: function() { return { maybeSingle: function() {
      return Promise.resolve({ data: { display_style: stored } }); } }; } }; } }; } }; }
    var SBQ_SONGS = { updateDisplayStyle: function(id, style) { wrote = style; return Promise.resolve({ success: true }); } };
    function renderSongs() {}
  `;
  try { return new Function(pre + src + '\nreturn { write: _sfSongCoverWrite, wrote: function() { return wrote; } };')(); }
  catch (e) { return null; }
})();
check('a song\'s cover is laid over what is STORED, read fresh (gotcha 92)', !!COVER);

check('  the picture is cropped square and shrunk before it is uploaded',
  /function _sfCoverShrink/.test(SRC) && /Math\.min\(w, h, 720\)/.test(SRC));
check('  a cover that did not save deletes the file it uploaded', /_sfDropFile\(pic\.path\); throw e;/.test(SRC));
check('  the replaced file is deleted only after the new one is kept',
  /was\.path !== pic\.path\) _sfDropFile\(was\.path\)/.test(SRC));
check('  the card\'s picture is drawn under a scrim, or a bright photograph hides the label',
  /\.sf-shelf\.has-pic::after/.test(SRC) && /linear-gradient\(180deg,rgba\(0,0,0,\.18\)/.test(SRC));
check('  a song\'s own picture replaces the drawn artwork', /class="sf-art sf-art--pic"/.test(SRC));
check('  the cover is offered on the card\'s menu and on a phone\'s sheet',
  /item\('cover', 'fa-image'/.test(SRC) && /_msasAct\(\\'cover\\'\)/.test(SRC));
check('  and so is taking it off', /item\('nocover'/.test(SRC) && /case 'nocover':/.test(SRC));

console.log('\nthe song cards are smaller');
const grid = /grid-template-columns:repeat\(auto-fill,minmax\((\d+)px,1fr\)\); gap:14px 12px/.exec(SRC);
check('a desk fits more of them: 132px, down from 168', grid && +grid[1] === 132, grid && grid[1]);
const phone = /grid-template-columns:repeat\(auto-fill,minmax\((\d+)px,1fr\)\); gap:11px 9px/.exec(SRC);
check('  and a phone three a row: 100px, down from 146', phone && +phone[1] === 100, phone && phone[1]);
check('  the title is smaller with them', /\.sf-card-title \{\s*\n?\s*color:#fff; font-size:\.84rem/.test(SRC.replace(/\r/g, '')));

// (2026-12-24) "Make the cards for the song suggestions smaller by 50% at
// least". Measured before: a card was 213x112 and the three rows put the
// first song 888px down a 1500x900 screen. Halving the HEIGHT is the whole
// of it -- the width carries names like "Inviting the Holy Spirit".
console.log('\nthe category cards are half the height (2026-12-24)');
const FLAT = SRC.replace(/\r/g, '');
check('a card is one row: the icon beside the words, not above them',
  /\.sf-shelf \{\s*\n\s*--sh:linear-gradient[^\n]*\n\s*position:relative; display:grid; grid-template-columns:auto 1fr auto; grid-template-rows:auto; align-items:center/.test(FLAT));
const shelfH = /\.sf-shelf \{\s*\n\s*--sh:linear-gradient[\s\S]{0,300}?min-height:(\d+)px/.exec(FLAT);
check('  56px on a desk, down from 104', shelfH && +shelfH[1] === 56, shelfH && shelfH[1]);
const shelfPh = /\.sf-shelf \{ min-height:(\d+)px; padding:6px 8px; \}/.exec(SRC);
check('  and 52px on a phone, down from 96', shelfPh && +shelfPh[1] === 52, shelfPh && shelfPh[1]);
check('  the width is left about where it was', /grid-auto-columns:minmax\(180px,1fr\)/.test(SRC));
check('  a name too long for one line takes two, never more -- the room is there',
  /\.sf-shelf-txt b \{\s*\n\s*display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; line-clamp:2;/.test(FLAT));
check('  the subtitle goes only where it read its own row\'s heading back',
  /\.sf-shelfrow--season \.sf-shelf-txt small,\s*\n\s*#songFinderView\.sf-ml \.sf-shelfrow--theme \.sf-shelf-txt small \{ display:none; \}/.test(FLAT));
check('  ...and stays on the library\'s own row, where it tells two Christmas cards apart',
  !/sf-shelfrow--main \.sf-shelf-txt small \{ display:none/.test(SRC));
check('  the guide button is still on every card', /class="sf-shelf-q"/.test(SRC));
// 20px is under what a finger can aim at (gotcha 28), so the target is
// widened with a transparent ring rather than the drawing.
check('  ...and a finger can still hit it',
  /\.sf-shelf-q::after \{ content:''; position:absolute; inset:-7px; border-radius:999px; \}/.test(SRC));

console.log('\nthe theme the operator named is in both forms');
check('Victory can be ticked on a new song and on an edited one',
  (SRC.match(/value="Victory" onchange="updateThemeSelection\('(new|edit)'\)"/g) || []).length === 2);

// The stubbed reads resolve on the microtask queue, so the cover write is
// checked after everything else rather than inline.
(async () => {
  if (COVER) {
    console.log('\na song\'s cover is laid over what is stored');
    await COVER.write({ id: 's1' }, { url: 'https://x/new.jpg', path: 'song-covers/new.jpg' });
    eq('the Songbook\'s own keys in that column survive',
      Object.keys(COVER.wrote() || {}).sort(), ['cover', 'era', 'recInstrumentNames', 'recInstruments']);
    eq('  and the cover is the new one', (COVER.wrote() || {}).cover, { url: 'https://x/new.jpg', path: 'song-covers/new.jpg' });
    await COVER.write({ id: 's1' }, null);
    eq('  taking it off removes the key rather than emptying it',
      Object.keys(COVER.wrote() || {}).sort(), ['era', 'recInstrumentNames', 'recInstruments']);
  }

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (EXPECT_BROKEN) {
    if (failed === 0) { console.log('--expect-broken: everything passed, so this proves nothing.'); process.exit(1); }
    console.log('--expect-broken: ' + failed + ' failed, as expected.');
    process.exit(0);
  }
  process.exit(failed ? 1 : 0);
})();
