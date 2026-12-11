begin;
select plan(2);

insert into public.releases (id, source, title, columns, period_start, period_end, version, xlsx_sha256, xlsx_url)
values ('00000000-0000-0000-0000-0000000e0001', 'parliament', 'empty', '{}', '2025-01-01', '2025-03-31', 1,
        repeat('e', 64), 'https://example.org/e.xlsx');

select throws_like(
  $$update public.releases set published_at = now() where id = '00000000-0000-0000-0000-0000000e0001'$$,
  '%has no figures saved%',
  'a release with no figures can''t be published'
);

select lives_ok(
  $$update public.releases set xlsx_url = 'https://example.org/e2.xlsx' where id = '00000000-0000-0000-0000-0000000e0001'$$,
  'other changes to an empty, unpublished release still work'
);

select * from finish();
rollback;
