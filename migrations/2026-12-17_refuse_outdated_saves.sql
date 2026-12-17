-- The database refuses order saves from an out-of-date copy of the app
-- (gotcha 192).
--
-- 2026-12-17, the 20 Dec order: a device left open since 14 Dec, never
-- refreshed, wrote its old copy of the order back three times -- sections
-- and parts Margaret had removed came back each time. The fixes of 16 and 17
-- Dec (#631, #632, #634) make a copy of the app merge its saves with what
-- other devices did, but only a copy LOADED after them has them: a tab open
-- since before still runs the old code, and nothing in the page can stop it.
-- Only the database can.
--
-- Every copy of the app from this release on sends its save version in a
-- header, `x-lhc-save` (window.LHC_SAVE_VERSION in Index.html). A write to
-- `orders` or `order_items` made through the API with the page's key (role
-- anon or authenticated) and a version below `app_guard.min_save` is turned
-- away with SQLSTATE PT426 (HTTP 426, Upgrade Required) and a message that
-- starts LHC_APP_OUTDATED. A copy that sends no header is version 0. The
-- page shows "This copy of the app is out of date ... Refresh" on that
-- answer; an older copy just says "Not saved" -- and saves nothing.
--
-- NOT checked: the SQL editor, the service role, anything not through the
-- API (no request headers). Only these two tables: they are what an old
-- copy writes back whole.
--
-- RUN THIS ONLY AFTER the release that sends the header is LIVE on Vercel:
-- run before it, and every copy of the app is refused, the new one too.
-- Run the whole file at once in the Supabase SQL editor.
--
-- OFF SWITCH, for an emergency:  update app_guard set min_save = 0;
-- Raising it (a later release that must not be mixed with older copies):
-- ship the release with a higher LHC_SAVE_VERSION first, then
--   update app_guard set min_save = <that version>;

create table if not exists public.app_guard (
  id int primary key default 1 check (id = 1),
  min_save int not null default 1,
  note text,
  updated_at timestamptz not null default now()
);

insert into public.app_guard (id, min_save, note)
values (1, 1, 'Order saves need x-lhc-save >= min_save (gotcha 192). 0 turns the check off.')
on conflict (id) do update set min_save = excluded.min_save, note = excluded.note, updated_at = now();

-- The page's key can neither read nor change it: RLS on, no policy, and no
-- grants. The check reads it as its owner (security definer).
alter table public.app_guard enable row level security;
revoke all on public.app_guard from anon, authenticated;

create or replace function public.lhc_refuse_outdated_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hdrs json;
  claims json;
  who text;
  sent int;
  need int;
begin
  -- Not through the API (the SQL editor, a migration): nothing to check.
  begin
    hdrs := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    hdrs := null;
  end;
  if hdrs is null then
    return null;
  end if;

  -- Only the page's key is checked; the service role is a server's.
  begin
    claims := nullif(current_setting('request.jwt.claims', true), '')::json;
  exception when others then
    claims := null;
  end;
  who := coalesce(claims ->> 'role', '');
  if who not in ('anon', 'authenticated') then
    return null;
  end if;

  select g.min_save into need from public.app_guard g where g.id = 1;
  if need is null or need <= 0 then
    return null;
  end if;

  begin
    sent := nullif(trim(hdrs ->> 'x-lhc-save'), '')::int;
  exception when others then
    sent := null;
  end;
  if coalesce(sent, 0) < need then
    raise exception 'LHC_APP_OUTDATED: this copy of the app is out of date (save version %, needs %). Refresh the app, then save again.',
      coalesce(sent, 0), need
      using errcode = 'PT426',
            hint = 'Close the app and open it again, or refresh the page.';
  end if;
  return null;
end;
$$;

-- Statement-level: one check a request, however many rows it writes.
drop trigger if exists lhc_refuse_outdated_save on public.orders;
create trigger lhc_refuse_outdated_save
  before insert or update or delete on public.orders
  for each statement execute function public.lhc_refuse_outdated_save();

drop trigger if exists lhc_refuse_outdated_save on public.order_items;
create trigger lhc_refuse_outdated_save
  before insert or update or delete on public.order_items
  for each statement execute function public.lhc_refuse_outdated_save();

-- Check (run separately, as postgres): both triggers are there and the
-- minimum is 1.
--   select tgname, tgrelid::regclass from pg_trigger where tgname = 'lhc_refuse_outdated_save';
--   select * from app_guard;
