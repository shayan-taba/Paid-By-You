import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps office and admin pages", () => {
    expect(safeNext("/office")).toBe("/office");
    expect(safeNext("/office/invitations/abc")).toBe("/office/invitations/abc");
    expect(safeNext("/admin?x=1")).toBe("/admin?x=1");
  });

  it("sends anything else to /office", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "/",
      "/officer",
      "//evil.example/office",
      "https://evil.example",
      "/mps/x",
    ]) {
      expect(safeNext(bad)).toBe("/office");
    }
  });
});
