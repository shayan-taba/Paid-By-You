-- Ministers aren't invited for a quarter they spent partly as a minister (ADR-016, change of
-- 11 December 2026), even about Parliamentary Service figures from the weeks after leaving
-- the ministry. They're invited from the first quarter spent wholly out of it. "A minister"
-- means a DIA figure that isn't nil, in any published DIA release overlapping the quarter.
-- DIA can publish later than Parliament, so `pnpm disclosure prepare` warns when no DIA
-- release covers the quarter. Who counts as sitting is unchanged.

create or replace function public.minister_in_period(target_mp uuid, from_date date, to_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.expense_lines l
    join public.releases r on r.id = l.release_id
    where l.mp_id = target_mp
      and r.source = 'executive'
      and r.published_at is not null
      and r.period_start <= to_date and r.period_end >= from_date
      and l.amount_cents <> 0
  )
$$;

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
  insert into public.disclosure_block_parts (invitation_id, comparison_group, part, official_cents,
                                             vip_cents)
  select i.id, 'travel', p.part,
         coalesce(sum(l.amount_cents) filter (where public.travel_part(c.key) = p.part), 0),
         coalesce(sum(l.amount_cents) filter (where p.part = 'domestic' and c.key = 'vip_transport'), 0)
  from public.invitations i
  join public.disclosure_blocks b on b.invitation_id = i.id and b.comparison_group = 'travel'
  cross join (values ('domestic'), ('international')) as p(part)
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
  on conflict do nothing;

  return made;
end;
$$;
