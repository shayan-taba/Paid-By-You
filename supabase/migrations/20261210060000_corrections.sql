-- The corrections log (story J3): every change to published figures or answers, dated, with
-- its reason.
--
-- Figures are corrected by importing a new version of a release that supersedes the old one
-- (ADR-009). Publishing that version now needs a correction entry saying why, so the log
-- can't miss one. Mistakes the site itself makes (a wrong MP link, a wrong label) get an
-- entry too. Withdrawn answers come from answer_withdrawals, which already hold the reason.

create table public.corrections (
  id bigint generated always as identity primary key,
  made_at timestamptz not null default now(),
  kind text not null check (kind in ('figures', 'site')),
  release_id uuid references public.releases (id),
  mp_id uuid references public.mps (id),
  reason text not null check (char_length(reason) between 1 and 500),
  check (kind <> 'figures' or release_id is not null)
);

create trigger corrections_append_only before update or delete on public.corrections
  for each row execute function public.forbid_change();

alter table public.corrections enable row level security;
create policy "public reads corrections" on public.corrections for select using (
  release_id is null
  or exists (select 1 from public.releases r
              where r.id = release_id and (r.published_at is not null or public.is_admin()))
);
create policy "admin adds corrections" on public.corrections for insert
  with check (public.is_admin());
revoke update, delete on public.corrections from anon, authenticated;
grant select on public.corrections to anon, authenticated;

-- A release that replaces another can't be published without saying why.
create or replace function public.correction_needs_reason()
returns trigger
language plpgsql
as $$
begin
  if new.published_at is not null and new.supersedes is not null
     and (tg_op = 'INSERT' or old.published_at is null)
     and not exists (select 1 from public.corrections c
                      where c.release_id = new.id and c.kind = 'figures') then
    raise exception 'release % corrects an earlier version: add a correction with the reason first', new.id
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger releases_correction_reason before insert or update of published_at on public.releases
  for each row execute function public.correction_needs_reason();

-- One public list, newest first. Figures and site corrections from corrections; withdrawn
-- answers from answer_withdrawals. Only public columns.
create view public.corrections_log as
select c.made_at,
       c.kind,
       c.reason,
       c.mp_id,
       r.source,
       r.period_start,
       r.period_end,
       r.version,
       r.xlsx_url,
       prev.version as previous_version,
       prev.xlsx_url as previous_xlsx_url
from public.corrections c
left join public.releases r on r.id = c.release_id
left join public.releases prev on prev.id = r.supersedes
where c.release_id is null or r.published_at is not null
union all
select w.withdrawn_at,
       'answer_withdrawn',
       w.reason,
       a.mp_id,
       dr.source,
       dr.period_start,
       dr.period_end,
       a.version,
       null,
       null,
       null
from public.answer_withdrawals w
join public.answers a on a.id = w.answer_id
join public.invitations i on i.id = a.invitation_id
join public.disclosure_rounds dr on dr.id = i.round_id;

grant select on public.corrections_log to anon, authenticated;
