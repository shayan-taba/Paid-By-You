-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(7);

insert into public.question_sets (version, questions) values (1, '{}') on conflict do nothing;

-- Fixtures
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'office@parliament.govt.nz'),
  ('00000000-0000-0000-0000-000000000002', 'outsider@example.com');
insert into public.mps (id, slug, full_name, official_email) values
  ('10000000-0000-0000-0000-000000000001', 'test-mp', 'Test MP', 'test.mp@parliament.govt.nz');
insert into public.office_members (user_id, mp_id, role) values
  ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'mp');
insert into public.quarters (id, question_set_version) values ('2027Q1', 1);
insert into public.published_answers (mp_id, quarter_id, question_set_version, answers, answers_sha256, submitted_at)
  values ('10000000-0000-0000-0000-000000000001', '2027Q1', 1, '{"q5":"hello"}', repeat('a', 64), now());

-- 1. Published answers cannot be changed, even by the table owner.
select throws_ok(
  $$update public.published_answers set answers = '{}'::jsonb$$,
  '42501', null, 'published answers are append-only (update)');
select throws_ok(
  $$delete from public.published_answers$$,
  '42501', null, 'published answers are append-only (delete)');

-- 2. Anonymous users cannot read official email addresses.
set local role anon;
select throws_ok(
  $$select official_email from public.mps$$,
  '42501', null, 'anon cannot read official_email');
select ok(exists(select 1 from public.mps_public where slug = 'test-mp'), 'anon can list MPs via mps_public');
select ok(exists(select 1 from public.published_answers), 'anon can read published answers');
reset role;

-- 3. An outsider cannot create a submission for an MP they do not belong to.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$insert into public.submissions (mp_id, quarter_id, question_set_version)
    values ('10000000-0000-0000-0000-000000000001', '2027Q1', 1)$$,
  '42501', null, 'outsider cannot submit for another MP');
reset role;

-- 4. The MP's own office can.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$insert into public.submissions (mp_id, quarter_id, question_set_version)
    values ('10000000-0000-0000-0000-000000000001', '2027Q1', 1)$$,
  'office member can start a submission');
reset role;

select * from finish();
rollback;
