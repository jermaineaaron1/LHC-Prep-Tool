-- Choir parts belong to the songbook that set them up (gotcha 177).
--
-- The operator, 2026-12-15: "for the choir parts, that is specific to a
-- songbook, it's not to be added into the main song through the song finder
-- page. It's not to replace or trump the chords and lyrics, which is the
-- primary view for all songs ... show the Words view first unless any of the
-- user creates a choir part from the songbook, then the choir part becomes
-- primary but only for that songbook."
--
-- `book` names the songbook a line belongs to: a service's order id, or a
-- standalone songbook's pseudo-order ('standalone_<id>'). No book is an
-- arrangement kept with the song from before: shown in no songbook, offered
-- as a starting point when a songbook sets up its own parts.
--
-- Run in the Supabase SQL editor, the whole file at once. The app reads the
-- column only once it exists; until then every song's parts are shown in
-- every songbook, as before. Takes recorded on a line keep their line: only
-- the line's songbook is written.

alter table song_voice_lines add column if not exists book text;
create index if not exists song_voice_lines_song_book on song_voice_lines (song_id, book);

-- "Silent Night" and "O Holy Night" were sung in both LHC Caroling 2026 and
-- the 24 Dec service; the operator chose Caroling (2026-12-15). The 24 Dec
-- service opens them in Words.
update song_voice_lines set book = 'standalone_sb_1793111455571'
 where book is null and song_id in ('song_1793192611058', 'song_1793193374311');

-- Every other song's parts: the one songbook that sings it (on 2026-12-16:
-- Holy Holy Holy and Make Room with Caroling, Do You Hear What I Hear with
-- the Christmas Day 2026 Luncheon Songs).
update song_voice_lines v set book = s.order_id
  from (
    select source_id, min(order_id) as order_id
      from order_items
     where item_type = 'song'
     group by source_id
    having count(distinct order_id) = 1
  ) s
 where v.book is null and v.song_id = s.source_id;

-- A song in no songbook ("It Came Upon A Midnight Clear") keeps its parts with
-- the song, as a starting point. What it did, to read back:
select coalesce(book, '(kept with the song: a starting point)') as book, song_id, count(*) as lines
  from song_voice_lines group by 1, 2 order by 1, 2;
