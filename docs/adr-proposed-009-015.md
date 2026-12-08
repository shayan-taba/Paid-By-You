# Proposed ADRs: technical foundations

Versions are current as of 8 December 2026. ADR-010 (privacy and moderation) is still to be written.

| ADR | Decision                               | Outcome                                                                                                    | Status   |
| --- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------- |
| 009 | Data ingestion from official releases  | Offline TypeScript script, PDF text extraction, review file, versioned releases                            | Proposed |
| 011 | Application stack                      | Next.js 16.5 (App Router) + React 19.3 + TypeScript + Supabase, on Node 24 LTS with pnpm                   | Proposed |
| 012 | UI components and styling              | MUI v9 for components, Tailwind v4 for layout, combined through CSS layers; MUI X Charts for charts        | Proposed |
| 013 | Data model and immutable public record | Append-only tables enforced by database triggers; RLS on every table                                       | Proposed |
| 014 | Hosting, region and backups            | Vercel in Sydney (syd1) + Supabase in Sydney (ap-southeast-2), Pro plan before launch, plus off-site dumps | Proposed |
| 015 | Quality gates                          | ESLint + Prettier, Vitest, Playwright with axe, pgTAP for RLS, GitHub Actions                              | Proposed |

---

## ADR-009: Data ingestion from official releases

**Status:** Proposed
**Date:** 2026-12-08

**Context.** Parliamentary Service publishes members' expenses each quarter as PDF files, listed on data.govt.nz ("Disclosure of members' expenses from 1 April to 30 June 2024", and so on). There is no API. ADR-004 needs releases back to the 54th Parliament, and ADR-005 says corrections add a version and never overwrite. Every published figure must be traceable to its source (stories J2, J3).

**Criteria, in priority order:**

1. Every figure traces to a source file, page and hash.
2. Nothing reaches the public site without a human check.
3. A wrong import can be corrected without rewriting history.
4. Low running cost and little infrastructure.

**Options.**

| Option                                                                                    | Pros                                                         | Cons                                                                  |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| A. Manual entry into an admin form                                                        | No parsing code                                              | 130 MPs × categories × quarters by hand; error-prone; slow            |
| B. Offline script: extract PDF text, parse, write a review CSV, then commit (recommended) | Reproducible; testable parser; human review step; no servers | Parser must be adjusted when the PDF layout changes                   |
| C. Scheduled cloud job that fetches and publishes automatically                           | Fully automatic                                              | Publishes unchecked data; scraping fragility hits production directly |
| D. Commercial PDF-table extraction service                                                | Handles hard layouts                                         | Cost; sends data to a third party; still needs review                 |

**Decision.** Option B: a TypeScript script (`pnpm ingest`) that hashes the PDF, extracts text with `unpdf`, parses rows with a pure, unit-tested parser, writes a review CSV, and only with `--commit` inserts a new `releases` version and its `expense_lines` using the server secret key. Releases stay unpublished until an admin sets `published_at`.

**Consequences.** Parser tests use saved page text from real releases as fixtures. MP names in the PDF must match `mps.slug`, and the script fails on any unmatched name rather than guessing. A correction is a new release version that `supersedes` the old one. The script can later run from a manual GitHub Action.

**Revisit when.** Parliamentary Service publishes CSV or an API, or a release layout defeats text extraction (then try option D for that release only).

---

## ADR-011: Application stack

**Status:** Proposed
**Date:** 2026-12-08

**Context.** I am the sole developer and already know Next.js, React, MUI, Tailwind and Supabase. The site is mostly public, read-heavy pages (ADR-007), with a small authenticated portal for MP offices and an admin area. Sign-in is email OTP (ADR-003).

**Criteria, in priority order:**

1. Uses skills I already have.
2. Supported, current versions with a clear security patch line.
3. Public pages are fast and indexable.
4. Auth and access rules live in one place.

**Options.**

| Option                                              | Pros                                                                                                                                          | Cons                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| A. Next.js 16.5 App Router + Supabase (recommended) | Known stack; server rendering and Partial Prerendering for public pages; Supabase gives Postgres, Auth with email OTP, and RLS in one service | Next.js moves quickly; security releases need prompt upgrades |
| B. Astro + React islands + Supabase                 | Very fast static pages                                                                                                                        | New framework for me to learn; portal and forms less natural         |
| C. Remix / React Router 7 + Supabase                | Good forms model                                                                                                                              | New framework for me to learn; smaller ecosystem for MUI SSR         |
| D. Next.js + separate Postgres + Auth.js            | More control                                                                                                                                  | More moving parts; RLS and auth glued by hand                 |

**Decision.** Option A, with these versions:

| Part       | Version                                                      | Note                                                                                                                                 |
| ---------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Node.js    | 24 LTS                                                       | Active LTS until April 2028. Node 26 also became LTS in October 2026; move when the ecosystem catches up                             |
| pnpm       | 12                                                           | Pinned with `packageManager`                                                                                                         |
| Next.js    | 16.5.x                                                       | App Router, Turbopack, Cache Components on (the default), React Compiler on. Upgrade to the 16.5 security patch due 15 December 2026 |
| React      | 19.3                                                         |                                                                                                                                      |
| TypeScript | 7.0 for `tsc`, 6.0 kept as `typescript`                      | `typescript-eslint` still needs the TypeScript 6 API, so the Next.js docs recommend this side-by-side alias setup                    |
| Supabase   | `@supabase/supabase-js` 2.120, `@supabase/ssr` 0.12, CLI 3.5 | Use `getClaims()` on the server, never `getSession()`. Note `@supabase/ssr` is still labelled beta                                   |
| Validation | Zod 4                                                        | Same schemas on client and server                                                                                                    |
| Forms      | React Hook Form 7 + Server Actions                           |                                                                                                                                      |

**Consequences.** The session refresh runs in `src/proxy.ts` (Next.js 16 renamed middleware to proxy). Pages that read cookies must sit inside `<Suspense>` because Cache Components is on. Subscribe to Next.js and Supabase security advisories.

**Revisit when.** typescript-eslint supports TypeScript 7 natively (drop the alias), or `@supabase/ssr` reaches 1.0 with breaking changes.

---

## ADR-012: UI components and styling

**Status:** Proposed
**Date:** 2026-12-08

**Context.** The office form (ADR-002) needs accessible, well-tested inputs, validation messages and a preview. Public pages need charts (ADR-008) and tables. I know both MUI and Tailwind.

**Criteria, in priority order:**

1. Accessible form and table components without building them.
2. One consistent look, light and dark.
3. Charts that match the rest of the UI.
4. Small amount of styling code to maintain.

**Options.**

| Option                                                                     | Pros                                                                                             | Cons                                                         |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| A. MUI v9 only                                                             | Complete accessible components; one theme                                                        | Layout with `sx` is verbose                                  |
| B. Tailwind v4 only (plus a headless kit such as shadcn/ui)                | Small CSS; full control                                                                          | Must assemble and maintain form, table and dialog components |
| C. MUI v9 for components, Tailwind v4 for layout and spacing (recommended) | Best of both; MUI documents this setup with CSS layers so Tailwind utilities override MUI styles | Two systems to learn the boundaries of                       |

**Decision.** Option C. MUI v9 (`@mui/material` 9.6) supplies components and the theme; Tailwind v4.3 is used for layout, spacing and responsive tweaks, not for restyling MUI components. They are combined with `AppRouterCacheProvider options={{ enableCssLayer: true }}` and the layer order `@layer theme, base, mui, components, utilities;`. Charts use MUI X Charts (MIT community package), which shares the MUI theme. Commercial MUI X Pro/Premium packages are not used.

**Consequences.** Dark mode uses MUI's class selector, and Tailwind's `dark:` variant is set to the same class. MUI still depends on Emotion; MUI has said a future major will explore dropping it, which would mean a migration later.

**Revisit when.** MUI ships its Emotion-free major, or the charts need something MUI X Charts cannot do (then consider Recharts or Observable Plot for that page).

---

## ADR-013: Data model and immutable public record

**Status:** Proposed
**Date:** 2026-12-08

**Context.** ADR-005 keeps the public record permanently and says corrections add a version. ADR-006 separates "submitted" from "published". ADR-003 defines public, office, MP and admin roles. If application code is the only thing stopping an edit, one bug can rewrite an MP's published statement.

**Criteria, in priority order:**

1. A published answer or official figure cannot be changed or deleted, even by a bug in the app.
2. Access rules are enforced in the database, not only in the UI.
3. Corrections and withdrawals are visible, dated records.

**Options.**

| Option                                                                            | Pros                                                | Cons                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- |
| A. Normal tables, rules in app code                                               | Simple                                              | One bug or leaked key can rewrite history |
| B. Append-only tables enforced by triggers, plus RLS on every table (recommended) | Enforced by Postgres for every client; easy to test | Corrections need their own rows and UI    |
| C. Event sourcing or a ledger database                                            | Strong audit trail                                  | Heavy for a solo developer; extra service    |

**Decision.** Option B. `published_answers`, `answer_withdrawals` and `expense_lines` reject UPDATE and DELETE through a trigger. A submission locks once its status leaves `draft`. Publishing copies the submission into `published_answers` with a SHA-256 of the answers. Every table has RLS: the public reads only published rows; office members act only for their own MP (`office_members`); only the MP's own account can add staff; admins need `role=admin` in `app_metadata` and an MFA session (`aal2`). The public reads MPs through `mps_public`, which hides official email addresses.

**Consequences.** The first migration in `supabase/migrations` implements this, and `supabase/tests/database/rls.test.sql` proves it. The ADR-005 purge job must delete only private tables.

**Revisit when.** Legal advice requires the ability to remove a published answer outright (then add an admin-only redaction path with its own audit record).

---

## ADR-014: Hosting, region and backups

**Status:** Proposed
**Date:** 2026-12-08

**Context.** Users are in New Zealand. Neither Vercel nor Supabase has a New Zealand region; both have Sydney. The data is public record plus a small amount of personal data about staff and subscribers (ADR-005). Supabase's Free plan has no automatic backups and pauses inactive projects.

**Criteria, in priority order:**

1. The public record is never lost.
2. Low latency for New Zealand users.
3. Personal data stays in a known, nearby jurisdiction.
4. Low cost before launch.

**Options.**

| Option                                                                                       | Pros                                                          | Cons                                                               |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ |
| A. Vercel functions in Sydney (`syd1`) + Supabase in Sydney (`ap-southeast-2`) (recommended) | Closest available region; app and database in the same region | Data is held in Australia, not New Zealand                         |
| B. Defaults (Vercel `iad1`, Supabase US East)                                                | No configuration                                              | About 130 ms extra per database round-trip from NZ; data in the US |
| C. Self-host in a New Zealand data centre                                                    | Data stays in NZ                                              | Ops burden on a solo developer; no managed auth                       |

**Decision.** Option A. Set `"regions": ["syd1"]` in `vercel.json` and create the Supabase project in Oceania (Sydney). Develop on the Free plans. Before the first public release, move Supabase to Pro for daily backups (7 days kept) and no pausing, and run a scheduled `supabase db dump` to separate storage as an off-site copy. Add point-in-time recovery only if the release workflow shows a need (it costs about US$100 a month for 7 days). Send auth email through the project's own domain over SMTP with SPF, DKIM and DMARC (ADR-003).

**Consequences.** The privacy policy states that data is stored in Australia. A restore drill runs once before launch.

**Revisit when.** Supabase or Vercel opens a New Zealand region, or traffic or cost suggests a different host.

---

## ADR-015: Quality gates

**Status:** Proposed
**Date:** 2026-12-08

**Context.** A solo developer, a public site that MPs may scrutinise, and access rules that must not regress. The charter asks for good software engineering practice.

**Criteria, in priority order:**

1. Access rules and immutability are tested automatically.
2. Accessibility is checked on every page (public sector audience).
3. Checks run on every pull request with no manual steps.
4. Fast enough to run locally before each commit.

**Options.**

| Option                                                                              | Pros                                                 | Cons                                                    |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------- |
| A. ESLint + Prettier, Vitest, Playwright + axe, pgTAP, GitHub Actions (recommended) | Standard tools; each layer tested at the right level | Several tools to configure                              |
| B. Biome instead of ESLint + Prettier                                               | One fast tool                                        | Fewer Next.js and React rules than `eslint-config-next` |
| C. Jest instead of Vitest                                                           | Familiar                                             | Slower; more config for ESM and TypeScript              |

**Decision.** Option A. ESLint 10 with `eslint-config-next` (core web vitals and TypeScript) and Prettier; Vitest 5 for unit tests; Playwright 1.65 with `@axe-core/playwright` against WCAG 2.2 AA; pgTAP through `supabase test db` for RLS and triggers; Husky and lint-staged before commit; GitHub Actions on every pull request; Dependabot weekly with grouped updates.

**Consequences.** Work goes through pull requests into a protected `main`. A failing RLS test blocks merging. Some plugins inside `eslint-config-next` do not yet list ESLint 10 as a peer, so pnpm shows peer warnings; these are expected.

**Revisit when.** Biome gains equivalent Next.js and React Hooks rules, or the test suite becomes slow enough to discourage running it.

---

### Sources

- Next.js 16.5 release, 2 December 2026: https://nextjs.org/blog/next-16-5
- Next.js December 2026 security release notice: https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026
- Next.js ESLint docs (ESLint 10, TypeScript 7 alias): https://nextjs.org/docs/app/api-reference/config/eslint
- React 19.3: https://react.dev/blog/2026/09/09/react-19-3
- TypeScript 7.0: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/
- Material UI and MUI X v9: https://mui.com/blog/introducing-mui-v9/
- MUI with Tailwind v4: https://mui.com/material-ui/integrations/tailwindcss/tailwindcss-v4
- Tailwind CSS v4.3: https://tailwindcss.com/blog/tailwindcss-v4-3
- Supabase passwordless email (OTP): https://supabase.com/docs/guides/auth/auth-email-passwordless
- Supabase SSR client for Next.js: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase regions: https://supabase.com/docs/guides/platform/regions
- Supabase backups: https://supabase.com/docs/guides/platform/backups
- Vercel regions: https://vercel.com/docs/regions
- Node.js 26 LTS: https://www.devx.com/coding/nodejs-26-lts-new-features-release-date/
- ESLint 10: https://infoq.com/news/2026/04/eslint-10-release
- MP expenses on data.govt.nz: https://catalogue.data.govt.nz/dataset/mps-expenses
