-- Song history: every save to a song in the library keeps what it replaced,
-- so an edit can be put back (gotcha 238).
--
-- `song_versions` already holds a song's earlier MAIN versions
-- (made_from = 'library', gotcha 46) with its words and key. A plain library
-- save changes more than that -- the title, the key, the themes, the season,
-- the videos, the documents -- and none of it was kept anywhere, which is how
-- one person's Auld Lang Syne was overwritten with nothing to go back to.
--
-- `row` is the whole song as it stood before the save: the columns the Edit
-- Song form owns, its display_style, when it was edited, and who by. Nothing
-- else about a version changes, so every reader of the table is unaffected:
-- a row with no `row` is an earlier main version as before.
alter table public.song_versions add column if not exists "row" jsonb;

-- The history of one song, newest first, is the only way it is read.
create index if not exists song_versions_song_made_idx
  on public.song_versions (song_id, created_at desc);
