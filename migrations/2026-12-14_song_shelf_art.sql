-- A picture for a category card in the Music Library (the operator,
-- 2026-12-14: "allow to import a custom picture for the icon for all boxes").
--
-- A category -- Christmas, Lent, Grace, Hymns, My Favourites -- is a RULE over
-- the songs, not a row, so its picture has nowhere on a song to live. One row
-- per card, SHARED, because the picture the church chooses for Christmas is
-- the picture everybody should see. A SONG's own cover needs no migration: it
-- goes in songs.display_style.cover.
--
-- shelf_key is the card's own key as Index.html names it:
--   'all' | 'now' | 'hymns' | 'contemporary' | 'favs'
--   'season:advent' | 'season:christmas' | ... (lhcSeasonOn's families)
--   'theme:grace'   | 'theme:joy' | ... (the theme folded to lower case)
-- The coming service's card shares its season's row, so a picture given to
-- Lent shows on Good Friday's card too.
--
-- Until this is run the table is absent, every read answers nothing, and each
-- card keeps its drawn artwork -- the card's guide says which file to run.

create table if not exists public.song_shelf_art (
  shelf_key   text primary key,
  image_url   text,
  image_path  text,
  updated_at  timestamptz not null default now()
);

alter table public.song_shelf_art enable row level security;

-- The app reaches Supabase with the anon key in the page, so the policy is the
-- same as every other table in this project. A table created in the SQL editor
-- gets RLS with NO policy, and then reads as EMPTY through the anon key --
-- verify as postgres, not as the app, and do not skip this.
drop policy if exists "anon_all_song_shelf_art" on public.song_shelf_art;
create policy "anon_all_song_shelf_art"
  on public.song_shelf_art for all
  using (true)
  with check (true);
