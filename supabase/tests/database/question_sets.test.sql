-- Question sets: set 2 rows by kind of cost and its types of work (ADR-020, change of
-- 13 December 2026).
-- Run with: pnpm db:test
begin;
select plan(9);

insert into public.mps (id, slug, full_name, electorate) values
  ('b2000000-0000-0000-0000-00000000000f', 'rl-f', 'RL F', 'Ōtaki'),
  ('b2000000-0000-0000-0000-00000000000a', 'rl-g', 'RL G', null),
  ('b2000000-0000-0000-0000-00000000000b', 'rl-h', 'RL H', null);
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b2000000-0000-0000-0000-00000000000f', 55, '2026-11-07', null, 'sworn_in'),
  ('b2000000-0000-0000-0000-00000000000a', 55, '2026-11-07', null, 'sworn_in'),
  ('b2000000-0000-0000-0000-00000000000b', 55, '2026-11-07', null, 'sworn_in');

-- Keys as in config/expense-columns.json; labels made up so they can't clash with a local
-- database's own columns.
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'rl|domestic', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('parliament', 'rl|international', 'travel_international', 'travel', 'International travel', true),
  ('parliament', 'rl|vip', 'vip_transport', 'travel', 'VIP transport', true),
  ('parliament', 'rl|air', 'travel_air', 'travel', 'Air travel', true),
  ('parliament', 'rl|ip', 'inter_parliamentary', 'reported_separately', 'Inter-parliamentary', false);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c2000000-0000-0000-0000-000000000001', 'parliament', '2032-01-01', '2032-03-31', 91,
   'https://example.org/rl.xlsx', repeat('e', 64), now());

insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c2000000-0000-0000-0000-000000000001', m::uuid,
       (select id from public.expense_columns where label = l), amt, 'X', 'x', 1
from (values
  ('b2000000-0000-0000-0000-00000000000f', 'rl|domestic', 30000),
  ('b2000000-0000-0000-0000-00000000000f', 'rl|vip', 5000),
  ('b2000000-0000-0000-0000-00000000000f', 'rl|international', 200000),
  ('b2000000-0000-0000-0000-00000000000f', 'rl|ip', 400000),
  ('b2000000-0000-0000-0000-00000000000a', 'rl|ip', 100000),
  ('b2000000-0000-0000-0000-00000000000b', 'rl|air', 70000)
) v(m, l, amt);
-- New rounds use question set 2.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id) values
  ('d2000000-0000-0000-0000-000000000001', 'parliament', '2032-01-01', '2032-03-31',
   'c2000000-0000-0000-0000-000000000001');
select is((select question_set from public.disclosure_rounds
            where id = 'd2000000-0000-0000-0000-000000000001'), 2::smallint, 'new rounds use set 2');
do $$ begin perform public.prepare_round('d2000000-0000-0000-0000-000000000001'); end $$;
update public.disclosure_rounds set invited_at = now() where id = 'd2000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'd2000000-0000-0000-0000-000000000001';
select throws_ok($$update public.disclosure_rounds set question_set = 1
                    where id = 'd2000000-0000-0000-0000-000000000001'$$,
  'P0001', null, 'the set can''t change once invitations are out');

create temp table f as select i.id from public.invitations i
 where i.round_id = 'd2000000-0000-0000-0000-000000000001'
   and i.mp_id = 'b2000000-0000-0000-0000-00000000000f';
-- domestic 30000, international 200000
select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[
     {"amount_cents":20000,"purpose":"travel_home","row_kind":"scheduled","trips":4,"part":"domestic"},
     {"amount_cents":5000,"purpose":"personal","row_kind":"scheduled","part":"domestic"},
     {"amount_cents":5000,"purpose":"electorate","row_kind":"own_car","part":"domestic"},
     {"amount_cents":1000,"refund":true,"part":"domestic"},
     {"amount_cents":200000,"purpose":"portfolio","row_kind":"trip","part":"international","detail":"Trade talks"}]}}}', null, 'passed')$$,
  (select id from f)), 'rows by kind of cost are accepted');
select is((select array_agg(row_kind::text order by position) from public.answer_entries e
            join public.answers a on a.id = e.answer_id join f on f.id = a.invitation_id),
  array['scheduled', 'scheduled', 'own_car', null, 'trip'], 'each row keeps its kind of cost');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"electorate","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', 'each expense row says its kind of cost', 'an expense needs its row');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"electorate","row_kind":"trip","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'a row belongs under its own figure');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"select_committee","row_kind":"scheduled","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'set 1''s types of work aren''t offered in set 2');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"personal","row_kind":"taxi_rental","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), '23514', null, 'personal is only for scheduled travel');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"travel_home","row_kind":"trip","part":"international","detail":"x"}]}}}', null, 'passed')$$,
  (select id from f)), '23514', null, 'travel home isn''t an international trip');
select * from finish();
rollback;
