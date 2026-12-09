-- Expense figures as one row per column of the source file (ADR-009, ADR-016).
--
-- Releases change their columns over time (Parliament replaced "Air" and "Surface" with
-- "Domestic" and "International"), and DIA's executive releases use different columns
-- again. So a column is data: expense_columns holds each label I've mapped, its fine
-- category (key), the comparison group charts and sums use, and whether it counts towards
-- the file's own total. The mappings live in config/expense-columns.json and the importer
-- copies them here.

create type public.expense_source as enum ('parliament', 'executive');

-- Fixed on purpose: anything compared across quarters or layouts goes through these.
create type public.expense_group as enum (
  'accommodation_wellington',
  'accommodation_other',
  'travel',
  'total',              -- the file's own total column
  'reported_separately' -- beside the total, not in it (inter-parliamentary, DIA international)
);

create table public.expense_columns (
  id bigint generated always as identity primary key,
  source public.expense_source not null,
  label text not null,            -- normalised label as matched, "travel|air"
  key text not null check (key ~ '^[a-z0-9_]+$'),
  comparison_group public.expense_group not null,
  name text not null,             -- shown on the site, "Air travel"
  in_total boolean not null,
  updated_at timestamptz not null default now(),
  unique (source, label),
  check (not (in_total and comparison_group in ('total', 'reported_separately')))
);

-- Releases: which source, the title as printed, and the columns found (the layout).
alter table public.releases
  add column source public.expense_source not null default 'parliament',
  add column title text,
  add column columns text[] not null default '{}';
alter table public.releases drop constraint releases_period_start_period_end_version_key;
alter table public.releases add constraint releases_source_period_version_key
  unique (source, period_start, period_end, version);

-- Existing lines (if any) move from the old enum to columns.
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'accommodation|wellington', 'accommodation_wellington', 'accommodation_wellington', 'Wellington accommodation', true),
  ('parliament', 'accommodation|non wellington', 'accommodation_other', 'accommodation_other', 'Other accommodation', true),
  ('parliament', 'travel|international', 'travel_international', 'travel', 'International travel', true),
  ('parliament', 'travel|domestic', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('parliament', 'travel|vip transport', 'vip_transport', 'travel', 'VIP transport', true),
  ('parliament', 'inter-parliamentary office of the clerk', 'inter_parliamentary', 'reported_separately', 'Inter-parliamentary travel (Office of the Clerk)', false);

-- Lines are append-only (ADR-013); this one-off conversion is the exception.
alter table public.expense_lines add column column_id bigint references public.expense_columns (id);
alter table public.expense_lines disable trigger expense_lines_append_only;
update public.expense_lines l
   set column_id = c.id
  from public.expense_columns c
 where c.source = 'parliament' and c.key = l.category::text;
alter table public.expense_lines enable trigger expense_lines_append_only;
alter table public.expense_lines alter column column_id set not null;
alter table public.expense_lines drop constraint expense_lines_release_id_mp_id_category_key;
alter table public.expense_lines drop column category;
drop type public.expense_category;
alter table public.expense_lines add constraint expense_lines_release_mp_column_key
  unique (release_id, mp_id, column_id);

-- Footnotes are numbers in Parliament's files and letters in DIA's.
alter table public.expense_lines alter column footnotes drop default;
alter table public.expense_lines alter column footnotes type text[] using footnotes::text[];
alter table public.expense_lines alter column footnotes set default '{}';

-- Sums per comparison group. Charts use this, never raw columns, and never add sources
-- together (ADR-016).
create view public.expense_group_totals
with (security_invoker = true)
as
select l.release_id,
       r.source,
       r.period_start,
       r.period_end,
       l.mp_id,
       c.comparison_group,
       sum(l.amount_cents)::bigint as amount_cents
from public.expense_lines l
join public.releases r on r.id = l.release_id
join public.expense_columns c on c.id = l.column_id
group by l.release_id, r.source, r.period_start, r.period_end, l.mp_id, c.comparison_group;

alter table public.expense_columns enable row level security;
create policy "public reads expense columns" on public.expense_columns for select using (true);
create policy "admin writes expense columns" on public.expense_columns for all
  using (public.is_admin()) with check (public.is_admin());
grant select on public.expense_group_totals to anon, authenticated;

-- Which Parliament(s) each figure belongs to, now also saying when it can't be split.
-- A quarter that spans an election gives one figure per MP, so:
--   {53}     a 53rd Parliament MP who didn't return: 53rd only, never shown as 54th spending
--   {53,54}  an MP who sat in both during the quarter: shown under both, labelled as spanning
--   null     no term overlapping the quarter (accepted in review): costs after they left
create or replace view public.expense_line_parliaments
with (security_invoker = true)
as
select l.id as expense_line_id,
       l.mp_id,
       l.release_id,
       array_agg(distinct t.parliament_no order by t.parliament_no)
         filter (where t.parliament_no is not null) as parliaments,
       count(distinct t.parliament_no) > 1 as spans_election
from public.expense_lines l
join public.releases r on r.id = l.release_id
left join public.mp_terms_effective t
  on t.mp_id = l.mp_id
 and t.started_on <= r.period_end
 and coalesce(t.effective_end, 'infinity'::date) >= r.period_start
group by l.id, l.mp_id, l.release_id;

-- Review queue: a column the mappings don't cover.
alter type public.review_kind add value if not exists 'unknown_column';
