import { describe, expect, it } from "vitest";
import { fromNumbers } from "./reply-numbers";

describe("numbered choices in an emailed reply", () => {
  it("turns the email's numbers into the stored choices, in the email's order", () => {
    const out = fromNumbers(
      {
        travel: {
          entries: [
            { amount_cents: 1, purpose: 2 },
            { amount_cents: 1, purpose: "5" },
          ],
        },
        accommodation_wellington: { arrangement: 3 },
        accommodation_other: { entries: [{ amount_cents: 1, purpose: 1, arrangement: "2" }] },
      },
      "parliament",
    );
    expect(out.travel!.entries!.map((e) => e.purpose)).toEqual(["select_committee", "other"]);
    expect(out.accommodation_wellington!.arrangement).toBe("hotel");
    expect(out.accommodation_other!.entries![0]).toMatchObject({
      purpose: "electorate",
      arrangement: "rented",
    });
  });

  it("leaves words as they are", () => {
    const out = fromNumbers(
      { travel: { entries: [{ purpose: "party", detail: "2" }] } },
      "parliament",
    );
    expect(out.travel!.entries![0]).toEqual({ purpose: "party", detail: "2" });
  });

  it("counts ministerial portfolio first for DIA figures", () => {
    const out = fromNumbers({ travel: { entries: [{ purpose: 1 }, { purpose: 6 }] } }, "executive");
    expect(out.travel!.entries!.map((e) => e.purpose)).toEqual(["ministerial", "other"]);
  });

  it("refuses a number that isn't one of the choices, rather than guessing", () => {
    expect(() => fromNumbers({ travel: { entries: [{ purpose: 6 }] } }, "parliament")).toThrow(
      /Type of work 6 isn't one of the email's choices \(1–5\)/,
    );
  });
});
