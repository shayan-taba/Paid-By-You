import { describe, expect, it } from "vitest";
import {
  answerSchema,
  barParts,
  sumLines,
  entrySchema,
  MAX_DETAIL,
  parseDollars,
  remainders,
  tidyAnswer,
} from "./answer";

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

  it("allows at most 8 lines a figure", () => {
    const entries = Array.from({ length: 9 }, () => ({ amount_cents: 1, purpose: "party" }));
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

  it("needs the office's words on each international expense line, not on refunds", () => {
    const intl = { amount_cents: 100, purpose: "party" as const, part: "international" as const };
    const parse = (e: object) =>
      answerSchema.safeParse({ blocks: { travel: { entries: [e] } } }).success;
    expect(parse(intl)).toBe(false);
    expect(parse({ ...intl, detail: "Study visit on housing" })).toBe(true);
    expect(parse({ amount_cents: 100, refund: true, part: "international" })).toBe(true);
    expect(parse({ ...intl, part: "domestic" })).toBe(true);
  });

  it("allows 8 lines for each part of split travel", () => {
    const line = (part: "domestic" | "international") => ({
      amount_cents: 1,
      purpose: "party" as const,
      part,
      detail: "Study visit",
    });
    const ok = [...Array(8)]
      .map(() => line("domestic"))
      .concat([...Array(8)].map(() => line("international")));
    expect(answerSchema.safeParse({ blocks: { travel: { entries: ok } } }).success).toBe(true);
    const tooMany = [...Array(9)].map(() => line("domestic"));
    expect(answerSchema.safeParse({ blocks: { travel: { entries: tooMany } } }).success).toBe(
      false,
    );
  });

  it("never counts a negative part (a refund) as lines over the figure", () => {
    const r = remainders(
      [
        {
          group: "travel",
          officialCents: 300000,
          parts: [
            { part: "domestic", officialCents: -200000 },
            { part: "international", officialCents: 500000 },
          ],
        },
      ],
      {
        blocks: {
          travel: {
            entries: [{ amount_cents: 500000, purpose: "party", part: "international" }],
          },
        },
      } as never,
    );
    expect(r.travel!.over).toBe(0);
    expect(r.travel!.notDescribed).toBe(0);
    expect(r.travel!.parts!.domestic).toEqual({ described: 0, notDescribed: 0, over: 0 });
  });

  it("treats a negative figure as nothing to describe", () => {
    const r = remainders([{ group: "accommodation_other", officialCents: -5000 }], {
      blocks: {},
    } as never);
    expect(r.accommodation_other).toEqual({ described: 0, notDescribed: 0, over: 0 });
  });
});

describe("in your own words limit", () => {
  const withDetail = (detail: string) => ({
    entries: [{ amount_cents: 100, purpose: "electorate", detail }],
  });
  it("allows up to MAX_DETAIL characters on a line", () => {
    expect(entrySchema.safeParse(withDetail("a".repeat(MAX_DETAIL)).entries[0]).success).toBe(true);
    const over = entrySchema.safeParse(withDetail("a".repeat(MAX_DETAIL + 1)).entries[0]);
    expect(over.error?.issues[0]?.message).toBe(
      `Up to ${MAX_DETAIL} characters are allowed here, and this has ${MAX_DETAIL + 1}. Shorten it`,
    );
  });
  it("is 500, the one limit for free text", () => expect(MAX_DETAIL).toBe(500));
});

describe("refund lines", () => {
  it("count against the figure, net never below zero", () => {
    expect(sumLines([{ amount_cents: 1000 }, { amount_cents: 300, refund: true }])).toBe(700);
    expect(sumLines([{ amount_cents: 100 }, { amount_cents: 300, refund: true }])).toBe(0);
  });

  it("trim the bar from the last expense back", () => {
    expect(
      barParts([{ amount_cents: 500 }, { amount_cents: 300 }, { amount_cents: 400, refund: true }]),
    ).toEqual([400, 0, 0]);
  });

  it("don't need a type of work, but expenses do", () => {
    expect(entrySchema.safeParse({ amount_cents: 100, refund: true }).success).toBe(true);
    const r = entrySchema.safeParse({ amount_cents: 100 });
    expect(r.error?.issues[0]?.path).toEqual(["purpose"]);
  });
});

describe("VIP transport (ADR-017, 12 December 2026)", () => {
  const official = [
    {
      group: "travel",
      officialCents: 240000,
      parts: [
        { part: "domestic" as const, officialCents: 30000 },
        { part: "international" as const, officialCents: 200000 },
        { part: "vip" as const, officialCents: 10000 },
      ],
    },
  ];

  it("is described by its one description, and domestic lines don't cover it", () => {
    const lines = {
      entries: [
        { amount_cents: 40000, purpose: "party" as const, part: "domestic" as const },
        { amount_cents: 200000, purpose: "party" as const, part: "international" as const },
      ],
    };
    const without = remainders(official, { blocks: { travel: lines } }).travel!;
    expect(without.parts!.vip).toEqual({ described: 0, notDescribed: 10000, over: 0 });
    expect(without.notDescribed).toBe(10000);
    const withWords = remainders(official, {
      blocks: { travel: { ...lines, vip_detail: "Car to events" } },
    }).travel!;
    expect(withWords.parts!.vip).toEqual({ described: 10000, notDescribed: 0, over: 0 });
    expect(withWords.notDescribed).toBe(0);
  });

  it("has no lines, and its description is up to 500 characters", () => {
    expect(entrySchema.safeParse({ amount_cents: 1, purpose: "party", part: "vip" }).success).toBe(
      false,
    );
    const long = answerSchema.safeParse({
      blocks: { travel: { entries: [], vip_detail: "x".repeat(501) } },
    });
    expect(long.success).toBe(false);
    expect(tidyAnswer({ blocks: { travel: { entries: [], vip_detail: " Car " } } })).toEqual({
      blocks: { travel: { entries: [], vip_detail: "Car" } },
    });
  });
});
