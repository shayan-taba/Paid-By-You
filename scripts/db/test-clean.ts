/**
 * Runs the database tests against a fresh, throwaway Supabase database, so the results never
 * depend on what's in my local dev database (sent rounds, imported MPs, half-finished tests).
 *
 *   pnpm db:test          clean run (this script)
 *   pnpm db:test:dev      quick run against the dev database that's already running
 *
 * How: copy supabase/ into a temp folder, give it its own project id and ports (+100) so it can
 * run next to the dev stack, start just the database side, apply every migration from scratch,
 * run the tests, then stop it and delete its data. The dev database is never touched.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { testConfig } from "./test-config";

const root = resolve(import.meta.dirname, "../..");
const work = mkdtempSync(join(tmpdir(), "paid-by-you-dbtest-"));
const dir = join(work, "supabase");

function supabase(args: string[]): number {
  const r = spawnSync("supabase", [...args, "--workdir", work], { stdio: "inherit" });
  if (r.error) {
    console.error(`Couldn't run the Supabase CLI: ${r.error.message}`);
    return 1;
  }
  return r.status ?? 1;
}

let code = 1;
try {
  cpSync(join(root, "supabase"), dir, {
    recursive: true,
    filter: (src) => !/[\\/]\.(temp|branches)([\\/]|$)/.test(src),
  });
  const configPath = join(dir, "config.jsonc");
  writeFileSync(configPath, testConfig(readFileSync(configPath, "utf8")));

  console.log("Starting a clean test database (separate from the dev one)...");
  code = supabase(["start"]);
  if (code === 0) code = supabase(["test", "db"]);
} finally {
  supabase(["stop", "--no-backup"]);
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
