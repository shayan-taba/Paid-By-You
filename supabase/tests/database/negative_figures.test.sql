-- Negative figures (refunds and adjustments) aren't asked about, and are listed as what
-- they are rather than as nil.
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(12);

insert into public.mps (id, slug, full_name, electorate) values
  ('b4000000-0000-0000-0000-000000000001', 'nf-a', 'NF A', 'Ōtaki');
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b4000000-0000-0000-0000-000000000001', 55, '2026-11-07', null, 'sworn_in');
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'nf|domestic', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('parliament', 'nf|international', 'travel_international', 'travel', 'International travel', true),
  ('parliament', 'nf|wellington', 'accommodation_wellington', 'accommodation_wellington', 'Wellington accommodation', true),
  ('parliament', 'nf|ip', 'inter_parliamentary', 'reported_separately', 'Inter-parliamentary', false);
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c4000000-0000-0000-0000-000000000001', 'parliament', '2034-01-01', '2034-03-31', 94,
   'https://example.org/nf.xlsx', repeat('c', 64), now());
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c4000000-0000-0000-0000-000000000001', 'b4000000-0000-0000-0000-000000000001',
       (select id from public.expense_columns where label = l), amt, 'X', 'x', 1
from (values ('nf|domestic', -200000), ('nf|international', 500000),
             ('nf|wellington', -1980000), ('nf|ip', -50000)) v(l, amt);
-- Question set 1 (the web form's): these tests are about lines in general.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('d4000000-0000-0000-0000-000000000001', 'parliament', '2034-01-01', '2034-03-31',
   'c4000000-0000-0000-0000-000000000001', 1);
do $$ begin perform public.prepare_round('d4000000-0000-0000-0000-000000000001'); end $$;

update public.disclosure_rounds set invited_at = now() where id = 'd4000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'd4000000-0000-0000-0000-000000000001';

create temp table nf as select id from public.invitations
 where round_id = 'd4000000-0000-0000-0000-000000000001';

select is((select count(*)::int from nf), 1, 'an MP with a figure above zero is still asked');
select is((select array_agg(comparison_group::text) from public.disclosure_blocks
            where invitation_id = (select id from nf)), array['travel'],
          'a negative figure isn''t asked about');
select is((select official_cents from public.disclosure_blocks
            where invitation_id = (select id from nf)), 300000::bigint,
          'travel is the net figure, as published');
select is((select array_agg(part || '=' || official_cents order by part) from public.disclosure_block_parts
            where invitation_id = (select id from nf)),
          array['domestic=-200000', 'international=500000'],
          'a negative part is kept, to show');
select is((select array_agg(comparison_group::text || '=' || official_cents)
             from public.invitation_adjustments where invitation_id = (select id from nf)),
          array['accommodation_wellington=-1980000'],
          'the negative Wellington figure is listed; inter-parliamentary isn''t asked about either way');
select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":500000,"purpose":"party","part":"international"}]}}}', null, 'passed')$$,
  (select id from nf)), 'an answer to the positive part records');

select is((select array[described_cents, not_described_cents, described_over_cents]::bigint[]
             from public.answer_remainders where invitation_id = (select id from nf)),
          array[500000, 0, 0]::bigint[],
          'a negative part never counts as lines over the figure');

select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from nf)), 'P0001', null, 'a negative part takes no lines');

select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":500000,"purpose":"party","part":"international"}]}},
    "refunds":[{"group":"accommodation_wellington","note":"Repaid after moving out in February."},
               {"group":"travel","part":"domestic","note":"A cancelled booking was refunded."}]}', null, 'passed')$$,
  (select id from nf)), 'refund notes record for negative figures');
select is((select array_agg(comparison_group::text || coalesce(':' || part, '') order by comparison_group::text, part)
             from public.answer_refund_notes n join public.answers a on a.id = n.answer_id
            where a.invitation_id = (select id from nf)),
          array['accommodation_wellington', 'travel:domestic'],
          'one note each');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"refunds":[{"group":"accommodation_other","note":"x"}]}', null, 'passed')$$,
  (select id from nf)), 'P0001', null, 'only a figure below zero takes a refund note');
select is((select array[described_cents, not_described_cents, described_over_cents]::bigint[]
             from public.answer_remainders where invitation_id = (select id from nf)),
          array[500000, 0, 0]::bigint[],
          'refund notes don''t change what''s explained');

select * from finish();
rollback;
