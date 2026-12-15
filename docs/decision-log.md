# Decision log

Version 2, 13 December 2026 ("pages and MP interaction v2")

## How decisions are made

Each significant decision gets one Architecture Decision Record (ADR). A decision is significant if it is costly to reverse, affects MPs or privacy, or constrains the design. Small choices live in code review.

| Document | Answers | Changes |
| --- | --- | --- |
| [Charter and user stories](charter.md) | Why we build it, for whom, what is in scope | Rarely; scope changes are recorded as an ADR |
| Decision log (this doc and the ADR files) | Why we chose X over Y | One ADR per decision; changed only by a dated note or a superseding ADR |
| [v2 build plan](v2-build-plan.md) | What to build, in what order, and how we know it's done | Updated as work lands |
| [Setup](setup.md) and [data runbook](data-runbook.md) | How to run and operate it | Updated with the code |

**Process.**

1. Write the ADR as Proposed, with at least 2 real options scored against stated criteria.
2. Test the riskiest assumption where possible.
3. Mark it Accepted with the date. If later evidence changes the answer, add a dated change note, or write a new ADR that supersedes it.

Statuses: Proposed, Accepted, Rejected, Superseded.

## Decision index

All ADRs below were accepted for v2 on 13 December 2026.

| ADR | Decision | Outcome | Where |
| --- | --- | --- | --- |
| 001 | What MPs are asked | Questions built from each MP's own Parliamentary Service figures: one block per figure, up to 8 lines, set answers for Wellington and VIP transport | below |
| 002 | How answers are collected | Email only: a filled answer block sent from the office's own address; an optional helper page; a plain-words fallback through hello@ | below |
| 003 | Who can answer | The MP's official address or a delegated parliament.govt.nz address, proven by DMARC as reported by the receiving server; no accounts or sign-in | below |
| 004 | Which MPs and periods are tracked | Official data from the 54th Parliament onward; questions for sitting MPs | below |
| 005 | What is kept and for how long | Public record kept permanently; only the current answer is public; messages and personal data purged on a schedule | below |
| 006 | Response timing and publication | Published on acceptance; 21 days drive the status only | below |
| 007 | Site pages | Two views (MP, quarter) built from one entry, plus data, about and corrections; raw view on every entry | below |
| 008 | Analysis scope | Describe, don't judge; one peer median and one flag rule; no rankings | below |
| 009 | Data ingestion from official releases | xlsx read by header label, review queue, PDF archived and hashed, versioned releases | [adr-009-015.md](adr-009-015.md) |
| 010 | Privacy and moderation | Published as sent, never edited; withdrawals remove the answer with a short dated note | [adr-010.md](adr-010.md) |
| 011 | Application stack | Next.js + React + TypeScript + Supabase on Node 24 | [adr-009-015.md](adr-009-015.md) |
| 012 | UI components and styling | MUI for controls, Tailwind for layout, a plain reference-article style | [adr-009-015.md](adr-009-015.md) |
| 013 | Data model and immutable record | Append-only tables, RLS everywhere, MPs matched by MemberID | [adr-009-015.md](adr-009-015.md) |
| 014 | Hosting, region and backups | Vercel and Supabase in Sydney, off-site dumps | [adr-009-015.md](adr-009-015.md) |
| 015 | Quality gates | ESLint, Prettier, Vitest, Playwright with axe, pgTAP, parser fixtures | [adr-009-015.md](adr-009-015.md) |
| 016 | Ministerial expenses (DIA) | A separate source, never combined; ministers not asked about DIA figures | [adr-016.md](adr-016.md) |
| 017 | What isn't described | "Not described by the office: $X" per figure, never ranked | [adr-017.md](adr-017.md) |
| 018 | CSV data downloads | Three files, any MPs and quarters by address, provenance on every row | [adr-018.md](adr-018.md) |
| 019 | Peer medians and flags | Shown on the MP page and entry; one rule; no compare page | [adr-019.md](adr-019.md) |
| 020 | The answer email format and the answer bot | Plain `Field: value` lines between two markers; strict on meaning, lenient on typing | [adr-020.md](adr-020.md) |
| 021 | Receiving email and checking senders | An inbound provider that gives the raw message and its own authentication results | [adr-021.md](adr-021.md) |

## ADR template

```markdown
### ADR-NNN: <decision title>

Status: Proposed | Accepted | Rejected | Superseded by ADR-NNN
Date: YYYY-MM-DD

Context: the problem, the constraints and the user stories it serves.

Criteria: what a good answer must do, in priority order.

Options:
| Option | Pros | Cons |

Decision: the chosen option, in one sentence.

Consequences: what this makes easier, harder, and what we must now build or test.

Revisit when: the evidence that would reopen this decision.
```

## ADR-001: What MPs are asked

Status: Accepted on 13 December 2026.

**Context.** The disclosure layer only works if answers are quick for an office to give and can be read against the figure they explain (stories M1, P3). Official releases show totals by category, with no purpose.

**Criteria**, in priority order:

1. Each answer explains a number the reader can already see, in the same units.
2. A staffer can answer in under 15 minutes using records the office already keeps.
3. Answers are comparable across MPs and quarters.
4. Nothing creates a safety or privacy risk.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Open free text ("explain your expenses") | Easy to write | Not comparable; invites PR statements; can't show how much is explained |
| B. A fixed survey (shares, counts) every quarter | Same every time | Percentages don't match the dollar figure a reader sees |
| C. Questions built from each MP's own figures (chosen) | Every answer sits against a figure; shows how much is explained | The question set differs per MP, so it must be generated |
| D. Questions only about flagged figures | Short | Feels like an accusation; no baseline |

**Decision.** Option C. Each eligible MP gets one block per Parliamentary Service figure above $0 that quarter, showing the official amount.

| Figure | What the office gives |
| --- | --- |
| Wellington accommodation | Where the MP stayed: 1 a home the MP owns, 2 a place the MP rents, 3 hotels, 4 something else; plus "anything else worth knowing" (up to 300 characters, needed for 4). Once given, the whole figure counts as described. No lines. |
| Other accommodation | Up to 8 lines. |
| Travel: domestic, international | Up to 8 lines for each part, against each part's own figure. Releases before Parliament split travel keep one travel figure. |
| Travel: VIP transport | One optional description (up to 300 characters) that covers the whole amount. No lines. Only a few office-holders have it. |
| Inter-parliamentary travel | Not asked. Official delegations, already published. Shown read-only. |
| Each quarter | Number of family trips taken under the travel entitlement (a count). One optional note for readers (up to 500 characters). |

**Lines.** A line is either an expense or a refund, and expenses and refunds share the 8.

- **Rows by kind of cost:** each figure is explained in fixed rows, one per kind of cost the Speaker's rules fund: flights and other scheduled travel, taxis and rental cars, and own car for domestic travel; hotels and motels, and non-commercial (such as staying in a private home), for other accommodation; one row per international trip. Each row asks the amount, the type of work, where (NZ region, or country abroad), one-way trips or nights where they fit, and "in your own words" (up to 500 characters, the one limit for every free-text answer). A row covering more than one type of work is copied and split. The words are required when the type of work is "other", and on every international trip, because there are few of them and a choice alone says too little.
- **Types of work:** eight choices (question set 2). The Speaker's Determination 2026 has no list, only the test in the Parliament Act 2025 s 61: a purpose connected with a member's role and functions as a member, or with a party's functions directly connected to its activities in Parliament, and never electioneering. The list is built from the 2014 Directions' list of parliamentary business (cl 5), which spells out what that test covers, plus three practical choices. One choice for each kind of work a reader would tell apart; 2014 items are merged where readers wouldn't.

  | # | Choice | Source |
  | --- | --- | --- |
  | 1 | Travel between Wellington and home | Practical: most MPs' largest domestic cost; the Determination is built around the primary place of residence (cl 9). New Zealand travel only |
  | 2 | Electorate or constituency work | 2014 cl 5(a)(iv): representing electors, receiving representations. "Constituency" covers list MPs |
  | 3 | House and select committee business | 2014 cl 5(a)(i) to (iii): sittings, committees, research for the House |
  | 4 | Portfolio or spokesperson work | Part of a member's role and functions (s 61); 2014 cl 5(a)(iv) "explaining the application of policy". Common, and would otherwise all be "other" |
  | 5 | Party work in Parliament (such as caucus) | 2014 cl 5(a)(v) and (vi); s 61's party limb. Not "party" alone: running the party or electioneering is never a parliamentary purpose |
  | 6 | Official functions, events and conferences | 2014 cl 5(a)(vii) |
  | 7 | Personal | 2026 cl 37(2): scheduled domestic travel needn't have a parliamentary purpose. Flights and other scheduled travel only |
  | 8 | Other | The catch-all, with the office's own words |
- **Refunds:** a row with a minus sign in front of its amount ("Amount: -200") is money paid back or a correction, on the row for its kind of cost. The type of work is optional on it, and "in your own words" is recommended to say what it was (a refund this quarter, or a correction to an earlier one). There's no separate refund row to add. The rows' net total never goes below zero.

**Figures below zero.** A negative figure (a refund or adjustment for an earlier quarter) isn't asked about. It's shown as "-$X, a refund or adjustment", with an optional note of up to 300 characters.

**Location.** Structured fields ask only for an NZ region, or a country or region abroad. In their own words, offices may give past dates and places where they explain a figure. They must leave out upcoming travel, home addresses, and the names of family or staff (ADR-010).

**Cadence.** Sent within 7 days of each Parliamentary Service release. Offices have 21 days, with one reminder on day 14 (ADR-006).

**Who is asked.** Sitting MPs with at least one figure above $0. Someone who was a minister at any time in the quarter isn't asked about that quarter (ADR-016).

**Consequences.** The database builds each MP's blocks from the published figures (`prepare_round`), so the email, the helper page and the published entry always show the same figures. The question set is the same structure for every MP, so the email format can be generated from it (ADR-020).

**Revisit when.** The pilot shows a field is consistently skipped or misunderstood.

## ADR-002: How answers are collected

Status: Accepted on 13 December 2026.

**Context.** Offices are busy, wary of unknown websites, and unlikely to trust a new account on a site run by an individual (persona Mere). The site still needs structured answers it can publish without editing (ADR-010), and proof of who sent them (ADR-003). One channel is easier to explain, build and defend than several.

**Criteria**, in priority order:

1. Asks the office for as little trust as possible: no account, no password, no link that acts on their behalf.
2. The office keeps its own record of exactly what it said.
3. Answers arrive structured enough to publish exactly as sent.
4. Low effort for the office, and nobody is turned away.
5. Low workload for admin.

**Options.**

| Option | Trust asked | Office's record | Effort | Admin work |
| --- | --- | --- | --- | --- |
| A. Online form with an emailed sign-in code | High: an unfamiliar site that feels like an official system | Our confirmation only | Low once signed in | Low |
| B. Personal link per office | High: a bearer link anyone can use | Our confirmation only | Lowest | Low |
| C. Free-text email, admin drafts the published version | Low | Their sent email | Lowest | High; words not exactly theirs |
| D. Structured email from the office's own address, with an optional helper page and a plain-words fallback (chosen) | Lowest: their own mailbox proves it | Their sent email plus our confirmation | Low with the helper; a fix-and-resend if the block is wrong | Low; only fallbacks |

**Decision.** Option D. Email is the only way an answer is given or changed.

- **Two addresses.** Answers go to `answers@paidbyyou.nz`, which only the answer bot reads. Questions, and anything in plain words, go to `hello@paidbyyou.nz`, which a person reads.
- **The invitation** opens with a short personal introduction (who runs the site, what it shows, what readers will see), then the MP's figures, then a ready-to-fill answer block built from those figures (ADR-020). It says how to send it, links the optional helper page, and offers hello@ for anything in plain words.
- **The answer bot** reads each email to answers@, checks the sender (ADR-003) and the block (ADR-020), and then either publishes and confirms, or replies with exactly what to fix. Nothing is guessed.
- **Actions** are `explain`, `decline` and `withdraw`, given in the block. A new `explain` replaces the current answer. `decline` replaces any answer with "Declined". `withdraw` removes the answer, with an optional note. MPs also add and remove staff by email (ADR-003).
- **Confirmation.** Every accepted email gets a reply showing the entry as it now appears, its link, how to change it, and a withdraw-only link (ADR-003). The office's own sent email plus this reply is the complete record.
- **Helper page (optional).** A public page for each invited MP and quarter shows the same form fields as the email, with live bars, totals and "not described", and a preview of the published entry. It needs no sign-in, stores nothing, and changes nothing. Its output is the filled answer block, with a "Copy" button and an "Open email" link addressed to answers@. The office still sends it from their own email, so authority always comes from their mailbox.
- **Plain-words fallback.** An office can write to hello@ in plain words from the MP's official or a delegated address. Within 5 working days, admin turns it into a filled answer block and sends it back. The office checks it and sends it to answers@ themselves. Every bot rejection offers this route. The site never publishes words the office didn't send itself.
- **Trust measures.** Every email comes from the same sender on the site's own domain, with SPF, DKIM and DMARC. No attachments, images, tracking or shortened links. Every email names a person and gives hello@.

**Consequences.** There is no office portal, no sign-in for offices, and no per-office links to the form. The answer form's validation rules become the bot's rules, written once and shared with the helper page (ADR-020). The bot must be safe to leave running (ADR-020, ADR-021). A rejected email costs the office a round trip, so first-time acceptance is a success measure, and the helper page is built in the first release.

**Revisit when.** First-time acceptance stays below 75% after the helper page is in use; more than a quarter of answers come through the plain-words fallback; or the site has earned enough trust that offices ask for an online form.

## ADR-003: Who can answer

Status: Accepted on 13 December 2026.

**Context.** The site publishes statements in an MP's office's name, so impersonation is the worst failure (story A2). With email as the only channel (ADR-002), identity must come from the email itself. Sending a sign-in code to the office's address and asking them to type it into a site proves the same thing as an email they send, but asks for more trust and more steps.

**Criteria**, in priority order:

1. Proves the email came from the MP's official address, or an address the MP delegated.
2. Uses checks made by mail servers, not code we write to verify signatures ourselves.
3. Nothing for the office to set up, sign in to or remember.
4. A stolen or forwarded email can do as little harm as possible.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Emailed sign-in code on the website | Proven pattern | An account on an unfamiliar site; more steps; a second system |
| B. Trust the From address alone | Simple | Trivially forged |
| C. Verify DKIM signatures in our own code | Full control | Easy to get subtly wrong; duplicates what mail servers already do |
| D. DMARC result reported by the receiving mail server, plus an allowed-sender list (chosen) | Standard; aligned to the visible From; no crypto of our own | Depends on the provider passing the results on (ADR-021) |

**Decision.** Option D.

- **Allowed senders.** For each MP: their official parliament.govt.nz address, plus any staff addresses the MP has delegated. Staff addresses must be on parliament.govt.nz too, so the same domain check covers them. Addresses are matched exactly, ignoring case.
- **The check.** An email is acted on only if the receiving server reports DMARC pass for parliament.govt.nz, aligned with the From address (ADR-021). If DMARC isn't reported, a DKIM pass for the parliament.govt.nz domain, aligned with From, is accepted instead. Anything else is refused with a plain reason and logged. A refused email that looks genuine (right address, failed check) is flagged to admin, in case Parliament's gateway changed something.
- **Which MP.** The block names the MP. The sender must be allowed for that MP. A staffer who works for two MPs sends one email per MP.
- **Delegation.** The MP sends an email from their own official address to answers@ with action `add-staff` or `remove-staff` and the staff address. Each change is confirmed to the MP's address, and the staffer gets a short welcome email. Staff can answer, decline and withdraw, but can't add staff.
- **Withdraw-only link.** Each confirmation contains a link that can only withdraw that answer. Opening it shows a page with a "Withdraw this answer" button and an optional note. Nothing happens until the button is pressed, so link scanners can't trigger it. The worst a forwarded link can do is take an answer down, which the office can undo by sending the answer again. The link stops working when that answer is replaced or the quarter closes.
- **Admin.** Admin signs in to the site with Supabase Auth and MFA. Offices never do.
- **Limits.** Per sender: 10 emails an hour and 30 a day. Over the limit, emails are logged but not acted on, with one notice per hour. The limits are stated in the footer of every bot reply.

**Consequences.** Office sign-in, sessions and per-quarter invitation tokens are removed. Allowed senders are seeded from Parliament's published MP list each term. Before the pilot, one real email from a parliament.govt.nz address must be tested end to end (ADR-021).

**Revisit when.** Parliament's mail changes in a way that breaks DMARC alignment, the site becomes trusted enough that offices ask for an online form, or a withdraw-only link is misused.

## ADR-004: Which MPs and periods are tracked

Status: Accepted on 13 December 2026.

**Context.** The 55th Parliament (130 seats) began after the 7 November 2026 election ([The Spinoff](https://thespinoff.co.nz/politics/27-11-2026/who-won-the-2026-nz-election)). A new term is a natural start for the questions, but expense figures only mean something next to a history.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. 55th Parliament only, figures and questions | Smallest | No baseline; returning MPs' history hidden |
| B. Full history back to the earliest release | Richest | Old formats differ; heavy cleaning; little interest |
| C. Figures from the 54th Parliament onward; questions for sitting MPs only (chosen) | 3 years of baseline; questions only to people who can answer | Former MPs have figures but no answers, which needs labelling |

**Decision.** Option C.

**Consequences.** Every MP record carries its terms. Former MPs' entries show "Not asked: not a sitting MP", so silence is never implied. Older terms can be added later without changing the model.

**Revisit when.** Journalists ask for longer history, or an older release format turns out to be easy to ingest.

## ADR-005: What is kept and for how long

Status: Accepted on 13 December 2026.

**Context.** The site's value is a reliable record of public spending and of what offices said. The Privacy Act 2020 says personal information shouldn't be kept longer than needed. Offices also need to be able to change their answer without every earlier draft staying public.

**Criteria**, in priority order:

1. Official figures and the current answer are never lost.
2. Readers see the office's current position, not its drafts.
3. Disputes about who said what can be settled from records.
4. Personal data is kept no longer than needed.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Every version of every answer public | Maximum transparency | Discourages offices from correcting mistakes; readers see superseded words |
| B. Only the current answer public; earlier versions kept privately (chosen) | Offices can fix mistakes freely; records exist for disputes | Readers can't see what changed |
| C. Only the current answer kept at all | Least data | No way to settle a dispute |

**Decision.** Option B.

| Data | Kept | Public? | Notes |
| --- | --- | --- | --- |
| Official figures, with source file, row, URL and release version | Permanently | Yes | Corrections add a version and a corrections entry |
| The current answer for each MP and quarter | Permanently | Yes | Exactly as sent |
| Earlier answers for the same MP and quarter | Permanently | No | For disputes and audit only |
| Withdrawn answers | Permanently | No | Public sees "Withdrawn (date)" and the optional note |
| Invitation history (sent, reminded, answered, declined, withdrawn, dates) | Permanently | Yes, as statuses | The record behind the quarter page |
| Accepted answer emails (raw message) | While the answer they produced is the current one, plus 12 months from when it was replaced or withdrawn | No | Evidence of who sent what. The message's record (date, outcome, link to the answer) stays without its content |
| Refused or rejected emails | 90 days | No | For fixing the bot and spotting abuse |
| Delegated staff addresses (no names) | Until 90 days after the delegation or term ends | No | Answers show "the MP's office" |
| Admin sign-in and audit logs | 12 months | No | |
| Alert subscribers' addresses | Until unsubscribe, then deleted within 30 days | No | Double opt-in |

**Consequences.** Public tables are append-only (ADR-013). A view exposes only the current answer. A scheduled job purges private rows. The About page states these periods.

**Revisit when.** A legal read recommends different periods.

## ADR-006: Response timing and publication

Status: Accepted on 13 December 2026.

**Context.** Transparency argues for publishing answers immediately. Fairness argues against labelling anyone as not responding too early.

**Criteria**, in priority order:

1. The public can always see who has been asked and who has answered.
2. Nothing is held back without a stated legal or safety reason (ADR-008).
3. No MP is labelled as not responding before the deadline.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Hold all answers to a common release day | Fair to early answerers | Nothing visible for weeks |
| B. Publish each answer on acceptance; the deadline changes only the status (chosen) | Immediate; simple | Early answerers are seen first; later MPs can read earlier answers |

**Decision.** Option B.

1. Day 0: release imported, figures live, invitations sent, every eligible MP shows "Invited (date)".
2. Days 0 to 21: an accepted email publishes at once. The MP shows "Answered (date)" or "Declined (date)".
3. Day 21: MPs who haven't answered show "No response".
4. After day 21: late answers publish on arrival, shown as "Answered (date), after the deadline".
5. The quarter stays open for changes until the next quarter's invitations go out. After that, changes go through hello@ and admin.

**Consequences.** Status is computed from dates and the current answer, so "No response" appears on day 22 without anyone acting. Problems in a published answer are handled by withdrawal afterwards (ADR-010), not by holding answers back.

**Revisit when.** A pattern of tailoring answers to earlier ones appears, or early answerers say they're disadvantaged. If most answers arrive within 14 days, shorten the window.

## ADR-007: Site pages

Status: Accepted on 13 December 2026.

**Context.** Readers need two questions answered: "what did this MP spend over time, and what did they say?" and "what happened in this quarter across Parliament?" Both are made of the same unit: one MP's figures and answer for one quarter. Fewer pages, built from one shared unit, are easier to understand, test and trust, and make the site feel like what it is, the data rendered deterministically.

**Criteria**, in priority order:

1. Every Must and Should story is met.
2. Official figures and the office's words are never confused.
3. As few page types as possible, reusing the same parts.
4. Every entry has a stable address that can be cited.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Many purpose-built pages (profile, compare, responses, method, and so on) | Each page tuned to one job | More to build and explain; the same data shown several ways |
| B. Two views (MP, quarter) built from one entry, plus data, about and corrections (chosen) | One pattern to learn; one component to test; matches how the data is shaped | Long pages for MPs with many quarters, handled with a contents list |

**Decision.** Option B.

| Page | Route | What it is for | Stories |
| --- | --- | --- | --- |
| Home | `/` | Search for an MP, then the latest quarter's page | P1, P4 |
| MPs | `/mps` | Every MP, current first; former MPs by a filter | P1 |
| MP | `/mps/[slug]` | Summary, a chart per category over time with the peer median, then every quarter's entry, newest first | P2, P3, J2 |
| Quarter | `/quarters/[year]-q[n]` | Summary (release, response counts by party), then every MP in name order with their status and entry | P4 |
| Entry | `/mps/[slug]/[year]-q[n]` | One MP, one quarter: the citable address, and the same entry shown in both views | P3, P6, J2 |
| Data | `/data` | CSV downloads and column meanings | J1 |
| About | `/about` | What the site is, how a quarter works, method (peer groups, flags, not described), policies (published as sent, withdrawals, privacy, retention), for MPs' offices (how to answer), who runs it | Charter |
| Corrections | `/corrections` | Every correction and site withdrawal, dated, newest first | J3 |
| Answer helper | `/answer/[year]-q[n]/[slug]` | The optional helper page for offices (ADR-002) | M5 |
| Withdraw | `/withdraw/[token]` | The withdraw-only page (ADR-003) | M6 |

Earlier routes (`/compare`, `/responses`, `/method`, `/office`, `/respond`) redirect to their nearest page.

**The entry.** One component, used on the MP page, the quarter page and its own page.

- **Two parts, always in the same place.** "Official figures" on the left and "In the office's own words" on the right on wide screens; one above the other on phones. Each part has its own heading. The office's part always opens with its status ("Answered 3 Feb", "Declined", "Withdrawn", "No response", "Not asked: …").
- **Official figures.** Each figure with its source link, the peer median and the flag where one applies (ADR-019), and the "not described" amount where the office answered (ADR-017).
- **The office's words.** The answer laid out against each figure, exactly as sent, in the disclosure colour.
- **Raw view.** A "Raw" button on each part. Official raw shows the release row exactly as printed, with the column headings, footnote markers, file name, row number and a link to the file. Office raw shows the answer block exactly as received, between its markers. The only processing is picking out the row or the block.
- **Compact form.** In the quarter view, each MP is one row (name, party, seat, total, status), and opening the row shows the full entry.

**Look.** Plain, like a reference article (ADR-012): a contents list, headings, short paragraphs, tables and small charts. The disclosure colour (plum) is kept for the office's words and statuses about them. Statuses use neutral grey for "Declined", "No response", "Withdrawn" and "Not asked". No status uses red or green.

**Consequences.** The quarter page never sorts by amount and never lists flags (ADR-008, ADR-019). The helper page renders the same entry component, so offices preview exactly what readers will see. About is long but sectioned, with anchors for each policy so they can be linked from emails.

**Revisit when.** Usage shows readers can't find what they need from these pages, or the MP page becomes too long to read on a phone.

## ADR-008: Analysis scope

Status: Accepted on 13 December 2026.

**Context.** Every derived number is a claim the site must defend to MPs, journalists and possibly a lawyer. The charter rules out ratings. This sets where description ends and judgement would begin.

**Default rule.** Publish everything the site holds about public spending and MPs' public answers. Hold something back only for a stated legal or safety reason: defamation, the Privacy Act 2020 (third parties, staff), or physical safety (locations, itineraries). Statistical weakness is handled by labelling, not hiding.

| Data | Allowed | Not allowed |
| --- | --- | --- |
| Official figures | Totals, category breakdowns, trends over quarters, the peer median and one flag rule (ADR-019) | Composite scores, "value for money" ratings, predictions, rankings |
| Answers | Shown beside the figure they explain; "not described" per figure (ADR-017); simple counts among those who answered, labelled "self-reported by N of 130 MPs" | Adjusting or excusing official figures; filling gaps for MPs who didn't answer; any other measure mixing answers with figures |
| Free text | Displayed exactly as sent | Sentiment, keyword or AI scoring |
| Response data | Status per MP and quarter; quarters answered out of quarters asked, per MP; share answered per party and overall, per quarter | Site-written claims about why MPs didn't answer |

**Ordering.** Lists of MPs are in name order, filterable by party and seat type. The site never sorts MPs by spending, and never publishes "best", "worst" or flagged lists. Anyone can do their own analysis from the CSVs.

**Consequences.** Every derived figure links to the method section of About. Any new analysis needs a new ADR.

**Revisit when.** Legal advice flags a display as risky, or readers misread self-reported figures as official ones.

## Sources

- [The Spinoff: final 2026 election results](https://thespinoff.co.nz/politics/27-11-2026/who-won-the-2026-nz-election)
- [RFC 7489: DMARC](https://www.rfc-editor.org/rfc/rfc7489)
- [RFC 8601: Authentication-Results header](https://www.rfc-editor.org/rfc/rfc8601)
- [RFC 3834: Recommendations for automatic responses to email](https://www.rfc-editor.org/rfc/rfc3834)
