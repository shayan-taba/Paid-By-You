-- Answers by email (v2 Phase 2): allowed senders, stored messages, publishing once, the
-- current answer only in public, withdrawals and withdraw links, and purging (ADR-003,
-- ADR-005, ADR-006, ADR-010).
-- Run with: pnpm db:test
begin;
select plan(47);

do $$ begin perform public.sync_official_senders(); end $$;

insert into public.mps (id, slug, full_name, electorate, official_email) values
  ('b5000000-0000-0000-0000-00000000000a', 'em-a', 'EM A', 'Ōtaki', 'EM.A@Parliament.govt.nz'),
  ('b5000000-0000-0000-0000-00000000000b', 'em-b', 'EM B', null, 'em.b@parliament.govt.nz'),
  ('b5000000-0000-0000-0000-00000000000c', 'em-c', 'EM C', null, 'em.c@gmail.example');
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b5000000-0000-0000-0000-00000000000a', 55, '2026-11-07', null, 'sworn_in'),
  ('b5000000-0000-0000-0000-00000000000b', 55, '2026-11-07', null, 'sworn_in'),
  ('b5000000-0000-0000-0000-00000000000c', 55, '2026-11-07', null, 'sworn_in');

insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'em|air', 'em_air', 'travel', 'Air travel', true);
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c5000000-0000-0000-0000-000000000001', 'parliament', '2033-01-01', '2033-03-31', 95,
   'https://example.org/em1.xlsx', repeat('5', 64), now()),
  ('c5000000-0000-0000-0000-000000000002', 'parliament', '2033-04-01', '2033-06-30', 95,
   'https://example.org/em2.xlsx', repeat('6', 64), now());
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c5000000-0000-0000-0000-000000000001', m::uuid,
       (select id from public.expense_columns where key = 'em_air'), 50000, 'X', 'x', 1
from (values ('b5000000-0000-0000-0000-00000000000a'), ('b5000000-0000-0000-0000-00000000000b')) v(m);

insert into public.disclosure_rounds (id, source, period_start, period_end, release_id) values
  ('d5000000-0000-0000-0000-000000000001', 'parliament', '2033-01-01', '2033-03-31',
   'c5000000-0000-0000-0000-000000000001');
do $$ begin perform public.prepare_round('d5000000-0000-0000-0000-000000000001'); end $$;
update public.disclosure_rounds set invited_at = now() where id = 'd5000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'd5000000-0000-0000-0000-000000000001';

create temp table inv as
select m.slug, i.id from public.invitations i join public.mps m on m.id = i.mp_id
 where i.round_id = 'd5000000-0000-0000-0000-000000000001';
grant select on inv to anon;

-- A message as the bot stores it, already checked against the MP (ADR-003).
create function pg_temp.msg(raw text, sender text, mp uuid, ok boolean default true)
returns bigint language plpgsql as $f$
declare got bigint;
begin
  select message into got from public.store_inbound_message(raw, '<' || md5(raw) || '@x>', sender,
    'answers@paidbyyou.nz', 'Re: your figures', '{"dmarc":"pass"}');
  update public.inbound_messages set sender_ok = ok, sender_mp = mp where inbound_messages.id = got;
  return got;
end;
$f$;

-- ---------------------------------------------------------------------------
-- Allowed senders
-- ---------------------------------------------------------------------------
-- A database with seed data has other MPs' addresses: sync those first, so only these count.
select is((public.sync_official_senders() - 'skipped') || jsonb_build_object(
             'em_c', exists (select 1 from public.allowed_senders
                              where mp_id = 'b5000000-0000-0000-0000-00000000000c')),
          '{"added": 2, "removed": 0, "em_c": false}'::jsonb,
          'official addresses come from the MP list; only parliament.govt.nz');
select is(public.sender_kind_for('  Em.A@PARLIAMENT.govt.nz ', 'b5000000-0000-0000-0000-00000000000a'),
          'official'::public.sender_kind, 'addresses match exactly, ignoring case');
select is(public.sender_kind_for('em.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000b'),
          null, 'an MP''s address can''t answer for another MP');
select is(public.sender_kind_for('em.a@parliament.govt.nz.evil.example', 'b5000000-0000-0000-0000-00000000000a'),
          null, 'a lookalike address is not allowed');

select ok(public.add_staff('b5000000-0000-0000-0000-00000000000a', 'Staff.A@parliament.govt.nz',
                           'em.a@parliament.govt.nz'), 'the MP adds a staff address');
select is(public.sender_kind_for('staff.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000a'),
          'staff'::public.sender_kind, 'staff can then answer');
select throws_ok($$select public.add_staff('b5000000-0000-0000-0000-00000000000a', 'two@parliament.govt.nz',
                                           'staff.a@parliament.govt.nz')$$,
                 '42501', null, 'staff can''t add staff');
select throws_ok($$select public.add_staff('b5000000-0000-0000-0000-00000000000a', 'two@parliament.govt.nz',
                                           'em.b@parliament.govt.nz')$$,
                 '42501', null, 'another MP can''t add staff');
select throws_ok($$select public.remove_staff('b5000000-0000-0000-0000-00000000000a', 'staff.a@parliament.govt.nz',
                                              'em.b@parliament.govt.nz')$$,
                 '42501', null, 'another MP can''t remove staff');
select throws_ok($$select public.add_staff('b5000000-0000-0000-0000-00000000000a', 'x@gmail.example',
                                           'em.a@parliament.govt.nz')$$,
                 'P0001', null, 'staff addresses must be on parliament.govt.nz');
select ok(not public.add_staff('b5000000-0000-0000-0000-00000000000a', 'staff.a@parliament.govt.nz',
                               'em.a@parliament.govt.nz'), 'adding twice changes nothing');
select throws_ok($$update public.allowed_senders set address = 'z@parliament.govt.nz'
                    where address = 'staff.a@parliament.govt.nz'$$,
                 '42501', null, 'an allowed sender can only be removed');

-- ---------------------------------------------------------------------------
-- Messages: stored once, published once
-- ---------------------------------------------------------------------------
create temp table m1 as select * from public.store_inbound_message('raw one', '<one@x>',
  'Staff.A@parliament.govt.nz', 'answers@paidbyyou.nz', 'Re', '{"dmarc":"pass"}');
select ok(not (select duplicate from m1), 'a new message is stored');
select is((select duplicate from public.store_inbound_message('raw one', null, 'a', 'b', 'c', '{}')),
          true, 'the same message again is a duplicate');
select is((select message from public.store_inbound_message('raw one, resent', '<one@x>', 'a', 'b', 'c', '{}')),
          (select message from m1), 'so is one with the same Message-ID');
select is((select from_address from public.inbound_messages where id = (select message from m1)),
          'staff.a@parliament.govt.nz', 'the sender is kept in lower case');
select throws_ok($$update public.inbound_messages set raw = 'changed' where id = (select message from m1)$$,
                 '42501', null, 'a stored message can''t be changed');

update public.inbound_messages set sender_ok = false, sender_mp = 'b5000000-0000-0000-0000-00000000000a'
 where id = (select message from m1);
select throws_ok($$select public.record_answer((select id from inv where slug = 'em-a'), 'answered', 'email',
                   '{}', null, null, (select message from m1))$$,
                 '42501', null, 'a message that failed the sender check publishes nothing');
update public.inbound_messages set sender_ok = true where id = (select message from m1);
select throws_ok($$select public.record_answer((select id from inv where slug = 'em-b'), 'answered', 'email',
                   '{}', null, null, (select message from m1))$$,
                 '42501', null, 'a message can''t answer for an MP its sender isn''t allowed for');

create temp table a1 as select public.record_answer((select id from inv where slug = 'em-a'), 'answered',
  'email', '{"note":"First."}', null, null, (select message from m1)) as id;
select is((select outcome::text || '/' || action from public.inbound_messages where id = (select message from m1)),
          'accepted/explain', 'the message is marked accepted');
select is((select sender_check from public.answers where id = (select id from a1)), 'passed',
          'the answer records the sender check');
select throws_ok($$select public.record_answer((select id from inv where slug = 'em-a'), 'answered', 'email',
                   '{}', null, null, (select message from m1))$$,
                 '23505', null, 'a retried message can''t publish twice');

-- ---------------------------------------------------------------------------
-- The public sees only the current answer, never messages or senders
-- ---------------------------------------------------------------------------
create temp table a2 as select public.record_answer((select id from inv where slug = 'em-a'), 'answered',
  'email', '{"note":"Second."}', null, null,
  pg_temp.msg('raw two', 'em.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000a')) as id;
grant select on a1, a2 to anon;

set local role anon;
select is((select array_agg(note) from public.answers where invitation_id = (select id from inv where slug = 'em-a')),
          array['Second.'], 'the public sees only the current version');
select is((select count(*)::int from public.current_answers
            where invitation_id = (select id from inv where slug = 'em-a')), 1, 'current_answers has one row');
select throws_ok($$select count(*) from public.inbound_messages$$, '42501', null, 'the public can''t read messages');
select throws_ok($$select count(*) from public.allowed_senders$$, '42501', null, 'or senders');
select throws_ok($$select count(*) from public.withdraw_links$$, '42501', null, 'or withdraw links');
select throws_ok($$select inbound_message_id from public.answers$$, '42501', null,
                 'or which message an answer came from');
select throws_ok($$select public.store_inbound_message('x', null, 'a', 'b', 'c', '{}')$$, '42501', null,
                 'the public can''t store messages');
select throws_ok($$select public.add_staff('b5000000-0000-0000-0000-00000000000a', 'p@parliament.govt.nz')$$,
                 '42501', null, 'or change staff');
select throws_ok($$select public.withdraw_answer((select id from a2), 'site', null, 'legal')$$, '42501', null,
                 'or withdraw');
reset role;

-- ---------------------------------------------------------------------------
-- Withdraw-only links and withdrawals by the office
-- ---------------------------------------------------------------------------
select throws_ok($$select public.create_withdraw_link((select id from a1))$$, 'P0001', null,
                 'links are only for the current answer');
create temp table link as select public.create_withdraw_link((select id from a2)) as token;
select is((select answer_id from public.withdraw_link_answer((select token from link))), (select id from a2),
          'opening the link shows the answer and changes nothing');
select is((select status from public.invitation_status where invitation_id = (select id from inv where slug = 'em-a')),
          'answered', 'still answered after opening the link');
select is((select count(*)::int from public.withdraw_link_answer('wrong')), 0, 'a wrong token opens nothing');
select lives_ok($$select public.withdraw_by_link((select token from link), 'We''ll send a corrected one.')$$,
                'the button withdraws');
select is((select status || ' / ' || withdrawn_note from public.invitation_status
            where invitation_id = (select id from inv where slug = 'em-a')),
          'withdrawn / We''ll send a corrected one.', 'shows as withdrawn, with the office''s note');
select throws_ok($$select public.withdraw_by_link((select token from link))$$, '42501', null,
                 'the link stops working once used');

-- Sending again replaces the withdrawn answer; an office withdrawal by email names its message.
create temp table a3 as select public.record_answer((select id from inv where slug = 'em-a'), 'answered',
  'email', '{"note":"Third."}', null, null,
  pg_temp.msg('raw three', 'staff.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000a')) as id;
create temp table link3 as select public.create_withdraw_link((select id from a3)) as token;
select throws_ok($$select public.withdraw_answer((select id from a3), 'office', null, null, 'email')$$,
                 'P0001', null, 'a withdrawal by email names its message');
select lives_ok($$select public.record_answer((select id from inv where slug = 'em-a'), 'answered', 'email',
                   '{"note":"Fourth."}', null, null,
                   pg_temp.msg('raw four', 'em.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000a'))$$,
                'a new answer replaces the third');
select is((select count(*)::int from public.withdraw_link_answer((select token from link3))), 0,
          'a link stops working when its answer is replaced');

-- Removed staff can't send any more.
select ok(public.remove_staff('b5000000-0000-0000-0000-00000000000a', 'staff.a@parliament.govt.nz',
                              'em.a@parliament.govt.nz'), 'the MP removes the staff address');
select is(public.sender_kind_for('staff.a@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000a'),
          null, 'removed staff are no longer allowed');

-- A closed quarter refuses changes from offices.
create temp table b1 as select public.record_answer((select id from inv where slug = 'em-b'), 'answered',
  'email', '{}', null, 'passed') as id;
create temp table linkb as select public.create_withdraw_link((select id from b1)) as token;
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, invited_at) values
  ('d5000000-0000-0000-0000-000000000002', 'parliament', '2033-04-01', '2033-06-30',
   'c5000000-0000-0000-0000-000000000002', now());
select throws_ok($$select public.record_answer((select id from inv where slug = 'em-b'), 'answered', 'email',
                   '{}', null, null,
                   pg_temp.msg('raw five', 'em.b@parliament.govt.nz', 'b5000000-0000-0000-0000-00000000000b'))$$,
                 '42501', null, 'a closed quarter refuses new answers');
select throws_ok($$select public.withdraw_by_link((select token from linkb))$$, '42501', null,
                 'and withdraw links');

-- ---------------------------------------------------------------------------
-- Purging (ADR-005)
-- ---------------------------------------------------------------------------
-- 13 months on: the first three messages' answers were replaced or withdrawn over 12 months
-- ago, a refused message is past 90 days, and the removed staff address is past 90 days.
-- The current answer's message stays.
update public.inbound_messages set outcome = 'refused'
 where id = (select message from public.store_inbound_message('raw refused', null, 'x@example.org', 'a', 's', '{}'));
select is(public.purge_private_records(now() + interval '13 months') - 'links_deleted',
          '{"messages_purged": 4, "staff_deleted": 1}'::jsonb,
          'old messages are cleared and the ended staff address deleted');
select is((select count(*)::int from public.inbound_messages m join public.answers a on a.inbound_message_id = m.id
            where a.invitation_id = (select id from inv where slug = 'em-a') and m.raw is not null),
          1, 'only the current answer''s message keeps its content');

select * from finish();
rollback;
