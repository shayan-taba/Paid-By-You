import { describe, expect, it } from "vitest";
import { answerSchema, parseDollars, remainders, tidyAnswer } from "./answer";

describe("answer validation", () => {
  it("reads dollar amounts as typed", () => {
    expect(parseDollars("$1,234.50")).toBe(123450);
    expect(parseDollars("80")).toBe(8000);
    expect(parseDollars("12.345")).toBeNull();
    expect(parseDollars("-5")).toBeNull();
    expect(parseDollars("")).toBeNull();
  });

  it('needs a description when the purpose is "Other", and only then', () => {
    const other = { blocks: { travel: { entries: [{ amount_cents: 100, purpose: "other" }] } } };
    const r = answerSchema.safeParse(other);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["blocks", "travel", "entries", 0, "detail"]);
    expect(
      answerSchema.safeParse({
        blocks: { travel: { entries: [{ amount_cents: 100, purpose: "electorate" }] } },
      }).success,
    ).toBe(true);
  });

  it("allows at most 5 lines a figure", () => {
    const entries = Array.from({ length: 6 }, () => ({ amount_cents: 1, purpose: "party" }));
    expect(answerSchema.safeParse({ blocks: { travel: { entries } } }).success).toBe(false);
  });

  it("stores only what was said", () => {
    expect(
      tidyAnswer({
        blocks: {
          travel: { entries: [{ amount_cents: 5, purpose: "party", trips: null, regions: "" }] },
          accommodation_other: { entries: [] },
        },
        note: "",
        family_trips: null,
      }),
    ).toEqual({ blocks: { travel: { entries: [{ amount_cents: 5, purpose: "party" }] } } });
  });

  it("works out what each figure leaves undescribed", () => {
    const r = remainders(
      [
        { group: "travel", officialCents: 10000 },
        { group: "accommodation_other", officialCents: 500 },
      ],
      {
        blocks: {
          travel: { entries: [{ amount_cents: 4000, purpose: "party" }] },
          accommodation_other: { entries: [{ amount_cents: 900, purpose: "party" }] },
        },
      },
    );
    expect(r.travel).toEqual({ described: 4000, notDescribed: 6000, over: 0 });
    expect(r.accommodation_other).toEqual({ described: 900, notDescribed: 0, over: 400 });
  });

  it("answers Wellington accommodation with the arrangement, not lines", () => {
    const lines = {
      blocks: {
        accommodation_wellington: { entries: [{ amount_cents: 1, purpose: "party" }] },
      },
    };
    expect(answerSchema.safeParse(lines).success).toBe(false);
    const other = { blocks: { accommodation_wellington: { entries: [], arrangement: "other" } } };
    expect(answerSchema.safeParse(other).success).toBe(false);
    const rented = { blocks: { accommodation_wellington: { entries: [], arrangement: "rented" } } };
    expect(answerSchema.safeParse(rented).success).toBe(true);
    const r = remainders([{ group: "accommodation_wellington", officialCents: 900 }], {
      blocks: { accommodation_wellington: { entries: [], arrangement: "rented" } },
    });
    expect(r.accommodation_wellington).toEqual({ described: 900, notDescribed: 0, over: 0 });
    const none = remainders([{ group: "accommodation_wellington", officialCents: 900 }], {
      blocks: {},
    });
    expect(none.accommodation_wellington?.notDescribed).toBe(900);
  });

  it("measures split travel part by part", () => {
    const r = remainders(
      [
        {
          group: "travel",
          officialCents: 1000,
          parts: [
            { part: "domestic", officialCents: 400 },
            { part: "international", officialCents: 600 },
          ],
        },
      ],
      {
        blocks: {
          travel: { entries: [{ amount_cents: 500, purpose: "party", part: "domestic" }] },
        },
      },
    );
    expect(r.travel).toMatchObject({ described: 500, notDescribed: 600, over: 100 });
    expect(r.travel?.parts?.international).toEqual({ described: 0, notDescribed: 600, over: 0 });
  });

  it("allows 5 lines for each part of split travel", () => {
    const line = (part: "domestic" | "international") => ({
      amount_cents: 1,
      purpose: "party" as const,
      part,
    });
    const ok = [...Array(5)]
      .map(() => line("domestic"))
      .concat([...Array(5)].map(() => line("international")));
    expect(answerSchema.safeParse({ blocks: { travel: { entries: ok } } }).success).toBe(true);
    const tooMany = [...Array(6)].map(() => line("domestic"));
    expect(answerSchema.safeParse({ blocks: { travel: { entries: tooMany } } }).success).toBe(
      false,
    );
  });
});
