-- A release is published only with its figures. An ingest that stopped between saving the
-- release and saving its lines once left releases that were published empty, and a re-run
-- skipped them as already imported. `pnpm ingest` now fills such a release in; this makes
-- sure one can never reach the site empty.
create or replace function public.release_needs_figures()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.published_at is not null and old.published_at is null
     and not exists (select 1 from public.expense_lines where release_id = new.id) then
    raise exception 'release % has no figures saved; re-run its ingest before publishing', new.id;
  end if;
  return new;
end;
$$;

create trigger releases_need_figures
before update of published_at on public.releases
for each row execute function public.release_needs_figures();
