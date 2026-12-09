-- MP records: where each record came from, term status, photos, manual overrides and
-- the log of scheduled source checks. Follows ADR-013 as amended on 9 December 2026.

-- ---------------------------------------------------------------------------
-- Provenance and status
-- ---------------------------------------------------------------------------

-- member_terms: data.govt.nz Member Terms CSV (canonical).
-- parliament_nz: the current MPs page, used for the incoming Parliament before the CSV has it.
-- release:       first seen in an expense release.
-- manual:        entered or corrected by hand (the default, so rows added in Studio say so).
create type public.record_source as enum ('member_terms', 'parliament_nz', 'release', 'manual');

-- elected:  declared elected, not yet sworn in (or not yet confirmed by the CSV).
-- sworn_in: sitting.
-- ended:    left Parliament; ended_on is set.
-- flagged:  a check thinks something changed (for example the MP is no longer on the
--           current MPs page). Never ends a term by itself; I confirm by hand or the CSV does.
create type public.term_status as enum ('elected', 'sworn_in', 'ended', 'flagged');

alter table public.mps
  add column source public.record_source not null default 'manual',
  add column profile_url text unique,       -- parliament.nz profile page
  add column photo_source_url text,         -- where the photo came from
  add column photo_permission text,         -- how reuse was cleared; null means don't show it
  add column manual_override boolean not null default false,
  add column override_note text,
  add column updated_at timestamptz not null default now();

alter table public.mp_terms
  add column status public.term_status not null default 'sworn_in',
  add column source public.record_source not null default 'manual',
  add column flagged_reason text,
  add column flagged_at timestamptz,
  add column manual_override boolean not null default false,
  add column override_note text,
  add column updated_at timestamptz not null default now(),
  add constraint mp_terms_ended_has_date check (status <> 'ended' or ended_on is not null),
  add constraint mp_terms_flag_has_reason check (status <> 'flagged' or flagged_reason is not null);

-- Rows imported before this migration came from the Member Terms CSV.
update public.mps set source = 'member_terms' where member_id is not null;
update public.mp_terms
   set source = 'member_terms',
       status = case when ended_on is null then 'sworn_in' else 'ended' end::public.term_status;

-- Importers skip any row with manual_override = true, so a fix made by hand (in Supabase
-- Studio or with SQL) sticks until I clear the flag.

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger mps_touch before update on public.mps
  for each row execute function public.touch_updated_at();
create trigger mp_terms_touch before update on public.mp_terms
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Change log: every update or delete of an MP or term, whoever made it.
-- ---------------------------------------------------------------------------

create table public.record_changes (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('UPDATE', 'DELETE')),
  old_row jsonb not null,
  new_row jsonb,
  changed_by text not null default current_user,
  changed_at timestamptz not null default now()
);

create or replace function public.log_record_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.record_changes (table_name, row_id, action, old_row, new_row)
  values (
    tg_table_name,
    old.id::text,
    tg_op,
    to_jsonb(old),
    case when tg_op = 'UPDATE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger mps_log after update or delete on public.mps
  for each row execute function public.log_record_change();
create trigger mp_terms_log after update or delete on public.mp_terms
  for each row execute function public.log_record_change();

-- ---------------------------------------------------------------------------
-- Scheduled source checks (ADR-014): what each check saw and whether I was told.
-- Admin-only. Checks never write MPs or expenses, except to flag a term.
-- ---------------------------------------------------------------------------

create table public.source_checks (
  id bigint generated always as identity primary key,
  source text not null check (source in ('member_terms', 'parliament_nz_current', 'release', 'ministerial', 'heartbeat')),
  checked_at timestamptz not null default now(),
  ok boolean not null,          -- false when the source could not be read
  fingerprint text,             -- last-modified stamp or hash of what was seen
  changed boolean not null default false,
  summary jsonb not null default '{}'::jsonb,
  notified boolean not null default false
);

create index on public.source_checks (source, checked_at desc);

alter table public.record_changes enable row level security;
alter table public.source_checks enable row level security;
create policy "admin reads changes" on public.record_changes for select using (public.is_admin());
create policy "admin reads checks" on public.source_checks for select using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Effective term ends. The CSV lags an election by months, so a term with no end date is
-- treated as ending the day before the same MP's next term, or failing that the day before
-- the next Parliament's first term starts (the election). That keeps a quarter after an
-- election from looking like it spans two Parliaments. The real end date replaces this as
-- soon as the CSV (or I) record it.
-- ---------------------------------------------------------------------------

create view public.mp_terms_effective
with (security_invoker = true)
as
select t.*,
       coalesce(
         t.ended_on,
         (select min(n.started_on) - 1
            from public.mp_terms n
           where n.mp_id = t.mp_id and n.started_on > t.started_on),
         (select min(p.started_on) - 1
            from public.mp_terms p
           where p.parliament_no > t.parliament_no)
       ) as effective_end
from public.mp_terms t;

create or replace view public.expense_line_parliaments
with (security_invoker = true)
as
select l.id as expense_line_id,
       l.mp_id,
       l.release_id,
       array_agg(distinct t.parliament_no order by t.parliament_no)
         filter (where t.parliament_no is not null) as parliaments
from public.expense_lines l
join public.releases r on r.id = l.release_id
left join public.mp_terms_effective t
  on t.mp_id = l.mp_id
 and t.started_on <= r.period_end
 and coalesce(t.effective_end, 'infinity'::date) >= r.period_start
group by l.id, l.mp_id, l.release_id;

create or replace view public.release_parliaments
with (security_invoker = true)
as
select r.id as release_id,
       array_agg(distinct t.parliament_no order by t.parliament_no) as parliaments,
       count(distinct t.parliament_no) > 1 as spans_election
from public.releases r
join public.mp_terms_effective t
  on t.started_on <= r.period_end
 and coalesce(t.effective_end, 'infinity'::date) >= r.period_start
group by r.id;

-- ---------------------------------------------------------------------------
-- Site settings: one row, edited in Supabase Studio.
-- show_mp_photos is the global switch for parliament.nz photos. Off by default, because
-- those photos are excluded from Parliament's CC BY licence.
-- ---------------------------------------------------------------------------

create table public.site_settings (
  id boolean primary key default true check (id), -- only one row
  show_mp_photos boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.site_settings default values;

create trigger site_settings_touch before update on public.site_settings
  for each row execute function public.touch_updated_at();

alter table public.site_settings enable row level security;
create policy "public reads settings" on public.site_settings for select using (true);
create policy "admin edits settings" on public.site_settings for update
  using (public.is_admin()) with check (public.is_admin());
grant select on public.site_settings to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public view. A photo URL is only exposed when the global switch is on and that photo's
-- reuse has been cleared (photo_permission says how).
-- ---------------------------------------------------------------------------

create or replace view public.mps_public
with (security_invoker = true)
as
select id, slug, full_name, party, electorate,
       source,
       profile_url,
       case
         when photo_permission is not null
          and (select show_mp_photos from public.site_settings)
         then photo_source_url
       end as photo_url
from public.mps;

grant select (source, profile_url, photo_source_url, photo_permission) on public.mps to anon;
grant select on public.mp_terms_effective to anon, authenticated;
