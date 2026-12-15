-- Question sets (ADR-020, change of 13 December 2026).
--
-- Each round records the set of questions it was asked in, and keeps it once invitations are
-- out, so a later change to the questions never changes how an earlier quarter reads. Set 1 is
-- the web form's. Set 2 is the answer email's: every figure is explained in fixed rows by kind
-- of cost (flights and other scheduled travel, taxis and rental cars, own car; hotels and
-- motels, staying privately; one row per international trip), and the types of work follow
-- what the Speaker's rules fund. Rounds not yet sent move to set 2.
--
-- Choices are only ever added. A stored answer keeps its keys, and the site reads them with
-- the labels of the set they were given in.

alter table public.disclosure_rounds
  add column question_set smallint not null default 1 check (question_set in (1, 2));
alter table public.disclosure_rounds alter column question_set set default 2;
update public.disclosure_rounds set question_set = 2 where invited_at is null;

create or replace function public.keep_question_set()
returns trigger
language plpgsql
as $$
begin
  if new.question_set is distinct from old.question_set and old.invited_at is not null then
    raise exception 'a round''s question set can''t change once its invitations are out';
  end if;
  return new;
end;
$$;

create trigger disclosure_rounds_keep_question_set
before update of question_set on public.disclosure_rounds
for each row execute function public.keep_question_set();

-- The types of work each set offers. Set 1 includes ministerial for DIA figures.
create or replace function public.question_set_purposes(target_set smallint)
returns public.answer_purpose[]
language sql
immutable
as $$
  select case target_set
    when 1 then array['electorate', 'select_committee', 'party', 'parliamentary_other',
                      'ministerial', 'other']::public.answer_purpose[]
    else array['travel_home', 'electorate', 'house', 'portfolio', 'party', 'functions',
               'personal', 'other']::public.answer_purpose[]
  end
$$;

create type public.answer_row_kind as enum (
  'scheduled',   -- flights and other scheduled travel (Speaker's Determination 2026 cl 37(1)(a))
  'taxi_rental', -- taxis and rental cars (cl 37(1)(b))
  'own_car',     -- mileage, tolls and parking for a private car (cl 37(1)(c))
  'commercial',  -- hotels and motels (cl 28(2)(a)-(c))
  'private',     -- staying privately, non-commercial (cl 28(2)(d))
  'trip'         -- one international trip
);

-- The rows each figure is explained in, by group and travel part.
create or replace function public.row_kinds_for(group_key text, part text)
returns text[]
language sql
immutable
as $$
  select case
    when group_key = 'accommodation_other' then array['commercial', 'private']
    when group_key = 'travel' and part = 'domestic' then array['scheduled', 'taxi_rental', 'own_car']
    when group_key = 'travel' and part = 'international' then array['trip']
    when group_key = 'travel' and part is null then
      array['scheduled', 'taxi_rental', 'own_car', 'trip']
    else array[]::text[]
  end
$$;

alter table public.answer_entries
  add column row_kind public.answer_row_kind,
  -- Scheduled domestic travel is the only spending that needn't have a parliamentary purpose
  -- (cl 37(2)), and travel home is only ever travel in New Zealand.
  add constraint answer_entries_personal_is_scheduled
    check (purpose is distinct from 'personal' or row_kind = 'scheduled'),
  add constraint answer_entries_travel_home_is_domestic
    check (purpose is distinct from 'travel_home'
           or row_kind in ('scheduled', 'taxi_rental', 'own_car'));

-- record_answer: as in 20261212010000_vip_transport_part.sql, checking each row against the
-- round's question set and storing its kind of cost.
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
  rk text;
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
      if nullif(e ->> 'purpose', '') is not null
         and not ((e ->> 'purpose')::public.answer_purpose
                  = any (public.question_set_purposes(rnd.question_set))) then
        raise exception '"%" isn''t a type of work asked about this quarter', e ->> 'purpose';
      end if;
      rk := nullif(e ->> 'row_kind', '');
      if rnd.question_set >= 2 then
        if nullif(e ->> 'arrangement', '') is not null then
          raise exception 'the type of stay is given by the row from this quarter, not on its own';
        end if;
        if rk is null and coalesce((e ->> 'refund')::boolean, false) is false then
          raise exception 'each expense row says its kind of cost';
        end if;
        if rk is not null and not (rk = any (public.row_kinds_for(g, nullif(e ->> 'part', '')))) then
          raise exception '"%" rows don''t belong under % %', rk, coalesce(e ->> 'part', ''), g;
        end if;
      elsif rk is not null then
        raise exception 'rows by kind of cost start with question set 2';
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
                                         arrangement, part, row_kind)
      values (new_id, g::public.expense_group, pos, (e ->> 'amount_cents')::bigint,
              coalesce((e ->> 'refund')::boolean, false),
              nullif(e ->> 'purpose', '')::public.answer_purpose, (e ->> 'trips')::integer,
              (e ->> 'nights')::integer, nullif(e ->> 'regions', ''), nullif(e ->> 'detail', ''),
              nullif(e ->> 'arrangement', '')::public.accommodation_arrangement,
              nullif(e ->> 'part', ''), rk::public.answer_row_kind);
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
