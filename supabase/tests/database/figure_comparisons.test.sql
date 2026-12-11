-- The shared comparison of every figure with its peer group (ADR-019): peer groups by the
-- seat held that quarter, medians of figures above zero, the flag rule, versions, access.
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(16);

-- ---------------------------------------------------------------------------
-- Fixtures. E01 to E13 are electorate MPs, L1 to L3 list MPs. S was an electorate MP in the
-- 54th Parliament and is a list MP in the 55th.
-- ---------------------------------------------------------------------------
insert into public.mps (id, slug, full_name, electorate)
select ('f0000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'fc-e' || n, 'FC E' || n, 'Seat ' || n
from generate_series(1, 13) n;
insert into public.mps (id, slug, full_name, electorate) values
  ('f0000000-0000-0000-0000-000000000021', 'fc-l1', 'FC L1', null),
  ('f0000000-0000-0000-0000-000000000022', 'fc-l2', 'FC L2', null),
  ('f0000000-0000-0000-0000-000000000023', 'fc-l3', 'FC L3', null),
  -- mps.electorate says today's seat (none); the 54th term says it held one then.
  ('f0000000-0000-0000-0000-000000000030', 'fc-s', 'FC S', null);

insert into public.mp_terms (mp_id, parliament_no, electorate, started_on, ended_on, status)
select id, 55, electorate, '2026-11-07', null, 'sworn_in'
from public.mps where slug like 'fc-%' and slug <> 'fc-s';
insert into public.mp_terms (mp_id, parliament_no, electorate, started_on, ended_on, status) values
  ('f0000000-0000-0000-0000-000000000030', 54, 'Old Seat', '2023-10-14', '2026-11-06', 'ended'),
  ('f0000000-0000-0000-0000-000000000030', 55, null, '2026-11-07', null, 'sworn_in');

insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'fc|air', 'fc_air', 'travel', 'Air travel', true),
  ('parliament', 'fc|total', 'fc_total', 'total', 'Grand total', false),
  ('parliament', 'fc|ip', 'fc_ip', 'reported_separately', 'Inter-parliamentary travel', false),
  ('executive', 'fc|dia', 'fc_dia', 'travel', 'Domestic travel', true);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('fc000000-0000-0000-0000-000000000001', 'parliament', '2031-01-01', '2031-03-31', 1,
   'https://example.org/fc1.xlsx', repeat('a', 64), now()),
  ('fc000000-0000-0000-0000-000000000003', 'parliament', '2026-04-01', '2026-06-30', 91,
   'https://example.org/fc3.xlsx', repeat('c', 64), now()),
  ('fc000000-0000-0000-0000-000000000004', 'parliament', '2031-04-01', '2031-06-30', 1,
   'https://example.org/fc4.xlsx', repeat('d', 64), null),
  ('fc000000-0000-0000-0000-000000000005', 'executive', '2031-01-01', '2031-03-31', 1,
   'https://example.org/fc5.xlsx', repeat('e', 64), now());
-- Version 2 of the first quarter corrects version 1.
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, supersedes) values
  ('fc000000-0000-0000-0000-000000000002', 'parliament', '2031-01-01', '2031-03-31', 2,
   'https://example.org/fc2.xlsx', repeat('b', 64), 'fc000000-0000-0000-0000-000000000001');
insert into public.corrections (kind, release_id, reason)
values ('figures', 'fc000000-0000-0000-0000-000000000002', 'Test correction');

-- Quarter 1, version 2: ten electorate MPs at $1,000, E11 at exactly twice the median,
-- E12 at $5,000, E13 at nil. List MPs $300, $400 and $9,000. S $350.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'fc000000-0000-0000-0000-000000000002', m.id, (select id from public.expense_columns where key = 'fc_air'),
       case m.slug when 'fc-e11' then 200000 when 'fc-e12' then 500000 when 'fc-e13' then 0
                   when 'fc-l1' then 30000 when 'fc-l2' then 40000 when 'fc-l3' then 900000
                   when 'fc-s' then 35000 else 100000 end,
       'X', 'x', 1
from public.mps m where m.slug like 'fc-%';
-- Totals: E12's total is far above the rest, but totals are never flagged.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'fc000000-0000-0000-0000-000000000002', m.id, (select id from public.expense_columns where key = 'fc_total'),
       case m.slug when 'fc-e12' then 900000 else 100000 end, 'X', 'x', 2
from public.mps m where m.slug like 'fc-e%';
-- Inter-parliamentary travel isn't compared.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
values ('fc000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001',
        (select id from public.expense_columns where key = 'fc_ip'), 800000, 'X', 'x', 3);
-- Version 1 had different figures, which must not count.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'fc000000-0000-0000-0000-000000000001', m.id, (select id from public.expense_columns where key = 'fc_air'),
       7, 'X', 'x', 1
from public.mps m where m.slug like 'fc-%';
-- A quarter in the 54th Parliament, when S held an electorate seat.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
values ('fc000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000030',
        (select id from public.expense_columns where key = 'fc_air'), 10000, 'X', 'x', 1);
-- An unpublished release.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
values ('fc000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001',
        (select id from public.expense_columns where key = 'fc_air'), 10000, 'X', 'x', 1);
-- DIA: E01 and L1 are ministers.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
values ('fc000000-0000-0000-0000-000000000005', 'f0000000-0000-0000-0000-000000000001',
        (select id from public.expense_columns where key = 'fc_dia'), 10000, 'X', 'x', 1),
       ('fc000000-0000-0000-0000-000000000005', 'f0000000-0000-0000-0000-000000000021',
        (select id from public.expense_columns where key = 'fc_dia'), 20000, 'X', 'x', 1);

-- Published once its figures are in (a release can't be published empty).
update public.releases set published_at = now() where id = 'fc000000-0000-0000-0000-000000000002';

create temp view fc as
select f.*, m.slug from public.figure_comparisons f join public.mps m on m.id = f.mp_id
where m.slug like 'fc-%';
grant select on fc to anon;

-- ---------------------------------------------------------------------------
-- Versions and publication
-- ---------------------------------------------------------------------------
select is((select count(*)::int from fc where release_id = 'fc000000-0000-0000-0000-000000000001'), 0,
          'a replaced version is never compared');
select is((select count(*)::int from fc where release_id = 'fc000000-0000-0000-0000-000000000004'), 0,
          'an unpublished release is never compared');
select is((select count(*)::int from fc where comparison_group = 'reported_separately'), 0,
          'figures reported separately are not compared');

-- ---------------------------------------------------------------------------
-- Peer groups
-- ---------------------------------------------------------------------------
select is((select peer_group from fc where slug = 'fc-s' and period_start = '2031-01-01'
             and comparison_group = 'travel' and source = 'parliament'), 'list',
          'a list MP now is compared with list MPs');
select is((select peer_group from fc where slug = 'fc-s' and period_start = '2026-04-01'), 'electorate',
          'the same MP is compared with electorate MPs for a quarter when they held a seat');
select is((select peer_group from fc where slug = 'fc-e1' and source = 'executive'), 'minister',
          'DIA figures are compared with ministers');

-- ---------------------------------------------------------------------------
-- Medians and flags
-- ---------------------------------------------------------------------------
select is((select peer_median_cents from fc where slug = 'fc-e1' and comparison_group = 'travel'
             and source = 'parliament' and period_start = '2031-01-01'), 100000::bigint,
          'the median is of figures above zero');
select is((select peer_count from fc where slug = 'fc-e1' and comparison_group = 'travel'
             and source = 'parliament' and period_start = '2031-01-01'), 12,
          'the group size counts figures above zero');
select is((select peer_median_cents from fc where slug = 'fc-e13' and comparison_group = 'travel'
             and source = 'parliament'), 100000::bigint,
          'a nil figure still shows its group median');
select ok((select flagged from fc where slug = 'fc-e12' and comparison_group = 'travel'
             and source = 'parliament' and period_start = '2031-01-01'),
          'more than twice the median is flagged');
select ok(not (select flagged from fc where slug = 'fc-e11' and comparison_group = 'travel'
                 and source = 'parliament' and period_start = '2031-01-01'),
          'exactly twice the median is not flagged');
select ok(not (select flagged from fc where slug = 'fc-l3' and comparison_group = 'travel'
                 and source = 'parliament'),
          'no flag in a group of fewer than 10');
select ok(not (select flagged from fc where slug = 'fc-e12' and comparison_group = 'total'),
          'totals are never flagged');
select is((select peer_median_cents from fc where slug = 'fc-s' and period_start = '2031-01-01'
             and source = 'parliament'), 37500::bigint,
          'list median includes the MP who moved to the list');

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from fc where period_start = '2031-01-01' and source = 'parliament'
             and comparison_group = 'travel'), 17,
          'the public can read every published comparison');
select is((select count(*)::int from fc where release_id = 'fc000000-0000-0000-0000-000000000004'), 0,
          'the public sees no unpublished release');
reset role;

select * from finish();
rollback;
