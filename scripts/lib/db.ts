/**
 * Supabase client for my import scripts, using the secret key from .env.local.
 *
 * Which key: in production, the project's secret key (sb_secret_...) or its service_role
 * key both work. Locally, some Supabase CLI versions don't accept sb_secret_ keys for
 * database calls (PostgREST answers PGRST301 "Expected 3 parts in JWT"), so locally use
 * SERVICE_ROLE_KEY from `pnpm exec supabase status -o env`, which always works.
 */
import { createClient } from "@supabase/supabase-js";
import { PROD_MARKER, isLocalUrl } from "./target";

export function createScriptClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  // A hosted database is only reached through `pnpm prod <command>` (scripts/prod.ts).
  if (!isLocalUrl(url) && process.env[PROD_MARKER] !== "production") {
    throw new Error(
      `This points at a hosted database (${new URL(url).host}). Keep .env.local on the local ` +
        "database, and run production commands as pnpm prod <command>.",
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Turns errors (including Supabase's plain-object errors) into one readable line. */
export function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  const e = err as {
    code?: string;
    message?: string;
    details?: string | null;
    hint?: string | null;
  };
  if (e?.code === "PGRST301" || /Expected 3 parts in JWT/i.test(e?.message ?? "")) {
    return (
      "The database rejected SUPABASE_SECRET_KEY (PGRST301). Locally, set it to SERVICE_ROLE_KEY " +
      "from `pnpm exec supabase status -o env` instead of the sb_secret_ key."
    );
  }
  if (e?.message) return [e.code, e.message, e.details, e.hint].filter(Boolean).join(" | ");
  return String(err);
}

/**
 * Runs a script's main: prints the error and exits 1 on failure. On success it exits once
 * the work is done, even if a connection is still held open (a hosted database's keep-alive
 * sockets once left `pnpm prod import:members` waiting after its summary). The timer is
 * unref'd, so a script that finishes cleanly exits at once; the wait lets output flush.
 */
export function runScript(main: () => Promise<void>) {
  main().then(
    () => {
      setTimeout(() => process.exit(0), 2000).unref();
    },
    (err) => {
      console.error(describeError(err));
      process.exit(1);
    },
  );
}
