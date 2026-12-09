# Development setup

## Prerequisites

| Tool | Version | Install |
| --- | --- | --- |
| Node.js | 24 LTS | `nvm install 24 && nvm use 24` |
| pnpm | 12 | `npm install -g pnpm@12` |
| OrbStack | current | `brew install orbstack` (macOS). Any Docker-compatible engine works, for the local database |

## First run

```bash
git clone <repo-url> paid-for-you && cd paid-for-you
pnpm install
pnpm db:start                 # starts Supabase in containers (OrbStack must be running); prints the API URL and publishable key
cp .env.example .env.local    # paste the URL and publishable key in
pnpm db:test                  # access-rule and immutability tests
mkdir -p src/types && pnpm db:types
pnpm dev                      # http://localhost:3000
```

`.env.local` is ignored by git. The publishable key is designed to be public. The secret key is only used by scripts and server routes and never goes in the repo.

For the import scripts, set `SUPABASE_SECRET_KEY` in `.env.local` to the local **service role key**: `pnpm exec supabase status -o env` prints it as `SERVICE_ROLE_KEY`. Some CLI versions reject the `sb_secret_` key for database calls (`PGRST301 Expected 3 parts in JWT`). In production, use the project's secret key.

Local emails, including sign-in codes, are caught by Mailpit at http://127.0.0.1:54324. Supabase Studio is at http://127.0.0.1:54323.

## Signing in locally

Self sign-up is off (ADR-003), so create an office user by hand:

1. Studio → Authentication → Add user, with any email.
2. In the Studio SQL editor:
   ```sql
   insert into office_members (user_id, mp_id, role)
   select u.id, m.id, 'mp' from auth.users u, mps m
   where u.email = 'someone@example.com' and m.slug = 'example-mp';
   ```
3. Go to http://localhost:3000/office/sign-in, enter the email, and copy the 6-digit code from Mailpit.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm exec playwright install chromium   # once
pnpm test:e2e
pnpm build
```

The same checks run in GitHub Actions on every pull request.

## Database changes

```bash
pnpm exec supabase migration new <name>   # creates supabase/migrations/<timestamp>_<name>.sql
pnpm db:reset                             # re-applies all migrations and seed.sql
pnpm db:test
pnpm db:types
```

Never edit a migration that has already been merged. Add a new one.

## MPs and their terms

The data.govt.nz Member Terms CSV is the source of truth (ADR-013). parliament.nz fills the gap after an election until the CSV catches up. Every import is a dry run first and writes a review CSV to `data/`; add `--commit` once it looks right.

### First time

```bash
# 1. The last Parliament, from data.govt.nz. Download "Members of Parliament - Member Terms"
#    (CSV, CC BY 4.0) to data/member-terms.csv.
pnpm import:members --terms data/member-terms.csv
pnpm import:members --terms data/member-terms.csv --commit

# 2. The incoming Parliament, from the parliament.nz current MPs page.
pnpm exec playwright install chromium   # once
pnpm mps:import-current --parliament 55 --elected-on 2026-11-07
pnpm mps:import-current --parliament 55 --elected-on 2026-11-07 --commit

# 3. After the swearing-in.
pnpm mps:import-current --parliament 55 --elected-on 2026-11-07 --sworn-in --commit
```

Step 2 refuses to run until step 1 has loaded MPs from the CSV (so returning MPs aren't duplicated). It matches returning MPs by name (including the formal name on their photo) and gives them a term with status `elected`. New MPs are created as provisional records, with no MemberID yet. MPs from the last Parliament who aren't on the page get their open term flagged "not returned", not ended. Names that match more than one MP are skipped and listed in the review file for me to sort out.

If parliament.nz blocks the browser, try `--headed`, or save the page from a normal browser (File > Save Page As, HTML only) and pass `--html data/current-mps.html`.

### When the CSV is updated

The weekly check emails me when data.govt.nz publishes a new file. Download it over `data/member-terms.csv`, then:

```bash
pnpm import:members --terms data/member-terms.csv                   # review the suggested links
pnpm import:members --terms data/member-terms.csv --accept-links --commit
```

Provisional MPs are only linked to a MemberID with `--accept-links`, after I've checked the suggestions. The CSV's terms then replace the provisional ones, with real end dates and reasons for leaving.

### Fixing a record by hand

Use Supabase Studio's table editor on `mps` or `mp_terms`:

1. Edit the row (for example set `status` to `ended`, with `ended_on` and `reason_for_leaving`).
2. Tick `manual_override` and write why in `override_note`. Importers and checks then leave that row alone.
3. Untick `manual_override` later to hand the row back to the importers.

Every update or delete of an MP or term is copied to `record_changes`, so a mistake can be undone.

### Photos

Photos on parliament.nz are excluded from Parliament's CC BY licence, so only each photo's source URL is stored (`mps.photo_source_url`). A photo appears on the site only when both of these are true:

- `site_settings.show_mp_photos` is on. This is the global switch, off by default.
- That MP's `photo_permission` records how reuse was cleared, for example "Written permission, Parliamentary Service, 10 January 2027".

## Review queue

Anything an importer or check shouldn't decide on its own goes into one queue, the `review_items` table. Nothing waits in separate files. Each item says where it came from, which batch (run) it belongs to, what was seen, and what accepting or rejecting it does.

```bash
pnpm review                                   # what's waiting, grouped by batch
pnpm review list --batch "parliament 55"      # the items in one batch
pnpm review show 12                           # one item, with what accept/reject will do
pnpm review accept 12 13                      # accept
pnpm review accept 15 --pick carmel-sepuloni  # accept, choosing the MP
pnpm review accept 16 --ended-on 2026-11-06 --reason "Not re-elected"
pnpm review reject 17 --note "different person"
```

Ending a term and adding a name variant happen as soon as you accept. Links, loose matches, picks and release warnings are applied by the next run of the import that raised them, so re-run it after deciding. Supabase Studio shows the same queue in the `review_queue` view.

**By how often it happens:**

| When | Batch | Typical items | How to clear them |
| --- | --- | --- | --- |
| Every quarter: release import | `release <start date>` | Names that match no MP, totals warnings | `pnpm review list --batch "release 2026-07-01"`, then a `--pick` or reject for each. Usually 0 to 3 items. |
| Weekly check | `weekly` | MP left the page, new MP on the page, party or electorate changed, a check failing | The weekly email lists them. Accept with `--ended-on` once a departure is confirmed. |
| New Member Terms CSV | `member terms <file>` | Suggested links for provisional MPs | `pnpm review list --batch "member terms ..."`, then accept or reject. |
| New Parliament | `parliament <n>` | Loose matches (middle names, name changes), ambiguous names, new MPs, MPs not returned | Usually dozens of items: use the CSV export below. |
| One-off backfill (for example loading the 54th Parliament) | Pass `--batch backfill` to each import | Everything above, all at once | Use the CSV export below. |

**Big batches.** Export the batch to a spreadsheet, fill in the `decision` column (and `pick`, `ended_on` or `reason` where needed), and import it back:

```bash
pnpm review export --batch "parliament 55"    # writes data/review-parliament-55.csv
pnpm review import data/review-parliament-55.csv
```

Blank rows are skipped, so you can do part of a batch now and the rest later. For a kind you've checked as a whole, `pnpm review accept --batch "parliament 55" --kind loose_match --all` accepts them all at once.

## Scheduled checks

Checks only detect and report. They never import anything, and they never end a term (ADR-014).

| Check | Runs on | When | Emails me when |
| --- | --- | --- | --- |
| `pnpm job:weekly`: new Member Terms CSV, and current MPs page vs database | Spare PC | Weekly | Something changed, or a check starts failing |
| `/api/cron/heartbeat` | Vercel cron (Hobby, free) | Daily | The weekly checks haven't reported for 8 days |

parliament.nz and data.govt.nz both block data-centre traffic, so the weekly job runs with a real Chromium on a home connection and posts its results to the site. The PC only holds `CRON_SECRET`, never the Supabase secret key.

**Email (free).** Create a [Resend](https://resend.com) account with the address the reports should go to (free tier: 3,000 emails a month, 100 a day). Without a verified domain, Resend sends from `onboarding@resend.dev` and only to that address, which is all this needs. Create an API key with "Sending access".

**Vercel environment variables** (Production): `SUPABASE_SECRET_KEY`, `CRON_SECRET` (generate with `openssl rand -hex 32`), `RESEND_API_KEY` and `REPORT_EMAIL`. Vercel sends `CRON_SECRET` with each cron call automatically.

**Spare PC:**

```bash
git clone <repo-url> paid-for-you && cd paid-for-you
pnpm install
pnpm exec playwright install chromium
```

Its `.env.local` needs only `SITE_URL` (the production URL), `CRON_SECRET` (same value as Vercel) and `MEMBER_TERMS_DATASET_ID` (the part after `/dataset/` in the Member Terms dataset's address on catalogue.data.govt.nz). Run `pnpm job:weekly` once by hand, then schedule it:

- Windows: `schtasks /Create /SC WEEKLY /D MON /ST 09:00 /TN "Paid For You weekly checks" /TR "cmd /c cd /d C:\path\to\paid-for-you && pnpm job:weekly >> data\weekly.log 2>&1"`. In Task Scheduler, also tick "Run task as soon as possible after a scheduled start is missed".
- macOS or Linux: `crontab -e`, then `0 9 * * 1 cd /path/to/paid-for-you && pnpm job:weekly >> data/weekly.log 2>&1`.

If the PC is off for a while, run `pnpm job:weekly` from the laptop with the same three variables. The results are in the `source_checks` table.

## Importing a quarterly release

Download the release's xlsx and PDF from data.govt.nz into `data/` (ignored by git), then:

```bash
pnpm ingest --xlsx data/2026Q3.xlsx --xlsx-url <xlsx link> \
  --pdf data/2026Q3.pdf --pdf-url <pdf link> \
  --from 2026-07-01 --to 2026-09-30
```

This is a dry run. It prints any warnings (totals that don't add up, unknown columns) and writes `data/2026Q3.xlsx.review.csv`. Check the CSV against the PDF, then run the same command with `--commit` to save an unpublished release version. `SUPABASE_SECRET_KEY` must be set in `.env.local`.

If a name can't be matched to an MP, the import stops and lists it. First make sure the latest Member Terms file is imported. For a known MP printed a new way, add the variant:

```sql
insert into mp_identifiers (mp_id, kind, value)
select id, 'name', 'smith, jane' from mps where slug = 'jane-smith';
```

For MPs who are genuinely new and in neither the Member Terms file nor the parliament.nz import, re-run with `--add-missing-mps`, then check the created MPs' names and slugs. They are created as provisional records (`source = release`) and linked later with `import:members --accept-links`.

A quarter that spans an election (for example October to December 2026) is linked to both Parliaments. Each MP's figure for it can't be split, and the site says so.

## Deploying

**Supabase:** project in **Oceania (Sydney)**. Then:

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref <ref>
pnpm exec supabase db push
```

In the dashboard:

- Email templates: paste `supabase/templates/otp.html` into **Magic link** and **Confirm signup**, so only a code is sent.
- Sign In / Providers: turn off **Allow new users to sign up** and set Email OTP expiry to 900 seconds.
- SMTP: use the project's own domain, with SPF, DKIM and DMARC.
- Plan: Pro before launch, for daily backups and no pausing (ADR-014).

**Vercel:** import the repo. `vercel.json` pins functions to Sydney (`syd1`) and schedules the daily heartbeat. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, plus the variables under "Scheduled checks", and add the Vercel domain to Supabase's Auth URL settings.

## Project structure

```
.github/                    CI, Dependabot, pull request template
docs/                       Charter, decision log, this guide
e2e/                        Playwright tests with axe accessibility checks
scripts/ingest/             Offline import of releases and the Member Terms CSV (ADR-009, ADR-013)
scripts/mps/                Incoming Parliament from parliament.nz
scripts/jobs/               Weekly checks for the spare PC
src/
  app/                      Routes: home, office portal and sign-in
  app/api/cron/             Endpoints for the scheduled checks (CRON_SECRET only)
  lib/data/                 Shared source readers, name matching, check logic and email reports
  lib/env.ts                Validated environment variables
  lib/supabase/             Browser, server and proxy clients
  lib/validation/           Zod schemas shared by client and server
  proxy.ts                  Refreshes the session; guards /office and /admin
  theme.ts                  MUI theme
supabase/
  config.jsonc              Local Supabase config
  migrations/               Schema, RLS and append-only triggers (ADR-013)
  tests/database/           pgTAP tests
  templates/otp.html        Sign-in code email
  seed.sql                  Fictional local data
vercel.json                 Sydney region and the daily heartbeat cron
```
