# Paid By You: Charter and User Stories

Version 2, 13 December 2026 ("pages and MP interaction v2")

## Project charter

**Aim.** Make New Zealand MP spending easy to understand, and give MPs a structured, public way to explain it.

**Problem.** Official expense data is released as quarterly totals (Parliamentary Service) and itemised ministerial spending (DIA). Existing sites such as mpexpenses.nz, PublicData NZ and Civic Scope chart these figures, but none ask MPs for context. A large travel total can mean diligent constituency work or poor value, and the public cannot tell which.

**Approach.** Two layers on one site, always kept visibly apart:

1. **Official figures.** Ingest each official release, check it, and publish every figure exactly as printed, per MP and quarter, with a link to its source file and row.
2. **The office's own words.** Each quarter, ask every sitting MP about their own figures. Offices answer by email from their own address. Answers are published exactly as sent, beside the figures they explain, and the site shows who answered and who did not.

**Principles.** These sit above every decision in the decision log.

- **Figures as published.** The site mirrors Parliament's and DIA's figures exactly. Errors are corrected at the source and logged.
- **Words as written.** An office's answer is published exactly as sent. The site never edits, shortens, summarises or scores it.
- **Describe, don't judge.** Totals, trends and a documented peer median are fine. Ratings, rankings and lists of flagged MPs are not.
- **Deterministic.** Every page is the same data rendered the same way. Anyone can see the raw source behind any figure or answer, and the CSVs match the pages.
- **Ask for as little trust as possible.** Offices need no account, no password and no link to click to take part. Their own sent email is their record of what they said.
- **Plain.** Pages read like a reference article: headings, short paragraphs, tables and simple charts. Nothing decorative that could make the data look less reliable.

**Who it serves.** Members of the public, journalists and researchers, and MPs and their staff who want to give context. The site owner runs it as admin.

**Success measures (first 12 months).**

| Measure | Target |
| --- | --- |
| Official data coverage | Every quarter since 2023 for all current MPs, published within 14 days of release |
| MP response rate | At least 15% of MPs answer one or more questions in a quarter |
| Emailed answers accepted first time | At least 75% of well-intentioned answer emails publish without a fix-and-resend |
| Data errors | Fewer than 1 data error per quarter reported and confirmed |
| Reach | At least 1 media story citing the site |
| Right of reply | Every MP with figures to explain is invited within 7 days of each release |

**In scope.** Parliamentary Service quarterly expenses and DIA ministerial expenses; an MP page and a quarter page, each built from the same entry for one MP and one quarter; a raw view of every figure and answer; a peer median and one published flag rule on each MP's figures; questions built from each MP's own Parliamentary Service figures; answers by structured email with an optional helper page; confirmations, withdrawals and a plain-words fallback; CSV downloads; a corrections log. Ministers' DIA figures are shown but not asked about (ADR-016).

**Out of scope.** Online accounts or sign-in for MPs' offices (ADR-003). A page for choosing MPs to compare side by side (ADR-019). Public version history of answers (ADR-005). Itineraries, real-time locations or names of family members. Free-text public Q&A between citizens and MPs. Political commentary, ratings or rankings of MPs. Local government and other countries. Paid features.

## Personas

| Persona | Who | Wants | Worry |
| --- | --- | --- | --- |
| Curious citizen (Aroha) | Voter, reads news on a phone, no data skills | See what their local MP spent and whether it looks normal, in under a minute | Numbers without context, jargon |
| Journalist or researcher (Ben) | Press gallery reporter or academic | Compare MPs over time, check figures against the source, download data, quote an MP's own explanation | Errors that could embarrass them, stale data |
| MP or staffer (Mere) | MP's executive assistant who handles admin | Add context to the MP's figures quickly, by email, with no account and no political risk | Being misquoted, being ranked as "non-responsive", time cost, trusting an unknown site |
| Admin | Site owner | Ingest each release, send questions, keep the answer bot healthy, handle the rare manual case | Legal risk from wrong data, impersonation, workload |

## User stories

Priorities are for the v2 release. A pilot with a small number of offices across parties runs before the first full round.

| ID | Persona | Priority | Story | Acceptance criteria |
| --- | --- | --- | --- | --- |
| P1 | Citizen | Must | As a citizen, I want to find my MP by name, electorate or party, so I can see their spending. | Search by name, party or electorate returns results as I type; usable on a 375px-wide phone screen. Former MPs are found the same way, marked as former. |
| P2 | Citizen | Must | As a citizen, I want to see my MP's spending over time against similar MPs, so I can judge whether it is normal. | On the MP page, a chart per category shows each quarter's figure beside that quarter's peer median (ADR-019), with the group and its size in words; every figure links to its source. |
| P3 | Citizen | Must | As a citizen, I want to read the MP's own explanation next to the figure it explains, so I get the context. | Official figures and the office's words are always in two clearly separate parts of the entry; the office's part opens with its status and date; the words are labelled as the office's own. |
| P4 | Citizen | Must | As a citizen, I want to see which MPs answered in a quarter, so I know who engages. | The quarter page lists every MP in name order with their status ("Invited", "Answered", "Declined", "Withdrawn", and after the 21-day deadline "No response"); counts by party; neutral wording, no ranking, no sorting by amount. |
| P5 | Citizen | Could | As a citizen, I want an email when my MP's new figures or answers are published. | Opt-in with double confirmation; one-click unsubscribe; no more than one email per quarter per MP. |
| P6 | Citizen | Must | As a reader, I want to see exactly what Parliament published and exactly what the office sent, so I can check the site hasn't changed anything. | Every entry has a "Raw" view: the official row with its column headings as printed, the file and row number, and the office's answer text exactly as received. |
| J1 | Journalist | Must | As a journalist, I want to download the data as CSV for any MPs and quarters, so I can do my own analysis. | CSV includes source URL, release date and data version for each row; matches what the site displays. |
| J2 | Journalist | Should | As a journalist, I want figures above the published rule flagged with the method explained, so I can find stories and defend them. | One rule (over 2× the peer median, groups of 10 or more), shown beside the figure on the MP page and entry, with both numbers and a link to the rule; never as a list. |
| J3 | Journalist | Should | As a journalist, I want a public log of corrections, so I can trust and cite the data. | Every change to published figures, and every withdrawal by the site, has a dated log entry with its reason, at a stable address. |
| J4 | Journalist | Could | As a researcher, I want a read-only API, so I can build on the data. | Documented JSON endpoints for MPs, quarters and answers; rate-limited. |
| M1 | MP / staff | Must | As an MP's office, I want each quarter's questions sent to my official address with my own figures filled in, so answering is quick. | Sent to the MP's parliament.govt.nz address; shows that MP's figures; contains a ready-to-fill answer block built from those figures; 21-day deadline stated. |
| M2 | MP / staff | Must | As an MP's office, I want to answer by sending an email from my own address, so I need no account and keep my own record. | Filling in the answer block and sending it to the answers address publishes the answer within minutes, if the sender check passes and the block is valid. |
| M3 | MP / staff | Must | As an MP's office, I want to see exactly what was published and how to change it, so I'm never misrepresented. | Every accepted email gets a confirmation that shows the answer as it now appears, its link, how to change it, and a withdraw-only link. |
| M4 | MP / staff | Must | As an MP's office, I want a clear reason when an email isn't accepted, so I can fix it in one go. | The reply quotes each problem line and says the fix in one sentence, and returns the office's own block to correct, never a blank one. |
| M5 | MP / staff | Should | As an MP's office, I want an optional page that helps me fill in the answer, so I get live totals and a preview before I send. | The helper page needs no sign-in, stores nothing, shows the same entry readers will see, and produces the answer block to send from the office's own email. |
| M6 | MP / staff | Must | As an MP's office, I want to change or withdraw an answer, so I can fix mistakes. | Sending a new answer replaces the current one; sending "withdraw", or using the withdraw-only link, removes it, with an optional note. Only the current answer is public. Open until the next quarter's invitations go out; after that, through hello@. |
| M7 | MP / staff | Must | As an MP's office, I want to write in plain words if the format doesn't suit me, so I'm never turned away. | A plain email to hello@ from the official address is turned into a filled answer block within 5 working days and sent back for the office to check and send; the site never publishes words the office didn't send itself. |
| M8 | MP / staff | Should | As an MP, I want a staffer to answer for me from their own work address. | The MP adds or removes staff by email from their own address; answers show "the MP's office", never a staffer's name. |
| M9 | MP / staff | Won't | As an MP, I want to answer free-text questions from the public. | Not planned: overlaps abgeordnetenwatch-style Q&A and raises moderation load. |
| A1 | Admin | Must | As admin, I want to import each official release and check it, so published data is accurate. | Import from the released file; per-MP totals reconcile to the published total; diff against the previous quarter shown before publish. |
| A2 | Admin | Must | As admin, I want only genuine emails from an MP's office to change what's published, so the site cannot be used to impersonate MPs. | An answer email is acted on only if it comes from the MP's official address or a delegated address and passes DMARC for parliament.govt.nz, as reported by the receiving mail server. Everything else is refused with a reason, and logged. |
| A3 | Admin | Must | As admin, I want to send the quarter's questions and reminders to all MPs in one action. | One action sends to all eligible MPs; reminder at day 14; every send logged. |
| A4 | Admin | Must | As admin, I want to withdraw a published answer that causes a legal or privacy problem. | Withdrawal removes the answer from public view, shows a neutral dated note, logs the reason in corrections, and tells the office. |
| A5 | Admin | Must | As admin, I want the answer bot to be safe to leave running. | No mail loops (auto-reply headers honoured and set), per-address limits stated in every reply, every message and outcome logged, and a daily summary of anything refused. |
| A6 | Admin | Won't | As admin, I want to score or rate MPs. | Not planned: the site reports figures and answers, not judgements. |

## Open questions and next steps

- [ ] Send a test message from a parliament.govt.nz address (with an office's help) to confirm what the receiving server reports for DKIM, SPF and DMARC, and whether Parliament's gateway rewrites messages (ADR-021).
- [ ] Collect real reply samples (Outlook desktop, Outlook web, iPhone) and add them as parser fixtures before the pilot (ADR-020).
- [ ] Pilot one round with a few offices across parties; measure first-time acceptance and the plain-words fallback rate.
- [ ] Get a short legal read on the Privacy Act 2020 for answers that mention other people (ADR-010).
- [ ] Write the non-partisan stance statement for the About page.

Decisions are recorded in the [decision log](decision-log.md). The v2 build order is in the [v2 build plan](v2-build-plan.md).
