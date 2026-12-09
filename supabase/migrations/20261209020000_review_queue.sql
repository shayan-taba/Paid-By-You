-- One review queue for everything the importers and checks can't decide on their own.
-- Each item says where it came from, what was seen and what accepting it does. I decide
-- with `pnpm review` (or in Supabase Studio); the importers then act on my decisions.

create type public.review_kind as enum (
  'suggested_link',        -- provisional MP probably is this Member Terms member
  'loose_match',           -- matched by short name or profile address, not an exact name
  'ambiguous_match',       -- a name fits more than one MP; pick one
  'new_mp',                -- created a provisional MP (info)
  'not_returned',          -- open term of an MP not in the new Parliament
  'departure',             -- sitting MP no longer on the current MPs page
  'new_on_page',           -- on the current MPs page but not in the database
  'details_changed',       -- party or electorate differs from parliament.nz
  'unmatched_release_name',-- a release name matched no MP; pick one
  'release_warning',       -- totals or period checks failed for a release
  'check_failed'           -- a scheduled check couldn't read its source
);

create type public.review_status as enum ('open', 'accepted', 'rejected', 'done');

create table public.review_items (
  id bigint generated always as identity primary key,
  kind public.review_kind not null,
  source text not null,                 -- member_terms, parliament_nz, release, check
  batch text not null,                  -- the run it belongs to: "release 2026-07-01", "parliament 55",
                                        -- "backfill", "weekly". Reviewed together.
  dedupe_key text not null,             -- same problem seen again -> same item, not a new one
  title text not null,                  -- one line, shown in the list
  detail text,                          -- what was seen, and what accepting will do
  mp_id uuid references public.mps (id),
  candidate_mp_ids uuid[] not null default '{}',
  payload jsonb not null default '{}'::jsonb,
  status public.review_status not null default 'open',
  decision jsonb,                       -- e.g. {"pick": "<mp id>"} or {"ended_on": "2026-11-07"}
  note text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  decided_at timestamptz,
  applied_at timestamptz,               -- when an importer acted on the decision
  check (status = 'open' or decided_at is not null)
);

-- Only one live item per problem: open, or decided but not yet acted on by an importer.
create unique index review_items_live_key on public.review_items (dedupe_key)
  where status = 'open' or (status in ('accepted', 'rejected') and applied_at is null);
create index on public.review_items (status, kind);
create index on public.review_items (batch, status);

alter table public.review_items enable row level security;
create policy "admin reads review items" on public.review_items for select using (public.is_admin());
create policy "admin decides review items" on public.review_items for update
  using (public.is_admin()) with check (public.is_admin());

-- What Studio shows as "the queue": open items first, newest first, with MP names.
create view public.review_queue
with (security_invoker = true)
as
select r.id, r.status, r.batch, r.kind, r.source, r.title, r.detail,
       m.full_name as mp,
       (select array_agg(c.full_name order by c.full_name)
          from public.mps c where c.id = any (r.candidate_mp_ids)) as candidates,
       r.decision, r.note, r.created_at, r.last_seen_at, r.decided_at, r.applied_at
from public.review_items r
left join public.mps m on m.id = r.mp_id
order by (r.status = 'open') desc, r.created_at desc;
