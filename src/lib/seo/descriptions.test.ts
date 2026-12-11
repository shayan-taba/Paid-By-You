import { describe, expect, it } from "vitest";
import {
  mpDescription,
  mpLine,
  mpRole,
  quarterDescription,
  roundDescription,
} from "./descriptions";

const electorate = {
  full_name: "Jane Smith",
  party: "New Zealand National Party",
  electorate: "Epsom",
};
const list = { full_name: "John Doe", party: "Labour", electorate: null };
const none = { full_name: "Ana Ngata", party: null, electorate: "Waiariki" };

describe("MP lines", () => {
  it("names party (as the site shows it) and seat", () => {
    expect(mpLine(electorate, true)).toBe("Jane Smith, National MP for Epsom");
    expect(mpLine(list, true)).toBe("John Doe, Labour list MP");
    expect(mpRole(none, true)).toBe("MP for Waiariki");
  });
  it("says former for MPs who have left", () => {
    expect(mpRole(list, false)).toBe("former Labour list MP");
  });
  it("uses the same words for every MP, with no figures", () => {
    for (const d of [
      mpDescription(electorate, true),
      mpDescription(list, false),
      quarterDescription(list, "Jul–Sep 2026"),
      roundDescription("Jan–Mar 2027"),
    ]) {
      expect(d).not.toMatch(/\$|\d+%|most|least|highest|lowest/i);
      expect(d.length).toBeLessThanOrEqual(160);
    }
  });
});
