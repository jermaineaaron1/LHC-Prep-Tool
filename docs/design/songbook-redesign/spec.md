# Songbook song view: design spec

The Songbook's reading view (`#sbmRoot`, drawn by `_sbmRender` in
`Index.html`), as redesigned on 2026-12-12 from `mockup.webp`.
`analysis.md` is the element-by-element comparison and the decisions the
operator made. This file is what the view **is**, so that later changes keep
to it. CLAUDE.md gotcha 153 points here.

The aims, in the operator's words: more concise and less intimidating; a
professional chord sheet; the chords and lyrics the most prominent, obvious,
pleasing and readable part of the page.

## Where it lives

| Piece | Where |
|---|---|
| Markup | `_sbvHeadHtml`, `_sbvNavHtml`, `_sbvSongHtml`, `_sbvControlsHtml`, `_sbvKeyCell`, `_sbvTilesHtml`, `_sbvResHtml`, `_sbvNotesHtml`, `_sbvPartsHtml`, `sbVerPeek`, all in the WO module, called from `_sbmRender` |
| Styles | `<style id="sbv-css">`, after `premium-song-library-styles` closes. Every rule is scoped to `#sbmRoot`, `body.sbv-jamming` or `#sbvPeek` |
| Chords over serif words | `_sbvChordSpans`, `_sbvCharLeft`, `_sbvTextEnd`, `_sbvLayout` (pure), `_sbvPlace`, `_sbvFitPlace`; reached from `_sbmFitChordPairsIn` |
| Jam Record | `sbmJam`, `_sbvJamTick`, `_sbvJamLevels` (pure), `_sbvJamPaint`, `_sbvJamEnd` |
| Checks | `tools/songbook-redesign-harness.js`, and cases in `tools/mutation-test.js` |

Classes are `sbv-*`. The ids and classes the rest of the app reads are kept:
`#sbmRoot`, `#sbmWordsCard`, `#sbmLyrics`, `.sbm-card--words`, `.sbm-tiles`,
`[data-sbm-edit]`, `[data-sbm-drawings]`, `#sbmPracN`, `.sbm-score`,
`.sbm-card--follow`, `data-anchor`. Drawings, recordings, the live sync and
the coach marks find their way by these.

## Scale

The mockup is a phone screen drawn at 2x: 941 x 1672 image pixels is about
**470 CSS px** wide. The view was measured at 470px in the read-only preview,
beside the image. CSS px:

| Part | Measured | Mockup |
|---|---|---|
| Header, top to the controls card | 0 to 135 | 0 to 135 |
| Songs button | y48, 28 tall | y48 to 76 |
| Title box | y82 | about 82 |
| Note tile | y91 | 91 to 122 |
| Controls card | x16, y135, 438 x 98 | x16 to 455, y135 to 233 |
| Its cell separators | x128, 215, 336 | x127, 215, 336 |
| Chords switch | y200, 32 tall | 190 to 222 |
| Words card | from y243, x14 to 456 | from y242, x14 to 456 |
| First section pill | x31 | about 30 |
| Tiles card | x11 to 459, 76 tall | x11 to 459, 75 tall |
| A tile | 58 x 62 | 57 x 62 |
| Resources card | 103 tall | 103 |
| Notes row | 44 tall | 44 |

## Colours

Variables on `#sbmRoot`:

| Variable | Value | Used for |
|---|---|---|
| `--sbv-green` | `#0b291c` | Header ground |
| `--sbv-green-2` | `#234b34` | Chords switch when on, a tile in use, count bubbles |
| `--sbv-chord` | `#1f563a` | Chords |
| `--sbv-cream` | `#f9f4ec` | Controls card, resources and notes cards |
| `--sbv-tile` | `#fdfbf7` | A tile |
| `--sbv-pill` / `--sbv-pill-ink` | `#efdfc7` / `#3b2e1c` | Section pills |
| `--sbv-gold` | `#c9a45c` | The header's book icon and its sub-line |
| `--sbv-on-dark` | `#f4ecdc` | Words on the header |
| `--sbv-ink` / `--sbv-ink-2` / `--sbv-muted` | `#1c211d` / `#3d3a33` / `#6f685b` | Words, secondary words, hints |

**The words' card is white (`#fff`), with no fill.** The operator asked for
that on 2026-12-12, in place of the mockup's cream, and the harness holds it.

The phone page is a gradient that scrolls with the song
(`background-attachment: local`): dark green under the header, warming to
beige down the song. A desk's page is `#f3ece0`.

## Fonts

| Font | Where |
|---|---|
| Source Serif 4, 600 | The words (19.5px / 1.25 on a phone), the title (24px), the brand line (17px), ♭ and ♯ |
| Inter | Everything else: labels, chords (700 13px), tiles (500 10.5px), pills |

Both are loaded from Google Fonts the first time the view opens
(`_sbvInit`, the `#sbvFonts` link). The chords are placed again once the
fonts land.

The Font cell still chooses this device's font (gotcha 74). A fixed-width
font keeps the old chord grid: no `sbv-serif` class, chords by column. Any
other face, the standard included, is `sbv-serif`: the words in that face and
each chord placed over its letter.

## The page, top to bottom

1. **Header** (`.sbv-head`). A drawn chapel on a hill at sunset (`_sbvArt`,
   inline SVG, faded out at the foot). Then the book icon, "LHC Worship
   Songbook", and on a gold line the service's or songbook's name, then
   **⋯** (More, with a dot when the inbox has something) and **Close**.
   Under that: **Songs** (the song list) and **‹ n of N ›** (`.sbv-nav`):
   back a red round button, on a green one, each named for the song it goes
   to. A swipe across the header or the controls card changes song too.
   Then the note tile, the title in serif, "by" the artist, and the version
   being sung (`sbmVersions`). A medley's ribbon sits under the title.
2. **Controls** (`.sbv-ctl`, cream). Four cells: **Transpose** (♭, the number,
   ♯; the number goes back to the song's own key), **Key** (a menu of the
   twelve keys, each reached the nearer way, or "–" when the song has no key),
   **View** (Words, Choir, 2 Columns), **Font**. Under them the switch:
   **Lyrics Only** or **Chords + Lyrics**. In Choir the switch hides the
   score's chords, kept on this device (`lhc_sbm_choir_nochords`).
3. **The words** (`.sbv-words`, white): the song, or the choir score with
   the parts chips over it, or "No choir parts yet" with Set up choir parts.
   A Book Mode button sits in its top-right corner (`.sbv-book`). Section
   headings are spaced-caps pills with a hairline to the right; the brackets
   are kept in the text but hidden (`.sbv-br`), so the text the app reads
   is unchanged. The instrument strips (Intro, "Into Verse 2", Ending) sit
   on the line of the heading after them (`sbm-inst--overlay`). A medley's
   following songs come after, each its own white card.
4. **Tiles** (`.sbv-tiles`), pinned to the foot of the screen
   (`position: sticky; bottom: 8px`): **Jam Record**, **Playback**,
   **YouTube**, **Files / Links**, **Draw**, **Edit**, **Save Versions**
   (only where Versions are offered). Playback carries the take count,
   Draw the drawings count, Save Versions the past versions' count.
5. **Attached Resources** (`.sbv-res`): `+ Add`, then a card a link or file,
   scrolling sideways; a YouTube card shows its thumbnail. ⋮ holds what the
   Links sheet holds.
6. **Liturgist Notes** (`.sbv-notes`): the note's first line, or "Add a note
   for this song".

On a desk (`sbm--wide`) the green top bar, the side list and its fold
(gotcha 106) stay; the header is a green band over the song column; the
controls card is cream there too.

## Behaviour

- **Chords over the serif.** A chord line keeps its text: each chord is a
  `<span class="sbv-ch" data-col>` and the spaces stay as text, so the line's
  `textContent`, which drawings, the editors and the share read, is
  unchanged. The line itself has `font-size: 0` and each span is placed
  absolutely over the character its column names in the lyric line under it,
  measured with a Range (`_sbvCharBox`), on that character's ROW when the
  line under it wraps. `_sbvLayout` (pure) keeps a chord
  past the end of the words at its distance in letters and moves on a chord
  that would touch the one before it. A span is moved only when its place
  changes, so the fit's own MutationObserver does not loop.
- **One size, broken where it reads** (2026-12-13). Every lyric line is
  19.5px (times the reader's size and the line's own format). A line too
  long for the card is never set smaller: `_sbvBreaks` (pure) breaks it into
  the fewest rows, choosing among those breaks the one that ends a row on
  punctuation, else before a word a phrase starts with, and not after a
  small word ("the", "we"); a short last row costs half. The breaks are
  empty spans (`.sbv-brk`, a block as tall as the chord row; `.sbv-ind`, a
  0.8em indent), so the line's text is unchanged. Lyrics Only is broken the
  same way. Optical sizing stays off on the serif lines, so a width measured
  on a canvas is the width drawn.
- **A line's own format** (2026-12-13). A line held (a finger, until the
  ring, then let go) or selected (a mouse) brings up the bar: A− / A+ (70%
  to 180%), B, I, U, four colours and none, Clear, and ♭ ♯ for its chords
  when it has some. Kept with the service's copy as `lineFmt`, by the line's
  words and which time they come (`_sbvFmtKeys`), and seen by everyone in
  the service. Undo puts the format and the chords back as they were before
  the bar.
- **Transpose and Key.** ♭ and ♯ are one tap each. A Key chosen moves by the
  difference from where the song is now (`sbmKeyPick`). The first transpose
  on a device says once how to format a line or move only its chords.
- **Jam Record.** One tap starts a whole-song take, with the Record sheet
  shut: the tile pulses red with a timer and five level bars from the
  microphone. A second tap stops it. The floating Stop pill stands down while
  it records (the tile is the Stop). The new take lights Playback. A failure
  is a toast, since the sheet is shut. The kind of take (an instrument, a
  part) is still chosen in the Record sheet, which More and Playback reach.
- **Versions.** A past version's **Use** opens a small card first
  (`sbVerPeek`): its key, version, drawings and first eight lines, with
  Cancel, See it all, and Use this version (which applies it, with Undo).
- **Draw.** The Draw tile takes the pen out. While drawing, the tiles and
  the Book Mode button hide, and the draw bar gains a Drawings button. Holding
  the words two seconds still draws; a double-tap still edits (gotcha 86).
- **Changing song** (2026-12-13). The red and green buttons, or a swipe
  across the header or the controls card: left to right a song back, right
  to left a song on (`_sbvSwipeDir`, at least 56px across, more across than
  down, under 0.9s). A finger only, never over the words, and not while
  drawing. The new song slides in from that side.
- **Medleys** (2026-12-13). In the Songs list (and the desk's side list) a
  small link sits on the line between two songs of one section: **Join**
  makes them a medley (with the rest of either's medley), and on two songs
  already one medley, **Medley** parts it there. **Medley** at the top ticks
  songs in the order they are sung, then Make medley. The medley sheet is
  one list of ticks, the ticked songs first with a grip to drag them into
  order.
- **Lines of the medley's next song** (2026-12-13). Selecting lines in the
  song read straight on into (or, on a phone, holding one of its lines)
  makes it the song in front, with the same lines chosen and the line bar
  up, and the lines stay where they were on the screen. A mouse's selection
  is taken once the button is let go.
- **More (⋯).** A first row of Share, WhatsApp, Undo, Redo, Refresh and, in a
  service's book, the Inbox with its count. Then the song list, Book Mode,
  Drawings, the medley, Save / Load Versions and the rest.

## Taken away

The yellow "Scroll down for lyrics / chords" floater and the first-open
"Scroll down!" flash: the words start right under the controls card. The
hero, its badges (theme, key, version, PDF, links) and the toolbar (Share,
Undo, Redo, Refresh): they are in the cells, the tiles and More. The navy
controls card on a desk (gotcha 106). The Draw, Edit and Layers chips: the
tiles, More and the draw bar.

## Keeping to it

- Change a size here and in the CSS together, and measure at 470px beside
  `mockup.webp` in the read-only preview.
- The old phone rules for `.sbm-card` are `(1,2,0)` and some `(2,2,0)`. The
  new card rules use `#sbmRoot#sbmRoot .sbv-stack > ...` to win; a new card
  rule needs the same.
- A sheet outside `#sbmRoot` (`#sbmSheet`, `#sbvPeek`) cannot read the
  `--sbv-*` variables: write the font stack out.
- Do not put chords back on the grid for a proportional face, and do not
  write a chord line's text differently: drawings anchor to it (gotcha 31).
