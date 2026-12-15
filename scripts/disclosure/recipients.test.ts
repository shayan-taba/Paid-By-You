import { describe, expect, it } from "vitest";
import { recipientFor, testAddress } from "./recipients";

describe("recipientFor", () => {
  const mp = { slug: "david-wilson", officialEmail: "david.wilson@parliament.govt.nz" };

  it("never uses the real address in a test round", () => {
    for (const mailpit of [true, false]) {
      const to = recipientFor({ ...mp, testRound: true, mailpit });
      expect(to).toBe("david-wilson@mailpit.test");
      expect(to).not.toContain("parliament.govt.nz");
    }
  });

  it("gives a test round MP without an address a made-up one too", () => {
    expect(recipientFor({ ...mp, officialEmail: null, testRound: true, mailpit: true })).toBe(
      testAddress("david-wilson"),
    );
  });

  it("uses the official address in a real round", () => {
    expect(recipientFor({ ...mp, testRound: false, mailpit: false })).toBe(mp.officialEmail);
    expect(recipientFor({ ...mp, testRound: false, mailpit: true })).toBe(mp.officialEmail);
  });

  it("leaves a real round MP without an address unaddressed, except locally in Mailpit", () => {
    expect(recipientFor({ ...mp, officialEmail: null, testRound: false, mailpit: false })).toBe(
      null,
    );
    expect(recipientFor({ ...mp, officialEmail: null, testRound: false, mailpit: true })).toBe(
      "david-wilson@mailpit.test",
    );
  });
});
