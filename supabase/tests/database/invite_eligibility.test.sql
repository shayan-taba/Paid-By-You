-- Ministers aren't invited for a quarter they spent partly as a minister (ADR-016, change of
-- 11 December 2026).
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(4);

-- A: sitting, not a minister. C: a minister until partway through the quarter. D: a
-- minister in an earlier quarter only.
insert into public.mps (id, slug, full_name, electorate) values
  ('e1000000-0000-0000-0000-00000000000a', 'ie-a', 'IE A', 'Seat A'),
  ('e1000000-0000-0000-0000-00000000000c', 'ie-c', 'IE C', null),
  ('e1000000-0000-0000-0000-00000000000d', 'ie-d', 'IE D', null);

insert into public.mp_terms (mp_id, parliament_no, electorate, started_on, ended_on, status) values
  ('e1000000-0000-0000-0000-00000000000a', 90, 'Seat A', '2040-01-01', null, 'sworn_in'),
  ('e1000000-0000-0000-0000-00000000000c', 90, null, '2040-01-01', null, 'sworn_in'),
  ('e1000000-0000-0000-0000-00000000000d', 90, null, '2040-01-01', null, 'sworn_in');

insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'ie|air', 'ie_air', 'travel', 'Air travel', true),
  ('executive', 'ie|dia', 'ie_dia', 'travel', 'Domestic travel', true);

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('e2000000-0000-0000-0000-000000000001', 'parliament', '2040-04-01', '2040-06-30', 80,
   'https://example.org/ie1.xlsx', repeat('a', 64), now()),
  ('e2000000-0000-0000-0000-000000000002', 'executive', '2040-04-01', '2040-06-30', 80,
   'https://example.org/ie2.xlsx', repeat('b', 64), now()),
  ('e2000000-0000-0000-0000-000000000003', 'executive', '2040-01-01', '2040-03-31', 80,
   'https://example.org/ie3.xlsx', repeat('c', 64), now());

insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'e2000000-0000-0000-0000-000000000001', m::uuid, (select id from public.expense_columns where key = 'ie_air'), 100000, 'X', 'x', 1
from (values ('e1000000-0000-0000-0000-00000000000a'),
             ('e1000000-0000-0000-0000-00000000000c'), ('e1000000-0000-0000-0000-00000000000d')) v(m);
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row) values
  ('e2000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-00000000000c',
   (select id from public.expense_columns where key = 'ie_dia'), 50000, 'X', 'x', 1),
  -- A nil DIA line doesn't make anyone a minister.
  ('e2000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-00000000000a',
   (select id from public.expense_columns where key = 'ie_dia'), 0, 'X', 'x', 2),
  ('e2000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-00000000000d',
   (select id from public.expense_columns where key = 'ie_dia'), 50000, 'X', 'x', 1);

insert into public.disclosure_rounds (id, source, period_start, period_end, release_id) values
  ('e3000000-0000-0000-0000-000000000001', 'parliament', '2040-04-01', '2040-06-30',
   'e2000000-0000-0000-0000-000000000001');
select ok(public.prepare_round('e3000000-0000-0000-0000-000000000001') > 0, 'prepare_round makes blocks');

create temp view ie as
select m.slug from public.invitations i join public.mps m on m.id = i.mp_id
where i.round_id = 'e3000000-0000-0000-0000-000000000001';

select ok(exists (select 1 from ie where slug = 'ie-a'), 'a sitting MP is invited');
select ok(not exists (select 1 from ie where slug = 'ie-c'),
          'a minister for part of the quarter is not invited for it');
select ok(exists (select 1 from ie where slug = 'ie-d'),
          'a former minister is invited for a quarter wholly out of the ministry');

select * from finish();
rollback;
