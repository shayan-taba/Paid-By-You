-- Accommodation questions, reworked after trying the form (ADR-017, change of 10 December
-- 2026).
--
-- Wellington accommodation is always for being at Parliament, so a purpose and a split into
-- lines told readers nothing. It's now answered with the arrangement (owned, rented, hotel
-- or other) and an optional "anything else worth knowing", which is needed for "other".
-- Once the arrangement is given, the whole figure counts as described.
--
-- Other accommodation varies from stay to stay, so each line can say whether it was a hotel,
-- rented, owned or other.
--
-- payload: {"note": text, "family_trips": int,
--           "blocks": {"travel": {"entries": [{"amount_cents", "purpose", "trips", "nights",
--                                              "regions", "detail", "arrangement"}],
--                                 "outlier_reason", "outlier_detail", "arrangement",
--                                 "arrangement_detail", "share_minister", "share_staff",
--                                 "share_spouse"}}}

alter table public.answer_entries
  add column arrangement public.accommodation_arrangement;  -- other accommodation only

-- Not valid: answers are append-only, and ones published before this change may say "other"
-- without a description. The rule applies to every answer from now on.
alter table public.answer_block_notes
  add column arrangement_detail text check (char_length(arrangement_detail) <= 300),
  add constraint answer_block_notes_other_arrangement_needs_detail
    check (arrangement is distinct from 'other' or nullif(btrim(arrangement_detail), '') is not null)
    not valid;

create or replace function public.record_answer(
  target_invitation uuid,
  answer_kind public.answer_kind,
  answer_channel public.answer_channel,
  payload jsonb,
  by_user uuid,
  checks text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations;
  rnd public.disclosure_rounds;
  next_version integer;
  new_id bigint;
  g text;
  block jsonb;
  e jsonb;
  pos integer;
begin
  select * into inv from public.invitations where id = target_invitation for update;
  if not found or inv.sent_at is null or inv.revoked_at is not null then
    raise exception 'no open invitation %', target_invitation using errcode = 'insufficient_privilege';
  end if;
  select * into rnd from public.disclosure_rounds where id = inv.round_id;
  if not public.round_is_open(inv.round_id) then
    raise exception 'this quarter is closed; corrections go through admin'
      using errcode = 'insufficient_privilege';
  end if;
  payload := coalesce(payload, '{}'::jsonb);

  select coalesce(max(version), 0) + 1 into next_version from public.answers
   where invitation_id = inv.id;

  insert into public.answers (invitation_id, mp_id, version, kind, channel, note, family_trips,
                              after_deadline, submitted_by, sender_check)
  values (inv.id, inv.mp_id, next_version, answer_kind, answer_channel,
          case when answer_kind = 'answered' then nullif(payload ->> 'note', '') end,
          case when answer_kind = 'answered' then (payload ->> 'family_trips')::integer end,
          now() > rnd.deadline_at, by_user, checks)
  returning id into new_id;

  if answer_kind = 'declined' then
    return new_id;
  end if;

  for g, block in select key, value from jsonb_each(coalesce(payload -> 'blocks', '{}'::jsonb)) loop
    if not exists (select 1 from public.disclosure_blocks b
                    where b.invitation_id = inv.id and b.comparison_group::text = g) then
      raise exception 'no question about % for this MP this quarter', g;
    end if;
    if jsonb_array_length(coalesce(block -> 'entries', '[]'::jsonb)) > 5 then
      raise exception 'at most 5 entries for %', g;
    end if;
    pos := 0;
    for e in select value from jsonb_array_elements(coalesce(block -> 'entries', '[]'::jsonb)) loop
      pos := pos + 1;
      if g = 'accommodation_wellington' then
        raise exception 'Wellington accommodation is answered with the arrangement, not lines';
      end if;
      if (e ->> 'purpose') = 'ministerial' and rnd.source <> 'executive' then
        raise exception 'ministerial purpose is only for DIA figures';
      end if;
      if nullif(e ->> 'arrangement', '') is not null and g <> 'accommodation_other' then
        raise exception 'a line''s arrangement is only asked about other accommodation';
      end if;
      insert into public.answer_entries (answer_id, comparison_group, position, amount_cents,
                                         purpose, trips, nights, regions, detail, arrangement)
      values (new_id, g::public.expense_group, pos, (e ->> 'amount_cents')::bigint,
              (e ->> 'purpose')::public.answer_purpose, (e ->> 'trips')::integer,
              (e ->> 'nights')::integer, nullif(e ->> 'regions', ''), nullif(e ->> 'detail', ''),
              nullif(e ->> 'arrangement', '')::public.accommodation_arrangement);
    end loop;
    if (block - 'entries') <> '{}'::jsonb then
      if (block ? 'outlier_reason') and not exists (
           select 1 from public.disclosure_blocks b
            where b.invitation_id = inv.id and b.comparison_group::text = g and b.outlier) then
        raise exception 'no outlier question for %', g;
      end if;
      if (block ? 'arrangement' or block ? 'arrangement_detail')
         and g <> 'accommodation_wellington' then
        raise exception 'arrangement is only asked about Wellington accommodation';
      end if;
      if (block ? 'share_minister' or block ? 'share_staff' or block ? 'share_spouse')
         and rnd.source <> 'executive' then
        raise exception 'who travelled is only asked about DIA figures';
      end if;
      insert into public.answer_block_notes (answer_id, comparison_group, outlier_reason,
        outlier_detail, arrangement, arrangement_detail, share_minister, share_staff,
        share_spouse)
      values (new_id, g::public.expense_group,
              (block ->> 'outlier_reason')::public.outlier_reason,
              nullif(block ->> 'outlier_detail', ''),
              (block ->> 'arrangement')::public.accommodation_arrangement,
              nullif(block ->> 'arrangement_detail', ''),
              (block ->> 'share_minister')::smallint, (block ->> 'share_staff')::smallint,
              (block ->> 'share_spouse')::smallint);
    end if;
  end loop;
  return new_id;
end;
$$;

-- Wellington accommodation has no lines: an answer that gives the arrangement describes it.
create or replace view public.answer_remainders
with (security_invoker = true)
as
with described as (
  select l.answer_id, l.invitation_id, l.mp_id, b.comparison_group, b.official_cents,
         case
           when b.comparison_group = 'accommodation_wellington'
             then case when exists (select 1 from public.answer_block_notes n
                                     where n.answer_id = l.answer_id
                                       and n.comparison_group = b.comparison_group
                                       and n.arrangement is not null)
                       then b.official_cents else 0 end
           else coalesce((select sum(e.amount_cents) from public.answer_entries e
                           where e.answer_id = l.answer_id
                             and e.comparison_group = b.comparison_group), 0)
         end::bigint as described_cents
  from public.latest_answers l
  join public.disclosure_blocks b on b.invitation_id = l.invitation_id
  where l.kind = 'answered' and l.withdrawn_at is null
)
select answer_id, invitation_id, mp_id, comparison_group, official_cents, described_cents,
       greatest(official_cents - described_cents, 0)::bigint as not_described_cents,
       greatest(described_cents - official_cents, 0)::bigint as described_over_cents
from described;
