-- Voluntary disclosure: questions, access rules, immutability, status and remainders.
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(59);

-- ---------------------------------------------------------------------------
-- Fixtures. A, D and E are electorate MPs, B is a list MP, C left Parliament.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'mp.a@parliament.govt.nz'),
  ('a0000000-0000-0000-0000-000000000002', 'staff.a@parliament.govt.nz'),
  ('a0000000-0000-0000-0000-000000000003', 'outsider@example.com'),
  ('a0000000-0000-0000-0000-000000000004', 'mp.b@parliament.govt.nz'),
  ('a0000000-0000-0000-0000-000000000005', 'mp.e@parliament.govt.nz');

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

insert into public.office_members (user_id, mp_id, role, email) values
  ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000a', 'mp', 'mp.a@parliament.govt.nz'),
  ('a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-00000000000b', 'mp', 'mp.b@parliament.govt.nz'),
  ('a0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-00000000000e', 'mp', 'mp.e@parliament.govt.nz');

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

-- Send: the round now, and the link tokens are stored hashed.
update public.disclosure_rounds set invited_at = now() where id = 'd0000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now(),
       token_hash = encode(sha256(convert_to('tok-' || substr(mp_id::text, 36, 1), 'UTF8')), 'hex')
 where round_id = 'd0000000-0000-0000-0000-000000000001';

select is((select (deadline_at at time zone 'Pacific/Auckland')::date
             - (invited_at at time zone 'Pacific/Auckland')::date
           from public.disclosure_rounds where id = 'd0000000-0000-0000-0000-000000000001'),
          public.response_days(), 'deadline is the end of day response_days() (21), NZ time');

select throws_ok($$select public.prepare_round('d0000000-0000-0000-0000-000000000001')$$, 'P0001', null,
                 'questions can''t change after sending');

-- ---------------------------------------------------------------------------
-- The invitation link and public reads
-- ---------------------------------------------------------------------------
set local role anon;
select is((select mp_id from public.invitation_for_token('tok-a')),
          'b0000000-0000-0000-0000-00000000000a'::uuid, 'the link opens the right MP without signing in');
select is((select count(*)::int from public.invitation_for_token('wrong')), 0, 'a wrong token opens nothing');
select is((select status from public.invitation_status where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'invited', 'status starts as invited');
select throws_ok($$select token_hash from public.invitations$$, '42501', null, 'the public can''t read token hashes');
select throws_ok($$select public.record_answer('00000000-0000-0000-0000-000000000000', 'answered', 'form', '{}', null)$$,
                 '42501', null, 'the public can''t record answers');
select throws_ok($$select public.submit_answer((select invitation_id from public.invitation_for_token('tok-a')), '{}')$$,
                 '42501', null, 'the link can show but never submit');
reset role;

-- ---------------------------------------------------------------------------
-- Delegation
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$insert into public.office_members (user_id, mp_id, role, email, added_by) values
  ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-00000000000a', 'staff',
   'staff.a@parliament.govt.nz', 'a0000000-0000-0000-0000-000000000001')$$, 'the MP adds a staff member');
select throws_ok($$insert into public.office_members (user_id, mp_id, role, added_by) values
  ('a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-00000000000a', 'mp',
   'a0000000-0000-0000-0000-000000000001')$$, '42501', null, 'the MP can''t add a second MP');
select throws_ok($$update public.office_members set role = 'mp'
   where user_id = 'a0000000-0000-0000-0000-000000000002'$$, '42501', null, 'the MP can''t promote staff');
select throws_ok($$update public.office_members set revoked_at = now()
   where user_id = 'a0000000-0000-0000-0000-000000000001'$$, '42501', null, 'only admin changes the MP''s own access');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok($$insert into public.office_members (user_id, mp_id, role, added_by) values
  ('a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-00000000000a', 'staff',
   'a0000000-0000-0000-0000-000000000002')$$, '42501', null, 'staff can''t add delegates');

-- ---------------------------------------------------------------------------
-- Drafts and the live remainder
-- ---------------------------------------------------------------------------
select lives_ok($$insert into public.answer_drafts (invitation_id, content) values (
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":30000,"purpose":"electorate"}]}}}')$$,
  'staff save a draft');
select is((select not_described_cents from public.draft_remainders(
            (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'))
           where comparison_group = 'travel'), 70000::bigint, 'the draft shows what isn''t described yet');

set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.answer_drafts), 0, 'an outsider can''t read drafts');
select throws_ok($$insert into public.answer_drafts (invitation_id) values (
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000b'))$$,
  '42501', null, 'an outsider can''t write a draft');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'), '{}')$$,
  '42501', null, 'an outsider can''t submit for another MP');

-- ---------------------------------------------------------------------------
-- Submitting, checks and immutability
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"note":"Two committee trips.","family_trips":0,"blocks":{
     "travel":{"entries":[{"amount_cents":60000,"purpose":"select_committee","trips":2,"regions":"Auckland"},
                          {"amount_cents":10000,"purpose":"party","trips":1}]},
     "accommodation_wellington":{"arrangement":"rented"}}}')$$, 'staff submit an answer');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"outlier_reason":"one_off_event"}}}')$$, 'P0001', null,
  'no outlier answer where nothing was flagged');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"ministerial"}]}}}')$$, 'P0001', null,
  'ministerial purpose is only for DIA figures');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},{"amount_cents":1,"purpose":"other"},
    {"amount_cents":1,"purpose":"other"}]}}}')$$, 'P0001', null, 'at most 8 entries a block');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"other"}]}}}')$$, '23514', null,
  'an "other" entry needs a description');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"accommodation_other":{"entries":[]}}}')$$, 'P0001', null, 'no answers about groups that weren''t asked');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"accommodation_wellington":{"entries":[{"amount_cents":1,"purpose":"party"}]}}}')$$, 'P0001', null,
  'Wellington accommodation has no lines');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"accommodation_wellington":{"arrangement":"other"}}}')$$, '23514', null,
  'an "other" arrangement needs a description');
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party","arrangement":"hotel"}]}}}')$$, 'P0001', null,
  'a line''s arrangement is only for other accommodation');
reset role;

select is((select count(*)::int from public.answer_drafts d
            join public.invitations i on i.id = d.invitation_id
            where i.round_id = 'd0000000-0000-0000-0000-000000000001'), 0, 'submitting clears the draft');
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

-- A correction is a new version; the earlier one stays public.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  '{"blocks":{"travel":{"entries":[{"amount_cents":100000,"purpose":"select_committee"}]}}}')$$,
  'a correction is accepted');
set local role anon;
select is((select count(*)::int from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          2, 'both versions are public');
select is((select not_described_cents from public.answer_remainders
            where mp_id = 'b0000000-0000-0000-0000-00000000000a' and comparison_group = 'travel'),
          0::bigint, 'the remainder follows the latest version');

-- Withdrawal
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok($$select public.withdraw_answer(
  (select max(id) from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'), 'x')$$,
  '42501', null, 'an outsider can''t withdraw');
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select lives_ok($$select public.withdraw_answer(
  (select max(id) from public.answers where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
  'Names a third party')$$, 'the office withdraws its answer');
set local role anon;
select is((select status from public.invitation_status where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          'withdrawn', 'a withdrawal shows as withdrawn');
select is((select count(*)::int from public.answer_remainders where mp_id = 'b0000000-0000-0000-0000-00000000000a'),
          0, 'no remainder for a withdrawn answer');

-- Revoked staff lose access at once.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
update public.office_members set revoked_at = now() where user_id = 'a0000000-0000-0000-0000-000000000002';
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000a'), '{}')$$,
  '42501', null, 'removed staff can''t submit');

-- B declines.
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000004","role":"authenticated"}';
select lives_ok($$select public.decline_invitation(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000b'))$$, 'an MP declines');
reset role;

-- ---------------------------------------------------------------------------
-- After the deadline, and when the next round goes out
-- ---------------------------------------------------------------------------
update public.disclosure_rounds set invited_at = now() - interval '30 days'
 where id = 'd0000000-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000005","role":"authenticated"}';
select lives_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000e'), '{}')$$,
  'a late answer is still accepted');
set local role anon;
select is((select array_agg(status order by mp_id) from public.invitation_status
            where round_id = 'd0000000-0000-0000-0000-000000000001'),
          array['withdrawn', 'declined', 'no_response', 'answered_late'],
          'statuses: withdrawn, declined, no response after day 21, answered after the deadline');
reset role;

select throws_ok($$select public.record_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000d'),
  'answered', 'email', '{}', null, null)$$, '23514', null, 'an emailed reply needs its sender check recorded');

insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, invited_at, question_set) values
  ('d0000000-0000-0000-0000-000000000002', 'parliament', '2027-04-01', '2027-06-30',
   'c0000000-0000-0000-0000-000000000002', now(), 1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000005","role":"authenticated"}';
select throws_ok($$select public.submit_answer(
  (select id from public.invitations where mp_id = 'b0000000-0000-0000-0000-00000000000e'
     and round_id = 'd0000000-0000-0000-0000-000000000001'), '{}')$$,
  '42501', null, 'a quarter closes when the next one is sent');
set local role anon;
select is((select count(*)::int from public.invitation_for_token('tok-a')), 0, 'and its links stop working');
reset role;

-- v1: ministers aren't asked about their DIA figures, so there are no executive rounds (ADR-016).
select throws_ok($$insert into public.disclosure_rounds (source, period_start, period_end, release_id)
  values ('executive', '2030-01-01', '2030-03-31', (select id from public.releases limit 1))$$,
  '23514', null, 'no executive rounds in v1');

select * from finish();
rollback;
