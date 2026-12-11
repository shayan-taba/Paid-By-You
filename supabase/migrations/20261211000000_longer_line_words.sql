-- "In your own words" on each answer line: up to 400 characters (was 200). ADR-017.
-- Existing answers are untouched; the limit only grows.
alter table public.answer_entries drop constraint answer_entries_detail_check;
alter table public.answer_entries add constraint answer_entries_detail_check
  check (char_length(detail) <= 400);
