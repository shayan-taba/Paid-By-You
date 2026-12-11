-- Negative figures (refunds and adjustments).
--
-- Parliament's releases sometimes print a negative figure, when money for an earlier quarter
-- is refunded or adjusted. prepare_round only asks about figures above zero, which is right:
-- there's nothing to explain about a refund. But the form and the email listed every figure
-- not asked about as "nil", which a negative figure isn't. This view gives the negative
-- figures for each invitation, so they can be shown as what they are.

create view public.invitation_adjustments
with (security_invoker = true)
as
select i.id as invitation_id,
       t.comparison_group,
       t.amount_cents as official_cents
from public.invitations i
join public.disclosure_rounds r on r.id = i.round_id
join public.expense_group_totals t on t.release_id = r.release_id and t.mp_id = i.mp_id
where t.amount_cents < 0
  and public.asked_group(t.comparison_group)
  and not public.info_group(t.comparison_group);

grant select on public.invitation_adjustments to anon, authenticated;

-- A negative part of split travel (say domestic travel was a net refund) has nothing to
-- describe. Lines over it are measured against zero, not against the negative figure, so a
-- part with no lines never shows as over.
-- What each figure leaves undescribed. Split travel is measured part by part, so lines over
-- one part can't hide what's missing from the other.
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
         coalesce((select sum(e.amount_cents) from public.answer_entries e
                    where e.answer_id = bl.answer_id
                      and e.comparison_group = bl.comparison_group), 0) as line_cents,
         exists (select 1 from public.answer_block_notes n
                  where n.answer_id = bl.answer_id and n.comparison_group = bl.comparison_group
                    and n.arrangement is not null) as has_arrangement,
         (select sum(greatest(p.official_cents - coalesce(
                    (select sum(e.amount_cents) from public.answer_entries e
                      where e.answer_id = bl.answer_id and e.comparison_group = p.comparison_group
                        and e.part = p.part), 0), 0))
            from public.disclosure_block_parts p
           where p.invitation_id = bl.invitation_id
             and p.comparison_group = bl.comparison_group) as parts_left,
         (select sum(greatest(coalesce(
                    (select sum(e.amount_cents) from public.answer_entries e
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
