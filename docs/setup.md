# Development setup

> **Note.** This guide describes the code as it is now. Parts of it (office sign-in, the office portal, the compare page) are replaced by v2; it will be updated as each phase of the [v2 build plan](v2-build-plan.md) lands.

## Prerequisites

| Tool | Version | Install |
| --- | --- | --- |
| Node.js | 24 LTS | `nvm install 24 && nvm use 24` |
| pnpm | 12 | `npm install -g pnpm@12` |
| OrbStack | current | `brew install orbstack` (macOS). Any Docker-compatible engine works, for the local database |

## First run

```bash
git clone <repo-url> paid-by-you && cd paid-by-you
pnpm install
pnpm db:start                 # starts Supabase in containers (OrbStack must be running); prints the API URL and publishable key
cp .env.example .env.local    # paste the URL and publishable key in
pnpm db:test                  # database tests, on a fresh database of their own
mkdir -p src/types && pnpm db:types
pnpm dev                      # http://localhost:3000
```

`.env.local` is ignored by git. The publishable key is designed to be public. The secret key is only used by scripts and server routes and never goes in the repo.

For the import scripts, set `SUPABASE_SECRET_KEY` in `.env.local` to the local **service role key**: `pnpm exec supabase status -o env` prints it as `SERVICE_ROLE_KEY`. Some CLI versions reject the `sb_secret_` key for database calls (`PGRST301 Expected 3 parts in JWT`). Keep `.env.local` on the local database: the scripts refuse a hosted URL there. Production commands use `.env.production.local` through `pnpm prod` (see "Production commands").

Local emails, including sign-in codes, are caught by Mailpit at http://127.0.0.1:54324. Supabase Studio is at http://127.0.0.1:54323.

The sign-in email should have the subject "Your sign-in code" and a 6-digit code (`supabase/templates/otp.html`). If it says "Your sign-in link" with a button instead, the local stack is running on Supabase's default template, because it only reads `supabase/config.jsonc` when it starts. Running `supabase start` again doesn't reload it. Run `pnpm exec supabase stop`, then `pnpm exec supabase start`, and ask for a new code.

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

If buttons, dropdowns and text boxes stop responding in `pnpm dev` (labels stay over what you
type, picking a quarter does nothing), the page's scripts are being blocked: `next dev` only
serves them to addresses it trusts. `localhost` and `127.0.0.1` are allowed in
`next.config.ts` (`allowedDevOrigins`); to test from another device on your network, add its
address there and restart `pnpm dev`. The terminal shows "Blocked cross-origin request" when
this happens.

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

The browser tests read the database, and expect the fictional test data in
`e2e/fixtures/seed.sql` (36 "Test MP" records, two quarters, one answer). In CI the e2e job starts
local Supabase, applies every migration and loads that file. Locally, load it once into a
database you don't mind filling with test MPs:

```bash
pnpm db:reset    # wipes the local database: skip it to keep your dev data, and use a spare one
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f e2e/fixtures/seed.sql
```

Without a database or its test data, the tests stop at once with a message saying which.

## Database changes

```bash
pnpm exec supabase migration new <name>   # creates supabase/migrations/<timestamp>_<name>.sql
pnpm exec supabase migration up          # applies new migrations, keeps your data
pnpm db:reset                             # re-applies all migrations and seed.sql (wipes data)
pnpm db:test
pnpm db:types
```

`pnpm db:test` starts a second, throwaway Supabase database next to the dev one (its own
project id, ports 100 higher), applies every migration from scratch, runs the tests, then
stops it and deletes its data. Tests always start from the same known state, and nothing in
the dev database (sent rounds, imported MPs) can make them pass or fail. It takes a minute or
so. `pnpm db:test:dev` runs the same tests against the dev database for a quicker check while
writing a test; if that fails and `pnpm db:test` passes, the difference is local data.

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

`pnpm mps:import-current` records the photo URL for every MP on the current MPs page. The site links to that URL; Next.js's image optimiser fetches it and serves a resized, cached copy. Nothing is downloaded into the repo or the database. Former MPs have no photo and show initials.

```bash
pnpm photos
pnpm photos on
pnpm photos allow --all --permission "Written permission, Parliamentary Service, 10 January 2027"
pnpm photos allow <slug> --permission "..."
pnpm photos revoke <slug>
pnpm photos off
```

These change whichever database `.env.local` points at, so turning photos on locally to preview them doesn't affect production. Don't run `on` against production until the Parliamentary Service has given permission. Restart `pnpm dev` after a change; pages are cached for an hour.

## Email

All email goes through [Brevo](https://www.brevo.com): invitations and reminders to MPs, sign-in codes, and my own reports. The free plan sends [300 emails a day](https://help.brevo.com/hc/en-us/articles/208580669), and a quarter needs about 130 invitations, 130 reminders and some sign-in codes. Nothing is sent from my own IP address: the scripts can run on the laptop or the spare PC, and Brevo's servers do the sending.

The free plan adds a small "Sent with Brevo" line to each email. If that looks out of place to MPs' offices, Brevo's Starter plan removes it, or set `EMAIL_PROVIDER=ses` for Amazon SES ([about $0.16 per 1,000 emails](https://aws.amazon.com/ses/pricing/)). The provider is one setting in `.env.local`; see `src/lib/mailer.ts`.

**Set up, once:**

1. Create a Brevo account and add the site's domain under Senders, Domains. Brevo lists the DNS records to add (a verification code, DKIM and DMARC). Add them all, and wait for Brevo to show the domain as authenticated.
2. SPF: if the domain already has an SPF record (one TXT record starting `v=spf1`), add the include Brevo gives you to it rather than creating a second one. A domain can only have one SPF record.
3. DMARC: start with `v=DMARC1; p=none; rua=mailto:<your address>` at `_dmarc`. After a few weeks of clean reports, change `p=none` to `p=quarantine`.
4. Add a sender, for example "Paid By You" on `hello@` the domain. Use the same sender for everything.
5. Create an API key (SMTP and API, API keys) and put it in `.env.local` as `BREVO_API_KEY`, with `EMAIL_PROVIDER=brevo` and the `DISCLOSURE_*` settings from `.env.example`.
6. Sign-in codes: in the Supabase dashboard, Authentication, Emails, SMTP Settings, turn on custom SMTP with host `smtp-relay.brevo.com`, port `587`, your Brevo SMTP login as the username and an SMTP key as the password (both under SMTP and API, SMTP). Use the same sender name and address. Then, under Rate Limits, allow at least 60 emails an hour.
7. In Authentication, Sessions, set a 12-hour time-box if your plan has it (ADR-003). Locally it's set in `supabase/config.jsonc`.
8. Invitations and reminders go out as plain text with a light HTML version. Brevo can add open tracking and rewrite links in HTML emails, which the design rules rule out (ADR-003, rule 7). In Brevo's transactional settings, turn off open and click tracking, then send yourself a test with `pnpm disclosure invite <round> --test-to you@example.nz` and check that the answer link still goes straight to the site.

Locally, sign-in codes never leave the computer: they appear in Mailpit at http://127.0.0.1:54324.

**Daily cap.** `EMAIL_DAILY_CAP` (default 150) is how many emails the scripts send in a New Zealand day. That covers a full invitation run and keeps half of Brevo's free 300 for answer-bot replies, codes and reports. When it's reached, the script stops and says so; run the same command the next day. Nobody is emailed twice: each row is claimed before sending, and a run that stops mid-send lists anything unconfirmed for `pnpm disclosure release`.

## Answer bot

Offices answer by emailing a filled answer block to answers@ (ADR-003, ADR-020, ADR-021). Cloudflare Email Routing receives it and a small Worker posts it to `/api/inbound/answers` (setup: [receiving-email.md](receiving-email.md)); `src/lib/bot/handle.ts` stores it, checks the sender, publishes or refuses, and replies through the same provider as everything else.

**Test mode is the default.** Unless `ANSWER_BOT_MODE=live` is set, the bot:

- accepts an answer for an MP only from that MP's testing address, `<slug>@mailpit.test` (the same addresses test-round invitations go to), and never from an official or staff address;
- needs no DMARC result, since Mailpit and hand-made test emails have none;
- replies only to `@mailpit.test` addresses, so an office is never emailed;
- checks staff changes but doesn't store them (staff addresses must be on parliament.govt.nz).

Live, the reverse: testing addresses are refused and never replied to, and test rounds (quarters before 2027) don't exist to the bot. Set `ANSWER_BOT_MODE=live` only in Vercel's Production environment, and only after Phase 0's provider test.

**Trying it locally.** No email client is needed: Mailpit only catches mail, it can't send a reply.

```bash
pnpm disclosure                                    # find the round id
pnpm disclosure answer-file <round> <slug>         # writes the MP's blank block to data/disclosure/test-answers/
# fill in the file in any editor and save it
pnpm disclosure receive data/disclosure/test-answers/<slug>-<quarter>.txt
pnpm disclosure messages --since 1d                # what came in and what happened
```

`receive` sends the file to the bot as an email from the MP's testing address, `<slug>@mailpit.test`. The bot's reply goes to Mailpit (http://127.0.0.1:54324) with `EMAIL_PROVIDER=mailpit`, or is printed with any other provider. Each run is a new email, so running it again sends a new answer that replaces the last. A saved `.eml` file works too.

`receive` refuses to run in live mode or against anything but the local database. With a provider other than Mailpit it prints the reply instead of sending it.

**Other senders.** `receive <file.txt> --from <address>` sends the file from any address, with a made-up mail check (`--dmarc pass`, the default, or `--dmarc fail`), and checks the sender as the live bot would. Use it to see the "Not accepted" replies: a Gmail address, an unlisted parliament.govt.nz staffer, or another MP's address. The reply goes to Mailpit, addressed to `<address with @ as _at_>@mailpit.test`, never to the address itself. Test rounds don't exist to the live checks, so an allowed address gets "wasn't asked about that quarter"; use plain `receive` for accepted answers.

**Checks.** `src/lib/bot/bot.test.ts` (headers, sender checks, test mode, staff, summary) runs with `pnpm test`. `src/lib/bot/handle.db.test.ts` runs the bot against a real database in test mode; CI runs it after the browser tests, and locally it runs with `BOT_DB_TEST=1` and the local service key in `SUPABASE_SECRET_KEY`. It adds a round for a far-future quarter and unsends it afterwards.

**Settings** (`.env.example`): `INBOUND_SECRET`, `INBOUND_AUTHSERV_ID` (the receiving server's id in its `Authentication-Results` header; only that header is trusted), `ANSWER_BOT_MODE`, `ANSWER_BOT_FROM`, plus `SITE_URL` and `DISCLOSURE_CONTACT`.

**Daily job.** `/api/cron/answer-bot` (Vercel cron, 19:30 UTC) finishes any message whose handling stopped part way, applies ADR-005's purge periods, and emails `REPORT_EMAIL` a summary of refusals, failed sender checks and failed replies, if there were any.

**Limits.** 20 emails an hour and 60 a day per sender; over that, emails are kept but not read, with one notice an hour. Every refusal to an allowed sender gets a reply. Senders who fail the check get one "not accepted" reply a day, and only when their own domain's DMARC check passed, so forged addresses never get mail.

## Party colours

Party names and colours are in `config/parties.json`. Each party lists the forms its name takes in the files under `matches`. A new party only needs an entry there; until then it shows its name as published with a grey marker. Colours appear only as a small dot next to the name.

## Review queue

For what to run in each situation and how to decide each kind of item, see [data-runbook.md](data-runbook.md).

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
| Every quarter: release imports | `parliament <start date>`, `executive <start date>` | Names that match no MP, totals warnings, a new column | `pnpm review list --batch "parliament 2026-07-01"`, then `--pick`, `--map-to` or reject for each. Usually 0 to 3 items. |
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
| `/api/cron/release-reminder` | Vercel cron (Hobby, free) | 8am NZDT / 7am NZST, 21st–28th of Feb, May, Aug, Nov | Today is the expected day for a new members' expense release (4th Thursday of the month), so check parliament.nz and ingest it |

parliament.nz and data.govt.nz both block data-centre traffic, so the weekly job runs with a real Chromium on a home connection and posts its results to the site. The PC only holds `CRON_SECRET`, never the Supabase secret key.

**Email.** Reports go through the same Brevo account as everything else (see "Email").

**Vercel environment variables** (Production): `SOURCE_CODE_URL` (optional: the repository's address, shown as a "Source code" link), `DONATE_URL` (optional: `https://buymeacoffee.com/paidbyyounz`, shown as "Buy me a coffee" in the footer and on the How it works page; blank hides it), `SUPABASE_SECRET_KEY`, `CRON_SECRET` (generate with `openssl rand -hex 32`), `BREVO_API_KEY`, `REPORT_EMAIL` and `REPORT_FROM`. Vercel sends `CRON_SECRET` with each cron call automatically.

**Spare PC:**

```bash
git clone <repo-url> paid-by-you && cd paid-by-you
pnpm install
pnpm exec playwright install chromium
```

Its `.env.local` needs only `SITE_URL` (the production URL), `CRON_SECRET` (same value as Vercel) and `MEMBER_TERMS_DATASET_ID` (the part after `/dataset/` in the Member Terms dataset's address on catalogue.data.govt.nz). Run `pnpm job:weekly` once by hand, then schedule it:

- Windows: `schtasks /Create /SC WEEKLY /D MON /ST 09:00 /TN "Paid By You weekly checks" /TR "cmd /c cd /d C:\path\to\paid-by-you && pnpm job:weekly >> data\weekly.log 2>&1"`. In Task Scheduler, also tick "Run task as soon as possible after a scheduled start is missed".
- macOS or Linux: `crontab -e`, then `0 9 * * 1 cd /path/to/paid-by-you && pnpm job:weekly >> data/weekly.log 2>&1`.

If the PC is off for a while, run `pnpm job:weekly` from the laptop with the same three variables. The results are in the `source_checks` table.

## Importing a quarterly release

Step-by-step commands and review decisions are in [data-runbook.md](data-runbook.md).

There are two releases each quarter, and the same command reads both:

- Parliamentary Service's "Members Expense Disclosure", from parliament.nz or data.govt.nz.
- DIA's "Members of the Executive Expenses", from dia.govt.nz (ADR-016). These are shown on ministers' pages, but in v1 ministers aren't invited to explain them.

Save the downloads, under any names, into `data/parliamentary-disclosure/` and `data/ministerial-disclosure/`. Git ignores both. The importer works out which release a file is from its header, and the quarter from its title, so files never need renaming.

**A whole folder at once.** This is the usual way, for the backfill and for each new quarter:

```bash
pnpm ingest --dir data/parliamentary-disclosure
pnpm ingest --dir data/parliamentary-disclosure --commit
```

It reads every xlsx, oldest quarter first, and prints one line per file. On `--commit`:

- A file already imported (same SHA-256) is skipped.
- A file that stops for review doesn't stop the others.
- Two different files for the same quarter are both skipped until you keep only one. A correction is imported on its own with `--xlsx`.

Source links are optional at import. To add them, put a `sources.csv` in the folder with the columns `file,xlsx_url,pdf_url,from,to`, then run the same `--commit` again. `from` and `to` (YYYY-MM-DD) are only for a file whose title can't be read; a title with a misspelt month is read but raised for review. It fills in links on releases already imported. A release can't be published without its xlsx link.

**One file:**

```bash
pnpm ingest --xlsx data/parliamentary-disclosure/<file>.xlsx
```

This is a dry run. It prints:

- the source and quarter;
- every column, with what it maps to;
- any warnings, such as totals that don't add up;
- any column that isn't mapped.

It also writes a `<file>.xlsx.review.csv` next to the file. Check it against the PDF, then save an unpublished release version:

```bash
pnpm ingest --xlsx data/parliamentary-disclosure/<file>.xlsx --xlsx-url "https://..." --commit
```

`--pdf` and `--pdf-url` are optional. `--from` and `--to` are only needed if the title doesn't name the quarter, and if you give them they're checked against the title.

**When something isn't recognised, the commit stops and puts it in the review queue** under the batch `parliament 2026-07-01` or `executive 2026-07-01`:

| What | How to clear it |
| --- | --- |
| Unknown column | `pnpm review accept <id> --map-to travel` adds it to `config/expense-columns.json`. Groups: `accommodation_wellington`, `accommodation_other`, `travel`, `total`, `reported_separately`. Roles: `party`, `member`, `cost_centre`, `display_name`, `ignore`. Optional: `--key`, `--name`, and `--not-in-total`. Editing the file by hand works too. Commit the file change to git. |
| Name that matches no MP | `pnpm review accept <id> --pick <slug>` if it's a known MP, or reject it if it's a genuinely new MP. |
| Totals that don't add up, or a title for another quarter | Check the file, then accept to let this exact file through, or reject. |

After deciding, run the same `--commit` command again.

**Publishing.** Releases are saved unpublished, and the public pages only read published ones. Once the links are in and the figures checked:

```bash
pnpm releases
pnpm releases publish <id-prefix>
pnpm releases publish --all
```

`--all` publishes every unpublished release that has its xlsx link and lists any it skipped.

A quarter that spans an election, such as October to December 2023 or 2026, gives one figure per MP that can't be split. Each figure is linked to the Parliaments its MP sat in during the quarter, using the term dates (the `expense_line_parliaments` view):

- **An MP who left at the election** is linked to the old Parliament only, so their spending never appears under the new one.
- **An MP elected for the first time** is linked to the new Parliament only.
- **A returning MP** is linked to both, and `spans_election` is true, so the site labels the figure as covering both.
- **An MP with no term overlapping the quarter** stops the import with a review item. Accepting it saves the figure with no Parliament, and the site shows it as costs processed after the MP left. The October to December 2023 release also lists MPs from the 53rd Parliament who weren't re-elected. Import the Member Terms file with `--since 53` before importing it. Otherwise about 35 names will come up as unmatched.

## Production commands

The data commands (ingest, review, releases, disclosure, photos, import:members, mps:import-current) run from your own computer. Against production, run them through `pnpm prod`:

```
pnpm prod releases                          # read-only: runs straight away
pnpm prod releases publish --all            # may write: asks you to type "prod"
pnpm prod disclosure invite <round> --send
```

- `pnpm prod` reads `.env.production.local` (gitignored) and nothing else: the hosted project's `NEXT_PUBLIC_SUPABASE_URL` and secret key (`SUPABASE_SECRET_KEY`, Settings > API keys), plus the email and `DISCLOSURE_*` settings for sending. Copy `.env.example` to start it. Keep it off shared or synced folders.
- It prints the database it's about to use. Anything that isn't a plain listing (releases, review list/show/find, disclosure list/status/emails, and ingest without `--commit`) asks you to type "prod" first.
- `.env.local` stays on the local database. If it ever points at a hosted one, every script stops and says so, so an edit there can't quietly turn local commands into production ones.
- The secret key never goes in Vercel's `NEXT_PUBLIC_` variables. Vercel has its own copy for the server routes.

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

**Vercel:** import the repo. `vercel.json` pins functions to Sydney (`syd1`) and schedules the daily heartbeat and the release-day reminder. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, plus the variables under "Scheduled checks" and "Domains and search engines", and add the site's domain to Supabase's Auth URL settings.

## Domains and search engines

The site lives at **paidbyyou.nz**. `src/lib/site.ts` holds that name and the other domains that only redirect to it.

**Before launch** (and on every preview), nothing is indexed: `robots.txt` says `Disallow: /` and every page carries `noindex`. That's the default, so a staging deploy can't end up in Google early.

**Vercel environment variables (Production):**

- `NEXT_PUBLIC_SITE_URL=https://paidbyyou.nz`: the address used in canonical links, share cards, the sitemap and structured data.
- `SITE_INDEXABLE=true`: set this on launch day, then redeploy (it's read at build time). It only takes effect on the Production environment, so leave it unset for Preview.
- Optional `GOOGLE_SITE_VERIFICATION` / `BING_SITE_VERIFICATION`: only if you verify with a meta tag instead of DNS.

**Domains (Vercel, Settings, Domains):** add `paidbyyou.nz` as the primary domain. Add `www.paidbyyou.nz`, `paidbyou.nz`, `paidbyyou.co.nz` and `paid-by-you.nz` (each with `www.`), each set to **Redirect to paidbyyou.nz** with **308 Permanent**. `next.config.ts` does the same redirects as a backstop, and `src/proxy.ts` sends the production `*.vercel.app` address to the real domain (except `/api`, for the scheduled jobs). Add `https://paidbyyou.nz` to Supabase's Auth URL settings.

**After launch:**

1. Google Search Console: add a **Domain** property for `paidbyyou.nz`, verify it with the DNS TXT record, then submit `https://paidbyyou.nz/sitemap.xml` under Sitemaps.
2. Bing Webmaster Tools: import the site from Search Console (one click), which also covers DuckDuckGo and Ecosia.
3. Check a page with Google's Rich Results Test (structured data) and a share preview with opengraph.xyz.

**What the code does:**

| Where | What |
| --- | --- |
| `src/app/robots.ts` | Closed before launch. After: open, except `/office/` (but not `/office/terms`), `/respond/`, `/api/`, `/admin/`, and the sitemap address. |
| `src/app/sitemap.ts` | The fixed pages, every MP, every MP's quarter pages and every round, dated by when the figures were published. Built on request from cached data. |
| `src/lib/seo/meta.ts` | `pageMeta()`: title, description, canonical address, Open Graph and X card text for a page. |
| `src/lib/seo/descriptions.ts` | The same factual wording for every MP, quarter and round. No figures or rankings. |
| `opengraph-image.tsx` (site, `/mps/[slug]`, `/responses/[quarter]`) | 1200×630 share pictures: logo, name, party and seat, site address. No photos, dollar figures or party colours. |
| `src/lib/seo/structured-data.ts` | `WebSite` and `Organization` on the home page, `Dataset` on `/data` (Google Dataset Search), breadcrumbs on MP and quarter pages. |
| `src/app/not-found.tsx` | The 404 page. An unknown MP, quarter or round shows it with `noindex`. (With partial prerendering the status is 200, because the page shell is sent before the address is checked; search engines go by the noindex.) |

Sorted views (`/responses?sort=…`) point at the plain address. Compare with chosen MPs is `noindex, follow`: it can be shared, with the MPs' names in the title, but isn't listed in search. A filtered CSV (`?mp=…`) is sent with `X-Robots-Tag: noindex`; the whole files can be found. The office, team, invitation, sign-in and answer-link pages are all `noindex`.

If an MP's slug ever changes, add a redirect from the old one in `next.config.ts` so links and search results keep working.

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
  lib/site.ts               The site's address, redirect domains and the launch noindex switch
  lib/seo/                  Page metadata, sitemap, robots, share cards and structured data
  lib/supabase/             Browser, server and proxy clients
  lib/validation/           Zod schemas shared by client and server
  proxy.ts                  Refreshes the session; guards /office and /admin; *.vercel.app redirect
  theme.ts                  MUI theme
supabase/
  config.jsonc              Local Supabase config
  migrations/               Schema, RLS and append-only triggers (ADR-013)
  tests/database/           pgTAP tests
  templates/otp.html        Sign-in code email
  seed.sql                  Fictional local data
vercel.json                 Sydney region, the daily heartbeat and release-day reminder crons
```
