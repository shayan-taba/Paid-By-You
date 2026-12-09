# Data runbook: MPs and expense releases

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
