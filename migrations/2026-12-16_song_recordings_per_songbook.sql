-- Practice takes are a songbook's own (gotcha 180).
--
-- From the operator (2026-12-16): "When a user jam records for a particular
-- [song] in a particular songbook, it's meant for that songbook only ... The
-- First Noel in the 24 Dec service can also see the Christmas Luncheon
-- recording of the First Noel. They should be separated." Every recorder has
-- written song_recordings.order_id -- the service's order id, or a standalone
-- songbook's pseudo-order (standalone_<id>) -- since 2026-11-08, and the app
-- now lists a songbook's takes by it alone.
--
-- 18 takes come from before that day and name no songbook: 17 of Make Room
-- (In Your Heart) (2026-10-28) and 1 of Joy to the World (2026-11-04). Both
-- songs are in LHC Caroling 2026, and the operator filed them there.
--
-- Run in the Supabase SQL editor. Safe to run twice: it touches only rows that
-- still name no songbook.

update song_recordings
   set order_id = 'standalone_sb_1793111455571'      -- LHC Caroling 2026
 where order_id is null
   and song_id in ('song_1793112140128',              -- Make Room (In Your Heart)
                   'song_1793448967615');             -- Joy to the World

-- Every songbook's takes are read by their order_id now.
create index if not exists song_recordings_order_id_idx on song_recordings (order_id);

-- Check: nothing left without a songbook.
--   select count(*) from song_recordings where order_id is null;   -- 0
