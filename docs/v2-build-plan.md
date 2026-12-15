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

## Phase 2: database, done

Migration `20261215010000_email_answers.sql`, tested by `email_answers.test.sql` and the rewritten `disclosure.test.sql`.

- `allowed_senders`: MP, address (lower case, parliament.govt.nz only), kind (official or staff), when added and removed, and the email that made each change. One live official address per MP. `sync_official_senders()` fills official rows from `mps.official_email` (`pnpm disclosure sync-senders`). `add_staff` and `remove_staff` accept a change only from the MP's own official address; admin can make one with no address (`pnpm disclosure delegate`). `sender_kind_for(address, mp)` is the bot's lookup.
- `inbound_messages`: raw message, Message-ID, SHA-256 of the raw message, sender, the receiving server's authentication results, whether the sender passed for which MP, action, outcome, problems, timestamps. Unique on Message-ID and hash: `store_inbound_message` returns the first row for a retry, with its outcome. Content can't be changed once stored, only purged.
- Answers reuse the existing `answers` tables (every version kept, append-only) rather than new `published_answers` and `answer_actions` tables, so Phase 1's `record_answer` rules and the existing views carry over. Each answer and withdrawal links to its message, uniquely, so a retried email can't publish twice. `record_answer` takes the message id, checks that its sender passed for that MP, and marks it accepted.
- The public sees only the current answer: earlier versions and withdrawn answers are kept privately (RLS through `answer_is_current`). `current_answers` lists them. Statuses stay public through `latest_answers` and `invitation_status`, which give the withdrawal date, the note, and who withdrew, and nothing of a withdrawn answer's content.
- Withdrawals: by the office (email or link, while the quarter is open) or by the site (any time, with a reason category: third party's private information, safety, legal). The note is optional, up to 500 characters. Statuses add "withdrawn_by_site".
- `withdraw_links`: a hashed token per answer. `create_withdraw_link` makes it for the confirmation email; `withdraw_link_answer` shows what it would withdraw and changes nothing; `withdraw_by_link` withdraws. A link stops working when its answer is replaced or withdrawn, or the quarter closes.
- `record_answer`, `withdraw_answer` and every new function are for the server key only. Office sign-in is retired: `submit_answer`, `decline_invitation`, `draft_remainders`, `invitation_for_token`, the draft and office-member policies are revoked. The tables and the office pages go in Phase 8.
- `purge_private_records()` applies ADR-005: an accepted email is kept while its answer is current, then 12 months from when it was replaced or withdrawn; staff-change emails 12 months after the delegation ends; everything else 90 days; ended staff addresses 90 days after removal or after the MP's last term. Message rows stay without their content. Phase 3's daily job calls it.
- Site: the status line shows the office's note or the site's reason category; withdrawn answers and earlier versions no longer show, as ADR-005 says.

## Phase 3: the answer bot, done

- `src/app/api/inbound/answers/route.ts`: checks `INBOUND_SECRET`, takes the raw message (as the body, or JSON `raw`), and calls `src/lib/bot/handle.ts`. Cloudflare's Worker posts the raw message, so no other adapter is needed.
- `handle.ts`: stores the message once (a retry does nothing twice; a stalled one is finished by the daily job), ignores automatic mail, applies the per-sender limits, finds the block and its MP, checks the sender (ADR-003: an allowed address and a DMARC pass, or DKIM when DMARC isn't reported, read only from the receiving server's `Authentication-Results`), then records the answer, decline, withdrawal or staff change through the database's own checks, and replies.
- Test mode (the default, `src/lib/bot/mode.ts`): only `<slug>@mailpit.test` can answer, no DMARC result is needed, replies go only to `@mailpit.test`, and staff changes aren't stored. Live: testing addresses and test rounds are refused, and never replied to.
- Replies (`replies.ts`): published (what was recorded, the page link and the withdraw-only link), recorded (decline, withdrawal, staff change, plus a welcome to new staff), not published yet (each problem marked in the office's own block), not accepted (sender), not read (over the limit), quarter closed. Each carries `Auto-Submitted`, `X-Auto-Response-Suppress` and `X-PaidByYou`, threads under the office's email, and ends with the limits and "keep this email as your record". The entry component replaces the plain block in the published reply in Phase 4.
- Daily job `/api/cron/answer-bot`: finishes stalled messages, purges private records (ADR-005), and emails admin the day's refusals, failed sender checks (flagged first) and failed replies.
- Admin commands: `pnpm disclosure receive <file.eml>` (the bot on one email, test mode, local only), `messages`, `draft-block` (a filled block from admin's notes, checked by reading it back), `withdraw` (site withdrawal with a reason category), `delegate`, `sync-senders`.
- Tests: `src/lib/bot/bot.test.ts`, and `handle.db.test.ts` against a real database in CI's end-to-end job.
- Receiving: Cloudflare Email Routing and the Email Worker in `workers/answers-inbound/` (ADR-021, set up by [receiving-email.md](receiving-email.md)). Still to do with Phase 0: confirm a real parliament.govt.nz email arrives with `dmarc=pass`, and the daily end-to-end test email through the whole path.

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
- Sender limits 20 an hour and 60 a day; every refusal to an allowed sender gets a reply; "not accepted" replies only after a DMARC pass, once a day.
- Plain-words fallback turned around within 5 working days.
- Staff addresses must be on parliament.govt.nz.
- A site withdrawal shows a neutral reason category; an office withdrawal shows only the office's optional note.

## Later: "executive" rather than "ministers"

DIA's release covers members of the executive: ministers and Parliamentary Under-Secretaries. DIA's web pages say "ministers", but its PDFs say "executive expenses", which is the accurate term. When v2's pages and emails are written (Phases 4 to 9), use "executive" where the site means everyone in DIA's figures, with one plain explanation ("ministers and parliamentary under-secretaries") where it first appears on a page, and keep "minister" only where it applies to ministers alone. This covers ADR-016's wording, the "Not asked" text for those quarters, the method section of About, the CSV column descriptions and the invitation rules. ADR-016 gets a short note when it's done.
