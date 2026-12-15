-- VIP transport as its own small part of travel (ADR-017, change of 12 December 2026).
--
-- Parliament's releases give VIP transport its own column. It was counted in domestic travel,
-- so the few MPs who have it (recently the Speaker, the Deputy Speaker and the Leader of the
-- Opposition) had to cover it with domestic lines. Now, when it isn't nil, it's its own part
-- with one description that covers the whole amount, like the Wellington accommodation
-- arrangement. No lines, so it doesn't count towards the 8 lines of any part.
--
-- Rounds already prepared keep their parts as they are (VIP inside domestic, with vip_cents);
-- the change applies to rounds prepared from now on. A VIP part below zero gets the same
-- optional refund note as any other negative part.

create or replace function public.travel_part(column_key text)
returns text language sql immutable as $$
  select case column_key
           when 'travel_domestic' then 'domestic'
           when 'vip_transport' then 'vip'
           when 'travel_international' then 'international'
         end
$$;

alter table public.disclosure_block_parts
  drop constraint disclosure_block_parts_part_check,
  add constraint disclosure_block_parts_part_check
    check (part in ('domestic', 'international', 'vip'));

alter table public.answer_refund_notes
  drop constraint answer_refund_notes_part_check,
  add constraint answer_refund_notes_part_check
    check (part in ('domestic', 'international', 'vip'));

-- Lines still say domestic or international only: VIP transport has no lines.
alter table public.answer_block_notes
  add column vip_detail text check (char_length(vip_detail) between 1 and 300);

-- prepare_round: as in 20261211040000_invite_eligibility.sql, with VIP transport as its own part.
create or replace function public.prepare_round(target_round uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.disclosure_rounds;
  made integer;
begin
  select * into r from public.disclosure_rounds where id = target_round;
  if not found then raise exception 'no such round %', target_round; end if;
  if r.invited_at is not null then
    raise exception 'round already sent; its questions can''t change';
  end if;
  if not exists (select 1 from public.releases where id = r.release_id and published_at is not null) then
    raise exception 'publish the release before preparing its round';
  end if;

  -- Only sitting MPs are asked (ADR-004), and only about figures they're asked to explain:
  -- inter-parliamentary travel alone doesn't make an invitation.
  -- Anyone who was a minister at any time in the quarter (a DIA figure that isn't nil for an
  -- overlapping period) isn't asked about that quarter at all; they're asked from the first
  -- quarter they spend wholly out of the ministry (ADR-016, change of 11 December 2026).
  insert into public.invitations (round_id, mp_id)
  select distinct r.id, t.mp_id
  from public.expense_group_totals t
  where t.release_id = r.release_id and t.amount_cents > 0 and public.asked_group(t.comparison_group)
    and not public.info_group(t.comparison_group)
    and exists (select 1 from public.mp_terms mt
                 where mt.mp_id = t.mp_id and mt.ended_on is null
                   and mt.status in ('sworn_in', 'elected'))
    and not public.minister_in_period(t.mp_id, r.period_start, r.period_end)
  on conflict (round_id, mp_id) do nothing;

  -- Flags come from figure_comparisons, the same view the compare page reads, so a flag on
  -- an invitation can never differ from the one the site shows.
  insert into public.disclosure_blocks (invitation_id, comparison_group, official_cents, outlier, outlier_rule)
  select i.id, t.comparison_group, t.amount_cents,
         coalesce(fc.flagged, false),
         case when fc.flagged then 'More than twice the median for comparable MPs this quarter' end
  from public.expense_group_totals t
  join public.invitations i on i.round_id = r.id and i.mp_id = t.mp_id
  left join public.figure_comparisons fc
    on fc.release_id = t.release_id and fc.mp_id = t.mp_id
   and fc.comparison_group = t.comparison_group
  where t.release_id = r.release_id and t.amount_cents > 0 and public.asked_group(t.comparison_group)
  on conflict (invitation_id, comparison_group) do nothing;

  get diagnostics made = row_count;

  -- Travel's published parts, where the release splits it into domestic and international.
  -- Older releases (air and surface) can't be split, so their travel stays one figure.
  -- VIP transport is its own part now, and only when it isn't nil: a handful of MPs (the
  -- Speaker, Deputy Speaker and Leader of the Opposition) have it, and they describe it in one
  -- answer. vip_cents stays 0 on new rows; older rows keep the VIP counted in domestic.
  insert into public.disclosure_block_parts (invitation_id, comparison_group, part, official_cents,
                                             vip_cents)
  select i.id, 'travel', p.part,
         coalesce(sum(l.amount_cents) filter (where public.travel_part(c.key) = p.part), 0),
         0
  from public.invitations i
  join public.disclosure_blocks b on b.invitation_id = i.id and b.comparison_group = 'travel'
  cross join (values ('domestic'), ('international'), ('vip')) as p(part)
  join public.expense_lines l on l.release_id = r.release_id and l.mp_id = i.mp_id
  join public.expense_columns c on c.id = l.column_id and c.comparison_group = 'travel'
  where i.round_id = r.id
    and not exists (select 1 from public.expense_lines l2
                     join public.expense_columns c2 on c2.id = l2.column_id
                    where l2.release_id = r.release_id and l2.mp_id = i.mp_id
                      and c2.comparison_group = 'travel' and l2.amount_cents <> 0
                      and public.travel_part(c2.key) is null)
    and exists (select 1 from public.expense_lines l3
                 join public.expense_columns c3 on c3.id = l3.column_id
                where l3.release_id = r.release_id and l3.mp_id = i.mp_id
                  and public.travel_part(c3.key) is not null)
  group by i.id, p.part
  having p.part <> 'vip'
      or coalesce(sum(l.amount_cents) filter (where public.travel_part(c.key) = 'vip'), 0) <> 0
  on conflict do nothing;

  return made;
end;
$$;

-- record_answer: as in 20261211020000_refund_lines.sql, storing the VIP description and
-- refusing lines on VIP transport.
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
      if e ->> 'part' = 'vip' then
        raise exception 'VIP transport is answered in one description, not lines';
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
      if block ? 'vip_detail' and not exists (
           select 1 from public.disclosure_block_parts p
            where p.invitation_id = inv.id and p.comparison_group::text = g
              and p.part = 'vip' and p.official_cents > 0) then
        raise exception 'no VIP transport to describe for this MP this quarter';
      end if;
      if (block ? 'share_minister' or block ? 'share_staff' or block ? 'share_spouse')
         and rnd.source <> 'executive' then
        raise exception 'who travelled is only asked about DIA figures';
      end if;
      insert into public.answer_block_notes (answer_id, comparison_group, outlier_reason,
        outlier_detail, arrangement, arrangement_detail, vip_detail, share_minister, share_staff,
        share_spouse)
      values (new_id, g::public.expense_group,
              (block ->> 'outlier_reason')::public.outlier_reason,
              nullif(block ->> 'outlier_detail', ''),
              (block ->> 'arrangement')::public.accommodation_arrangement,
              nullif(block ->> 'arrangement_detail', ''),
              nullif(btrim(block ->> 'vip_detail'), ''),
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

-- answer_remainders: as in 20261211020000_refund_lines.sql, with the VIP part described by
-- its one description.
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
         -- VIP transport: one description covers the whole part, like the Wellington arrangement.
         coalesce((select greatest(p.official_cents, 0) from public.disclosure_block_parts p
                    where p.invitation_id = bl.invitation_id
                      and p.comparison_group = bl.comparison_group and p.part = 'vip'
                      and exists (select 1 from public.answer_block_notes n
                                   where n.answer_id = bl.answer_id
                                     and n.comparison_group = bl.comparison_group
                                     and n.vip_detail is not null)), 0) as vip_described,
         (select sum(greatest(p.official_cents - greatest(coalesce(
                    (select sum(e.signed_cents) from public.answer_entries e
                      where e.answer_id = bl.answer_id and e.comparison_group = p.comparison_group
                        and e.part = p.part), 0), 0), 0))
            from public.disclosure_block_parts p
           where p.invitation_id = bl.invitation_id
             and p.comparison_group = bl.comparison_group and p.part <> 'vip') as parts_left,
         (select sum(greatest(coalesce(
                    (select sum(e.signed_cents) from public.answer_entries e
                      where e.answer_id = bl.answer_id and e.comparison_group = p.comparison_group
                        and e.part = p.part), 0) - greatest(p.official_cents, 0), 0))
            from public.disclosure_block_parts p
           where p.invitation_id = bl.invitation_id
             and p.comparison_group = bl.comparison_group and p.part <> 'vip') as parts_over
  from blocks bl
)
select answer_id, invitation_id, mp_id, comparison_group, official_cents,
       (case
          when comparison_group = 'accommodation_wellington'
            then case when has_arrangement then official_cents else 0 end
          else line_cents + vip_described
        end)::bigint as described_cents,
       (case
          when comparison_group = 'accommodation_wellington'
            then case when has_arrangement then 0 else official_cents end
          when parts_left is not null then parts_left
            + coalesce((select greatest(p.official_cents, 0) from public.disclosure_block_parts p
                         where p.invitation_id = measured.invitation_id
                           and p.comparison_group = measured.comparison_group
                           and p.part = 'vip'), 0) - vip_described
          else greatest(official_cents - line_cents, 0)
        end)::bigint as not_described_cents,
       (case
          when comparison_group = 'accommodation_wellington' then 0
          when parts_over is not null then parts_over
          else greatest(line_cents - official_cents, 0)
        end)::bigint as described_over_cents
from measured;
