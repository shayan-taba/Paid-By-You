import { describe, expect, it } from "vitest";
import { toCents } from "./parse";

describe("toCents", () => {
  it.each([
    ["$1,234.56", 123456],
    ["0.5", 50],
    ["12", 1200],
    ["-$10.00", -1000],
  ])("%s -> %d", (raw, cents) => {
    expect(toCents(raw)).toBe(cents);
  });

  it("rejects text", () => {
    expect(toCents("n/a")).toBeNull();
  });
});
