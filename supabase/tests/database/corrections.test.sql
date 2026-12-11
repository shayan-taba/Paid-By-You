-- The corrections log (story J3).
-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(8);

insert into public.mps (id, slug, full_name, electorate) values
  ('b3000000-0000-0000-0000-000000000001', 'co-a', 'CO A', 'Ōtaki');

insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, published_at) values
  ('c3000000-0000-0000-0000-000000000001', 'parliament', '2033-01-01', '2033-03-31', 1,
   'https://example.org/co1.xlsx', repeat('a', 64), now());
insert into public.releases (id, source, period_start, period_end, version, xlsx_url, xlsx_sha256, supersedes) values
  ('c3000000-0000-0000-0000-000000000002', 'parliament', '2033-01-01', '2033-03-31', 2,
   'https://example.org/co2.xlsx', repeat('b', 64), 'c3000000-0000-0000-0000-000000000001');
-- A release is published only with its figures.
insert into public.expense_lines (release_id, mp_id, column_id, amount_cents, reported_party, reported_name, source_row)
values ('c3000000-0000-0000-0000-000000000002', 'b3000000-0000-0000-0000-000000000001',
        (select id from public.expense_columns order by id limit 1), 100, 'Example', 'A, CO', 1);

select throws_ok($$update public.releases set published_at = now()
                   where id = 'c3000000-0000-0000-0000-000000000002'$$,
                 '23514', null, 'a correcting release needs a reason before it is published');

insert into public.corrections (kind, release_id, reason) values
  ('figures', 'c3000000-0000-0000-0000-000000000002', 'Parliament reissued the file with one MP''s travel corrected.');

set local role anon;
select is((select count(*)::int from public.corrections_log
            where reason like 'Parliament reissued%'), 0,
          'the reason stays hidden until the release is published');
reset role;

select lives_ok($$update public.releases set published_at = now()
                  where id = 'c3000000-0000-0000-0000-000000000002'$$,
                'with a reason, it publishes');

set local role anon;
select is((select array[version, previous_version]::int[] from public.corrections_log
            where reason like 'Parliament reissued%'), array[2, 1],
          'the log shows the new and previous version');
reset role;

select throws_ok($$insert into public.corrections (kind, reason) values ('figures', 'x')$$,
                 '23514', null, 'a figures correction names its release');
select throws_ok($$update public.corrections set reason = 'changed'$$,
                 '42501', null, 'corrections are append-only');

insert into public.corrections (kind, mp_id, reason) values
  ('site', 'b3000000-0000-0000-0000-000000000001', 'A quarter was shown under the wrong MP.');
set local role anon;
select is((select kind from public.corrections_log where reason like 'A quarter was shown%'),
          'site', 'site corrections are public');
select throws_ok($$insert into public.corrections (kind, reason) values ('site', 'x')$$,
                 '42501', null, 'the public can''t add corrections');
reset role;

select * from finish();
rollback;
