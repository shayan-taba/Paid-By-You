# Data runbook

How to load MPs and expense releases, run each quarter's invitations, and handle what MPs' offices send back. Setup (keys, providers, Cloudflare) is in [setup.md](setup.md); the reasons behind each rule are in the ADRs.

**The rule behind every decision:** only link a figure or a name to an MP when you're sure it's the same person, and keep the source's own figures. When in doubt, leave the item open and check the PDF or parliament.nz.

**How commands behave**

- Every command runs on the local database unless it starts with `pnpm prod` (see [Production](#production)).
- Anything that changes data is a dry run until you add `--commit` (imports) or `--send` (emails).
- Releases are saved unpublished. Nothing reaches the public site until you publish it.
- `<round>` is the start of a round id, as `pnpm disclosure` lists it. `<slug>` is an MP's id, as `pnpm review find` shows it.

## Where v2 is up to

Answers now arrive by email: the office sends a filled answer block to answers@, and the answer bot checks it, publishes it and replies ([ADR-020](adr-020.md), [ADR-021](adr-021.md)). The online form and office sign-in are retired.

This runbook says "block", the code's word. Offices never see it: to them it's the **answer form**, made of figures, rows and lines. Use their words when you write to an office.

The invitation and reminder emails are still v1's, which point to the online form. They're rewritten in Phase 6 of the [build plan](v2-build-plan.md). **Don't send a real round until then.** Test rounds are fine.

## Command reference

### MPs and releases

| Command | What it does |
| --- | --- |
| `pnpm import:members --terms <csv> --since 53 [--commit]` | Loads Parliament's Member Terms CSV |
| `pnpm mps:import-current --parliament <n> --elected-on <date> [--commit]` | Reads parliament.nz's current MPs |
| `pnpm ingest --dir <folder> [--commit]` | Imports every release file in the folder |
| `pnpm releases` | Lists releases and whether they're published |
| `pnpm releases publish <id>` / `--all` | Publishes one release, or every unpublished one with its xlsx link |
| `pnpm releases publish <id> --reason "..."` | Publishes a corrected version (see [Corrections](#corrections)) |
| `pnpm releases correct --reason "..." [--mp <slug>]` | Logs a correction the site made |
| `pnpm photos` | Fetches MP photos |

### Review queue

| Command | What it does |
| --- | --- |
| `pnpm review` | Counts of open items |
| `pnpm review list [--batch "<name>"]` | Open items with details and candidate MPs |
| `pnpm review show <id>` | One item in full |
| `pnpm review find "<name>"` | Looks up an MP's slug by part of a name |
| `pnpm review accept <id> [--pick <slug>] [--note "..."]` | Accepts an item |
| `pnpm review reject <id> --note "..."` | Rejects an item |
| `pnpm review accept --batch "<name>" --kind <kind> --all` | Bulk accept. Needs both `--batch` and `--kind`; only for kinds marked safe below |
| `pnpm review export --batch <name>` | Writes a CSV for a big batch |
| `pnpm review import <csv>` | Applies the CSV's `decision`, `pick`, `ended_on`, `reason` and `note` columns |

After deciding items, run the import that raised them again. It applies the decisions and skips anything already saved.

### Invitation rounds

| Command | What it does |
| --- | --- |
| `pnpm disclosure` | Every round and its counts |
| `pnpm disclosure prepare --source parliament [--period <yyyy-mm-dd>]` | Builds a round from the latest (or given) published release |
| `pnpm disclosure import-emails [--commit]` | Fills blank official addresses from Parliament's contact CSV in `data/emails/` |
| `pnpm disclosure emails` | Invited MPs with no official address |
| `pnpm disclosure set-email <slug> <address>` | Sets one MP's official address |
| `pnpm disclosure sync-senders` | Makes every official address an allowed sender for the bot. Run after any address change |
| `pnpm disclosure invite <round> [--test-to <you>] [--send]` | Invitations: preview, one copy to you, or the real send |
| `pnpm disclosure remind <round> [--send]` | Day 14 reminder to MPs who haven't answered |
| `pnpm disclosure status <round>` | Each MP's status and what isn't described |
| `pnpm disclosure release <round> <slug> [--was-sent]` | Clears an MP left "unconfirmed" by a stopped send |

`invite` and `remind` take `--only <slug>`. `invite --send --skip-missing` sends although some MPs have no address.

### Answers

| Command | What it does |
| --- | --- |
| `pnpm disclosure messages [--since 2d]` | Recent emails to answers@: outcome, reply, mail check and problems |
| `pnpm disclosure block <round> <slug>` | The MP's blank answer block |
| `pnpm disclosure parse <round> <slug> <file>` | What the bot would do with a block or `.eml`. Changes nothing |
| `pnpm disclosure draft-block <round> <slug> <answer.json>` | A filled block from your notes, for an office that answered in plain words |
| `pnpm disclosure delegate add\|remove <slug> <address>` | Adds or removes a staff address when an office asks you to |
| `pnpm disclosure withdraw <round> <slug> --reason <category> [--note "..."]` | The site takes an answer down |
| `pnpm disclosure reply-template <round> <slug>` and `enter <file> --sender-check passed\|confirmed` | v1's manual entry of an emailed answer. Kept for emergencies; prefer `draft-block` |

### Local testing only

| Command | What it does |
| --- | --- |
| `pnpm disclosure prepare --source parliament --test-round [--period ...]` | A round for a quarter before 2027 |
| `pnpm disclosure answer-file <round> <slug> [--commit]` | Writes the MP's blank block to `data/disclosure/test-answers/` (`--commit` blanks it again) |
| `pnpm disclosure receive <file.txt or .eml>` | Runs the bot on one email, as if from `<slug>@mailpit.test` |
| `pnpm disclosure receive <file.txt> --from <address> [--dmarc fail]` | The same email from any address, with the sender checked as live. Shows the "Not accepted" replies in Mailpit |
| `pnpm disclosure reset-test <round>` | Puts a test round back to unsent |
| `pnpm disclosure clear-test <round>` | Deletes a test round's answers, declines and drafts |

These refuse real rounds and any database that isn't local.

## Procedures

### First backfill (once)

```
pnpm exec supabase migration up
pnpm import:members --terms data/member-terms-as-at-27-august-2026.csv --since 53 --batch backfill
pnpm import:members --terms data/member-terms-as-at-27-august-2026.csv --since 53 --batch backfill --commit
pnpm mps:import-current --parliament 55 --elected-on 2026-11-07 --batch backfill
pnpm mps:import-current --parliament 55 --elected-on 2026-11-07 --batch backfill --commit
pnpm ingest --dir data/parliamentary-disclosure
pnpm ingest --dir data/ministerial-disclosure
pnpm ingest --dir data/parliamentary-disclosure --commit
pnpm ingest --dir data/ministerial-disclosure --commit
pnpm review list
```

`--since 53` is needed because Oct–Dec 2023 includes 53rd Parliament MPs who left at the election. Decide the review items, then repeat the two `--commit` ingest lines until `pnpm review` is empty.

### New quarterly releases

**When:** the 4th Thursday of February, May, August and November. `/api/cron/release-reminder` emails `REPORT_EMAIL` that morning. After an election or the summer break Parliament can be a few weeks late.

1. Download both xlsx files (Parliament and DIA) into their folders, under any name.
2. Dry run, and check the dates and MP count against the PDF:
   ```
   pnpm ingest --dir data/parliamentary-disclosure
   pnpm ingest --dir data/ministerial-disclosure
   ```
3. Add each file's link to `sources.csv` in its folder (`file,xlsx_url,pdf_url`). A release can't be published without it.
4. Commit, and decide any review items:
   ```
   pnpm ingest --dir data/parliamentary-disclosure --commit
   pnpm ingest --dir data/ministerial-disclosure --commit
   pnpm review list
   ```
5. Publish:
   ```
   pnpm releases
   pnpm releases publish --all
   ```

### Each quarter: invitations

**When:** within 7 days of publishing the Parliament release. One round a quarter. Every sitting MP with Parliamentary Service figures above $0 is invited.

Ministers aren't asked about their DIA figures ([ADR-016](adr-016.md)). While someone is a minister DIA pays their travel, so their Parliament row is usually $0 and they're not invited; their pages show the DIA figures as "Not asked". Load and publish DIA's release first, or `prepare` can't tell ministers apart (it warns).

1. **Prepare the round.**
   ```
   pnpm disclosure prepare --source parliament --period 2027-01-01
   ```
   It prints the round id and lists who wasn't asked and why. Check any "terms flagged" or "no open term" MPs with `pnpm review` before sending.
2. **Official addresses.** Put Parliament's "Member contact details" CSV in `data/emails/` (gitignored), then:
   ```
   pnpm disclosure import-emails
   pnpm disclosure import-emails --commit
   pnpm disclosure emails
   pnpm disclosure set-email <slug> <address>
   pnpm disclosure sync-senders
   ```
   `import-emails` only fills blank addresses and lists any that differ for you to check. New MPs aren't in the CSV until Parliament updates it: take their address from their parliament.nz page. Addresses don't follow one pattern, so never guess one. Run `prepare` again after adding addresses (it only adds what's missing), and always finish with `sync-senders` so the bot accepts the new addresses.
3. **Preview, then send.**
   ```
   pnpm disclosure invite <round>
   pnpm disclosure invite <round> --test-to <your address>
   pnpm disclosure invite <round> --send
   ```
   Read the preview file the dry run writes. `--send` starts the 21 days and refuses while an invited MP has no address. It stops at `EMAIL_DAILY_CAP` (150 by default); run the same line the next day. Nobody gets two.
4. **Day 14.**
   ```
   pnpm disclosure remind <round>
   pnpm disclosure remind <round> --send
   ```
5. **Any time:** `pnpm disclosure status <round>`.

**If a send stops part way,** it lists "unconfirmed" MPs. Check Brevo's log (Transactional, Logs) for each. If it went: `pnpm disclosure release <round> <slug> --was-sent`. If not: `pnpm disclosure release <round> <slug>` and run `--send` again.

### Each day: answers by email

The bot handles answers by itself. Each morning (19:30 UTC) its daily job emails `REPORT_EMAIL` a summary, but only if something needs you: refusals, failed sender checks or failed replies.

| In the summary | What to do |
| --- | --- |
| Allowed sender failed the mail check | Run `pnpm prod disclosure messages` and read its `mail check:` line. If DMARC failed for a real office, call them to confirm, then ask them to send again. "none read" means `INBOUND_AUTHSERV_ID` doesn't match the receiving server |
| The same office refused several times | Read the problems in `messages`. If they're stuck, email them, or use `draft-block` (below) |
| Reply failed | Check Brevo's log. The answer still stands; send the office its confirmation by hand if needed |

The full email is in `inbound_messages.raw` until ADR-005's purge removes it.

**An office answers in plain words** instead of the block: write their words into an answer JSON, then

```
pnpm disclosure draft-block <round> <slug> <answer.json>
```

and email them the answer form to check and send to answers@ themselves. You never publish on their behalf.

**An office asks you to add or remove staff** (they can do it themselves by email):

```
pnpm disclosure delegate add <slug> <address>
pnpm disclosure delegate remove <slug> <address>
```

### Withdrawing an answer

Offices withdraw their own answers, by email or with the withdraw-only link in their confirmation. The site withdraws one only for a third party's privacy, someone's safety or a legal problem ([ADR-010](adr-010.md)):

```
pnpm disclosure withdraw <round> <slug> --reason third_party_privacy --note "Named a staff member's family"
```

The category and note are shown publicly, so keep the note neutral. Then tell the office why, and that they can send a corrected answer while the quarter is open.

### Weekly check email

Lists MPs who left the parliament.nz page, new MPs on it, party or electorate changes, and failing checks. Items go to the `weekly` batch:

```
pnpm review list --batch weekly
```

Confirm departures on parliament.nz or in the Gazette, then accept with the date (see `departure` below). A failing check usually means the site blocked the request: run `pnpm job:weekly` from the laptop.

### New Member Terms CSV

```
pnpm import:members --terms data/<new file>.csv --since 53
pnpm import:members --terms data/<new file>.csv --since 53 --commit
pnpm review list
```

Safe to re-run: MPs match by MemberID, and records with `manual_override` are left alone.

### New Parliament (after an election)

```
pnpm import:members --terms data/<latest>.csv --since 53 --commit
pnpm mps:import-current --parliament 56 --elected-on <election date>
pnpm mps:import-current --parliament 56 --elected-on <election date> --commit
pnpm review export --batch "parliament 56"
pnpm review import data/review-parliament-56.csv
```

Expect dozens of items: `new_mp`, `not_returned` and a few `loose_match`. Import the next Member Terms CSV when it's published; it replaces provisional terms with official ones. Then refresh addresses (step 2 of invitations).

### By-election, resignation or list replacement

The weekly check raises a `departure` for the MP who left and a `new_on_page` for the newcomer. Accept the departure with the date, then:

```
pnpm mps:import-current --parliament 55 --elected-on <date they were declared>
pnpm mps:import-current --parliament 55 --elected-on <date they were declared> --commit
pnpm disclosure set-email <slug> <address>
pnpm disclosure sync-senders
```

Parliament's lookup columns often lag a replacement, which shows up as a lookup-column warning (see `release_warning`).

### New layout or unknown column

The commit stops with an `unknown_column` item. Map it once and every later file with that label works:

```
pnpm review show 80
pnpm review accept 80 --map-to travel
pnpm ingest --dir data/parliamentary-disclosure --commit
```

Then commit `config/expense-columns.json` to git.

## Testing locally

Locally, every email goes to Mailpit (http://127.0.0.1:54324) and never leaves the computer. `.env.local` needs `EMAIL_PROVIDER=mailpit`, `SITE_URL=http://localhost:3000`, the `DISCLOSURE_*` lines from `.env.example`, and `SUPABASE_SECRET_KEY` set to the local service key. Run `pnpm db:stop` and `pnpm db:start` once to open Mailpit's port.

Test rounds are quarters before Jan–Mar 2027. They only send to Mailpit, only on the local database. The bot runs in test mode locally: it accepts answers only from `<slug>@mailpit.test`, replies only to `@mailpit.test`, and checks staff changes without storing them.

### One answer

```
pnpm disclosure prepare --source parliament --test-round
pnpm disclosure invite <round> --send
pnpm disclosure answer-file <round> <slug>
pnpm disclosure receive data/disclosure/test-answers/<slug>-<quarter>.txt
pnpm disclosure messages --since 1d
pnpm dev
```

1. Fill in the file `answer-file` wrote, in any editor, and save it.
2. `receive` sends it to the bot as an email from the MP's testing address. The reply ("Published", or "Not published yet" with each problem marked) arrives in Mailpit.
3. Check `/mps/<slug>` and the quarter page `/mps/<slug>/<year>-q<n>`.
4. Change an amount and `receive` the file again: the quarter page shows version 2, with version 1 under "Earlier versions".
5. To decline or withdraw, change the block's `Action:` line to `decline` or `withdraw` (a withdrawal can add a `Withdrawal note:` line) and `receive` it.
6. To try a mistake, type "lots" as an amount: the reply marks the line, and nothing is published.

A saved `.eml` file works with `receive` too. `parse` shows what would happen without changing anything.

### Other senders

To see what an unlisted sender gets, send the same file from any address:

```
pnpm disclosure receive <file> --from someone@gmail.com
pnpm disclosure receive <file> --from new.staffer@parliament.govt.nz
pnpm disclosure receive <file> --from <another MP's official address>
pnpm disclosure receive <file> --from <the MP's official address> --dmarc fail
```

The bot checks the sender as it would live, with a made-up mail check that passed (or failed, with `--dmarc fail`). Replies go to Mailpit as `<address with @ as _at_>@mailpit.test`, never to the address. A failed mail check gets no reply, only an entry in `messages`. Test rounds don't exist to the live checks, so an allowed address gets "wasn't asked about that quarter": use plain `receive` for accepted answers.

### Two quarters end to end

A rehearsal of two rounds in a row, to see every page the way readers will. It ends by clearing both rounds, so your MPs and figures stay as they are.

**Before you start:** `pnpm releases` shows two published Parliament quarters in a row before 2027 (say Apr–Jun and Jul–Sep 2026), and DIA's releases for the same quarters.

**Quarter 1**

```
pnpm disclosure prepare --source parliament --period 2026-04-01 --test-round
pnpm disclosure invite <A> --send
pnpm disclosure status <A>
pnpm dev
```

Pick four MPs from `status`: MP 1 to MP 4. For each of the first three, run `answer-file <A> <slug>`, fill it in, and `receive` it:

- MP 1: a full answer, with lines until nothing is left undescribed.
- MP 2: one or two lines and a refund, with some of the figure left undescribed.
- MP 3: `Action: decline`.
- MP 4: nothing.

Look (restart `pnpm dev` if a page hasn't changed; figures are cached for an hour, answers for a few minutes):

- `/responses` and `/responses/2026-q2`: MP 1 and MP 2 answered, MP 3 declined, MP 4 invited.
- `/mps/<mp-1>` and `/mps/<mp-1>/2026-q2`: "In their own words" and the full answer.
- `/mps/<mp-2>/2026-q2`: the refund line and "Not described by the office".
- `/compare?mp=<mp-1>&mp=<mp-2>&mp=<mp-3>&mp=<mp-4>&quarter=2026-q2`: each office's words beside each figure.
- `/data`: `explanations.csv` for the quarter.

To see "No response" without waiting 21 days, move the round's send date back (local test rounds only):

```
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "update disclosure_rounds set invited_at = invited_at - interval '22 days' where id::text like '<A>%'"
```

**Quarter 2**

```
pnpm disclosure prepare --source parliament --period 2026-07-01 --test-round
pnpm disclosure invite <B> --send
```

Sending quarter 2 closes quarter 1. Answer quarter 2 for MP 1 and MP 3, then:

- `receive` MP 1's quarter 1 file again: the reply says the quarter is closed.
- `/mps/<mp-1>`: "Explained 2 of 2 quarters asked".
- `/mps/<mp-3>`: declined one quarter, answered the next.
- `/compare?mp=<mp-1>&mp=<mp-3>`: the quarter switcher and the chart over time.

**Clean up**

```
pnpm disclosure clear-test <B>
pnpm disclosure clear-test <A>
pnpm disclosure reset-test <B>
pnpm disclosure reset-test <A>
```

`clear-test` deletes the answers, declines and drafts. `reset-test` puts each round back to unsent, which hides it from every page.

## Decisions, by item kind

### MP records

**`new_mp`**: someone on parliament.nz isn't in the database, so a provisional record was made. Check they're new (`pnpm review find "<surname>"`), then accept. Safe in bulk after scanning the names: `pnpm review accept --batch "parliament 56" --kind new_mp --all`. If they're an existing MP printed differently, see `loose_match`.

**`not_returned`**: an MP with an open term isn't on the new Parliament's page. Check the results, then accept with the day before the new Parliament's first term: `pnpm review accept 90 --ended-on 2026-11-06 --reason "Not re-elected"` (or `"Retired"`). Reject only if they're returning; then look for a `new_mp` for the same person.

**`departure`**: the weekly check saw an MP leave the page. Confirm, then `pnpm review accept 91 --ended-on 2026-12-01 --reason "Resigned"`. Reject if it was a page glitch.

**`suggested_link`**: a provisional MP looks like a CSV member. Accept if name, party and electorate agree. Reject and the CSV member gets their own record.

**`loose_match`**: the page name only matched loosely (middle names, a changed surname). Accept if it's the same person, or reject and they're created as new. Name changes are real: Laura McClure's parliament.nz address is still `/trask-laura/`.

**`ambiguous_match`**: a name fits more than one MP. Accept with the right one: `pnpm review accept 92 --pick <slug>`.

### Expense releases

**`unmatched_release_name`**: a release name matches no MP.

- Same person printed differently: accept with `--pick`. From the backfill: "Allan, Kiri" is `kiritapu-allan`; "Kanongata'a, Anahila" is `anahila-kanongata-a-suisuiki`; "Leavasa, Anae Neru" is `neru-leavasa`; "Trask, Laura" is Laura McClure (no automatic candidate: `pnpm review find "mcclure"`).
- New and in no other source: reject, and a provisional MP is made on the re-run.
- 53rd Parliament MPs in Oct–Dec 2023 are linked to the 53rd only, never the 54th.

**`release_warning`**: the commit stopped; `list` shows why.

| Warning | Check | Decision |
| --- | --- | --- |
| No term in this quarter | Did they leave just before? (Shaw, Robertson, Davidson, Parker, Kemp, Unkovich, Rurawhe) | Accept: saved as costs after they left. If they were sitting, fix their terms instead |
| Name column says someone else | Compare the hidden lookup columns A and B with the Member column E | Accept: matched by Member name. Jan–Jun 2026 has the Labour block shifted a row |
| Cost centre belongs to another MP | Same as above | Accept. Reject only if the name is wrong |
| Party or grand total doesn't add up | The cells and the PDF | If the rows are right, accept with a note, e.g. `--note "Bates row 77 formula; totals not updated in source"` |
| Misspelt month in the title | The dry run's dates against the PDF | Accept if right. If not, add `from,to` for the file in `sources.csv` |
| More than one sheet, and they differ | Both sheets against the PDF | Don't accept: raise it. Hidden sheets are already skipped |
| Title or link for a different quarter | That you downloaded the right file | Reject and fix the file or link |
| No grand total row | The PDF's totals by hand | Accept with a note once checked |

Accepting a warning lets that exact file (by hash) through. A corrected file gets its own check.

**`unknown_column`**: a label isn't in `config/expense-columns.json`.

| It's | Command |
| --- | --- |
| Accommodation in Wellington | `--map-to accommodation_wellington` |
| Other accommodation | `--map-to accommodation_other` |
| Travel or transport that counts towards the total | `--map-to travel` |
| The file's own total | `--map-to total` |
| Spending shown beside the total, not in it | `--map-to reported_separately` |
| A lookup or notes column | `--map-to ignore` (or `party`, `member`, `cost_centre`, `display_name`) |

Optional: `--key <short_id>`, `--name "<label for the site>"`, and `--not-in-total` for travel shown outside the total. Afterwards, the dry run's row totals should agree again.

## Corrections

Every change to published figures or answers is listed on `/corrections` with its date and reason.

- **A source reissues a file.** Import it as usual. It becomes a new version; publish it on its own with the reason. `publish --all` skips correcting versions, and the database refuses one without a reason.
  ```
  pnpm releases publish <id> --reason "Parliament reissued the file: what changed"
  ```
- **The site got something wrong.** Entries can't be edited or deleted, so check the wording first.
  ```
  pnpm releases correct --reason "What was wrong and what changed" --mp <slug>
  ```
- **Withdrawn answers** appear automatically, with the reason.

## Production

Run any command against production with `pnpm prod` in front, for example `pnpm prod disclosure messages`. It reads `.env.production.local` only, prints the database it's using, and asks you to type "prod" before anything that writes. Details are in [setup.md](setup.md#production-commands).
