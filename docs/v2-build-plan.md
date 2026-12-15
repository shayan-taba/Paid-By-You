# v2 build plan: pages and MP interaction

13 December 2026, reordered 15 December 2026. Implements the [charter](charter.md) and the [decision log](decision-log.md). Each phase ends with its checks passing (lint, typecheck, unit tests, pgTAP, Playwright with axe).

## What changes, in one paragraph

Offices answer only by email: a filled answer block sent from their own address to answers@paidbyyou.nz, checked by DMARC and published at once by the answer bot, with a confirmation that shows the published entry. A helper page (the recommended way to answer) builds the block in a WYSIWYG editor that shows the entry exactly as it will be published. Plain words go to hello@, and admin sends back a filled block for the office to send. Office sign-in, the office portal and per-office links are removed. The public site becomes two views (MP and quarter) built from one entry component, each with a raw view, in a plain reference-article style. The compare page goes; the peer median and the flag move onto the MP page and entry.

## Phase 0: confirm the riskiest assumptions (before building)

| Step | Done when |
| --- | --- |
| Inbound provider test (ADR-021) | A real email from a parliament.govt.nz address reaches a test webhook with DMARC pass aligned to the From, reported by the provider's own `Authentication-Results`; results recorded in ADR-021 |
| Reply samples | At least 12 real replies to a sample invitation (Outlook desktop, Outlook web, iPhone, Gmail; top-posted, inline, HTML-only, with signatures) saved as parser fixtures |
| Pilot offices | 2 to 4 offices across parties agree to try round one |

## Order

Answering is the critical path, so the pilot comes before the rest of the site: the block, the database, the bot, the entry component, the helper, the emails, then a pilot with a few offices. Pages, the restyle and the data work follow once the pilot shows offices will answer in this format.

## Phase 1: the answer block (shared rules), done

- `src/lib/answer-block/fields.ts` and `question-sets.ts`: every section, entry (row), label, choice list and limit, by question set (ADR-001, ADR-020). The zod schema in `src/lib/validation/answer.ts` stays the single rule set.
- `render.ts`: the explain block, the decline and withdraw blocks, the short email guide (`emailGuide`) and the full guide for the "How to answer by email" page (`blockGuide`).
- `parse.ts`: finds the block, applies the tolerances, and returns the `record_answer` payload (with any figure whose entries add up to more than it) or a list of problems with line numbers.
- `refusal.ts`: returns the office's own block with `# <<< fix this` marks.
- Migrations: question sets, kinds of cost and the new choices (`20261213000000`, `20261213010000`); one 500-character limit for free text (`20261215000000`).
- Still to collect: the real reply samples from Phase 0, which replace the synthetic fixtures.

## Phase 2: database

- `allowed_senders`: MP, address, kind (official or staff), added and removed dates. Seeded from Parliament's MP list; staff rows created by `add-staff`.
- `inbound_messages`: raw message (private), Message-ID, hash, sender, authentication results, action, outcome, problems, timestamps. Unique on Message-ID and hash, so a retried webhook does nothing twice. Purged by ADR-005's schedule.
- `published_answers`: one row per accepted `explain`, linked to its message; `answer_actions` for decline and withdraw, with the optional note and who withdrew (office or site). A view `current_answers` exposes only the latest state per MP and quarter. Public RLS reads only that view.
- `withdraw_links`: hashed token, answer, expiry (when replaced or the quarter closes).
- `record_answer` takes the parsed payload plus the message id, and is callable only with the server key.
- Remove `office_members`, invitation tokens, and office sign-in policies; keep admin RLS with MFA.
- Status logic (ADR-006) adds "Withdrawn (date)" and "Withdrawn by the site (date)".
- pgTAP: public can't see earlier or withdrawn answers, raw messages or senders; a retry can't publish twice; a closed quarter refuses changes; only the MP's own address can change staff.

## Phase 3: the answer bot

- `src/app/api/inbound/answers/route.ts`: verify the webhook secret, store the raw message, apply loop rules, check the sender (ADR-003), parse, record, reply.
- Replies through Brevo: accepted, refused, sender refused, over limit, quarter closed (ADR-020 wording and headers).
- Rate limits per sender (10 an hour, 30 a day), stated in every footer.
- Daily summary email to admin of refusals and failed sender checks; a daily end-to-end test email through the whole path.
- Admin commands: `pnpm disclosure draft-block <round> <mp>` (writes a filled block from admin's notes, for the plain-words fallback), `pnpm disclosure withdraw` (site withdrawal with a reason category), `pnpm disclosure messages` (recent messages and outcomes).

## Phase 4: the entry component

- `src/components/entry/Entry.tsx`: one component that takes the official figures and an answer object, used by every page and by the helper's live preview. Official part and office part (left and right on wide screens, stacked on phones), status at the top of the office part, raw toggle on each part, compact form for the quarter view.
- Shows every question that was asked, in the answer's own question set. Unused entries and lines appear as compact grey "not given" lines, so everything asked is visible without empty boxes.
- When entries add up to more than a figure: "The office's entries add up to $X more than the published figure", stated plainly.
- Official raw: release row as printed (headings, values, footnote markers), file name, `source_row`, link. Office raw: the block exactly as received, in a monospaced box.
- Peer median and flag on each figure (ADR-019), from `figure_comparisons`.
- Only the plain style the entry needs; the full restyle is Phase 9.

## Phase 5: the helper (the recommended way to answer) and the withdraw page

- `/answer/[year]-q[n]/[slug]`: a WYSIWYG editor. The form is on one side and the entry exactly as it will be published on the other (the Phase 4 component), updating as the office types. "Add entry" for another of the same kind, choices from lists, live totals against each figure, character counters, and a check for needed lines. No sign-in and no saving.
- Output: the explain block (identical to the email's), with "Copy block" and an "Open email to answers@" link (subject only, since long `mailto` bodies are cut off by some clients). The office sends it from its own address, so the email stays the answer and the bot stays the only way in.
- `/withdraw/[token]`: shows the answer, an optional note and a "Withdraw this answer" button. Nothing happens on page load.

## Phase 6: emails and the guide page

- Invitation, short: the figures and nothing to answer for; an "Answer with the web helper" button; the five-line decline block; "Prefer to answer by email?" with the explain block, the key rules and the two choice lists (`emailGuide`); a link to the guide page. HTML with inline styles and tables only (no images, scripts or forms), plus a plain-text version. Rounds in question set 1 keep the old emails until they close. Reminder on day 14 with the same content.
- "How to answer by email" page (`/about/answering`): the full guide (`blockGuide`), including which lines are text lines and that they can't start with --- or ===.
- Confirmation (the published entry, any figure whose entries are over it, the withdraw link and withdraw block) and refusal emails as ADR-020; staff welcome email; quarter-closed reply.

## Phase 7: pilot

- A round with the Phase 0 offices, using the helper, the bot and the emails. Measure response rate, how many answer through the helper, first-time acceptance (target 75%) and the plain-words fallback rate. Ask the offices what put them off.
- Adjust before building the rest: tolerances, wording, or the questions themselves (a new question set if needed).

## Phase 8: pages

| Page | Work |
| --- | --- |
| `/mps/[slug]` | Summary line, contents list, a chart per category with the median line, every quarter's entry newest first |
| `/quarters/[year]-q[n]` | New: summary, counts by party, every MP in name order as compact entries, party and seat filters, CSV link |
| `/mps/[slug]/[year]-q[n]` | The full entry on its own page |
| `/` | Search, then the latest quarter's page |
| `/mps` | Current and former MPs, with a filter |
| `/about` | Merge How it works and Method; sections with anchors for each policy and for offices |
| `/corrections` | Keep; add site withdrawals |
| `/data` | Keep; update navigation and links |
| Removed | `/compare`, `/responses`, `/responses/[q]`, `/method`, `/mps/former`, `/office/*`, `/respond/[token]`, with redirects in `next.config.ts` |

## Phase 9: the page style

- Restyle shared layout, headings, tables and charts to the plain style (ADR-012). Keep `identity.ts` colours and `StatusBadge`, `OwnWords`, `ExplainedBar`, `NotDescribed`.

## Phase 10: data, docs and the first full round

- CSV: only current answers; `raw_block_url` column; remove compare references (ADR-018).
- Update `setup.md` (inbound provider, webhook secret, MX records; remove office sign-in) and `data-runbook.md` (the quarter cycle with the bot, the plain-words fallback, withdrawals, reading the daily summary).
- The first full round.

## Defaults chosen (easy to change)

- Answers address `answers@paidbyyou.nz`; questions `hello@paidbyyou.nz`.
- Sender limits 10 an hour and 30 a day; one refusal reply per sender every 10 minutes.
- Plain-words fallback turned around within 5 working days.
- Staff addresses must be on parliament.govt.nz.
- A site withdrawal shows a neutral reason category; an office withdrawal shows only the office's optional note.

## Later: "executive" rather than "ministers"

DIA's release covers members of the executive: ministers and Parliamentary Under-Secretaries. DIA's web pages say "ministers", but its PDFs say "executive expenses", which is the accurate term. When v2's pages and emails are written (Phases 4 to 9), use "executive" where the site means everyone in DIA's figures, with one plain explanation ("ministers and parliamentary under-secretaries") where it first appears on a page, and keep "minister" only where it applies to ministers alone. This covers ADR-016's wording, the "Not asked" text for those quarters, the method section of About, the CSV column descriptions and the invitation rules. ADR-016 gets a short note when it's done.
