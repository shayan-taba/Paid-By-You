# v2 build plan: pages and MP interaction

13 December 2026. Implements the [charter](charter.md) and the [decision log](decision-log.md). Each phase ends with its checks passing (lint, typecheck, unit tests, pgTAP, Playwright with axe).

## What changes, in one paragraph

Offices answer only by email: a filled answer block sent from their own address to answers@paidbyyou.nz, checked by DMARC and published at once by the answer bot, with a confirmation that shows the published entry. An optional helper page fills in the block with live totals. Plain words go to hello@, and admin sends back a filled block for the office to send. Office sign-in, the office portal and per-office links are removed. The public site becomes two views (MP and quarter) built from one entry component, each with a raw view, in a plain reference-article style. The compare page goes; the peer median and the flag move onto the MP page and entry.

## Phase 0: confirm the riskiest assumptions (before building)

| Step | Done when |
| --- | --- |
| Inbound provider test (ADR-021) | A real email from a parliament.govt.nz address reaches a test webhook with DMARC pass aligned to the From, reported by the provider's own `Authentication-Results`; results recorded in ADR-021 |
| Reply samples | At least 12 real replies to a sample invitation (Outlook desktop, Outlook web, iPhone, Gmail; top-posted, inline, HTML-only, with signatures) saved as parser fixtures |
| Pilot offices | 2 to 4 offices across parties agree to try round one |

## Phase 1: the answer block (shared rules)

- `src/lib/answer-block/fields.ts`: one definition of every section, label, choice list and limit, built from the round's blocks (ADR-001). The zod schema in `src/lib/validation/answer.ts` stays the single rule set.
- `render.ts`: writes the block for an MP and quarter (plain text, and the HTML version for the email).
- `parse.ts`: finds the block, applies the tolerances, and returns either the `record_answer` payload or a list of problems with line numbers (ADR-020).
- `refusal.ts`: returns the office's own block with `# <<< fix this` marks.
- Tests: every fixture from Phase 0, round trips (render, fill, parse), every refusal rule, and the "unchanged block" case.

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

## Phase 4: the entry and the page style

- `src/components/entry/Entry.tsx`: official part and office part (left and right on wide screens, stacked on phones), status at the top of the office part, raw toggle on each part, compact row form for the quarter view.
- Official raw: release row as printed (headings, values, footnote markers), file name, `source_row`, link.
- Office raw: the block exactly as received, in a monospaced box.
- Restyle shared layout, headings, tables and charts to the plain style (ADR-012). Keep `identity.ts` colours and `StatusBadge`, `OwnWords`, `ExplainedBar`, `NotDescribed`.
- Peer median and flag on each figure (ADR-019), from `figure_comparisons`.

## Phase 5: pages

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

## Phase 6: helper and withdraw pages

- `/answer/[year]-q[n]/[slug]`: reuses the current answer form's fields and live bars, with no sign-in and no saving. The output is the block, with "Copy" and an "Open email" link to answers@ (subject only, since long `mailto` bodies are cut off by some clients). It shows the entry exactly as it will be published.
- `/withdraw/[token]`: shows the answer, an optional note and a "Withdraw this answer" button. Nothing happens on page load.

## Phase 7: emails

- Invitation: introduction, figures, how to answer (send the block to answers@, or use the helper page, or write to hello@), the block, guidance. Reminder on day 14 with the same block.
- Confirmation and refusal emails as ADR-020; staff welcome email; quarter-closed reply.
- Everything plain text plus simple HTML; no images, tracking or attachments.

## Phase 8: data, docs and pilot

- CSV: only current answers; `raw_block_url` column; remove compare references (ADR-018).
- Update `setup.md` (inbound provider, webhook secret, MX records; remove office sign-in) and `data-runbook.md` (the quarter cycle with the bot, the plain-words fallback, withdrawals, reading the daily summary).
- Pilot round with the Phase 0 offices; measure first-time acceptance (target 75%) and fallback rate; adjust tolerances, then the full round.

## Defaults chosen (easy to change)

- Answers address `answers@paidbyyou.nz`; questions `hello@paidbyyou.nz`.
- Sender limits 10 an hour and 30 a day; one refusal reply per sender every 10 minutes.
- Plain-words fallback turned around within 5 working days.
- Staff addresses must be on parliament.govt.nz.
- A site withdrawal shows a neutral reason category; an office withdrawal shows only the office's optional note.
