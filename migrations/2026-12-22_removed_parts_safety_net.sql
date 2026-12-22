-- What was taken out of a service, kept for 60 days (2026-12-22, gotcha 206).
--
-- From the operator: "can you ensure that the liturgy ... will not be wiped
-- out". The app's own rules (gotchas 186-204) keep a device from removing
-- what it did not mean to; this is the net under them. Whatever takes a part
-- or a section out of an order -- a person, a device on any copy of the app,
-- a repair tool -- the database keeps what went, and the Liturgy Builder's
-- change log lists it under "Recently removed" with Put back.
--
--   order_items_removed     one row per order_items row deleted: the whole
--                           row as it was (row_data), which order and
--                           section it was in, and who (the x-lhc-who header
--                           the page sends with every write: the device's
--                           name, URI-encoded; '' when none)
--   order_sections_removed  one row per section that left an order's
--                           sectionLayout: its layout entry, and the ids of
--                           the sections before it (nearest last), so it can
--                           go back where it was
--
-- Both are written ONLY by these triggers (security definer, as the tables'
-- owner, so row level security does not stop them). The page's key may read
-- them and nothing else. A row older than 60 days is let go when its order
-- next loses something.
--
-- Run in the Supabase SQL editor as postgres. Until it is run, "Recently
-- removed" says so and nothing else changes.

create table if not exists public.order_items_removed (
  id          bigserial primary key,
  order_id    text not null,
  item_id     text not null,
  item_type   text not null default '',
  section_id  text not null default '',
  title       text not null default '',
  row_data    jsonb not null,
  removed_by  text not null default '',
  removed_at  timestamptz not null default now()
);
create index if not exists idx_order_items_removed_order on public.order_items_removed (order_id, removed_at desc);

create table if not exists public.order_sections_removed (
  id          bigserial primary key,
  order_id    text not null,
  section_id  text not null,
  section     jsonb not null,
  before_ids  jsonb not null default '[]'::jsonb,
  removed_by  text not null default '',
  removed_at  timestamptz not null default now()
);
create index if not exists idx_order_sections_removed_order on public.order_sections_removed (order_id, removed_at desc);

-- Who: the x-lhc-who header of the request, as sent (URI-encoded).
create or replace function public.lhc_request_who() returns text
language plpgsql stable set search_path = '' as $$
declare
  hdrs json;
begin
  hdrs := nullif(current_setting('request.headers', true), '')::json;
  return left(coalesce(hdrs ->> 'x-lhc-who', ''), 200);
exception when others then
  return '';
end;
$$;

create or replace function public.lhc_keep_removed_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_items_removed (order_id, item_id, item_type, section_id, title, row_data, removed_by)
  values (old.order_id, old.id, coalesce(old.item_type, ''), coalesce(old.section_id, ''), coalesce(old.title, ''),
          to_jsonb(old), public.lhc_request_who());
  delete from public.order_items_removed
   where order_id = old.order_id and removed_at < now() - interval '60 days';
  return old;
end;
$$;

drop trigger if exists trg_keep_removed_item on public.order_items;
create trigger trg_keep_removed_item
  after delete on public.order_items
  for each row execute function public.lhc_keep_removed_item();

create or replace function public.lhc_keep_removed_sections() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  olds   jsonb := old.template -> 'sectionLayout';
  news   jsonb := new.template -> 'sectionLayout';
  e      jsonb;
  before jsonb := '[]'::jsonb;
  who    text;
  i      int;
begin
  -- Only a layout that was a list and is still a list: a template with no
  -- layout follows its order type's sections, and that is not a removal.
  if olds is null or jsonb_typeof(olds) <> 'array' or news is null or jsonb_typeof(news) <> 'array' then
    return new;
  end if;
  who := public.lhc_request_who();
  for i in 0 .. jsonb_array_length(olds) - 1 loop
    e := olds -> i;
    if (e ->> 'id') is not null and not exists (
         select 1 from jsonb_array_elements(news) x where x ->> 'id' = e ->> 'id') then
      insert into public.order_sections_removed (order_id, section_id, section, before_ids, removed_by)
      values (new.id, e ->> 'id', e, before, who);
    end if;
    if (e ->> 'id') is not null then
      before := before || to_jsonb(e ->> 'id');
    end if;
  end loop;
  delete from public.order_sections_removed
   where order_id = new.id and removed_at < now() - interval '60 days';
  return new;
end;
$$;

drop trigger if exists trg_keep_removed_sections on public.orders;
create trigger trg_keep_removed_sections
  after update of template on public.orders
  for each row
  when (old.template -> 'sectionLayout' is distinct from new.template -> 'sectionLayout')
  execute function public.lhc_keep_removed_sections();

alter table public.order_items_removed enable row level security;
alter table public.order_sections_removed enable row level security;

drop policy if exists "anon_read_order_items_removed" on public.order_items_removed;
create policy "anon_read_order_items_removed"
  on public.order_items_removed for select
  using (true);

drop policy if exists "anon_read_order_sections_removed" on public.order_sections_removed;
create policy "anon_read_order_sections_removed"
  on public.order_sections_removed for select
  using (true);

-- Check, as postgres:
--   select count(*) from public.order_items_removed;      -- 0 at first
--   select tgname from pg_trigger where tgname in ('trg_keep_removed_item', 'trg_keep_removed_sections');
