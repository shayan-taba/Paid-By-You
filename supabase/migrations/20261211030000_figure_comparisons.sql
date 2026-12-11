-- One shared comparison of every published figure with its peer group (ADR-019).
--
-- The compare page, the CSVs and the invitation step all read flags from this view, so a
-- figure is flagged the same way everywhere.
--
-- Peer group: the seat the MP held in that quarter, not today's. Electorate MPs are compared
-- with electorate MPs and list MPs with list MPs; ministers' DIA figures with other ministers.
-- When a quarter spans two terms (an election), the later term counts. With no term
-- overlapping the quarter (costs processed after leaving), the MP's last term before it.
--
-- Median: of figures above zero only, from the latest published version of each release.
--
-- Flag (ADR-017, changed 11 December 2026): more than twice the peer median, in a category
-- (not the total), when at least 10 MPs in the group have a figure above zero. The second
-- rule (twice the MP's own previous median) is dropped: it fired on role changes and
-- carried no comparison with anyone (ADR-019).

create view public.current_releases
with (security_invoker = true)
as
select r.*
from public.releases r
where r.published_at is not null
  and r.version = (select max(v.version) from public.releases v
                    where v.source = r.source
                      and v.period_start = r.period_start
                      and v.period_end = r.period_end
                      and v.published_at is not null);

grant select on public.current_releases to anon, authenticated;

create view public.figure_comparisons
with (security_invoker = true)
as
with figures as (
  select t.release_id, t.source, t.period_start, t.period_end, t.mp_id, t.comparison_group,
         t.amount_cents,
         case
           when t.source = 'executive' then 'minister'
           when coalesce(term.found, false) then
             case when term.electorate is null then 'list' else 'electorate' end
           when m.electorate is null then 'list'
           else 'electorate'
         end as peer_group
  from public.expense_group_totals t
  join public.current_releases r on r.id = t.release_id
  join public.mps m on m.id = t.mp_id
  left join lateral (
    select true as found, mt.electorate
    from public.mp_terms_effective mt
    where mt.mp_id = t.mp_id and mt.started_on <= t.period_end
    order by (coalesce(mt.effective_end, 'infinity'::date) >= t.period_start) desc,
             mt.started_on desc
    limit 1
  ) term on true
  where t.comparison_group <> 'reported_separately'
),
peers as (
  select release_id, comparison_group, peer_group,
         round(percentile_cont(0.5) within group (order by amount_cents))::bigint as median_cents,
         count(*)::integer as peer_count
  from figures
  where amount_cents > 0
  group by release_id, comparison_group, peer_group
)
select f.release_id, f.source, f.period_start, f.period_end, f.mp_id, f.comparison_group,
       f.amount_cents, f.peer_group,
       p.median_cents as peer_median_cents,
       coalesce(p.peer_count, 0) as peer_count,
       coalesce(f.comparison_group <> 'total'
                and p.peer_count >= 10
                and p.median_cents > 0
                and f.amount_cents > 2 * p.median_cents, false) as flagged
from figures f
left join peers p using (release_id, comparison_group, peer_group);

grant select on public.figure_comparisons to anon, authenticated;

comment on view public.figure_comparisons is
  'Every published figure beside its peer-group median, and whether it is more than twice it (ADR-019).';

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
  insert into public.invitations (round_id, mp_id)
  select distinct r.id, t.mp_id
  from public.expense_group_totals t
  where t.release_id = r.release_id and t.amount_cents > 0 and public.asked_group(t.comparison_group)
    and not public.info_group(t.comparison_group)
    and exists (select 1 from public.mp_terms mt
                 where mt.mp_id = t.mp_id and mt.ended_on is null
                   and mt.status in ('sworn_in', 'elected'))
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

