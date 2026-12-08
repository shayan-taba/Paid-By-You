# Decision log: MP disclosure platform

Dec 8, 2026 · @Savvy

## How decisions are made

Each significant decision gets one Architecture Decision Record (ADR) in this log. A decision is significant if it is costly to reverse, affects MPs or privacy, or constrains the design. Small choices live in code review.

| Document | Answers | Changes |
| --- | --- | --- |
| Charter and user stories | Why we build it, for whom, what is in scope | Rarely; scope changes are recorded as an ADR |
| Decision log (this doc) | Why we chose X over Y | One ADR per decision; never rewritten, only superseded |
| Requirements spec (next) | What the system must do, measurably | Updated as ADRs are accepted |
| Architecture and data model (later) | How it is built | Follows from accepted ADRs |

**Process.**

1. Write the ADR as Proposed, with at least 2 real options scored against stated criteria.
2. Test the riskiest assumption where possible (for example, email 10 MPs before committing to a form).
3. Mark it Accepted with the date. If later evidence changes the answer, write a new ADR that supersedes it and set the old one to Superseded.

Statuses: Proposed, Accepted, Rejected, Superseded.

## Decision index

| ADR | Decision | Outcome | Status |
| --- | --- | --- | --- |
| 001 | MP question set | 5 fixed structured questions per quarter, plus 1 per flagged outlier | Accepted |
| 002 | How responses are collected | Online form as primary, email reply as fallback, staff can submit for the MP | Accepted |
| 003 | MP authentication and authorisation | Email OTP code to the official address, per-quarter invitation token, no reusable links | Accepted |
| 004 | Which MPs and periods are tracked | Official data from the 54th Parliament onward; questions for sitting MPs from the 55th | Accepted |
| 005 | Data kept and for how long | Public record kept permanently; staff, subscriber and log data purged on a schedule | Accepted |
| 006 | Response timing and publication | Hybrid: figures and status live, answers released together at a 21-day cutoff | Accepted |
| 007 | Site pages | 9 public pages centred on the MP profile, plus office portal and admin | Accepted |
| 008 | Analysis scope | Publish by default; describe, don't judge; self-reported totals always shown and labelled | Accepted |
| 009 | Data ingestion from official releases | Not yet written |  |
| 010 | Privacy and moderation policy | Not yet written |  |

ADRs 001 to 008 were accepted by Savvy on 8 December 2026.

## ADR template

Copy this block for each new decision.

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

## ADR-001: MP question set

Status: Accepted on 8 December 2026 by Savvy. Decision: ask the same 5 structured questions every quarter, plus 1 short question per flagged outlier.

**Context.** The disclosure layer only works if answers are quick for an office to give and comparable across MPs (stories M1, P3, P4). Official releases show totals by category, but not purpose.

**Criteria**, in priority order:

1. A staffer can answer in under 15 minutes using records the office already keeps.
2. Answers are comparable across MPs and quarters.
3. Nothing creates a safety or privacy risk (no itineraries, locations, family names).
4. Each answer explains a number the public can already see.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Open free-text "explain your expenses" | Easy to write; flexible | Not comparable; invites PR statements; slow to moderate |
| B. Fixed structured set each quarter (recommended) | Comparable; fast to answer; same form every time | Can miss unusual spending |
| C. Bespoke questions only on outliers | Highly relevant | Feels like an accusation; response rate likely lower; no baseline |
| D. Annual survey | Low burden | Too slow to match quarterly data; weak habit |

**Proposed question set (B, plus outlier questions from C).**

| # | Question | Format | Privacy guard |
| --- | --- | --- | --- |
| Q1 | For each international trip this quarter, what was its main purpose and outcome? | Purpose from a list (delegation, select committee, ministerial, party, other) + 200 characters | No dates, cities or companions |
| Q2 | Roughly what share of domestic travel spend was for each purpose? | 4 percentages summing to 100: electorate or constituency, select committee, party or caucus, other | Shares only |
| Q3 | How many trips did family members take under the travel entitlement this quarter? | Whole number | Count only, no names or relationships |
| Q4 | Is your Wellington accommodation owned, rented, or other? | Choice; asked once per term, confirmed each quarter | No address |
| Q5 | Is there anything you want readers to know about this quarter's figures? | Optional, 500 characters | Moderated (story A4) |
| Outlier | Why was this figure higher than similar MPs? | 500 characters, one per flag | Moderated |

**Cadence.** Sent within 7 days of each Parliamentary Service release. Offices have 21 days, with a reminder on day 14 (story A3).

**Consequences.** The question set becomes a versioned schema in the database, so answers stay comparable when wording changes. Purpose categories must be checked against the categories in the official releases before launch.

**Revisit when.** The pilot email to 10 MPs shows a question is consistently skipped or misunderstood.

## ADR-002: How responses are collected

Status: Accepted on 8 December 2026 by Savvy. Decision: run the pilot by plain email, then launch with an online form as the main channel and keep email replies as a fallback that admin transcribes.

**Context.** Structured questions (ADR-001) need structured answers. MP offices are busy, wary of new accounts, and staffers usually do the admin (stories M1, M3, M4, M6).

**Criteria**, in priority order:

1. Lowest effort for the office, so response rate is highest.
2. Answers arrive structured and comparable.
3. Proof the answer came from the MP's office (see ADR-003).
4. Low admin workload for you.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. Email reply only | No new tool for offices; nothing to build | Free text needs manual mapping; slow for you at 130 MPs; easy to lose replies |
| B. Online form only | Structured, validated, versioned; no transcription | Some offices will not click a link from an unknown sender |
| C. Form primary, email fallback (recommended) | Structured for most; nobody is turned away | Two paths to support |
| D. Collect via party whips or research units | One contact per party | Party filters answers; individual MPs lose their voice; slower |
| E. Phone or in-person interviews | High response | Does not scale; hard to verify and quote |

**How the form works.** The quarter's email contains the MP's own figures, the questions in the body (so they can be read without clicking), and a button to the form. The form shows figures beside each question, saves drafts, and shows a preview of exactly what will be published. The MP or a registered staffer submits it.

**Staff delegation.** The office nominates staffers once per term from the MP's official address. Published answers say "submitted by the MP's office", and the MP can withdraw a delegation at any time.

**Consequences.** This moves story M4 (online form) from Should to Must for the first public release, and M3 (email reply) becomes the fallback. The pilot (10 MPs, plain email) still runs first, because it tests willingness before any form is built.

**Revisit when.** The pilot shows offices strongly prefer email, or fewer than 2 of the 10 MPs reply.

## ADR-003: MP authentication and authorisation

Status: Accepted on 8 December 2026 by Savvy. Decision: identify offices by their official parliament.govt.nz address, sign them in with a 6-digit email code (not a clickable magic link), and give each quarter's invitation its own expiring token. Do not use reusable links.

**Context.** The site publishes statements as if from an MP, so impersonation is the worst failure (story A2). Users sign in a few times a year, so anything with setup cost (passwords, authenticator apps) will cut the response rate.

**Criteria**, in priority order:

1. Proves the person controls the MP's official address, or was delegated by it.
2. Works reliably through corporate email security.
3. Almost no friction for someone who signs in 4 times a year.
4. Supported by Supabase Auth without custom crypto.

**Why not a plain magic link.** Supabase magic links are single-use and expire after 1 hour. Corporate link scanners such as Microsoft Safe Links open links to check them, which uses up the link before the person clicks it ([Supabase issue #1214](https://github.com/supabase/auth/issues/1214)). The usual fix is to send a code instead. Parliament's email system is an assumption to check, but most government offices run a scanner of this kind.

**Options.**

| Option | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| A. Reusable magic link per MP | One click, ever | A bearer secret in an inbox; anyone it is forwarded to can post as the MP; no expiry | Reject |
| B. Single-use magic link (Supabase default) | Familiar; built in | Scanners consume it; 1-hour expiry frustrates busy offices | Reject as the only method |
| C. Email OTP code (recommended) | Scanner-proof; built in via `signInWithOtp` with the `{{ .Token }}` template; no password | One extra step: type 6 digits | Adopt |
| D. Per-quarter invitation token in the email link (recommended, with C) | Opens the right MP and quarter directly; can be valid for the 21-day window; safe to be opened by a scanner because it only displays, never submits | Must be built yourself (signed, stored hashed, revocable) | Adopt for navigation only |
| E. Passkeys | Phishing-resistant; one tap for returning staff | In Supabase since May 2026 as an experimental beta; device setup is friction for a quarterly user | Could, later, as optional |
| F. OAuth (Microsoft or Google sign-in) | No codes | Parliament's tenant may block third-party apps; Google does not prove an official address | Reject for v1 |
| G. Password accounts | Familiar | Forgotten every quarter; resets go by email anyway | Reject |

**Sign-in flow.**

1. The quarter's email links to the form with the invitation token (D). The link shows the MP's figures and questions without signing in.
2. To save or submit, the person enters their email. It must be the MP's address or a delegated staff address, and no account is created for any other address (`shouldCreateUser: false`).
3. A 6-digit code is emailed (C). Entering it starts a session limited to that MP's office.
4. After submission, a confirmation goes to the MP's own address listing the answers and who submitted them. Answers publish after 48 hours unless the MP's office objects.

**Authorisation.**

| Role | Can do | Enforced by |
| --- | --- | --- |
| Public (anonymous) | Read published figures and answers | Row Level Security: only rows marked published |
| MP office member | Draft, submit and edit answers for their own MP, for open quarters only | RLS on an `office_members` table linking the user to an MP |
| MP (official address) | Everything an office member can do, plus add or remove staff | Delegation rows can only be created from the MP's own session |
| Admin | Import data, send invitations, moderate, publish | Separate role claim; MFA required |

**Consequences.** Send email through your own domain with SPF, DKIM and DMARC set up, since codes in a spam folder mean no answers. Seed the allowed addresses from Parliament's published MP list each term. The invitation token needs its own table (hash, MP, quarter, expiry, revoked).

**Revisit when.** Parliament's IT confirms they allowlist your domain (then plain magic links become viable), or Supabase passkeys leave beta.

## ADR-004: Which MPs and periods are tracked

Status: Accepted on 8 December 2026 by Savvy. Decision: show official expense data back to the start of the 54th Parliament (late 2023) for every MP, but ask voluntary questions only of sitting MPs in the 55th Parliament, starting with its first full quarter.

**Context.** The 2026 election was held on 7 November, final results came on 27 November, and the new Parliament has 130 seats ([The Spinoff](https://thespinoff.co.nz/politics/27-11-2026/who-won-the-2026-nz-election)). A new term is a natural start for the disclosure layer, but expense data only means something next to a history.

**Options.**

| Option | Pros | Cons |
| --- | --- | --- |
| A. 55th Parliament only, data and questions | Smallest build; clean start | No baseline: the first quarters cannot be compared with anything; returning MPs' history is hidden |
| B. Full history back to the earliest release | Richest analysis | Old formats differ; heavy cleaning; little public interest in MPs gone for a decade |
| C. Official data from the 54th Parliament onward, questions for sitting MPs only (recommended) | Gives 3 years of baseline; returning MPs show trends; questions go only to people who can answer | Former MPs appear with data but no answers, which needs clear labelling |

**Consequences.** Every MP record carries the terms they served. Former MPs' pages show "not asked: not a sitting MP" instead of a response status, so silence is never implied. Older terms can be added later without changing the model.

**Revisit when.** Journalists ask for longer history, or a release format before 2023 turns out to be easy to ingest.

## ADR-005: What data is kept and for how long

Status: Accepted on 8 December 2026 by Savvy. Decision: keep the public record (official figures, published answers, invitation and response history) permanently, and delete personal data about staff, subscribers and logins on a fixed schedule.

**Context.** The site's value is a reliable history, so public-record data should not disappear. The Privacy Act 2020 says personal information should not be kept longer than it is needed, which applies to staffers and subscribers, not to MPs' public expense records.

| Data | Kept | Public? | Notes |
| --- | --- | --- | --- |
| Official expense figures, with source URL and release version | Permanently | Yes | Corrections add a version; nothing is overwritten |
| Published MP answers | Permanently, every version | Yes | An office can withdraw an answer; the page then shows "withdrawn on (date)" |
| Invitation history (sent, reminded, answered, declined, dates) | Permanently | Yes | This is the record behind the response table |
| Former MPs' pages | Permanently | Yes | Marked as former; no new questions |
| Draft and held (moderated) answers | 90 days after the quarter closes | No | Never published |
| Staff delegate names and addresses | Until 90 days after the delegation or term ends | No | Answers show "the MP's office", never a staffer's name |
| Sign-in and audit logs | 12 months | No | Needed to investigate impersonation claims |
| Alert subscribers' email addresses | Until unsubscribe, then deleted within 30 days | No | Double opt-in |

**Consequences.** Use soft deletes with versioning for public tables, and a scheduled job that purges the private rows. The privacy policy states these periods.

**Revisit when.** A legal read (open question in the charter) recommends different periods.

## ADR-006: Response timing and publication

Status: Accepted on 8 December 2026 by Savvy. Decision: a hybrid. Official figures and each MP's response status go live at once, but answers are released together at a fixed cutoff, and late answers are still published with a "late" label.

**Context.** Transparency argues for publishing everything immediately. Fairness argues for a common cutoff: if answers go live one by one, early answerers face scrutiny alone, and later MPs can read others' answers and tailor theirs. The official data is already months old when it is released, so a few weeks' wait for answers adds little delay.

**Criteria**, in priority order:

1. The public can always see who has been asked and who has answered.
2. Answers are comparable and no MP gains from waiting.
3. Early answering is rewarded, not punished.

**Options.**

| Option | Transparency | Fairness and comparability | Verdict |
| --- | --- | --- | --- |
| A. Uniform cutoff, everything published at once | Low: nothing visible for weeks | High | Reject |
| B. Fully live: each answer and "no response, sent X days ago" published as it happens | High | Low: first answerers exposed; tailoring possible; "X days" shaming before the deadline is unfair | Reject |
| C. Hybrid (recommended) | High for status, short delay for answer text | High | Adopt |

**Quarter cycle under option C.**

1. Day 0: official release imported; figures go live; invitations sent; every MP shows "Invited (date)".
2. Day 0 to 21: status updates live to "Answered" (without showing the text) or "Declined". Before the cutoff, nobody is shown as "not responded", only "invited".
3. Day 21: cutoff. All answers received are published together, and the response table for the quarter is marked final.
4. After day 21: late answers are published on arrival, labelled "answered (date), after the deadline". MPs who did not answer show "No response by the deadline".

**On the length of the window.** 21 days fits busy offices and recess weeks. If the pilot shows most answers arrive within 14 days, shorten it to 14 for later quarters.

**Consequences.** Answers need a "submitted" state separate from "published". The response table must not rank MPs before the cutoff.

**Revisit when.** The response rate is high enough that MPs answer within days, or the media treat the cutoff as a hold-back of information.

## ADR-007: Site pages and what each is for

Status: Accepted on 8 December 2026 by Savvy. Decision: 9 public pages (7 in the MVP) built around the MP profile, plus a private portal for MP offices and an admin area. Each page exists to serve at least one Must or Should story.

| Page | Route | Main user | What it is for | Stories | Release |
| --- | --- | --- | --- | --- | --- |
| Home | `/` | Citizen | Search for an MP; headline figures and response rate for the latest quarter | P1, P4 | MVP |
| MP profile | `/mp/[slug]` | Citizen, journalist | Spending by category and quarter, peer comparison, outlier flags, the MP's answers beside each figure, response history | P2, P3, J2 | MVP |
| Quarter report | `/quarters/[id]` | Journalist | All MPs for one quarter, outliers, cycle status (open or final) | J2, P4 | MVP |
| Response tracker | `/responses` | Citizen, journalist | Status per MP and party for each quarter, following ADR-006 | P4 | MVP |
| Data and downloads | `/data` | Journalist, researcher | CSV downloads with versions; later, API docs | J1, J4 | MVP (CSV) |
| Method and corrections | `/method`, `/corrections` | Journalist | How peer groups and outliers are calculated; dated log of every correction | J2, J3 | MVP |
| About and policies | `/about` | Everyone | Non-partisan statement, right of reply, privacy and retention (ADR-005), contact | Charter | MVP |
| Compare | `/compare` | Journalist | Pick 2 to 5 MPs or parties side by side, raw figures only (ADR-008) | J1 | Later |
| Alerts | `/alerts` | Citizen | Subscribe to an MP | P5 | Later |
| MP office portal | `/office` | MP or staffer | Current invitation, answer form, preview of the public page, delegates, past answers | M1 to M6 | MVP |
| Admin | `/admin` | You | Import releases, send invitations, moderate, publish, corrections | A1 to A4 | MVP |

**Consequences.** The MP profile is the most important page and should be designed first. The office portal and admin are private areas behind ADR-003's sign-in.

**Revisit when.** Usage data shows people land mainly on quarter or party pages rather than MP profiles.

## ADR-008: Analysis scope

Status: Accepted on 8 December 2026 by Savvy. Decision: the site describes, it does not judge. Official figures get descriptive analysis, voluntary answers are shown beside them but never blended into a measure, and responsiveness is reported as facts about replying, never about what the reply says.

**Context.** Every derived number is a claim the site must defend to MPs, journalists and possibly a lawyer. The charter already rules out ratings of MPs. This ADR sets where description ends and judgement would begin.

**Default rule.** Publish everything the site holds about public spending and MPs' public answers. Hold something back only for a stated legal or safety reason: defamation (a claim the site cannot prove), the Privacy Act 2020 (third parties, staff), or physical safety (locations, itineraries). Statistical weakness is handled by labelling, not hiding. The one deliberate delay is ADR-006's 21-day release of answer text, which exists for fairness between MPs, and every MP's status stays public during it.

**What each kind of data may be used for.**

| Data | Allowed | Not allowed |
| --- | --- | --- |
| Official figures | Totals, category breakdowns, trends over quarters, comparison with a documented peer-group median, outlier flags with a published rule | Composite scores, "value for money" ratings, predictions |
| Structured voluntary answers (Q1 to Q4) | Shown beside the figure they explain; simple counts and distributions among those who answered, labelled "self-reported by N of 130 MPs", always shown whatever N is, with a note that those who answer chose to | Adjusting or excusing official figures; filling gaps for MPs who did not answer; any measure that mixes answers with official figures |
| Free-text answers (Q5, outliers) | Displayed as written, after moderation | Sentiment, keyword or AI scoring |
| Response data (invited, answered, declined, dates) | The levels in the next table | Site-written claims about why MPs did not answer. The tracker still shows each MP's quarter total beside their status, so readers can draw their own conclusions |

**Response analysis levels.**

| Level | Shown | Where |
| --- | --- | --- |
| One MP, one quarter | Status and date answered | MP profile, response tracker |
| One MP, across the term | Quarters answered out of quarters invited, for example 3 of 4 | MP profile |
| Party, one quarter | Share of that party's MPs who answered | Response tracker |
| Parliament, by quarter | Overall response rate as a trend line | Home, response tracker |

The response tracker lists MPs alphabetically by default. Readers can sort it, but the site does not publish "best" or "worst" lists.

**Compare page.** It shows raw figures side by side with the same peer-median line used on profiles, and the MPs' answers beside their figures. It adds no new metrics.

**Consequences.** Every derived figure links to the method page. Adding any new analysis later means a new ADR.

**Revisit when.** Legal advice flags a specific display as risky, or readers misread self-reported figures as official ones.

## Sources

- [Supabase: passwordless email sign-in (magic link and OTP)](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [Supabase changelog: passkeys for Supabase Auth (beta)](https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta)
- [supabase/auth issue #1214: link scanners consume magic links](https://github.com/supabase/auth/issues/1214)
- [Charter and user stories](https://claude.ai/artifact/2FXgyae6PuC28rCEJnMvTU)

* [The Spinoff: final 2026 election results](https://thespinoff.co.nz/politics/27-11-2026/who-won-the-2026-nz-election)
