-- Drawings belong to the songbook they were drawn in (gotcha 177).
--
-- The operator, 2026-12-15: a "2x" and a crossed-out verse 3 drawn for the
-- 25 Dec service showed in the 24 Dec songbook too, because a drawing was
-- kept against the song and its version only. `book` names the songbook a
-- drawing on a song's STANDARD version belongs to: a service's order id, or a
-- standalone songbook's pseudo-order ('standalone_<id>'). A drawing on a
-- named version stays every songbook's that chooses that version -- choosing
-- it is the opting in -- and is filed with the songbook it came from only to
-- say where it came from.
--
-- Run in the Supabase SQL editor, the whole file at once. The app reads the
-- column only once it exists; until then every drawing shows as before.

alter table song_marks add column if not exists book text;
create index if not exists song_marks_song_book on song_marks (song_id, book);

-- The two songs the operator decided (2026-12-15):
-- "O Come All Ye Faithful" (Patrina's 7 strokes, 14 Dec) with 25 Dec ...
update song_marks set book = 'order_1795792766858'
 where book is null and version_id is null and song_id = 'song_1796882206634';
-- ... and "O Holy Night" (5 strokes on its choir score) with LHC Caroling 2026.
update song_marks set book = 'standalone_sb_1793111455571'
 where book is null and version_id is null and song_id = 'song_1793193374311';

-- Every other drawing on a standard version: the one songbook that sings
-- the song there. A song sung on Standard by several songbooks is left for
-- a person to decide (none was, on 2026-12-16, besides the two above); a
-- song in no songbook keeps its drawings with the song (no book), shown
-- wherever it is sung, as before.
update song_marks m set book = s.order_id
  from (
    select source_id, min(order_id) as order_id
      from order_items
     where item_type = 'song' and coalesce(customizations->>'versionId', '') = ''
     group by source_id
    having count(distinct order_id) = 1
  ) s
 where m.book is null and m.version_id is null and m.song_id = s.source_id;

-- What it did, to read back: each songbook and how many drawings it now has.
select coalesce(book, '(none: a named version, or a song in no songbook)') as book, count(*) as drawings
  from song_marks group by 1 order by 2 desc;
