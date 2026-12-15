-- Clearing a test round's answers (local testing only); real rounds stay append-only.
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(8);

insert into public.mps (id, slug, full_name, electorate) values
  ('b2000000-0000-0000-0000-000000000001', 'ct-a', 'CT A', 'Ōtaki');
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b2000000-0000-0000-0000-000000000001', 55, '2026-11-07', null, 'sworn_in');
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'ct|air', 'travel_air', 'travel', 'Air travel', true);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c2000000-0000-0000-0000-000000000001', 'parliament', '2026-07-01', '2026-09-30', 92,
   'https://example.org/ct1.xlsx', repeat('e', 64), now()),
  ('c2000000-0000-0000-0000-000000000002', 'parliament', '2032-01-01', '2032-03-31', 93,
   'https://example.org/ct2.xlsx', repeat('f', 64), now());
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select rel::uuid, 'b2000000-0000-0000-0000-000000000001',
       (select id from public.expense_columns where label = 'ct|air'), 70000, 'X', 'x', 1
from (values ('c2000000-0000-0000-0000-000000000001'), ('c2000000-0000-0000-0000-000000000002')) v(rel);

-- Question set 1 (the web form's): these tests are about lines in general.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('d2000000-0000-0000-0000-000000000001', 'parliament', '2026-07-01', '2026-09-30',
   'c2000000-0000-0000-0000-000000000001', 1),
  ('d2000000-0000-0000-0000-000000000002', 'parliament', '2032-01-01', '2032-03-31',
   'c2000000-0000-0000-0000-000000000002', 1);
do $$ begin
  perform public.prepare_round('d2000000-0000-0000-0000-000000000001');
  perform public.prepare_round('d2000000-0000-0000-0000-000000000002');
end $$;
create temp table ct_inv as
select round_id, id from public.invitations
 where round_id in ('d2000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000002');

-- Each round is sent and answered in turn (sending the next quarter closes the last).
do $$
declare
  rnd uuid;
  i record;
begin
  foreach rnd in array array['d2000000-0000-0000-0000-000000000001',
                             'd2000000-0000-0000-0000-000000000002']::uuid[] loop
    update public.disclosure_rounds set invited_at = now() where id = rnd;
    update public.invitations set sent_at = now() where round_id = rnd;
    for i in select * from ct_inv where round_id = rnd loop
      perform public.record_answer(i.id, 'answered', 'email',
        '{"blocks":{"travel":{"entries":[{"amount_cents":70000,"purpose":"electorate"}]}}}', null, 'passed');
      perform public.record_answer(i.id, 'declined', 'email', '{}', null, 'passed');
      insert into public.answer_drafts (invitation_id, content) values (i.id, '{}');
    end loop;
  end loop;
end $$;

select is(public.clear_test_round('d2000000-0000-0000-0000-000000000001'),
          '{"answered": 1, "declined": 1, "drafts": 1}'::jsonb,
          'clearing a test round reports what it removed');
select is((select count(*)::int from public.answers a join ct_inv on ct_inv.id = a.invitation_id
            where ct_inv.round_id = 'd2000000-0000-0000-0000-000000000001'), 0,
          'the test round has no answers left');
select is((select count(*)::int from public.answer_drafts d join ct_inv on ct_inv.id = d.invitation_id
            where ct_inv.round_id = 'd2000000-0000-0000-0000-000000000001'), 0,
          'or drafts');
select is((select count(*)::int from public.answers a join ct_inv on ct_inv.id = a.invitation_id
            where ct_inv.round_id = 'd2000000-0000-0000-0000-000000000002'), 2,
          'other rounds keep their answers');
select throws_ok($$select public.clear_test_round('d2000000-0000-0000-0000-000000000002')$$,
                 '42501', null, 'a real round can''t be cleared');
select throws_ok(format('delete from public.answers where invitation_id = %L',
                   (select id from ct_inv where round_id = 'd2000000-0000-0000-0000-000000000002')),
                 '42501', null, 'answers are still append-only');
select throws_ok($$select set_config('app.clearing_round', 'd2000000-0000-0000-0000-000000000001', true);
                   delete from public.answer_entries$$,
                 '42501', null, 'the setting only covers rows in the round being cleared');
select ok(not has_function_privilege('authenticated', 'public.clear_test_round(uuid)', 'execute'),
          'offices can''t clear anything');

select * from finish();
rollback;
