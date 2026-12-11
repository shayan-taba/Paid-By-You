-- Offices can say something about a refund (ADR-017, change of 10 December 2026).
--
-- A figure below zero isn't asked about: there's nothing to describe. But a refund can be worth
-- explaining ("repaid after an audit", "a cancelled booking"), so each negative category or
-- travel part gets an optional note of up to 300 characters. Notes don't count as lines, don't
-- change what's explained or not described, and are public like the rest of the answer.

create table public.answer_refund_notes (
  id bigint generated always as identity primary key,
  answer_id bigint not null references public.answers (id),
  comparison_group public.expense_group not null,
  part text check (part in ('domestic', 'international')),
  note text not null check (char_length(note) between 1 and 300)
);
create unique index answer_refund_notes_one_each
  on public.answer_refund_notes (answer_id, comparison_group, coalesce(part, ''));

create trigger answer_refund_notes_append_only before update or delete on public.answer_refund_notes
  for each row execute function public.forbid_answer_change();

alter table public.answer_refund_notes enable row level security;
create policy "public reads refund notes" on public.answer_refund_notes for select using (true);
revoke insert, update, delete on public.answer_refund_notes from anon, authenticated;
grant select on public.answer_refund_notes to anon, authenticated;

-- record_answer: refuses lines on a negative travel part, and stores refund notes.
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

-- clear_test_round: also clears refund notes.
create or replace function public.clear_test_round(target_round uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.disclosure_rounds%rowtype;
  n_answered int;
  n_declined int;
  n_drafts int;
  ids bigint[];
begin
  select * into r from public.disclosure_rounds where id = target_round;
  if not found then
    raise exception 'no such round %', target_round;
  end if;
  if r.period_start >= date '2027-01-01' then
    raise exception 'only a test round can be cleared; real answers are never deleted'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('app.clearing_round', target_round::text, true);

  select coalesce(array_agg(a.id), '{}'),
         count(*) filter (where a.kind = 'answered'),
         count(*) filter (where a.kind = 'declined')
    into ids, n_answered, n_declined
    from public.answers a join public.invitations i on i.id = a.invitation_id
   where i.round_id = target_round;

  delete from public.answer_entries where answer_id = any (ids);
  delete from public.answer_refund_notes where answer_id = any (ids);
  delete from public.answer_block_notes where answer_id = any (ids);
  delete from public.answer_withdrawals where answer_id = any (ids);
  delete from public.answers where id = any (ids);
  delete from public.answer_drafts
   where invitation_id in (select id from public.invitations where round_id = target_round);
  get diagnostics n_drafts = row_count;

  perform set_config('app.clearing_round', '', true);

  return jsonb_build_object('answered', n_answered, 'declined', n_declined, 'drafts', n_drafts);
end;
$$;
