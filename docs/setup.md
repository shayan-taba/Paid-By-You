# Development setup

## Prerequisites

| Tool | Version | Install |
| --- | --- | --- |
| Node.js | 24 LTS | `nvm install 24 && nvm use 24` |
| pnpm | 12 | `npm install -g pnpm@12` |
| Docker | current | Docker Desktop or another engine, for the local database |

## First run

```bash
git clone <repo-url> paid-for-you && cd paid-for-you
pnpm install
pnpm db:start                 # starts Supabase in Docker; prints the API URL and publishable key
cp .env.example .env.local    # paste the URL and publishable key in
pnpm db:test                  # access-rule and immutability tests
mkdir -p src/types && pnpm db:types
pnpm dev                      # http://localhost:3000
```

`.env.local` is ignored by git. The publishable key is designed to be public. The secret key is only used by scripts and never goes in the app or the repo.

Local emails, including sign-in codes, are caught by Mailpit at http://127.0.0.1:54324. Supabase Studio is at http://127.0.0.1:54323.

## Signing in locally

Self sign-up is off (ADR-003), so create an office user by hand:

1. Studio → Authentication → Add user, with any email.
2. In the Studio SQL editor:
   ```sql
   insert into office_members (user_id, mp_id, role)
   select u.id, m.id, 'mp' from auth.users u, mps m
   where u.email = 'someone@example.com' and m.slug = 'example-mp';
   ```
3. Go to http://localhost:3000/office/sign-in, enter the email, and copy the 6-digit code from Mailpit.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm exec playwright install chromium   # once
pnpm test:e2e
pnpm build
```

The same checks run in GitHub Actions on every pull request.

## Database changes

```bash
pnpm exec supabase migration new <name>   # creates supabase/migrations/<timestamp>_<name>.sql
pnpm db:reset                             # re-applies all migrations and seed.sql
pnpm db:test
pnpm db:types
```

Never edit a migration that has already been merged. Add a new one.

## Deploying

**Supabase:**

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref <ref>
pnpm exec supabase db push
```

In the dashboard:

- Email templates: paste `supabase/templates/otp.html` into **Magic link** and **Confirm signup**, so only a code is sent.
- Sign In / Providers: turn off **Allow new users to sign up** and set Email OTP expiry to 900 seconds.
- SMTP: use the project's own domain, with SPF, DKIM and DMARC.
- Plan: Pro before launch, for daily backups and no pausing (ADR-014).

**Vercel:** import the repo. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and add the Vercel domain to Supabase's Auth URL settings.

## Project structure

```
.github/                    CI, Dependabot, pull request template
docs/                       Charter, decision log, this guide
e2e/                        Playwright tests with axe accessibility checks
scripts/ingest/             Offline import of official expense releases (ADR-009)
src/
  app/                      Routes: home, office portal and sign-in
  lib/env.ts                Validated environment variables
  lib/supabase/             Browser, server and proxy clients
  lib/validation/           Zod schemas shared by client and server
  proxy.ts                  Refreshes the session; guards /office and /admin
  theme.ts                  MUI theme
supabase/
  config.jsonc              Local Supabase config
  migrations/               Schema, RLS and append-only triggers (ADR-013)
  tests/database/           pgTAP tests
  templates/otp.html        Sign-in code email
  seed.sql                  Fictional local data
vercel.json                 Sydney region
```
