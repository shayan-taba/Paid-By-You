-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(12);

insert into public.mps (id, slug, full_name, photo_source_url) values
  ('20000000-0000-0000-0000-000000000001', 'returning-mp', 'Returning MP', 'https://www.parliament.nz/media/1/a.jpg'),
  ('20000000-0000-0000-0000-000000000002', 'new-mp', 'New MP', null),
  ('20000000-0000-0000-0000-000000000003', 'defeated-mp', 'Defeated MP', null);
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status, source) values
  -- 54th term still open because the CSV hasn't caught up with the election yet.
  ('20000000-0000-0000-0000-000000000001', 54, '2023-10-14', null, 'sworn_in', 'member_terms'),
  ('20000000-0000-0000-0000-000000000001', 55, '2026-11-07', null, 'elected', 'parliament_nz'),
  ('20000000-0000-0000-0000-000000000002', 55, '2026-11-07', null, 'elected', 'parliament_nz'),
  ('20000000-0000-0000-0000-000000000003', 54, '2023-10-14', null, 'sworn_in', 'member_terms');

-- 1. An open term ends the day before the same MP's next term.
select is(
  (select effective_end from public.mp_terms_effective
    where mp_id = '20000000-0000-0000-0000-000000000001' and parliament_no = 54),
  '2026-11-06'::date,
  'open 54th term ends the day before the 55th term starts');

select is(
  (select effective_end from public.mp_terms_effective
    where mp_id = '20000000-0000-0000-0000-000000000003'),
  '2026-11-06'::date,
  'open 54th term of an MP who did not return ends the day before the next Parliament');

-- 2. So a quarter after the election puts the returning MP in the 55th only.
insert into public.releases (id, period_start, period_end, version, xlsx_url, xlsx_sha256) values
  ('31000000-0000-0000-0000-000000000001', '2027-01-01', '2027-03-31', 90, 'https://example.org/q.xlsx', repeat('c', 64));
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row) values
  ('31000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   (select id from public.expense_columns where source = 'parliament' and key = 'travel_domestic'),
   100, 'X', 'MP, Returning', 5);
select is(
  (select parliaments from public.expense_line_parliaments
    where release_id = '31000000-0000-0000-0000-000000000001'),
  array[55]::smallint[],
  'Jan-Mar 2027 line belongs to the 55th Parliament only');
select is(
  (select spans_election from public.release_parliaments
    where release_id = '31000000-0000-0000-0000-000000000001'),
  false,
  'Jan-Mar 2027 does not span an election');

-- 3. Status rules.
select throws_ok(
  $$update public.mp_terms set status = 'ended' where parliament_no = 54$$,
  '23514', null, 'an ended term needs an end date');
select throws_ok(
  $$update public.mp_terms set status = 'flagged' where parliament_no = 54$$,
  '23514', null, 'a flagged term needs a reason');

-- 4. Every change is logged.
update public.mps set full_name = 'Returning MP (fixed)', manual_override = true
  where id = '20000000-0000-0000-0000-000000000001';
select is(
  (select old_row ->> 'full_name' from public.record_changes
    where table_name = 'mps' and row_id = '20000000-0000-0000-0000-000000000001'),
  'Returning MP',
  'MP edits are logged with the old value');

-- 5. Photos stay hidden until reuse is cleared, and checks stay private.
set local role anon;
select is(
  (select photo_url from public.mps_public where slug = 'returning-mp'),
  null,
  'photo hidden without permission');
reset role;
update public.mps set photo_permission = 'Written permission, Parliamentary Service, 2027-01-10'
  where slug = 'returning-mp';
-- The switch may be on in a local database used for previews; the test sets it.
update public.site_settings set show_mp_photos = false;
set local role anon;
select is(
  (select photo_url from public.mps_public where slug = 'returning-mp'),
  null,
  'photo hidden while the global switch is off');
reset role;
update public.site_settings set show_mp_photos = true;
set local role anon;
select is(
  (select photo_url from public.mps_public where slug = 'returning-mp'),
  'https://www.parliament.nz/media/1/a.jpg',
  'photo shown with permission and the switch on');
select is((select count(*)::int from public.source_checks), 0, 'anon cannot read source checks');
select is((select count(*)::int from public.record_changes), 0, 'anon cannot read the change log');
reset role;

select * from finish();
rollback;
