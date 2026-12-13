# Songbook song view: the mockup compared with the code

`mockup.webp` (941 x 1672) is what the song view should become.
`current-view.png` (680 x 1011, the app in a 680px window) is how it looks
today. The view is `#sbmRoot`, drawn by `_sbmRender` in `Index.html`.

## The mockup's scale

The mockup is a phone screen drawn at 2x, so about **470 CSS px wide**.
Three measurements agree on that:

- The cards stand 28-32 image px in from each edge. At 2x that is 14-16px,
  which is the view's own `--sbm-gutter` (14px).
- The title sets at about 21px at 2x. Today's title is 24px.
- The tile labels set at about 10px at 2x. Today's tile labels are 10px.

The whole mockup is about 836 CSS px tall: header, controls, about seven
lines of song, tiles, resources and notes on one tall phone screen.

Colours sampled from the image:

| Part | Colour |
|---|---|
| Header ground | `#0b291c`, fading down the page into a warm beige |
| Cards | `#f9f4ec` (cream) |
| Section pill | `#efdfc7` |
| Chords | `#1f563a` (deep green) |
| Chords + Lyrics switch, when on | `#234b34` |

## Element by element

### 1. Header: art, Songs, 2 of 5, title

| Mockup | Can it be built? | Notes |
|---|---|---|
| Hillside chapel with a cross, at sunset, on dark green | **Partly** | I can draw it in SVG: hills, a chapel and cross, a warm glow, the green fading down. That gets the feel but not a painting. A painted picture could be put in `public/` later and swapped in. |
| "LHC Worship Songbook" in serif, gold "REHEARSAL WORKSPACE" | **Yes** | I'd keep the service's name on the gold line (today "CHRISTMAS DAY 2026 LUNCHEON SONGS"). That line is what tells people which service they are looking at. |
| Songs button, `< 2 of 5 >`, round Close | **Yes** | These exist today as `sbmIndex`, `sbmStep` and `closeSongbook`. The red and green arrow boxes become plain chevrons. |
| Music-note tile, a divider, the title in serif normal case, "by Phil Wickham" | **Yes** | The numbered circle goes, since "2 of 5" already says it. The title moves from Cinzel caps to a book serif (Source Serif 4, from Google Fonts like the app's other fonts). |

The mockup drops the WhatsApp button (share the whole songbook), the Inbox,
and the badges under the title: theme, Key, the version sung, Past
versions, PDF and links, and the medley ribbon.

### 2. Controls: Transpose, Key, View, Font, and the switch

| Mockup | Can it be built? | Notes |
|---|---|---|
| Transpose `♭ 0 ▾` | **Partly** | Drawn as a dropdown, it costs two taps where today's big blue ♭ and ♯ cost one. The operator asked for those buttons on 2026-11-07. See decision 2. |
| Key `C ▾` | **Yes, new** | You pick the key to sing in and the steps are worked out from the song's own key. A song with no key stored shows "–" and only Transpose works. |
| View `Choir ▾` | **Yes** | A menu: Words, Choir, 2 Columns. Choir is offered for every song, as now. |
| Font `Aa ▾` | **Yes** | Today's font picker, restyled. Still kept per device (gotcha 74). |
| Lyrics Only / Chords + Lyrics | **Yes** | The mockup shows View on "Choir" while the sheet shows chords, so I read the switch as separate from the view. It would turn the chords off in all three views. Today Choir and 2 Col always show chords, so that part is new. |

### 3. The chord sheet

| Mockup | Can it be built? | Notes |
|---|---|---|
| Cream card, spaced-caps pill per section with a hairline to the right, bold green chords | **Yes** | Restyle only. |
| Serif words with each chord over its syllable | **Partly; this is the big piece of work** | Today a chord sits over its word by **character column**, so chords and words share one fixed-width grid (gotcha 38). Set the words in a proportional serif and the chords land over the wrong syllables. To draw it as the mockup does, I'd keep one block per line, so drawings keep their anchors (gotcha 31). After layout, each chord would be placed over the character its column names, measured in the serif line. A chord that would touch the one before it moves along. This changes the reading view only. Book Mode, print and the Liturgy Book keep the grid. It also means any font works for Chords + Lyrics, so gotcha 74's "fixed-width only" rule relaxes for this view. |
| Intro chord row | **Yes** | A chord line with no words under it, spaced as typed. |
| Choir score | **Partly** | It gets the same colours, serif and pills. Its chord placement stays as it is: a desk's grid, and a phone's chords riding on the words (gotchas 59, 87). |
| The scrollbar inside the card | **Your call** | The mockup scrolls the words inside their card so the tools always show. See decision 1. |

### 4. Tiles: Jam Record, Playback, YouTube, Files / Links, Draw, Edit, Save Versions

**Yes, all seven**, each on an action that exists today:

| Tile | What it does |
|---|---|
| Jam Record | Record (decision 3) |
| Playback | Practice Tracks, with the take count on it |
| YouTube | The song's videos, or Add a link when there are none |
| Files / Links | The attached resources |
| Draw | The pen ("Who's drawing?" the first time) |
| Edit | The words' editor, or the choir pad in Choir |
| Save Versions | The Versions sheet |

Save Versions would carry a small count of past versions in its corner, in
place of the "Past versions" badge that leaves the title. Its "new copy"
pulse moves there too (gotcha 72).

Versions already has a read-only preview: a row opens the past version.
What it lacks is a preview at the moment of choosing. Today **Use** applies
the version at once, with Undo on the toast. You asked for "a small preview
before the recall is applied", so **Use** would open a small card first:
the key, the first lines with their chords, and how many drawings. That
card has **Use this version** and Cancel.

Draw, annotate and comment: drawing covers annotating. "Comment" today
means Liturgist Notes, one shared note per song. Typed comments pinned to a
line do not exist yet; that would be a separate piece of work.

### 5. Attached Resources

| Mockup | Can it be built? | Notes |
|---|---|---|
| Heading, hairline, `+ Add` | **Yes** | Add asks: attach a file, or add a link. |
| YouTube card: thumbnail, title, "YouTube", ⋮ | **Yes** | The thumbnail comes from YouTube's image server, as the Links sheet already does. The title is the one we have: a link shared through the inbox keeps its title, others read "YouTube video". Real titles for every video would need a small server route that asks YouTube's oEmbed. That is possible later, with no key. |
| The video's length, "4:29" | **No, as things stand** | YouTube gives a video's length only through its Data API, which needs an API key we don't have. With a `YOUTUBE_API_KEY` in Vercel and a small route, it becomes possible. |
| PDF card: name, "Uploaded" / "From the song library", ⋮ | **Yes** | ⋮ holds what the Links sheet holds today: show it to everyone, open in a new tab, hide or remove it. |
| More than two cards | **Yes** | The row scrolls sideways. |

### 6. Liturgist Notes row

**Yes.** The row shows the note's first line in italic grey and opens the
notes. With no note it reads "Add a note for this song". (The mockup's
"Instruments, before the singing starts..." is the intro strip's text,
used as filler.)

## What the mockup leaves out, and where I'd put it

| Today | Proposed home |
|---|---|
| Share (this song), Undo, Redo, Refresh | A **⋯** button in the header, beside Close, opening today's More sheet with these at its top |
| WhatsApp (share the whole songbook) | First item in that ⋯ menu |
| Inbox (a service's book) | In the ⋯ menu; its waiting count shows as a dot on the ⋯ button |
| More (the tile) | That ⋯ button |
| Book Mode | A small full-screen icon in the chord sheet's top-right corner |
| Drawings (the window of whose drawings show) | A button in the Draw bar, and in the ⋯ menu |
| Tracks | The **Playback** tile |
| Song list | The **Songs** button. A desk and a tablet keep the side list and its fold (gotcha 106). |
| Choir, 2 Col | The **View** menu; the switch applies to all three |
| Instrument strips (Intro, "Into Verse 2", Ending, each with its takes and mic) | Folded into the section pill's line: `INTRO ———— ▶ 2  🎤`. The Ending goes after the last section. Gotcha 53's takes and mics are unchanged, only smaller. |
| "Move only these lines" | The gesture is unchanged (hold a line, then another; on a desk, select). Its tip moves into the Transpose picker. |
| Choir parts chips (which part you follow) | In Choir only, a slim row over the score |
| Key, version, past-versions, PDF / links badges | Key: the Key cell. Version: a line under the artist. Past versions: a count on Save Versions. PDF and links: Attached Resources. |
| Theme badges | Dropped; the song library still shows them |
| Medley ribbon and the medley's following songs | Kept under the title, slimmer |
| The yellow "Scroll down for lyrics / chords" floater and the first-open "Scroll down!" flash | **Removed.** The words start right under the controls, so they are in sight. |
| Coach marks | Re-pointed: Tracks to **Playback**, the Draw chip to **Draw** |
| A desk's top bar (Page view, Playlist, Project, full screen, Saved) | Kept on a desk, where there is room, restyled into the green header |
| The navy controls card on a desk (gotcha 106) | Replaced by the mockup's cream card everywhere |

## Decisions for you

1. **Scrolling.** The mockup scrolls the words inside their card, about
   seven lines of song on a phone, so the tiles always show.
   I recommend instead: **the page scrolls, and the tile row is pinned to
   the foot of the screen**, so the song gets the whole height and the
   tools are always one tap away. Resources and notes then come after the
   song.
2. **Transpose.** Either **as drawn**: `♭ 0 ▾` opens a picker with big ♭
   and ♯ and the list of steps, two taps. Or **♭ and ♯ as one-tap buttons
   inside the Transpose cell**, either side of the number. I recommend the
   one-tap buttons, as the operator asked for on 2026-11-07.
3. **Jam Record.** Either it **starts recording a whole-song take at
   once**, the tile turning into a pulsing red Stop with a timer and live
   level bars, and Playback lighting up with the new take. Or it **opens
   today's Record sheet**, where the kind of take (an instrument, a voice
   part) is chosen first. I recommend one tap, with the other kinds of take
   chosen from Playback's page.
4. **Everything in the table above**, as proposed.
