# Data runbook: MPs, expense releases and MPs' answers

> **Note.** This guide describes the code as it is now. Parts of it (office sign-in, the office portal, the compare page) are replaced by v2; it will be updated as each phase of the [v2 build plan](v2-build-plan.md) lands.

What to run, and how to decide each review item. Every command is one line; run them in order. Nothing reaches the public site without a `--commit` from me, and releases are saved unpublished.

The rule behind every decision: **only link a figure or a name to an MP when I'm sure it's the same person, and keep the source's own figures.** When in doubt, leave the item open and check the PDF or parliament.nz.

## Quick reference

```
pnpm review
pnpm review list
pnpm review list --batch "parliament 2026-07-01"
pnpm review show 64
pnpm review find "mcclure"
pnpm review accept 64 --pick laura-mcclure
pnpm review accept 70 --note "why I accepted"
pnpm review reject 17 --note "different person"
pnpm review accept --batch "parliament 55" --kind new_mp --all
pnpm review export --batch backfill
pnpm review import data/review-backfill.csv
pnpm releases
pnpm releases publish 3f2a
pnpm releases publish --all
pnpm photos
pnpm disclosure
pnpm disclosure status <round>
```

- `list` shows details and candidate MPs (with slugs for `--pick`). `find` looks up any MP's slug by part of a name.
- `--all` needs both `--batch` and `--kind`, so bulk decisions stay deliberate. Use it only for kinds that are safe in bulk (marked below).
- For big batches, `export` writes a CSV: fill in `decision` (accept or reject) plus `pick`, `ended_on`, `reason` or `note`, then `import` it.
- After deciding, run the same import command again. It applies the decisions and skips anything already saved.
- Imported releases are saved unpublished and the site doesn't show them. `pnpm releases` lists them; `publish` takes the start of an id, or `--all` for every unpublished release that has its xlsx link.

## Situations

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

`--since 53` is needed because Oct–Dec 2023 includes 53rd Parliament MPs who left at the election. Decide the items (export/import for big batches), then repeat the two `ingest --dir ... --commit` lines until `pnpm review` is empty.

### Each quarter: new releases

On the day a release is expected (the 4th Thursday of Feb, May, Aug and Nov), `/api/cron/release-reminder` emails `REPORT_EMAIL` a reminder. After an election or the summer break Parliament can publish a few weeks later, so if it isn't up, check again the next week.

Download both xlsx files (Parliament and DIA) into their folders, any name. Then:

```
pnpm ingest --dir data/parliamentary-disclosure
pnpm ingest --dir data/ministerial-disclosure
pnpm ingest --dir data/parliamentary-disclosure --commit
pnpm ingest --dir data/ministerial-disclosure --commit
pnpm review list
```

Check the dry run's dates and MP count against the PDF before committing. Add each file's link to `sources.csv` in its folder (`file,xlsx_url,pdf_url`) and re-run the `--commit` line; a release can't be published without its link. Then:

```
pnpm releases
pnpm releases publish --all
```

### Each quarter: invitations to MPs

After a release is published (`pnpm releases publish`), invite MPs about it within 7 days. Every command below is a dry run unless it says `--send`.

There's one round a quarter, for the Parliament release: every sitting MP with Parliamentary Service figures above $0 is invited.

Ministers aren't asked about their DIA figures in v1 (ADR-016, change of 10 December 2026). While someone is a minister, DIA pays their travel and accommodation, so their Parliament row is usually $0 and they often get no invitation. Their pages show the DIA figures as "Not asked", with a note. Ministers with Parliament figures above $0, for example from before they became ministers, are invited like any MP. `prepare --source executive` refuses.

```
pnpm disclosure prepare --source parliament --period 2027-01-01
pnpm disclosure import-emails
pnpm disclosure import-emails --commit
pnpm disclosure emails
pnpm disclosure set-email <slug> <address>
pnpm disclosure invite <round>
pnpm disclosure invite <round> --test-to <your address>
pnpm disclosure invite <round> --send
```

- `prepare` builds each sitting MP's questions from their published figures, splits travel into domestic and international where the release does, and records which figures the compare page flags (offices aren't asked about flags). To see the split on a test round that was already prepared, run `reset-test` and `prepare` again. It lists MPs with no official address: add each from their parliament.nz page with `set-email`, then run `prepare` again (it only adds what's missing).
- `prepare` also lists who wasn't asked and why: MPs who left Parliament (expected), terms flagged for checking or with no open term (check with `pnpm review` before sending), ministers at any time in the quarter (not asked about that quarter, ADR-016), and sitting MPs with nothing to ask about. Load and publish DIA's release for the quarter first, or ministers can't be told apart: `prepare` warns when it's missing.
- **Official addresses.** Put Parliament's "Member contact details" CSV in `data/emails/` (gitignored, like the rest of `data/`: it holds contact details). `import-emails` reads every `.csv` there, matches each name the way the expense import does (the file can't hold macrons, so a `?` in a name matches any letter), and shows what it would save. `--commit` saves it. It only fills blank addresses: if an MP already has a different one, it's listed for you to check and change with `set-email`. MPs who have left are skipped. It lists names it couldn't match (for example "Lu, Nan" for Nancy Lu) and sitting MPs still without an address: new MPs aren't in the file until Parliament updates it, so add those from their parliament.nz page with `set-email`. Addresses don't follow one pattern (Dan.Bidois, David.WilsonMP), so never guess one.
- `invite --send` on a real round refuses to send while any invited MP has no address, because the 21 days start at the first send. `pnpm disclosure invite <round> --send --skip-missing` sends to the rest anyway; anyone added later gets less of the 21 days.
- `--only <slug>` on `invite` or `remind` sends to one MP.
- Read the preview file the dry run writes, and send yourself one with `--test-to` before the first real send of a term.
- `--send` starts the 21 days from the first email. It stops at the daily cap; run the same line the next day to finish. Nobody gets two.
- If a run stops mid-send, it lists "unconfirmed" MPs. Check Brevo's log (Transactional, Logs) for each: if it went, `pnpm disclosure release <round> <slug> --was-sent`; if not, `pnpm disclosure release <round> <slug>` and run `--send` again.

Day 14:

```
pnpm disclosure remind <round>
pnpm disclosure remind <round> --send
```

Any time: `pnpm disclosure` (all rounds) and `pnpm disclosure status <round>` (each MP's status and what isn't described).

### Testing invitations locally

Locally, emails go to Mailpit (http://127.0.0.1:54324) and never leave the computer. MPs without an official address get a made-up `@mailpit.test` one for the test. In `.env.local` set `EMAIL_PROVIDER=mailpit`, `SITE_URL=http://localhost:3000` and the three `DISCLOSURE_*` lines from `.env.example`. Then:

```
pnpm db:stop
pnpm db:start
pnpm releases
pnpm disclosure prepare --source parliament --test-round
pnpm disclosure invite <round>
pnpm disclosure invite <round> --send
pnpm disclosure status <round>
pnpm disclosure reply-template <round> <slug>
pnpm disclosure enter data/disclosure/replies/<file>.json --sender-check passed
pnpm disclosure status <round>
pnpm disclosure remind <round>
```

- `db:stop` and `db:start` are needed once, to open Mailpit's SMTP port.
- `prepare` prints the round id. Ministers are usually missing from it, because their Parliament figures are $0 and their DIA figures aren't asked about in v1.
- Real rounds start with Jan–Mar 2027, the 55th Parliament's first full quarter. Until that release is published, `--test-round` lets you prepare an earlier quarter. A test round is marked `(test)` in `pnpm disclosure`, and `invite` and `remind` will only send it to Mailpit on the local database.
- To send a test round again, run `pnpm disclosure reset-test <round>`, then `invite <round> --send`. It puts the round back to unsent and the old links stop working. Answers already given stay. To start the form from empty, run `pnpm disclosure clear-test <round>`, which deletes the round's answers, declines and drafts. `reset-test` and `clear-test` refuse real rounds and any database that isn't local, and the database itself refuses to delete answers in a real round.
- Add `--only <slug>` to `invite` or `remind` to send to one MP.
- `prepare` uses the latest published release unless you give `--period`. If `pnpm releases` shows none published, publish one first.
- Fill a few amounts into the reply file to see the "not described" figures change in `status`.

### Testing the answer form locally

Everything goes to Mailpit, including the 6-digit sign-in codes. `.env.local` needs the lines from "Testing invitations locally", plus `SUPABASE_SECRET_KEY` (for adding staff).

```
pnpm db:start
pnpm disclosure reset-test <round>
pnpm disclosure clear-test <round>
pnpm disclosure invite <round> --send --only <slug>
pnpm dev
```

1. Open Mailpit (http://127.0.0.1:54324) and the invitation to `<slug>@mailpit.test`. Click its link: the page shows the figures and questions without signing in.
2. Enter `<slug>@mailpit.test` in "Answer online". The code arrives in Mailpit. Enter it to open the form.
3. Fill a line or two and watch "Not yet described" change. Wellington accommodation has no lines: pick an arrangement, and pick "Other" without saying what it is to see it refused. On a line, choose "Other" without a description to see that refused too. Save a draft, reload, and check it's still there.
4. Submit. Check the MP's page (`/mps/<slug>`), its latest-quarter card, and the quarter page (`/mps/<slug>/<year>-q<n>`), which shows the answer.
5. Change an amount and publish the update: the quarter page shows version 2, with version 1 under "Earlier versions".
6. From "Your office", open "Staff who can answer for you" and add a staff member with any `@mailpit.test` address. Their notice arrives in Mailpit. Sign out, then sign in as them: they can answer, but can't add staff.
7. Withdraw the answer from the form page, with a reason. The public pages show it as withdrawn.

Sending marks the MP's address as able to sign in. For a test round that's a made-up `@mailpit.test` address; for a real round it's the official address you set with `set-email`.
- Test rounds stay in the local database for good, like real ones. Real rounds are only sent from the production database.

### Two quarters end to end, locally

A rehearsal of two rounds in a row, with a few answers, to see every page the way readers and offices will. It uses test rounds (quarters before Jan–Mar 2027), which only ever send to Mailpit on the local database, and ends by clearing them, so your imported MPs and figures stay as they are.

**Before you start**

- `.env.local` has `EMAIL_PROVIDER=mailpit`, `SITE_URL=http://localhost:3000`, the three `DISCLOSURE_*` lines from `.env.example`, and `SUPABASE_SECRET_KEY` set to the local service role key.
- `pnpm releases` shows two published Parliamentary Service quarters in a row before 2027, such as Apr–Jun 2026 and Jul–Sep 2026, and DIA's releases for the same quarters (so ministers are left out). The steps below use those two. Publish any that aren't with `pnpm releases publish <id>`.

**Quarter 1: Apr–Jun 2026**

```
pnpm disclosure prepare --source parliament --period 2026-04-01 --test-round
pnpm disclosure invite <A>
pnpm disclosure invite <A> --send
pnpm disclosure status <A>
pnpm dev
```

`<A>` is the round id `prepare` prints (the first 8 characters are enough). `prepare` also lists who wasn't asked and why, including ministers. Pick four MPs from `status` to play with: call them MP 1 to MP 4.

Look: Mailpit (http://127.0.0.1:54324) has one invitation per MP. Open MP 1's and read it as an office would.

For each of the first three MPs, in a private browser window (or sign out from "Your office" between them):

1. In Mailpit, open that MP's invitation and click its link. The page shows the figures and questions without signing in.
2. Under "Answer online", enter the address the invitation was sent to (Mailpit's "To"). The 6-digit code arrives in Mailpit. Enter it.
3. MP 1, a full answer: add lines to travel until "Not yet described" reaches $0, pick a Wellington arrangement, then **Submit and publish**.
4. MP 2, with a refund: add one or two lines, then **Add a refund** with an amount and a few words. Leave some of the figure undescribed. Submit.
5. MP 3, declining: **Decline to answer this quarter**, then **Yes, decline**.
6. MP 4: do nothing.

Look (restart `pnpm dev` if a page hasn't changed: figures are cached for an hour, answers for a few minutes):

- `/responses` and `/responses/2026-q2`: MP 1 and MP 2 answered, MP 3 declined, MP 4 invited.
- `/mps/<mp-1>`: "In their own words", the latest-quarter card and the explained bar. `/mps/<mp-1>/2026-q2`: the full answer.
- `/mps/<mp-2>/2026-q2`: the refund line, and "Not described by the office".
- `/mps/<mp-3>`: declined, with no comment from the site.
- `/compare?mp=<mp-1>&mp=<mp-2>&mp=<mp-3>&mp=<mp-4>&quarter=2026-q2`: each office's words beside each figure, and any flags.
- `/data`: download `explanations.csv` for the quarter.
- `pnpm disclosure status <A>`: the same statuses, with what isn't described.
- Optional, MP 2 again: change an amount and **Publish this update**. The quarter page shows version 2, with version 1 under "Earlier versions".

Optional, to see "No response" without waiting 21 days, move the round's send date back (local test rounds only):

```
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -c "update disclosure_rounds set invited_at = invited_at - interval '22 days' where id::text like '<A>%'"
```

MP 4 then shows "No response", and an answer given now is marked as after the deadline.

**Quarter 2: Jul–Sep 2026**

```
pnpm disclosure prepare --source parliament --period 2026-07-01 --test-round
pnpm disclosure invite <B> --send
```

Sending quarter 2 closes quarter 1: its answers can no longer be changed from the form, and its invitation links stop working.

1. MP 1: sign in again. "Your office" lists both quarters; quarter 1 is closed. Answer quarter 2.
2. MP 3: answer quarter 2 this time.
3. MP 2 and MP 4: do nothing.

Look:

- `/mps/<mp-1>`: "Explained 2 of 2 quarters asked", and both quarters in the table.
- `/mps/<mp-3>`: declined one quarter, answered the next.
- `/responses`: both rounds; each round page has its own counts.
- `/compare?mp=<mp-1>&mp=<mp-3>`: the quarter switcher moves between the two, and the chart over time shows both.
- Try opening MP 1's quarter 1 invitation link from Mailpit: it's closed.

**Clean up**

```
pnpm disclosure clear-test <B>
pnpm disclosure clear-test <A>
pnpm disclosure reset-test <B>
pnpm disclosure reset-test <A>
```

`clear-test` deletes the rounds' answers, declines and drafts. `reset-test` puts each round back to unsent, which hides it from every public page. The rounds stay in the database, unsent, and the office sign-ins made for the test stay too; neither shows anywhere. Your MPs, terms and figures are never touched.

### An MP's office replies by email

1. Check the reply's headers (in Gmail, "Show original"): it must come from the MP's official address or one of their delegates, and show `DKIM: PASS` and `SPF: PASS` for parliament.govt.nz. If either fails, confirm with the office by phone or a fresh email first.
2. Make the template, fill it in from the reply (amounts in cents, the purpose words listed in the file), and enter it. It's published at once. The email numbers its choices, so you can copy a number straight in: `"purpose": 2` is select committee, `"arrangement": 3` is hotels (the numbers are in the email's order). A number that isn't one of the choices is refused.
3. Enter what they wrote, as written. If something breaks a rule (no words for "other", more than 8 lines, a minus sign, words too long), reply and ask them to fix it rather than editing it yourself.
4. `enter` then emails the office what was entered, with a link to their page and how to ask for a correction. A copy is saved next to the reply file; if sending fails it says so, and you can send the copy by hand.

```
pnpm disclosure reply-template <round> <slug>
pnpm disclosure enter data/disclosure/replies/<file>.json --sender-check passed
```

Use `--sender-check confirmed` when the checks failed but the office confirmed. A declined reply: set `"kind": "declined"` in the file. A correction later in the quarter: enter a new file; it becomes a new version and the old one stays visible.

### Withdrawing an answer, or staff access

Only for a legal or privacy problem, or an answer the office says it didn't send. The reason is shown publicly, so keep it neutral.

```
pnpm disclosure withdraw <round> <slug> --reason "Named a third party"
pnpm disclosure delegate add <slug> <address>
pnpm disclosure delegate remove <slug> <address>
```

MPs add and remove their own staff once the portal is built; `delegate` is for when an office asks me to.

### Weekly check email

The email lists MPs who left the parliament.nz page, new MPs on it, changed party or electorate, and failing checks. Items go to the `weekly` batch.

```
pnpm review list --batch weekly
```

Departures: confirm on parliament.nz or in the Gazette first, then accept with the date (see `departure` below). A failing check usually means the site blocked the request; run `pnpm job:weekly` from the laptop.

### New Member Terms CSV

```
pnpm import:members --terms data/<new file>.csv --since 53
pnpm import:members --terms data/<new file>.csv --since 53 --commit
pnpm review list
```

Re-running is safe: MPs match by MemberID, and names and casing are refreshed (records with `manual_override` are left alone). Provisional MPs from parliament.nz or a release get `suggested_link` items.

### New Parliament (after an election)

```
pnpm import:members --terms data/<latest>.csv --since 53 --commit
pnpm mps:import-current --parliament 56 --elected-on <election date>
pnpm mps:import-current --parliament 56 --elected-on <election date> --commit
pnpm review export --batch "parliament 56"
pnpm review import data/review-parliament-56.csv
```

Expect dozens of items: `new_mp` for first-time MPs, `not_returned` for those who lost or retired, and a few `loose_match`. Then import the next Member Terms CSV when it's published; it replaces provisional terms with official ones.

### By-election, resignation or list replacement

The weekly check raises a `departure` for the MP who left and a `new_on_page` for the newcomer. Accept the departure with the date. Then:

```
pnpm mps:import-current --parliament 55 --elected-on <date they were declared>
pnpm mps:import-current --parliament 55 --elected-on <date they were declared> --commit
```

Parliament's lookup columns often lag behind a replacement (Oct–Dec 2025 printed David Wilson's row with Tanya Unkovich's cost centre and name), which shows up as a lookup-column warning: see below.

### New layout or unknown column

The commit stops with an `unknown_column` item. Look at the label and sample values, then map it once; every later file with that label just works.

```
pnpm review show 80
pnpm review accept 80 --map-to travel
pnpm ingest --dir data/parliamentary-disclosure --commit
```

Then commit `config/expense-columns.json` to git.

## Decisions, by item kind

### MP records

**`new_mp`**: someone on parliament.nz isn't in the database, so a provisional record was created. Check they're genuinely new (`pnpm review find "<surname>"`). If so, accept. Safe in bulk after a scan of the names:
`pnpm review accept --batch "parliament 56" --kind new_mp --all`
If they're an existing MP printed differently, fix the record instead (see `loose_match`).

**`not_returned`**: an MP with an open term isn't on the new Parliament's page. Check the election results. Accept with the day before the new Parliament's first term starts:
`pnpm review accept 90 --ended-on 2026-11-06 --reason "Not re-elected"`
Use `--reason "Retired"` where that's true. Reject only if they're actually returning (then their name or profile didn't match: look for a `new_mp` for the same person).

**`departure`**: the weekly check saw an MP leave the page. Confirm, then:
`pnpm review accept 91 --ended-on 2026-12-01 --reason "Resigned"`
Reject if it was a page glitch; the term goes back to sitting.

**`suggested_link`**: a provisional MP looks like a CSV member. Accept if it's the same person (name, party, electorate agree). Reject if different; the CSV member gets their own record.

**`loose_match`**: the page name only matched loosely (middle names, a changed surname). Accept if it's the same person. Reject and they're created as new. Name changes are real: Laura McClure's parliament.nz address is still `/trask-laura/`.

**`ambiguous_match`**: a name fits more than one MP. Accept with the right one: `pnpm review accept 92 --pick <slug>`.

### Expense releases

**`unmatched_release_name`**: a release name matches no MP. `pnpm review list` shows candidates.

- Same person printed differently: accept with `--pick`. Examples from the backfill: "Allan, Kiri" is `kiritapu-allan`; "Kanongata'a, Anahila" is `anahila-kanongata-a-suisuiki` (full surname Kanongata'a-Suisuiki); "Leavasa, Anae Neru" is `neru-leavasa`; "Trask, Laura" is Laura McClure under her earlier surname (no automatic candidate: use `pnpm review find "mcclure"`).
- Genuinely new and in no other source: reject; a provisional MP is created on the re-run.
- 53rd Parliament MPs appear in Oct–Dec 2023 because that quarter includes the end of the 53rd and late-processed costs. They're linked to the 53rd only, never the 54th.

**`release_warning`**: the commit stopped for one of these reasons; `list` shows which.

| Warning | What it means | How to check | Decision |
| --- | --- | --- | --- |
| No term in this quarter | Spending for an MP whose terms don't overlap the quarter | Did they leave just before? (Shaw, Robertson, Davidson, Parker, Kemp, Unkovich, Rurawhe) | Accept: saved with no Parliament, shown as costs after they left. If they were sitting, fix their terms instead. Rows of zeros don't raise this. |
| Name column says someone else | Parliament's hidden cost centre/name columns (A, B) are out of line with the Member column (E) | Compare columns B and E in the file | Accept: the row is matched by its Member name and the lookup columns are ignored. Jan–Jun 2026 has the whole Labour block shifted by a row; McClure's row still says Trask. |
| Cost centre belongs to another MP | The cost centre points to a different MP than the name | Same as above | Accept: matched by name, cost centre not learned. Reject only if the name is wrong. |
| Party or grand total doesn't add up | The file's total rows disagree with its member rows | Click into the cells; check the PDF | If the rows are right, accept with a note. Oct–Dec 2025: Bates' row 77 moves 516.19 from Wellington to non-Wellington by formula, but the typed-in totals weren't updated. `pnpm review accept 70 --note "Bates row 77 formula; totals not updated in source"` |
| Misspelt month in the title | The period was read from a title with a typo | Check the dates in the dry run against the PDF | Accept if the dates are right. If they're wrong or unreadable, add `from,to` for that file in `sources.csv`. |
| More than one sheet, and they differ | Two visible sheets have different tables | Compare both with the PDF | Hidden sheets are already skipped (DIA Apr–Jun 2024 had a hidden draft with "APIL" in its title). If two visible sheets differ, tell me rather than accepting. |
| Title or link for a different quarter | The file, its title or its link disagree | Check you downloaded the right file | Reject and fix the file or link. |
| No grand total row | Totals couldn't be checked | Check the PDF totals by hand | Accept with a note once checked. |

Accepting a warning lets that exact file (by hash) through. A corrected file from the source gets its own check.

**`unknown_column`**: a column label isn't in `config/expense-columns.json`. Decide what it is from the label and samples:

| It's | Command |
| --- | --- |
| Accommodation in Wellington | `--map-to accommodation_wellington` |
| Other accommodation | `--map-to accommodation_other` |
| Any travel or transport that counts towards the total | `--map-to travel` |
| The file's own total | `--map-to total` |
| Spending shown beside the total, not in it | `--map-to reported_separately` |
| A lookup or notes column | `--map-to ignore` (or `party`, `member`, `cost_centre`, `display_name`) |

Optional: `--key <short_id>` and `--name "<label for the site>"`; `--not-in-total` for travel shown outside the total. Check the dry run afterwards: the row totals should agree again.

## Corrections

Every change to published figures or answers is listed on `/corrections` with its date and reason (story J3).

- **A source reissues a file.** Import the new file as usual; it becomes a new version that supersedes the old one. Publish it on its own, with the reason:

```
pnpm releases publish <id> --reason "Parliament reissued the file: what changed"
```

The database refuses to publish a correcting version without a reason, and `publish --all` skips correcting versions.

- **The site got something wrong** (not the figures themselves):

```
pnpm releases correct --reason "What was wrong and what changed" --mp <slug>
```

`--mp` is optional. Entries can't be edited or deleted, so check the wording first.

- **Withdrawn answers** appear in the log automatically, with the office's reason.

