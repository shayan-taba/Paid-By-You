-- Refund lines: typed as positive amounts, counted against the figure (ADR-017, change of
-- 11 December 2026).
-- Run with: pnpm db:test
begin;
select plan(5);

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

-- Question set 1 (the web form's): these tests are about lines in general.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('d2000000-0000-0000-0000-000000000001', 'parliament', '2032-01-01', '2032-03-31',
   'c2000000-0000-0000-0000-000000000001', 1);
do $$ begin perform public.prepare_round('d2000000-0000-0000-0000-000000000001'); end $$;
update public.disclosure_rounds set invited_at = now() where id = 'd2000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'd2000000-0000-0000-0000-000000000001';

create temp table inv as
select i.id, i.mp_id from public.invitations i where i.round_id = 'd2000000-0000-0000-0000-000000000001';
create temp table f as select id from inv where mp_id = 'b2000000-0000-0000-0000-00000000000f';
-- domestic 35000, international 200000
select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[
     {"amount_cents":30000,"purpose":"party","part":"domestic"},
     {"amount_cents":5000,"refund":true,"part":"domestic","detail":"Flight refunded"},
     {"amount_cents":250000,"purpose":"party","part":"international"},
     {"amount_cents":10000,"refund":true,"purpose":"party","part":"international"}]}}}', null, 'passed')$$,
  (select id from f)), 'expenses and refunds are accepted');
select is((select array_agg(described_cents||'/'||not_described_cents||'/'||described_over_cents) from public.answer_remainders r join f on f.id = r.invitation_id where comparison_group='travel'),
  array['265000/10000/40000'], 'net: domestic 25000 of 35000, international 240000 of 200000');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'an expense needs a type of work');
select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100,"purpose":"party","part":"domestic"},{"amount_cents":9999,"refund":true,"part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'refunds larger than expenses are accepted');
select is((select described_cents||'/'||not_described_cents from public.answer_remainders r join f on f.id = r.invitation_id where comparison_group='travel'),
  '0/235000', 'net never goes below zero');
select * from finish();
rollback;
