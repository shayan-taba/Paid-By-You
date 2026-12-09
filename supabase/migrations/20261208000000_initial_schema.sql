-- Initial schema for the MP disclosure platform.
-- Follows ADR-003 (auth and roles), ADR-004 (MPs and terms), ADR-005 (retention),
-- ADR-006 (submitted vs published), ADR-009 (ingestion) and ADR-013 (immutable answers).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Admins carry role=admin in app_metadata (set only via the service role) and
-- must have completed MFA in this session (aal2).
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
     and coalesce((auth.jwt() ->> 'aal') = 'aal2', false);
$$;

-- ---------------------------------------------------------------------------
-- MPs and terms (ADR-004)
-- ---------------------------------------------------------------------------

create table public.mps (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  full_name text not null,
  party text,
  electorate text,            -- null for list MPs
  official_email text unique, -- parliament.govt.nz address; never shown publicly
  member_id text unique,      -- MemberID used on data.govt.nz, when known
  created_at timestamptz not null default now()
);

-- How each MP appears in releases (ADR-013). Releases print names inconsistently
-- (stray spaces, macrons, footnote markers), so matching uses known variants and the
-- cost-centre code, never an exact name.
create type public.mp_identifier_kind as enum ('name', 'cost_centre');

create table public.mp_identifiers (
  id bigint generated always as identity primary key,
  mp_id uuid not null references public.mps (id),
  kind public.mp_identifier_kind not null,
  value text not null,        -- names stored normalised: lower case, no macrons, ", " separator
  first_seen_release uuid,    -- set by the importer
  created_at timestamptz not null default now(),
  unique (kind, value)
);

-- One row per term, from the data.govt.nz Member Terms file. An MP can have more than
-- one term in a Parliament (for example a list seat, then a by-election).
create table public.mp_terms (
  id bigint generated always as identity primary key,
  mp_id uuid not null references public.mps (id),
  parliament_no smallint not null,
  party text,
  electorate text,            -- null for list MPs
  election_method text,
  started_on date not null,   -- Date_Elected
  ended_on date,              -- Date_Vacated; null while sitting
  reason_for_leaving text,
  unique (mp_id, parliament_no, started_on)
);

-- Public view that hides official_email.
create view public.mps_public
with (security_invoker = true)
as select id, slug, full_name, party, electorate from public.mps;

-- ---------------------------------------------------------------------------
-- Official releases and expense lines (ADR-009)
-- The xlsx is the data source; the PDF is archived and hashed alongside it.
-- Releases are versioned. A correction is a new release version, never an update.
-- ---------------------------------------------------------------------------

create table public.releases (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  version smallint not null default 1,
  xlsx_url text not null,
  xlsx_sha256 text not null check (xlsx_sha256 ~ '^[0-9a-f]{64}$'),
  pdf_url text,
  pdf_sha256 text check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  footnotes jsonb not null default '{}'::jsonb, -- {"1": "The Speaker, ..."} as printed
  imported_at timestamptz not null default now(),
  published_at timestamptz,
  supersedes uuid references public.releases (id),
  unique (period_start, period_end, version)
);

alter table public.mp_identifiers
  add constraint mp_identifiers_first_seen_release_fkey
  foreign key (first_seen_release) references public.releases (id);

create type public.expense_category as enum (
  'accommodation_wellington',
  'accommodation_other',
  'travel_international',
  'travel_domestic',
  'vip_transport',
  'inter_parliamentary'
);

create table public.expense_lines (
  id bigint generated always as identity primary key,
  release_id uuid not null references public.releases (id),
  mp_id uuid not null references public.mps (id),
  category public.expense_category not null,
  amount_cents bigint not null,       -- negative values are credits, as printed
  reported_party text not null,       -- party as printed in this release
  reported_name text not null,        -- name as printed, footnote markers removed
  footnotes smallint[] not null default '{}',
  source_row smallint not null,       -- row in the xlsx, for traceability
  unique (release_id, mp_id, category)
);

-- Expenses belong to an MP and a quarter, not to a Parliament. Which Parliament(s) a line
-- relates to is derived from the MP's terms that overlap the release period. A quarter that
-- spans an election overlaps two terms and cannot be split, because each release gives one
-- figure per MP per quarter.
create view public.expense_line_parliaments
with (security_invoker = true)
as
select l.id as expense_line_id,
       l.mp_id,
       l.release_id,
       array_agg(distinct t.parliament_no order by t.parliament_no)
         filter (where t.parliament_no is not null) as parliaments
from public.expense_lines l
join public.releases r on r.id = l.release_id
left join public.mp_terms t
  on t.mp_id = l.mp_id
 and t.started_on <= r.period_end
 and coalesce(t.ended_on, 'infinity'::date) >= r.period_start
group by l.id, l.mp_id, l.release_id;

-- Parliaments a release period touches, across all MPs. More than one means the quarter
-- spans an election, which the site and method notes must say.
create view public.release_parliaments
with (security_invoker = true)
as
select r.id as release_id,
       array_agg(distinct t.parliament_no order by t.parliament_no) as parliaments,
       count(distinct t.parliament_no) > 1 as spans_election
from public.releases r
join public.mp_terms t
  on t.started_on <= r.period_end
 and coalesce(t.ended_on, 'infinity'::date) >= r.period_start
group by r.id;

-- ---------------------------------------------------------------------------
-- Quarters, question sets, invitations (ADR-001, ADR-003, ADR-006)
-- ---------------------------------------------------------------------------

create table public.question_sets (
  version smallint primary key,
  questions jsonb not null,
  created_at timestamptz not null default now()
);

create table public.quarters (
  id text primary key check (id ~ '^[0-9]{4}Q[1-4]$'), -- e.g. 2027Q1
  release_id uuid references public.releases (id),
  question_set_version smallint not null references public.question_sets (version),
  invited_at timestamptz,
  cutoff_at timestamptz,      -- invited_at + 21 days
  is_final boolean not null default false
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  mp_id uuid not null references public.mps (id),
  quarter_id text not null references public.quarters (id),
  token_hash text not null unique, -- sha256 of the token; the token itself is never stored
  expires_at timestamptz not null,
  revoked_at timestamptz,
  sent_at timestamptz,
  reminded_at timestamptz,
  unique (mp_id, quarter_id)
);

-- ---------------------------------------------------------------------------
-- Office membership (ADR-002, ADR-003)
-- ---------------------------------------------------------------------------

create type public.office_role as enum ('mp', 'staff');

create table public.office_members (
  user_id uuid not null references auth.users (id) on delete cascade,
  mp_id uuid not null references public.mps (id),
  role public.office_role not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, mp_id)
);

create or replace function public.is_office_member(target_mp uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.office_members m
    where m.user_id = auth.uid() and m.mp_id = target_mp and m.revoked_at is null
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
    where m.user_id = auth.uid() and m.mp_id = target_mp
      and m.role = 'mp' and m.revoked_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- Submissions (private, editable) and published answers (public, append-only)
-- ADR-006 separates "submitted" from "published". ADR-013 makes published rows immutable.
-- ---------------------------------------------------------------------------

create type public.submission_status as enum ('draft', 'submitted', 'declined');

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  mp_id uuid not null references public.mps (id),
  quarter_id text not null references public.quarters (id),
  question_set_version smallint not null references public.question_sets (version),
  status public.submission_status not null default 'draft',
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  submitted_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  unique (mp_id, quarter_id)
);

create table public.published_answers (
  id bigint generated always as identity primary key,
  mp_id uuid not null references public.mps (id),
  quarter_id text not null references public.quarters (id),
  version smallint not null default 1,
  question_set_version smallint not null references public.question_sets (version),
  answers jsonb not null,
  answers_sha256 text not null,
  submitted_at timestamptz not null,
  published_at timestamptz not null default now(),
  is_late boolean not null default false,
  unique (mp_id, quarter_id, version)
);

-- Withdrawals are a separate append-only record (ADR-005): the answer stays, the page shows
-- "withdrawn on (date)".
create table public.answer_withdrawals (
  published_answer_id bigint primary key references public.published_answers (id),
  withdrawn_at timestamptz not null default now(),
  withdrawn_by uuid references auth.users (id)
);

-- Status visible to the public during the 21-day window, without answer text (ADR-006).
create view public.response_status
with (security_invoker = true)
as
select q.id as quarter_id, m.id as mp_id,
       case
         when s.status = 'submitted' then 'answered'
         when s.status = 'declined' then 'declined'
         when q.is_final then 'no_response'
         else 'invited'
       end as status,
       s.submitted_at
from public.quarters q
join public.invitations i on i.quarter_id = q.id
join public.mps m on m.id = i.mp_id
left join public.submissions s on s.mp_id = m.id and s.quarter_id = q.id
where i.sent_at is not null;

-- ---------------------------------------------------------------------------
-- Immutability (ADR-013)
-- ---------------------------------------------------------------------------

create or replace function public.forbid_change()
returns trigger
language plpgsql
as $$
begin
  raise exception '% on % is not allowed: this table is append-only', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger published_answers_append_only
before update or delete on public.published_answers
for each row execute function public.forbid_change();

create trigger answer_withdrawals_append_only
before update or delete on public.answer_withdrawals
for each row execute function public.forbid_change();

create trigger expense_lines_append_only
before update or delete on public.expense_lines
for each row execute function public.forbid_change();

-- Lock submitted answers: once submitted, an office cannot edit them.
create or replace function public.lock_submitted()
returns trigger
language plpgsql
as $$
begin
  if old.status <> 'draft' and not public.is_admin() then
    raise exception 'submission is already %; it can no longer be edited', old.status
      using errcode = 'insufficient_privilege';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger submissions_lock_after_submit
before update on public.submissions
for each row execute function public.lock_submitted();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.mps enable row level security;
alter table public.mp_terms enable row level security;
alter table public.mp_identifiers enable row level security;
alter table public.releases enable row level security;
alter table public.expense_lines enable row level security;
alter table public.question_sets enable row level security;
alter table public.quarters enable row level security;
alter table public.invitations enable row level security;
alter table public.office_members enable row level security;
alter table public.submissions enable row level security;
alter table public.published_answers enable row level security;
alter table public.answer_withdrawals enable row level security;

-- The anon role reads MPs only through mps_public, never the email column.
revoke select on public.mps from anon;
grant select (id, slug, full_name, party, electorate) on public.mps to anon;
grant select on public.mps_public to anon, authenticated;
grant select on public.response_status to anon, authenticated;
grant select on public.expense_line_parliaments, public.release_parliaments to anon, authenticated;

-- Public reads
create policy "public reads MPs" on public.mps for select using (true);
create policy "public reads terms" on public.mp_terms for select using (true);
create policy "admin reads identifiers" on public.mp_identifiers for select using (public.is_admin());
create policy "public reads published releases" on public.releases
  for select using (published_at is not null or public.is_admin());
create policy "public reads lines of published releases" on public.expense_lines
  for select using (
    exists (select 1 from public.releases r
            where r.id = release_id and (r.published_at is not null or public.is_admin()))
  );
create policy "public reads question sets" on public.question_sets for select using (true);
create policy "public reads quarters" on public.quarters for select using (true);
create policy "public reads published answers" on public.published_answers for select using (true);
create policy "public reads withdrawals" on public.answer_withdrawals for select using (true);

-- Invitations: status is public via response_status; rows themselves are office/admin only.
create policy "office reads own invitations" on public.invitations
  for select using (public.is_office_member(mp_id) or public.is_admin());

-- Office membership
create policy "members read own office" on public.office_members
  for select using (public.is_office_member(mp_id) or public.is_admin());
create policy "MP adds staff" on public.office_members
  for insert with check (
    (public.is_mp_self(mp_id) and role = 'staff') or public.is_admin()
  );
create policy "MP revokes staff" on public.office_members
  for update using (public.is_mp_self(mp_id) or public.is_admin())
  with check (public.is_mp_self(mp_id) or public.is_admin());

-- Submissions: office members for their own MP, only while the quarter is open.
create policy "office reads own submissions" on public.submissions
  for select using (public.is_office_member(mp_id) or public.is_admin());
create policy "office creates submission" on public.submissions
  for insert with check (
    public.is_office_member(mp_id)
    and exists (select 1 from public.quarters q where q.id = quarter_id and not q.is_final)
  );
create policy "office edits draft" on public.submissions
  for update using (public.is_office_member(mp_id) or public.is_admin())
  with check (public.is_office_member(mp_id) or public.is_admin());

-- Admin writes (service role bypasses RLS for ingestion scripts)
create policy "admin writes mps" on public.mps for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin writes terms" on public.mp_terms for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin writes identifiers" on public.mp_identifiers for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin writes releases" on public.releases for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin inserts lines" on public.expense_lines for insert
  with check (public.is_admin());
create policy "admin writes quarters" on public.quarters for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin writes invitations" on public.invitations for all
  using (public.is_admin()) with check (public.is_admin());
create policy "admin publishes answers" on public.published_answers for insert
  with check (public.is_admin());
create policy "office or admin withdraws" on public.answer_withdrawals for insert
  with check (
    public.is_admin()
    or exists (select 1 from public.published_answers p
               where p.id = published_answer_id and public.is_office_member(p.mp_id))
  );

create index on public.expense_lines (mp_id);
create index on public.mp_identifiers (mp_id);
create index on public.mp_terms (mp_id, started_on);
create index on public.published_answers (mp_id, quarter_id);
create index on public.submissions (quarter_id);
