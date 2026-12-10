-- Travel split into its published parts, and inter-parliamentary travel shown but not asked
-- about (ADR-017, change of 10 December 2026).
--
-- Parliament's releases split travel into domestic, international and VIP transport. Offices
-- now explain domestic and international travel separately, each against its own published
-- figure, with up to 5 lines each. VIP transport is ground transport within New Zealand, so
-- it counts with domestic travel (and is named there). Releases before the split (air and
-- surface) keep one travel figure.
--
-- Inter-parliamentary travel is official delegations, already published by Parliament and the
-- Office of the Clerk. Its figure is kept on the invitation so the form can show it, but
-- offices aren't asked to explain it, and it alone never makes an invitation.
--
-- Flags (the outlier rule) are still worked out for the quarter report and compare pages, but
-- the form no longer asks for a reason. record_answer still accepts one, for answers already
-- given.

create or replace function public.info_group(g public.expense_group)
returns boolean language sql immutable as $$ select g = 'reported_separately' $$;

create or replace function public.travel_part(column_key text)
returns text language sql immutable as $$
  select case column_key
           when 'travel_domestic' then 'domestic'
           when 'vip_transport' then 'domestic'
           when 'travel_international' then 'international'
         end
$$;

create table public.disclosure_block_parts (
  invitation_id uuid not null references public.invitations (id),
  comparison_group public.expense_group not null,
  part text not null check (part in ('domestic', 'international')),
  official_cents bigint not null,
  vip_cents bigint not null default 0,  -- the VIP transport counted in domestic
  primary key (invitation_id, comparison_group, part),
  foreign key (invitation_id, comparison_group)
    references public.disclosure_blocks (invitation_id, comparison_group)
);

create trigger disclosure_block_parts_append_only
before update or delete on public.disclosure_block_parts
for each row execute function public.forbid_change();

alter table public.disclosure_block_parts enable row level security;
create policy "public reads parts of sent invitations" on public.disclosure_block_parts
  for select using (exists (select 1 from public.invitations i
                            where i.id = invitation_id
                              and ((i.sent_at is not null and i.revoked_at is null)
                                   or public.is_admin())));
grant select on public.disclosure_block_parts to anon, authenticated;

alter table public.answer_entries
  add column part text check (part in ('domestic', 'international')),
  drop constraint answer_entries_position_check,
  add constraint answer_entries_position_check check (position between 1 and 10);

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

  with figures as (
    select t.mp_id, t.comparison_group, t.amount_cents,
           (m.electorate is null) as is_list
    from public.expense_group_totals t
    join public.mps m on m.id = t.mp_id
    where t.release_id = r.release_id and t.amount_cents > 0 and public.asked_group(t.comparison_group)
  ),
  peers as (
    select comparison_group, is_list,
           percentile_cont(0.5) within group (order by amount_cents) as median
    from figures group by comparison_group, is_list
  ),
  history as (
    select f.mp_id, f.comparison_group,
           (select percentile_cont(0.5) within group (order by h.amount_cents)
              from (select g.amount_cents
                      from public.expense_group_totals g
                      join public.releases rel on rel.id = g.release_id
                     where g.mp_id = f.mp_id and g.comparison_group = f.comparison_group
                       and g.source = r.source and g.period_end < r.period_start
                       and rel.published_at is not null
                       and rel.version = (select max(v.version) from public.releases v
                                           where v.source = rel.source
                                             and v.period_start = rel.period_start
                                             and v.period_end = rel.period_end
                                             and v.published_at is not null)
                     order by g.period_end desc limit 4) h) as median
    from figures f
  )
  insert into public.disclosure_blocks (invitation_id, comparison_group, official_cents, outlier, outlier_rule)
  select i.id, f.comparison_group, f.amount_cents,
         coalesce(f.amount_cents > 2 * p.median and p.median > 0, false)
           or coalesce(f.amount_cents > 2 * h.median and h.median > 0, false),
         case
           when f.amount_cents > 2 * p.median and p.median > 0
             then 'More than twice the median for comparable MPs this quarter'
           when f.amount_cents > 2 * h.median and h.median > 0
             then 'More than twice this MP''s own median over the previous 4 quarters'
         end
  from figures f
  join public.invitations i on i.round_id = r.id and i.mp_id = f.mp_id
  join peers p on p.comparison_group = f.comparison_group and p.is_list = f.is_list
  left join history h on h.mp_id = f.mp_id and h.comparison_group = f.comparison_group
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
                  group by x.value ->> 'part' having count(*) > 5) then
        raise exception 'at most 5 entries for each part of %', g;
      end if;
    elsif jsonb_array_length(coalesce(block -> 'entries', '[]'::jsonb)) > 5 then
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
      if split and not exists (select 1 from public.disclosure_block_parts p
                                where p.invitation_id = inv.id and p.comparison_group::text = g
                                  and p.part = e ->> 'part') then
        raise exception 'each % line says whether it was domestic or international', g;
      end if;
      if not split and nullif(e ->> 'part', '') is not null then
        raise exception '% isn''t split into parts this quarter', g;
      end if;
      if nullif(e ->> 'arrangement', '') is not null and g <> 'accommodation_other' then
        raise exception 'a line''s arrangement is only asked about other accommodation';
      end if;
      insert into public.answer_entries (answer_id, comparison_group, position, amount_cents,
                                         purpose, trips, nights, regions, detail, arrangement, part)
      values (new_id, g::public.expense_group, pos, (e ->> 'amount_cents')::bigint,
              (e ->> 'purpose')::public.answer_purpose, (e ->> 'trips')::integer,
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
  return new_id;
end;
$$;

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
                        and e.part = p.part), 0) - p.official_cents, 0))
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
