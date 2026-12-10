-- Clearing a test round's answers, so the form can be tried again from nothing.
--
-- Answers are append-only, and that stays true for real rounds. A test round (a quarter before
-- the first real round, 1 January 2027) can be cleared by the service role only, through
-- clear_test_round(). The scripts also refuse anything but the local database.

-- The answer tables get their own guard: still append-only, except a delete made by
-- clear_test_round() for a row in the round it is clearing.
create or replace function public.forbid_answer_change()
returns trigger
language plpgsql
as $$
declare
  clearing text := nullif(current_setting('app.clearing_round', true), '');
  row_round uuid;
begin
  if tg_op = 'DELETE' and clearing is not null then
    if tg_table_name = 'answers' then
      select i.round_id into row_round from public.invitations i where i.id = old.invitation_id;
    else
      select i.round_id into row_round
        from public.answers a join public.invitations i on i.id = a.invitation_id
       where a.id = old.answer_id;
    end if;
    if row_round::text = clearing then
      return old;
    end if;
  end if;
  raise exception '% on % is not allowed: this table is append-only', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

drop trigger answers_append_only on public.answers;
drop trigger answer_entries_append_only on public.answer_entries;
drop trigger answer_block_notes_append_only on public.answer_block_notes;
drop trigger answer_withdrawals_append_only on public.answer_withdrawals;

create trigger answers_append_only before update or delete on public.answers
  for each row execute function public.forbid_answer_change();
create trigger answer_entries_append_only before update or delete on public.answer_entries
  for each row execute function public.forbid_answer_change();
create trigger answer_block_notes_append_only before update or delete on public.answer_block_notes
  for each row execute function public.forbid_answer_change();
create trigger answer_withdrawals_append_only before update or delete on public.answer_withdrawals
  for each row execute function public.forbid_answer_change();

-- Deletes every answer, decline, withdrawal and draft in a test round. Returns what it removed.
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

revoke all on function public.clear_test_round(uuid) from public, anon, authenticated;
grant execute on function public.clear_test_round(uuid) to service_role;
