# NZ MP Expenses & Voluntary Disclosure: Charter and User Stories

Dec 8, 2026

## Project charter

**Aim.** Make New Zealand MP spending easy to understand, and give MPs a structured, public way to explain it.

**Problem.** Official expense data is released as quarterly totals (Parliamentary Service) and itemised ministerial spending (DIA). Existing sites such as mpexpenses.nz, PublicData NZ and Civic Scope chart these figures, but none ask MPs for context. A large travel total can mean diligent constituency work or poor value, and the public cannot tell which.

**Approach.** Two layers on one site:

1. **Data layer.** Ingest, clean and compare the official releases per MP, party and quarter.
2. **Disclosure layer.** Each quarter, ask every MP the same short set of voluntary questions, publish their answers beside the figures, and publish who answered and who did not.

**Who it serves.** Members of the public, journalists and researchers, and MPs and their staff who want to give context. The site owner runs it as admin.

**Success measures (first 12 months).**

| Measure | Target |
| --- | --- |
| Official data coverage | Every quarter since 2023 for all current MPs, published within 14 days of release |
| MP response rate | At least 15% of MPs answer one or more questions in a quarter |
| Data errors | Fewer than 1 data error per quarter reported and confirmed |
| Reach | At least 1 media story citing the site |
| Right of reply | Every MP with figures to explain is invited to respond within 7 days of each release |

**In scope (first release).** Parliamentary Service quarterly expenses, DIA ministerial expenses, per-MP profile pages, comparisons and outlier flags, a fixed quarterly question set on Parliamentary Service figures, published answers and a response-rate table. Ministers' DIA figures are shown but not asked about in v1 (ADR-016).

**Out of scope.** Itineraries, real-time locations or names of family members. Free-text public Q&A between citizens and MPs. Political commentary or ratings of MPs. Local government and other countries. Paid features.

**Figures as published.** The site mirrors Parliament's and DIA's figures exactly as they publish them; offices add context in their own answers, and errors are corrected at the source (J3).

## Personas

| Persona | Who | Wants | Worry |
| --- | --- | --- | --- |
| Curious citizen (Aroha) | Voter, reads news on a phone, no data skills | See what their local MP spent and whether it looks normal, in under a minute | Numbers without context, jargon |
| Journalist or researcher (Ben) | Press gallery reporter or academic | Compare MPs over time, download data, quote an MP's own explanation | Errors that could embarrass them, stale data |
| MP or staffer (Mere) | MP's executive assistant who handles admin | Add context to the MP's figures quickly, with no political risk | Being misquoted, being ranked as "non-responsive", time cost |
| Admin | Site owner | Ingest each release, send questions, verify and publish answers safely | Legal risk from wrong data, impersonation, workload |

## User stories

The first public release needs 10 Must stories. A plain-email pilot with 10 MPs runs first. At launch, MPs answer through the online form, with email replies as a fallback (ADR-002 in the Decision log).

| ID | Persona | Priority | Story | Acceptance criteria |
| --- | --- | --- | --- | --- |
| P1 | Citizen | Must | As a citizen, I want to find my MP by name, electorate or party, so I can see their spending. | Search by name, party or electorate name returns results as I type; usable on a 375px-wide phone screen. Finding an electorate from a street address is out of scope. |
| P2 | Citizen | Must | As a citizen, I want to see my MP's spending by category and quarter against similar MPs, so I can judge whether it is normal. | Chart by category per quarter; comparison with the median of a peer group (list or electorate; travel distance from Wellington deferred on 11 December 2026, see ADR-019); every figure links to its official source. |
| P3 | Citizen | Must | As a citizen, I want to read the MP's own explanation next to the figure it explains, so I get the context. | Answer shown beside its figure with date answered; labelled as the MP's own statement; edits show a visible history. |
| P4 | Citizen | Should | As a citizen, I want to see which MPs answered this quarter, so I know who engages. | Table by MP and party; "invited", "answered", "declined" and, after the 21-day deadline, "no response" shown separately; neutral wording, no ranking labels. |
| P5 | Citizen | Could | As a citizen, I want an email when my MP's new figures or answers are published. | Opt-in with double confirmation; one-click unsubscribe; no more than one email per quarter per MP. |
| J1 | Journalist | Must | As a journalist, I want to download the data as CSV for any MPs and quarters, so I can do my own analysis. | CSV includes source URL, release date and data version for each row; matches what the site displays. |
| J2 | Journalist | Should | As a journalist, I want outliers flagged with the method explained, so I can find stories and defend them. | Flag rule is documented on the page (for example over 2x peer median); the flag links to any MP explanation. |
| J3 | Journalist | Should | As a journalist, I want a public log of corrections, so I can trust and cite the data. | Every change to published data or answers has a dated log entry with reason. |
| J4 | Journalist | Could | As a researcher, I want a read-only API, so I can build on the data. | Documented JSON endpoints for MPs, quarters and answers; rate-limited. |
| M1 | MP / staff | Must | As an MP's office, I want each quarter's questions sent to my official address with my own figures filled in, so answering is quick. | Sent to the MP's parliament.govt.nz address; shows that MP's figures; asks about each category with spending that quarter, built from those figures (ADR-017); 21-day deadline stated. |
| M3 | MP / staff | Must | As an MP's office, I want to answer by replying to the email if I prefer not to use the form, so I need no new account. | Every invitation offers "Answer online (recommended), or simply reply to this email", with the questions numbered in the body; a reply from the official or a delegated address that passes the parliament.govt.nz DKIM and SPF checks is accepted; admin maps it to the questions; MP gets a confirmation. |
| M4 | MP / staff | Must | As an MP's office, I want an online form with structured fields, so answers are consistent and quick. | Sign-in with a 6-digit email code sent to the official or delegated address (ADR-003); fields per question (choice, number, short text); save draft; submit. |
| M5 | MP / staff | Should | As an MP's office, I want to edit a published answer, so I can fix mistakes. | Edit creates a new version; earlier version stays visible in the history. Editable until the next quarter's invitations go out; after that, corrections go through admin. |
| M6 | MP / staff | Could | As an MP, I want to delegate answering to a staffer, identified by their work email address. | MP approves the staffer once; answers show "submitted by the MP's office". |
| M7 | MP / staff | Won't (v1) | As an MP, I want to answer free-text questions from the public. | Not in v1: overlaps abgeordnetenwatch-style Q&A and raises moderation load. |
| A1 | Admin | Must | As admin, I want to import each official release and check it, so published data is accurate. | Import from the released file; per-MP totals reconcile to the published total; diff against the previous quarter shown before publish. |
| A2 | Admin | Must | As admin, I want to confirm an answer really came from the MP's office, so the site cannot be used to impersonate MPs. | Only answers from the official address, a delegated staff address, or a session signed in with an email code are accepted. A signed-in submission publishes at once (ADR-006); an emailed reply is published when admin has entered it. |
| A3 | Admin | Must | As admin, I want to send the quarter's questions and reminders to all MPs in one action. | One action sends to all current MPs; reminder at day 14; every send logged. |
| A4 | Admin | Should | As admin, I want to withdraw a published answer that causes a legal or privacy problem. | Can withdraw an answer that names family members or third parties, or reveals locations; the withdrawal is a visible, dated record with its reason; MP is told why. |
| A5 | Admin | Won't (v1) | As admin, I want to score or rate MPs. | Not in v1: the site reports figures and answers, not judgements. |

## Open questions and next steps

The biggest unknown is whether MPs will answer at all, so test that before building the disclosure layer.

- [ ] Email 10 MPs across parties one sample question about their latest quarter, and record who replies within 21 days.
- [ ] Confirm the formats and licence of the Parliamentary Service and DIA releases, and whether reuse needs attribution (ADR-009).
- [ ] Get a short legal read on the Privacy Act 2020 for answers that mention other people (ADR-010). Flags no longer wait on a defamation read: decided on 11 December 2026 to show them with strictly factual wording (ADR-010).
- [ ] Check the Q1 and Q2 purpose categories against the categories in the official releases.
- [ ] Choose a name and write the non-partisan stance statement for the About page.
- [ ] Write the requirements spec (functional and non-functional), then architecture and an MVP roadmap.

Settled in the Decision log: the question set (ADR-001), how answers are collected (ADR-002), MP sign-in (ADR-003), which MPs are tracked (ADR-004), retention (ADR-005), response timing and how "declined" is recorded (ADR-006), site pages (ADR-007) and analysis scope (ADR-008).

Decisions are recorded in the [Decision log](adr-001-010.md).
