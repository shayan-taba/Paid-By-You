import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldNotify } from "./checks";
import { isAuthorised } from "./cron-auth";

const report = { subject: "s", text: "t" };

describe("shouldNotify", () => {
  it("emails on a change, and on the first failure only", () => {
    expect(shouldNotify({ ok: true, changed: true, report }, { ok: true })).toBe(true);
    expect(shouldNotify({ ok: true, changed: false, report }, { ok: true })).toBe(false);
    expect(shouldNotify({ ok: false, report }, { ok: true })).toBe(true);
    expect(shouldNotify({ ok: false, report }, null)).toBe(true);
    expect(shouldNotify({ ok: false, report }, { ok: false })).toBe(false);
  });
});

describe("isAuthorised", () => {
  afterEach(() => vi.unstubAllEnvs());
  const secret = "x".repeat(40);

  it("accepts only the exact bearer secret", () => {
    expect(isAuthorised(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorised(`Bearer ${secret}y`, secret)).toBe(false);
    expect(isAuthorised(null, secret)).toBe(false);
  });

  it("refuses everything when the secret is unset or short", () => {
    expect(isAuthorised("Bearer ", "")).toBe(false);
    expect(isAuthorised("Bearer short", "short")).toBe(false);
  });
});
