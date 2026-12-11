-- Refund lines (ADR-017, change of 11 December 2026).
--
-- An office can add a refund as its own line: money paid back within a figure, typed as a
-- positive amount and counted against the figure. Its type of work is optional. Expenses stay
-- zero or more, and refunds count towards the 8 lines a figure allows. Everything that adds
-- up lines now uses signed_cents, so "explained" and "over the figure" use the net total,
-- which never goes below zero.

alter table public.answer_entries
  add column refund boolean not null default false,
  add column signed_cents bigint generated always as
    (case when refund then -amount_cents else amount_cents end) stored,
  alter column purpose drop not null,
  add constraint answer_entries_expense_has_purpose check (refund or purpose is not null);

-- record_answer: as in 20261211010000_eight_lines.sql, storing refund lines.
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
  split boolean;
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
    if public.info_group(g::public.expense_group) then
      raise exception 'inter-parliamentary travel is shown, not asked about';
    end if;
    split := exists (select 1 from public.disclosure_block_parts p
                      where p.invitation_id = inv.id and p.comparison_group::text = g);
    if split then
      if exists (select 1 from jsonb_array_elements(coalesce(block -> 'entries', '[]'::jsonb)) x
                  group by x.value ->> 'part' having count(*) > 8) then
        raise exception 'at most 8 entries for each part of %', g;
      end if;
    elsif jsonb_array_length(coalesce(block -> 'entries', '[]'::jsonb)) > 8 then
      raise exception 'at most 8 entries for %', g;
    end if;
    pos := 0;
    for e in select value from jsonb_array_elements(coalesce(block -> 'entries', '[]'::jsonb)) loop
      pos := pos + 1;
      if g = 'accommodation_wellington' then
        raise exception 'Wellington accommodation is answered with the arrangement, not lines';
      end if;
      if (e ->> 'amount_cents')::bigint < 0 then
        raise exception 'Enter amounts without a minus sign. For money paid back, add a refund.'
          using errcode = 'P0001';
      end if;
      if coalesce((e ->> 'refund')::boolean, false) is false and nullif(e ->> 'purpose', '') is null then
        raise exception 'choose a type of work for each expense';
      end if;
      if (e ->> 'purpose') = 'ministerial' and rnd.source <> 'executive' then
        raise exception 'ministerial purpose is only for DIA figures';
      end if;
      if split and not exists (select 1 from public.disclosure_block_parts p
                                where p.invitation_id = inv.id and p.comparison_group::text = g
                                  and p.part = e ->> 'part') then
        raise exception 'each % line says whether it was domestic or international', g;
      end if;
      if split and exists (select 1 from public.disclosure_block_parts p
                            where p.invitation_id = inv.id and p.comparison_group::text = g
                              and p.part = e ->> 'part' and p.official_cents <= 0) then
        raise exception '% % is a refund or adjustment: there are no lines to give', e ->> 'part', g;
      end if;
      if not split and nullif(e ->> 'part', '') is not null then
        raise exception '% isn''t split into parts this quarter', g;
      end if;
      if nullif(e ->> 'arrangement', '') is not null and g <> 'accommodation_other' then
        raise exception 'a line''s arrangement is only asked about other accommodation';
      end if;
      insert into public.answer_entries (answer_id, comparison_group, position, amount_cents,
                                         refund, purpose, trips, nights, regions, detail,
                                         arrangement, part)
      values (new_id, g::public.expense_group, pos, (e ->> 'amount_cents')::bigint,
              coalesce((e ->> 'refund')::boolean, false),
              nullif(e ->> 'purpose', '')::public.answer_purpose, (e ->> 'trips')::integer,
              (e ->> 'nights')::integer, nullif(e ->> 'regions', ''), nullif(e ->> 'detail', ''),
              nullif(e ->> 'arrangement', '')::public.accommodation_arrangement,
              nullif(e ->> 'part', ''));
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

  -- Optional words about a figure below zero (a refund or adjustment). Only for a category or
  -- travel part that is negative this quarter.
  for e in select value from jsonb_array_elements(coalesce(payload -> 'refunds', '[]'::jsonb)) loop
    if nullif(btrim(e ->> 'note'), '') is null then
      continue;
    end if;
    if nullif(e ->> 'part', '') is not null then
      if not exists (select 1 from public.disclosure_block_parts p
                      where p.invitation_id = inv.id and p.comparison_group::text = e ->> 'group'
                        and p.part = e ->> 'part' and p.official_cents < 0) then
        raise exception '% % isn''t below zero this quarter', e ->> 'part', e ->> 'group';
      end if;
    elsif not exists (select 1 from public.invitation_adjustments a
                       where a.invitation_id = inv.id
                         and a.comparison_group::text = e ->> 'group') then
      raise exception '% isn''t below zero this quarter', e ->> 'group';
    end if;
    insert into public.answer_refund_notes (answer_id, comparison_group, part, note)
    values (new_id, (e ->> 'group')::public.expense_group, nullif(e ->> 'part', ''),
            btrim(e ->> 'note'));
  end loop;
  return new_id;
end;
$$;

-- answer_remainders: as in 20261210070000_negative_figures.sql, with refunds subtracted.
create or replace view public.answer_remainders
with (security_invoker = true)
as
with blocks as (
  select l.answer_id, l.invitation_id, l.mp_id, b.comparison_group, b.official_cents
  from public.latest_answers l
  join public.disclosure_blocks b on b.invitation_id = l.invitation_id
  where l.kind = 'answered' and l.withdrawn_at is null
    and not public.info_group(b.comparison_group)
),
measured as (
  select bl.*,
         greatest(coalesce((select sum(e.signed_cents) from public.answer_entries e
                    where e.answer_id = bl.answer_id
                      and e.comparison_group = bl.comparison_group), 0), 0) as line_cents,
         exists (select 1 from public.answer_block_notes n
                  where n.answer_id = bl.answer_id and n.comparison_group = bl.comparison_group
                    and n.arrangement is not null) as has_arrangement,
         (select sum(greatest(p.official_cents - greatest(coalesce(
                    (select sum(e.signed_cents) from public.answer_entries e
                      where e.answer_id = bl.answer_id and e.comparison_group = p.comparison_group
                        and e.part = p.part), 0), 0), 0))
            from public.disclosure_block_parts p
           where p.invitation_id = bl.invitation_id
             and p.comparison_group = bl.comparison_group) as parts_left,
         (select sum(greatest(coalesce(
                    (select sum(e.signed_cents) from public.answer_entries e
                      where e.answer_id = bl.answer_id and e.comparison_group = p.comparison_group
                        and e.part = p.part), 0) - greatest(p.official_cents, 0), 0))
            from public.disclosure_block_parts p
           where p.invitation_id = bl.invitation_id
             and p.comparison_group = bl.comparison_group) as parts_over
  from blocks bl
)
select answer_id, invitation_id, mp_id, comparison_group, official_cents,
       (case
          when comparison_group = 'accommodation_wellington'
            then case when has_arrangement then official_cents else 0 end
          else line_cents
        end)::bigint as described_cents,
       (case
          when comparison_group = 'accommodation_wellington'
            then case when has_arrangement then 0 else official_cents end
          when parts_left is not null then parts_left
          else greatest(official_cents - line_cents, 0)
        end)::bigint as not_described_cents,
       (case
          when comparison_group = 'accommodation_wellington' then 0
          when parts_over is not null then parts_over
          else greatest(line_cents - official_cents, 0)
        end)::bigint as described_over_cents
from measured;
