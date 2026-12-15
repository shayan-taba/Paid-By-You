-- Voluntary disclosure: questions, access rules, immutability, status and remainders.
-- Answers come by email and are recorded with the server key (ADR-003); email_answers.test.sql
-- covers senders, messages, withdraw links and what the public can't see.
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(50);

-- ---------------------------------------------------------------------------
-- Fixtures. A, D and E are electorate MPs, B is a list MP, C left Parliament.
-- ---------------------------------------------------------------------------
insert into public.mps (id, slug, full_name, electorate) values
  ('b0000000-0000-0000-0000-00000000000a', 'mp-a', 'MP A', 'Ōtaki'),
  ('b0000000-0000-0000-0000-00000000000b', 'mp-b', 'MP B', null),
  ('b0000000-0000-0000-0000-00000000000c', 'mp-c', 'MP C', 'Former'),
  ('b0000000-0000-0000-0000-00000000000d', 'mp-d', 'MP D', 'Far North'),
  ('b0000000-0000-0000-0000-00000000000e', 'mp-e', 'MP E', 'Hutt South');

insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b0000000-0000-0000-0000-00000000000a', 55, '2026-11-07', null, 'sworn_in'),
  ('b0000000-0000-0000-0000-00000000000b', 55, '2026-11-07', null, 'sworn_in'),
  ('b0000000-0000-0000-0000-00000000000c', 54, '2023-10-14', '2026-11-07', 'ended'),
  ('b0000000-0000-0000-0000-00000000000d', 55, '2026-11-07', null, 'sworn_in'),
  ('b0000000-0000-0000-0000-00000000000e', 55, '2026-11-07', null, 'sworn_in');

insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 't|air', 't_air', 'travel', 'Air travel', true),
  ('parliament', 't|wgtn', 't_wgtn', 'accommodation_wellington', 'Wellington accommodation', true),
  ('parliament', 't|total', 't_total', 'total', 'Grand total', false);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c0000000-0000-0000-0000-000000000001', 'parliament', '2027-01-01', '2027-03-31', 90,
   'https://example.org/q1.xlsx', repeat('a', 64), now()),
  ('c0000000-0000-0000-0000-000000000002', 'parliament', '2027-04-01', '2027-06-30', 90,
   'https://example.org/q2.xlsx', repeat('b', 64), now()),
  ('c0000000-0000-0000-0000-000000000003', 'parliament', '2027-07-01', '2027-09-30', 90,
   'https://example.org/q3.xlsx', repeat('c', 64), null);

insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c0000000-0000-0000-0000-000000000001', m::uuid, (select id from public.expense_columns where key = k), amt, 'X', 'x', 1
from (values
  ('b0000000-0000-0000-0000-00000000000a', 't_air', 100000),
  ('b0000000-0000-0000-0000-00000000000a', 't_wgtn', 50000),
  ('b0000000-0000-0000-0000-00000000000a', 't_total', 150000),
  ('b0000000-0000-0000-0000-00000000000b', 't_air', 20000),
  ('b0000000-0000-0000-0000-00000000000c', 't_air', 50000),
  ('b0000000-0000-0000-0000-00000000000d', 't_air', 900000),
  ('b0000000-0000-0000-0000-00000000000e', 't_air', 100000)
) v(m, k, amt);
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c0000000-0000-0000-0000-000000000002', m::uuid, (select id from public.expense_columns where key = 't_air'), 1000, 'X', 'x', 1
from (values ('b0000000-0000-0000-0000-00000000000a')) v(m);

-- Question set 1: the web form's, which these answers use.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('d0000000-0000-0000-0000-000000000001', 'parliament', '2027-01-01', '2027-03-31',
   'c0000000-0000-0000-0000-000000000001', 1);

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
select ok(public.prepare_round('d0000000-0000-0000-0000-000000000001') > 0, 'prepare_round makes blocks');

select is((select count(*)::int from public.invitations where round_id = 'd0000000-0000-0000-0000-000000000001'),
          4, 'only the 4 sitting MPs are invited');
select is((select count(*)::int from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000c'),
          0, 'a former MP is not invited');
select is((select array_agg(comparison_group::text order by comparison_group::text) from public.disclosure_blocks b
             join public.invitations i on i.id = b.invitation_id
            where i.mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          array['accommodation_wellington', 'travel'], 'one block per group with spending, never the total');
-- Fewer than 10 comparable MPs, so no flag (ADR-019). figure_comparisons.test.sql covers flags.
select ok(not (select b.outlier from public.disclosure_blocks b join public.invitations i on i.id = b.invitation_id
                where i.mp_id = 'b0000000-0000-0000-0000-00000000000d' and b.comparison_group = 'travel'),
          'a small peer group raises no flag');
select ok(not (select b.outlier from public.disclosure_blocks b join public.invitations i on i.id = b.invitation_id
                where i.mp_id = 'b0000000-0000-0000-0000-00000000000a' and b.comparison_group = 'travel'),
          'an ordinary figure is not flagged');

select throws_ok($$update public.disclosure_blocks set official_cents = 1$$, '42501', null,
                 'blocks are append-only');

-- Before sending, the public sees nothing.
set local role anon;
-- Scoped to this test's round, since a local database may hold real or test rounds already sent.
select is((select count(*)::int from public.disclosure_rounds
            where id = 'd0000000-0000-0000-0000-000000000001'), 0, 'an unsent round is hidden');
select is((select count(*)::int from public.disclosure_blocks b
            join public.invitations i on i.id = b.invitation_id
            where i.round_id = 'd0000000-0000-0000-0000-000000000001'), 0,
          'blocks of unsent invitations are hidden');
reset role;

-- Send.
update public.disclosure_rounds set invited_at = now() where id = 'd0000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now()
 where round_id = 'd0000000-0000-0000-0000-000000000001';

select is((select (deadline_at at time zone 'Pacific/Auckland')::date
             - (invited_at at time zone 'Pacific/Auckland')::date
           from public.disclosure_rounds where id = 'd0000000-0000-0000-0000-000000000001'),
          public.response_days(), 'deadline is the end of day response_days() (21), NZ time');

select throws_ok($$select public.prepare_round('d0000000-0000-0000-0000-000000000001')$$, 'P0001', null,
                 'questions can''t change after sending');

-- An answer for an MP in the first round, as the bot records it after the sender check.
create function pg_temp.answer(slug text, payload jsonb, kind public.answer_kind default 'answered',
                               rnd uuid default 'd0000000-0000-0000-0000-000000000001')
returns bigint language sql as $f$
  select public.record_answer(
    (select i.id from public.invitations i join public.mps m on m.id = i.mp_id
      where m.slug = $1 and i.round_id = $4), $3, 'email', $2, null, 'passed');
$f$;

-- ---------------------------------------------------------------------------
-- Public reads, and what the public can't do
-- ---------------------------------------------------------------------------
set local role anon;
select is((select status from public.invitation_status where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'invited', 'status starts as invited');
select throws_ok($$select token_hash from public.invitations$$, '42501', null, 'the public can''t read token hashes');
select throws_ok($$select public.record_answer('00000000-0000-0000-0000-000000000000', 'answered', 'form', '{}', null)$$,
                 '42501', null, 'the public can''t record answers');
select throws_ok($$select public.invitation_for_token('x')$$, '42501', null, 'invitation links are retired');
reset role;
set local role authenticated;
select throws_ok($$select public.submit_answer('00000000-0000-0000-0000-000000000000', '{}')$$,
                 '42501', null, 'office sign-in is retired: no submitting');
select throws_ok($$select count(*) from public.answer_drafts$$, '42501', null, 'and no drafts');
reset role;

-- ---------------------------------------------------------------------------
-- Answering, checks and immutability
-- ---------------------------------------------------------------------------
select lives_ok($$select pg_temp.answer('mp-a',
  '{"note":"Two committee trips.","family_trips":0,"blocks":{
     "travel":{"entries":[{"amount_cents":60000,"purpose":"select_committee","trips":2,"regions":"Auckland"},
                          {"amount_cents":10000,"purpose":"party","trips":1}]},
     "accommodation_wellington":{"arrangement":"rented"}}}')$$, 'an answer is recorded');
select throws_ok($$select pg_temp.answer('mp-a', '{"blocks":{"travel":{"outlier_reason":"one_off_event"}}}')$$,
  'P0001', null, 'no outlier answer where nothing was flagged');
select throws_ok($$select pg_temp.answer('mp-a', '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"ministerial"}]}}}')$$,
  'P0001', null, 'ministerial purpose is only for DIA figures');
select throws_ok($$select pg_temp.answer('mp-a',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"}]}}}')$$, 'P0001', null, 'at most 8 entries a block');
select throws_ok($$select pg_temp.answer('mp-a', '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"other"}]}}}')$$,
  '23514', null, 'an "other" entry needs a description');
select throws_ok($$select pg_temp.answer('mp-a', '{"blocks":{"accommodation_other":{"entries":[]}}}')$$,
  'P0001', null, 'no answers about groups that weren''t asked');
select throws_ok($$select pg_temp.answer('mp-a',
  '{"blocks":{"accommodation_wellington":{"entries":[{"amount_cents":1,"purpose":"party"}]}}}')$$,
  'P0001', null, 'Wellington accommodation has no lines');
select throws_ok($$select pg_temp.answer('mp-a', '{"blocks":{"accommodation_wellington":{"arrangement":"other"}}}')$$,
  '23514', null, 'an "other" arrangement needs a description');
select throws_ok($$select pg_temp.answer('mp-a',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party","arrangement":"hotel"}]}}}')$$,
  'P0001', null, 'a line''s arrangement is only for other accommodation');

select throws_ok($$update public.answers set note = 'changed'$$, '42501', null, 'answers are append-only (update)');
select throws_ok($$delete from public.answer_entries$$, '42501', null, 'entries are append-only (delete)');

set local role anon;
select is((select status from public.invitation_status where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'answered', 'status is answered at once');
select is((select not_described_cents from public.answer_remainders
            where mp_id = 'b0000000-0000-0000-0000-00000000000a' and comparison_group = 'travel'),
          30000::bigint, 'travel: $300 not described');
select is((select not_described_cents from public.answer_remainder_totals
            where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          30000::bigint, 'quarter: $300 not described in total');
select is((select not_described_cents from public.answer_remainders
            where mp_id = 'b0000000-0000-0000-0000-00000000000a'
              and comparison_group = 'accommodation_wellington'),
          0::bigint, 'Wellington: described once the arrangement is given');
select throws_ok($$select submitted_by from public.answers$$, '42501', null, 'the public can''t see who submitted');
reset role;

-- A correction is a new version; only the latest is public (ADR-005).
select lives_ok($$select pg_temp.answer('mp-a',
  '{"blocks":{"travel":{"entries":[{"amount_cents":100000,"purpose":"select_committee"}]}}}')$$,
  'a correction is accepted');
set local role anon;
select is((select array_agg(version) from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          array[2], 'only the latest version is public');
select is((select count(*)::int from public.answer_entries e
            join public.answers a on a.id = e.answer_id
           where a.mp_id = 'b0000000-0000-0000-0000-00000000000a'), 1,
          'and only its entries');
select is((select not_described_cents from public.answer_remainders
            where mp_id = 'b0000000-0000-0000-0000-00000000000a' and comparison_group = 'travel'),
          0::bigint, 'the remainder follows the latest version');
reset role;
select is((select count(*)::int from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          2, 'the earlier version is kept privately');

-- Withdrawal by the site, with its reason category (ADR-010).
select throws_ok($$select public.withdraw_answer(
  (select max(id) from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'), 'site')$$,
  'P0001', null, 'a site withdrawal needs its reason category');
select lives_ok($$select public.withdraw_answer(
  (select max(id) from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'), 'site',
  'Names a third party', 'third_party_privacy')$$, 'the site withdraws an answer');
set local role anon;
select is((select status from public.invitation_status where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'withdrawn_by_site', 'a site withdrawal shows as withdrawn by the site');
select is((select withdrawn_note || ' / ' || site_reason from public.invitation_status
            where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'Names a third party / third_party_privacy', 'with its note and category');
select is((select count(*)::int from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          0, 'a withdrawn answer isn''t public');
select is((select count(*)::int from public.answer_remainders where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          0, 'no remainder for a withdrawn answer');
reset role;

-- B declines.
select lives_ok($$select pg_temp.answer('mp-b', '{}', 'declined')$$, 'an MP declines');

-- ---------------------------------------------------------------------------
-- After the deadline, and when the next round goes out
-- ---------------------------------------------------------------------------
update public.disclosure_rounds set invited_at = now() - interval '30 days'
 where id = 'd0000000-0000-0000-0000-000000000001';

select lives_ok($$select pg_temp.answer('mp-e', '{}')$$, 'a late answer is still accepted');
set local role anon;
select is((select array_agg(status order by mp_id) from public.invitation_status
            where round_id = 'd0000000-0000-0000-0000-000000000001'),
          array['withdrawn_by_site', 'declined', 'no_response', 'answered_late'],
          'statuses: withdrawn by the site, declined, no response after day 21, answered after the deadline');
reset role;

select throws_ok($$select public.record_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000d'),
  'answered', 'email', '{}', null, null)$$, '23514', null, 'an emailed reply needs its sender check recorded');

insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, invited_at, question_set) values
  ('d0000000-0000-0000-0000-000000000002', 'parliament', '2027-04-01', '2027-06-30',
   'c0000000-0000-0000-0000-000000000002', now(), 1);
select throws_ok($$select pg_temp.answer('mp-e', '{}')$$,
  '42501', null, 'a quarter closes when the next one is sent');

-- v1: ministers aren't asked about their DIA figures, so there are no executive rounds (ADR-016).
select throws_ok($$insert into public.disclosure_rounds (source, period_start, period_end, release_id)
  values ('executive', '2030-01-01', '2030-03-31', (select id from public.releases limit 1))$$,
  '23514', null, 'no executive rounds in v1');

select * from finish();
rollback;
