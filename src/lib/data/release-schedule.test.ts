import { describe, expect, it } from "vitest";
import {
  expectedReleases,
  fourthThursday,
  nextExpectedRelease,
  nzDate,
  releaseExpectedOn,
} from "./release-schedule";

describe("fourthThursday", () => {
  it("finds the 4th Thursday", () => {
    expect(fourthThursday(2027, 2)).toBe("2027-02-25");
    expect(fourthThursday(2026, 11)).toBe("2026-11-26");
    expect(fourthThursday(2025, 5)).toBe("2025-05-22"); // 1 May 2025 was a Thursday
    expect(new Date(`${fourthThursday(2027, 8)}T00:00:00Z`).getUTCDay()).toBe(4);
  });
});

describe("expectedReleases", () => {
  it("gives late Feb, May, Aug and Nov, with the quarter each covers", () => {
    expect(expectedReleases(2027)).toEqual([
      { date: "2027-02-25", quarter: "October to December 2026" },
      { date: "2027-05-27", quarter: "January to March 2027" },
      { date: "2027-08-26", quarter: "April to June 2027" },
      { date: "2027-11-25", quarter: "July to September 2027" },
    ]);
  });

  it("always lands between the 22nd and 28th", () => {
    for (let y = 2018; y <= 2040; y++) {
      for (const r of expectedReleases(y)) {
        const day = Number(r.date.slice(8));
        expect(day).toBeGreaterThanOrEqual(22);
        expect(day).toBeLessThanOrEqual(28);
      }
    }
  });
});

describe("releaseExpectedOn", () => {
  it("matches only the expected day", () => {
    expect(releaseExpectedOn("2027-02-25")?.quarter).toBe("October to December 2026");
    expect(releaseExpectedOn("2027-02-24")).toBeNull();
    expect(releaseExpectedOn("2027-03-25")).toBeNull();
  });
});

describe("nextExpectedRelease", () => {
  it("rolls into next year after November", () => {
    expect(nextExpectedRelease("2026-12-12").date).toBe("2027-02-25");
    expect(nextExpectedRelease("2027-02-25").date).toBe("2027-02-25");
    expect(nextExpectedRelease("2027-02-26").date).toBe("2027-05-27");
  });
});

describe("nzDate", () => {
  it("uses the New Zealand date, not UTC", () => {
    // 19:00 UTC on Wed 24 Feb 2027 is 8am Thu 25 Feb in Auckland (NZDT).
    expect(nzDate(new Date("2027-02-24T19:00:00Z"))).toBe("2027-02-25");
    // 19:00 UTC on Wed 26 May 2027 is 7am Thu 27 May (NZST).
    expect(nzDate(new Date("2027-05-26T19:00:00Z"))).toBe("2027-05-27");
  });
});
