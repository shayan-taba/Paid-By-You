-- Fictional data for the browser tests (CI and pnpm test:e2e). Not real MPs or real figures.
-- Loaded after migrations: psql "$DB_URL" -f e2e/fixtures/seed.sql
--
-- 36 sitting MPs: 1 to 24 hold electorate seats, 25 to 36 are list MPs, and 31 to 36 are
-- ministers in Jan–Mar 2027. Test MP 1's travel that quarter is more than twice the electorate
-- median, and their office has answered.
begin;

insert into public.expense_columns (source, label, key, comparison_group, name, in_total) values
  ('parliament', 'e2e|wellington', 'accommodation_wellington', 'accommodation_wellington', 'Wellington accommodation', true),
  ('parliament', 'e2e|other', 'accommodation_other', 'accommodation_other', 'Other accommodation', true),
  ('parliament', 'e2e|domestic', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('parliament', 'e2e|international', 'travel_international', 'travel', 'International travel', true),
  ('parliament', 'e2e|total', 'total', 'total', 'Total', false),
  ('executive', 'e2e|dia travel', 'travel_domestic', 'travel', 'Domestic travel', true),
  ('executive', 'e2e|dia total', 'total', 'total', 'Total', false);

insert into public.mps (id, slug, full_name, party, electorate)
select ('e2e00000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'test-mp-' || n, 'Test MP ' || n,
       (array['Harbour Party', 'Kauri Party', 'Tide Party'])[1 + n % 3],
       case when n <= 24 then 'Test Electorate ' || n end
from generate_series(1, 36) n;

insert into public.mp_terms (mp_id, parliament_no, party, electorate, started_on, ended_on, status)
select id, 55, party, electorate, '2026-11-07', null, 'sworn_in'
from public.mps where slug like 'test-mp-%';

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('e2e10000-0000-0000-0000-000000000001', 'parliament', '2026-10-01', '2026-12-31', 1,
   'https://example.org/e2e-2026-q4.xlsx', repeat('1', 64), now()),
  ('e2e10000-0000-0000-0000-000000000002', 'parliament', '2027-01-01', '2027-03-31', 1,
   'https://example.org/e2e-2027-q1.xlsx', repeat('2', 64), now()),
  ('e2e10000-0000-0000-0000-000000000003', 'executive', '2027-01-01', '2027-03-31', 1,
   'https://example.org/e2e-dia-2027-q1.xlsx', repeat('3', 64), now());

-- Parliamentary Service figures: steady amounts that rise a little with n.
with figures as (
  select r.id as release_id, m.id as mp_id, n,
         500000 + n * 1000 as wellington,
         100000 + n * 500 as other,
         case when n = 1 and r.period_start = '2027-01-01' then 1600000 else 300000 + n * 2000 end as domestic,
         case when n = 1 and r.period_start = '2027-01-01' then 400000 else 0 end as international
  from generate_series(1, 36) n
  join public.mps m on m.slug = 'test-mp-' || n
  cross join public.releases r
  where r.source = 'parliament' and r.xlsx_url like 'https://example.org/e2e-%'
)
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select f.release_id, f.mp_id, c.id, v.amount, 'Test Party', 'Test MP ' || f.n, f.n
from figures f
cross join lateral (values
  ('e2e|wellington', f.wellington),
  ('e2e|other', f.other),
  ('e2e|domestic', f.domestic),
  ('e2e|international', f.international),
  ('e2e|total', f.wellington + f.other + f.domestic + f.international)
) v(label, amount)
join public.expense_columns c on c.source = 'parliament' and c.label = v.label;

-- DIA figures for the ministers.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
select 'e2e10000-0000-0000-0000-000000000003', m.id, c.id, 600000 + n * 10000, 'Test Party', 'Test MP ' || n, n
from generate_series(31, 36) n
join public.mps m on m.slug = 'test-mp-' || n
join public.expense_columns c on c.source = 'executive' and c.label in ('e2e|dia travel', 'e2e|dia total');

-- The Jan–Mar 2027 round, sent, with Test MP 1's answer.
-- Question set 1 (the web form's): the end-to-end tests still use the web form's answers.
insert into public.disclosure_rounds (id, source, period_start, period_end, release_id, question_set) values
  ('e2e20000-0000-0000-0000-000000000001', 'parliament', '2027-01-01', '2027-03-31',
   'e2e10000-0000-0000-0000-000000000002', 1);
select public.prepare_round('e2e20000-0000-0000-0000-000000000001');
update public.disclosure_rounds set invited_at = now() where id = 'e2e20000-0000-0000-0000-000000000001';
update public.invitations set sent_at = now() where round_id = 'e2e20000-0000-0000-0000-000000000001';
select public.record_answer(
  (select i.id from public.invitations i join public.mps m on m.id = i.mp_id
    where i.round_id = 'e2e20000-0000-0000-0000-000000000001' and m.slug = 'test-mp-1'),
  'answered', 'form',
  '{"blocks":{"travel":{"entries":[
     {"amount_cents":1600000,"purpose":"select_committee","trips":4,"regions":"Nelson, Otago","part":"domestic","detail":"Committee hearings"},
     {"amount_cents":400000,"purpose":"parliamentary_other","trips":1,"regions":"Pacific","part":"international"}]},
    "accommodation_wellington":{"entries":[],"arrangement":"rented"}}}',
  null, null);

commit;
