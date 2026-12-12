import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REMINDER_DAY, RESPONSE_DAYS } from "./response-window";

const MIGRATIONS = join(__dirname, "../../../supabase/migrations");

/** The body of the last migration (by file name, the order they run in) that defines `fn`. */
function latestDefinition(fn: string): string {
  const pattern = new RegExp(
    `create or replace function public\\.${fn}\\(\\)[\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$`,
    "gi",
  );
  let body: string | undefined;
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const m of readFileSync(join(MIGRATIONS, file), "utf8").matchAll(pattern)) body = m[1];
  }
  if (body === undefined) throw new Error(`No migration defines public.${fn}()`);
  return body;
}

describe("response window", () => {
  it("puts the reminder inside the window", () => {
    expect(REMINDER_DAY).toBeGreaterThan(0);
    expect(REMINDER_DAY).toBeLessThan(RESPONSE_DAYS);
  });

  it("matches the database's public.response_days()", () => {
    const body = latestDefinition("response_days");
    expect(body.trim()).toMatch(/^select \d+$/i);
    expect(Number(body.match(/\d+/)![0])).toBe(RESPONSE_DAYS);
  });

  it("is what the database uses for the deadline, with no number of its own", () => {
    const body = latestDefinition("set_round_deadline");
    expect(body).toContain("public.response_days() + 1");
    expect(body).not.toMatch(/::date \+ \d/);
  });
});
