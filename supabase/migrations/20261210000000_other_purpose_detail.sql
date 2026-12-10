-- An entry whose purpose is "other" must say what it was (ADR-017, change of 10 December
-- 2026). The short description stays optional for every other purpose.
alter table public.answer_entries add constraint answer_entries_other_needs_detail
  check (purpose <> 'other' or nullif(btrim(detail), '') is not null);
