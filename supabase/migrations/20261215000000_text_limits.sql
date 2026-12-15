-- One limit for every free-text answer: 500 characters, about 80 words (ADR-020, change of
-- 15 December 2026). Offices are told one number, and the note for readers already allowed
-- 500. "Where" stays at 100. Limits only grow, so existing answers are untouched.
alter table public.answer_entries drop constraint answer_entries_detail_check;
alter table public.answer_entries add constraint answer_entries_detail_check
  check (char_length(detail) <= 500);

alter table public.answer_block_notes drop constraint answer_block_notes_arrangement_detail_check;
alter table public.answer_block_notes add constraint answer_block_notes_arrangement_detail_check
  check (char_length(arrangement_detail) <= 500);

alter table public.answer_block_notes drop constraint answer_block_notes_vip_detail_check;
alter table public.answer_block_notes add constraint answer_block_notes_vip_detail_check
  check (char_length(vip_detail) between 1 and 500);

alter table public.answer_refund_notes drop constraint answer_refund_notes_note_check;
alter table public.answer_refund_notes add constraint answer_refund_notes_note_check
  check (char_length(note) between 1 and 500);
