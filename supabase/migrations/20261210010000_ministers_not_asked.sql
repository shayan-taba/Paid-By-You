-- v1: ministers aren't invited to explain their DIA (executive) figures (ADR-016, change of
-- 10 December 2026). Rounds are for Parliamentary Service figures only, so a minister's DIA
-- figures have no invitation and show as "not asked", never "No response", and ministers
-- don't count towards a DIA round's answered or no-response numbers. Ministers are still
-- invited about any Parliament figures above $0.
-- NOT VALID: a local test round made before this change can stay; new ones can't be added.
-- To revisit: drop this constraint.
alter table public.disclosure_rounds add constraint disclosure_rounds_parliament_only_v1
  check (source = 'parliament') not valid;
