# LHC Worship Prep - Claude Code Context

## Project Overview

**LHC Worship Prep** is a comprehensive worship preparation web application for Luther House Chapel (a Lutheran church). It helps manage song libraries, worship rosters, and service planning.

- **Stack**: Single-file HTML/CSS/JavaScript frontend + Supabase (Postgres) + Next.js API routes
- **Database**: Supabase
- **Deployment**: Vercel, automatically on push to `master`

> **The Google Apps Script backend is no longer live.** `server.gs` is still in
> the repository, but the deployed app never calls it. Treat `server.gs` and
> anything mentioning Google Sheets as history, not as the running system.
> **`callGAS()` does NOT reject, though:** the "Supabase bridge" near the top
> of the page defines `window.google.script.run` and answers each old
> function itself -- from Supabase, in the TABLE's shape (`new_value`,
> `changed_at`), not the old backend's -- or with a stub. A `callGAS` caller
> is therefore reading a stand-in, and may be reading nothing. See gotcha 129.

## Architecture

```
                    Vercel
  +--------------------+        +----------------------+
  |  dist/index.html   |        |  app/api/*           |
  |  the whole app     |------->|  Next.js routes      |
  |  (one file)        |        |  (PDF, Bible, ESV,   |
  +--------------------+        |   calendar, slides)  |
            |                   +----------------------+
            |  supabase-js / REST          |
            v                              v
  +-------------------------------------------------+
  |              Supabase (Postgres)                |
  |   songs, orders, order_items, roster, ...       |
  +-------------------------------------------------+
```

The browser talks to Supabase directly with the anon key, which is embedded in
the page. The `app/api/*` routes exist for the things a browser cannot do on
its own -- server-side Chrome rendering, third-party APIs with secret keys,
the calendar feed. `app/route.ts`, which serves the page, also writes a shared
link's Open Graph tags, and `/api/og` draws its preview picture (gotcha 148).

### Supabase Tables

The ones worth knowing; there are around 29 in all.

| Table | Purpose |
|-------|---------|
| `songs` | Song library: metadata, lyrics, youtube, attachments. `display_style.cover` is the song's own picture in the Music Library (gotcha 159); `display_style.chordBook` its chord cards, sequences, written-out passages and instrument parts (gotchas 174, 207-214); `display_style.bookPass` a songbook's own written-out parts (gotcha 217) |
| `song_shelf_art` | A picture for one of the Music Library's category cards, one row per card key ('season:advent', 'theme:grace', 'hymns'...). A category is a RULE, not a row, so its picture has nowhere on a song to live. `migrations/2026-12-14_song_shelf_art.sql`. See gotcha 159 |
| `orders` | Worship orders (service and song orders) |
| `order_items` | Everything inside an order. `customizations` holds the lyric fields; `slides` holds what actually gets projected |
| `roster` | Monthly duty assignments, one row per role per date. **Also the readings**: role ids `reading1`, `psalm`, `reading2`, `gospel` |
| `roster_changes` | Change log behind the sidebar updates and cell history |
| `songbooks`, `songbook_entries` | Songbook documents and their pages |
| `song_voice_lines` | A choir arrangement's words. One row per part per passage. A LAYER over an ordinary song -- `songs.lyrics` is the song's own and is never generated from these |
| `song_recordings` | Practice takes. `line_id` attaches one to a `song_voice_lines` row; `section` (added 2026-10-30, `migrations/2026-10-30_song_recordings_section.sql`) names the whole section a take is of; both null means a run-through of the whole song. The part or category is the slot in the file name (`melody__<ts>.wav`), not a column; an instrument is a slot too (`instrumental` is Instrument 1, then `instrument-2`...), and how many a song offers is `songs.display_style.recInstruments` (default 3, up to 30), each named in `display_style.recInstrumentNames` (by slot: Piano, Guitar...). Written by TWO recorders -- see gotcha 21. `order_id` is the service (or songbook) a take was made for, written by every recorder since 2026-11-08: plain text, NO foreign key, so deleting a service leaves its takes (gotcha 72). A take is shown only in that songbook, and a version used from another songbook copies its takes in as rows naming the SAME file, so a file is removed only when no row names it (gotcha 184) |
| `song_marks` | Remarks DRAWN on a song in the reading view (added 2026-10-30, `migrations/2026-10-30_song_marks.sql`). One row per stroke, kept against an anchor -- a moment of the score or a line of the lyrics -- as fractions of that anchor's box. See gotcha 31. `version_id` (added by `migrations/2026-11-01_song_versions.sql`) says which version of the song a remark is on; null is Standard. `owner`, `owner_name`, `part`, `shared` (`migrations/2026-11-01_song_marks_layers.sql`) say whose it is and whether others see it; see gotcha 50 |
| `song_versions` | Versions of a song: a name, a key (`transpose_steps`), the words exactly as the service that saved it had them (`lyrics`, `rich_lyrics`). A service's copy of a song names the one it sings in `order_items.customizations.versionId`. `made_from = 'library'` marks an EARLIER MAIN VERSION: the library song as it was before it was replaced, restorable. See gotcha 46 |
| `liturgy_items`, `liturgy_folders`, `liturgy_occasion_data` | Liturgy library, its folders, per-occasion notes |
| `liturgy_occ_folders` | The Liturgy Library's YEAR folders, per occasion (`occasion_id`, `name` -- "2026"); a library item names one in `occasionFolderId`. A save from the Liturgy page deletes only folders removed on that device. See gotcha 51 |
| `projection_media`, `projection_settings` | Backgrounds and projection state |
| `lectionary_readings` | Cached passage TEXT per date. NOT where the references live |
| `day_prayers` | The Prayer of the Day, one row per service: `service_key` ('YYYY-MM-DD', '\|pm' on the end for an evening service), `prayer` (the words), `occasion`, `source_file` / `source_url` (the document it was imported from; null when typed). Imported on the Readings page (Import prayers) or typed there; read by the Liturgy Builder, LCD Projection and the bulletin. NOT a roster row. `migrations/2026-11-13_day_prayers.sql`. See gotcha 96 |
| `saved_medleys` | Medleys kept to be sung again: `songs` [{ songId, title, transposeSteps }] in sung order, one row per sequence (`song_key`, the ids joined by `>`). `migrations/2026-11-01_saved_medleys.sql`. See gotcha 42 |
| `bulletins` | The weekly Sunday bulletin, one row per service (`service_date` + `year`, uniquely indexed -- the upsert needs it). `data` holds ONLY what somebody types: verse, prayer (empty = print the date's Prayer of the Day; `prayerDoc` notes which imported one it was given, gotcha 96), `notices[]`, `giving.entries[]` (one per purpose: what it is for, account name, bank, number, and `qr`, a data: image the congregation scans -- an older bulletin's two loose `giving.lines` are carried over on open), attendance, `offering[]`, `contacts[]`, `manual` (Acolyte and Flower Offering) and `hidden`. **No duty is stored** -- both Sundays' duties and the four readings are read from `roster` on every open. `migrations/2026-11-10_bulletins.sql`. See gotchas 76-77 |
| `service_liturgies` | A whole order of worship kept for an occasion (`occasion_id`: the Liturgy page's ids, `pentecost`...) and a `year`; `data` holds its sections, items, songs and notes, and `forDays` -- the Sundays of a season it is for (`['advent:1','advent:3']`; none is every Sunday, gotcha 104); `order_type` is the kind of service it is for. `migrations/2026-11-01_service_liturgies.sql`. See gotcha 51 |
| `drawer_prefs` | The parts of the band a drawer plays or sings (Drawings > For a group), kept with their NAME: `owner` (folded, as `song_marks.owner`), `owner_name`, `parts` text[]. `migrations/2026-11-07_drawer_prefs.sql`. See gotcha 50 |
| `liturgy_collections` | Services the church adds to the Liturgy Library's list (Services > Create Service Collection): `id` ('col-<slug>-<time>'), `label`, `description`, `colour`, `icon`. Read at boot into the same `OCCASIONS` list the built-in services are in, so filing, year folders, sharing and saved liturgies treat one exactly as a built-in one. `migrations/2026-11-14_liturgy_collections.sql`. See gotcha 98 |
| `service_plan_items` | A service's plan, one row per entry: `kind` note / special / task / ref, keyed by `occasion_id` and `service_key` (the date), with `category`, `title`, `body`, `status`, `who`, `due`, `done`, `note_id` (a task made from a note), `links` and `files` (jsonb). One row each so two people planning one service never write over each other. `migrations/2026-11-14_service_plan_items.sql`. See gotcha 102 |
| `order_logs` | The change log of a service's liturgy, one row a FILE: `order_id` (no foreign key), `name` (editable), `kind` ('auto' a person's sitting, saved over; 'manual' Save a copy now; 'before' the order before the log began), `saved_by`, `device`, `saved_at` (the database's clock, moved only when `data` changes), `data` (the order as stored: its template's liturgy keys and its items). `migrations/2026-12-09_order_logs.sql`. See gotcha 143 |
| `app_guard` | One row: `min_save`, the lowest save version (the page's `x-lhc-save` header, `window.LHC_SAVE_VERSION`) whose writes to `orders` and `order_items` the database accepts. The page's key can neither read nor change it; `0` turns the check off. `migrations/2026-12-17_refuse_outdated_saves.sql`. See gotcha 192 |
| `service_memories` | What people add to a past service on the Memories page, one row per service (`service_key`, the Readings page's key): `title` (null = the day's name), `description`, `photos` [{ url, path, name, at }] (files in the `Liturgy Files` bucket under `memories/<key>/`), `order_id` (no foreign key). Every past service is a memory WITHOUT a row; this only adds to one. `migrations/2026-11-14_service_memories.sql`. See gotcha 99 |

Run `npm run audit` to check the live data for duplicates, orphans, damaged
lyrics and slides with nothing on them.

## File Structure

```
/
|-- Index.html       # The entire app in one file (~113,000 lines)
|                    # Edit THIS one, then copy it to dist/
|-- dist/index.html  # What Vercel serves. Must stay byte-identical
|-- app/api/*        # Next.js routes: render-roster-pdf, bible-passage,
|                    # calendar, convert-pptx, parse-song-sheet, ...
|-- tools/           # Test harnesses and the data audit
|-- migrations/      # SQL for the Supabase schema
|-- server.gs        # LEGACY Apps Script backend. Not called by the
                     # deployed app. Kept for reference only.
```

**`Index.html` and `dist/index.html` must always match.** After every edit:

```bash
cp Index.html dist/index.html
```

The file is CRLF throughout. Patch it with Python using `newline=''` rather
than a bash heredoc, which quietly eats a level of backslashes.

## Main Features

### 1. Songs / Songbooks (once "Song Finder")
- **A music library** (2026-12-13, gotcha 156): a dark page with a drawn
  hero, **category cards on three rows** -- the library's own (All Songs,
  This Sunday's season, Hymns, Contemporary, My Favourites), the seasons of
  the church year, and the themes, the last two derived from what the library
  holds -- tabs (All Songs, Recently Added, A-Z, By Key), each song a card
  with a drawn cover or the row it always was, and a rail of coming services.
  Every category card's corner opens a guide to how a song joins it, and
  takes a picture of its own; so does a song (gotcha 159). The list shows with the search
  box empty. **Adding a song** starts from four ways in -- Paste words &
  chords first -- and the form's Lyrics & Chords box takes a paste from a
  website and tidies it (`lhcPasteSong`), with an animated guide the
  first time.
- Search songs by the FIRST letters of the title, and only those
  (`_sfTitleStarts`, used by the list and the suggestions alike); theme,
  feel, season and scripture are filters of their own. As the page opens a
  ghost caret types a real prefix into the box and a card under it fills
  with what that prefix finds (`_sfSearchDemo`). Gotchas 70, 157.
- The Songbooks tab lists each book as one row, its buttons on the name's
  line (a row of six -- one of My Songbooks -- puts them under the name
  wherever its column is narrow, a phone or a desk's two columns:
  `.sb-list-item--many`, a container query on `.sb-two-col > div`); a name
  may take two lines. Its handlers take every id and name through `jsq`
  (JS string first, then the attribute), or an apostrophe ends the
  string (gotcha 47's rule, in the core script). The home cards are each faintly
  their own colour: Songs / Songbooks green, the Roster blue, the Liturgy
  Library purple. `tools/home-look-harness.js` checks both.
- Filter by Theme, Key, Style, Tempo, Season
- Multiple YouTube links per song
- Multiple document attachments per song
- Inline lyrics editor with section markers
- Chord transposition in preview
- Song statistics (most used, recent, newest)

### 2. Sunday Bulletin

- The weekly bulletin, as one A4 sheet edited in place (Home > Sunday
  Bulletin, `bulletinView`, the `BLT` module).
- The masthead is FIXED furniture -- the gold circle, the grey sweep, the
  Luther Rose (`public/lhc-luther-rose.png`), the church name, address and
  service time. Everything below it is typed on the sheet itself.
- The duty table is the roster: this Sunday and the next, side by side,
  seventeen rows read live from `roster` every time the page opens.
- Typed: theme verse, numbered announcements, online giving, attendance
  figures, offering lines, the two footer contacts, and the two duties the
  roster has no role for (Acolyte, Flower Offering). The **prayer of the
  day** is the date's imported one (`day_prayers`, gotcha 96) unless the
  bulletin is given its own; a new bulletin does not carry last week's.
  Every one of those lists can be added to and taken from; **Rows** in the
  toolbar says which duty rows the bulletin carries.
- A new bulletin opens from the most recent one, because the giving
  details, contacts and theme verse are the same most weeks.
- Out: **Print**, **PDF**, and **Share**, which sends the PDF itself to
  WhatsApp through `navigator.share({files})` where the device allows it.
  Drawn on the device (html-to-image into jsPDF) -- never through
  `/api/render-roster-pdf`, whose quota is the church's and nearly spent.

### 3. Worship Roster
- Monthly calendar view with service dates
- Editable cells (double-click to edit)
- Role categories: Worship Enablers, Scripture, Communion, Music, Tech
- Liturgical day tracking with altar colors
- Context menu with change history
- WhatsApp sharing per service date
- CSV export
- **Worship Enablers** (the Team chip): All Enablers, By Duty, By Individual,
  Calendar, Duplicates. Anyone -- not only a PIC -- adds a missing phone or
  email on a card (+ Add) or changes one (the pen, asked first). **Calendar**
  is a month: the roster's services with their liturgical day and altar
  colour, and the duties of the name(s) chosen (kept on the device), then
  the same services as a list, then each name's contacts and calendar link
  (Add to Google Calendar, Apple / Outlook, copy, send). **Duty card** opens
  the WhatsApp message to check before sending, a month at a time. See
  gotcha 68.
- **Team Message** (the action bar's Team Message, a phone's green WhatsApp
  **Duties** chip beside Team -- both ask which duty first -- and each duty
  on the Enablers' By Duty tab): a WhatsApp text for ONE duty's team -- the duty,
  then each date and who is on it ("6th Sept 2026" / "Ada, Ben and
  Cy"), a duty with a slot per person (Ushers, Scripture Readers,
  Communion Assistants, Altar Guild, Singers, Sunday School Teachers) as one
  list -- over 1, 2, 3 or 6 months from any month, with the recent changes
  marked under their date ("Updated: Eli in place of Bo"). Gotcha 128.

### 4. Worship Orders
- Create orders from roster dates, from a template (Traditional, Contemporary, Special)
- The Orders menu lists the latest ten orders, the most recently edited first
  (`_woOrderTime`); **See more** lists the rest under an Archived heading
  (`WO_ORDERS_SHOWN`, `_woShowArchive`). A search looks through all of them.
  Each card keeps its index into the whole `savedOrders`, which every handler
  on it uses -- never its place on screen.
- One order, three numbered steps, as tabs under the editor header, each in a
  colour of its own on the order's landing and on the tabs' numbers: the
  builder green, the Songbook blue, LCD Projection a light red:
  1. **Liturgy Builder** (order of worship) -- the sections, and in each the
     songs, liturgy, readings and the liturgist's notes, as a word processor.
     Its page is laid out as the exported PDF and is typed on as it is: the
     service's name, a live overview, Times, who speaks in a column of their
     own, the people's lines bold, a song's words under it (gotcha 145) --
     every font and space 3px smaller than the export's, since 2026-12-16.
     Its overview's parts are lines of their own: a double-tap (on the page
     too) opens one in a window of its own to edit and Save or Cancel -- a
     song's with a paste from any website, tidied, and its arrangement --
     its grip -- or its title, held -- moves it within its section or into
     another, its bin or a swipe left takes it out (in the Liturgy Book's
     contents too; every removal asked first, its Undo ten seconds with an
     x, as every drag that moves something offers), and a + on each row adds
     to that section (gotcha 178).
     On a desk, three columns: the Order Outline (numbered sections, drag
     to reorder), the page under a formatting bar (Speaker L:/P:/C:/All:,
     size, bold, italic, underline, colour), and Add to Order (the library by
     category, your own items, the service templates; click to add where you
     are, or drag onto a section). The ribbon's **Add Item** holds what
     there is to add -- a song, liturgy (the library, what suits the section,
     or your own), a reading, a prayer, a sacrament, a text slide, a slide
     break at the cursor, a note, a new section (a blank one, the type's
     missing sections back, or one from a template -- `_lbdNewSectionItems`,
     once the Templates button's) -- and no row of buttons sits beside it any
     more (2026-11-08); the formatting bar keeps its own Slide break. Sections are
     heading bars with move, duplicate and remove; a section's parts are one
     order -- any part dragged anywhere in it, a song after the liturgy
     included -- and + Add at its foot adds last there (gotcha 154); the words are typed on the
     page with "Slide 2, 3" marks between slides (Ctrl/Shift+Enter breaks a
     slide, Backspace at its start joins it back); notes are margin
     comments. On a phone it works like Google Docs: a bottom bar with Add
     in the middle, the outline and the library as sheets from below, and
     the formatting keys over the keyboard; its top bar is small buttons --
     the sections by number, PDF or Word, collapse all -- then the Liturgy Book,
     big, gold and shiny, then WhatsApp (the order's link), Save, Load, undo
     and redo, small (`_lbdMbarHtml`, 2026-11-20; gotcha 110). Load asks:
     "Load Liturgy for <occasion>" (the ones SAVED in the Liturgy Library)
     or "Load Liturgy from Past Services". Compact shows one line per part;
     Full text shows every word. Import takes a Word .docx or text pasted
     from Word: headings become sections, the words under them liturgy.
     **Save** (green) and **Load** (light blue), two ribbon buttons since
     2026-11-09 (More / Add on a phone: Save liturgy, Load liturgy, Past
     services): Save This Liturgy keeps the whole liturgy for its occasion of
     the church year and a year, and a later year's order loads it whole,
     then saves over it or keeps a copy; Load offers "Load Liturgy for <this
     service's occasion>" (Contemporary Service, Traditional Service, Advent,
     Maundy Thursday...) and "Load Liturgy from Past Services", an earlier
     liturgist's order; the window filters by service (Good Friday,
     Traditional, Contemporary...) and year (gotcha 51). The Templates button
     is gone: it opened the same window, and its section tools are in Add
     Item › New section.
     A liturgy saved for a year is filed in the Liturgy Library: the
     occasion gets that year's folder if it has none, and its page lists
     the whole liturgies kept for it, a year folder those of its year.
     Add Item's Liturgy opens a menu: the library, what suits
     this section, or your own written as liturgy (kept in the Liturgy Book's
     liturgy style); Text is a plain slide for this service only. Add to
     Order starts closed (`_lbdLibOn` false; a saved "open" counts only from
     `libV` 2), and Shift/Ctrl+Enter starts a new slide at the cursor -- in a
     text slide, a new text slide -- which the leave-a-slide tidy now spares
     while the cursor is in it (`_lbdFocusIn`). Add a song has **New song**
     (in its head, and offered with the search as its title when nothing
     matches): the library's Add Song form opens, and once it is saved the
     song goes into the section Add a song was opened on, after the part the
     cursor was on (`_lbdNewSong`). The hand-over is `window._lhcNewSongThen`,
     taken by `saveNewSong` before the form closes and run once `loadSongs`
     has the song; `closeModal('addSongModal')` forgets it, so a cancelled form
     adds nothing and a song saved later from the Songs page goes nowhere
     else, and it adds only while the same order is still in the builder. A phone's keyboard has no
     Shift+Enter, so on a touch screen (`_lbdTouchKeys`: no hover, a coarse
     pointer) plain Enter is the slide break, and a line is the New line key
     (first in the keys over the keyboard, beside Slide break; on the
     formatting bar too, shown only on a touch screen) or Shift+Enter with a
     keyboard attached. Android keyboards often send Enter and Backspace to
     keydown as key 229; what they would do is caught again at `beforeinput`
     (`_lbdOnBeforeInput`: `insertParagraph` breaks the slide,
     `deleteContentBackward` at a slide's start joins it), never twice for
     one key (`_lbdKeyDoneAt`). **WhatsApp** (ribbon, after Save and Load; a
     phone's More; the Liturgy Book's Share) sends a link to the order of
     service -- one bold line, `*The Liturgy for <service - date -
     occasion>.*` (`_lbdShareHead`: the date only when the title has none,
     `_lbdTitleHasDate`, the occasion only when the title does not name
     it), then "Click link to open full" and a link that opens the order in
     the Liturgy Builder (`?order=<id>&view=builder`), nothing else (the
     operator, 2026-12-16), so whoever opens it sees the order as it is
     then, not as it was sent -- or every word of the
     liturgy: each section with its songs in the key sung, its readings by
     reference and its liturgy word for word, built by the pure
     `_lbdShareMessage` from `_lbdShareSections` (the page's order), with a
     link that opens its Liturgy Book (`&view=liturgy`).
     A waiting autosave goes first, so the link opens what was shared. Over
     3,500 characters the message is not put in a wa.me link: a phone's share
     sheet takes it whole, and a desk copies it and opens WhatsApp to paste
     (`_lbdSendWhatsApp`). **Export** (beside it; a phone's More) downloads
     the whole liturgy as a PDF or a Word .docx, both from one model
     (`_lbdExportModel`, over `_lbdSecOrder`, the page's order): the title,
     date and occasion, each section a heading, and in it its songs (their
     words, chords taken out), readings (verse numbers raised), liturgy and
     text, with the liturgist's notes. Who speaks is set in its own column and
     carries on to the lines after, into the next slide, until somebody else
     is named -- except into a slide that names its own speakers, and never
     from an empty "C :" (`_lbdExportParas`); the people's lines are bold. The
     PDF is laid out line by line with jsPDF's Times (`_lbdExportPdf`); its
     fonts know only the Windows Latin set, so `_lbdPdfText` changes or drops
     the rest. The .docx is built with JSZip (`_lbdExportDocx`) on Word's own
     Heading 1 / Heading 2, A4, with a numbered footer; Word rejects a
     formatting block whose settings are out of the schema's order, and the
     harness checks every one. Nothing in either is placed by a fixed offset
     a word could be wider than: the speakers' column is as wide as the
     part's widest name (gotcha 136). The same Word document is offered
     wherever the PDF is: a service's page's ⋯ and the Liturgy Book's More.
     Both open with a numbered **Overview** of the order of worship -- every
     section by the number the pages after give it, what is in it beside
     it -- on the first page, two at most, nothing cut (gotcha 137). A part
     is never split leaving a line or two over the page: it is drawn a
     little smaller to stay whole, or split nearer half and half (gotcha
     138). Its title is the order's name: Rename on the Orders list.
     Edits the order's data directly; see gotchas 34-37, 39-41 and 45.
  2. **Songbook** (music team) -- every song as the service runs: key, words
     and chords, markings, recordings, links. It opens over whichever step
     is showing and closes back to it. **The song view is drawn as the
     operator's mockup since 2026-12-12** (gotcha 153,
     `docs/design/songbook-redesign/spec.md`): a green header (Songs, n of
     N, the title in serif, ⋯ for More), a cream controls card (Transpose
     with one-tap ♭ and ♯, Key, View, Font, and a Lyrics Only / Chords +
     Lyrics switch), the song on WHITE with each chord placed over its letter
     in Source Serif, eight tiles pinned to the foot of the screen (Jam
     Record, Playback, YouTube, Files / Links, Auto Scroll, Draw, Edit, Save
     Versions),
     then Attached Resources (each opened where the words are, gotcha 183)
     and Liturgist Notes.
     **Print, PDF or Word** (More, and the top bar's PDF / Word; a phone,
     which has no top bar, has PDF / Word in More's head, `_sbmSheet`'s
     `headHtml`) shows the very pages that will print beside the choices --
     where each ends can be moved -- and **Page lines** (More) draws where
     they end on the song itself (gotcha 229). It sets every song out as Words, Choir or 2
     Col, with Chords + Lyrics or Lyrics Only, and its **Word** button writes
     the same as a .docx to edit -- the drawings on the words in both, a
     drawing on a chord not shown standing in at its letters -- in Times New
     Roman at 14pt (the print's own size is chosen in its window, gotchas
     187, 195, 229).
     **Chord cards** (2026-12-15, gotcha 174): one tap on a chord opens how it
     is played -- its notes on a keyboard and frets on a guitar, heard, with
     recordings of it and its line's chords played in order -- for that spot,
     or every F in the song; More > Chord cards lists them, the sequences
     people build, and **written-out passages**: the exact notes of an intro
     or a run, written straight on the staff (or on a note grid), starting
     from that section's chords and words, and played as written (gotchas
     207, 209, 210); a tap names a chord's notes, and a digital piano or,
     by microphone, a guitar plays its notes in (gotcha 211) -- or a
     whole phrase, its rhythm, tempo, grace notes and slides worked out
     (gotcha 212). **Written-out notes** on the song (and in More) is the whole
     song's as one score, played through; on the staff notes are chosen, one
     or several, moved, copied and given another length (gotcha 214).
     **Scan a songsheet** (Files / Links, its +): a PDF, a photograph or a
     Word file read into written-out notes, words and chord names, checked
     line by line against the sheet, and shown as **Sheet** under View -- which
     a songbook may open a song as (gotcha 224).
     **Instrument parts** (the controls card, under the chords
     switch, and More): a device shows ONE part -- the song's chords, or the
     keys', the guitar's (a capo shows the shapes) or the bass's in their
     place -- and print and Word set out the part chosen (gotcha 208). The song's, in every service, moving with the key sung. On a desk or a tablet its
     song list folds into a rail of the songs' numbers (gotcha 106). It also
     has the order's **inbox**
     (links and files shared to the service from a phone's share sheet, the
     share picker, or pasted -- put each on a song), **Add a song** (into a
     section), **Move to section** (More: `sbmMoveToSectionPick`, the
     Builder's own move through `_woSongsChange`; a medley moves as one; a
     section that already sings the song, or an open LCD schedule, refuses), each song's links hidden for this service or removed,
     **medleys** (gotchas 42-44; a standalone songbook has them too), and
     **versions** of a song -- a key, words and drawings a later service can
     sing it with, saved from the Versions sheet's "Save as a version", and
     "Save as the main song", which writes the service's way into the song
     library and keeps what it replaced as an earlier main song, restorable
     there or from the song's History in the song library -- and Share ›
     This song, a link that opens the book at that song (gotchas 46, 72).
     Drawings are everyone's unless their drawer says otherwise; the
     **Drawings** window (More, and the draw bar) lists every drawing kept on the
     song -- yours, everyone's, each group's and other people's private
     ones, which stay off until switched on -- with Show all and Only mine
     (gotcha 50). A key moved on one device redraws every other device's
     view at once, with a word saying so; the A- / 100% / A+ size buttons
     are gone, and so is the notice under a song sung twice. The floater and
     the first-open flash that pointed to the words went with the redesign:
     the words start under the controls card. Holding the words for 2 seconds draws, and a
     double-tap (or double-click) opens the editor at the line tapped
     (gotcha 86); and Practice Tracks' timeline is dragged to any point of a
     take, with ten seconds back and on (gotcha 69). The choir score reads like a chord sheet: the words and
     the chords over them as Chords + Lyrics sets them, no rules between
     moments, a part's label only where that part takes over, and a purple
     bar joining the parts that sing at the same time (gotcha 59).
     Every line of it with words records on its own: at its
     end a takes badge and a microphone, the badge listing that line's takes
     to play or delete, with an audio file to add (gotcha 52). Between the
     sections run the band's moments -- an Intro, the way into each section,
     an Ending -- each recorded one instrument at a time, by name, as many
     as the song needs (gotcha 53). Jam Record starts a whole-song take at
     once, the tile pulsing red with a timer and level bars; the kind of take
     is chosen in the Record sheet (More). A past version's Use shows a small
     card first, its key and first lines (`sbVerPeek`). **Full screen** is the
     corner button of the words' card; Browse online and Medley are in
     More, every icon there in a colour of its own (gotchas 69, 72, 153). A song's videos are the YouTube tile
     (`sbmVideos`: one plays at once, several are listed; a song with none is
     offered Add a link), not a chip in its header. A green
     WhatsApp button -- first of the desk top bar's buttons, before the
     Inbox; in the first row of a phone's ⋯ -- shares the whole songbook at
     once (`sbShareWhatsApp`): each section by its name alone, as the builder
     names it (`_sbmSectionLabel(song, true)`), every song its own number --
     a medley's under a `_Medley_` line, with a gap after it -- the
     Songbook's link, a blank line, then the "Song Playlist (YouTube)"
     (gotcha 57); one song is under Share.
     The reading view's modes are Choir (the score alone), Lyrics (the words
     without chords), Chords + Lyrics (`'both'`: the words with chords, no
     score -- it once had the score under them) and 2 Col: the View cell
     chooses Words, Choir or 2 Columns, and the switch the chords (in Choir,
     this device's `lhc_sbm_choir_nochords`). Choir is offered
     for EVERY song: one with no parts yet shows its words with every line
     sung by All (`lhcVoiceLines.fromLyrics`), and Set up choir parts
     (`sbmChoirStart`) writes that as its arrangement through the parts
     editor's own save (`_sbVoiceWrite`) -- for the rest of its medley too --
     and shows it in Choir on every open device at once (gotcha 89); Edit
     there opens the choir pad, the arrangement typed as the choir view
     shows it -- the Edit Parts page is not offered in the Songbook any more
     (gotcha 91). The choir score's chords are the words Chords +
     Lyrics shows, so a chord changed there is changed in Choir too. The printed pages keep their own Choir / Lyrics / Both
     (`_sbChoirViewToggleHtml`), where Both is both sets of pages.
     **A few lines transposed on their own** (a last verse up a tone): select
     them in the words, and a bar at the bottom (`#sbmXpSel`) moves their
     chords a semitone a press (`sbmXpSel`), with Undo and Done; the lines
     stay tinted (`.sbm-xp-on`), since a phone's selection does not outlive the
     redraw. It is the COPY's words that change (`_sbmXpShift` on the chord
     lines, saved through `_sbSetCopyWords`, the Lyrics editor's own save), so
     the whole-song key still moves everything on top, and print, other devices
     and the Lyrics editor all see it. The lines are read from what the card
     is drawn from -- its `richLyrics` when it has them, else its words --
     one block per line (`_sbmXpSource`); a card that is not refuses rather
     than guesses. Lyrics card only -- and since the choir score reads its
     chords from those same words (gotcha 89), its chords follow.
     A take's delete asks in the app's own look (`window.lhcAskDelete`,
     z-index 10060: the take, its part, time and length, Keep it or a red
     Delete take), never the browser's `confirm()`.
     A song the service sings twice is listed in both sections, each copy
     its own, and **Own drawings** is in the Drawings window while the
     copies share their drawings (gotcha 55). **Versions** (the purple
     Save / Load Versions tile, the "Past versions" badge under the song's
     title, and More; it was Earlier versions and Versions of this song,
     two sheets) is one sheet: This
     service with Save as a version / Save as the main song, then Past
     versions newest first -- the main song, this service's other copies,
     earlier services with their drawings and recordings, saved versions,
     earlier main songs -- each a row to open read-only and a Use button,
     then the medleys, with Save this medley. A name saved again replaces
     the version of that name, after a warning toast. A song new to a service that
     was sung before pulses its badge, and a finger shows where to tap
     (once a device); every take says which service it was made for,
     another service's marked (gotcha 72).
     **Full screen** (`sbmFullScreen`: the words' corner, the sheet's bar, the
     top bar, More) is the song view with everything but the song hidden --
     the same words, chords, score, sheet and drawings -- with a small bar
     that comes and goes: songs, size, Words / Sheet, two columns, Auto
     scroll, Exit. Keys and pedals turn a page and go on into the next song,
     a swipe changes song (gotcha 227). **Page view and Book Mode** (A4 pages,
     and their full screen) went on 2026-12-28 (gotcha 229). The song
     view's **Type** chip went on 2026-11-11: **Edit** is in its place beside
     Draw, and the Songbook's Lyrics & Chords editor is dressed as the
     songbook -- the same white card, gold section tags, teal chords over
     black words, in the key sung -- and opens at the line double-tapped
     (gotcha 86).
  3. **LCD Projection** -- the slides, drawn from the same data. The rail
     down the left is chunked: a heading row per song, liturgy item, reading
     and presentation, and under it a coloured heading wherever a part
     begins -- a song's own `[Verse 1]` markers, carried down the slides
     that finish the verse, or a heading the operator types on any slide
     (the tag on a row; the pen and cross on the heading). Never projected.
     See gotcha 73. Every section heading, and every song's and liturgy
     item's heading, carries **All Slides** for that section or that item --
     the item's is the only way to reach the SECOND item in a section, which
     `openSectionAllSlides` cannot. The **Slide Editor** is a window over the
     console, not a column: a double-click (or double-tap) on a slide in the
     rail or on the projection opens it, Apply / Esc / the X / the backdrop
     close it, and **Barrier** sits beside Songbook in the console's own
     controls row. The **Media Tray** is white and keeps a band of its own.
     See gotcha 105. A **PowerPoint** is shared with everyone the moment it
     is uploaded, goes into a section by a drag from the folder or by the
     section's burger (the phone's only way), and is projected FULL SCREEN
     rather than inside the safe-zone barrier. It cannot animate: see
     gotcha 113 for why, and what enabling it would take.
- An upcoming order fills in the roster's readings it is missing when it is
  opened in the builder or LCD Projection, and remembers what it had, so a
  reading taken out stays out (gotcha 48).
- **Song Order**, step 2 until November 2026, is retired: it is under More
  as "Song Order (old view)" with a note pointing to the Songbook, and its
  code is to be deleted once nobody has missed it for a few services.
- The **Liturgy Book** (More menu, or the builder's big gold button) is the
  builder's printable form and edits the same order -- since 2026-11-20 as
  a document: white, black and gold, the words reflowed to the screen and
  zoomed, sections dragged, renamed and added in its contents, Shift+Enter
  a new slide at the cursor, each song as the Songbook's Lyrics, Chords or
  Choir, and any song in two columns (**2 Col**, kept with the order: the
  book, the Builder, the PDF and Word, gotcha 195) -- its words edited in
  place on a double-tap, saved for the Songbook,
  the slides and every device -- with Open in Songbook beside it, full screen
  read only until a 2-second hold (gotcha 111). Its contents rename a part
  (the pen, or a double tap on its name), change a reading -- an upcoming
  service's onto the Roster first -- and add the readings the order lacks
  (1st Reading, Psalm, 2nd Reading, Gospel); gotcha 143. Since 2026-12-11
  it is laid out as the PDF -- the head, the overview, the sections and
  their parts running on -- and **designed**: Design (beside WhatsApp) sets
  the fonts, sizes, colours and alignment of every kind of text, five looks
  to start from, the spacing and margins, the lines and a border round the
  page, a logo, a picture behind every page, pictures between any parts,
  page breaks and whether the overview has a page of its own; words
  selected are made bold, a colour, a size, a font or highlighted from a bar
  like Word's. All of it is the printed liturgy's alone -- LCD Projection
  keeps its own slides -- and **PDF / Print** (Download, Share, Print,
  Preview the pages, Word) is made from the designed page, as is the
  builder's Export PDF and the service page's (gotcha 146). Pictures and
  shapes -- a box, a rounded box, a circle, a line -- also **float** over
  the page: dragged anywhere, sized by their handles (height and width
  apart, or a picture kept to its shape), filled, bordered, see-through,
  behind the words or in front, and pinned to the part beside them so they
  move with it (a part's or heading's Shape, or Design > Pictures; gotcha
  147).
- The **Change log** (the ribbon's **Log**, beside Export; More in the builder
  and the book): every saved version of the liturgy, a file per person's
  sitting kept by itself and saved over, Save a copy now, and each file
  opened read only with what restoring would change, restored (one Undo),
  saved over, renamed or deleted (gotcha 143).
- Notes: per section (`sectionLayout[i].notes`), per song (`liturgistNotes`)
  and for the whole service (`template.serviceNotes`). Never projected; shown
  in the builder, the Liturgy Book, the Songbook index and the LCD rail.

### 5. Liturgy Library (the operator's design, 2026-11-14)
- The Liturgy page opens on a **landing page** (`#liturgyHubPanel`,
  `LiturgyModule.openHub`), "Liturgy Library -- Read. Plan. Remember.":
  three cards -- **Readings & Prayers**, **Liturgy of Services** (no line
  under either) and **Memories** ("Blast from the past: services for future
  reference"), as the operator named them on 2026-11-16 -- each card its
  coloured header alone, one button with an arrow badge -- bigger and
  glossy since 2026-11-17 (72px on a phone, 104px on a desk): the icon on
  a glass tile, a sheen sweeping each in turn, a white Open pill whose
  arrow nudges, the three rising in one after another -- then the Church
  Year (a tile per season, opening its service's page -- or, for a season
  of several services, asking which; gotcha 134) and Recently Added. This Sunday went
  on 2026-11-17. The nav is Overview, Readings, Services, Memories.
- **Readings** is the date's four readings as cards -- the reference opens
  the passage, and Open / Copy / Use in plan are icons beside the pen in the
  card's top row (2026-11-17) -- with no summary (the
  operator said leave them out), the Prayer of the Day under them, and for
  the date Use in the service plan, Export PDF / Word (the Builder's own
  exporter) and Share readings. The date bar carries the liturgical day, a
  band under it the season and altar colour, the lectionary's year beside
  it. The imports are under Import. At the foot,
  **Sources**: the lectionary's document and the Prayer of the Day's, opened
  there, and the years before in an Archive, kept until somebody deletes one.
- **Services** (`#liturgyServicesPanel`, `openServices`; nav key still
  `all-services`) is every service as a card with its picture -- the
  church's own photo when one is filed with it, else drawn artwork -- and
  counts, found by words, kind and year, as a grid or a list, a starred
  service (this device) listed first. The cards come first; the counts and
  Create New Service / Upload / Share library are one line at the foot
  (2026-11-16: "The stats are secondary"), and the All Services / Favourites
  chips went. Gotcha 98.
- **A service's page** (a Services card, or any way into a service;
  `#liturgyServicePanel`, `openService`) is the operator's green drawings: a
  slim banner (All Services as a badge, the name, Projection when its order
  is made; Sync, Share and Add Item went on 2026-11-16), four tabs --
  **Liturgy Order**, **Planning Notes**, **Special Planning**, **Checklist**
  (and **Preparation Guide** where a service has one). The strip of the
  next date, church year, colour and readings under the tabs went on
  2026-11-15 ("it takes up a lot of space"): This year's liturgy names the
  coming Sunday and its lectionary year. **Show me how** plays a five-step
  walk through (gotcha 104).
  - **Liturgy Order** is the service's **library** (2026-11-15; since
    2026-11-17 drawn as the operator's mockup: a Liturgy Library card -- + Add,
    the year folders, This Year's Active Liturgy -- and a Files Repository
    card): its files,
    **Liturgy Documents first** by year (then LCD Materials, Photos & Files,
    Reference Links), each document previewed on a double-click or double
    tap, and its **Convert** making it a Liturgy App File the Builder
    loads (a .docx or a Google Doc read as written, anything else by AI,
    `/api/parse-liturgy`; checked before it is kept). A converted document
    shows a green **Converted** (its file's preview, Sundays, delete,
    Convert again) and **Use**: four steps -- the service (any coming one;
    it becomes a **Special** service), the readings, the usual Traditional
    parts to add (Holy Communion before, during and after...), and Confirm. Each document says
    when it was added and its year's lectionary letter ("2024 · Year B"),
    and is renamed in place; the preview goes full screen; its ⋯ ends in a
    red **Delete**, asked first (what goes, what stays). The year chips
    are the box's tabs: **This Year · 2026** first and open at first (the
    coming service's year), holding this year's liturgy beside that year's
    documents -- the coming Sunday and, once its order is made, the in-use
    card: the past year's liturgy over the day it is used for, **Show
    liturgy** opening the liturgy window -- a draft of the whole liturgy,
    its sections and parts dragged into order, names and words typed in
    place, sections and words added and taken out, every difference from
    the original marked, a part, a section or all of it reverted, and Save
    putting it into the Builder as one change -- the Builder, PDF and Share,
    another liturgy, and Remove, which undoes Use; else the Liturgy App
    Files for it with **Use** -- then the past years, each its own
    documents and Liturgy App Files saved from the Builder, then All
    years. No order of worship or reader: an order is
    designed in the Builder. **Lent Sundays, Easter Season and Epiphany
    Sundays** are services beside Advent Sundays. Gotchas 103, 104.
  - **Planning Notes, Special Planning, Checklist** are a plan for one
    service DATE (the next one shown; others by the arrows or a date; an
    earlier one copied forward). Notes have a category, status, due date,
    links and linked notes, and can give the checklist tasks; songs and links
    are imported to plan with. A special planning item says who does it and
    holds its references -- for a song, the YouTube video or audio to learn
    from and the chords found online -- its files, and afterwards the
    performance (a link, or a video upload of up to 50 MB). The checklist is
    grouped by category with progress, who does each task and by when, what
    is due soon, the usual list to start from, and Share. **Team Planning
    went**: the checklist says who does what.
  The old planning panel is not reached any more except as the preparation
  guide's home. Gotchas 101, 102.
- **Memories** (`#liturgyMemoriesPanel`, `openMemories`) is every past
  service, by itself: a card each with its photo or drawn artwork, the day,
  the date, a few words (or the Gospel), and what it held -- photos, songs,
  liturgy, projection slides, who led and preached -- from its order and
  the roster. Years down the left (along the top on a phone), All /
  Timeline / By Year / By Occasion / By Season, search, bookmarks (this
  device), and **Add Memory**: a description, and pictures, videos and
  documents, each with a label and of that service or of every service of
  its season (gotcha 228). View
  Memory is the service whole: photographs (full size, swiped), the order of
  service, songs in sung order, readings, everyone the roster had serving,
  that year's notes, and the way into its Liturgy Builder and Songbook;
  Share sends it (`?lib=mem:<key>`, view only). By Occasion keeps the page
  before it underneath: every service's notes, photographs, documents and
  checklist. Gotcha 99.
- **Share** on any item, folder, date (readings + Prayer of the Day) or the
  whole library: the words or just a link, by WhatsApp, email or copied
  link, the phone's own share, or a stored file as itself. A link is
  `?lib=<target>` and opens a view-only page over the app. See gotcha 97.

## Known Issues (Fixed)

### Issue 1: Song Card Display Problems ✅ FIXED (2025-01-17)
**Symptoms**: Songs may not display correctly in the list view
**Root Causes Found**:
- `normalizeSong()` looked for `song.category` but backend returns `style`
- `normalizeSong()` looked for `song.usageCount` but backend returns `useCount`
- `youtube` field returned as array but `renderSongs()` called `.split()` on it
- `attachments` array from backend was not mapped

**Fixes Applied**:
1. Updated `normalizeSong()` (~line 1065) to:
   - Map `song.style || song.category` to `category`
   - Map `song.useCount || song.usageCount` to `useCount`
   - Handle `youtube` as array (convert string to array if needed)
   - Map `attachments` array from backend
2. Updated `renderSongs()` (~line 1207) to:
   - Use array `.filter()` instead of `.split()` for youtube links
   - Use `song.attachments` array instead of splitting `lyricsUrl`

### Issue 2: Roster Updates Not Loading in Sidebar ✅ FIXED (2025-01-17)
**Symptoms**: "Loading updates..." shows indefinitely or shows mock data
**Root Causes Found**:
- `renderRosterUpdates()` function was called but never defined
- HTML elements `songStatsSection`, `rosterUpdatesSection`, `songStatsContainer`, `rosterUpdatesContainer` were missing

**Fixes Applied**:
1. Added `window.renderRosterUpdates()` function (~line 1098) that:
   - Renders updates with duty, date, and change visualization
   - Shows relative timestamps (e.g., "2h ago")
   - Adds `data-role` and `data-date` attributes for highlighting
2. Added HTML sidebar sections (lines 9-46):
   - `songStatsSection` with stat tabs (Most Used, Recent, Newest)
   - `rosterUpdatesSection` with updates container
   - Supporting CSS for styling and animations
3. Added helper functions: `getTimeAgo()`, `escapeUpdateHtml()`

**Note**: the change log now lives in the Supabase table `roster_changes`. The old `setupRosterChangesSheet()` instruction no longer applies.

## Key Functions Reference

### Frontend (Index.html)

These signatures were checked against the source, not remembered.

```javascript
// View Management
setActiveView(viewId)              // Switch between views
renderSongs(forceShow)             // Render song list. NOTE: forceShow, not
                                   // hideEmptyState -- the sense is inverted
renderSongStats()                  // Render sidebar statistics

// Song Operations
openEditSongModal(song)            // Takes the song OBJECT, not an id.
                                   // Passing an id opens an EMPTY form and
                                   // says nothing -- every field comes out
                                   // blank, because it reads song.id off a
                                   // string.
saveEditSong()                     // Save edited song. Sends the WHOLE row,
                                   // lyrics included, carried through from
                                   // the loaded song.
saveNewSong()                      // Create new song
deleteSong()                       // Delete song

// Roster
RosterEngine.init()                // Initialize roster view
RosterEngine.render()              // Render roster table
RosterEngine.editCell(td)          // Edit a cell
RosterEngine.saveChanges(silent)   // Save; silent suppresses the toast

// Utilities
showToast(message, type, opts)     // opts carries the action button:
                                   // { action, onAction, duration }. Any wrapper
                                   // around showToast MUST forward the third
                                   // argument -- one that did not silently
                                   // swallowed every Undo button it was given.
showLoader(show)                   // Show/hide loading indicator

// Worship Orders (inside the WO module; a few are exported on WO)
WO.selectOrder(mode)               // 'liturgy' | 'service' -- steps 1 and 3.
                                   // 'liturgy' takes the LCD schedule's DOM
                                   // down (gotcha 35). 'songbook' opens step
                                   // 2 (WO.openSongbook) over the step showing;
                                   // 'song' is the retired Song Order list
WO.openSongbookInbox()             // where a shared link lands: takes
                                   // window._pendingShareItem into the order's
                                   // inbox and opens the Songbook on it (gotcha 43)
_woInboxAdd(ps)                    // into currentOrderData.mediaLinks ONCE
                                   // (_woInboxKey), saved at once
_woAttachInboxItem(item, song)     // an inbox link onto a song's customYoutube /
                                   // customDocs, marked with item.id. Caller saves
_woMedleys()                       // the order's medleys, checked against the
                                   // order and in sung order (gotcha 42)
_woSaveMedley(id, ids)             // make, change or (ids < 2) break up one
_woRunWithMedleys(list, medleys)   // a song list with each medley together
_woStepInSeq / _woDropInSeq        // moving songs a place / by drag, a medley
                                   // as one; _woWriteSeq puts a section's new
                                   // order back into the whole list
_woAddSongToSection(secId, lib)    // a library song into a section from outside
                                   // the builder, with or without the LCD
_woSongsChange(fn)                 // a change to the songs from outside the
                                   // builder: _lbdChange, or straight onto the
                                   // data when the LCD is in the page (gotcha 44)
WO.sbmVersions()                   // the Versions sheet for the song in front
                                   // of you; _sbVerApply puts one on a copy
_sbmMarksOf(base, versionId)       // a song's drawn remarks on ONE version --
                                   // the only way to read them (gotcha 46)
WO.sbShareSongWhatsApp()           // one song: its key, version and a link that
                                   // opens the book at it (&sbSong=)
_woSectionList()                   // THE order's sections: [{id, title,
                                   // serviceSectionId, notes}], titles
                                   // without "4. " ordinals
_woSongSectionIds(song, list)      // which of those sections a song is in
_woSectionItems(sectionId)         // a section's non-song items, deduped
_woEnsureLayout()                  // make sectionLayout real before editing it
_woUniqueItems(list)               // one entry per id, one liturgy per
                                   // section: the save's own rule (gotcha 40)
_lbdChange(fn)                     // one undoable Liturgy Builder edit:
                                   // snapshot, fn(), then _lbdCommit (dedupe,
                                   // rebuild serviceSectionItems, redraw, save)
_lbdInsert(kind, secId)            // the ribbon's Insert: into the section the
                                   // cursor is in, after the part it is on
WO.lbdFillReadings()               // the roster's readings into the order's
                                   // data, no LCD schedule needed
_woScriptureSlides(sub, title, text, alleluia)
                                   // a NEW reading's slides (psalm L:/C:,
                                   // two lines a slide, Alleluia, response)
_woScriptureFromSaved(slides)      // a SAVED reading's slides, verbatim
```

### Data layer (Supabase, in Index.html)

Every read and write goes through one of the `SBQ_*` modules.

**Pick the narrowest write that does the job.** `update()` sends the whole
row, so any column missing from the object you hand it is blanked.

```javascript
// SBQ_SONGS -- 10 methods; these are the ones worth knowing
SBQ_SONGS.getAll()                       // Every song
SBQ_SONGS.create(song)                   // Insert
SBQ_SONGS.update(song)                   // FULL-ROW write. Columns missing
                                         // from the object are BLANKED.
                                         // Rarely what you want.
SBQ_SONGS.updateFields(id, patch)        // Partial write -- the safe default
SBQ_SONGS.updateLyrics(id, lyrics)       // Lyrics only, AND announces the
                                         // change so open orders pick it up.
                                         // Use this for lyrics, not update().
SBQ_SONGS.updateDisplayStyle(id, style)  // Appearance only
SBQ_SONGS.incrementUseCount(id)          // Bump use_count
SBQ_SONGS.delete(id)                     // Note: .delete, a reserved word --
                                         // call it as SBQ_SONGS.delete(id)

// SBQ_ROSTER -- 29 methods. Beyond the two below there is a lot:
// names, unavailability, duty settings, duty pairings, member metadata,
// merges, frequency and per-person history. Read the module before adding
// anything; most of what you want already exists.
SBQ_ROSTER.getData(month, year)          // month is 0-indexed
SBQ_ROSTER.saveEdits(edits)              // Save roster changes
SBQ_ROSTER.getUpdates()                  // Recent changes for the sidebar
SBQ_ROSTER.getCellHistory(roleId, date)  // Who changed one cell, and when
SBQ_ROSTER.confirmPending(month, year)   // Confirm auto-suggested picks
```

```javascript
// SBQ_READINGS -- the lectionary readings. Inside the LiturgyModule IIFE.
//
// There is ONE store for readings and it is the `roster`: four role rows
// per service date. `lectionary_readings` holds cached passage text, not
// references -- it had a single row while the roster held 142 readings,
// which is why the Liturgy page used to show four empty cards.
SBQ_READINGS.getRange(fromIso, toIso)    // { iso: { role: reference } }
SBQ_READINGS.getServiceMeta(from, to)    // { iso: { day, color, serviceType } }
SBQ_READINGS.getServiceDates(year)       // every date the roster knows
SBQ_READINGS.setReference(iso, slot, ref)// writes the roster + roster_changes
SBQ_READINGS.isoToRoster(iso)            // -> { year, month, serviceDate }
SBQ_READINGS.rosterToIso(svcDate, year)  // "Oct 4" + 2026 -> "2026-10-04"
```

```javascript
// SBQ_VOICE_LINES -- two-part (Women / Men) songs. The pure functions over
// the rows live in `window.lhcVoiceLines`, outside the module, so the
// harness can slice them.
SBQ_VOICE_LINES.forSong(songId)          // the lines, in reading order
SBQ_VOICE_LINES.replaceAll(songId, [])   // delete-then-insert. Writes ONLY
                                         // songs.voice_layout -- never the
                                         // song's lyrics. See gotcha 9.
SBQ_VOICE_LINES.clear(songId)            // drops the lines, keeps the lyrics

window.lhcVoiceLines.group(lines)        // rows -> paired display groups
window.lhcVoiceLines.html(lines, opts)   // the stacked score. Women above
                                         // men, time left to right.
                                         // opts.record adds a microphone per
                                         // line; opts.compact is the
                                         // songbook's print variant
window.lhcVoiceLines.leadIn(mine, other) // how far to indent a part that
                                         // joins mid-phrase, so its words
                                         // sit under the ones it shares
window.lhcVoiceLines.toPlainLyrics(lines)// a STARTING POINT for songs.lyrics,
                                         // used once at creation and never
                                         // again. Not a mirror.
window.lhcVoiceLines.fromLyrics(txt, f)  // seed a NEW arrangement from the
                                         // song's lyrics -- every line
                                         // unison, chord lines dropped. f is
                                         // the chord detector, injected.
window.lhcVoiceLines.toVoiceText(lines)  // the EDITOR source. Round-trips.
window.lhcVoiceLines.parseVoiceText(txt) // ...and back again
```

**A song with choir parts is an ORDINARY song.** The parts are a layer: they
get their own `Choir parts` tab in the preview and their own editor, and
every other tab, view and feature behaves exactly as it does for any other
song. `songs.lyrics` belongs to the song, is edited in the normal lyrics
editor, and is never written by anything in this module after the song is
created.

The parts editor (the Edit button while the `Choir parts` tab is open) is a
textarea over `toVoiceText` / `parseVoiceText`, with a live preview drawn by
the same `html()` the saved song uses. Its format:

```
[Verse 1]
1-3    Said the night wind to the little lamb   <- no prefix = unison
4      M: Do you see what I see
10     W: ~oh......                             <- ~ = held note
       M: A star a star                         <- no bars = SAME MOMENT
```

**The no-bars line is the placement rule.** A line without a bar spec joins
the group above it, which is what puts the two parts at the same moment.
Bars always open a new group. A part left out entirely rests.

Others follow the same shape: `SBQ_LITURGY`, `SBQ_SONGBOOKS`,
`SBQ_SB_ENTRIES`, `SBQ_THEMES`, `SBQ_PROJECTION`, `SBQ_LECTIONARY`,
`SBQ_OCC_DATA`, `SBQ_INBOX`.

### Legacy backend (server.gs) -- NOT in use

Listed only so it is recognised as dead on sight.

```javascript
// Songs
getSongs()                         // Get all songs
createSong(song)                   // Create new song
updateSong(song)                   // Update existing song
deleteSong(songId)                 // Delete song
updateSongLyrics(songId, lyrics)   // Update lyrics only

// Roster
getRosterData(month, year)         // Get roster for month
saveRosterEdits(editsArray)        // Save roster changes
getRosterUpdates()                 // Get recent changes for sidebar
getRosterHistory(roleId, date)     // Get cell history

// Utilities
getSheet_(name)                    // Get sheet by name
buildHeaderIndex_(headerRow)       // Map headers to indices
findColumn_(idx, possibleNames)    // Find column with fallbacks
```

## Data Structures

### Song Object
```javascript
{
  id: "song_1234567890",
  title: "Amazing Grace",
  artist: "John Newton",
  theme: "Grace, Salvation",           // Comma-separated
  key: "G",
  tempo: "Slow",
  category: "Traditional Hymn",        // Note: backend uses 'style'
  season: "All Seasons",
  youtube: ["https://youtube.com/..."], // Array of URLs
  attachments: [{url, name, type}],    // Array of objects
  lyricsUrl: "https://...",            // Legacy: first attachment URL
  lyrics: "[Verse 1]\nAmazing grace...",
  useCount: 5,
  lastUsed: "2025-01-15T...",
  dateAdded: "2024-06-01T...",
  lastEdited: "2025-01-10T..."
}
```

### Roster Edit Object
```javascript
{
  roleId: "preacher",
  date: "Jan 18",
  value: "Pastor Ashley",
  month: 0,                            // 0-indexed
  year: 2025,
  timestamp: "2025-01-17T..."
}
```

### Roster Update Object
```javascript
{
  duty: "Preacher",
  roleId: "preacher",
  serviceDate: "Jan 18",
  oldValue: "Rev Benedict",
  newValue: "Pastor Ashley",
  timestamp: "2025-01-17T...",
  prevTimestamp: "2025-01-03T..."
}
```

## CSS Design System

```css
/* Brand Colors */
--brand: #4a6da7;
--brand-2: #6b9ac4;
--ink: #1f2933;
--paper: #f4f5fb;
--accent: #f2e4c7;

/* Roster Theme */
--roster-teal: #14b8a6;
--roster-teal-dark: #0d9488;
--roster-teal-light: #2dd4bf;

/* Fonts */
font-family: "Lato" (body)
font-family: "Cinzel" (headings)
font-family: "Playfair Display" (accent)
font-family: "Poppins" (UI elements)
```

## Development Workflow

### Checks

```bash
npm run check     # offline test harnesses -- run before every commit
npm run audit     # reads the LIVE database and reports damaged data
npm run links     # opens every document and video link in the library
```

Three rings, and each is kept out of the one before it on purpose.

`npm run check` is offline and deterministic, so it can be run before every
commit without thinking. `npm run audit` talks to production, which is why it
is not in `check`. `npm run links` makes a request per link to Google, YouTube
and whatever chord sites the songs point at -- about seventy-five of them --
so it is not in `audit` either: an audit that is slow and chatty with other
people's servers is an audit people stop running.

Run `links` when it matters rather than routinely: before Advent, before a big
service, after somebody tidies the shared Drive folder. `npm run links -- docs`
or `-- videos` narrows it.

`npm run check` ends in `tools/mutation-test.js`, which breaks one guarded
behaviour at a time in a COPY of `Index.html` and requires the named harness
to notice. It is over 1,600 cases and each writes a ~9MB file and spawns a
node process, so the whole pass is minutes: while iterating on one change,
run `node tools/mutation-test.js --only=<text>` (matched against the harness
name and the description). A filtered run says so in its last line and is
never a green suite -- `npm run check` always runs the lot.

Harnesses in `tools/` slice the real function out of `Index.html` and run it
against `tools/minidom.js`. Each takes `--expect-broken` as a negative control,
so a new harness can be proved to fail on pre-fix source before it is trusted.

### Debugging Frontend
1. Open web app URL
2. Open browser DevTools (F12)
3. Check Console for errors
4. Check Network tab for failed requests
5. Use `console.log()` in JavaScript

### Making Changes

1. Edit `Index.html` (the real file, capital I).
2. `cp Index.html dist/index.html` -- the two must stay byte-identical.
3. `npm run check`.
4. Commit and push. Vercel deploys from `master` on push.

Schema changes go in `migrations/` and are applied in the Supabase SQL editor.
A table created there gets RLS with no policy, so it reads as EMPTY through
the anon key -- verify as `postgres`, not as the app.

## Future Development Plans

1. **Fix Current Issues**
   - Song card display problems
   - Roster updates loading

2. **Enhance Rosters Page**
   - Better change tracking UI
   - Bulk editing
   - Print-friendly view

3. **Enhance Songs Page**
   - Batch import from spreadsheet
   - SongSelect integration
   - Key/chord detection from lyrics

4. **Worship Orders**
   - Full Canva-designed template integration
   - Expandable liturgical sections
   - Full-screen presentation mode for projection
   - Song queue management

5. **Migration** -- DONE
   - ~~Move from Apps Script to standalone web app~~ now Supabase on Vercel
   - Still open: authentication / admin controls, and a public site with
     restricted editing. Today the anon key in the page is the only gate.

## Common Gotchas

1. **Field name mismatch**: Backend returns `style`, frontend expects `category` - `normalizeSong()` should handle this but verify mapping

2. **Roster keys**: an edit is keyed `roleId__Oct_4` -- the date string with
   spaces turned into underscores (`dateKeySuffix`). A deliberately empty cell
   holds the sentinel `__BLANK__`, which is NOT the same as missing.

3. **A month must be loaded before it can be read**: `STATE.rosterEdits` only
   holds months that were actually fetched. Anything needing the roster
   without the operator having opened it has to call `loadRosterData()` first
   -- skipping that is what once produced a shared card with every row blank.

4. **JSON in cells**: Multiple attachments/YouTube URLs stored as JSON strings in cells

5. **Readings are roster rows, not lectionary rows**: the Liturgy page is a
   front end onto `roster` role ids `reading1`/`psalm`/`reading2`/`gospel`.
   Writing one through `SBQ_READINGS.setReference` logs to `roster_changes`
   like any other roster edit, because that is what it is.

6. **Liturgy notes hide in unnamed folders**: `liturgy_occasion_data.data`
   holds notes both at `planningNotes` and inside `folders.<id>.planningNotes`,
   and those folder objects have NO name key. The Memories view reads both
   and ignores the folder layer; anything else that reads notes must do the
   same or it will silently show none.

7. **The anon key is in the page**, so running the app locally writes to REAL production data. There is no separate dev database.

8. **Full-row writes**: `SBQ_SONGS.update()` sends the whole row. Use `updateFields()` for a partial save, or the columns left out are blanked.

9. **The choir parts are a LAYER, not a different kind of song.**
   `songs.voice_layout = 'two-part'` means "this song also has a choir
   arrangement", nothing more. `songs.lyrics` is the song's own, edited
   normally, and `SBQ_VOICE_LINES.replaceAll` writes only the flag -- saving
   the choir parts must never rewrite the song's words. The two are separate
   documents and are allowed to differ, the way the congregation's words and
   the choir's parts differ in real life. Anything that makes a song with
   parts behave differently from any other song in the library is a bug.

10. **A rest is the absence of a row**, not a row with empty text. Pair rows
    by `sort_order`, never by bar number: bars are nullable and are for
    display. Drop the rest cell when rendering and the singing part slides
    into the other lane, on a page that still looks entirely normal --
    `tools/voice-lines-harness.js` exists for that one failure.

11. **The part label is the whole signal.** The "Women and men in
    together" banners were struck off the design and `annotate()` went
    with them: the coloured chip -- ALL, WOMEN, MEN -- already says who
    sings, and the banner said it twice. A silent part shows `(—)`
    rather than a rest mark, because most of them are echoes and a singer
    wants to see at a glance that the moment is not theirs.
    The chip says WHO, not WHEN: once the score became a chord sheet
    (gotcha 59), two parts taking turns and two parts singing at once read
    the same. So a moment where two parts or more have words is marked
    `vl-sys--together` and the reading view draws it as a bar on a soft
    panel with a small "Sing together" badge on its top edge (the key above
    the score that explained it went on 2026-11-07). The badge is the reading view's
    CSS (`::after`), not a banner in the markup, which stays gone
    (`voice-lines-harness.js` checks both).

12. **The parts are STACKED, not side by side.** Women above men, with time
    running left to right across both -- the arrangement a score uses.
    Columns put *who* on the horizontal axis, which is why reading them
    meant crossing the page. A part whose words are a word-suffix of the
    other's is indented by `leadIn()` so they sit under the words they
    share; a part that rests still keeps its line, or the singing part
    slides into the slot the reader has learnt is theirs.

13. **Recordings are keyed by song, not held one at a time.**
    `lhcVoiceRec` stores `_takes[songId][lineId]` and `_drafts[songId]`,
    and each container remembers its own song via `bind(root, songId)`.
    A songbook is a stack of songs; with a single store the second one to
    load wiped the first's takes. A take with `line_id` set is a
    reference for that line, one without is a draft of the whole song, and
    one read loads both.

14. **The songbook gives the arrangement its OWN pages**, after the song's
    lyrics, in all three paths (editing view, print, book mode). It does
    not render into a lyrics page, because `_sbComputePageStarts`
    paginates from the lyrics TEXT and would not break a rendered view at
    all. Those pages are read-only and carry no microphones. Book mode
    and print are synchronous, so the lines are prefetched into
    `_sbVoiceLines` on render -- a songbook that has not prefetched yet
    silently has no choir pages.

15. **A standalone songbook saves against a pseudo-order, and that row
    has to exist.** `order_items.order_id` is a foreign key into
    `orders`, and a standalone songbook writes under
    `standalone_<songbookId>`. For a long time the only thing creating
    that row was `_sbPersistStandaloneTemplate`, which returns early
    unless there is a projection deck worth keeping -- so any songbook
    nobody had used Project mode on silently saved NOTHING: every
    autosave came back 409 / 23503 and annotations, transposition,
    custom lyrics and notes were lost on reload.
    `_sbEnsureStandaloneOrder` now inserts it before the first write,
    with `ignoreDuplicates` so it can never write `template: {}` over a
    real projection deck.

16. **Which pages a song shows in a songbook is SHARED, not per-browser.**
    `choirView` (`choir` | `lyrics` | `both`, defaulting to `choir` when
    an arrangement exists) is written onto the songbooks row so every
    caroler opening it sees the same book. `sbAutoSave` carries it for an
    order-backed songbook; a STANDALONE one has no order, so that path
    returns early and `_sbPersistChoirView` writes the songbook row
    directly. Note every OTHER per-song setting in a standalone songbook
    still does not persist -- that is pre-existing, not fixed here.

17. **Grouping is the blank line.** Bars are displayed nowhere and the
    editor no longer carries them, so what used to be signalled by an
    EMPTY bar column is now signalled by whitespace you can see: lines
    that touch sound together, a blank line starts the next moment.
    Consequence, stated rather than left to be discovered: saving through
    the FULL editor clears `bar_start`/`bar_end`, and with them the
    "N bars -- both parts rest" notice for that song. A typed bar spec is
    still parsed, so text written under the old format still reads right.

18. **Editing one line uses `updateLine`, never `replaceAll`.**
    Double-clicking a line's words, or its part chip, writes one column of
    one row -- on the printed pages and the song library's Choir parts tab;
    in the Songbook's song view a double-tap draws instead (gotcha 69). `replaceAll` deletes and re-inserts everything, which clears
    the bars on rows nobody was editing. Inline edits preserve them; the
    full editor is for restructuring, and pays the price above.
    The editors (Edit Parts, Overview Edit) READ the arrangement before
    they open (`_sbLinesReady`): opened on lines not loaded yet they took
    the song for one without parts, seeded it from the lyrics, and the
    save replaced the real arrangement. A song marked two-part that reads
    as no lines is a failed read (`forSong` answers [] on an error) and
    the editor refuses to open. In both editors a section sung twice is
    TWO sections, by run not by name: `_sbmEdFromRows` starts a section
    whenever the name changes, and a section's Overview pen carries its
    run (`sbmOverview(name, run)`, `_sbmPadText(..., run)`,
    `_sbmPadReplaceSection(..., run)`) -- by name alone the second chorus
    was merged into the first and the save dropped it.

19. **A practice take follows its line by its WORDS, not by its id.**
    `replaceAll` gives every row a new id, and `song_recordings.line_id`
    is `ON DELETE SET NULL`, so without help every take in a song comes
    loose on every save -- including a save where nothing was typed, which
    is how a song's line recordings silently became unlabelled drafts.
    `lhcVoiceLines.rematch` re-points them: same part, same place, same
    words; failing that, same part and same words if those pick out ONE
    line on each side. So a take survives a reorder, a bar change and an
    edit to any OTHER line, and detaches only when its own words change --
    deliberately, because it is a recording of the old words. Repeated
    words that all move (this carol has "Lis-ten to what I say" twice) are
    ambiguous and are left detached rather than guessed at.

20. **A songbook item's `id` is not a song id.** It is
    `sbsong_<songId>_<idx>` in a standalone songbook and
    `<songId>--<suffix>` in one built from a Worship Order. Neither
    survives being chopped at `--`. Use the item's `songId` field.

21. **TWO recorders write to `song_recordings`, and they must not count
    each other.** The choir view records one line at a time and sets
    `line_id`; the songbook panel records whole run-throughs and leaves it
    null. The panel LISTS both on purpose -- a singer wants every take for
    a song in one place -- so it marks the choir's with
    `data-line-take="1"` and counts only `.sb-rec-item:not([data-line-take])`
    against its limit of ten. Before that, ten line takes stopped the panel
    recording at all, and it only said so after the take had been sung.
    Deleting from either panel calls `lhcVoiceRec.forget(id)`, or the other
    one keeps drawing a chip whose file has gone.

22. **A view that holds recordings must be told when line ids change.**
    `lhcVoiceRec._loaded[songId]` is set once and both render paths are
    `if (loaded) paint else load().then(paint)`, so after `replaceAll`
    renumbers every row the store is about rows that no longer exist and
    the chips vanish -- the database correct, the screen wrong. `replaceAll`
    now drops that flag. Anything else that renumbers lines must too --
    and a device that only READS renumbered lines as well (gotcha 108).

23. **Playback needs three ways back to rest, not one.** `onended` is the
    one everybody writes. A file that has gone fires `onerror`, and a
    blocked autoplay rejects `play()` while firing nothing at all -- miss
    either and the button sits on STOP over silence, with no way back.
    Closing a view calls `lhcVoiceRec.stopPlayback()`, because the audio
    element outlives the markup and the button that would have stopped it.

24. **A song in choir view still has a lyrics page, and it measures as
    zero.** `sbPage-<sid>` is rendered with `display:none` rather than
    skipped, because pagination, the annotation canvas and the lyrics
    editor all look it up by id. `getBoundingClientRect()` on it is all
    zeros, so anything positioning from it quietly resolves to the top of
    the book -- which is why tapping the first two songs in the contents
    appeared to do nothing while the other three worked. Go through
    `_sbVisiblePage(songId)`, which falls through to `sbChoirPage-<sid>`.

25. **The phone folds a song by CLIPPING it, never `display:none`.**
    (History: the A4 pages this folded went on 2026-12-28, gotcha 229.)
    `sbPaginateAll` places the A4 page-break markers from the live
    children's `offsetTop`, and inside a hidden page every one of those
    reads 0, so the markers pile up at the top of the song and nobody
    notices until the next time they print. `max-height:0; overflow:hidden`
    leaves the children laid out exactly where they were. Note
    `max-height` cannot shrink a border-box below its own padding, so the
    rule zeroes the sheet's 48px too. Fold state (`_sbFolded`) survives a
    re-render and is cleared on each open: closed by default, and an edit
    does not slam every other song shut.

26. **Which part a reader is shown is PER VIEWER; which pages are
    SHARED.** `choirView` (gotcha 16) goes on the songbooks row because
    everyone opening the book should get the same pages. The part filter
    -- the chips above the score, `lhcVoiceLines.filterPart` and
    `localStorage.lhc_sb_mypart` -- is the opposite: which of those lines
    you sing is a property of you, not of the book, and it reaches
    nobody else. Filtering keeps unison lines (they are everybody's) and
    the chosen part's RESTS, because `(—)` is how a singer sees the
    moment is not theirs; dropping them makes the song appear to skip.
    It filters by CLASS on the rows, never by re-rendering: the score
    carries open editors, recording chips and the reader's place in it.

27. **The songbook control bar lays out at ~357px on a phone, not
    794px.** `sbApplyZoom` counter-scales it by 1/zoom so its buttons
    stay finger-sized, which means its layout box is a phone's width
    while everything in it is at desktop size. Consequences, all of them
    found the hard way: it must wrap like a phone (clipping it cut
    Liturgist Notes and Reset Layout in half); only the four controls you
    use while singing stay out, the rest behind `.sb-ctrl-more`; and
    **`position: fixed` inside it does not mean the viewport** -- the
    transform is its containing block, which put the media badge's menu
    at y=1150 for a pill at y=609. Anchor to the bar, which the phone
    sheet keeps `position: relative`.

28. **`dblclick` is not a gesture a phone has.** The page declares
    `user-scalable=yes, maximum-scale=4`, so on iOS a double tap is a
    zoom and Safari keeps it — `ondblclick` never fires. Every roster
    cell opened its editor from `ondblclick` alone while the touch shim
    that existed (`_bindDoubleTap`, once `_bindScriptureTap`) was wired
    to the four scripture cells only, so a PIC on an iPhone could sign
    in, see the roster, and find that no duty cell answered. It failed
    silently and totally: no error, no toast, and the PIC concludes they
    have been locked out. Anything reachable only by `dblclick`,
    `:hover`, right-click or a <10px control is unreachable on the
    phones this app is mostly used on. `tools/roster-touch-edit-harness.js`
    guards the binding — and the check that matters is "is there a cell
    a double tap cannot reach", not "does this cell work".

29. **`window.STATE` is NOT the roster module's `STATE`.** The module
    closed over its own. Setting `window.STATE.picMode` from the console
    changes nothing the roster reads, so a console probe of anything
    behind that gate silently proves nothing. `RosterEngine.updatePicUI()`
    is the accessor that settles it: it reads the module's `STATE` and
    stamps `body.pic-mode`.

30. **A section take is keyed by its section's NAME.** `song_recordings.section`
    holds the text of the badge it was recorded under, and nothing re-points
    it when the lines are rewritten -- `rematch` follows LINE takes by their
    words, and a section has no words of its own. `replaceAll` carries the
    takes of ONE renamed section along (`lhcVoiceLines.sectionRename`: one
    name gone, one name new); two renamed in the same save cannot be told
    apart and stay under the old name, listed in Practice Tracks but on no
    badge. Until the column exists the carry is a write that fails quietly.
    A section sung twice under one name SHARES its takes -- deliberately,
    it is the same music: both badges list them and both show STOP while
    one is recorded (`_setSecBtn` marks every matching mic on the page as
    it is now, and a badge redrawn mid-take reads `lhcVoiceRec._recSec`).
    Line takes are by line id and do not share; the cutter marks a second
    run's lines "(2nd time)". The reading view's held takes (`_sbmRecs`)
    are reread on `lhc:lines-changed`, because a save re-points them.

31. **A drawn remark is anchored to WORDS, not to a page.** `song_marks`
    keeps each stroke (tool `w`) as offsets from its anchor's origin in
    widths of the word or chord, BOTH ways, so the drawing scales as a
    whole and its shape is exact (the desk sets the choir's words in a
    monospace face and the phone in a proportional one, so the word is
    narrower there and the drawing shrinks with it). Tool `em`, the round
    before, was widths across and ems down and drew rings as eggs; it is
    still read that way, as `pen` (fractions of the box) is read as that.
    Strokes drawn within eight seconds and 40px of each other are ONE
    DRAWING (`_sbmMarkAnchorFor`): they share the first stroke's anchor,
    with `@g<id>` on the end of the key naming the drawing, so a word's
    letters stay a word and are fitted by one scale. A closed stroke is
    anchored to the token it RINGS, not to whatever lies nearest its
    centre. An open stroke of three ems or more whose ends each reach a
    token -- the nearest chord or word to that end in ANY row, because an
    arrow's tip stops short of what it points at, often just inside the
    top of the row under a chord -- the two in different rows, is kept
    BETWEEN them
    (`keyA>keyB@g..`): along the line between their centres, in lengths
    of it, so an arrow from a word to a chord runs from that word to that
    chord on every screen, at whatever angle and distance they sit there;
    its head, drawn next and lying along the shaft, joins it, while
    handwriting beside the shaft goes to the nearer end. On paper a link
    is an SVG over the whole block that `_sbPgInk` lays between its two
    named ends once the page is laid out. Strokes that would run off the
    card -- handwriting in the empty room a desk's row has to the right of
    its words -- are brought in beside the words (`_sbmMarksInto`, gotcha
    233). A section sung twice under one name
    gets `#2` on its second run's key (`s:2nd CHORUS#2|3`). A key is read
    by its SHAPE (`_sbmKeyParts`), never split on a character: a section's
    name is the song writer's and may hold '/', '>' or '@'. The moment a
    stroke lands, what it is attached to GLOWS for about two seconds with
    a caption ("On the chord F", "From “story” · 2nd Part to the chord F"),
    drawn on the canvas from the same frame every screen places it by
    (`_sbmGlowDraw`); a repaint during a stroke redraws the stroke being
    drawn, or the fading glow would wipe it.
    The anchor is the NEAREST chord or word to the stroke's centre, among
    the words of the row the centre is in: a chord (`s:Verse 1|3/c:2`, the
    third chord token of that moment), a word of one part's row
    (`/w:men:4`); failing any word, the row (`/r:men`) or the moment itself
    (`s:<section>|<n>`, the margin's count); on a lyrics card a word of a
    line (`l:12/w:4`) or the line (`l:<index>`, a block child of
    `#sbmLyrics`). A token's origin is its centre, a row's or block's its
    top left. Strokes from before (tool `pen`) are read as fractions of
    their box and look stretched on a phone; redraw them. Chords and words are counted as tokens
    of the TEXT, so a desk's chord row and a phone's chords riding on the
    words count the same, and a word found by Range on either. A moment's
    box was tried first and is wrong: on a desk it runs past the words to
    the buttons, on a phone the words wrap, so fractions of it put a ring
    round one chord over somebody else's words. The canvas over each card
    is repainted from the live boxes (`_sbmMarkBox`); a stroke centred in
    a gap belongs to the nearest line above or below; the table is probed
    once per page -- without it there is no Draw chip at all. PRINT
    carries the drawn remarks when the print dialog's box is ticked: as
    SVG stretched over the block or moment that holds their words
    (`_sbMarkSvg`, a 1x1 viewBox with `non-scaling-stroke`). A printed
    lyrics block may hold several source lines, so a mark is squeezed into
    its line's share of the block; a song shown as rich lyrics is placed by
    the lines each of its blocks printed as (gotcha 187), and only one whose
    printed text is not the song view's keeps its lyric marks on the screen.

32. **The reading view learns of other devices' changes by nudge and by
    poll.** `sbm-live-<songbook>` is a Supabase BROADCAST channel (no
    publication to set up, like the songbook's `sb-<orderId>` channel):
    a device that writes a mark, a take or the lines sends `changed`, and
    every 30s while shown -- and the moment the tab is shown again -- each
    device compares a fingerprint (count + newest of `song_marks` and
    `song_recordings`; hashes of what a READER SEES of the choir lines, the
    songs and the book -- gotcha 58) with the one it last drew. Marks and takes are
    reloaded quietly in place; lines, words, settings and the book raise
    the pulsing banner, whose Refresh refetches the songs' rows and lines
    and opens the book again. A device's OWN write (`_sbmLiveOwnAt`) is
    adopted, not announced to itself -- so every write path the fingerprint
    covers must call `_sbmLiveSend()` (or, for lines, dispatch
    `lhc:lines-changed`), or the writer banners itself 30s later; a change
    undone before the refresh takes the banner away with it; Not now adopts
    the state as seen. The live layer runs only while the songbook modal is
    open (`_sbmBookOpen`). Refresh forgets `_sbVoiceWanted` along with
    `_sbVoiceLines`, or the prefetch never asks for the parts again.

33. **The Phone view is a SECOND COPY of the whole app, on production
    data, and the head of the page makes it read-only.** In Draw mode on
    a desk, "Phone view" opens `?sbmPreview=<songbook key>&sbmSong=...` in
    a panel beside the song (`_sbmPhone*`), drawn at a phone's or tablet's
    true width and scaled to fit, so the phone's layout is the phone's
    layout, not an imitation. That copy runs everything -- its boot, its
    autosaves, `WO.saveImmediately` on pagehide (fired when the panel
    closes), presence on `sb-presence-*`, edit locks -- so before any of
    the app runs, the script after the supabase-js tag
    (`window.__SBM_PREVIEW`) wraps `createClient`: insert / upsert /
    update / delete / rpc / storage writes return a chainable error that
    sends nothing, channels listen but `send`/`track`/`untrack` do
    nothing; `fetch` lets only GET and HEAD out (plus storage list/sign);
    `BroadcastChannel.postMessage` and `sendBeacon` are dead; and
    `localStorage`/`sessionStorage` writes go to memory, so the copy reads
    the desk's settings and never changes them. `tools/songbook-phone-harness.js`
    proves each. The desk pushes what to show (`WO.sbmPhoneApply`, as
    JSON): the song (matched by id, else by which copy of which song --
    an order's item ids are its own), its fields, lines, marks and the
    part chosen, and each new stroke's anchor, which it scrolls to and
    glows. Inside, `#sbmRoot *` takes no pointer events (the wheel falls
    through to the scroller) and no scrollbar is drawn, because a desk
    scrollbar steals width a phone's does not and every line would wrap
    early. Anything new that WRITES must be reachable only through
    `_supabase`/`fetch`, or it must check `window.__SBM_PREVIEW` itself.

34. **An order's sections are `currentOrderData.sectionLayout`, read one
    way.** Until something touches them they are the order TYPE's template
    (`orderStructures`); after that, the layout -- with sections added,
    renamed, moved or removed. Every view reads them through
    `_woSectionList()` and places songs through `_woSongSectionIds()`: an
    exact section id wins; a bare KIND (`'preparation'`, from before songs
    were kept against ids) goes to the first section of that kind; an id for
    a section that is gone places the song nowhere, which is what the LCD
    does. Song Order, the Songbook and the Liturgy Book each used to resolve
    against the template by kind, four slightly different ways, and listed a
    song under BOTH sections of a kind that appears twice. Anything new that
    groups songs by section goes through these two. A section's notes are a
    `notes` key on its layout entry; `_captureCurrentLayout` carries extra
    keys over from the entry it replaces, or every capture would drop them.

35. **The Liturgy Builder edits data with the LCD schedule taken down, and
    must.** A save serialises the schedule's DOM whenever a
    `.wo-worship-section` is on the page, so an edit to the order's data made
    with the schedule present is written over by the schedule as it was.
    `_lbdSetActive(true)` empties `#woWorshipOrder`, and the LCD redraws from
    the data when its step is chosen. Away from the schedule a save collects
    `serviceSectionItems` plus a safety net that re-adds any `allItems` entry
    it did not see -- so the two copies must agree after every change
    (`_lbdSyncSSI`), or a removed item comes back or an edited one is doubled.
    The Liturgy Book opens over the builder for the same reason.

36. **A saved reading is redrawn from its saved slides, verbatim.** The
    LCD used to rebuild a reading from its joined text with
    `insertScriptureIntoBox`, which re-split it and appended the response
    again -- one more per rebuild. A stored Gospel had collected 26.
    `_woScriptureFromSaved` draws the slides as stored and drops a response
    repeated word for word, so a damaged order heals the next time it is
    opened in LCD Projection and saved. `_woScriptureSlides` is only for a
    reading being added; the LCD's insert and the builder's both use it, so
    a reading lands identical either way.

37. **The LCD draws a liturgy once per ORDER and a reading once per SECTION
    per title.** A second copy of either is dropped from the schedule and so
    from the next save. The builder therefore turns a library liturgy placed
    in a second section into a copy with its own source id (`lbd_<uid>`),
    and refuses a reading twice in one section. Removing a liturgy records
    `clearedSections`, or the template's gap-fill puts the default back.

38. **A lyrics card's chords are placed by COLUMN, so chords and words share
    one monospaced grid.** A chord line sits over the lyric line under it
    by character column -- the editor's grid -- so in the reading view the
    two share one monospaced face at one size and keep their spaces
    (`white-space: break-spaces`), on every screen; the phone held upright
    keeps its own 1rem rule. A proportional face, or collapsed spaces,
    bunched every chord at the left of its line. A pair too long for the
    row is set smaller, both lines by the same factor (`--sbm-fit`,
    `_sbmFitChordPairs`, floor 11px), because wrapped words and an unwrapped
    chord line put the chords over the wrong row. The Lyrics view, which
    shows no chords, keeps its proportional face. The card stays one block
    per source line, which the drawn remarks' `l:<i>` anchors depend on --
    the inline chord-pair renderer would merge a chord line and its words
    into one block and move every remark on the card.

39. **`position: sticky` does not stick under the app's `<body>`.** `html`
    and `body` both carry `overflow-x: hidden` (lines ~785), which makes
    `<body>` a scroll container of its own that never scrolls -- `<html>`
    does -- and a sticky element sticks to its nearest scroll container. So
    `#topNavBar`'s `sticky` (even the phone's `!important` one) has never
    stuck. The builder's ribbon and status bar need it to, so while the
    builder is on screen `body.wo-lbd-on` switches `<body>` to
    `overflow-x: clip` (it clips the same but is no scroll container) and
    keeps `#topNavBar` `relative`, scrolling away as everywhere else.
    `wo-lbd-on` is set by `_lbdSetActive` and kept in step by
    `setActiveView`: the builder stays open behind other views, and the
    class must not follow the user there. A dialog that locks the page sets
    `body.style.overflow`, which still wins.

40. **A save made away from the LCD schedule used to list every item
    twice.** With no schedule on screen, `collectOrderItems()` returns the
    songs AND the non-song items (from `serviceSectionItems`), and
    `saveCurrentOrder` added the snapshot's non-song items to that -- so
    after every autosave from the builder or Song Order, `allItems` and
    `serviceSectionItems` held two of everything. The database kept one
    (`SBQ.saveOrder` de-duplicates by id), and the LCD hid the repeat for
    liturgy and readings, but drew a text box twice and then saved both.
    Both lists now go through `_woUniqueItems`, and the LCD draws a text
    box once per id. Build any new item list the same way.

41. **The builder's words are plain-text editables, except a slide's,
    which keep the LCD's formatting.** Titles, notes and text slides are
    `contenteditable="plaintext-only"` (plain `true` plus paste and Enter
    handling where a browser lacks it), read through `_lbdVal` /
    `_lbdTextOf` -- text, `<br>` and block elements to `'\n'` -- never
    `innerHTML`. The words of a liturgy or reading slide
    (`data-field="slide"`) are `contenteditable="true"` and written as a
    PAIR: `content` (the words, from `_lbdTextOf`) and `richHtml` (the same
    lines as inline HTML joined by `<br>`, from `_lbdRichOf`, or `null` when
    nothing is formatted) -- the form the LCD's own editor saves and redraws.
    The two walks treat text, `<br>` and blocks alike, so their lines always
    agree; change one, change both. `_lbdRichOf` is also the sanitiser:
    stored `richHtml` is parsed and walked again (`_lbdRichClean`) before it
    is drawn, keeping only b/i/u/s/sup/sub and spans with colour, size,
    weight, style, decoration or family. A slide break or join goes through
    `_lbdSplitField` / the merge in `_lbdMergeAt` so each half keeps its
    formatting; `_lbdSetSlide` (words only) still drops it. Enter in a slide
    is `insertLineBreak` (a `<div>` would be a paragraph) on a desk, and the
    slide break on a touch screen; paste is still plain text. Typing writes the data as it goes and never redraws;
    anything that does redraw (`lbdRender`) hands the cursor back where it
    was (`_lbdFocusKey` / `_lbdRestoreFocus`), and a run of typing is one
    undo step, pushed by `_lbdFlushTyping` before any other change -- it
    compares the slide's `innerHTML` too, so Ctrl+B alone is a step. The
    formatting bar and its menus keep the cursor in the words
    (`mousedown`/`pointerdown` prevented, `keepFocus` menus). Work that
    redraws after a field loses focus waits a tick (`setTimeout 0`), or the
    redraw swallows the click that moved the cursor.

42. **A medley is a SET; the running order says how it is sung.**
    `currentOrderData.template.medleys = [{ id, songs: [entry id] }]` is saved
    with the template. Read it only through `_woMedleys()`
    (`_woMedleyList`): a song that left the order leaves its medley, a song
    is in one medley only, members share the section most of them are in (a
    member moved elsewhere drops out), a medley of one is none, and the songs
    come back in their `songOrderSections` order -- the stored list's order
    means nothing. `_woSaveMedley` writes that order: it moves the songs into
    the section the FIRST is sung in and stands them together there. Every
    list a person reads goes through `_woRunWithMedleys` (`_sbmSongs` does),
    every move through `_woStepInSeq` / `_woDropInSeq`, which carry a medley
    as one unit -- a plain splice drops a song into the middle of a medley
    and the list shows it split. Each song keeps its own key, words and
    marks; the medley only groups them (Songbook list and ribbon, the
    builder's chip, the shared list's one line, the playlist's order).
    A STANDALONE songbook has medleys too, kept in its pseudo-order's
    template (`_sbPersistStandaloneTemplate` counts them as worth keeping).
    Its entries are numbered by place (`sbsong_<songId>_<n>`, gotcha 20) and
    renumbered on the next open after any reorder, so each medley there also
    keeps `songIds`, the library ids, and `_woMedleys` reads it back through
    `_woMedleysByLibId`. With no builder and no sections, `_woSongsChange`
    changes its songs directly and keeps its own undo (`_woSbUndo`).
    In the Songbook's reading view a medley is READ STRAIGHT THROUGH: under
    the song in front come the rest of its medley (`_sbmFollowHtml`), each
    with its words and chords in its sung key (or its choir parts), its
    drawings and an Open button. Those cards carry `data-sbm-song`, and
    everything about drawings goes by the card's song (`_sbmCardSong`):
    painting, a new stroke, the rubber (`cv.__base`), and undo, which takes
    the last stroke on any song on the page (`_sbmShownBases`). A drawing
    group never spans two cards. The reading view's lyric styles therefore
    target `:is(#sbmLyrics, .sbm-card--follow > .sbm-lyrics)` -- one id
    alone left the following songs in a proportional face with their chords
    bunched -- and the chord fit runs over every `.sbm-lyrics`.
    Every medley saved in the editor is also KEPT in `saved_medleys`
    (`_mdsKeep`, an upsert on `song_key`, so the same songs in the same
    order are one row that comes back to the top). The editor lists the
    latest five and See more the rest, filtered in place (`mdsFind`, never
    a redraw, which would take the cursor out of the box). Use
    (`mdsUse`) matches each saved song to a copy the book already has
    (`_mdsMatch`, a song twice taking two copies), adds the rest as Add a
    song does -- into the section the medley is sung in, or onto a
    standalone book's list -- and leaves them in the editor; Save medley
    then makes it, and puts each song in its saved key if the box says so
    (`_mdsApplyKeys`). Removing a saved medley leaves every book's medley
    as it is.

43. **A shared link reaches an order through `window._pendingShareItem`.**
    Every route sets it and then loads the order -- the share picker's Send,
    the inbox overlay, the orders list's confirm sheet, the older share
    modal -- except a share arriving with the order already open, which calls
    `openSongbookInbox` directly. Otherwise the end of `openOrderInEditor`
    hands it to `openSongbookInbox`, which takes it into the inbox and opens
    the Songbook on it. Several
    routes ALSO write the localStorage copy (`ShareInbox.addToOrder`) that
    the load reads into `mediaLinks`, so `_woInboxAdd` matches by
    `_woInboxKey` (address, or a file's name, size and type) or the link
    arrives twice. `SharePickerModal.close()` clears the pending item, as a
    cancel should: the picker's Send used to set it BEFORE closing, so a
    link sent from the picker never arrived at all.

44. **The Songbook may be open over LCD Projection, so changes it makes to
    the order's SONGS have two paths.** `_lbdChange` rebuilds
    `serviceSectionItems` from `allItems`, which the schedule has moved past,
    so it must not run while a `.wo-worship-section` is on the page
    (`_woLcdInPage`). `_woSongsChange` uses it otherwise, and with the
    schedule present edits the data and saves; songs are always collected
    from `songOrderSections`, so that is safe. The schedule is kept in step
    by hand: `addSongToServiceSection` for a song added, `_woLcdDropSong`
    (`removeSongFromSection(..., {remote:true})`) for one removed, and a
    medley needing a song from another section is refused until the LCD is
    closed. Do NOT redraw the schedule with `selectOrder('service')` to
    catch up: its init calls `_clearPreviewToBlank`, which sends an empty
    slide to the projector -- mid-service, a blank screen.

45. **The builder's layout is a class set in script, not a size
    container.** `_lbdModeFor(width of #woLiturgyBuilder)` picks `lbw--xl`
    (>= 1280: outline | page | Add to Order), `lg` (outline | page, Add to
    Order a drawer), `md` (>= 700: both panes drawers) or `sm` (a phone:
    top bar, bottom bar with Add in the middle, both panes sheets from
    below, and formatting keys pinned over the keyboard by
    `visualViewport`). A ResizeObserver re-picks it and `_lbdApplyShell`
    swaps the classes without redrawing. It is not a `container-type` on
    the builder because that would become the containing block of the
    drawers, sheets and keys, which are `position: fixed`; the page column
    (`.lbw-canvas`) is a size container, for the margin notes and the
    formatting bar, and holds nothing fixed. On a phone the builder owns
    the screen: `body.wo-lbd-on.wo-lbd-phone` hides the app's
    `#lhcBottomNav` and the 68px kept for it (needing `wo-lbd-on`, which
    `setActiveView` takes away with the view, so the bar comes back
    elsewhere), and the top bar names the section scrolled to, which is
    where Add adds. Entering the builder on a desk drops the app sidebar to
    its icon rail through `_lcdAutoCollapseSidebar`, as LCD Projection
    does, without touching the saved preference. Testing in the browser
    pane while it is hidden: transitions freeze at their start value and
    animation frames never come, so the sidebar's grid and the sheets look
    stuck -- inject `*{transition:none!important}` into the test page
    before measuring.

46. **A drawn remark belongs to a VERSION of its song, and a version keeps
    its words whole.** `song_versions` holds named versions; Standard (the
    song's own key and words, remarks with `version_id` null) needs no row.
    A service's copy names the version it sings in `versionId` ('' =
    Standard), which every path a copy takes must carry: `_absorbOrderItem`,
    `collectOrderItems` (left out for Standard), `SBQ.syncItems` (written
    when there is one or when there WAS one, so going back to Standard
    clears it), `sbBuildSongSnapshot` / `sbApplyBroadcast`, both polls,
    `sbRefresh` and the standalone songbook's load and save. Every view that
    shows remarks reads them through `_sbmMarksOf(base, versionId)` -- the
    card, the printed page, the Phone view -- and a stroke is saved with the
    copy's `version_id`, but only once `_sbVerSupport()` has found the table
    AND the column: until the migration is run the insert would be refused
    whole, and Versions is simply not offered in More. Choosing a version
    copies its key and words onto the copy (`_sbVerApply`); after that they
    are the service's own again, and a version changes only by Update. The
    words are kept EXACTLY as the saving service had them (`customLyrics`
    and `richLyrics`), never "only if changed": Song Order's transposition
    stored the transposed text as the copy's own words, so against the
    library song nearly every transposed copy looks re-worded. "Changed
    since" (`_sbVerDrift`) is therefore asked only against a named version;
    against Standard only the key is. A new version COPIES the remarks of
    the one the service sang, so that one stays as it was. A save is READ
    BACK before it is reported (`sbVerCreate`): a row the next service cannot
    read has not been kept.
    **Making a service's way the song's MAIN version** (`sbVerMakeMain`)
    writes the library song's `lyrics` and `key` only (`updateFields`, then
    read back, then `_announceSongChange`), in the key it is SUNG in: the
    chord lines are moved by the copy's steps (`_sbVerMainOf`, over
    `_transposeChordLinesOnly`), so nothing is left to transpose. What the
    song was is kept first, as a version named "Before <date>", and every
    other version is written again from the new key (`_sbVerRebase`: steps
    down by as much as the key went up, chords up by as much), because a
    version's steps are counted from the song's key. They sound as they
    did, and `_sbVerDrift` compares the SOUND when the steps differ
    (`_sbVerSung`), or every service already on one would be told it had
    changed. Drawn remarks stay where they are; services already planned
    keep their own copies; the toast's Undo puts back the song, the
    versions and the copy, and deletes the kept one.
    What was replaced is an EARLIER MAIN VERSION: a version with
    `made_from = 'library'` (`_sbVerIsKept`; one kept before that marker
    is known by its "Before <date>" name), named "Main until <date, time>",
    and the oldest is labelled the Original. The Versions sheet lists them
    apart from a service's saved versions, and the song library's History
    panel lists them too (`WO.sbVerKept`), each with a Restore
    (`sbVerRestoreMain`). A restore goes through the same
    `_sbVerReplaceMain` as Make main -- so the song as it is is kept first
    and a restore can itself be restored -- but changes no service's copy.
    Both ask through `_sbVerAsk` (the songbook's labelled confirm, raised
    to z-index 10002 so it shows over the song library's preview). A
    version's key is always shown counted from the SONG's key
    (`_sbVerKeyText(song, steps, libKey)`), never the copy's, which a
    Make main may have moved.

47. **In the WO module, text and attributes take `escapeHtml`; a value in
    an inline handler's JS string takes `escapeJsArg`.** WO has its own
    `escapeHtml` (~line 83,000). It used to go through `textContent` /
    `innerHTML` alone, which escapes `&`, `<` and `>` and leaves quotes, so
    a name with a `"` in it ended its `title=` / `value=` / `data-*=`
    attribute and could start one of its own -- and names (songs, liturgy,
    orders, files) and link addresses (shared from phones) are anyone's to
    type. It now escapes both quotes too. That does NOT make a handler safe:
    in `onclick="WO.f('X')"` the attribute is decoded before the script
    runs, so `&#39;` arrives as `'` and ends the string (an order called
    "Mother's Day" broke its own Add Songs button). Such a value goes
    through `escapeJsArg`, which escapes for the JS string first and then
    for the attribute. Never post-process either (`escapeHtml(x).replace(/'/g,
    "\\'")` stopped working the day `escapeHtml` began escaping `'`), never
    hand `showToast` escaped text (it escapes its message itself, so the
    reader sees `&#39;`), and remember `customConfirm` writes its TITLE as
    HTML (escaped there now) but its message as text.
    `tools/wo-escape-harness.js` checks all of this against the source.
    The same rule outside WO: the Songbooks list's rows build theirs with
    `jsq`, and RosterEngine's Enablers directory with `_jsArg` (a member
    named O'Neil had a profile whose buttons did nothing until 2026-11-11).
    Elsewhere: the global `escapeHtml` escapes all five; the `esc()` helpers
    (~lines 19,700 and 20,100) and `escOrAttr` escape `"` but not `'`, so they
    are safe in double-quoted attributes and not in a JS string; the
    notifications drawer's `_esc` (`LHC_Notif`) escapes neither, and its
    only attribute is a notification's generated id.

48. **An upcoming order fills in the roster's readings by itself, and
    remembers what it had.** New orders were always given the date's
    readings when they were made; one made before the roster had them, or
    while the passage service was down, kept four empty slots for good.
    Now opening an order in the builder or LCD Projection
    (`_woAutoReadings`, once per order and step a session) fills what is
    missing, each step by its own path: the builder's `_lbdFillReadings`
    on the data, the LCD's `fillReadingsFromRoster` on its schedule, once
    the schedule is in the page (gotcha 35; the data path also gives up if
    the LCD appears while it fetches). Only an order whose service is today
    or later (`_woOrderIsUpcoming`), only into a section it already has for
    readings. `template.rosterReadings = { role: reference }` notes every
    role an order has had or already held, and `_woReadingsTodo` leaves a
    noted role out -- so a reading somebody took out stays out -- unless the
    roster now names a different passage. The ribbon's Roster readings
    button still fills everything missing. Since 2026-11-21 a reading the
    Roster CHANGES or takes out is followed as well, live (gotcha 112), and a
    reading had is noted only when it is the Roster's.

49. **A standalone songbook must take the editor over from the order before
    it, and give it back.** `saveCurrentOrder` refuses any save while
    `#woWorshipOrder` is stamped (`data-order-id`) for an order other than
    the one saving -- the guard that stops one service's slides being saved
    into another. Opening a standalone songbook after any order had been in
    the builder or the LCD left that stamp behind, so every save the
    songbook made -- its song order, medleys, settings -- was refused,
    silently. `openSongbookStandalone` now saves the outgoing order if an
    autosave is waiting (`_autoSaveTimer`, nulled when it fires), remembers
    it (`_sbPrevOrderId`), takes the builder down, clears the editor and its
    stamp, and hides the editor (`_woHideEditor`). The other half: while it
    is open the songbook IS `currentOrderData` (`standalone_<id>`), and it
    used to stay so after closing. The order editor then showed the last
    service's header over the songbook's data, the builder drew its carols
    "not yet in a section" and filled the service template's liturgy into
    it, and the next save wrote all that under the pseudo-order (the Caroling
    book's carries 14 such liturgy rows and a 19-section layout from
    2026-11-01; the songbook ignores them, since it reads only song rows).
    `closeSongbook` now makes the songbook's last save while
    `_sbStandaloneId` still says what it is, then `_sbLeaveStandalone` drops
    it -- no order, no songs, editor hidden -- and reopens the order from
    before: at once if Orders is showing, otherwise the next time
    `showSavedOrders` runs (`_woReopenOrderId`). And `saveCurrentOrder`
    refuses a `standalone_` id outright when `_sbStandaloneId` is not set,
    so a songbook is never saved as a service. Also: "New Songbook"
    with a service's name ("Service 1 Nov 2026") is refused with a toast
    that opens that service's songbook (`_sbServiceOrderNamed`) -- every
    order is already a songbook, and the hand-made copy sat empty under
    My Songbooks beside it.

50. **A drawing is everyone's when it is drawn; its drawer then says who
    sees it.** `song_marks` carries `owner` (the drawer's name folded to
    lower case and single spaces, `_sbmMeKey`), `owner_name`, `shared` and
    `part`. Nobody signs in, so the drawer is a NAME kept on the device
    (`lhc_sbm_me`), asked the first time someone draws ("Who's drawing?",
    the names already drawing in the book first, then the roster's, and a
    name with drawings welcomed back with their count); the same name on
    another device is the same person, and their drawings -- private ones
    included -- come back there. "Only me" is about what is SHOWN, not a
    lock: every row is still readable through the page's key. A stroke goes
    in for everyone (`shared` true, `part` null). On Done, the strokes of
    that sitting (`_sbmSessionStrokes`) are offered to the drawer
    (`_sbmAskAudience`): Everyone (the default), Only me (`shared` false),
    or one part of the band (`part`: leader, vocals, guitar, bass, keys,
    drums -- `_SBM_PARTS`), saved by `sbmAudience` on exactly those ids.
    Every view reads drawings through `_sbmMarksOf`, which filters by
    `_sbmLayerKeep`: your own, whoever they are for (unless you hid them);
    anybody else's when they are for everyone, or for a part the READER
    has switched on under Drawings > For a group (`lhc_sbm_parts`);
    anybody else's PRIVATE ones only when the reader has switched that
    person's private drawings on (`lhc_sbm_priv_on`, `_sbmPrivOn`,
    `sbmPrivToggle`) -- asked on 2026-11-07, the operator chose "Show
    everyone's, private too", so "Only me" keeps a drawing off everybody
    else's song until they choose to see it, and the drawer is told so
    when they choose it; the rows from before layers, which have no owner,
    stay everybody's ("Earlier drawings", hidden as one under the key '').
    What a reader hides, and which parts and private ones they switched
    on, are theirs alone. The parts FOLLOW
    THE NAME (`drawer_prefs`, `_sbmPrefs*`): giving a name (`sbmWhoSave` ->
    `_sbmPrefsNamed`) brings back the parts kept for it, a tick
    (`sbmLayerPart` -> `_sbmPrefsTicked`) is kept for it too, and the name's
    parts are read back after the layers probe and when Drawings opens
    (`_sbmPrefsPull`, not twice in 30s). Two marks on the device decide how
    a read meets the device (`_sbmPartsJoin`, pure, by `mode`):
    `lhc_sbm_parts_of` says whose the device's parts are, and
    `lhc_sbm_parts_dirty` names the name they hold a change for that has not
    been saved (set by a tick, cleared once a write of what the device holds
    lands, `_sbmPartsClean`). Nobody's ('') -> `join`, the union, said in the
    one welcome toast (`_sbmWelcome`); the same name's with nothing waiting
    -> `saved`, the NAME's win, so a part unticked on one phone stays
    unticked on the others ("as chosen on another device"); the same name's
    with a change waiting, or a name with no row -> `mine`, the device's win
    and are written; somebody else's -- a phone changing hands -> `theirs`,
    the new name's own alone, and what the device held for the old name is
    kept with THAT name first (`_sbmPrefsNamed`), so one person's parts never
    follow another person around. A tick made while a read was out counts as
    waiting (`_sbmPrefsTicks`), so a read that left before it cannot undo it.
    A device with no name, and every device until the migration is run
    (`_sbmPrefsOk`, probed once), works from `lhc_sbm_parts` alone.
    The Drawings window (`sbmLayers` -> `_sbmDrawings`, from the tile after
    Book Mode or the chip beside Draw; it was the Layers sheet) lists them
    all through `_sbmDrawingsOf` (pure): yours by who sees them, others'
    shared ones by person (a row says how many are for a group the reader
    has off), the six groups with counts, and others' private ones by
    person; Show all / Only mine (`sbmLayersAll`) set those same switches
    for everybody on the song in front, and Draw on this song
    (`sbmLayersDraw`) goes to the words with the pen out. It also changes
    who sees all of one's drawings on the song (on the version the service
    sings), and says when a copy shares its drawings with the song's other
    copy (`_sbmSharedDrawingsNote`, with Own drawings). The rubber takes only one's own strokes and the earlier
    ones. Copies of drawings made for a new version read the UNFILTERED
    list (`_sbVerMarks`) and keep whose each is and who it is for, and a
    delete's count is of all of them. Print and the Phone view show what
    the reader is shown. None of this applies until
    `migrations/2026-11-01_song_marks_layers.sql` has been run
    (`_sbmLayersOk`, probed with the marks). `part` meant the DRAWER's part
    for the first hour of layers; no row had one when it changed meaning.
    `tools/songbook-layers-harness.js` checks the rules.

51. **A service liturgy is a whole liturgy, used whole.** The builder saves
    an order's sections, its non-song items (liturgy, readings, text), its
    songs (by library id, section, key and notes) and its service notes in
    `service_liturgies`, against an occasion -- the Liturgy page's
    `OCCASIONS`, through `LiturgyModule.getOccasions()` -- and a year. The
    occasion is guessed from the roster's liturgical day
    (`_svlOccasionFor`: "Day of Pentecost" is Pentecost, "5th Sunday after
    Pentecost" an ordinary Sunday). Using one REPLACES the order's sections
    and non-song items in one `_lbdChange`, each item given an id of THIS
    order (`_lbdPfx() + 'svl_'`); its songs come only when asked (added,
    never replacing the order's), and its readings only when asked --
    otherwise this date's come from the roster through `_lbdFillReadings`,
    folded into the SAME undo step, and the toast with its Undo waits for
    them, or one Undo would take back only the readings. A liturgy is used
    only by an order of the type it was made for: a section's place in the
    type's template (`wo-section-<n>`) is what gives it its reading slots.
    The order notes where its liturgy came from
    (`template.serviceLiturgy`, in the builder's undo snapshot too), which
    is what offers "Save over" beside "Save as a new copy"; both read the
    row back before they report it. Until the migration is run the menu
    says so and nothing is saved.
    **Past services too** (the operator's team, 2026-11-08: load a past
    order made by an earlier liturgist -- similar, never quite the same --
    and reuse it; and Templates loads a WHOLE liturgy for a service and a
    year, not one item). "Load a whole liturgy" (`lbdServiceLiturgies(occ,
    kind)`, from Load -- `_lbdOpenLoadMenu`, Templates and Save / Load
    before 2026-11-09 -- a phone's Load liturgy and Past services tiles and
    More) lists the saved liturgies and every service's order
    (`_lldLoadOrders`: not a songbook's `standalone_` pseudo-order, nor this
    order) as one list (`_svlSources`, pure: newest year first, a year's
    saved ones before its services), filtered by where from (All / Saved
    liturgies / Past services), the service (the occasion) and the year
    (`_svlFilter`, pure), and searched in place by name, date or liturgist
    (`lbdSvlFind`, never a redraw). A past service shows its date, year
    (from its title, as `_yearForOrder` reads it, else when it was made),
    liturgical day, kind and liturgist -- the last two the roster's cells
    for that date (roles `liturgical` and `liturgist`, one read for its
    years, `_lldRosterMap`), and its occasion is that day's
    (`_svlOccasionFor`), as a saved liturgy is filed. It is read whole
    (`SBQ.loadOrder`) only when previewed or loaded, and kept
    (`_lldOrderData`), into a saved liturgy's shape
    (`_lldSnapshotFromOrder`: its sections -- its type's template if it kept
    no layout -- its liturgy, text and readings, never that day's sermon
    slides, videos or notes pages; its songs; its service notes). Both kinds
    load through `_svlApply`: the same one Undo, the same type rule, songs
    and readings only when asked. The order then notes `serviceLiturgy =
    { fromOrder }` for a past service (no Save over: there is no saved row)
    or `{ id }` for a saved one. A read that lands after the window has
    closed does not reopen it. **The songs already in the order are never
    deleted, and follow their sections** (the operator, 2026-11-27: "will
    that erase my song ... How will the Liturgy builder know which part of
    the liturgy my added song will be in?"): a song in a section the liturgy
    still has (by id) stays; one whose section went goes to the section of
    the same NAME, else the same KIND (`_svlSongSec`, numbering, case and
    punctuation aside); one with no match -- or whose match already sings
    that song (gotcha 55) -- waits in no section, at the foot of the page,
    and the toast says how many. Use from the Liturgy Library always did
    this; the Builder's Load kept a song only in a section of the same id
    until then (it is always the same kind of service, so `sameTpl` is
    true and there is no id map). **A section a document made is the same
    section only under the same name** (live, 2026-12-04, the 6 Dec order:
    its liturgy converted again from the same PDF): `wo-section-doc<k>` is
    only the section's place in its document, so "doc0" was Gathering in the
    first conversion and the Invocation in the second, and by id the hymn
    would have gone into the Invocation and Salt and Light into the
    Pronouncement of Forgiveness. `_svlKeepsId(id, oldSec, lay)` (pure) says
    whether a song's section is still there: any other id by id alone, a
    document's only when the name matches too -- in the re-home loop and in
    `_svlSongSec`. **A song the liturgy sings that the order already has is
    placed by the liturgy** when its copy is left with no section (waiting,
    or its section gone): it was never added a second time, and it used to
    wait at the foot of the page while the liturgy's place for it stood
    empty. The copy goes into the liturgy's section for it; one with no
    words of its own (`_svlOwnWords`: none, or the library's, and on no
    version) takes the verses the liturgy brings (a converted PDF's hymn,
    gotcha 131) -- its formatting dropped and its slides split again
    (`refreshSongSlidesInOrder`, gotcha 84) -- while one with words of its
    own keeps them; a copy already in a section is left where the team put
    it. The toast counts it as the liturgy's song. In the window a past
    service's liturgist sits beside its name and the line under it (date, day, kind, counts) is
    2px larger, only its date bold (a saved liturgy's date is its year).
    `tools/builder-load-liturgy-harness.js` checks it. A preview's PARTS are
    buttons (`_svlOutlineHtml`, the outline's `ref`: 'i:<n>' into the
    liturgy's items, 's:<n>' into its songs): a click shows the part's words
    under its section, in place and one at a time (`_svlItemToggle`), set as
    the Export sets them (`_svlItemHtml` over `_lbdExportParas`: who speaks,
    the people's lines bold, verse numbers raised; a song's words from the
    song library, chords out). The part kept open (`_svlTx`) survives a
    redraw, a preview opened keeps the window's scroll (`_svlDrawList(true)`),
    and the window is taller than the builder's other sheets
    (`lbd-sheet--svl`; `_lbdSheet` gives a sheet its kind's class). The
    Liturgy Library's outline of a saved liturgy uses the same
    (`LiturgyModule.occSvlItem`). `tools/svl-item-text-harness.js` checks it.
    **Filed by year in the Liturgy Library** (the operator, 2026-11-08). A
    liturgy saved for an occasion and a year gets that year's folder under
    the occasion -- a `liturgy_occ_folders` row named "2026", the folders
    the occasion's page shows as Add Year cards -- made if there is none
    (`LiturgyModule.ensureOccYearFolder`, read from the database, written as
    one row and read back, called by `_svlYearFolder` after the liturgy is
    read back; a folder that cannot be made never fails the save), and the
    toast says where. The occasion's page lists its whole liturgies
    (`#litOccSvlStrip`, `renderOccSvl` from `renderOccasionItems`, read by
    `_occSvlLoad` on opening and on Sync): all of them under All, a year
    folder's under that folder (by its NAME, `_occSvlInYear`), each opening
    to its outline (`WO.svlOutline`), read only when opened; a folder card
    counts them beside its files. To USE one, an order loads it from the
    builder. The Liturgy page's `saveOccFolders` used to delete every row it
    did not hold, so a device that loaded at nine wiped a year folder made
    since on another device or by the builder (Good Friday once lost all of
    its year folders, `tools/refile-occasion-years.js`), and removing the
    last folder a device held emptied the table. It now deletes only the
    folders removed on that device (`_occFoldersGone`, set by
    `deleteOccFolder`). `tools/svl-year-folder-harness.js` checks it.

52. **A line's takes are a badge and a list, on every line with words.**
    A line with none -- left empty, or a dash (`lhcVoiceLines._hasWords`) --
    has no badge and no microphone, like a rest. In the
    reading view each line of the choir score ends in two boxes
    (`lhcVoiceLines._recSlot`): a badge, a play mark, "Playback" and the
    line's count of takes (`.vl-rec-list`, the count teal once it has one;
    a phone's score drops the word, `.vl-rec-lbl`), then the microphone. The
    badge opens `lhcVoiceRec.openList`, ONE line's takes, newest first, each
    to play or delete (`R.del`, which asks first) with a timeline under it
    (`.vl-pop-range`, as long as the take): it follows the take playing
    (`au.ontimeupdate` -> `_tickList`, which leaves alone a range being
    dragged, `R._seeking`), dragged it moves the take playing, and let go on
    another take it plays that one from there (`R.play(root, id, path,
    from)`); `_paintSeek` fills it and writes the time. And "Add an audio file"
    (`R.pickFile`) -- so the import button and the inline take chips are
    hidden there. Other views that draw the slot keep their chips and never
    show the badge. The list lives on `<body>` at z-index 2400, over the
    songbook (2200) and under the confirm (10001); it is a sheet from the
    bottom under 640px wide. It is painted from the store with the badge
    (`paint` calls `paintList`), so a take recorded, played or deleted
    shows in both; a redraw makes a new badge and root, found again by the
    line's id (`_listAnchor`), and the list closes when the line is gone,
    with `stopPlayback`, on Escape (unless the confirm is up) and on a tap
    elsewhere (the confirm is not elsewhere). A phone carries chords inside
    the words (`.vl-w__c`), so the list quotes a copy without them. The
    "Line mics" switch that once hid the microphones is gone.

53. **The band's moments are section takes with names of their own.** The
    intro, the way into each section and the ending are strips in the song
    in front (`_sbmInstStrips`): between the sections of its score, or -- a
    song shown as lyrics -- between the section headers of `#sbmLyrics`
    (the reading view's `.wo-lyrics-section-header`; `.wo-lyrics-section-label`
    is the editor's). `_sbmStampAnchors` passes over `.sbm-inst`, because the
    drawn remarks' `l:<i>` anchors count the lyrics' block children; a strip
    counted as a line would move every remark under it. Each moment is a
    `song_recordings.section` value, so no migration: "Intro (instruments)",
    "Into Verse 2 (instruments)" (`#2` on a section's second time, shown "2nd
    time"), "Ending (instruments)" (`_sbmInstKey`, `_sbmIsInstKey`,
    `_sbmInstLabel`); matched lower-case, so the score's "Verse 2" and the
    lyrics' "VERSE 2" share their takes. A strip is the line's two boxes: a
    badge (`data-rec-sec`) opening that moment's list in `lhcVoiceRec`
    (`openList(..., section)`, its takes from the drafts store, counted by
    `paintSecBadges`, which `paintDrafts` calls), and a microphone
    (`.sbm-sec-mic.sbm-inst__mic`, so `_setSecBtn` shows STOP on it) that asks
    which instrument first (`_sbmInstPick`) and then records into that slot
    (`toggleSection`), or, from the list, gives it a file (`pickFile(root,
    null, { section, part, name })`). Instruments go by name: "A new
    instrument" takes the first slot nobody has named or recorded on, else
    one more, up to 30 (`_sbRecInstrumentAdd`); the pen renames one
    (`_sbRecInstrumentRename`); both write `display_style` whole through
    `_sbRecDsWrite`. Names show wherever a slot is labelled (`_sbRecCatsFor`,
    so Practice Tracks too), and a take of a moment is placed as the moment
    ("Intro"), not as "(whole section)". The lyrics card binds a recorder of
    its own; in the Both view only the score has strips. A medley's follow
    cards are another song's, so neither strips nor the section badges' pen,
    microphone and takes are drawn on them (`:not(.sbm-score--follow)`).
    Their LINES do record (the operator, 2026-11-24: "why can't I record in
    individual lines in the other songs of the medley?"): `_sbmFollowHtml`
    draws a follow score live (`_sbChoirBodyHtml(s, true, ...)`, once the
    print variant with no microphones), and `_sbmRender` runs
    `sbBindChoirRecorders` whenever a follow score is on the page, which binds
    each score to the song its `data-choir-song` names -- so a take recorded
    there is that song's, listed on its badge and in its Tracks once it is
    the song in front.

54. **The builder's All Slides is the words as one text, held to the parts
    by their headings.** The ribbon's All Slides (a phone's More) opens the
    whole liturgy; a part's own button, or its options, opens just that part
    (`lbdAllSlides(itemId)`). `# 1. Invocation` is a section, `## Liturgy:
    Invocation` a part (`## Text` a text part, `## Song: <title>` a song,
    whose words stay in the Songbook), and a line of `---` starts a slide
    (`_lbdAsText` / `_lbdAsParse`, pure). The k-th `##` heading is the k-th
    part, so a heading added or taken out, words under a song, or words
    under a section but no part are REFUSED with a message rather than
    guessed at; the parts never move. Apply is one `_lbdChange` (one Undo),
    and none when nothing changed. `_lbdAsPut` keeps each unchanged slide as
    the same object wherever it moved -- formatting (`richHtml`) and
    background with it -- and a changed slide keeps the background of the
    slide in its place and becomes plain words, as `_lbdSetSlide` does; a
    heading's new name becomes the title; a text part given more slides
    becomes that many text parts. Words differing only by trailing spaces
    are not a change. Closing with changes not applied asks first, through
    the Songbook's labelled confirm (`_sbVerAsk`): the app's `customConfirm`
    is a delete dialog and says Delete. It is not LCD Projection's All Slides,
    which reads that step's DOM (gotcha 35).

55. **A song sung in two sections is two copies.** It used to be ONE
    entry whose `serviceSections` named both, so the Songbook -- which lists
    each entry once -- showed it only under the first, and a key or a word
    changed for one moment changed the other. Adding a song the order already
    sings in another section (`_lbdAddSong`, `_woAddSongToSection`) now makes
    a copy for that section (`_woSongCopy`: the same key, words, version, page
    marks, links and slides, but not the liturgist's note, which was about
    the other moment); one waiting in no section is still placed. A section
    duplicated copies its songs. An entry stored the old way is split as the
    order opens (`_woSplitSharedSongs`, in `openOrderInEditor` and in the
    shared Songbook link's `openSongbookByOrderId`): it keeps its id -- and
    with it its medley -- and its first section, and each other section gets
    a copy with the id `<entry id>_in_<section id>`, so two devices opening
    it make the same copy and either save writes one row; a section that
    already has a copy only loses the shared entry. Find a song in a section
    with `_woSongCopyIn(libId, secId)`, never by one entry per library id.
    The copies' DRAWINGS are still their version's (gotcha 46): two copies on
    Standard share them, which the Drawings window says (the notice under
    the song's title that said it, and where else it was sung, went on
    2026-11-07), and **Own drawings**
    (`sbmOwnVersion`) saves the copy as a version named for its section and
    service through the Versions sheet's own save (`_sbVerSaveAs`), copying
    the drawings it shows, so what is drawn after stays on it. **Earlier
    versions** (`sbmArrangements`; Copy an arrangement until gotcha 72)
    lists the other copies in this service and the song's copies in earlier
    services (`_sbArrEarlier`,
    newest first, standalone songbooks left out) and puts one's key, words,
    version (if it still exists) and page marks on this copy, with Undo
    (`sbArrCopy`). The playlist plays a video once however many copies carry
    it. The shared Songbook link now loads each copy's `versionId` -- without
    it any change made there wrote every copy back to Standard -- and the
    order's own `sectionLayout`.

56. **A copy's library links are the library's, read again whenever the
    library is known.** An order's copy of a song carries `youtube` and
    `attachments` -- the library song's links, copied when it was added and
    saved in `order_items.content` -- and about twenty-five views read them
    there (the Songbook's links and YouTube tile, the playlist, LCD
    Projection, print). Nothing refreshed them in the Songbook, and the old
    refresh in Song Order and the LCD took the library's videos only when
    there were MORE of them, so a video replaced in the Edit Song form never
    reached a service already planned. `_woSyncLibLinks()` puts the library
    song's current links on every copy: as an order opens, as the Songbook
    opens and on every `renderSongbookLive`, and when the library reloads
    (`loadSongs` calls `WO.lcdRefreshLibrary`, which also redraws an open
    Songbook). With the library not loaded yet it does nothing, rather than
    empty every copy. What the service did with those links is kept apart and
    never touched: hidden ones (`removedLibraryYoutubeUrls`,
    `removedLibraryDocUrls`, by address) and its own (`customYoutube`,
    `customDocs`, `sbLinks`). The stored copy catches up on the next full
    save; `SBQ.syncItems` does not write `content.youtube`.

57. **A playlist is played by ONE YouTube player, and its link carries the
    list.** The player (`#plPlayerOverlay`, its own IIFE near the end of the
    page; `?playlist=` opens it) used to build a new `YT.Player` for every
    song, and a phone will not start a new player's sound without a tap, so
    a list "on autoplay" stopped after its first song. Now the next YouTube
    video goes into the player already there (`loadVideoById`, once
    `onReady` has said it can), with `playsinline` for the iPhone; only a
    track of another kind tears it down. A video that will not play
    (`onError`) is passed over after a moment, but not round a list where
    none will (`_plErrors`), and while it plays the screen is kept on
    (`navigator.wakeLock`), let go when paused or closed: a phone that
    sleeps stops the video. A list opened from a link still needs one tap
    to start -- no browser lets a page start sound by itself -- so it says
    so (`#plHint`) until it plays. A link is made by
    `window.lhcPlaylistLink(items, name)`: `{ n: service, i: [{ u: 'y:<id>',
    t: song }] }` as escaped base64 (a bare `+` reads back as a space), and
    read by `_plReadLink`, which still reads the old bare list of tracks.
    The list is IN the link, so a link already sent never changes; the
    player's bar shares it on WhatsApp (`plShare`: the songs by name, the
    link, and the same videos as a YouTube-app queue,
    `window.lhcYouTubeQueue` -> `youtube.com/watch_videos?video_ids=...`,
    which keeps going in a car where a browser tab will not), and opens
    that queue (`plOpenYouTube`).

58. **A songbook edited from several devices: what changed, who may edit,
    and what gets saved.** The banner's fingerprint hashes CONTENT, never
    rows as stored (`_sbmLiveBookOf`, `_sbmLiveSongsOf`, `_sbmLiveLinesOf`,
    pure): the book's song order and each item's words (`customLyrics`, the
    text of `richLyrics` through `_sbmLiveText`), key and version; the songs'
    title, key, words and `voice_layout`; the choir lines' song, place, part,
    section and words. It once hashed the book's whole `items` (each device's
    page breaks, margins, fonts and slides), the songs' `last_edited` and
    `display_style`, and the newest line's `updated_at`, so a save that
    changed no word -- or a word typed and taken out again -- raised the
    banner, and Refresh showed nothing new. A change also has to last
    (`L.pendingAt`, about eight seconds) before the banner shows.
    **Save Lyrics** in the Lyrics & Chords editor is the song form's
    (`saveLyricsEditor`); the Songbook borrows the editor in mode `'__sb__'`
    (`sbOpenLyricsEditor`), and until 2026-11-04 nothing handed the words
    back -- the July commit that said it patched the save never did -- so it
    saved nothing, ever. Now that mode goes to `WO.sbSaveLyricsFromModal`:
    the copy's `customLyrics` and `richLyrics`, the transposition baseline,
    `sbAutoSave` AND `autoSaveOrder` (a standalone book reads its words from
    the full save), `_sbmLiveSend`, a redraw. **One editor at a time**:
    the Lyrics & Chords editor, the choir parts editor and the Overview each
    save a song whole, so each holds `sbedit:<library song id>` on the
    app-wide song lock channel, `ed-lock-songs` (a song is edited from every
    book that sings it; slide and item keys stay on the order's channel,
    whose section ids recur in every order -- `_edSend` routes by key)
    (`edTryClaim`: broadcast locks with an 8s TTL)
    from open to close (`_sbEditClaim` / `_sbEditRelease`; the Overview on top
    of the parts editor shares its hold, and a failed read lets it go). A
    claim carries when it began (`since`), and two at once go to the EARLIER,
    a tie to the client ids -- it used to be the ids alone. Whoever is
    refused is told who has the song (the device's drawer name, `_sbmMe`),
    the Edit tile shows a lock (`_sbmMarkEditTile`, from `_edApplyLockUI` and
    each render), and a save from a device that lost the song is refused
    with its editor left open (`_sbEditMayWrite`). The phone's old inline
    parts editor on the printed page takes no hold. **The chord fit**
    (`_sbmFitChordPairsIn`, gotcha 38) measures a pair's words at full size
    from their font on a canvas (`_sbmTextPx`), never the line as laid out:
    that width moved with the factor being decided, an iPhone rounds it
    differently at each size, and the line flipped between two sizes every
    24ms -- shaking. It moves a line only by 0.01 or more, at most three times
    in two seconds, and `#sbmRoot` turns off iOS text autosizing
    (`-webkit-text-size-adjust: 100%`). `tools/songbook-live-edit-harness.js`
    checks all four.

59. **Choir is drawn as a chord sheet, by the reading view's styles over
    the same markup.** `lhcVoiceLines.html` still draws systems and lanes;
    what changed in it is small and applies to every view that draws the
    score. A line whose part is the part of the line before it, in the same
    section and with no whole-choir rest between, carries `vl-ln--same`
    (put AFTER the family class: `vl-ln vl-ln--women` is matched as it
    stands); a moment's chord row is placed straight before its LEAD line
    (`leadLine`), not at the top of the moment -- over the men's words when
    the women rest above them -- and opens the moment only when no lane is
    the lead (everybody holding). Everything else is CSS under
    `#sbmRoot .sbm-score .vl-score`, so the printed pages, the song
    library's Choir parts tab and the editors' previews keep their look: no
    rule, brace or band; Chords + Lyrics' size (18px x the lyric scale),
    weight and chord colour (`#04756f`); an empty chord row has no height
    and its "+ chords" hint is hidden there (a double-tap draws, gotcha 69).
    A desk keeps label | words | recorder, the repeated label
    `visibility: hidden` in its column; a phone puts the label on a row of
    its own ABOVE its line (it floated in at the start of the line until
    2026-11-11, gotcha 87), drops a repeated one (`display: none`) so the
    words use the full width, and puts the recorder at the top right
    (absolute): on the label's row, or, under no label, with a float in the
    words making room on their first line only. A part filter can leave a
    label showing that the line above already said -- never one missing,
    since a part's lines are all shown or all hidden. `_sbmEvenRows` skips a
    label with no height, or every unlabelled line voted to stack.
    Parts singing AT ONCE -- two lanes or more with words in one moment, a
    held note counting -- are marked `vl-sys--together` and drawn on a
    purple bar and a soft panel; parts taking turns (one sings, the rest
    `(—)`) stay plain. Every moment keeps the bar's 12px, so the labels stay
    in one column; a "Sing together" badge sits over the panel's top edge
    (16px kept above it). What makes a moment "together" is how
    the parts are grouped: in Edit Parts each box is one moment -- a box
    whose parts have words is marked `is-together` and badged as it is
    typed (`_sbmEdTogether`, `_sbmEdTogetherMark`), and its "+ Part
    singing with this" (`.sbm-ed__here`, `sbmEdAddPart(sec, moment)`)
    shows outside Reorder too, except on a box everyone sings; in Overview
    edit, lines that touch are one moment and a blank line starts the next.
    "Add Part to <section>" joins the section's LAST box unless that part
    is already in it. A run is joined with the boxes' ticks (`ed.sel`, kept
    across repaints): **Sing together** (`sbmEdSingTogether`, two or more
    boxes next to each other in one section) joins them through
    `_sbmEdJoin` -- a box joins the one before it unless a part would sing
    twice at once or either is All, and a box is never split to make
    another pair -- and **Take turns** (`sbmEdTakeTurns`, `_sbmEdSplit`)
    gives each part of a ticked box a box of its own. Each is one Undo on
    its toast (a snapshot of `ed.sections`); nothing is kept until Save
    Parts. The bar (`#sbmEdSel`) sits in the desk's footer and spans the
    phone's two-column sticky bar (`grid-column: 1 / -1`).
    `tools/choir-chord-sheet-harness.js` checks it.

60. **The LCD Slide Editor's pad holds its words until they are saved.**
    Typing changes the pad alone (`_lcdEditDirty`); the slide, the
    projector and the order move on Apply (`_lcdApplySlideEdit`) or on Save
    in the question a click away asks. It used to commit itself 0.5s after
    typing stopped and again on blur, so a half-typed line reached the
    screen mid-service -- and a toolbar press is a blur, so nothing can be
    saved on blur. A click away (`_lcdOnAwayMouseDown`, a capture listener
    bound with the double-click openers) shuts the pad when nothing changed
    and lets the click carry on; with words held it asks "Save your changes
    to this slide?" (`_lcdAskDraft`: Save / Discard / Keep editing; Esc
    keeps, Enter saves) and swallows the click that asked
    (`_lcdOnAwayClick`, one click within a second) -- never a click in the
    question, or the press that made no click of its own would eat Save.
    "Away" (`_lcdClickIsAway`) is anything outside `.lcd-lyrics-panel`
    except a scrollbar and anything under a `position: fixed` ancestor:
    the Text, Background and Barrier dialogs, menus and toasts float, and
    belong to what opened them. Preview asks the same question. Paths that
    do not ask -- a redraw loading a slide, the console reopening -- still
    save what was held, with its Undo step (`_lcdFlushAutoApply`), rather
    than drop it. The panel shows "Unsaved" while words are held
    (`lcd-draft-dirty`). Anything that would redraw, reload or replace the
    slide asks first through `_lcdDraftGuard(then)` -- All Slides, Open in
    Songbook, the "changed on another device" reload (`_orderSyncReload`,
    whose banner floats and so is never "away"), `loadOrder`, `selectOrder`
    -- and `then` runs after Save or Discard, never after Keep editing.
    While the question is up `selectSlideBox` does nothing and a clicker's
    keys are swallowed, or the words would be saved under it. A save is
    refused while another device holds the slide's edit claim, and the
    words stay held. The slide is held by reference (`_lcdActiveSlide.box`):
    a reading's slides carry no `data-slide-idx`, so the lookup by index
    never found one and edits to readings were never saved -- before the
    pad held its words this failed silently. A slide rebuilt elsewhere
    (`_lcdSyncEditorIfShowing`, `_lcdWriteLibTextToSlide`) leaves held words
    in the pad alone. `loadOrder` empties the LCD undo stacks: a snapshot of
    one schedule restored into another (or into the same one reloaded) put
    back the wrong slides. "Away" walks ancestors only up to
    `#worshipOrderView`, which is itself `position: fixed` in Full Screen.
    Closing the tab with words held raises the browser's own question.
    `tools/lcd-edit-away-harness.js` checks it.

61. **Songbook saves check what is stored before they write over it.**
    From a review of #375-#385 (2026-11-05), each a way data was lost:
    - The shared Songbook link (`openSongbookByOrderId`, also what
      `sbmLiveRefresh` reopens) builds `currentOrderData` itself, and a full
      save writes back `mediaLinks`, `clearedSections` and the slide
      backgrounds from it. It now loads them as `openOrderInEditor` does;
      before, any save from the link emptied the inbox for good
      (`_inbox: []` with `_inboxPresent`), brought removed liturgy back and
      dropped the backgrounds. Anything new that builds `currentOrderData`
      must load every key `saveCurrentOrder` writes.
    - Every write of an arrangement goes through `_sbVoiceWrite`, which
      reads the stored lines first: `onlyIfEmpty` (Set up choir parts,
      decided on this device's copy) refuses when the song has parts;
      `openSig` (`_sbLinesSig` of what the editor opened on -- Edit Parts,
      Overview, the page view's text editor) refuses when they changed
      since. A refusal is an Error with `code` 'has-parts' / 'changed'; the
      editor stays open with its version in it.
    - After the write, `_sbmRekeyMarks` moves the drawn remarks with their
      lines: a regrouping renumbers the moments, and `s:<section>|<n>` keys
      (gotcha 31) pointed at the wrong ones. Lines are followed by their
      words (`rematch`); a part's word or row goes with that part's line, a
      chord or the moment with its first line; lyrics `l:` keys untouched.
    - `display_style` is written whole, so `_sbDsFresh` re-reads it first
      (instrument add, rename and count, part colours): the change banner
      does not watch it, and a stale cache put back what another device had
      named or coloured.
    - A device whose lock timer skipped past the TTL slept: its claims lose
      their head start and are marked `lapsed`. Save Lyrics refuses when the
      copy's words changed in memory since it opened (`_sbLyrOpened`), and
      after a sleep reads `order_items.customizations.customLyrics` first.
    - The transpose bar's Undo undoes only its own change: words changed
      since its last move (`X.after`) are left alone, with a message.
    `tools/songbook-review-harness.js` checks them.

62. **The Slide Editor is rolled up to its title bar unless it is in use.**
    `_lcdApplyEditorRoll` puts `.lcd-editor-rolled` on `.lcd-lyrics-panel`
    while the pad is shut (`_lcdEditorUnlocked` false) and Preview is not
    showing; `_lcdApplyEditorLock` and `lcdSetEditorMode` both call it, so
    any new path that opens or shuts the pad gets the roll by going through
    them. Rolled, the panel is its header alone (Apply hidden; All Slides
    and Delete stay, they act on the slide), `align-self: flex-start`
    instead of stretching to the row. A second press on Preview rolls it
    back up. The row keeps its height: `_lcdSizeWorkspaceColumns` adds the
    pad's overflow to it, and a rolled body has none, so it takes the class
    off for that one reading and puts it back before any paint -- without
    that, the first open pushed the Media Tray down. In the same change: in
    Fixed layout the Song Library's reopen tab (`#lcdLibReopen`) shows only
    with `.lcd-library-hidden`; beside an open library it was a fourth grid
    item in three tracks and squeezed Program / Live to a 180px strip.
    `tools/lcd-editor-rollup-harness.js` checks it.

63. **An editor opens with its cursor on the FIRST character.** A textarea
    filled from script keeps its cursor at the end of what it was given, and
    `focus()` scrolls to it: Overview Edit opened on a song's last line.
    `window.lhcCaretToStart(el)` (the first global script, so every module
    has it) puts the cursor before the first character and scrolls the box
    to its top -- for a contenteditable, before the first text or line break,
    skipping the formatting whitespace between blocks. Call it right after
    `focus()` in anything new that opens on words already written: Overview
    Edit (`_sbmPadOpen`), Lyrics & Chords (`openLyricsEditor`,
    `sbOpenLyricsEditor`), the LCD pad (`lcdUnlockEditor`) and All Slides
    (`openAllSlidesModal`, the builder's `_lbdSheet` for a textarea, the
    Liturgy page's two), the notes editors, and the rest
    `tools/editor-caret-start-harness.js` lists. The schedule's slide box
    used to SELECT the whole slide, so one key replaced it; it starts at
    the top too. One-line fields -- a name, a search, one choir line or its
    chords -- keep the cursor at the end, as any field does.

64. **Book Mode is gone (2026-12-28); a printed page is still the song view's
    words.** Book Mode showed the songbook as A4 pages, full screen, and took a
    pen and a keyboard; its place is the song view's own full screen (gotcha
    227). What it left is what the print is made of (gotcha 229):
    `_sbBkLyricsHtml(song, part)` -- the words of `_sbmLyricsSource`, the one
    source the song view reads too, in the key sung, every block stamped
    `data-anchor="l:<i>"`, so a drawing kept on a word (gotcha 31) is printed
    on it. `_sbmCardScale(card)` and the canvas's 16M cap (`_sbmMarksPaint`)
    stay, for any card a transform scales.

65. **Words typed on where they are: two functions, and the rule that a line
    left alone goes back exactly as it was stored.** The Songbook's notepad
    (the whole song typed on at once) went with Book Mode; the Liturgy Book's
    words use what it read and stored by. `_sbNpLines(el)` reads the lines
    back: a block a line, an empty block an empty line, a `<br>` a line unless
    it is the block's own trailing one, strips and buttons skipped -- which is
    also how the words are read at the start, so shown and typed are compared
    like for like. `_sbNpMap(shown, stored, typed, steps)` stores a line found
    in both (by their longest common run) as the STORED line it showed,
    exactly, so a song shown in another key comes back untouched; a typed or
    changed chord line goes back by `sbTransposeChordLine(t, -steps)`.
    NOTHING may redraw words while they are typed on.
    `tools/songbook-notepad-harness.js` checks both.

66. **Pages break between verses, never through a chord and its words** --
    since 2026-12-28 by the print's own cutting, `_sbPgCuts` (gotcha 229). It
    was Book Mode's rule first (the operator, 2026-11-06: "Em  Am7" at the
    foot of a page with "From the grave to the sky" over the leaf).

67. **A part's label is read by `lhcVoiceLines.labelOf`, everywhere.** From
    the operator (2026-11-06): the part labels people type recognised
    ("Vocals 1, 2, 3, Men, Women, Melody, etc."). (The choir notepad it came
    with was Book Mode's, and went with it; the choir pad, gotcha 91, is where
    parts are typed.)
    `labelOf(line, parts)` returns `{ part, len }` or null: `[Name]` (colon
    optional) as before; `W:` `M:` `B:`; `Women:` `Men:`; `All:` `Everyone:`
    `Unison:` `Tutti:` `Both:` for everybody; and `Name:` when the name is
    one parts are called by (`_PART_NAMES`: Melody, Vocals 2, Soprano, Alto,
    Descant, Lead, Solo, 1st Part, Harmony, Women 2...) or one the song
    already has (`parts`, from `V.lanes(rows)`). Anything else is words --
    "Lord: have mercy" is sung -- so a new name needs brackets the first
    time. A new name typed in lower case gets capitals; a known one keeps the
    song's spelling, and `parseVoiceText(text, { parts })` keeps one
    spelling per lane within a text. Every reader goes through it:
    `parseVoiceText`, the pad's `_sbmPadIndent` / `_sbmPadWords` (so a chord
    over "Melody: words" is indented past the label) and `_sbmPadHighlight`.
    The other way, a line everyone sings that opens like a label is written
    `[All] ...` (`V._needsAll`, used by `toVoiceText` and `_sbmAllPrefix`),
    or it would come back as that part.
    `tools/songbook-choir-notepad-harness.js` checks it.

68. **The Enablers directory is self-service, and nobody signs in to it.**
    From the operator (2026-11-07): anyone may add their own phone and
    email, reach their own calendar link, and the Calendar tab became a
    month of services and one's own duties. So a contact is anyone's to add:
    a card with none shows + Add (`_enCtHtml`, opened by `_enCtOpen`), and
    changing or removing one somebody saved asks first (`_enAsk`) unless a
    PIC is signed in -- the app cannot know whose card is whose, the same
    "visibility, not security" as drawings (gotcha 50). A PIC keeps the
    card's two fields and Save. Every save goes through `_enContactWrite`,
    which upserts ONLY the fields it is given (saving a phone must not blank
    the email), under the row's own spelling of the name (`_enMetaKey`: the
    picker's "Ada Example" may be the row's "Ada  Example", and writing
    under the picker's would make a second row nothing reads), and reads the
    row back -- the old Save reported "saved" whatever the database said.
    An email saved is where the calendar sync sends each duty's invitation.
    A person's duties for any month come from the YEAR's rows
    (`SBQ_ROSTER.getAllForYear`, through `_enRowsForYear`, kept while the
    modal is open) by `_enDutiesIn`: earliest first by `_enDateOf` ("Nov 15"
    sorted as text came before "Nov 8"; "Dec 31 PM", the Watchnight, after
    that morning), a lead/trainee cell for both, a group cell ("All
    Teachers") for its members. Never from `STATE.rosterEdits`, which holds
    every month opened this session under keys with no year -- that is how
    October's duties reached November's card. The month's services are
    `getServiceDays` named by the saved liturgical cells (`_enLitMonth`), as
    the roster's own header row names them -- matched by DATE (`_enDateOf`
    key, so an old ISO-dated row counts), and only when the cell is the JSON
    the roster writes; anything else ("__BLANK__") gets the roster's own
    name for the day, as the roster shows it. Only the newest
    `_loadEnablersData` fills the caches (`_enLoadTok`): a year's rows landing
    after the next year's were kept as the next year's. A PIC's Save checks
    only a field that changed, so an old value the checks would refuse does
    not block the other. Send All opens its windows from the click (a window
    opened after a network wait is blocked), so with the year's rows not yet
    read it reads them and asks to be pressed again. **Every WhatsApp share
    in the app goes by `api.whatsapp.com/send`** -- `window.lhcWhatsAppUrl(text)`
    (the first global script), or the roster's `_enWaUrl`, which adds a
    phone -- never `wa.me`: wa.me redirects there, and an emoji outside the
    Basic Multilingual Plane did not survive the trip (the duty card's
    U+1F64F reached the chat as U+FFFD; the song, playlist and planning-notes
    shares carried U+1F3B5 and U+1F4CB the same way). What the app writes
    into a message keeps to BMP characters as well; the helper covers what
    people type. The names chosen on Calendar are this device's
    (`lhc_en_cal_names`); a card's Calendar button replaces them with that
    person. `tools/enablers-calendar-harness.js` checks it.

69. **The reading view, as the operator marked it up on 2026-11-07.** On a
    phone the words started more than a screen below the controls, and
    singers lost them. Taken away: the notice under a song sung twice
    (gotcha 55) and the A- / 100% / A+ that sized the words (`sbmScale` is
    gone; `_sbmScale` stays 1 and a size kept from before is not read, as
    nobody could change it back; Reset Layout still resets it). The key's
    flat and sharp are `sbm-xp-step` buttons, blue and 24px, styled after
    the phone's smaller rule so they win. **A key moved on another device is
    drawn at once**: `sbApplyBroadcast` always took the new `transposeSteps`
    (the quick sync within a fifth of a second, the 2s poll otherwise), but
    the reading view redrew only for a version, so a singer's chords stayed
    in the old key until something else redrew them. Now `p.key` (only when
    the steps really moved -- a 0 arriving for a copy never moved is not a
    move), `p.words` (its words) and `p.version` go to `_sbmRemoteRedraw`,
    which redraws the reading view and an open Book Mode (`_sbBkRebuild`)
    120ms after the last of a burst and, for the song in front, says "Key
    changed on another device: now B (+4)". **The floater** (`#sbmGuide`, a
    button on `#songbookLiveModal`, not inside `#sbmRoot`, which every render
    rewrites) points to the words card (`#sbmWordsCard`: the lyrics, the
    score, or a song with no parts yet). `_sbmGuideWant(top, bottom, h, was)`
    (pure) measures the WORDS (`#sbmLyrics` or `.sbm-score`), not the card's
    heading: shown while less than 160px of them is in sight, gone once
    they start in the top 40%, as it was in between, never when the whole
    song is in sight -- a phone opens with the heading in sight and no line
    of the song, a desk with three lines in sight. A tap scrolls `#sbmRoot`
    past the desk's sticky `.sbm-top` and keeps it away for 2s while the
    smooth scroll runs. It stands down while drawing, in Book Mode and in
    Page view; `_sbmRender` schedules `_sbmGuideUpdate` on every render.
    Testing in a hidden browser pane: smooth scrolling does not move, so
    measure with the pane shown.
    **A second pass the same day**, from a second marked-up screenshot. The
    floater says what to do: "Scroll down for lyrics / chords" ("...for
    lyrics" in the Lyrics view). The key above the choir score is gone; the
    badge on each such moment says it. **A double-tap anywhere on a card of
    words draws** (until 2026-11-11: it now edits, and a 2-second hold
    draws -- gotcha 86) (`_sbmDblBind`, on `#sbmRoot` at every render; mouse
    `dblclick`, or two touch taps within 350ms and 32px; `_sbmDblCard` is
    any `.sbm-card` holding `.sbm-lyrics, .sbm-score`, not its heading row
    of chips, a button, a field or an instrument strip; `_sbmDblDraw`
    brings the pen out once however it arrives). Asked, the operator chose
    this over the double-click that edited a choir line where it sat, so
    `sbBindChoirRecorders` no longer binds `lhcVoiceEdit` inside `#sbmRoot`
    (the printed pages and the song library keep it), the score's "+ chords"
    hint is hidden there, and `#sbmRoot .sbm-card` is `touch-action:
    manipulation`, or two taps zoom. **Practice Tracks' timeline** is a
    range input (`.sbm-player__range`): dragged, its time follows and a take
    playing follows the finger; let go, the take is there; set while paused,
    the take starts there. Ten seconds back and on (`sbmSkip`). The length
    is the file's once known, else `song_recordings.duration_sec`
    (`_sbmPlayerDur`): a recorded .webm reports none, and seeks fine anyway.
    `_sbmScrub` holds off the file's own time while the thumb is held, and
    lets go once the range loses the focus, for a drag a scroll cancelled.
    **A third pass the same day.** The tiles are one row, More at its end:
    Record, Tracks (Practice renamed), YouTube, Book Mode, Drawings, Edit,
    More; Links, Browse, Versions and Medley went into More, where Links and
    Browse online took the places of Read in full screen and Edit choir parts
    (the Book Mode and Edit tiles do those), and every icon has a colour of
    its own (`rows[i][3]`; Playlist's `fa-list-music` is not in Font
    Awesome's free set, so it had no icon -- `fa-circle-play` now). The
    floater is bright yellow (`#ffd60a`) and 10px taller (56px). **The first
    songbook opened on a device** (first asked "First time per device"; then
    "only at the initial opening of a songbook when the app is first opened"
    -- held in memory -- and phones reopen the app all day, so singers met it
    again and again; 2026-11-08, "only the first time the songbook is
    accessed": kept on the device, `lhc_sbm_intro_seen_v2` (`_v2` the same day: the first key had been used up by the card's older versions, so every device was given it once more) through
    `_sbmSeenHere` / `_sbmSeenMark`, the page's `_sbmIntroDone` standing in
    where the browser keeps nothing) a flash of 2.5 seconds (it was five)
    comes whenever the words are not yet up the screen
    (`_sbmIntroWant`: a desk with a few lines in sight too, the floater after
    it) (`_sbmIntroShow`, on `#songbookLiveModal`): half the screen tall and a
    cartoon -- a yellow card with a thick outline and a hard shadow,
    wobbling, rays turning behind it, "Scroll down!" in bubble letters, a
    phone whose song scrolls up for ever under a white-gloved finger
    (`_sbmIntroArt`, the lines drawn twice and slid up one set's height,
    `--sbm-set`), falling arrows and a bar emptying over the 2.5 seconds,
    the card flashing three times; a tap anywhere or Got it ends it, and
    the floater takes over (`_sbmIntroEnd` -> `_sbmGuideCheck`). It is
    never shown in the desk's Phone view. The floater does NOT wait for the
    flash: every song opened -- the book opened or reopened, another song
    chosen (`_sbmGuideUpdate` arms `_sbmGuideSong` / `_sbmGuideFresh`,
    `closeSongbook` clears it) -- with its words not yet up the screen
    (`_sbmIntroWant`) gets it, asked for a second and a half after the
    render. Once the flash became once a device (#409), a desk -- words
    halfway down, the band where `_sbmGuideWant` keeps what it was -- had
    stopped showing the floater after any reload.
    Testing in a hidden browser pane: its animations sit at their first
    frame, so turn them off in the test page to see it.
    `tools/songbook-reading-view-harness.js` checks all of it.
    **Coach marks** (the operator, the same day, "both for mobile and desktop
    users"), the recordings sheet's and Tracks' once each time the app is
    opened, the drawing hint once on each device (`_SBM_COACH_ONCE`:
    `lhc_sbm_draw_hint_seen_v2`; More > Show the tips again, `sbmReplayTips`, plays the card from the song's top and then the drawing hint on the words, whatever the device has seen), none in the Phone view (`_sbmCoachDue`,
    `_sbmCoachSeen`): a layer on `<body>` at z-index
    3800, over the recordings sheet (3750), that lets taps through except on
    its own buttons, follows what it points at (`__place` every 200ms -- the
    sheet's list loads under it) and goes by itself (`_sbmCoachOpen` /
    `_sbmCoachClose`). The recordings sheet (`_sbmCoachRecord`, from
    `sbOpenRecordings`): four seconds, a ring numbered 1 on the kind of take
    (`#sbRecCategory`: whole song, an instrument, a voice part; a section has
    its own mic in the song) and 2 on Record, a gloved finger pressing it;
    gone when Record is pressed or the sheet closed. A take stopped
    (`sbToggleRecording`, which the floating Stop pill also calls):
    `_sbmCoachTracks`, five seconds, the Tracks tile brought into sight above
    the sheet, a ring on it that opens Tracks and arrows up to it. Ten
    seconds into a songbook (2026-11-08; it was two minutes:
    `_SBM_DRAW_HINT_AFTER`, `_sbmCoachClock`, a 1s tick from
    `_sbmGuideUpdate` counting only while the book is open, in front and not
    hidden, at most 2s a tick, waiting while `_sbmCoachBusy`, until drawing
    is known to be there and the song's words are in sight,
    `_sbmCoachDrawAt`): `_sbmCoachDraw`, seven seconds and NO CARD -- a
    finger double-tapping a word of the first line of the song wholly on the
    screen (`_sbmCoachWordBox`: a `.wo-lyrics-lyric-line` or a `.vl-words`,
    the word found by Range), a red ring drawing itself round it, "Double-tap
    the words to draw" under it, and while the Draw chip is in sight a ring
    round it, arrows up to it and "or tap Draw"; the captions stay over the
    words card. It follows the words as they scroll and hides while they are
    out of sight (`is-away`); every tap goes through it and takes it away
    (a capture `pointerdown` listener, which `_sbmCoachClose` removes).
    `closeSongbook` closes any coach mark.
    `tools/songbook-coach-harness.js` checks them.
    **On a phone (2026-11-07, measured, every browser).** The tiles stay one
    row, but at 10px on one line "Book Mode" was wider than its tile on every
    phone up to 430px and "YouTube" / "Drawings" up to 390-412px, so each ran
    into the next: between 360 and 600px a label may break at its space, the
    tile has no side padding, and the size is `clamp(8.5px, 2.45vw, 10px)`.
    The four view modes were cut to "Ch...", "Lyri...", "Chords + Ly...",
    "2 ..." beside the key: under 600px the short ones share a row and
    Chords + Lyrics (`data-view="both"`) takes the next, in the room the
    key's hint leaves, so the card is no taller.

70. **The home page's two cards with chips are not buttons, and search is
    by the start of the title.** From the operator (2026-11-07). "Songs /
    Songbooks" (was Song Finder) shows the three songbooks OPENED last on
    this device, a service's book (8 Nov's, say) as much as one of My
    Songbooks -- `openSongbook()`, which every way in ends in, records it
    (`_sbRememberOpened`, `lhc_recent_songbooks`), and `_homeRecentBooks`
    merges that with the newest of My Songbooks to fill in, leaving out an
    order deleted (`STATE.orders`) or a songbook the database says is gone
    (but not one merely opened since the last read). A service's chip opens
    its Songbook (`openSongbookFromOrder`). Worship Orders shows the three
    orders edited last (`renderHomeRecent`, from `renderHomeNavStats`; an
    order named "Service - <date>" shows its date, `_homeOrderChipName`).
    A button may not hold buttons, so those two cards are a `<div
    data-view>` with a transparent `.home-nav-hit` button over the whole
    card -- the card's click still opens its page -- and the chips sit
    above it (`z-index: 1`) and stop their click reaching the card. The
    songbooks are read lightly (id, name, date: the newest three and the
    ones opened here, by id; at most once a minute; kept in
    `lhc_home_recent_songbooks`), not by
    `SBQ_SONGBOOKS.loadAll`, which reads every row whole. Where they go
    depends on room: beside the words on a 600-768px screen only if every
    name fits there whole (`_homeRecentFit`, again on resize), else a row
    under the words; on a narrow phone that row scrolls sideways; on a desk
    they take the place of the description and count, or the five cards'
    row grows 85px. The Roster card's "N services this month" came only
    from the retired Apps Script (`HOME_STATE.rosterCurrent`) and always
    said 0; it is now set from the Supabase read Upcoming Services makes
    (`_homeRosterStat`). The Songs page finds a song by the first letters of
    its title only (`_sfTitleKey`: case, accents, spacing and a leading
    quote ignored), in the list (`applyFiltersAndSort`) and the suggestions
    (`renderSearchSuggestions`) alike; `highlightMatch` marks those letters.
    As the page opens the search is DEMONSTRATED (`_sfSearchDemo`, gotcha
    157; a bubble that said what to do until 2026-12-14), gone on focus,
    typing, a tap or a scroll; it lifts the field to z-index 60 while it
    shows, because `#sfCommandHeader > *` puts every child of the search
    header at 1 and the filters come later.
    From the review of #401 (2026-11-07): what a title's front is stripped
    of is `_SF_LEAD` -- spaces, punctuation and symbols, by Unicode class
    (built at run time, with an ASCII fallback) -- never a letter of any
    script: "anything but a-z0-9" took a Chinese or Tamil title away whole,
    and typing one listed every song. A box of only punctuation or an emoji
    matches titles that begin with exactly that. Only the name the app gives
    an order, "Service - <a date>", is shown as its date ("Service of Lessons
    and Carols" keeps itself), and two chips that would read alike add the
    service type (`_homeTellApart`). `loadOrders` draws the home cards again
    when Home is showing: Home draws them before that read returns. A second
    run ends the first (`_sfDemoEnd`) -- its timer used to take the glow and
    the z-index lift off the next one. The chips' icon and name
    sizes are `.home-nav-card .home-recent-chip ...`: the phone rules for a
    card's every `i` and `span` overrode them.
    `tools/home-songs-search-harness.js` checks it.

71. **Every phone and browser, not only Chrome.** Every iOS browser is
    Safari underneath (Chrome on an iPhone included), and Samsung, Xiaomi
    and Honor phones ship their own browser on an older Chromium. A review
    on 2026-11-07 rendered the app in WebKit beside Chromium (Playwright,
    with every non-GET request to Supabase refused at the network) and
    found what Chrome forgives and they do not:
    - **No regex lookbehind**, `(?<=` / `(?<!`: a SyntaxError on Safari
      before 16.4, and a syntax error takes its whole `<script>` block
      down. The one in `highlightChordsInLine` sat in a block of about
      8,000 lines. Match the character and offset by its group instead.
    - `.at()` (Chrome 92, Safari 15.4) is polyfilled by the FIRST script on
      the page, ahead of Tailwind's runtime, which calls it too. Treat any
      API from after about 2021 the same way.
    - **Prefixes Safari still needs**, written beside the standard property:
      `-webkit-backdrop-filter` (no blur at all before Safari 18),
      `-webkit-user-select` (every Safari), `-webkit-mask-image` (Chrome
      before 120), `-webkit-appearance`. `dvh` / `svh` need a `vh` line
      before them, `color-mix()` a plain colour before it.
    - **`getBoundingClientRect()` inside a CSS `zoom`** is what is on screen
      in Chrome 128+, but the element's own pre-zoom px in Safari and in
      Chromium before 128; `offsetWidth` is pre-zoom everywhere. Measure the
      ratio, never assume either: the roster's pinned date header
      (`_stickyScrollHandler`'s `syncAll`) was 21% too wide over the table
      on iPhones. It is also on `<body>`, outside `#worshipRosterView`, so it
      sets its widths `!important` in a fixed layout and checks them against
      the real header on screen. LCD Projection's Fixed layout has the same
      ratio (`_k`, `_screenTop`, `_ownRect`).
    - `webkitRequestFullscreen` returns nothing, so `.catch` on its result
      threw and stopped Book Mode before it laid out its pages. An iPhone has
      no element fullscreen at all.
    - The first script also, on iOS only: holds the viewport's
      `maximum-scale` at 1 while a field is touched or focused, which stops
      Safari zooming in on any field under 16px and leaving the page zoomed;
      and gives a home-screen install `viewport-fit=cover`, without which iOS
      reports every `env(safe-area-inset-*)` as 0 and the top bar sat under
      the clock. `html.lhc-ios`, `html.lhc-standalone` say which.
    - `color-scheme: only light` keeps the forced dark modes of Samsung,
      Xiaomi, Honor and Chrome off a page that has no dark design.
    - supabase-js comes from this site, with two addresses outside behind it
      (gotcha 232); without it the whole app stopped at its first line. The
      unpkg backup this once had never worked: the file does not exist.
    - Icons come from Font Awesome's FREE set (6.5.1). A Pro name draws
      nothing: the bottom bar's More was `fa-grid-2`, an empty square.
    - Firefox could not be run on the review machine (Windows blocks the
      Playwright build), so it was checked from the source only.
    `tools/check-inline-scripts.py` cannot see any of this: Node parses what
    Safari 15 cannot. `tools/browser-compat-harness.js` can.
    Still open, by choice: `:has()` (13 rules) and `@container` (8) are
    dropped by Chromium before 105 and Safari before 16; what they style
    falls back to the plain layout.
    **Round two** (the same day, every screen at 360 and 375px with a check
    for text painted outside its box) lives in one late stylesheet,
    `<style id="lhc-phone-fit-css">` after the bottom bar: the Liturgy
    Book's bar on a phone (it held fourteen buttons in 54px; Close was off
    the screen) is two rows -- since 2026-11-20 the name with undo, redo,
    More and Close, then Full Screen, PDF, WhatsApp and the size, nothing
    scrolling (gotcha 111); the Songbook More sheet's
    sentence-long labels wrap; the order's step tabs tighten under 420px.
    And a `<select>` with light text for a dark box sets `appearance: none`
    with an arrow drawn in: Safari otherwise draws its own light grey and
    ignores the page's background, and "2026" in the Enablers bar was light
    on light. The harness checks every light-text select for it.
    Engines also disagree on British date punctuation ("Sunday 8 November
    2026" in Chrome, "Sunday, 8 November 2026" in Safari): their own CLDR
    data, left alone.

72. **Earlier versions: how a song was sung before, and which service each
    take was made for.** From the operator (2026-11-08): singers asked
    whether what a service does to a song overwrites the song in the Songs
    page. It does not: a service's key, words and chords and the version it
    sings are its copy's own, and only Overwrite the Master Copy (once Make
    this the song's main version, gotcha 46) writes the song. What IS shared by every service: the choir
    parts (`song_voice_lines`), the drawings on a version (Standard too) and
    the recordings. The sheet says exactly that, first.
    **Every take says which service it was made for.** `song_recordings.order_id`
    (plain text, no foreign key -- checked: PostgREST finds no relation, and
    `deleteOrder` leaves takes alone, so a deleted service's takes stay and
    say "a service since deleted"). The Record sheet always wrote it; now the
    line and section recorder does through `lhcVoiceRec.orderId` (a hook set
    by `_sbRecHooks`, from `_sbmLoadRecs` and `_sbmInstHooks`), answering
    `_sbRecOrderNow` -- the order or standalone songbook in front, ONLY while
    the songbook is open, so a take recorded from the song library's Choir
    parts tab is nobody's service. A cut (`sbmCutSave`) keeps the service of
    the recording it was cut from. `_sbRecFrom(rec, hereId, names)` (pure)
    says what a take shows: `here` (teal, "Made for this service" / "in this
    songbook"), `other` (amber background and bar, "Made for <service> · not
    this service", by name once `_sbRecOrdersLoad` has read it, each id
    once, a failed read retried) or `none` (grey, "Earlier take · the service
    was not noted" -- the takes from before 2026-11-08, never passed off as
    this service's). Tracks (`_sbmPaintPractice`) and a line's takes
    (`lhcVoiceRec.paintList`, through `R.fromLabel`) show it;
    `_sbRecFromNow` answers null while the songbook is shut.
    **One Versions sheet** (the operator, 2026-11-08: "make it more clearer
    how we can save a version ... and how to load", "less words", "not too
    many words and buttons"). `sbmVersions` / `_sbVerRender`; `sbmArrangements`
    (once Copy an arrangement, then Earlier versions) opens the same sheet,
    and `_sbArrRender` is gone. On top, **This service**: what it sings now
    (key, version, drawings), "Changes here stay here unless you save them",
    and two big buttons -- **Save as a version** (`sbVerSaveAsk`: one
    `customPrompt` for the name, the service's title offered, then
    `_sbVerSaveNamed`) and **Save as the main song** (`sbVerMakeMain`), which
    reads "Same as the main song" instead when the service's way already is
    (`_sbVerMainOf` against the library song); Update it appears only when
    the copy has drifted from the version it chose. Then **Past versions**,
    one list (`_sbVerOrder`, pure): the main song first, this service's
    other copies, then everything else newest first -- earlier services,
    saved versions, earlier main songs (kind `kept`, the oldest called
    Original). A row opens it read-only (`sbEvOpen`); its one button is
    Use (`sbArrCopy`: `main` -> `sbVerUse('')`, `version`/`kept` ->
    `sbVerUse(vid)`); the one being sung says Singing now. Rename and
    Delete (a version) and Make it the main song again (a kept one) are in
    the read-only view, not the list (`sbVerRename` is `sbVerRenameAsk`, a
    prompt). Then **Medleys**: Save this medley (`sbVerSaveMedley`,
    `_mdsKeep`) when the song is in one, and the medleys it was sung in.
    A saved medley keeps each song's VERSION as well as its key
    (`_mdsRowOf` writes `versionId`); `mdsUse` collects them and Save medley
    puts each song on its version (`_mdsApplyVersions`) before its key.
    It opens from a purple **Save / Load Versions** tile between Edit and
    More (`vTile` in `_sbmRender`, `.sbm-tile--ver`; 2026-11-09, the
    operator: "for easier access"), offered wherever More offers it
    (`_sbmOrderBook() || _sbVerOk === true`), and from More's row of the
    same name. Eight tiles on a phone measured 1-4px too narrow for
    "Drawings" and "YouTube" at 375px, so an eight-tile row closes its gap
    to 2px and sets its labels at `clamp(7.5px, 2.2vw, 10px)` between 360
    and 600px; under 360px it is two rows of four, as before. The read-only
    preview (`data-sheet="earlier-open"`) is 470px on a desk, 10px wider
    than any other sheet.
    **A name saved twice REPLACES** (the operator, 2026-11-09). Two saves
    called "Service - Nov 8" of Unto Thee O Lord sat side by side looking
    the same, and were: the first had been sung since it was saved, so the
    16 drawings made after it went onto it, and the second copied them.
    `_sbVerSaveNamed` (both saves, `sbVerSaveAsk` and `sbVerCreate`) reads
    the versions again (`_sbVerLoad`) and looks for the name
    (`_sbVerSameName`, pure: case and spacing ignored, an earlier main song
    never counts, the one this copy sings first, else the newest). None ->
    `_sbVerSaveAs`. One -> a warning toast (`_sbVerWarnToast`: amber, from
    the foot of the screen, z-index 10003 over the sheet; "<name> is already
    saved", "Replace it with this service's key, words and drawings?", how
    many OTHER services sing it; Cancel has the focus, Esc cancels,
    `closeSongbook` cancels one left open), and Replace runs
    `_sbVerReplace`: the row written over in place -- same id, so every
    service on it stays on it -- with this copy's key and words, read back;
    when the copy sings another version, that version's drawings are copied
    onto it FIRST and its own old ones (by the ids this device knew) taken
    off after. When the copy sings it already, its drawings are its own and
    only the key and words are written. Rename does not check names.
    **Recall hints.** A copy is NEW to its service (`_sbEvFresh`) while it
    is on no version, in the song's own key and has no words of its own --
    words the same as `masterLyrics` are none, and formatting alone
    (`richLyrics`) is not a way of its own, since the Songbook writes it by
    itself. A new copy of a song with past versions pulses its badge
    (`is-pulsing`, `data-ev-fresh`, set by `_sbEvBadge` and kept by
    `_sbEvCount`), and the first time on a device (`_SBM_COACH_ONCE.recall`)
    a finger taps the badge with "Sung before -- tap to use a past version"
    (`_sbmCoachRecall`, asked again every 1.5s for a while by
    `_sbmCoachRecallSoon` while something else is up). The first time the
    sheet opens with past rows (`recallPick`), a finger points at the newest
    one's Use: "Newest first. Tap Use to sing it that way"
    (`_sbmCoachRecallPick`). Both are drawn by `_sbmCoachTapHtml` /
    `_sbmCoachTapPlace`, let every tap through, and go by themselves; More >
    Show the tips again plays the badge hint after the drawing hint
    (`_sbmReplayRecall`).
    What the sheet reads: the song's other copies in this service, its copies in
    earlier services (`_sbArrEarlier`, standalone songbooks left out as
    before, each row with its `orderId`, `entryId` and the medleys of that
    order containing it), its saved versions (`_sbVers`, not the kept main
    ones) and the medleys it was sung in -- an earlier service's, rebuilt
    from `template.medleys` entry ids, which ARE `order_items` ids
    (`_sbEvMedleys`), and saved medleys holding it (`_sbEvSavedMedleys`).
    Each card counts the drawings on its version (`_sbmMarksOf`, so the
    reader's layers apply) and, for an earlier service, the recordings made
    for it; each row opens (**Open**) and has **Use**. Use is `sbArrCopy` --
    key, words, version, page marks, one step with Undo -- or, for a saved
    version, `sbVerUse`; for a medley, `sbEvUseMedley` opens the medley
    editor and runs its own Use (`mdsUse`) on a row made from the medley, so
    the songs the book lacks are added and Save medley puts each in its key.
    **Open** is read-only (`_sbEvSongOpen`): the words and chords in its key
    (`_sbBkLyricsHtml` of a stand-in song, `_sbEvTemp`, id `__sbev__`), on a
    card of the sheet that carries that stand-in (`card.__sbmSong`, which
    `_sbmCardSong` reads first), so the reading view's own painter
    (`_sbmMarksPaint`) draws the drawings of THAT version -- on a canvas made
    by hand, without `_sbmMarkCanvas`'s pointer handlers, so it cannot be
    drawn on. A song with choir parts gets a second tab, Choir parts
    (`sbEvTab`): Book Mode's read-only score (`_sbChoirBodyHtml` +
    `_sbChoirCss`, in the version's key, once `_sbLinesReady` has the parts)
    on its own card, whose moments carry the score's `s:` anchors, so the
    same painter draws the score's drawings there (`_sbEvMountOne` per card;
    each tab counts its drawings, `_sbEvViewSplit`). The parts are the
    song's as they are now -- not stored per service -- and the card says
    so. Under the words, the recordings made for that service,
    each marked (`_sbEvRecRow`), playable by one player (`sbEvPlay`) with
    the three ways back to rest (gotcha 23); closing any sheet stops it. A
    medley opens as its songs (`_sbEvMedleyOpen`), each to open in turn.
    **The badge** under the song's title (`_sbEvBadge`, in a service's
    songbook only, like More's entry): earlier services (never this one or a
    songbook) plus saved versions, counted once a song every five minutes
    (`_sbEvCount`) and drawn into the badge in place, hidden at nought.
    `tools/songbook-earlier-versions-harness.js` checks it, the Versions
    sheet, the recall hints, the tile and the replace too.

73. **A slide's PART is carried down, never written -- and a heading is
    never projected.** From the operator (2026-11-08), on a marked-up
    screenshot of the LCD rail: the eighteen slides of one song were a flat
    run of rows with the song's title on every one, and nothing said where
    Verse 1 ended and the Chorus began. They wrote "Verse 1" and "Chorus" on
    it by hand and asked for chunks, coloured badges for a song's parts, and
    headings they could add themselves to liturgy, which has no markers.
    - `parseLyricsIntoSlides` hangs `[Verse 1]` on the slide the marker
      opened and leaves the two or three that finish the verse with nothing.
      `_lcdSlideParts(headers)` (pure) fills that run in and returns the runs
      the rail chunks by. It is a READING of the slides: writing the label
      onto each slide would be the obvious fix and is the wrong one, because
      of the next point.
    - **A heading lives in `.wo-slide-section-header`, a SIBLING of
      `.wo-slide-content`, and `selectSlideBox` projects the text of
      `.wo-slide-content` and nothing else.** That is the whole reason a
      heading can be added to any slide at all. Put one INSIDE
      `.wo-slide-content` and "VERSE 1" goes up in front of the
      congregation. `_lcdWriteSlideHeader` inserts before, always.
    - `collectOrderItems` already saved `slides[].header` for songs AND for
      liturgy, and `addSongToServiceSection` already restored a song's. Only
      the liturgy LOAD never did, so a heading added to liturgy lived until
      the next load and then quietly vanished. No new column, no migration.
    - `_lcdPartKind` is a LIST, not a chain of `indexOf`, because order
      decides the answer: "pre-chorus" contains "chorus".
      `getSectionTypeClass` asked about chorus first and so could never
      return `prechorus` -- that class had never once been applied. Fixed
      there; the same mis-ordered chain is written out three more times
      (`getSectionType` twice, `getSectionClass`) for the song preview and
      the Lyrics Editor, and those are left alone as outside this path.
    - **The rail does not hold its place by itself.** Replacing its markup
      clamps its scroller to the top, and `_lcdWatchSelectedRow` then reveals
      the SELECTED row -- the slide on the screen. Measured at 1158px:
      labelling slide 4.8 sent the rail from 2072 to 214. Anything that edits
      the schedule from somewhere other than the projecting slide calls
      `_lcdRailHoldScroll()` FIRST (the position is only right before the
      change) and the watcher stands down for a window, not for one reveal:
      one edit brings several rebuilds -- the render, then the save's own
      120ms refresh. Revealing the labelled row instead was tried and does
      not work: at 80ms it is still in view, so the reveal is a no-op.
    - A row under a heading row shows the WORDS, and drops the item title
      and the icon that the heading row already carries -- the same "said
      twice" rule as gotcha 11. A row with no part is unchanged. Measured at
      the operator's 1158px, where the rail is 252px: the words get 111px,
      which is tight, and is the width the column has.
    - **The rows that carry a TITLE are black with white text** (the
      operator, 2026-11-09): the section band (`#13161b`, keeping its gold
      left edge) and, a shade lighter, the song / liturgy / reading /
      presentation it holds (`#1b1f26`), each keeping the icon that says
      which kind it is. The VERSE / CHORUS badges are NOT in this — asked
      directly, the operator chose to keep them coloured, and they are the
      one thing on this rail that is colour-coded on purpose. All of it is
      scoped by `#lcdCompactRail`, an id, because every one of those
      selectors is also set by a class-only rule elsewhere in the sheet and
      source order would otherwise decide it.
    - **All Slides is on the console, UNDER the projection, not in the
      controls row.** Asked for "here too" on a screenshot of that toolbar;
      measured at 1536, the controls row is one line of 44px with 490 of its
      517px already spent, so a seventh labelled button made it two lines —
      44px taken out of a 291px projection, on the panel the same operator
      asked to be the main view two changes before. It sits beside
      "+ Add Slide" instead, which has the width and is the same kind of
      action, in a deeper blue than Project: Project is the one control on
      that panel that puts something in front of the congregation and must
      not have a twin.
    `tools/lcd-rail-parts-harness.js` checks all of it.

74. **The songbook's font is the reader's, and a chord sheet only takes a
    fixed-width one.** From the operator (2026-11-09): a font toolbar in
    place of Reset Layout (still in More), for the songbook and Book Mode.
    It is a picker (`_sbmFontPickerHtml`, `sbmFont`) kept on THIS DEVICE
    (`lhc_sbm_font`), never in the songbook or the order -- one singer's
    choice must not change another's screen, as the part a singer follows
    (gotcha 26). A chord sheet places its chords by character column
    (gotcha 38), so the fonts are two kinds (`_SBM_FONTS`, `mono`): a
    FIXED-WIDTH one (Roboto Mono, Courier Prime) changes everything --
    the chord and lyric lines, the choir score's chord rows and a desk's
    choir words, Book Mode's chord lines -- and any other (Atkinson,
    Merriweather, Georgia, Lato, Poppins) changes only the words shown
    without chords: the Lyrics view, a phone's choir words, Book Mode's
    words. The styles read two variables set on `#songbookLiveModal` at
    every render (`_sbmFontApply`, after the notepad's guard): `--sbm-words-
    font` (any font chosen) and `--sbm-grid-font` (a fixed-width one only);
    every chord grid rule is `font-family: var(--sbm-grid-font, <the
    standard stack>)` -- the desk's, a phone held upright's late rule, the
    inline chords, `--vl-mono` -- and Book Mode's styles are built with
    `_sbmFontWords()` / `_sbmFontGrid()`. A phone held upright set even the
    Lyrics view in the fixed-width grid; a chosen font for words now
    reaches it (`.sbm-lyrics--nochords .wo-lyrics-lyric-line`), and with
    none chosen it is as it was. Web fonts are fetched from Google Fonts
    the first time they are chosen (`_sbmFontLoad`) and the view drawn again
    once they are in. Anything new that draws a chord grid must read
    `--sbm-grid-font` or `_sbmFontGrid()`. **The master copy:** Versions'
    two saves are "Save this Version" and "Overwrite the Master Copy"; the
    library's own song is "Master (From Song Library)"; overwriting it --
    or putting an earlier one back -- first asks through `_sbVerMasterWarn`
    (`lhcAskDelete` with a warning sign, the song and its key before and
    after, Keep the master first; `okIcon` lets it carry a crown).
    `tools/phone-bar-font-master-harness.js` checks all three.

75. **Projected words WRAP; they never shrink to fit a line.** From the
    operator (2026-11-10), on a screenshot of the full-screen presenter view:
    the projection should read like that view, and "if the words can't fit in
    the same line, then push it to the line below automatically, don't shrink
    the fonts just to fit the line". It was not subtle. Measured in the real
    projection document at a true 1920x1080, with the default 5vw:
    "L: Almighty God, to whom all hearts are open, ..." came out at **38.4px**
    and "C: Amen." at **96px** — two slides of the same prayer, two and a
    half times apart, because `_fitProjectionText` shrank the whole slide
    whenever ANY line was too wide.
    - The fit loop now tests the HEIGHT alone. That test STAYS:
      `.projection-content` is `overflow: hidden` and a wall has nothing to
      scroll, so a slide with more lines than the screen holds would otherwise
      lose its last lines in front of everybody. Slides are broken by hand and
      rarely reach it, so the size is steady across a service.
    - **`.projection-text` needs `max-width: 100%`, and that is the piece that
      is silent when it is lost.** It is a flex item in a centred flex
      container, so without a cap it sizes to MAX-CONTENT and `overflow-wrap`
      never gets a line box to break against. Measured, with the shrink
      removed and before the cap went in: a 75-character word with no space
      came out 3374px wide in a 1728px safe zone, 823px clipped off the left
      and the rest off the right — the word simply gone from the wall. The
      old shrink-to-fit had been hiding that.
    - The presenter overlay follows the same rule (`_fitFullscreenText`),
      because it is the view the operator reads from and the two must not
      disagree on exactly the long line that prompted this. Its safe-zone
      width goes to the element as a `max-width`, which also keeps the words
      inside the barrier: `.wofs-inner`'s own max-width is 90% of the overlay,
      a different boundary. With the default 5% barriers the two coincide, so
      that part is a no-op until somebody sets an uneven safe zone.
    - The base size is unchanged and still the operator's: `5vw`, the Text
      settings slider (2—10vw), scaling with whatever projector is plugged
      in. Asked directly, the operator chose to keep the size on the wall and
      fix only the shrinking — matching the presenter view's fixed 44.8px
      would have roughly halved the words on a 1080p projector. Only the line
      spacing was matched to it (1.5 -> 1.6). The projector keeps its heavier
      text-shadow, which is for legibility over a lit background.
    - The small Program / Live preview is NOT in this: it has no fit function
      (it already wraps) and its sizing is tuned per phone width. Leave it.
    - **The projected size is 6.5vw** (2026-11-10, "please increase it to
      125px"): 124.8px on a 1080p projector, and one exact stop of the
      dialog's 2—10vw slider. Said in vw rather than px because the operator
      chose the day before to keep the projected words scaling with the
      screen, so a bigger projector gives bigger letters rather than the same
      ones further off; 6.5vw is both answers at once. It is the DEFAULT only:
      the dialog saves per device under `TEXT_SETTINGS_KEY`, so a machine that
      has already stored a size keeps it until the slider moves or Reset is
      pressed. At 125px a four-line slide is the most that fits a 1080p safe
      zone at full size; more than that still shrinks on height.
    - **Nothing of the app's own goes on a screen the room can see.** The
      operator projects through the Project button's own window, which carries
      no chrome — but `goFullscreen` falls back to the presenter OVERLAY
      whenever that window cannot be opened (no extension, popups blocked),
      and then the operator's working view IS the output, with the app header
      over the words and the filmstrip under them. So in true browser
      fullscreen — the one state this view is put into to BE a display — the
      nav arrows, the filmstrip, its hover strip, the close button and the
      mouse pointer all go. Windowed it is unchanged, chrome on hover as
      before. `display: none !important` is needed, not laziness:
      `.wofs-filmstrip` sets `display: flex` of its own. Esc still exits, so
      hiding the close button strands nobody. Both the standard and
      `-webkit-full-screen` forms are written, per gotcha 71.
    `tools/projection-text-wrap-harness.js` checks it, and lifts the
    projector's fit loop out of the HTML string it is written into so the loop
    itself is run, not just matched.

76. **The bulletin stores no duties, and that is the whole design.**
    `bulletins.data` holds only what somebody types. Both Sundays' duties
    and the four readings come out of `roster` on every open, through the
    same role ids the roster itself defines -- a bulletin keeping its own
    copy would quietly disagree with the roster the week a reader swapped,
    and nobody proof-reads a printed bulletin against the roster on a
    Sunday morning. The two exceptions are **Acolyte** and **Flower
    Offering**, which have no roster role at all and so are typed
    (`data.manual[rowKey][dateStr]`). `tools/bulletin-harness.js` checks
    every role id the bulletin names against the roster's own list, which
    is the check that catches a renamed role before it prints blank.

77. **The liturgical cell is JSON, as a STRING.** `roster` keeps
    `liturgical` as `{"day":"25th Sunday after Pentecost","color":"Green"}`
    -- text, not an object -- so unwrapping `v.day` alone leaves the braces
    on the page, which is exactly what the bulletin's masthead printed the
    first time. Read it with `_litDay`: parse when it parses, keep the raw
    text when it does not, because a cell typed by hand is plain text and
    has to show what it says (the same rule `enablers-calendar-harness.js`
    already guards elsewhere). Two more things the page itself taught:
    an A4 sheet does not grow, so the bulletin CLIPS and says "Too long
    for one page" rather than pushing its footer off in silence; and the
    scale that fits the sheet to the screen goes on the WRAPPER, never on
    `.blt-sheet` -- html-to-image captures the node at its own size, so a
    transform on the sheet is baked into the PDF. A third: a PLACEHOLDER
    belongs to the editor, not to the page -- `.blt-ed:empty::before`
    unscoped printed the words "The theme verse" and "REFERENCE" across
    the masthead of any bulletin whose verse had not been typed yet, so
    it is scoped `.blt-sheet:not(.blt-capturing)` like the hover outline
    and the add/remove controls. The sheet is scaled to fit and the
    toolbar zooms it; the stage is centred by AUTO MARGINS, never
    `justify-content`, because centred overflow runs off both sides and
    the left of a zoomed page could then never be scrolled to. The
    announcements are numbered by a CSS counter, not `list-style`:
    something in the app's own CSS strips list markers, so the `<ol>`
    numbered nothing.

78. **`.claude/preview-server.js` serves the app READ-ONLY, and fails
    closed.** The Supabase URL and anon key are in the page, so a local
    run talks to production (a "throwaway" order once created a real row
    and six storage files). The server now forces the Phone-view write
    guard on, and requires every supabase-js tag to come BEFORE it: one
    after would replace the wrapped `createClient` (the page had one until
    2026-12-28, which this server took out; gotcha 232). Anchors are matched
    by REGEX because Index.html is CRLF and a literal with `\n` silently
    matches nothing. If the guard moves, or a tag is on the wrong side of it,
    it refuses to serve rather than serving a writable page. It also falls back to `public/`, since Vercel
    serves that at the root. `LHC_ALLOW_WRITES=1` turns all of it off --
    only for work that really is meant to write to production.

79. **The bulletin's prose fields hold sanitised HTML; everything else
    holds words.** The theme verse, the prayer and both halves of an
    announcement are `contenteditable="true"` with `data-rich="1"`, read
    by `_richOf` and drawn through `_richClean`. Only `b/strong/i/em/u/s`,
    `<br>` and a `<span>` carrying colour, family, weight, style or
    decoration survive; everything else keeps its WORDS and loses its
    markup, so a pasted table becomes its text and a `<script>` becomes
    nothing. Stored HTML is walked again before it is drawn, so a row
    written by anything but this page still cannot put markup on a
    bulletin. Every other field stays plain and is read by `_textOf`, and
    a PASTE is inserted as plain text even into a rich field: formatting
    is applied here, never inherited from whatever site the words came
    off. `tools/bulletin-harness.js` parses real HTML into real nodes to
    run the sanitiser rather than matching its source -- minidom has no
    text nodes or sibling walks, and a sanitiser asserted on by regex is
    a sanitiser nobody has tested.

    **Undo is the bulletin's own**, because `render()` replaces the
    sheet's HTML and takes the browser's stack with it: whole snapshots
    of the stored data, 60 deep, read back through `_sane` so an undo can
    never put a shape on the page that a load could not. A RUN of typing
    is one step (1.4s apart starts a new one), and the snapshot is taken
    BEFORE the keystroke is written. `execCommand` fires an `input` event
    of its own, which reached the typing handler and opened a second,
    typing-shaped step on top of the formatting one -- so undoing a
    single Bold took two presses. `_applying` stands the handler down
    while a command runs; `_applyCmd` writes the field itself the moment
    it returns.

    **The page is centred by a wrapper.** `.blt-stage__box` carries the
    scaled footprint and `margin: 0 auto`; `.blt-stage__inner` carries
    the transform. Doing both on one element meant `_fit` setting a
    negative `marginRight` to size it, which cancelled the centring --
    an auto LEFT margin against a fixed RIGHT one pushes a box right,
    and the bulletin sat off-centre at every zoom.

    **The QR takes a picture three ways** -- clicked, dropped, or pasted
    (one copied out of a banking app is on the clipboard, not in a file;
    paste reaches the document, so the slot with FOCUS is the one it
    lands on). All three go through `_qrAccept`, which turns anything
    that is not an image away and scales the rest to 512px through
    `_qrShrink`: PNG first, so a plain QR keeps its edges, then JPEG at
    0.85 and 0.6, because a QR PHOTOGRAPHED against anything patterned
    is photographic content that PNG cannot compress -- a 512px noisy
    square is about a megabyte, and refusing it was the old behaviour.
    Always drawn on a WHITE ground: a transparent PNG over the gold
    block has no quiet zone and will not scan, and JPEG has no alpha at
    all.

    **The sheet is READ; the dialogue is where it changes.** Nothing on
    the page is `contenteditable` any more -- `_ed` / `_edRich` /
    `_edBlock` render `.blt-view` spans, and only `_dlgField` makes an
    editable one. Two ways to write one field meant two code paths for
    it, and the in-place one was 10px type nobody could aim at on a
    phone. A block opens on a double click AND on a double TAP: the page
    allows zooming, so a double tap is a zoom and the browser keeps it
    (gotcha 28), which is the same wall the roster hit --
    `_bindOpeners` is the two-taps-inside-400ms shim, bound per block,
    `passive: false` so the second tap can be stopped from zooming, and
    re-bound after every draw. The controls inside a block (the QR slot,
    the +/x, the pencil) are excluded, or tapping them would open the
    form over what was just pressed. The pencil is `opacity: .9` under
    `@media (hover: none)`, since a touch screen never hovers and that
    is the one place the double tap most needs announcing. The dialogue
    opens CENTRED at every width.

    **Every block opens a DIALOGUE** (`SECTIONS`, one spec per block;
    `openSection`). An A4 page set at 10px can be typed on, but it is
    squinting work, so a double tap on each block opens the same fields
    at a readable size with the formatting bar inside the dialogue
    rather than in the toolbar -- undo and redo stay there, being about the
    whole bulletin. A dialogue's fields carry the SAME `.blt-ed` classes
    as the sheet's, so `_applyCmd` and `_noteSelection` reach them
    unchanged, and its lists add and remove through the same `addItem` /
    `removeItem` the sheet uses, so there is one definition of what an
    item is. Typing in it redraws the sheet behind, debounced -- the
    page is what is being edited, not a separate preview.

    **The duty table declares its columns** (`<colgroup>` 28/36/36).
    `table-layout: fixed` with no colgroup splits three columns evenly,
    so short duty labels had as much room as cells holding three names.

    **A phone opens the bulletin at 87%, not fitted.** Fitting A4 to a
    phone lands near 45%, which is a picture of a bulletin rather than
    something anybody can read or correct; 87% shows the left-hand
    column legibly with the duty table starting beside it, and the page
    scrolls from there. Set only on arrival (`_zoom == null`), so a size
    the reader chose is not taken off them, and the stage is scrolled to
    its LEFT edge once -- centred, a phone would open in the middle of
    the duty table.

80. **A reading that skips verses comes from the ESV in pieces, and every
    piece is read.** From the operator (2026-11-11): "Isaiah 61:1-4, 8-11"
    was put into the service as verses 1-4. The ESV answers a reference in
    pieces ("Isaiah 61:1–4; Isaiah 61:8–11") with ONE PASSAGE PER PIECE, and
    `app/api/bible-passage` read only `passages[0]`; it now reads them all,
    in order (`esvVerseLines`), a line a verse, the verse numbers showing
    where it skips. The free WEB service already answered such a reference
    whole, and a reading that runs into the next chapter ("Isaiah
    61:10–62:3") was always one piece. Readings saved cut short before the
    fix (four upcoming on 2026-11-11: Zephaniah 1:7, 12-18; Ezekiel 34:11-16,
    20-24; Isaiah 61:1-4, 8-11; John 1:6-8, 19-28) mend themselves: an
    upcoming order opened in the builder checks each reading's words against
    its reference (`_woRefPieces`, `_woReadingGaps`: each piece's first
    verse among the "[n]" numbers; it cannot tell for one piece, a psalm --
    whose numbers `_woScriptureSlides` takes out -- or a numbering that
    matches nothing, and then leaves it alone), fetches again any that lack
    a piece, and puts the passage in only when it is WHOLE
    (`_woReadingWhole`) -- through `_woScriptureSlides`, keeping its title,
    slot, Alleluia and each slide's background by place -- in one
    `_lbdChange` with Undo (`_woMendReadings`, after the roster fill in
    `_woAutoReadings('liturgy')`; once an order a session, and not while
    LCD Projection is in the page, gotcha 35). A past order is a record of
    what was read and is never touched. `tools/reading-pieces-harness.js`
    checks the route and all of it.

81. **A change made on one device reaches a projection already running
    on another, at once.** The operator asked for it (2026-11-11) and,
    asked directly, chose that the words change in front of the
    congregation rather than wait to be advanced past. Four things were
    in the way, and only the first is obvious:
    - `_orderSyncScreenBusy` returned true while PROJECTING, so the one
      state the operator cares about was the one state last-minute
      changes never reached. It no longer asks. The other guards stay --
      a slide being edited here, held unsaved words, an open slide
      editor, the Liturgy Builder -- because those are about not
      destroying words somebody is typing, which is a different thing
      from not interrupting a service.
    - Applying a change redraws the SCHEDULE; nothing re-sent the slide.
      The operator's list would have updated while the wall kept the old
      words -- worse than not updating, because the screen they read from
      would say it was done. `_lcdReproject()` runs after every applied
      delta: it re-sends the SELECTED slide (the one on the wall), does
      nothing when the words have not changed (`_lcdProjected`), and
      nothing when that slide is being typed on HERE.
    - "On air" is NOT `document.fullscreenElement`. The operator
      projects through the Project button's own WINDOW, which leaves
      this page out of fullscreen entirely, so the old guard answered
      "no" during most real services. `_lcdOnAir()` asks about
      `projectionWindow` first (in a try, since a closed cross-origin
      window throws), then fullscreen, then the presenter overlay.
    - The realtime channel (`sb-<orderId>`) was started only by the
      songbook's open paths, so a device sitting in LCD Projection was
      never subscribed. `_orderSyncStart` now starts it too -- an open
      ORDER is the condition; the songbook is one way in -- and every
      save sends `order_touch` from inside `SBQ.saveOrder`, the one
      place every path goes through. A receiver ticks TWICE (now, then
      700ms): a tick must see a difference on two passes before it
      trusts it, since a save is upsert-then-prune, so one nudge alone
      would only ever arm the check. The 4-second poll stays as the
      fallback when the channel is down.
    What a congregation sees is still protected in two ways: the sync
    BANNER still refuses to draw over a projection (`_orderSyncShowBanner`
    keeps its `_orderSyncProjecting()` guard), and the editor's own
    placeholder cannot reach the wall -- `_lcdIsSlideLine` is the one
    test for whether a line of a slide is something a congregation should
    see, called by both the projector (`_lcdSlideText`) and the rail's
    preview, which previously each had their own copy of it.
    Three things blocked this path and only the last was obvious; the
    first two were found after the operator tried it and nothing moved:
    - **The tick never ran.** `#worshipOrderView` is `position: fixed
      !important` in Full Screen and `offsetParent` is NULL for a fixed
      element, so `if (!view || view.offsetParent === null) return;`
      answered "no" for the whole of every projected service, three lines
      into `_orderSyncTick`. It asks `getClientRects().length` now, which
      is 0 only for something not laid out.
    - **A hidden tab did not poll.** Right when nobody is looking, wrong
      when a congregation is. It syncs while anything is on air, through
      `typeof _lcdOnAir === 'function' && _lcdOnAir()` -- a bare call
      would throw every tick if those two script blocks were ever split.
    - **The selected item was deferred** (`selKey && loc.domKey ===
      selKey`), and the selected slide IS the projected slide, so the
      one case the operator cared about was the one case excluded. An
      EDIT to it applies now; a REMOVAL still waits, because a slide
      yanked out from under a projection leaves nothing on the wall.
    A redraw replaces the item's nodes and the selection goes with them,
    so `_orderSyncRememberLive` / `_orderSyncRestoreLive` hold the
    projecting slide across it -- by the item's key and the slide's PLACE
    among that item's slides, since a reading's slides carry no
    `data-slide-idx` (gotcha 60) -- and put it back through
    `selectSlideBox`, because selecting a slide is what projects it.
    `_lcdRailHoldScroll` first, per gotcha 73.
    `tools/live-projection-harness.js` checks it.

82. **The presenter overlay holds its own copy of the slides, and the wall
    is drawn from it.** The third round of "the projection still does not
    change" (2026-11-11). The first two rounds fixed the SCHEDULE and
    checked the schedule; what the room looks at is `#woFullscreenContent`,
    and nothing had ever repainted it. Reproduced in the browser before
    anything was changed, which is what the first two rounds skipped: with
    a doctored `SBQ.loadOrder` standing in for the other device, the
    selected slide in the schedule read "WALL TEST ONE" within one tick
    while the overlay went on showing the previous words for as long as it
    was watched.
    - `_wofsSlides` is a list of **DOM NODES**, captured by
      `_buildWofsSlides()` when Project is pressed. Applying a change takes
      the item's nodes off the page and builds new ones, so the overlay was
      left reading detached markup with the old words on it. That is
      exactly "exit the projection and refresh": `goFullscreen` rebuilds
      the list. `_wofsRefresh()` rebuilds it in place and calls
      `_wofsRender()`, which ends in `selectSlideBox` -- so one path puts
      the words on the operator's screen, the small preview and the
      projection window.
    - It lands on the same **slide**, not the same index: a change from
      another device may add or remove slides above the one being shown.
      `_wofsKeys(list)` (pure) names each entry -- `box:<item>:<n>` for a
      song or liturgy slide, counting that item's own slides as
      `_orderSyncRememberLive` does, since a reading's slides carry no
      `data-slide-idx` (gotcha 60); `ppt:<section>:<n>` for a sermon slide
      -- and the key being shown is looked up in the rebuilt list. The
      slide gone, the place is held rather than throwing the congregation
      back to the top of the service.
    - `_lcdReproject` calls it FIRST. `selectSlideBox` sets `_lcdProjected`,
      and the sync's own restore has already run it, so the
      `text === _lcdProjected` shortcut at the end would return before the
      overlay was ever reached.
    - **`_lcdOnAir` was false while presenting.** It tested `#sbFsOverlay`
      -- the SONGBOOK's book mode, somebody reading a song -- and never
      `#woFullscreenOverlay`, the LCD's own. Measured: overlay shown,
      `document.fullscreenElement` null, `_lcdOnAir()` FALSE. With one
      screen, or with window management not granted, Project falls back to
      that overlay (gotcha 75), and a browser that then refuses fullscreen
      leaves the operator presenting from it windowed -- so the state that
      most needs a last-minute change was the one not counted as being on
      air. `_orderSyncProjecting` carried the same mistake, which would
      have drawn the sync banner across a projected slide.
    - The harness had enshrined it: `check('the presenter overlay counts',
      /sbFsOverlay/.test(onAir), true)`. Two further checks read the
      function's own COMMENTS rather than its code and passed on prose
      mentioning what used to be wrong. A check over source text must
      match a statement (`getElementById('sbFsOverlay')`,
      `text === _lcdProjected`), never a word that a comment may also use.
    `tools/live-projection-harness.js` checks it, running `_wofsKeys`
    itself rather than matching it.

83. **A half-written line waits for the green tick.** The operator,
    2026-11-11, pointing at Done on the phone's key bar: "when the liturgy
    builder is being edited, the changes should take effect after the user
    hits the green tick button to confirm." Once gotcha 81 began applying
    changes to a running projection, every keystroke in the builder was a
    last-minute change -- the builder writes the data as it types (gotcha
    41) and autosaves two seconds later -- so half a line went up in front
    of the congregation.
    - **What is held is the SHARING, never the save.** The words keep
      saving exactly as before, so a phone that locks mid-sentence loses
      nothing. What changes is that the order carries
      `template.lbdTyping = { at, by }`, and a receiving device leaves it
      alone while that mark is fresh.
    - **The mark is written at SAVE TIME** (`_lbdMarkTyping`, called by
      `saveCurrentOrder`) from whether a words field is focused right now,
      not kept as state. Every save while the typing goes on stamps it
      afresh, so it needs no timer to stay alive and no path can leave it
      behind. A words field is `slide` or `content-text` only
      (`_lbdTypingNow`): a section title, a search box or a note is not
      the congregation's words.
    - **Done is a blur.** The tick calls `blur()`, and on a desk clicking
      away does the same, so `_lbdSyncTyping` is the one place that
      notices (`_lbdWasTyping`). It calls `_lbdConfirmTyping`, which saves
      AT ONCE rather than through `autoSaveOrder` -- until that save lands
      every other screen is still holding the words back, so a two-second
      debounce would be two seconds of the wall being wrong on purpose.
    - **The receiver asks before the diff** (`_lbdTypingHeld`, pure), so
      there is no banner either and `_orderSyncSeen` stays where it was:
      the first tick after Done sees the whole change at once. A mark
      older than `LBD_TYPING_HOLD` (3 minutes) is let go, or a liturgist
      called away from an open field would freeze the order for everybody;
      a device never holds for its own `_edClientId`.
    `tools/live-projection-harness.js` checks it, running `_lbdTypingHeld`
    rather than matching it.

84. **The LCD projects `slides`, and the Songbook's editors never rebuilt
    them.** The operator, 2026-11-11: "editing the lyrics from the songbook
    doesn't change the LCD." Measured before anything was changed, on a
    real order of 64 song slides: the edit pad's save returned success, the
    words were stored -- and the schedule's slide boxes still read the old
    text, and the save payload's `slides[0].content` with them. The lyric
    fields and `slides` are separate (the same split that let junk survive
    two rounds of lyric tidying), so the words changed everywhere except
    the one place a congregation reads them.
    - `refreshSongSlidesInOrder` already did the job and was called by the
      old inline page editor, the LCD's own editor and the lyrics
      importer. `_sbSetCopyWords` -- the funnel for the edit pad, the
      notepad (gotcha 65) and the few-lines transpose bar -- simply never
      called it. One call fixes all three.
    - **The chord lines must not go with them.** The pad is the Lyrics AND
      Chords editor, so its text carries them, and `_sbSetCopyWords` puts
      that text in `song.lyrics` as well as `customLyrics`. The slides are
      built from `_sbProjectionWords(lyrics)`, which drops chord lines and
      keeps everything else -- blank lines above all, since
      `parseLyricsIntoSlides` breaks on them. It goes through the GLOBAL
      `isChordLineGlobal`, which knows "Am" is also the word "am" ("the
      Great I Am", "Am I not still the same"); the two module-local
      `sbIsChordLine` copies do not.
    - `refreshSongSlidesInOrder` overwrites `song.lyrics`, which here is
      the Songbook's own words, chords and all -- hence
      `opts.keepLyrics`, which is what lets the projected words and the
      sung words differ on purpose in this one place.
    - It also took the newly parsed `header` and dropped whatever was
      there, so a heading the operator typed on a slide (gotcha 73) was
      lost on every re-split. The song's own `[Verse 1]` marker still
      wins; a slide the parse gives no header keeps the one it had, by
      position, exactly as its background is kept.
    `tools/live-projection-harness.js` checks it, running
    `_sbProjectionWords` over the real `isChordLineGlobal` chain rather
    than matching its source.

85. **A section is dragged by its heading, on a phone too, and the numbers
    follow it as it goes.** From the operator (2026-11-11), on a phone
    screenshot of the builder: "Allow the user to drag and drop sections to
    rearrange, make sure the numbering follows order too". The page's
    headings could be dragged only by their grip, and the phone hid the grip
    with the move arrows, so on a phone a section moved only through its
    menu, one place a press.
    - **What picks one up** (`_lbdOnPointerDown`): the grip, which a phone
      now shows (26 x 44px), or the NUMBER (`.lbw-h-num`), at once -- both
      `touch-action: none`, so a finger on them drags and never scrolls. The
      mouse, from anywhere on a heading that is not a button or the name
      (`_lbdHeadFree`). A finger anywhere else on a heading HOLDS it for
      `_LBD_HOLD_MS` (380) first: one that moves more than 8px before then is
      scrolling and is let go (`_lbdDragEnd(false)`), and the page scrolls as
      it always did; held, the heading lifts (`is-lifted`, a short vibrate),
      and one held and let go WITHOUT moving opens the section's menu, which a
      long press on Android always did -- the browser's own `contextmenu` is
      held off while a heading is held. The name is never a handle: a tap
      there types.
    - **The page does not scroll under a held finger** because each heading
      carries a BLOCKING `touchmove` listener (`_lbdBindHeads`, after every
      `lbdRender`), which cancels the move once the heading is lifted. It has
      to be there before the touch starts -- Chrome decides at `touchstart`
      whether a touch may be cancelled at all -- and it is on the headings
      only, never the whole builder, so a swipe anywhere else stays a
      compositor scroll. A `touchend` listener eats the click a hold or a drag
      would otherwise make on whatever is under the finger after the redraw
      (`_lbdHeldUpAt`).
    - **While a section is dragged the page is its headings** (`.lbw-page.is-sorting`
      hides each body and margin), so on a phone the whole order
      is one screen and not thirteen; the heading held is kept where it was
      on the screen (`scrollBy` by how far it moved). The section MOVES among
      the others as it goes (`_lbdDragPlace`: before the first other heading
      whose middle is below the finger, `_lbdDropSlot`, counted on the rows as
      they now stand, which keeps it still until the finger passes a
      neighbour's middle -- tested with headings of different heights), and
      every number is written again in the order on the screen
      (`_lbdDragNumber`), the ghost's too: the numbers seen are the ones the
      drop gives. The held one is a dashed slot. The outline's lines do the
      same, numbered whether a find hides them or not.
    - **The drop** (`_lbdDragEnd(true)`) is `_lbdMoveSectionTo` -- before the
      heading after it, or after the one before it when it is last -- one
      `_lbdChange`, one Undo; it now returns whether anything moved, and the
      move puts the songs back in service order (`_lbdSortSongsByService`, in
      `lbdMoveSection` too: the playlist and the share read the songs as
      stored, while the Songbook sorts them itself). The page unfolds with the
      heading where it was let go, and it glows. Not `_lbdReveal`: that keeps
      the whole SECTION in view, and centring a section longer than the
      screen threw the heading off the top of it. A drop where it started,
      Escape, or a `pointercancel` changes nothing and draws the page as it
      was. No redraw lands mid-drag (`lbdRender` and `_lbdRenderNavPane` wait
      while `_lbdPD.on`): it would take the rows out from under the finger.
    `tools/builder-section-drag-harness.js` checks it.

86. **The song view: hold the words to draw, double-tap them to edit, and
    the editor looks like the song view.** From the operator (2026-11-11),
    on a marked-up screenshot: "Hold 2 sec to draw", "Double tap to edit",
    the Type chip crossed out for Edit, and then: "I want the edit pad to
    appear and it will highlight and direct (scroll to the part) where the
    user wants to edit", and the editing window to "look exactly like how
    we see in the songbook but make it editable". Book Mode keeps its own
    gestures -- a double-tap draws, holding types (asked: "Leave Book Mode
    as is").
    - **The gestures** are on `#sbmRoot` (`_sbmDblBind`), over any card of
      words (`_sbmDblCard`). A press starts a hold (`_sbmHoldStart`): a ring
      round the finger at `_SBM_HOLD_RING_MS` (450), the pen at
      `_SBM_HOLD_DRAW_MS` (2000, `_sbmHoldFire` -> `_sbmHoldDraw` ->
      `sbmDraw(true)`, "Who's drawing?" first as ever). Moving more than
      10px lets it go (a scroll, or a mouse selecting). A hold that fired or
      picked returns true from `_sbmHoldEnd`, so letting go is not counted
      as a tap. A double-click, or two touch taps within 350ms and 32px,
      calls `_sbmDblEdit`: a lyrics card -> `sbmEdit(_sbmTapLine(...))`, the
      line by its block's `l:<i>` anchor and the column by
      `caretRangeFromPoint`; the choir score -> `sbmEditParts(anchor)`, the
      moment's `s:` anchor; a medley's following card -> that song's editor.
    - **A touch screen gives up the phone's own long-press selection on the
      words** (`user-select: none` and `-webkit-touch-callout: none` under
      `(hover: none) and (pointer: coarse)`). A phone takes a held finger
      over after about half a second to select text, and a 2-second hold
      could not be timed while it did. "Move only these lines" (the
      `#sbmXpSel` bar) relied on that selection, so a finger held past the
      ring and let go before the pen PICKS the line it is on
      (`_sbmXpPick`: a chord line with its words, `_sbmXpPairOf`); a second
      line held takes in the lines between (`_sbmXpPickJoin`), into the
      bar's own state (`_sbmXp`). The hint over the key says so on a touch
      screen (`_sbmTouchUI`). A mouse still drags to select.
    - **Edit replaces Type** beside Draw (`_sbmEditChip` -> `WO.sbmEdit()`).
      `sbmType` and its chip are gone; the notepad engine stays for Book
      Mode (gotcha 65).
    - **The editor from the Songbook** (`sbOpenLyricsEditor`, the song
      form's editor borrowed) gets `lyrics-editor-modal--sb`: a white card,
      each section its gold tag (`#d4a853` border, `#7f5d20`, Georgia,
      uppercase), chords `#04756f` bold over `#000` bold words, 18px (15px
      on a phone), in the songbook's chord-grid face (`_sbmFontGrid()`), a
      blank line a short gap (`editor-empty-line`, which
      `onRichEditorInput` takes off a blank line typed into). The slide
      preview and the font / size / B / I / U controls are hidden from it --
      those controls only ever styled the hidden textarea. The song form's
      editor is the plain one again (`openLyricsEditor` takes the class and
      the face off). It shows the words **in the key sung**
      (`_sbLyrShown`), says so in its title, and the save puts them back in
      the copy's own key with the notepad's rule (`_sbNpMap` in
      `sbSaveLyricsFromModal`): every line it showed as it was stored, a
      chord line typed or changed moved back by the steps.
    - **Opened at the line**: `_sbLyrLineFor` maps the card's line to the
      editor's (the same index when the card has one block a line of the
      words, else the same words nearest), and `_sbLyrGoTo` puts the cursor
      there at the column, scrolls the line to the middle of the pad and
      lights it with its chords or words (`lyr-hit`, about 3.5s). The choir
      editor finds the moment in the lines it was BUILT from -- a song with
      no parts yet is shown, and seeded, from its words, so stored rows
      alone found nothing -- opens its section, scrolls to it and lights it
      through its own markup (`ed.hit`), so a repaint keeps the light.
    - Testing in the hidden browser pane: `elementFromPoint` lands on
      `#sbmRoot`, so dispatch on the line element itself; and a hold left
      running while a screenshot is taken reaches its 2 seconds.
    `tools/songbook-hold-edit-harness.js` checks it.

87. **A phone's choir label sits above its line, and each moment is boxed.** From the operator
    (2026-11-11), on two phone screenshots of the choir score -- "ALL",
    "MELODY", "1ST PART" floated in at the start of their lines, and the
    words beside them wrapping early ("Is there room in your / heart"):
    "I want the badges to sit above the lyric line". On a phone
    (`#sbmRoot:not(.sbm--wide)`) `.vl-who` is a block the width of its name
    (`fit-content`, 44px at least, never under the recorder), on a 30px row
    of its own: 18px with 6px above and below. The recorder rides on that
    row (`top: 0`), so the words under a label keep no room for it
    (`::before { content: none }`) and have the whole width; a chord
    riding on the first line gets its band between the label and the words
    (`.vl-ln--inl:not(.vl-ln--same)`: the padding moves from the line to the
    body). A line that carries on the same part has no label
    (`vl-ln--same`), so it is as it was: the recorder beside its first line
    and the float making room for it. Every line starts clear of the 3px
    teal bar that marks a line with takes (`vl-ln--has-take`) -- 10px in
    on a phone, 9px on a desk -- where the label and words used to sit on
    it (the operator: "a small gap between the green line and the text").
    **Each numbered moment is boxed** (asked: each moment, not each whole
    section): `.vl-sys > .vl-sys-lines` has a 1px `#1f2937` border, radius
    8px, a Sing together group's round its soft panel with the badge on
    its top edge; the moment's number (`.vl-no`) moves down by the border
    and the room inside it (10px, or 13px beside a Sing together group).
    The desk keeps its label column. `_sbmEvenRows` now finds every
    labelled system stacked, which changes nothing on a phone, where the
    lines are not flex. `tools/choir-chord-sheet-harness.js` checks it.

88. **Offline is READ-ONLY, the shell is network-first, and "offline" means a
    read actually failed.** From the operator (2026-11-11): "can you establish
    a way to work offline, in the event the internet is down, especially half
    way through the service". Scope, confirmed with them: survive a dropout
    AND pre-download a service; the LCD console and the Songbook.
    - **There was no service worker at all.** `pwa-shell/sw.js` is for a
      retired GitHub Pages deployment (`BASE = '/LHC-Worship-App'`) and is
      never served. `/` is a DYNAMIC Next route (`app/route.ts`) with no
      Cache-Control, so the browser kept nothing, and boot needs four
      render-blocking third-party resources. One refresh mid-service was a
      blank screen. `public/sw.js` is the new one.
    - **A worker that serves a stale app is worse than no worker.** The shell
      is one 7.3 MB file that redeploys on every push, so it is NETWORK-FIRST
      with a 3s fallback; the cache is only reached when the network does not
      answer. Measured: changing the served bytes and reloading gave the new
      bytes AND refreshed the cache. Immutables (versioned CDN files, Storage
      objects whose paths carry a timestamp) are cache-first -- but never a
      practice take, and never a byte range (gotcha 165).
    - **The routing decision is one pure function**, `_swRoute(url, method,
      isNavigate, origin)`, lifted out of `sw.js` and RUN by the harness --
      a wrong answer here is silent and only shows on a Sunday. Every
      navigation is the shell whatever the query string (a deep link must open
      the same cached document); `/api/*` is never cached (bible-passage is a
      live lookup); Storage is matched on the `/storage/v1/object/public/`
      PREFIX, never the bucket, which contains a space and appears both
      encoded and plain; **no non-GET verb is ever routed to a cache**.
    - **A captive portal answers a REST read with 200 and an HTML login page.**
      Cached, that becomes "the order" until the cache is cleared, and it
      would survive the network coming back. So `_looksRight` requires JSON
      for `data` and HTML for `shell` before a response is kept OR served, and
      a non-ok answer falls back to what is cached (proved end to end: the
      network said 401, the worker served the cached 200).
    - **NO WRITE QUEUE, deliberately.** `SBQ.saveOrder` upserts the payload and
      then PRUNES every row the payload does not contain, and its three rails
      (`_knownItems`, `_lastWritten`, `allowClearTypes`) live in page memory and
      are derived from what this screen has drawn. A stored payload replayed
      later is detached from all three, so it would re-assert deletion
      authority the client no longer has -- the 9:58 snapshot deleting the four
      slides somebody added at 10:04. Offline refuses writes and says so.
      A practice TAKE is the one exception, and not through the worker:
      one new file and one new row under a path chosen when it was sung, so
      sending it late is the ordinary save made later (gotcha 166).
    - **`Index.html:249` used to throw with no network.**
      `window.supabase.createClient(...)` was bare, so with the library absent
      it took the rest of that 575-line block with it -- the URL-param
      deep-link reader and the `window.google` shim included. An offline load
      therefore lost `?order=`, `?view=`, `?song=`, `?playlist=` and every Web
      Share Target arrival, silently. Guarded now; everything downstream
      already copes with no client.
    - **`navigator.onLine` is the wrong question.** It answers "is there a
      network interface", so on church Wi-Fi with a dead uplink it says true.
      `window.LHC_Net` (the FIRST script, before the supabase-js tag, so the
      library captures its `fetch` wrapper) watches what happens to Supabase
      GETs: `reachable()` is null until one has been tried, `offline()` is true
      only when one has failed or the device says it has no network. Writes are
      never counted -- a write the phone-view guard refuses is not a dead
      uplink. The banner reads that, and says WHICH it is: "running from the
      copy of this service you downloaded" or "cannot reach the database". It
      is z-index 9998, under the presenter overlay's 10000, so it can never
      appear on a screen the congregation sees.
    - **A failed silent autosave used to blank the indicator.** Every LCD edit
      goes through `saveCurrentOrder(true)`, and both failure paths ended in
      `_soSetSaveStatus('')` -- indistinguishable from "nothing to save". There
      is a `failed` state now ("Not saved"), and it stands until a save
      succeeds.
    - **"Download for Sunday"** (`LHC_Offline`, the order card's `...` menu)
      REPLAYS THE APP'S OWN READS -- `SBQ.loadOrder`, `SBQ_PROJECTION.load` /
      `loadMedia`, `SBQ_SONGS.getAll`, `SBQ_VOICE_LINES.forSong`, and the
      `song_marks` / `song_recordings` queries copied query for query -- so the
      worker caches each response keyed exactly as the live request will ask
      for it. Then it walks the loaded JSON for Storage URLs (`urlsIn`, pure)
      and posts them to the worker, which files each in the cache `_swRoute`
      would READ it from. It walks rather than naming fields because
      backgrounds, sermon pages, inbox files and attachments hold their
      addresses in different shapes and those shapes move. **The library song
      id on a stored row is `sourceId`** -- measured: a song row's own id is
      `wo-song-<ts>-<rand>` and neither `content` nor `customizations` carries
      the song. Written the other way round first, the download said "0 songs
      in this service" and fetched no parts, drawings or takes while looking
      like it had worked. Practice recordings are NOT downloaded (tens of MB,
      and rehearsal rather than service); the sheet says so.
    - **The reconnect faults.** A dropped `ed-lock-*` channel stayed dropped --
      `_edEnsureChannel` returns early while the order id is unchanged -- so
      locks failed OPEN for the rest of the service with nobody told.
      `_edRebuildLockChannels` must NOT go through `_edTeardownLocks`, which
      broadcasts `ed_unlock` for everything we hold; it drops the dead channel
      objects, keeps `_edMyLocks`, and the new SUBSCRIBED re-asserts them.
    - **A background that will not load projects black**, hooked on the
      element (`_lcdBgBlackOnFail`; the popup probes its `background-image`
      with an `Image()`, which has an error event where CSS has none). The
      version tried first -- "a remote url is unresolvable while the health
      flag says we are offline" -- is WRONG the moment the worker has the file
      cached: it would blank a background that works.
    - Known limits, stated rather than discovered: realtime cannot work
      offline (a worker cannot intercept a websocket), `pdf.worker.min.js` is a
      cross-origin worker so PDF/PPTX import stays online-only, and the shell
      alone is 7.3 MB.
    - **A WORKER DOING ITS JOB MAKES THE BANNER LIE** (2026-11-13, found by
      running the app with every Supabase read failing: it worked perfectly
      off the cache and `LHC_Net.reachable()` was still TRUE, so nothing was
      ever said). Two causes. A RESOLVED promise is not success -- a 401, a
      500 and a captive portal's login page all resolve, and `mark(true)` ran
      on every one. And the worker answers from the CACHE, which also
      resolves, so the better offline worked the more certainly the banner
      stayed hidden. `_networkFirst` now stamps a cache-served answer
      `X-LHC-From-Cache` (`_fromCache`, never on an opaque response: no
      readable headers, and a `new Response` built from one is broken), and
      `judge(res)` reads it: from cache -> false, `res.ok` -> true, 5xx ->
      false, any other 4xx -> unchanged, because the server answering us
      means the uplink is fine. `LHC_Net` also watches `/rest/v1/` only: a
      Storage picture served from cache says nothing about the database.
      The banner follows the ORDER too -- `LHC_Offline.here()` fires
      `lhc:offline-here`, since the banner is drawn at boot, long before an
      order is opened, and without it the harsh wording stayed up over a
      service that was in fact fully downloaded.
    - **The next service keeps itself downloaded.** Offline readiness used to
      depend on somebody pressing Download for Sunday on the right device
      before the internet went -- a thing to remember on a Saturday, and the
      one Sunday it is forgotten is the Sunday it matters. `_woAutoOffline`
      (the WO module, because only it knows which service is next) picks the
      SOONEST upcoming order -- not the most recently edited, and never a
      songbook's `standalone_` pseudo-order -- and hands it to
      `LHC_Offline.warm`, which is `download` with no sheet, no toast and a
      console line for a failure: the operator did not ask for it and must
      not be nagged by it. It refuses on the switch being off
      (`lhc_offline_auto`, offered in the sheet, default on), Data Saver or a
      2g connection, a download the operator started, `WARM_EVERY` (20h) per
      order, and a worker not yet running. Armed 20s after the background
      orders preload, retried up to five times at 15s while the worker is
      still installing -- `silentPreloadOrders` runs ONCE, so without the
      retry the very first visit, the one that should prepare the device,
      would skip. **A switch that is ON and doing nothing is worse than one
      that is off**, so the sheet says when this device will not download it
      by itself (`_connRefuses`, shared with `_warmSkip` so the reason shown
      and the reason acted on are one decision): "Data Saver is on, so this
      device will not download it on its own. Use Download now when you are
      on Wi-Fi." Shown only while the switch is on, and the sheet is redrawn
      when it changes — a line explaining why nothing happens automatically
      is nonsense beside a switch that is off. `_woOrderWhen` is split out of `_woOrderIsUpcoming`, which
      worked the date out and threw it away; sorting needs it.
    - **The bar CLOSES, per outage** (the operator, 2026-11-13, having tested
      a real phone with the data plan and Wi-Fi both off: everything worked,
      and the bar — fixed at the top — sat over the controls above the header
      for the whole service). The close is the full height of the bar and
      40px wide, a real target on a phone; the message keeps clear of it.
      Dismissal is keyed on `LHC_Net.since()` (`_offSeenAt`), which moves on every
      change of state, so going offline again — or coming back — says so
      again. Nothing is said about being back until we have been away
      (`_offWasOff`).
    - **Coming back offers a REFRESH, and saves first.** A reload is what
      picks up what other devices did during the outage — the songs, the
      roster, the orders list — so the bar turns green and offers it rather
      than leaving an hour-old screen that looks perfectly normal. But
      everything typed during the outage failed to save, so `_offRefresh`
      is a SAVE and then a reload: it reloads at once when
      `WO.unsavedWork()` is false, otherwise saves and waits, and after five
      seconds with the save still not landed it says "Your changes still have
      not saved. Refreshing now would lose them." with a Refresh anyway —
      never a silent reload over somebody's work. `unsavedWork` counts
      'pending' (a save waiting on its debounce) as well as 'failed'.
    - **The internet coming back saves what the outage held**, by itself
      (the `lhc:net` listener beside `saveImmediately`), at most once per
      reconnect. Offline every save failed and said so, but nothing retried,
      so a liturgist's edits sat in memory until somebody pressed Save.
    - **A failed save no longer marks the network down**, and the reason is
      worth keeping. It used to — "a save that threw is almost always the
      uplink" — but that conflates "this write failed" with "we cannot reach
      the database", and once the retry above existed the two made a LOOP:
      the retry fails, marks us offline, the next read succeeds and marks us
      online, which fires the retry again. Measured in the browser with
      writes refused: `LHC_Net.reachable()` oscillated and the banner would
      not settle. Reads answer the question on their own, the offline case
      included (the worker stamps what it served from cache). A write that
      fails for its own reasons — a lock, a refusal, a bad row — says so in
      the indicator and leaves the banner alone.
    `tools/offline-service-harness.js` checks it, running `_swRoute` and
    `urlsIn` themselves rather than matching their source. Testing a dead
    REMOTE host without touching the machine's hosts file: serve the app on
    the SAME origin with a broken anon key, so every Supabase read is
    answered 401 -- the worker's "answer I cannot use" branch is the same one
    a dead uplink takes. Warm the cache through the normal preview server
    first; note its write guard makes `localStorage` writes memory-only
    (gotcha 33), so the download RECORD does not persist across that swap
    even though the caches do.

89. **Set up choir parts reaches the medley and everyone, and a song has
    one set of chords.** From the operator (2026-11-11), on a screenshot of
    "No choir parts yet ... Set up choir parts": "if one user hits on the Set
    Up Choir Parts then everyone will have the choir parts already"; "in a
    medley, when that button is hit, then all the songs in the medley will
    be choir part as well"; "direct all users to choir part after it's
    creation"; and musicians who change chords in Chords + Lyrics want "the
    choir part and other view" to show them.
    - **Set up** (`sbmChoirStart`) takes the song in front and every other
      song of its medley that has words and no parts
      (`_sbmChoirStartTargets`, over `_woMedleys`), one after the other
      (`_sbmChoirSetUp`: the edit hold, `_sbVoiceWrite` with `onlyIfEmpty`,
      a song set up elsewhere meanwhile counted as done; a song somebody is
      editing is left and named). Then every copy of those songs in the book
      is shown in Choir (`_sbmChoirShow`: `choirView = 'choir'`), saved for
      everyone -- `sbAutoSave` for a service's book, `_sbPersistChoirViews`
      for a standalone one, ONE read and one write for all the songs (the
      single-song `_sbPersistChoirView` called three times would write the
      book back over itself) -- and announced.
    - **Every open copy gets them at once.** A `choir` broadcast on the
      book's live channel (`sbm-live-<key>`, gotcha 173; `_sbmChoirAnnounce`)
      makes every other device read the new parts (`_sbmChoirArrived`:
      `voiceLayout`, the prefetch flags cleared, `forSong`), show those songs
      in Choir and say so when it is the song in front, then take what it
      sees as seen. A device that missed the broadcast finds the parts on
      its 30-second check: the fingerprint now carries which songs have
      parts (`parts`, from the same read as the lines' hash), and songs that
      have them now and had none (`_sbmPartsArrived`, pure) go through the
      same arrival, with no banner -- the lines and songs hashes adopted.
      Someone opening the book later gets them from the database, in Choir.
    - **One set of chords.** A choir score has no chords of its own: each
      moment takes its from the lyrics it is given (`chordIndex` /
      `chordFor`). `_sbChoirBodyHtml` gave it the LIBRARY song's lyrics while
      Chords + Lyrics shows and edits the book's copy, so a chord changed
      there never reached Choir. Both now read `_sbChoirChordWords(song)`:
      the copy's own words when it has them, else the song's. Every chord
      written from the choir side goes into those same words
      (`_sbChoirChordSave`: `_sbSetCopyWords` for a copy with words of its
      own, else `SBQ_SONGS.updateLyrics` as before) -- the Overview pad and
      Edit Parts (`_sbmPadSaveChords(base, rows, chords, sid)`), Book Mode's
      choir notepad and its Undo, and the printed page's chord row, whose
      `lyricAt` counts lines in the words its page was drawn from
      (`lhcVoiceEdit.bind(..., { chordWords })`, read in `editChord`): a
      write to the library's lyrics with a copy's line numbers would put the
      chord on the wrong line. The song library's own Choir parts tab keeps
      the library song's lyrics.
    `tools/songbook-choir-setup-harness.js` checks it.

90. **A chord written with the MUSIC SHARP SIGN is still a chord, and the
    Add Song editor reads like the Songbook and previews like the LCD.**
    The operator, 2026-11-12, circling two lines in the Lyrics & Chords
    editor that had not gone gold: `A/C♯  -  D  -  E` and `F♯m`.
    - **It was the character, not the dashes.** Measured with the real
      detector before changing anything: `F#m D A E` chord 4/4,
      `A/C#  -  D  -  E` chord 3/5 (the dashes never mattered),
      `A/C♯  -  D  -  E` PLAIN 2/5, `F♯m` PLAIN 0/1. U+266F is what a
      phone keyboard, Word and some chord sites give; `CHORD_TOKEN_RE`
      only ever knew ASCII `#`. One song can carry both, which is why one
      line of it was gold and the next was not.
    - **A worse bug sat behind it.** `transposeChord` matches
      `/^([A-G][#b]?)/`, so `F♯m` gave the root `F` and the suffix
      `♯m` -- up a semitone that is `G♯m`, a semitone sharp of the
      truth, silently. Fixing detection alone would have turned a chord
      nobody could adjust into one that adjusts WRONGLY in front of a
      band. So both read through `lhcChordAscii` (♯ -> #, ♭ -> b):
      `isChordToken` for detection, `transposeChord` and `transposeLine`
      for the move. Anything new that parses a chord uses it too.
    - **The pad.** The Songbook's look already existed as
      `.lyrics-editor-modal--sb`, but that class did two jobs -- the look
      AND hiding the preview -- so the song form could not have the first
      without losing the second. Split: `--sheet` is the look (white
      sheet, teal chords, black bold words) and every way in takes it;
      `--sb` keeps the hiding and stays the Songbook's.
    - **The preview.** It had its OWN paragraph splitter while the wall is
      cut by `parseLyricsIntoSlides`, so the form could promise a shape
      the service would not keep. It now asks `WO.parseLyricsIntoSlides`
      for the slides and `WO.projectionHtml` for the words -- both newly
      exported -- so it drops chord lines and bracketed headers, strips
      parentheticals like "(2x)" the congregation never sees, and keeps
      the spacing. Measured: the preview's HTML came back byte-identical
      to `WO.projectionHtml` for the same slide. The markup is the LCD's
      (`.wo-preview-content` / `.wo-preview-inner`), with `max-width:
      100%` and `overflow-wrap` so a long word wraps rather than running
      off (gotcha 75). A heading is NEVER projected (gotcha 73), so it is
      emitted above the screen, not inside it -- and `.slide-header` is
      `display: none` there by an older request of the operator's, which
      is left alone.
    `tools/lyrics-editor-harness.js` checks it, running the real chord
    chain rather than matching its source.

91. **Choir parts are edited on the choir pad, written as the choir view
    reads, and a part's name in brackets holds until the next one.** From
    the operator (2026-11-12), on screenshots of Edit Parts (crossed out),
    Overview Edit and the choir view: "abolish this page for the editing of
    the choir parts. Rather it should go straight to the editing pad (just
    like the lyrics, chords mode)", the pad to "look just like how the
    songbook for choir view looks like", parts "added (e.g. Harmony 1, Men,
    Women, etc.) by writing it in brackets", and lines "just below each
    other" with "no gap in between" sing together, a gap sings separately.
    - **Every Songbook way in opens the pad**: the Edit tile and chip in
      Choir (`sbmEditParts` -> `_sbOverviewOpen`), a double-tap on the score
      (at the moment, by its `s:` anchor), a section's pen (at the section),
      More > Edit the choir parts, the printed page's Edit parts
      (`sbEditChoirParts` -> `sbOverviewFor`) and the lyrics editor's choir
      redirect. The tile says Edit, not Edit Parts. The structured editor
      (`_sbmEdOpen`) is still there, reached only from the song LIBRARY's
      Choir parts tab (its Structured button, `sbOpenPartsDialog`); its
      pen-per-section Overview and Sing together / Take turns ticks are
      not in the pad.
    - **The format** (`_sbCpText` writes it, `_sbCpRead` reads it, and the
      save reads with the same `_sbCpRead` through `_sbmPadSaveSong`'s
      `opts.read`): a section's name in brackets; a PART's name in brackets
      on a line of its own, above its chords and words, where the view puts
      its chip; the chords on the line over the words; `~` for a held note;
      a blank line between moments. A part's name holds for the lines under
      it -- across blank lines -- until another name or a new section, which
      starts with everyone; so the pad names a part only where it takes
      over, as the view shows its chip (`vl-ln--same`). "Women:" alone on a
      line is a part's name too, and "Men: words" at the start of a line
      names that line only. Lines that touch are one moment -- two parts
      there sing together -- and one part on two touching lines is two
      moments, one after the other (the parser's own rule).
    - **Part or section** (`_sbCpPartName`): All / Women / Men and their
      shorthands, a name in `_PART_NAMES` (Harmony 1, Soprano, Lead...), a
      part the song or the text already has, and `[name]:` are parts; a
      name with a section's word in it (`_SB_CP_SEC`: verse, chorus,
      bridge, tag, ending...) or one of the song's own sections is a
      section; ANY OTHER NAME IS A NEW PART -- that is what "by writing it
      in brackets" asks. A section whose name would read as a part is
      written `[Section: Choir]`. The pad paints every line as it is read,
      so a name taken the wrong way is seen at once.
    - **The look** is the view's: one block a line (contenteditable, the
      Book Mode notepad's engine -- `_sbChNpFlat`, `_sbNpLines`), each line
      classed by what it is (`is-sec` the view's green pill, `is-part` a
      chip in the part's colour, `is-chord` teal, words black), and each
      moment boxed like the view's (1px `#1f2937`, radius 8), purple bar,
      tint and "Sing together" when its parts sing at once. **The boxes are
      a layer BEHIND the editable text** (`.sbm-cp__boxes`, laid out from
      the lines' offsets by `_sbCpPaint`, again on a resize): nothing in the
      editable is anything but the text, and nothing is rebuilt while a
      word is being composed (`compositionstart`).
    - **The chords are in the key sung** and go back by `_sbChNpChords`. A
      moment's chords are read from over its LEAD line only
      (`V.leadLine`, what `_sbmPadSaveChords` matches by); a chord line over
      another line of a moment is marked `lead: false` and left out of the
      save (`_sbCpChordsToSave`) -- quietly when it is as it was shown (two
      moments joined into one keep their second chord line on the page),
      reported as having nowhere to sit when it was typed.
    - **The toolbar** works on the line model, not the DOM: Sung by
      (`_sbCpSetPart`: the lines highlighted, the cursor's line, or every
      line under a part's own name; the lines after keep who they were, by
      writing the text again through `_sbCpNormal`), + New part (asks a
      name, any name), ~ Hold, + Chords, + Verse / Chorus... (after the
      section the cursor is in). `_sbmPadKey` leaves keys alone that are
      typed into anything outside the pad (the New part question).
    - **A medley's following song** opens ITS editor on a double-tap, at the
      place, without becoming the song in front: its choir pad at the moment
      (`_sbmDblEdit`: `_sbOverviewOpen(<its base>, <its id>, ..., anchor)`),
      or its words' editor at the line (`sbOpenLyricsEditor` with
      `_sbmTapLine`, which stamps the card's anchors first -- a card whose
      drawings had not loaded had none).
    - **Closing with changes not saved asks by a TOAST, not the browser's
      box** (the operator, 2026-11-12, on a screenshot of "Discard your
      changes?": "design toast for discard save"). `_sbmAskUnsaved` --
      from the foot of the screen, over the pad (z-index 10004), the amber
      edge of the songbook's warnings: Keep editing (focused; Esc and a tap
      elsewhere do the same), Discard, Save. It resolves 'keep' | 'discard' |
      'save'; asked again while up it nudges. The pad (`sbmPadCancel`) and the
      library's parts editor (`sbmEdCancel`) both use it; while it is up their
      key handlers stand down, and closing the editor takes it down
      (`_sbmUnsavedDrop`).
    - **Chords are saved by MOMENT** (review, 2026-11-12). Each chord line
      the pad reads carries `m`, its moment in the text being saved, and
      `_sbmPadSaveChords` matches the pad's chords to the saved groups by
      `g.sortOrder` (other editors still match by words): by words, a chord
      line deleted was simply not written ("Arrangement saved", the chord
      still there) and a refrain sung three times shifted its chords one
      moment along. `_sbCpChordsToSave` pairs each typed line with a shown
      one -- same words and chords, then same chords (words edited: the
      STORED line exactly, never moved back through the key, which rewrote
      F#m as Gbm), then same words (chords edited: moved back by the steps)
      -- and a shown line left unpaired is `drop`ped: the moment with those
      words whose chords are still the ones shown loses them, so a line
      nobody saw is never taken.
    - + Chords goes to the moment's lead line, and never puts an empty line
      INSIDE a moment (that is a gap, and parted lines sung together): when
      the lead is not the moment's first line it says so instead.
    - The save reads with the pad's live part names (`_sbmPad.parts`), so a
      part made with + New part whose name holds a section's word ("Kids
      Chorus") is not saved as a section; `[B]` is everyone, as `B:` is.
    - A save whose parts were kept and whose chords failed can be tried
      again: `_sbmPadSaveSong`'s `onLines` moves the pad's signature on.
    - The toolbar keeps the cursor in the pad (`pointerdown`/`mousedown`
      prevented on its buttons, as the notepad's bar does) and acts only
      where the cursor is -- never the first line by default; opening the
      pad lets the song's hold go whatever goes wrong; Esc while a word is
      being composed is the keyboard's.
    - `parseVoiceText` takes a section as ONE bracket alone on its line
      (`[^\[\]]+`): "[Melody] [ad lib]" is the Melody singing "[ad lib]",
      not a section called "Melody] [ad lib" that took every line after it.
    `tools/songbook-choir-pad-harness.js` checks it, running the reader and
    writer on real arrangements through the real parser.

92. **The Edit Song form writes only the columns it owns, and the songbook
    paths that build a whole order or book keep everything a save writes.**
    From a review of the Songbook and its links (2026-11-12):
    - `saveEditSong` used `SBQ_SONGS.update` -- the full row through
      `songToRow` -- and the form never knew `voice_layout`, `use_count`,
      `last_used`, `date_added` or `last_edited`, so every Save blanked them:
      a choir song lost its parts flag to a link fixed in the form, and the
      Songbook then offered Set up choir parts over the real arrangement. On
      2026-11-12 no flag had been lost yet, but 81 of 82 songs had no dates
      and every use count was 0. It now goes through `SBQ_SONGS.updateForm`:
      `FORM_COLUMNS` and nothing else, `last_edited` stamped, and
      `display_style` read FRESH and only the `APPEARANCE_KEYS` laid over it
      (`withAppearance`), so the Songbook's instrument names and part colours
      survive. `_sfApplyAppearance` merges the same way, and a new song is
      dated (`saveNewSong`). `update()` is left for anything that truly means
      the whole row; nothing calls it now.
    - A standalone songbook's full save writes each song's `choirView`
      (gotcha 16): without it every close put everyone back on Choir, which
      undid Set up choir parts' "everyone goes to Choir" for those books.
    - The shared-link Songbook (`openSongbookByOrderId`: Home chips, the
      Songbooks tab, `?sb=order-` links, Refresh) built `currentOrderData`
      but left `window.serviceSectionItems` and `currentOrderType` as the
      order opened before. A save made away from the LCD collects liturgy,
      readings and text from `serviceSectionItems`, so the previous order's
      were saved into this one (moving their rows, by id) and this one's
      pruned. It now builds them as a full load does (`_absorbOrderItem` into
      a scratch, `allItems`, `SBQ._noteKnownItems`), sets the type, and --
      for a DIFFERENT order only -- takes the editor over as a standalone
      book does (gotcha 49). The same order is left alone: Refresh while the
      LCD projects must not take the schedule down.
    - The library's Add choir parts (`_lpStartChoirParts`) reads the stored
      lines first, and parts found are shown and their flag written back
      instead of being seeded over; Set up choir parts' `has-parts` path
      writes a missing flag back too.
    - Overwrite the Master Copy (`_sbVerReplaceMain`) reads the stored words
      and key before keeping them as the earlier master.
    `tools/songs-data-loss-harness.js` checks it, running `updateForm`
    against a fake database.

93. **What the Songbook changes reaches the wall when it should, and only
    then.** From the same review (2026-11-12):
    - `addSongToServiceSection` selected -- and so PROJECTED -- the first
      slide of every song it drew. Another device's change redraws its songs
      through it (`_orderSyncApplyDelta`), so a key moved on a phone put that
      song's first verse up over the Gospel, and `_orderSyncRememberLive` only
      puts back a song or liturgy slide, not a reading's. It takes `noSelect`
      now, passed by the sync path and by the Songbook's Add a song
      (`_woAddSongToSection`); the LCD's own inserts still select.
    - `sbApplyBroadcast` took another device's `richLyrics` and never its
      `customLyrics`, so this device SHOWED the new words and kept the old
      ones underneath: its editor opened on them, the save's check (gotcha 61)
      compared them with themselves, and the save put the old words back --
      on the wall too. It takes the words now (outside typing in that song),
      and an editor open on the copy sees the change and refuses its save.
    - `_sbSlidesFollow(song, before)` is the one way a copy's slides follow
      its words: split again (`refreshSongSlidesInOrder`, gotcha 84) and the
      wall sent again -- ONLY when `_sbProjectionWords` of the words changed.
      `_sbSetCopyWords` used to re-split on every call, so a few lines
      transposed or a chord typed on the choir pad threw away the operator's
      own slide work for no change on the wall. Versions and earlier
      arrangements (`_sbVerSetWords`, `_sbVerRestore`, and so `_sbArrApply`,
      `_sbArrRestore` and every Undo) never re-split at all: a version's verse
      3 reached the band and not the congregation.
    - `refreshSongSlidesInOrder` writes on the page the heading the data
      kept (the song's marker, or the one the operator typed, gotcha 73) --
      the same-count path used to remove a typed one from the page, which is
      what gets saved -- and a re-split with a different count selects again
      the slide that was selected, at its place, so the wall gets the new
      words and the clicker does not jump to the top of the service.
    - The builder's Insert -> Song after a medley's song (`_lbdAddSong`) goes
      after the whole medley, never into it (gotcha 42).
    Not done, by size: backgrounds after a remote redraw are re-pinned by
    position only within the map the redraw compacts; a Songbook open on
    another device writes back the template (sections, medleys) it loaded;
    the builder's Undo restores `songOrderSections` whole, over Songbook
    changes made since. `tools/songbook-lcd-builder-harness.js` checks the
    rest, running `_sbSlidesFollow`, `_sbVerSetWords` and `_lbdAddSong`.

94. **The review's four larger leftovers (2026-11-13).** Gotcha 93 listed
    them as not done; done here:
    - **Backgrounds after a song is drawn again.** `sectionBackgrounds[sec]`
      is keyed by a slide's place in its section, and a redraw -- another
      device's change (`_orderSyncApplyDelta`), words split into a different
      number of slides (`refreshSongSlidesInOrder`) -- removed the song's
      boxes (compacting the map) and drew new ones, so the song lost its own
      backgrounds and the later slides took their neighbours'.
      `_lcdCaptureSectionBgs` now names each slide by its item
      (`data-song-id` / `data-liturgy-id`, `_lcdBgItemOf`) and its place
      among that item's slides, and `_lcdRestoreSectionBgs` finds a box drawn
      again by that when the box it was is gone. The sync path captures every
      section before anything comes off (`_lcdCaptureAllBgs`) and puts them
      back before the wall is sent again (`_lcdRestoreAllBgs`, one write).
    - **The order's template is merged, key by key, with what is stored.**
      `SBQ.saveOrder` wrote the whole `template` column from this device's
      copy, so a Songbook open on a phone since nine put back the sections
      and medleys changed in the builder at half past -- a song moved into a
      new section fell out of every list. `SBQ._tplWithStored` now reads the
      stored template first and `_tplMerge` (pure) keeps, for each key, the
      stored value when this device has not changed it since it loaded
      (`_tplBase`, noted by `_tplNote` when the editor or the shared-link
      Songbook loads an order, and after every save), and this device's when
      it has: one key, last writer, never the whole template. Nothing, null,
      [] and {} compare as one nothing (`_tplJson`, keys sorted); the inbox
      keys keep their own rules. Keys taken from what was stored come back
      in the save's result (`tplTaken`) and `_woTplAdopt` takes them into
      this device's copy -- sections, medleys, backgrounds -- redrawing the
      builder and an open Songbook (not the LCD schedule, drawn from its own
      page). With nothing read (offline, an error) the save writes its own,
      as before. One read more per save.
    - **The Songbook's remove, reorder and blank page are builder Undo
      steps.** `sbRemoveSong`, `_sbApplySongOrder` and `sbAddBlankPageAfter`
      changed `songOrderSections` straight, so the builder's next Undo
      (`_lbdRestore`, the whole list) put a removed song back and undid a
      reorder. In a service's book they go through `_woSongsChange` now, as
      Add a song and medleys do; a standalone book (no builder) as before.
    - **A song deleted from the library stays in a standalone songbook.**
      `openSongbookStandalone` dropped any id the library no longer had, and
      the next save wrote it out of `song_ids` for good. Once the library has
      loaded (never before: an unloaded library is not a deleted song), such
      a song is kept as what the book saved of it -- "<name> (removed from
      the song library)", its own words, its slides -- and the book's save
      now stores each song's `title` and `artist` with its copy, so a song
      deleted later is still named. Books saved before 2026-11-13 have no
      name to show: "A song removed from the song library".
    `tools/songbook-followups-harness.js` checks them, running `_tplMerge`,
    `_tplWithStored`, `_woTplAdopt`, the background capture and restore over
    a redrawn song, and the Songbook's three changes.

95. **The review's smaller leftovers (2026-11-13).**
    - **The Songbook's 2-second poll compares times by VALUE.** `last_edited`
      is stamped with the clock of whichever device saved, and the poll
      compared it with THIS device's clock (`_sbLastPollTs = Date.now()`, and
      `Date.now() + 3000` after its own write), so on a phone running a minute
      fast every save another device made in that minute looked old and was
      skipped for good -- and the poll is how a change arrives when Realtime is
      down. Now `_sbPollSeen[orderId]` is the stored time this device last
      knew, and `_sbPollVerdict` (pure) says what a time is: `same`, `new`
      (another device: read and applied, `_sbPollTake`), `own`, `adopt` (the
      first read, taken as the start, never applied) or `unknown`. This
      device's own writes are recognised by the exact time they wrote:
      `SBQ._noteOwnEdit(orderId, iso)` in `saveOrder`, `syncItems`,
      `renameOrder`, `patchInbox` and the standalone book's template write,
      read by `SBQ._isOwnEdit`. The poll starts from `currentOrderData.lastEdited`
      when it is known (`_sbPollStart`). Anything new that writes an order's
      `last_edited` notes it the same way.
    - **The crash journal is replayed by value too.** `lhc_pending_order_save`
      was replayed at boot unless the stored `last_edited` was later than the
      journal's `savedAt` -- another device's clock against this one's, so a
      phone running fast replayed its old journal over a later save from
      another device, and one running slow dropped its own unsaved changes.
      `saveCurrentOrder` now decides the save's stamp first (`_saveAt`, handed
      to `SBQ.saveOrder(payload, { at })`) and journals `at` and `known`: every
      stored time this device had READ for the order (`SBQ._noteSeenEdit`, from
      `loadOrder` and the Songbook poll's probe) and its own stamps
      (`_knownEditsFor`). `_journalMayReplay` (pure) replays only when what is
      stored is one of those or one of this device's own writes since -- kept
      on the device in `lhc_order_own_edits` by `_noteOwnEdit`, 40 an order,
      the last 20 orders (`_ownEditsKept`) -- so nobody else has saved since.
      A journal written before this keeps the clock rule. A save that lands
      clears its own journal only (`_pj.at === _saveAt`): matched by the order
      alone, a save landing late cleared the journal of the one after it.
    - **AND A REPLAY NEVER DELETES.** The rule above settles whether anybody
      wrote since; this settles what happens if it is ever wrong, and it is
      the half that matters. `SBQ.saveOrder` is upsert-then-PRUNE, and whether
      the prune is safe rests on `SBQ._knownItems`, the record of which rows
      this client has READ. Left undefined it reads as "no record, so prune
      freely" — on a page that has just booted, the worst possible reading of
      a page that has read NONE of them, which is a reason to delete nothing.
      The replay records an empty set, which is exactly true, so every stored
      row the journal does not carry is spared; `|| {}` so a load that has
      already happened this session (a deep link, before the replay fires at
      1200ms) keeps what it recorded. It also strips `allowEmptyItems` and
      `allowClearTypes`, which say what the SCREEN had established at that
      moment and died with the page. The cost, stated rather than left to be
      discovered: an item DELETED in the save that crashed comes back — one
      press to undo, where deleting somebody else's work is not.
      `tools/crash-journal-harness.js` checks it, running the replay in a
      sandbox and reading what `saveOrder` is actually handed.
    - **"Choir parts were set up on another device" is said once.** The device
      that sets them up sends `changed` as well as `choir`; the `changed` check
      found the new parts too (`_sbmPartsArrived`) and called
      `_sbmChoirArrived` a second time. `_sbmChoirGotAt[song]` holds each
      song's news for a minute (forgotten when its read fails, so the next
      check can try again), and the device that set them up marks its own.
    - **The Era / Decade chips are kept.** The songs table has no `era`
      column and nothing mapped it, so a chosen era was gone on the next open.
      It lives in `display_style.era` (`_songStyleWithEra`, used by
      `songToRow`, `updateForm` -- read fresh, with the appearance keys -- and
      the local repaint), and is read back by `normalizeSongFromSupabase` and
      `normalizeSong`. An era cleared in the form is taken out.
    - **The Edit Song form writes the words only when they were changed in
      it.** `openEditSongModal` keeps `_asmOpenedLyrics`, and
      `updateForm(song, { openedLyrics })` leaves `lyrics` out of the write
      when the form's words are those (`SBQ_SONGS.sameWords`: line endings and
      trailing spaces aside) -- written, they put back whatever was saved to the
      song since the form opened. Words changed in the form AND stored changed
      since are refused (code `changed`, the stored words on it): nothing is
      written, the form stays open, and the stored words become what it counts
      as opened on, so a second Save is a choice made knowing.
    - **The song library's own Lyrics and Choir parts saves check what is
      stored.** Its lyrics save goes through `SBQ_SONGS.updateLyricsChecked(id,
      lyrics, openedOn)` (refused when what is stored is neither what the
      editor opened on nor what is being saved; a read that fails does not
      block it); its parts save through the Songbook's own write
      (`WO.sbVoiceWrite`: `openSig` from `WO.sbLinesSig` of the parts the editor
      opened on, `STATE._lpEditSig`, or `onlyIfEmpty` for a new arrangement),
      which also moves the drawn remarks with their lines. Refused, the editor
      keeps its text and the stored words or parts become the song's on this
      device, so Cancel shows them and opening again starts from them.
    - **...and hold the song.** Opening that editor claims `sbedit:<song>` like
      the Songbook's editors (`WO.sbLibHold`, released by `WO.sbLibLetGo` on
      leaving the editor, closing the song or opening another;
      `_sbEditRelease` leaves `_sbLibEditBase` alone), and a save is refused
      while another device holds it (`WO.sbEditMayWrite`). For that, the song
      lock channel (`ed-lock-songs`) and its heartbeat (`_edEnsureTimers`) now
      run with no order open: `_edEnsureChannel` opens them before it looks for
      an order. A dropped song channel with no order open is still not rebuilt
      (`_edScheduleRelock`); the save's check of what is stored covers it.
    - **The review's tidy-ups.** The builder's WhatsApp list and Export run a
      section's songs through `_woRunWithMedleys` before `_woUnits`, or a
      medley split by another song was listed as two. `_woSaveMedley` refuses
      to move a song into a section that already sings it (`_woSongCopyIn`),
      as Move to section does: it made two copies of one song in one section.
      A saved medley's song added
      to a standalone book (`_mdsAddToBook`) takes the first free
      `sbsong_<lib>_<n>`, not the count, which after a removal named an entry
      still there. The Songbook's shared list (`_sbShareRows`) carries each
      section's id as well as its name, and `_sbShareMessage` heads by both:
      two sections side by side called "Song" were merged. `SBQ_SONGBOOKS._fromRow`
      carries `createdBy`, so `save` -- the whole row -- does not blank it. The
      Songbook's lyrics editor lets its hold go when its window is missing
      (`sbLyricsEditorClosed`). A tap away from the unsaved-changes toast is
      Keep editing and its click is swallowed: it reached the pad's backdrop,
      which is Cancel, and asked again.
    `tools/songbook-small-fixes-harness.js` checks them; the poll is in
    `tools/songbook-live-harness.js`, the tidy-ups in
    `tools/review-tidy-harness.js`.

96. **The Prayer of the Day is imported per date, and put into an upcoming
    order once.** From the operator (2026-11-13): a document gives the
    "Prayer of the Day" under each service date, to be applied on every
    service -- LCD, Liturgy Builder, bulletin. Measured that day: most
    orders' Prayer of the Day liturgy still ended in the template's empty
    "C :", and three Traditional orders carried the same old prayer ("God
    who calls us into service...") copied from week to week.
    - **One store, `day_prayers`, not the roster** (`SBQ_PRAYERS`, global,
      beside `SBQ_LECT_SOURCES`). A prayer is a paragraph; the roster grid
      has nowhere to show one. Keys are the Readings page's service keys.
      `get(key)` caches five minutes and falls back from '|pm' to the day;
      `saveMany` upserts and READS BACK, counting only rows that came back
      with the words sent. Until the migration is run every read is "no
      prayer" and `_missing` says why, on the Readings page and in the
      console.
    - **Import prayers** (Readings, beside Import lectionary) is the
      lectionary import's shape: `uploadToSupabase` then
      `/api/parse-lectionary` with `mode: 'prayers'` (`PRAYERS_SCHEMA`: date,
      occasion, the prayer word for word), a review of every date, and a
      prayer saved that the document words differently shown with both and
      KEPT until somebody picks the other. Day view shows the date's prayer
      under the readings with Edit (`editDayPrayer`, typed = no source file).
    - **The church's own document is read as written, in the browser, no
      AI** (2026-11-21: "Prayer of the Day YearB_26-27.pdf", the ELCA
      propers, 28 pages, was turned away by Google -- "503 ... high demand",
      shown as raw JSON -- and the AI would have put every date from January
      a year early, from "Year to assume 2026"). `window.lhcPrayerDoc` (pure,
      beside `lhcDayPrayer`): a heading "Sun. Nov. 29 -- First Sunday of
      Advent" ("Mon., Nov. 30", "Mon. Mar.22", "Fri. Jan. 1, 2027"; a
      weekday's row of readings has its dash before the date and is not
      one), then "Prayer of the Day" and its lines up to "Or" (an
      alternative is never taken), "Gospel Acclamation", "Readings",
      "Color:", the next heading or a weekday row, a page number and the
      page's dots skipped. The year is the document's own "2026/2027" from
      its first lines (`startYear`; a later season's heading may carry an
      old one -- that document's Epiphany pages say 2023/2024), else the year
      typed; December into January is the next year, a year printed wins.
      One prayer a date, the first. `_prayReadLocal` reads a PDF with the
      page's pdf.js (`pdfLines`: a new line where the baseline moves, a space
      where a gap opens) or a .docx with `WO.docxParas`, and answers null --
      the AI reader then has it -- for under two prayers or a file it cannot
      read. Measured on that document: 52 prayers, in about a second, every
      one checked word for word (page breaks mid-prayer, alternatives); the
      review says it was read as written and from which years. The **AI
      reader** (`/api/parse-lectionary`, prayers and calendars and single
      bulletins) now asks as parse-liturgy does: `gemini-flash-lite-latest`
      then `gemini-flash-latest` through `withBusyRetry`, Google's own retry
      off, the least thinking each model takes for prayers and calendars
      (`settingLadder`), its own 54s deadline, and busy or slow answered in
      words (503 `busy`, 504 `slow`). It is told how a church year's dates
      run and to take the first of alternative prayers, and
      `_lib/churchYear.ts`'s `rollYears` mends its dates in the document's
      order before they are sorted: a document starting in the second half
      of the year assumed puts a date of that year before its first month,
      and every date after the year has turned, in the next year.
    - **The words become slides by `window.lhcDayPrayer`** (pure, outside the
      modules): the order's own Prayer of the Day liturgy keeps its shape --
      every slide before the heading ("Prayer of The Day") as it is, the
      heading slide's lines up to "Let us pray", then the speaker that slide
      names (C, A, All...; C by default) and the first part of the prayer;
      the slides after it were the old prayer and are replaced. Parts break
      at sentence ends, a long sentence at its commas in about even parts,
      the first part shorter (140) because it shares the heading slide, the
      rest up to 220; a closing "Amen." gets a line of its own.
    - **Replaced, with Undo, once** (the operator chose replace). An upcoming
      order opened in the Builder (`_woPrayerIntoData`, one `_lbdChange`) or
      LCD Projection (`_woPrayerIntoLcd`, written into the schedule's slide
      boxes after `_lcdPushUndo`, backgrounds re-pinned, no box opened for
      editing, never under words held in the slide editor -- gotchas 35, 60)
      gets the date's prayer; `_woAutoPrayer` runs beside `_woAutoReadings`,
      once per order and step a session, never for a past order or a
      songbook. What it was given is noted, `template.dayPrayer = { iso,
      text }`, which is NOT in the builder's undo snapshot: Undo puts the
      order's words back and leaves the note, so it is not given the prayer
      again. A noted order is left alone -- its words are the liturgist's --
      until the imported prayer itself changes (`lhcDayPrayer.plan`: apply /
      note / keep / none). The LCD finds its target by what the schedule
      shows (the section titled Prayer of the Day and the liturgy drawn in
      it), since a liturgy the template filled in is on the schedule before
      it is in the data. An order with no such section (a Special service)
      is not touched, and none is created.
    - **The bulletin** reads the date's prayer with the roster on every open
      (`_prayerFor`). `prayer` empty prints it; `_carry` no longer brings last
      week's prayer into a new bulletin. A bulletin given another prayer
      before the import is given the imported one, with Undo
      (`_applyDayPrayer`, noted in `prayerDoc`); a prayer typed after that is
      the bulletin's own, and the prayer dialog offers "Use the Prayer of the
      Day instead" (`usePrayerOfDay`).
    `tools/day-prayer-harness.js` checks it, running the helpers, the
    Builder path and the bulletin rule against stubs.

97. **The Library is a front over the same data, and its links open a page
    that edits nothing.** From the operator (2026-11-13): a redesign so the
    library can be got at and shared by WhatsApp or email. Of three drawn
    (https://claude.ai/artifact/LMZFV9a3zh2m1psRFFb6e6) they chose B,
    "Folders", and all four kinds of sharing.
    - **No second store.** Items are `liturgyItems`, year folders
      `occFolders` (read once by `openLibrary`, with `_currentOccasion` null
      while it reads), whole liturgies `service_liturgies` through the
      library's own read (`_lfSvlRows`) -- `_occSvlLoad` redraws the occasion
      panel's year bar. A year folder lists that year's things AND those filed
      under no year, as the occasion panel does.
    - **Choosing a service sets `_currentOccasion` / `_currentOccFolder`**, so
      Upload and New liturgy file into it. That exposed the year bar's
      auto-seed: `renderOccFolderBar` made a folder named for this year on any
      occasion without one, whenever it ran with `_currentOccasion` set -- and
      `loadOccFolders` and `syncFromBackend` run it. It now seeds only while
      `#liturgyOccasionPanel` is on screen (the visit it was written for), so
      browsing the library makes no folders.
    - **A fifth panel.** `selectOccasion`, `selectGeneralFolder` and
      `openMemories` call `_lfHide()`; `openLibrary` hides the other three
      (each switcher must hide every other panel, or two show at once). `showAllServices()` is `openLibrary()`;
      the old Services card grid (`#occasionGridView`) is no longer reached.
      Item changes redraw the library through `renderOccasionItems` (after its
      `renderOccSvl()`, which `svl-year-folder-harness` pins first) and
      `syncFromBackend`.
    - **Its rows follow the pane, not the screen**: `.lf-pane` is a size
      container, rows stacked unless it is 620px or wider (`@container
      lfpane`), because beside the tree on a narrow desk the pane is a phone's
      width and the name column had shrunk to nothing. A browser without
      container queries keeps the stacked rows (gotcha 71). Nothing fixed is
      inside the pane: the viewer (`#lfViewer`, z 10020, under the delete
      confirm's 10030) and the share sheet (`#lfShare`, z 10040) are on
      `<body>`.
    - **One share sheet** (`_lfShareOpen`) over a model `{ title, sub, link,
      words, linkText, file }` built by `_lfItemModel`, `_lfFolderModel`,
      `_lfDayModel`, `_lfSvlModel`, `_lfLibraryModel`. WhatsApp only through
      `lhcWhatsAppUrl` (gotcha 68), BMP-only text; past 3,500 characters the
      phone's share sheet takes it, else it is copied and WhatsApp opened; an
      email body past 1,800 is the link, with the words copied. "The file"
      appears only for a file in our own storage on a device with
      `navigator.share`, and is sent only if `navigator.canShare({ files })`
      says yes; otherwise its link goes. A stored file's Download adds
      Supabase's `?download=<name>` (a cross-origin `download` attribute is
      ignored).
    - **The view-only page** (`_lfOpenShared`, `window.__DEEPLINK_LIB` from
      `?lib=`): `all` (services with counts), `occ:<id>[:<year name>]`,
      `item:<id>`, `svl:<id>` (the outline, its parts opening through WO's
      `svlItemToggle`) and `day:<key>`. A full-screen layer (z 100050) over the
      app, which still boots underneath; it reads straight from Supabase and
      draws no control that edits. "View only" is what it offers, not a lock:
      "Open the app" is one tap away with the same key in it.
    - **The collapsed rail**: the Liturgy entries were cut to "Re", "Se", "Me"
      (the operator circled it). In `.sidebar-collapsed` at desk width they
      are 44px icons, named by the rail's own `::after` tooltip from their
      `title`; the phone strip's buttons carry the same titles, so the two
      copies stay alike (a mutation case finds the button twice).
    `tools/liturgy-library-harness.js` checks it, running the share models,
    links and view-only rows against stubs.

98. **The Liturgy page is six panels, and one switcher shows one.** From
    the operator (2026-11-14), four screens drawn in ChatGPT to replace the
    Liturgy page. Asked: a church photo else drawn artwork; no reading
    summaries; Favourites and new collections, but not "My / Shared"
    (nobody signs in).
    - The panels: `liturgyWelcome` (Readings), `liturgyOccasionPanel` (a
      service's planning), `liturgyMemoriesPanel`, and `LL_PANELS` --
      `liturgyHubPanel`, `liturgyServicesPanel`, `liturgyFolderPanel`.
      `_llShowOnly(id)` shows one and hides the other five; the older
      switchers (`selectOccasion`, `selectGeneralFolder`, `openMemories`)
      call `_lfHide()`, which hides `LL_PANELS`. A new panel goes in
      `LL_PANELS`, or two pages show at once. `setActiveView('liturgy')`
      opens the landing page; `showAllServices()` is `openServices()`.
    - Every new page draws the same header (`_llHead`: the rose, the title,
      the four tabs and home). Where the phone's section strip
      (`#litTopNav`) shows, the tabs stand down, or there are two navs.
    - **A collection is an occasion.** `liturgy_collections` rows are pushed
      into `OCCASIONS` (`_llAddCollection`, kind `custom`) before anything
      reads it -- the shared-link page waits for them (`_llCollectionsLoad`)
      -- so filing, year folders, sharing, saved liturgies and the Builder's
      Load need nothing new. A save is read back before it is reported; a
      name already used is refused; a missing table is said once and not
      asked again. Until the migration is run, Create Service Collection
      says so and saves nothing.
    - **The season** of a liturgical day is `_llSeasonOf`, which asks about
      "after Pentecost / Epiphany" and the ordinary Sundays FIRST: "25th
      Sunday after Pentecost" contains "Pentecost". Palm Sunday, Maundy
      Thursday and Good Friday are Holy Week. The lectionary's year is
      `_llCycle(iso)`: Year A begins on the first Sunday of Advent 2025
      ((year of that Advent - 2022) % 3).
    - Favourites are this device's (`lhc_lit_favs`), never the database.
      The picture is the first image filed with the service that is not a
      planning sheet or a document (`_llPhotoFor`); otherwise `_llArt` draws
      the season's colours.
    - **Use in plan** opens the date's order (`WO.orderForIso`, by the
      order's own date key, never a songbook) in the Liturgy Builder, or
      says there is none. Readings' Export is the Builder's exporter
      (`WO.exportDoc` over `_lbdExportParas`), so the two documents are set
      alike.
    `tools/liturgy-hub-harness.js` checks it, running `_llSeasonOf`,
    `_llCycle` and the Services filter.

99. **A memory is a past service, not a row.** From the operator
    (2026-11-14), the Memories screen of the same design; asked, they chose
    every past service automatically, Add Memory adding words and photos.
    - `_mvBuild` (pure) makes one memory per service from the orders list,
      the `service_memories` rows, and the roster's day, colour, readings and
      people (`SBQ_READINGS.getRoleValues`, any roles; `__BLANK__`, '-' and
      TBD are nobody). Past means `<= today`; a songbook's `standalone_`
      pseudo-order is never a service; two orders on one date are the newest
      edited. A row for a date with no order is a memory too.
    - **An order's date is worked out from when it was MADE**
      (`_mvOrderIso`), never today's year. `service_date` is "Nov 8"; WO's
      `_yearForOrder` once took the roster's or today's year when the title
      had none, so in 2027 a "Service - Nov 8" made in 2026 read as 8 Nov
      2027 -- an upcoming service. Memories takes the title's year, else the
      year it was created, the next year when that date is over 60 days
      before it was made ("Jan 3" made on 20 Dec). WO now keeps the same
      rule (gotcha 100).
    - What an order held -- songs (once each, in sung order: `sort_order`),
      slides (a text part is one; it keeps its words in `content.text` and no
      slides), liturgy parts -- is counted from `order_items` once and kept on
      the device by the order's `last_edited` (`lhc_mem_counts_v2`), not read
      on every open. The detail reads the order whole (`SBQ.loadOrder`) and
      lays it out by its STORED sections (`WO.sectionsOf`: its layout, else
      its type's template), never `currentOrderData`.
    - Titles (`_mvTitle`): the one given; else the liturgical day; else the
      occasion, with its year for a once-a-year service ("Good Friday
      2026"); else the order's name -- unless that is only a date, when it is
      the kind ("Traditional service"). The occasion is WO's
      `_svlOccasionFor` (`WO.occasionFor`), as a saved liturgy is filed.
    - Photographs: the row's own, then any picture filed under a
      once-a-year service in that year's folder (`_mvFiled`) -- never an
      ordinary Sunday's, whose folder is every Sunday. Made 1600px JPEG on
      the device first (`_mvShrink`). A save reads the row, merges (another
      device's photo is kept), writes, READS BACK, and only then deletes the
      files removed here; a save that does not land deletes the files it just
      uploaded. Until the migration is run, every past service still shows
      and Save says what is missing.
    - By Occasion draws the old page's ribbons under the cards
      (`_memRibbonsHtml`, the old `renderMemories` returning HTML): the notes
      in unnamed folders are shown nowhere else (gotcha 6).
    `tools/liturgy-memories-harness.js` checks it, running the date rule, the
    counts, the build, the filters and groups, and the save against a stand-in
    database.

100. **An order's year is the title's, else the year it was MADE -- never
    today's.** `orders.service_date` is "Nov 8" with no year, and seven of
    the twelve live services (2026-11-14) are titled "Service - Nov 8" with
    none either. WO's `_yearForOrder` filled the year in from the roster the
    user was looking at, then from today's year, so from 1 January 2027 every
    one of them would have read as a 2027 service still to come -- and
    `_woOrderIsUpcoming` is the gate in front of everything that writes into
    an upcoming order by itself: the roster's readings (gotcha 48), the
    Prayer of the Day (gotcha 96) and the reading mend (gotcha 80); and in
    front of the offline warm's pick of the next service (gotcha 88), which
    would have downloaded last September's. `_woOrderIso` and
    `WO.orderForIso` ("Use in plan") had it too: 2026's Nov 8 answered to
    2027-11-08.
    - The year is the title's (`\b20\d\d\b`), then the service date's own,
      then `_woYearMade(order)` (pure): the year of `createdDate`
      (`created_date` too), or the next year when the service's month and
      day fall more than 60 days before it was made -- "Jan 3" made on 20
      December is next January. The roster's and then today's year are left
      only for an order that does not say when it was made; a saved order
      always does (`_orderFromRow`, every orders list), and a new one is
      stamped as it is made.
    - It is the Memories page's rule (`_mvOrderIso`, gotcha 99), written
      twice -- once in each IIFE -- and held together by the harness rather
      than shared, which would have meant a global and the Memories harness
      slicing it too. Change one, change both: section 4 of the harness fails
      the moment they disagree.
    - The cost, stated: an order MADE more than 60 days after its service --
      a past service written up in the app afterwards -- is dated the next
      year, and reads as upcoming until then. Every live order was made
      before its service. Give such an order its year in its title, which
      always wins.
    - Every caller goes through `_yearForOrder`: `_woOrderWhen` (so
      `_woOrderIsUpcoming`, `_woOrderIso`, `_woOrderForIso`), both readings
      fills, the builder's long date and its roster readings, and
      `_svlYearOf` (the year a liturgy is saved for). Anything new that puts
      "Nov 8" in a year goes through it too, never `new Date().getFullYear()`.
    `tools/order-year-harness.js` checks it, running the real functions under
    a clock set in 2027 over the live orders' shapes.

101. **A liturgy written in the church's own document becomes a ready
    liturgy, checked first.** From the operator (2026-11-14), with four
    drawings of a service page: keep what the LCD uses apart from the
    documents, which are what people read to see past liturgies, and let a
    document be the base of next year's. Asked, they chose the order-of-worship
    drawings, Word read as written with AI for the rest, and the result kept
    as a ready liturgy.
    - **Which files are which** is `_spKind` (pure): no file (a liturgy text)
      or a slide deck is the LCD's; a Word / PDF / Excel / Google Doc is a
      liturgy when tagged `liturgy-doc`, filed as liturgy, or called one
      (`SP_LIT_WORDS`: liturgy, service, communion, vespers...), unless
      tagged `not-liturgy`; the rest are other files. The tags are set by the
      move buttons on a row (`spMark`) and by Upload a liturgy.
    - **The church's Word liturgies use no Heading styles** (every Good
      Friday, Easter and Ash Wednesday one, measured 2026-11-14): their
      headings are short bold lines, and so are the people's responses ("C:
      Amen"). `_lbdDocxParas` now notes `b` (every run bold, `_lbdWBold`), and
      `_cvFromParas` takes as a heading a bold line of 80 characters or less
      that no speaker marker opens (`CV_SPEAKER`) and that does not end a
      sentence -- or, when a document does use Heading styles, those alone.
      The headings before the first words that read as a title (a year,
      "service", "chapel", all capitals) are the title. "(Pastor Justin)" at
      a heading's end is who leads; "Hymn: Abide With Me" and "Song 1: ...
      (Hymn 217)" are songs, matched to the song library by title
      (`_cvSongId`); a heading naming a reading is a reading. Words become
      slides at blank lines, six lines or ~360 characters at most
      (`_cvSlides`).
    - **AI for the rest**: `/api/parse-liturgy` (Gemini, own storage only,
      the words copied exactly, speaker markers kept, readings and songs by
      name only). An old .doc has no reader in this project -- adding a
      package was refused -- so the route pulls its readable text out of the
      file (`legacyDocText`: UTF-16 runs, then single-byte runs, the longer
      kept) and tells the model it may hold stray fragments. Measured on the
      2024 Pentecost .doc it came out clean. GEMINI_API_KEY is Vercel's, so the
      AI path is tested on the live site only.
      When Gemini is busy (503 "high demand" -- both of the first two live
      calls, 2026-11-14) `_lib/aiRetry.ts` (`withBusyRetry`) asks the next
      model, then both again after 2.5s -- in TURN, because an overloaded
      model is slow to say no (about 10s each, the PDF sent every time) and
      asking it twice first left the other "not asked: out of time"; a backup
      failing another way is dropped and the rest carry on; only busy answers
      (503, 429, UNAVAILABLE, overloaded) are retried, and the person is told
      "busy, try again in a minute" (503, `busy: true`) when all were.
      **The lighter model goes first** (`gemini-flash-lite-latest`, then
      flash), as in parse-song-sheet: a busy flash spent the time a liturgy
      needs for writing. Google's library (`@google/genai`) retries a busy
      answer itself, 5 times with waits growing from 1s, which spent the whole
      budget on the first model, so the client is made with
      `httpOptions: { retryOptions: { attempts: 1 } }`. Every route that relies
      on its own retry needs the same. **Thinking:** each model is asked with
      the least it takes (`THINKING`, through `settingLadder`): none
      (`thinkingBudget: 0`), then `thinkingLevel: MINIMAL`, then its own
      default. Lite refused the first with nothing but "400 INVALID_ARGUMENT:
      Request contains an invalid argument", so a refusal naming thinking or an
      invalid argument (`refusedSetting`; never a busy answer, a cut-off or a
      bad API key) moves to the next setting, and the model starts the next
      round where it was taken. **The deadline:** asked properly, the Good
      Friday 2025 PDF then ran into Vercel's 60s and got its HTML page
      (FUNCTION_INVOCATION_TIMEOUT; the review window could only say "did not
      answer (status 504)"). The route keeps its own 54s (`DEADLINE_MS`, from
      the request's start), hands every call what is left as an
      `abortSignal` (the library rejects with `AbortError`, `isCutOff`), starts
      no try with under 8s left (`MIN_TRY_MS`), and a try cut off ends the run
      as `AiBusyError` with `slow` -- 504 JSON, `slow: true`, "took longer than
      the page can wait ... a .docx is read as written, without AI". Every try
      is logged (`parse-liturgy try:` model, setting, ms, outcome). Not done:
      temperature 0, which parse-song-sheet uses -- Google advises its newer
      models below 1.0 can loop, and a loop on a long liturgy runs to the
      deadline.
    - **Matched to the Builder's sections** (`_cvMatch`, pure): the same name,
      a name the church uses for it (`CV_SAME`), or one naming it; every
      reading goes to Scripture Readings. `WO.docLiturgy` (`_woDocLiturgy`,
      pure but for the type's template) makes the saved liturgy's data in the
      document's order, a matched section keeping the template's id and kind --
      which is what places the roster's readings when it is loaded -- and the
      type's sections the document lacks left out. Readings are never kept
      (the date's come from the roster); a song only when it is in the
      library. Saved to `service_liturgies` with `made_from = 'doc:<item id>'`,
      read back, and the year's folder made.
    - **Use** (`spUse`) opens the next service's order in the Builder and its
      Load window on that liturgy (`lbdServiceLiturgies(occ, kind, openKey)`,
      `_llOpenInBuilder(id, then)`); the Load path is unchanged. A ready
      liturgy is read in the library's preview window (`spPreviewReady`);
      the Builder is where an order changes.
    `tools/liturgy-service-page-harness.js` checks it, running the sorting,
    the next date, the Word reading, the matching, the liturgy made, and the
    .doc reader.

102. **A service's plan is one row per entry, for one date.** From the
    operator (2026-11-14), with drawings of the Liturgy Order, Planning
    Notes, Special Planning and Checklist tabs. Asked: a plan for each service
    DATE, and a performance video as a link or an upload of up to 50 MB.
    - **One Liturgy Order.** `selectOccasion(id)` for a real service now
      opens its page (`openService`) -- the old planning panel brought its own
      "Liturgy Order" tab (the file list), which is what the operator saw
      twice. The panel is reached only by the page's Preparation Guide tab
      (`spGuide`: `_spGuideOpen` lets `selectOccasion` through, the panel gets
      `lit-occ--guide`, which hides its other tabs and year bar, and its back
      button returns, `_spBack`). `lfPlanning` opens the page's notes.
    - **The plan** (`_pl`) is every `service_plan_items` row of the service,
      read when the page opens (`_plLoad`), shown for one date (`_plKey`: the
      one chosen, else the next service's). Rows are written one at a time
      and read back (`_plInsert`, `_plPatch`, `_plDelete`); until the
      migration is run (`_pl.gone`) the tabs say so and send nothing. Copying
      an earlier date (`_plCopyRows`, pure) moves due dates by the same number
      of days, unticks tasks, puts items back to planned and leaves a
      performance with its own service.
    - **Who does what** is a task's `who`, offered from the roster's names for
      the date (`_plWhoList`, the editors' own `plWhoEd` list). The Checklist
      page once carried a `datalist id="plWho"`, the editors' field's id, so
      the editor read the list and a task saved with nobody; the page has no
      such list now (the harness checks).
    - **Files** go under `plans/<occasion>/<date>/` and are refused over
      50 MB before any upload (`_plFileProblem`), with "put it on YouTube or
      Drive" -- every viewing is a download from Supabase. Uploads for an
      editor closed without saving are deleted again; a file taken off an
      item is deleted once the item is saved; a deleted item takes its files.
    - The usual per-service checklist (`liturgy_occasion_data`'s
      `specialElements`) starts a date's checklist (`_plFromElements`, by the
      words of each); the per-service planning notes stay readable under
      Planning Notes ("Notes kept for <service>").
    - Import from Songs lists twenty at a time (`PL_SONG_PAGE`, Show 20
      more; a new search starts at twenty again), found by the start of the
      title (`_plSongsMatching`), and **New song** opens the library's Add
      Song form and imports the song once saved -- the Builder's hand-over,
      `window._lhcNewSongThen` -- only into the plan it was asked from.
    `tools/liturgy-service-plan-harness.js` checks it, running the plan's
    pure functions and its saves against a stand-in database.

103. **A service's page is its library first, and nothing on it opens the
    old Add window.** From the operator (2026-11-15), on screenshots of the
    page as #465/#468 built it: "This page is to help users access the
    library of liturgies, not designing one. They may choose to create a
    liturgy for the occasion but they should know where the other year's
    liturgies are."
    - **The Liturgy Order tab** (`_spOrderTab`) is `.sp-lib`: the files box
      (`_spResHtml`, "Liturgy Library", Liturgy Documents first, by year) |
      This year's liturgy (`_spMakeHtml`, into the Builder), the Ready-to-use
      Liturgies and the tiles. The order of worship, its reader, its full
      screen and their state (`_sp.src/part/slide/zoom`, `_spSources`,
      `_spParts`, `_spTexts`, `spFull`, `_plSpeakers`...) were deleted. A
      ready liturgy opens in the library's preview window (`spPreviewReady`
      puts the page's row in `_lfSvlRows` / `_occSvlData`, which `lfOpen(id,
      true)` reads); Make ready marks the new one (`_sp.fresh`) and scrolls
      to it.
    - **A row opens on a double-click or a double tap** (`_spBindOpen`, bound
      once on the panel: `dblclick`, and two touch `pointerup`s within 350ms
      and 32px on one row -- a phone has no dblclick), the eye, or Enter;
      never from one of its buttons (`_spRowAt`). Rows are `touch-action:
      manipulation` and unselectable, so the second tap is neither a zoom
      nor a word selected. `lfOpen` ignores a backdrop click for 450ms after
      opening: the click that follows the second tap landed on it and
      closed the preview at once, which is why a double-click "did
      nothing". A **Google document** previews by its `/preview` address
      (`_lfGooglePreview`; `/edit` refuses to be framed), with a word for a
      private one; it used to be only an "Open it" card.
    - **Black text.** The new page is `.pl`; its active files tab, year chip
      and Make ready / Upload a liturgy took `var(--sp-maroon)`, defined only
      on the old page's `.sp`, so they drew white on nothing. `.pl` rules
      give them a light green or gold ground and `#111` text. The page's own
      colours (`--pl-green`...) are defined on `.pl, .pl-ed, .pl-menu--float`:
      the planning dialogs (`#plEd`) and Add Item's menu are on `<body>`, and
      without them every green button there -- Save note, Save task, New
      song -- was white on nothing (live from #468 to here).
    - **Add Item's menu is on `<body>`** (`pl-menu--float`, fixed, placed
      from the button's rect, flipped above when there is no room below;
      closes on Escape, a tap away, scroll or resize): inside the banner it
      was clipped by the banner's `overflow: hidden`.
    - **Uploading is the device's picker, straight away** (`spUpload(mode)`
      on the panel's `#spDocFile`, `multiple`; 'liturgy' takes Word, PDF and
      Excel and tags them `liturgy-doc`, '' takes anything): Add Item, the
      files box, Planning Notes' Upload Document and the green + on a
      service's page (`fabAdd`). `_spUploadOne` files each in the year its
      name gives (else this year), as a liturgy by its name or by mode,
      media by type. The "Add to <service>" window (`openQuickAddModal`) is
      still the Services list's and the year-folder page's Upload, where it
      asks which service.
    - **"Other Files" is Photos & Files** (`SP_FILES_LABEL`): everything filed
      with a service that is not a liturgy. The row's unlabelled arrow that
      moved a document there (it had put the 2026 Maundy Thursday liturgy,
      a Google Doc kept twice, among the 2015 foot-washing photos) went; the
      preview window says it in words (`_lfLiturgyMoveBtn` -> `spMark`).
    `tools/liturgy-service-page-harness.js` checks it, running the double-tap
    counter with its clock in hand, the ready preview and the upload's
    filing; `liturgy-library-harness.js` runs `_lfGooglePreview`.

104. **A ready liturgy says which Sundays it is for; a year says its
    lectionary year; the seasons are services.** From the operator
    (2026-11-15): "What if the one Liturgy I made applies for all sundays of
    Advent or half the sundays in lent and another variation is the other
    half ... how do I refer to the years?" Asked, they chose all three below.
    - **The seasons.** `epiphany` (Epiphany Sundays), `lent` (Lent Sundays)
      and `easter-season` (Easter Season) are built-in `OCCASIONS` beside
      `advent`, with checklists, the library's season filter and the older
      pickers. WO's `_svlOccasionFor` -- which files a liturgy saved in the
      Builder, finds a service's next date (`_spNextFor`) and sorts the
      Memories -- now takes "3rd Sunday in Lent" to Lent, "2nd Sunday after
      Easter" / "of Easter" to the Easter Season (before the Easter rule:
      Easter Day stays Easter) and the Sundays after Epiphany, the Baptism of
      our Lord and the Transfiguration to Epiphany; "after Pentecost" stays
      ordinary. A Lent Sunday is therefore no longer a Traditional or
      Contemporary service. The roster names them "1st Sunday in Lent",
      "1st Sunday after Easter" (not "of"), "1st Sunday of Advent", and has no
      cells for the Epiphany Sundays yet.
    - **Sundays.** `LL_SUNDAYS` lists each season's (`'advent:1'`..,
      `'epiphany:0'` the day, `:1` the Baptism, `:last` the Transfiguration,
      `'easter-season:1'` the 1st after Easter); `_llSundayOf(day)` reads one
      from the roster's words, the newer "Nth Sunday of Easter" (one more),
      or a document's name ("1st Sunday Advent (Communion)"). A ready
      liturgy's Sundays are `data.forDays` -- no migration; none is every
      Sunday (`_llForSunday`); ticking all of them empties the list
      (`_llDaysToggle`). Make ready asks (`cvDay`, starting from the Sunday
      the document is named for); `spSundays` changes them later, writing the
      data and reading it back; the Builder's Save over carries them, since
      it writes the data whole. This year's liturgy lists the ready liturgies
      for the coming Sunday (`_spForNext`: ticked for it first, then every
      Sunday; newest year first) with Use.
    - **Years.** `_llCycleFor(occ, year)`: the year a service of an occasion
      was used in is in the church year that began the Advent before --
      Advent, Christmas Eve and Day and Watchnight begin the next one. So
      Advent 2026 and Easter 2027 are Year B. Shown as "2026 · Year B" on
      documents, ready liturgies, year chips and Make ready's year; nothing
      for a funeral, a baptism, a midweek or a church's own collection.
    - **A Google Doc** is made ready as Word: `/api/google-doc?id=` fetches
      Google's own `.docx` export (`_lib/googleDoc.ts`: only that address,
      the id checked; a zip or a refusal -- a Doc only some may see answers
      with Google's sign-in page, a 200) and the browser reads it with
      `WO.docxParas`. Shared "Anyone with the link can view", which the
      church's Advent Docs are. Not offered to the AI (which reads only our
      own storage). **Add a Google Doc** files one as a liturgy in its year.
    - **Also:** the LCD item window (`liturgyModal`) is in the library's
      colours and previews as the LCD's Program screen -- 16:9, gold edge,
      SAFE ZONE, the words through `WO.projectionHtml` in the LCD's Text
      settings (`lhc_projection_text_settings`), wrapping and shrinking only
      on height (`_litLcdFit`); its Size / Colour / Style changed only the
      preview and went. The preview window goes full screen (`lfFull`): the
      document alone -- header, buttons and note hidden ("the buttons and
      functions are secondary") -- the real full screen where the device has
      one (`requestFullscreen`, webkit's returning nothing, gotcha 71), which
      also hides the app window's own bar, the window on an iPhone; a floating
      Exit full screen (bottom right, clear of a PDF's own toolbar), Esc
      leaving full screen before it closes, and the device's own exit ending
      ours (`_lfFsChange`). Closing exits full screen first. Make ready's Keep button took `--sp-maroon` on `<body>` and was
      invisible; `.cv` gives it gold and black.
    - **Year folders on the page** (the operator, 2026-11-15: "How do I move
      files from one year to another? also how do I create year folders?").
      The old planning page's Add Year and drag-to-folder were not reached
      after #468. Now the year chips show every year folder the service has
      (`_spYearFolders`: four-figure names; empty ones too, to move into),
      then **+ Year** (`spNewYear`, through `ensureOccYearFolder`, which
      writes one row and reads it back); a file's preview has **Year**
      (`_lfYearPick`: its folders, No year folder, A new year…); and on a desk
      a row drags onto a chip (`spDragStart` / `spYearDrop`, only rows: the
      drag carries `application/x-lhc-item`, so a file dragged in from the
      desktop is not taken for one). Every way ends in `spMoveYear`, with
      Undo. A file with no folder still shows a year its name gives.
      Then (the operator: "How to assign year?" -- neither was found) every
      row got its year as a button ("No year ▾" / "2026 ▾", `spYearMenu` on
      `_spFloat`, Add Item's floating menu: on `<body>`, kept under its
      button, closed when the button leaves the screen), and a ready
      liturgy's year became changeable with its Sundays (**Sundays & year**;
      **Year** where a service has none to tick; `spSundaysSave` writes
      `year` with `data` and reads both back, making the year's folder).
    - **One service, one page.** The Library's folder view repeated the
      service page for a single service (the operator: "What is this page
      for?"). `openCollection(occId)` now opens `openService(occId)` -- on the
      year asked for -- and so does a new Service Collection and the old
      panel's back button; "All files by year folder" went. The folder view
      is kept for what belongs to no one service: Recently added, Not filed,
      Every Prayer of the Day.
    - **Make ready explained, and walked through** (the operator: "Does it
      help to recreate a selected past year liturgy to the current year? ...
      what does 'Keep as ready liturgy' mean?" and "can you help to walk
      through the user with guided animations"). Make ready turns a document
      into a liturgy the app can use -- sections, and LCD slides from its
      words -- and saves it (now "Save as a ready liturgy"); the document is
      not changed, the words are changed in the Liturgy Builder after Use, and
      the window says all of that at its top (`.cv-what`). **Show me how**
      (`spTour`, in This year's liturgy; by itself once on a device,
      `lhc_lit_tour_seen_v1`) walks five steps on the page itself
      (`_spTourSteps`, each left out when its part is missing): the past
      years, Make ready (or Upload), the ready liturgies and their Sundays,
      Use, and the Liturgy Builder's Save This Liturgy. A spotlight (a hole
      with a 9999px shadow), a pulsing gold ring, a finger tapping the button
      to press, and a card with Back / Next / Skip, re-placed every 250ms as
      the page redraws or scrolls; Esc and the arrow keys; reduced motion
      stops the animation. Testing in a hidden pane: turn transitions off
      first, or the spotlight is measured at its last step.
    - **Convert to a Liturgy App File** (the operator, 2026-11-15: "say
      'Convert to Liturgy App File' and it should sit in the year where it's
      been assigned and not to any other year. From there, after the
      conversion, take the user to the set and provide the option to use it
      for the upcoming year or leave it"). Make ready is **Convert**; a ready
      liturgy is a **Liturgy App File**, the list **Liturgy App Files**. A
      converted file's year is its document's (`yearFixed`, shown, not
      typed); a document with no year is given one in the window and filed
      in it with its file; the file's Sundays dialog no longer changes its
      year, and moving the document's year moves its files with it
      (`_spYearConverted`, read back; Undo moves them back). After
      converting: the page goes to the file's year with the file marked, then
      `_spAfterConvert` offers **Use it for <date>** -- the first coming
      service it suits (`_spUseTarget` over `_spData.upcoming`,
      `_spUpcomingFor`: its Sundays and its kind of service, since a
      Traditional file does not load into a Contemporary order) -- or **Leave
      it**; Use with no order for that date says so, with Go to Orders
      (`spUseFor`). This year's liturgy offers only files of the coming
      Sunday's kind (`_spForNext(rows, key, type)`). The two Advent files
      were moved to 2025 to sit with their documents.
    - **Converted and Use, on the document** (the operator, 2026-11-15: "The
      layout to see the converted app files is a bit confusing. I would like
      to see the converted items where the 'Convert' function is. Then allow
      the user to 'Use' that converted liturgy to the upcoming service (if
      Advent or Lent decide if it's only for 1 or few or all the Sundays in
      the season)"). A document with a file made from it (`_spFilesOf`:
      `made_from = 'doc:<id>'`, newest first) shows a green **Converted**
      where Convert was -- its menu (`spConvMenu`): each file's preview,
      Sundays and delete, and Convert again -- and **Use** (`spUseDoc`); the
      row takes a line for its buttons (`.sp-doc--conv`) so the name is not
      squeezed. The Liturgy App Files box now lists only files with no
      document beside them (saved from the Builder, or from a document since
      removed) and is not drawn when there are none. **The Use window**
      (`_spUseDraw`, also what Convert opens when it is done, `fresh`): which
      file, when a document was converted for both kinds of service
      (`_spFileTag`); which Sundays (`spUseDay`, the season's own ticks; none
      is every Sunday); and the coming service those give
      (`_spUseTarget`). **Use it for <date>** keeps the Sundays ticked
      (`_spSaveDays`: written into `data.forDays`, read back, and this page's
      copy updated) and opens that Sunday's order with it (`spUseFor`).
      When the Sundays ticked come first to a service of the OTHER kind --
      Advent 1 is Contemporary in 2026, the one Advent file Traditional --
      it says so and offers **Convert again for Contemporary**
      (`spUseReconvert` -> `spConvert(doc, { type, days })`), since a
      Traditional file cannot load into a Contemporary order; Convert now
      starts on the coming service's kind, not always Traditional. Leave it
      (after converting) keeps the Sundays ticked too; Cancel (from the row)
      changes nothing. Also: `openService` reads the year folders when no
      page before it has (`_lfFoldersAsked`) -- a service reached by its
      button, not through the landing page or Services, showed every
      document as No year and no year chips; and a row's buttons wrap
      (`.sp-doc__acts`), where on a phone they ran off the row's left edge.
    `tools/liturgy-sundays-harness.js` checks it, running the Sundays, the
    years, the matching, the Google helper, the year moves and the Use
    window.
    - **Use asks for the service** (the operator, 2026-11-16, of the window
      above: "really untidy and unclear. How is the user to choose which
      service(s) the user wants to use it for? Also what if the readings
      differ from the lectionary readings ... But for now please clear up on
      how the 'Use' works. Make sure it prompts the user into using it for a
      particular year's / date's"). One window (`_spUseDraw`), opened by
      every Use on the page (`spUse` routes This year's liturgy and the
      Builder's own liturgies to it, on the date asked) and by Convert when
      it is done. **1. Choose the service**: every coming service of the
      occasion the roster has (`_spData.upcoming`), by year, each with its
      kind, lectionary year and whether its order is made (`_spUseRows`,
      pure: the kind is the ORDER's when it is made -- `WO.orderInfoForIso` --
      else the roster's). One of the other kind is listed, cannot be chosen,
      and says why; under the list, "convert the document for Contemporary
      services" (or "choose its Contemporary version above" when there is
      one). The first chosen (`_spUsePick`, pure): the date asked for; else
      the first of the file's Sundays IN THE SAME YEAR as the first usable
      date -- a file tagged Advent 1 jumped to next year's Advent 1 past this
      year's usable Advent 2; else the first usable date. **2. What goes
      in**: this liturgy, and its readings -- see **The liturgy dictates
      the readings** below -- with Change them (the Readings page at that
      date). **Use it for <date>** opens that order in the
      Builder on the Load window (`spUseGo`); a date with no order is made
      first (**Make the order and use it**, `WO.createOrderForIso`: Home's
      "+ Order" payload, its year in its title, never a second order for one
      date), a failure leaving the window up to try again. The old Sundays
      ticks, `_spUseTarget`, `_spSaveDays` and `spUseFor` went; a file's
      Sundays are changed from Converted's menu. The window is `.sp-usewin`:
      `.sp-use` was already an older button's `white-space: nowrap`, which is
      what ran the first window's lines off its edge.
    - **The pages as marked up** (2026-11-16). The landing cards are 20px
      shorter (measured 167 to 147px at 480px wide, 337 to 318px on a desk):
      the titles 1.2rem with a 40px icon so they stay on one line, the bands
      level (`min-height` 79px phone / 108px desk). A service's banner is
      10px shorter (271 to 261px: 2 + 2 off its padding, 6 off its tabs), and
      the double-tap tip is under the documents. On Services the grid/list
      toggle sits beside the search and Year / Type share a row, so the first
      card is 213px down at 480px wide (it was 420).
    - **The liturgy dictates the readings** (the operator, 2026-11-16: "what
      if the readings differ from the lectionary readings that are already
      mentioned in the Readings page and Roster? The liturgy set should be
      the one dictating the readings"). Convert KEEPS the readings a document
      names, by reference and slot, never by text: `data.readings = [{ role,
      ref }]`, the first of each of reading1 / psalm / reading2 / gospel
      (`_cvReadings`), read back with the file. The reference is found in the
      reading's title or the line under its heading (`_cvRefOf`, pure: the 66
      books, "Psalm", shortenings of three letters or more -- "Isa", "Matt",
      "1 Cor", "II Peter" -- '.' or ':' between chapter and verse, every
      piece of "61:1-4, 8-11"; a hymn number, "Advent 1" or a year is not
      one), written as the Roster writes it. Its slot (`_cvReadingRole`,
      pure) is what the document calls it when that names ONE slot ("First
      Reading", "Epistle", "Gospel", "Psalm"; "first" / "second" count only
      beside "reading" or "lesson", so a Good Friday's "First Word" from the
      cross is no First Reading; a heading over several -- "Readings",
      "Lessons", "Scripture" -- names none), else its book (Psalms; the four
      Gospels; Old Testament; the rest). The review says what each is kept
      as, "Another Gospel: only the first is kept", or "No Bible reference
      found: left out", and a reading can be unticked. A document's second
      conversion of a kind WRITES OVER its first (same id; the review says
      "This replaces its Traditional app file, converted ..."), so a file
      from before readings were kept is mended by converting it again --
      the Use window says so for one. Measured on the church's documents:
      Ash Wednesday 2026 gives John 10:1-18 (Gospel) and Psalm 23; Easter
      2026, Psalm 118:21-29; Good Friday 2024 numbers eight "Reading and
      Reflection" sections and keeps three. **Use** shows the file's readings
      (`_spFileReadings`: `data.readings`, or a Builder-saved liturgy's
      scripture parts by their labels) beside the Roster's for the date;
      where they differ (`_spReadDiff`, the same passage however written,
      `_spRefKey`), each slot's change, and **Use this liturgy's** (the
      default) or **Keep the Roster's**. Use then puts the liturgy's on the
      Roster first (`_spPutReadings`: `SBQ_READINGS.setReference` slot by
      slot, which logs `roster_changes`, then READ BACK -- a write the Roster
      did not keep stops Use with the window up), and the Builder fills the
      order from the Roster as ever (`_svlApply` -> `_lbdFillReadings`), so
      the Readings page, the bulletin, the Builder and LCD Projection agree.
      The text is fetched for the reference, as for any Roster reading.
    - **Use makes the date a Special service, in four steps** (the operator,
      2026-11-16, of the Use window: "a better overall and cleaner design,
      more concise (not single piece of piece into that one page, put it in
      sub-pages (buttons)). Instead of limiting the liturgy to apply for a
      certain service just because the roster assigns that date's service as
      either traditional or contemporary, I think this page can decide that
      as well. If the liturgy is set through here, then the roster will
      declare this as a 'Special' service ... the user can simply add on all
      the prayers and liturgical items that are usually used for a typical
      Traditional service"). The window (`_spUseDraw`) is four steps, one to
      a page, with a stepper (`SP_USE_STEPS`; `spUseStep`, a step seen can be
      gone back to): **Service** (`_spUseStep1`: every coming service the
      Roster has for the occasion, by year, ANY kind -- `_spUseRows` gives the
      Roster's kind and the order's; the kind restriction and Convert again
      for the other kind went), **Readings** (`_spUseStep2`: a table of the
      liturgy's beside the Roster's -- the liturgy's column only when it names
      any -- and This liturgy's / The Roster's; **Change the Roster's
      readings** opens the Readings page at the date (`spUseReadings`) with a
      bar there, `#spUseBack`, that brings the window back at Readings,
      `spUseReturn` -- "direct them there and back"), **Add to it**
      (`_spUseStep3`: the Traditional template's parts the liturgy lacks,
      `_spUseExtras`, pure -- by its old id when it was made on that template,
      its name, or the one kind only it has; never the readings -- each with
      the library liturgy it brings, `_spUseBrings`; **Holy Communion: before,
      during and after** ticks the offering / communion / thanksgiving parts
      at once, `spUseComm`; and its songs) and **Confirm** (`_spUseStep4`:
      what happens, once). **Use it** (`spUseGo`): the readings onto the Roster
      when chosen; the date's `service_type` row to `Special`
      (`SBQ_READINGS.setServiceType`, logged in `roster_changes` and READ
      BACK; not written when it is Special already); a Special order made
      when there is none (`WO.createOrderForIso(key, 'special')`); then the
      Builder opened on it and `WO.svlUseFromLibrary(row, { songs, extras })`.
      A step that fails leaves the window up and says which. **In the
      Builder** (`svlUseFromLibrary` -> `_svlApply(..., { special })`): a
      Special order's template is its readings alone (`wo-section-0`), and
      `_woTemplateFor` maps a `wo-section-<n>` id through the ORDER's
      template, so a Traditional liturgy's `wo-section-0` (its Invocation)
      would be taken for the readings: `_svlSpecialize` (pure) gives the
      liturgy's readings section `wo-section-0` and every other numbered
      section an id of its own (`wo-section-sp<n>`), with its items, songs and
      cleared notes. The order's type becomes `special` inside the one
      `_lbdChange` -- the Undo snapshot now carries `type` -- the songs
      already in it follow their sections (`_svlSongSec`: the same id on the
      same template, else the same name, else the same kind), and each
      Traditional part chosen goes after the last of the liturgy's sections
      that comes before it in a Traditional service (`_svlTradPlace`; at the
      end when none can be placed), as `wo-section-tr<n>`, with its usual
      library liturgy (`getAssignedLiturgyForSection('traditional', ...)`,
      once in the order). Measured in the preview on the 13 Dec order
      (Contemporary, 17 sections) with the Advent file (Traditional, 30
      sections): 32 sections, Holy Communion and Post-Communion after
      Offering with their Pre-Communion and Post-Communion liturgy, the
      readings section on the Special template's four slots; one Undo put
      back the Contemporary order. **The Roster** shows a Special date with a
      third, purple button (`roster-servicetype-btn spec`), drawn only while
      the date is Special; a PIC can still switch it back. `_spUpcomingFor`
      reads `Special`. This year's liturgy offers every Liturgy App File, of
      any kind. **The service page** (2026-11-16: "make the info more concise
      and remove the sync, add item and share functions. And reduce the top
      banner space altogether ... Even the 'Liturgy document' and the other
      badges are to be reduced"): the banner is All Services as a badge and the
      name (`pl-hero--slim`; the description is the name's title), 75px with
      tabs of 41px at 480px wide where the two were 261px; the files' tabs are
      small chips with short names (Liturgies, LCD, Photos & Files, Links),
      Upload and Google Doc sit beside the Liturgy Library heading, and the
      description line went (it is the box's title). A converted document's
      six buttons fit one line at 480px (the year without its folder icon, a
      4px gap).
    - **This year's liturgy shows the service's own, and changes it** (the
      operator, 2026-11-16, having used the 2025 Advent file for 29 Nov:
      "Shouldn't this place show the preview of the liturgy? And I should be
      able to make some edits here as well. The changes will be reflected in
      the Liturgy builder and vice versa", and "When hitting the liturgy
      builder, help to direct the user back to this page"). With the coming
      service's order made, the box says what it is ("1st Sunday of Advent ·
      Year B · Special service" -- `_spNextFor` now reads Special, as
      `_spUpcomingFor` does), where its liturgy came from
      (`template.serviceLiturgy`), and its outline (`_spOutline`, pure: the
      order's sections in order, each part where it is, a song by its
      sections, a part in no section last; `_spOutlineHtml`: the counts, eight
      sections and Show all). A section opens to its parts' words; a LITURGY
      part has **Edit** (`spoEdit`): its slides in one box, a line of `---`
      between slides (`_spoSlidesOf`), saved by **Save** (`spoSave`) with Undo.
      A reading says it is the Roster's, a song that its words are in the
      Songbook. **One copy, never two**: `spoSave` goes through
      `WO.libSetSlides` (`_woLibSetSlides`). When this device holds the order
      in the Builder (`_woLibHeld` and `_lbdIsActive`) the change is the
      Builder's own -- one `_lbdChange`, so one Builder Undo -- saved at once
      and WAITED ON (`_soSaveSettled`: the save indicator's state, `_soState`,
      saved / failed / not known in 12s), and the toast says so when it did
      not save. Held in LCD Projection here, or open here but not in the
      Builder, it is refused (the page there is what a save writes, gotcha
      35). Otherwise the one `order_items` row is written and read back, and
      the order's `last_edited` moved and noted as this device's own, so the
      Builder anywhere else picks it up as any other device's change. An
      unchanged slide keeps its formatting and background, a changed one is
      plain words with its place's background (`_woLibSlides`, as
      `_lbdSetSlide` does). The outline reads the Builder's copy when it holds
      the order here (`WO.libOutlineOf`), else the stored order and items that
      `_spLoad` keeps (`orderFull`, `orderItems`) -- so a change made in the
      Builder shows here on the way back. No readings in it: **Put in this
      date's readings from the Roster** (`spoReadings`) opens the Builder on
      it and runs its Roster readings (`WO.lbdFillReadings`, every slot
      missing, whatever `template.rosterReadings` notes -- the live 29 Nov
      order had all four noted and none in it, so the automatic fill would
      never have put them back). Another Liturgy App File is folded under
      **Use another Liturgy App File for it**. **The way back**: the Builder
      opened from a service's page (`_llOpenInBuilder`, any of its ways in)
      carries a bar at the foot, "Back to <service>" (`#llBackBar`, in
      `#worshipOrderView` only, z-index 1500; on a phone over the bottom
      bar), and **Back** (`llBackToLib`) saves the order first and opens the
      service's page on its Liturgy Order tab; the bar goes when another
      order is opened, or on its x.
    - **The in-use card, a PDF, and Remove** (the operator, 2026-11-16, on a
      screenshot of that box: "a better overall design to show that the
      liturgy which was used based on a previous year is being used for this
      particular day's service ... more concise and also shareable in PDF
      format for the confirmed and final liturgy as prepared in the app",
      "Able to delete the liturgy set / And collapse / Expand", and "enable to
      delete the created liturgy and revert back from Use"). With the order
      made, `_spMakeHtml` hands over to `_spInUseHtml`: an In use badge, two
      blocks joined by an arrow -- "The liturgy of" (gold: its name, year and
      lectionary letter) over "Used for" (green: the date, day, letter and
      kind) -- then the liturgy FOLDED under one bar with its counts
      (`spoShow`; open or shut kept on the device, `lhc_sp_liturgy_open`,
      shut at first), Expand all / Collapse all inside (`spoOpenAll`), then
      Open in the Liturgy Builder, **PDF** and **Share**, and a line with
      **Use another liturgy** (`spoChange`: the Liturgy App Files with Use)
      and **Remove from this service**. 453px at 480px wide, folded. An order
      the Builder wrote with no file is the same card, "Written in the
      Liturgy Builder", with no Remove. The walk through's Builder step finds
      the button in either card. **The PDF** is the Builder's own export
      (`WO.libPdf` -> `_woLibExportModel`): `_lbdExportModel` when the Builder
      holds the order here, otherwise the same model from the stored rows --
      the order's own sections (`_woSectionsOf`), a song by its sections with
      its words (chords out) and its key moved by its steps, readings with
      their verse numbers, liturgy and text, each section's notes -- laid out
      by `_lbdExportPdf`. Share gives the file to the phone's share sheet
      (`navigator.share({ files })`, WhatsApp or email), all inside the click
      so the sheet is allowed to open; a desk downloads it. Measured on the
      29 Nov order: 7 pages, every section, the liturgy's words and the four
      readings. **Remove** undoes Use. Use now notes on the order how it came
      in (`template.serviceLiturgy.use`: `at`, whether it MADE the order, the
      Roster's kind before -- `SBQ_READINGS.serviceTypeAt`, read before
      Special is written -- the readings it changed, `{ role, was, ref }`, and
      the songs it brought) and, when the order was there before, what it was
      (`template.useBefore = { at, snap }`, `_svlUseSnap`: kind, sections,
      non-song parts, notes, medleys, the liturgy it had and ITS restore
      point, where its songs were). Every `_svlApply` keeps it, so the
      Builder's own Load can be removed too. The Builder's Undo carries
      `useBefore` by reference (`ub`: it is replaced, never changed). Remove
      (`spoRemove` -> `_spRmDraw`) says first exactly what will happen, from
      `_spUseRecord` and `_spUnusePlan` (pure): an order Use made is DELETED
      (`WO.libDelete`: let go of here first, refused while LCD Projection has
      it, then `SBQ.deleteOrder` and `_forgetDeletedOrder`); an order that
      was there goes BACK (`WO.libUnuse` -> `_svlUnuse`, one Builder Undo,
      its save waited on; the songs Use brought go, songs added since stay),
      here at once when the Builder holds it, else the Builder opens, puts
      it back and returns to the page (`llBackToLib`); then the Roster's kind
      goes back while it still says Special, and each reading while it is
      still the liturgy's -- one changed since by somebody else stays, and
      the window says so. Two Uses on one order come off one at a time (each
      snapshot keeps the one before). A liturgy put in before the record was
      kept (the live 29 Nov) is worked out from `roster_changes`: a change
      to Special in the two minutes before the order was made says Use made
      it, from what (Contemporary); otherwise the window says it cannot be
      taken off and offers nothing. To have it back, Use it again.
    - **The date tile, Show liturgy, and the original put back** (the
      operator, 2026-11-16, on a sketch of the card: "Number" on the left of
      "Used for" -- asked, the day as a date tile -- and "shift here": Show
      liturgy as a button in that block, the bar under it struck out; and
      "what if the user has modified the content within the ready to use
      liturgy ... and want to revert back to original?" -- asked, per part
      plus all at once). "Used for" is a row: a calendar tile (`_spDateTile`,
      the day over the month), the words, and **Show liturgy** / Hide liturgy
      (`spoShow`); the counts went into the open liturgy's top line. **The
      original** is the Liturgy App File the liturgy came from
      (`svl.id`: this page's row, else read once, `_spOrigRow`); a past
      service (`fromOrder`) is compared with nothing. `_spCompare` (pure)
      matches each LITURGY part of the file to the order's by its source id --
      a part keeps the file's `sourceId` when it goes in (a converted
      document's `doc_1`, `doc_2`...; the live 29 Nov order's 15 parts all
      carry theirs) -- else by its title; readings (the Roster's) and songs
      (the Songbook's) are never compared. Words are compared as the WALL
      shows them: parentheticals out (gotcha 90), indents and runs of spaces
      ignored -- measured, the live 29 Nov order's Confession had lost its
      indented lines and its Advent Wreath part "(SUO GAN)" on the way in,
      with nobody editing, and showed as two changes until then. A file part
      with no match was TAKEN OUT; it goes back into its section -- the
      file's, renamed as a Special order names it (`WO.svlSecMap`, the map
      `_svlSpecialize` makes) -- after the part it followed. An order part
      with no match is "Not in the original" (a Traditional part added at
      Use, one added since) and is left alone. Under the two blocks a line
      says "Same as the original", or "2 parts changed · 1 taken out from
      the original" with **See** (`spoShowChanged`: the liturgy open at
      those sections, a dot on each) and **Put all back**. A changed part is
      marked Changed with **See the original** (`spoOrig`, its words under
      it) and **Put back the original** (`spoPutBack`: `WO.libSetSlides` with
      a function of the slides there, `WO.libKeepBg` -- the original's words
      and formatting, each slide keeping the background the service gave its
      place -- with Undo); a part taken out is shown in its section, struck
      through, with Put back (`spoPutGone`). **Put all back** (`spoPutAll`)
      asks first (`lhcAskDelete`: what comes back, that what was changed in
      them is lost, that parts added since, the readings and the songs stay)
      and goes through `WO.libRestore` (`_woLibRestore`): in the Builder's
      copy when this device holds it -- one `_lbdChange`, so one Undo, its
      save waited on, and a part put back in a section clears that section's
      `clearedSections` record (`_lbdClearClearedFor`, the Builder's own rule
      for content placed in a section) -- else the changed parts' rows one at
      a time, read back; a part taken out can only go back through the
      Builder, so the page opens it, puts the parts back and returns
      (`llBackToLib`). Measured in the preview on the 29 Nov order: an edit
      made in the Builder and a part taken out there were both found, put
      back, and the line read "Same as the original" again.
    - **The original, marked, and the way to it** (the operator, 2026-11-16,
      on the card: "Label as 'original'" and "link to direct to where the file
      is"). The "The liturgy of" block is a row: its words, then a gold
      **Original** badge and **Go to file** (`spoGoOrig`, for a Liturgy App
      File; a past service gets the badge alone). When the file's name is not
      its document's it says which document, "From <name>" -- the 29 Nov file
      is "No Communion Liturgy Framework - Advent", converted from the Google
      Doc "1st Sunday Advent (Communion)" (its title came from the document's
      heading). `_spOrigTarget` (pure) says where the original is: the
      document the file was converted from (`made_from = 'doc:<id>'`), with
      its service and year (`_spYearOf`); else the app file itself (saved
      from the Builder, or its document since removed, which the toast says).
      Go to file (`_spFocusOn`) puts the library box on its Liturgies tab and
      its year, lights the document's row with the Converted mark's own
      highlight (`_sp.fresh` = the file's id, `.sp-doc.is-new`) and scrolls
      it into sight once drawn (it looks for up to 3s), with a toast naming
      it; a document filed under ANOTHER service opens that service's page
      first (`_spFocusNext`, taken by `openService`). No document: the app
      file's preview (`spPreviewReady`). Measured on the 29 Nov card: the box
      went from All years to 2025 with the Google Doc lit at the top.
    - **Sections edited from the page, every change the Builder's, and the
      original's structure compared** (the operator, 2026-11-16: "For each of
      the items in the liturgy, allow the user to edit, remove the section and
      it's content. Allow to rearrange as well. Ensure that the liturgy will
      be acknowledged as modified. And is granted the option to reset or
      original or undo to previous or redo"; and the tiles under the card,
      "not necessary", went). Each section's row (`.spo-sec__row`) carries a
      pen (rename in place, `spoSecEdit` / `spoSecSave`: Enter saves, Esc
      cancels) and a bin (`spoSecRemove`, asked first: its parts go, its
      songs stay in the order without a section, as the Builder's own
      Remove); **Reorder** in the tools row gives each row arrows instead
      (`spoSecMove`), Done to finish; **Undo** and **Redo** there are the
      Builder's own stacks (`WO.libHistory`, `WO.libStep` -> `lbdUndo` /
      `lbdRedo`), shown while the Builder holds the order here. **Every
      change on the page goes into the Builder's copy** (`_spEdit`): the
      words, a part put back, a section renamed, moved or removed, Reset --
      through `WO.libSection` (`_woLibSection`: one `_lbdChange` each, its
      save waited on) and `WO.libRestore`; when the Builder does not hold the
      order on this device, the first change opens it there once
      (`_llOpenInBuilder`), makes the change and comes back (`llBackToLib`),
      and after that the Builder holds it, so the rest are instant and
      undoable. Activating the Builder in the background was rejected:
      `_lbdSetActive(true)` collapses the app's sidebar and sets the
      Builder's body classes over the Library page. `openService` keeps Show
      all and Reorder across that trip for the same service. **Sections are
      compared too** (`_spCompareSecs`, pure): the original's sections taken
      out (shown in place, dashed, with Put back, `spoPutSec`, after the
      section they followed), renamed (with the original name), moved (off
      the longest run still in the original's order) and added -- never the
      Use's own Traditional parts (`wo-section-tr<n>`) or the readings' place
      (`wo-section-0`). Parts moved to another section are marked Moved, and
      parts in the readings' place are never "added". The line reads
      "Modified: 1 section taken out · 1 section renamed · 1 section moved"
      (`_spCmpCounts`) with See and **Reset to original**, which asks first,
      naming what comes back and what goes, then runs one plan
      (`_spResetPlan`) through `WO.libRestore` in ONE Undo: the added
      sections out (their songs kept without them), the original's sections
      back and named, the original's order (`_woLibReorder`: a section added
      since stays after the one it followed; a section's notes kept), the
      words and places of the parts, the parts taken out back, the parts
      added out (`_lbdNoteCleared`). The readings and the songs stay.
      Measured in the preview on the 29 Nov order: a rename (through the
      Builder and back), a section removed, a move, Undo, Redo, and Reset,
      after which the line read "Same as the original" again. A brief for
      redesigning this page in ChatGPT, naming every component, state and
      class, is `docs/design/service-page-chatgpt-brief.md`.
    - **Words for a section, even an empty one** (the operator, 2026-11-16,
      circling "Nothing in it yet." under two sections: "make the content
      editable as well, even if there's none"). An empty section's open
      outline is a dashed box, "Nothing in it yet." with **Add words**; one
      with parts has Add words under them; neither while sections are
      reordered (`_spoAddHtml`). It opens a box in place (`spoAdd`, state
      `_sp.add`, kept across the trip to the Builder so words typed survive a
      change that failed there): who speaks by L: / C: / All:, `---` for a new
      slide, Cancel and Save (`spoAddSave`, through `_spEdit` like every
      change on the page). `WO.libAddPart` (`_woLibAddPart`) makes it a part
      of the service's own, as the Builder's Write your own liturgy does --
      source `lbd_<uid>`, named for its section, at the end of it, blank
      slides dropped, the section's `clearedSections` record let go -- in one
      `_lbdChange`, its save waited on. Against the original it is "Not in
      the original" and counts as a part added, so Reset to original takes it
      out. Measured in the preview on the 29 Nov order: two slides into
      Gather through the Builder and back, "Modified: 1 part added", and
      Undo put back "Same as the original".
    - **This Year is a tab; sections and parts are dragged, added and named**
      (the operator, 2026-11-16, four marked-up screenshots: the landing
      cards "Make 30px smaller" -- asked, each card; "I want the 'This Year'
      liturgy to have its own tab and not spread all over the liturgy page
      ... 2026 is 'This Year - 2026' ... the priority because it's the
      latest" -- asked, the year chip is the tab; "drag and drop to reorder
      the liturgy parts. Also allow to add sections and even subsections.
      Make sure all this additions is reflected in the Liturgy builder, LCD,
      PDF" -- asked, a subsection is a named part). **The landing cards**
      are 30px shorter each: 147 to 117px at 480px wide (bands 62px, buttons
      40px, the band's lines at 1.25 / 1.35 so Memories' tagline fits), 318
      to 288px at 1400px. **This Year** (`_spThisYear(d)`: the coming
      service's year, else the calendar's) is the first year chip, starred,
      open at first (`_sp.year = 'this'`; a year typed that is this year is
      'this', and a year with nothing in it falls back to it), then the past
      years newest first, then All years and + Year. The side column went
      (`.sp-lib` is one column): in the Liturgies tab This Year shows
      `_spMakeHtml` (this year's liturgy) beside that year's documents and
      Liturgy App Files (`.sp-thisyr`, two columns from 1180px); any other
      year shows only its own (`_spReadyHtml(d, orderId, year)` filtered by
      year). An upload opens on the file's year. **Drag**: a grip
      (`.spo-grip`, `touch-action: none`) on every section row and on every
      liturgy or text part (a reading is the Roster's, a song the
      Songbook's). Pointer events from the panel (`_spDragBind`,
      `_spDragDown/Move/Up`): a section moves among the rows, the sections'
      parts hidden while it does (`.spo.is-sorting`, the held row kept under
      the finger); a part moves within an open section, into another open
      one, or onto a closed one's row (`is-drop`), where it goes last. The
      page scrolls at the screen's top and foot (`_spDragEdge`), Escape and
      a cancelled pointer put it back, and `renderService` does nothing
      while one is held. The drop is one Builder change through `_spEdit`:
      `WO.libSection(oid, 'moveTo', id, { before })` (the Builder's
      `_lbdMoveSectionTo`; last of the sections shown, with more not shown,
      goes before the first of those) or `WO.libPart(oid, id, 'move', {
      secId, before })` (`_woLibPart`: the Builder's own rules from
      `lbdMoveItemToSection` -- a liturgy once in a section, its id naming
      its section, the section left noted in `clearedSections`, the new one
      let go -- placed before a part, or last); a drop where it started
      changes nothing. **+ Section** (the tools row) opens a form above the
      list: a name and where it goes (at the top, or after any section,
      the open one first), `WO.libSection(oid, 'add', after, { title })`,
      an id as the Builder's own Add section gives, the new section opened.
      **Add subsection** (under a section's parts; an empty section's box
      still says Add words, named for the section) takes a name and words
      (`_sp.add.title`). A liturgy part's **Edit** names it as well
      (`WO.libSetSlides(..., title)`, the same step) and its bin takes it out
      (`WO.libPart(oid, id, 'remove')`, asked first). Every one of these is
      the Builder's copy, so the LCD draws it and the PDF prints it; against
      the original they are moved, added or taken out, and Reset puts them
      back. Measured in the preview on the 29 Nov order: a section dragged
      above Gather, the Invocation part dragged into Confession and Confession
      onto Kyrie's closed row (renamed `..._liturgy_doc_2_wo-section-sp4`), a
      section added after Gather with its words, an Absolution subsection
      added, renamed and removed, and Reset back to "Same as the original".
    - **A phone's layout A: fewer boxes** (the operator, 2026-11-16, on a
      phone screenshot: "this layout looks really busy especially for the
      mobile version"; of three sketches, A, "fewer boxes", and "Remove the
      most bottom section text. Just say no documents uploaded (PDF, Word,
      Google Docs, etc.)"). Up to 768px wide, scoped to
      `#liturgyServicePanel`: the Liturgy Library box is no box (no border,
      background or padding); Upload and Google Doc are one **Add** (`.sp-addm`
      -> `spAddDocs` / `spAddDocsAct` on `_spFloat`: Upload a liturgy, Add a
      Google Doc, Make a year folder -- NOT `spAddMenu`, which is the old Add
      Item menu's name, gotcha 171); the row of file-type tabs is a dropdown
      (`.sp-rsel`, each kind with its count, `spResTab`) at the head of the
      year chips -- alone in a row for LCD (`.sp-years--sel`) -- and the year
      chips are one line that scrolls sideways. This year's liturgy is one
      card: its heading, the gold and green blocks and the two rows of
      buttons are hidden there, and `_spInUseHtml` draws for a phone the day
      on its tile with its day and kind (`.spi-c`), "From <file>, <year> ·
      Original" (Original goes to the file, `spoGoOrig`), the line saying
      whether it is the same as the original (plain text when it is), and
      **Show liturgy**, **Builder** and **⋯** (`.spi-c__acts`; `spoMore` /
      `spoMoreAct`: Download the PDF, Share the PDF, Go to the original file,
      Use another liturgy, Remove from this service in red) -- each only
      where it applies. `.sp-make .lf-btn` is a desk's full-width button, so
      the three are given their own widths. Use another's list is drawn
      after the buttons on both, so it shows on a phone too. A desk is as it
      was. A year with nothing uploaded, in the Liturgies tab, says only "No
      documents uploaded (PDF, Word, Google Docs, etc.)", with no "2026
      documents" heading over it. Measured at 480px: the card is 238px tall,
      the three buttons in one row inside it.
    - **Choosing, stopping and blending the liturgy** (the operator,
      2026-11-16: "I have a few concerns about knowing which liturgy to use
      or how can the user unuse the currently selected liturgy ... or how can
      the user use a blend of 2 or more"; of the sketches, the chooser and a
      blend made section by section). **Change** is on the in-use card -- a
      phone's on the day's row (`.spi-c__chg`), a desk's under Go to file
      (`.spi-chg`) -- and the menu's "Change or blend the liturgy" and the
      desk's Use another (`spoChange`) open the same sheet: **Liturgy for
      <date>** (`spoPick`, `_spPickDraw`, `#spPick`, the Remove window's
      look). Its Liturgy App Files are grouped by `_spPickGroups` (pure):
      those that suit this Sunday -- ticked for it, then every Sunday, the
      newest year first -- then "Made for other Sundays"; each with its year,
      Sundays and kind, the one in use marked, Preview (`spPreviewReady`),
      and Use this for the others (`spoPickUse` -> the four-step Use window
      on this date). At its foot: **Blend in parts of another** -- only when
      there is another file to take from, else a line saying to convert
      another year's document -- and **Stop using a liturgy** (`spoPickStop`
      -> the Remove window, which says what changes first). **The blend**
      (`spoBlend`, `_spBlendDraw`, `#spBlend`): every section of the service
      with a dropdown, "As it is" first, then each Liturgy App File with a
      section of the same name that has words (`_spBlendModel`, pure; names
      matched by `_spBlKey`: numbers, case and punctuation aside, & as and;
      the file in use is listed too, "(in use)", which puts its words back),
      or "Only this one"; then "Sections only another liturgy has", each
      ticked in, after the nearest section before it there that the service
      has (else last), a dropdown when several files have it. A choice
      changes the state and the button's count ("Blend 2 sections"), never
      the window (a redraw keeps the scroll). `_spBlendPlan` (pure) makes
      `WO.libBlend`'s plan, through `_spEdit`: `_woLibBlend`, in the
      Builder's copy only, one Undo -- a chosen section's liturgy and texts
      out (noted in `clearedSections`), the other file's in their place, its
      readings and songs left; a section only another has added after its
      place; every part copied in as this order's own with a new source id
      (`lbd_<uid>`: two files' "doc_3" are not one liturgy, and the LCD draws
      a liturgy once an order, gotcha 37); no reading is ever brought in. The
      files taken from are noted on `serviceLiturgy.blend` (not the one in
      use; in the Builder's undo snapshot), and the card says "With parts of
      Advent liturgy (2023)". Against the original a blended section's parts
      are taken out and added, and **Reset to original** puts them back and
      lets go of the note (`spoPutAll` passes `unblend`, `_woLibRestore`
      clears it). Measured in the preview on the 29 Nov order, which has one
      Advent app file: the sheet with it in use, Blend offered only as the
      line to convert another, Stop using opening Remove, the ⋯ menu and the
      desk's Change opening the sheet, and Confession blended back from its
      own file through the Builder (a new id, the same words, "Same as the
      original").
    - **Use comes back; the parts to add open; Sources; the blend as a
      draft** (the operator, 2026-11-16, four marked-up screenshots). **Use**
      still puts the liturgy in through the Builder (`_llOpenInBuilder`,
      `WO.svlUseFromLibrary`), then goes straight back to This Year on the
      service's page (`llBackToLib`) once its readings are in:
      `svlUseFromLibrary` answers `_svlApply`'s promise, which `_svlApply`
      now returns (the readings' fill, or at once), with a 15s fallback.
      Confirm says so ("Then you are back here, on This Year..."). **Add to
      it** is one list in a Traditional service's order (it was a grid read
      across), each row opening in place (`spUseOpen`, no redraw) to the
      words its library liturgy brings (`_spUseLits`, `_spUseWordsHtml`,
      slide by slide; a place for songs or slides says nothing comes with
      it); a tick keeps the window's scroll (`_spUseDraw` keeps it within a
      step). **Sources** on the in-use card -- a phone's in place of "From
      ...", a desk's in the "The liturgy of" block -- is a count and a badge
      each (`_spSourcesHtml`): the file the liturgy came from, starred
      Original, then those it was blended with; a badge opens its document's
      preview straight away (`spoSrc`: the PDF, Word or Google Doc it was
      converted from, else the app file -- never the folder; Go to file is in
      the ⋯ menu). An app file's preview has **Open its document**
      (`lfOpen`'s svl branch, the file's `made_from` read from the page's own
      rows when the library's copy lacks it). **The blend** is a list in the
      draft's order (`b.order`, tokens: a section's id, `x:<name>` for one
      only another liturgy has): each row a grip, its number, a heading that
      opens its words (as it is, or as the chosen liturgy has them,
      `_spBlWordsHtml`), a source badge and its choice. The badge says where
      the section's words come from now (`_spBlendModel`'s `src`: the
      blend's note `serviceLiturgy.blendMap[secId]`, else the file in use
      when it has the section, starred, else "This service"); a double tap
      or double-click (`spoBlendSrc`, two taps within 450ms) opens that
      file's preview at the section (`_spOpenSvlAt`: the outline's section
      lit, `is-hit`, scrolled to, its first part's words open). A PDF, Word
      or Google Doc is drawn by the browser's or Google's own viewer, which
      the app cannot scroll into, so the section is found in the app file's
      own words, the document a press away there. Rows are dragged into order
      (`_spBlDragBind`: pointer events on the window, the body scrolling at
      its edges); a section only another has, ticked, joins the list as New
      after its place, with an x to leave it out. **Blend** applies the draft:
      `_spBlendPlan` carries `order` when it differs and `map` (where each
      section's words came from); `_woLibBlend` puts the new sections in,
      orders the layout by the tokens (a new one by `x:<name>`), and notes
      `blendMap` by the section's id here -- a new order alone is a blend
      too. The window says "Blend (n changes)", and after it the liturgy is
      shown open as the new draft; Reset to original drops `blend` and
      `blendMap`. Measured in the preview on the 29 Nov order: Sources 1
      opening the Google Doc, the blend's badges (two sections "This
      service", the rest the starred file), Confession's words opened in
      place, Confession dragged above Gather and blended (the layout changed,
      "Modified: 1 section moved"), a double tap on Kyrie's badge opening the
      file's preview at Kyrie with its words, and Use run through to the
      service's page with This Year chosen.
    - **The blend is A and B** (the operator, 2026-11-16, on the window above:
      "I'm not very clear how the blend works. The layout is a bit confusing.
      I'm not sure what I'm blending with"; of two sketches they chose "pick
      the other liturgy first, then A, B or Off for each section"). The window
      (`_spBlendDraw`, the same `spoBlend` from the chooser) says first which
      is which: **A** is this year's liturgy as it is now, named by its date
      ("29 Nov, as it is now") -- not by the file it first came from, which
      changes and blends may have left behind -- and **B** is the one to blend
      with, a dropdown when there are several (`spoBlendWith`, which starts
      the rows again): every Liturgy App File, those for this Sunday first,
      the one in use too, last, marked "· its original" (`_spBlendOthers`).
      Then ONE list (`_spBlendRows`, pure): A's sections in order, each with
      B's section of the same name (`_spBlKey`) when that has words; B's own
      sections after the row their neighbour before them went to, those before
      B's first match before that match, with no match at all last; a B
      section with no words makes no row. Each row: a grip, its number (– when
      Off), its name -- tapped, A's words beside B's (`spoBlendOpen`, B's with
      Preview it there, `spoBlendPeek` -> `_spOpenSvlAt`) -- and **A / B /
      Off** (`spoBlendSet`), each greyed where it cannot be had. What a row
      keeps is `_spBlendPick` (pure): its choice where it can be had, else A
      where A has it, else Off; a section holding the readings is never Off.
      So A keeps everything and B's own sections start Off. The foot counts
      "6 sections · 5 from A · 1 from B". `_spBlendPlan` (pure, `rows, choice,
      order, bRow`): A Off goes in `drop`; A as B in `replace` with B's words;
      B's own kept in `add` (`key` `b_<B's section id>`, its token
      `x:b_<id>`); `order` when the kept rows are not A's own order; `map` and
      `from` as before. `_woLibBlend` takes `drop` first: the section out with
      its liturgy and texts (`_woUserClearedTypes`), its songs left in the
      order without a section (`_lbdUnplaceSong`), as the Builder's own
      Remove, and its `blendMap` entry let go -- all one Undo. Blend (n
      changes) counts drops too (`_spBlendChanges`); with nothing chosen it
      says "Choose B or Off for a section, or drag them into a new order
      first." The first blend's dropdown per section, ticks for the extra
      sections and source badges (`_spBlendModel`, `spoBlendPick`,
      `spoBlendAdd`, `spoBlendSrc`) are gone. Measured in the preview on the
      29 Nov order at 480px: B the original, 20 rows, B's own sections Off,
      Invocation set to B showing "This year's has no such section" beside
      B's words, "6 sections · 5 from A · 1 from B", Blend (1 change).
    - **Which liturgy is in use is read from the same copy as the order**
      (found 2026-11-16 in the live 29 Nov service: Behold 2023's four
      sections under No Communion's name). The page read the outline from
      the Builder's copy while it held the order (`_spOrderOutline`) but which
      liturgy was in use -- and so "the original", Remove's record, the blend
      -- from the template read from the database (`d.orderTpl`). Back from a
      Use (No Communion, 13:45) before its save had landed, the page compared
      No Communion's order with Behold, the liturgy used before it, and Reset
      to original rebuilt Behold under No Communion's record. Now every read
      goes through `_spTpl(d)`: the Builder's template while it holds the
      order (`WO.libTplOf`, the outline's own rule), else the stored one;
      `d.orderTpl` is only written (`_spLoad`, `_spOrderReread`) and read
      there. Back from the Builder (`llBackToLib`) waits on the save
      (`WO.libSaveNow`, `_soSaveSettled`) and reads the stored order again
      (`_spOrderReread`). The comparison names the file it was worked out
      against (`cmp.origId`), Reset and every Put back carry it, and
      `_woLibRestore` refuses a plan for another liturgy (code `changed`):
      in the Builder's copy against its template, on the stored rows after
      reading the order's template (a read that fails does not block); the
      page then reads the order again. **Opening the Builder from the page**
      (`_llOpenInBuilder`) waited only for the editor to show, which it
      already did when the Builder had the order, so it chose the Builder
      before the reload landed, the reload ended on the step chooser, and
      Use said "Open the order in the Liturgy Builder to put the liturgy
      in." It now waits for that load's own open (`WO.openedSeq`, moved by
      `openOrderInEditor` after `showOrderModeLanding`) and the order being
      current, and says when it never opens. Reset could not mend the 29 Nov
      service: the two files' parts share ids (`doc_1`..`doc_4`), so Reset
      paired Behold's parts with No Communion's. Use mends it: tried in the
      read-only preview, 30 sections, all 15 parts, "Same as the original"
      (the Roster's readings go in on the live site; the preview has no
      `/api`).
    - **Each reading in a section of its own, where the order has one** (the
      operator, 2026-11-16, of the mended 29 Nov service: all four readings
      under "1st Reading", its Psalm, 2nd Reading and Gospel Reading empty).
      A converted liturgy can mark several sections as the readings' kind
      (No Communion: 1st Reading, Psalm, 2nd Reading, Gospel Acclamation,
      Gospel Reading), but `_lbdFillReadings` put every reading in the first
      (`_lbdScriptureSection`). `_woReadingSecs(list)` (pure) finds, among
      sections of the readings' kind (`serviceSectionId === 'scripture'`),
      the one named for ONE reading -- "1st Reading", "Psalm", "Second
      Reading", "Epistle", "Old Testament Lesson", "Gospel Reading" -- and
      gives it that reading; a name that is not one reading's ("Scripture
      Readings", "Gospel Acclamation", "Gospel Verse") takes none, a section
      of another kind is never used, and a reading two sections are named for
      goes to neither, so it lands in the readings' section as before. The
      fill puts each reading there (else the readings' section), labelled by
      `_lbdSlotForRole` (READING_ROLES' label outside a template slot, so the
      psalm is still set L:/C:), and counts a reading as had in ANY section,
      or the ribbon's Roster readings would add a second. A Traditional or
      Contemporary order, whose one Scripture Readings section names no
      single reading, is as it was. LCD Projection draws a reading in any
      section; its own fill (`fillReadingsFromRoster`, its slots) is
      unchanged and skips the readings an order has noted. Measured in the
      preview (passages stubbed: no `/api`): Use No Communion on 29 Nov put
      Isaiah under 1st Reading, the psalm under Psalm, 1 Corinthians under
      2nd Reading and Mark under Gospel Reading, "Same as the original", and
      LCD Projection drew each in its section.
    - **The landing's cards, a year's two sections, and what Use adds** (the
      operator, 2026-11-17, four marked-up screenshots). **The landing**
      (`renderHub`): each card is one `<button class="ll-card">`, its
      coloured header with an arrow badge (`.ll-card__arrow`); the open
      buttons under them (`.ll-card__go`) and the body went, and asked, the
      header is 20px shorter than it was -- 62 to 42px on a phone, 92 to 72px
      on a desk. This Sunday went (and `_llSundayVerseLoad` with it): the
      Church Year (`.ll-row2--one`), then Recently Added. **A year's folder**
      (the Liturgies tab, `_spResHtml`): its **Liturgy App Files** first --
      EVERY one of the year, converted or saved (`_spReadyHtml(d, orderId,
      year, yearName)`; it showed only those with no document, and nothing
      when none), saying so when there are none -- then **Uploaded
      documents**, a section of its own (`.sp-docsbox`): a round + that
      uploads into that year (`spUpload('liturgy', year)`: `_spUpYear`, used
      by `_spUploadOne` for a file whose name gives no year) and, on a desk, a
      drop zone (`spDocsOver` / `spDocsLeave` / `spDocsDrop` ->
      `_spUploadFiles`, which `spUploadDoc` also calls; only a drag carrying
      `Files`, so a row dragged onto a year chip is not taken for one). This
      Year: this year's liturgy and its app files, then -- beside them on a
      desk -- its documents. A converted document keeps Converted and Use.
      The green + (`#litAddFAB`) is not drawn on a service's page
      (`#liturgyView[data-ll="service"] .lit-add-fab`). **Use's Add to it**:
      every Traditional part ticked at first (`u.extras` null until
      `_spUseState` fills it; another version starts again), **Select all /
      Select none** (`spUseAll('trad' | a file's id, on)`), and each part
      marked when it is like something already going in (`_spLikeOf` over
      `_spUsePieces`: this liturgy's sections, the parts ticked, the other
      files' sections ticked) -- amber "Like <section> · n% the same words"
      (runs of three words, `_spShingles` / `_spSimOf`, at least 30%), else
      blue "Name like <section>" (`_spNameAlike`, half the words of the
      shorter name, with `SP_SIM_STOP` -- prayer, day, advent, service... --
      left out, which were all noise). **Add from another liturgy**
      (`_spUseSuppHtml`, asked: other App Files, not only the Traditional
      parts): any other Liturgy App File of the service is added beside it
      (`spUseSupp`), its sections listed to tick (`spUseSuppSec`) -- at first
      only those with words like nothing going in -- each marked the same
      way, with its own Select all / none. **Compare side by side**
      (`spUseCompare`, `#spCmp`, z-index 10025 over the Use window's 10020):
      a column per liturgy -- this one, each other file added, the
      Traditional parts -- the rows lined up by name (`_spCmpRows`, pure: a
      section of no name there after its neighbour), each line lit green when
      it is in another column (the same words, or 60% of its runs of three)
      and amber when only here (`_spCmpLines`, pure), "In 2 of 3" on a row,
      what is not ticked dimmed; **Highlights** takes the colour off and puts
      it back in place (`spUseCmpHl`, `.spc--nohl`). A phone scrolls the
      columns sideways. Use carries the ticked sections (`spUseGo` -> `supp`
      -> `svlUseFromLibrary` -> `_svlApply`'s `more.supp`), and
      `_svlSuppInto` (pure but for its id makers) puts each after the
      section it follows in its own file, matched by name in the order (one
      the order has a section of the same name for, right after that one;
      before any match, before the first; none, last), its liturgy and text
      as this order's own (new `lbd_` source ids, gotcha 37), never its
      readings -- in the same Undo as the liturgy -- and notes them as a blend
      (`serviceLiturgy.blend` / `blendMap`), so the card's Sources lists them.
      Measured in the preview on 29 Nov: the landing at 480px (42px cards,
      no This Sunday), Advent's 2025 folder (App Files, then Uploaded
      documents with its +), Use of Behold with the parts all ticked, No
      Communion added (Invocation 100% like Behold's Section, Nicene Creed 90%
      like Affirmation of Faith, unticked), the window side by side with
      Highlights off and on, and Use putting 11 of its sections in after
      Confession with Sources 2; Undo took it back.
    - **A document says it was converted and where it is used; no App Files
      section** (the operator, 2026-11-17, the same day, crossing the
      section out in a past year and in This Year: "I want to only see if
      the uploaded doc has been converted and used. If used then it will
      look like the upper section of the 2026 folder. Clicking on the use
      button will direct the user to where it's being used. Also allow the
      user to use the same converted liturgy to more than one", and "Make
      the design more concise"). `_spReadyHtml` is gone. Each row is
      `_spDocRow`: its name; its kind, year as a chip that moves it
      (`.sp-ychip` -> `spYearMenu`), its lectionary letter and when it was
      added; ⋯ (`spDocMenu` / `spDocAct`: Preview, Rename, Change its year,
      Share); then Convert, or Converted (its menu) with Use -- and once one
      of its files is used, **where**: a row per service, as This Year's
      card shows one (`_spUseRowHtml`: date tile, day, kind and letter, In
      use or, for a past one, Used), and **Use for another service**
      (`spUseDoc(id, { another: true })`, which starts the window on a date
      not using it and marks one that does, "Uses this liturgy now"). A press
      on a use (`spGoUse`) opens This Year and lights its card (`.sp-flash`)
      for the coming service, else that service in the Liturgy Builder, whose
      Back bar comes back. Which services use which file: every order's
      liturgy, read lightly with the page and again with the order
      (`_spUsesLoad`: `svl:template->serviceLiturgy`, no `standalone_`, the
      date by `_mvOrderIso`), the coming one as the page reads it
      (`_spUsesFor` -> `_spUsesOf`, pure: the coming soonest first, then the
      past latest first). A Liturgy App File with no document (saved from
      the Builder, or its document removed) is a row of the list itself
      (`_spAppRow`: an APP badge, Use or its uses, ⋯ for Preview, Sundays,
      Share, Delete). This Year is this year's liturgy in use, then -- beside
      it on a desk -- its documents. The library box lost its `title`, which
      laid "Every year's liturgy for this service" over everything in it.
    - **A source is named as its document, and its year goes there** (the
      operator, 2026-11-17, on three marked-up screenshots). Sizes: the
      landing's cards 5px taller (47px on a phone, 77px on a desk), the Church
      Year 4px shorter (its tiles 86px on a phone, two rows; 108px on a desk),
      every Services card 5px shorter (`.ls-card__main` 111px, its text 2px
      less padding top and bottom: 118 to 113px at 480px wide). **Sources**
      on the in-use card ("name it the exact file name and also show if that
      is a word doc, pdf, google doc ... The year should be a badge hyperlink
      that directs them to where the file is stored in the app"): each source
      is named as its DOCUMENT's row is (`_spSrcLook`: the document through
      `_spOrigTarget`, its title else its file name, its kind by `_lfKind` --
      the row's own badge, small, and the kind's name under the name), else as
      its app file; a press on that previews it as before (`spoSrc`, now over
      `_spSrcRow`). Its year ("2025 · Year A") is a second button in the badge
      (`.spi-srcb__yr` -> `spoSrcGo`): the document's year folder with its row
      lit and in sight (`_spFocusOn`, whose toast now takes a `label`: "Here it
      is"), on this service's page or the page of the service it is filed
      under (`_spFocusNext`); an app file with no document, its own row in its
      year. The desk's "The liturgy of" heading keeps the app file's name: it
      names the liturgy, the sources name the documents.
    - **Show liturgy opens a window to edit the liturgy in** (the operator,
      2026-11-17, crossing out the list on the in-use card: "a window like
      the All Slides pad where the user can start editing the liturgy
      intended to use. But not exactly the same as that editor ... drag and
      drop to rearrange and also edit the header and content and add
      sections and remove. Make sure the changes are tracked against the
      original and give the option for the user to revert the entire
      liturgy to the original or just some sections"). The card holds no
      list any more -- the outline, its pen, bin, Reorder, + Section, Add
      words and drag are gone (`_spOutlineHtml`, `_spoPartHtml`, `_spDrag*`,
      `spoSec*`, `spoEdit`, `spoAdd*`, `spoPutBack/Gone/Sec`, and the
      `lhc_sp_liturgy_open` setting); **Show liturgy** (`spoShow`) and the
      line's **See** (`spoShowChanged`, at the first change) open `#spPad`
      (`spoPad`, `_spPadDraw`): on a desk a window 880px wide, on a phone the
      whole screen. It is a DRAFT (`_spPad.draft`, made by `_spPadFrom` from
      the same outline as before, `_spOrderOutline`): every section a card
      -- its grip, number, name typed in place (`spoPadTitle`), fold and bin
      -- and in it its parts: a liturgy part's name and words typed in place
      (`spoPadPartTitle`, `spoPadText`; a line of `---` a new slide, as All
      Slides has it), a text part moved or taken out, a reading or a song a
      locked row (the Roster's, the Songbook's), then **Add words** and
      **Section after it**; **+ Section**, Fold all, and the window's own
      **Undo** / **Redo** in its tools (a run of typing one step,
      `_spPadFocusIn` / `_spPadTyped`; Ctrl+Z outside a field). Sections
      and parts are dragged by their grips (`_spPadDrag*`, the body
      scrolling at its edges, the sections folded to their rows while one
      moves, a folded section taking a part dropped on its row). **Tracked
      against the original** as the card is: `_spPadCmp` runs `_spCompare`
      and `_spCompareSecs` over the draft (`_spPadItems`; a new section or
      part compared by its key, a section put back by its original id), so
      the bar says "Same as the original" or "Modified: ..." as it is typed
      (`_spPadMark`, debounced, never redrawing the fields); each section is
      tagged Renamed (and "In the original: ..."), Moved, Changed or Not in
      the original, each part Changed, Renamed, Moved or New, with its
      **Original** to see beside it; the original's sections and parts
      taken out show in place, struck through, with **Put back**. **Revert**
      on a section (`_spPadRevertSec`: its name, its parts' words and names,
      the parts added in it out, its own parts back from other sections and
      from being taken out, the original's order of them, and its place), on
      a part (`_spPadRevertPart`) and **Revert all to original** in the bar
      (`_spPadReset`: the added sections out, the original's back, every
      section reverted, every part added out, the original's order) change
      only the draft -- Undo or Cancel leaves the service as it was. **A part
      renamed** is now a change on the card too: `_spCompare` marks a
      matched part `renamed` (its original name) and every matched part its
      file index `fi` (`cmp.file`), `_spCmpCounts` counts `partRenamed`,
      `_spCmpBits` says it, and Reset to original puts the name back
      (`_spResetPlan` `put[].title`, written by `_woLibRestore`). **Save**
      (`spoPadSave`) sends `_spPadPlan(base, draft)` -- only what changed:
      `add` (a new section, or the original's put back with its layout
      entry), `edits` (words, matched to the slides as they were by
      `_woPadTexts` so an unchanged slide keeps its formatting and
      background; a part reverted to the original goes back as its own
      slides, `raw`), `fresh` (a part typed -- one left empty is not made --
      or the original's put back), `place` (a section's parts as listed),
      `remove`, `drop`, `titles`, `order` -- with `origId`, through `_spEdit`
      to `WO.libPad` (`_woLibPad`): ONE `_lbdChange` in the Builder's copy
      (one Builder Undo), its save waited on, refused (code `changed`) when
      the service's liturgy is another since the window opened. The moves
      come before the removals, so a part dragged out of a section that was
      then taken out is kept; a liturgy moved into a section keeps the
      Builder's rules (its id naming its section, the section it left noted
      as emptied of it, a second of one liturgy given a source of its own,
      gotcha 37). A section or a part taken out and put back in the window
      while the order still has it is KEPT, not copied again from the file
      (`_spPadPlan` maps it back to its own id), so its backgrounds stay.
      The window stays, with the draft and "Not saved", when the save does
      not go in; closing with changes asks first (Keep editing, Discard,
      Save; Esc keeps editing). The walk through does not start over it.
      Measured in the preview on the 29 Nov order: a section renamed, words
      added, a section dragged above Gather, a section taken out (shown in
      place with Put back), a section with words added after Confession, a
      part dragged onto a folded section, Revert on one section, Revert all
      back to "Same as the original" with nothing to save, and a Save
      through the Builder's copy as one Undo -- which the card's line and the
      Builder both showed, and one Builder Undo took back.
      **Its look** (the operator, the same day, on a screenshot: "Black cells
      with white texts, and thick black borderlines for the text input
      boxes"): every section's heading and every part's heading is a black
      bar (`#111`) with white words -- the section's number a white tile,
      the bins a light red (`#ff8f86`), the part's icon and revert gold --
      the part's bar edge to edge of its box (`overflow: hidden` on the
      cards); the words to type are a white box with a 3px black edge. A
      section of the original taken out keeps its struck-through look, and
      a reading or a song its plain row. Harness section 33.
    - **The landing's three ways in, bigger and glossy** (the operator,
      2026-11-17, circling the three cards: "make bigger", and "I want these
      buttons to look more obvious as 3 options, add some animations and
      gloss to entice users to tap on"). Each card (`renderHub`) is 72px on
      a phone (it was 47) and 104px on a desk (77): the icon on a round glass
      tile (`.ll-card__ico`, 46px / 58px), the title larger with a soft
      shadow, and the arrow a white pill in the card's own colour
      (`--ll-ci`) -- "Open" in words where the card has the room (three
      across from 1200px, or one a row between 769 and 1100px), a circle
      otherwise. The gloss: light over the top half (`.ll-card__top::before`),
      a bright edge above and a dark one below (`::after`), a shadow in the
      card's colour (`--ll-cs`); `isolation: isolate` keeps both under the
      words. The motion: the three rise in one after another as the page
      opens (`llCardIn`, 90ms apart by `--ll-i`, `backwards` fill -- a
      `forwards` or `both` fill would hold `transform: none` over the hover
      lift); a sheen (`.ll-card__shine`, `llCardShine`) sweeps each in turn
      every 5.5s; the arrow nudges (`llArrowNudge`); hover lifts 3px and pops
      the icon (`llIcoPop`), a press sinks. `prefers-reduced-motion` stops
      all of it and hides the sheen. Harness section 34.
    - **A service's page as the operator's mockup draws it** (2026-11-17, with
      a mockup: "Can you use this mockup to replace the current design of the
      individual service folders"; asked, the four kinds of file kept as they
      are, and a liturgy document's Convert, Converted / Use and where it is
      used kept on its row). The Liturgy Order tab (`_spOrderTab`, `.sp-lib.svp`)
      is two cards from `_spResHtml`: **Liturgy Library** -- a cream heading
      with its line ("Manage liturgy folders by year and work with the active
      liturgy."), a faint church drawn behind it (`SP_ART`, inline SVG) and a
      green **+ Add** (`spAddDocs`, which now holds every way to add: a
      liturgy, a Google Doc, photos / videos / files, a link, a liturgy text
      for the LCD, a year folder) -- then the year folders as chips
      (`.svp-year`: "This Year · 2026 B" filled green with a gold star, the
      past years with a folder and their letter, No year, All years, + Year;
      each still takes a row dropped on it), and on This Year the **Active
      Liturgy** (`_spMakeHtml` / `_spInUseHtml`, one layout on every screen
      now -- the desk's gold and green blocks and its rows of buttons went):
      a green bar ("Active Liturgy" and how it stands, `_spActHd`: Ready for
      Church Use, Written in the Builder, Not chosen yet, No date yet), the
      day on its tile with Change, **Source** (`_spSourcesHtml`: "Source", or
      "Sources" and a count when blended), the line ("Same as the original"
      or Modified with See and Reset), the readings button when it has none,
      then **Show Liturgy**, **Builder** and **⋯** (`spoMore`: the PDF,
      sharing it, the original file, Change or blend, Remove). **Files
      Repository** -- its heading and line ("Stored documents, videos, and
      links for this liturgy and year."), the four kinds as chips with their
      counts (`.svp-kind`; choosing one keeps the year, `spResTab`), and one
      box (`.svp-box`): the year with its letter and how many files, a round
      + that adds to that kind (into that year for a liturgy), the rows, the
      double-tap tip, and on a desk the drop zone (`.svp-drop`, the
      `spDocsOver` / `spDocsDrop` handlers on the box). A row
      (`_spDocRow`, `_spAppRow`) is its badge, its name, its kind, size
      (`fileSize`, `formatFileSize`), year chip, letter and when it was
      added, then **Preview** -- Open for a Google document or a link, Watch
      for a video (`_spOpenLook`, `_spOpenBtn`; the eye alone under 460px) --
      Share (`lfShareItem`) and ⋯, with Convert or Converted and Use, and the
      services using it, under it as before. A wide desk (1180px) puts the
      two cards side by side. The banner keeps its parts, its name 1.75rem
      (1.45rem on a phone) and the play button a square. The walk through
      finds the new parts (`.svp-lib`, `.svp-add`, `.svp-files`,
      `.svp-act .svp-builder`). Harness section 35.
    - **The Readings page, every part about 30px shorter** (the operator,
      2026-11-17, on a phone screenshot: "make all the elements 30px smaller
      so that each section can fit properly"). Scoped `#lectionaryHomeView`,
      CSS only: the heading (48px icon and 1.85rem on a desk, 36px and 1.3rem
      on a phone), the lectionary / Today chips and the date card with its
      Day / Week / Month, the season band (on a phone its colour beside the
      season and its words on a line under them; under 420px the colour's
      word alone, `.ll-band__clab` hiding "Liturgical colour:"), each
      reading's card (32px icon; its bar of buttons went the same day, next
      bullet), the Prayer of the Day and the buttons under them. Measured at 480px wide: heading 74
      to 44px, date card 116 to 83, season 134 to 100, a reading 171 to 140,
      the Prayer of the Day 235 to 201, the buttons 98 to 68; at 1400px:
      heading 104 to 73, season 59 to 46, a reading 180 to 148, the Prayer of
      the Day 120 to 92. Harness section 36.
    - **A reading's card, concise** (the operator, 2026-11-17, circling Open,
      Copy and Use in plan under a reading and drawing them up beside the pen:
      "make the readings card more concise"). `_readingSlotCard` puts the
      three and the pen in one `.ll-rcard__acts` in the card's top row, after
      the label: icons alone, each with its `title` and `aria-label` ("Open
      the passage", "Copy", "Use in plan"), 32px and 36px on a touch screen
      (`pointer: coarse`); the bar of three under the reference went, and the
      card ends in its own padding. The lectionary's "from the lectionary" /
      "changed" tag (`_markReadingsAgainstSource`) is appended under the
      reference -- `insertBefore(tag, acts)` would throw now that the actions
      are not the card's child. A card under 330px leaves its slot's coloured
      icon out (`@container (max-width: 329px)`; the label says which), and
      the grid sets four a row only when each card has room for its top row,
      by the panel's own width (`container: llslots` on
      `.lit-reading-slots-panel.ll-readings`): two under 1190px, one under
      600px, the screen rules kept for a browser without container queries.
      Measured: a card 140 to 110px on a phone (480px), 149 to 106px on a
      desk; at 1600px four a row of 295px, at 1400px with the sidebar open two
      of 499px. Harness section 37.
    - **The Prayer of the Day's card, concise** (the operator, 2026-11-17,
      next: "make the prayer of the day card more concise"). One column on
      every screen (`_dayPrayerCard`): a top row of the praying hands (32px,
      left out under 360px), the title (an evening service's badge beside
      it) and four icons -- Copy, Use in plan, Share, and Edit, or Type the
      prayer when there is none (`.ll-prayer__ib`, each with its `title` and
      `aria-label`; 32px, 36px on a touch screen) -- then the prayer, then
      where it came from (`.ll-prayer__meta`: the document, or typed here).
      The 54px icon column, the divider, the column of labelled buttons and
      the "Goes into this date's order (Liturgy Builder and LCD) and the
      bulletin" line went; that sentence is the prayer's `title`. Measured:
      no prayer 201 to 106px on a phone (480px); a 70-word prayer about 358
      to 268px there, 168px on a desk. Harness section 38.
    - **The Active Liturgy card on a narrow phone** (the operator, 2026-11-19,
      on a phone screenshot: the text "struggling to fit", a long name
      hyphenated -- "Commu - nion" -- and "for the year column - put the year
      above and the letter below"). The Source badge's name carries soft
      hyphens at its long words' syllable breaks (`_spSoftHyph`, pure: words
      of seven letters or more, between two consonants with vowels round them
      or before a consonant that opens a syllable, three letters at least
      either side, never inside th / ch / sh / ph / gh / ck / ng / qu / wh), so
      it breaks "(Commu-" / "nion)" on every browser -- `hyphens: auto` is
      set too, but needs a dictionary the browser may not have, and without
      one `overflow-wrap: anywhere` broke before the last ")". Original sits
      on the kind's line under the name, and the year column is the year over
      its lectionary letter (`.spi-srcb__yy`: "2025" / "Year A",
      `_llCycleFor`; a year with no letter alone). Up to 768px wide the card
      and its body are size containers (`svpcard`, `svpact`; not on a desk,
      where a container measures nothing from its contents): under 355px of
      body, Show Liturgy takes a row of its own and Builder the next -- the
      three need about 341px, and the menu ran off the card's edge at 375px;
      under 380px of card the heading drops its tick, so "Active Liturgy"
      stays on one line beside its badge; under 250px (a 320px phone) Change
      is its arrows alone (its title names it), and the badge's logo is 30px.
      Measured at 375px: nothing past the card's edge, the card 500 to 467px;
      at 320px the day's name two lines (it was four) and the card 575 to
      514px; at 480px and on a desk the buttons stay one row. Harness section
      39.
    - **A file's buttons, a small column on a phone** (the operator,
      2026-11-19, on a phone screenshot of the Files Repository: "make the
      action buttons smaller and also stack vertically and give more space
      for the name of the file and the description text" -- the name was
      squeezed to "(Communio / n)" beside three 42px buttons). Up to 600px
      wide a row's Preview / Open / Watch, Share and ⋯ (`.svp-row__acts`, a
      document's and an app file's rows alike) are a column down its right
      edge, 32 x 28px each with 4px between, icons only (each keeps its
      `title` and `aria-label`), the row's badge 36px and the row aligned to
      its top. A desk keeps its row of buttons with Preview in words.
      Measured at 375px: the name 195px wide (it had about 70) and two lines,
      the three buttons 92px tall beside it. Harness section 40.
    - **A file is deleted from its ⋯** (the operator, 2026-12-29, "Delete"
      written under Share on that menu: "please allow to delete added liturgy
      files"; the only way was a button in the preview window). Last on the
      menu, red (`spDocAct` 'del' -> `spDeleteDoc`; an app file's Delete red
      too); the preview's Delete (`lfDelete`) is the same one. The question
      says what goes (`_spDeleteSays`): for a Google Doc only the link here;
      an app file made from it, and services using that, stay (the app file
      becomes a row of its own, `_spAppRow`); a picture goes from Memories
      too (gotcha 228). `_litDelete` deletes the row, SEES it gone, and only
      then deletes the file, unless another item uses it. The item is off the
      list meanwhile, or a save already waiting would write it back, and on it
      again if the database kept it. The older `deleteItem` (Memories' Delete)
      waits for neither. `tools/delete-library-file-harness.js` (32 checks),
      with 11 mutation cases.

105. **The Slide Editor is a window, and the console's vertical band is
    zero-sum.** From the operator (2026-11-15), on a marked-up screenshot of
    the console: the Media Tray 5px taller and a brighter white "so that it
    shows the thumbnails better"; the Slide Editor panel removed and made a
    popup opened by double-clicking or tapping a slide or the projection,
    with the freed space "divided amongst the slides panel and the projection
    panel"; Barrier moved next to Songbook; All Slides on every section
    header "and also sub-section header".
    - **The panel did not change -- only where it lives.** It moved whole
      into `#lcdEditorPop`, ids and handlers intact, so every routine that
      writes to `#lcdLyricsEditorTextarea`, `#woPreviewScreen` or the
      formatting toolbar is untouched. The two gestures that already opened
      the pad (`_lcdBindEditorOpeners`: a double-click on
      `#lcdCompactRail .lcd-rail-slide-row` or on `#lcdProgramOutput`) now
      open the window too, and answer two TAPS as well -- a touch screen has
      no dblclick (gotcha 28) and the editor used not to exist below 1120px,
      but a window does.
    - **Open/shut is NOT the lock state.** Preview shuts the pad and keeps
      the window; Apply saves and shuts the window; so `_lcdPopOn` is tracked
      apart from `_lcdEditorUnlocked`. Every way out except Apply goes
      through `_lcdDraftGuard`, so held words are never dropped (gotcha 60),
      and `lcdCloseEditorPop(true)` is the forced path for callers that have
      already asked. The backdrop tells a click away from a drag that STARTED
      inside the window (`_lcdPopDownOnBd`), or selecting a long line and
      letting go past the edge would shut it mid-edit.
    - **`--lcd-ivory` and the rest are SCOPED custom properties**, defined on
      `.wo-main-content:not(.wo-song-order)` -- not on `:root`. The window
      lives outside that subtree, so `background: var(--lcd-ivory)` resolved
      to nothing and the panel rendered with a transparent header and body
      over the console: every rule matched, the colours simply did not exist
      there. `.lcd-editor-pop` is named on that selector for exactly this
      reason. Anything else moved out of `.wo-main-content` needs the same.
    - **The roll-up went with the column.** `_lcdApplyEditorRoll`,
      `.lcd-editor-rolled` and `@keyframes lcdEditorUnroll` are gone (they
      were the previous answer to the same complaint), and with them the
      clip measurement in `_lcdSizeWorkspaceColumns` and the
      `.lcd-editor-hidden` rules -- `_lcdSetEditorVisible(false)` shuts the
      window now and `lcdUnlockEditor` refuses to open one.
    - **The band is zero-sum, and that is the whole difficulty.** The
      projection is 16:9 and takes its HEIGHT from its column's WIDTH, so
      giving it the freed column made it 757x426 at 1536x695 and pushed the
      Media Tray 203px below the fold -- against 122px before, on the very
      change meant to make the tray taller. `_lcdBandSplit` (pure, run by the
      harness) settles it from three named figures: `LCD_TRAY_FLOOR` (145),
      `LCD_MIN_SCREEN_H` (300) and `LCD_OUTPUTS_MIN` (200). The screen's
      WIDTH is capped (the height follows it) and the box centres what is
      left. On a tall screen -- Full Screen, or any 1080p window -- nothing
      binds and the projection takes the whole column, which is where the
      freed width really pays.
    - **+5px could not do what it was asked to do.** At 137px the tray spent
      every pixel on its header, both rows of drawer tabs and the hint:
      measured, 8 tiles present and 0 visible. It is given its own content
      height now (capped at 0.42 of the band, which is almost exactly its
      chrome plus one row of 16:9 tiles), and the old second pass that took
      the console's overflow off the tray is gone -- it existed to keep the
      editor and the projection bottom-aligned, wrote 50px, and the
      stylesheet's `min-height` quietly overrode it anyway. Measured at
      1536x695: schedule 401 -> 628px, projection 517x291 -> 533x300, tray
      132 -> 199px with 7 of 8 thumbnails whole, and the console scrolls
      196px against 122px before. That scroll is the price, said plainly.
    - **FOUR rules cap the tray's height and the smallest wins**: the base
      `.lcd-lower-row` min-height (145), `LCD_TRAY_FLOOR` in the script, full
      screen's max-height (215), and the stacked band below 1201px (137).
      Move one on its own and nothing changes on screen.
    - **The tray is the one panel that leaves the parchment.** Its job is to
      show photographs and slide backgrounds truly, and the console's warm
      `#f7f3ea` tinted every thumbnail.
    - **Barrier is a property of the PROJECTION, not of one slide**, so it
      belongs on the console rather than behind a window nobody has opened.
      It keeps its id and handler. The controls row wraps to two lines at the
      operator's 1158px -- as it did before, with fewer buttons in less
      room -- and chasing one line is futile: `#lcdProjVerLabel` is dynamic
      and can carry a songbook version's name.
    - **The grid moved in every band, not only in Fixed mode.** Fixed is the
      default and the last word, but a half-updated column block is how the
      next person gets caught.
    `tools/lcd-editor-popup-harness.js` checks it, running `_lcdBandSplit`
    and the window's open/shut state machine rather than matching them. It
    replaces `tools/lcd-editor-rollup-harness.js`, whose whole subject is
    gone.

106. **The Songbook's song list folds, and the column takes the width.**
    From the operator (2026-11-15), on two marked-up laptop screenshots:
    "allow to collapse that song list so that more width space [is] given
    for the main layout. Expand it by 15px", and "Colour Navy blue" on the
    controls card. Asked: the 15px is the song column, on each side; the
    navy is the card with the key, view mode, notes, font and tiles.
    - **The wide layout only** (`sbm--wide`: wider than 820px -- a laptop, a
      tablet held sideways). A phone has no side list and keeps its white
      controls card.
    - **The list is drawn twice, always**: `.sbm-side__full` (the list, a
      fold button in its header) and `.sbm-side__rail` (an unfold button,
      then a 36px number per song -- the song in front gold, a medley's songs
      in a gold box, each named in its `title` -- and Add a song for a
      service's book). `.sbm-wide.is-side-closed` shows one or the other.
      So `sbmSideFold(shut)` is a CLASS flip, never `_sbmRender`: the score,
      the drawings and a take being recorded stay as they are. The column
      changes width, so it runs what a window resize runs --
      `_sbmMarksQueue` (the chord fit, `_sbmEvenRows`, the drawings) and
      `_sbmGuideCheck` -- and moves the focus to the button that replaced
      the one pressed.
    - **This device's**, like the font: `lhc_sbm_side_closed` = '1', and
      `_sbmSideShut` in the page for a browser that keeps nothing. Read by
      `_sbmSideClosed()` on every render.
    - **Folding must WIDEN the column, not re-centre it.** `.sbm-main` is
      capped (1090px: the old 1060 plus the 15px each side), so on a laptop a
      fold that only narrowed the grid track would have moved the same cards
      to the middle. Folded, the cap is 1306px (1090 + the 272px list - the
      56px rail). Measured at 1518px: the cards are 1054px beside the list,
      1270px folded; at 1024px, 716 and 932.
    - The Phone view's narrow desk (`body.sbm-phone-narrow`) still hides the
      whole list: its rule outranks the fold's, which uses no `!important`.
    - **The navy card** (gone on 2026-12-12: the redesign's controls card is
      cream on every screen, gotcha 153): `.sbm-card--controls`, the top bar's gradient. Its
      labels and the key's hint turn light, a pressed button (Liturgist
      Notes with notes) is gold rather than navy on navy, and the soft tiles
      (Record, Tracks, a gold one) are TINTS -- `rgba` see-through, which on
      navy read as dark smudges -- so they are laid on white
      (`linear-gradient(<tint>, <tint>), #fff`) and look as they did.
    `tools/songbook-side-fold-harness.js` checks it, running `_sbmSideHtml`
    and `sbmSideFold` rather than matching them.

107. **Refresh never leaves the page; nothing in the app reloads it.** From
    the operator (2026-11-19): Refresh on a banner "refreshes the entire app
    and brings the users to the main menu ... The users should be at the
    same page and receive the updates. This is especially important when
    the LCD receive updates are getting back online after a sudden internet
    outage." Measured in WebKit and Chromium before the fix:
    - **The offline bar's "Back online -- Refresh" called `location.reload()`**,
      and the app always starts on Home: an operator in LCD Projection, full
      screen with a slide on the wall, was put on Home with no order, no step
      and no slide, the projection window lost the page that drives it, and
      presenter full screen ended. It now calls `window.lhcRefreshHere`
      (the offline bar's block), which brings each part up to date where it
      stands: songs and orders (`window.lhcReloadData`: `loadSongs` and
      `loadOrders`, which redraw Home's cards and the Songs list), the
      Orders view (`WO.refreshHere`), the Roster's month
      (`RosterEngine.refreshHere`, which refuses while its own
      `STATE.rosterHasUnsaved` -- gotcha 29 -- and keeps both scrolls) and the
      Liturgy page (`LiturgyModule.syncFromBackend`). There is no
      `location.reload()` left in the app, and the harness keeps it so.
    - **`WO.refreshHere`**: the Orders list read again (`_ordersPreloaded`
      cleared, `silentPreloadOrders`); the Songbook open -> its own refresh
      (`sbmLiveRefresh`), nothing under it touched; LCD Projection -> the live
      sync (`_orderSyncTick`, now and at 0.9s and 2.2s: a change is acted on
      once seen on two readings, and a reading in flight swallows the first),
      which applies the change in place and keeps the slide on the wall and
      the projection window (gotchas 81-82), never a reload of the order --
      `selectOrder('service')` blanks the preview; the Builder and the
      landing -> `_orderSyncReload`. Changes not saved still save and wait
      first (five seconds), and after that Refresh brings the rest up to date
      and LEAVES the open order as it is (`keepOrder`, `kept`), where it used
      to reload and lose them.
    - **"Reload order" lands on the place, not only the step.** Where it
      lands is `_orderSyncWhere()`: 'service' (`lcd-console-open`), 'liturgy'
      (`_lbdIsActive`), null for the landing, 'song' only while the Song
      Order list really shows. It read `wo-mode-song`, which
      `showOrderModeLanding` sets too, so a reload from the landing opened
      the retired Song Order list. `_orderSyncReload` keeps `_orderSyncResume
      = { mode, target, live, fs, scroll }`; the resume in `openOrderInEditor`
      puts back the slide in front of the operator (`_orderSyncRestoreLive`,
      retried while the schedule is drawn) unless the notice named the item
      that changed (`_orderSyncRevealTarget`, as before), the console's full
      screen -- the landing keeps the BROWSER's own full screen on the way
      (`lcdToggleWorkspaceFullscreen(false, true)`), as it cannot be asked for
      again without a tap -- and the builder's scroll.
    Testing: `LHC_Net.mark(false)` then `mark(true)` raises the bar;
    "another device" is a doctored `SBQ.loadOrder`, set after the sync has
    taken its first reading. `currentOrderData` is not global: the order's id
    is on `#woWorshipOrder`'s `data-order-id`.
    `tools/refresh-keeps-place-harness.js` checks it, running
    `_orderSyncWhere`, `WO.refreshHere` and `window.lhcRefreshHere`.

108. **The Songbook's Refresh reads the takes again with the lines, and a
    read of the takes never empties what is held.** From the operator
    (2026-11-19): at a choir practice somebody changed the songbook, the
    others pressed Refresh, and "all the recordings were gone" until they
    closed the app and opened it again. Reproduced in Chromium and WebKit
    with every write blocked ("Make Room": 18 takes, then 0):
    - **A save of the choir parts gives every line a new id** and the
      database moves each take to its new line (gotcha 19). The saving device
      drops `lhcVoiceRec._loaded` (gotcha 22); the OTHER devices raise the
      banner, and `sbmLiveRefresh` read the songs and the lines again but not
      the takes -- still "loaded", filed under ids the score no longer had,
      so every badge read nought. Wherever the book reads a song's lines
      again it now calls `_sbmTakesStale(base)` (the store's `_loaded` and the
      Tracks list's `_sbmRecsAt` forgotten, read on the next draw): Refresh,
      and `_sbmChoirArrived`. Anything new that re-reads lines from the
      database does the same.
    - **`lhcVoiceRec.load` emptied the store before its read**, so a read that
      failed (about seven seconds to give up on a dead uplink) or was only
      slow left a score drawn meanwhile at nought. The store now stays as it
      is until the read lands, which replaces it whole; a take recorded here
      while it was out is kept, one deleted here stays deleted; a failed read
      leaves `_loaded` unset. And every view paints what the store holds AT
      ONCE, then again when the read lands (`sbBindChoirRecorders` -- every
      page of the song, not only the first -- the reading view's lyrics card,
      the song library's Choir parts tab).
    - **A failed read is tried again on the 30-second check** (`_sbmLiveCheck`:
      the song in front not loaded and no read out -> `_sbmRecRefresh(base,
      true)`), so a Refresh during a dropout heals by itself once the network
      answers. Takes changed on another device now forget the OTHER songs'
      stores too, read when shown: one recorded elsewhere for a song not in
      front stayed missing until the app was reopened.
    - **`_sbmRecRefresh(base, quiet)`**: quiet for a change another device
      made. Unquiet it fires `lhc:recordings-changed`, whose listener
      broadcasts `changed` AS THIS DEVICE'S and sets `_sbmLiveOwnAt`, so a
      check in the next 15 seconds took any further change -- the lines too --
      as its own and bannered nothing.
    `tools/songbook-refresh-takes-harness.js` checks it, running `load`,
    `_sbmTakesStale`, `_sbmRecRefresh`, `_sbmLiveCheck` and
    `sbBindChoirRecorders` against stand-ins.

109. **A song taken out of its section stays out -- the save's snapshot
    used to put it back.** From the operator (2026-11-19): in the Liturgy
    Builder, "Take out of this section" on a song in Praise & Worship did not
    stick, and adding the song to the Invocation then left it in both;
    removing it in the Songbook stuck. A song taken out stays in the order,
    in no section (`_lbdUnplaceSong`: `serviceSections` [] and `sectionId`
    '', and `_woSongsTakenOutOfSections` says it was on purpose). A save
    made away from the LCD schedule starts with `snapshotCurrentState`,
    which fills a missing `sectionId` in from the last save
    (`currentOrderData.allItems`) -- for the Song Order tab, where nothing is
    drawn -- and then wrote that back onto the song entry itself. So the
    song's own `sectionId` was its old section again, `_woSongSectionIds`
    (which falls back to `sectionId` when `serviceSections` is empty) put it
    there, the builder drew it there, and the save stored it there. Adding
    it to Invocation then found it placed, not loose, and made a second copy
    (`_lbdAddSong`). The fill-in now skips a song in
    `_woSongsTakenOutOfSections`, as `collectOrderItems`' own fallback
    always did. The Songbook's remove deletes the entry, which is why it
    stuck. Reproducing it in the preview needs `SBQ.loadOrder` stopped after
    the order is open: with saves held in memory the database still has the
    old section, and the order sync (`_orderSyncApplyDelta`) "corrects" the
    order back to it, which looks like the same bug and is not. The toasts
    that said songs "stay in Song Order" (retired) say where they are: at the
    foot of the page, in no section -- which is still where a removed
    section's songs go (`lbdRemoveSection`).
    **Then, the same day: taking a song out of a section removes it** (the
    operator: "make taking a song out of a section remove it entirely"). The
    song's menu in a section says **Remove from the order** (a bin, in red;
    it was Take out of this section), and `lbdUnplaceSong` takes the entry
    out of `songOrderSections` as the Songbook's remove does, with
    `_woUserClearedTypes.song` so a save may clear the last song -- one step,
    Undo in the toast, no question first. A song sung in another section is
    a copy of its own there (gotcha 55) and stays; an entry stored the old
    way, in several sections at once, only leaves this one.
    `tools/liturgy-builder-harness.js` checks both, running
    `snapshotCurrentState` over the real `collectOrderItems`, and
    `lbdUnplaceSong`.

110. **The builder starts people at the Liturgy Book, and works like a
    document.** From the operator (2026-11-20), marking up the phone builder
    and the Liturgy Book: "I want the Liturgy builder to resemble a workable
    word document", with sections dragged, added (a reading, a recitation, a
    song...) and renamed. Asked, they chose the bar below, Song -> Songbook
    and liturgy -> its words for a double-tap, and the intro, word for word.
    - **The phone's top bar** (`_lbdMbarHtml`): small 30px buttons -- the
      sections (the outline, `nav-toggle`, showing the number of the section
      you are in, `_lbdCurNum`, its name in the title), the PDF (`export-pdf`
      -> `_lbdExportMenu`: a PDF or a Word document, asked as a sheet; it was
      the PDF alone until 2026-12-20), collapse / expand all (`fold-all`, its icon and
      words saying which) -- then **the Liturgy Book**, gold, glossy, with a
      sheen sweeping it (`lbw-mb-book`, `flex: 1 1 auto`, two lines of words
      when narrow), then WhatsApp, Save, Load, undo, redo, small. At 375px it
      all fits in 355px. The desk ribbon's Liturgy Book is the same gold
      button (`lbw-rb--book`), first after Add Item (at the end a tablet
      scrolled it out of sight), and keeps its words on a laptop and tablet.
    - **A double-tap opens a part** (`_lbdDoubleTap`, from `_lbdOnClick`): two
      clicks within 400ms and 32px on one part -- since 2026-12-16 its own
      window (`lbdEditPart`, gotcha 178); until then a song opened in the
      Songbook and any other part in its All Slides. Never on the words being typed
      (`[data-field="slide"]`, `content-text`), a button, field or note, where
      a double-click selects a word. `.lbw-el` is `touch-action:
      manipulation`, so the second tap is not a zoom.
    - **A + between two sections** (`_lbdInsHtml`, between every pair; the
      end keeps Add a section): on a desk a dashed line and "Add section" on
      hover, on a touch screen always a small round +, hidden while a section
      is dragged. It opens `_LBD_SEC_KINDS`: a blank section (named New
      Section, its name selected to type), or Reading, Recitation (said
      together), Song, Prayer, Text slide -- each named for its kind and
      asking at once for what goes in it (`lbdAddSection(at, title, then)` ->
      `_lbdInsert(then, id)`) -- Sermon, Announcements. New sections carry no
      kind (`serviceSectionId` ''), so none becomes where the roster's
      readings land.
    - **A double-tap on a section heading renames it** (the operator, the
      same day; `_lbdHeadDoubleTap`, from `_lbdOnClick` beside the part's):
      two clicks within 400ms and 32px anywhere on the heading but its
      buttons and grip -- on the name too, where a double-click would select
      one word -- select the whole name to type over (`_lbdFocus(...,
      'select')`, the section menu's Rename). `.lbw-h` is `touch-action:
      manipulation`. Typing on the name, and the menu's Rename, are as
      before.
    - **Where to start** (`_lbdBookIntro`): once on a device
      (`lhc_lbd_book_intro_v1`), 1.4s after the builder first draws, never in
      the desk's Phone view (`__SBM_PREVIEW` -- so not in the read-only
      preview server either) nor over the Liturgy Book, a sheet or a menu;
      More > "Where to start designing" and `WO.lbdBookIntro()` play it
      again. It waits until the button has stopped moving (`_lbdWhenStill`):
      opening the builder slides the app's sidebar shut, and an intro aimed
      mid-slide put its arrow on Save. Then a layer over the screen that taps
      through but for its banner (z-index 3200): the screen dimmed but for a
      spotlight on the Liturgy Book; nine Bible pages flying behind; a large
      bow that draws and looses an arrow, whose tip lands on the button's
      edge (`_lbdIntroGeom`, pure) and wobbles; the button pulsing gold;
      fireworks; and a banner, "Start Designing the Liturgy from Here", with
      Open the Liturgy Book and Got it. Where they go is `_lbdIntroPlace`
      (pure): on a desk the banner under the button and the bow off to the
      side, so the arrow flies in level over the banner; on a phone a shorter
      banner over the button and the shot from below. A tap anywhere,
      Escape, a resize or 12 seconds end it; reduced motion shows the banner
      and a ring only. Testing it in a hidden pane or a background tab: the
      animations do not run, so pause them at a time
      (`getAnimations({ subtree: true })`, `currentTime = 2200`) and measure.
    `tools/builder-word-bar-harness.js` checks it, running the bar, both
    double-taps, `lbdAddSection`, `_lbdIntroGeom` and `_lbdIntroPlace`.

111. **The Liturgy Book is a document: it reflows, it is edited, and full
    screen asks for a hold.** From the operator (2026-11-20), the same
    mark-up: "Allow users to customize through Liturgy book"; Enter at the
    end of a slide makes a new one; drag, add and rename sections in its
    contents; "Better layout for buttons. Prioritise Fullscreen & PDF print,
    WhatsApp share"; fit the width, big and clear, with zoom; in full screen
    the content laid out as in the working mode, editable after a 2-second
    hold. Asked, they chose words that reflow (not A4 scaled) and white,
    black and gold.
    - **Reflow, not scale.** The page is the screen's width, at most 860px
      (`.lb2-page`, `.lb2-page-break`; no `210mm` on the screen), and the
      zoom is CSS `zoom` on `#lb2ZoomWrap` (`_lb2ApplyZoom`), so bigger is
      bigger words wrapped again. It used to be a `transform: scale` of an
      A4 page, capped at 100%, so a phone showed a 45% page. The fit is
      `_lb2FitZoom` (pure): 110% on a phone, 100-130% on a desk as its width
      allows; a size chosen is kept on the device (`lhc_lb2_zoom`,
      60-240%), and the % button fits again (`lb2ZoomFit`). Print and the
      PDF write `zoom:1` and `210mm` into their window, so paper is A4.
      Firefox before 126 has no `zoom`: the book is at 100% there.
    - **White, black, gold.** The book's style block and its renderer's
      inline styles were green; a fixed map turned them (the print window
      copies both), then a block of its own: a charcoal bar with a gold rule,
      a white page with a gold rule over the contents. The modal's inline
      background is `#e9e7e1`.
    - **The header**: Full Screen (gold), PDF / Print (white), WhatsApp
      (green) first, then the size (- % +), undo and redo -- now the
      builder's own (`lbdUndo` / `lbdRedo`; they were TODO), More (the
      Builder, chords, two columns, sync, save) and close. Book Mode ("coming
      soon") is gone from it. On a phone the late phone-fit block (gotcha 71)
      makes it two rows, all on the screen.
    - **The contents** (the index table): each row carries `data-sec`, a
      grip and a pen. The grip drags a section (`_lb2DragStart` ...
      `_lb2DragEnd` -> `_lbdMoveSectionTo`, one Undo), rows trading places
      under the finger by `elementFromPoint` -- a box's measured top is wrong
      inside Safari's CSS zoom (gotcha 71). The pen, a double tap or a
      double-click renames in place (`_lb2StartRename`: Enter keeps, Escape
      puts back). "+ Add section" at the foot offers the builder's kinds
      (`_LBD_SEC_KINDS`, gotcha 110), a blank one named at once in place.
    - **The words**: Shift+Enter or Ctrl+Enter (`keydown`, `_lb2OnKey`) is a
      new slide at the cursor, as in the Liturgy Builder (the operator, the
      same day): `_lb2Split` takes the words after the cursor out of the box
      (a selection goes first) and `_lb2NewSlideAfter(el, after)` puts them
      in a new slide after it, with its background, the cursor at its start
      -- at the end, an empty slide. Plain Enter (`beforeinput`
      `insertParagraph`) is a new line, except on a touch screen
      (`_lbdTouchKeys`: a phone's keyboard has no Shift), where at the end
      of a slide's words it is the new slide. Backspace at a slide's start
      joins it to the one before (`_lb2JoinBack`). A word kept on blur is a `_lbdChange`
      now (`lb2SaveSlideEdit`), so one Undo in the book and the builder.
      `_lbdCommit` redraws an open book after any change (`_lb2Rerender`),
      never under a word being typed (`_lb2TextSave`, and the focus check),
      keeping its scroll.
    - **Full screen** (`_lb2SetFullscreen`): the device's own where it has
      one (`requestFullscreen`, webkit's returning nothing -- no `.catch`), the
      header over the page rather than above it, the same zoom, so the book
      is laid out as it was; the device leaving it (Escape) leaves ours
      (`_lb2OnFsChange`). The words are read only (`_lb2Lock`,
      `contenteditable` false, the phone's long-press selection off) until
      held 2 seconds without moving 10px (`_lb2HoldStart`, a gold ring
      growing): then they open where the finger was, and the bar at the foot
      offers Done editing; it also leaves full screen and sizes the page. A
      menu opened in full screen is drawn inside it (`_lbdOpenMenu` appends
      to the full-screen element; only it is drawn).
    - **A song is the Songbook's, not its slides** (the operator, the same
      day: "show Lyrics or Choir mode ... Don't direct them to the
      songbook ... but please give the option"). Each song's page has a bar
      (`_lb2SongBarHtml`): **Lyrics**, and **Choir** where the song has
      choir parts (`_sbSongHasChoir`), as tabs, and **Open in Songbook**
      (`lb2OpenSongbook`: the book closes, `soOpenInSongbook` opens the
      Songbook at the song, and `closeSongbook` ends in `_lb2AfterSongbook`,
      which reopens the book at its scroll when the same order is still
      open). Since the same day's second round the tabs are **Lyrics**,
      **Chords** and (with parts) **Choir**, each song's own; a song not
      chosen for follows More's "Chords on every song" (`_lb2ShowChords`,
      which forgets each song's Lyrics or Chords and keeps its Choir).
      Lyrics (`_lb2SongWordsHtml`) is the Songbook's own source,
      `_sbmLyricsSource` in the key sung (`_sbmStepsOf`,
      `_sbTransposeHtml`), dressed as its Lyrics view -- gold section tags,
      bold black lines, a blank line 0.6em -- in the reader's Songbook fonts
      (`--lb2-words` / `--lb2-grid`). Its rules start `.lb2-page`, because
      the app's own `.wo-lyrics-section-header.verse` colours come later in
      the page and would win at equal weight; print copies them (they hold
      "lb2"). With the book's Chords on it is Chords + Lyrics: one
      fixed-width grid, `pre-wrap` (`break-spaces` wraps a line whose
      trailing space does not fit, before its last word), and a pair too
      long set smaller together by the Songbook's `_sbmFitChordPairsIn`
      (`_lb2FitChords`, from `_lb2ApplyZoom`: every draw, zoom and
      resize). Choir is Book Mode's read-only score (`_sbChoirBodyHtml` +
      `_sbChoirCss`), read once (`_sbLinesReady`, `_lb2ChoirAsked`) and
      said meanwhile. Which is this device's, per song
      (`lhc_lb2_song_view`: 'lyrics' / 'chords' / 'choir'). The song's slide
      boxes and the Editable badge went. Print hides the bar and its hint.
    - **A song's words edited in place** (the operator, the same day: "if
      the user double taps on the field, they can edit it here and it will
      sync with all other related functions"). Two taps within 350ms and
      32px on the words (`_lb2OnClick` -> `_lb2SongDouble`; in full screen
      the 2-second hold, `_lb2HoldFire`) make that song's words typeable
      where they are, in the view showing (`_lb2EditStart`): Enter a new
      line, Esc puts it all back, Save, Ctrl+Enter or a tap elsewhere keeps
      it (`_lb2EdEnd`), a bar (`#lb2SongEdBar`, drawn inside the device's
      full screen when there is one) with Cancel and Save. The Songbook
      notepad's rules (gotcha 65): only words that are lines, one a block
      (`_lb2SrcLines` over `_sbmLinesOf`; formatted text is refused, to the
      Songbook); the song held (`_sbEditClaim`, `_sbEditMayWrite`); not
      written over words changed underneath; in Chords a line left as it
      was goes back exactly as stored and a chord line typed goes back into
      the copy's own key (`_sbNpMap`). In Lyrics the chord lines are taken
      out of the box while it is typed -- hidden ones were still in the DOM,
      and a deletion across them took them -- and put back by
      `_lb2WordsMerge` (pure): each rides on the line under it, a line
      changed keeps the chords of the line it replaced (paired in order
      between the lines left as they were), a new line has none, a line
      taken out takes its chords. Saved through `_sbSetCopyWords`: the copy's
      words, the LCD's slides when the projected words changed
      (`_sbSlidesFollow`), the Songbook's quick sync, the order's save and
      the live nudge, with Undo on the toast (while nobody changed them
      since) -- the book's own Undo is the builder's, which does not hold a
      song's words. `_sbSetCopyWords` and `_sbmPadSaveSong` now draw the
      Songbook only while it is open (`_sbmBookOpen`): drawn hidden, it
      measured every page as nothing. A double-tap on the Choir score opens
      the choir pad over the book (`_sbOverviewOpen`, z-index 3650 over the
      book's 2210) at the moment tapped (its `s:` anchor), leaving the
      device's full screen first; a saved arrangement redraws the book
      (`lhc:lines-changed`). Closing the book mid-edit keeps what was
      typed.
    - Testing in the hidden preview: focus and blur do not fire, so a word
      typed is not saved there; drive `beforeinput` and pointer events, and
      scroll the contents into view first (`elementFromPoint` sees only what
      is on the screen).
    `tools/liturgy-book-doc-harness.js` checks it, running the fit, the
    zoom kept, the drag's drop, the keys, the new slide and the join, the
    song's bar, words and way to the Songbook, the double-tap, the words'
    merge and the end of an edit.

112. **An upcoming order follows the Roster -- its readings and its Prayer
    of the Day -- live, on every device that holds it.** From the operator
    (2026-11-21), on 29 Nov: the Roster had been changed (Isaiah 40:3-5,
    "Mark 1 :1-3", '-' for the Psalm, the 2nd Reading blank) and the LCD
    still projected the lectionary's -- what the order took when its Liturgy
    App File was used on 16 Nov; the fill (gotcha 48) only ever added a
    missing reading. The Roster and the Readings page (one store, gotcha 5)
    dictate the readings, the Readings page the prayer, even over what the
    file says; asked, the operator chose "Also live on open screens" and that
    '-' or a deliberate blank (`__BLANK__`) takes the reading out.
    - **What to do** is `_woFollowPlan(raw, have, noted, titles)` (pure):
      `raw` the Roster for the date read fresh (`_woRosterRawFor`, the four
      roles only; `_woRosterRawOf` -- a reference tidied by `_woRefTidy`,
      "Mark 1 :1-3" to "Mark 1:1-3", or 'none'; an empty cell or TBD says
      nothing); `have` the order's readings by role (`_roleForSlotLabel`);
      `noted` `template.rosterReadings`, `titles` the new
      `template.rosterReadingTitles` (the title each was put in under: the
      service's canonical "Psalm 80:1-7" for a Roster's "Ps 80"). In step when
      the reading is the Roster's (`_woRefKey`: case, spaces, dashes,
      "Psalms") or what it was given for the Roster's reference as it now is;
      otherwise `replace`, or `remove` for 'none'. A reading the order lacks is
      still the fill's. No exception for a reading edited by hand: the Roster
      dictates, so a stale save from another device that writes an old
      reading back is replaced again on the next check.
    - **Who applies it**: the device that HOLDS the order (`_woFollowHeld`:
      LCD Projection in the page, else the builder, upcoming, not a songbook).
      The builder on its data (`_woFollowIntoData`: one `_lbdChange`, the item
      keeping its id, section and slot, each slide the background of its
      place); LCD Projection on its schedule (`_woFollowIntoLcd`: the LCD's own
      `removeScriptureKeepSlot` then `insertScriptureIntoBox` into the slot the
      banner leaves -- `host.children[at]`; a reading the schedule drew into
      its template's slot has NO `data-section`, and `_emptySlotFor` by that
      found nothing, so the first try removed the 1st Reading and put nothing
      back -- one `_lcdPushUndo`, backgrounds re-pinned, `autoSaveOrder`).
      Never the reading whose slide is on the wall (`_lcdOnAir`), which waits
      for the next check (gotcha 81), nor under typing or words held in the
      slide editor; `_woPrayerIntoLcd` now waits likewise. Nothing is written
      to a stored order nobody holds: the order sync cannot redraw readings
      (`_ORDER_SYNC_ADDABLE` has no scripture), and a stored write raced a
      holder's autosave. No Undo is offered: the Roster would be followed again.
      The toast names each change ("First Reading: Isaiah 40:3-5; Psalm and
      Second Reading taken out (none on the Roster)").
    - **When**: on every opening (`_woAutoReadings`: the follow FIRST, then the
      fill -- the other way round the fill noted the old reading as the
      Roster's; the fill and the mend stay once a session); every 30 seconds
      while held (`_woFollowTick`: follow, fill, then `_woFollowPrayer` with
      `SBQ_PRAYERS.get(iso, { fresh: true })` through the existing
      `_woPrayerIntoData` / `_woPrayerIntoLcd`), in a hidden tab only while
      something is on the wall; and 0.8s after this device saves a reading or
      a prayer (`lhc:readings-changed` from `SBQ_READINGS.setReference` and
      `SBQ_ROSTER.saveEdits` when a reading role is in it; `lhc:prayers-changed`
      from `SBQ_PRAYERS.saveMany` and `remove`). The fills (builder and LCD) now
      note a reading they already had only when it IS the Roster's
      (`_woLcdHadRef` for the LCD), and note titles.
    - **A special liturgy's own wins at Use**: readings already go on the
      Roster (gotcha 104). The prayer now too: `_spFilePrayer(data)` reads the
      file's Prayer of the Day part through the new `lhcDayPrayer.words`
      (after "Let us pray", speakers and Amen aside, '' for an empty "C :";
      a converted PDF's part has no heading slide and opens with the lead-in
      itself, "L: Let us pray …", which is taken off only when a stop follows
      it -- "Let us pray for the whole people of God" is a prayer. Live,
      2026-12-05: the 3rd Advent's went onto the Readings page as "Let us
      pray … Stir up the wills");
      the Use window's Readings step offers This liturgy's (default) or The
      Readings page's (`spUsePrayFrom`), and `spUseGo` writes it with
      `SBQ_PRAYERS.set`, noting `use.prayer = { text, was, wasFile, wasOcc }`
      (kept by `_svlApply`). Remove puts the old one back -- or takes it off --
      while the Readings page still has the liturgy's (`_spUnusePlan`'s `pray`,
      `prayKept`). After that, an edit on the Readings page is followed.
    - **The service page says what differs from the original**
      (`_spFollowHtml` over `_spFollowData`, under the comparison on the
      Active Liturgy card): the Roster's readings against the file's own
      (`_spFileReadings`), else the lectionary's (`SBQ_LECT_SOURCES.getLatest`,
      now read by `_spLoad`, `d.lect`), each with its original; the Readings
      page's prayer against the file's own; and, when the stored order still
      holds a reading the Roster has changed or taken out, **Update the order
      now** (`spoFollow`: the Builder opens it and `WO.followRosterNow`).
    - Testing in the preview: there is no `/api`, so stub
      `LiturgyModule.fetchPassage`; the order sync is harmless here (saves
      stubbed, stored order unchanged).
    `tools/follow-roster-harness.js` checks it, running the plan, the
    builder's apply, `lhcDayPrayer.words`, `_spFilePrayer`, Remove's plan and
    the card's comparison.

113. **A PowerPoint is a shared file, a full-screen picture, and never an
    animation.** From the operator (2026-11-22), on a marked-up screenshot of
    the console: the presentation folder stored in Supabase and usable by
    everyone; two ways into a section (drag from the folder, or the section's
    burger); the projection full screen "just like how the slideshow mode in
    PowerPoint looks like"; animations; a faster, sharper, more accurate
    import; and a phone able to upload and place one.
    - **ANIMATIONS ARE NOT POSSIBLE ON THIS PIPELINE, and the reason is worth
      keeping.** Every deck goes `/api/convert-pptx` -> CloudConvert -> PDF ->
      pdf.js -> JPEGs, and a flat image cannot animate. The only route that
      could is `/api/convert-pptx-to-slides` (Drive -> Google Slides, embedded
      by `pageId`), and probed on live on 2026-11-22 it answered *"The server
      is not configured to convert presentations (Google OAuth credentials
      missing)"* -- so it has never run in production, which is also why the
      CloudConvert fallback is the only path anybody has seen. Enabling it
      needs a Google refresh token carrying `drive.file` AND
      `presentations.readonly` in Vercel, and even then it would give
      slide-level transitions and entrance animations only: a Google Slides
      embed is cross-origin, so builds that advance on a click inside one
      slide cannot be driven from the console. Asked directly, the operator
      chose to leave animations out for now.
    - **The folder was shared in name only.** The FILE went to Supabase
      Storage from the first day; the tray's index row did not. A document is
      stored by `_lcdIngestTrayFile` with `url` / `path`, and
      `_sbSaveBackgroundToSupabase` read `cloudUrl` / `storagePath` -- so it
      returned before writing and every PowerPoint anybody added stayed on the
      one laptop that added it. `_bgShared(bg)` is now the single place that
      decides what a media record's address and path ARE, and both shapes go
      through it.
    - **The drawer has to travel with the file.** `lhc_backgrounds` carried no
      category, and `_lcdItemCategory` answers `'background'` for a row
      without one -- so a shared deck would have arrived in the one drawer
      that cannot render it. `migrations/2026-11-22_lhc_backgrounds_category.sql`
      adds it. Until it is run, PostgREST refuses the WHOLE row for an unknown
      column and the whole SELECT for an unknown column, so both directions
      fall back once and remember (`_bgCatColumn`): the file is shared without
      its drawer rather than not shared at all. Verified against the live
      database with the column genuinely absent -- the shared index still
      loaded its four rows.
    - **A slide was CLIPPED, not shrunk.** It was drawn inside
      `.projection-content`, which is inset by the safe-zone barrier (5% a
      side) and is `overflow: hidden`, while `.projection-slide` sized itself
      against the VIEWPORT (`max-width: 100vw`). So the image was laid out at
      full screen and then cut off by the inset box. Measured in the real
      projection document: **81% of the screen visible, the outer 5% of every
      edge gone** -- at 1920x1080 that is 96px off each side and 54px off top
      and bottom, which is a deck's own margins and often its footer.
      `#projSlide` is now a layer of its own at z-index 2, outside the
      barrier: measured 99.9%. The barrier is for WORDS, which a livestream
      overlay can cover; a deck is already laid out for a whole screen.
      Measured again after switching to a text slide: the barrier comes back
      and the layer empties. `#projBlank` is 99999, so Blank still covers it.
      Every branch that REPLACES the words (`text`, `video`, `clear`) hides
      the layer; `background`, `videoBackground`, `barrierUpdate` and
      `alignUpdate` must NOT -- they arrive while a deck is on the wall.
    - **The import rendered every page at a fixed `scale = 2`.** A 16:9 deck
      exports as a 720x405pt PDF page, so that is a 1440px raster stretched
      1.33x on a 1080p projector -- which is why an imported deck looks softer
      than the same file shown from PowerPoint. `_lcdScaleForWidth` asks for
      the projector's own pixels instead (`_LCD_PAGE_WIDTH` 1920), held
      between 1.5 and 4 so a page already wider than the projector is not
      enlarged and a tiny one cannot ask for a 10,000px canvas.
    - **...which made the old loop dangerous.** It started every page at once
      and held one canvas per page until the last finished; at the sharper
      size a 30-page deck is ~250MB of canvas in the air, on the laptop that
      is running the service. Pages now go through a pool of
      `_LCD_PAGE_POOL` (3) and each canvas is released (`canvas.width =
      canvas.height = 0`) the moment its JPEG is out. pdf.js decodes serially
      anyway, so the pool costs no wall-clock time. A page that will not
      render is counted and passed over rather than stranding the import on
      its progress bar.
    - **One folder, three ways in.** A deck imported straight into a section
      used to exist only inside that order, so a month later nobody could find
      it and the same file was uploaded again -- which is how Storage filled
      with copies. `_woRememberInFolder` registers every upload in the shared
      folder (documents only, once per storage path), so the burger, the tray
      and a drag all put a file in the same place.
    - **The burger is the phone's only way to the folder**, because the Media
      Tray is `display: none` below 1201px -- the console gives that band to
      the schedule (gotcha 105). Add presentation opens on the **Folder** tab
      when there is something in it and on **Upload** when there is not, and
      the window is moved to `<body>` so nothing can clip it.
    `tools/lcd-pptx-harness.js` checks it, running `_bgShared`,
    `_lcdScaleForWidth`, `_woSlidesFolderItems` and `_woRememberInFolder`
    rather than matching them.

114. **The browser's confirm() goes, the folder gains a file only on upload,
    and the Media Tray is served before the projection.** Three things the
    operator reported after #522 went live (2026-11-22), two of them caused
    by #522 itself.
    - **`window.lhcAskToast(o)`** is the same question as `lhcAskDelete`
      asked as a TOAST from the foot of the screen, which is what the
      operator asked for on a screenshot of the browser's own dialog over the
      console ("Toast"). It is general rather than scoped to one view: the
      Songbook already had a toast of this shape (`_sbmAskUnsaved`) but it is
      dressed in `.sbm` and lives inside the songbook modal. Resolves TRUE
      only on the action button -- Escape, Cancel and a tap elsewhere all
      resolve false, and that tap's click is swallowed, or the press carried
      on to whatever was underneath (in the Media Tray, the very tile it was
      asked about). The Media Tray's removal and taking a presentation out of
      a section both use it; `removePptFile` is split so the question does
      not block, with `_removePptNow` doing the work.
    - **CSS at the top level, and watch which copy an anchor matches.** The
      toast's rules first landed inside a `@media (max-width: 640px)` block,
      because the anchor used (`  .lhc-ask-backdrop {`, two-space indent)
      matched the PHONE copy of that rule rather than the top-level one at
      column 0 -- and the assert passed, because there was exactly one at
      that indentation. Everything rendered unstyled on a desk: plain text at
      the foot of the page. When anchoring a CSS insert, check the
      indentation says what you think it does, and that the insert is not
      inside an `@media` (`.count('@media')` between the `<style>` and the
      new rule).
    - **A file already in the folder must not be filed again.** `#522`'s
      `_woRememberInFolder` registers every upload, and expanding a tray
      document RE-UPLOADS it (`_lcdExpandDocIntoSection` fetches the stored
      copy and hands it to `addSlidesFromFiles`), so the new storage path
      defeated the path-based dedupe and one drag out of the tray made a
      second identical tile in the drawer. `addSlidesFromFiles` takes
      `opts.fromFolder` now, which the folder's own expansion sets. The Media
      Tray gains a file ONLY from an upload -- a local file or a link -- and
      never from putting one into a section.
    - **Splitting a function leaves its locals behind.** `_removePptNow` read
      `name`, which lived in `removePptFile`. A bare `name` in a browser is
      `window.name` -- the empty string -- so nothing threw and the toast
      simply read '"" removed'. Anything split out of a function has to be
      re-read for the locals it was standing on.
    - **The tray is served FIRST.** `_lcdBandSplit` used to give the row the
      band less the tray's FLOOR (145), let the projection grow into whatever
      that allowed, and hand the tray the remainder -- measured at 1536x695,
      the tray's bottom edge 180px below the fold with the console scrolling
      196px. The tray's real need is reserved up front now and the projection
      takes the rest, with `LCD_MIN_SCREEN_H` down from 300 to 200: asked
      which should give on a short screen, the operator chose the projection
      ("just a bit shorter"). Measured after: the tray 100px higher and the
      scroll halved to 96px; in **Full Screen** -- where the app's 213px of
      header above the console goes away -- the tray and all eight tiles are
      fully on screen with nothing to scroll, which is the state the request
      describes. In a window at 695px of viewport the two genuinely cannot
      both fit: 200px of projection plus its 146px of chrome plus a 199px
      tray plus the 41px topbar is 586px under a header that starts at 213.
    `tools/lcd-pptx-harness.js` covers the toast, the dedupe and the split;
    `tools/lcd-editor-popup-harness.js` covers the band, including that the
    tray's share is reserved before the projection rather than left over.

115. **A presentation page is `.wo-ppt-page`, and the projection paths were
    the last to be told.** From the operator (2026-11-23): Project on a chosen
    page opened "all the way from the start of the liturgy"; folding a section
    jumped the rail back to whatever is live; a page showed as "a small card at
    the center" rather than full screen; and they asked for "a seamless
    experience ... just like Easy Worship". Three of the four are one root
    cause. A deck has been drawn as one `.wo-ppt-page` slide box per page for a
    while, and every list, rail and menu was taught that (gotcha 73) -- but the
    three paths that decide what goes on the WALL still asked about
    `.wo-ppt-slide`, and `_buildWofsSlides` about the `.wo-local-slides`
    container. Measured on a real 19-page deck: 19 `.wo-ppt-page`, **0** of
    either. So a page was carried along as an anonymous slide box.
    - **`_isPptPageEl` / `_pptPageAt` are the one reader** (`.wo-ppt-page`, and
      `.wo-ppt-slide` for an order saved under it). `_isPptPageEl` is a class
      test and nothing else, so the pure `_wofsKeys` can use it; `_pptPageAt`
      adds the deck and the page from `currentSermonSlides`. Page **0** is a
      page: the index is checked with `isNaN`, never `!idx`, or the first page
      of every deck -- the one Project lands on most -- reads as missing.
    - **Where Project starts.** `_doFullscreenOverlay` looked for a
      `{ type: 'ppt' }` entry, which `_buildWofsSlides` makes only for the
      legacy container, and the `selectedSlideBox` fallback sat behind an
      `else if`. With a page selected the first branch was ENTERED, matched
      nothing, and the fallback never ran: `_wofsIdx` stayed 0 -- the start of
      the liturgy. The three lookups are tried in TURN now -- legacy entry,
      then `selectedSlideBox`, then `_selectedPptContainer` -- and a page is
      found because it is an element of `_wofsSlides` in its own right.
    - **Arrowing into a deck put NOTHING on the wall.** `navigateRegularSlides`
      walks `.wo-slide-box`, which a page is, and handed it to `selectSlideBox`,
      whose ppt branch tested `.wo-ppt-slide` -- so a page fell through to the
      text branch, found no `.wo-slide-line`, and projected an empty slide.
      Measured: arrow right from the liturgy slide before the deck and the
      Program box held no slide image at all. `_wofsRender` had the same test,
      so the presenter overlay drew a blank too. That is most of what "seamless
      like Easy Worship" was asking for.
    - **`_wofsKeys` keyed every page alike.** A page carries no `data-song-id`
      and no `data-liturgy-id`, so it came out `box::1`, `box::2`... sharing
      the empty key with any other keyless box, and a rebuild after another
      device's change (gotcha 82) landed on the wrong slide.
    - **Full screen is `width`/`height`, not `max-width`/`max-height`.** A page
      smaller than the screen sat at its own size in the middle of it -- the
      "small card" for a deck exported at 1280. The real projection window was
      already right (`#projSlide`, gotcha 113); what was wrong was the
      presenter overlay and the Program box.
    - **A page is laid OVER a preview box, not inside its padding.**
      `.wo-preview-screen` keeps 30px for words. Measured at 1158px: a
      1920x1080 page drew 246x139 in a 356x200 box -- **47.9%**, a small card
      with the panel showing round it. `.lcd-slide-bleed` is absolute at inset
      0 with `max-width/height: none` and a black ground, as `#projSlide` is:
      **98.9%**, the rest being the box's own 1px border. Four call sites used
      to zero that padding inline and none ever restored it, so the first TEXT
      slide after a deck lost its margins too; the padding is given back now
      and the class makes it irrelevant for an image.
    - **Folding a section** (`lcdToggleSectionCollapse`) rewrote the rail
      without `_lcdRailHoldScroll()` first, so the scroller clamped to the top
      and the watcher revealed the selected row -- gotcha 73, which every other
      editing path already obeys. Measured: scrolled to 5600 with the live page
      deep in a deck, fold a 5-row section (51 rail rows -> 46), drift **0**.
    - **The Slide Editor must not open over a page.** `selectSlideBox` turns it
      back on for an in-system slide well before it finds out what it is
      holding, so the ppt branch shuts it again, as `projectPptPage` always
      did. A page has nothing for the editor to act on (gotcha 105).
    - **The presenter filmstrip labels an element from its `.wo-slide-line`
      text**, which a page has none of, so a 19-page deck was 19 blank
      numbered thumbs. It shows the page's own picture now, as the legacy
      entries beside it already did.
    - Opening a .pptx without rasterising it is **not possible on this
      pipeline**, for the same reason animations are not: see gotcha 113.
    `tools/lcd-pptx-harness.js` checks it, running `_isPptPageEl`, `_pptPageAt`,
    `_wofsKeys` and the slide-picking prefix of `_doFullscreenOverlay` itself
    rather than matching them; 14 of its checks fail on the source before it.

116. **A deck CAN play with its animations -- by not going through the image
    pipeline at all.** From the operator (2026-11-23), after being told twice
    it was impossible: "for all .pptx with animations (including canva),
    provide a way to insert them and ensure good visibility and presentation
    as well as the animations embedded." It is impossible on the pipeline in
    gotcha 113 -- CloudConvert to PDF to pdf.js to JPEG, and a flat picture
    cannot animate. The answer is to hand the real file to something that can.
    - **Microsoft's own viewer needs no key, no OAuth and no account.**
      `view.officeapps.live.com/op/view.aspx?src=<public url>` renders a real
      .pptx, and Supabase storage URLs are already public. Measured on the
      church's own 19-page deck: it renders ("SLIDE 1 OF 19"), it **frames**
      with no X-Frame-Options block, and it offers **Start Slide Show**, which
      is PowerPoint's real slideshow. `view.aspx`, NOT `embed.aspx`: embed
      renders slides as flat pictures, which is what we already have.
    - **Nothing can press Start Slide Show for the operator.** The viewer is
      another origin, so no script of ours reaches inside it, and slideshow
      mode has no URL of its own -- it is client-side state. So Microsoft's
      banner and toolbar ARE on the wall until somebody presses it, which is
      the one thing gotcha 75 says must never happen. The operator is told,
      once per deck per session, and told to use Blank as cover.
    - **Opening the same file twice at once breaks it.** Office answers
      *"PowerPoint stopped responding"* when a second session opens the same
      document. Found while testing with the file open in another tab.
    - **Canva's PPTX export flattens most of its own animations**, so for a
      Canva deck the faithful route is a share LINK or an MP4 export, not the
      .pptx. Hence mode `'link'`, which takes either and plays whatever that
      source plays; an MP4 is given a `<video>`, anything else an iframe.
    - **Pictures are still converted and kept whatever the mode**, and are
      what goes up when the uplink is down (`_pptLiveOk` asks `LHC_Net`, not
      `navigator.onLine`, which answers true on church wi-fi with a dead
      uplink -- gotcha 88). The operator chose that fallback over a warning.
    - **Every deck already in a service had no original to play**: the import
      had the .pptx URL and threw it away. It is kept now
      (`sourceUrl`/`sourcePath`), and for older decks `_pptSourceUrlFor`
      finds the file in the shared folder BY NAME -- #522 files every upload
      there. By name, never by storage path: the path carries the upload's
      timestamp, so one deck uploaded twice has two paths and one name.
    - **A live deck goes in the `#projSlide` full-bleed layer**, for the same
      reason a picture does (gotcha 113): inside `.projection-content` it is
      inset by the safe-zone barrier and clipped.
    - **The generated projection document is a JS string, and `node --check`
      cannot see it.** A patch spliced the builder's own `BS` variable into
      that string; it PARSED -- string plus identifier is valid JS -- and was
      a ReferenceError waiting on the projector, with the whole suite green.
      The harness now BUILDS that document and parses the script inside it.
      Write the generated code so it needs no backslashes at all: DOM calls
      rather than `innerHTML`, double quotes inside single-quoted strings.
    - `escapeJsArg` escapes a value FOR a JS string; **the quotes around it
      are the caller's** (gotcha 47). Without them the handler read
      `WO.pptPlayMenu(wo-section-doc9,this)` -- a bare identifier -- and the
      menu silently never opened.
    - **Google Slides is preferred where it exists** (the operator, asked
      after seeing Microsoft's banner on the wall: "do the google slides route
      instead"). `_pptLiveEngine` answers `'slides'` when the deck carries a
      `googleSlidesId`, `'office'` when only the .pptx is to hand. Slides wins
      for two reasons: `rm=minimal` puts **no third-party chrome** on the
      wall, and a Slides deck is addressable per slide
      (`/embed?...&slide=id.<pageId>`), so the rail still drives it -- where
      Office's slideshow is client-side state with no URL to address. It is
      **not** necessarily better fidelity: Google CONVERTS a .pptx on import,
      which is lossy, where Microsoft RENDERS it; and Google's own help warns
      some animations may not run in a browser. Which effects survive is
      unverified on both routes.
    - **An embedded deck must not go into `.projection-content`.** That box is
      inset by the safe-zone barrier and clips what it holds, so the
      `iframeEmbed` path -- the one the Google Slides route has always used --
      lost the outer 5% on every edge. It goes through `_showProjLive` now,
      the same full-bleed layer a picture uses. This was waiting for the day
      the Slides token landed, with nothing exercising it.
    - **The Slides route is one human step from working, and that step is not
      ours.** `/api/convert-pptx-to-slides` and `/api/slide-page-ids` are
      written; the OAuth consent screen was published on 2026-08-16 (so tokens
      no longer die after 7 days -- the proof is `refresh_token_expires_in`
      being ABSENT from the token response, not the console). What is missing
      is a refresh token carrying `drive.file` AND `presentations.readonly`,
      set as **`GOOGLE_SLIDES_REFRESH_TOKEN`** in Vercel, then a redeploy --
      env vars only apply to new deployments. Use the dedicated variable, not
      the shared `GOOGLE_REFRESH_TOKEN`: re-consenting the shared one once
      took roster calendar sync down with it. Until then every import falls
      back to CloudConvert, which is exactly today's behaviour, so nothing is
      broken while it is outstanding. See HANDOFF.md section 2.
    `tools/lcd-pptx-harness.js` checks it, running the mode, the engine, the
    viewer and per-slide URLs, the folder lookup and the live source, and
    building the projection document to parse its script.

117. **A choir moment can be one RUN of a longer lyric line, and its chords
    are the ones over that run.** From the operator (2026-11-24): on Silent
    Night's choir pad, chords typed over "Sleep in heavenly peace," and
    "Sleep in heavenly peace." were gone after Save, the words kept. The
    lyrics hold the two as ONE line under one chord line; the choir sings
    them as two moments. `chordFor` matched a moment only to a WHOLE line
    (`_sameWords`), so neither matched, the score showed no chords there, and
    `_sbmPadSaveChords` dropped what was typed as having "no lyric line to sit
    over" (a toast nobody reads as "not saved"). Live that day: six moments of
    Silent Night and two of Holy Holy Holy.
    - **Matching** (`lhcVoiceLines.chordFor`): a whole line first, anywhere
      ahead, exactly as before -- so every moment that had a line keeps it (run
      over the live songs: 129 the same, 8 gained, none changed). Only failing
      that, a line that STARTS with the moment's words (`_wordsRun`: letters
      and numbers as `_sameWords` compares, never stopping inside a word --
      "peace" is not "peaceful", "love" not "love's"); the next moment is then
      offered the rest of that line (`cursor.rest`), after the echo rule
      (different parts on the same words share). Whole-line-first matters: in
      Do You Hear What I Hear "He will Bring us Good-ness and" is a line of its
      own just after the whole "...and Light!".
    - **A run's hit** (`_chordRun`) carries `from` (its first word's column,
      where its chords count from), `lo` (where its chords start: 0, or where
      the run before it stopped) and `to` (its `cut`, after the punctuation
      that ends it; null for the last run, which takes any chord past the
      line's end). A chord over the space before a word is that word's.
      `chordSlice` reads a run's chords, `chordSplice` writes them, the rest
      of the chord line left where it was (one the new chords would run into
      moves a space on).
    - **Every writer goes through `withChordAt(lyrics, hit, chord)`**, never
      `withChord` with a hit's line numbers: the pads' save (`_sbmPadSaveChords`,
      its `wrote` guard keyed by line AND run), a chord line taken away there,
      and the printed page's chord row (`lhcVoiceEdit.editChords`, from the
      row's `data-chord-from` / `-lo` / `-to`, which `_chordRow` writes for a
      run). `withChord` for a run would write its few chords over the whole
      line's.
    - **A run's chords that will not fit before the next run split the
      line** (the same day, from the pad opened by a double-click on verse 3:
      "it's not saving"). An A typed after "Jesus Lord at thy birth," lies
      past the run's words, where the next run's words start a space later:
      written into the run's stretch, it was the next run's on the next read,
      and the next run's own save wrote over it. `withChordAt` asks
      `_runOverflows` (a new chord starting at or past `to`, or ending with no
      space before the next run's first chord) and then `_runSplit`s the
      lyric line at the run's cut: the run's words with the chords before it
      and its new ones, then the rest of the words with their chords moved to
      start at their first word. Same words, two lines -- in Chords + Lyrics
      and on the wall too, since the projected words changed
      (`_sbSlidesFollow`). Each half is a whole line from then on.
    `tools/voice-lines-harness.js` checks the matching, slicing and splicing;
    `tools/songbook-choir-pad-harness.js` (section 10) saves Silent Night's
    verse 1 through the real `_sbmPadSaveChords`.

118. **A choir moment the lyrics do not have keeps its chords on the song,
    in `display_style.choirChords`.** From the operator (2026-11-24), on the
    pad of Silent Night's verse 3: "please enable to add chords above the
    lyrics if there isn't any as of yet", at "Jesus Lord is Holy. (Holy)" --
    sung by the choir, never in the lyrics, so a chord typed over it had no
    lyric line (gotcha 89's one set of chords) and was dropped on Save.
    - **Where:** `display_style.choirChords = { key: chord line }`, no
      migration. The key is `lhcVoiceLines.choirOnlyKey(g, cursor)`: the
      section and the lead words in letters and numbers, and which time those
      words come in that section among such moments --
      `verse 3|jesuslordisholyholy#1`. Words changed, the chords stay behind
      under the old key (as a take does, gotcha 19). Kept in the song's key
      (the pad moves typed chords back by the copy's steps first), for every
      copy, as the choir lines are.
    - **Read:** `chordIndex(lyrics, isChord, extra)` hangs the map on the
      index (`index.extra`), and `chordFor` falls back on it LAST -- a whole
      line, then a run (gotcha 117), then this -- with a hit that has no
      line (`lyricAt -1`) and says its key (`extra`). Handed in by
      `_sbChoirBodyHtml` (the reading view, Book Mode, print, the Liturgy
      Book), the pads (`opts.choirOnly` to `_sbCpText` / `_sbmPadText`, from
      `_sbOverviewOpenNow`, `_sbChNpOpen` and the structured editor), and the
      song library's Choir parts tab and parts preview. Without it a call is
      as before: no hit.
    - **Written** only by the pads' save (`_sbmPadSaveChords`: a changed
      chord line, or one taken away), as a PATCH of those keys laid over what
      is stored now (`_sbChoirOnlySave` through `_sbRecDsWrite`, which reads
      `display_style` fresh), so another device's keys stay; the song form
      lays only its own keys over `display_style`. The printed page's chord
      row shows such chords but is not typed on (`_chordRow`: no line to
      write; its hover says the choir pad). Other devices notice: the live
      fingerprint reads `choirChords:display_style->choirChords`
      (`_sbmLiveSongsOf`).
    `tools/voice-lines-harness.js` and `tools/songbook-choir-pad-harness.js`
    (section 11) check it.

119. **The LCD's media is stored once, by its content, and at projector
    size.** From the operator (2026-11-26): Storage "will pile up quickly"
    as videos, pictures and PowerPoints are added -- could they go outside
    Supabase? A count that day (198 MB, 700 files) found most of it was the
    app storing things AGAIN: 464 copies of about 31 pictures (61 MB, none
    used) from one tray drop on 2026-11-25; the same deck five times; a
    deck's pages once more for every order that used it; photographs at
    camera size (7.7 MB the largest) for a 1920x1080 wall. Asked, the
    operator chose to fix that first and keep Supabase.
    - **A tray drop uploaded every waiting picture on every save.** The tray
      keeps a picture as base64 and `saveBackgrounds()` uploads it -- and each
      call started a NEW upload of every picture still waiting, and a drop is
      a call per picture. `_bgMigrating` holds those on their way.
    - **IndexedDB kept the stale copy.** The landing rewrote localStorage only,
      so IndexedDB -- which `loadBackgrounds()` prefers -- still held the
      base64 with no path, and every reload uploaded the picture again.
      `_bgMigrated` takes the IndexedDB copy out once localStorage holds the
      record (writes over it when localStorage is full); `_bgMergeLocal`
      (pure) drops one at load; the shared index heals a device that still
      holds one (`loadBackgroundsFromSupabase`, `_bgMigrated(..., true)`: not
      shared again). A record deleted while its upload was out stays deleted.
    - **The shared index says where a tile's file is.** A device keeps its own
      copy of every tray record, and one that loaded during the repeated
      uploads may point at a copy nothing else uses. `_bgIndexSays` (pure)
      compares each record the device has with its `lhc_backgrounds` row on
      every load: 'stored' (base64 still waiting, above) or 'moved' (another
      stored path than the index's), and `_bgRepoint` takes the index's --
      `data` for a picture or video, `url` / `path` for a document -- through
      `_bgKeepLocal`, the same localStorage-then-IndexedDB rule. The index's
      path is always referenced (by the index), so it is never one a
      clean-up deletes; that is what made deleting unused copies safe.
    - **`uploadToSupabase(file, folder, { once: true })`** stores the file as
      `folder/c_<32 hex of its SHA-256>.<ext>` (`_lhcContentPath`,
      `crypto.subtle`; `_lhcFileExt`, where jpeg is always jpg), `upsert:
      false`, cached for a year. Storage refusing it as existing ("The
      resource already exists", statusCode 409: `_lhcAlreadyStored`) is the
      same file already there: the same address comes back, `existed: true`.
      A browser that cannot hash (no `crypto.subtle` off https) uploads under
      the old name. Only the LCD asks for it -- the Add Media window, a video
      in a section, the tray's base64 going up, the Backgrounds Upload, a
      deck or document imported into a section, a deck's pages, a document
      put in the tray, the Songbook projection's two background uploads (the
      harness counts nine). Every other caller (song documents, scans,
      memories, plans...) deletes what it uploaded when its editor is
      cancelled, and must keep a copy of its own.
    - **A file stored by content may be SHARED** -- two tiles, an order's
      `supabaseFiles`, the folder's tile for a deck an order imported. Nothing
      deletes one directly: `lhcDeleteUnlessShared(path)` sends a `c_` path
      (`_lhcIsOncePath`) through `_deleteUnreferencedUploads` (every table
      read; kept when any read fails) and deletes an old-kind path at once.
      `deleteBackground` asks only after the record has left `lhc_backgrounds`
      (`_sbDeleteBackgroundFromSupabase` now returns its promise) and only
      when no other tile holds the file (`_bgByPath`); `_onConverted` asks
      too. Anything new that deletes an LCD file goes through it.
    - **One tile a file**: the Backgrounds Upload (`_bgUploadOne`), a document
      put in the tray, and the Songbook's `_sbAddToMediaTray` find the file
      in the tray by its path (`_bgByPath`) and say it is already there. A
      picture put in the tray twice is two tiles over one file: a slide may
      already name either tile, so neither is merged away.
    - **Pictures at projector size**: `lhcProjectorPicture(file)` scales by
      `_lhcCoverScale` -- the smallest that still COVERS 1920x1080, since a
      background is drawn to cover (a portrait photograph keeps its full
      width), never up -- to JPEG at 0.85, or PNG when it has see-through
      parts (`_lhcHasAlpha`), and keeps the result only when it is smaller.
      A GIF, an SVG, a picture the browser cannot decode (HEIC on some), or
      one within the size and under 600KB comes back as it went. Used by the
      Backgrounds Upload BEFORE its 5MB limit (a 12MB phone photograph fits
      once it is 1920 wide), the tray, a picture dropped on a slide, pictures
      imported into a section (`addSlidesFromFiles` runs again on them,
      `_sized`) and the Songbook projection's backgrounds. Measured in the
      browser: a 4000x3000 photograph of 2.4MB went in as 1920x1440, 162KB.
    - Not done, on purpose: files already stored keep their old names;
      unused copies are deleted only on the operator's word, after a read of
      the bucket and of all 41 tables the app uses (the operator, 2026-11-26:
      "keep one copy of the images and videos while removing the unnecessary
      copies" -- a video both of whose copies are in use keeps both); videos
      are not re-encoded; a deck's pages rendered in another
      browser may differ byte for byte and be stored again. Moving the media
      out of Supabase (Cloudflare R2 has no egress fees) was weighed and left
      for when the 100 GB of the Pro plan is in sight.
    `tools/lcd-media-storage-harness.js` checks it, running the upload
    against a stand-in bucket, `saveBackgrounds` through five saves of three
    waiting pictures, `_bgMergeLocal`, the delete guard and
    `lhcProjectorPicture` with a stand-in canvas.

120. **A jsonb read-back is compared whatever order its keys come in.** From
    the operator (2026-11-27), a screenshot of Convert to a Liturgy App File
    ending in "Could not convert it: the database did not keep its
    readings". It had kept them: Postgres's jsonb does not keep an object's
    keys in the order they were written (shortest first, then by bytes), so
    `{ role, ref }` came back `{ ref, role }` and a read-back compared with
    `JSON.stringify` called it wrong. Every document with readings was
    refused -- the first to have any was converted that morning -- and only
    AFTER its row was saved, so each try left one more Liturgy App File (three
    for one document). `window.lhcJsonSame(a, b)` (the first global script,
    beside `lhcCaretToStart`; `lhcJsonCanon` sorts every object's keys,
    leaves arrays in order -- jsonb keeps those -- and leaves out keys holding
    undefined, as JSON.stringify and jsonb do) is the comparison for any
    read-back of a jsonb value with objects in it: Convert's readings
    (`cvSave`) and a part's slides written from a service's page
    (`_woLibSetSlides`, which had the same flaw on a path the page reaches
    only when the Builder does not hold the order). A list of strings
    compares as it always did. And a try after a save that landed writes over
    that row (`cv.savedId`) rather than adding another.
    `tools/liturgy-sundays-harness.js` checks it, running the page's own
    `lhcJsonSame` and the slides save with a read-back in another key order.

121. **A part is dragged by its grip, within its section or into another;
    songs stay above the rest.** From the operator (2026-11-27), on a screenshot of GATHERING's
    parts: "allow the user to drag and drop the subsection within a section".
    Every song in a section and every other part (liturgy, prayer, text, a
    reading no template slot holds) carries a grip (`_lbdElGrip`, `data-grip="el"`,
    the row `data-drag="song"` or `"item"`); `_lbdOnPointerDown` sends a grip
    to `_lbdElDown` BEFORE the section drag looks at `[data-grip]`, or the grip
    would pick up its whole section. A part moves only among those of its kind
    in its own section (`_lbdElGroup`): a section's songs among its songs, the
    rest among the rest. That is not a choice of this feature: LCD Projection
    puts a section's songs in first and its items after (`openOrderInEditor`'s
    Path 1 before Path 3), and the order is kept as two lists --
    `songOrderSections` and `allItems` -- so a song between two liturgy parts
    could not be stored or projected. Moving a song there would need one order
    key across both lists, in the save, the LCD, the Songbook and the export.
    A reading a template slot holds keeps the slot's place (`_lbdItemsHtml`
    draws slot readings first whatever `allItems` says) and has no grip. While
    one is held the open parts fold to a line (`.is-el-sorting`), the one held
    kept under the finger (the grip is `touch-action: none`, so a finger drags
    at once and never scrolls). The drop is one `_lbdChange`: songs through
    `_woDropInSeq` (a medley moves as one) with `_lbdElDropTarget` (pure) naming
    the song it takes the place of; the rest through `_lbdElReorder` (pure but
    for its finder): the parts written back into the places they held in
    `allItems`, each place keeping its `sortOrder`. Escape, a drop where it
    started, or a lone part changes nothing; no redraw lands mid-drag
    (`lbdRender` waits on `_lbdED`); the click a drag ends in is swallowed
    (`_lbdSuppressClick` over `.lbw-sec-body`), and a double-tap on a grip opens
    nothing. On a phone the grip is pinned to the part's left edge
    (`.lbw--sm .lbw-el[data-drag]` padding 30px): a phone's parts wrap, and in
    the row it took a line of its own. The menus' Move up / Move down stay.
    **And into another section** (the operator, the same day, circling a song
    alone in Invocation and a prayer alone in Prayer of the Day: "allow to drag
    and drop song items and prayers as well"). The part follows the finger into
    whichever section it is over (`_lbdElSecIndex`, pure: the section holding
    it, else the nearer across a gap), making room among that section's parts
    of its kind; over a section's heading, a folded section, or one with
    nothing of its kind, the heading lights (`is-drop`, `_lbdElMarkDrop`), the
    held part dims where it stands (`is-away`) and it goes LAST of its kind
    there. Only a section with parts of its kind opens room: room opened in
    every empty section on the way pushed the page down under the finger,
    onto the next heading. A song goes by the Songbook's Move to section
    (`_lbdElSongAcross`: a medley together, a section that already sings it
    refuses, then before the song it was let go above, `_woDropInSeq`); any
    other part by `lbdMoveItemToSection`'s rules (`_lbdElItemAcross`: a
    liturgy once a section, its id renamed for the section and the section
    it left noted, a reading once a section, then before the part it was let
    go above, or last). Each is one `_lbdChange` with an Undo toast; a part
    alone in its section now lifts. While one is held every section's open
    parts are a line (`.lbw-page.is-el-sorting`).
    `tools/builder-section-drag-harness.js` checks it, running the target, the
    reorder, the song move with a medley, the section picked and both moves
    across.
    **Since 2026-12-13 a section's parts are one order** (gotcha 154): a part
    moves among every part of its section, a song after a liturgy part
    included, and every view -- LCD Projection too -- draws it there.

122. **An item removed from an order stays removed only if the removal says
    which KIND went -- and the projected words start LEFT.** From the operator
    (2026-11-28): "Deleting the slides in 29 Nov doesn't stick, it comes back
    after refreshing", and "By default, the alignment should be set to left for
    all slides".
    - **The prune is right and the removals were wrong.** `SBQ.saveOrder` is
      upsert-then-prune, and the prune refuses to delete a stored row whose
      whole `item_type` is missing from the payload: a kind vanishing is the
      shape of a collection that came back short, not of an edit, and pruning
      on it destroys work nobody touched. So the ONLY thing that can authorise
      clearing a kind is the removal path saying so -- `_woUserClearedTypes`,
      whose comment has always read "set by the remove buttons themselves".
      Six of them did not set it.
    - **It shows only for the LAST item of its kind**, which is why they all
      looked fine. With any other still in the payload the kind is present and
      the guard never fires. The live 29 Nov order carries exactly one `slides`
      row and one `song`. Measured in the browser before the fix: removing the
      deck emptied 28 pages and one banner off the page and produced a payload
      of 26 items with no `slides` and `allowClearTypes` of `{}` -- so the row
      was kept and the deck was back on the next refresh, every time. After:
      the same probe gives `allowClearTypes: { slides: true }`.
    - `_woNoteRemoved(itemType)` is now the one way that flag is set, called by
      `_removePptNow` (slides), `removeSlideContainer` (slides),
      `deleteContent` (content), `removeVideo` (video),
      `removeScriptureKeepSlot` (scripture) and `_lcdRemoveWholeGroup`
      (song / liturgy / scripture -- deleting the last slide of an item removes
      the ITEM, which the rail's own trash button reaches). Before the note
      landed, the save's clock ran out: it is cleared by a save that succeeds,
      so the note goes in before `autoSaveOrder()`, never after.
    - **Note only a removal that happened.** Found by probe, not by reading:
      `_removePptNow` for a section with no deck still noted `slides`, which
      hands the prune permission to clear a kind nobody touched -- the guard's
      own hazard, inverted. Each note now sits inside the test that something
      was there (`if (data)`, `if (box)`, `if (videoContainer)`).
    - **Three of them saved nothing at all**: `removeSlideContainer`,
      `removeVideo` and `removeScriptureKeepSlot` had no `autoSaveOrder()`, so
      the removal lived until some other edit happened to save -- which then
      kept the stored row anyway. `autoSaveOrder` is debounced, so a second
      caller costs nothing.
    - **The deck's stored `section_id` can be stale**: that order's row says
      `wo-section-doc9` while the deck renders in `wo-section-doc25`, because
      Use / blend rename an order's sections (gotcha 104). The collector walks
      the DOM, so it still saves; but a probe aimed at the stored id removes
      nothing, which looks exactly like the bug.
    - The prune's per-kind decision is `SBQ._mayClearKind(itemType,
      kindsInPayload, mayClear, clearAll)`, pure and lifted out of the inline
      test so the rule that decides whether a row lives can be RUN.
    - **The projected words are left-aligned by default.** Alignment is one
      projection-wide setting (`_currentSlideAlign`) kept nowhere, so the
      default is the whole of it. Changed in six places that each had their own
      copy of `center`: the variable, the Program preview's `data.align ||`
      fallback, the projector document's `.projection-text` stylesheet, the
      projector's `window._projAlign ||` last resort, `.wo-fullscreen-content`
      (the presenter overlay, before its first barrier style), and which Align
      button starts pressed. Left means what the Align left button already
      meant: the words are left-aligned inside a block still centred in the
      safe zone by the flex row, not pinned to its left edge.
    `tools/item-removal-persists-harness.js` checks it, running
    `_mayClearKind`, `_woNoteRemoved`, `_lcdRemoveWholeGroup`'s kind choice and
    `_removePptNow` / `deleteContent` / `removeVideo` themselves -- including
    that a no-op removal notes nothing.

123. **A section typed with a colon is a section, and is SAVED as one.**
    The operator, 2026-11-28, circling "Verse:" in the Lyrics & Chords
    editor while the outline still read "Add a section marker like
    `[Verse 1]`": a section written "Verse :" or "Verse:" should be
    remembered too, in the `[Verse]` form.
    - The editor already drew a bare "Verse 1" as a tag, but its regex
      ended at the digits, so a trailing colon made it an ordinary lyric
      line -- and nothing ever rewrote what was STORED. Everything
      downstream looks for brackets: `_lyricsParseSections` (the
      outline), `parseLyricsIntoSlides`, the Songbook's headers, print.
    - So there is one reading, `lhcSectionTag(line)` (global, pure),
      returning the marker in the one form the rest of the app reads or
      null: `[Verse 1]` as before, plus "Verse", "Verse 1", "Verse:",
      "Verse :", "VERSE 2 :", "Pre Chorus". **The colon (or full stop)
      must END the line** -- "Chorus: Holy holy" is somebody singing, not
      a heading -- and the word list is closed (`_LHC_SECTION_NAMES`), so
      any other single word stays a lyric. The spelling it returns is the
      app's: "Pre-Chorus", however it was typed.
    - `lhcNormaliseSectionTags(text)` (pure) rewrites every marker in a
      text and hands back every other line EXACTLY as typed -- a chord
      row's spacing is the grid it is read by (gotcha 38). It runs in
      `saveLyricsEditor`, the one place both ways out of this editor pass
      through (the song form's and the Songbook's), which is the whole of
      making the tag stick and quietly mends a song stored with the colon
      form the next time anyone saves it.
    - The document importer (`_formatLyricsForSlides`) was a THIRD
      reading: it already took a colon and already wrote `[Verse 1]`, it
      simply pre-dated the editor's. Folded in -- its wider words (hook,
      turn, breakdown) moved into the shared list so nothing it
      recognised is lost.
    - **A dozen other readers of the same word list are NOT folded in**
      (the songbook, the LCD, print, the share). They all understand
      brackets, and the save gives them brackets, so the colon form only
      ever has to be understood in the editor. Unifying them would change
      how already-stored songs split into slides, which is not something
      to do silently.
    `tools/lyrics-editor-harness.js` checks it, running `lhcSectionTag`
    and `lhcNormaliseSectionTags` rather than matching their source.

124. **A mutation whose target is not unique breaks the wrong place, and
    passes.** `tools/mutation-test.js` applies each case with
    `String.replace`, which takes the FIRST occurrence. In a 113,000-line
    file an innocuous-looking line is rarely unique: `textarea.value =
    lyrics;` appears three times, `currentSlideIndex = 0;` four,
    `renderRichEditor(lyrics);` twice. A case aimed at one of them lands
    somewhere else entirely, the named harness still passes, and it is
    reported as MISSED -- which reads as "the check is weak" when the
    check was never run against the change it describes.
    - Measured twice in two days: a case meant for `saveLyricsEditor`
      broke `openLyricsEditor` instead, and the gap it exposed (nothing
      checked that the editor opens holding the song's words) was real
      but invisible from the report.
    - So anchor every case to its own context -- the line before it, or
      the whole three-line run -- and when a case is reported MISSED,
      check it HIT what it meant to before assuming the harness is at
      fault. `tools/` has no helper for this on purpose: a probe that
      counts a candidate anchor's occurrences before the case is written
      takes one line of Python.
    - The other half of the same trap: a case that cannot be caught
      because the behaviour it describes does not exist. One normalised a
      chord row that had no indentation to lose, and another took a
      second normalisation out of `transposeLine` that `transposeChord`
      already does. The first needed a better example; the second was
      redundant CODE, and the answer was to delete it rather than write a
      check for a difference nothing could show.

125. **A PDF was always scannable and nothing said so; what broke was the
    tray around it.** From the operator (2026-11-28), attaching a hymn PDF:
    "I've got some PDFs that I want add a song with ... title, composer and
    the chords and lyrics all laid out." The picker had accepted `.pdf` since
    multi-page scanning was built and `MIME_TYPES` in the route carried
    `application/pdf`, so the reading itself already worked -- it had simply
    never been named anywhere a person looks.
    - **The read is good, and that was MEASURED rather than assumed.** The
      live route on an engraved 7x10 hymn ("Thou Didst Leave Thy Throne",
      39KB, one page, four verses stacked under one staff) came back in 3.7s
      with the title, both credits (TEXT: Emily E. S. Elliott / MUSIC:
      Timothy R. Matthews), key D, 4/4, the John 1:11 epigraph, four
      `[Verse n]` sections and 25 chord lines. Ground truth for the chords
      came from the PDF's own text layer through pdf.js -- the chord symbols
      are in their own font (`Esus` identifies it), the minor-`m` and the
      sharps in another whose ToUnicode maps the sharp glyph to "m", and the
      two `#` at x=54 and x=60 on every system are the key signature, not
      chord accidentals. Reassembled by position the page prints D, A7, Bm,
      F#; A, D, A, D, C#; F#m, Esus, A, Esus, A; D, Asus7, /G, D/F#, D/A A,
      D -- and the model returned every one of those correctly, `/G`
      included, which is a real convention (keep the chord, move the bass)
      and not the misread it looks like. Do not "fix" chords on a hunch;
      read the text layer.
    - **`<img src="blob:...pdf">` draws the broken-image icon.** Measured:
      `naturalWidth` 0. The one visible sign a PDF had been taken was a torn
      page with "Page 1" under it. The first page is rendered with pdf.js --
      already on the page -- and that is the thumbnail, on white, because a
      PDF page is transparent where nothing is drawn.
    - **A PDF is ONE file and N pages, and both counts are load-bearing.**
      The server reads `urls`, so its `MAX_PAGES = 4` is a FILE limit and a
      ten page PDF passes it. The person counts pages. So `_asPageCount()`
      drives every word the tray says ("Read these 3 pages", "Pages 1-3",
      and a photo after a 3 page PDF is page 4), while `AS_MAX_PAGES` still
      limits files. `AS_MAX_PDF_PAGES` (12) is how much of a PDF the AI is
      given -- a hymnal sent whole comes back as one confident, wrong song.
      Since 2026-12-15 a longer PDF is kept and read from its own words
      (gotcha 168); `AS_MAX_PDF_PAGES_FILE` (40) is when it is a book, which
      can only be asked once the document is open, so the file is taken back
      OUT with its page count named.
    - **The count first, the picture after.** Measured on that hymn with the
      pane visible (so nothing was throttled): `getDocument` 200ms, `render`
      3000ms, `toBlob` 1000ms. Four seconds of a tile reading "PDF..." looks
      like a thumbnail that failed, so the tray is drawn twice -- the page
      count at ~200ms (569ms end to end), the picture at ~3.4s. The cost is
      building the embedded fonts, NOT fetching the pdf.js worker, which was
      the first guess and was wrong; warming the worker bought ~1s of the 5.
      `toDataURL` replaces `toBlob` (synchronous, and a 151x216 JPEG is
      ~20KB), which drops that last second and leaves a PDF thumbnail with
      no object URL to leak.
    - **The byte budget is refused in the browser.** `AS_MAX_UPLOAD_BYTES`
      (13MB) sits under the server's 14MB (gotcha: base64 adds a third
      against a 20MB request ceiling), and every page is downscaled and the
      set weighed BEFORE one byte goes up -- a PDF cannot be downscaled, so
      it is the one that reaches the cap. Too big is not a failed read but a
      set that needs a page taking out, so the tray comes back with its
      pages rather than emptying into a blank Add Song form.
    - **`window.asRemovePage(i)`, not bare.** A browser makes
      `window.foo = ...` a global so a bare call resolves; a harness running
      the block in `new Function` does not, and the refusal silently became
      a caught ReferenceError. Saying which object it is on costs nothing
      and makes it testable.
    - The PDF is kept as the song's document either way, which is the other
      half of what was asked: `__scanUrls` becomes an attachment named
      "<title> - scanned sheet", so the chord sheet opens from the song.
    `tools/multipage-scan-harness.js` checks it (17 of its checks fail on
    pre-change source), with six mutation cases: a PDF given a blob `<img>`,
    pages counted as files, the hymnal ceiling removed, the budget ignored,
    an oversized set emptying the tray, and the thumbnail never arriving.
    Its `Image` stub now fires `onerror` -- one that settled neither handler
    left `_asDownscale` pending for ever, and the upload-budget test passed
    by asserting "nothing uploaded" about a scan that had never started.


126. **A printed sheet's line breaks are its author's, and the scan was
    throwing them away in its own code.** From the operator (2026-11-30),
    attaching a "Salt and Light" guitar chord sheet: "I've used the scan
    function ... I find a few misalignments". Measured on the live route that
    day, one call: the six printed lines of the verse came back as four lines
    of nine words, every chord over the wrong syllable, with "Show" stranded
    at the end of one line and "me the meaning" opening the next. The same
    damage sits in the copy saved on 2026-11-22, so it had been doing this
    for at least eight days.
    - **It was not the model.** `mergeBrokenLines` merges any lyric line that
      does not end in `.!?` or `,;:`, and this sheet carries no punctuation
      at all -- so every line read as unfinished, all six welded into one
      (chord columns dragged along by `shift`), and `reflowLines` then cut
      the weld at `MAX_WORDS`. Nine words a line is that cap, not a
      coincidence. Run the lifted functions over the sheet and the old
      pipeline reproduces the live output almost byte for byte.
    - **The prompt had been right and was being overruled.** It already said
      "If there is no staff ... keep the printed line breaks instead" -- as
      the third sub-bullet under a heading reading "LINE BREAKS FOLLOW THE
      MUSIC, NOT THE PAGE", with "end the line after seven words at most"
      immediately after it. The model returned `hasMusicNotation: false`,
      correctly, and re-wrapped anyway. The heading now names the two cases
      and puts the no-staff one FIRST, and says in terms that a chord sheet
      with no punctuation is normal rather than a run-on to be tidied.
    - **`keepsPrintedLines(hasMusicNotation)` is the whole decision**, and
      only an explicit `false` counts: a model that omits the field or
      answers null gets the behaviour the route has always had. No staff ->
      `mergeBrokenLines(..., true)` and NO `reflowLines`. A staff with notes
      on it is unchanged, because there the words really are split across
      notes and gathering them up is what those two are for.
    - **One break on a printed page is not the author's: a word the page
      split.** `SPLIT_AT_LINE_END = /[^\s-]-$/` -- the hyphen tight against
      the letter before it ("Grace un-" / "known!"), which still closes up.
      "Holy -" has a space before the dash, is punctuation, and stays.
    - **A word cap could never have fixed this.** The chorus is pairs of
      three-word lines ("Make me salt" / "Make me light"), each with its own
      chord line; merging them is well inside ten words. Only owning the line
      breaks keeps them apart.
    - **A chord stranded on its own line goes back on the line above**
      (`absorbOrphanChords`, added the same day once the operator saw the
      result: "fix the orphaned chord line too"). The sheet prints `Bm  G`
      over "Make me light"; the scan returned `Bm` above the words and `G`
      on a line below them, twice in the chorus. A chord line with no lyric
      under it, directly after a lyric, belongs on that lyric's own chord
      line. Three things this got wrong first:
      - **Look at the IMMEDIATE neighbours, skipping no blank line.** A
        chord line's lyric is always the very next line -- that is how
        `mergeBrokenLines` and `reflowLines` both pair them -- and a blank
        line ends the block. Skipping forward over one read the repeat mark
        `(Verse)` two lines down as this chord's lyric (it is not a chord
        line and not a `[header]`, so it counts as words) and left the
        orphan exactly where it was; it would also have claimed a genuine
        instrumental row standing alone after a blank line.
      - **A chord row after a section HEADER is not an orphan.** That is an
        instrumental section -- `[Intro]`, `[Outro]` -- where the chords are
        the whole of it.
      - **`render()` already does the placing, so concatenating in order is
        the whole join.** It never moves a token left and never lets two
        touch, so a chord that kept a column lands on it, and one whose
        column would put it BEFORE the chords already there -- the measured
        case came back at column 0, which would have read `G    Bm`, the
        wrong ORDER rather than merely the wrong place -- is appended after
        them. Arithmetic to force that was written first and deleted: it
        could not change one output, and the mutation aimed at it was
        unkillable. Gotcha 124's second half, met again.
    - **A chord printed PAST the last word, carried down to the head of the
      next chord row, is the one fault here with no deterministic fix.**
      Measured on the live scan after both fixes: the page prints

          A            Bm  G
      Reveal Your glory in my life
      D   A
      I am not ashamed

      with the G sitting past "life"; the scan returned `G   D   A` over
      "I am not ashamed". `absorbOrphanChords` cannot touch it -- that IS a
      chord line with its lyric under it, which is exactly what a chord line
      looks like -- and telling the carried chord from a real one would mean
      knowing the song. Two signals were weighed and rejected: the same words
      carrying different chords on a repeat is legal music, and a tight
      cluster at the start of a row is how `D   A` over "I am not ashamed"
      looks on the page itself. So the PROMPT is the only guard: a named rule
      with the real case as its worked example, showing the wrong answer
      beside the right one. The checks hold the rule's presence, not its
      effect -- a prompt's effect is only ever measurable live, and the model
      does not repeat itself (see the header of `tools/scan-eval.js`).
      - **And the first wording of it broke every chord column in the song.**
        It ended "Count the chords on each printed row and return that many
        on that row", and the very next live scan came back with every chord
        row collapsed to bare names -- `D C2` for a row the page spaces
        thirty characters apart -- which is useless, because the app places
        a chord by the COLUMN it starts in (gotcha 38). Three earlier scans
        had kept their columns, so the sentence did it: asking the model to
        COUNT reframed a positioning job as a counting one, and it answered
        the question it was asked. The rule now says what it decides (the
        row) and what it must not disturb (the spacing), and names a bare
        chord row as wrong. **A prompt rule aimed at one fault can break
        something it never mentions, and only a live scan will show it** --
        which is the whole reason the live scan after merge is not optional
        here.
    - **Two things on that sheet the prompt had never named, so both
      vanished**: `Intro: D A Bm G D A Bm G` and its Outro (now asked for as
      `[Intro]` with the chords on a line of their own -- the band plays
      them), and the repeat marks `(Verse)` / `(Chorus)` on lines of their
      own. Those are KEPT exactly as printed, not expanded: the operator's
      own corrected copy expanded one and dropped two, so writing the
      section out again would invent content they did not ask for.
      `_projectionHtml` strips parentheticals, so `(Chorus)` can never reach
      a screen.
    - `capo: "Capo2"` is not a bug. The PDF's text layer prints it with no
      space, the field is "as printed", and it is only ever shown as "Sheet
      says: ...".
    - **Ground truth for a PDF is its text layer, as gotcha 125 says.** This
      one is set in Consolas at exactly 5.35pt a character, so
      `round((x0 - 33.8) / 5.35)` gives every chord's and every word's true
      column and the page's own alignment can be reconstructed exactly.
      pdfplumber splits one printed line into two rows -- the baseline wobbles
      about 1pt -- so merge rows within 3pt or half the words go missing.
      `pdftoppm` is not installed on this machine, so the Read tool cannot
      render a PDF's pages; the text layer is the way in.
    - **`tools/mutation-test.js` mutates Index.html and nothing else**, and
      its own header lists `scan-text-tests` among four harnesses it cannot
      reach. So `scan-text-tests.js` now takes the route path as `argv[2]`
      (the fix its header already recommends, after scan-field-contract read
      a hardcoded path and made every mutation aimed at it a false pass), and
      `tools/scan-route-mutations.js` runs 11 cases against a broken copy.
      Its **case 0 is load-bearing**: a harness that ignores the path it is
      handed passes everything, so if that one is missed the run stops and
      says so rather than reporting ten false passes.
    - The gate earned its place immediately: replacing the ternary's
      condition with `false` -- so the route reflows every sheet -- left every
      other check in the section green. Checking that the decision was *made*
      is not checking that it *chooses*; the condition is now read on its own.
    - A source check over this route must match a STATEMENT: the comment
      above the call site names both `keepsPrintedLines` and `reflowLines`,
      which is gotcha 82's trap waiting again.
    - **An empty source slice makes every check around it meaningless.**
      `PICK` is cut out of the POST handler by two markers, and wiring the
      orphan pass in moved the end one -- five checks went red at once
      rather than quietly passing on `''`. The slice now asserts it found
      anything at all, before the checks that read it.
    `tools/scan-text-tests.js` checks it (sections 6, 6b and 7),
    running the real functions over the sheet's own columns, and
    `tools/scan-route-mutations.js` holds 19 mutation cases.

127. **A file that contains its own text is read, not asked about.** From the
    operator (2026-11-30), after four fixes in one day to how the scan read
    their "Salt and Light" chord sheet: "make sure the scan PDF and word for
    transcribe manuscripts as well as lyrics and chords are tip top accurate
    with excellent presentation." Two of those four fixes were arithmetic and
    cannot regress; two were prompt rules, and one of those fixed the chord it
    aimed at while collapsing every chord column in the song (gotcha 126). So
    the lesson was already paid for: **anything resting on the model varies
    run to run, and no offline check can see it.**
    - Both PDFs in the live `song-scans` bucket carry a real text layer, and
      a text layer is exact. `lhcSheetGrid` places every item at
      `round((x - xMin) / charWidth)` and reproduces the page byte for byte;
      measured against an independent pdfplumber reading of the same PDF,
      the two agree exactly, double spaces in "I  want the heart" and all.
    - **The fixture is captured, never invented**
      (`tools/fixtures/salt-and-light.pdfjs.json`, 287 real items). pdf.js is
      not pdfplumber, and every difference broke a first draft: it returns
      RUNS not words ("Intro: D A Bm G D A Bm G" arrives whole); a single
      space is an item of its own drawn **8.80pt or 17.59pt** wide against a
      **5.344pt** advance, so whitespace must not vote on the character
      width; a word is split arbitrarily ("You" comes back "Y" + "ou"), so a
      column already reached is APPENDED to, never padded -- the opposite of
      the route's `render()`, which forces a space so two chords cannot weld;
      the baseline wobbles **0.92pt** inside one printed line, so rows group
      within 3pt; and **the items are not in y order** -- on this page a
      lyric is emitted before the chord row above it, so they are sorted down
      the page first.
    - **Blank lines come from the gaps**: the MEDIAN row gap is the page's
      line spacing (~10.9pt here) and a section break is about twice it.
    - **Page furniture goes before the margin is measured.** A title is
      typeset to its own left edge -- 1 character left of the body on this
      page -- so measuring the indent with it still in the list finds nought,
      strips nothing, and leaves every chord column one character out.
    - **Two columns are told by an ALIGNED gutter, not a wide gap.** A chord
      row is full of wide gaps: on this sheet the long runs start at columns
      2, 3 and 14. A real gutter lands in the same place line after line.
      Judging by gap WIDTH alone passed a two-column page straight through.
    - **Both readings travel and the operator picks** (their choice, asked):
      `__exactLyrics` beside the model's `lyrics`, a switch in the Add Song
      form, the file's own selected. Where no exact read was possible the
      banner says why ("the words were read by AI, because this page is a
      photograph") rather than silently doing less.
    - **The scan takes `.docx` now** -- it never did; the picker was
      `image/*,.pdf`. Read in the browser with `WO.docxParas`, whose
      `_lbdWText` keeps runs of spaces, which is the whole of a monospaced
      Word chord sheet. A Word file has no page for the model, so the route
      gained a `text` input for the metadata; nothing is fetched for it, so
      the storage host check does not apply. **`.doc` is refused with a word**
      about saving as .docx: `legacyDocText` is server-side and no help here.
    - `jsq` is NOT in scope in the Add Song module -- it is a local of another
      function. Calling it there, as gotcha 47's rule would suggest, throws a
      ReferenceError the first time a PDF is scanned. The two values are the
      fixed literals 'exact' and 'ai' and need no escaping at all.
    - **Every `.asm-scan-banner` rule lives inside `@media (max-width:
      768px)`**, so a rule added beside them styles a phone and leaves a desk
      bare. The switch has its own top-level block, `lhc-scan-read-css`
      (gotcha 114's trap, met from the other side).
    - A mutation whose JS string needs a backslash needs TWO: `'/\S/'` in a
      JS string literal is the regex `/S/`, and the case is reported stale.
      Adding the Word branch also moved the line #545's thumbnail case
      targeted, which went stale and was re-pointed rather than dropped.
    - **What this does NOT fix**: a photograph or a scanned manuscript has no
      text to read and still goes to the model, columns and all. The exact
      read is all-or-nothing per scan -- half a song from the file and half
      from a photograph would be two readings spliced with nothing saying
      where the join is.
    `tools/sheet-grid-harness.js` checks it (49 checks, run over the real
    capture), with 8 mutation cases in `tools/mutation-test.js`.

128. **The team message says what the roster says, and a change in it is
    NET.** From the operator (2026-12-01), with the format written out
    ("Communion Assistants", then "6th Sept 2026" over "Ada, Ben,
    Cy"): a WhatsApp text for every duty, the duties with a slot per person
    as one list, "and the latest change in the text passage as well".
    `RosterEngine.openTeamMessage(groupKey)`, the window in the duty card's
    look (`en-dc`), the message built by the pure `_tmMessage`.
    - **Which duty first** (the operator, 2026-12-01, on the phone: a
      WhatsApp button that asks which duty, then the preview):
      `openTeamDutyPicker()` -- every `_tmGroups()` duty as a button with its
      roster emoji, the last one used marked and focused -- opened by the
      phone's `#rmpTeamMsgChip` (between Team and More; it replaced the More
      sheet's entry) and the desk's `#rosterTeamMsgBtn`. A duty chosen calls
      `openTeamMessage(key)`. Six chips made the phone's row 17px too wide at
      375px, so under 400px the chips lose 2px of padding a side, and under
      370px Duties is its icon alone.
    - **The duties are `_tmGroups()`**, derived from `ROLES`: the numbered
      slots join by `MOBILE_MULTI_PERSON_GROUPS` (ushers, communion, altar,
      singers, ssteachers) plus readers, named "Scripture Readers". A role
      added to `ROLES` gets a message with nothing else to do. The By Duty
      tab's categories are not these keys (`usher`, `livestream`...);
      `_TM_FROM_CAT` maps them.
    - **Read from the database for the months asked**, not from
      `STATE.rosterEdits` (one month, no year in its keys -- gotcha 68's
      trap): `getAllForYear(y, { pending: true })` for each year the range
      touches, December to January included, and
      `SBQ_ROSTER.getChangesSince(roleIds, since)` once a window, over the
      longest window offered (paged, ordered by `changed_at` then `id`, since
      one save logs many rows at one time). **This device's unsaved edits go
      on top** (`_tmLocal` -> `_tmOverlay`), each a change made now: the
      message must match the screen the PIC is looking at.
    - **A change is NET over the window** (7, 14 -- the default -- or 30
      days, or none): each slot's people before its FIRST change in the
      window against its people now, compared as a SET for the whole date.
      So two slots trading names is no change, a swap undone is none, two
      changes in a row read as one ("Eli in place of Bo", not "Eli in place
      of Mid"), and a date nobody was on before is newly rostered, not
      changed. "X added" is a name put into a date that had people.
    - **A name taken out with nobody in its place is never marked**:
      `saveChanges` logs a name put in and skips every clear, so the log
      cannot tell it from a cell never filled. Do not try to infer it.
    - **Most `roster_changes` rows have no year** (225 of 1,000 had one on
      2026-12-01; month and year were only logged from 2026-08-31).
      `_tmChangeAt` takes the year that puts the date nearest the day of the
      change, among the three around it.
    - **Names are as the roster writes them**, the preacher addressed as the
      roster addresses them (`LHC_addressedName`), a lead and trainee
      ("Ada / Ben") two people, a name twice once. Not first names: half the
      roster is written surname first (Chinese names), so a first word is
      often a surname. The text can be edited in WhatsApp before it is sent.
    - A service that is not a Sunday morning is named after its date
      (Christmas Eve, Good Friday, the Watchnight); "Name each service" names
      every one by its liturgical day (`_enLitMonth`). Over 3,500 characters
      the text goes by the share sheet, or is copied with WhatsApp opened.
      Sent by `_enWaUrl` (api.whatsapp.com, gotcha 68), BMP characters only.
    - The window counts the names still awaiting confirmation; they are in
      the message, as they are on the roster.
    `tools/roster-team-message-harness.js` checks it (43 checks), with 8
    mutation cases in `tools/mutation-test.js`.

129. **A `callGAS` caller is talking to a stand-in, and three were broken by
    it.** Found in a review on 2026-12-01. The page's "Supabase bridge" (the
    script after the read-only guard) defines `window.google.script.run` and
    answers every old Apps Script function itself, so `callGAS()` resolves
    rather than rejects -- with what the bridge returns, which is either the
    Supabase table's row as stored or a stub. Neither is the old backend's
    answer, and nothing complains.
    - **A roster cell's history** (the caret menu on every duty cell) read
      `value` and `timestamp`; the bridge gives `roster_changes` rows
      (`new_value`, `changed_at`), so every entry said "Empty", undated. It
      now reads `SBQ_ROSTER.getCellLog(roleId, date)` itself and lists through
      the pure `_cellHistEntries(rows, year)`: newest first, who changed it,
      the name before the first logged change last, only the year on screen
      (`service_date` carries none; a row with no year goes by the day it was
      changed, `_tmChangeAt`). Clicking an entry put it back for ANYONE, with
      no Undo -- unnoticed while every entry was empty. Now only a PIC sees
      entries as buttons, and `_restoreCellValue` is a PIC's edit like any
      other: pending, one Undo step, and the Liturgist's mirror kept
      (`_mirrorLiturgist`, the same method a pick in the cell uses now).
    - **`getDocAsText`** answered `''`: the Songbook's "Load as text" showed
      an empty box and the printed songbook left Google Docs out. It now
      fetches the document as Word through `/api/google-doc` and reads it with
      `WO.docxParas`, as the Liturgy Library does, answering `{ success,
      text }` or the route's own error. Not testable on the local preview
      server, which serves no `/api` route.
    - **Add Media's Upload File** sent documents and pictures to
      `uploadFileToDrive`, a stub that answers "not available", so every one
      ended in "Drive upload failed"; a `.txt` (the picker offers it) went the
      audio/video way as a "video". They go to Supabase storage now, as every
      other upload does: `orders/documents` from an order, `song-docs` from
      the song library -- each a copy of its own, NOT `{ once: true }`:
      removing a song's document deletes its file (lcd-media-storage-harness).
    - Still on the bridge and harmless: `getYouTubeVideoTitle` and
      `getFileInfoFromUrl` (callers fall back), `getLiturgicalDay` (its stub
      has no `value`, so the Songbook opens without one, as before),
      `getAppNotifications`, `getDashboardData`. `navigateRosterHistory` and
      `showRosterHistoryModal` in the core script are never called.
    **Before trusting a `callGAS` call, read the bridge's function of that
    name** (`_B` in the bridge script): what it returns is the contract.
    **A name the bridge does not have is worse: a TypeError at the caller**
    (`google.script.run` is one shared `_GASRunner`, its methods only `_B`'s
    names). Found after #554: the Songbook's Parse window set its box disabled
    on "Fetching page content..." and then asked for `getWebPageText`, so the
    box stayed disabled for good; opening a song's web link threw on the same
    name, and `getWebPageScreenshot` left the panel on "Capturing full-page
    screenshot...". The bridge now answers both (`NO_FETCH`, and `NO_KEY`,
    the screenshot's own silent "not set up") and the dead sync's
    `addSongToOrder` / `updateOrderSong` / `getOrderWithSongs`; the harness
    fails if any name called through `callGAS` or a `google.script.run` chain
    is missing from `_B`. **The song form's Upload File** had two more:
    "OCR -> Lyrics Editor" asked `callGASPromise('uploadAndOcrToDrive')`
    (never in the bridge: "OCR error: Function not available via GAS") and
    now reads the picture through the scanner's own `/api/parse-song-sheet`
    (mode `chords`, the upload deleted after, not attached); "Parse (digital
    PDF)" joined each page's words with spaces and trimmed every chord row, so
    a chord sheet came out one line a page with its chords bunched left. It
    now reads lines -- a PDF by `lhcSheetGrid` (`_lyrPdfLines`), Word by
    `WO.docxParas` + `lhcSheetFromDocx`, a .txt as it is -- and
    `_lyrFromLines` keeps a chord sheet's spacing through `lhcSheetTidy` (the
    form's title and artist taken off its top), sending anything else through
    `_formatLyricsForSlides` a line at a time.
    `tools/gas-leftovers-harness.js` checks it (37 checks), with 10 mutation
    cases in `tools/mutation-test.js`.

130. **A song can wait for the liturgy: in the service, in no section.** From
    the operator (2026-12-04): "as the worship team awaits for the confirmed
    liturgy, the worship team can start working on the songs at least. Take
    Christmas day for example, I've added 2 songs but I'm not sure where
    exactly can that be fitted in". Add a song made you pick a section, so
    both Christmas songs sat in Entrance Hymn as a guess.
    - **Not decided yet** is a choice wherever a song is added or moved: the
      Songbook's Add a song (`_SBM_WAIT`, first in Sung in; chosen when the
      song in front is waiting, or the order has no sections) and Move to
      section; the Builder's Add a song (a tick, `data-sfield="wait"`, or the
      waiting songs' own Add a song, `data-act="wait-add"`, which always
      waits) and a song's Move to section (`lbdWaitSong`). A new song made
      from either sheet waits too (`_lbdNewSong(..., wait)`).
    - **Such a song is an ordinary entry in no section** -- `serviceSections`
      [] and `sectionId` '' -- added by `_woAddSongWaiting` (never a second
      copy of a song the service already has, placed or waiting) and moved
      by `_woSongsWait` (a medley's songs together, each marked in
      `_woSongsTakenOutOfSections`, or the save would put it back in the
      section it last saved, gotcha 109). Its key, words, chords, version,
      drawings and recordings are its own, as any copy's.
    - **Where it shows:** the Songbook lists it last with "Not decided yet"
      under its name (`_sbmPlaceLabel`, never `_sbmSectionLabel`, which the
      version names and share headings also read) and the shared song list
      heads it so; the Builder keeps it at the foot of the page under Songs
      waiting for a section, each with Place in; LCD Projection, the Liturgy
      Book and the exports show it only once it is placed.
    - **Placed later**, adding the song to a section takes the WAITING copy
      (`_woWaitCopy`, first in `_lbdAddSong` and `_woAddSongToSection`), not
      the first copy found, which may be one sung elsewhere.
    - **A liturgy loaded or used leaves it waiting** (`_svlApply`: `waited`
      counts them; a blank page is not a song) and the toast says "1 song is
      still waiting for a section ... choose where it is sung". The re-home of
      gotcha 51 is for songs that HAD a section.
    - **The service notes typed before the liturgy stay** (the same day: they
      were replaced by the liturgy's). `_svlNotesMerge(cur, prev, lit)`
      (pure) keeps the team's words and adds the liturgy's after them;
      `template.serviceNotesFrom` remembers what the last liturgy brought, so
      loading one over another swaps those and does not pile both up. The
      notes on each SECTION still go with the sections they were on.
    - **Add New Song** (the operator, the same day, on a screenshot of the
      Songbook's Add a song: "another way of adding a new song to the system
      without having to exit the songbook page"): a button under the search,
      and "Add "<search>" as a new song" when nothing matches
      (`sbmNewSong`). The sheet closes, the library's own Add Song form opens
      over the Songbook (z-index 10005 over 2200) with the search as its
      title, and once it is saved the song goes in where Sung in said -- a
      section or Not decided yet -- through `_sbmAddPicked`, the same step a
      song picked from the list takes. It is the Builder's New song
      hand-over (`window._lhcNewSongThen`, taken by `saveNewSong` before the
      form closes, forgotten by `closeModal('addSongModal')`): a cancelled
      form adds nothing, and a song saved after the Songbook closed or
      another order opened goes only into the library, with a toast.
    `tools/songs-waiting-harness.js` checks it (39 checks), with 12 mutation
    cases; `songbook-move-section-harness.js` runs the Songbook's move.

131. **A PDF liturgy with words in it is read as printed; the AI marks only
    its outline.** From the operator (2026-12-04), a screenshot of Convert to
    a Liturgy App File ending in "Reading this liturgy took longer than the
    page can wait": Google's lighter model was busy (503) and the other was
    cut off at the 54s deadline. The document, "2026 2nd Advent Liturgy
    (1).pdf", is 7 pages and about 10,000 characters, every word of it in the
    text layer, and it had gone to Google WHOLE with the AI asked to write
    every word back as slides -- about a minute of writing on a good day.
    - **The words are read in the browser** (`_cvPdfRead`: pdf.js, on the
      page since boot, `getTextContent` beside `getOperatorList`, which is
      what loads each font so `page.commonObjs.get(fontName).name` says
      "Cambria-Bold"; pdf.js's own `fontName` is only "g_d0_f1"). 111ms for
      the 7 pages. `_cvPdfLines` (pure) groups pieces by BASELINE -- small
      capitals are two sizes of letter on one baseline ("G" 12pt +
      "ATHERING" 8.4pt), a superscript ("1ST") sits 4.65pt up, so the
      tolerance is 0.42 of the larger size -- sorts each line across (pdf.js
      promises no order), and adds a space only where a gap of 0.18 of the
      size opens. Bold and italic are the share of letters in a font whose
      name says so.
    - **Paragraphs** (`_cvPdfParas`, pure): a page's first or last line that
      is a number ("3", "Page 3 of 7"), or the same line at the same height
      on most pages, is page furniture and goes. A line runs on into the
      next only when the next line's first word would not have fitted
      (`_cvPdfWrapped`: a LETTER's width from the next line's own letters --
      counting its spaces made "and" fit where Word found it did not), with
      no new speaker (`CV_PDF_SPEAKER`: the name straight before its colon,
      so "people of God:" mid-sentence is not one), the same bold and
      italic, and no deeper indent. So a creed's and a hymn's short lines stay
      lines. Space above a paragraph (`gap`) is 1.75 times the line spacing,
      and the spacing is read at the 20th percentile of the steps down a
      page: most steps in a liturgy are BETWEEN paragraphs, so the median is
      the wrong one. Every word of the PDF is kept, in order.
    - **The AI is asked for the outline only** (`/api/parse-liturgy` with
      `paras`, the paragraphs marked [B] / [I] / [BI]; the route numbers
      them): each section's heading paragraph (`at`), each part's kind,
      title and `from` / `to`, and `omit`, the stage directions, rubrics,
      headings of parts, page furniture and title. `OUTLINE_SCHEMA` has no
      field for words, and nothing is fetched for it. A few hundred
      characters back, not ten thousand.
    - **Put together from the paragraphs** (`_cvFromOutline`, pure), in the
      shape the whole-document reader answers in (with a section's `notes`
      and `place` beside it, below), so the review and the save are as they
      were: a part's slides are ITS PARAGRAPHS' words, never the
      AI's. A paragraph two parts claim goes to the first; numbers outside
      the paragraphs are ignored; a paragraph the outline put NOWHERE (not a
      heading, not omitted, in no part) is never dropped: it joins the
      liturgy part before it in its section, or becomes a part of its own
      after a song, or a "Before the first heading" section -- the review
      shows it and it can be unticked.
    - **Slides the size the church's are** (`_cvPackSlides`, `_cvPieces`):
      988 liturgy slides in orders were 83 characters at the median, 133 at
      the 90th percentile, two lines, so `CV_SLIDE_MAX` is 150 and
      `CV_SLIDE_LINES` 4. A paragraph starts a line; its sentences run on
      along it while there is room; a sentence too long for a slide is cut
      into as few even pieces as fit, at the comma or semicolon nearest each
      share, what is left measured again after every cut. Space above a
      paragraph, or anything left out between two (a rubric, "Stand"),
      starts a new slide. The Word path (`_cvSlides`) is unchanged.
    - **A scan goes whole**: under `max(200, 60 a page)` letters the PDF has
      no words to copy, and the old reader (`{ url }`) reads its pages
      (`cv.scan`, said in the window). The review offers "Let the AI read
      the whole PDF instead" (`cvHow('ai')`) for a PDF whose outline looks
      wrong; it is the slower path that timed out.
    - `_cvRefOf` reads a book set in capitals ("ISAIAH 11:1-10", "LUKE
      3:7-14"), "II" and "III" left as numbers -- the Word path gains it too.
    - No regex lookbehind in the sentence split (gotcha 71): sentence ends
      are marked with a NUL and split on.
    - **Measured** in the preview on the real document, the AI stood in for
      (no `/api` there): 172 paragraphs sent in place of the file, the review
      4 sections, 16 liturgy parts, 76 slides (median 101 characters), the
      hymn found in the song library, Isaiah, the Psalm and Luke kept as the
      1st Reading, Psalm and Gospel. The outline call itself runs only on the
      live site, where GEMINI_API_KEY is.
    - **An outline's try that runs long goes back to the other model** (the
      first live Convert after this, the same day, failed the same way: the
      lighter model busy, the main one running 53s on the outline). Measured
      on a preview through a throwaway probe route: the lighter model
      (gemini-3.5-flash-lite, MINIMAL thinking) wrote this outline in 3-4s
      five times out of five; the main model (gemini-3.8-flash) wrote about
      20 tokens a second and never finished it at any thinking setting, the
      ~1,600-token answer being over a minute's writing. A shorter answer
      format cut it only to ~950 tokens and was not kept. So an outline's try
      is cut at `OUTLINE_TRY_MS` (15s) and `withBusyRetry`'s `cutOffIsBusy`
      treats a try cut short like a busy one -- the other model, and round
      again (`OUTLINE_RETRY`: 6 rounds, waits 1.5 / 2.5 / 4s) -- so the
      lighter model is asked three times inside the deadline even when the
      main one never answers. A whole liturgy's try still runs to the
      deadline: there a long wait is a long answer being written. On the
      preview, three calls answered in 4.8s, 4.1s and 23.5s, the last after
      the main model was cut at 15s. A preview's routes are reached with
      `vercel curl` once (it makes the protection bypass token), then plain
      curl with `x-vercel-protection-bypass` -- Git Bash turns `vercel curl
      /api/...` into a Windows path. GEMINI_API_KEY is set for Preview.
    - **Each part a section of its own, the rubrics its note** (the operator,
      2026-12-04, after the first live Convert: the Pastor's "P: In this
      season of preparation..." between two blue rubrics was gone, the
      rubrics should reach the worship team and not the screen, and "Thou
      Didst Leave Thy Throne", printed with two of its verses, was gone
      whole; asked, they chose each part its own section). The outline is
      not trusted with what is SAID: a paragraph opening with a speaker and
      words after it (`said`) is never omitted, whatever `omit` says -- all
      three outlines taken from the preview left that line out -- and a line
      the outline put nowhere with a rubric or heading between it and the
      part before (`fresh`) joins the part AFTER it, so the P: line opens the
      lighting of the wreath, not the end of the confession. A song claims
      the plain (not italic) lines in its range even when omitted -- one
      outline omitted all sixteen of the hymn's; a reading leaves a spoken
      line in its range ("C: Glory to you, O Lord.") to the liturgy. Every
      part is then a section (the answer is `{ title, sections: [{ title,
      leader, notes, place, parts }] }`), so a hymn can stand between two
      liturgy parts: in one section the Builder draws songs first (gotcha
      121). A part whose first paragraph is only its printed name takes it as
      its title ("Congregational Response"). What was left out -- the
      italics, "Stand", a heading over several parts ("GATHERING", "MEAL (1ST
      AND 3RD SUNDAYS ONLY)") -- is the NOTE of the section it leads into
      (`into`: the next place before the next words, else the section of
      those words), never a slide: `_woDocLiturgy` writes it as the layout
      entry's `notes`, so it shows in the Builder's margin, the Liturgy Book,
      the Songbook and the LCD rail and is never projected; the review and
      the Load window's outline show it, blue and italic. The title and a
      bare "C:" are not notes. A rubric printed AFTER a part leads into the
      next section's note ("The ministers and congregation greet one
      another..." sits on Offering). A heading left out that names a place
      (`_cvPlaceName`, `CV_PLACE`: "Opening Hymn", "The Sermon.",
      "Traditional Kyrie & This is the Feast.", seven words at most) is an
      empty section, where the team puts the song. A reading's section is
      named for its role (`CV_READ_SEC`: 1st Reading, Psalm, 2nd Reading,
      Gospel Reading), so `_woReadingSecs` gives each reading its own
      (gotcha 104); a second section matched to the readings' section gets an
      id of its own and keeps its kind.
    - **A hymn keeps the verses printed** (`_cvSongPart`). Found by title
      (`_cvSongId`), else by its first printed line's first six words when
      one library song alone has them (`_cvSongByWords`). The printed lines
      are read as stanzas (`_cvSongPrinted`: tags by `lhcSectionTag`, the
      title line and speakers dropped; under 40 letters is no words) and each
      is matched to the library song's blocks by words (`_cvSongVerses`), the
      blocks taken in printed order; a stanza matching every block, or the
      block just taken, is the refrain inside each verse (this hymn writes its
      chorus into three of its four verses) and adds none. All the blocks in
      order is the whole song (`lyrics` ''); fewer is the copy's own words --
      the LIBRARY's blocks, chords and all ("Verse 1, Verse 2") -- written as
      the song entry's `customLyrics`, which `_svlApply` makes the copy's
      words (`lyrics`, `customLyrics`, `hasCustomLyrics`). Printed words that
      match no block are kept as printed (`_cvPrintedLyrics`). A sung part
      the library does not have ("Post-Communion Canticle") keeps its printed
      words as liturgy slides (`fromSong`) rather than vanishing. Using a
      liturgy adds a song only where the order lacks it, so an order already
      singing the whole hymn keeps it until it is trimmed in the Songbook; and
      an app file converted before this keeps its four big sections until its
      document is converted again.
    - **A hymn the outline left inside a part is found anyway** (the first
      live Convert after the above: Google marked no song this time, and the
      hymn -- a bare "C:", then VERSE 1:, CHORUS:, VERSE 2: -- went into the
      lighting of the wreath as twenty-one slides, with the Congregational
      Response after it). Before the parts become sections, each part of
      words is read for a RUN: it starts at a verse's or chorus's name
      ("VERSE 1:"; a bracketed line is no name -- "[Silence]") or at a speaker
      with nothing after it ("C:"), and goes on over consecutive plain lines
      nobody is named as saying. A line after a speaker's line is that
      speaker's ("L: Let us pray." and the prayer under it), so it never
      starts one. The run is a song when it holds two verse or chorus names,
      or when the song library has it (`opt.songOf`, handed in by `_cvRead`
      over `_cvSongOf`: the first printed line, one song only) AND most of its
      lines (60%) are that song's -- a creed that opens with a song's words is
      not the song. Its tail loses a verse name with nothing under it and a
      heading the song does not have ("Congregational Response"), or, with no
      library, a heading just before somebody speaks. It becomes a song part
      (the library's title, else "Hymn", which `_cvSongPart` swaps for the
      library's title when it finds the song by its words), and the rest of
      the part after it a part of its own under its printed heading. So the
      hymn's place no longer rests on what the AI marks.
    - **The 3rd Sunday, before it was converted** (2026-12-05: "the format is
      more or less the same for the 2nd Sunday"). Three outlines from the
      live route showed what varies from run to run, and each is now settled
      by the paragraphs, not the outline. **Italics nobody says are the
      leaders' instructions** (`rubric`: italic, not bold, no speaker with
      words): omitted whatever part the outline put them in, so "The
      Sermon.", "The offering is taken." and "Announcements" are a place or a
      note, never a slide (two runs in three had made one a slide). Every
      italic paragraph in both Sundays' PDFs is a rubric or a heading. Bold
      italics are NOT rubrics by that test: the whole Apostles' Creed is
      bold italic, the face of "Stand", and stays words -- "Stand" and "Sit"
      are notes because the outline leaves them out. A song keeps its own
      italic heading ("Hymn of Preparation", "The doxology is sung.") as its
      place where the outline did not leave it out (`aiOmit`), or the place
      showed twice. **A verse's name is no heading** (`songTag` in
      `headish`): one run called the hymn "VERSE 1" for the line over it; a
      verse's name left out straight over a song is the song's line, and
      elsewhere neither a title nor a note. **A "song" printed as prose, or
      mostly said, that the library does not have, is liturgy**: one run
      marked the Prayer of the Day ("A:" on a line of its own, then the
      prayer) a song, "Opening Song", for the heading over it. Its italic
      heading goes back to being a place, and a part named for a place the
      order prints as a heading of its own is renamed, after the lines that
      lead into it have joined it: "Prayer" when "pray" is in it ("L: Let us
      pray" joins it as the next words after a rubric), else "Liturgy"; a
      part named for itself ("Post-Communion Canticle", printed as prose
      under "C:") keeps its name, and now its "C:". **A bare speaker says the
      line under it** (`_cvPackSlides`): "A:" then the prayer is "A: Stir up
      the wills...", never across space, onto a speaker or a verse's name;
      left out by the outline straight over a part's first words, it is that
      part's (the operator's own conversion lost it so).
      "Announcements" is in `CV_PLACE`; "&" and "and" are one in a name, so
      "BRIEF ORDER FOR CONFESSION & FORGIVENESS" is no note of "...and
      Forgiveness"; a section's own heading is never also a place beside it.
      The three runs now give the same 23 sections, the Prayer named
      "Prayer" in one and "Prayer of the Day" in two (the AI's name, kept).
    `tools/liturgy-pdf-convert-harness.js` checks it over the real pdf.js
    capture (`tools/fixtures/advent2-liturgy.pdfjs.json`, 291 pieces), the
    three outlines the route gave on the preview
    (`tools/fixtures/advent2-outline-1..3.json`) and the library's hymn
    (`tools/fixtures/thou-didst-leave-thy-throne.json`), outline 1
    reshaped as the live one (4d), and the 3rd Sunday's capture and three
    live outlines (`tools/fixtures/advent3-liturgy.pdfjs.json`,
    `advent3-outline-1..3.json`, 4e), with 45 mutation cases.

132. **A song's words and chords are changed from Convert's review and from
    Show liturgy, through the Lyrics & Chords editor LENT to them.** From the
    operator (2026-12-05), after converting the 3rd Sunday of Advent: "For
    the songs added I would like to be able to change the lyrics and chords
    too from the conversion panel and the show liturgy window". Both windows
    hold a DRAFT and save it whole, so the editor does not save anything
    itself: `window.lhcLyricsLend({ title, words, font, save(text), closed() })`
    opens it in mode `'__lend__'`, dressed as the Songbook's (`--sb` and
    `--sheet`: its look, no slide preview, the chord grid's face from
    `WO.sbFontGrid()`), and `saveLyricsEditor` hands the words back
    (`save` returning false keeps it open); `closeLyricsEditor` calls
    `closed()`. The section tags are made brackets first, as on every save
    (gotcha 123). It sits at z-index 20000, over both windows.
    - **Convert's review** (`_cvSongWordsHtml`): a song from the library shows
      the words the file keeps -- the verses printed, or the whole song, from
      `part.libLyrics`, which `_cvSongPart` now carries -- with **Edit words &
      chords** (`cvSongEdit`). `_cvSongSet` (pure) makes what comes back the
      file's words: none when it is the library's exactly (the whole song,
      trailing spaces aside), else the words, their verses read again; what
      the file kept first is remembered (`p.printed`) for **Put back as
      printed** (`cvSongBack`), and edited back to it is no change. Only
      `p.lyrics` reaches the saved liturgy (`_woDocLiturgy`'s `customLyrics`).
      A song not in the library has nothing to edit.
    - **Show liturgy's window** (`#spPad`): a song is no longer a locked row.
      `_spPadFrom` asks `WO.libSongWords(item)` (`_woLibSongWords`: the
      Builder's entry when it holds the order, else the stored item -- the
      same order of words `_absorbOrderItem` uses) for its words as shown,
      in the key SUNG (`_sbLyrShown` by `_sbmStepsOf`), as stored, the steps
      and the key. **Words & chords** (`spoPadSong`) lends the editor; what
      comes back goes into the draft through `_spPadDo` (one Undo step; every
      place the key is listed, `_spPadSongsIn`), marked Words changed with a
      way back (`spoPadSongBack`). `_spPadPlan` sends each song once
      (`plan.songs`: id, words, shown, stored, steps) and counts it in
      `plan.any`. The comparison with the original does not count a song's
      words: songs are the Songbook's, never the file's.
    - **The save** (`_woLibPad`): before anything changes, each song is
      refused whole (code `changed`) when its stored words are not what the
      window opened on, or (code `held`) when another device holds its edit
      lock (`edIsLockedByOther(_sbEditKey(base))`, the Songbook editors'
      rule, gotcha 58); then, inside the same `_lbdChange` (one Builder
      Undo), the words go back into the copy's own key (`_woLibSongBack`,
      `_sbNpMap`: a line shown goes back as stored, a chord line typed or
      changed moved back by the steps) and are written by `_sbSetCopyWords`,
      as the Songbook's editor writes them: the LCD's slides split again
      when the projected words changed (gotcha 84), the saves and the live
      nudge. This service's copy only, never the library song.
    - Measured in the read-only preview: the 3rd Sunday's review with its
      outline stood in -- the editor over it, two half steps up, Save; the
      row said its chords were changed and `WO.docLiturgy` carried them as
      the song's words; then the 6 Dec order's Show liturgy -- a word typed,
      Words changed, Save through the Builder (the write refused by the
      preview): the Builder's copy and its LCD slides had the word.
    `tools/liturgy-song-words-harness.js` checks it, running the lent editor,
    `_cvSongSet`, `_woLibSongWords`, `_woLibSongBack`, `_woLibPad`'s songs and
    the window's draft, with 20 mutation cases.

133. **A Builder step's song WORDS are undone with it, and Remove gives
    back the words a liturgy took.** From the review of #556-#565
    (2026-12-05). `_lbdSnapshot` keeps songs by reference with only their
    places copied, so a step that changed a copy's words -- Show liturgy's
    Save (`_woLibPad`, gotcha 132), a liturgy giving a waiting copy its
    printed verses (`_svlApply`, gotcha 130) -- was undone to the sections
    and left the new words, while the toast's Undo said it was done. Now
    the snapshot carries every song's words by reference (`words`,
    `_lbdWordsOf`), `_lbdChange` notes the songs the step changed
    (`wd`, `_lbdWordsDelta`: from the words now, to the words before),
    and `_lbdRestore` puts each back -- `_lbdPutWords`, the fields exactly,
    a field the song did not have taken off again -- ONLY while the song
    still has the step's words: words changed since in a Songbook or on
    another device are somebody's later work, and stay. It answers what it
    put back the other way round, which `lbdUndo` / `lbdRedo` keep on the
    snapshot they push, so Redo puts the words on again. Words put back
    bring their LCD slides and Songbook baselines with them
    (`_woWordsFollow`: `songOriginalLyrics`, `_sbCanonicalText`,
    `_sbSlidesFollow`) and the Songbook is told (`_lbdWordsSaved`). The
    Liturgy Book's own word edit keeps its own Undo, as before (gotcha 111).
    **Remove from this service** (`_svlUnuse`): when Use gave a waiting
    copy the verses its liturgy prints, `_svlApply` writes what the copy
    had into Use's snapshot (`useBefore.snap.songs[i].words`, and `given`,
    what it was given), and Remove puts them back while the copy still has
    the given words; `_woLibUnuse` then follows with its slides. The same
    review: **a document's section the order no longer has names no
    section** (`_svlKeepsId`: `!oldSec` is false for a `wo-section-doc` id,
    or the song went to the new liturgy's k-th section by its place alone);
    **a waiting medley is placed as one** when the liturgy names one of its
    songs (members share a section, so one placed alone fell out of it --
    only the song named takes the liturgy's verses); **a library hymn with
    no markers is read by its blank lines** (`_cvSongVerses`: taken as one
    block, a liturgy printing two of its four verses sang all four); **an
    italic instruction inside a hymn's range is never a lyric**
    (`_cvFromOutline`: only the song's FIRST paragraph, its own heading, is
    claimed from the rubrics; "All stand for the last verse" between its
    verses becomes the section's note); and **a PDF the page could not
    read, or found no order of worship in, can still go to the AI whole**
    from the error (Let the AI read the whole PDF, `cvHow('ai')`) -- Try
    again only repeated the same failure. `tools/review-after-565-harness.js`
    runs the Undo, Remove, stale section and medley; section 4f of
    `tools/liturgy-pdf-convert-harness.js` the hymn, the rubric and the
    error's button.
134. **A service's page shows one DATE at a time, and any date of its
    church year can be chosen; a Church Year tile opens the service, not
    its readings.** From the operator (2026-12-05), on five marked-up
    screenshots: "I can only work on the upcoming service (as per the date)
    and can't work on the previous and the upcoming, please grant access to
    navigate between the Sundays" (drawn as "< 1st 2nd 3rd 4th >" under the
    Active Liturgy card); thick borders on the files; a Church Year tile
    should open "the specific Liturgy page" rather than Readings; and the
    pages "neater and less wordy ... one step at a time".
    - **The date.** `_spData.next` is the date CHOSEN, `_spData.coming` the
      next service from today (`_spNextFor`), `_spData.dates` every date of
      the service the roster has from a year back (`_spLoad` reads the
      meta from today - 370 days; `upcoming` is still today on, for Use).
      `_sp.at` remembers the choice: `_spLoad` keeps it while it is one of
      the dates, `openService(occId, from, tab, at)` keeps it for the same
      service unless `at` is given -- the Church Year tile, its window and
      a Services card pass '' and so open on the coming service; the way
      back from the Builder (`llBackToLib`) keeps it. `_spThisYear` reads
      `coming`, so "This Year" does not move with the date chosen.
    - **`spAt(key)`** chooses a date: `_spSelect` (pure but for d) sets
      `next` and `past` and clears the date's own reads (`reads`, `prayer`,
      `lect`, `people`, `order`, `orderTpl`, `orderFull`, `orderItems`),
      the page draws at once, and `_spLoadDate(d, ++_spTok)` -- the second
      half of what `_spLoad` used to be -- reads that date's readings,
      prayer, people and order; a read answers only while its token and
      date are current. The planning tabs follow (`_pl.key` cleared), and
      `spGoUse` on another date of this service chooses it here instead of
      opening the Builder.
    - **The row** (`_spSunNavHtml`, under the card on This Year): the
      chosen date's church year (`_llChurchYear`, pure: Advent to Advent),
      seven at most around the one chosen (`_spRunOf`), each named by its
      Sunday of the season ("2nd", `_spSunLabel`; a Sunday with a name of
      its own -- Baptism, Transfiguration -- by that), the coming one marked
      Next, one gone by greyed, a dot when its order is made (filled: a
      liturgy is in it, `_spDayState` over `d.usesRaw`). The arrows step
      through every date, across church years. Nothing for a service of
      one date. A phone fits four Sundays and both arrows at 375px.
    - **A date gone by** (`d.past`) says Past service on the card (a grey
      bar); with no order, "No order was made for this service." and no
      Use or Builder; with one, no Change (Use and blend are for coming
      services) and no Update the order (the Roster follow is for upcoming
      orders, gotcha 112).
    - **Church Year tiles** (`llSeasonGo`): `LL_SEASON_OCCS` maps a season
      to its services, kept only when the library has them
      (`_llSeasonOccs`). One (Advent, Epiphany) opens its page at once;
      several (Christmas, Lent -- Ash Wednesday and its Sundays --, Holy
      Week, Easter, Pentecost, Ordinary Time) open a small window, "Which
      service?" (`_llSeasonPick`, on `<body>`, z-index 10035, a sheet from
      below on a phone, Escape and the backdrop close it), a row each with
      its next date, soonest first (`_llSeasonNext`, pure, over
      `_spNextFor`; a date is the occasion's by its liturgical day, or by
      the Roster's own name for the date when none is typed, gotcha 135). A
      season with no service of its own still opens Readings.
    - **Less wordy:** no line under the Liturgy Library and Files
      Repository headings; the double-tap tip is the list's `title`; the
      how-to paragraphs and the Show me how button under a card with no
      order went for a ? in the card's green bar (`_spActHd`, the walk
      through); a file's line is its kind, year and lectionary year, its
      size and when it was added its `title`; the drop zone says "Drop files
      here to add them"; the readings note on the card is folded to its
      line (`<details class="spi-follow__rd">`).
    - **Thick edges:** every file in the repository is a box of its own
      with a 2px dark edge (`#2b2419`), 10px apart, LCD cards too -- after
      the older rule that drew them as one list, which it overrides.
    `tools/liturgy-library-sundays-harness.js` checks it, running the
    helpers, the row, `spAt`, `_spLoad`, `_spMakeHtml`, `spGoUse`,
    `llSeasonGo` and its window against stand-ins.

135. **A date the Roster names by itself is that service, whether or not
    its liturgical day was typed.** From the operator (2026-12-09), on a
    screenshot of the Use window after converting "Candlelight service 2017
    liturgy" for Christmas Eve: "No coming Christmas Eve is on the Roster
    yet" -- "I can't seem to upload the liturgy for Christmas eve". The
    Roster had 24 Dec 2026 (Contemporary) and 31 Dec PM (Traditional), and
    its header calls them Christmas Eve and the Watchnight from the date
    alone (`RosterEngine.getSpecialDays`), but nobody had typed a liturgical
    day into either cell -- and the Liturgy Library finds a service's dates
    by that day's NAME (`_svlOccasionFor` over `getServiceMeta`'s `day`). A
    date with no name was no service at all.
    - `SBQ_READINGS.rosterDayName(key)` asks the Roster's own list (Christmas
      Eve, Christmas Day, the Watchnight on the `|pm` key only, Ash
      Wednesday, Maundy Thursday, Good Friday and Easter from Easter's
      date) and answers `{ day, color }` or null -- nothing for a Sunday, a
      Roster not loaded yet, or one that throws.
    - `getServiceMeta` uses it for a date that has a row but no day typed:
      `day` and, when none was typed, `color`, with `dayFromDate: true`. A
      typed cell always wins. It never makes up a date the Roster has no
      row for. So every reader of the meta -- the service page and its Use
      window, the Christmas tile's "Which service?", the Readings page's
      date bar, the Memories' titles -- sees the name the Roster shows.
    - The first-visit walk through (`spTour`, 0.9s after a service's page
      first opens on a device) no longer starts over a window opened in that
      time -- Use, Convert, Remove, the chooser, the blend, the comparison
      (`.sp-usewin, #cvModal, #spCmp`); it had come up over the Use window.
    - **Auto-Suggest keeps a Special date Special** (found the same day,
      tracing the Watchnight): opening the Roster's Auto-Suggest fills in a
      service type wherever none is set (`confirmAutoSuggestPrompt`: the
      1st/3rd Sunday Traditional, the 2nd/4th Contemporary, the Watchnight
      its `fixedServiceType`) and autosaves, and it counted only
      Traditional and Contemporary as set -- so it would have put 6, 13 and
      20 Dec 2026, Special after Use, back to the Sunday pattern, and its
      list said "No Service Type set" beside them. Both now ask
      `RosterEngine.hasServiceType(v)` (Traditional, Contemporary or
      Special). The day view's music-team filter (`hasSvcType`) still
      treats Special as no one team, on purpose: every role shows.
    - A service's page says "No Liturgy App File for this service yet" on a
      date that is not a Sunday (`_spDayWord`), where it said "this Sunday"
      for the Watchnight, a Thursday in 2026.
    - Not done: the Builder's `sbGetLiturgicalDay` (an order's day, for
      Save This Liturgy's guess of its occasion) still reads only the typed
      cell. Using a Liturgy App File names the occasion itself.
    `tools/roster-day-by-date-harness.js` checks it, running the Roster's
    own special days, `rosterDayName` and `getServiceMeta` over the live
    December 2026 rows, then `_spUpcomingFor` / `_spNextFor` / `_llSeasonNext`
    and `_spDayWord`; `tools/watchnight-service-harness.js` runs
    `hasServiceType` and checks Auto-Suggest asks it.

136. **The export measures every column it sets; nothing is placed by a
    fixed offset a word could be wider than.** From the operator
    (2026-12-09), the PDF of "Service - 24 Dec 2026": "Pastor:" printed over
    "So let us put aside...", "Congregation:" over "Lord, have mercy" --
    "Can you ensure that no texts get clashed at all and also increase the
    font size by 2px overall". The speakers' column was a fixed 30pt; at
    11.5pt Times Bold "Pastor:" is about 36pt and "Congregation:" about 71.
    - **The column is the part's own** (`_lbdSpeakerCol(widths, min, max,
      gap)`, pure, shared by both documents): the widest name in the part
      plus an 8pt gap, never under 34pt, never over 30% of the text width.
      Per part, as before, so a part's lines line up and a part of L: and
      C: keeps a narrow column. A name too wide even for the maximum does
      not set the column: it goes on a line of its own at the margin, its
      words under it at the column (the PDF), or after a line break in the
      paragraph (the .docx). `_LBD_SPK` limits the names today, so that
      path is a guard, not a case anybody has hit.
    - **The PDF measures with jsPDF** (`getTextWidth`, at the bold body size
      the name is drawn in). A section's name starts past the widest section
      NUMBER of the document (`HX`), not 24pt along. A word wider than its
      line -- an address, a row of dashes -- is broken by letters rather than
      run past the margin. The footer's service name is cut with an
      ellipsis before it reaches "Page n of m". A note's gold bar is drawn a
      line at a time, so it follows a note across a page break. `wrap`
      folds a run of spaces into one, except in a run marked `pre`: a
      part's kind ("LITURGY   ") and its meta keep their three spaces, or
      "PRAYER" sat 2pt from "Prayer of Confession".
    - **The .docx cannot measure: Word does not move a tab stop to fit the
      words before it.** So the names are measured from `_LBD_GEORGIA_B`,
      Georgia Bold's own advance widths (read from `georgiab.ttf`'s `hmtx`
      and `cmap`, thousandths of an em; anything not in it counts as W, the
      widest). The style `LbdLine` keeps a 680-twip (34pt) tab and hanging
      indent; a part that needs more writes its own on each paragraph --
      `<w:tab w:val="clear" w:pos="680"/>` first, or Word stops a short
      name's words at the style's 680 and the part's lines no longer line
      up -- then its tab and a matching `<w:ind>`. Inside `w:pPr` that is
      tabs, then spacing, then ind: the schema's order, which the harness
      checks.
      Heading 1's tab is the paragraph's too (the style has none), past the
      widest number: "19." at 17pt Georgia Bold is wider than the old 480.
    - **Every size is 2pt larger** ("2px" taken as 2pt -- the PDF's unit is
      the point, and Word's sizes are points): the PDF's words and names
      13.5 (lead 19), title 26, date line 14, section headings 17, a part's
      title 14.5 and kind 9.5, notes 12.5, song labels and meta 12, kicker
      and footer 10.5; the .docx the same in half-points, +4 each (body 27,
      title 52, headings 34 and 29, notes 25, labels 24, footer 20, the
      part's kind run 19 and meta 24). Change one, change them all: the
      harness pins every one. Since 2026-12-18 the words and names are
      Times New Roman 14 on 18.6 (the .docx 28 on a line of 277, gotcha 195).
    - **A Word document wherever the PDF is** (the operator, the same day:
      "please allow to export it to word doc also"). The Builder's Export
      always offered both. A service's page's ⋯ (`spoMore`) now has
      Download as a Word document and Share the Word document beside the
      PDF's two (`spoPdf(share, word)` -> `WO.libPdf(..., share, 'docx')`,
      `_woLibPdf`'s `kind`), and the Liturgy Book's More has Download as a
      Word document (`lbdExport('docx')`) beside its PDF / Print. The .docx
      is zipped after the tap (JSZip answers a promise), so a share sheet
      the browser refuses for want of a tap (`NotAllowedError`) is a
      download instead, for the PDF too.
    `tools/liturgy-builder-harness.js` checks it, running the real
    `_lbdExportPdf` against a jsPDF stand-in that records every piece of
    text drawn -- where, how big, how wide by the measure the layout was
    given -- and finding no two that overlap on any page, nothing past a
    margin and nothing in the footer; then the .docx's tabs, break and
    sizes. 16 mutation cases. `liturgy-sundays-harness.js` runs the service
    page's Word export and share, `liturgy-book-doc-harness.js` checks the
    book's More; 5 mutation cases more.

137. **The export opens with a numbered overview, and only shrinks it.**
    From the operator (2026-12-09), on the PDF of "Service - 24 Dec 2026"
    and the Liturgy Book's contents with 1), 2), 3) written beside its
    sections: "add the overview worship of order in the first page. I want
    it numbered as well. Do this for the PDF and the word, make sure all of
    it fits in one to two pages max, but make sure the text doesn't cut
    off". Read as: the OVERVIEW fits in one to two pages -- every word of a
    service cannot, and nothing may be cut.
    - **What it lists**: every section, numbered as its heading is in the
      pages after, its name whole (a long one wraps in its column), and
      beside it each part by `_lbdOvLabel` -- its name; a reading with what
      it is ("Gospel Reading: John 1:1-5,9-14", the kind and the reference);
      a part with no name by its kind. An empty section has nothing beside
      it. Parts are not numbered: the user numbered the sections.
    - **Where it goes**: after the title block, under its own heading
      ("Overview"), then the liturgy from the NEXT page, as before. The
      Readings page's export (`overview: false` on its model) is no order of
      worship and has none.
    - **How it fits** (the PDF, `ovLay` / `ovPages` inside `_lbdExportPdf`):
      at the export's own size when it fits; else on the FIRST PAGE alone
      when it fits there at 80% or more (10.8pt), 5% a step; else in two
      pages, down to 70% (9.45pt) at the least. A row never splits across
      pages. Past 70% it runs on to a third page rather than lose a line --
      "doesn't cut off" wins over "two pages max".
    - **The Word file cannot be measured**, so `_lbdDocxOvScale` ESTIMATES:
      each name and part wrapped word by word in its column by Georgia
      Bold's widths (wider than the regular face, so long), lines of 1.25em,
      5pt a row, against 90% of a page (or two) less the title. The same
      steps as the PDF. The overview is a fixed-width table of three columns
      (the number past the widest one, the name, the parts) whose rows do not
      split (`cantSplit`), then a page break. Laid out by Word itself on
      2026-12-09: the 24 Dec order's 19 sections end on page 1 at 90%, the
      body starting on page 2.
    - `tools/liturgy-builder-harness.js` runs the real `_lbdExportPdf` over
      a stand-in jsPDF: the numbers 1-6, names whole, the liturgy on the page
      after; a service a little long staying on page 1, a long one in two
      pages, one too long running on at 9.45pt; no clashes in any; the
      Word table's rows, numbers, schema order, a paragraph in every cell,
      its sizes; none in the Readings page's. 16 mutation cases.
    - Every row of it ends in a line the page's width, darker than the
      table's old faint one (the operator, 2026-12-09: "Please add
      borderlines after each section"): `(150, 140, 118)` at 0.6pt in the
      PDF, `968C76` at 0.75pt in Word.

138. **A part is never left with a line or two over the page.** From the
    operator (2026-12-09), on the 24 Dec PDF: the Benediction's last two
    lines and the Opening Prayer's "Amen." alone at the top of the next page
    -- "Try not to separate these sections as much as possible because it
    looks quite disconnected and readers can easily overlook it. Either make
    the font smaller so it all fits in one page or separate half of the
    section to both pages (and not just one or two words)".
    - **The PDF lays a part out as rows before it draws any**
      (`partRows(p, sc)` inside `_lbdExportPdf`: its heading, notes, verse
      labels and lines, each `{ h, gap, line, stick, end, paint }`), so where
      it breaks is chosen, not where the next line happens to fall.
    - **Whole first** (`layPart`): as it is when it fits; else its words and
      labels smaller, 5% a step to 85% (11.47pt), when that fits it whole on
      the page -- the part's heading keeps its size. The 24 Dec Opening
      Prayer is drawn at 12.83pt and keeps its "Amen.".
    - **Else split** (`cutAt`): 3 lines of the part at least before the
      break, with its heading; after it half the part's lines or 6,
      whichever is fewer; never after a heading, a label, a note or a name
      on its own line (`stick`); at the end of a speaker's lines (`end`) when
      one is within 3 lines of the latest break allowed. A part too short
      for both (5 lines or fewer) starts on the next page, and its section's
      heading with it when it is the first part (the heading asks the same
      `cutAt` before it is drawn). A fresh page takes what fits whatever the
      rules say -- without that a row taller than the page would loop. The
      24 Dec Benediction (9 lines, about 5 lines' room) goes over after its
      first "P:" block: 3 lines, then 6.
    - **Word lays out its own pages**, so the same rules are keep-with-next
      (`_lbdDocxKeeps`, pure, over each paragraph's estimated lines,
      `_lbdDocxLines`): a paragraph is kept with the next where a break
      after it would leave fewer than 3 of the part's lines before it or
      fewer than half (or 6) after. A short part is kept whole, and Word
      moves it; it has no smaller size to fall back on. Every paragraph also
      has Word's widow control (`pPrDefault`).
    - **The title** is the order's name -- `orderName || title`, the
      Builder's `_lbdExportModel` and `_lbdExportName` both -- changed by
      Rename on the order's card in the Orders list (`editOrderTitle`). It
      used to leave the copy open in the editor with the old name, and that
      copy's next autosave wrote the old name back; it now renames that copy
      too. Another DEVICE with the order open still holds the old name until
      it reopens it.
    - `tools/liturgy-builder-harness.js`: sixty parts of 1-12 lines, each
      line's words its own, so every drawn line is known to be whose; no part
      split against the rules, at least one split and one drawn smaller, every
      heading on its first line's page; a Benediction at forty heights on its
      page; the Word keeps over counts and over a real part; the overview's
      lines; a rename of the open order. 14 mutation cases.

139. **A media record's NAME is a file name, not just a tile label.** From the
    operator (2026-12-09), on a screenshot of the Add Presentation window's
    Folder tab with one row in it: "I'm trying to add this powerpoint file to
    the sermon section but it's not loading". The file was in Storage (4.9 MB,
    HTTP 200), the shared index had its row, the Media Tray showed its tile and
    the window listed it. Tapping it did nothing at all.
    - **One `substring(0, 40)`.** `_woRememberInFolder` and the tray's own
      upload shortened a record's name blindly, and
      "2026-12-13 Joy LHC Dr Chong Siaw Foong.pptx" is 43 characters, so the
      stored name was "...Foong.p". That name is what
      `_lcdExpandDocIntoSection` gives the `File` it hands to
      `addSlidesFromFiles`, and EVERY decision after that reads the extension:
      `/\.(pptx?|ppt)$/` was false, so the file went to `orders/documents`
      instead of `orders/presentations`, `_convertAndRenderPptx` was never
      called (no Google Slides, no PDF, no pages), `nonPptxCount` counted it
      and `renderLocalSlides` drew an empty deck -- and not one word was said.
      Verified on live: a second 4.9 MB object, `orders/documents/c_cd2658...p`,
      referenced by nothing, left by the failed attempts.
    - `_lhcShortName(name, max)` (pure, beside `_lhcFileExt`) shortens the stem
      and keeps the extension; all three record-making sites use it. **The cap
      is a display nicety and the extension is not** -- a name is also an
      address.
    - `_lcdDocFileName(bg)` heals the rows already saved that way: a name that
      has no document extension borrows one from the stored path, which always
      carries the true one (gotcha 119 names every upload `c_<hash>.<ext>`). A
      name that already has a real extension WINS -- a stray from this very bug
      is stored as `c_<hash>.p`, and the path must not undo a name that is
      right. A truncation leaves a PREFIX of the real extension (".p" of
      "pptx"); any other tail that looks like one ("Advent v1.2") is part of
      the name and is kept, or healing one name would damage another. The
      `(?:[?#]|$)` anchor matters: without it a dotted folder in the path
      ("/v1.0/c_x.pptx") reads as the extension. The toast names the same file
      the `File` gets, so nobody is told about a ".p". And where the file IS
      is asked one way, `_bgShared`: the folder listing already filtered on it
      while the expansion refused on `bg.url` alone, so a record held under
      `cloudUrl` would have listed and then been turned away -- two tests of
      one question, which is this whole gotcha in miniature.
    - **A file `addSlidesFromFiles` can make no slides from now says so.** It
      fell through to `renderLocalSlides` with an empty deck: nothing drawn,
      nothing said, which is the exact shape of "I added it and it is not
      loading". A silent branch is how this needed a screenshot to diagnose.
    - **A conversion that answers no `presentationId` is a failure**, even with
      no `error` key (`_onConverted`). Measured in the read-only preview, where
      a refused POST answers 403 `{message}`: the old test let it through, the
      embed url was built as `/presentation/d/undefined/embed`, and -- worse --
      the success path ran `lhcDeleteUnlessShared(storagePath)`, so a
      conversion that returned nothing could take the uploaded deck with it.
    - What this did NOT turn out to be, each ruled out by measurement rather
      than reading: the Storage file (HTTP 200), the shared index's row
      (present, with `url` and `storage_path`), `WO.slidesFolderPick` (exported),
      `currentSlidesSectionId` (captured before `closeSlidesModal` nulls it),
      `<sectionId>-boxes` in the LCD console (present), and the Google Slides
      credentials (`/api/convert-pptx-to-slides` probed with a non-existent
      file: it reached the download step, so `getSlidesAccessToken` works).
    `tools/deck-filename-harness.js` checks it (58 checks), running
    `_lhcShortName`, `_lcdDocFileName`, `_lcdExpandDocIntoSection`,
    `addSlidesFromFiles` under both names and `_convertAndRenderPptx`, with 17
    mutation cases.

140. **A subsection comes out whole, a background knows where it is going,
    and a slide can carry a projected title.** From the operator
    (2026-12-09), on three marked-up screenshots of the LCD console.
    - **Every subsection heading on the rail has a bin**
      (`_lcdBuildItemGroupRow` -> `lcdRemoveItemGroup`). A reading had one
      since the rail was chunked (`lcd-rail-scr-group-del`); a song and a
      liturgy did not, and the per-slide trash removes the ITEM only when its
      LAST slide goes (`_lcdDeleteSlideBox`), so a liturgy of eight slides
      took eight presses and left eight undo steps. It asks first
      (`lhcAskToast`, naming the count), then one `_lcdPushUndo`, the
      backgrounds re-pinned, `_lcdRailHoldScroll()` BEFORE the rail is drawn
      again (gotcha 73), one save. It goes through `_lcdRemoveWholeGroup`,
      which is what notes the kind as user-cleared -- **without that note the
      save keeps the stored row and the subsection is back on the next
      refresh** (gotcha 122), and it shows only when the LAST item of a kind
      goes. A heading with no item id gets no bin: the handler would address
      nothing and remove the first thing it found.
    - **ALL on a media tile chooses the subsection or the section, never the
      whole order** (`lcdApplyMediaScope` -> `_lcdFloatMenuAt` ->
      `lcdApplyMediaScopeTo`). The operator crossed out "Apply to All" and
      wrote the two scopes beside it; `lcdApplyMediaToAllSlides` is gone.
      `_lcdScopeOf(box)` says what each means: a song or liturgy by its id, a
      reading by its whole `.wo-scripture-slides-group`, and a slide that
      heads nothing is a subsection of ITSELF -- falling back to the section
      would put a background on its neighbours from a menu that said one
      slide. `_setBgForBoxes` writes by each box's PLACE in the section,
      because that is how `sectionBackgrounds` is keyed and how
      `_lcdCaptureSectionBgs` re-pins it (gotcha 94). **Clearing every slide
      stays** (`lcdClearMediaFromAllSlides`): it is the way back from the
      whole-service backgrounds applied while the old ALL existed.
      `_lcdFloatMenuAt` is `lcdOpenSectionMenu`'s own positioning and
      dismissal, lifted out so the two menus cannot drift apart.
    - **A slide's title is an ORDINARY LINE of its words**, written
      `≡ Title ≡` (`_slideTitleOf` / `_slideTitleLine` /
      `_SLIDE_TITLE_RE`). It has to be: every save collector reads
      `.wo-slide-line` elements' `textContent` and nothing else, so **drawing
      the title without its markers looks tidier and silently strips it on
      the next save**. The three projection renderers already turned such a
      line into the Cinzel heading with a rule under it -- that is where a
      reading's "Gospel Response" came from -- so nothing new reaches the
      wall. **Title** in the Slide Editor's toolbar (`lcdSlideTitle`) sets,
      changes or takes one off by writing into the PAD, so the words still
      move on Apply like any other edit and nothing reaches the wall until
      the operator says so (gotcha 60); **Add title slide** in the section
      menu (`addTitleSlideToSection`) makes a slide whose only words are the
      title, offered with the section's own name. A reading's title is a
      different thing and is unchanged: a `.wo-slide-scripture-title` ELEMENT
      the scripture builder makes, which `_lcdSlideText` prepends, and which
      is not part of the slide's words.
    - **The gap under a title was TWO empty lines, not one.** `_lcdSlideText`
      sent the title with `\n\n`, and the renderers then joined a
      `display:block` title to the next line with a `<br>` -- each worth a
      full line box, about 200px at the projected size. The newline is single
      now and `_joinSlideLines` drops the separator on either side of a block
      piece (a title or a footnote); the spacing is the title's own margin,
      in **em** so it holds at 125px on a wall and at 14px in the Program
      box. Measured in the browser at 1728px / 124.8px: **495px before, 95px
      after**, and the slide 199px shorter, so fewer are shrunk by the
      height fit (gotcha 75). `_joinSlideLines` is ONE function with three
      call sites -- `_projectionHtmlRich`, `_projectionHtml` and
      `_litProjectionHtml`, all module-level.
    - **The console marks a title line in one sweep**
      (`_lcdMarkTitleLines`, at the end of every `_lcdRenderCompactRail`).
      `_slideLineHtml` marks one when it builds a line from TEXT, but the
      paths that rebuild a slide from rich HTML -- Apply, the inline editor,
      a split -- write their own `<div class="wo-slide-line">`, and there are
      thirty-odd of them.
    - **The indicator read the wrong slide, and now does not** (fixed
      separately, below): `updateSlideBgIndicators` counted a section's
      slides only among those that HAVE a background button.
    `tools/lcd-subsection-titles-harness.js` checks it (97 checks), running
    the title helpers, the join, the row builder, the removal against a
    stand-in order, and the scope and background writer; 20 mutation cases.

141. **A slide's background is keyed by its PLACE in its section, counting
    every slide box.** That is what `_lcdCaptureSectionBgs`,
    `_lcdRestoreSectionBgs` and `_setBgForBoxes` all use: the index of the box
    among `#<sectionId>-boxes`'s `.wo-slide-box` children, nothing else.
    `updateSlideBgIndicators` -- the little picture button on each slide in
    the schedule -- computed that place two other ways and got both wrong:
    - it counted only the boxes that HAVE a background button, and **a
      reading's slides have none** (`_woScriptureGroupHtml` builds no
      `.wo-slide-bg-btn`), so they took up no index and every LATER slide in
      the section showed a neighbour's background. Measured in the browser on
      the 24 Dec order: a background put on the reading's FIRST slide lit the
      button of the slide AFTER the reading, which had none of its own, and
      that button said "Custom background set";
    - it grouped by the `data-section` ATTRIBUTE, and `insertScriptureIntoBox`
      calls `_woScriptureGroupHtml(plan, title, '')`, so a reading added that
      way carries none -- every such box across the order was filed under one
      `undefined` key.
    It walks each section's own container now (`#woWorshipOrder
    [id$="-boxes"]`, the same enumeration `lcdClearMediaFromAllSlides` uses),
    takes the index from the position, and paints only the boxes that have a
    button. Measured: no `.wo-slide-box` in the schedule lives outside such a
    container, so nothing stopped being painted.
    Two things this did NOT change, deliberately: a reading's slides still
    have no background button of their own (that is a feature, not this bug --
    a background reaches them by drag, by the Slide Editor's BG, or by ALL's
    subsection scope, gotcha 140); and the indicator's "inherited" branch is
    dead code, since `getBackgroundForSlideInSection` is strictly per-slide
    with no cascade -- left alone as out of scope.
    `tools/bg-repin-harness.js` checks it (27 checks, the last eight this),
    running the real `updateSlideBgIndicators` over a section built as the
    24 Dec order has it; 4 mutation cases. Its `--expect-broken` flag is
    pinned to the much older re-pin fix, so the control for this part is a
    PLAIN run against pre-fix source: 21/26, with exactly these checks
    failing.

142. **A projected title's colour is chosen once, in Text settings, and the
    three renderers build their style in ONE place.** From the operator
    (2026-12-09), having just started using slide titles (gotcha 140): "Make
    it changeable to gold, light blue, light green, light red, purple, teal."
    Asked first whether it should be one choice for the whole projection or
    one per title, they took the projection-wide one.
    - **Where it lives**: `textSettings.titleColor` in
      `lhc_projection_text_settings`, per device like the rest of the Text
      settings (gotcha 75), `''` meaning "the title takes the slide's text
      colour", which is how a title looked before this and how you get back.
      The row is **Slide Title Colour** under the body colour grid: the six
      asked for -- gold `#d4af37`, light blue `#90caf9`, light green
      `#a5d6a7`, light red `#ef9a9a`, purple `#b39ddb`, teal `#4db6ac`, all
      Material 200/300 shades, bright on a dark wall and each plainly not
      white -- and a seventh for "Same as the text".
    - **`window.lhcTitleStyle()` is the one place the style is built.** The
      three renderers that draw a title (`_projectionHtmlRich`,
      `_projectionHtml`, `_litProjectionHtml`) are in a DIFFERENT `<script>`
      block from the Text settings dialog that writes the value, so neither
      can see the other's scope; it goes through a global beside
      `lhcJsonSame`, with the colour cached (`window._lhcTitleColor`, null
      until read) and `lhcSetTitleColor` keeping it in step. That also
      settles what gotcha 140 left as three copies of one literal: the style
      cannot drift between renderers any more, the same reason
      `_joinSlideLines` was shared.
    - **Only a plain hex is accepted**, on the way in AND on the way out of
      localStorage (`/^#[0-9a-f]{3}([0-9a-f]{3})?$/i`): the value is written
      into a `style` attribute and localStorage is editable by anyone at the
      machine. Anything else means "as the text". A 3-digit hex is expanded
      before the rule is computed, or the rule comes out
      `rgba(NaN,NaN,NaN,0.45)` and the title loses its line.
    - **The rule under the title follows the title** -- the colour at 0.45 --
      or it reads as somebody else's underline. White at 0.3 when the title
      is just the text colour, as before.
    - **The title swatches wear `.wo-color-option` for their styling, so
      every BODY-colour selector had to say which grid it meant.** Unscoped,
      `selectTextColor` cleared `.selected` off the title row -- so choosing
      a body colour silently reset the title colour to "same as the text" --
      and `applyTextSettings`' `querySelector` could land on a title swatch
      when the body colour was a custom one and paint the body text with it.
      All four now read `#woColorOptions .wo-color-option`.
    - **`loadTextSettings` MERGES over the defaults.** It used to assign
      (`textSettings = JSON.parse(stored)`), so every device that had ever
      pressed Apply was missing any key added later -- `titleColor` among
      them. Anything new added to `textSettings` needs the merge to reach a
      device that already has stored settings.
    - **The dialog's preview writes the live colour as you browse the
      swatches**, so `closeTextSettingsModal` puts the saved one back: closed
      without Apply, the next slide sent would otherwise wear a colour nobody
      chose. The preview draws its title with `lhcTitleStyle()` itself, so it
      cannot say one thing and the wall another; `.wo-text-preview` gained
      `flex-direction: column`, or its flex row put the title BESIDE the
      sample line instead of over it.
    - Apply re-sends the slide (`_lcdReproject`) and redraws the rail,
      because the colour is baked into each slide's HTML by the renderers
      rather than applied by the projector -- the wall would otherwise keep
      the old colour until the next slide was selected.
    - **Two swatches in the BODY colour grid showed green under a purple
      name** (found while picking the title palette, fixed 2026-12-09). The
      row is commented `<!-- Purples & Pinks -->` and its two pinks are
      pink, but "Light Purple" was `#d9eee4` and "Purple" `#46bc85`, both
      green -- so the palette offered FIVE greens and no purple at all, and
      anyone wanting purple had to go to the custom picker. The names were
      right and the hexes had been replaced, so the hexes were put back:
      Material Purple 100 (`#e1bee7`) and 300 (`#ba68c8`), the shades the
      rest of the row uses (Light Blue is Blue 50, Blue is Blue 300, Green
      is Green 300, Pink is Pink 200). A device that had SAVED one of the
      old greens keeps it -- `applyTextSettings` falls back to the custom
      picker's value when no swatch is selected -- so nothing on a wall
      changes; that device simply shows no swatch as chosen.
      Section 8c checks every swatch by HUE rather than against a list of
      hexes, so it still means something after a re-shade.
    `tools/lcd-subsection-titles-harness.js` checks it (sections 8, 8b and
    8c, 158 checks in all), running `lhcTitleColor` / `lhcSetTitleColor` /
    `lhcTitleStyle` over a stand-in store for every one of the six colours
    and for nine stored values; 18 mutation cases.
143. **The Liturgy Book's contents change names and readings, and the
    change log keeps every version.** From the operator (2026-12-09), on the
    book's contents page: "edit the title/descriptions names in the liturgy
    book itself. Including the scripture readings" -- reflected on the
    Roster, the Liturgy Library and the LCD -- readings added "1st, psalm,
    2nd and gospel just like the standard order", one reading left as one;
    and beside Export, a change log, "each file with a time/date stamp",
    renamed, opened, saved over keeping its name, deleted. Asked: a file a
    sitting kept by itself plus Save a copy now; a file opens read only with
    Restore; a restore keeps the music team's song words; a past service's
    reading changes only its order.
    - **The contents' lines are the book's own handler now**, not an inline
      `onclick`: a line carries `data-go` (its page) and, for a liturgy,
      reading, deck or video, `data-item` and a pen (`.lb2-idx-iren`). One
      tap goes to the page 380ms later (`_lb2ItemClick`), so a second tap on
      the NAME renames instead (`_lb2StartItemRename`, the section rename's
      shape). A song's name is the song library's: no pen.
    - **A reading's new name is a reference** (`lbdSetReading`): looked up
      (`_woPassageFor`, the follow's canonical-title rule), then -- for an
      upcoming service and a reading that is one of the four -- written to
      the Roster and READ BACK (`LiturgyModule.setReading(iso, role, ref)`,
      over `SBQ_READINGS.setReference`), and only then the order's reading
      replaced (`_woReadingReplace`, now shared with the follow: slot label,
      Alleluia and backgrounds by place kept) and noted with
      `_woNoteFollow`, so the follow finds it in step (gotcha 112). The
      Roster refusing it changes nothing; the other screens follow the Roster
      within 30 seconds. **No Undo**: the Roster would put it back.
    - **Add a reading** shows on a section of readings (`serviceSectionId`
      'scripture', `_lbdScriptureSection`, or one holding a reading) while
      the order lacks one of the four (`_woReadingRolesMissing`, over
      `_woFollowHave('liturgy')`). The reference is asked, the Roster's
      offered (`_lb2AskReading`); it goes onto the Roster, into the section
      named for it when there is one (`_woReadingSecs`), else the one asked
      from, at its place among the readings (`_woReadingSpot`, pure).
    - **The ribbon's Liturgy Book icon** was `<i="fa-solid ...">` -- no class
      -- so it never drew; mended.
    - **The change log** (`order_logs`): every successful save this device
      makes hands its payload to `_ologAfterSave` (in `saveCurrentOrder`'s
      success, beside `lastEdited`), which keeps it as log data (`_ologData`:
      the template's liturgy keys in `_OLOG_TPL` and the items -- never
      `projectionVersions` or Use's `useBefore`) and writes 20 seconds after
      the last save of a run, at once when the page is hidden. The write
      (`_ologWriteNow`, one at a time an order) reads the order's newest file
      not saved by hand and asks `_ologPlan` (pure): this device's file
      (`lhc_olog_sit`), the newest, written within 30 minutes -> saved over
      (same name; the trigger moves `saved_at`); otherwise a new file, "Edits
      by <name>" -- the Songbook's drawer name, `_sbmMe` -- so someone else
      editing, a break, or the file deleted starts a new one. When an order
      has no file yet, the order as this device LOADED it (`_ologNoteLoaded`,
      in `loadOrder`) is kept first, "As it was before the log began".
      Another device's change applied here does not save, so a file holds
      only its device's saves.
    - **The window** (`lbdLog`, `#ologWin`, z-index 3600: over the book,
      under customPrompt and the app's questions; a sheet on a phone) lists
      the files newest first, says who you are with Change (it writes
      `lhc_sbm_me` and runs `_sbmPrefsNamed`, as the Songbook's name does),
      and offers Save a copy now (a 'manual' file, named). A file opens read
      only (`_ologOpen`): what restoring would change (`_ologDiff`, pure:
      sections back, gone, renamed, reordered; parts' words, names and places;
      songs back, gone, moved) over `_ologNowData()`, and its outline
      (`_ologOutline`). **Restore** (`_ologRestore`) asks, saves, writes the
      liturgy as it is now into the log -- refusing if that write did not
      land -- ends the sitting, names the next file "Restored “<name>”", puts
      an upcoming service's readings back onto the Roster where they differ
      (`_ologRosterPlan`, pure; the Roster's others noted as had, so the fill
      leaves them out -- the file's preview says which, `_ologReadsNote`),
      then `_ologApply`: one `_lbdChange`, one Undo. Songs
      still in the order keep their object -- key, words, chords -- and go
      back to their sections; songs taken out since come back as logged
      (`_absorbOrderItem`); songs added since go; a kind the version had none
      of is cleared for the save (`_woUserClearedTypes`). Use's `useBefore`
      stays. Never with LCD Projection in the page. **Save over** writes the
      liturgy as it is now into that file, its name kept. A rename writes the
      name alone and reads it back; a delete asks (`lhcAskDelete`) and reads
      back what went.
    - **Until the migration is run** `_ologProbe` finds no table, nothing is
      written, and the window names the file to run.
    - **The fill compares a noted reading by PASSAGE** (`_woReadingsTodo`,
      the same folding as `_woRefKey`: case, spaces, dashes, "Psalms"). A
      restore notes the Roster's reading as `_woRosterRawOf` gives it --
      TIDIED, "John 1:1-5,9-14" for the Roster's "John 1:1-5, 9-14" -- and
      the fill used to fold only spaces and case, read it as another passage,
      and put the Gospel a restore had taken out back within 30 seconds;
      the first Undo then took back that fill, not the restore. Found in the
      preview.
    `tools/liturgy-book-log-harness.js` checks it (70 checks: the pure
    helpers, the reading change and add against stand-ins, the contents' tap,
    the log's writes against a stand-in table, the diff, a restore, the
    wiring), with 14 mutation cases; the fill's comparison is in
    `tools/liturgy-builder-harness.js`, with one more.

144. **An engraved score's PDF is read as a score, not as a chord sheet.**
    From the operator (2026-12-10), adding a song from a publisher's
    piano/vocal PDF: the Lyrics & Chords editor got "something that is not
    really eye friendly ... it's all over the place". The PDF has a text
    layer, so the exact reader (gotcha 127) set the page out character by
    character: the copyright and "Authorized for use by" lines as words of the
    song, bar numbers on lines of their own, the verses stacked under the staff
    interleaved line by line, every word in syllables ("can - dle - light"), and
    no sharp anywhere -- a score DRAWS its accidentals, so its text layer has a
    3.9pt hole where each one was ("F m7", "D2( 4)").
    - **`lhcScoreRead(pages, opts)`** (global, pure, beside `lhcSheetTidy`) is
      asked first by `_asReadPdf` -- the pages' items kept on `_asMeta` and
      read again in `_asExactRead` with the key the model read -- and by the
      editor's Parse (`_lyrPdfLines`, with the form's key). It answers
      `{ ok, why, lines, key, acc }`; not ok, the grid read goes on as before.
      It refuses a file with no text sizes, fewer than two systems, and a
      chord sheet: its words sit a line under their chords, where a score's
      sit under a staff (chord row to first lyric over 2.5 lyric heights in two
      systems at least).
    - **A system** is a chord row (three in four tokens chords), what is
      printed just above it (endings "1." / "2.", "To Coda", "D.S. al Coda",
      "Coda") and the lyric rows under it at the lyric height (the commonest
      height of lettered text, footers left out; within 0.45pt). Bar numbers,
      expression marks, titles and footers fall out by size, and by
      `_LHC_SC_FOOTER` / `_LHC_SC_EXPR`.
    - **A chord is centred over its note, and a syllable under it.** A chord
      is sung on a syllable when the two centres are within max(8pt, 0.4 of
      the syllable's width) -- measured on the real file, every chord on a
      syllable was within 6.5pt and the nearest chord between syllables over
      16pt -- else it changes while the note before is held: it is set over
      the gap, and the next word moves clear of it (`_lhcScLayout`). A busy
      word's chords that do not fit over it are pushed right: on the real file
      111 of 124 chords landed over their exact syllable, 12 a few letters on.
    - **The holes** (`_lhcScChordToks`, `_lhcScSpell`): a gap of 0.8pt to
      0.65 of the text height after a lone root, or after "(" before a number,
      is a missing accidental. A root's takes # or b by the key that holds
      most roots (a tie to the key the song ends in, then starts in; a spelling
      as E#, B#, Fb or Cb counts against). Before 4 or 11 it is a sharp, before
      5 in a minor seventh a flat. A slash bass is spelt as the chord tone it
      is (D/F is D/F#, Dm2/F stays). All of it only for a file with holes and
      no written #: one that writes its sharps means D/F. A 6 stacked over a 9
      is written D6(9), because `isChordToken` reads the "/9" of D6/9 as a
      bass.
    - **Verses** stacked under one staff are rows of their own; "1." and
      "(2.)" are labels, never words; a syllable set BETWEEN the rows is
      everyone's, the pickup into the chorus; a row that starts "(2.)" borrows
      the first row's pickup. The endings make the chorus's passes, the first
      ending's pickup into the next verse cut out (`_lhcScCutPickup`); a D.S.
      goes back to the chorus up to To Coda; then the Coda.
    - **Written in the order it is sung**: [Intro] (systems with no words),
      each verse, each followed by the chorus written out again (33 of the
      library's 49 songs with a chorus do that; none writes "(Chorus)"), then
      [Coda]. Lines break where the sentences do (`_lhcScBreak`, halved past
      44 characters), more than three chords after a line's last word go to a
      line of their own, and a section of more than four lines is two slides,
      split at a sentence end.
    - **The slides close up the room the chart opens.** A held chord pushes
      the next word along, which on the wall would be a gap in mid-line, so
      `parseLyricsIntoSlides` folds runs of spaces in a line straight under a
      chord line (11 library songs already carried such padding). A line with
      no chord line over it keeps its spacing.
    - The scan banner says the words came "Straight out of the score"
      (`__exactScore`).
    `tools/score-read-harness.js` builds an INVENTED score in pdf.js's shape --
    no copyrighted words; the real capture stays on the machine it was taken
    on, where this was checked -- and checks the chart line for line and each
    rule on its own, with 17 mutation cases.
    - **A hymnal engraves differently** (found 2026-12-11, reading the
      library's other score, a public-domain hymn). It prints a chord's sharp
      RAISED, in a symbol font whose text is "m" -- 5pt up, 2.4pt right of the
      letter -- so it read F and C for F# and C#, and the key as C for D. A
      row of single characters at about the chords' size, a few points above
      a chord row, each just right of a chord's letter, is that chord's
      accidental (`acc` tokens into `_lhcScChordToks`): a literal # or b as
      itself, anything else spelt by the key. One on a bass ("D/F") is the
      chord tone, never a flat by the number rule. Its refrain is a stack of
      two rows labelled "1-3." and "4." (`_lhcScLabel`: ranges and lists):
      a stack whose every row names verses already sung is their refrain,
      written INSIDE each verse as the church's own copy of the hymn has it,
      a slide of its own when the two run past four lines. It writes "/G" for
      the chord before it over a G, kept as printed -- and `transposeLine`
      and the Songbook's `sbTransposeToken` now move a bass alone with the
      key (they left it behind, so the church's saved hymn kept "/G" in every
      key). A slide breaks at ; and : (a hymn's line ends) and at a comma
      when the slide would otherwise pass four lines and no sentence end is
      coming. The hymn's real text layer is
      `tools/fixtures/hymn-score.pdfjs.json`; 12 more mutation cases.

145. **The builder's page is the exported document, and is typed on as it
    is.** From the operator (2026-12-11), the 24 Dec builder beside two pages
    of its PDF: "resembles the format, spacing, padding, structure, layout of
    the exported PDF/Word output ... editable and yet look the same ... retain
    the function of adding, drag and drop components". Asked: a song's words
    shown, as the PDF; a live overview; a slide break a faint line named on
    hover; the tools on hover, or on the tapped section on a phone.
    - **The look is CSS over the builder's markup** (`<style
      id="lbw-doc-look-css">`, after the builder's own sheet so it wins): the
      PDF's measures x 4/3 -- an A4 page of 794px, margins of 64pt (85px),
      Times 18px on a 25.3px lead, green headings over a gold rule, a part's
      kind small grey Helvetica and its name bold. The app's `.lbw button`
      face (0,1,1) beats one class, so a button set in the page's face is
      `.lbw .x` (the overview's rows were Lato until it was).
    - **The head** (`_lbdDocHeadHtml`): ORDER OF WORSHIP, the service's name
      (the export's `service`), its date and occasion, a gold rule. **The
      overview** (`_lbdOverviewHtml`, `_lbdOvRowsHtml`) is drawn from the
      export's own model (`_lbdExportModel`, `_lbdOvLabel`), so the two say
      the same. Its rows carry `data-ov-sec`, never `data-sec` (`_lbdCtx`
      and the drags find sections by it); a row goes there (`ov-go`), the
      overview folds (`ov-fold`, kept as `ov` in `lhc_lbd_view`), and its
      rows are drawn again 0.4s after a part is renamed (`_lbdOvSoon`).
    - **A slide's words are blocks, one a line** (`_lbdSlidesDoc` ->
      `_lbdSlideLinesHtml`). `_lbdHtmlLines` cuts a slide's HTML at its
      `<br>`s, closing its formatting at a line's end and opening it again on
      the next. `_lbdLineRoles` says who speaks each line by the export's own
      rule (`_lbdExportParas`: a name carries over blank lines and into the
      next slide until another is named, a slide naming its own starts
      afresh, "C :" carries nothing) -- the harness holds the two line for
      line. A spoken line's name is a `span.lbw-spk` in its column, hanging
      (`padding-left` and a negative `text-indent` by `--lbw-col`, set on
      `.lbw-slides` by `_lbdColCss`: 2.5em at least, the widest name, 30% of
      the line at most, a phone's 20%); the people's lines are `is-ppl`
      (bold); a blank line is `is-gap` (8px, the export's gap between
      paragraphs); a reading's `[18]` a small raised `span.lbw-vn`, still as
      typed. **None of it is formatting**: the spans carry no style, so
      `_lbdRichOf` unwraps them and `_lbdTextOf` reads a block as a line; a
      slide reads back as the very words it holds, and `_lbdRichPair` keeps
      no rich HTML for it. A formatted slide reads back tag for tag.
    - **The cursor counts a block as `_lbdTextOf` does.** `_lbdPosAt` (and
      `_lbdPlaceCaret`, which now goes through it) counted only `<br>`s; with
      a block a line, every cursor put back by a redraw, a split (Shift+Enter)
      or a join (Backspace) landed one place further on for every line above
      it. A block that starts after words not ending in a line is one place;
      past the end is the end of the last line, inside its block. Chrome types
      Enter in these pre-wrap slides as "\n" in the text, which the walk
      counts as well.
    - **Set again once the cursor has left** (`_lbdOnFocusOut` ->
      `_lbdRelayItem`, a tick later): every slide of the part but the one the
      cursor is in, since a name typed on one slide carries into the next.
      Never under the cursor. A blank line typed on loses `is-gap` at once
      (`_lbdLineTidy`).
    - **A song in Full text shows its words** as the export prints them
      (`_lbdSongWordsHtml` over `_lbdSongWordsOf`, the export's words, through
      `_lbdExportParas(..., { song: true })`: chords out, sections as
      labels), read only -- a double tap opens the Songbook, where they
      change. Its line says "Key X" and its writer, as the export.
    - **The tools** show on hover, or on the current section and part; a
      phone shows only the tapped ones (`display: none` for the rest). Showing
      them moves what is under them, the browser scrolls a few pixels to keep
      its place, and a phone's follow-the-scroll (`_lbdOnScroll`, gotcha 45)
      handed "current" straight back to the section at the top: a tap notes
      `_lbdTapY`, and the scroll is followed again only past 60px. Where the
      page has room (`:not(.lbw--sm)`) a section's grip and fold, and a
      part's grip, sit in the margin, so a number starts where the words do.
    - **A slide break** is a faint dotted line, "Slide 2" and its join shown
      on hover of the part, always on a touch screen. **Notes** are as the
      export prints them, in italics by a gold bar under their heading: the
      margin column the page had from 820px is turned off.
    - **Full text once**: `lhc_lbd_view` carries `docV: 1`; a device without
      it starts on Full text whatever it was left on, then keeps its own.
    `tools/builder-doc-look-harness.js` checks it (50 checks: the line
    cutting, the roles against the export's, the read-back and every cursor
    place over a small DOM with text nodes, the overview and a song's words
    against stand-ins, the wiring and the look), with 14 mutation cases.

146. **The Liturgy Book is the printed liturgy, designed; the LCD never sees
    the design.** From the operator (2026-12-11), on the book's contents
    page: "make the liturgy book, full screen, PDF all match this format as
    well. Also allow designing of font size and colour and style just like
    word doc or google docs. Borderlines, add pictures, spacings, etc".
    Asked: the book flowing like the PDF (a new page only where a page break
    is put); styles for the whole document AND words formatted where they
    are selected; pictures between parts, a logo, a picture behind the page
    and a border round it; one PDF, from the designed page.
    - **Three template keys, all the page's:** `template.docDesign` (sparse:
      only what was chosen -- `theme`, `st` per element, `sp`, `bd`, `logo`,
      `bg`, `ov` 'page' | 'flow' | 'off', `foot`, `brk` ['s:<section>',
      'p:<part>']), `template.docPics` ([{ id, url, path, sec, after, w, al,
      cap }]) and `template.docText` ({ '<item id>#<slide>': { t, h } }).
      They ride the key-by-key template merge (gotcha 94) and the builder's
      Undo carries them BY VALUE (`_lbdSnapshot`'s `doc`), so every design
      change is one Undo step through `_lbdChange` (`_ldocCommit`,
      `_ldocPicsCommit`). Nothing reads them but the page: the template is
      anybody's to write, so `_ldocDesign` (pure) reads it checked -- a font
      only from `_LDOC_FONTS`, a colour only `#rgb` / `#rrggbb`, numbers held
      in range, a picture only from an https address -- the export's own look
      (`_LDOC_BASE`, its points) wherever nothing valid was chosen.
    - **Words formatted for the page never reach the slide.** The book's
      words are typed where they are, as the builder's are (gotcha 145, the
      same `_lbdSlidesDoc` blocks); the format bar (`#ldocFmt`, shown while a
      slide has the cursor) runs `execCommand` with `styleWithCSS`. On leaving
      a slide, `lb2SaveSlideEl` reads its words (`_lbdTextOf`) and its
      formatting (`_lbdRichOf`) and `lb2SaveSlideEdit(id, idx, words,
      docHtml)` keeps both in ONE `_lbdChange`: the words onto the slide
      through `_lbdSetSlide` as ever, the formatting into `docText` by
      `_ldocSetText` -- kept only when it differs from the LCD's own
      formatting (or the plain words), read again through `_lbdRichClean`,
      and let go when it no longer does, or its part has left the order. A
      page's formatting is drawn only while the slide's words are still the
      words it was given (`_ldocSlides`: `d.t === content`); changed since --
      in the LCD, say -- the LCD's own formatting is drawn.
    - **One renderer** (`_ldocBodyHtml` / `_ldocPartHtml`): `edit` (the book:
      slides typed on, a song's Lyrics / Chords / Choir bar, Picture and Page
      break on every section and part, a picture's own tools) or not (the
      printed pages: none of those). A part's element is `lb2Page-<id>` (a
      song's `<id>--<section>`), what the contents link to. The book's
      overview is its own contents (rename, drag, Add a reading, gotcha
      143), dressed as the PDF's; print draws `_ldocOvHtml`.
    - **Every style is a custom property.** `_ldocVars(D)` writes
      `--ld-<element>-f/s/c/w/i/u/t/a/j` for the fifteen elements
      (`_LDOC_EL`), the spacing, margins and lines; `<style id="ldoc-css">`
      reads nothing else, so the screen and the paper share one stylesheet
      and Print copies it whole. The builder's page takes the design's fonts
      and colours (`_ldocBuilderAttr`: `data-ld` and the properties; not its
      spacing or pictures). Web fonts come from Google Fonts on demand
      (`_ldocFontLoad`, a 4-second race), the design's and those words were
      given on the page (`_ldocXf`, read from the HTML drawn).
    - **The pages** (`_ldocPages`): the document laid out off the screen at
      an A4 page's width between the margins (794 x 1123 at 96 dpi), its
      blocks measured (`_LDOC_BLOCKS`), cut by `_ldocCuts` (pure: a page ends
      before the first block that does not fit; a heading goes over with
      what it heads; a page break starts a page; a block taller than a page
      is cut where the page ends, its headings left with it), each page a
      window onto the flow (`margin-top: -<cut>`) with the frame, the picture
      behind and its number at the foot. The overview with a page of its own
      is fitted as the PDF fits it (`_ldocFitOverview`: 100% down to 80% for
      one page, else two pages down to 70%). **A page keeps only what shows
      through it** (`_ldocPrune`: what lies wholly above or below is measured,
      then taken out, and the page put back by the block at its top) -- each
      page held the whole document, and fourteen pages took nearly a minute
      as pictures; about fifteen seconds now.
    - **The PDF is pictures of the pages** (`_ldocPdfBlob`: html-to-image
      `toJpeg` at twice the pixels into jsPDF's A4, the bulletin's way, gotcha
      77). A picture of a page cannot reach the page's web fonts, so
      `_ldocFontEmbed` inlines each one's Latin files from Google's CSS. If
      it cannot be made (no connection for the picture library), the plain
      vector PDF (`_lbdExportPdf`) is made instead, with a toast that says so
      -- in the book (`_ldocOut`), the builder's Export PDF and the service
      page's (`_woLibPdf`). **Print** opens its window in the click (a window
      opened after the wait is blocked), writes the pages and `#ldoc-css`
      into it and prints once its fonts are in.
    - **Word carries the design** (`_ldocDocxSpec(m, D, imgs)` -> `X`, handed
      to `_lbdDocxXml(m, X)` and `_lbdDocxStyles(X)`): each style's font,
      size, colour and alignment, the line spacing, the speakers' colour, the
      lines, the margins, the border round the page (`w:pgBorders` AFTER
      `w:pgMar`), the logo and the pictures between parts (inline drawings,
      sized from the width between the margins), the picture behind every
      page (anchored behind the text in a header, faded by `alphaModFix`),
      the page breaks and the footer. The pictures are read first
      (`_ldocDocxImages`: PNG, JPEG and GIF as they are, anything else drawn
      again as PNG). **Without a design the document is byte for byte what it
      was** -- `tools/fixtures/ldoc-docx-plain.json` is master's output, and
      the harness compares.
    - The pictures are stored in `orders/doc-pictures`, each a copy of its
      own (not `{ once: true }`, gotcha 119) and never deleted when taken out:
      Undo may bring one back.
    - On a desk the Picture and Page break tools stand in the page's right
      margin; on a phone the part or section tapped makes room for them. The
      Design panel is a drawer on a desk and a sheet from below under 900px.
      The book's Two columns still sets a song's words in two columns on the
      screen; the paper does not.
    `tools/liturgy-book-design-harness.js` checks it (60 checks, running the
    design's reading, the properties, the page's formatting against a small
    DOM, the page cuts, the renderer and Word against master's fixture),
    with 16 mutation cases.

147. **A floating picture or shape is pinned to what it lies beside, in widths
    of the column.** From the operator (2026-12-11), asked what the book's
    pictures could do: "Can it change the background? and I make a floating
    object that I can adjust the shape height width length?" Pictures
    already went between parts, behind every page and as a logo; this adds
    objects that lie OVER the page where they are dragged.
    - **`template.docFloats`** ([{ id, k: pic | rect | round | oval | line,
      url, path, at, sec, x, y, w, h, fill, line, lw, ls, op, r, z: back |
      front, keep, dir: h | v | d1 | d2 }]), read only through
      `_ldocFloatsOf` (pure: a kind not offered, a picture not from https,
      no id -- dropped; every number held, every colour one, what is not
      given the kind's own: a shape behind the words, a picture in front and
      kept to its shape). In the Builder's Undo snapshot with the rest of the
      design (`doc.f`), one `_ldocFloatsCommit` a change.
    - **Where:** `at` is 'h' (the head), 's:<section>' (its heading) or
      'p:<part>' with `sec` its section. `_ldocFloatPlace` (pure) gives the
      key it is drawn in -- 'h', 's:<sec>', 'p:<sec>|<part>' -- a part gone
      falling back to its section's heading, a section gone to the head.
      The section's anchor is its HEADING, not `.ldoc-sec`: a page break put
      before a section is 46px on the screen and nothing on paper, and would
      move everything pinned to the section by that much.
    - **How far:** x across from the column's left, y down from the top of
      what it is pinned to, w and h -- ALL in widths of the column. The
      object is a child of what it is pinned to, absolutely placed with
      `left`, `margin-top`, `width` and `padding-top` in per cent: a
      margin's and a padding's percentages are of the containing block's
      WIDTH, so its top and its height scale with the column like its left
      and its width, on a phone, a desk, the A4 page and in Word alike, with
      no script to measure. A line is a `border-top` turned to its angle
      (`atan2(h, w)`: both in widths of the column, so the angle is the same
      at any width); a rounded box's corners are `r/w` / `r/h` per cent.
    - **Behind or in front:** `z-index: -1` inside `.ldoc-in` (a stacking
      context of its own, z 1) paints behind the words and above the page's
      white and its watermark; in front is z 2, picked z 6 (so it can be
      dragged over the words).
    - **On the screen** (`_ldocFlDown`, a capture `pointerdown` on the
      book's body, so it is heard before the slide editors and holds): a
      press picks it -- a finger's first tap only picks it, so a swipe over
      one still scrolls (`touch-action: none` is on the picked one alone) --
      and drags it, or a handle sizes it (`_ldocFlDrag`, pure: a corner, or
      Shift, keeps the shape; a side never passes the one across). The
      column's width on the screen is its `offsetWidth` times the book's
      zoom (`_lb2Zoom`), never its measured box (gotcha 71). Let go
      (`_ldocFlUp`), it is one Undo, and a MOVE pins it again
      (`_ldocFlAnchorAt`: the last head, heading or part whose top is at or
      above its own, y measured from it), so it keeps moving with the words
      it now lies beside. The arrow keys nudge it (kept after half a second),
      Delete takes it out, Escape lets it go. Its bar (`#ldocFlBar`, the
      format bar's look) has Shape, Fill, Border / Colour, Thickness and
      line style, Direction (a line), See-through, Behind / In front, Copy,
      Take out, Done; a picture's has Replace and Keeps its shape. Added
      from a part's or heading's **Shape** (beside Picture and Page break),
      or Design > Pictures, which also lists them.
    - **On paper** (`_ldocPages`): each object is measured where it lies in
      the flow, cut round as a block (`fl: true`) -- a page ends above it
      when it does not fit, above the LINE it starts beside, never through
      that line; one taller than a page, or one that would leave a page
      empty, is let go -- then taken OUT of the flow and drawn whole on the
      page its top falls on (`_ldocFloatPage`), in page pixels, behind the
      clip or in front of it. Never cut in two; cut by the page's edge if it
      must be. The flow ends where its WORDS do: an object hanging past them
      makes no page of its own.
    - **In Word** (`_ldocDocxFloat`): a `wp:anchor` in the paragraph of what
      it is pinned to (the section's heading, the part's heading or first
      words, the head's from the top margin), across from the column,
      `behindDoc` for behind, nothing wrapped round it; a shape a Word shape
      (`wps:wsp`: rect, roundRect, ellipse, line -- a line up to the right
      `flipV`), a picture a picture. `xmlns:wps` is declared on the document.
      Not opened in Word itself yet: the XML is checked for schema order and
      well-formedness only.
    - Not done: rotation, and words in a shape (a text box).
    `tools/liturgy-book-design-harness.js` section 8 checks it, running the
    reading, the placing, the drawing, the drag, the cuts, the drop and Word.

148. **A shared liturgy or songbook link shows a picture of it, made on the
    server.** From the operator (2026-12-11), a Liturgy Builder link pasted
    into WhatsApp showing a bare grey card ("lhc-prep-tool.vercel.app"): "I
    want all liturgies books / builders link shared to produce a big and tall
    thumbnail showing a preview of the liturgy", the Liturgy Book's first
    page, and the same for a songbook, "so the users know thats the songbook
    with all the songs and chords inside".
    - **WhatsApp runs no script.** It builds a preview from the Open Graph
      tags in the HTML the server returns, and it is the SENDER's phone that
      fetches it, while the message is typed. So the tags are written by
      `app/route.ts` (the route that serves `dist/index.html`), never by the
      page; and the picture is drawn by `/api/og` with `next/og` (Satori and
      resvg, no browser) -- never `/api/render-roster-pdf`, whose quota is
      the church's.
    - **What a link names** is `linkTarget` (`app/api/_lib/linkPreview.ts`),
      read as the page's own deep-link reader reads it: `?order=<id>`
      (`&view=builder` or `liturgy`) is the liturgy; `?sb=order-<id>`,
      `?sb=sb-<id>`, a bare `?sb=<id>` and `?order=<id>&view=songs` (Song
      Order's old share) are the songbook, `&sbSong=` the song it opens at.
      Anything else -- `?lib=`, `?playlist=` (whose `?name=` still names the
      tab and the preview), the bare app -- is the app's own card. An id is
      `[A-Za-z0-9_.:-]{1,120}` or nothing; nothing else is ever read.
    - **Only a preview fetcher waits, and it gets 2 KB.** `isPreviewFetcher`
      (WhatsApp, facebookexternalhit, Twitterbot, TelegramBot, Slackbot,
      Discordbot, LinkedInBot...) reads the database for the service's name
      and day, and is answered `previewDoc`: the tags and a link, nothing
      else, `Cache-Control: private, no-store` (a cache must never hand it to
      a person). The app is 9 MB, 2.3 MB compressed, its `<head>` alone 319
      KB, and a preview not fetched by the time Send is pressed is sent
      without one. A person's browser gets the app at once, with tags that
      need no read -- the picture reads for itself. **No name in that list may
      be in an app's own browser's user agent**: Pinterest's, Snapchat's,
      Viber's, LINE's and KakaoTalk's in-app browsers carry their names, so
      the list says `Pinterestbot` and `KakaoTalk-Scrap` and leaves the rest
      out. `?full=1` serves the app whoever asks, for anybody taken for a
      fetcher; it is the small page's own link.
    - **The tags go after the `<title>` through a FUNCTION replacement**
      (`injectMeta`): a string replacement reads `$&` and `$1`, and a
      service may be named with a dollar sign.
    - **The data** is read with the anon key in the page (env
      `NEXT_PUBLIC_SUPABASE_*` first), by PostgREST GETs: `orders?select=*`
      and `order_items` with the JSON it needs picked out
      (`sections:customizations->serviceSections`, `sub:content->>subLabel`:
      `ITEM_SELECT`), the roster's liturgical cell for the date (JSON as a
      string, gotcha 77), and for a songbook the library's keys and the
      words of the song its picture opens at (`openingItem`: the one the link
      names, else the first sung): the copy's own, else the words it was
      added with, else the library's (`WORDS_SELECT`, `copyWords` --
      `_absorbOrderItem`'s order), one row each, in the same round as the
      keys, and never for the page's own (lite) read. A standalone book's is
      the library's, in the key its saved item moved it to. The order or book
      must answer; the roster, the library and the words may fail alone.
      `last_edited` goes in the picture's address as `v`, so a changed order
      is a new picture and an old one may be cached a day. It is ported, not
      shared, from Index.html: sections are the layout or the type's
      template (`TYPE_SECTIONS` -- `orderStructures`' titles, which the
      harness holds together), the year is `_yearForOrder`'s (gotcha 100),
      the songs run as `_sbmSongs` runs them (by section, a medley together,
      a song with no section last as "Not decided yet"), a key is
      `_sbSungKey`'s (sharps), a reading `_lbdOvLabel`'s ("Gospel: John
      1:1-14"). The day is the order's `occasion`, else the roster's, else
      the date's (Christmas Eve, gotcha 135); its altar colour is the
      bookmark on the page, white drawn as gold (`altarHex` -- until
      2026-12-16 the card filled it with the colour's NAME, so a white day's
      bookmark was white on the white page). A name is NFKC-normalised: a
      converted liturgy's "Preparatory Hymn：" has no glyph in the serif.
    - **Satori cannot say what did not fit.** `linesFor` estimates how many
      lines a name wraps to from the face's average letter width (wide on
      purpose, wider for capitals), and `rowsThatFit` keeps room for the
      "+ n more sections in the book" line. Every `div` with more than one
      child needs `display: flex` (`el()` sets it), and `lineClamp` needs
      `display: block`. It draws no dotted border (`borderStyle` is solid or
      dashed, and "dotted" THROWS), so a contents page's dot leaders are a
      repeated radial gradient (`leader`). A wide `boxShadow` blur doubled
      the time to draw the page (about 2 s now, cold); Vercel's cache keeps
      the picture after.
    - **The faces** (`ogFonts.ts`) come from Google Fonts as TrueType, asked
      for as an old Safari (Satori cannot read WOFF2), kept for the life of
      the server: Tinos (the book's Times, metric for metric), Lato, Playfair
      Display, Roboto Mono. A face that does not come is asked for again
      next time; with none, next/og's own. CJK and symbols are fetched by
      next/og itself. The Luther rose is fetched from the app's own origin.
    - **The size is the square.** `SIZES` holds five; `DEFAULT_SHAPE` is
      `square`, 1080 x 1080, about 120-140 KB (WhatsApp's limit is 600 KB by
      its docs, 300 KB by others' reports). It was `portrait` (4:5) until
      2026-12-16, when the operator's screenshot of WhatsApp Web, measured,
      showed the picture in a square frame about 275px a side with the 4:5
      card cut to its middle square: the band above the page and the foot
      went. The frame's width and the bubble's are WhatsApp's own ("make the
      message box wider by 6px" is not ours to do); a picture the frame's
      shape is the most of it there is. At 275px a 1080 card is shown at a
      quarter, so its words are big: 36px on the card is 9px in the chat.
      `&ogshape=square|portrait|tall|story|landscape` on any link asks for
      another, to see what an app makes of each; `og:url` leaves it off.
      Every card lays itself out for every shape (`scaleOf`: the width's
      scale on an upright card, the height's on a wide one). The practice
      tracks card (gotcha 167) takes the square too.
    - **The cards, as the operator chose them** (2026-12-16, from three of
      each drawn from the 24 Dec order: "Liturgy 1, Songbook B"). The
      liturgy is the Liturgy Book's first page whole: ORDER OF WORSHIP, the
      service, its date and day, a gold rule, and every section by its
      number -- in one column with its parts beside it when all fit, else in
      two (three on a wide card) read down one and then the next, the parts
      under each name when the rows are tall enough (an upright card taller
      than the square), else as many as fit and "+ n more sections in the
      book"; a part that only repeats its section's name is left out; at the
      foot how many songs and the Gospel. The songbook opens at its first
      song (or the one `&sbSong=` names) on a white sheet: its number, name
      and key, its sections' names, its chords over its words in the key
      sung (`openingLines` over the words: an intro's chords alone and a
      line with no letters passed over, a bare "Chorus" a section's name,
      the shared indent taken off; `moveChordLine` moves each chord by the
      steps and keeps its column; the music signs written # and b, one
      column each, for the mono face), set as one grid (gotcha 38: Roboto
      Mono, `whiteSpace: pre`, as large as the longest line allows, never
      under 22px), as many lines as the height holds with the next cut off
      under a fade -- then the other songs in sung order, each with its key
      (none when it has none, never a dash) and MEDLEY where one starts. A
      book whose song has no words to show opens at its contents instead.
      A chord line is one where EVERY token is a chord, bars and repeats
      aside: stricter than the app's `isChordLineGlobal`, so a line of words
      is never set as chords.
    - **Testing.** A preview deployment is behind Vercel's protection: a
      link carrying `&x-vercel-protection-bypass=<token>` hands it on to the
      picture's address (`vercel curl --debug` shows the project's token).
      WhatsApp keeps a preview per address: to see a change, change the
      address (`&x=2`). `tools/link-preview-harness.js` runs both routes and
      the library against stubs (`--root` for a copy; `--expect-broken`
      against master's route), and `tools/link-preview-mutations.js` breaks
      61 things in a copy of the six files, every one caught; its case 0
      checks that the harness reads the copy at all, and its CONTROL that
      the copy, unbroken, passes. From #609 to 2026-12-16 it copied five:
      the picture's route had begun to import `trackLinks.ts`, every copy
      failed to load it, and every case read as caught whatever the harness
      saw. A file the routes import goes in `FILES`, or the control stops
      the run.

149. **A copy follows its library song in what the service never made its
    own; the builder's overview is edited where it stands; a double rule
    ends it.** From the operator (2026-12-11), on the builder's overview:
    "O Come Al Ye Faithfu" still read so after the song library had it as
    "...Faithful" -- "Ensure all content receives the updates. Chords,
    lyrics, titles, descriptions" -- with its rows marked "Drag drop
    reorder", "Delete" and "Add section", and "Add a big double borderline
    after overview before the first section ... Liturgy book and the PDF and
    Word" too.
    - **A copy kept the title it was added with** (`order_items.title`);
      `_woSyncLibLinks` read the library's links again and nothing else, and
      a copy with no words of its own showed `masterLyrics`, also a snapshot.
      Now the same pass (as an order opens, the Songbook opens or redraws, and
      the library reloads) asks `_woLibFollow(e, m, words)` (pure) what to
      take: the title and artist always -- a spelling put right is put right
      everywhere, a past service included -- and the words and chords while
      the copy has none of its own and sings no version (`_svlOwnWords`;
      words that are only its master, as a transposed copy stores them, are
      not its own), and only in a service still to come or a songbook
      (`_woLibFollowsWords`): a past service is a record of what was sung. A
      library song with no words empties nothing. `_woLibTake` sets the master
      and the words, lets go of the old words' own text and formatting
      (`customLyrics`, `richLyrics`), splits the slides again
      (`_woWordsFollow`) and, with LCD Projection in the page, marks the
      slides that changed red (`_lcdRecordSongbookEdit`) -- the chords too,
      which LCD Projection's own library check (words only) never followed.
      Taken for the open order, it is saved (`autoSaveOrder`, a service to
      come or a songbook only) and the builder and the book are drawn again
      when the library reloads under them (`_woLibFollowed`). A song's lines
      in another service stay that service's until it is opened.
    - **The builder's overview rows** (`_lbdOvRowsHtml`) carry a grip and a
      bin in the page's left margin (inside the row on a phone) and a + on the
      line under each, and over the first: the + is the body's own Add a
      section here (`sec-ins-at`, `_LBD_SEC_KINDS`), the bin the section's
      own Remove (`lbdRemoveSection`: asked first when it holds anything, one
      Undo). A row is dragged by its grip (`_lbdOvDown` / `_lbdOvMove` /
      `_lbdOvEnd`, taken before a section's or a part's grip), renumbered as
      it goes, and the drop is `_lbdMoveSectionTo` -- before the row after
      it, else after the row before it; let go where it was, or cancelled, it
      moves nothing. `lbdRender` waits while one is held.
    - **The double rule** (9px, the design's gold, `--ld-gold`): the
      builder's overview (`.lbw-ov-end`), the book's on the screen and its
      printed pages (`.ldoc-ov-end`, its last row kept with it over a page's
      end, `ldoc-keep`), Word (a double top border, 3pt, before the page
      break, in the design's gold: `_lbdDocxOv(m, X)`) and the plain PDF made
      when the designed one cannot be (two gold lines). It is the one change
      to a Word document with no design (the fixture's check says so).
    `tools/library-follow-harness.js` checks it, running the rule, the sync,
    the overview's rows and their drag against stand-ins, with 16 mutation
    cases.

150. **The book's objects are picked, changed and stacked as Canva's are,
    in the book and the builder; the builder takes the design too.** From
    the operator (2026-12-11), on a screenshot of the Liturgy Book: a box
    behind the words that could not be clicked again ("Allow to select
    previously added objects"), "In front of the words" that "Doesn't do
    anything", colours named as codes, and: "resemble that of canva ...
    give the colour and a rough name in simple english ... move back or move
    forward"; and of the builder: "allow the builder to be styled - font,
    size, colour, borderlines, shapes, add text in shapes, arrows, pictures.
    Including the overview page. The content and the header".
    - **An object behind the words could not be pressed**: it sat under
      them, and the words took the press. Every press on the page is looked
      at first (`_ldocFlDown`, a capture listener on the book's body and the
      builder's host) and `_ldocFlHitAt` decides: an object in front of the
      words wins where it is; then a press on a WORD (a text node's own
      rectangles, `_ldocOnText`) is the words'; only then an object behind
      them. So a box behind a paragraph is picked by its edge or a gap
      between lines, and a press on a word still puts the cursor there.
      `_ldocFlPick` (pure) takes the one on top, a line only within about
      7px of its stroke (`_ldocFlSegDist`). The click a press on an object
      ends in is swallowed (`_ldocFlEatClick`, 700ms), or it reached the
      words under it.
    - **The stack is the order of `template.docFloats`**, bottom first,
      within each layer (`z`: back | front); the words lie between the two.
      `_ldocFloatsOf` gives each its place (`o`, its index after the ones
      dropped) and the screen draws it there (`_ldocFlZ`: behind the words
      -1000 + o, at most -1; in front 10 + o) -- so ".ldoc-in" and the
      builder's page (`position: relative; isolation: isolate`) must be the
      stacking context, or an object behind the words falls behind the page.
      `_ldocFlRestack(fs, id, how, ov)` (pure) is Canva's Position:
      `forward` / `backward` step past the next object that OVERLAPS it --
      or the words, which cover everything -- `front` / `back` go all the
      way, `behind` / `infront` cross the words and stop; it answers null
      when nothing would change (the window greys those) and `crossed` when
      it went through the words (the toast says so). Paper and Word follow
      the same order (`_ldocPages` sorts by `o`; Word's `relativeHeight` is
      base + 2o + 2). "In front of the words" did nothing before because the
      old toggle wrote `z` and the screen drew every object at one z-index.
    - **The picked object's frame is a sibling, not a class**: `.ldoc-flsel`
      (z-index 3000, purple, the handles) drawn over everything at the
      object's place (`_ldocFlSelHtml`), while the object stays where it is
      in the stack -- raising the object itself to show its handles is what
      made "behind the words" look like "in front". Dragging moves both
      (`_ldocFlMove`). The tools are at 3200, an object being typed in 3100.
    - **The bar is Canva's** (`_ldocFlBarSync`, white, fixed at the foot in
      the builder): a shape's Shape, Colour, Border colour, Border, Add text /
      Edit text, Text style; a picture's Replace, Keeps its shape, Border; a
      line's Colour, Line style, Ends, Direction; then Position,
      Transparency, Copy, Delete, Done. Each opens a pop-up (`_ldocPop`,
      on the bar's mount, closed by Escape, a press away or a resize): the
      colours are named swatches (`_LDOC_PAL`, 28, "Light blue", "Forest
      green"; any other colour called by the nearest name, `_ldocColourName`,
      redmean distance over `_LDOC_CNAMES`) -- no code is shown anywhere,
      More colours is the browser's picker; Border is None / Solid / Dashed /
      Dotted, Thickness and Corner rounding; Ends is None / Arrow / Dot at
      each end; Position is the six moves and the Layers, top first, with
      "The words of the liturgy" among them, a layer pressed picking that
      object. Keys: Delete, Escape, arrows (Shift: further), Enter to type,
      Ctrl+] / Ctrl+[ forward / backward (Shift or Alt: all the way, read by
      `e.code` too, since Shift makes them braces), Ctrl+D a copy. Delete
      has Undo on its toast.
    - **Words in a shape** (`t`, set by `tf` font, `ts` size 6-72pt, `tc`,
      `ta` line-up, `tv` top / middle / bottom, `tb`, `ti`): a double press on
      a shape, Enter, or Add text types in it (`_ldocFlTypeStart`), the bar
      then the words' own (Text style, Bold, Italic, Text colour, Done
      typing). Escape or Ctrl+Enter or a press away ends it
      (`_ldocFlTypeEnd`), which takes the editable off the box -- or the book,
      which never draws under a focused editable, stayed in typing -- and
      takes an empty TEXT BOX away (a rect with no fill and no border,
      `_ldocFlKind`). Its keys never reach the book's or the builder's own
      (`stopPropagation`); a paste is plain words. A redraw while typing
      holds the words and types on (`_ldocFlTyHold` / `_ldocFlTyResume`, in
      `lbdRender` and `renderLiturgyBookLive`). The words are drawn after the
      fill, never see-through with it. Word writes them as a text box
      (`_ldocDocxFlText`: `wps:txbx` after `wps:spPr` and before
      `wps:bodyPr`, whose `anchor` is the place; a paragraph a line, `w:jc`
      after `w:spacing`, the run's `rFonts, b, i, color, sz, szCs` in the
      schema's order).
    - **Elements**: a Text box (typed in at once, in front), Box, Rounded
      box, Circle, Line, Arrow (a line with `a2: 'arrow'`; `a1`/`a2` are
      lines' only, drawn as CSS triangles or dots on the line and turned with
      it, `_ldocFlEnd`; Word's `headEnd` / `tailEnd`), Picture. The book's
      Design panel's Elements tab and its headings' menu, the builder's
      ribbon (Elements) and More.
    - **The builder takes the design**: its page carries the design's
      variables (`_ldocBuilderAttr`, `data-ld`) -- fonts, sizes, colours of
      the head, overview, headings, parts, speakers and words -- its page
      picture and border (`_lbdDesignBackHtml`), the logo in its head, the
      pictures in the words, and every object, mounted after each render
      into holders the column's width at the top of what each is pinned to
      (`_lbdFlMount`, `_lbdFlAnchor`: 'h' the head's column, 's:' a
      section's heading, 'p:sec|part' the part's box, offset by
      `--lbw-flx` to the column's edge) -- so the book's places are the
      page's and one object is in the same place in both. `_ldocFlHost`
      says which is in hand: the book while it is open, else the builder
      (zoom 1, its own Undo, `document.body` for the bar). Design (the
      ribbon, `lbdDesign`) opens the book's own panel over the builder
      (`ldp--page`; beside the page from 1280px, over it below), and the
      page follows a slider as it moves. `lbdRender` waits while an object
      is dragged.
    `tools/objects-canva-harness.js` checks it, running the names, the
    reader, the stack, the picking, the drawing, Word and the end of typing
    against stand-ins, with 26 mutation cases.

151. **An object behind the words is always within reach, and nothing
    covers it while the words are typed in.** From the operator
    (2026-12-11), on a screenshot of the Liturgy Book with a bordered box, a
    circle and a cream box behind a part's words: "I can't seem to change
    and alter the existing shapes that are in the liturgy already. I want
    to be able control them, either modify them or remove them". Gotcha
    150's rule stands -- a press on a word goes to the words, so a liturgist
    can still type over a box -- which left an object mostly covered by
    words reachable only on the few pixels between them. Three ways in now:
    - **A tap on words over one or more objects behind them** puts the
      cursor there as before, and a card comes beside the tap
      (`#ldocFlHint`, `_ldocFlHintShow`, on the host's mount): "Behind these
      words", each object there by its name and icon, top first
      (`_ldocFlUnder`: the objects behind the words whose box holds the
      point, a line's only near its stroke), each with **Change it**, which
      picks it (`_ldocFlPickGo`: the frame, the bar, scrolled to). The press
      notes what is under it (`_ldocFlPend`, in `_ldocFlDown`) and the CLICK
      shows the card (`_ldocFlEatClick`), only within 900ms and 12px of the
      press -- a drag selecting the words, or a scroll, brings none. It goes
      after six seconds (three after the pointer leaves it; never while the
      pointer is on it), on a scroll, a key other than a modifier
      (`_ldocFlKey`), the next press, and with the book (`closeLiturgyBook`);
      pointing at a name outlines its object (`.ldoc-fl.is-hint`). Never
      over an object already picked or a locked book.
    - **Alt+click** (Ctrl, Cmd) on the words picks the object behind them at
      once: `_ldocFlHitAt(h, t, x, y, deep)` skips the words when `deep`.
    - **Elements lists every object on the page** after what can be added
      (`_ldocFlMenuItems(where)`, both menus: the builder's ribbon and the
      book's tool): "On the page: pick one to change or delete it", then
      each by name, in front first then behind, top first (`_ldocFlLayers`),
      those behind marked "(behind the words)". The one way that never
      needs the object to be visible.
    **The tints covered the objects.** The book drew words pointed at in a
    70% cream and words being typed in a SOLID `#fbfdfb` (plus an 8px band
    each side), so clicking into a part to reach a shape hid every shape
    behind those words; the builder's text did the same on hover and focus.
    Those tints are now faint see-through colours (`.ldoc--edit .ldoc-slide`
    always, `.lbw-page.has-fl .lbw-text` on a builder page with objects).
    Any new highlight on words that can have an object behind them must be
    see-through too. Found in the read-only preview with real clicks; the
    live 24 Dec order had no objects left by then (saved so from a device
    at 15:06 UTC), and the change log keeps no design, so how they went is
    not known. `tools/objects-canva-harness.js` section 10 checks it, with
    22 mutation cases.

152. **A practice take is recorded as music, carries its own length, and is
    renamed, shared and deleted on its row.** From the operator (2026-12-11),
    on Practice Tracks for "Joy to the World": the guitar "sounds very
    fragmented and choppy"; a tap on a take's title should rename it; and a
    WhatsApp and a Delete button on each row, the link taking a person
    straight to that take.
    - **Both recorders asked for `{ audio: true }`**, which a browser takes for
      a CALL: echo cancelling, noise suppression and automatic gain on. Noise
      suppression gates a held chord away between strums and automatic gain
      pumps the gaps -- "fragmented and choppy". The bitrate was not the
      fault: the operator's own 4-second take, read (not changed) on
      2026-12-11, was Opus WebM, mono, about 129 kbps.
    - **`window.lhcRecAudio`** (beside `lhcRenameInPlace`, before
      `lhcVoiceRec`) is the one way both recorders -- the Record sheet
      (`_sbStartRecording`) and the line and section takes
      (`lhcVoiceRec._start`) -- get a microphone and a recorder. `open()` asks
      the filters off (Chrome's older `goog*` names too, and `voiceIsolation`
      where offered), 48 kHz and two channels as `ideal` -- never `exact`, or a
      phone with one microphone is refused. A browser refusing the SETTINGS
      (OverconstrainedError, TypeError) is asked again with the filters still
      off, then plainly; a refused MICROPHONE (NotAllowed, Security, NotFound,
      NotReadable, Abort) is never asked again. A track that kept a filter on
      is asked once more (`applyConstraints`). `recorder()` asks Opus in WebM
      at 160 kbps (AAC in MP4 first on Apple, by `navigator.vendor`), then the
      bitrate alone, then the browser's default. A chunk a second
      (`TIMESLICE`), never 250 ms slivers. The screen is kept awake while a
      take runs (`keepAwake`; a lock that arrives after the take ended is let
      go at once).
    - **What only a real phone can tell** is how it sounds, and whether its
      browser honoured the ask -- some keep a filter on whatever is asked. So
      the phone says it: the recording bar reads "Music mode · 48 kHz" or
      "Noise filter still on" (`describe`, `note`: one toast a session, the
      console every take). Measured in Chromium 156 on a test tone: left to
      itself the browser wrote about 101 kbps while reporting 128k; asked, 160.
    - **A WebM from MediaRecorder carries no length.** Chromium writes the
      Segment and every Cluster of unknown size and no Duration, so a player
      says Infinity until it has read the whole file: the seek bar has nothing
      to measure against. `finish(chunks, mime, secs)` makes one file and
      writes Segment > Info > Duration (a float64 at the file's own timescale),
      read from the last block's time plus one block (`webmEndMs`,
      `fixWebmDuration`): 11 bytes into Info, nothing else moved. Left alone
      rather than risked: not a WebM (Safari's MP4 has NO length -- it is made whole instead, gotcha 161), one that
      already has a length, and one with a SeekHead, whose positions the
      insert would move. A size that needs another byte is given one; a
      Segment of known size grows with it. The seconds saved are the FILE's
      where it can be read, the clock's otherwise. Takes saved before keep
      their Infinity, and the player still falls back on `duration_sec`
      (`_sbmPlayerDur`).
    - **Playback**: a take put in Practice Tracks' player behind the page reads
      only its length (`preload` metadata); pressed, or loaded with Practice
      Tracks open, it is read whole (`auto`), so a phone's network does not
      make it stutter (`_sbmLoad`, `_sbmAudioFor`, `_sbmStartAudio`). While it
      waits for data the big button spins (`p.waiting`). Gotcha 23's ways back
      to rest are kept: a file that fails is said only when somebody asked it
      to play, a refused `play()` is said, an AbortError (a pause before it
      began) is not.
    - **The row** (`_sbmRecRowHtml`): play, the name, its part and service,
      the length, then WhatsApp, the cutter (a run-through only), Delete and ⋮.
      Since 2026-12-16 (gotcha 184) it is a tick, the name, the length, then
      Play, Stop, Delete and ⋮, with WhatsApp and the cutter in the menu.
      The name is a button of its own (`WO.sbmRecRenameStart(id, this)`): a
      tap makes it a field (`window.lhcRenameInPlace`, the name selected);
      Enter or one tap elsewhere keeps it, Escape puts it back, empty or
      unchanged is no change, and a tap in the field never plays the take.
      `_sbmRecRenameSave` shows the name at once, writes it, READS IT BACK and
      puts the old one back on a refusal. Nothing redraws under the typing:
      `_sbmPaintPractice` and `lhcVoiceRec.paintList` wait while a name is open
      (`_sbmRenaming`, `R._renaming`) and draw once after. Escape in the field
      is the field's (`_sbmPracKey`, `R._listKey`), and under the delete
      question it is the question's. The ⋮ menu's Rename is the same field --
      no `prompt()`. Under 560px the buttons take a line of their own under the
      name (measured at 360, 375 and 430px: nothing past the edge). A line's
      takes list (`paintList`) has the same name button, and WhatsApp beside
      its Delete while the songbook is open (`R.canShare`).
      **A name a person gives is shown as given** (2026-12-15, "Can you make
      the rename track stick"). The title is "Take <n>" only for a name the
      app gave (`_sbmAutoTakeName(name, rec, song)`): none, "Recording",
      "Run-through <n>", or "<label> take <n>" where the label is a word every
      slot has (General, All, Everyone, Line, Men, Women, Instrument <n>...,
      `_sbmAppTakeWord`), the take's own slot's ("General recording", its
      instrument's name), its part, or one of the song's parts
      (`_sbmAppTakeLabels`). Any name ending in "take <n>" used to count, so a
      take renamed "Medley take 1" was saved, read back -- the live row says
      so -- and still shown as "Take 1": the rename looked lost. An
      instrument's name counts only on its own slot, so "Guitar take 1" on a
      run-through is a person's name, whatever Instrument 2 is called. A move
      renumbers only the app's names, and a section's chips show a person's
      (`_sbmPaintSectionTakes`). Updates to `song_recordings` do land through
      the page's key: 19 line takes were re-pointed on 2026-11-18 and
      2026-12-02. `tools/take-name-harness.js` checks it, with 9 mutation
      cases.
    - **WhatsApp** (`sbmRecShare`) sends the song, the take, its part, length,
      when it was made and the songbook, with a link: the songbook's own
      (`_sbShareUrl`), `&sbSong=` and `&sbTake=<id>` (`_sbTakeShareUrl`),
      through `lhcWhatsAppUrl` (gotcha 68). The page reads `sbTake`
      (`window.__DEEPLINK_SBTAKE`), the `?sb=` handler hands it on
      (`window.__sbmTakePending`) and `_sbmRender` opens it once a song is
      drawn (`_sbmOpenTake`): the take read by its id, its song brought in
      front, Practice Tracks on its part, the take in the player read whole
      and the big button pulsing (`sbm-player--cue`), its row lit. Not played:
      no browser lets a page start sound by itself. A take since deleted says
      so.
    - **Delete** on the row is `sbmRecDelete`, as the ⋮ menu's was:
      `window.lhcAskDelete`, then `lhcVoiceRec.forget` (gotcha 21).
    `tools/practice-recording-harness.js` checks it (99 checks: the asks, the
    recorder's options, both recorders end to end against stub browsers, the
    WebM length over a real Chromium 156 header, the link read back by the
    page's own reader, the take opened, the row, rename, Escape, delete, the
    line's list, the player), with 41 mutation cases.

153. **The Songbook's song view is drawn as the operator's mockup, and its
    words are the page.** From the operator (2026-12-12), with a mockup
    (`docs/design/songbook-redesign/mockup.webp`): "more concise, less
    intimidating", a professional chord sheet, the chords and lyrics "the
    most prominent, obvious, pleasing and readable part of the page" -- and
    transposing, recording and playing back, versions with "a small preview
    before the recall is applied", and drawing all still working. Asked, the
    operator chose: the page scrolls and the tiles are pinned to its foot;
    one-tap ♭ and ♯ inside the Transpose cell; Jam Record starts a
    whole-song take at once; and the words' card WHITE, no fill. What the
    view is, measured, is `docs/design/songbook-redesign/spec.md`; keep to
    it, and measure a change at 470px beside the mockup in the read-only
    preview.
    - **The markup is `_sbv*`, the styles `<style id="sbv-css">`.** The ids
      and classes the rest of the app reads are kept (`#sbmWordsCard`,
      `#sbmLyrics`, `.sbm-card--words`, `.sbm-tiles`, `[data-sbm-edit]`,
      `[data-sbm-drawings]`, `#sbmPracN`): drawings, takes, the live sync and
      the coach marks find their way by them. The old phone rules for
      `.sbm-card` reach `(2,2,0)`, so a new card rule is written
      `#sbmRoot#sbmRoot .sbv-stack > ...` and comes later.
    - **A chord sits over its letter in a proportional face.** Gotcha 38's
      grid is kept for a fixed-width font only. Otherwise the lyrics are
      `sbv-serif`: each chord of a chord line is a span (`_sbvChordSpans`,
      the spaces left as text, so the line's `textContent` -- what drawings
      anchor to, gotcha 31 -- is unchanged), the line is `font-size: 0`, and
      each span is placed over the character its column names in the lyric
      line under it, measured with a Range (`_sbvPlace`; `_sbvLayout`, pure,
      keeps a chord past the words' end at its distance and moves on one
      that would touch the one before). A span is moved only when its place
      changes, or the fit's MutationObserver loops. `font-optical-sizing:
      none` on the serif lines: Source Serif 4's optical sizes made widths
      non-linear in the size, and a pair set smaller by the fit still
      wrapped. The fit (`_sbmFitChordPairsIn`) places, never grids, a
      `sbv-serif` card. Book Mode, print and the Liturgy Book keep the grid.
    - **Jam Record** (`sbmJam`) is the Record sheet's own recorder with the
      sheet shut: a whole-song take, the ten-take limit checked first
      (`sbLoadRecordings` now returns its read), the AudioContext made inside
      the tap, five level bars from an AnalyserNode (`_sbvJamLevels`), the
      floating Stop pill hidden (`body.sbv-jamming`: the tile is the Stop),
      and a failure said by a toast (`sbShowRecStatus` with the sheet shut).
      A saved take lights Playback.
    - **Use looks first.** A past version's Use (`_sbVerRender`) opens
      `sbVerPeek`: key, version, drawings, the first eight lines, then
      Cancel, See it all, Use this version (`sbArrCopy`, with Undo).
    - **The past versions' badge rides on the Save Versions tile**, its count
      alone (the badge set at no size, its count given one back, and no
      pointer events: a tap goes to the tile). The "Sung before" hint rings the
      pinned tile and puts its words above it (`_sbmRecallBadge` answers
      `up`): it once required the badge 70px clear of the foot, which a
      pinned tile never is.
    - **Gone:** the yellow floater and the first-open flash (gotcha 69's
      `_sbmGuide*` / `_sbmIntro*`; `_sbmGuideGo` stays for Show the tips
      again), the hero and its badges, the toolbar, the navy controls card on
      a desk (gotcha 106), and the Draw, Edit and Layers chips with the old
      font picker. Share, WhatsApp, Refresh and the Inbox are the
      first row of the header's ⋯; Book Mode the words' corner button and
      More; Drawings More and the draw bar.
    `tools/songbook-redesign-harness.js` checks it (51 checks: `_sbvLayout`,
    `_sbvKeyChoices`, `_sbvChordsOn` and `_sbvJamLevels` run, a chord line's
    text kept, the white card, the pinned tiles, Key, Jam, the peek), with 15
    mutation cases; the older Songbook harnesses were moved onto the new
    markup.

154. **A section's parts are ONE order: a song may stand after a liturgy
    part, and every view draws it there.** From the operator (2026-12-13),
    on the 25 Dec liturgy's second section: a song added there sat above
    "Lighting of the Advent Wreath" where they meant it below -- "the Liturgy
    should sit up first and then the song follows" -- and they asked to drag
    any part (a song, liturgy or anything) within a section and to add parts
    to a section easily. Songs live in `songOrderSections` and the other parts
    in `allItems`, two lists with no shared key, so the Builder, the Liturgy
    Book, the export, the WhatsApp liturgy and LCD Projection all drew a
    section's songs first (gotcha 121 kept a part among its own kind for that
    reason).
    - **The order is kept on the section**: `sectionLayout[i].parts`, a list
      of tokens -- `s:<song entry id>`, `l:<liturgy sourceId>` (a liturgy's
      id names its section, so the source survives a move), `i:<item id>` for
      anything else (`_woPartTok`). Kept ONLY when the section is not songs
      first (`_woMixPlain`): a section dragged back to songs first drops it
      (`_woSecKeep`). It rides in the layout, so the save, the Builder's
      undo snapshot, `_captureCurrentLayout` and the template merge carry it
      with nothing new.
    - **Read by `_woMixOrder(sRefs, iRefs, mix)`, a merge, never a lookup.**
      A save from LCD Projection numbers a text's or a reading's id again, a
      part is added or taken out, and code that knows nothing of the order
      reorders a list -- so: each part takes its token's place; a part no
      token names takes an empty place of its kind (its id numbered again),
      else goes after the part before it in its own list, else before the
      next, else last; a place nobody takes goes; and each kind is filled
      again in its own list's order when the two disagree, so the lists stay
      the truth about the order WITHIN a kind and the tokens only interleave
      them. `_woMixRuns` stands a medley together at its first song's place,
      always -- a medley made after a section was put in order included.
    - **One reader for the Builder**: `_lbdSecOrder(...).seq`
      (`_lbdSeqOf(secId)`), which `_lbdSectionHtml`, `_lbdExportModel` (the
      Liturgy Book, its PDF and Word), `_lbdShareSections` (each run of songs
      a line each, a medley one line), the menus' Move up / Move down
      (`lbdStepPart`, `_woMixStep`) and every drag go through. The empty
      reading slots row stands after the readings that fill slots. **One
      writer**: `_woSecPut(secId, seq)` -- the section's songs into their
      places in `songOrderSections` (`_woWriteSeq`), its other parts into
      theirs in `allItems`, each place keeping its `sortOrder` (the save
      orders by it), then the tokens.
    - **Adding**: every Insert (`_lbdAddSong`, `_lbdAddLiturgy`,
      `lbdNewLiturgy`, `_lbdAddReading`, `lbdAddText`) calls `_lbdMixAdd`
      inside its `_lbdChange`: after the part the cursor is on in that
      section, else LAST -- below the liturgy, which is what the operator
      expected. The Songbook's Add a song always goes last (`_lbdMixEnd`).
      **+ Add to <section>** at every section's foot (`.lbw-sec-add`,
      `sec-add-end`) lets the cursor go and opens Insert, so it adds last.
    - **Dragging** (gotcha 121's grips): `_lbdElGroup` is every part of a
      section; the drop is `_lbdElMoveMixed` -> `_lbdSecApplyRefs(secId,
      refs, key)`, the keys in page order, one Undo. A medley song let go
      among other parts brings its medley to where it was let go; let go
      among its own medley it orders the medley. Across sections the
      Songbook's and `lbdMoveItemToSection`'s rules stand
      (`_lbdElSongAcross`, `_lbdElItemAcross`), then the part goes where it
      was let go there -- or last, on a heading -- and the section left keeps
      its order. Move to section puts a part last there. A reading in a
      template slot still has no grip.
    - **The Liturgy Book's contents** carry a grip on each part
      (`.lb2-idx-pgrip`, not a reading in its slot) and **+ Add** on each
      section's line (`lb2AddPart`: Song, Liturgy, Reading, Prayer,
      Sacrament, Text slide, through the Builder's `_lbdInsert`). A grip
      drags the line among its section's lines or onto another section's
      (`_lb2PDown` / `_lb2PMove` / `_lb2PEnd`, lines found by
      `elementFromPoint`, which knows the book's CSS zoom) and the drop is
      the Builder's own move; the click a drag ends in is swallowed
      (`_lb2PSup`). Both hidden while the book is locked.
    - **LCD Projection** draws songs first (Path 1 before Path 3), then
      `_lcdApplyMixAll` lays each section kept in an order out by it --
      `_lcdApplyMixDom`, by the schedule's groups (`_lcdPartGroups`: a
      banner with its slides and Add Slide row), only when every part is
      there and none is separated by a placeholder or an empty slot; it
      never selects or projects. It runs when the schedule is drawn, after
      the gap-fill, after another device's rows are put in place
      (`_orderSyncApplyDelta`), when a merged save brings a layout
      (`_woTplAdopt`), and when only the order changed on another device --
      no row changes then, so `_orderSyncTick` takes the stored `parts`
      (`_orderSyncAdoptParts`) for each section this device has not put in
      an order of its own since it loaded or saved (`SBQ._tplBase`). The
      rail's drag now lets a song and a liturgy part change places in one
      section (`_lcdItemDropOk`); every rail move and insert keeps the order
      the schedule shows (`_lcdKeepMixFromDom`; a text it cannot name, typed
      on the LCD with no id, takes the next of its kind not placed).
    - **The Library** follows it: the PDF from stored rows
      (`_woLibExportModel` over `_woSectionsOf`'s `parts`) and the service
      page's outline (`_spOutline` through `WO.mixOrder`).
    - Known limit, stated rather than discovered: `sectionBackgrounds` is a
      map by a slide's PLACE in its section (gotchas 94, 170), so a section
      put in another order outside LCD Projection keeps each place's
      background, not each slide's.
    `tools/section-part-order-harness.js` checks it (66 checks: the merge
    and its pure helpers, the model through the Builder's adds and drags, the
    LCD's layout and keep on a stand-in schedule, the sync's adoption, and
    every view's wiring), with 13 mutation cases;
    `builder-section-drag-harness.js` runs the drags.

155. **On a phone the song view keeps one size and breaks long lines; a
    line's format is the service's; songs change by a swipe; medleys are
    made in the Songs list.** From the operator (2026-12-13), three phone
    screenshots after gotcha 153: the long lines came out smaller than "Thy
    holy nativity:" (the fit set a pair too long for the row smaller,
    gotcha 38), so a verse read in three sizes.
    - **No line is set smaller.** `_sbmFitChordPairsIn` hands a serif card
      (`sbv-serif`) to `_sbvFitPlace` BEFORE its Lyrics Only return, so
      Lyrics Only is broken too, and `--sbm-fit` is taken off. `_sbvWrap`
      measures each word's end on a canvas (`_sbmTextPx`, never the line as
      laid out) and the chords' widths, and `_sbvBreaks` (pure) picks the
      breaks: the fewest rows, then the cheapest -- a row ending on
      punctuation, or before a word a phrase starts with (`_SBV_LEAD`), not
      on a small word (`_SBV_WEAK`), the last row's slack half-weighted.
      A break is two empty spans (`_sbvSetBreaks`: `.sbv-brk`, a block the
      chord row's height; `.sbv-ind`, the 0.8em indent), never a change of
      text, so drawings (`l:<i>/w:<n>`, gotcha 31), the editor at the line
      and the share read what they read before. The card's MutationObserver
      re-runs the fit, so the spans are left alone when the breaks are where
      they were (`__sbvBrk`) and a chord is moved only when its place changes
      (`__x`, `__y`). `_sbvPlace` groups the chords by the ROW their letter
      is on (`_sbvCharBox`) and lays each row out on its own.
    - **A line's format** -- size (70% to 180%), bold, italic, underline,
      four colours -- is `song.lineFmt = { '<words>#<time they come>': { s,
      b, i, u, c } }` on the service's copy (asked: everyone in the service
      sees it), set by the transpose bar (`#sbmXpSel`, now "Format N lines")
      on lines held or selected, Lyrics Only included and lines without
      chords too (`_sbmXpPairOf`). `_sbvFmtChange` is the pure rule (bold on
      a mix is bold for all; at the default, nothing is kept);
      `_sbvFmtApply` puts it on as CSS variables (`--sbv-lf`, `-w`, `-i`,
      `-u`, `-c`) before the lines are broken, the size on the chord line
      above too. It travels every road a copy's `versionId` does (gotcha
      46): `syncItems`, `collectOrderItems`, `_absorbOrderItem`, the shared
      link, a standalone book's load, save and refresh, both polls, the quick
      sync (`_SB_EDIT_KINDS` 'format', `sbApplyBroadcast` -> `p.fmt` ->
      `_sbmRemoteRedraw`) and the Phone view. Undo restores `fmtBefore`.
    - **Changing song**: the pager's back button is red and on is green;
      `_sbvSwipeBind` takes a finger's swipe over `.sbv-head` / `.sbv-ctl`
      only (`touch-action: pan-y` there), `_sbvSwipeDir` (pure) says which
      way, and the click it ends in is swallowed. `sbmStep` marks the side
      (`_sbvSwipeIn`) and the song slides in from it.
    - **Medleys**: `_sbmMdLinkHtml` draws a link on the line between two
      songs of one section (`_sbmSameSection`), in the Songs list and the
      desk's side list. `_sbvLinkPlan` (pure) says join (each with the rest
      of its medley, through `_woSaveMedley`) or part (`_woPartMedley`, one
      `_woSongsChange`, so one Undo; a side of one song is no medley).
      **Medley** ticks songs in sung order (`_sbmMdPick`, painted in place --
      a redraw would lose the list's scroll) and Make medley saves them. The
      medley sheet (`_mdEdRender`) is one list of ticks, the ticked first,
      dragged by a grip (`_mdEdDragBind`, `_mdDropAt`; arrow keys on the
      grip, `mdEdKey`).
    - **Lines chosen in a medley's next song bring it to the front** (the
      operator, the same day, on a screenshot of lines selected in the song
      after the one in front: "can't edit"). A finger's pick works on a
      following song's words (`_sbmXpCardLy`, `_sbmXpBlockOf`), and a mouse's
      selection there is waited on (`_sbmXpPend`) until the button is let go
      (`_sbmXpDown`, document `pointerdown` / `pointerup`) or the choosing
      pauses (450ms) -- bringing it forward at once would redraw the words
      under the drag. `_sbmXpToFront` then makes that song the song in front
      (`sbmSelectSong(sid, true)`: no scroll to its top), chooses the same
      lines there (`_sbmXpMapLines`, pure: the same place when the words
      match, else the first place the run of lines is; the song in front's
      instrument strips are no lines), and keeps the first of them where it
      was on the screen. Its key, the line bar and its versions are then
      that song's.
    `tools/songbook-phone-lines-harness.js` checks it (the breaks, the
    format, the swipe, the links, ticking, the sheet and the next song's
    lines RUN), with 28 mutation cases.

156. **The Songs page is a music library, and a song is added by pasting
    it.** From the operator (2026-12-13), with two drawings: the Songs page
    "more concise and more artful ... almost like Spotify and other worship
    music libraries that helps people in glance to look for songs relevant
    for the worship preparation", and adding a song "very simple and
    straightforward, (especially when copy and pasting the songs from online
    to the editor panel ...)" with an animated guide. Not asked about,
    decided: the library is dark (`#songFinderView.sf-ml`, every rule scoped
    to it) and Add Song stays light green, as the two drawings have them;
    search stays the title's first letters (gotcha 70); "Mood" is the Feel
    filter; nothing new is stored in the database.
    - **The page** (`<style id="sf-music-library-css">`, before `sbv-css`).
      The old tokens (`--sf-ink`...) are re-pointed light on the dark page,
      and given back dark on the light islands inside it -- the open song,
      the Songbooks tab, the dropdowns and suggestions -- or their words
      came out white on white. `renderSongs` no longer empties the list
      when the box is empty ("start typing"): a library shows its music.
    - **Shelves** (`#sfShelves`, `_sfShelves`, `_sfShelfKeep`, pure): All
      Songs; the coming service's season (`lhcSeasonOn`, below), the songs
      tagged for exactly that Sunday first (`_sfShelfExact`); Hymns (any
      style with "hymn"); Contemporary (contemporary and NOT a hymn, so the
      two never overlap); Seasonal (a season other than All Seasons or an
      ordinary Sunday); My Favourites. A shelf with nothing on it is not
      drawn, except All Songs and Favourites. **Seasonal went on 2026-12-14**
      and the seasons and themes became rows of their own: gotcha 159. `STATE.filters.shelf` filters
      before the sort (`applyFiltersAndSort`); All Songs and Clear search
      let go of it.
    - **Tabs** (`#sfTabsRow`, `sfTab`): All Songs (the sort chosen), Recently
      Added (the `latest` sort), A-Z (headed by letter, `_sfGroupOf`), By
      Key (`_sfForTab`: C to B, majors then minors, no key last, the list's
      order kept within a key). Grid or list (`sfSetView`). Tab, view and
      favourites are this DEVICE's (`lhc_sf_tab`, `lhc_sf_view`,
      `lhc_song_favs`; `_sfLs` falls back to memory), as the Liturgy
      Library's stars are (gotcha 98).
    - **A card** (`renderSongCard`): a drawn cover (`lhcSongArt`, pure and
      global: its family -- the song's first season, else a hymn, else one
      of six mixes -- gives its colours and mark, its id hashed (FNV-1a) its
      pattern, so a song looks the same every time and two of a kind differ;
      no title in it, nothing to escape), a play mark when it has a video,
      title, artist, key, feel, a heart (`sfToggleFav`) and ⋯ (`sfMore`: a
      phone's own action sheet, a desk's `#sfMoreMenu` -- open, add to a
      service, the document, share, edit, favourite). The list view is the
      row it always was (`renderSongListItem`). `_staggerListItems` writes
      an inline `transform`, so the hover lift is `!important`. The open
      song's header shows the same cover (`lpSongArt.has-art`).
    - **The rail** (`#sfSideRail`, `_sfRenderRail`, from 1280px while no
      song is open): Coming services ALONE since 2026-12-14 (gotcha 157 --
      its Add a song and Songbooks cards went) -- the next three orders by
      WO's own year rule
      (`WO.orderWhen`, exported, never a copy: gotcha 100), no songbook's
      `standalone_` pseudo-order, each opening its Songbook
      (`_sfComingOrders`, pure); Songbooks (`_homeRecentBooks`).
    - **"This Sunday"** is `lhcSeasonOn(date)` (pure, global): the coming
      SERVICE worked out from the date alone -- Christmas Eve, Ash
      Wednesday, Maundy Thursday and Good Friday before the Sunday after
      them -- with Easter by the Gregorian computus (`_lhcEaster`), Advent
      from the first Sunday on or after 27 November, the Transfiguration the Sunday before
      Ash Wednesday, Christ the King and Reformation by date. Answers `{
      key, label, name, date, tags, match }`: `tags` the Add Song form's own
      season value for that Sunday ("Advent 3rd Sunday"), `match` a test for
      every value of its season. It does not read the Roster, so a day the
      church keeps otherwise is not known.
    - **Adding a song.** The chooser (`#addSongChooser .asc-content--ml`) is
      four ways in -- Copy & Paste from Online (marked easiest), From a link,
      Upload a file, Scan a chord sheet -- then photograph sheet music or type
      it in, the three steps, and Watch how. The form keeps every section
      and field it had (Save, the scan, the Songbook's hand-over); it opens
      with a strip of the four steps (`#asmGuide`, lit by `_asmGuideMark`),
      a duplicate check under the title (`_asmDupes`: titles starting the
      same way, via `_sfTitleKey`; open one instead, asked first when there
      is work), and on a desk two columns, Lyrics & Chords on the right and
      sticky. Its section is now a **paste box** (`#asmPaste`): a link field
      (`_asmLinkTake`: a video into the song's media, anything else its
      links, Open page beside it, a YouTube title offered), Edit / Preview
      (`asmPastePane`; the preview in the Songbook's colours, escaped), the
      textarea `#newSongPasteBox`, the note, and Open the full editor. The
      words are kept where they always were (`_asmSetNewLyrics`: song data,
      the hidden field); the box is a fourth copy, written from there
      (`_asmPasteSync`, also from `saveLyricsEditor` in mode `new`) except
      while it is what is being typed in (`_asmPasteTyping`). Section tags go
      through `lhcNormaliseSectionTags` on the way in (gotcha 123). A click
      on the backdrop with work in the form asks first (`lhcAskToast`);
      `openAddSongForm` empties the box (`_asmPasteReset`).
    - **A paste is tidied** (`lhcPasteSong(raw, { title })`, pure, global):
      CRLF, zero-width characters and NBSPs (chord rows copied from a web
      page are full of them) to spaces; a tab to the next column of four;
      `[ch]`/`[tab]` tags off. ChordPro: `{title}`, `{artist}`, `{key}`...
      read, `{soc}`/`{sov}`/`{sob}` a section, `[G]word` set as a chord line
      over its words (`_lhcPasteInline`, a chord that would touch the one
      before moved right). A section line ("Verse 1:") is `[Verse 1]`
      (`lhcSectionTag`); a cue ("Chorus x2", "Repeat Chorus") is put in
      brackets so the projection's parenthetical strip keeps it off the wall
      (gotcha 90) -- the pattern refuses "x2" as a second word with a
      lookahead, never a lookbehind (gotcha 71). Key, Tempo/BPM, Time and
      Capo lines are read and taken out (the key as the form's own option,
      `lhcKeyOption`: Bb is A#, Ebm D#m); copyright lines (CCLI, ©, "used by
      permission") and a chord site's buttons ("Print", "Transpose",
      "Autoscroll", "Rating:") are left out and counted. **The heading**:
      "X Chords by Y", a first line then "by Y", the title already typed, or
      -- with no title typed -- a short line on its own over at least four
      lines; never past the first chord line, and never over a title
      typed. Blank lines: none at the ends, never two together; indentation
      the whole song shares goes. A chord row's own spacing is never
      touched (gotcha 38). `_asmPasteHandle` puts the words in place of
      what was there, or at the cursor, fills only EMPTY fields (a select
      only with a value it offers), and says what it did;
      **Paste exactly as copied** (`asmPasteAsCopied`) puts back the raw
      words and empties the fields that paste filled.
    - **The guide** (`lhcSongGuideOpen`, `#lhcSongGuide` on `<body>`, built
      once by `_sgBuild`): since 2026-12-14 a real case, Google to Save
      (gotcha 158); four steps with a caption, Replay, and Got it, which
      opens the form at the paste box. Played the first time Paste is chosen on a device
      (`lhc_song_guide_seen_v1`, `_sgSeen`), and from every Watch how.
      Reduced motion shows the last frame still (`sg--still`). It is an
      animation in the page, not a video file: nothing to host, and it is
      the app's own form it shows.
    - Ctrl+K (⌘K) focuses the search as / does.
    `tools/song-finder-library-harness.js` checks it (160 checks: the paste
    over the real chord chain and section tags, the season over a year of
    dates, the covers, shelves, tabs and coming services RUN, the paste box
    against a stand-in DOM, the guide's frames, the wiring), with 22
    mutation cases.

157. **The Music Library, as the operator marked it up on 2026-12-14.** Six
    screenshots over the page shipped the day before (gotcha 156): the green
    hint under the search box crossed out and labelled "Blocked"; the
    category tiles and the filter chips circled, "it will directly take the
    users away from the song and into the library of that category"; the
    songbooks band at the foot struck through, "remove", and the Songbooks
    button circled, "click to open dialogue", with the ones opened lately
    drawn above it; the Add a song panel in the rail struck through; and
    "Paste words & chords" renamed **Copy & Paste from Online**.
    - **The search is DEMONSTRATED, not described** (`_sfSearchDemo`, which
      replaces `_sfSearchHint` whole). The box glows, a ghost caret types a
      real three-letter prefix into it, and a card fills with the titles
      that prefix finds and counts them. What it types is `_sfDemoPick`
      (pure): the prefix SEVERAL songs share -- two to four is the sweet
      spot, since one is no demonstration of narrowing and a dozen is a list
      nobody reads -- with its first three titles. Nothing is in the flow
      and nothing takes a pointer event, which is what stops it being the
      bubble again; the first touch, keystroke or scroll ends it, and it
      ends itself at six seconds. Reduced motion shows the finished card,
      still, for four. It ends with the page as well (`_sfDemoStop`: another
      view, a song opened), and with a songbook, which opens OVER the page at
      a lower z-index than the card's 9000 (2026-12-28: one opened from its
      link on a phone had it across its song list): `_sbOpenStart`, the one
      door of every songbook, stops it, and it does not begin while something
      covers the box (`elementFromPoint`).
    - **The ghost is placed from the input's OWN font, colour and padding**,
      read off the live box (`getComputedStyle`), never guessed: the page
      re-points `--sf-ink` on its dark skin and its light islands, so a
      guessed colour is wrong on one of them and a guessed inset lands
      beside where typed text really appears.
    - **The card is on `<body>` and `position: fixed`**, not in the search
      field. `#sfCommandHeader` is `overflow: hidden` and the box sits near
      its foot, so inside the field all but 25px of the card was clipped
      away -- it read as a thin strip rather than as a failure, which is how
      it would be missed. It is placed from `inp.getBoundingClientRect()`,
      which is sound because a scroll ends the demonstration.
    - **A category or a filter is a move back to the LIBRARY** (`_sfLeaveSong`):
      choosing one while a song was open left the reader on that song with
      the catalogue narrowed behind it. The shelf tiles, the six filter
      chips and Sort By all close the open song first. The remembered scroll
      is dropped before closing (`STATE._sfScrollRestore = null`): it would
      put the page back where the song was opened from, which is the one
      place somebody asking for a category does not want to land. All Songs
      and Clear all already closed it (`showAllSongs`).
    - **The songbooks are a dialogue** (`#sfSongbooksModal`, `sfOpenSongbooks`
      / `sfCloseSongbooks`; `sfGoToSongbooks` is kept as its old name). The
      band at the foot of the page (`#sfSongbooksCard`) is gone, and with it
      the scroll-and-flash and the phone's books mode;
      `renderSongbooksList()` still draws into `#songbooksListContainer`, so
      the two columns, their folds and every row button are what they were.
      It is drawn on every OPEN, not once, or a book made or renamed while
      it was shut would be missing. **It lives at body level, outside
      `#songFinderView`**: that section keeps `.view-entering`, whose
      entrance ends on a transform, and a transformed ancestor is the
      containing block of anything `position: fixed` inside it -- the trap
      `_lpSyncModalParent` portals the song workspace out of. The BODY
      scrolls (`#sfSongbooksBody`), not `.modal-content`, or the two jump
      chips place a column header the heading and ribbon have scrolled over.
      Escape closes it only when nothing is over it (Create Songbook,
      Rename and the delete confirm all open from inside it).
    - **The ones opened lately are chips in the hero** (`#sfRecentBooks`,
      `_sfRenderRecentBooks`, from `_homeRecentBooks` -- the reading Home's
      cards use), on the line above the Songbooks button. From 769px the
      hero is a GRID (`"copy copy" / "search actions"`) and
      `#sfCommandTopRow` is `display: contents`, so they are a grid item of
      their own in a row of their own -- inside `#sfCommandActions`, which
      is `flex-wrap: nowrap` there, they would not wrap and would take width
      off the search box. The row is only in the template while there are
      books (`#sfCommandHeader.sf-has-recents`): an empty one still takes
      the 9px row gap. They also set `position: relative; z-index: 1` for
      themselves -- `#sfCommandHeader > *` does not reach them, because
      `display: contents` flattens only the LAYOUT, not the DOM the `>`
      matches on, and the hero art is absolute at z-index 0 over that side.
      On a phone they are one line that scrolls sideways: wrapped, three
      names took three rows off the top of the library.
    - **A song is added from the Add Song button alone**: the rail's Add a
      song card went, and its Songbooks card with it (the chips and the
      dialogue say it twice over), leaving Coming services. The chooser the
      button opens is unchanged but for the name.
    `tools/home-songs-search-harness.js` checks the demonstration, running
    `_sfDemoPick`; `tools/songbooks-ribbon-harness.js` the dialogue, its
    Escape and its jumps, run against a stand-in DOM.

158. **The Add Song guide is a real case, from Google to Save, done with a
    finger, and its song is in the public domain.** From the operator
    (2026-12-14), with screenshots of their own: Google, "amazing grace
    chords" typed into it, its three results (Ultimate Guitar, pnwchords,
    Worship Together), the Ultimate Guitar page, and the song selected from
    its first section heading to its last line -- shown on the screen, with
    the user told they may choose another site ("it's just that ultimate
    guitar works easier"), and the copy and paste done "as though doing it
    from a phone". Gotcha 156's guide, a public-domain hymn on a made-up site,
    is replaced whole.
    - **Drawn, not their screenshots.** The pages are built in the page's own
      markup after the screenshots (`_sgBuild`): a browser window with a tab
      and an address bar that change with the page, Google in dark mode, its
      three results as theirs had them, and Ultimate Guitar's page -- its
      header, its side bar of versions, the title, Autoscroll / Speed /
      Simplify / Transpose, tuning, key and capo, the G7 tab above the song,
      the sheet with its chords in grey chips, and the chord boxes
      (`_sgChord`). The screenshots themselves carry adverts and the
      operator's own tabs and bookmarks.
    - **The song is "Amazing Grace" in its traditional words**, which are in
      the public domain: this page is served to anyone with the link and the
      repository is public, so a song under copyright cannot be shown (a first
      version, with "How Great Is Our God", drew its words as grey bars).
      `_SG_SONG` holds only `['T', '[Section]']`, `['C', column, chord, ...]`,
      `['L', words]` and `['B']`, from `[Refrain]` to "Than when we'd first
      begun."; `_SG_PRE` is what the page has above it. NOT "Amazing Grace (My
      Chains Are Gone)", whose chorus is under copyright: the third result
      may name it, but the harness refuses its tell-tale words in the song.
    - **By finger, iPhone and Android alike.** The cursor is a hand
      (`.sg-cur-h`) with a dot where it touches (`is-down`), a ripple for a tap
      (`is-tap`) and a gold ring growing while it holds (`is-hold`). The
      selection is a phone's: light blue, a handle at each end (`.sg-hdl-a`,
      `.sg-hdl-b`) and the dark Copy / Select All / Share menu (`is-menu`), all
      inside the positioned sheet, so they scroll with the page (`_sgSel`).
      Copy shows "Copied"; in Add Song the box is held and a Paste bubble
      tapped (`is-pmenu`). The step texts (`_SG_STEPS`, shown with reduced
      motion) also say how on a computer.
    - **Frames** (`_SG_FRAMES`, 32.5 seconds): `[ms, step, classes, finger,
      options]`. The classes name the scene (`sc-home`, `sc-res`, `sc-ug`,
      and `is-app` with the Add Song panel over the browser) and the state;
      the options are a caption (`_SG_CAPS`), text typed (`_sgType`), a hover
      (a result underlined), a focus, a scroll, `sel` (the first section
      heading selected) and the drag.
    - **The finger is placed by MEASURING** its target (`_sgCursorTo`,
      `[data-sg]` and `_SG_AIM`), so it lands on the third result or Copy at
      any width; a frame may give `[x%, y%]` of the stage instead -- the swipe
      that scrolls the page, which moves the finger and the page together
      (`.sg-ug-in`'s .9s transform). A frame that moves to something in a
      scene that is sliding in waits for the slide (Add Song's 0.7s).
    - **The drag** (`_sgDrag`) moves the lower handle from `[Refrain]`
      (`data-sg="refrain"`) to the last line, a line at a time, the page
      scrolling under it (`_sgSetScroll`, a transform on `.sg-ug-in`, which is
      positioned so every line's `offsetTop` chain ends there -- `_sgTopIn`)
      and the fingertip on the handle's knob. The selection stays when the copy
      is done, as a phone's does.
    - **What the form shows is what the app would do** with that paste: the
      selection starts at `[Refrain]`, so no heading comes with it and the
      title and artist are TYPED, not filled in; the tidy note counts the
      sections the song has (five).
    - **Replay starts from nothing** (`_sgReset`: no text, selection, handles,
      hover or scroll; the finger off the stage). Reduced motion puts every
      frame's end state in place at once (`_sgShow(f, true)`) and shows the
      last, still.
    - **A phone shows what a desk shows** (the operator, 2026-12-14: "I
      want both devices to show the tutorial as seen in the desktop"). The
      scene (`.sg-scene`, inside `#sgStage`) is laid out ONCE, at a desk's
      size -- 880 x 495px, 12.76px type -- and scaled to the stage's width
      by `_sgFit` (on open and by a ResizeObserver), like a video: the
      same pages, side bar, chord boxes and panel on every screen, only
      smaller (about 0.4 on a 390px phone; turned sideways, near full
      size). Nothing in the guide is sized by the screen (no `cqw`, no
      `vw`), and the phone's own rules touch only the frame round it. The
      first version had its own phone layout -- a 4:3 stage, Ultimate
      Guitar without its side bar, nav and chord boxes, a shorter paste
      box -- which is what this replaced. Because the scene is scaled, a
      measured box is the screen's, not the scene's: every place the
      finger goes is a SHARE of the scene (`_sgCursorOn`, from
      `getBoundingClientRect`), never pixels.
    `tools/song-finder-library-harness.js` checks it: the scenes in order,
    the search typed and Google Search tapped, the three results weighed and
    the first tapped, the "any site works" caption, the scroll, hold, menu,
    drag and Copy in order, the hold and Paste in Add Song, the title and
    artist typed before Save, the song made only of tags, chords over their
    words, words and blanks, never the copyrighted chorus, Replay's reset and
    reduced motion, and that a phone shows the desk's scene scaled -- with 15
    mutation cases.

159. **A category card is a RULE, its corner opens a guide, and its picture
    is a row of its own.** From the operator (2026-12-14), two marked-up
    screenshots: "I want a few cards to be added - like Christmas, Easter,
    Pentecost, Lent. And I want a quick guide in showing how to add songs in
    the category. The user can simply click a button on the top right hand
    corner of the box to be shown the guide" -- with the generic **Seasonal**
    card struck out; "I want the individual song icons to be smaller so it
    can fit more songs in the view. Also allow to import a custom picture for
    the icon for all boxes", beside a card's height marked "Decrease size";
    and "Could you also add themes as well, like Grace, Joy, Victory (as long
    the songs has ticked one of the category themes it belongs there)".
    Asked, they chose pictures on BOTH the category cards and the song
    covers, an animated walkthrough for the guide, and seasons and themes on
    rows of their own.
    - **Three rows** (`_SF_ROWS`, `_sfRenderShelves`): the library's own (All
      Songs, this Sunday, Hymns, Contemporary, My Favourites), **Seasons of
      the church year**, and **Themes**. The last two are DERIVED from what
      the library holds (`_SF_SEASONS`, `_sfThemesInUse`), so a theme nobody
      has ticked has no card and Victory earns one the moment a song is given
      it; `Seasonal` is gone from `_sfShelves` and `_sfShelfKeep`. **Every
      season has a card whether or not it has songs**, dimmed (`is-sf-empty`,
      .62) when it has none: the church year is a fixed set the operator named
      cards from, and on 2026-12-14 the live library had no song tagged Easter
      at all, so a card that is not there cannot be asked about. An empty card
      is where the guide earns its keep, as the empty Favourites card was.
    - **A family is per season VALUE, not per song** (`_sfSeasonFam`):
      `lhcSongFamily` answers for a whole song (its first season, falling
      back to hymn) and cannot place "Good Friday" on a song also tagged
      Lent. The families are `lhcSeasonOn`'s own keys, so a card, its
      gradient and the coming service's card name a season the same way; Ash
      Wednesday, Maundy Thursday and Good Friday are Lent, which has the only
      card for them, and the coming service's card shares its season's
      picture (`_sfNowArt`, Holy Week sharing Lent's). **"All Seasons" and
      "Ordinary Sunday" belong to no family**, so they earn no card -- which
      is what the old Seasonal card had to count out by hand.
    - **The themes row is cut** (`_sfThemeCut`). Measured on the live library:
      95 songs carry 36 themes, two thirds of them on one or two songs and a
      few of them typos ("Reverance", "Cruxifixion", "Inviting the Holy
      Spirit" twice). So it shows the ones worth browsing -- two songs at
      least, twelve at most, biggest first and ties alphabetically -- and the
      heading says how many it is holding back, with **Show all** (kept on
      the device, `lhc_sf_themes_all`). The theme BEING BROWSED is always on
      the row: chosen from Show all and then cut away, it left its songs on
      the page with no card marked.
    - **A card holds a button, so it cannot be one** (gotcha 70's rule, which
      the home nav cards met first): a transparent `.sf-shelf-hit` covers the
      card and the corner's `?` sits above it. The `?` is **pinned**
      (`position:absolute`), never in the grid flow -- stacked over the count
      it added 19px to every card, and three rows of those push the song list
      down a phone, the very thing gotcha 157 had just fixed. Every key
      reaches `sfShelf` and `sfShelfGuide` through `_sfJsq` (gotcha 47).
    - **One guide, told what to say** (`sfShelfGuide`, `_sfGuideSpec`,
      `#lhcCatGuide`, modelled on the Add Song guide of gotcha 158 and on
      `<body>` for the same `.view-entering` reason the Songbooks dialogue
      is): the rule in words, an animation, and the card's picture. Three
      modes -- `field` (an Edit Song dialog whose named field opens and ticks
      the card's own value), `fav` (the heart on a card, since Favourites are
      nobody's tag) and `all` (Add Song, since All Songs has nothing to
      tick). The frames are `_CG_FRAMES` and the words `_CG_STEPS` with
      `{field}` and `{value}` filled in by `_cgSteps`. A season of several
      Sundays has both a `pick` (what the animation ticks) and a `rule` (how
      the card reads): Advent's card is about all four, while the animation
      ticks one.
    - **A category's picture is `song_shelf_art`**, one row per card key,
      SHARED -- a category is a rule, not a row, so its picture has nowhere
      on a song to live, and the picture the church chooses for Christmas is
      the picture everybody should see. Until
      `migrations/2026-12-14_song_shelf_art.sql` is run the read answers
      nothing, `_sfArtOk` goes false and every card keeps its drawn artwork;
      the guide says which file to run. The save reads the row BACK.
    - **A song's own picture is `display_style.cover`** ({ url, path }), so
      it travels with the song and every device draws it (`lhcSongCover`,
      `lhcSongArt`'s first branch). `display_style` is written WHOLE, so what
      is stored is read fresh and the cover laid over it (gotcha 92's rule) --
      the Songbook's instrument names and part colours are in the same
      column, and the Edit Song form's own `withAppearance` keeps a cover it
      has never heard of. Offered on the card's `...` menu and the phone's
      action sheet.
    - Both are cropped square from the middle and shrunk to 720px JPEG before
      they go up (`_sfCoverShrink`), uploaded to `song-covers` as a copy of
      their own -- NOT `{ once: true }`, which is the LCD's alone (gotcha
      119) -- and the file replaced is deleted only AFTER the new one is
      kept. **A picture address goes into a CSS `url()`**, so `lhcPicUrl`
      refuses anything that could end the string or the function (a quote, a
      bracket, a backslash, whitespace) rather than escaping it: a storage
      address has none of them, a space arriving as %20.
    - **Smaller covers**: 132px on a desk (was 168) and 100px on a phone (was
      146), with the title at .84rem. Measured: five a row at 1400px beside
      the rail, three at 375px -- 112px still fitted only two there, since
      three need 3 x 112 + 2 x 9 against a 335px grid.
    - **Victory** is in both forms' theme lists. It was already a theme in
      use -- ten songs carried it, typed in through Add new theme -- the form
      simply never offered it.
    `tools/library-category-cards-harness.js` checks it (74 checks: the rule,
    the families, the themes in use, the three rows, the cut, the addresses,
    the guide's steps and the cover write, all RUN), with 27 mutation cases.

160. **A drawing on a chord is drawn in Lyrics too: a chord not shown stands
    in at the letter it sits over.** From the operator (2026-12-15), two
    screenshots of "O Come All Ye Faithful": X's across Verse 3 and the
    Chorus in Chords + Lyrics, nothing at all in Lyrics ("No annotations").
    - **Every one of the song's seven strokes was kept against a CHORD**
      (`l:51/w:2`, the G over "glory"; `l:60/w:0>l:65/w:5`, the F over "O
      come" to "Him,"), read from `song_marks` that day: a stroke drawn in the
      chords' row is nearest a chord (gotcha 31). Lyrics keeps every chord line
      in the card and hides it (`.sbm-lyrics--nochords`, `display: none`), so
      the blocks count the same in both views and every `l:<i>` key still
      names its line -- but a hidden chord's token measures nothing, so
      `_sbmMarkBox` answered null and the stroke was not drawn. Choir with the
      chords off (`.sbv-choir-noch`) hid `s:<moment>/c:<k>` the same way.
    - **`_sbmChordStandIn(card, base, sub, key)`**, asked by `_sbmMarkBox`
      only when the chord's own box measures nothing: a chord line's k-th
      token's column (`_sbmChordCols`) names a letter of the lyric line
      straight after it -- over the spaces before a broken line's next row,
      that row's first word, and past the words' end, its distance in letters,
      as `_sbvPlace` and `_sbvLayout` place it; a desk's chord row, the line
      after it, by column; a phone's chip, the word it rides on, a chip's later
      chords along by the ones before. The box is a token: x the letter's left,
      as wide and its em as large as the chord is drawn where it shows, as tall
      as the letter's row (`_sbmCharRect`), so the drawing keeps its size and
      its centre is on the words. Times the card's scale. A chord line over
      anything but words (an intro's chords, a heading under them) stands in
      for nothing, as its chords are not shown; a part filtered out takes its
      chords' strokes with it, as before.
    - **The size is the chord's span**, so `_sbvFitPlace` gives a hidden chord
      line its `.sbv-ch` spans too (`_sbvChordSpans`, idempotent, the line's
      text unchanged): the spans' rule (13px, 14.5px on a desk) applies
      whether the line is shown or not, the line's own font does not. In a
      fixed-width font the chords are the words' grid, so the words measure it.
    - **Nothing stored changes**, and a visible chord is never stood in for.
      Drawn in Lyrics, a stroke is kept on a word already: `_sbmMarkNearest`
      skips a box with no height and `_sbmMarkTokenNear` / `_sbmMarkRinged` a
      token with no width, so Chords + Lyrics draws it on the same word. The
      Phone view, the glow, the rubber, Undo, layers and versions all read
      `_sbmMarkFrame`, so they have the stand-in; Book Mode and print always
      show chords and are unchanged.
    - **What still differs, stated:** Lyrics has no chord rows, so its lines
      are closer. A stroke kept against one chord or word keeps its shape and
      size exactly (the verse's X, both strokes on the G: only moved down to
      the words' row). A stroke kept BETWEEN two ends (gotcha 31's link) is
      drawn between those ends wherever they are -- shorter and flatter in
      Lyrics -- while the other strokes of its drawing, kept against one end,
      keep their size: the chorus's X is one of each, so in Lyrics its two
      strokes still cross, not where they did.
    `tools/songbook-marks-views-harness.js` checks it (51 checks), running
    the anchor code over a DOM that lays out text -- both views built from that
    service's lines, the stored strokes drawn in each, a ring drawn in Lyrics,
    Choir on a desk and a phone -- with 14 mutation cases.
161. **A take an iPhone or iPad recorded is made whole, or an Apple device
    will not play it.** From the operator (2026-12-15): "Some users using
    ipad and iphone have trouble playing back the recording ... my android
    device as well as PC have no problems." Since #590 an Apple device
    records AAC in MP4 (`lhcRecAudio.options`), and Safari's MediaRecorder
    writes MP4 FRAGMENTED: a header (`ftyp` iso5, `moov`) giving every length
    as 0 -- `mvhd`, `tkhd`, `mdhd` and the edit list's segment -- with no
    sample tables, then a fragment a second (`moof` + `mdat`, 428 for the 7:09
    Mary's Boy Child take). Chrome, Android and ffmpeg find the audio by
    walking the fragments (ffprobe: 429.46 s); Apple's player goes by the
    header. Windows' own media reader, which also goes by the header, finds
    no length in that file at all.
    - **The stored bytes are whole.** Read on 2026-12-15, every stored take's
      bytes match its extension and served type: 50 WebM (49 by Chrome, one
      by WebKit on 2026-11-18, before #590) and that one MP4. Nothing needed
      re-uploading; a 110-byte WebM from 2026-11-25 is empty, from a take
      stopped at once.
    - **`lhcRecAudio.defragMp4(bytes)`** (pure) writes the same samples as a
      plain M4A, Voice Memos' form: `ftyp` M4A, one `moov` with every length
      and the sample tables (`stts`, `stsc`, `stsz`, `stco`, a chunk a trun),
      the codec's `stsd` copied as it was, the edit list's media time (the
      encoder's 2112 samples of priming) kept, then one `mdat`. A base given
      in the fragment (`tfhd` 0x01) or the moof's own, lengths given sample by
      sample; a take cut short keeps what is whole; null -- left as it is --
      for anything else: not fragmented, two tracks, samples out of order.
      Measured on the real take: 0.1 s, the result decodes to the same
      samples bit for bit (ffmpeg), and Windows' reader measures it 429.42 s.
    - **Recording**: `finish()` makes an MP4 whole before it is uploaded, its
      seconds the file's own.
    - **Playback on an Apple device** (`lhcRecAudio.source(audio, url, path,
      { live, play })`, `wantsWhole`: an Apple browser and an .m4a / .mp4):
      the take is fetched, made whole and played from a local `blob:` copy
      (kept for the last four takes); the remote address is never given to
      the element. A `play()` made in the tap before the copy is ready waits
      on the element (no source yet) and is asked again once it is -- Safari
      lets an element played from a tap play again; a refusal meanwhile is no
      failure (`audio.__lhcWhole`). A copy that cannot be made falls back on
      the take's own address. Every other browser, and every WebM, plays from
      its address as before. Practice Tracks (`_sbmSource`; a take put in the
      player behind the page is read only once it is played), a line's takes
      (`lhcVoiceRec.play`), the Record sheet's list, the Versions sheet's
      takes and the cutter (which also decodes the whole bytes) all go
      through it.
    - Not proved here: an iPhone playing it. The take on a real iPad is the
      test. **It was not enough on its own**: the iPhone and iPad still could
      not play it once this was live, because the offline worker had kept two
      bytes of the take on each of them (gotcha 165).
    `tools/apple-playback-harness.js` checks it (52 checks, over a real iPad
    take's header, `tools/fixtures/safari-fmp4-header.json`, and fragments
    made in the harness), with 20 mutation cases.

162. **Two Enters start a slide wherever the cursor is; a size has a way
    back; and the All Slides editor is the Slide Editor's window.** From the
    operator (2026-12-15), on marked-up screenshots of both editors: "make
    new slide spaces by hitting enter twice not just on empty lines but also
    when the user places the cursor at the end of the sentence. And if the
    user does it mid sentence, the entire lines after that will be push down
    into the next slide"; "allow for custom size font and also to restore to
    default in the all slides editor and also the individual slide editor";
    "make the design of the All Slide editor to conform to the window style
    of the individual slide".
    - **Two of the three Enter cases already worked, and measuring said
      which.** On the 24 Dec order, before anything was changed: an empty
      line broke the slide on ONE press (it always has), and that is also
      what makes END OF A LINE work -- the first Enter leaves an empty block
      and the second lands on it. MID-SENTENCE did not: the first Enter split
      the line and the second landed on a block with words in it, so the
      browser just made another paragraph. Only that case is new.
    - **`_aslEnterPlan(blockText, sinceLastEnter)`** (pure, module level) is
      the whole rule: `'break'` for an empty block (first, so a second Enter
      on an empty line still breaks rather than splitting nothing),
      `'split'` within `ASL_DBL_MS` (1500) of the last Enter, `'line'`
      otherwise. `sinceLastEnter` is negative when the last key was not an
      Enter, so a typed letter or a click between two Enters ends the run.
    - **The split only has to carry the rest of THIS block.** The blocks that
      follow are siblings, so an `<hr class="asl-slide-break">` straight
      after the block already leaves every one of them on the new slide's
      side of it. A cursor with nothing before it in the block puts the break
      in FRONT of the block instead (`_aslSplitAtCaret`'s `head` range):
      emptying the block and writing the line out again left a blank line at
      the foot of the slide before -- stripped on save, but visible while
      typing.
    - **`window.lhcFontSizeCmd(editor, px)`** is the one rewrite, shared by
      both editors (the Slide Editor's own copy is gone). `px` sets, `''`
      clears. execCommand knows only sizes 1-7, so both go through the
      sentinel: ask for size 7, then rewrite the `<font size="7">` wrappers.
      **styleWithCSS is forced OFF first and put back after** -- with it ON
      the command writes `<span style="font-size:xxx-large">` and the
      sentinel is never found, and the flag is per DOCUMENT and sticky, so
      Bold (which turns it on) left the next size pick doing nothing at all.
    - **Clearing LIFTS the wrapper out of any sized ancestor first**
      (`window.lhcFontSizeLift`, splitting it), then strips every inline size
      inside and unwraps. Without the lift, "Default" on part of a sized run
      unwraps the marker INSIDE the span and the words go on inheriting its
      size -- a button that visibly does nothing. Measured in the browser:
      `<span 40px>LUTHER HOUSE CHAPEL</span>` with HOUSE selected comes out
      `<span 40px>LUTHER </span>HOUSE<span 40px> CHAPEL</span>`.
    - Both re-select what they rewrote: `replaceChild()` destroys the nodes
      the live selection pointed at, and without the re-select the next press
      restores a range into removed nodes and lands nowhere (gotcha: that is
      what killed the Slide Editor's size dropdown after two or three uses).
    - The Slide Editor's Size dropdown gained **Custom size** (a
      `customPrompt`, 6-200; `_lcdSavedRange` was taken on the dropdown's own
      mousedown so it survives the dialog -- measured) and **Default size**.
      The All Slides editor's px box goes through the same helper and gained
      a **Default** button.
    - **The All Slides window is `#woAllSlidesModal`-scoped CSS**, because
      every rule has a class-only twin earlier in the same stylesheet and
      source order would otherwise decide it. It is named beside
      `.lcd-editor-pop` on the LCD token selector, for gotcha 105's reason:
      those are SCOPED custom properties, and outside that subtree every
      colour in it resolves to nothing. The trigger-anchored popup maths and
      the phone's own full-screen branch both went: one centred placement
      cannot disagree with itself, and `min(880px, 94vw)` is already right on
      a phone.
    `tools/slide-editors-harness.js` checks it (69 checks: `_aslEnterPlan`
    over its cases, and `lhcFontSizeCmd` / `lhcFontSizeLift` run over a small
    DOM with a stand-in execCommand that nests the sentinel the way Chrome
    does), with 17 mutation cases.

163. **A phone can set a slide's background, because the Media Tray is not
    there.** From the operator (2026-12-15): "For the phone version of the
    LCD projection, I don't see the pictures that we're added by another user
    from another device ... I should be able to [make] the background changes
    through my phone too."
    - **Two of the three things this could have been were not broken, and
      measuring at 375px on the 24 Dec order said so.** The Background window
      itself DOES hold every shared picture -- 50 of them -- because
      `loadBackgrounds()` re-reads `lhc_backgrounds` on every open; and a
      background another device set DOES draw in Program/Live (`#lcdProgramBg`
      carried the img at 231x130). What is missing on a phone is a DOOR:
      `.lcd-lower-row`, the Media Tray and the only browsable library on a
      desk, is `display: none !important` below 768px (gotcha 105), and the
      only `.wo-bg-btn` in the page lives inside the Slide Editor window,
      reachable only by a double-tap on a rail slide. (The three other
      elements that match `.wo-bg-btn` on a phone are `#lcdProjVerBtn`,
      `#lcdUndoBtn` and `#lcdRedoBtn`, which wear the class for its styling
      -- so a count of background buttons is not one.)
    - **`lcdSlideBackground()`** is that door: a **Background** button on the
      slide row under the projection, beside All Slides and Add Slide, which
      are the same kind of action and were put there for the same reason. It
      needs a slide: a background is keyed by a slide's PLACE in its section
      (gotcha 141), so opening the window with nothing chosen would quietly
      write onto whatever was selected last. A `selectedSlideBox` whose node
      has been drawn again (`!isConnected`) is refused for the same reason.
    - **The button is shown only below 769px**, where the tray is not. That
      row is in the band gotcha 105 calls zero-sum, and a fifth button wraps
      it to two lines: measured, 36px at 1024, 40px at 1280 and 48px at 1440,
      straight out of the projection (one row again at 1920, but the
      operator's own console is nearer 1158). On a desk the tray and the
      Slide Editor are both already there.
    - **`.lcd-slide-nav` is `flex: 0 0 auto` in a column**, so it was sized by
      its contents and `flex-wrap: wrap` had nothing to wrap against: measured
      at 375px, 322px of buttons in a 339px panel, and one more button took
      the row to 457px -- off the side of the screen. `max-width: 100%` is
      what makes the wrap real.
    - The window says which slide it is about (`_bgSayWhichSlide`, "For
      Absolution liturgy \u00b7 slide 1"). On a desk the Slide Editor is open
      beside it and says so; on a phone the window is all there is.
    - Not done, and said rather than left to be found: the Media Tray itself
      is still not on a phone. The Background window shows the same library,
      and giving the tray a phone layout is a bigger change than the operator
      asked for.
    `tools/phone-background-harness.js` checks it (31 checks: the door and its
    refusal, the line, and the shared-index merge run over rows as another
    device leaves them), with 8 mutation cases.
164. **The rail is dragged by pointer events, because the browser's own drag
    and drop is mouse only.** From the operator (2026-12-15): "I want to be
    able to drag both sections and subsections and even sub-subsections. Make
    the dragging and dropping experience good and landing is accurate"; and
    "When clicking and holding, I want the particular item to be highlighted
    and darken the background ... show a ghost preview ... when dropped ...
    prompt the user on whether they confirm the change".
    - **All four levels DID drag already**, with `draggable="true"` and
      dragstart/dragover/drop. A touch screen fires no dragstart at all, so
      on the phone and the tablet a service is run from, nothing in the rail
      could be moved -- which from the operator's side is indistinguishable
      from a change that did not carry over. The order itself has travelled
      both ways since gotcha 154 (the rail writes `sectionLayout[].parts`,
      `_lbdSeqOf` reads it, `_lcdApplyMixAll` applies it), and
      `tools/section-part-order-harness.js` already covers that; what was
      missing was the GESTURE.
    - **One drag system, not two.** The native wiring is off the rows
      (`_lcdWireRailDrag` and the other three only add
      `.lcd-rail-movable`, which is what the grab cursor now hangs on) and
      the `draggable` attribute is gone from the part badge's markup. The
      decision and apply functions -- `lcdRailDrop`, `_lcdRunDrop`,
      `_lcdItemRailDrop`, `lcdSectionDrop`, `_lcdItemDropOk`, `_lcdRunDest`
      -- all stay, and `_lcdPtrDrop` calls them, so everything
      `tools/lcd-rail-reorder-harness.js` proved is still the thing running.
      Two systems racing for one gesture would each fire a drop.
    - **`_lcdPtrArm` starts the matching native-shaped drag** (`lcdRailDragStart`
      and friends with a stand-in event), so `_lcdRailDragging()` answers
      true and the MEDIA drop zone stands down (gotcha 170's guard). That
      zone is on `#woWorshipOrder`'s own listeners and still uses the
      browser's drag and drop, for tiles dragged out of the tray; taking the
      rail's own native listeners off must not change it.
    - **What lifts with what** (`_lcdPtrBlock`): a slide alone; a part with
      the slides it owns, to the next part or heading; a subsection to the
      next heading (`_lcdItemBlockRows`, which walks `nextElementSibling` --
      the rail is a flat list of siblings); a section to the next section
      heading. A subsection's heading carries the part badge that was carried
      down onto it (gotcha 73), so moving one row of a block leaves the
      heading on somebody else's verse.
    - **The question is asked on a move between SECTIONS only**
      (`_lcdPtrAsk`). The operator's sentence framed it around "hover ... on
      to a different section", and confirming every slide reorder would make
      putting four slides in order four questions, mid-service. A plain
      reorder applies at once with an Undo on its toast.
    - **Where it lands is where it was let go**, not last in the section:
      `_lcdItemToSection(from, toSec, before)` takes the subsection it goes
      before (`_lcdItemNextIn` when the pointer was past the middle of the
      target), and a drop on a section HEADING lands at the top of it
      (`_lcdItemFirstIn`). The reorder that places it is passed `quiet`, so
      one move is one undo step rather than two.
    - **The skin**: the held row is `.lcd-rail-lift` and the rows it owns
      `.lcd-rail-lift-kin`; `#lcdRailScrim` darkens everything else, and
      `body.lcd-rail-dragging #woWorshipOrder` is raised ABOVE it, so what is
      being moved stays lit. A chip follows the pointer saying what is in
      hand -- beside it, never under it, or `elementFromPoint` answers the
      chip on every move and the drag has no target at all -- and its name
      goes through `escapeHtml`, a section being named by a person
      (gotcha 47).
    - **Two of the four set `draggable` in MARKUP, not with `setAttribute`**
      (the part badge and the subsection heading), so a check that looks only
      for `setAttribute` passes while the attribute is still there -- which is
      how 24 item headings kept the browser's drag through the first pass.
      Measured in the browser, not read off the source.
    - **The chip is drawn as the drag ARMS, not on the first move.** A finger
      arms by holding STILL, so on a phone nothing said what had been picked
      up until it began to move. And its name is the row's own name span:
      a row's `textContent` carries its count badge and its buttons' text, so
      the chip read "Invocation liturgy1".
    - **One action says one word.** The placing half of a cross-section drop
      is passed `quiet`, which now suppresses its toast as well as its undo
      step: it used to say "Liturgy moved" after "Liturgy moved to
      Confession".
    - **The blocking `touchmove` is bound per row, before the touch.**
      Chrome decides at `touchstart` whether a touch may be cancelled, so a
      listener added when the drag arms is too late and the page scrolls out
      from under the finger. Exactly what gotcha 85 learnt in the Builder.
    - **The click a drag ends in is swallowed** (`_lcdPtrEatClick`, a capture
      listener on the rail): a tap on a rail row PROJECTS that slide, so
      without it every drag would put something on the wall.
    - **Where a change was made goes in the log** (`_ologWhere`, asked at
      save time like `_lbdMarkTyping` -- it is a reading of what is on
      screen, so it needs no state to keep in step): "Edits by Ada in LCD
      Projection". `_ologPlan` starts a NEW file when the surface changes, or
      the whole sitting would be filed under whichever surface happened to be
      open for its first save. The order matters: LCD Projection's schedule
      is in the page while the Builder is merely open behind it, and the
      Liturgy Book opens OVER the Builder.
    - Known limit, stated rather than discovered: a per-slide BACKGROUND does
      not travel with a moved part. `sectionBackgrounds` is keyed by a
      slide's place in its section (gotchas 94, 141, 170), so it stays with
      the position. Most songs take a section-level background, where this
      does not show.
    `tools/rail-drag-harness.js` checks it, running `_lcdPtrLevel`,
    `_lcdPtrBlock`, `_lcdPtrAsk`, `_lcdPtrDrop` and the landing neighbours
    over a rail built as the real one is, with 18 mutation cases; the log's
    provenance is `tools/liturgy-book-log-harness.js`, with 2 more.

165. **The offline worker never keeps a piece of a file, and leaves a take
    alone.** From the operator (2026-12-15), once #603 was live: the iPhone
    and iPad STILL could not play the recording. `public/sw.js` answered
    every Storage file cache-first, takes included:
    - Safari's media loader asks first for bytes 0-1, as a no-cors request.
      Supabase answers a 206 of two bytes (measured: `Content-Range: bytes
      0-1/7141532`), which reaches the worker OPAQUE.
    - WebKit's `DOMCache::put` refuses a 206 by `response->status()`, and
      `FetchResponse::status()` is the FILTERED response's: for an opaque one,
      a fresh `ResourceResponse`, status 0 (WebKit main, `FetchResponse.h`
      line 86, `ResourceResponseBase::filter`). So the two bytes were kept,
      under the take's address -- Chromium keeps an opaque 206 the same way
      (measured in Edge on the real worker).
    - Cache-first never asks again. Every later request for the take on that
      device -- the real range, the next play, #603's whole read -- got those
      two bytes, and #603's read, handed an opaque answer it cannot read,
      failed ("Failed to fetch", measured) and fell back to the same address.
      Chrome asks for `bytes=0-`, the whole file, so a PC and an Android phone
      kept a copy that worked. That is why only Apple devices failed, and why
      #603 alone could not mend a device that had tried the take before.
    It was not the tap: WebKit's `HTMLMediaElement::play()` removes
    `RequireUserGestureForAudioRateChange` and `RequireUserGestureForLoad`
    whenever it runs in a tap, source or none (`removeBehaviorRestrictions-
    AfterFirstUserGesture`), so #603's later `play()` is allowed. Nor the
    rewritten file: all 20,131 samples and 834 chunks inside its `mdat`, no
    gaps, mvhd / tkhd / edit 429.42 s, media after the priming 429.42 s.
    Nor the two newest WebM takes: Chrome wrote them, not an Apple device
    (iOS plays Opus in an `<audio>` from 18.4, by caniuse).
    - **`_swRoute` leaves a practice take alone** (`/practice-recordings/`):
      nothing offline needs one (gotcha 88), and an `<audio>` asks for it a
      range at a time.
    - **A request with a Range header goes to the network** (`_rangeAnswer`),
      never cache-first and never kept. Only with no network is it cut from a
      copy kept whole and readable -- as Download for Sunday keeps a video --
      into a real 206 with `Content-Range`, or a 416 (`_rangeSpan`, pure;
      `_rangeFromCopy`). An opaque copy cannot be cut and is answered as is.
    - **A readable request is never handed an opaque copy** (`_cacheFirst`):
      a cors `fetch()` asks the network and keeps what it says; the opaque
      copy is the answer only offline.
    - **The new worker deletes what the old one kept wrongly**
      (`_purgeMedia`, on activate): every practice take, and every audio or
      video kept opaque or partial (`AV_EXT`). A copy kept whole and readable
      stays, and so does every picture.
    - **The page asks for a new worker when it comes back into view**
      (`_askForNewWorker`, at most every ten minutes): a browser looks for one
      only when a page is opened, and an iPhone keeps the app open for days.
    - **Chrome on an iPad failed where Safari played the same take** (the
      operator, the same day). On iOS they are two apps with two stores, each
      its own worker and cache: Chrome had tried the take before #603 and kept
      the two bytes, Safari had not. Chrome there is a WKWebView, whose
      `navigator.vendor` is Apple's, so `_apple()` holds in it too. The tap's
      unlock is WebCore's in both, but a WKWebView was not measured, so a late
      `play()` refused with NotAllowedError now hands the take back as ready
      (`source`'s `o.refused`: "The take is ready: press play again") rather
      than as a take that will not play -- in Practice Tracks, a line's takes,
      the Record sheet and the Versions sheet.
    `tools/sw-media-range-harness.js` runs the real worker in a sandbox
    against a network that answers ranges as Supabase does and a cache that
    keeps by WebKit's rule (48 checks; master fails the 27 about the fix);
    `tools/sw-media-mutations.js` breaks the worker 14 ways, and
    `tools/mutation-test.js` the page 4, and the refusal 5
    (`tools/apple-playback-harness.js`).

166. **A take that cannot upload waits on the device, and goes up by itself
    when the connection is back.** From the operator (2026-12-15): "how will
    the users be able to record if suddenly the app goes offline and then
    comes back online?" Recording needs no network; the upload at Stop does.
    Both savers -- `lhcVoiceRec._save` (a line, a section, a run-through, an
    imported file) and the Record sheet's `_sbSaveRecording` -- showed "Could
    not save the take" / "Upload failed" and the take was gone.
    - **Kept** (`window.lhcTakeWait`, IndexedDB `lhc-waiting-takes`): when
      the upload or its row fails, when Stop comes while `LHC_Net.offline()`
      (kept at once, no upload tried), or when the database library is not
      there at all. The record holds the bytes (an ArrayBuffer: a Blob in
      IndexedDB is not trusted on every iPhone), the song, line, section,
      slot and part, the name it was given, the length, the service, the
      type and extension, when it was made, and the storage PATH -- chosen
      when it was sung, which is what makes a late send safe to retry. The
      Apple MP4 is made whole before (gotcha 161): `finish()` runs first.
      A device that cannot keep it (no IndexedDB, storage full) is handed the
      file to save (`saveBlob`), so a take sung is never simply lost.
    - **Shown** as rows shaped like their `song_recordings` row, id
      `wait:<id>`, marked `__waiting` (`lhcTakeWait.rows`): `_takesFor` and
      `_draftsFor` include them, so a line's or section's badge counts them
      (`has-waiting`, "1 waiting to upload"), and Practice Tracks lists them
      first (`_sbmRecsWith`). Their rows say "Waiting to upload", play from
      the device (`lhcTakeWait.url`, never the bucket, offline too), and offer
      Retry, Save to this device and Delete (`lhcAskDelete`) -- no rename,
      WhatsApp or cut until they are up (`_waitRowHtml`, `_sbmWaitRowHtml`).
    - **Sent** (`send`, `sendAll`) on `lhc:net` reachable, the browser's
      `online`, the app opening (`init`, from boot beside `LHC_Offline`),
      coming back into view, and Retry. Once, by one window: this window's
      send in flight is shared, another window's is kept out by a Web Lock
      (`lhc-take-<id>`; a localStorage lease where there are none), the take
      is read again inside it, and a row already naming its path means an
      earlier send landed. Numbered among the takes there are WHEN IT GOES UP
      (`nameFor`, the ordinary save's rule: one past the highest "take N"),
      so takes saved meanwhile, here or elsewhere, are counted. The ordinary
      rules: the row read back; a file already at the path with no row is
      this take's (the row is what is missing); a refused row takes its file
      out again, and the take waits on with why (`lastError`). Sent, it goes
      into the stores as a save puts it there (`lhc:take-uploaded`) and other
      devices are told (`_changed`).
    - **Never** in the service worker (gotcha 88), and never in the desk's
      phone preview (gotcha 33): `ok()` is false there, so nothing is kept,
      read, sent or saved as a file.
    `tools/offline-takes-harness.js` (47 checks) runs the page's code against
    a Supabase told to fail each step, a store in memory and a lock shared by
    two windows; 30 mutation cases. The IndexedDB adapter itself was run in
    a real browser engine: 2 MB kept, read back byte for byte, played, sent.

167. **A practice take may be a video, and a playlist of takes goes to
    WhatsApp as short links it draws a picture of.** From the operator
    (2026-12-15), over Practice Tracks: Record video beside Record a take and
    Import video beside Import audio, straight from the camera; and a
    playlist of recordings shared on WhatsApp, its preview a picture of the
    tracks, a line each with its number, song and a short link to it, the
    tracks ticked and unticked. Not asked about, decided: 50 MB a video,
    every track ticked to start, and "Play them all" first.
    - **A video take is an ordinary `song_recordings` row**; its file is
      under the song's VIDEO folder, `practice-recordings/<song>/video/
      <slot>__<ts>.<ext>`, and the folder is what says it is a video
      (`lhcRecVideo.isPath`, `_sbmIsVideo`). No column, no migration. A move
      to another slot keeps it there (`sbmRecMoveTo`); the cutter is never
      offered (a cut is of sound into line takes).
    - **The limits**, `window.lhcRecVideo`: one file 50 MB at most (`CAP`),
      a recording stops itself at 47 MB (`STOP_AT`) -- about five minutes at
      720p, 1 Mbps of picture and 128 kbps of sound -- ten videos a song
      (`MAX_PER_SONG`). An import over 50 MB is refused before anything goes
      up, with "put it on YouTube or Google Drive": every viewing of a stored
      video is a download from Supabase, and its egress is the church's.
      The camera is asked for 720p at 30 frames, the front one first
      (`constraints`), the microphone as a take asks it, its filters off
      (gotcha 152); the recorder for VP8 and Opus in WebM, on Apple H.264
      and AAC in MP4 first (`options`).
    - **Record video** opens `#sbmCam` (z-index 3700, the whole screen on a
      phone): what it belongs to (the slot, as Record a take), the camera
      (the front one mirrored on the screen, never in the file), flip, one
      round button, the time and the megabytes used. While it records the
      screen is kept on and the page cannot be closed (`sbmCamClose(true)`
      alone forces it); Escape is the camera page's, not Practice Tracks'.
      Saved by `_sbSaveVideoTake`: the file `upsert: false` and kept a year,
      then its row, READ BACK -- a row that did not land takes its file out
      again. A save that fails keeps the video, with Try again and Keep it on
      this device (a download). A recorded one is "General video 2", the
      slot's label without "recording"; an import keeps its file's name.
    - **An iPhone's video is made whole as its sound is** (gotcha 161).
      Safari's video is fragmented MP4 with two tracks, which `defragMp4`
      refuses, so `lhcRecAudio.defragMp4Av` writes it plain: every track,
      its sync samples (`stss`), its composition offsets (`ctts`, a video
      with B-frames), an edit list Safari left with no length given the
      track's, and a file cut short keeping only what is whole. It answers
      `{ bytes, secs, tracks, video }`; `video` (a `vide` handler among the
      tracks) is what types an Apple device's copy `video/mp4` -- one track
      is not sound: a video with no microphone has one. `defragMp4` now
      returns null for anything not `soun`. Measured with ffmpeg: the
      packets and every decoded frame identical before and after, for
      baseline video, B-frames, an injected Safari edit list, a cut file and
      a video with no sound (`tools/fixtures/practice-video-frag*.mp4`). A
      video take is not read whole before it plays (`wantsWhole`): it may be
      50 MB.
    - **It plays in the page**: `_sbmAudioFor` makes a `<video playsinline>`
      for one -- the same media API, so it IS `p.audio` and nothing else in
      the player changed -- mounted over the player in `#sbmPlayerScreen`,
      with a full-screen button (`sbmVideoFull`); a tap on it plays and
      pauses. A video's row says Video.
    - **Share a playlist on WhatsApp** (REPLACED 2026-12-16 by one `/p/<book>`
      link and the songs listed, gotcha 184; as first built:) (`sbmShareTracks`, the sheet
      `_sbmTsDraw`): every song of the book with takes, every take ticked,
      All / none a song, Select all / none, a Send that counts what is ticked
      and is off with none; over 3,500 characters the share sheet takes it;
      Copy the message. The message (`_sbTracksMessage`, pure): the book,
      "Play them all: <link>" when more than one track is sent -- WhatsApp
      previews the FIRST link in a message, so that is the one whose picture
      shows the tracks -- a blank line, then a line a track, "N. *Song* ·
      take, who · length – link". Who (`_sbmTakeWho`) is the part unless it
      is General, Everyone or All, then the section or line a take is of.
    - **The short links** are `window.lhcTrackLink` (a `<script>` in the
      head, read before anything reads the address) and its twin
      `app/api/_lib/trackLinks.ts`: `/t/<book>~<take>` one take,
      `/p/<book>~<take><take>...` a playlist, 60 takes at most. A book is
      `o` or `s` and the number of its `order_<n>` / `sb_<n>` in base 36,
      else `O` / `S` and the id as it is; a take is the first nine hex
      digits of its uuid (36 bits) as six base64url letters, read back as
      the RANGE of ids it covers (`range`, `_sbmTakesByCode`: one `.or()` of
      ranges) -- so no column holds a code. A code two takes share (about
      one in 68 billion) stands for this book's take, then the newer. The
      harness holds the page's and the server's codes the same over 300 ids.
    - **`app/t/[code]` and `app/p/[code]`** go through `trackRoute`: a
      person is sent on at once (302) to `/?sb=<book>&sbTake=<code>` or
      `&sbPlay=<c1>.<c2>`, with no database read; a preview fetcher
      (gotcha 148's list) gets the small page of tags, never cached for a
      person, its picture `/api/og?tr=<t|p>.<code>&v=<version>`. `/api/og`
      draws it with `tracksCard`: green, a big play disc, "Practice tracks"
      (or "Practice video"), the book, then the songs numbered, each with its
      take, length and a microphone or a camera, "+ n more tracks" past what
      fits. Tracks that cannot be read draw the app's card, cached a minute.
    - **The service worker** leaves `/t/` and `/p/` to the network
      (`_swRoute` -> null), so the redirect is what answers. A device still on
      the OLD worker answers them with the cached shell, which is why the
      head script turns such a path into its `?sb=` link (`replaceState`)
      before the app reads the address.
    - **Opened** (`?sbPlay=`, `__DEEPLINK_SBPLAY` -> `__sbmPlayPending` ->
      `_sbmOpenTracksPlaylist` once a song is drawn): the takes read by their
      codes, in the link's order, in the playlist player (`openPlaylistPlayer`
      with `fromLink`), each given its file by `lhcRecAudio.source`
      (`item.recPath`: no `<source>` of its own, so an iPhone's take plays on
      an iPhone), a video as a video, `playsinline`; its share sends the
      short link (`_meta.shareUrl`). `sbTake=` may be a code too, and one
      take shared from its row goes by its short link (`_sbTakeShortUrl`).
    - Measured in the read-only preview on the 24 Dec 2026 songbook: the
      four buttons and the playlist button; the sheet with its 14 takes, one
      song unticked, the message; the link opening the player on its three
      tracks in order; and a video recorded from a canvas stream standing in
      for a camera -- 4.18 s in the file, refused by the preview's write
      guard with Try again and Keep it, then (the database's answer stood in
      for) played in Practice Tracks' player. Not seen: a real camera, an
      iPhone recording, and WhatsApp drawing the picture, which needs the
      live site.
    `tools/practice-video-playlist-harness.js` checks it (122 checks: the
    codes both sides, the camera and recorder asks, the repair over the
    fixtures, the save, the sheet and message, the link opened, the worker
    and the routes and picture RUN), with 23 mutation cases in
    `tools/mutation-test.js` and 16 in `tools/track-link-mutations.js`.
    The video repair repeats lines of the audio one, and comes first in the
    file, so two older cases were anchored to their own function's context
    (gotcha 124): unanchored, they broke the video repair instead.

168. **A PDF over twelve pages is read from its own words, and the scan's
    files are put in order with arrows.** From the operator (2026-12-15), a
    19-page song refused by "That PDF has 19 pages. Up to 12 can be read as
    one song": could split files be combined in one editor? They already
    were -- four files a scan, read as one song in the order added -- and the
    operator asked for both of what was offered: PDFs over 12 pages taken,
    and the files reordered.
    - **Twelve is what the AI is given; forty is a book.** A PDF of 13 to 40
      pages (`AS_MAX_PDF_PAGES_FILE`) stays in the tray, its tile tagged
      "Read from the file" over the picture (`_asIsLong`). It is never sent
      to the model: on top of the hymnal problem, 19 pages of pictures do
      not fit the route's 54 seconds. Its words are read out of the file in
      the browser (gotcha 127, no time limit), and the model is handed that
      TEXT in `mode: 'document'` -- title, key, themes, no transcription
      (`body.mode` is set after the `mode: mode,` line, which a mutation
      case pins). The route needed no change: it already took `text` when no
      page was sent, for Word.
    - **A chord scan with a long PDF is read from the files or not at all.**
      `_asExactRead` is all or nothing, so every file in the tray must have
      words of its own (`_asLongState`, its `problem`): a photograph, a PDF
      that is pictures of its pages, or a file its reader could not make a
      chord sheet of stops Read and the tray says which and what to do --
      take it out, keep them as sheet music, or split the PDF into files of
      12 pages or fewer -- in a red note (`#asptNote.is-warn`). As sheet
      music anything goes: the short files' pictures go to the model as
      before, the long one's words as text (`_asRawText`, any words at all),
      and with neither the files are kept and nothing is asked
      (`__noRead`, which the banner says: type the title and key in).
    - **Read waits for the words** (`pending`): Read is off while any PDF is
      still being opened (its length is not known yet) and, with a long PDF,
      while its words are being read; `_asReadPdf` marks a PDF `read` once
      its text read ends, whatever came of it, and draws the tray again. A
      press that gets through anyway toasts "Still opening the PDF" and
      stays. pdf.js comes over the network the first time, so the wait for
      the count is `AS_PDF_OPEN_WAIT` (6 seconds) at most: past it the PDF
      is let go to the AI as it always was (`slow`), and a count that comes
      later still lands -- a stalled connection must not leave Read off.
    - **The form has one reading** when there is no AI one: no AI button
      (`_asmReadingHtml`), and `asmUseReading('ai')` does nothing -- it used
      to empty the words. `chordsFound` is taken from the file's words
      (`isChordLineGlobal`), not from the filing answer's `false`. Kept
      documents are counted as files when they are files ("all 2 files"),
      where a 22-page scan once said "all 2 pages".
    - **The arrows** (`asMovePage(i, d)`): under each file once there are
      two, earlier and later, off at the ends, 40px tall on a phone. The
      three lists move together (`_asPages`, `_asThumbs`, `_asMeta`);
      `_asReadPdf` finds its file again by the File object, so a read that
      lands after a move lands on the right tile. Upload order is by index,
      so Read sends them as they stand. The focus goes back to the moved
      file's arrow (`asptMv<i>L` / `R`).
    `tools/multipage-scan-harness.js` checks it (205 checks; 59 fail on the
    source before), running the tray, the run and the form's readings
    against stand-ins (the wait is 60ms there), with 23 new mutation cases.

169. **A read of an order's items that failed is an error, never an empty
    order -- and only the operator can empty one.** 2026-12-15: every item of
    the 25 Dec service (8 songs, 25 liturgy parts, 3 readings) was deleted
    between 05:01 and about 06:50 UTC by a save that left no change-log
    entry; the change log's 05:01 copy held all 36. Read in the code (the
    Supabase API log would name the device; the prune's DELETE carries
    `id=in.(...)`, `deleteOrder`'s does not), three links made it possible:
    - **`SBQ.loadOrder` never looked at the items read's error.** It reads the
      order row and its items side by side; when only the items read failed
      it returned the order with `items: []` and no error. On a slow connection
      that is the read that fails: the item list carries every slide's words,
      and the offline worker gives a database read six seconds before it falls
      back to a copy, or to a network error when it has none (gotcha 88). It
      now rejects (`itemsUnread`); every caller already has a catch, and the
      live sync's frees itself to try again.
    - **The live sync took every item off the screen.** `_orderSyncTick`
      trusts a difference seen on two readings in a row, and a connection that
      stays slow fails both. A reading with no items for an order whose
      screen holds some (`_orderSyncAllGone`, pure) is now not trusted at all:
      the baseline stays, so the next good reading is no change. A genuine
      "everything deleted" on another device shows on the next reload.
    - **The save took the empty screen for an empty order.** With LCD
      Projection in the page, nothing collected, nothing on screen and nothing
      in the snapshot was `allowEmptyItems`, which lets `SBQ.saveOrder` prune
      every stored row this device had seen -- and it had seen all 36 when the
      order first opened. `_woMayClaimEmpty` (pure) now also asks that the
      operator took something out this session (`_woUserClearedTypes`, which
      every remove button notes, gotcha 122): an operator emptying an order
      still can; a screen emptied by anything else cannot.
    - **Restore could not bring back an EMPTY order** -- the one case it is
      most needed for. Restore keeps the liturgy as it is now in the log
      before it puts a version back, and refuses when it cannot; but an order
      with nothing in it notes no version when it saves (`_ologAfterSave`), so
      there was nothing to keep, and 25 Dec could not be restored ("Could not
      keep the liturgy as it is now in the log"). `_ologRestore` now keeps the
      empty version itself (`_ologNowData`) as a file of its own: the sitting
      is let go first, so it is never written over this device's own file,
      which may hold the last good copy.
    Restoring is the change log's Restore (gotcha 143), from the newest file
    with the parts in it. `tools/order-read-failure-harness.js` runs
    `loadOrder` against failed reads, `_orderSyncAllGone`,
    `_woMayClaimEmpty` and `_ologRestore` on an empty order, with 8 mutation
    cases.

170. **The rail drags four things, and two of them are a reading of the
    slides rather than a stored thing.** From the operator (2026-11-26), on a
    marked-up rail with a liturgy heading, a song heading and a VERSE badge
    circled: "drag and drop to reorder subsections, and make sure these
    changes reflect the liturgy library and the songbook too ... sections,
    subsections and song structures (verse, chorus, etc.)". Sections
    (`_lcdWireSectionDrag`) and single slides within one item
    (`_lcdWireRailDrag`) already dragged; the two circled did not.
    - **A part is a RUN of slides** (gotcha 73), so moving one moves its whole
      run of boxes -- `_lcdRunBoxes` reads them from the live DOM, not from
      `data-run-size` alone. The heading rides on the run's FIRST box, which
      is where `_lcdSlideParts` carries it down from; move one box and the
      heading stays behind on somebody else's verse. `_lcdWirePartDrag` binds
      `.lcd-rail-part[data-run-item]`, same item only -- across items it would
      be another song's verse, across sections a move of the item itself.
      `_lcdRunDest` (pure) says where a dropped run lands.
    - **The words are a separate document from the slides** (gotcha 84), so a
      verse moved on the wall would leave the band's order unchanged. Writing
      the slides back is the obvious fix and is WRONG: the slides are built
      with the chord lines taken out (`_sbProjectionWords`), so a write-back
      deletes every chord in the song. `_lcdLyricBlocks` splits the words at
      their section markers -- `parseLyricsIntoSlides`' own rule, `[X]` alone
      on a line or a bare Verse / Chorus line -- and `_lcdMoveBlock` moves a
      whole labelled block, chords riding along inside it. Written through
      `_sbSetCopyWords`, the one path that writes a copy's words. A song whose
      labelled blocks and labelled runs do not COUNT THE SAME (a heading the
      operator typed on a slide) is refused and left exactly as it was, with a
      toast saying so -- gotcha 54's rule.
    - **Within one section this app lists songs before the other parts**:
      `_lbdSecOrder`, the schedule's own rebuild on load (songs from
      `serviceSections` first, then `allItems`), the Liturgy Book, the export,
      the share message. Nothing stores a mixed order, so a song dropped among
      its section's liturgy would look right until the next load and then snap
      back. `_lcdItemDropOk` (pure) refuses it; a drop on another section, or
      on a section heading, moves the item there and lands it LAST, as
      `lbdMoveItemToSection` does.
    - **A reading is ordered by its template slot**, not by where it stands:
      `_lbdSecOrder` places scripture by `_lbdSlotLabels` before anything else.
      So `.lcd-rail-scr-group` gets no handle -- the same silent-revert trap.
      A presentation deck is keyed by section and is not offered either.
    - **The model, not the DOM, is what the other views read.** A song's place
      is `songOrderSections` (gotcha 44), written through `_woWriteSeq` inside
      `_woSongsChange` so a medley travels as one unit (gotcha 42) and songs
      outside the section keep their slots; a liturgy's is its index in
      `allItems`, and only that section's slots are rewritten. Either list that
      cannot be matched one-for-one is abandoned rather than half-written. A
      liturgy moved to another section has its id rebuilt
      (`liturgy_<sourceId>_<sectionId>`, both collectors build it that way) on
      the item AND on the DOM nodes, with `_lbdNoteCleared` on the section it
      left or the template's gap-fill puts the default back. A song moved out
      goes by `removeSongFromSection(..., {remote: true})` -- without `remote`
      it records the song as deliberately taken OUT of the service and the
      next save drops it.
    - **ONE reorder, not two.** For a song whose words can follow, the boxes
      are NOT moved: `_sbSetCopyWords` runs `_sbSlidesFollow` ->
      `refreshSongSlidesInOrder`, which re-splits the slides from the new
      words, so moving the boxes as well applies the move twice. Measured on a
      7-part song: it came out with 9 parts, "Verse 2" and "Bridge" each
      appearing twice. The DOM move is only for a liturgy, or a song whose
      words cannot be paired up.
    - **A liturgy is known by TWO ids and they are not the same one.** The
      DOM's `data-liturgy-id` is the SOURCE id (`lit-1782130451636-...`); the
      row in `allItems` is keyed `<order>__liturgy_<source>_<section>`.
      Matching one against the other finds nothing and writes nothing, which is
      how a reorder came to move the boxes and leave the model untouched -- the
      rail right, the Builder still showing the old order. Everything that
      starts from a rail handle resolves through `_lcdLitItem(sourceId,
      sectionId)`, and a cross-section move rewrites the item's own id but
      NEVER the DOM attribute, which stays the source id.
    - Every drop re-pins the section's backgrounds (gotcha 94) and calls
      `_lcdRailHoldScroll()` BEFORE the rail is drawn again (gotcha 73).
    - **Two pre-existing faults this surfaced, both fixed here.**
      `_lcdReorderSongSlides` rebuilt each slide with content, richHtml and
      background and DROPPED its `header`, so any slide reorder wiped every
      part heading from the model; the rail went on showing them because it
      reads the DOM (`_lcdOwnHeader`), and so does `collectOrderItems`, so
      nothing looked wrong until the part drag asked the model which runs a
      song has and was told "none". And `refreshSongSlidesInOrder` keeps each
      slide's old header BY POSITION where the new parse gives none
      (`slide.header || was.header`) -- right for a heading the operator typed
      (gotcha 73), wrong once the words have MOVED, because the old order's
      headings survive onto the new one. `_lcdMoveSongWords` therefore clears
      them first, which is safe THERE and nowhere else: the count check has
      already established that every heading the song has comes from a marker
      in the words.
    - **The whole subsection is the drop target, not its heading** (the
      operator, 2026-11-27: "make it that they don't have to reach all the
      way to the subsection header"). The heading starts the drag; the RAIL
      takes the drop, delegated and bound once (`rail.__lcdItemDrop` -- the
      rail outlives a render), so a part badge or any slide row resolves
      through `_lcdItemAtEl` to the subsection that owns it. Which SIDE it
      lands on is read from that subsection's whole block
      (`_lcdItemBlockRows`, `_lcdItemSide`), never from the row under the
      pointer, or the answer would flip as the pointer crossed each slide;
      the marker is drawn on the block's own edge. A reading is still no
      target (`data-source="scripture"` -> null).
    - **The marker is a LINE at the boundary, and the drag's DIRECTION picks
      it** (the operator, 2026-11-27: "it still give the option to latch on
      to any of the slides within"). Two causes, and the first is what
      painted the slides: `_lcdSetupMediaDropZone` stands down while a rail
      reorder is in flight, but its guard NAMED the three drags that existed
      when it was written, so the subsection and part drags went past it and
      it put its own dashed `.lcd-drop-target` on every slide row the
      pointer crossed. `_lcdRailDragging()` is now the one predicate, so the
      next drag added gets the guard for nothing. Second, the marker was a
      class on a row -- the heading for "before", the block's LAST SLIDE ROW
      for "after". A reorder puts the subsection BETWEEN two others, so it
      draws one line there (`_lcdInsLineAt`: on `<body>`, fixed, so no
      ancestor can clip it or become its containing block; `pointer-events:
      none` or it would eat its own dragover). And which side is the
      DIRECTION of the drag (`_lcdItemSide(fromAt, toAt)`), not which half
      of the target the pointer is in: half-of-the-target made the operator
      aim at an invisible midline that, in a tall subsection, sits down
      among the slides with nothing marking it. `_woDropInSeq` has used
      direction for the songbook's drag all along; the two now agree.
    - **After a move the rail stays on what moved** (the operator: "I want
      the focus to remain at the sections that I have changed positions").
      `_lcdRailHoldScroll` pins the scroll where it WAS, which is a
      different thing -- the moved section is elsewhere now.
      `_lcdRailFocusOn(find)` runs AFTER the redraw, brings the row to the
      middle, and holds it against `_lcdWatchSelectedRow`, which otherwise
      reveals the projecting slide. It retries (the render is not always
      synchronous) and each tick FINDS THE ROW AGAIN: a save refreshes the
      rail ~120ms later and replaces the nodes, so a held reference goes
      stale. The `lcd-rail-just-moved` glow is re-applied by
      `_lcdRenderCompactRail` itself, because that render is what replaced
      the node the mark was on.
    - **Add New Section offers the Builder's own kinds, and SAVES.** It
      already reached the Builder in-session (both write `sectionLayout`),
      but it never called `autoSaveOrder`, so a section added and then
      reloaded was gone -- which is not "added". `addNewSection` now opens
      `_LBD_SEC_KINDS` through `_lbdOpenMenu` and `_lcdMakeSection` saves,
      redraws and focuses. It cannot call the Builder's own
      `lbdAddSection`: that goes through `_lbdChange`, which must not run
      while the schedule is in the page (gotcha 35).
    - Known limit, stated rather than discovered: a per-slide BACKGROUND does
      not travel with a moved part. Both the re-split and `_lcdRestoreSectionBgs`
      key a background by its place, so it stays with the position. Most songs
      take a section-level background, where this does not show.
    `tools/lcd-rail-reorder-harness.js` checks it, running `_lcdLyricBlocks`,
    `_lcdMoveBlock`, `_lcdPartRuns`, `_lcdRunDest` and `_lcdItemDropOk`
    themselves rather than matching them -- including that a moved verse keeps
    every chord in the song.

171. **A new function in these IIFEs can silently steal an old one's
    name.** `function foo(){}` twice in one scope is not an error in
    JavaScript: the later declaration wins and every existing caller of
    the first is rerouted to it. In a 113,000-line file that is easy to
    do by accident -- a `_sbmLinkView` added for shared links was first
    called `_sbmLinkFrame`, which was already the drawn remarks'
    two-anchor helper, so remark links began being handed URLs.
    `node --check` is happy with it and no harness covered that call, so
    the suite stayed green. **Grep the name before you add a function.**
    A mechanical check was tried and dropped: without real scope
    analysis it cannot tell one IIFE's top level from another's, and it
    reports 11 existing pairs (`sbIsChordLine`, `prevSlide`,
    `updatePreview`...) that are almost certainly harmless.

172. **A website cannot be shown inside the app unless it allows it.**
    `_sbmLinkView(url)` is the one place that decides: YouTube and
    Spotify by their embed address, Google documents and Drive through
    `sbBuildEmbedUrl`, any PDF or Office file through Google's viewer,
    an image as an image -- and **everything else as a card naming the
    site that refused, with a button to open the tab**. Most sites
    (Ultimate Guitar among them) send `X-Frame-Options`/`frame-ancestors`
    and will never frame. `sbBuildProxyUrl` was the old answer and is
    retired to `return null`: it built `<this app's own URL>?proxy=...`,
    which under Apps Script was a server that fetched the page and on
    Vercel is THIS APP, so the panel loaded a second songbook inside
    itself. Framing a page that forbids it needs a server that fetches
    it; there isn't one.

173. **`sbm-live-<key>` carries two events, not one.** `changed` means
    "go and look" (gotcha 32). `show` carries `{url, title, from}` and
    every open book OPENS it -- except a screen that is projecting
    (`_sbLiveFullscreen` or `_sbmPageView`), which gets a toast with an
    Open action instead, because a panel across the words mid-verse is
    the one place this must not barge in. The channel is
    `broadcast: { self: false }`, so a sender never hears its own and
    opens its copy directly.

174. **A chord card says how one chord is played: its notes, the sound of
    it and recordings of it, kept on the song, in the key it was written in.**
    From the operator (2026-12-15), on a chord sheet marked up with F-A-C-F
    drawn beside the F at "say," and G-D-Bb beside a Gm: capture "the exact
    chord arrangements, voicings, and styles", "hear how the chord sounds",
    add chords and fill in their notes, record yourself playing one, and
    "the sequence of the chords for better context". Asked, they chose: a
    card for ONE spot on the sheet, with "every F in this song"; entry on a
    keyboard AND a guitar; cards shared by every service and moving with the
    key sung; and both a line's chords played in order and sequences built
    by hand, each with recordings.
    - **One tap on a chord in the song view opens its card**
      (`_ccClick` from `_sbmDblBind`'s new `click` listener, `_ccHit`), 330ms
      later: a second tap within 420ms is the double-tap that edits the words
      (gotcha 86) and cancels it, as does a hold that fired (`_ccHeldAt`), a
      selection, drawing, the notepad or Page view. A serif chord is its own
      span (`.sbv-ch`, a little wider to the finger by `::before`); a
      fixed-width line's chord is found by its column (`_sbmCaretCol`). Only
      a lyrics card with its chords shown: not the choir score, not Book Mode.
      More > Chord cards (`sbmChordBook`) lists every card of the song.
    - **The pure work is `window.lhcChords`** (beside `lhcChordAscii`, so the
      harness runs it): chord names read into intervals (`tones`: m, maj7,
      M7, Δ, sus, add9, 2, 4 as sus4, 6/9, 9/11/13, b5 #5 b9 #9 #11 b13, no3,
      dim, o, ø, a slash bass; a name it cannot read is null, never a guess),
      a plain voicing to start from (`voicing`: the bass from E2, the notes
      between G3 and F#4 -- F is F2 A3 C4 F4, the operator's own; a chord of
      five notes or more leaves out its fifth and an eleventh over a major
      third), guitar shapes (`guitarShape`: an open shape, else the lower of
      the E- and A-shape barres; a slash chord with no open shape has none),
      `same` (one chord however spelt: A# is Bb), and the sound (below).
    - **Where a chord is: a SPOT**, `<section>#<run>|<words under it>#<n>/<k>`
      (`spots` over `rowsOf`, which reads the copy's lines exactly as
      `formatLyricsWithHighlights` does -- the harness holds the two line for
      line): its section and which time it comes, the words of the lyric line
      under its chord line in letters and numbers (any script) and which time
      those words come there, `~<n>` for a chord line with no words under it,
      and which CHORD of the line it is (a bar mark does not count). It holds
      when lines are added elsewhere, the key changes, or the song is in
      another service with the same words; it moves on when its own words or
      section change. A copy with words of its own (gotcha 46) has its own
      spots, so a card made on it may not find its place in a service singing
      the library's words: the list says "Its place on the sheet has
      changed".
    - **Which card a chord takes** (`cardFor`): the card made for its spot
      while the chord there is still that chord, else the newest made for
      every such chord. `put` / `drop` lay one card or sequence over the book
      AS STORED (`_ccWrite` -> `_sbRecDsWrite`, display_style read fresh and
      written whole), so another device's cards stay; the write is READ BACK
      before it says Saved. Kept in `songs.display_style.chordBook = { cards,
      seqs }`, no migration; the song form lays only its own keys over
      display_style (gotcha 92), so it survives an Edit Song save.
    - **The key**: a card keeps the steps it was written at (`step`, the
      service's transposition then, `_sbmStepsOf`) and its chord as the copy's
      WORDS have it; shown and played at (the key sung - step) (`cardNotes`,
      `cardFrets`: a guitar shape moves up the neck, an octave up past the
      nut). So one card serves every service in every key. Its notes and its
      frets are either or both (`notes`, `frets`, low E first, -1 not played);
      the editor keeps a tab only when it was touched, was on the card, or is
      the one showing at Save (`_ccKeep`): a guitarist's shape does not save
      the keyboard's untouched starting notes with it.
    - **The sound is made in the page**: a piano note is ten partials, each
      dying faster than the one below (`piano`, a turning phasor rather than
      `Math.sin` a sample -- thirty times faster); a guitar's is Karplus-
      Strong from a fixed noise (`guitar`), so a chord sounds the same every
      time; every note normalised to 0.28 and faded to an exact zero (a fade
      to one sample short of zero clicked). One AudioContext (`_ccCtx`, made
      on the first tap), each note's buffer made once (`_ccBuf`), through a
      compressor. Played together, up, down, strum or strum up (`pattern`).
      A line or a section plays its chords in order (`_ccRun`, a chord's
      length `chordSecs`: Slow / Medium / Fast, this device's,
      `lhc_cc_tempo`), each by its card or plainly, the chips lighting as they
      sound. No samples, nothing to download: it works offline.
    - **A sequence** (`seqs`: name, steps `{ c, card }`, bpm, beats a chord)
      is built from the song's chords, the cards (played as the card) or one
      typed, and played or recorded the same way.
    - **A recording of a card or a sequence is a practice take** tagged
      `cc:<id> (voicing)` / `cs:<id> (voicing)` (`takeKey`, `takeOf`) through
      the line and section recorder (`lhcVoiceRec.toggleSection` on a root
      bound to the song): music mode (gotcha 152), waiting on the device
      offline (gotcha 166), renamed, shared and deleted where it is listed.
      Practice Tracks calls it "Chord card: G" or "Sequence: <name>"
      (`_ccTakeWhere` in `_sbmTakeWhere`), and so does "Take saved"
      (`lhcVoiceRec.secName`, set in `_sbRecHooks`). A take for a chord with
      no card yet makes the card first (`_ccCardEnsure`). Deleting a card
      leaves its takes in Practice Tracks.
    - **The sheet** is the songbook's own (`_sbmSheet`, `.cc-sheet`), drawn by
      `_ccPaint` in place (scroll kept, a keyboard opened centred on the
      chord), its buttons by one delegated listener (`data-cc-act`). A tap on
      the backdrop or the X with notes not saved asks first (`_sbmAskUnsaved`).
      `_sbmCloseSheet` calls `_ccClosed` for it: the sound stops and the card
      is let go. Its takes follow the recorder by a 400ms check of what is
      listed (`_ccTick`), not by events alone: a take waiting offline, played
      to its end or renamed tells nothing else. It is taller than the
      songbook's other sheets (the operator, 2026-12-16): 94% of a phone's
      screen, the screen less 32px on a desk, where the others stop at 84vh.
    - **In context** (the operator, 2026-12-16: show the line's and the
      section's words, and let a chord there be changed by a double tap):
      the card's line, then every line of its section -- from its heading to
      the next, the line itself tinted -- each chord over the words it is
      played on (`_ccLineHtml`, `_ccSecHtml`). `lhcChords.segments(tokens,
      lyric)` (pure) cuts the words at each chord's column: words before the
      first chord are a piece with no chord, a chord past the words' end has
      none, and a piece cut mid-word (`join`) draws a line on to the rest of
      the word when its chord is wider than its syllable. The pieces wrap
      between chords, never through one. Each chord there is a button: one
      tap hears it (by its card, else plainly) and lights it; a second tap
      on the SAME chord within 450ms (`_ccChipAt`) -- or Shift and Enter --
      opens the editor for that chord at its spot (`_ccCustomise`), at the
      top of the sheet (`S.toTop`), the editor saying which chord and where.
      The book's section chips take the same taps. A tap is counted by its
      CLICK, so a mouse's double-click and two finger taps are one rule; in
      a hidden browser pane the timers between two scripted clicks can run
      past 450ms, so test the double tap with the clicks back to back.
    - **Marked on the sheet**: a chord with a card is underlined, dotted, gold
      (`_ccDecorate`, 30ms after every `_sbmRender`): a serif chord span takes
      `cc-has`; a fixed-width line's marked chord is wrapped in `.cc-mk`, its
      text as it was (drawings count tokens of the TEXT, gotcha 31). A class
      is toggled only when it changes, or the drawings' watcher would loop.
    - **Another device's cards are taken in quietly**: the songbook's
      half-minute fingerprint reads `display_style->chordBook` in its songs
      read and hashes it apart (`chords`, `_ccLiveOf`); a change is adopted
      (`_ccAdopt`) without the change banner, which `_sbmLiveDiff` never
      learns of. The sheet open on this device is redrawn unless a card is
      being written there.
    `tools/chord-cards-harness.js` runs the engine, the spots against the
    song view's own formatter, the tap's timing, the draft, the save over a
    stand-in store, the takes' names, and In context's lines and taps (137
    checks), with 33 mutation cases.

175. **A paste into the Lyrics & Chords editor is placed, not dropped where the
    cursor happens to be; the editor's words are read one way.** From the
    operator (2026-12-15): on a phone, copying and pasting was "very
    troublesome as the cursor point keeps moving and the header (e.g.
    Refrain, Chorus, Verse) goes out of place ... sometimes the user has to
    double space from where he is to make the paste land nicely". Measured
    in the code, four causes:
    - **A paste ignored the selection.** A phone highlights a word under the
      finger; the paste went in beside it. It now replaces what is selected
      (`_lyrSelOffsets`).
    - **A block landed mid-line.** `[Chorus]` pasted at the end of
      "...joyous strains" was stuck to it, which is what the double Enter
      was for. `_lyrPastePlace` (pure): one line pasted goes in where the
      cursor is; several lines -- or one bracketed heading -- start a line of
      their own, a heading with a blank line above it (never at the top of a
      song); the words after the cursor go to the next line (their leading
      space dropped, unless they are chords, whose spaces are their places),
      with a blank line before them when they are a heading; spaces alone
      around the cursor go. The cursor ends at the end of the paste, put back
      by line and column (`_lyrCaretAtLine`: "Verse:" is drawn "[Verse]", so
      a count of characters drifted), and kept in sight above a phone's
      keyboard (`_lyrRevealCaret`, `visualViewport`).
    - **What is pasted is tidied** (`_lyrPasteTidy`): line endings, no-break
      and zero-width spaces, a tab to the next column of four; a block's
      section lines written as tags (gotcha 123), trailing spaces and the
      blank lines at its ends taken off, one blank line at most, one before
      every heading inside it. One word pasted is words -- "Bridge" into
      "London " is not a heading.
    - **A line broken by a phone's keyboard.** Android sends Enter as key 229,
      so the editor's own Enter handling never runs and the browser splits
      the line: the new line kept the class of the old -- typed under
      [CHORUS] it looked like a heading -- and Shift+Enter left a `<br>` in a
      line, which the old reader (each line's `textContent`) ran into the
      line before. `_lyrReadText` / `_lyrLineText` (pure over any node tree)
      read a top-level block as a line and a `<br>` in it as a line, a
      trailing `<br>` as the browser's placeholder, and a point in the words
      by reading what lies before it the same way (`_lyrOffsetAt`, a range
      cloned -- the cut keeps a `<br>` the cursor is just after). Every input
      gives each line its look from its words (`_lyrReclass`: classes only,
      never text, so the cursor stays).
    Every way a paste arrives goes through `_lyrPasteInsert`: the paste event
    (a clipboard with no plain text left to the browser), a keyboard's paste
    that comes as input (`beforeinput`: `insertFromPaste`, or several lines
    of `insertText` / `insertReplacementText`, placed at
    `getTargetRanges()`), and the green Paste button, whose press took the
    focus -- the editor now keeps its whole selection when it loses focus
    (`_savedSel`, beside `_savedCaretPos`). One editor, every way in: the song
    form's, Add Song's, and the Songbook's Edit, which borrows it.
    `tools/editor-paste-list-drag-harness.js` runs the reading, the tidy, the
    placing and the line looks over a small DOM with text nodes.

176. **The Songbook's Song List is dragged by pointer events: a mouse at once,
    a finger after a hold.** From the operator (2026-12-15), on the Song
    List: "drag & hold reorder". It was the browser's own drag
    (`draggable`), which a phone does not have -- a finger on a song only
    ever scrolled, and the phone list's only way was Reorder's arrows (kept).
    Rows carry `data-sbm-ld` (not while ticking a medley, in Reorder, or a
    blank page); `_sbmLDBind` binds each list after every `_sbmRender`. A
    mouse lifts a song after 6px; a finger or pen holds `_SBM_LD_HOLD`
    (360ms) first, and moving 10px before that is a scroll and is let go. A
    lifted song is a copy following the finger (`.sbm-ld-ghost`, on
    `<body>`), the row it came from dimmed, a teal line before or after the
    row it would take the place of -- after it going down, before it going
    up, as `_woDropInSeq` moves it -- red on a song in another section, which
    refuses with the arrows' own toast (`_sbmSameSection`). The list scrolls
    at its top and foot (`_sbmLDEdge`, the nearest scrolling box, above a
    phone's keyboard). The drop is `_sbReorderSongs` (a medley moves as one,
    one Builder Undo); Escape or a cancelled pointer changes nothing. The page
    does not scroll under a lifted song because each list has a BLOCKING
    `touchmove` listener of its own, bound before any touch starts (gotcha
    85's reason) -- never the whole songbook, whose words scroll freely. No
    redraw lands while a song is held (`_sbmRender` waits), and the click a
    drag ends in is swallowed. `tools/editor-paste-list-drag-harness.js`
    section 6.

177. **A drawing on a song's standard version is its songbook's; a named
    version's is every songbook's that chooses it.** From the operator
    (2026-12-15), on the 24 Dec songbook showing a "2x" and a crossed-out
    verse 3 that Patrina drew for 25 Dec: "These arrangements and the
    annotations are tailored to that songbook, it shouldn't be in another
    songbook unless the user has consciously opted those versions by
    selecting a pre-save version from other songbooks". `song_marks` was keyed
    by song and version only (gotcha 46), so every songbook singing Standard
    showed every Standard drawing.
    - **`song_marks.book`** (`migrations/2026-12-16_song_marks_book.sql`):
      the songbook a drawing was drawn in -- a service's order id, or a
      standalone songbook's pseudo-order (`standalone_<id>`, gotcha 15);
      `_sbmBookNow()` answers it for the songbook in front. Probed with the
      drawings (`_sbmBookOk`); until the column exists nothing changes.
    - **One filter** (`_sbVerMarks(marks, versionId, book)`, under every
      `_sbmMarksOf`): on STANDARD, the drawings of `book` (the songbook in
      front when not given) and those with no book; on a NAMED version, all of
      its drawings, whatever their book -- choosing a version is the opting
      in. Two copies of a song in one service still share their Standard
      drawings (gotcha 55): they are one songbook.
    - **Opting in to another songbook's way**: Use on an earlier service's
      copy in the Versions sheet (`sbArrCopy`) copies that songbook's
      Standard drawings into this one (`_sbArrBringMarks`: whose each is and
      who it is for kept; never onto a copy singing a named version, never
      from itself), and its Undo deletes exactly those copies
      (`_sbArrDropMarks`). An earlier copy opened read-only shows, and the
      sheet counts, the drawings of ITS songbook (`temp.__book`,
      `drawN(vid, book)`).
    - **The drawings from before** were filed by the migration (2026-12-16,
      144 strokes): "O Come All Ye Faithful"'s with 25 Dec and "O Holy
      Night"'s (drawn on its choir score) with LHC Caroling 2026, as the
      operator chose; every other Standard drawing with the one songbook that
      sings the song there. Drawings on named versions (16) and on a song in
      no songbook ("It Came Upon A Midnight Clear", 38) keep no book and show
      wherever the song is sung on that version, as before.
    `tools/drawings-per-songbook-harness.js` runs the filter, the copy and
    its Undo against stand-ins, and holds the migration.

178. **The builder's front page: 3px smaller, its overview's parts moved,
    added to and opened in a window of their own.** From the operator
    (2026-12-16), the 24 Dec builder with "Drag to reorder", "Add", "Double
    tap to open" and "Song editor" written over its overview: "make all the
    spaces and fonts smaller by 3px so that more content can be seen", drag
    the subsections of each section, add more into the sections, and a
    double-tap opening "the editor for that section ... in a more focused
    window ... save or cancel", for songs too -- "copy and paste from online
    the chords, lyrics or chords and lyrics ... edit the arrangement".
    - **3px smaller.** Every font and space of the page's own sheet
      (`lbw-doc-look-css`): the words 15px on a 22.3px lead (were the
      export's 18 / 25.3), a section's heading 19.7px, a part's name 16.3px,
      its kind 9.7px, the margins 61 / 82 / 53px, between sections 13 / 5px,
      a paragraph's gap 5px; a phone's sizes too. A page with a design reads
      each size as `calc(var(--ld-<x>-s) - 3px)`, so the design's choices
      shrink with it. The outline beside the page: rows 31px tall and 12px
      (14 less 2, kept legible). The exports (PDF, Word, the Liturgy Book)
      are NOT smaller: the builder no longer measures as the PDF does, by
      the operator's choice.
    - **The overview's row** is a `<div class="lbw-ov-row">` now, not one
      button: its number and name are the button that goes to the section
      (`.lbw-ov-go`, `ov-go`), and each part is a line of its own
      (`_lbdOvPartHtml`: `data-ov-part` = 'song:<entry id>' / 'item:<id>',
      the export model's `id` and `type`). A part's single tap marks it
      (`is-picked`; the first time on a device a tap left single says what
      a part can do); two within 400ms and 32px open it (`_lbdOvPartTap` ->
      `lbdEditPart`). Single taps never jump the page: the second tap would
      land somewhere else. Enter on a part reached by Tab opens it too.
    - **A part's grip** (`data-grip="ovp"`, not a reading in its template
      slot -- `p.slot` -- which keeps its slot's place, gotcha 121) drags it
      among the parts of the row under the pointer, its own section's or
      another's (`_lbdOvpDown` / `_lbdOvpMove` / `_lbdOvpPlace` /
      `_lbdOvpEnd`; the held line `pointer-events: none`, so
      `elementFromPoint` finds what is under it). The drop is the page's own
      move (`_lbdOvpDrop`): within the section `_lbdElMoveMixed` (its one
      order, gotcha 154), into another `_lbdElSongAcross` for a song (its
      medley with it) or `_lbdElItemAcross` for any other part -- one Undo,
      refusals as on the page. The overview leaves out a text part with no
      words, so the keys it shows are laid over the section's whole order
      (`_lbdOvpRefs` over `_lbdOvpMerge`, pure): a part it did not show keeps
      its place. Nothing redraws under a held part (`lbdRender`,
      `_lbdOvSoon`); Escape lets it go; its click is swallowed.
    - **A + on every row** (`ov-add`, `.lbw-ov-add`: the page's right
      margin on a desk, under the bin on a phone) opens the Insert menu (a
      phone its sheet) for that section with the cursor let go, so what is
      added goes last there (`_lbdMixAdd`). The + on the line between rows
      still adds a SECTION.
    - **The window** (`#lbdFocus`, `.lbf`, z-index 3550 -- over the builder,
      its sheets and the Liturgy Book; under the lent Lyrics editor, 20000,
      and the questions). `lbdEditPart(key)` opens it from the overview and
      from the page's double-tap (`_lbdDoubleTap`, which opened the Songbook
      or All Slides until now; both are a button away). Nothing changes
      until Save (Ctrl+S): Cancel, Escape, the X or a tap outside with
      changes asks first (`lhcAskToast`, Discard / Keep editing). It counts
      as a dialog for the builder's own keys (`_lbdModalOpen`). On a phone
      it is the whole screen, its buttons on one line, and it does not
      focus a field by itself (the keyboard would cover it).
    - **A liturgy, prayer, reading or text part**: its name and its slides,
      a box each; Shift/Ctrl+Enter or Split here cuts a slide at the cursor
      (`_lbfSplitAt`), Backspace at a slide's start joins it to the one
      before (`_lbfJoinAt`), + Slide and the bin add and take one out.
      Saved by All Slides' own rule (`_lbdAsPut` in one `_lbdChange`): a
      slide left as it was keeps its formatting and background, a changed
      one is plain words with its place's background; empty slides between
      are dropped; a text part's second slide is a text part of its own.
      A reading's name is its reference: a new one is looked up and put on
      the Roster first (`lbdSetReading`, gotcha 143) and the words typed in
      the window go -- the window says so as the reference is typed.
    - **A song**: this service's copy (never the library song -- "Changes
      are for this service only"), in the key sung (`_woLibSongWords`, the
      Songbook editor's view), with how it reads beside it
      (`formatLyricsWithHighlights`). A paste of more than a line is tidied
      by the Add Song form's own `lhcPasteSong` and goes in place of
      everything when the box is empty or all of it is chosen, else at the
      cursor (`_lbfPastePlan`, pure); the note says what was tidied, offers
      Paste exactly as copied, and -- when the page names another key than
      the one sung (`_lbfKeySteps`, the short way) -- Move the chords to it
      (`_sbLyrShown`). Paste a song reads the clipboard where the browser
      lets it, else chooses everything for Ctrl+V. **Arrangement** lists
      the song's labelled sections as the LCD rail reads them
      (`_lcdLyricBlocks`, gotcha 170) -- moved by arrows or a drag, repeated
      straight after (`_lbfArrRepeat`), taken out -- chords travelling with
      their words. The window keeps its own Undo (typing once it stops, a
      paste or an arrangement change at once); Full editor lends the Lyrics
      & Chords editor (`lhcLyricsLend`, its save handed back here). Save is
      the Songbook editor's: the song held while the window is open
      (`_sbEditClaim`, let go on close), refused when the stored words
      changed since it opened or another device holds the song, section
      names made brackets (`lhcNormaliseSectionTags`), put back into the
      copy's own key (`_woLibSongBack`) and written by `_sbSetCopyWords`
      inside one `_lbdChange` -- its LCD slides split again when the
      projected words changed, and the Builder's Undo takes the words back
      (gotcha 133).
    - **A bin on every part** (the operator, 2026-12-16, both overviews
      marked "Delete": "I want to be able to delete, reorder from both inside
      the liturgy book and the builder"): the Builder's overview
      (`.lbw-ovp-del`, `data-act="ovp-del"`, inside its part at the right
      end) and the Liturgy Book's contents (`.lb2-idx-pdel`, at the line's
      right end; not while the book is read only). Both go through
      `_lbdRemovePartKey(key, secId)`: a song by `lbdUnplaceSong` (a copy
      sung in another section stays), anything else by `lbdRemoveItem` --
      the part menus' own Remove, one step, Undo on the toast, its kind
      noted as taken out (gotcha 122), no question first. **The bin carries
      no `data-ov-part`**: `_lbdOvpShown` lists a section's parts by that
      attribute, and a bin with it counted every part twice in the drag. A
      click on the bin is not a tap on its part (`!t.closest('[data-act]')`
      in `_lbdOnClick`); the book's handler takes the bin before the line's
      own click (`_lb2ItemClick`). Grips and bins are faint at rest on a
      desk (the screenshots showed neither: they were hover only), the book's
      faint rule inside `@media (hover: hover)` so a touch screen's 0.8 still
      wins.
    - **Every removal asks; its Undo stays ten seconds, with an x** (the
      operator, 2026-12-16: "When deleting, always ask the user whether to
      confirm. After confirm deleting, give the user 10 seconds or so to
      undo ... hit the x button on the top right hand corner of the banner
      to close it"). The asking is INSIDE `lbdRemoveSection`, `lbdUnplaceSong`
      and `lbdRemoveItem` (`_lbdAskRemove`: `lhcAskDelete`, Remove / Keep it;
      an empty section is asked about too), so the page's menus, both bins and
      a swipe all ask. What is removed is checked again after the answer (the
      item may have gone meanwhile). The banner is `_lbdRemovedToast`:
      `showToast(..., { action: 'Undo', duration: 10000, close: true })`.
      `showToast` takes `opts.close` (a `.toast-close-btn` at its top right,
      `has-close` for its room) and its bar now drains over the toast's own
      duration, not always 3.5s. After it, Undo is the Builder's or the book's
      own button. In the book's real full screen the question and the banner
      are moved inside it (`_lbdFsAdopt`; the banner goes back to `<body>`
      when full screen ends), or they would be drawn where nobody sees them.
      **The read-only preview hides every toast**
      (`html.sbm-preview #toastNotification`): to see one there, inject a
      style that shows it.
    - **A title held drags it; held and swiped left removes it** (the same
      day, on the overview with "Drag" and "swipe left to remove" drawn on
      it). One engine for the Builder's overview (a section's `.lbw-ov-go`, a
      part's `[data-ov-part]`, `_lbdOvHold`, from `_lbdOnPointerDown`) and the
      book's contents (a section's `td.lb2-idx-left`, a part's line,
      `_lb2TitleHold`, from `_lb2OnDown`; not while the book is read only or
      a name is typed). `_ovHSDown`: a mouse moves at once; a finger holds
      `_OVHS_HOLD_MS` (380) first -- one that moves 10px before then is
      scrolling, and is let go. Held, the first move past 8px decides
      (`_ovHSMode`, pure): left and mostly sideways (|dx| > 1.3|dy|) is a
      swipe, anything else is the drag the row's GRIP starts, handed the
      press's own place (`_lbdOvpDown` / `_lbdOvDown` / `_lb2PDown` /
      `_lb2DragStart`, then their move) -- one drag system, not two; a part
      with no grip (a reading in its template slot) is only swiped. A swipe
      slides the row (the book's by the finger's pixels over its CSS zoom)
      and fills the room it leaves with red (`.lhc-swipe-back`, inside the
      row, or a book section's last cell, at `right: -px`); past its mark
      (`_ovHSMark`: 30% of the row, 72-160px on the screen) it goes deep red,
      and let go there it calls the row's own remove, which asks. Short of it
      the row slides back. The page does not scroll under a held title
      because each list carries a BLOCKING touchmove listener bound before
      any touch (`_ovHSTouchMove`: the overview's `ol` in `_lbdBindHeads`,
      the book's `.ldoc-ovt` after each draw), which also covers the drags
      handed on; a long press gives no phone menu (`_ovHSNoMenu`) or
      selection (`-webkit-touch-callout`, `user-select` on the titles). The
      click a swipe or a drag ends in is swallowed -- **only a click on the
      list** (`_ovHSEatClick`): the question comes up at once, and a quick tap
      on its Keep it was swallowed as the swipe's click, leaving the dialog
      open over everything.
    - **A drag that moves something offers its Undo the same way** (the
      operator, 2026-12-16: "When the user drags to reorder subsections,
      please also ask the user if they would want to undo the change ...
      But if another change happens then that banner will disappear
      immediately and the undo will apply for the latest action only. Do the
      same for the liturgy book too"). One banner, `_lbdUndoBanner` (the
      removals' too): "“Silent Night” moved. Undo if it went to the wrong
      place." Sections by `_lbdSecMoved` (the overview's, the page's and the
      book's drags: `_lbdOvEnd`, `_lbdDragEnd`, `_lb2DragEnd`); a part in its
      own section by `_lbdPartMoved` (`_lbdOvpDrop`, `_lbdElEnd`,
      `_lb2PEnd`); a part into another section by `_lbdElSongAcross` /
      `_lbdElItemAcross` themselves (their six-second toast went). **Every new
      undo step takes the banner away first** (`_lbdBannerGone`, the first
      line of `_lbdPushUndo`, which `_lbdChange` and a run of typing both go
      through), so the banner on screen is always for the latest change --
      but only a toast whose action is `lbdUndo` (`window.showToast._actionCb`),
      never another toast. Moves from a menu or the service page's outline
      show no banner. The book's contents: + Add 2px smaller (padding 4px
      10px), a part's bin 1px bigger (25 x 23, its icon +1px).
    - **Select, then swipe; a drag in focus** (the operator, 2026-12-16:
      "the swipe left to delete doesn't really seem to work. I want the user
      to be able to select the item of their choice and then it will be
      actionable, and the user just have to swipe from right to left", and
      the dragged item "focused and highlighted while everything else is the
      dimmed background to see the guide rails on where the selected item is
      landing"). The swipe needed a held finger first, and the titles gave
      sideways moves to the browser, so a swipe on a phone was a scroll. Now
      a finger's FIRST TAP selects a title (`_ovSelect`: one at a time, gold,
      `is-ovsel` -- a part's `is-picked` too; a hold selects as well): in the
      overview a section's name (`ov-go`, the next tap goes to it) and a part
      (`_lbdOvPartTap`, the next opens it), in the book a part's line
      (`_lb2ItemClick`, the next goes to its page) and a section's number or
      name (`_lb2OnClick`). A mouse goes at once, as before (`_ovPtr`, the
      pointer type, noted first in `_lbdOnPointerDown` and `_lb2OnDown`).
      The first time each is selected on a device a toast says what it can
      do (`_ovSelHint`). A SELECTED title swipes left with no hold
      (`_ovHSMode`'s `ready`), and the page does not scroll under it
      (`_ovHSTouchMove` cancels while the mode is 'swipe'); the titles are
      `touch-action: pan-y pinch-zoom`, so up and down are still the page's.
      An unselected title swiped is a scroll, let go. **While a title is
      dragged** (`_ovFocus`, every drag of the overview and the book's
      contents), `html.lhc-ovfocus` dims the rest of the page to 22% and the
      list's other rows to 42%; the list (`is-ovfocus`) draws a dotted gold
      rail between its rows; the one held is white with a gold edge above
      and below and a "Lands here" tag; the row a part is in now
      (`_ovHome`) stays lit as it moves.
    `tools/builder-front-page-harness.js` checks it (179 checks, running the
    rows, the merge, the drop, the taps, the window's saves, the paste, the
    key, the arrangement, both bins' clicks, the asking and the banner, the
    hold, the swipe, the drag handed on, the banner after a drag, the
    selection, the swipe once selected and the drag's focus), with 89
    mutation cases; `builder-section-drag`, `library-follow` and
    `liturgy-book-doc` run the drags' banners.

179. **Choir parts are a songbook's own; every songbook opens a song in Words
    unless it has set up parts of its own.** From the operator (2026-12-15):
    "for the choir parts, that is specific to a songbook, it's not to be added
    into the main song through the song finder page. It's not to replace or
    trump the chords and lyrics, which is the primary view for all songs.
    Choir parts are rare and usually kept for performances like caroling and
    presentation. So show the 'Words' view first unless any of the user
    creates a choir part from the songbook, then the choir part becomes
    primary but only for that songbook." Parts were kept against the song
    (gotcha 9), so Silent Night and O Holy Night, set up for Caroling, opened
    in Choir in the 24 Dec service as well (gotcha 16's default).
    - **`song_voice_lines.book`** (`migrations/2026-12-16_song_voice_lines_book.sql`):
      the songbook a line is in -- a service's order id, or a standalone
      songbook's pseudo-order. No book: an arrangement kept with the song
      from before, shown in no songbook and offered as a starting point. The
      migration filed Silent Night and O Holy Night with LHC Caroling 2026 (the
      operator's choice), every other song's parts with the one songbook that
      sings it, and left "It Came Upon A Midnight Clear" (in no songbook) with
      the song.
    - **`SBQ_VOICE_LINES` keeps to a songbook**: `forSong(song, book)`,
      `replaceAll(song, lines, book)` and `addLine(song, row, book)`, `book`
      the songbook in front when not given (`bookNow()`, from
      `window.lhcChoirBook` = WO's `_sbChoirBook`); `_scope` keeps a query to
      it, none to the song's own. A write reads, deletes and writes only that
      songbook's lines, follows only their takes, and leaves `voice_layout`
      'two-part' while ANY songbook has parts. `songsIn(book)` lists the songs
      with parts in one; `startsFor(song, book)` the parts anywhere else. The
      column is probed once (`bookSupport`); until it exists everything reads
      as before.
    - **The songbook asks per songbook** (`_sbSongHasChoir`): the songs with
      parts here (`_sbChoirHere`, read once a songbook, null meanwhile, so a
      song is Words until it is known to have parts -- then drawn again), and
      the lines held for the last songbook let go when another is opened
      (`_sbVoiceLines` was keyed by song alone). `_sbChoirView` defaults to
      Choir only for such a song; Book Mode, print, the Liturgy Book and the
      live check (`_scope`) ask the same.
    - **Set up choir parts** (`sbmChoirStart`) offers, when there is any, the
      parts another songbook has -- or the song's own from before -- as a
      start, by its name (`_sbChoirBookNames`), beside "The words"
      (`sbmChoirStartFrom`). A start is COPIED (`_sbmChoirSetUp(c, from)`),
      then this songbook's own; only the song in front takes it, the rest of a
      medley starts from its words.
    - **The song library has no Choir tab** and no Add / Remove choir parts
      (`lyricsPreviewChoirBtn`, `lyricsPreviewChoirEditBtn` hidden, its lines
      not read): a library song is its chords and lyrics.
    `tools/choir-parts-per-songbook-harness.js` runs the module against a
    stand-in database, the songbook's answer and Set up's start.

180. **A songbook chosen from the Songbooks box closes it; what opens from
    the box shows above it.** From the operator (2026-12-16), on a phone with
    the box still over the songbook it had opened: "Once a user selects a
    songbook, that box form should automatically close and show the opened
    songbook". The box (`#sfSongbooksModal`, gotcha 157) is z-index 10006 and
    the songbook 2200, so it stayed over every songbook opened from it -- on a
    desk too -- and over the playlist player (9900); users who open songbooks
    from Home's chips never saw it. `sfSongbooksChosen()` closes it only when
    it is open: the row and its Open button (`openSongbookFromOrder`,
    `openStandaloneSongbook`), the playlist once there is something to play,
    and the songbook itself as it is shown (`openSongbook`,
    `_openSongbookModal`), after the book is remembered, so it joins the
    lately-opened chips (`window.sfRecentBooksRedraw`). What opens FROM the
    box sat under it as well: Add Songs (10000), New songbook and Rename
    (`customPrompt`, 10001) and the delete confirm (`customConfirm`, 10001).
    While the box is open the page carries `body.sf-sb-open`, which lifts those
    three to 10008; nothing else changes. Escape under Add Songs is Add
    Songs': the box's own handler stands down while `#addSongsModalOverlay` is
    there. `tools/songbooks-box-closes-harness.js` checks it.

181. **Nothing saves "empty" over saved material: a read that failed, or
    never happened, is never taken for "nothing".** From the operator
    (2026-12-16), after the 25 Dec liturgy was emptied and restored from the
    change log (gotcha 169): "make sure the whole deleting out of nowhere
    never happens again. Make sure over LCD, Liturgy library, Songbook
    doesn't ever override saved material with empty." A sweep of every write
    found the same shape in a dozen places; each now refuses, merges, or
    writes only what changed here. `tools/never-save-empty-harness.js` runs
    them against a stand-in database that fails on cue.
    - **Orders.** `SBQ._tplWithStored`: a stored template that could not be
      read is left OUT of the save (`delete row.template`, `skipped`) -- it was
      written whole, and the local copy could be `{}`. Song Finder's Add to
      order (`addSongToOrderFromFinder`) saves the order as `loadOrder` read
      it, template and inbox: it saved the orders LIST entry, which is read
      without `template`, and on an order opened earlier in the session the
      merge took every missing key for "taken out here" -- sections,
      backgrounds, liturgy, deck. An update never writes a blank title, kind,
      date, made-date or maker (`!_isNewOrder` deletes those keys; every
      editor save blanked `created_by`). A count of the stored items that
      could not be read deletes none (`__itemsPreserved: -1`).
    - **Liturgy Library.** The folders were DELETED WHOLE and written back from
      memory -- empty after a failed read -- on any folder change, even
      expanding one; the items were written back whole on any change, putting
      back other devices' edits. Both now compare with what this device last
      read or wrote (`_litFolderSnap`, `_litItemSnap`, id -> row JSON,
      `last_modified` left out): only changed rows are written, only ids
      removed here deleted (`SBQ_LITURGY.saveFolders(obj, snap)`,
      `_litItemsChanged`); null (never read) deletes nothing. Occasion data
      (planning notes, team, guide, folders) was upserted whole from
      localStorage, which on a new device or after a failed cloud read is the
      defaults: `_occSaveMerged` reads what is stored, merges three ways with
      what this device last read (`_occCloudBase`, `_occMerge`, pure:
      changed here wins, changed there is kept, no base -> an empty value
      never replaces a stored one and lists by id are joined), writes the
      merge, and writes nothing when the read fails (tried 3 more times).
      Deleting a duplicated item keeps the file while the copy uses it.
    - **Songbook.** A standalone songbook whose order read failed (not
      "Order not found": its row is made lazily), or whose list came from the
      device's fallback, opens but holds every save (`_sbStandaloneUnread`,
      `_sbStandaloneHeld`: the template, the full save, the songs' quick save)
      with a toast saying to reopen it. The projection's settings are pushed
      only once the stored ones were read (`_sbProjHydratedFor`): `draft_deck:
      {}` went over the stored draft. `_sbDsFresh` rejects when the fresh read
      of `display_style` fails -- the cache was written back whole, over chord
      cards, the cover, choir chords. Choir lines: `forSong(song, book,
      strict)` rejects on a failed read and `_sbVoiceWrite`'s checks use it
      (a failed read passed "has no parts"); `_replaceIn` reads the lines and
      takes or stops, INSERTS the new lines, moves the takes, and only then
      deletes the old lines by id -- it deleted first, so an insert that failed
      lost the arrangement.
    - **Prayer of the Day.** Use reads the date's prayer strictly
      (`SBQ_PRAYERS.get(key, { strict: true })`, `getRange(.., strict)`); a
      failed read is recorded `unknown` on the order and Remove leaves the
      prayer (`_spUnusePlan`'s `prayUnknown`) -- it recorded "none" and Remove
      deleted the prayer that was there.
    Left as they were, by size: a stale tab still writes its order's title
    and date over a newer rename (not empty), the full `syncItems` writes a
    song's `slides` whole, and `_deleteUnreferencedUploads` does not read the
    newer tables (service_liturgies, order_logs, plans, memories).

182. **A chord chart drawn in segments is pasted as chord over words.** From
    the operator (2026-12-16), pasting a song from worshiptogether.com into the
    Lyrics & Chords editor on a phone: every chord came on a line of its own
    over a chunk of words ("O / Eb / come, all ye / Bbsus / faithful"). That
    site draws a line as segments -- `.chord-pro-line > .chord-pro-segment >
    .chord-pro-note + .chord-pro-lyric` -- and a copy gives one segment a
    line. Measured on the site, desk and a 375px frame alike: a line of spaces
    starts a line with no chord at its start, a chord AFTER A SPACE starts a
    line on that chord, every other chord comes before its chunk.
    `lhcChartFromHtml(html)` rebuilds it exactly from the copied HTML (the
    editor's paste, the Add Song box and the Builder's song form read it
    first); `lhcChartFromSegments(text)` from the plain text by its shape
    (six lone chords at least, 60% of the chord lines, chunks of 24 letters
    at most on average), run first by both tidiers -- `_lyrPasteTidy` and
    `lhcPasteSong` -- so the Paste button and a phone keyboard's paste get it
    too. Anything else is returned untouched. The plain text is read by a
    state machine, never by what a line looks like: the line after a line of
    spaces is words whatever it is ("Em" of "Em-manuel" is not a chord).
    `_lhcSegRow` puts each chord over its chunk's first letter; one that would
    touch the chord before moves right, and the words are padded to meet it
    only at a word's end, never inside a word. A heading is a one-chunk line
    with no chord and comes out as itself; the tidy brackets it (gotcha 123).
    `tools/paste-chord-chart-harness.js` checks it on public-domain hymns set
    out in that shape -- never the site's own songs.

183. **A file or a link attached to a song opens where the words are.**
    From the operator (2026-12-16), on the Songbook's Attached Resources:
    open them "in the songbook area where the chords and lyrics are shown ...
    instead of opening a new tab and moving away from the app". A row opened
    a sheet from the foot of the screen, a PDF a reader over the whole screen.
    - **The viewer is a layer over the song's column** (`#sbmView`,
      `_sbmViewOpen`): from under the top bar (a desk) or the top (a phone)
      to the foot of the screen, the song list beside it and the tiles held
      over a paper strip at its foot. Its bar: **Words** (back to the song),
      the name, its kind and site, Show everyone, Open in a new tab. Opened by
      a row of Attached Resources (`sbmOpenResource`), the YouTube tile, and a
      link somebody shows everyone (`_sbmShowLink`, gotcha 173) -- never over
      a projecting screen, which still gets the toast. Where there is no
      songbook window, the sheet as before.
    - **It is on `#songbookLiveModal`, NOT inside `#sbmRoot`.** The song view
      redraws itself (twice in 20 seconds measured, with nobody touching it),
      and a frame taken out of the page and put back reloads: a video would
      start again. Show everyone from inside does not open it again for the
      same reason.
    - **The tiles are held at the foot while it is open**
      (`#songbookLiveModal.sbm-viewing` makes `.sbv-tiles` fixed, at
      `--sbmv-l` / `--sbmv-w`, z-index 31 over the layer's 30): left sticky,
      they sit higher once a song is scrolled to its end, and the layer would
      follow them up. Where they go is measured, not assumed
      (`_sbmViewEdge`): how far past the column they reach is read once, before
      they are held -- 2px on a phone, 0 on a desk. The column is the song
      stack's CONTENT box (`_sbmViewCol`): a phone pads it 14px. Placed again
      every 400ms and on resize, so a folded song list is followed.
    - **What can be shown inside a page is `_sbmLinkView`'s decision**
      (gotcha 172): YouTube in its own player (`playsinline`, or an iPhone
      takes it full screen), a picture as a picture, a Google or Office
      document through Google's viewer, a PDF in the score reader drawn into
      the layer (`sbmOpenPdf(r, { into })`: no title bar of its own, no
      Escape of its own; one pdf.js cannot open becomes a frame in the
      layer). Anything else -- worshiptogether.com, Ultimate Guitar -- says
      plainly that the site does not allow it, with Open in a new tab.
      Its subtitle never shows our own storage's address.
    - **What closes it**: Words, Escape (unless a sheet is over it: Escape is
      the sheet's), another song (`sbmSelectSong`), closing the songbook, and
      any other press in the song view (`_sbmViewAway`, a capture listener):
      Edit, Draw, the pager, the top bar's buttons. Files / Links and YouTube
      open their thing IN it instead.
    `tools/songbook-link-view-harness.js` checks it (61 checks, running the
    placing, the bar, what goes in it, what closes it and the three ways in
    against stand-ins), with 14 mutation cases.

184. **A practice take is its songbook's; Practice Tracks is the songbook's
    playlist; WhatsApp gets one short link.** From the operator (2026-12-16),
    a WhatsApp screenshot with the long `/p/<book>~<takes>` link circled
    ("Shorter link") and a drawing of Practice Tracks -- songs numbered, each
    opening and closing, its recordings each ticked, played, stopped and
    deleted, and "Play All -- Play only ticked selected recordings (By default
    select all)" -- for "hearing in the car through bluetooth ... in a loop";
    and: "The First Noel in the 24 Dec service can also see the Christmas
    Luncheon recording of the First Noel. They should be separated." Asked,
    they chose: the link opens the whole songbook; the takes from before
    songbooks were noted filed with LHC Caroling 2026; a version used from
    another songbook copying its recordings in.
    - **A take is the songbook's it was recorded in**: `song_recordings.order_id`
      (a service's order id, or `standalone_<sb id>`), written by every
      recorder since 2026-11-08 (gotcha 72). Every reader keeps to the songbook
      in front: `_sbmLoadRecs` and `_sbmPlLoad` (`_sbmBookNow`), the line and
      section recorder (`lhcVoiceRec.load` over `R.orderId`, its stores let go
      by `_bookFresh` when the songbook changes, `loaded()` false for another
      songbook, a late read for the old one not taken), the Record sheet's
      list (`sbLoadRecordings`), and a take waiting on the device
      (`lhcTakeWait.rows(song, book)`). `_sbmRecs` holds ONE songbook's
      (`_sbmRecsBook`, `_sbmRecsScope` lets it go). The Versions sheet still
      reads every songbook's -- it counts what each earlier service recorded --
      into a store of its own, `_sbEvAll`, never `_sbmRecs`.
      `migrations/2026-12-16_song_recordings_per_songbook.sql` files the 18
      takes with no songbook (17 of Make Room, 1 of Joy to the World, before
      2026-11-08) with LHC Caroling 2026 and indexes `order_id`. Until it is
      run those 18 show in no songbook.
    - **A version used brings its recordings** (`_sbArrBringTakes`): Use on
      an earlier service's copy (`sbArrCopy`), or a saved version whose
      `made_from` is a service (`sbVerUse`), copies that songbook's takes of
      the song as rows of THIS songbook naming the SAME files, `created_at`
      kept (`_sbArrTakeCopies`, pure: a file the songbook has already is not
      brought twice). A line take goes to this songbook's line of the same
      section, part and words (`_sbArrLineMap`; choir parts are a songbook's,
      gotcha 179), or is left behind and the toast says how many. Undo deletes
      the rows only (`_sbArrDropTakes`).
    - **So a file may be named by several rows, and is removed only when none
      does** (`window.lhcRecFileFree`, before `lhcVoiceRec`: the row first,
      then a read of `storage_path`; a read that fails keeps the file). Every
      delete goes through it -- Practice Tracks (`_sbmRecDeleteNow`), a line's
      takes (`lhcVoiceRec`), the Record sheet (`_sbDeleteRecordingNow`, which
      deleted row and file AT ONCE before) -- and so does a take moved to
      another slot (`sbmRecMoveTo`), which re-uploads under a new path.
    - **Practice Tracks** (`sbmPractice`, the Playback tile) is the songbook's:
      named for it, every song's takes read at once (`_sbmPlLoad`), the songs in
      sung order, once each, numbered as the song list numbers them
      (`_sbmPlGroups`), each opening and closing (`_sbmPlSongHtml`; the song in
      front open to start, `_sbmPlIsOpen`), its takes oldest first then those
      waiting to upload. A take's row (`_sbmRecRowHtml`): its tick, the name
      (tap to rename), who and when, the length; Play, Stop, Delete, and ⋮ --
      WhatsApp and the cutter moved into the menu (`sbmRecMenu`); a phone keeps
      the four buttons beside the name, its length under it, a line of their own
      only under 360px. Each open song has its own Record a take / Record video
      / Import audio / Import video (`sbmPlAdd`: it becomes the song in front,
      since the recorders record the song in front). The part chips went.
    - **The playlist** is the ticked takes in the page's order (`_sbmPlOrder`).
      Ticks are this device's, kept per songbook as the UNTICKED ids
      (`lhc_sbm_pl_off:<book>`), so a new take starts ticked; a song's tick
      ticks all of it, or none when all were. **Play all** starts at the first
      ticked; each take ending goes on to the next ticked (`_sbmPlEnded` over
      `_sbmPlStep`, pure); **Repeat** off / all / one (`lhc_sbm_pl_loop`, all to
      start) -- all goes round, the only ticked take round to itself; one plays
      it again. A take's own play plays it alone, unless the playlist is
      playing and it is ticked -- then the playlist carries on from it. Next and
      back go through the ticked takes; back, past 3 seconds, is the take's
      start. **Stop** rewinds and ends the playlist. A file that fails is passed
      over, not round a list where none will play (`errs`).
    - **One audio element plays every sound take** (`_sbmPlEl`), and a video in
      the playlist (heard, not seen): a phone with its screen locked plays on
      through the same element, where a new one waits for a tap. Its events are
      wired once (`_sbmWire`) and answer the take it holds now (`audio.__p`,
      only while it is `_sbmPlayer`). A video played by itself keeps a video
      element of its own. The lock screen and a car's buttons reach it through
      the **Media Session** (`_sbmMs`: the take, its song, the songbook; play,
      pause, stop, next, back, seeking), told on every `_sbmPaintPlayer` --
      before its box check, so with the page shut too -- and let go when the
      page closes. Closing Practice Tracks still stops the sound.
    - **WhatsApp**: `_sbTracksMessage` is the songbook, one link, and the songs
      with recordings in sung order with how many each -- no take's link (LHC
      Caroling 2026's 21 recordings are six lines). The link
      is `/p/<book>` (`lhcTrackLink.bookUrl`; `parse` takes a `p` with no
      takes), read as `?sb=<book>&sbPlay=all`: Practice Tracks opens with
      every recording ticked and Play all pulsing (`_sbmOpenTracksPlaylist`); a
      first-version link with take codes still opens, those ticked. The server
      (`trackLinks.ts`) reads `/p/<book>` too: `bookOrderId`, the book's takes
      by `order_id`, its songs in sung order by `loadTarget(..., { lite })`
      (`songsOf`, pure), and the picture lists songs, not takes. Share sends
      from the tap when the takes are read; otherwise a sheet with its own Send
      (a window opened after a wait is blocked). One take is still shared from
      its menu (`/t/`).
    `tools/practice-tracks-playlist-harness.js` checks it (79 checks, the
    songbook filters, the playlist, the element, the Media Session, Use's copy
    and the file guard run against stand-ins), with 41 mutation cases;
    `tools/practice-video-playlist-harness.js` the message, links and server.

185. **A songbook phone sends only what it changed, and an older copy never
    wins.** From the operator (2026-12-16): "when a user is editing something,
    but another user exits (which initiates the save) will that nullify the
    input of the other user?" The full save on leaving was already careful
    (only rows this device changed, by fingerprint; nothing deleted it never
    read; the template merged key by key). The Songbook's LIVE layer was not:
    every change sent the whole state of every song -- `sbBroadcastPatch` to
    the other phones, `sbBroadcastChange` to this browser's tabs, the typing
    broadcast, and two seconds later `SBQ.syncItems` into the database -- and
    nothing asked whether this phone's copy was the older one. A phone woken
    from sleep, on weak Wi-Fi or just reconnected put back the links, files,
    key, notes, drawings and slides it last knew, over what somebody had added
    since, on songs its owner never touched; the others' screens took the old
    values too, and saved them.
    - **What this phone last knew was shared** is `_sbLive.base` (song id ->
      field -> value as text, `_sbLiveJson`: objects' keys sorted, gotcha 120),
      for the fields in `_SB_LIVE_FIELDS`. It is noted when the songbook opens
      (`sbStartFastSync`), connects (`sbStartRealtimeSync`) and renders
      (`_sbmRender`, and `renderSongbookLive` AFTER `_woSyncLibLinks`, so the
      library's own changes are not this phone's), for a song not seen before
      or whose OBJECT was replaced (`_sbLive.obj`: read again from the
      database). Noting never sends anything.
    - **Sent** (`_sbLiveSend`, the one send for all three channels): only the
      fields that differ from it (`_sbLiveTake` over `_sbLiveDiff`), as `{ id,
      field... }`, in a payload `{ v: 2, at, cid }` (`_edClientId`); each is
      then noted as shared and as PENDING (`_sbLive.pend`, the time taken).
      The "transposing" / "drawing" word comes from the fields touched
      (`_sbEditKindOf`).
    - **Written** (`sbAutoSave`'s quick save): every song's snapshot carries
      `__fields`, the quick-save fields (`_SB_LIVE_DB`) pending here
      (`_sbLiveDbSnaps`); `syncItems` merges ONLY those into a stored row, and
      writes a row not stored yet whole, as before (a standalone songbook's rows
      are made so). A snapshot with no `__fields` is merged whole. It answers
      `{ ok }` -- `{ ok: true, written: 0 }` when nothing differed, null when
      its read failed, `{ ok: false }` when refused -- and only an ok clears the
      pending fields (`_sbLiveWrote`); a full save that landed clears what was
      taken before it began (`_sbLiveSaved(_sbLiveMark)`, not on
      `itemsPreserved`). It writes the ROWS FIRST, then the order's
      `last_edited`: the other way round a poll could see the time move, read
      the rows before they landed, take the time as seen and keep the old
      values.
    - **Received** (`sbApplyBroadcast`): from another phone or tab only in the
      new shape (`v: 2`); an old copy of the app's every-song-whole news is
      left to the database checks, which follow within seconds. Both checks
      against the database (the 2-second poll and the one on waking) read rows
      through `_sbIncomingOf` and say `src: 'db'`. Each field goes through
      `_sbLiveVerdict` (pure): the same as shown -> 'same'; changed here and
      not yet sent -> 'keep'; pending here -> 'keep' against the database (this
      phone's save answers it), and against another phone 'take' only when
      that change is LATER (`at`; a tie by device id, so two phones whose
      changes crossed agree on the winner); otherwise 'take'. After the
      existing per-field apply, whatever the news MOVED here -- the words a
      version brings, `song.lyrics` from `customLyrics` -- is noted as shared
      (`_sbLiveAfter`), so it is never echoed back as this phone's change. The
      version block now leaves the words alone when the news carries none
      (`inc.richLyrics !== undefined`). The old guard on `p.key` went: a 0
      arriving for a copy never moved is the same as its snapshot's 0 and never
      reaches it.
    - **Not covered here, stated rather than discovered:** the FULL save still
      writes a changed row whole, so two phones changing the same song at once
      can still lose one field to the other there (field-by-field saving of
      rows is the next step); two people retyping the same line is last writer
      wins, as it always was (the words editor's lock covers that); and phones
      still running the old copy send and save as before until they reload.
    Measured in the read-only preview on the 20 Dec songbook (5 songs): a key
    change sent `{ transposeSteps }` for one song and the quick save tried one
    row; an every-song-whole patch with the old key changed nothing; a later
    v2 patch was taken, and nothing was sent back.
    `tools/songbook-live-changed-only-harness.js` runs two phones against one
    stand-in database and
    a channel that delivers only when told (58 checks: the asleep phone, a
    pending change against an older read, crossed changes, the old shape, the
    echo, the verdict, `syncItems`' fields and order, a full save, a song read
    again, the wiring), with 16 mutation cases.

186. **Two people in one order: the sections merge one by one, a part's row
    field by field, and an idle Builder takes the other's change in.** From
    the operator (2026-12-16): a user's edits in the Songbook and the Liturgy
    Builder "doesn't seem to stick. It reverts back to original", and
    sometimes doubled. The change log of the 20 Dec order showed why: from
    11:09 to 11:16 that morning (UTC+8) two people had it open in the Builder
    and saved in turn every 20-40 seconds. One added Holy Communion and
    Post-Communion; the other's next save took them out; four times over. A
    song's title went "GonTell" / "Go Tell" on alternate saves. Three causes,
    each fixed:
    - **The section list was ONE template key.** `_tplMerge` (gotcha 94) keeps
      a key this device did not change as stored, but a key BOTH devices had
      changed went to the last saver whole -- the other's sections out with
      it. Now such a key is put together by its shape (`SBQ._TPL_MERGE`,
      `_tplMergeValue`): `sectionLayout`, `medleys`, `docFloats` and `docPics`
      entry by entry by id (`_tplListMerge`: added on either side kept; taken
      out on one side gone, unless the other side CHANGED it since -- a change
      beats a removal (since gotcha 196, only a removal made HERE: one saved
      first by another device wins); an entry changed on both merged field by
      field, a field both changed by gotcha 196's rule; the order the one that moved -- this
      device's when it moved entries, else as stored -- with the other side's
      new entries after the entry they follow there), `clearedSections` as a
      set (`_tplSetMerge`), and `docText`, `docDesign`, `sectionBackgrounds`,
      `rosterReadings` and `rosterReadingTitles` name by name
      (`_tplMapMerge`). Any other key: this device's, as before. A merged key
      is returned as taken, so `_woTplAdopt` puts it on this screen at once --
      and, for the sections or medleys, ends the Builder's Undo history: an
      Undo from before would put back a list without the other's sections.
    - **A changed row was written whole.** The full save's change-only filter
      (fingerprints, `_lastWritten`) sends only rows this device changed, but
      sent each WHOLE, its stale columns too. Now every row read or written is
      also kept as this device's copy (`SBQ._baseRows`, by `_noteStored`,
      `_rowCopy`), and a changed row that exists is read again
      (`SBQ._readRows`, only those ids; a read that fails fails the save, never
      merges against nothing) and merged (`SBQ._rowMerge`, pure): a column not
      changed here since (`item_type`, `section_id`, `sort_order`,
      `source_id`, `title`, `slides`) taken as stored, and `content`,
      `customizations` and `backgrounds` key by key the same way. The base
      noted after a write is THIS DEVICE'S row, not the merged one -- noted as
      merged, the stale columns would read as changed here on the next save
      and be written back. The result counts `itemsMerged`. Taking a part out
      still takes it out (deletion wins over another's edit, so no part is
      left in a section that went), and a part this device never read is
      still never deleted (gotcha 40's rails).
    - **The Builder never took another device's change** (`_orderSyncScreenBusy`
      is true while it is open, so the change was announced and left until
      Reload). Now `_orderSyncTick` asks `_orderSyncBuilderCatchUp` both when
      a part changed elsewhere (before the notice) and when nothing but the
      template did (a section added, renamed or moved changes no row, and was
      never noticed at all): compared with `SBQ._tplBase`, the inbox and the
      typing mark aside (`_orderSyncTplOf`). Once the Builder is QUIET
      (`_lbdQuietForSync`: no field focused, nothing dragged, no window, sheet
      or menu, nothing waiting or failing to save, no pointer or key for 4
      seconds, not read again in the last 10), the order is read again where it
      stands through Reload's own path (`_orderSyncReload`, flagged by
      `_orderSyncQuietNext`), saying "Updated with changes from another device"
      once it lands (`_orderSyncQuietLoad`, read and cleared by `loadOrder`,
      which then shows neither "Loading order..." nor "Order loaded!").
    **With the Songbook's quick save** (gotcha 185, `syncItems`): it writes a
    few fields of a row into what is stored, and its record of the row was
    that stored row -- another device's newer title and key included -- so as
    the BASE it made the phone's next full save (closing the book) take them
    for changes made here and write the old ones back. The fingerprint is
    still the row as stored; the base is put back as the phone has the row:
    the copy it had, with the keys and slides it wrote (`_baseWithOwn`, pure,
    from `ownOf`).
    Not covered, said rather than discovered: two people changing the same
    field of the same part, or the same section's name, at once is last
    writer wins (since gotcha 196: first saved wins, the other set aside); a quiet reload ends the Builder's Undo history (it always did
    on a reload); and phones still on the old copy write rows whole until they
    reload. Measured in the read-only preview on the 20 Dec order: with a
    stand-in read giving the order a section "added on another device", the
    Builder left the page alone for 14 seconds while the cursor was in a
    slide, and took the section in about 11 seconds after it went idle, with
    that one toast. `tools/builder-two-editors-harness.js` replays the
    morning with two devices through the real `SBQ.saveOrder` against one
    stand-in database, then the merges' rules, the catch-up's conditions and a
    Songbook phone's quick save then full save (54 checks), with 19 mutation
    cases.

187. **The Songbook's print chooses how the songs are set out, and Word
    writes the same.** From the operator (2026-12-16), on the LHC Caroling
    2026 songbook: "Allow to export word doc. And allow the user to select
    which view to print (choir, chords, 2 col)". The print window printed every
    song's words in the song's own column setting AND the choir pages of every
    song with parts; nothing chose.
    - **The choice** is the song view's two controls, at the top of the print
      window (`#sbPrintView`, `_sbPrintViewHtml`): View -- Words, Choir, 2 Col
      -- and Chords -- Chords + Lyrics, Lyrics Only. This device's
      (`lhc_sb_print_view`, read through `_sbPrintViewOf`: anything it does not
      know is Words with chords), for print and Word alike. What a song prints
      as is `_sbPrintPlan(pv, hasChoir)` (pure): its choir score when Choir is
      chosen and it has parts in this songbook (gotcha 179), else its words --
      two columns for 2 Col, a choir song too. Each song's row says what it
      will print as (`#sbp-what-<i>`, `_sbPrintWhat`, drawn by `_sbPrintPaint`),
      and Choir says how many songs have parts.
    - **Print** (`_sbPrintBuildAndOpen`, handed the choice by
      `sbGeneratePrint`, which reads the choir parts first --
      `_sbPrintLinesReady`): Choir is the score IN PLACE OF the words, under
      the song's own head (number, title, writer, section) -- it was the words
      and then the score -- and a song whose parts cannot be read prints its
      words rather than nothing. 2 Col is `sp-lyrics-wrap--two-col` by the
      choice, not `song.sbLyricsColumns`. Lyrics Only is a class, never words
      taken out: every line keeps the source index the drawn remarks are
      placed by (gotcha 31). Its rules hide the chords and run the pieces a
      chord line cut the words into back together as plain text, so the
      spaces that made room for a chord fold into one; they are written with
      TWO classes (`.sp-lyrics-wrap.sp-lyrics-wrap--nochords`), because the
      chord grid's own rules come later in the same stylesheet and win at one
      class -- with one, the words came out "Afamily / hiding / fromthestorm".
      Choir's chords are hidden by `sb-choir--noch`, as the song view's.
      Page ends moved by hand apply to a song's own words in one column, whose
      lines they are counted in (`_own`, gotcha 229). A song prints its words
      in the key sung (`_sbPrintText`).
    - **Word** (the window's Word button, `sbExportWord`): the ticked songs in
      the song list's order and numbers, a notes page after the song before
      it (`_sbWordModel`), each line read from the song view's blocks by their
      classes (`_sbWordBlocksOf` -- a line drawn as words stays words: "Am I
      not..." is no chord line), or from the choir pad's text, the chords in
      the key sung (`_sbWordChoirLines` over `_sbCpText` / `_sbCpRead`, the
      parts and the purple bar where parts sing at once). `_sbWordLines` (pure)
      leaves chord lines out for Lyrics Only and folds the room made for a
      chord there, and keeps every space in a chord sheet. `_sbDocxXml` (pure)
      writes a front page listing the songs, then each song on a page of its
      own as a SECTION (`w:type nextPage`); 2 Col is the song's body as a
      continuous section of two columns FOLLOWED BY a continuous one-column
      section, because Word balances a section's columns only when the break
      after it is continuous -- without it a short song sat in the left column
      alone. A chord sheet is Times New Roman like the rest (chords bold, the
      songbook's chord colour; each on a tab stop, below), sized per song so
      its longest line fits the column (`_sbWordSheetSize`, 7-16pt): a wrapped
      line takes its chords off their letters. Words alone are 16pt. `_sbDocxStyles` and every
      `pPr`/`rPr` keep the schema's order; `_sbWordZip` is the package, with a
      footer, through `_lbdDownload`. Attached files are for Print only.
      Opened in Word itself on 2026-12-16 (COM, no repair; 2 Col as 2-column
      sections, balanced).
    - **The drawings, in every view and in Word** (the operator, the same day:
      "also make sure the annotations are there"; the window's Include drawn
      remarks box decides for both). The print already placed them by word
      (gotcha 31), but missed three cases:
      - **A drawing on a chord that is not shown** -- Lyrics Only, or Choir
        with its chords hidden -- had nothing to sit on. It stands in at the
        letters the chord is played over, as wide as the chord, as the song
        view does (gotcha 160): Lyrics Only puts an empty box at the start of
        the chord's syllable (`_sbMarkPrintStandIn`, `.wo-chord-token` being
        `position: relative`); the score puts one at the chord's column in the
        words of the line under its chord row, a chord riding on the words
        not counted (`_sbMarkPrintScoreStand`, `_sbMarksInjectScore(...,
        noCh)`). A chord over no words stands in for nothing.
      - **A song the song view shows as formatted words printed none of its
        word drawings** -- Joy to the World's 19 in the Caroling book. A drawing is kept
        against a song view BLOCK (`l:<i>`, gotcha 31) and the print counts
        text LINES, and a formatted block may be a chord line and its words.
        `_sbPrintLineMap(song, srcTxt)` reads each block's lines as the print
        does (`sbExtractLyricsText`) with how many words or chords each holds,
        and `_sbPrintLineAt` turns `l:<i>/w:<k>` into the printed line holding
        that word; a print whose text is not the song view's (a Page view's
        own) gets no map, and a formatted song then prints none, as before.
      - **Word had none.** Each stroke is a Word drawing (`wp:anchor` with a
        `wps:wsp` path, `_sbWordInk`) in the paragraph of the line it is on,
        placed from the column's left and that paragraph's top, its pen as
        wide and coloured as on the screen. Where the words fall is worked out,
        not measured: `_sbWordLay` (Times New Roman by its own widths,
        `_SB_TIMES` and `_SB_TIMES_B`, read from the font; a chord where
        `_sbWordChordLay` puts it), `_sbWordFace`
        and `_sbWordLaid` (each line's height, ascent and spacing as Word 365
        sets them, measured on 2026-12-16: a paragraph-relative offset of 0 is
        the top of its line box), `_sbWordAt` (a word, a chord, a part's words,
        a moment, a chord not shown standing in at its letters by where the
        folding of Lyrics Only put them, `cm`), `_sbWordPts` (gotcha 31's
        formulas). `_sbWordLines` carries each line's anchor (`a`, `t0`, `p`)
        and keeps a dropped chord line on the words under it (`st`); the choir
        lines are named by their moment from `lineNumbers`. `_sbWordInks`
        brings what was written beside the words inside the page
        (`_sbmMarksInto`, gotcha 233), leaves out a stroke wholly above the song's first
        line or below its last -- a stray tap stored 23 chord-widths up, which
        the song view never shows as it is outside the card of words -- and
        keeps the lines a drawing spans on one page (`w:keepNext`), because
        Word draws a drawing on the page of its own line and a box round a
        verse that crossed a page was cut. Not when they are most of a page.
      Checked on the Caroling book: Make Room's ring and arrow on "story",
      Joy to the World's bars between words and the X over its third verse,
      in Word (COM, then the PDF drawn) beside the song view and the print, in
      Chords + Lyrics, Lyrics Only, Choir with and without chords, and 2 Col.
    - **Each song its own views, more than one at a time** (the operator,
      2026-12-17, on the window with boxes drawn under each song: "For each
      song, I want to be able select which view to print on. Not apply the
      view to all songs. Selecting more than one view is possible"). Every
      song's row has Words, Choir and 2 Col of its own beside its tick
      (`#sbp-views-<i>`, `_sbPrintSongViewsHtml`, `WO.sbPrintSongView`): any
      of them pressed together, never none (`_sbPrintViewToggle` refuses the
      last, and says to untick the song instead); Choir only where the song
      has parts in this songbook. Pressing one on an unticked song ticks it.
      A song with no choice of its own follows the top row, now "All
      songs", which sets every song at once and lets go of their own;
      while any song has its own, none of the top three is pressed and it
      says so. Kept on this device per songbook (`lhc_sb_print_songs`,
      `{ book: { item id: views } }`, `_sbPrintSongsOf` / `_sbPrintSongsPut`:
      twenty songbooks, the oldest let go; a view the same as the top row's is
      not kept). `_sbPrintPlans(views, ch, hasChoir)` (pure) is what one song
      prints: a plan a view, in the order Words, Choir, 2 Col, Choir with no
      parts being its words and never twice. Print lays the song out once a
      view (`_views` in `_sbPrintBuildAndOpen`), each starting a page, named
      under the title when there are several (`_sbPrintViewName`), its
      pictures once, with the last view; attached files after them all. Word
      the same (`_sbWordModel`'s `part` and `again`): a heading a view, "1.
      Make Room  ·  Choir parts", the front page listing the song once. The
      choir parts are read first only for songs that print them
      (`_sbPrintLinesReady(pv, songs)`), and an open window is redrawn when
      the songbook learns which songs have parts (`_sbChoirMapChanged`), or
      Choir stayed greyed for a song opened too soon. Checked on the Caroling
      book: the print, and the document opened in Word (no repair, 20 pages,
      each view on a page of its own).
    - **Times New Roman at 16pt by default** (the operator, 2026-12-17: "I
      want the font to be times new roman and size 16 by default"; asked, for
      the print and Word, not the song view). The print, its PDF, the Page
      view and Book Mode read one setting, the songbook's page font -- the
      Font Style panel's, kept on the songbook (`template.sbFontSettings`).
      Its default is `_SB_FONT_DEFAULT`: `'Times New Roman',serif` at
      `1.333rem` (16pt by the panel's own pt box, rem x 12). Every songbook
      that had kept one held only the defaults of its day (Georgia, 1.25rem;
      25 Dec's 1.05rem), so `_sbFontSettingsFrom` (pure) reads a kept setting
      with no `v` that way, as the default; a choice made from now is kept
      with `v: 2` and honoured as it is, Georgia and the panel's presets
      (M, Normal) included -- before, choosing M or Normal never stuck. Word
      is Times New Roman throughout (`_sbDocxStyles`' defaults), the song
      words 16pt (`SbWords`), a chord sheet up to 16pt;
      the words are laid out for the drawings by Times New Roman's own widths
      (`_SB_TIMES`, read from times.ttf) and its line as Word 365 sets it at
      1.15, measured on 2026-12-17: 1.1499 of the size a line (its line gap
      counts) and the baseline 0.9336 down, the gap above the letters. Word
      does not follow the panel: it is Times New Roman whatever is chosen.
      Since 2026-12-18 the default is 14pt and the words are never shrunk in
      Word (gotcha 195).
    - **A chord sheet in Word is Times New Roman too, its chords on tab stops**
      (the operator, 2026-12-17, on #639's Word file: "It produces it in
      Courier New, it's supposed to be Times New Roman" -- a song with no
      chords, set as a chord sheet). A chord line set its chords with spaces,
      which only a fixed-width face lines up. Now `_sbWordChordLay` (pure) puts
      each chord on a TAB STOP at the letter its column names in the words
      under it (`_sbWordUnder`: the next line, when it is words), as Word lays
      those words out by Times New Roman's widths; past the words' end half an
      em a column on, over no words half an em a column, and a chord that
      would touch the one before a quarter em after it. The paragraph carries
      its stops (`w:tabs`, after `w:pBdr` in the schema's order; 60 at most,
      Word keeps 64), the chords in Times New Roman Bold (`_SB_TIMES_B`). The
      section labels, part names, kicker and footer are Times New Roman as
      well (no Arial left; a label's line 1.1499 of its size). Measured in
      Word 365 on the Caroling book, every view: 798 chords each within
      0.14pt of its stop, the letters within 1.2pt of their widths (Word sets
      16pt as 15.96). A songbook's own "BbF" is two chords written as one,
      and stays one.
    - **One page a song, room to pencil, a medley run on** (the operator,
      2026-12-17, sending back the Caroling songbook set out by hand in Word:
      "Try to keep songs in one page as much as possible. Shrink the font if
      need be, but not too much. If it's a medley, don't totally separate the
      songs, keep them close together. Give some spacing for those lyrics
      without chords, in case the musicians want to pencil in their chords").
      Their file put three songs in two columns, set words at 14pt where it
      shrank them -- UP from the 12pt the export had chosen, a long line left
      to wrap -- ran Holy Holy Holy on under Silent Night, boxed the medley in
      the contents, set the contents at 24pt, and gave chordless lines a
      line's room above (half a line where a whole would not fit). Now
      `_sbWordFit` (pure) lays each song out before it is written and takes
      the first that fits one page: as chosen at 16pt down to 14pt (never
      smaller, `_SB_FIT_SIZES`), with half the room, then -- a song set out as
      Words, never a choir score -- in two columns (`auto`); none fits, the
      fewest pages; within a way, the largest size that cuts no more than two
      lines more than the fewest cuts. A chord line and its words too wide for
      the column are CUT at a word into two pairs (`_sbWordSplitPair`: as few
      rows as will do, two rows as even as they can be, a chord at or after
      the cut starting the next row over its word; `_sbWordSplitChords` for
      chords over no words), never left to wrap, so no chord leaves its
      letter -- the old shrink to fit the longest line (`_sbWordSheetSize`,
      down to 7pt) is gone. `_sbWordPrep` writes the rows (`cont`, each its
      anchor and its tokens counted on in `t0`, so `_sbWordAt` finds a
      drawing's word on its row; a row with no chords has no chord line) and
      an empty chord line (`room`, 1 or 0.5) over words with none, chords on
      only; its paragraph mark carries its size, since an empty line takes
      its height from that (measured), and so does every shrunk line's. Word
      leaves the LARGER of a line's space after and the next one's before,
      not both (measured in Word 365: a section's 3pt after and a part's 4pt
      before are 4pt), which `_sbWordLaid` now follows -- it put Word's lines
      within a point a page. The heading is 59.75pt under one line of name
      and details (`_sbWordHeadH`), the page 728.5pt, 6pt kept spare;
      `_sbWordUnits` / `_sbWordStack` / `_sbWordColsFill` / `_sbWordColsHU` /
      `_sbWordFlow` keep chord lines, sections and part names with the line
      after, and balance a last page's two columns. A medley's next song
      (`med`, from `_woMedleys()` in `_sbWordModel`) runs on -- a continuous
      section, 28pt above its heading -- when the whole of it fits in what
      the song before left of its page (12pt more for two columns), and is
      kept whole (keepNext on every paragraph but its last, one column) so
      Word moves it on if the estimate was short. The contents are 24pt,
      smaller while they would run past the first page (`_sbWordListSize`),
      a medley's songs in one box (the same `w:pBdr` on each, which Word
      draws as one). The print window says how Word sets songs out; Print
      itself is unchanged. Checked in Word 365 on the Caroling book: 10 pages
      (the old export 12, the operator's hand-set file 11), It Came Upon in
      two columns at 14pt on one page, Holy Holy Holy run on under Silent
      Night, the drawings on their words.
    `tools/songbook-print-views-harness.js` checks it (190 checks: the choice, each song's own views, the page font, the chords' tab stops, one page a song,
    the plan, the window, the Word lines over the real
    `formatLyricsWithHighlights`, the model, the document's sections and
    order, the package and the button, where Word sets each line, letter,
    anchor and stroke and the drawings' XML, the print's block map and the
    stand-ins over a small DOM with text nodes, run against stand-ins; the
    print window's wiring by its source), with 123 mutation cases.

188. **A reading filled in from the Roster is named for its role, so two
    devices filling it at once write one row.** Found 2026-12-17 checking
    what #631/#632 left open: two people opening an upcoming order that lacks
    its readings each had the Builder fill them in (`_lbdFillReadings`, gotcha
    48), and each reading was given a random id -- two rows, two Gospels,
    which the order kept (an item another device added is never deleted,
    gotcha 40's rails). LCD Projection names its readings by place when it
    saves, so two LCD screens already wrote the same rows; the Builder did
    not. Now a reading of one of the four roles (the fill, and the Liturgy
    Book's Add a reading) is `<order>__scripture_<section>_<role>`
    (`_lbdReadingId`); a reading the user adds by choosing a passage keeps a
    random id. Two things that name has to get right: an item with that id
    already in the order (a reading moved here from another section keeps its
    id) makes it fall back to a random one, or `_woUniqueItems` would take
    the two for one and drop one; and the name is forgotten as SEEN when it
    is made (`SBQ._knownItems`), because the save skips an id this device
    has seen that is no longer stored, taking it for an echo of another
    device's deletion -- and a reading added again on purpose, after
    somebody else took it out, would never be written. A fill never re-adds
    a reading somebody took out (the roles noted in
    `template.rosterReadings`); the ribbon's Roster readings button does,
    as it is asked to. `tools/builder-two-editors-harness.js` section 9 runs
    two devices filling the same Gospel through the real save, a delete
    elsewhere and a deliberate re-add; 5 mutation cases.

189. **The Program/Live preview is the wall at a smaller size, so its words
    are the same fraction of it.** From the operator (2026-12-15), on a
    screenshot of the console with the Media Tray open: "the words in the
    projection window preview gets cutoff ... I want the words to be shrinked
    to fit. Cater according to whether it's an opened tray, smaller cropped
    window, mobile. Make sure all the words within that slide can be seen."
    - **The words were a flat 1.3rem on a desk**, so the box could shrink and
      they could not. `.wo-preview-screen` is a centred flex container
      (`align-items: center`), and a child taller than it overflows BOTH ways
      and is clipped top and bottom -- which is why it was the FIRST line the
      operator noticed missing. Measured on the live 29 Nov order: the longest
      slide drew **585px of words into a 178px safe zone, 407px of it cut
      away** on a desk, and 332px into 115px on a 375px phone.
    - **The three cases the operator named are one case: the box got
      smaller.** The projector draws at `textSettings.fontSize` vw, and vw
      there is the width of the screen, so the preview's base size is that
      same percentage of the PREVIEW's width (`_lcdProgramBase`). Then it
      shrinks on HEIGHT alone, as the wall does (gotcha 75): the words wrap,
      so width is never a reason to shrink, and height is, because neither a
      wall nor this box scrolls. Multiplicative (x0.92), so it converges from
      any starting size; `LCD_PROG_MIN_PX` (6) is the floor.
    - **TWO DIFFERENT BOXES, and getting them the wrong way round
      over-shrinks.** The percentage is of the whole width; the room the words
      have is the SAFE ZONE, and that is not the screen inset by its padding.
      `_applyBarrierToEl` makes `.wo-preview-content` `position: absolute`
      with the barrier as percentage offsets, so its own client box IS the
      safe zone and it carries `overflow: hidden`, which is what clips a slide
      that does not fit. Measured at 354x198 with a 5% barrier: the real room
      is 318x178, where screen-minus-padding says 294x138 -- enough to shrink
      a slide that already fitted down to 8px. `_lcdProgramRoom` asks
      `getComputedStyle(content).position`.
    - **The size is written as a CUSTOM PROPERTY, never as an inline
      font-size, including inside the measuring loop.** The phone's own rule
      carries `!important` (it was the previous answer to this same question)
      and a plain inline declaration loses to it, so a loop that set one would
      measure the same height at every size and run itself to the floor. Both
      rules read `--lcd-prog-fs` with today's value as the fallback, so a
      browser that never runs the fit -- or a box showing no words -- behaves
      exactly as before.
    - Run from `_lcdSizeWorkspaceColumns` (last, once the box has its final
      size, which covers the tray, a resize and the layout mode) and from the
      end of `_lcdMirrorToProgramOutput` for every payload, not just text: a
      kind that draws no words gives the size back rather than leaving the
      next slide to inherit it.
    - Measured after: tray open 10.00px, tray collapsed 11.52px, a 375px phone
      7.64px, nothing clipped in any of the three.

190. **Every projected word is bold with a shadow, and one value says what
    the shadow is.** From the operator (2026-12-15): "can you make all the
    letters bold and have a shadow to give the texts a more pop out effect".
    - **Three surfaces showed the same words three ways**: the wall had a px
      shadow, the presenter overlay a lighter one, and the Program/Live
      preview none at all. `--lhc-proj-shadow` is defined once on `:root` and
      read by `.wo-preview-inner`, `.wofs-inner` and `.wo-fullscreen-content`;
      the projector is a document of its own and cannot read this page's
      stylesheets, so it carries the same value as `LCD_PROJ_SHADOW` and
      `tools/projection-look-harness.js` holds the two equal.
    - **Said in EM**, so one value serves a 125px wall and a 14px preview. A
      px shadow written for the projector is a smear at preview size.
    - **`textSettings.bold` defaults to true, and a device that has saved
      settings is given the new look ONCE.** A device that had ever pressed
      Apply carries the whole object, `bold: false` and all -- the old
      default, saved by anyone who merely moved the size slider -- so changing
      the default alone would have left exactly the people who use the dialog
      on the old look (gotcha 75's trap, met from the other side).
      `_textLookUpgrade` stamps `lookV` on the way in; after that Text
      settings > Bold is theirs to turn off. `resetTextSettings` gives the
      current look, not the one before it.
    - **The preview and the presenter overlay now wear the Text settings at
      all.** Neither read them: the preview had no weight and no colour, and
      the overlay -- which IS the output where the projection window cannot be
      opened (gotcha 75) -- had neither either. Both take the family, colour,
      weight and style; the preview does NOT take the size, which is the fit's
      (gotcha 189), and the overlay keeps its own fixed 2.8rem.
    - **BOLDER, a day later** (2026-12-16, the same screen sent back marked
      "Bolder" and "Shadow behind"): `font-weight` had nothing left to give.
      The projected face is Georgia, which ships 400 and 700 and no 800, so
      asking for a heavier weight is the same weight. The letters are
      thickened with a **stroke in their own colour** instead
      (`window.LHC_PROJ_STROKE`, 0.018em, `currentColor`), which works in any
      face the operator picks; `paint-order: stroke fill` puts it under the
      fill so it widens the glyph without closing up its counters, and a
      browser without `paint-order` draws it centred, which is the same look
      a shade thinner -- measured side by side at 1920x1080 and
      indistinguishable (gotcha 71's rule, and no fallback needed). It rides
      on BOLD, never on the base style, so Text settings > Bold off still
      means thin letters -- measured through the dialog: off gives weight 400
      and a 0px stroke, on gives 700 and 0.231px at a 12.84px preview.
    - **Weight and stroke are ONE decision, so one function makes it**
      (`window.lhcApplyBold(el, bold)`): the dialog's preview, the Program
      screen, the words inside it and the presenter overlay each said "bold
      or normal" on their own before, which is exactly how the shadow came to
      differ between three surfaces in the first place. The projector cannot
      read a window global, so it bakes the width in from `LCD_PROJ_STROKE`
      at build time -- never a second literal, which is what `LCD_PROJ_SHADOW`
      already does and what the harness holds equal.
    - **The shadow became three layers**: a drop that lifts the words off the
      picture, a tight opaque seal on the glyph's edge, and a wider soft one
      that carries it over a sunlit lake -- the hardest ground this church
      projects onto, and the one the operator photographed. One layer cannot
      do all three. Judged by rendering the operator's own slide at a true
      1920x1080 over a bright busy ground, against a dark one and against
      plain black, and at the 10px the Program preview gives it.

191. **The order poll compares the items and, now, the half of an order that
    is not an item.** From the operator (2026-12-15): "When multiple users are
    in the same LCD projection order, the other devices don't see the change
    unless they refresh the whole entire app ... a banner refresh will appear
    if another user from another device makes changes - change text, change
    BG, add or remove items. After refreshing it will direct the user to the
    most recently change part, auto focus on that, highlight it for a good 3
    seconds". Measured against a doctored read before anything was changed,
    because only part of it was true:
    - **`SBQ.loadOrder` answers `{ order, items, backgrounds, sectionStates }`
      -- the template is on `res.ORDER`.** `_orderSyncTick` read
      `res.template`, which is always undefined, so `_lbdTypingHeld` had never
      once held (gotcha 83) and `_orderSyncAdoptParts` had never once adopted
      a section's part order from a poll (gotcha 154). Measured on the live 29
      Nov order: `res.template` undefined, `res.order.template` carrying
      twelve keys.
      **THREE harnesses were holding it dead**: `live-projection-harness`
      pinned `_lbdTypingHeld(res.template && ...)`, `section-part-order-
      harness` pinned `_orderSyncAdoptParts(oid, res.template)`, and
      `builder-two-editors-harness` pinned `_orderSyncBuilderCatchUp(oid,
      res.template, ...)` -- each checking that the broken line stayed
      broken. A wiring check must pin where the value COMES FROM as well as
      that the call is made -- `res.order.template` here -- or it guards the
      bug. **And the third was not harmless**: handed undefined,
      `_orderSyncTplOf` gives `{}` and `SBQ._tplJson` gives `""`, against an
      87KB base for the live 29 Nov order, so `tplMoved` was TRUE on every
      tick and a quiet builder read the whole order again every ten seconds.
      Measured in the browser on a freshly loaded page, both ways round.
    - **A TEXT change already arrived** and was applied in place with a toast.
      A BACKGROUND change produced nothing at all -- four ticks, no toast, no
      notice, nothing pending -- and so did a section renamed, added, removed
      or re-ordered on another device: the fingerprint hashed `order_items`
      and nothing else.
    - `_orderSyncTplSig(tpl)` (pure) is the second baseline, kept as its own
      map (`_orderSyncSeenTpl`): one entry per section's backgrounds, so a
      difference can be named and taken section by section, plus one for the
      shape of the order (the sections there are, what they are called, what
      order they stand in). **`parts` is deliberately NOT in it** --
      `_orderSyncAdoptParts` takes that a few lines earlier, and hashing it
      here would raise a notice for a change already applied.
    - **A background is taken in place; the shape of the order is not.**
      `_orderSyncAdoptBgs` uses the rule `_orderSyncAdoptParts` uses (gotcha
      94): a section this device has not touched since it loaded or last saved
      (its `SBQ._tplBase`) takes the stored value, one it has changed and not
      yet saved keeps what is on screen. It is taken BEFORE any redraw, since
      `_orderSyncApplyDelta` re-pins each slide's background by its place
      (gotcha 94) and taking them afterwards would put the old ones back. The
      wall keeps the old picture until the slide is SENT again and
      `_lcdReproject` gives up when the words are unchanged (gotcha 82), so
      `_lcdProjected` is cleared and the slide re-selected, as the Text
      settings dialog does for the same reason. A section renamed, added or
      removed cannot be redrawn without going back through
      `openOrderInEditor`, so that raises the notice, which now says so.
    - **`_orderSyncNote(orderId, items, tpl)` keeps both baselines**, so this
      device's own save does not report itself; a caller with no template
      records nothing rather than an empty one, which the next tick would read
      as another device having removed every background and section.
    - **...and the poll seeds it AFTER the failed-read guard, not beside the
      item baseline.** A reading with every item gone is a failed read (gotcha
      169) and its template is no more trustworthy than its items: seeded from
      one, the next tick would report every background and every section as
      something another device had just removed. One tick late costs nothing --
      that tick records and says nothing either way. `order-read-failure-harness`
      pins the sequence and caught this when the seeding was first put beside
      the item baseline.
    - **"Auto focus on that, highlight it for a good 3 seconds"** is
      `ORDER_SYNC_FLASH_MS` over the rail's own `_lcdRailFocusOn`, which
      gained a duration; `_lcdFlashEl(el, ms)` writes `--lcd-rail-flash` on
      the element and the animation reads it, so a drag landing keeps its
      1.8s. The focus RE-FINDS the row on a schedule, because a reload
      rebuilds the rail several times and a mark put on one node is gone with
      it -- measured, a bare mark showed for about 600ms of its three seconds;
      each re-find asks for the time still to run, so the light ends when it
      was always going to. An in-place patch flashes where the change was but
      does NOT move the selection: the slide in front of the operator is the
      congregation's, and a poll does not move it. A background flashes its
      SECTION's row, since that is what it belongs to.
    - **A reading's slides carry neither `data-song-id` nor
      `data-liturgy-id`**, so "show me what changed" could never reach one:
      `_orderSyncRailRowFor` looked for a row that does not exist and gave up
      quietly after six seconds, with no toast either. They are drawn by the
      scripture renderer, which stamps `data-source="scripture"` and
      `data-scripture-title` instead and no slide index at all (gotcha 60), so
      they are matched by the passage -- `item.title` is that passage exactly
      -- and counted in the order the rail draws them. An empty key is refused
      outright, or it would match every keyless box in the rail.
    `tools/projection-look-harness.js` checks all three, running the fit, the
    room, the template signature and its diff, the look upgrade, the
    background adoption and the rail row lookup; 44 mutation cases.

192. **An out-of-date copy of the app cannot save an order: the database
    refuses it, and the page asks for a refresh.** From the operator
    (2026-12-17), Margaret on the 20 Dec order: "things keep disappearing
    and changing". The change log showed, besides the 16 Dec morning tug of
    war (gotcha 186), a device with no name left open since before 15 Dec
    and never refreshed: its saves never said where in the app they were
    made, though every other device's had since #605 (15 Dec). Three times on
    16 Dec it wrote its old copy of the order back -- 13 sections and five
    parts Margaret had removed, and the Peace slide she had moved -- and the
    fixes of 16 and 17 Dec (#631, #632, #634) could not stop it: a tab keeps
    the code it was loaded with, and only a copy loaded after them has them.
    - **Every database write says which save version made it.** `LHC_Net`'s
      fetch wrapper (the first script, which all of supabase-js goes
      through) adds `x-lhc-save: <window.LHC_SAVE_VERSION>` to every
      non-GET, non-HEAD request to `/rest/v1/`, keeping the caller's headers
      in whatever shape they came (`withSave`). Reads, Storage and other
      sites are sent as they were. Supabase's CORS allows the header
      (checked with a preflight, 2026-12-17).
    - **The database refuses an older one.** A statement-level trigger on
      `orders` and `order_items` (`lhc_refuse_outdated_save`, security
      definer, empty search path) reads the header from `request.headers`
      and refuses -- SQLSTATE `PT426`, so HTTP 426, the message starting
      `LHC_APP_OUTDATED` -- when it is below `app_guard.min_save`; no header
      is version 0. Only the page's key is checked (`request.jwt.claims`
      role anon or authenticated); the SQL editor, the service role and
      anything with no request headers are not. `min_save` 0 is the off
      switch. **The migration is run only once the release that sends the
      header is live**: run before, it refuses every copy, the new one too.
      The two repair tools that write orders with the page's key
      (`restore-order.js`, `remove-orphan-songbook-orders.js`) send it, read
      from Index.html's `var SAVE = <n>;`.
    - **The page says so** (`#lhcOutdatedBar`, its own script after the PWA
      install script). `seeRefusal` reads a refused write's answer once and
      fires `lhc:app-outdated` (`LHC_Net.outdated()` true; a refusal before
      the bar's script ran is shown as it runs). The bar is red, "your last
      change was not saved", with Refresh now and no close: every save would
      be refused. `/api/app-version` answers the save version live
      (`{ save }`, never cached); a page whose own is lower shows the bar in
      blue, closeable -- asked 30 s after load, every half hour, on coming
      back into view and on the internet coming back.
    - **A refresh comes back to the same place, never Home.**
      `WO.updatePlace()` says where the screen is -- a standalone songbook
      `{ sb }`; an order's Songbook, Liturgy Book, LCD Projection, Builder or
      landing `{ order, view }` (songs / liturgy / lcd / builder / none) --
      and the bar goes to that deep link with `location.replace`
      (`lhcAppUpdate.placeUrl`); with no order, the Songs page, Roster or
      Liturgy page in front. `?view=lcd` is new: it opens LCD Projection
      (the projector opens only on Project, as ever). `location.reload()` is
      still nowhere (gotcha 107): only loading the page again gives a copy
      new code, and this is the one place the app does that.
    - **By itself only for a newer version, only while hidden, only when
      nothing would be lost** (`maybeGo`, `safe`): no save waiting or failed
      (`WO.unsavedWork`), nothing on the wall (`WO.onAir`), no take being
      recorded (`lhcRecAudio._wakeWant`), nobody typing, not the desk's
      read-only preview; never inside a frame (the Phone view). A refused
      save never refreshes by itself: the person made that change, and
      presses Refresh.
    - **Raising it**: a release whose saves must not be mixed with older
      copies raises `var SAVE` in Index.html AND `SAVE` in
      `app/api/app-version/route.ts` (the harness holds them equal); once it
      is live, `update app_guard set min_save = <n>;`. Older copies are told
      by `/api/app-version` first, then refused.
    - What it does not cover, said rather than discovered: other tables
      (songs, songbooks, liturgy, drawings) are not checked; and a copy
      refused loses what it could not save unless the crash journal can put
      it back after the refresh (gotcha 95: only when nobody saved since).
    `tools/outdated-copy-harness.js` runs the fetch wrapper with real
    `Headers`, `Request` and `Response`, the bar and `updatePlace` against
    stand-ins, and holds the SQL, the route and the tools by their text (83
    checks), with 21 mutation cases.

193. **A change from another device raises the BANNER -- all but the slide on
    the wall -- and one liturgist holds a part while they type in it.** From
    the operator (2026-12-17), having watched the sync of gotcha 191 work:
    "make every change show the banner. Also make sure we don't get clashes
    and overwriting of input from other users."
    - **Asked, they kept one exception.** On 2026-11-11 they chose that a
      correction from another device reach the projector screen AT ONCE,
      mid-service (gotcha 81); a banner on everything would undo that. Asked
      which they wanted, they said "banner everywhere, except the live
      slide". So `_orderSyncOnAirKey()` is the selected slide's item, and
      only while something really is on the wall (`_lcdOnAir`), and
      `_orderSyncLiveSplit` (pure) sends just that item's EDITED ids to
      `_orderSyncApplyDelta`. A removal is never applied even there -- taking
      the live slide away would blank the wall -- and neither is a move,
      which changes a position and not a word. Backgrounds likewise: only the
      live slide's own section (`_orderSyncOnAirSection`, read from the
      `-boxes` container, since a reading's boxes carry no `data-section`,
      gotcha 141).
    - **The applied branch no longer returns.** What the exception did not
      cover is announced in the SAME pass: the applied ids leave the
      signature, so waiting for the next tick would cost two more of them
      (8 seconds) before the banner came up. The banner is told what is LEFT
      (`eSplit.rest`, `restBg`), never what changed, or it would count
      something already on the screen.
    - **The notice is still never drawn over a projection** (gotcha 81): the
      page IS the output while the presenter overlay is up. The tick keeps
      running on air, so a notice held back comes up within one tick of the
      projection ending -- measured.
    - **One liturgist per part.** The Songbook holds a song (gotcha 58) and
      the LCD a slide (gotcha 60); the Liturgy Builder held NOTHING, so two
      people typing one part was last writer wins, in silence -- which is
      what happened to the 20 Dec order on 16 December (gotcha 186). The
      builder now claims `part:<section>|<song>|<liturgy source>`
      (`_edPartKey`) on the first KEYSTROKE in a words field -- not on focus,
      because the cursor moves as the page is read and locking a part for
      being looked at would lock the service -- and lets go when the cursor
      really leaves the part, which is not the same as leaving a field: one
      part has a field per slide.
    - **The two surfaces genuinely meet.** `_edSlideKey` is that same part
      key plus `|<slide index>`, so `edPartHeldByOther` answers for the
      part's own key OR any slide of it (`edIsPrefixLockedByOther`), and the
      LCD checks the part key before opening a slide or taking the first
      keystroke. A key built from different facts on each side would lock
      nothing while looking as though it locked something, which is worse
      than no lock. The builder must send the item's `sourceId`, since that
      is what the LCD puts in `data-liturgy-id` (gotcha 170).
    - **A refused keystroke is UNDONE**, not merely unsaved: by the time
      `input` fires the letter is already in the DOM, so `_lbdPartRefused`
      blurs, redraws and says so. A held part is greyed with "Someone else is
      editing this" and its `contenteditable` taken off -- `_lbdMarkParts`,
      run after every render and whenever a lock arrives, or the grey would
      wait for the next redraw. Only the words are locked (`slide`,
      `content-text`): a note, a title or a search box is nobody else's to
      lose.
    - **`_lbdMarkParts` looks the parts up under `#woLiturgyBuilder`.** It
      asked for `#lbwPage` first, and the page is drawn as
      `<article class="lbw-page">` with no id at all, so it returned early
      every time and nothing was ever marked -- green harness, no locks on
      screen. Found in the browser, not by reading.
    `tools/sync-banner-lock-harness.js` checks it (59 checks: the split, the
    part keys, the hold and the mark RUN; the wiring matched against
    statements), with 26 mutation cases. Against master 31 of its 32 fail.

194. **A device writes only what it changed: a read is not a copy taken.**
    From the operator (2026-12-17), after choir practice in the 25 Dec
    service's Songbook: the last verses taken out of two carols, and the Amen
    chords at the end of a Bridge, "came back up again" after Save -- "Now I
    understand what Margaret means ... The app sometimes just removes and adds
    back". The change log said who wrote them back: a Liturgy Book left open
    on the order (7 seconds after the Amen changed, 2 and 8 minutes after the
    carols' verses went) and a phone in the Songbook (39 seconds after one
    carol's went a second time). Not the drawings.
    - **Every few seconds the Builder, the Liturgy Book, LCD Projection and
      the Songbook read the order again** (`_orderSyncTick`, the Songbook's
      poll), and `SBQ.loadOrder` made that read the device's record of what it
      had -- `_lastWritten` and `_baseRows`, the base its next save measures
      "changed here" against (gotcha 186) -- whether or not its screen took in
      what it read. A Liturgy Book never takes another device's change while
      open (gotcha 81's busy screen), and LCD Projection takes only the live
      slide (gotcha 193). So the device held words older than its base, and
      its next save, for ANYTHING, took them for its own change and wrote them
      back. Measured on master with the harness: the operator's own next save
      rewrote all four parts it had read, Jane's new title with them.
    - **A read only notes what it saw** (`SBQ._noteRead`): a row the device
      has no base for (it never had the order, or the row is new) is taken as
      read; for the rest, each value that differs from the base is remembered
      (`_seenVals`, hashes, eight a path) and the base is left where it was.
      The base moves to a stored value only when the device TAKES it:
      `_adoptRows(orderId, rows, ids)` where a screen is drawn from a read --
      the editor's open (`loadOrder`'s `SBQ._adoptRows(result.order.id,
      result._rows)`), the shared Songbook link (its songs; the rest only when
      no LCD schedule is in the page, which a save collects from instead),
      LCD Projection's in-place patch (only the parts it drew);
      `_takePaths(orderId, rowId, { path: value })` for what the Songbook takes
      from a read or another phone (`_sbTookPaths` over `_SB_ROW_PATH`, the
      song field to row path map: each field its snapshot now has, as the row
      stores it; a field kept as the phone's own change is not marked); and
      `_agree` at a save -- a value this device's copy holds that it had READ
      there since its base took that path is taken, not made. And when it
      writes (`_noteStored`, this device's own copy, as gotcha 186). `loadOrder`
      hands the rows it read as `result._rows` for whoever adopts them.
    - **`_lastWritten` is always the fingerprint of the base** (`_setBase` sets
      both), so a row the device did not change is skipped whatever was
      stored since. The Songbook's quick save (`syncItems`) used to fingerprint
      the row as stored and put the base back by hand; it now notes its read and
      sets the base to the phone's copy with what it wrote.
    - **Taking a change and then making one's own again still saves it** -- the
      verse put back elsewhere, taken here, and taken out here again. That is
      why a take must say so (`_adoptRows`, `_takePaths`): left as a read, the
      device's base would still be its own earlier write, and the same change
      made again would look like none.
    - **The Songbook's Refresh took the drawn words and not the words**
      (`sbRefresh`: `customRichLyrics` alone): the phone showed another device's
      new lines over its own old `customLyrics`, and its next save wrote the old
      ones back. A phone at practice was in exactly that state. It now goes the
      poll's way: `sbApplyBroadcast(..., src: 'db', rows: result._rows)`, the
      words with the chords, and what the phone changed and has not saved yet
      left as it is.
    - **A standalone songbook (LHC Caroling) saved every song whole** to
      `songbooks.items` (`SBQ_SONGBOOKS.save`), so a book left open on a stale
      copy put back every song's old words, drawings and key. Its full save is
      now merged with what is stored (`save(sbObj, { base })`, read first; a
      read that fails writes nothing) against this device's copy
      (`SBQ_SONGBOOKS._base`: noted when the book opens -- after its rows are
      taken in, from `_sbStandaloneItems()`, the full save's own builder, never
      from the device's list -- and after each save of it; `takeFields` for
      what the Songbook takes). `_mergeBook` (pure): a song's field this device
      did not change is as stored; its words travel as one (`_BOOK_GROUPS`:
      customLyrics, hasCustomLyrics, richLyrics); a song is its song and which
      time it comes (`_bookKeys`, 'song_1#2'); the songs and their order are
      this device's when it changed them, else as stored, and changed on both,
      its order less the songs taken out elsewhere, with the songs added there
      after the one before them; the name likewise; never a blank over
      `created_by`. The read-modify-write callers (rename, add a song, a song's
      pages) still write the row they have just read, as before.
    - **A standalone songbook's stored rows did not hold its words, and that
      read as "none".** Its quick save (`syncItems` into `standalone_<id>`)
      wrote the drawn words (`customRichLyrics`) and never the words, its older
      rows hold `customLyrics: ''` from old full saves, and `_sbIncomingOf` read
      a missing or empty value as no words of its own -- so a check that found
      another device's drawing could take every song's own words away on this
      device, and its next save away for everyone. Now its quick save carries
      the words when they changed (`_sbLiveDbSnaps` adds `customLyrics` for a
      standalone book only: a service's words stay with its full save, which
      stores a transposed copy's words its own way, gotcha 46), marked
      `sbWords: true`; a standalone row's words are read only when marked
      (`_sbRowWords`; a service's as before), by the poll and by the open; and
      `_sbLiveIn` takes a field the news says nothing of (undefined) as no news.
    - Known limit, stated: a value taken by a path that does not say so, and
      then deliberately set back to the device's earlier value, is not saved
      (it looks like no change). Every path known to take a read says so.
    `tools/stale-copy-writeback-harness.js` replays the practice with two
    devices through the page's own `loadOrder`, `saveOrder` and `syncItems`
    against one stand-in database, then the record's rules, the Songbook's
    marks and Refresh RUN, the wiring, and a standalone songbook's merge, its
    save with two phones and its words (78 checks), with 37 mutation cases;
    against master its replay fails 6 checks (`--expect-broken`).
    `songbook-live-changed-only-harness.js` section 10 runs a phone taking a
    change by its poll and from another phone.

195. **A song in two columns in the printed liturgy, fitted to a page; and
    Times New Roman 14 with a point less between lines.** From the operator
    (2026-12-18), on the Liturgy Book with "2 Col" written beside a song's
    Lyrics / Chords: the liturgy's PDF and Word able to set a song in two
    columns, shown so in the Builder and the book too, "fits all the lyrics
    and/or chords and lyrics into 1 page as much as possible. If it's too
    small (like it goes below Times New Roman - 11) then make it 2 pages or
    3"; and "the exported fonts are Times New Roman 14 instead of 16 by
    default. And reduce the spacings in between line 1 point lesser". Asked:
    both the liturgy and the Songbook go to 14, and a song's 2 Col is kept
    with the order.
    - **Where it is kept**: `template.docDesign.c2`, the song entries' ids,
      read through `_ldocDesign` (strings, 300 at most) into `D.c2`. Changed
      by `lb2SongTwoCol(id)` -- the song's bar in the book (`.lb2-song-2c`,
      off in Choir) and its chip in the Builder (`.lbw-2c`,
      `data-act="song-2col"`, after the title, where the part's tools never
      sit on it) -- through `_ldocCommit`, one Undo, every device. More's
      "Two columns on every song" (`lb2ToggleTwoCol`) puts every song in or
      out. The book's old per-device Two columns (`_lb2TwoCol`) went.
    - **On the screen** a 2 Col song is CSS columns (`column-count: 2`) in
      the book's edit view and the Builder's words (`.lbw-sw.is-2col`), and
      `_sbmFitChordPairsIn` halves the room for a book song in two columns.
    - **The fit is one set of pure functions**, shared by the pages, the
      plain PDF and Word, over units `{ h, gap, stz }` (a line, its chord
      line and its verse's name together; `stz` where a stanza starts):
      `_ldocColFill` (a column breaks between stanzas once it is half full),
      `_ldocColSplit` (two columns balanced, a stanza break preferred within
      15%, the left the taller), `_ldocColPlan`, `_ldocColSizes` (its size
      down to 11pt by half points) and `_ldocColChoose`: where it stands, at
      85% of its size or more; else a page of its own, down to 11pt; else the
      fewest pages (up to 8) at the largest size that holds it; else 11pt on
      as many as it takes. So a song is never set under 11pt to save a page.
    - **The pages**: `_ldoc2cLayout` (in `_ldocPages`, after the overview is
      fitted) measures each 2 Col song (`_ldoc2cSong`) at a column's width at
      each size tried, then moves its units into rows of two columns
      (`.ldoc-2c` > `.ldoc-2c-col` > `.ldoc-2c-u`), a page break
      (`.ldoc-pbreak.ldoc-force`) between rows; the room on its page comes
      from `_ldocCuts` over the blocks above the headings kept with it.
      **Chords in a column are not the book's fixed-width grid**: shrunk pair
      by pair to fit 299px, that took lines to 8pt. `_ldoc2cFitPairs` sets
      them as the song view does (`_sbvFitPlace`, gotcha 155, class
      `ldoc-chpl`, gotcha 197): the words in the song's face at the one size tried, a
      long line broken under its chords, each chord over its letter at the
      words' size, bold; a row of chords with no words (an intro) too wide
      for the column goes on to a second (`_ldoc2cChordRows`). A song in one
      column keeps the grid (gotcha 111).
    - **Every page after the first was set 21px lower than its break**, on
      master too: the first section's 16pt top margin collapsed through the
      page's window (`.ldoc-pg-clip > .ldoc`), and `_ldocPrune` measured
      from inside it. A gap at a page's foot usually hid it; a two-column
      song filled to its page's foot lost its last line. `.ldoc.ldoc--print
      { display: flow-root; }` keeps the margin inside, in the flow measured
      and in every window, so a page now starts exactly where its break is.
      Up to a pixel of the next block may still show at a foot, where the
      window's height is rounded up; it is empty line spacing.
    - **The plain PDF** (`_lbdExportPdf`, when the designed one cannot be
      made) has its own: `twoPick` / `paintTwoCol`, columns 20pt apart, a
      faint line between, the same choice. It has no chords at all, as ever.
    - **Word** cannot be measured, so it is estimated (`_lbdDocxSongUnits`
      over `_lbdDocxSongLines`): a 2 Col song is a section of its own -- the
      section before ends on its heading paragraph, its words a continuous
      section of `<w:cols w:num="2" w:space="567" w:sep="1"/>`, and the
      document's last section then continuous too -- `pageBreakBefore` on
      its heading (the section's when it is its first part) when it needs
      more than a page or 40% of one, never straight after a break; a
      stanza's lines kept together. When the book shows it with Chords
      (`_lbdSongChordLines`, the key sung) its chords go on tab stops over
      their letters (`_sbWordChordLay`, gotcha 187), bold, `04756F`, the
      words' size. Opened in Word 365 (COM) on the 24 Dec order with every
      song 2 Col and Chords: no repair, 23 sections, one and two columns in
      turn, Times New Roman 14.
    - **Times New Roman 14, a point less between lines.** The designed
      liturgy: `_LDOC_BASE` words, speakers, people and overview 14 (were
      13.5), `_LDOC_SP.line` 1.33 (was 1.4: at 14pt a line 18.6pt, not
      19.6), and `.ldoc`'s own fallbacks the same. The plain PDF: `BODY` 14,
      `LEAD` 18.6, notes on 16, a verse's name on 15. The plain Word: Times
      New Roman (it was Georgia; the speakers' column is still measured by
      Georgia Bold's widths, which are wider, so it errs roomy), words 28
      half-points on a line of 277 (was 27 on 300), the overview 28. The
      Songbook: `_SB_FONT_DEFAULT` 1.1667rem on 1.73 (14pt; was 1.333rem on
      1.8) with `v: 3` -- `_sbFontSettingsFrom` reads a setting kept before
      v 3 that holds the old 1.333rem or 1.8 as today's default, so every
      songbook moves to 14 and a choice made since stays -- and in Word
      `_SB_FIT_SIZES = [28]` (14pt, never shrunk: it was 16 down to 14), a
      line of words 1pt after where it was 2, words under chords 3pt where
      4 (`SbLine` after 60, `SbWords` after 20, every style 28).
      `tools/fixtures/ldoc-docx-plain.json` (master's plain Word, gotcha 146)
      was written again: only the font, 27 to 28, 300 to 277 and the
      overview's number column (504 to 514) changed.
    Measured in the read-only preview on 24 Dec: every song 2 Col, in Lyrics
    each one page at 14pt; in Chords 20 pages, every line one size (14pt,
    one song 13.5), no line cut by a page, no chord past its column, none
    overlapping. `tools/liturgy-two-col-harness.js` checks it (71 checks:
    the fit, the size, the choice, the pages over a stub DOM, the chord rows,
    the plain PDF, Word, the sizes and the wiring), with 31 mutation cases.

196. **A slow device's change never goes over another's: changed both ways, the
    one saved first stays, and the other is set aside, not lost.** From the
    operator (2026-12-18): what if somebody on a weak connection is in a
    songbook, the Liturgy Book, the Builder or LCD Projection, does not get
    other people's changes, and presses back -- which saves? Gotcha 194 made a
    device write only what it changed; but what it HAD changed still won over
    another device's change to the same thing made meanwhile, and a song's
    words were one value: a chord fixed in a Bridge on a slow phone put back
    the verse another phone had taken out. And a key moved on a copy with no
    words of its own wrote its words too.
    - **One rule, `SBQ._mergeVals(path, mine, stored, base)`**, run by the full
      save (`_rowMerge`), the Songbook's quick save (`syncItems`: the phone's
      fields over its base, `_baseWithOwn`, merged against the stored row), the
      template (`_tplMerge`, `_tplListMerge`, `_tplMapMerge`) and a standalone
      songbook (`SBQ_SONGBOOKS._mergeBook`). Changed on one side only: that
      side's, as ever. Changed both ways the same: that. Both ways differently
      -- a CLASH: a text (words, notes, a title) a line at a time (`_merge3Text`
      over `_merge3`, a diff3 over `_lcsMap`, the longest common run; lines
      next to each other changed by each are a clash; past a million cells,
      no merge, never a guess); a list of things (`_CLASH_SETS`: links, files,
      drawings) what either side added (`_tplSetMerge`); an object by name
      (`_CLASH_MAPS`) each side's own names; slides slide by slide
      (`_mergeSlides`, numbered again); and failing all of those, **the stored
      one** -- it reached the database first, from a device that had the
      latest. `_CLASH_LOCAL` keeps this device's (`sort_order`, renumbered on
      every save); `_CLASH_STORED` keeps the stored one and says nothing (a
      part's section, what follows the library, backgrounds). In the template
      only a section's name and notes and the service notes are said
      (`_CLASH_TPL_TOLD`); the rest keep the stored one quietly.
    - **A copy's words and their drawn form are one value** (`_wordsMerge`):
      put together from the words each side SHOWS (its own, else the song's:
      `masterLyrics`, a standalone book's library words through
      `opts.libWords`), and the drawn form made again from them
      (`SBQ._richOfWords` = WO's `formatLyricsWithHighlights`) -- only when on
      each side the drawn form was nothing but those words drawn; formatted by
      hand, a clash. A song's words put together are split into slides again
      (`SBQ._slidesOfWords` = `_woSlidesOfWords`, the stored slides'
      backgrounds by place).
    - **Removals:** a section another device took out stays out though a slow
      device changed it (`_tplListMerge`; said, and kept for the change log as
      the whole entry after the one it followed); a row taken out elsewhere is
      not made again by a slow phone's quick save (`syncItems` skips a row it
      has a base for that is no longer stored). A row it never had is still
      made thin: that is how a standalone book's rows come into being.
    - **What this device had is set aside** (`SBQ._onClashes` =
      `_woKeepAside`, called after the write, with `{ path, keep, mine,
      theirs }` per clash): `keep` (`_clashKeep`) 'version' -- a song's words,
      drawn words, key or version -- inserted as a `song_versions` row named
      "Not saved: <name>'s version, 18 Dec, 21:04" (`_woAsideVersion`, made
      from the order; Save / Load Versions lists it, and Use puts it back);
      'log' -- a part's slides or name, a section's name or notes, the service
      notes -- one `order_logs` file, kind 'manual', the same name: the order
      as stored now with this device's values put back (`_woAsideLog`,
      `_woAsidePut`), so the change log's Restore shows exactly the
      difference; 'none' -- said only. One toast says what was changed on
      another device, that theirs was kept, and where this device's went
      (`_woAsideSay`). Words put together need nothing set aside: entries
      `keep: 'merged'` only make the Songbook read what is stored
      (`_sbTakeStored`, or `_sbTakeBook` for a standalone book), because its
      2-second poll counts this device's own save as nothing new. The LCD and
      the Builder take it through the order sync, which noted this device's
      items as seen.
    - **See both** (the operator, the same day: "if I use Mine will it apply
      to everyone? could we preview it first ... and revert back ... if we
      don't like the latest?"). The warning's action opens `#woBoth`
      (`_woBothOpen`, z-index 10050, the whole screen on a phone): a card a
      part, song or section (`_woBothCards`), what is in use NOW -- read again
      (`_woBothRead`), not as it was at the clash -- beside this device's, a
      field at a time (`_woBothGet`, `_woBothText`: a song's words as the copy
      shows them, a key as a key, slides slide by slide, a section taken out as
      taken out). `_woDiffLines` (pure, over `SBQ._lcsMap`) pairs the lines:
      only in the one in use red, only in this device's green, a changed line's
      changed part marked (`pre/mid/suf`); `rows` keep the two level side by
      side, a verse taken out blank opposite, and `_woDiffSlide` moves a run
      only one side has to start at a section's tag or after a blank line --
      the first place found cut a verse in two where a chorus repeats. On a
      phone one list, each stretch's lines in use then this device's.
      **Keep the one in use** changes nothing. **Use mine** (`woBothUse`)
      reads again, keeps the one it replaces FIRST (`_woBothKeepBefore`: a
      song's as a version, "Before <name>'s version, <time>"; anything else
      of a service as a change-log file of the service as it is; a failure
      changes nothing), then writes this device's values straight into what
      is stored (`_woBothWrite`: the row, the template or the book's song,
      read back; a song's slides split again when the words on the wall
      changed; the order's `last_edited` moved), so every device has it
      within seconds; this device's Songbook takes it (`_woBothAfter`).
      **Undo** (the toast and the card) writes the one before back only
      while what Use mine wrote is still what is stored (`expect`): changed
      since, it is left as it is and said, the one before still kept.
    - **The base after a clash is this device's copy** (the full save's
      `_noteStored`; the quick save's `noteBases`, even for a row it did not
      write because all it changed was set aside): its next save, with nothing
      new, takes the stored value and sets nothing aside again.
    - **A key moved saves only the key** (`collectOrderItems`): it wrote the
      words the copy showed as its own whenever the key was not the song's.
      Words transposed in place (the retired Song Order) still differ from the
      master and are kept by the line after.
    - **Save version 2** (gotcha 192), page and route: copies from before this
      are told to refresh; once it is live, `update app_guard set min_save =
      2;` makes the database refuse their order saves.
    Not covered, said rather than discovered: two devices changing the same
    line at the same moment keep whichever reached the database first (the
    other is set aside, never lost); a standalone songbook's non-word clashes
    (notes, links' order) are said but kept nowhere -- it has no change log.
    `tools/slow-device-clash-harness.js` checks it (103 checks: the merges
    on their own, two devices through the real `saveOrder` and `syncItems`, a
    standalone book, the set-aside step and See both against stand-ins --
    the diff, Use mine, the one before kept, Undo and its refusal -- the
    wiring), with 41 mutation cases; `--expect-broken` against master fails
    the replay.


196. **A song's chords in print: a long line cut into rows, each row's
    chords over its own words, and a chord after the last word in
    brackets.** From the operator (2026-12-18), on the 25 Dec Word export
    with two columns: "theres a few chords stacks over a lyric line. It
    should be one lyric line 1 stack of chords", a long line's chords should
    "sit according to right position of the lyric line" where it carries on
    to the next row, and a chord played after the lyric marked so "the
    musicians know that the chord is a passing chord". Asked, they chose
    brackets.
    - **Why the chords stacked**: Word was given each chord on a tab stop at
      its letter in the WHOLE line (`_sbWordChordLay`), and the words left to
      wrap in a 221pt column; every tab stop past the column's edge put its
      chord on a line of its own. Now `_lbdDocxSongRows(lines, z, colW)`
      (pure) cuts a chord line and its words into rows before Word sees
      them -- the Songbook's own `_sbWordSplitPair` (gotcha 187), at a word,
      each row's chords over its own words; chords over no words by
      `_sbWordSplitChords` -- in two columns (fitted at every size tried, so
      the units count the rows) and in one (`fullW`) alike. A row after the
      first is marked `cont`; only the last keeps the stanza's end.
    - **A passing chord** (a chord whose column is at or past the end of the
      words, trailing spaces aside) is set straight after the last word in
      brackets by `_lbdPassing(ct, wt)` (pure): "(A)", several as one
      "(Esus A)", never bracketed twice, a chord over the last letter left
      alone, a chord line over no words left as it is. Word applies it before
      the rows are cut, so the bracket rides on the last row. The printed
      pages apply it too (`_ldocPassingIn`, in `_ldocPages` before
      `_ldoc2cLayout`, rewriting the print clone's chord line text), in every
      song shown with chords, one column or two. The screen's book is left as
      it is; the Songbook's own print and Word are not changed.
    Checked on 25 Dec, every song 2 Col and Chords: Word 365 opened it, and
    "Thou Didst Leave Thy Throne" read one row of chords over each row of
    words, "Esus (A)" after "come to earth,"; the designed pages likewise,
    nothing cut, no chord past its column. `tools/liturgy-two-col-harness.js`
    section 6b, with 8 mutation cases.

197. **The Liturgy Book shows a song's chords as the PDF has them: every
    line one size, a long one carried on with its own chords.** From the
    operator (2026-12-18), on the book's 25 Dec page with Thou Didst Leave
    Thy Throne in 2 Col and Chords: long lines set smaller and their chord
    lines wrapped into stacks -- "I want all the lyric fonts to be the same,
    so that means spill overs should be pushed down or reduce the font size
    for all (whichever is more presentable and readable)". Pushed down.
    - The book's Chords view was the fixed-width grid, each pair too long for
      its row set smaller (`_sbmFitChordPairsIn`, gotcha 38) and a chord line
      left to wrap. Now `_lb2FitChords` (every draw, zoom and resize) places
      every song shown with chords on the designed page (`.ldoc`) as the
      printed pages do -- `_ldoc2cFitPairs` over `_sbvFitPlace`, class
      `ldoc-chpl` (it was `ldoc-2c-pl`): the words in the liturgy's face at
      its words size, a long line broken at a word with its chords on the
      row they are played on (the row after indented), each chord over its
      letter, a passing chord in brackets (`_ldocPassingIn(body)`). One
      column and two, on the screen and on paper (`_ldocPages` now places
      one-column songs too). A page that is not the designed one keeps the
      old fit. Never under words being typed on.
    - **Before the words are typed on** (`_lb2EditStart`), `_ldocUnplace`
      takes it all off: each chord line's own text back (`cl.__pass`, which
      `_ldocPassingIn` keeps, so a bracket is never saved into the song), no
      spans, no breaks. The edit's own check compares what is shown with the
      stored lines, and a leftover would fail it or be saved.
    - **`_sbvPlace` measures on the screen and sets in the line's own
      pixels**: under the book's CSS zoom the two differ (gotcha 71), so the
      measured offsets are divided by the line's ratio (`zk`, rect width /
      offsetWidth, 1 within 1%). The Songbook's song view, unzoomed, is as it
      was. Measured on 25 Dec at 110, 120 and 160%: 61 of 66 chords within
      1.5px of their letter, 5 moved right off the chord before, none past
      its column, every chord row one row high; a double-tap opened the words
      plain and Escape put the placing back.
    - **Never a clash** (the operator, the same day, a screenshot of "there"
      under F#m: "please ensure no clashes with lyrics and chords"). The
      lines are broken for the width they had when placed; when the column
      then got narrower -- the pane resized with a zoom chosen, whose resize
      handler left everything as it was, a scrollbar, the Design panel --
      the browser wrapped a line by itself, under the chords set for the row
      after it. So a placed line is `white-space: pre` (it breaks only where
      `_sbvWrap` broke it; a narrower column can push it past the edge, never
      under a chord), every placed song is watched (`_lb2WatchChords`, a
      ResizeObserver, placed again 60ms after its width changes, never under
      typing), a resize with a zoom chosen places the songs again, and a song
      with no width yet is not marked placed (its chord line would have no
      size). A hidden browser pane runs no animation frames, so a
      ResizeObserver never fires there: test by a `resize` event. Measured at
      700, 900 and 1280px and 100-130%: 713 chords, none over a word, a
      heading or another chord, none past its column; the printed pages
      likewise.
    `tools/liturgy-two-col-harness.js` sections 6c and 6d, with 12 mutation
    cases.

198. **A chord card is practised on: the editor fits the keyboard, a chord is
    renamed on the sheet, the chords are drawn to play along with, and each
    is struck in a rhythm.** From the operator (2026-12-18), on the editor
    ("increase the width of the window to fit all the octaves") and In
    context ("show a way to see the guitar tab / piano key side by side"):
    rename a chord so the songbook shows it, and the tempo, staccato, "2
    times or 3 times and in what beat". Asked: a rename is THIS songbook's,
    and the rhythm is the playing section's with a card's own over it.
    - **Wide** (`cc-wide` on `#sbmSheet`, set by `_ccPaint`: the editor, or
      the chords drawn): on a desk `min(1100px, 100vw - 32px)`. The songbook
      sheet's own desk rule is `width: min(460px, 92vw)` -- the card's
      `max-width: 640px` never mattered -- so it is `width` with
      `max-width: none`. The editor's keyboard (C2 to C6, 29 white keys) is
      26px a key there and needs no scrolling; a phone still scrolls it.
    - **Rename** (the pen by the name, card and editor: `_ccRenBtn`,
      `_ccRenHtml`, `_ccRename`): only this chord or every one of its name
      (`L.same`, so D/F# is not D) on this sheet. `_ccRenPlan` reads the
      copy's words (`_sbmLinesOf`; formatted words are refused, as the line
      transpose refuses them), renames each chord with `lhcChords.renameIn`
      (brackets kept, the next chord's column kept where the spaces allow,
      one space always left) and refuses a name that stops the line reading
      as chords. The CARDS are written first (`_ccWrite`, read back), then
      the words (`_sbSetCopyWords`: the copy, its LCD slides if they change,
      the saves and the live nudge), so a refused card write changes
      nothing. A card renamed keeps its old name as `was`, and `cardFor`
      answers it too: the other services that still sing F keep the card
      exactly as it was. Only this F when the card is every F's: a copy for
      this spot, the every-F card left. Undo (the toast) puts back the words
      while nobody has changed them since, and the cards.
    - **Play along** (this device's, `lhc_cc_view`: Names / Keyboard /
      Guitar, `_ccViewHtml`): In context, the song's sections in All chord
      cards and a sequence draw each chord as a tile (`_ccTileHtml` over
      `_ccDiagOf`: its card's keys or frets, else a plain voicing or shape;
      a small keyboard round its notes, `_ccTileRange`; the word it is
      played on, `_ccWordAt`, the whole word its column falls in). A tile is
      the chip's button (`data-cc-act="chip"`, the same `data-cc-step`), so
      it lights as the run plays, pulses on each strike (`_ccPulse`), and
      the sheet scrolls to keep it in sight (`_ccReveal`); a double-tap
      writes it. The sound follows the drawing (`_ccItemOfCard`'s `prefer`).
    - **Rhythm** (`lhcChords`: `normRhy`, `evenHits`, `playDefault`,
      `timeline`, `rhyWords`): `{ len: beats, hits: eighths struck (0 is
      beat 1, 1 its "and"), stac }`. The playing section (`_ccPlayHtml`,
      this device's `lhc_cc_play`: tempo 30-240, beats a chord, held or
      short, struck 1-4 times; the old Slow/Medium/Fast carried over) is
      every chord's; a card's own (`card.rhy`, the editor's `_ccRhyHtml`:
      lasts 1-8 beats, held or short, struck n times or on the beats ticked)
      wins for its chord. `_ccRun(items, { bpm, dflt }, tag)` plays the
      `timeline`: a held strike sounds until the next, a short one about a
      third of a beat (0.32s at most), the run's last held strike rings on.
      A sequence keeps its own speed and beats a chord.
    - **The card's keyboard is C2 to C6** (the operator, the same day, the
      Keys box marked "C2 to C6": `_ccFullRange`, the editor's range, wider
      only for a note past it), so the card is wide on a desk too; a narrow
      card scrolls it, the chord's notes in the middle. **The pictures are
      10px bigger** (142px, the keyboard 56px tall).
    - **A tap on a picture opens the chord large** (`_ccBigOpen`, `#ccBig`,
      z-index 3900 over the card's 3790): nearly the whole screen, its name,
      the word it is played on and its place in the row, a keyboard round
      its notes (`_ccKeysRange`) or a guitar box with its strings named,
      Keyboard / Guitar tabs, its notes, its card's rhythm and word on
      playing, Play, One note at a time, and Write how it is played (the
      editor at that spot). It sounds as it opens; the arrows, the arrow
      keys and a swipe go through its row. Closed by its X, a tap outside it,
      Escape (caught before the card's own Escape, which would close the
      card too) or the device's Back: it pushes a history entry
      (`{ ccBig: true }`) and takes it back when closed any other way, never
      twice (`_ccBigClose(fromBack)`). Centred by auto margins, not
      `justify-content`, or a card taller than a phone loses its top.
    - **Next runs on through the song** (the operator, 2026-12-18, the next
      arrow greyed at "4 of 4": "the next button also allows to play the
      subsequent line chords - all the way to the end"). A chord of the
      sheet -- a tile under a line, or in the song's sections -- opens with
      EVERY chord of the song a step away (`_ccBigSong(spot)`: the sheet's
      spots line after line, each with the word it is played on, read from
      the lyric line under its chord line by its column, and its section),
      at the one tapped. The sub says "on “Jesus” · Chorus · 13 of 120"; the
      line it is played in is shown with its word marked
      (`_ccBigLineHtml`); the next arrow is gold when it goes on to the next
      line (`is-across`), and the first chord of a new line says "Next line".
      Greyed only at the song's last chord. A sequence's steps go through
      its own row, as before.
    - **The pictures 10px bigger again** (the same day): 152px wide, the
      keyboard 64px tall, the name 22px; a phone's three a row, the keyboard
      58px.
    - **The chord large smaller on a desk** (the same day: "decrease the
      overall size of the full screen chord by 20%", then "by 15%" more):
      `.ccb__card` is `transform: scale(.68)` (0.8 x 0.85) from 821px wide --
      1320 wide drawn 898 at 1400 x 780, centred, a tap just outside it
      closing it. A transform, not `zoom`, which browsers lay out
      differently (gotcha 71). A phone keeps the whole screen.
    - **The pictures a fifth bigger** (the same day, after two rounds of
      10px): 182px wide, the keyboard 77px, the name 26px, the notes 14px and
      the word 16px, the guitar cells 22px -- every size x1.2; still four to a
      row in a line. A phone keeps three a row: its keyboard 70px and name
      24px, its notes and word 12 and 14px so they fit.
    - **Then a fifth wider** (the same day: "increase the width of the
      overall card and the keys as well by 20%. It's still a bit difficult to
      read what note to play"): 218px. The keyboard fills the card, so every
      key widens with it -- measured, a white key 8.4 to 10.3px; still four
      to a row at 1400px. A phone keeps three a row.
    - **A quarter bigger, the names on the keys, and the hands** (the
      operator, 2026-12-22: "I want the note names on the keys (bold) ... it
      will help also to advise which note(s) should be left hand and which
      are right. The chords (up to 4 notes) on the higher octave should be
      right hand while the bass note(s) much lower is the left"; then "widen
      the keys please by 15% ... increase the font size by 15%"). The
      pictures are 313px wide, the keyboard 110px, the name 37px, the notes
      20px, a key's name 14px (13px under a black key); a phone has two a row
      (it was three), or the names would not fit. The chord large keeps whole
      octaves, so only its black keys widen (`--cc-bw`, a black key's share of
      a white one, 0.6 elsewhere, .69 there; the key's place reads the same
      share), and their names go under them, as on the small pictures.
      `lhcChords.hands(notes)` (pure) splits a voicing: the right hand the
      chord on top, at most four notes within an octave of the highest; the
      left what is under it; three notes or more all within that octave give
      the lowest, the bass, to the left hand. `_ccKeysHtml(..., o)`: `hands`
      marks each lit key `is-lh` (blue) or `is-rh` (the card's teal), never on
      the keyboard written on; `bare` names a note without its octave (the
      small pictures). A small picture names only the keys played, in bold; a
      black key's name goes just under it in its hand's colour, as the key is
      too narrow. Under a keyboard, `_ccHandsHtml`: "Left hand" and its notes,
      then "Right hand" and its, low to high -- in the pictures, the chord
      large, and the card's Keys and plain chord. A guitar keeps its list.
    `tools/chord-cards-harness.js` sections 7b to 7d check it (260 checks
    in all), with 107 mutation cases in all.

199. **The Songbook's Refresh goes to what changed.** From the operator
    (2026-12-18), on the "This songbook changed on another device" banner:
    "everytime a user hits the refresh, can they be directed to the part that
    was changed?" Refresh opened the book again on the song the reader was on
    and said nothing of where the change was.
    - **What the reader sees is noted twice**: as Refresh is pressed and once
      the book has the change (`_sbmRefreshSnap`): every song by WHICH COPY OF
      WHICH SONG it is (its library song and which time it comes, never its
      id: a standalone book's ids carry their place and are renumbered by a
      move, gotcha 20), its name, the key it is sung in (`_sbmStepsOf`), its
      version, its words a line at a time (`_sbmLinesOf`: the song view's own
      blocks; formatted words that are not one line a block as their text), and
      its choir parts (`_sbVoiceLines`, by part, section and words).
    - **Compared** (`_sbmRefreshDiff`, pure, over `SBQ._lcsMap`): a line new
      or changed is marked where it is now; lines only taken out are marked at
      the line that now follows them (`_sbmChangedAt`); the section a changed
      line is in is named (`_sbmSecAt`); choir rows by their ids now; a song
      added; songs taken out or moved only said. The choir parts are compared
      only when both notes have them, and the second note waits up to four
      seconds for the parts Refresh read again (`_sbmRefreshAfter`).
    - **Gone to** (`_sbmRefreshShow`, `_sbmRefreshGo`): the song in front
      first when it changed, else the first that did as sung, opened without
      a scroll to its top (`sbmSelectSong(sid, true)`) -- only on the reading
      surface: in Page view it is said, nothing is drawn over the pages. A
      toast: "Changed on another device: <song> -- 1 line in Chorus", with
      **Next** (ten seconds) to each other song that changed. Nothing seen
      changed is said too.
    - **Lit** (`_sbmRefreshLight`): the changed lines (`#sbmLyrics` blocks by
      their place), choir lines (`.vl-ln[data-line-id]`), the Key cell or the
      title, amber (`.sbm-chg`) for about three seconds, found again every
      400ms because a redraw makes new lines, the first brought into sight
      once, a third of the way down.
    - Both Refreshes do it: the banner's (`sbmLiveRefresh`, after the book is
      open again and the reader is back on their song) and More's
      (`sbRefresh`, 400ms after its redraw).
    `tools/songbook-refresh-goto-harness.js` checks it (36 checks: the lines,
    the comparison, the order and the toast, the wait, the wiring), with 20
    mutation cases.

200. **An order's Reload goes to what changed, in the Liturgy Builder, the
    Liturgy Book and LCD Projection.** From the operator (2026-12-18), once
    the Songbook's Refresh did (gotcha 199): "can the same be done for
    liturgy builder/book and LCD?" Reload order (the banner, the offline
    bar's Refresh) kept the step but said nothing of where the change was.
    LCD Projection showed the first change only (gotcha 191). In the builder
    a target kept from a banner sent the reload looking for LCD slide boxes
    that are not there: it gave up quietly and RETURNED before the scroll
    was put back, so the page sat at its top. An open Liturgy Book kept the
    old order's words: nothing drew it again.
    - **Noted as the order is read again** (`_orderSyncReload`, in
      `_orderSyncResume`): `see` -- in the builder (the book open over it or
      not) the whole order as the export's model has it (`_woSeeSnap` ->
      `_woSeeSnapOf`, pure: sections, and each part's name and words a slide
      at a time, a song's key from its line); in LCD Projection its sections
      only (`_woSeeSecs`), its items being the tick's own -- plus `book` and
      `quiet`.
    - **Compared** (`_woSeeDiff`, pure, over `SBQ._lcsMap`), in the order the
      page now has: a section added (said once, not part by part), renamed,
      moved, its notes, parts taken out of it; a part added, moved (and from
      where), renamed, its words -- the first slide that changed -- and a
      song's key. Sections taken out are counted.
    - **The tick keeps every change** (`_orderSyncTargetFor`): edits first,
      then additions, then moves, each group in the order the items stand,
      each with `what`; the first is the target, `more` the rest. LCD's queue
      is those (`_woSeeOfTarget`; an edit with no slide named is "changed",
      as a part may only have been renamed) and then the sections compared.
    - **Gone to** (`_woSeeQueue`, `_woSeeStart`, `_woSeeGo`, `_woSeeTell`):
      the resume draws an open Book again (`_lb2Rerender(true)`), makes the
      queue once the step is back, and: in LCD Projection the first through
      the rail's own reveal as before -- its toast now the queue's -- and the
      rest by the rail's focus, never selected (the slide on the wall is the
      congregation's); in the builder its scroll put back, then the first
      brought into sight and lit. A toast: "Changed on another device:
      Confession -- slide 2 changed · 1 more", with Next. A reload the
      builder made by itself, being quiet (gotcha 186), does not move the
      page: every change is lit where it is, and the toast offers Show.
    - **Lit** (`_woSeeLight`, `.wo-chg`, amber): the slide when it is shown,
      else the part, else its section's heading (`_woSeeEl`: the book's
      `.ldoc-part[data-part]` and `.ldoc-slide`, the builder's
      `.lbw-el[data-song|data-item]` and `.lbw-slide[data-idx]`), found again
      every 400ms for three seconds as the page redraws; a part folded under
      its section is unfolded first. In LCD Projection the rail's own light.
    `tools/order-refresh-goto-harness.js` checks it (39 checks: the tick's
    list, the note, the comparison, the words, each place's queue, going,
    quiet and Next, the wiring), with 25 mutation cases.

201. **A standalone songbook adds its songs from inside it, as a service's
    does.** From the operator (2026-12-19), on LHC Caroling 2026's song list:
    "for standalone songbooks, can you also allow the user to add songs from
    it. Allow them to add existing songs and also new songs". Add a song was a
    service's alone (`_sbmOrderBook()`): a standalone book said to add from
    Song Finder with the bookmark button.
    - **Every way in** asks `_sbmCanAdd()` (a service's book, or a standalone
      one): the song list's Add a song, its folded rail's +, the phone's list,
      More, and an empty book's page. Move to section stays a service's.
    - **The sheet** (`_sbmAddSongBook`): no "Sung in" -- a book has no
      sections -- but where the song goes: **After "<the song in front>"**
      (the default) or **At the end of the songbook**; then the search, the
      library list (a song the book has disabled, "In this songbook") and Add
      New Song, worded for a songbook.
    - **A library song** (`_sbmAddToBook`): an entry numbered by a place no
      song holds (`_sbStandaloneEntry`, which `_mdsAddToBook` now shares),
      put after the song in front -- after the last song of its medley, never
      inside one (`_sbmBookAfterIndex`, gotcha 42) -- or at the end, through
      `_woSongsChange` (so saved, with the book's own Undo on the toast:
      "Added ... as song 7. Drag it in the song list to move it."), the song
      put in front, the device's songbooks list count kept
      (`_sbStandaloneListCache`). Refused while the book's saves are held
      (gotcha 181).
    - **A new song** (`sbmNewSong`): the library's Add Song form over the
      songbook, as a service's (gotcha 130), and once saved the song goes
      where the sheet said -- only while the same book is still open.
    - **The book's save tells the others when its songs changed**: a
      standalone book's full save that lands with another song list than it
      last saved calls `_sbmLiveSend()` (gotcha 32), so other devices hear of
      it at once and this device takes its own change as seen. Adding, taking
      out and reordering a song never did, and the writer could banner
      itself half a minute later.
    `tools/standalone-add-song-harness.js` checks it (26 checks), with 16
    mutation cases.

202. **A part saved with no slides must not stop an order opening.** From
    the operator (2026-12-21): the 25 Dec order "is blocked, I can't access
    the liturgy builder and LCD, but the songbook is ok". An "Offering"
    liturgy part, added to a new section that day with no words, was saved
    with `slides: []` (a save drops blank slides), and a loaded part's
    `content` is an OBJECT (`{}` for a liturgy, `{ reference, subLabel }` for a
    reading), never its words. `collectOrderItems` -- which `snapshotCurrentState`
    runs as `selectOrder` opens the Builder or LCD Projection -- fell back to
    `item.content.split(...)` for a part with no slides and threw, so neither
    step opened; the Songbook never reads liturgy. It now splits only a
    string (a liturgy or a reading alike) and keeps the part with no slides.
    Any reader of a loaded part's words must allow for none.
    `tools/liturgy-builder-harness.js` (A part with no slides), 2 mutation
    cases.

203. **A slide is deleted or dragged on its own in the Builder, and a size the
    app never wrote is never drawn.** From the operator (2026-12-22), on the
    25 Dec order: "I want to be able to delete an individual slide along with
    it's content and also drag them to any part", and, circling two slides of
    "The Opening": "why smaller?".
    - **Every slide of an open liturgy or reading** carries a grip and a bin
      (`_lbdSlideTools`): in the page's margin beside it on a desk, at its
      left on a phone; shown on hover, or on the slide the cursor is in. The
      bin (`lbdDeleteSlide`) asks first (`_lbdAskRemove`), then one Undo step
      with the ten-second banner (gotcha 178); a part's only slide asks to
      remove the part instead, since it would be left with no words (gotcha
      202). The grip (`data-grip="slide"`, heard in `_lbdOnPointerDown` BEFORE
      a part's and a section's grip, or it would drag the section) moves the
      slide by pointer events (`_lbdSlDown` / `_lbdSlMove` / `_lbdSlEnd`, a
      gold line where it would land, a folded part outlined to take it last):
      within its part, or -- a liturgy's -- into any liturgy part in any
      section (`_lbdSlOk`; a reading's verses stay in their reading). The drop
      is `_lbdSlideMove`: the slide OBJECT moved (its formatting and own
      background go with it), both parts renumbered, one `_lbdChange`, Undo on
      the banner naming the part it went to. A part's only slide is not taken
      out of it. Known limit, as gotcha 170: LCD Projection's
      `sectionBackgrounds` are keyed by a slide's place, so a background set
      there stays with the place.
    - **The smaller lines** carried `font-size: 0.95rem` / `15.2px` in their
      `richHtml`: the LCD's All Slides editor's own size
      (`.wo-all-slides-editor { font-size: 0.95rem }`), copied in by the
      browser when lines were joined or pasted there. The Builder drew them
      small, and the wall drew them at 15.2px against 125px -- tiny. Every
      size the app's own tools write is a whole px (the LCD's 6-200) or pt
      (the Builder's menu), so `window.lhcSizeKept(v)` keeps only those and
      `window.lhcDropStraySizes(html)` takes any other font-size out of the
      style attributes and touches nothing else (a part may open a tag it does
      not close, so it is never parsed and written again). Used by
      `_lbdRichStyle` (the Builder and the Liturgy Book), `_projectionHtmlRich`
      (the wall, the Program preview, the presenter overlay) and All Slides'
      save (`saveAllSlidesModal`), so orders already saved draw right and none
      are stored again; a save from the Builder drops them from the data.
    `tools/builder-slide-move-harness.js` checks it (39 checks, running the
    size rule, the Builder's reader, the move and the delete against stand-ins),
    with 12 mutation cases.

204. **A chord copied keeps its tailored notes, by the card or in the words.**
    From the operator (2026-12-22): "when copying and pasting a chord from an
    earlier part with an already tailored (adjusted) chord, copying that
    chord will retain its notes and when transposed, those notes will be
    transposed as well". Asked, both ways to copy, and the notes moving with
    the song's key -- which a card already does, by the key it was written at
    (`step`, gotcha 174). A card is made for one place (its spot), so a chord
    copied to another place came back plain.
    - **The engine** (pure): `lhcChords.cardCopy(src, { at, chord, by, when,
      id })` -- the notes, frets, `step`, style, rhythm and words, with its own
      id, place, chord and maker (no place: every such chord; an old name,
      `was`, does not travel). `pasteMatches(before, after, rows, items)`:
      which chords a paste brought -- a place that had no such chord before --
      and the copied card each takes: the same chord on the same row (a chord
      row the copy came from, words key, no trailing spaces) and place, else on
      the same row, else, when one chord was copied, that one. A row nothing
      was copied from takes nothing unless one chord was, so a chord typed is
      not a paste.
    - **What was copied** is `_ccClip` (this page only, like a clipboard):
      `{ from: 'card' | 'words', items: [{ chord, line, k, card, where }], text,
      used }`.
    - **On a card:** **Copy these notes** (a card with notes or frets) and,
      on another chord of the same name (`_ccClipFor`: not the card it came
      from), **Paste the notes copied from Em (Verse 1 · ...)**. The card made
      for this very chord takes them in place, keeping its id, so its
      recordings stay with it; else a new card for this place. Undo on the
      toast. Another song's card pastes too: the key it was written at goes
      with it, so it sounds the same.
    - **In the words:** the Songbook's Lyrics & Chords editor (`__sb__` mode
      only) tells the cards what a copy or a cut took (`_lyrClipTell` ->
      `WO.ccClipTake`: the editor's words, where the copy started and ended,
      the clipboard's text): each chord on a copied chord row, or over copied
      words -- the editor copies the chords over words with them -- with a card
      made for its own place, remembered in the words' key (the editor shows
      the key sung). Every paste tells them what went in (`_lyrPasteInsert` ->
      `WO.ccClipPasted`): what was copied, line endings and trailing spaces
      aside, marks the copy pasted for that song. The Songbook's save
      (`sbSaveLyricsFromModal`'s commit) reads the words before
      (`_sbmLinesOf`), saves, then `_ccClipLand` gives each chord the paste
      brought a copy of its card, unless its place has a card already, and
      says so ("The pasted chord keeps its notes: Em").
    - Not done: the song library's own editor (the cards are the Songbook's),
      and a copy from the song view's words, which are not the editor's.
    `tools/chord-card-copy-harness.js` checks it (40 checks), with 15
    mutation cases.

205. **Nothing in a service changes by itself: what used to come in on its own
    waits as an update, and Keep as is stays kept.** From the operator
    (2026-12-22): "ensure that the liturgy, as well as each of the sections and
    subsections and songs, liturgy, slides, or anything else added to the
    liturgy builder for any given week, will not be wiped out or rearranged
    automatically". A read of the change logs of 20, 24, 25 and 27 Dec found no
    save that wiped or moved anything since the 16-18 Dec fixes (gotchas
    186-196): the changes were people. What still changed a service by itself
    were the writers below, and asked, the operator chose "Ask first" for all
    of them and a name asked once a device.
    - **Updates for this service** (`_woAsks`, `_woAskSet(order, kind, list)`;
      the pill `#woAskPill`, bottom right, and the window `#woAskSheet`): each
      ask is `{ key, title, text, run, keep }` for one order and one kind --
      `follow` (a reading the Roster changed or took out, `_woFollowAsk`, one a
      reading), `fill` (the Roster's readings the order lacks, `_woAskFill`,
      never one noted as taken out), `prayer` (`_woPrayerAsk`), `mend` (a
      reading cut short, gotcha 80) and `song` (a song's words changed in the
      library, `_woLibAsk`). A kind is set whole each time it is worked out, so
      what no longer differs stops being asked. **Update** (`woAskUpdate`)
      runs it -- the old writer with `allow` (`_woFollow(why, roles)`,
      `_woPrayerIntoData/Lcd(..., true)`, `_woMendReadings(true)` ->
      `_woMendApply`, `fillReadingsFromRoster({ auto: true })`, `_woLibTake`);
      **Keep as is** (`woAskKeep`) notes the key in
      `template.autoDeclined` (merged name by name, `SBQ._TPL_MERGE`), so no
      device asks again until what it would put in changes -- the key carries
      the reference, the prayer's or the words' hash (`_woAskHash`); the
      prayer's Keep also notes it as given (`_woNotePrayer`). Shown wherever
      the service is open (`_woAskHere`: `#worshipOrderView` on screen, or the
      Songbook) -- that view has NO `active` class, and a test for one hid the
      notice. The service page's "Update the order now" is a press, so it
      still runs (`followRosterNow` -> `_woFollow('manual', true)`).
    - **Still automatic, on purpose**: a song's TITLE and writer from the
      library (labels), the Prayer of the Day noted when the words are already
      there (plan 'note', one template key), and every merge rule of gotchas
      186-196.
    - **LCD Projection draws a part's own words.** A liturgy part stored with
      its slides -- none, when somebody emptied it -- is never filled with the
      library liturgy's words, at the first draw or in the late refill
      (`Array.isArray(item.slides)`); only a part stored with no slides field
      at all (none exist) falls back. Before, an emptied part showed the
      library's words and the next save stored them.
    - **Who's editing?** (`_woWhoMaybe`, from `_ologAfterSave`): asked once a
      session on a device with no name (`_sbmMe`), after a change saved in the
      Builder, the Liturgy Book or LCD Projection, never while a field is typed
      in, over another question, in the Songbook (it asks its own way) or the
      read-only preview. Kept as the Songbook's `lhc_sbm_me`, so the change log
      and the clash warnings name the person ("Edits on an unnamed device"
      named nobody on 20-27 Dec).
    - **The change log files what the database stored** (`_ologStored`, in
      `_ologWriteNow`): the order read back after the saves, this device's copy
      only when the read fails. A stale tab's file used to be its whole old
      copy while the database kept the right one (20 Dec, four times), and a
      Restore from it would have put the old arrangement back.
    `tools/no-auto-changes-harness.js` checks it (30 checks), and the six
    harnesses that pinned the old automatic behaviour now check the asking;
    18 mutation cases.

206. **Whatever is taken out of a service is kept for 60 days, and put back
    from the change log.** The net under gotchas 186-205, from the same
    request (2026-12-22). `migrations/2026-12-22_removed_parts_safety_net.sql`:
    an AFTER DELETE trigger on `order_items` keeps every deleted row whole in
    `order_items_removed` (`row_data`, its order, section, and who), and an
    AFTER UPDATE OF template trigger on `orders` keeps every section that left
    `sectionLayout` in `order_sections_removed` (its layout entry and
    `before_ids`, the sections before it, nearest last). Both are security
    definer (the tables' owner, so RLS does not stop them); the page may only
    SELECT. Whatever deleted it -- a person, any copy of the app, a repair tool
    -- the database kept it. **Who** is the `x-lhc-who` header the page's write
    wrapper (`withSave`, beside `x-lhc-save`) sends with every write: the
    device's name (`lhc_sbm_me`), URI-encoded since a header carries Latin-1
    only; read back with `decodeURIComponent` (`_rmWho`). Supabase's CORS
    reflects the requested headers (checked with a preflight). Until the
    migration is run, "Recently removed" says which file to run.
    - **Recently removed** (the change log's list, `data-olog="removed"`,
      `_rmLoad` / `_rmHtml`) is `_rmModel` (pure): each thing once (its latest
      removal), never what is in the service now (`_rmNow`), nor what only
      changed its id -- a liturgy moved to another section (same source), a
      part LCD Projection numbered again (same kind, title and words, gotcha
      154), a song still in that section -- and a removed section's parts
      under it. A part whose section is gone cannot go back alone, except a
      song, which goes back waiting (gotcha 130).
    - **Put back** (`_rmPut`, `_rmPutSection`) is one `_lbdChange` (one
      Undo, the ten-second banner), only in the Builder with LCD Projection not
      in the page (gotcha 35): a part into its section before the part whose
      `sortOrder` came after it, its section no longer noted as emptied of it;
      a section after the last of `before_ids` still there (else first), with
      its parts. **Each id is forgotten as seen** (`_woForgetSeen`): the save
      skips an id this device saw that is no longer stored, taking it for
      another device's deletion (gotcha 188), so without that Put back lasted
      until the next reload. **The change log's Restore had the same gap**:
      `_ologApply` now forgets the ids the version brings back.
    `tools/safety-net-harness.js` checks it (23 checks: the SQL, the header,
    the list and Put back run against stand-ins), with 13 mutation cases.

207. **A written-out passage: the exact notes, on a note grid, as music,
    played as written.** From the operator (2026-12-22), with a piano and
    voices score: "will it be possible to write the manuscript within the
    chord area and the system help to play out exactly how it's written?" --
    the chords and words staying the song's page. A chord card holds one
    chord's notes; a passage holds a run of them.
    - **Kept with the cards**: `display_style.chordBook.pass`, each `{ id,
      name, at ('section#run' or ''), meter, bpm, bars, notes [{ m, s, d, h
      }], marks [{ t, k: 'roll' | 'hold' }], step, by, when }`. A note is a
      MIDI pitch, its start and length in SIXTEENTHS from the passage's
      start, and its hand. `step` is the key it was written at, as a card's:
      shown and played moved by (the key sung - step). `lhcChords.normPass`
      is the only reader (a time not offered is 4/4; a note at a place
      already taken is dropped; the bars grow to hold every note). **A book
      with only passages is not empty**: every write tested `cards.length ||
      seqs.length` and would have deleted it -- they ask `bookEmpty` now.
    - **The timing** (`passClock`, `passEvents`): steady at the tempo, which
      counts a dotted quarter in 6/8, 9/8 and 12/8 (`passBeat`); a held
      moment lasts 1.75 times its longest note and everything after waits
      for it; a rolled moment's notes go from the lowest up, 35ms apart.
    - **The music** is ABC (`passAbc`, pure) drawn by abcjs, fetched from
      jsDelivr the first time it is shown (`_ccAbcjs`, version pinned; a
      failed load takes its tag out and is tried again; offline the page says
      so and the grid and playing still work). The right hand on a treble
      staff, the left on a bass, braced. Notes struck and let go together are
      a chord; a note overlapping another of a different length goes to a
      second voice on the same staff (`passLayers`, stems up and down). The
      key is the key sung (`_sbSungKey`, else the first chord); a note is
      spelt as the key has it, with a sign only where the bar needs one, a
      bar line letting the signs go (`passAbcNote`). A note over a bar line
      is tied; rests a beat at a time (`passRests`); **notes within a beat
      are written with no space between them**, which is how ABC beams them.
      `marks` says where each struck note is in the text, so the playing can
      light the drawn note (`abselem.elemset`, found by `startChar`).
    - **abcjs sizes the box it is given** (an inline `height` and `overflow:
      hidden`), so it draws into an inner box (`.cc-ps-svg`): given the
      padded frame, it cut the bass staff off. A phone's is laid out at 520
      and scaled to the screen (`responsive: 'resize'`).
    - **The grid** (`_ccPrHtml`): a row a pitch (C2 to C7, wider for a note
      outside), a column a sixteenth, bars and beats ruled, the black keys'
      rows grey; the pitches stick at the left, the bars at the top. A mouse
      clicks a note in (dragged, as long as the drag), drags a note to move
      it and its right edge to change its length. A finger TAPS a note in and
      taps one to choose it; only a chosen note takes the finger's drag
      (`touch-action: none` on `.is-sel` and its grip), so the grid still
      scrolls. The arrows move the chosen note (Shift: an octave or a bar),
      Delete takes it out, Ctrl+Z and Ctrl+Y undo and redo (`_ccPsKey`).
      **The note length chosen is for the NEXT note**: a note just put in is
      chosen, and a length that also changed the chosen note changed the
      note just put in -- Shorter and Longer change a chosen note's.
    - Every change is `lhcChords.passOp` (pure: add, chord, move, len, hand,
      del, mark, bars), a step of the editor's own Undo; a drag is one step.
      Add a chord puts a chord's notes at the line -- its card's notes where
      the song has a card for it, else a plain voicing -- split between the
      hands (`hands`).
    - **Playing** (`_ccPsPlay`): every note scheduled at once through the
      cards' own piano and output; each moment struck lights its notes on the
      grid (`data-cc-step '<run>:<sixteenth>'`, through `_ccMarkNow`) and in
      the music (`_ccPsLight`), and the grid follows. `_ccStop` takes the
      lights off.
    - **Ways in**: the song's chord cards (Written-out passages, with Play)
      and a chord's card, which lists its section's passages and offers to
      write one for it. Its page plays it (as written, 3/4 or half speed) and
      shows the music or the grid; Change the notes opens the editor, the
      passage moved to the key sung. Closing with notes not saved asks; Save
      keeps the passage.
    `tools/chord-passages-harness.js` checks it (80 checks: the stored
    passage, the timing, the ABC, the changes, the sheet run against
    stand-ins, the wiring), with 22 mutation cases.

208. **Instrument parts: each player's own chords in place of the song's,
    one part a device; the words everyone's.** From the operator
    (2026-12-22): "what if the guitar chords, piano chords and bass notes are
    all different, how we all write our own chords?" They chose chords on
    the sheet, built first as rows stacked over the song's chords (#665).
    The same day: "adding so much instrument chords would confuse other
    instrumentalist ... allow for a separate view. The vocalist can look at
    the lyrics only if they choose. And if either a vocalist or
    instrumentalist removes a part (lyric or chord) then it will be reflected
    in the other views as well", and "show the instrument rows in print and
    Word too".
    - **Kept with the chord cards**: `display_style.chordBook.rows`, `{ inst
      ('keys' | 'guitar' | 'bass'), at, text, by, when }`, one an instrument a
      line (`normRows`). `at` names the line as `lhcChords.wordLines` does:
      'section#run|words#n' (its section, which time the section comes, its
      words, which time those words come in it) or 'section#run|~n' for a
      line of chords alone. `text` is a chord line by column over the words,
      in the WORDS' key, as the song's own chord lines are; shown moved to
      the key sung. A book of rows alone is not empty (`bookEmpty`).
    - **The words are everyone's, so the parts follow them.** A line's row is
      found by `rowFor` (pure): the row written for it; else -- a line
      repeated, a section sung again, the chorus after each verse -- the row
      for the same words in the same section ('section'), else for the same
      words anywhere ('song'); a line of chords alone only by its place in a
      section of the same name. A verse taken out in Edit takes its rows out
      of every part; a line added takes the row of its words; a line whose
      words changed takes none. Nothing is copied: the rows stay where they
      were written, and the song's words decide which show.
    - **One part a device** (`lhc_sbm_irows`: `part` 'song' | 'keys' |
      'guitar' | 'bass', `capo`; a device that chose rows under #665, `show`,
      takes the first of them). `partLines` (pure) is a part's lines: keys
      their rows (the rest keep the song's chords); guitar its rows, and with
      a capo the shapes -- its row, else the song's chords -- moved down by
      the capo; bass its rows, else the bass of the song's chords (`bassOf`:
      the slash bass, else the root, a lone "/G" that note), worked out ones
      in italics. The controls card has Song | Keys | Guitar | Bass and a pen
      (`_sbmIrChipHtml`); Lyrics Only is the singers'. Choir shows none.
    - **Drawn in the song's chords' place, on a layer of the words' card**
      (`.sbm-ir`, `_sbmIrPlace`), never as lines among the words: the
      drawings' `l:<i>` anchors, the editors, the notepad, the line picker,
      the slides and the chord cards all count the card's lines and read
      their text (gotchas 31, 53). Where the part has a line's chords, the
      song's chord line is hidden but laid out (`sbm-ir-hide`: transparent,
      its spans `visibility: hidden`; a drawing on a chord keeps its place,
      and a tap there opens no chord card, `_ccHit`), and the part's chords
      are placed where the song's are, at the letters their columns name
      (`_sbvPlace`'s rule, broken lines included). A line of words with no
      chords that the part has chords for gets room over it: a transparent
      border, `content-box` (the song view's chord line has a fixed height
      and `.sbm *` is border-box), which `_sbvWrap`'s band keeps over a
      broken line's second half (`__sbmIrRoom`). Room and hiding are set
      BEFORE the lines are fitted, the chords placed after
      (`_sbmFitChordPairs`).
    - **Writing a part** (`sbmInstRowEdit`): every line in the key sung, a box
      over its chords and words in one fixed-width face, what the line takes
      now shown greyed (a repeat's row, the bass of the chords); Copy the
      chords, or the bass of the chords. Save writes only the lines changed,
      into the rows as stored now (other instruments' and other devices'
      left), in the words' key, read back, and this device then shows that
      part. A guitar part is written as it sounds; the capo is applied when
      shown. Closing with chords not saved asks.
    - **Print and Word** (gotcha 187): the print window has a Part row (Song,
      Keys, Guitar, Bass; `_sbPrintPartHtml`, kept as `part` with the print's
      choice, `_sbPrintViewOf`); none chosen is the part this device shows
      (`_sbPrintPart`). With chords shown, the words for paper
      (`_sbBkLyricsHtml(song, part)`) take the part through `_sbPartInto`: a
      chord line's text replaced where the part has its own, a chord line put
      in over words that had none -- with an EMPTY `data-anchor`, every line
      of the song keeping its own, so the drawings find their words
      (`_sbPrintLineMap` and `_sbWordBlocksOf` go by each block's anchor; a
      line put in is anchored to nothing). A song printed with a part takes
      no page ends moved by hand: they are counted in the song's own lines.
      Words that are not a line a block (formatted text) print the song's
      chords. Not in the Liturgy Book.
    `tools/instrument-rows-harness.js` checks it (81 checks), with 34
    mutation cases.

209. **A passage is written straight on the staff; where a click is comes
    from the drawing.** From the operator (2026-12-23), an arrow to the
    staves over the note grid: "would be good if I can write out the notes
    directly on the staff instead of putting it in the grid". The staff is
    where a passage is written now; the grid is the other choice (Write on,
    this device's `lhc_cc_write`), and all there is until abcjs has been
    fetched once.
    - **A place for every beat, from a voice nobody sees.** abcjs spaces
      music by what is in it, so an empty bar has no places in it. `passAbc`
      with `o` (`{ slot, per }`) adds a third voice of invisible rests, one
      each slot (16ths, 8ths or quarters: Beats), on a staff of ITS OWN --
      sharing a staff would send the notes' stems one way -- and abcjs lines
      every voice up, so each rest's `abselem.x` is where a note there would
      stand. `_ccStGeo` reads those, each staff's `absoluteY` (a step is
      3.875 units) and every notehead (`segs`), then takes the voice's staff
      out of the picture (`.abcjs-v<voices>`) and writes the count (1 & 2 &)
      in its room. **abcjs starts the first thing after a bar line at the
      SPACE before it**, so `_ccPsEl` looks a character or two back; the
      reading page's lit and tapped notes missed those notes until then.
    - **A line or space is a number** (`passStep`: middle C 28). What is
      written there (`passOnStaff`) is the key's own note, or as the last
      sign on that line in that bar has it, for that hand (`passAltAt`), as a
      reader takes it. A sign out of the key is kept with the note (`r`: how
      far from the key's own note), or an F sharp written in F came back as
      G flat; it moves with the key. A semitone moved on the grid drops it.
    - **Nothing already written changes under a new note**: over one struck
      then it joins the chord at its length (`passJoin`), else it is as long
      as the length chosen, two notes overlapping being two voices.
    - **The gestures** (`_ccStDown` / `_ccStMove` / `_ccStUp`, asked first by
      `_ccPrDown`): a mouse shows the note it would write (name and length)
      and writes on the click; a note clicked is chosen, dragged it goes to
      another line, beat or staff in one Undo step. A finger's tap writes or
      chooses; held 260ms it aims, the note named and heard as it slides,
      written where it is let go; a swipe scrolls. The count clicked moves the
      line. The arrows move a line or space; the signs are on the note's row.
    - **Whose length the buttons are** is said (Next note / This note): the
      next one's, or, for a note PRESSED (`pick`), its own -- never the note
      just written, which is chosen but not pressed (gotcha 207's rule).
    - **The staff never moves between two clicks**: the note's row is one
      height with a note or none, the picture starts a fixed way over the
      first staff (`y0`: a high note grew it and the next click landed a line
      out), and no tempo mark stands there. What is chosen and the note about
      to be written are on a layer of their own (`.cc-st-ov`), so nothing is
      drawn again until a note is written.
    - Testing: the picture is redrawn in a promise, so wait a tick between two
      scripted presses.
    `tools/staff-writing-harness.js` checks it (82 checks), with 39 mutation
    cases.

210. **A passage starts as its section's chords, its words between the
    staves.** From the operator (2026-12-23), on an empty staff: "Can the
    chord notes already be pre-filled in the notation staff, and the user
    will edit, ammend from there", with "Lyrics" drawn between the staves.
    - **What goes in** (`_ccPsFilled`): `lhcChords.fillOf` reads a section's
      chords off the sheet in order, each with the words sung on it;
      `passFill` makes them notes: a card's own notes (else plain ones), its
      own rhythm (else the playing section's beats, strikes and staccato),
      split by `hands` -- what the pictures show and Play plays, at Play's
      tempo and the song's time signature. A chord over the middle of a word
      takes the word whole ("th-rone": a sheet's columns are not that exact);
      words before a line's first chord go with the chord before; a line with
      no chords strikes the last again; **"/A" by itself is the chord before
      over A** (`over`; the sheet's spots do not count it, so Play passes it
      by).
    - **A chord's words are spread over it**: on its beats while there are
      enough, else its 8ths, else a few together. Nobody has said when each
      is sung; it is a place to start from, and each word is moved.
    - **The words are the passage's**: `words: [{ t, w }]`, one a moment, in
      sixteenths, left off a passage with none. Changing the song's lyrics
      later does not change them.
    - **Room for them comes from abcjs**: the voice nobody sees (gotcha 209)
      has a real note where a word comes, the word its `w:` lyric, so the
      music is spaced by the words; `passPer` puts fewer bars on a line. The
      lyric is taken out with that staff and the word drawn on the layer,
      midway between the hands' notes (`_ccStReach`). Notes low in the right
      hand or high in the left: the music is drawn once more with the staves
      further apart (`passSepTo`; the number padded, so the text keeps its
      length and every place found in it). abcjs's `%%sysstaffsep` is points,
      over a staff's own height.
    - **The lines are closed up** over the room that staff left: each line of
      music is one `.abcjs-staff-wrapper.abcjs-l<n>`, moved whole, and its
      staves in `geo` with it.
    - **Filled in again** (Fill in chords 1-4, Empty staff; under Change on a
      saved passage): which filling a passage still is goes by its content
      (`_ccPsSig` in `D.fills`), so Undo shows the right button and a changed
      note shows none. One's own notes replaced are said, with Undo; another
      section or time fills in again only while nobody has changed anything.
      A passage only filled in is not "unsaved".
    - **A word** is pressed on its row and typed in the bar's field; Enter or
      Next goes on to the next; it is dragged, or moved by the arrows; an
      empty place begins one, as Add a word does at the line. Typing redraws
      the row alone, the sheet a moment after the field is left (a redraw on
      blur swallows the press on Save).
    - The reading page draws a passage with words the same way (`A.read`) and
      lights them as it plays.
    `tools/staff-prefill-harness.js` checks it (90 checks), with 54 mutation
    cases.

211. **An instrument is played into a passage or a card: a digital piano by
    its cable, anything else by the microphone; and a tap names the notes.**
    From the operator (2026-12-24): "Tapping on a note/chord in the sheet
    will reveal the name of the notes, and tapping again will make the labels
    disappear until tapped again", and "I wonder if there's a way for an
    instrument to be connected to the device and the app can detect the
    notes/chords from the guitar or digital piano".
    - **The names** (`_ccStNamesHtml`, on the layer): each hand's notes beside
      their heads, the chord's name over them (`lhcChords.nameOf`). On the
      reading page a moment tapped keeps its names until tapped again
      (`S.named`); Note names shows all (`lhc_cc_names`, this device's), and a
      tap then hides one. On the staff they are the pressed note's, and
      pressing it again lets it go. A tap finds its chord by the drawing's own
      geometry (`_ccStMoment`), so **all music is drawn by `_ccStDraw` now**;
      the older drawing with abcjs's own line wrapping is gone.
    - **A digital piano** is Web MIDI (`_ccInsMidi`): exact. Chrome and Edge on
      a computer or Android, and Firefox on a computer; **no browser on an
      iPhone or iPad**. A chord goes in when its keys are let go, or when the
      next is struck after one was (`lhcHear.gather`).
    - **The microphone** (`_ccInsMic`, opened by `lhcRecAudio.open`, so with no
      voice filters) is weighed a strike at a time by `lhcHear.hear`: the
      spectrum as so much of each note WITH its overtones (multiplicative
      updates). Picking peaks one by one was tried first and heard notes
      nobody played on a guitar. Measured on strings made through a phone's
      microphone: chord names 96 to 100% right, single notes 45 of 45, but a
      guitar's every OCTAVE right only about three times in ten -- two notes
      an octave apart share their overtones. On the one real guitar take in
      `song_recordings` every clear strum was right. A tone must stand 80
      times over the rest (`CLEAR`): noise is under 20, talk under 77, a strum
      in a room 143 and up.
    - **What it hears is asked about before it is written** (Put it in, or
      Enter), unless Put each in as I play is ticked; the app's own playing is
      not listened to. Nothing heard is kept or sent. The microphone and the
      piano are let go on leaving the page, closing the sheet, or if the
      browser opens them after that (`_ccPaint`, `_ccClosed`, `on()`).
    - **Played goes in place** (`passOp` 'played') of what the hands that
      played had there, as long as it was, and the line goes on to the next.
    - **A chord is spelt as itself, not as the key leans** (`chordSigns`: an A
      in F has a C sharp), for what is played, added and filled in.
    - Testing: a stand-in for `navigator.requestMIDIAccess`, or
      `lhcRecAudio.open` answering a MediaStreamDestination's stream with a
      recording played into it. Neither has been tried with a real piano or
      guitar.
    `tools/instrument-in-harness.js` checks it (69 checks), with 41 mutation
    cases.

212. **A whole phrase is played in, in time: its notes, rhythm, tempo, grace
    notes and slides.** From the operator (2026-12-24): "I want the app to
    detect the notes and the rhythm and tempo, even grace notes and slides".
    Play it in > A whole phrase > Record; it stops by itself three seconds
    after the last note and is written at the line in ONE step (`passOp`
    'take': in place of what the hands that played had there), then can be
    written again half or twice as fast or a beat over (`_ccInsLay` takes the
    last one back first), or taken out.
    - **A note has `g`** (the grace notes before it, MIDI, four at most) **and
      `sl`** (slid into: from the note of its hand just before it,
      `passSlide`, else from two half steps under). Anything that moves a
      note's pitch moves its `g` too. Grace notes are ABC's own
      (`{/E2}F4`); a slide's line is drawn on the layer (`_ccStSlidesHtml`),
      and heard as one. By hand: Grace note and Slide, under the staff.
    - **`lhcHear.listen(samples)`** gives what was struck, **`keys(events)`**
      the same from a digital piano, **`written(raw, o)`** the notes. All
      pure. It runs in a Worker made from its own source (`src()`), so
      `lhcHear` may use nothing outside itself.
    - **What separates things was measured, not guessed**, and each rule's
      comment has its numbers. A strike: as bright and as loud as the
      player's others, the two together. A chord struck again or one string
      picked over it: the overtones a note shares with no other rise when it is
      struck and fall while it rings (`grown`); a strike that could be either
      goes by the rest of the phrase. A grace note: by what is new in the
      sound (`fresh`). One line's pitch: YIN (`track`), whose glides are slides
      and whose jumps are hammered notes. (Two more rules for slides were
      written and taken out again once measured: they changed nothing.)
    - **The tempo** (`timing`) carries many readings along and keeps the
      cheapest: a place off the beat costs more, a LOUD one off it most. That
      last rule came from the one real guitar among the practice takes, whose
      quiet strokes a sixteenth before each beat were otherwise read as half as
      fast again in five of seven cuts of it. It follows the player: one who
      slows by a fifth is read right 56 times in 60, and 11 without that. A
      phrase may begin on a pickup.
    - **Measured on made-up strings through a phone's microphone**: the tempo
      right in every phrase; every note of a line in its place and as long;
      grace notes nearly all, slides nine in ten; strummed chords nine in ten;
      picking over ringing strings 95 in 100 by letter. Octaves inside a
      strummed guitar chord are still the weak part (gotcha 211). On the real
      take, 79.6 a minute and every strum on its beat.
    - **It cannot write** triplets in 4/4 or anything shorter than a
      sixteenth: playing is read onto sixteenths (a triplet is written by
      hand, gotcha 213). Two hands on a piano are far better by its cable than
      by the microphone.
    - Recorded by an AudioWorklet where there is one (`_ccInsTap`): on the
      page's own thread a busy moment dropped samples, and a dropped piece is
      a click, which is a note. Counted in, a microphone hears no clicks after
      the count; a piano keeps them.
    - Testing: a player is in the harness (`played`); feed the app
      through `lhcRecAudio.open` answering a MediaStreamDestination's stream.
    `tools/play-in-time-harness.js` checks it (81 checks), with 45 mutation
    cases.

213. **Triplets, a pickup, and a sign that is the staff's.** From the operator
    (2026-12-24), with a piano songsheet of their own to copy: "How do I add
    more notes in case there are solo melody lines and not just chords, also
    how do I write grace notes and triplets in the sheet".
    - **A time is a whole sixteenth or a triplet's place, nothing else**
      (`passT`): thirds of two sixteenths, 0, 4/3, 8/3 of a beat for 8ths. The
      same place is always the same number, so `n.s === t`, `n.m + ':' + n.s`
      and the stored JSON compare as before. **A sum is not**: `s + d` goes
      through `passEnd` before it is compared, or twelve triplets are a hair
      over a bar and add a bar. New code counts in `passK` (thirds, whole
      numbers). Anything that adds to a time puts it back with `passT`.
    - **Written** (`passWriter`, one voice's text; `passTrips` says where its
      triplets are): three quarters over two beats, three 8ths in one, three
      16ths in half of one; in 6/8 and its like only the last. ABC `(3:2:n`,
      AFTER a grace note and a decoration and before the note. abcjs 6.4.4
      throws on a triplet of rests nobody sees (`x`): in one they are `z`. An
      odd sixteenth in a triplet's half beat goes to a voice of its own
      (`passLayers`).
    - **Triplet and Beats: Triplets are one switch** (`_ccPsTri`, `D.tri`): the
      length without the places, or the places without the length, puts a note
      where it cannot be written. A half or a whole turns it off. On a note
      pressed it makes that note one of a triplet and moves it to the nearest
      place (`passOp` len `snap`). Earlier and Later move a triplet's note by
      its own places (`_ccPsStep`). Counted 1 la li.
    - **A pickup** is `pick`, sixteenths: the end of a bar whose start is not
      there (`passLead`). Its notes stand where they would in a whole bar, so
      every bar line is still a multiple of a bar and nothing else had to
      change; it is drawn, played and numbered from there. `normPass` drops it
      once anything stands before it. Change > Starts (`passOp` pick puts a bar
      before the passage, and takes it out again when it is empty).
    - **A sign lasts to the bar line for BOTH voices of a staff** (`passSigns`).
      Each voice used to keep its own: an F sharp after an F natural in the
      other voice was drawn with no sharp, and a pianist reads F natural.
      Found by copying a real songsheet and holding it beside the drawing.
    - A chord keeps the bracket it opened (`clean`): D2(#4) was shown D2(#4.
    - **Copying a printed part**: a PDF from a notation program holds every
      notehead as its own small picture, all of one kind the same bytes, so
      its height on the staff's lines is its pitch exactly. The rhythm was
      read by eye and checked by each voice filling its bar. **Write JSON read
      from a file with `encoding='utf-8'`**: Windows' default garbled every
      apostrophe in the words on the way to the database, and the read-back,
      compared with the same garbled copy, said it was right.
    - **A copy of the app from before this rounds triplets off and drops the
      pickup of every passage of a song when it saves anything in that song's
      chord book** (`book` normalises them all). It is over once each device
      has refreshed.
    - Not written (dynamics, rit. and chord names are since gotcha 215): a change of clef (a high left
      hand has ledger lines), repeats and endings (each time is a passage).
    `tools/triplets-harness.js` checks it (73 checks: 400 passages read back
    from the music as a musician reads it), with 34 mutation cases.

214. **Notes chosen, several at once; and the whole song on one page.** From
    the operator (2026-12-24), "how to move / select notes" written over the
    staff: "Need to be able to select an existing note in the staff and allow
    to move / relocate it to another bar (able to select multiple notes) and
    also change the beat (minim, semiquaver, crotchet, etc.)". And, the piano
    part of the song having been copied in section by section the day before:
    "The notes in the app doesn't match the PDF notation ... I want the entire
    song to be written out".
    - **The second was a button.** Under the Intro's written notes stood
      "Write out the notes for Intro", which begins a NEW passage from the
      plain chords; that is what they were looking at. A chord's card now says
      first "Intro is written out in full" with See the notes
      (`_ccScStripHtml`), the button says Start another for Intro, and a new
      passage beside written ones says so over itself (`pass-have`).
    - **Written-out notes** (`sbmScore`, view 'score'): a button on the song's
      controls card when it has any, a row in More, a button on the cards.
      Every passage in the order the song is SUNG (`_ccScParts`: by
      `_ccPsSecs`, a section with none a gap with Write it, one of no section
      last), one page, played through (`_ccScPlay`: each part on the clock two
      seconds ahead, `passSecs` apart), Change going back to the page at that
      part (`S.scBack`). `_ccPsSound` is one passage from a moment of the
      clock; `_ccPsPlay` is it and an end. Names tapped are kept by passage
      (`ph.__pid`).
    - **Write | Select** (`D.tool`; a passage already written opens on Select).
      Select: click one, Shift or Ctrl adds, a box drawn round several,
      double-click its chord, the count what is struck there; a finger's taps
      add, held on the paper it draws the box. Writing, Shift+click chooses
      too. A note under the mouse is ringed and says what a press does.
    - **Several are `D.many = { p, is }`, valid only while `D.p` is that very
      passage** (`_ccStMany`): places in a list mean nothing once it is sorted
      again, and every change makes a new one. A change to several answers
      `sels`, and `_ccPsDo` chooses those.
    - Engine: `passMoved` (where each would go: the ghost and the change ask
      the same), `passOp` moves / lens / hands / dels / paste, `staffBox`,
      `staffX`, `passGrow`. A roll goes with its chord only when all of it
      goes. Triplets move by whole beats. Made triplets, moments are taken in
      threes from the beat each three begins in.
    - **Dragged to another beat a note keeps its line unless taken two lines
      off it** (`_ccStDv`): a line is five points high. One note too.
    - Held at the sheet's top or foot a drag scrolls it (`_ccStEdge`).
    - **After a redraw the staff has the keys** (`_ccPaint`): the button
      pressed is gone, and Delete went nowhere.
    - Found on a phone: words jumped to the first line of music after any
      press (`_ccStWords`): the line was looked for by a height written out
      and read back, off by a hair on some. Nearest, now.
    - Lengths say both names (Quarter, crotchet: `_CC_LENS`).
    - The read-only preview takes no presses on the song view itself
      (`#sbmRoot *`): call `WO.sbmScore()` there.
    `tools/staff-select-harness.js` checks it (99 checks: notes of hundreds of
    passages moved on and back), with 47 mutation cases.

215. **A part can carry its chord names, how it is played, and a key of its
    own.** From the operator (2026-12-24), the app's staff beside their
    songsheet: "Add the chord names and dynamics from the PDF too"; and a
    second songsheet that goes up a tone for its Amen and a semitone more for
    its last chorus.
    - **Kept on the passage** (`display_style.chordBook.pass[]`, no
      migration): `over: [{ t, w }]`, one name a moment, in the key it was
      written in; `dyn: [{ t, w, e?, u? }]` -- p to ff, `<` or `>` until `e`,
      or words as they stand ("a tempo"), `u` over the staff rather than
      between the staves; `key`, a key signature of its own. Absent from a
      passage with none. `t` is a sixteenth, as a note's `s`.
      **A copy of the app from before this drops all three when it saves the
      song's chord book** (`normPass` keeps only what it knows), so a device
      that has not refreshed can lose them.
    - **A name moves as a chord does, not as two notes**
      (`passChordMove`): the root spelt by the key, the bass by the letter it
      is from the root -- E/G# up a tone is F#/A#, never F#/Bb. The part's own
      key moves with the song (`_ccPsKeyOf`, `passKeyMove`). `r` on a note
      counts from the key's own spelling, so another key lets go of them all.
    - **The names are given room as sung words are** (the third, unseen staff
      of `passAbc`, its places `B` with a `w:` line). Counting them in
      `passPer` was not enough: abcjs lets a line run past the paper rather
      than squeeze, so `_ccStDraw` measures the longest line and takes fewer
      bars (past 1.24) or a smaller scale (past 1.03).
    - **The layer draws them, abcjs does not** (`passMarks` ->
      `_ccStMarksHtml`): rows over each line above its highest note
      (`S.o` names, `S.e` the tempo and words) and between the staves (`S.d`,
      over the sung words' `S.w`). The tempo is then the layer's too, or
      abcjs's sits in the names. Every row must be in the list of heights
      moved when the lines close up. A sign over the end of a line goes on at
      the next, as open as it had come to be, and gives way to letters.
    - Buttons: **Chord name** and **Loud and soft** under the staff, `D.mk`;
      their actions start `ps-`, or the editor never hears them. Play stays at
      one loudness and one speed, and says nothing of either.
    `tools/score-marks-harness.js` checks it (49 checks), with 33 mutation
    cases.

216. **Auto Scroll: the words, or the written-out notes, move up by
    themselves.** The same day, "Auto Scroll" drawn between Files / Links and
    Draw and over the notes: "an auto scroll function that can adjust speed
    for the songbook view mode and also inside the notes section".
    - One engine, `sbmScroll('song' | 'notes')`, state `_asc`: ten speeds in
      pixels a SECOND (`_ASC_PX`), so a slow phone goes as far as a fast one;
      this device's, the words' and the notes' apart
      (`lhc_sbm_scroll_song`, `_notes`). The place is kept in `A.pos` with its
      fraction -- some browsers round `scrollTop`, and adding to what was read
      back stands still at the slow speeds.
    - **A hand on the page wins**: a finger down holds it, a wheel or any
      place it did not set itself makes it wait, and it goes on from there.
      It waits under a sheet, an attachment or the pen, and in the notes while
      they play (that scrolls the page itself).
    - It stops with the song, the book or the page (`_ascSame`), and ends when
      the LAST words clear the tiles: a medley is one page.
    - The screen is kept on while it runs (`navigator.wakeLock`); a lock that
      arrives after it stopped is given back.
    - Eight tiles: 7.8px labels at 360px (`.sbv-tiles--8`).
    `tools/auto-scroll-harness.js` checks it (33 checks), with 20 mutation
    cases.

217. **A songbook may have its own way of a written-out part; the song keeps
    the one it had.** From the operator (2026-12-24), with a songsheet written
    out note for note on a song and its last chorus up in A flat, and a
    service whose chords have that chorus in G: "I want that notation to be
    saved as the main song in the song library. And this version in the 25 Dec
    should cater to the keys that has been written out in the songbook". The
    notes were the song's, one set for every songbook, as drawings, choir
    parts and takes once were (gotchas 177, 179, 184).
    - **Kept beside the chord book, not in it**: `display_style.bookPass =
      { '<songbook>': { '<part id>': passage } }`, the songbook as
      `_sbmBookNow` names it. A copy of the app from before this rewrites
      `chordBook` with only what it knows (gotcha 215) and leaves the rest of
      `display_style` alone, so it shows the song's own notes and loses
      nothing. No migration.
    - **Read in one place**, `_ccBook(base)`: this songbook's own part in the
      place of the song's with the same id (`passHere`; `own: true`, never
      stored), so every page, Play and card has it. `_ccS.main` is the
      switch "This songbook / Master copy" on the whole song's page and the
      list, shown only where a songbook has some of its own.
    - **Every write to the song goes on through `_ccWrite`, which reads the
      stored book, never `_ccBook`** -- a list with a songbook's parts laid
      over it written back would be the song's from then on. A songbook's go
      through `_ccOwnWrite`: read fresh, one songbook's changed, read back.
    - **Saving a changed part** (`_ccPsWhose`): the songbook's own stays its
      own; the song's, changed from a songbook, asks "Save these notes
      where?" -- This songbook, or Master copy (every songbook's; the name
      Versions gives the library's song, never "main song") -- by the
      unsaved-changes toast with its middle button named (`other`). A part
      just begun, or one opened under Master copy, is the song's, unasked.
      "Use the master copy's" in place of Delete takes a songbook's own off.
    - Other devices hear of it with the chord cards (`_ccLiveOf`, `_ccAdopt`).
    - Not done: Use on an earlier service's copy (gotcha 184) brings its
      drawings and takes, not its own notes; and a part is moved to another
      key by whoever writes it -- there is no button for it.
    `tools/songbook-own-notes-harness.js` checks it (55 checks, over a
    stand-in database), with 22 mutation cases.

218. **The sheet music follows the songbook, and See the notes goes to the
    chord.** From the operator (2026-12-24), five marked-up screenshots: "I
    want a good fullscreen view that emphasizes the notes just like looking at
    the manuscript or proper sheet music, remove the highlighted area" (Play it
    all with a chip a part; each part's heading and buttons) "and make the
    overall spacing less by 20%"; the way in dressed up with "a music staff
    graphic"; and "Whatever changes happens in the songbook, lyrics, chords
    (removing, editing, adding) will be reflected in the sheet music view",
    See the notes taking them "to the exact chord".
    - **Which chord of the sheet is which moment of the notes is stored
      nowhere: it is worked out each time** (`lhcChords.passTie`). A section's
      letters are laid on the words under its notes (`tieOnto`, a second
      voice's brackets left out), so a chord's letter says about when; and of
      the moments round there, in order, the one whose notes and bass are the
      chord's -- and whose songsheet name is -- is its place (`tieCost`,
      `tieRun`, least cost over the whole section). Checked on the two songs
      written out so far: Rose of Bethlehem's 228 chords each on the moment the
      songsheet prints it, Wonderful Child's 140 all placed. Chords before a
      section's first word go to the end of the part before; more chords than
      there are moments share the ones there are.
    - **The parts as this songbook has them are `_ccLive(song)`**, and every
      page reads them there, never `_ccBook().pass` (that is what is stored):
      the names over the notes are the songbook's chords in the key sung; a
      section whose chords fit its notes only some half steps away has been put
      in another key and its notes go there (`d`); a word changed is changed
      under the notes, in as many pieces as it has notes. Nothing of it is
      written to the database. **Master copy** shows a part as it was written.
      The page looks again every two seconds, so a change on another device
      arrives while it is open.
    - **Only what CHANGED in the words is taken** ("Keep the PDF's words"): a
      part keeps what the songbook said beside it when it was saved (`said`),
      and a part from before that is told by the song library's words. Where
      the notes always said something else, say it already, or only spell a
      word shorter than it is held, they are left alone; so is a line there is
      nowhere to put.
    - **A name typed over the notes** that is not the songbook's chord is the
      notes' own: `over[i].x` is what the songbook had there, and it is shown
      only while the songbook still has it (`_ccLiveKeep`; no `w` with an `x`
      is a name taken off). A name not touched is stored as it was, so the
      master copy keeps its songsheet's.
    - **The page** (`_ccScHtml`, `_ccScMount`): one white page, the title, the
      parts one after another -- a double bar between them, the time and tempo
      only where they change, each name small in a box, bars numbered on
      through (`_ccScBars`) -- at 1.12 of abcjs's size where it was 1.4, as
      many bars a line as fit, shared out evenly, and a line too full gets
      fewer bars rather than smaller notes (`A.tight`). On Wonderful Child it
      is under half as tall as it was. The headings, From here and Change are
      behind **Edit parts**; the size is this device's (`lhc_cc_music_size`);
      Play goes on from the note last tapped.
    - **Full screen** (`_ccFs`) is the device's own on `document.documentElement`
      -- not the sheet, or toasts and questions would not be drawn -- and a
      window-filling page where there is none (an iPhone). Escape, the device
      leaving it and closing the page all end it; the line being read stays
      (`_ccScAt`, `S.scKeep`, `_ccScDrawn`). Read down, its buttons step aside.
    - **See the notes** (`_ccSee`) marks the chord as far as the next one, its
      bar tinted, its notes named, and says along the foot its bar, its word,
      each hand's notes and what is played before the next chord.
    `tools/sheet-music-view-harness.js` runs the matching on an invented song,
    the parts, what is kept, the page and full screen, with 55 mutation cases.

219. **Notes are chosen on the sheet music with a box dragged over them, and
    a bar put in between two takes everything after it along.** From the
    operator (2026-12-24), a loop drawn round the last run of a song's page:
    "I want to be able to select a range of notes (lasso over) once selected I
    want to be able to delete them or edit them or copy and paste them to
    another bar or in between bars".
    - **Select** (by Play, `ls-on`) turns the page's presses to it (`S.ls`,
      `_ccLs*`; `_ccLsOn()` is the one test). A press dragged is a box (a
      loop until gotcha 220) and chooses the note HEADS in it; a tap adds a
      note or lets it go; Shift adds. One part at a time. A finger draws at
      once and TWO fingers move the page: the music is `touch-action: none`
      while Select is on, so the page does not scroll under a finger by
      itself. The bar along the foot (`_ccLsInner`) has Copy, Cut, Delete, the
      arrows and octaves, the length, the other hand, Whole bar, Remove bar
      and More (the editor, the same notes chosen); the keys are the
      editor's.
    - **Copied, they go where the page is tapped next** (`readAt`): a beat --
      in place of what those hands had there for as long as they last, or
      Keep both -- or a BAR LINE, in bars of their own, standing in them as
      they stood in theirs (the clip's `off`). `passOp`'s `insbars` moves
      every note, word, chord name, roll and sign after the line along, a
      swell over it grows, and a note held over it is struck again after the
      new bars: nothing is lost. `delbars` is its way back once saved. A clip
      put into another key drops its notes' signs (`r`: they are counted from
      the key's own notes) and is spelt afresh; the editor's paste too.
    - **What is copied brings what goes with it** (`passClip`, 2026-12-24;
      the operator, a line sung three times: "make copied bars bring their
      words with them"): the rolls and pauses of moments copied whole, the
      words sung to it (the right hand's moments, where it plays: the left
      hand alone brings none), the chord names over it and its signs. In new
      bars all of it goes in; on a beat only its words do, and only where
      nothing is sung yet -- a verse has its own. Cut leaves the words where
      they were as well. Before, bars put in without words left the
      songbook's chords for them bunched in the bars before.
    - **What is changed is a draft of the part** (`S.ls.parts[id]`), drawn in
      its place by `_ccScLive` -- which the page, its playing and its bar
      numbers all read -- until Save, with one Undo over all the parts.
      `S.draft.dirty` is set, so every way out asks (`_ccGuard`, which the
      sheet's X, the backdrop and Escape share now; Escape used to close the
      editor over notes not saved). Save asks once where to (`_ccPsWhose`),
      writes a songbook's own parts to the songbook whatever the answer, all
      of them in one write each, and REFUSES a part whose stored `when` is not
      the one it began from: said, and a second Save is a choice made
      knowing.
    - **A name nobody touched stays where it was seen when notes go or come.**
      `passTie` finds each chord of the songbook its moment by the notes, so
      after a save it could find another: measured on the two songs written
      out, bars put in, taken out and emptied all through them, the names
      shown changed in 81 of 192 and 54 of 174. `_ccLiveKeep` now works out
      what WILL be shown from what it is about to keep and holds a name that
      moved as the notes' own (`x`), until the songbook changes that chord;
      0 and 5 after, the five a chord played just before a section's first
      word, which takes the new bar put before it. A chord that had no place
      before may still take one. The master copy's names are kept as they are.
      WORDS TYPED under the notes in the editor let the names go: they say
      which notes are which line, and a name held then would be held where it
      was wrong (`D.ls`: the page's own save, where words come only with the
      notes copied, holds them always).
    - The page is not painted again at each change: `_ccPaint` empties the
      sheet, which throws the scroll back; `_ccScMount` draws the changed part
      alone. `renderAbc` is given `selectTypes: false`: abcjs turned a note
      pressed on red, and left it so.
    `tools/sheet-music-lasso-harness.js` checks it, and gotchas 220 to 223
    and 225 (422 checks), with 270 mutation cases.

220. **What is typed over the sheet music is typed in the songbook; bars put
    in, taken out or copied never are.** From the operator (2026-12-24), six
    marked-up screenshots of the page: "a standard box lasso", "Drag up or
    down the stave & transpose ... transpose the chord symbols as well",
    "Keep as an alternative ... Allow multiple alternatives", and the chord
    names and words of a line ringed: "Allow to edit ... make sure the changes
    reflect in the songbook in all views and liturgy builder and other
    relevant places".
    - **The box** (`_ccLsBox`) runs from where it was begun -- a place in the
      MUSIC, so it stays there when the page scrolls -- to the pointer: it
      grows and shrinks with it. It is a fixed `div` on `<body>`, drawn once a
      frame however often the pointer is heard from, and the notes in it are
      marked again only when they are others (300 moves in 33 ms; the loop
      measured itself against every point drawn at every move). Let go is
      worked out from where that was, not from the last frame. Choosing
      redraws `[data-ls-lay]` alone, never the notes' names (`_ccLsLays`). A
      box over chord names or words alone opens the first of them.
    - **Transposed** (Transpose - / + on the foot, Alt with the arrows, or
      pulled by a chosen note or the handle beside them, `_ccLsHaul`: a line
      or space of the staff is 12/7 half steps): `passOp`'s `moves` with `dm`
      and `names`. A chord name goes where EVERYTHING struck under it goes, so
      the tune moved alone leaves the names; notes that cannot go leave them
      too. "/E" alone keeps its letter's distance: /F#, never /Gb.
    - **Typed** (a tap on a name or a word, or Chord name / Word on notes
      chosen; Enter keeps, Tab goes on, Escape leaves): `op.k` `over` /
      `word`. The names and words over notes COME from the songbook (passTie),
      so a second of the part is kept beside the draft (`X.q`, the editor's
      `D.q`; `lhcChords.passTag`) which everything is done to but what is
      typed (`_ccSayShadow`), its names tagged with the songbook's chord they
      are ('S3'). What differs at Save (`passSaid`) is what was typed -- bars
      copied, put in, emptied or taken out are in both, and never touch the
      songbook. A transposed name is a typed one.
    - **`passBack`** puts it in the songbook's lines: a chord by its spot
      (`renameIn`, spelt as the songbook spells that root), a new one over the
      letter sung there, a word by the letters it is sung to (`sayMap`,
      `sayToks`: "glo- o- ry" is "glory", and no change), chords kept over
      their words when one grows or shrinks (`wordIn`), the punctuation round
      it left. What has no place there -- a line the notes sing once more, a
      second voice's words, a name that is no chord -- stays the notes' own,
      and the toast says so ("Only in the notes"). A line that would no
      longer read as chords or as words is refused whole.
    - **Save writes the songbook FIRST** (`_ccSayPlan` / `_ccSayPut`, through
      `_sbSetCopyWords`: the copy in front, its slides, the Builder, the
      Liturgy Book, print), then the parts, so `_ccLiveKeep` finds the names
      following it and keeps none of their own; the parts refused, the words
      go back (`_ccSayBack`). The toast's Undo puts the songbook back, and
      the notes follow. Only the copy IN FRONT: a song sung twice in a
      service has words of its own in each (gotcha 55), though its notes are
      shared. The master copy looked at as such changes no songbook.
    - **Alternatives** (`lhcChords.altsOf` / `altKeep` / `altUse` / `altMain`,
      the button by a part's name, `_ccAlt*`): a songbook's, any number to
      twelve a part, in `display_style.bookPass[<songbook>]['~alts']` = {
      <part>: { now, list: [{ id, name, by, when, p }] } }. That key has no
      `id`, so a copy of the app from before it reads past it (`passOwn`) and
      writes it back untouched. Use swaps: the one in use steps into the
      list where the other was, taken from what is STORED. Looked at in its
      place (`_ccLive(song, { id, p })`) with the songbook's chords.
    - A part named with its bars shows the bars it has now (`_ccScName`).
    - Written straight to the database that day, at the operator's word: Jesus
      What a Wonderful Child's Ending in the 25 Dec songbook is bars 51-53 up
      a tone three times, with a held last "ry", "trem." and a closing G; the
      songsheet's bars 83-96 are its alternative "Songsheet ending".
    There is still no tremolo sign, only the word.

221. **A + on every bar line puts an empty bar in, and an empty bar can be
    chosen.** From the operator (2026-12-24), two + drawn on bar lines of the
    Ending with "Add bar": "Please add a way to add an empty in between".
    - **Where** (`_ccLsAdds`, `lhcChords.barLines`): on each bar line, middle
      of the upper staff, while the page is being changed -- Edit parts or
      Select -- never while it is only read, on an alternative looked at, or
      while copied notes wait for a place (a bar line is then the place). Real
      buttons over the picture (`.cc-ls-adds`), placed by their share of it.
      The end of a line of music is the next one's start, so it has one; the
      part's own start has one between the staves, unless a pickup is there.
    - **Pressed** (`_ccLsAdd`): `insbars` with no notes, turning Select on
      when it was not (drafts live in `S.ls`); twice within 400ms is one bar.
      The new bar is CHOSEN (`E.bar` = { id, b }), as an empty bar tapped is
      (`barAt`, `barBare`: nothing struck in it nor held into it): shaded,
      with Write in it (`_ccLsBarWrite`: saved first, then the editor at that
      bar, `S.pdTo`), Paste, and Remove bar -- which a bar with no notes to
      choose had no way to before.
    - **Which bar a line begins with is COUNTED off its bar lines** (`S.b0`,
      `S.nb` in `_ccStGeo`; only when they add up to the part's bars). It was
      told by the first thing on the line, and an empty bar has nothing: on a
      phone, a line beginning with one was numbered a bar on and its bar
      lines were taken for the wrong ones.
    - **A button pressed while a name or a word is typed lost its press**
      (live in #677): the press kept the text at once, which drew the row of
      buttons again under the pointer. A button's CLICK keeps it now
      (`_ccOnClick`), a mousedown on one does not take the cursor, and a field
      left is kept 200ms later. What is typed counts as not saved
      (`_ccDirty`).
    - **The page stays where it is while a part is drawn again**: emptied for
      that moment, it closed up under the reader and Chrome's scroll
      anchoring, or the end of the page, moved it. `_ccStDraw` keeps the
      part's height until it is drawn, and the sheet has `overflow-anchor:
      none`.
    - Testing: the preview tool's click takes the focus from a field BEFORE
      its pointerdown, which no mouse does, and its first click or a
      screenshot can resize the pane, which scrolls the page (`_ccFsSize`).

222. **What a press on the sheet music does is chosen along its foot: Choose,
    Write, Lyrics, Erase.** From the operator (2026-12-24), a page with Edit
    parts on and its left-hand notes ringed "Draw notes", a word with an
    arrow into the next bar, "add lyric" by a chord: "I want to be able to
    add/remove notes (also remove added and existing bars along with all the
    content in the bar). Also, allow to add lyric line on the note/chord and
    allow to remove existing lyric as well". All but moving a word could be
    done already, and none of it was to be found.
    - **Edit parts shows the four at once** (`_ccLsHtml`, `_CC_LS_TOOLS`), not
      only Select; one pressed turns Select on with it in hand
      (`_ccLsTool`, `E.tool`). Escape lets it go: Choose.
    - **Write** (`lhcChords.writeAt`: the staff nearer, the line or space, the
      nearest place across -- half beats, sixteenths for a short or dotted
      note, thirds for a triplet, none in 6/8): the note is shown under the
      mouse or the finger (`_ccLsAim`, `_ccLsWould`, `_ccLsHint`) and written
      where it is let go, by the editor's own rules (`passOnStaff`,
      `passJoin`). On a note there already it is only heard. Two fingers
      still move the page.
    - **Lyrics** (`singAt`, `singNext`): a note pressed takes a field under
      it; Enter is the NEXT NOTE, with a word or without. Which note is
      settled at the press DOWN: the word typed just before is kept by that
      same press, the music is drawn again for it and moves under the
      finger. A word is dragged to another note, and its chord name goes
      with it when nothing is played where it was (`passOp` word `to`,
      `names`).
    - **Erase** (`_ccLsRub`): a note, a word or a chord name pressed, or a red
      box: the notes in it, or the words and names where it holds none
      (`passOp` `unsay`).
    - **Any bar is chosen by a tap between its notes** (an empty one only,
      until now): Copy bar, Choose its notes, Empty it (`passOp` `clear`: the
      bar stays), Remove bar (Delete). Write in it takes up Write on the page;
      More opens the part's own editor there.
    - **What the songbook hears of it** (gotcha 220's `_ccSayShadow`): a word
      typed or rubbed out is changed in the songbook; a bar emptied or
      removed never is; a word MOVED is the same word -- moved in both
      copies, or removing the bar it went to took it out of the songbook.
    - With the lyrics in hand one finger moves the page, unless it began on a
      word; the others say that two do (a touch screen only).
    - Only the part changed is drawn again, unless its bars changed
      (`_ccLsAfter(same)`): with Edit parts on, the whole page was, for a note.
    - **No beat before a pickup is a place for a chord** (`tieMoments`): a
      songbook's chord with no note of its own was put there, and the part
      opened to be changed then had a whole first bar for its pickup.
    - The last + is laid inside the page's width: sticking out, it put a bar
      to scroll by under every part.
    Section 13 of `tools/sheet-music-lasso-harness.js`.

223. **A rest is where a hand plays nothing; erased, the note before it is held
    on, and Rest writes one.** From the operator (2026-12-24), the rests of a
    bar they had written ringed: "how to add/edit/remove rest?" Rests were
    drawn wherever a voice was silent and could not be pressed: a longer note
    was the only way, and nothing said so.
    - **Which silence a drawn rest is of** comes from the writer itself
      (`passVoice`'s `gap` -> `passAbc().rests`: { t, d, a, z, is, h }: the
      silence from a to z, `is` the notes that sound until a), read off the
      drawing by `_ccStGeo` (`geo.rests`, a box each). Only a hand's first
      voice shows its rests, and a triplet's; the rest are not there.
    - **Erase on a rest** (`restAt`; a box holding only rests, `restsIn`):
      `restHold` gives the notes to hold on and to where -- what comes next,
      or the bar line -- and `passOp` `hold` does it. Two rests of one silence
      go together. One its bar begins with has nothing before it in the bar:
      said, and nothing changed.
    - **Write > Rest** (`E.rest`, `ls-wrest`; the length buttons show rests,
      `_ccStRest`): pressed on a beat or on a note, `passOp` `rest` takes out
      what that hand strikes in it and stops what it held. Where the hand is
      silent already it says so.
    - **A rest is a place across** (`geo.at`), or a press on one landed on a
      place worked out from the notes round it, a quaver off; not one a whole
      bar long, which is drawn in the middle of its bar.
    - Words, chord names and the songbook are as they were.
    Section 14 of `tools/sheet-music-lasso-harness.js`; the measuring in
    `tools/staff-prefill-harness.js`.

224. **A songsheet is scanned into notes on the device, checked against the
    sheet, and may be what a songbook opens a song as.** From the operator
    (2026-12-26), on two screenshots of Files / Links: the window "centered
    rather than bottom", a + in it, and "instead [of] asking you here to scan
    and write the song note by note and follow all the expression written
    exactly, I want all users to be able to do that through this function";
    and "they can opt for the sheet to be the default view for that songbook".
    - **The notes are read by our own reader, `public/songsheet-reader.js`**
      (`LhcSongsheet`), not by AI: measured on a plain line of a photograph,
      the free Gemini model had 4 notes of 25 and the better ones 17, and
      those are out of quota for this key. Staves are followed over a curled
      page and flattened, then stems, heads, signs, rests, clefs, beams, and
      each bar solved so that it adds up (`solveBar`), one or two voices,
      triplets, ties by their bows. Measured against the two songs written out
      by hand: a PDF 98 notes in 100 (97 with their lengths), a phone's
      photographs 86. **Those sheets are somebody's and are not in the
      repository**; the harness draws a tune of its own.
    - **It works a staff space of 16 dots** (`S`); a strip's rows count from
      the BOTTOM line (`row(0)`), the top line is `row(8)`; time is 24 to a
      crotchet, a passage's sixteenths are that over 6.
    - **It runs in a worker** (`_sscanDesk`; on the page itself where there is
      none), asked a step at a time through `desk()`: hello, page, words,
      write. A name declared twice in that file breaks it ONLY there -- `var
      at` in the worker's part stood in for the reader's own `at()`, and every
      scan failed with every Node test green. The harness runs the worker's
      part.
    - **Words**: a PDF from a music program has them in the file, exact
      (`_sscanText`; a word's pieces are put together; a music font's letters
      are left out but for p, mf, f, `_sscanLoud`), and what stands under
      them is not taken for a note (`P.said`). A picture's are asked of
      `/api/read-sheet-words`, four lines a question, never the notes; where
      they stand is found by their ink (gotcha 226), and only what is not found
      there goes by the places it gave, stretched to sit on notes (`text`,
      `SY.ai`). No answer:
      the notes without words, said, with Try again.
    - **Laid out by the song's own sections** (`parts`): each section's words
      are looked for among those sung, on from where the last ended, else
      from the top (a chorus printed once is written for each time it is
      sung); a hymn's verses are a part each, to the same bars. A pickup is
      its verse's, not an intro. No section known: one part, "Whole sheet",
      `at` '', and then no section is called missing (`_ccScParts`).
    - **Saved as written-out passages** (gotcha 207), for This songbook only
      or the Master copy. A songbook's scan is ALL it shows
      (`bookPass[<songbook>]['~only']`, `passOnly`): the master copy's beside
      it would be the song twice. What it took the place of is kept, under
      '~was' there and `display_style.passWas` for the master copy, and put
      back from the scan window (`_sscanBack`). Both keys are nobody's part,
      so a copy of the app from before reads past them -- and shows the
      master copy's notes as well until it refreshes.
    - **A scanned passage keeps** `orig` ([{ t, u, x }]: a picture of each line
      of the sheet, in `songsheet-lines/`, from which bar, its bar lines in
      thousandths across) and `chk` ([{ t }]: bars that did not add up; nearly
      every one has a mistake, and of the rest of a photograph's one in
      three). Both go along when bars go in or come out. An older copy of the
      app drops them, and the notes stay.
    - **Check** on the sheet music (`_ccPf*`) holds the line of the original
      over the notes, the bar tapped marked on both; Next goes through the
      marked ones; It is right, or a saved change to the bar, takes the mark
      off (`_ccLiveKeep`). Writing that does not move the part's `when`, or
      another device would be told it was changed. **A hymn's verses are
      twins** (`_ccPfTwins`: the same notes off the same lines): looked at
      once, and what is put right in one is put right in all, words apart.
    - **Sheet is a view** beside Words, Choir and 2 Columns (`_sbvSh*`):
      `#sbmWordsCard` holds the music, drawn by the notes page's own drawing
      (`_ccScA`, `_ccPsDraw`) with `ph.__own` in the place of `_ccS`. Chosen in
      View it is this device's; what a songbook opens on is
      `template.sbSheet` ({ all: 1 } or { <song>: 1 | 0 }, merged name by
      name). Drawings need the words, so Draw brings them up; Edit opens the
      sheet music.
    - Not read, and the window says so: rolled chords and tremolos (grace
      notes, swells and repeats are since gotcha 225). A photograph
      taken at a slant, or of a screen, may find no lines at all. About eight
      seconds a page on a desk, more on a phone.
    - Testing in the preview: there is no `/api`, and the worker's path is the
      main checkout's: wrap `window.Worker` to point `/songsheet-reader.js` at
      the worktree's `public/`.
    `tools/songsheet-read-harness.js` (the reader, its desk, the route's rows;
    74 checks) with 48 cases of its own in `tools/songsheet-read-mutations.js`,
    and `tools/songsheet-scan-harness.js` (the app; 83 checks) with 38 in
    `tools/mutation-test.js`.

225. **Repeats are kept as signs where every time is the same, written out
    where it is not; and Play follows them.** From the operator (2026-12-27):
    "Add the grace notes, crescendos and repeat signs to the scan too". Grace
    notes and swells the notes could already hold (`g`, `dyn`); a repeat they
    could not.
    - **`rep` on a passage**: `{ t, k: 'from' }`, `{ t, k: 'back', n }` (n only
      past twice), `{ t, e, k: 'end', w: '1.' }`, always on bar lines, in
      sixteenths as everything is. `normPass` is the only reader. A copy of
      the app from before this drops them when it saves that song's notes.
    - **The order is `passOrder(p, from)`** and nothing else: stretches `{ a,
      b, n }` that `passEvents` and `passSecs` go through, so each note is
      sounded and lit each time (`r`: which stretch). Back to an upbeat, it is
      struck in the last bar's silent end, as it is printed.
    - **The bar lines are abcjs's own** (`|:`, `:|`, `::`, written by
      `passWriter` for every voice alike); **the brackets are the page's
      layer** (`repEnds`, a row over the chord names, `S.v`), or they sat in
      the names. A sign that opens a line of music comes after its clef, and
      `_ccStGeo` must not count it as a bar line: every bar after it was one
      out.
    - **By hand**: a bar or notes chosen on the page have a Repeat list
      (`_ccLsRepHtml`, `passOp` `rep`: round them, begin, end, 1st to 3rd
      ending, or all of it off, `repOf`), and Erase takes one sign (`repAt`).
      Bars put in or taken out move the signs (`repShift`): a new bar at a
      repeat's end is after it.
    - **The reader** finds the dots by the bar line (`repeats`), the brackets
      (`endings`, numbered by the file's text or the AI's, else in order), and
      by their words D.C., D.S., To Coda, Fine, with the segno and coda signs
      (`roads`, `segno`); `plan` makes them one way round, `play` the bars in
      that order. `parts` lays the song's sections on THAT. A repeat whose
      times have words of their own, or that the songbook has written out
      twice, is written out; one with one line of words or none is signed
      (`signed`); D.C. and D.S. are always written out.
    - **So a bar of the sheet may be in the notes several times**, and where a
      bar is goes by its place on the line (`_ccPfWhere`), not by counting from
      where the part begins. It is looked at once in Check, and put right once:
      `_ccPfAgain` carries it to every time that was the same, in this part
      and the others.
    - **A small head, a stem, no staff-line in the way** is a grace note
      (`graces`); it goes to the note after it, never into the bar's count.
      Two thin lines that meet at one end are a swell (`hairs`), over the end
      of a line too. Measured on the two songs written out by hand: 60 of 65
      grace notes at their pitch, all 20 swells and both repeat signs, one grace
      note that was not there; the ordinary notes as they were.
    - The upbeat a piece opens with may be one quaver (`shorter`): it was
      written as a whole bar, and every bar number after it was one out.
    - The reader's address has a version (`_SSCAN_SRC`, `?v=3`): raise it with
      every change to the reader, or a device may go on with the old one.
    `tools/repeats-harness.js` (62 checks) with 22 mutation cases; the page's
    list and Erase are section 14b of `tools/sheet-music-lasso-harness.js`.

226. **The AI is believed for what the words of a picture are and their order,
    never for where they stand.** Found 2026-12-27 scanning a made-up sheet as
    a picture after #683, two of its words gone. Measured then on sheets whose
    words are also in their file: 213 of 387 words on the right note, 45 of
    158 chord names. Its places are up to four staff spaces out, more than a
    note, one way here and the other there, and its rows a staff too high or
    low, so no stretch of them can be right. Now 407 of 407 and 154; on a
    phone's photographs 175 of 184 words (it was 109), the rest in bars whose
    rhythm was misread.
    - **`sight` looks for each word in the ink**: the room over, between and
      under the staves (`room`, the one swells are read in), its pieces of ink
      (`blobs`; not what hangs from a staff, nor long thin things), the lines
      they end on (`bases`), and the words laid on them in order by how wide
      each should be (`seat`, `wide`). Which row of ink a row of words is, over
      which staff, is told by how it fits, all rows of a line of music at once.
    - **The order it gives is kept.** Sorted by where it says they are, a long
      word changed places with the short one after it.
    - "Glo-ry," told as one word is two. A verse's number is told of every line
      and printed on the first, so missing it costs next to nothing. A word not found stands between those
      that were; one with no note under it is kept on its beat (a PDF's too:
      they were dropped).
    - **A line's picture is cut in the widest clear band** between it and the
      next (`clear`), not half way: "To Coda", the numbers of endings and whole
      rows of chord names were sliced.
    - How it is played ("rall.") is the least sure: 22 of 40 (it was 3), with
      where it was told, or that moved as the words by it were (`drift`), to go
      by. Other things stand on its line, so it is taken or left by how its own
      letters fit (`rest`): with "To Coda" lost, a song's way back was cut short.
    Section 5 of `tools/songsheet-read-harness.js`, on words drawn as ink and
    told in the wrong place.

227. **The Songbook's full screen is the song view with the rest hidden.** From
    the operator (2026-12-27), on Book Mode's A4 page on black: "I want it to
    conform to the songbook view rather than this fullscreen view. I like the
    way and to font size and layout of the songbook so I want the full screen
    to hide all the other features to give more emphasis on the chords and
    lyrics (and sheets)"; and a Full screen button drawn beside the sheet's
    size.
    - **It is a class** (`sbv-fs` on `#songbookLiveModal`, `sbmFullScreen`),
      never a view of its own: nothing is drawn again, so the holds, taps,
      drawings, chord cards, a key moved on another device and Auto scroll are
      the song view's. Anything new in the song view that is not the song goes
      in the list of what `sbv-css` hides under `.sbv-fs`.
    - **What a tile did must not be stranded**: Jam Record's tile is hidden, so
      the floating Stop shows (`body.sbv-fs-on`); a link shown to everyone is a
      toast, and opening it leaves full screen; hints that ring a tile stand
      down (`_sbmCoachBusy`). The way out stays in the corner (`#sbvFsX`)
      while the bar (`#sbvFsBar`) goes after four seconds, or on reading on;
      a tap on the page, or back up a little, brings it.
    - **A page turn** (`_sbvFsTurn`, pure, over `_sbvFsRows`: a chord line with
      its words, a moment of the score, a line of music) puts the first row
      not wholly in sight at the top. At the end it is the next song -- after
      a medley, the song after the medley, which has just been read down.
    - **The size is full screen's alone**, this device's (`lhc_sbm_fs_size`,
      `_sbvScaleNow`), through `--sbm-lyrics-scale`, which had been 1 for good:
      the rows of chords were fixed heights and had to be made to grow with
      it. So are two columns, for the visit. The songbook keeps its own.
    - It is the DEVICE'S full screen of the whole page (as `_ccFs`), so toasts
      and sheets need no moving about, as Book Mode's overlay did;
      an iPhone has none and fills its window.
    - Coming and going, and changing the size or between words and sheet, the
      line being read stays (`_sbvFsAt`, `_sbvFsKeep`: put there again as the
      music is drawn, until the reader moves the page).
    - The read-only preview takes no presses on the song view (gotcha 214):
      inject `html.sbm-preview #sbmRoot#sbmRoot * { pointer-events: auto
      !important }` there first.
    `tools/songbook-full-screen-harness.js` checks it (77 checks), with 26
    mutation cases.

228. **A memory's pictures are the library's files; which service one is of is
    a tag, and the years before keep their lectionary.** From the operator
    (2026-12-27), on three marked-up screenshots: memories "by season", a
    picture "to either just the individual or to all" of a season, labels
    "written by the user"; what is uploaded in Memories shown in a service's
    Files Repository "and vice versa"; and the sources "for Lectionary and
    Prayer of the Day ... For future years, archive these".
    - **One store** (`liturgy_items`), read by both pages, nothing copied.
      `service_memories.photos` had no rows; it is still shown and no longer
      written. An item is filed under its service and year folder as ever, and
      a TAG says more (no migration): `svc:<service key>` one service,
      `season:<season>:<year>` every service of the season; neither is the
      folder's year, as before -- and never an ordinary Sunday's
      (`_mfInMemory`). A season's is filed under one of its services and drawn
      on the others' pages too (`_mfElsewhere`, `LL_SEASON_OCCS`).
    - **Christmas runs into January**: its year is the December's
      (`_mfSeasonYear`), and 27 December, filed under Traditional, is
      Christmas's by its day or its date (`m.inSeason`; `m.season` stays the
      day's own word, which the drawn covers use).
    - **A label is the item's title, and is asked for** before anything goes
      up (`_mfAskLabels`): Add Memory, a season's Add pictures, Photos & Files'
      +, a ribbon's add and the green + on Memories. One still called by its
      file's name says Add a label (`_mfNoLabel`). A liturgy's document and a
      slide deck still go straight in under their own names: the year and the
      Sunday are read from them.
    - `_mfKeepOne` writes the row and reads it back in one request, and takes
      the file out of storage when the row did not land. The memory's own row
      is written only for words, never for files alone.
    - **An album** (`_mvAlbums`, key `alb:<service>:<year>`) is pictures kept
      under a service and a year with no service here (Maundy Thursday 2015).
      It has no date: anything reading `m.iso` must allow for ''.
    - **Sources** (`_srcRead`): lectionaries are `lectionary_sources` rows;
      the prayers' documents are worked out from `day_prayers.source_url`. A
      document's church year is the one MOST of its dates are in (the 2025-26
      one runs to 27 December 2026). The newest of this church year and of
      any to come is in use (`_srcSort`); the rest are the Archive, by
      themselves as the year turns. `getLatest(iso)` is the newest that HAS
      the date, so a past service's marks and Reset stay with its own year's.
      An import asks about the one it replaces (Keep it / Delete it). Deleting
      leaves readings and prayers as they are, and the file while another row
      names it.
    `tools/memories-season-harness.js` checks it (77 checks), with 36 mutation
    cases, and `tools/liturgy-memories-harness.js` the save, with 3.

229. **The songbook's pages are shown as they print, and Page view is gone.**
    From the operator (2026-12-27): "I actually don't like the A4 view, I like
    the more recent view that you made. But I understand that for printing,
    it's not clear on where the cut off point is (there's no page break line to
    indicate). So you can remove the page view altogether and ensure that the
    new view retains all the info". Gone: Page view, Book Mode, both notepads,
    the old print preview, More's Undo / Redo (they only ever undid what was
    drawn or typed on the pages), Reset this song's layout, typed notes pages
    (no songbook had any). `#sbmRoot` is the only view.
    - **The app cuts the pages, not the browser.** `_sbPrintBuild` makes the
      print's HTML with no breaks in it; `_sbPgLay(doc)` lays it out in a
      frame at an A4 sheet's width, measures it (`_sbPgParts`), cuts it
      (`_sbPgCuts`, pure: before the last verse that starts on the page; a
      verse longer than a page between two lines, never a chord line from its
      words; a drawing between two words kept whole where another verse can go
      over instead) and puts a `.sp-cut` at each; `_sbPgPaper` is that same
      document with the labels and buttons out, each cut a page break. So the
      window's pages, the lines on the song and the paper cannot disagree:
      checked page for page against Chrome's PDF, words, two columns, Lyrics
      Only and choir.
    - **The print window** (`#sbPrintBox`): the choices, and the pages beside
      them (on a phone, two tabs), laid out again 220ms after any change
      (`_sbPpQueue`, `_sbPpDraw`). At each cut of a song's own words: a line
      sooner, a line later, Join (the words smaller until the two fit, never
      under seven tenths -- else said, and put back), Automatic. The ends are
      kept on the DEVICE as the lines pages start at (`sbPageBreakLines`,
      `lhc_sb_song_layout` -- the ones dragged on the old pages too). Print
      opens its window in the press, and sends the pages shown. **Size** is
      the songbook's (`template.sbFontSettings`), as the Font Style panel's
      was; Word keeps 14pt.
    - **Page lines** (More, or the window's box; this device's,
      `lhc_sbm_page_lines`, off until asked): a dashed line and "Page 2" on
      the song where each printed page ends, as the song is shown now
      (`_sbmPgPlan`: words, two columns, choir, a part), from a hidden frame
      (`_sbPgHidden`), on a layer of the card (`.sbm-pg`, never among the
      words: gotcha 31's anchors count them). A press opens the pages there.
      Not on the sheet music, nor full screen.
    - **What the page's markup held for everybody.** Taking a view out took
      out with it the songbook's question box (`#sbConfirmModal`), "Loading
      songbook..." (`#sbBody`, now in `.sb-wait`, shown until the modal is
      `sbm-on`, which `closeSongbook` takes off) and the Saved note. Nothing
      failed: `if (el)` passes over what is missing. After taking markup out,
      list every id the script still asks for that nothing makes any more --
      and every name still used that nothing declares.
    - Drawings made on the old pages (`order_items.customizations.annotations`,
      in fractions of the page) are drawn nowhere now. Three past songbooks
      had any; they are still stored there, and still carried by every save.
    `tools/songbook-print-pages-harness.js` checks it (67 checks, three
    thousand made-up songs cut), with 33 mutation cases.

230. **A songbook opened from its link waits for the song library.** From
    a fault found while checking gotcha 227 live, which the operator asked to
    have fixed (2026-12-28). One of your own songbooks is a list of library
    songs, and its link opens it about a second after the app starts; on a
    slow connection the library had not been read, so it said "This songbook
    is empty" and stayed so. Reproduced with that read held back 12 seconds:
    empty at 2.7s, and still empty after the songs were in.
    - **`window.lhcSongsLoad` is the library's read on its way** (set by
      `loadSongs`, settled either way). `_sbSongsIn()` waits for it, asks once
      more when it failed (`window.loadSongs`, on the page now: the Songs
      page's own Try again had called nothing), and answers whether they are
      in. Anything else that needs the songs waits on it too, never on a
      timer.
    - `openSongbookStandalone` shows "Loading songbook..." at once
      (`_sbWaitSay`), says after 8 seconds that the connection is slow, and
      opens only with the songs in; else it says so with Try Again.
      "Songbook not found" is said only when the list was READ.
    - **While one is on its way nothing else may draw it** (`_sbStillOpening`,
      in `renderSongbookLive`, `_sbmRender`, Refresh): the library arriving
      draws any open songbook, and drew this one with no songs.
    - **Closed, or another one asked for, it is let go of** (`_sbOpenTok`,
      asked after every read; a service's songbook too): it used to open by
      itself later. Closed unseen, nothing is saved: there is nothing of it.
    `tools/songbook-waits-for-songs-harness.js` checks it (36 checks), with
    18 mutation cases.

231. **Auto scroll goes page by page too, each for its own time, kept with
    the song in that songbook.** From the operator (2026-12-28): "stay on the
    same page for 10-30 seconds and then scroll ... repeat till the end of the
    song. Or for some parts of the sheet where there's a longer hold, then the
    user can adjust the timing accordingly. Also, save this timing". Asked,
    they chose everyone who opens the song in that songbook, the latest saved
    being the one used.
    - **A time is kept against LINES, never against "page 3"** (`_ascRead`):
      a line of words by its words' hash and which time they come, the choir's
      by its moment (`s:Verse 1|2`), the music by its bars (`<part>:<bar>`).
      A page's time is its lines' added up (`_ascPageTime`), so what is set on
      a tablet is right on a phone, full screen, at another size, and on the
      notes' own page. A page nobody timed stays for every page's time, less
      where a page holds less of the song (`n`, `_ascEach`; within 15% is the
      same).
    - **The stops** (`_ascStops`, over full screen's own `_sbvFsTurn`): the
      first line not wholly seen comes to the top, or by half a page. The room
      (`_ascRoom`) leaves out the tiles, this bar and what sticks at the top,
      or a page's last line lies under them. Above the first stop it goes to
      the FIRST page next (`A.early`), never the second. A slide's time is part
      of its page's, so nothing drifts.
    - **Timed by playing** (`_ascLearn`): the pages turned by hand once -- the
      bar's Next, or a pedal (`_ascTurn`, asked first by `sbmFsTurn`) -- each
      keeping as long as it was stayed on.
    - **Kept** in `songs.display_style.bookScroll[<songbook>]` (no migration):
      `way`, `half`, `spd` / `spn` (the smooth speeds, the song's too now) and
      `v.<words|choir|sheet>` = { sec, n, own }. Changes gather 0.9s and are
      laid over what is stored THEN (`_ascOver`), read back, and wait for the
      connection when they fail (`_ascPend`). A medley's songs each keep their
      own lines. Other devices take it in on the half-minute check
      (`_ascAdopt`), without the banner; one that runs has the new times from
      there. For a song nobody has set, this device's last way and time
      (`lhc_sbm_scroll_way`).
    - Testing: a hidden pane runs no animation frames: put a timer in
      `requestAnimationFrame`'s place. The read-only guard refuses the save:
      stand in for `songs`.
    `tools/auto-scroll-pages-harness.js` checks it (75 checks, 600 made-up
    songs), with 35 mutation cases.

232. **The app starts from its own site; nobody else's server can stop it.**
    On 2026-12-28 jsDelivr answered every file with a 403 page ("Just a
    moment...", `Cross-Origin-Resource-Policy: same-origin`) for some networks,
    on and off for the hour it was watched. The database library came from
    there, and its backup -- unpkg's `supabase.min.js` -- is a file that has
    never existed: jsDelivr makes that `.min.js` itself. So any device without a
    copy already had no songs, no orders and no roster. Reproduced on the old
    page in WebKit: 0 songs; on the new one, 102.
    - **The library is `public/vendor/supabase-js-<version>.js`**, the npm
      package's own `dist/umd/supabase.js` byte for byte (`.gitattributes` keeps
      git from changing its line endings; the harness holds its hash). After it,
      each asked only while there is still no `createClient`: unpkg, the same
      version, then the OLD jsDelivr address **exactly as it was** -- the offline
      worker of every device from before holds a copy under that address, and
      none of ours until the new worker is in. To move to a newer version: the
      new file under its new name, the tag, unpkg's address, `PRECACHE_ASSETS`
      in `public/sw.js`, the harness's hash. Leave the last address alone.
    - **It is loaded once.** A second tag further down loaded it again, which put
      a writable `createClient` back over the Phone view's read-only one
      (gotcha 33). The preview server refuses a page with a tag after the guard.
    - **`window.lhcLoadLib(urls, ready, wait)`** is how a library is fetched when
      it is first needed: address by address, on when one fails, or loads and is
      not the library, or has not answered in 12 seconds (left to go on, and it
      wins if it comes first); what the offline worker holds is asked first. The
      sheet music has three addresses, the PowerPoint writer two (cdnjs does not
      have it). `_loadScript` still has one address each, all on cdnjs, but for
      Word import's (unpkg). Anything new goes through `lhcLoadLib`.
    - **The worker keeps no answer it could not read.** A page's `<script>` asks
      no-cors, so a 404 page and the library look the same to the worker
      (opaque), and what it kept by mistake was that address for good on that
      device. It asks for the same file so that it can be read (`_askAsset`), and
      keeps it only when it is whole and no web page (`_mayKeep`). Tailwind's
      host alone allows no reading (`UNREAD_HOSTS`): kept unread, as before. A
      copy an earlier worker kept unread is given, and replaced behind the page.
    - Still from outside, and the page is plain without them: Tailwind, Font
      Awesome, the fonts; jsPDF, JSZip and pdf.js (cdnjs).
    `tools/library-address-harness.js` checks it (the head run as
    a parser runs it, the file, the preview server, `lhcLoadLib` on a clock of
    its own, the worker), with 18 mutation cases, and 11 for the worker in
    `tools/sw-media-mutations.js`.

233. **A drawing stays inside the page, whatever it was drawn on.** From the
    operator (2026-12-28), a printed page with "hold" cut to "hol" at its edge:
    "in the printing ... (and also in mobile devices) the annotations goes out
    of bounds. That's because the desktop has more canvas to write on, but they
    don't know if it's out of bounds or not". A card on a computer is 1052px
    wide and its words end at 300; people write in the rest. Measured over the
    songbooks with drawings: printed in two columns, 41 of one song's 44
    strokes off the page or over the next column, 20 of another's 20; on a
    phone 7 of 23 off the card.
    - **One rule for a page's drawings, `_sbmMarksInto(G, L, R, o)`** (pure):
      the song view (`_sbmMarksPaint`), paper (`_sbPgInk`) and Word
      (`_sbWordInks`) hand it every drawing of a page, or of one of its columns,
      with the edges and where the words are (`_sbmInkRows`). What is over its
      word -- a ring, a crossing out, an arrow's shaft between its two words --
      stays on it at its full height, only its far side brought in. What was
      written beside MOVES in first, up to the words, and only what still does
      not fit is made smaller: each line of writing about its own middle, a
      bracket as tall as the lines it holds. It was one scale about the anchor
      before (`_sbmMarkFit`), which shortened a bracket off its lines, shrank a
      ring off its words and never moved anything; links it left alone, and
      paper had nothing at all.
    - **A bracket** is tall, thin and over 2.2 times as tall as the writing it
      stands with: the h of that very "hold" was tall and thin too.
    - **Drawings side by side are one set** when both run off (a bracket and
      the names beside it are often two drawings); one already in is gone
      round, and moved only when that makes half as much room again. Each was
      brought in alone at first and landed on the other.
    - **`_sbPgInk(doc)`** runs on the pages in the print window and again as the
      printed page's own script (`_sbPgInkJs`: the functions' source, so they
      may use nothing outside themselves). Each stroke's own points stay in
      `data-pts`, so a second run starts from the same place. `data-k` names the
      drawing a stroke is part of (`_sbMarkPut`).
    - **A page or a column does not end inside a drawing's lines**
      (`_sbPgBinds`: from the first to the last its strokes cover a good third
      of; `tie` on a column's units, read by `_ldocColFill` / `_ldocColSplit`,
      which the liturgy's never have) -- unless that would take a page more. A
      bracket whose lines are in two columns all the same hangs beside those in
      the first (`data-d`, the way between its ends noted before the columns
      were made): laid between its two words it ran sideways over the song.
    - **While drawing on a computer** two lines stand on the card
      (`_sbmEdgePaint`): purple, dashed, "Phones and 2 columns end here", and
      where the printed page ends, hatched past it. Counted from where a line of
      words STARTS (`_sbmEdges`), since a drawing goes with its word: 16.5 ems of
      words is a phone's room, and paper's pixels are turned into the card's by
      how wide the same letters are in each. A stroke past one of them says so
      where it lands (`_sbmPastOf`), but not over long words: those wrap on a
      phone and take it with them. Drawn with `_sbmMarksPaintAll`, never by the
      glow's 25 paints a second. Nothing is refused.
    - The bar's full screen button is **Full Screen**, in words at every width,
      `#9333ea`.
    - **`.claude/preview-server.js` in the main checkout may be older than the
      page** (it refuses one with gotcha 232's single library tag): in a
      worktree run its own, `PORT=3041 node .claude/preview-server.js`, in the
      background.
    - Not done: a drawing in the song view's own 2 Col is held to the card, not
      to its column; and a stroke may still be drawn over other words when three
      tenths of its size is too big for the room there is.
    `tools/drawing-bounds-harness.js` checks it (65 checks: the rule by hand and
    over 4,000 pages made up at random, the printed step over a small document),
    with 32 mutation cases.

234. **The song library has a Sheet tab: the master copy's written-out notes,
    changed on the songbook's own page.** From the operator (2026-12-29), an
    arrow drawn between Chords and YouTube marked "sheet": "I want to be able
    to view the editable notes sheet in the song library, allow to edit notes
    just like in songbook"; and, circling Scan with Camera in Add a Song,
    "Scan to notes?". Until then the notes could be reached only from a
    songbook, so a song added in the library had none and nobody could see
    the ones it had.
    - **The library song IS the master copy, so the page opens with no
      songbook in hand.** That one fact is the whole design: `_ccBookId()` is
      '' there, which is already what sends every save to the master copy
      (`_ccPsWhose`) and what leaves a songbook's own words alone
      (`_ccSayPlan` answers null while `S.main`). `libScore()` sets
      `_ccS = { view: 'book', sid, base, main: true, lib: true }` and opens
      the same `#sbmSheet` page the Songbook opens, with every tool on it --
      Select, Edit parts, Check, Play it in, Auto Scroll, Full screen.
    - **`_ccSongOf(sid)` tries the library song first** (`_ccLibSong`, held
      by `libSheetHtml`): a library id is `song_<ts>` and a songbook entry's
      is `wo-song-...` or `sbsong_...`, so it cannot be mistaken, and
      `_sbmSongs()` -- which wants an order open -- is never reached. Before
      this it was an implicit global, assigned and never declared; the page
      opened on nothing and drew "This song" with no music.
    - **`_ccBook(base, master)` and `_ccLive(song, alt, master)`** take the
      master copy whatever songbook is open behind, because the Songs page
      and a songbook can both be on screen (gotcha 231). `master` is in
      `_ccLive`'s signature, so the one-slot memo cannot hand a songbook's
      version to the library.
    - **The card is the songbook's own** (`_sbvShHtml(song, lib)`): the same
      parts, drawn by the same `_sbvShMount`, which now draws whichever of
      the two is on screen (`_sbvShMountIn`, held per place). The library's
      head has Play or change it, the size, Scan a songsheet and "The master
      copy -- what every songbook starts from"; no "Songbook opens on", and
      the whole-screen view is the page's own. With nothing written out it
      is a card offering the scan or writing them by hand.
    - **The scan is the Songbook's** (gotcha 224), handed the song it is for:
      `sbmScan(i, from)`. From the library it saves to the master copy
      already (`to = _ccBookId() ? S.to : 'main'`), and the songsheet itself
      is kept as the library song's own document (`_libAttach`, through
      `updateFields`) rather than as a songbook copy's `sbFiles`.
    - **`_ccBack()` draws again whichever of the two is showing these notes,
      and `_ccScoreHere()` opens the page it was asked from.** The scan used
      to call `_sbmRender()` and `sbmScore()` outright.
    - **The stack**: the page is 3790 and its scan window 3795, where the
      preview is a `.modal` at 10000 (and 130000 in its own full screen), so
      `body.lhc-libsheet` puts `#lyricsPreviewModal` at 3700 and the preview's
      own full screen is left first (`window.lpExitFullscreen`; native full
      screen draws nothing outside itself at all). The class goes on in
      `libScore`, and in `libScan` only AFTER `sbmScan` -- which ends any
      scan first, and `_sscanEnd` takes the class off when no sheet is open.
    - **Add a Song's Scan with Camera is unchanged**: it reads the sheet into
      words and chords for the Lyrics & Chords box (gotchas 125-127, 144,
      168) and keeps the file as the song's document. The operator chose to
      have the notes read from the song itself afterwards, where the song
      exists and the notes have somewhere to save.
    - **The master copy is the sheet as it was written, so its own order is
      the order** (`_ccScParts(song, book, stored)`, `stored` from `master` /
      `_ccS.lib`). A songbook lays the parts out by the service's sections,
      with one whose section the words have not last -- and the bars in a
      part's name are numbered from the order shown (gotcha 214), so in the
      library "Intro, freely (bars 1-3)" read bars 76-78: the song's words
      have no `[Intro]` and only one `[Bridge]`, while the notes have two of
      each. It only differs while a section is missing; with every part in
      one the two orders are the same. The songbook's rule is untouched,
      which `tools/staff-select-harness.js` pins.
    - **A section a part is NAMED for is written out, whatever it was filed
      under** (`fold` and `gapOk`, both inside `_ccScParts` -- six harnesses
      slice that function on its own, and a helper beside it is not sliced
      with it). Wonderful Child's
      Ending is the `[Ending]` section's music and the transcription filed it
      at `chorus#3`, so the library offered to write out an Ending it already
      had. Only the OFFER goes by the name. **Moving the part's `at` instead
      is what it looks like it should be and is wrong**: `at` also says which
      of the words' chords `passTie` matches to the notes, and measured on
      the 25 Dec songbook, `at: 'ending#1'` cut the Ending's chord names from
      G, D7, G, F#mb5, Fdim, C, A7, D7, G three times over to a single G.
      The band's music is not a label to tidy.
    - The three the module reaches back through are `window.lpSheetRedraw`,
      `window.lpExitFullscreen` and `window.lpSongDocsChanged`.
    - Not done: a songbook's own version of a part is not shown in the
      library (the master copy is what the library is), and typing a chord
      name or a word over the notes there stays the notes' own, since there
      are no songbook words to write into.
    `tools/library-sheet-harness.js` checks it (44 checks, running the
    resolution, the master-copy flag, the card, the page, the scan's order,
    the routing and the attachment against stand-ins), with 19 mutation
    cases, and `tools/songsheet-scan-harness.js` (the order, the offer, and
    section 7) with 8 more.

## Quick Commands for Claude Code

```bash
# Find a function (never cat the whole file -- it is ~113,000 lines)
grep -n "function renderSongs" Index.html
sed -n '1200,1260p' Index.html

# Check the two copies have not drifted apart
cmp Index.html dist/index.html

# Tests, then the live data
npm run check
npm run audit
```

## Contact & Resources

- **Live app**: https://lhc-prep-tool.vercel.app
- **Repository**: https://github.com/jermaineaaron1/LHC-Prep-Tool
- **Database**: Supabase project dashboard (URL and anon key are in `Index.html`)
- **Legacy Apps Script** (not in use): https://script.google.com
