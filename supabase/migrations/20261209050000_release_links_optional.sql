-- Source links can be filled in after import (`pnpm ingest --dir ... --commit` with a
-- sources.csv), but a release can't be published without its xlsx link (ADR-009: every
-- figure traces to its source). The file hash is still required at import.
alter table public.releases alter column xlsx_url drop not null;
alter table public.releases add constraint releases_published_needs_link
  check (published_at is null or xlsx_url is not null);
create index releases_xlsx_sha256_idx on public.releases (xlsx_sha256);
