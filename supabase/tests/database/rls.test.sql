-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(4);

-- Fixtures
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'office@parliament.govt.nz'),
  ('00000000-0000-0000-0000-000000000002', 'outsider@example.com');
insert into public.mps (id, slug, full_name, official_email) values
  ('10000000-0000-0000-0000-000000000001', 'test-mp', 'Test MP', 'test.mp@parliament.govt.nz');
insert into public.mp_identifiers (mp_id, kind, value) values
  ('10000000-0000-0000-0000-000000000001', 'cost_centre', '9999');
insert into public.office_members (user_id, mp_id, role) values
  ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'mp');

-- Answers, invitations and their access rules are tested in disclosure.test.sql.

-- Anonymous users cannot read official email addresses.
set local role anon;
select throws_ok(
  $$select official_email from public.mps$$,
  '42501', null, 'anon cannot read official_email');
select ok(exists(select 1 from public.mps_public where slug = 'test-mp'), 'anon can list MPs via mps_public');
select is((select count(*)::int from public.mp_identifiers), 0, 'anon cannot read MP identifiers');
reset role;

-- A quarter that spans an election is flagged.
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on) values
  ('10000000-0000-0000-0000-000000000001', 54, '2023-10-14', '2026-11-07'),
  ('10000000-0000-0000-0000-000000000001', 55, '2026-11-07', null);
insert into public.releases (id, period_start, period_end, version, xlsx_url, xlsx_sha256) values
  ('30000000-0000-0000-0000-000000000001', '2026-10-01', '2026-12-31', 90, 'https://example.org/q.xlsx', repeat('b', 64));
select ok(
  (select spans_election from public.release_parliaments
   where release_id = '30000000-0000-0000-0000-000000000001'),
  'Oct-Dec 2026 spans the 54th and 55th Parliaments');

select * from finish();
rollback;
