import { describe, expect, it } from "vitest";
import { formatDollars, formatNzDate, formatPeriod, nzIsoDate, ordinal } from "./format";

describe("format", () => {
  it("rounds to whole dollars", () => {
    expect(formatDollars(1214286)).toBe("$12,143");
    expect(formatDollars(0)).toBe("$0");
  });
  it("labels whole quarters and part quarters", () => {
    expect(formatPeriod("2026-07-01", "2026-09-30")).toBe("Jul–Sep 2026");
    expect(formatPeriod("2023-11-27", "2023-12-31")).toBe("27 Nov 2023 – 31 Dec 2023");
  });
  it("writes ordinals", () => {
    expect([53, 54, 55, 111, 112].map(ordinal)).toEqual(["53rd", "54th", "55th", "111th", "112th"]);
  });
});

describe("formatNzDate", () => {
  it("gives the New Zealand date, not the UTC one", () => {
    expect(formatNzDate("2027-05-02T21:00:00Z")).toBe("3 May 2027");
    expect(formatNzDate("2026-12-31T10:59:59Z")).toBe("31 Dec 2026");
  });
});

describe("nzIsoDate", () => {
  it("gives the New Zealand date in ISO form", () => {
    expect(nzIsoDate("2027-05-02T21:00:00Z")).toBe("2027-05-03");
    expect(nzIsoDate("2027-05-02T10:00:00Z")).toBe("2027-05-02");
  });
});
