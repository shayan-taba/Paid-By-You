-- v2 Phase 2: answers by email (ADR-003, ADR-005, ADR-006, ADR-010, ADR-021).
--
-- * allowed_senders: who may answer for each MP. The MP's official address, plus staff
--   addresses the MP adds or removes by email. parliament.govt.nz only, matched exactly,
--   ignoring case.
-- * inbound_messages: every email to answers@, private. Unique on Message-ID and on a hash
--   of the raw message, so a retried webhook is stored once and can publish once.
-- * answers link to the message they came from. The public sees only the current answer
--   for each MP and quarter: earlier versions and withdrawn answers are kept privately
--   (ADR-005). Statuses stay public.
-- * Withdrawals record who withdrew (the office or the site), an optional note of up to
--   500 characters, and for the site a reason category (ADR-010).
-- * withdraw_links: a hashed token per answer that can only withdraw that answer, until it
--   is replaced or the quarter closes.
-- * record_answer and withdraw_answer are for the server key only.
-- * Office sign-in is retired: its functions and policies are revoked here. The tables go
--   in Phase 8, with the pages that still read them.
-- * purge_private_records() applies ADR-005's periods. The bot's daily job calls it (Phase 3).

-- ---------------------------------------------------------------------------
-- Allowed senders
-- ---------------------------------------------------------------------------

create type public.sender_kind as enum ('official', 'staff');

create table public.allowed_senders (
  id bigint generated always as identity primary key,
  mp_id uuid not null references public.mps (id),
  address text not null
    check (address = lower(address) and address ~ '^[^@\s]+@parliament\.govt\.nz$'),
  kind public.sender_kind not null,
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  -- The emails that made the change; null when admin made it, or for official addresses
  -- seeded from Parliament's list.
  added_by_message bigint,
  removed_by_message bigint,
  check (removed_at is null or removed_at >= added_at)
);

-- One live row per MP and address, and one live official address per MP. A staffer who
-- works for two MPs has a row for each.
create unique index allowed_senders_live on public.allowed_senders (mp_id, address)
  where removed_at is null;
create unique index allowed_senders_one_official on public.allowed_senders (mp_id)
  where removed_at is null and kind = 'official';
create index allowed_senders_address on public.allowed_senders (address) where removed_at is null;

-- Rows only end: nothing about a row changes except when and by which email it was removed.
-- Deleting is for purge_private_records() alone (ADR-005).
create or replace function public.guard_allowed_sender_change()
returns trigger
language plpgsql
as $$
begin
  if (new.id, new.mp_id, new.address, new.kind, new.added_at, new.added_by_message)
     is distinct from
     (old.id, old.mp_id, old.address, old.kind, old.added_at, old.added_by_message)
     or old.removed_at is not null or new.removed_at is null then
    raise exception 'an allowed sender can only be removed, once' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger allowed_senders_guard before update on public.allowed_senders
  for each row execute function public.guard_allowed_sender_change();

-- ---------------------------------------------------------------------------
-- Inbound messages
-- ---------------------------------------------------------------------------

create type public.inbound_outcome as enum (
  'received',        -- stored, not handled yet (or the handler stopped part way)
  'accepted',        -- published, declined, withdrawn, or a staff change made
  'refused',         -- the block couldn't be read, or broke a rule; the office was told why
  'sender_refused',  -- not an allowed sender for that MP, or the DMARC/DKIM check failed
  'over_limit',      -- over the per-sender limits (ADR-003); logged, not acted on
  'quarter_closed',  -- the quarter is closed; changes go through admin
  'ignored'          -- auto-replies, bounces and loops: no reply sent
);

create table public.inbound_messages (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  header_message_id text unique,
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  raw text,                          -- the whole message as received; cleared when purged
  from_address text,                 -- lower case; cleared when purged
  to_address text,
  subject text,
  -- Authentication results as the receiving server reported them (ADR-021), for example
  -- {"dmarc": "pass", "dkim": "pass", "dkim_domain": "parliament.govt.nz", "spf": "pass"}.
  auth jsonb not null default '{}'::jsonb,
  sender_ok boolean,                 -- passed ADR-003's check for sender_mp
  sender_mp uuid references public.mps (id),
  action text check (action in ('explain', 'decline', 'withdraw', 'add-staff', 'remove-staff')),
  invitation_id uuid references public.invitations (id),
  outcome public.inbound_outcome not null default 'received',
  problems jsonb not null default '[]'::jsonb,
  processed_at timestamptz,
  replied_at timestamptz,
  purged_at timestamptz,
  check ((raw is null) = (purged_at is not null)),
  check (from_address is null or from_address = lower(from_address))
);

-- Per-sender limits (10 an hour, 30 a day) count from here.
create index inbound_messages_sender on public.inbound_messages (from_address, received_at);
create index inbound_messages_unpurged on public.inbound_messages (received_at) where purged_at is null;

alter table public.allowed_senders
  add constraint allowed_senders_added_by_message_fkey
    foreign key (added_by_message) references public.inbound_messages (id),
  add constraint allowed_senders_removed_by_message_fkey
    foreign key (removed_by_message) references public.inbound_messages (id);

-- What a message is stays as received; handling fills in the rest. Purging clears the
-- private content and nothing else.
create or replace function public.guard_inbound_message_change()
returns trigger
language plpgsql
as $$
begin
  if (new.id, new.received_at, new.header_message_id, new.sha256)
     is distinct from (old.id, old.received_at, old.header_message_id, old.sha256)
     or (old.purged_at is not null and new is distinct from old) then
    raise exception 'a stored message can''t be changed' using errcode = 'insufficient_privilege';
  end if;
  if new.purged_at is null
     and (new.raw, new.from_address, new.to_address, new.subject)
         is distinct from (old.raw, old.from_address, old.to_address, old.subject) then
    raise exception 'a stored message can''t be changed' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger inbound_messages_guard before update on public.inbound_messages
  for each row execute function public.guard_inbound_message_change();
create trigger inbound_messages_no_delete before delete on public.inbound_messages
  for each row execute function public.forbid_change();

-- Stores a message once. A retried webhook gets the first row back with duplicate = true
-- and its outcome, so the bot can finish a message whose handling stopped part way
-- ('received') and do nothing for one already handled.
create or replace function public.store_inbound_message(
  raw_message text,
  header_message_id text,
  from_address text,
  to_address text,
  subject text,
  auth jsonb
)
returns table (message bigint, duplicate boolean, outcome public.inbound_outcome)
language plpgsql
security definer
set search_path = ''
as $$
declare
  h text := encode(pg_catalog.sha256(convert_to(raw_message, 'UTF8')), 'hex');
  mid text := nullif(btrim(header_message_id), '');
  new_id bigint;
begin
  insert into public.inbound_messages (header_message_id, sha256, raw, from_address, to_address,
                                       subject, auth)
  values (mid, h, raw_message, lower(btrim(from_address)), lower(btrim(to_address)), subject,
          coalesce(auth, '{}'::jsonb))
  on conflict do nothing
  returning id into new_id;
  if new_id is not null then
    return query select new_id, false, 'received'::public.inbound_outcome;
    return;
  end if;
  return query
    select m.id, true, m.outcome from public.inbound_messages m
     where m.sha256 = h or (mid is not null and m.header_message_id = mid)
     order by m.id limit 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sender checks and staff changes (ADR-003)
-- ---------------------------------------------------------------------------

-- The address's kind if it may answer for the MP now, else null.
create or replace function public.sender_kind_for(sender text, target_mp uuid)
returns public.sender_kind
language sql
stable
security definer
set search_path = ''
as $$
  select s.kind from public.allowed_senders s
   where s.mp_id = target_mp and s.address = lower(btrim(sender)) and s.removed_at is null;
$$;

-- Adds an official row for every MP whose official address is on parliament.govt.nz, and
-- ends the old row when an MP's address changes. Run after importing addresses each term.
create or replace function public.sync_official_senders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_removed int;
  n_added int;
  n_skipped int;
begin
  update public.allowed_senders s set removed_at = now()
    from public.mps m
   where s.mp_id = m.id and s.kind = 'official' and s.removed_at is null
     and s.address is distinct from lower(btrim(m.official_email));
  get diagnostics n_removed = row_count;

  insert into public.allowed_senders (mp_id, address, kind)
  select m.id, lower(btrim(m.official_email)), 'official'
    from public.mps m
   where lower(btrim(m.official_email)) ~ '^[^@\s]+@parliament\.govt\.nz$'
     and not exists (select 1 from public.allowed_senders s
                      where s.mp_id = m.id and s.kind = 'official' and s.removed_at is null);
  get diagnostics n_added = row_count;

  select count(*) into n_skipped from public.mps m
   where m.official_email is not null
     and lower(btrim(m.official_email)) !~ '^[^@\s]+@parliament\.govt\.nz$';

  return jsonb_build_object('added', n_added, 'removed', n_removed, 'skipped', n_skipped);
end;
$$;

-- Only the MP's own official address can add or remove staff. from_address null means
-- admin made the change (pnpm disclosure delegate), which needs no message.
create or replace function public.check_staff_changer(target_mp uuid, from_address text,
                                                      from_message bigint)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if from_address is null then
    if from_message is not null then
      raise exception 'a staff change from a message needs its sender';
    end if;
    return;
  end if;
  if public.sender_kind_for(from_address, target_mp) is distinct from 'official' then
    raise exception 'only the MP''s own address can add or remove staff'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;

create or replace function public.add_staff(
  target_mp uuid,
  staff_address text,
  from_address text default null,
  from_message bigint default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  a text := lower(btrim(staff_address));
begin
  perform public.check_staff_changer(target_mp, from_address, from_message);
  if a !~ '^[^@\s]+@parliament\.govt\.nz$' then
    raise exception 'staff addresses must be on parliament.govt.nz';
  end if;
  if public.sender_kind_for(a, target_mp) is not null then
    return false;  -- already allowed: nothing to change
  end if;
  insert into public.allowed_senders (mp_id, address, kind, added_by_message)
  values (target_mp, a, 'staff', from_message);
  if from_message is not null then
    update public.inbound_messages set outcome = 'accepted', action = 'add-staff',
           processed_at = now()
     where id = from_message;
  end if;
  return true;
end;
$$;

create or replace function public.remove_staff(
  target_mp uuid,
  staff_address text,
  from_address text default null,
  from_message bigint default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed int;
begin
  perform public.check_staff_changer(target_mp, from_address, from_message);
  update public.allowed_senders set removed_at = now(), removed_by_message = from_message
   where mp_id = target_mp and address = lower(btrim(staff_address)) and kind = 'staff'
     and removed_at is null;
  get diagnostics changed = row_count;
  if from_message is not null then
    update public.inbound_messages set outcome = 'accepted', action = 'remove-staff',
           processed_at = now()
     where id = from_message;
  end if;
  return changed > 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- Answers link to their message
-- ---------------------------------------------------------------------------

alter table public.answers
  add column inbound_message_id bigint unique references public.inbound_messages (id);

drop function public.record_answer(uuid, public.answer_kind, public.answer_channel, jsonb, uuid, text);

-- record_answer: as in 20261213010000_question_sets.sql, plus the message it came from.
create or replace function public.record_answer(
  target_invitation uuid,
  answer_kind public.answer_kind,
  answer_channel public.answer_channel,
  payload jsonb,
  by_user uuid,
  checks text default null,
  from_message bigint default null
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
  msg public.inbound_messages;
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

  -- An emailed answer names the message it came from: the sender must have passed the check
  -- for this MP (ADR-003), and each message can publish only once.
  if from_message is not null then
    select * into msg from public.inbound_messages where id = from_message for update;
    if not found then
      raise exception 'no message %', from_message;
    end if;
    if answer_channel <> 'email' then
      raise exception 'an answer from a message comes by email';
    end if;
    if not coalesce(msg.sender_ok, false) or msg.sender_mp is distinct from inv.mp_id then
      raise exception 'that message''s sender isn''t allowed to answer for this MP'
        using errcode = 'insufficient_privilege';
    end if;
    checks := coalesce(checks, 'passed');
  end if;

  select coalesce(max(version), 0) + 1 into next_version from public.answers
   where invitation_id = inv.id;

  insert into public.answers (invitation_id, mp_id, version, kind, channel, note, family_trips,
                              after_deadline, submitted_by, sender_check, inbound_message_id)
  values (inv.id, inv.mp_id, next_version, answer_kind, answer_channel,
          case when answer_kind = 'answered' then nullif(payload ->> 'note', '') end,
          case when answer_kind = 'answered' then (payload ->> 'family_trips')::integer end,
          now() > rnd.deadline_at, by_user, checks, from_message)
  returning id into new_id;

  if from_message is not null then
    update public.inbound_messages
       set outcome = 'accepted', action = case when answer_kind = 'declined' then 'decline' else 'explain' end,
           invitation_id = inv.id, processed_at = now()
     where id = from_message;
  end if;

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

-- ---------------------------------------------------------------------------
-- Withdrawals (ADR-003, ADR-010)
-- ---------------------------------------------------------------------------

create type public.withdrawn_by as enum ('office', 'site');
create type public.site_withdrawal_reason as enum ('third_party_privacy', 'safety', 'legal');

-- `reason` is now the optional note, shown to readers. withdrawn_by (the auth user) is
-- renamed so the column that says office or site can take its place.
alter table public.answer_withdrawals rename column withdrawn_by to withdrawn_by_user;
alter table public.answer_withdrawals drop constraint answer_withdrawals_reason_check;
alter table public.answer_withdrawals
  alter column reason drop not null,
  add constraint answer_withdrawals_reason_check
    check (reason is null or char_length(reason) between 1 and 500),
  add column withdrawn_by public.withdrawn_by not null default 'office',
  add column site_reason public.site_withdrawal_reason,
  add column via text check (via in ('email', 'link', 'admin')),
  add column inbound_message_id bigint unique references public.inbound_messages (id),
  add constraint answer_withdrawals_site_reason
    check ((withdrawn_by = 'site') = (site_reason is not null));

-- The latest version that hasn't been withdrawn: the only one the public sees.
create or replace function public.answer_is_current(target_answer bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.answers a
     where a.id = target_answer
       and not exists (select 1 from public.answers b
                        where b.invitation_id = a.invitation_id and b.version > a.version)
       and not exists (select 1 from public.answer_withdrawals w where w.answer_id = a.id));
$$;

-- Withdraws the current answer. The office can do this while the quarter is open, by email
-- or the withdraw-only link; the site at any time, with a reason category (ADR-010).
-- Server key only.
drop function public.withdraw_answer(bigint, text);
create or replace function public.withdraw_answer(
  target_answer bigint,
  by_whom public.withdrawn_by,
  note text default null,
  category public.site_withdrawal_reason default null,
  how text default null,
  from_message bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.answers;
  inv public.invitations;
  msg public.inbound_messages;
begin
  select * into a from public.answers where id = target_answer;
  if not found then
    raise exception 'no answer %', target_answer;
  end if;
  select * into inv from public.invitations where id = a.invitation_id for update;
  if not public.answer_is_current(target_answer) then
    raise exception 'only the current answer can be withdrawn';
  end if;
  if a.kind <> 'answered' then
    raise exception 'a decline has nothing to withdraw; send an answer instead';
  end if;
  if by_whom = 'office' then
    if category is not null then
      raise exception 'only the site gives a reason category';
    end if;
    if coalesce(how, '') not in ('email', 'link') then
      raise exception 'the office withdraws by email or the withdraw-only link';
    end if;
    if not public.round_is_open(inv.round_id) then
      raise exception 'this quarter is closed; corrections go through admin'
        using errcode = 'insufficient_privilege';
    end if;
  else
    if category is null then
      raise exception 'a site withdrawal needs its reason category (ADR-010)';
    end if;
    how := 'admin';
  end if;
  if from_message is not null then
    select * into msg from public.inbound_messages where id = from_message for update;
    if not found or how <> 'email' then
      raise exception 'a withdrawal from a message comes by email';
    end if;
    if not coalesce(msg.sender_ok, false) or msg.sender_mp is distinct from a.mp_id then
      raise exception 'that message''s sender isn''t allowed to withdraw for this MP'
        using errcode = 'insufficient_privilege';
    end if;
  elsif how = 'email' then
    raise exception 'a withdrawal by email names its message';
  end if;

  insert into public.answer_withdrawals (answer_id, reason, withdrawn_by, site_reason, via,
                                         inbound_message_id)
  values (target_answer, nullif(btrim(note), ''), by_whom, category, how, from_message);

  if from_message is not null then
    update public.inbound_messages set outcome = 'accepted', action = 'withdraw',
           invitation_id = inv.id, processed_at = now()
     where id = from_message;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Withdraw-only links (ADR-003)
-- ---------------------------------------------------------------------------

create table public.withdraw_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  answer_id bigint not null unique references public.answers (id),
  created_at timestamptz not null default now()
);

-- Makes the link token for an answer's confirmation email. Only the hash is kept, so a
-- lost token can't be shown again; a new call replaces it.
create or replace function public.create_withdraw_link(target_answer bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.answers where id = target_answer and kind = 'answered')
     or not public.answer_is_current(target_answer) then
    raise exception 'links are only for the current answer';
  end if;
  delete from public.withdraw_links where answer_id = target_answer;
  insert into public.withdraw_links (token_hash, answer_id)
  values (encode(pg_catalog.sha256(convert_to(token, 'UTF8')), 'hex'), target_answer);
  return token;
end;
$$;

-- What a link would withdraw, while it still works: the answer is current and its quarter
-- is open. Nothing otherwise. Opening the page calls this; only the button withdraws.
create or replace function public.withdraw_link_answer(token text)
returns table (answer_id bigint, invitation_id uuid, mp_id uuid, round_id uuid, version integer,
               submitted_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.invitation_id, a.mp_id, i.round_id, a.version, a.submitted_at
    from public.withdraw_links l
    join public.answers a on a.id = l.answer_id
    join public.invitations i on i.id = a.invitation_id
   where l.token_hash = encode(pg_catalog.sha256(convert_to(token, 'UTF8')), 'hex')
     and public.answer_is_current(a.id)
     and public.round_is_open(i.round_id);
$$;

create or replace function public.withdraw_by_link(token text, note text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target bigint;
begin
  select w.answer_id into target from public.withdraw_link_answer(token) w;
  if target is null then
    raise exception 'this link no longer works: the answer was replaced or withdrawn, or the quarter closed'
      using errcode = 'insufficient_privilege';
  end if;
  perform public.withdraw_answer(target, 'office', note, null, 'link');
  return target;
end;
$$;

-- ---------------------------------------------------------------------------
-- Statuses (ADR-006) and the public's view of answers (ADR-005)
-- ---------------------------------------------------------------------------

-- Latest version per invitation, for statuses. Runs with its owner's rights, because the
-- public can't read withdrawn answers but can see that they were withdrawn, when, by whom
-- and the note. Only status columns: no answer content.
create or replace view public.latest_answers
as
select distinct on (a.invitation_id)
       a.id as answer_id, a.invitation_id, a.mp_id, a.version, a.kind, a.channel,
       a.submitted_at, a.after_deadline,
       w.withdrawn_at, w.reason as withdrawn_reason,
       w.withdrawn_by, w.site_reason
from public.answers a
left join public.answer_withdrawals w on w.answer_id = a.id
order by a.invitation_id, a.version desc;
alter view public.latest_answers reset (security_invoker);

create or replace view public.invitation_status
with (security_invoker = true)
as
select i.id as invitation_id, i.round_id, i.mp_id, w.source, w.period_start, w.period_end,
       w.invited_at, w.deadline_at, w.closes_at,
       case
         when l.withdrawn_at is not null and l.withdrawn_by = 'site' then 'withdrawn_by_site'
         when l.withdrawn_at is not null then 'withdrawn'
         when l.kind = 'declined' then 'declined'
         when l.kind = 'answered' and l.after_deadline then 'answered_late'
         when l.kind = 'answered' then 'answered'
         when now() > w.deadline_at then 'no_response'
         else 'invited'
       end as status,
       l.answer_id, l.version, l.submitted_at as answered_at, l.withdrawn_at,
       (w.closes_at is null or w.closes_at > now()) as is_open,
       l.withdrawn_reason as withdrawn_note, l.site_reason
from public.invitations i
join public.disclosure_round_windows w on w.round_id = i.round_id
left join public.latest_answers l on l.invitation_id = i.id
where i.sent_at is not null and i.revoked_at is null;

-- The current answer per MP and quarter: what readers see.
create view public.current_answers
with (security_invoker = true)
as
select a.id as answer_id, a.invitation_id, a.mp_id, a.version, a.kind, a.channel, a.note,
       a.family_trips, a.submitted_at, a.after_deadline
from public.answers a
where public.answer_is_current(a.id);

drop policy "public reads answers" on public.answers;
drop policy "public reads entries" on public.answer_entries;
drop policy "public reads block notes" on public.answer_block_notes;
drop policy "public reads refund notes" on public.answer_refund_notes;
create policy "public reads current answers" on public.answers
  for select using (public.answer_is_current(id) or public.is_admin());
create policy "public reads current entries" on public.answer_entries
  for select using (public.answer_is_current(answer_id) or public.is_admin());
create policy "public reads current block notes" on public.answer_block_notes
  for select using (public.answer_is_current(answer_id) or public.is_admin());
create policy "public reads current refund notes" on public.answer_refund_notes
  for select using (public.answer_is_current(answer_id) or public.is_admin());
-- Withdrawals stay readable: the status, date, note and who withdrew are public.

-- ---------------------------------------------------------------------------
-- Office sign-in retired (ADR-003)
-- ---------------------------------------------------------------------------

revoke execute on function public.submit_answer(uuid, jsonb), public.decline_invitation(uuid),
  public.draft_remainders(uuid), public.invitation_for_token(text)
  from public, anon, authenticated;
drop policy if exists "office reads own drafts" on public.answer_drafts;
drop policy if exists "office writes own drafts" on public.answer_drafts;
drop policy if exists "office updates own drafts" on public.answer_drafts;
drop policy if exists "members read own office" on public.office_members;
drop policy if exists "MP adds staff" on public.office_members;
drop policy if exists "MP revokes staff" on public.office_members;
revoke all on public.answer_drafts, public.office_members from anon, authenticated;

drop policy "public reads sent invitations" on public.invitations;
create policy "public reads sent invitations" on public.invitations
  for select using ((sent_at is not null and revoked_at is null) or public.is_admin());

-- ---------------------------------------------------------------------------
-- clear_test_round: also clears withdraw links
-- ---------------------------------------------------------------------------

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

  delete from public.withdraw_links where answer_id = any (ids);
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

-- ---------------------------------------------------------------------------
-- Keeping private data no longer than needed (ADR-005)
-- ---------------------------------------------------------------------------

-- Clears the private content of messages, and deletes ended staff addresses, once their
-- period is over. Message rows stay (without content) so answers keep their link and
-- counts stay right.
--
-- * An accepted email that made an answer, a decline or a withdrawal: kept while that
--   answer is the current one, then 12 months from when it was replaced or withdrawn.
-- * An accepted staff change: 12 months after the delegation it made or ended has ended.
-- * Everything else (refused, sender refused, over the limit, quarter closed, ignored, or
--   never finished): 90 days.
-- * Staff addresses: 90 days after removal, or after the MP's last term ended.
create or replace function public.purge_private_records(at timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_messages int;
  n_staff int;
  n_links int;
begin
  with ends as (
    select m.id,
           case
             when m.outcome <> 'accepted' then m.received_at + interval '90 days'
             when ans.id is not null or wd.answer_id is not null then
               coalesce(
                 -- when the answer this message concerns stopped being current
                 least(
                   (select w.withdrawn_at from public.answer_withdrawals w
                     where w.answer_id = coalesce(ans.id, wd.answer_id)),
                   (select min(b.submitted_at) from public.answers b
                      join public.answers t on t.id = coalesce(ans.id, wd.answer_id)
                     where b.invitation_id = t.invitation_id and b.version > t.version)
                 ) + interval '12 months',
                 'infinity'::timestamptz)
             when m.action in ('add-staff', 'remove-staff') then
               coalesce((select max(s.removed_at) from public.allowed_senders s
                          where s.added_by_message = m.id or s.removed_by_message = m.id)
                        + interval '12 months',
                        case when exists (select 1 from public.allowed_senders s
                                           where s.added_by_message = m.id
                                             and s.removed_at is null)
                             then 'infinity'::timestamptz
                             else m.received_at + interval '12 months' end)
             else m.received_at + interval '12 months'
           end as keep_until
      from public.inbound_messages m
      left join public.answers ans on ans.inbound_message_id = m.id
      left join public.answer_withdrawals wd on wd.inbound_message_id = m.id
     where m.purged_at is null
  )
  update public.inbound_messages m
     set raw = null, from_address = null, to_address = null, subject = null,
         problems = '[]'::jsonb, purged_at = at
    from ends
   where ends.id = m.id and ends.keep_until <= at;
  get diagnostics n_messages = row_count;

  delete from public.allowed_senders s
   where s.kind = 'staff'
     and (s.removed_at <= at - interval '90 days'
          or not exists (select 1 from public.mp_terms t
                          where t.mp_id = s.mp_id
                            and (t.ended_on is null or t.ended_on > (at - interval '90 days')::date)));
  get diagnostics n_staff = row_count;

  delete from public.withdraw_links l where not public.answer_is_current(l.answer_id);
  get diagnostics n_links = row_count;

  return jsonb_build_object('messages_purged', n_messages, 'staff_deleted', n_staff,
                            'links_deleted', n_links);
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------

alter table public.allowed_senders enable row level security;
alter table public.inbound_messages enable row level security;
alter table public.withdraw_links enable row level security;
-- No public policies: these are private. Admin reads them with MFA.
create policy "admin reads senders" on public.allowed_senders for select using (public.is_admin());
create policy "admin reads messages" on public.inbound_messages for select using (public.is_admin());
revoke all on public.allowed_senders, public.inbound_messages, public.withdraw_links
  from anon, authenticated;
grant select on public.allowed_senders, public.inbound_messages to authenticated;

-- The public never sees who withdrew in the sense of a user, nor the message.
revoke all on public.answer_withdrawals from anon, authenticated;
grant select (answer_id, withdrawn_at, reason, withdrawn_by, site_reason)
  on public.answer_withdrawals to anon, authenticated;
revoke all on public.answers from anon, authenticated;
grant select (id, invitation_id, mp_id, version, kind, channel, note, family_trips,
              submitted_at, after_deadline)
  on public.answers to anon, authenticated;

grant select on public.latest_answers, public.invitation_status, public.current_answers
  to anon, authenticated;

revoke execute on function
  public.record_answer(uuid, public.answer_kind, public.answer_channel, jsonb, uuid, text, bigint),
  public.withdraw_answer(bigint, public.withdrawn_by, text, public.site_withdrawal_reason, text, bigint),
  public.store_inbound_message(text, text, text, text, text, jsonb),
  public.sender_kind_for(text, uuid),
  public.sync_official_senders(),
  public.check_staff_changer(uuid, text, bigint),
  public.add_staff(uuid, text, text, bigint),
  public.remove_staff(uuid, text, text, bigint),
  public.create_withdraw_link(bigint),
  public.withdraw_link_answer(text),
  public.withdraw_by_link(text, text),
  public.purge_private_records(timestamptz),
  public.clear_test_round(uuid)
  from public, anon, authenticated;
grant execute on function
  public.record_answer(uuid, public.answer_kind, public.answer_channel, jsonb, uuid, text, bigint),
  public.withdraw_answer(bigint, public.withdrawn_by, text, public.site_withdrawal_reason, text, bigint),
  public.store_inbound_message(text, text, text, text, text, jsonb),
  public.sender_kind_for(text, uuid),
  public.sync_official_senders(),
  public.check_staff_changer(uuid, text, bigint),
  public.add_staff(uuid, text, text, bigint),
  public.remove_staff(uuid, text, text, bigint),
  public.create_withdraw_link(bigint),
  public.withdraw_link_answer(text),
  public.withdraw_by_link(text, text),
  public.purge_private_records(timestamptz),
  public.clear_test_round(uuid)
  to service_role;
-- Used inside policies, so everyone may call it; it says only whether an answer is current.
grant execute on function public.answer_is_current(bigint) to anon, authenticated, service_role;
