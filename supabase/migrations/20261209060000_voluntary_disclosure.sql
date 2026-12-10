-- Voluntary disclosure (ADR-001 to ADR-003, ADR-005, ADR-006, ADR-008, ADR-016, ADR-017).
--
-- Replaces the placeholder tables from the initial schema, which never held data:
-- question_sets, quarters, invitations, submissions, published_answers, answer_withdrawals
-- and the response_status view.
--
-- How it fits together:
--   disclosure_rounds    one per source and quarter (Parliament, DIA). Sending it starts the
--                        21-day deadline. It stays open until the same source's next round is sent.
--   invitations          one per MP per round, with the hash of the link token.
--   disclosure_blocks    the questions: one per comparison group the MP has spending in, with the
--                        official amount and whether the published outlier rule flags it.
--   answer_drafts        private, editable work in progress.
--   answers              every submitted version, append-only. A correction is a new version.
--   answer_entries       breakdown entries (amount, purpose, counts) under each block.
--   answer_block_notes   per block: outlier reason, arrangement, who travelled.
--   answer_withdrawals   a visible, dated withdrawal of one version.
-- Offices write only through submit_answer, decline_invitation and withdraw_answer, so
-- every check lives in one place.

drop view if exists public.response_status;
drop table if exists public.answer_withdrawals;
drop table if exists public.published_answers;
drop table if exists public.submissions;
drop table if exists public.invitations;
drop table if exists public.quarters;
drop table if exists public.question_sets;
drop type if exists public.submission_status;

-- ---------------------------------------------------------------------------
-- Offices and delegates (ADR-002, ADR-003)
-- ---------------------------------------------------------------------------

-- My scripts use the service role key. Functions that run as their owner can't tell the
-- caller from current_user, so they check the request's role instead.
create or replace function public.is_service()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role';
$$;

alter table public.office_members
  add column display_name text check (char_length(display_name) <= 100),
  add column email text,                       -- the address the person signs in with
  add column added_by uuid references auth.users (id),
  add column ends_at timestamptz;              -- end of term backstop; null for no end yet

comment on column public.office_members.ends_at is
  'Access ends here even if never revoked: end of the term, or the MP''s end date.';

create or replace function public.is_office_member(target_mp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.office_members m
    where m.user_id = auth.uid() and m.mp_id = target_mp
      and m.revoked_at is null
      and (m.ends_at is null or m.ends_at > now())
  );
$$;

create or replace function public.is_mp_self(target_mp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.office_members m
    where m.user_id = auth.uid() and m.mp_id = target_mp and m.role = 'mp'
      and m.revoked_at is null
      and (m.ends_at is null or m.ends_at > now())
  );
$$;

-- An MP can only end a staff member's access. Nothing else on a row can change, and MP
-- rows are only changed by admin, so staff can't be promoted and the MP can't be removed.
create or replace function public.guard_office_member_change()
returns trigger
language plpgsql
as $$
begin
  if public.is_admin() or public.is_service() or current_user = 'postgres' then
    return new;
  end if;
  if old.role = 'mp' then
    raise exception 'only admin can change an MP''s own access' using errcode = 'insufficient_privilege';
  end if;
  if (new.user_id, new.mp_id, new.role, new.created_at, new.display_name, new.email, new.added_by, new.ends_at)
     is distinct from
     (old.user_id, old.mp_id, old.role, old.created_at, old.display_name, old.email, old.added_by, old.ends_at)
     or old.revoked_at is not null
     or new.revoked_at is null then
    raise exception 'an MP can only end a staff member''s access' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger office_members_guard
before update on public.office_members
for each row execute function public.guard_office_member_change();

drop policy if exists "MP adds staff" on public.office_members;
create policy "MP adds staff" on public.office_members
  for insert with check (
    (public.is_mp_self(mp_id) and role = 'staff' and added_by = auth.uid()
     and revoked_at is null)
    or public.is_admin()
  );

-- ---------------------------------------------------------------------------
-- Rounds and invitations
-- ---------------------------------------------------------------------------

create type public.answer_purpose as enum (
  'electorate',          -- electorate or constituency work
  'select_committee',
  'party',               -- party or caucus
  'parliamentary_other', -- other parliamentary business
  'ministerial',         -- ministerial portfolio (DIA only)
  'other'
);
create type public.accommodation_arrangement as enum ('owned', 'rented', 'hotel', 'other');
create type public.outlier_reason as enum (
  'committee_or_electorate_travel', 'large_or_remote_electorate', 'one_off_event',
  'late_processed_costs', 'other'
);
create type public.answer_kind as enum ('answered', 'declined');
create type public.answer_channel as enum ('form', 'email');

create table public.disclosure_rounds (
  id uuid primary key default gen_random_uuid(),
  source public.expense_source not null,
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  release_id uuid not null references public.releases (id),  -- the version questions were built from
  invited_at timestamptz,                                     -- set when the invitations go out
  deadline_at timestamptz,                                    -- end of day 21, NZ time (set below)
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (source, period_start, period_end)
);

-- The deadline is the end of the 21st day after sending, New Zealand time, so "by 30 January"
-- in the email means the whole of 30 January.
create or replace function public.set_round_deadline()
returns trigger
language plpgsql
as $$
begin
  new.deadline_at := case when new.invited_at is null then null else
    (((new.invited_at at time zone 'Pacific/Auckland')::date + 22)::timestamp
       at time zone 'Pacific/Auckland') - interval '1 second' end;
  return new;
end;
$$;

create trigger disclosure_rounds_deadline
before insert or update of invited_at on public.disclosure_rounds
for each row execute function public.set_round_deadline();

-- A round stays open (for answers, edits and the invitation link) until the same source's
-- next round is sent. Later corrections go through admin.
create view public.disclosure_round_windows
with (security_invoker = true)
as
select r.id as round_id, r.source, r.period_start, r.period_end, r.invited_at, r.deadline_at,
       (select min(n.invited_at) from public.disclosure_rounds n
         where n.source = r.source and n.period_start > r.period_start
           and n.invited_at is not null) as closes_at
from public.disclosure_rounds r;

create or replace function public.round_is_open(target_round uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.disclosure_round_windows w
    where w.round_id = target_round and w.invited_at is not null
      and (w.closes_at is null or w.closes_at > now())
  );
$$;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.disclosure_rounds (id),
  mp_id uuid not null references public.mps (id),
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'), -- sha256 of the link token
  sent_to text,
  -- Sending claims a row before the email goes out, and records the provider's message id
  -- after, so a re-run never emails anyone twice. A claim with no sent_at means the run
  -- stopped mid-send: check the provider's log before releasing it.
  send_attempted_at timestamptz,
  message_id text,
  sent_at timestamptz,
  remind_attempted_at timestamptz,
  reminder_message_id text,
  reminded_at timestamptz,
  revoked_at timestamptz,
  unique (round_id, mp_id)
);

-- Opens an invitation link without signing in: returns the invitation only while its round
-- is open. The link can show, never submit (ADR-003).
create or replace function public.invitation_for_token(token text)
returns table (invitation_id uuid, mp_id uuid, round_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.mp_id, i.round_id
  from public.invitations i
  where i.token_hash = encode(pg_catalog.sha256(convert_to(token, 'UTF8')), 'hex')
    and i.revoked_at is null and i.sent_at is not null
    and public.round_is_open(i.round_id);
$$;

-- ---------------------------------------------------------------------------
-- Questions: one block per comparison group with spending
-- ---------------------------------------------------------------------------

create table public.disclosure_blocks (
  id bigint generated always as identity primary key,
  invitation_id uuid not null references public.invitations (id),
  comparison_group public.expense_group not null,
  official_cents bigint not null check (official_cents > 0),
  outlier boolean not null default false,
  outlier_rule text,  -- the published rule that flagged it, in words
  unique (invitation_id, comparison_group)
);

create trigger disclosure_blocks_append_only
before update or delete on public.disclosure_blocks
for each row execute function public.forbid_change();

-- The groups an office is asked about. "total" is shown but never asked about separately.
create or replace function public.asked_group(g public.expense_group)
returns boolean language sql immutable as $$ select g <> 'total' $$;

-- Creates invitations and blocks for every MP with spending in the round's release.
-- Outlier rule (ADR-017): more than 2 times the median of comparable MPs that quarter
-- (same source; electorate MPs with electorate MPs, list MPs with list MPs), or more than
-- 2 times the MP's own median over their previous 4 quarters from the same source.
-- Safe to re-run before the round is sent; refuses after.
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

  -- Only sitting MPs are asked (ADR-004).
  insert into public.invitations (round_id, mp_id)
  select distinct r.id, t.mp_id
  from public.expense_group_totals t
  where t.release_id = r.release_id and t.amount_cents > 0 and public.asked_group(t.comparison_group)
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
  return made;
end;
$$;

-- ---------------------------------------------------------------------------
-- Drafts (private) and answers (public, append-only)
-- ---------------------------------------------------------------------------

create table public.answer_drafts (
  invitation_id uuid primary key references public.invitations (id),
  content jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

create table public.answers (
  id bigint generated always as identity primary key,
  invitation_id uuid not null references public.invitations (id),
  mp_id uuid not null references public.mps (id),
  version integer not null,
  kind public.answer_kind not null,
  channel public.answer_channel not null,
  note text check (char_length(note) <= 500),                      -- "anything readers should know"
  family_trips integer check (family_trips >= 0),
  submitted_at timestamptz not null default now(),
  after_deadline boolean not null default false,
  -- Private: who submitted it (an office member, or admin entering an emailed reply).
  submitted_by uuid references auth.users (id),
  -- Email only: whether the reply passed parliament.govt.nz's DKIM and SPF checks
  -- ('passed') or failed and was confirmed with the office before entry ('confirmed').
  sender_check text check (sender_check in ('passed', 'confirmed')),
  check ((channel = 'email') = (sender_check is not null)),
  check (kind = 'answered' or (note is null and family_trips is null)),
  unique (invitation_id, version)
);

create table public.answer_entries (
  id bigint generated always as identity primary key,
  answer_id bigint not null references public.answers (id),
  comparison_group public.expense_group not null,
  position smallint not null check (position between 1 and 5),
  amount_cents bigint not null check (amount_cents >= 0),
  purpose public.answer_purpose not null,
  trips integer check (trips >= 0),
  nights integer check (nights >= 0),
  regions text check (char_length(regions) <= 100),   -- NZ regions, or a country or region abroad
  detail text check (char_length(detail) <= 200),
  unique (answer_id, comparison_group, position)
);

create table public.answer_block_notes (
  answer_id bigint not null references public.answers (id),
  comparison_group public.expense_group not null,
  outlier_reason public.outlier_reason,
  outlier_detail text check (char_length(outlier_detail) <= 300),
  arrangement public.accommodation_arrangement,   -- Wellington accommodation only
  share_minister smallint check (share_minister between 0 and 100),  -- DIA only
  share_staff smallint check (share_staff between 0 and 100),
  share_spouse smallint check (share_spouse between 0 and 100),
  check (
    (share_minister is null and share_staff is null and share_spouse is null)
    or coalesce(share_minister, 0) + coalesce(share_staff, 0) + coalesce(share_spouse, 0) = 100
  ),
  primary key (answer_id, comparison_group)
);

create table public.answer_withdrawals (
  answer_id bigint primary key references public.answers (id),
  withdrawn_at timestamptz not null default now(),
  reason text not null check (char_length(reason) between 1 and 300),
  withdrawn_by uuid references auth.users (id)  -- private
);

create trigger answers_append_only before update or delete on public.answers
  for each row execute function public.forbid_change();
create trigger answer_entries_append_only before update or delete on public.answer_entries
  for each row execute function public.forbid_change();
create trigger answer_block_notes_append_only before update or delete on public.answer_block_notes
  for each row execute function public.forbid_change();
create trigger answer_withdrawals_append_only before update or delete on public.answer_withdrawals
  for each row execute function public.forbid_change();

-- Records one version. Used by submit_answer (offices) and by the email-entry script
-- (service role). Checks everything an office could get wrong; the caller checks who.
--
-- payload: {"note": text, "family_trips": int,
--           "blocks": {"travel": {"entries": [{"amount_cents", "purpose", "trips", "nights",
--                                              "regions", "detail"}],
--                                 "outlier_reason", "outlier_detail", "arrangement",
--                                 "share_minister", "share_staff", "share_spouse"}}}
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
      if (e ->> 'purpose') = 'ministerial' and rnd.source <> 'executive' then
        raise exception 'ministerial purpose is only for DIA figures';
      end if;
      insert into public.answer_entries (answer_id, comparison_group, position, amount_cents,
                                         purpose, trips, nights, regions, detail)
      values (new_id, g::public.expense_group, pos, (e ->> 'amount_cents')::bigint,
              (e ->> 'purpose')::public.answer_purpose, (e ->> 'trips')::integer,
              (e ->> 'nights')::integer, nullif(e ->> 'regions', ''), nullif(e ->> 'detail', ''));
    end loop;
    if (block - 'entries') <> '{}'::jsonb then
      if (block ? 'outlier_reason') and not exists (
           select 1 from public.disclosure_blocks b
            where b.invitation_id = inv.id and b.comparison_group::text = g and b.outlier) then
        raise exception 'no outlier question for %', g;
      end if;
      if (block ? 'arrangement') and g <> 'accommodation_wellington' then
        raise exception 'arrangement is only asked about Wellington accommodation';
      end if;
      if (block ? 'share_minister' or block ? 'share_staff' or block ? 'share_spouse')
         and rnd.source <> 'executive' then
        raise exception 'who travelled is only asked about DIA figures';
      end if;
      insert into public.answer_block_notes (answer_id, comparison_group, outlier_reason,
        outlier_detail, arrangement, share_minister, share_staff, share_spouse)
      values (new_id, g::public.expense_group,
              (block ->> 'outlier_reason')::public.outlier_reason,
              nullif(block ->> 'outlier_detail', ''),
              (block ->> 'arrangement')::public.accommodation_arrangement,
              (block ->> 'share_minister')::smallint, (block ->> 'share_staff')::smallint,
              (block ->> 'share_spouse')::smallint);
    end if;
  end loop;
  return new_id;
end;
$$;

-- Office entry points. Each checks the caller belongs to the invitation's MP.
create or replace function public.submit_answer(target_invitation uuid, payload jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  new_id bigint;
begin
  select mp_id into owner from public.invitations where id = target_invitation;
  if owner is null or not public.is_office_member(owner) then
    raise exception 'not your office''s invitation' using errcode = 'insufficient_privilege';
  end if;
  new_id := public.record_answer(target_invitation, 'answered', 'form', payload, auth.uid());
  delete from public.answer_drafts where invitation_id = target_invitation;
  return new_id;
end;
$$;

create or replace function public.decline_invitation(target_invitation uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  select mp_id into owner from public.invitations where id = target_invitation;
  if owner is null or not public.is_office_member(owner) then
    raise exception 'not your office''s invitation' using errcode = 'insufficient_privilege';
  end if;
  return public.record_answer(target_invitation, 'declined', 'form', '{}'::jsonb, auth.uid());
end;
$$;

-- Withdraws a version. Offices can withdraw their own MP's answers; admin any (by script).
create or replace function public.withdraw_answer(target_answer bigint, why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  select mp_id into owner from public.answers where id = target_answer;
  if owner is null or not (public.is_office_member(owner) or public.is_admin()
                           or public.is_service()) then
    raise exception 'not your office''s answer' using errcode = 'insufficient_privilege';
  end if;
  insert into public.answer_withdrawals (answer_id, reason, withdrawn_by)
  values (target_answer, why, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Computed: latest version, status, what isn't described
-- ---------------------------------------------------------------------------

create view public.latest_answers
with (security_invoker = true)
as
select distinct on (a.invitation_id)
       a.id as answer_id, a.invitation_id, a.mp_id, a.version, a.kind, a.channel,
       a.submitted_at, a.after_deadline,
       w.withdrawn_at, w.reason as withdrawn_reason
from public.answers a
left join public.answer_withdrawals w on w.answer_id = a.id
order by a.invitation_id, a.version desc;

-- Status per MP per round (ADR-006): invited until the deadline, "no_response" from then
-- if nothing came in; answered, declined or withdrawn from the latest version.
create view public.invitation_status
with (security_invoker = true)
as
select i.id as invitation_id, i.round_id, i.mp_id, w.source, w.period_start, w.period_end,
       w.invited_at, w.deadline_at, w.closes_at,
       case
         when l.withdrawn_at is not null then 'withdrawn'
         when l.kind = 'declined' then 'declined'
         when l.kind = 'answered' and l.after_deadline then 'answered_late'
         when l.kind = 'answered' then 'answered'
         when now() > w.deadline_at then 'no_response'
         else 'invited'
       end as status,
       l.answer_id, l.version, l.submitted_at as answered_at, l.withdrawn_at,
       (w.closes_at is null or w.closes_at > now()) as is_open
from public.invitations i
join public.disclosure_round_windows w on w.round_id = i.round_id
left join public.latest_answers l on l.invitation_id = i.id
where i.sent_at is not null and i.revoked_at is null;

-- Per block of the latest answered, not withdrawn, version: the official figure, what the
-- office described, and what is left. Not computed for MPs who declined, haven't answered
-- or withdrew, because nothing was offered (ADR-017).
create view public.answer_remainders
with (security_invoker = true)
as
select l.answer_id, l.invitation_id, l.mp_id, b.comparison_group, b.official_cents,
       coalesce(sum(e.amount_cents), 0)::bigint as described_cents,
       greatest(b.official_cents - coalesce(sum(e.amount_cents), 0), 0)::bigint as not_described_cents,
       greatest(coalesce(sum(e.amount_cents), 0) - b.official_cents, 0)::bigint as described_over_cents
from public.latest_answers l
join public.disclosure_blocks b on b.invitation_id = l.invitation_id
left join public.answer_entries e on e.answer_id = l.answer_id
                                 and e.comparison_group = b.comparison_group
where l.kind = 'answered' and l.withdrawn_at is null
group by l.answer_id, l.invitation_id, l.mp_id, b.comparison_group, b.official_cents;

create view public.answer_remainder_totals
with (security_invoker = true)
as
select answer_id, invitation_id, mp_id,
       sum(official_cents)::bigint as official_cents,
       sum(described_cents)::bigint as described_cents,
       sum(not_described_cents)::bigint as not_described_cents
from public.answer_remainders
group by answer_id, invitation_id, mp_id;

-- The form's live remainder, from the draft, for the office only.
create or replace function public.draft_remainders(target_invitation uuid)
returns table (comparison_group public.expense_group, official_cents bigint,
               described_cents bigint, not_described_cents bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select b.comparison_group, b.official_cents,
         coalesce(sum((e ->> 'amount_cents')::bigint), 0)::bigint,
         greatest(b.official_cents - coalesce(sum((e ->> 'amount_cents')::bigint), 0), 0)::bigint
  from public.disclosure_blocks b
  left join public.answer_drafts d on d.invitation_id = b.invitation_id
  left join lateral jsonb_array_elements(
    coalesce(d.content -> 'blocks' -> b.comparison_group::text -> 'entries', '[]'::jsonb)) e on true
  where b.invitation_id = target_invitation
  group by b.comparison_group, b.official_cents;
$$;

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------

alter table public.disclosure_rounds enable row level security;
alter table public.invitations enable row level security;
alter table public.disclosure_blocks enable row level security;
alter table public.answer_drafts enable row level security;
alter table public.answers enable row level security;
alter table public.answer_entries enable row level security;
alter table public.answer_block_notes enable row level security;
alter table public.answer_withdrawals enable row level security;

-- Public: sent rounds, the questions of sent invitations, every published version and
-- withdrawal. Never token hashes, addresses, drafts, or who in an office submitted.
create policy "public reads sent rounds" on public.disclosure_rounds
  for select using (invited_at is not null or public.is_admin());
create policy "public reads sent invitations" on public.invitations
  for select using ((sent_at is not null and revoked_at is null)
                    or public.is_office_member(mp_id) or public.is_admin());
create policy "public reads blocks of sent invitations" on public.disclosure_blocks
  for select using (exists (select 1 from public.invitations i
                            where i.id = invitation_id
                              and ((i.sent_at is not null and i.revoked_at is null)
                                   or public.is_admin())));
create policy "public reads answers" on public.answers for select using (true);
create policy "public reads entries" on public.answer_entries for select using (true);
create policy "public reads block notes" on public.answer_block_notes for select using (true);
create policy "public reads withdrawals" on public.answer_withdrawals for select using (true);

-- Drafts: the office of that MP only, while the round is open.
create policy "office reads own drafts" on public.answer_drafts
  for select using (exists (select 1 from public.invitations i
                            where i.id = invitation_id and public.is_office_member(i.mp_id)));
create policy "office writes own drafts" on public.answer_drafts
  for insert with check (exists (select 1 from public.invitations i
                                 where i.id = invitation_id and public.is_office_member(i.mp_id)
                                   and public.round_is_open(i.round_id)));
create policy "office updates own drafts" on public.answer_drafts
  for update using (exists (select 1 from public.invitations i
                            where i.id = invitation_id and public.is_office_member(i.mp_id)
                              and public.round_is_open(i.round_id)))
  with check (exists (select 1 from public.invitations i
                      where i.id = invitation_id and public.is_office_member(i.mp_id)
                        and public.round_is_open(i.round_id)));

create policy "admin writes rounds" on public.disclosure_rounds for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin writes invitations" on public.invitations for all
  using (public.is_admin()) with check (public.is_admin());

-- Column grants: the public never sees hashes, addresses or submitters.
revoke all on public.invitations, public.answers, public.answer_withdrawals,
              public.answer_drafts from anon, authenticated;
grant select (id, round_id, mp_id, sent_at, reminded_at, revoked_at)
  on public.invitations to anon, authenticated;
grant select (id, invitation_id, mp_id, version, kind, channel, note, family_trips,
              submitted_at, after_deadline)
  on public.answers to anon, authenticated;
grant select (answer_id, withdrawn_at, reason) on public.answer_withdrawals to anon, authenticated;
grant select, insert, update on public.answer_drafts to authenticated;

-- Offices never insert answers, entries, notes or withdrawals directly: only through the
-- functions above, which run as their owner.
revoke insert, update, delete on public.answer_entries, public.answer_block_notes,
                                 public.disclosure_blocks, public.disclosure_rounds
  from anon, authenticated;

revoke execute on function public.record_answer(uuid, public.answer_kind, public.answer_channel, jsonb, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.prepare_round(uuid) from public, anon, authenticated;
grant execute on function public.record_answer(uuid, public.answer_kind, public.answer_channel, jsonb, uuid, text)
  to service_role;
grant execute on function public.prepare_round(uuid) to service_role;
revoke execute on function public.submit_answer(uuid, jsonb), public.decline_invitation(uuid),
                           public.withdraw_answer(bigint, text), public.draft_remainders(uuid)
  from public, anon;
grant execute on function public.submit_answer(uuid, jsonb), public.decline_invitation(uuid),
                          public.withdraw_answer(bigint, text), public.draft_remainders(uuid)
  to authenticated, service_role;
grant execute on function public.invitation_for_token(text) to anon, authenticated;

grant select on public.disclosure_round_windows, public.latest_answers, public.invitation_status,
                public.answer_remainders, public.answer_remainder_totals
  to anon, authenticated;

create index on public.invitations (mp_id);
create index on public.answers (mp_id);
create index on public.answer_entries (answer_id);
