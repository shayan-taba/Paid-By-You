# Paid By You

What New Zealand MPs spend, and what they say about it. Parliament publishes each MP's spending only as quarterly totals in a few categories, with no itemised details or explanation. This site shows those official figures as published, with explanations that MPs' offices send by email, published exactly as sent beside the figures they explain.

- Why and for whom: [charter](docs/charter.md)
- Decisions and their reasons: [decision log](docs/decision-log.md)
- What's being built next: [v2 build plan](docs/v2-build-plan.md)
- Run it locally: [docs/setup.md](docs/setup.md)

## Common commands

| Command                                             | What it does                                                   |
| --------------------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                                          | Run the app at http://localhost:3000                           |
| `pnpm db:start` / `pnpm db:stop`                    | Start or stop local Supabase (needs OrbStack or Docker)        |
| `pnpm db:reset`                                     | Re-apply migrations and seed data                              |
| `pnpm db:test`                                      | Database tests on a fresh, throwaway database                  |
| `pnpm db:test:dev`                                  | Quicker run of the same tests against the dev database         |
| `pnpm db:types`                                     | Regenerate database types                                      |
| `pnpm lint` / `pnpm typecheck` / `pnpm test`        | Static checks and unit tests                                   |
| `pnpm test:e2e`                                     | Browser tests with accessibility checks                        |
| `pnpm import:members --terms …`                     | Load MPs and terms from data.govt.nz (run before releases)     |
| `pnpm ingest --xlsx … --xlsx-url … --from … --to …` | Dry-run import of a quarterly release (add `--commit` to save) |

## Stack

Next.js 16.5 · React 19.3 · TypeScript 7 (6 kept for tooling) · MUI v9 + Tailwind v4 · Supabase (Postgres, row-level security, admin sign-in) · inbound email webhook for answers (ADR-021) · Vitest · Playwright · Vercel and Supabase in Sydney. The reasons are in ADR-011 to ADR-015.

## Data

Expense figures come from the Parliamentary Service's quarterly members' expense disclosures. MP details and terms come from its Members of Parliament dataset on data.govt.nz (CC BY 4.0). Each figure on the site links to its source release. Everything can be downloaded as CSV from `/data` (ADR-018).

## Security

To report a vulnerability, use **Report a vulnerability** on this repository's Security tab rather than opening a public issue. For anything else, email hello@paidbyyou.nz.

## Licence

The code is source-available, not open source: it's public to read, but copying, modifying, redistributing or reusing any of it needs written permission. See [LICENSE](LICENSE). This covers the code only, not the published expense data.
