-- New choices for question set 2 (ADR-020, change of 13 December 2026), added on their own
-- because Postgres can't use an enum value in the transaction that adds it. Nothing is removed:
-- older answers keep their choices.
alter type public.answer_purpose add value if not exists 'travel_home';
alter type public.answer_purpose add value if not exists 'house';
alter type public.answer_purpose add value if not exists 'portfolio';
alter type public.answer_purpose add value if not exists 'functions';
alter type public.answer_purpose add value if not exists 'personal';
alter type public.accommodation_arrangement add value if not exists 'private';
