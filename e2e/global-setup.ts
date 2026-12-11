/**
 * Before the browser tests: check the database is there and holds the test data, so a
 * missing database fails with one clear message instead of every page showing an error.
 */
import { existsSync } from "node:fs";

const HOW =
  "Start it with `pnpm db:start`, then load the test data with " +
  '`psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f e2e/fixtures/seed.sql` ' +
  "(once, on a spare database: it adds fictional MPs). See docs/setup.md, Checks.";

export default async function globalSetup() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "The browser tests need NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY " +
        "(from .env.local, or `supabase status` in CI).",
    );
  }
  let res: Response;
  try {
    res = await fetch(`${url}/rest/v1/mps_public?select=slug&slug=eq.test-mp-1`, {
      headers: { apikey: key },
    });
  } catch {
    throw new Error(
      `The browser tests need a Supabase database at ${url}, and none answered. ${HOW}`,
    );
  }
  if (!res.ok) {
    throw new Error(
      `Supabase at ${url} answered ${res.status}. Check NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. ${HOW}`,
    );
  }
  const rows = (await res.json()) as unknown[];
  if (!rows.length) {
    throw new Error(`The database at ${url} has no test data. ${HOW}`);
  }
}
