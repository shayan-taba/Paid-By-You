-- Travel split into domestic and international, and inter-parliamentary travel shown but not
-- asked about (ADR-017, change of 10 December 2026).
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(18);

insert into public.mps (id, slug, full_name, electorate) values
  ('b1000000-0000-0000-0000-00000000000f', 'tp-f', 'TP F', 'Ōtaki'),
  ('b1000000-0000-0000-0000-00000000000a', 'tp-g', 'TP G', null),
  ('b1000000-0000-0000-0000-00000000000b', 'tp-h', 'TP H', null),
  ('b1000000-0000-0000-0000-00000000000c', 'tp-i', 'TP I', null);
insert into public.mp_terms (mp_id, parliament_no, started_on, ended_on, status) values
  ('b1000000-0000-0000-0000-00000000000f', 55, '2026-11-07', null, 'sworn_in'),
  ('b1000000-0000-0000-0000-00000000000a', 55, '2026-11-07', null, 'sworn_in'),
  ('b1000000-0000-0000-0000-00000000000b', 55, '2026-11-07', null, 'sworn_in'),
  ('b1000000-0000-0000-0000-00000000000c', 55, '2026-11-07', null, 'sworn_in');

-- Keys as in config/expense-columns.json; labels made up so they can't clash with a local
-- database's own columns.
insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'tp|domestic', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('parliament', 'tp|international', 'travel_international', 'travel', 'International travel', true),
  ('parliament', 'tp|vip', 'vip_transport', 'travel', 'VIP transport', true),
  ('parliament', 'tp|air', 'travel_air', 'travel', 'Air travel', true),
  ('parliament', 'tp|ip', 'inter_parliamentary', 'reported_separately', 'Inter-parliamentary', false);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c1000000-0000-0000-0000-000000000001', 'parliament', '2031-01-01', '2031-03-31', 91,
   'https://example.org/tp.xlsx', repeat('d', 64), now());

insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'c1000000-0000-0000-0000-000000000001', m::uuid,
       (select id from public.expense_columns where label = l), amt, 'X', 'x', 1
from (values
  ('b1000000-0000-0000-0000-00000000000f', 'tp|domestic', 30000),
  ('b1000000-0000-0000-0000-00000000000f', 'tp|vip', 5000),
  ('b1000000-0000-0000-0000-00000000000f', 'tp|international', 200000),
  ('b1000000-0000-0000-0000-00000000000f', 'tp|ip', 400000),
  ('b1000000-0000-0000-0000-00000000000a', 'tp|ip', 100000),
  ('b1000000-0000-0000-0000-00000000000b', 'tp|air', 70000),
  ('b1000000-0000-0000-0000-00000000000c', 'tp|domestic', 80000),
  ('b1000000-0000-0000-0000-00000000000c', 'tp|vip', 0)
) v(m, l, amt);

-- Question set 1 (the web form's): these tests are about lines in general.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('d1000000-0000-0000-0000-000000000001', 'parliament', '2031-01-01', '2031-03-31',
   'c1000000-0000-0000-0000-000000000001', 1);
do $$ begin perform public.prepare_round('d1000000-0000-0000-0000-000000000001'); end $$;
update public.disclosure_rounds set invited_at = now() where id = 'd1000000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'd1000000-0000-0000-0000-000000000001';

create temp table inv as
select i.id, i.mp_id from public.invitations i where i.round_id = 'd1000000-0000-0000-0000-000000000001';

select is((select count(*)::int from inv where mp_id = 'b1000000-0000-0000-0000-00000000000a'), 0,
          'inter-parliamentary travel alone doesn''t make an invitation');
select ok(exists (select 1 from public.disclosure_blocks b join inv on inv.id = b.invitation_id
                   where inv.mp_id = 'b1000000-0000-0000-0000-00000000000f'
                     and b.comparison_group = 'reported_separately'),
          'the inter-parliamentary figure is kept, to show');
select is((select array_agg(part || '=' || official_cents || '/' || vip_cents order by part)
             from public.disclosure_block_parts p join inv on inv.id = p.invitation_id
            where inv.mp_id = 'b1000000-0000-0000-0000-00000000000f'),
          array['domestic=30000/0', 'international=200000/0', 'vip=5000/0'],
          'travel is split into domestic, international and VIP transport (ADR-017, 12 December 2026)');
select is((select array_agg(part order by part) from public.disclosure_block_parts p
             join inv on inv.id = p.invitation_id
            where inv.mp_id = 'b1000000-0000-0000-0000-00000000000c'),
          array['domestic', 'international'],
          'nil VIP transport makes no part');
select is((select count(*)::int from public.disclosure_block_parts p join inv on inv.id = p.invitation_id
            where inv.mp_id = 'b1000000-0000-0000-0000-00000000000b'), 0,
          'a release without the split keeps one travel figure');

create temp table f as select id from inv where mp_id = 'b1000000-0000-0000-0000-00000000000f';

select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"reported_separately":{"entries":[{"amount_cents":1,"purpose":"party"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'inter-parliamentary travel isn''t asked about');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'a split travel line says which part');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party","part":"domestic"},
    {"amount_cents":1,"purpose":"party","part":"domestic"},{"amount_cents":1,"purpose":"party","part":"domestic"},
    {"amount_cents":1,"purpose":"party","part":"domestic"},{"amount_cents":1,"purpose":"party","part":"domestic"},
    {"amount_cents":1,"purpose":"party","part":"domestic"},{"amount_cents":1,"purpose":"party","part":"domestic"},
    {"amount_cents":1,"purpose":"party","part":"domestic"},{"amount_cents":1,"purpose":"party","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'at most 8 lines a part');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":1,"purpose":"party","part":"domestic"}]}}}', null, 'passed')$$,
  (select id from inv where mp_id = 'b1000000-0000-0000-0000-00000000000b')), 'P0001', null,
  'an unsplit travel line has no part');

select lives_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":35000,"purpose":"electorate","part":"domestic"},
    {"amount_cents":100000,"purpose":"select_committee","part":"international"}]}}}', null, 'passed')$$,
  (select id from f)), 'lines go under each part');
select is((select not_described_cents from public.answer_remainders r join f on f.id = r.invitation_id
            where comparison_group = 'travel'), 105000::bigint,
          'each part is measured on its own: lines over domestic don''t cover VIP transport');
select is((select count(*)::int from public.answer_remainders r join f on f.id = r.invitation_id
            where comparison_group = 'reported_separately'), 0, 'inter-parliamentary travel has no remainder');

do $$ begin perform public.record_answer((select id from f), 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":50000,"purpose":"electorate","part":"domestic"}]}}}',
  null, 'passed'); end $$;
select is((select array[not_described_cents, described_over_cents] from public.answer_remainders r
             join f on f.id = r.invitation_id where comparison_group = 'travel'),
          array[205000::bigint, 20000::bigint],
          'extra domestic lines don''t cover missing international ones');

-- VIP transport: one description covers it, and it has no lines.
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":5000,"purpose":"party","part":"vip"}]}}}', null, 'passed')$$,
  (select id from f)), 'P0001', null, 'VIP transport has no lines');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email',
  '{"blocks":{"travel":{"entries":[],"vip_detail":"Car to Parliament"}}}', null, 'passed')$$,
  (select id from inv where mp_id = 'b1000000-0000-0000-0000-00000000000c')), 'P0001', null,
  'no VIP description without VIP transport');
select throws_ok(format($$select public.record_answer(%L, 'answered', 'email', %L, null, 'passed')$$,
  (select id from f), jsonb_build_object('blocks', jsonb_build_object('travel',
    jsonb_build_object('entries', '[]'::jsonb, 'vip_detail', repeat('x', 501)))))::text,
  '23514', null, 'a VIP description is up to 500 characters');
do $$ begin perform public.record_answer((select id from f), 'answered', 'email',
  '{"blocks":{"travel":{"entries":[{"amount_cents":30000,"purpose":"electorate","part":"domestic"},
    {"amount_cents":200000,"purpose":"select_committee","part":"international"}],
    "vip_detail":"Speaker''s car between Parliament and events"}}}',
  null, 'passed'); end $$;
select is((select array[described_cents, not_described_cents, described_over_cents]
             from public.answer_remainders r join f on f.id = r.invitation_id
            where comparison_group = 'travel'),
          array[235000::bigint, 0::bigint, 0::bigint],
          'the VIP description covers the whole VIP amount');

-- The API embeds disclosure_blocks in invitations (the disclosure script does). That only
-- works while exactly one relationship joins them, so no other table may point at both.
select is((select count(*)::int from pg_class t
            where t.relnamespace = 'public'::regnamespace
              and exists (select 1 from pg_constraint c where c.conrelid = t.oid and c.contype = 'f'
                            and c.confrelid = 'public.invitations'::regclass)
              and exists (select 1 from pg_constraint c where c.conrelid = t.oid and c.contype = 'f'
                            and c.confrelid = 'public.disclosure_blocks'::regclass)),
          0, 'one relationship between invitations and disclosure_blocks, so embeds work');

select * from finish();
rollback;
