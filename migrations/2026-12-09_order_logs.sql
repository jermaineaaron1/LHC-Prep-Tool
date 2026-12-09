-- The change log of a service's liturgy (2026-12-09).
--
-- From the operator: several people edit one liturgy, so each must be able to
-- get back what it was before. One row is one FILE of the log -- the order as
-- it was stored at that moment (its sections, parts, songs and notes) -- for
-- the Liturgy Builder's Log window to list, open, restore, rename and delete.
--
--   order_id  the order (orders.id); plain text, no foreign key, so deleting a
--             service leaves its log
--   name      the file's name, editable ("Edits by Jermaine", "Before the
--             pastor's changes")
--   kind      'auto'   kept by itself for one person's sitting, saved over
--                      while they keep editing
--             'manual' Save a copy now
--             'before' the order as it was before the log began
--   saved_by  the name the device was given (the Songbook's drawer name)
--   device    which device keeps saving over an 'auto' file
--   data      { v, title, type, serviceDate, template: { sectionLayout,
--             clearedSections, serviceNotes, serviceNotesFrom, medleys,
--             serviceLiturgy, rosterReadings, rosterReadingTitles },
--             items: [order items as SBQ.saveOrder takes them] }
--
-- saved_at is the DATABASE's clock (the trigger), so files from devices whose
-- clocks disagree still list in the order they were saved. It moves when what
-- a file holds changes (saved over), not when it is renamed.
--
-- RLS matching the rest of the app (public anon access, tighten if auth is
-- added). Run in the Supabase SQL editor as postgres. Until it is run, the
-- Log window says so and nothing is kept.

create table if not exists public.order_logs (
  id          text primary key,                     -- 'olog-<time>-<random>'
  order_id    text not null,
  name        text not null default '',
  kind        text not null default 'auto',
  saved_by    text not null default '',
  device      text not null default '',
  saved_at    timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  data        jsonb not null
);

create index if not exists idx_order_logs_order on public.order_logs (order_id, saved_at desc);

create or replace function public.order_logs_touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.saved_at := now();
  elsif new.data is distinct from old.data then
    new.saved_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_logs_touch on public.order_logs;
create trigger trg_order_logs_touch
  before insert or update on public.order_logs
  for each row execute function public.order_logs_touch();

alter table public.order_logs enable row level security;

drop policy if exists "anon_all_order_logs" on public.order_logs;
create policy "anon_all_order_logs"
  on public.order_logs for all
  using (true)
  with check (true);
