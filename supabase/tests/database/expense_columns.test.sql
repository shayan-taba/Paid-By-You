-- Run with: pnpm db:test  (supabase test db)
-- Fixtures use test-only column labels and release version 90, so the tests also run
-- against a database that already holds real releases.
begin;
select plan(9);

insert into public.mps (id, slug, full_name) values
  ('40000000-0000-0000-0000-000000000001', 'exp-test', 'Exp Test');
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'test|travel air', 'test_travel_air', 'travel', 'Air travel', true),
  ('parliament', 'test|travel surface', 'test_travel_surface', 'travel', 'Surface travel', true),
  ('parliament', 'test|grand total', 'test_grand_total', 'total', 'Grand total', false),
  ('executive', 'test|domestic air travel', 'test_domestic_air', 'travel', 'Domestic air travel', true);

-- 1. The same quarter can hold a Parliament release and a DIA release.
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256) values
  ('41000000-0000-0000-0000-000000000001', 'parliament', '2024-01-01', '2024-03-31', 90, 'https://example.org/p.xlsx', repeat('a', 64));
select lives_ok(
  $$insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256) values
    ('41000000-0000-0000-0000-000000000002', 'executive', '2024-01-01', '2024-03-31', 90, 'https://example.org/e.xlsx', repeat('b', 64))$$,
  'Parliament and DIA releases for the same quarter coexist');

insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, footnotes, source_row) values
  ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   (select id from public.expense_columns where source = 'parliament' and key = 'test_travel_surface'), 100, 'X', 'Test, Exp', '{}', 5),
  ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   (select id from public.expense_columns where source = 'parliament' and key = 'test_travel_air'), 200, 'X', 'Test, Exp', '{4}', 5),
  ('41000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   (select id from public.expense_columns where source = 'parliament' and key = 'test_grand_total'), 300, 'X', 'Test, Exp', '{}', 5),
  ('41000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001',
   (select id from public.expense_columns where source = 'executive' and key = 'test_domestic_air'), 999, 'X', 'Hon Exp Test', '{C}', 4);

-- 2. Columns from different layouts sum into one comparison group.
select is(
  (select amount_cents from public.expense_group_totals
    where release_id = '41000000-0000-0000-0000-000000000001' and comparison_group = 'travel'),
  300::bigint,
  'surface and air add up as travel');

-- 3. Sources are never mixed in the group totals.
select is(
  (select count(distinct source)::int from public.expense_group_totals
    where mp_id = '40000000-0000-0000-0000-000000000001' and comparison_group = 'travel'),
  2,
  'Parliament and DIA travel stay separate rows');

-- 4. A total column can't count towards itself.
select throws_ok(
  $$insert into public.expense_columns (source, label, key, comparison_group, name, in_total)
    values ('parliament', 'test|bad', 'test_bad', 'total', 'Bad', true)$$,
  '23514', null, 'total columns are not in the total');

-- 5. Letter footnotes are kept.
select is(
  (select footnotes from public.expense_lines where reported_name = 'Hon Exp Test'),
  array['C']::text[],
  'DIA footnote letters are stored');

-- 6-9. A quarter that spans an election (October to December 2023).
insert into public.mps (id, slug, full_name) values
  ('40000000-0000-0000-0000-000000000053', 'left-at-53', 'Left At 53'),
  ('40000000-0000-0000-0000-000000000054', 'returned-54', 'Returned 54'),
  ('40000000-0000-0000-0000-000000000055', 'new-54', 'New 54'),
  ('40000000-0000-0000-0000-000000000056', 'gone-before', 'Gone Before');
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status, source) values
  ('40000000-0000-0000-0000-000000000053', 53, '2020-10-17', '2023-10-13', 'ended', 'member_terms'),
  ('40000000-0000-0000-0000-000000000054', 53, '2020-10-17', null, 'sworn_in', 'member_terms'),
  ('40000000-0000-0000-0000-000000000054', 54, '2023-10-14', null, 'sworn_in', 'member_terms'),
  ('40000000-0000-0000-0000-000000000055', 54, '2023-10-14', null, 'sworn_in', 'member_terms'),
  ('40000000-0000-0000-0000-000000000056', 53, '2020-10-17', '2023-06-30', 'ended', 'member_terms');
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256) values
  ('41000000-0000-0000-0000-000000002023', 'parliament', '2023-10-01', '2023-12-31', 90, 'https://example.org/q4.xlsx', repeat('d', 64));
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select '41000000-0000-0000-0000-000000002023', m, (select id from public.expense_columns where source = 'parliament' and key = 'test_grand_total'), 100, 'X', 'X', 5
from unnest(array['40000000-0000-0000-0000-000000000053', '40000000-0000-0000-0000-000000000054',
                  '40000000-0000-0000-0000-000000000055', '40000000-0000-0000-0000-000000000056']::uuid[]) as m;

select is(
  (select parliaments from public.expense_line_parliaments
    where release_id = '41000000-0000-0000-0000-000000002023' and mp_id = '40000000-0000-0000-0000-000000000053'),
  array[53]::smallint[],
  'a 53rd Parliament MP who did not return is 53rd only, never 54th');
select is(
  (select spans_election from public.expense_line_parliaments
    where release_id = '41000000-0000-0000-0000-000000002023' and mp_id = '40000000-0000-0000-0000-000000000054'),
  true,
  'a returning MP spans both and is labelled so');
select is(
  (select parliaments from public.expense_line_parliaments
    where release_id = '41000000-0000-0000-0000-000000002023' and mp_id = '40000000-0000-0000-0000-000000000055'),
  array[54]::smallint[],
  'a new MP is 54th only');
select is(
  (select parliaments from public.expense_line_parliaments
    where release_id = '41000000-0000-0000-0000-000000002023' and mp_id = '40000000-0000-0000-0000-000000000056'),
  null::smallint[],
  'an MP who left before the quarter has no Parliament');

select * from finish();
rollback;
