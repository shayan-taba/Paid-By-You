-- Run with: pnpm db:test  (supabase test db)
begin;
select plan(5);

insert into public.review_items (kind, source, batch, dedupe_key, title)
values ('new_mp', 'parliament_nz', 'parliament 55', 'new_mp:1', 'New MP');

-- 1. The same live problem can't be raised twice.
select throws_ok(
  $$insert into public.review_items (kind, source, batch, dedupe_key, title)
    values ('new_mp', 'parliament_nz', 'parliament 55', 'new_mp:1', 'Again')$$,
  '23505', null, 'one live item per problem');

-- 2. Once acted on, the same problem can be raised again later.
update public.review_items set status = 'done', decided_at = now(), applied_at = now()
  where dedupe_key = 'new_mp:1';
select lives_ok(
  $$insert into public.review_items (kind, source, batch, dedupe_key, title)
    values ('new_mp', 'parliament_nz', 'parliament 55', 'new_mp:1', 'Again')$$,
  'a closed item does not block a new one');

-- 3. A decision needs a date.
select throws_ok(
  $$update public.review_items set status = 'accepted' where status = 'open'$$,
  '23514', null, 'decided items carry decided_at');

-- 4. Private: the public and signed-in non-admins see nothing.
set local role anon;
select is((select count(*)::int from public.review_items), 0, 'anon cannot read the queue');
select is((select count(*)::int from public.review_queue), 0, 'anon cannot read the queue view');
reset role;

select * from finish();
rollback;
