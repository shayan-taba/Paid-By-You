import { describe, expect, it } from "vitest";
import { describeError } from "./db";

describe("describeError", () => {
  it("explains the local sb_secret_ key problem", () => {
    expect(describeError({ code: "PGRST301", message: "Expected 3 parts in JWT; got 1" })).toMatch(
      /SERVICE_ROLE_KEY/,
    );
  });

  it("flattens other Supabase errors and passes Errors through", () => {
    expect(describeError({ code: "23505", message: "duplicate key", details: "Key (slug)" })).toBe(
      "23505 | duplicate key | Key (slug)",
    );
    expect(describeError(new Error("boom"))).toBe("boom");
  });
});
