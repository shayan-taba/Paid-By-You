import { describe, expect, it } from "vitest";
import { dbError } from "./db-error";

describe("dbError", () => {
  it("shows the message, and what to do when the database is behind the code", () => {
    const e = dbError(
      { code: "42703", message: "column answer_entries.arrangement does not exist" },
      "answer_entries",
    );
    expect(e).toBeInstanceOf(Error);
    expect(e.message).toBe(
      "answer_entries: column answer_entries.arrangement does not exist (42703). The database is missing a column the code uses. Run: pnpm exec supabase migration up",
    );
  });
});
