import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/data/disclosure";
import {
  amountError,
  emptyRow,
  initialState,
  isNegativeAmount,
  NEGATIVE_AMOUNT,
  toAnswer,
  type FormState,
} from "./answer-form";

const blocks: Block[] = [
  { group: "travel", officialCents: 10000, outlier: false, outlierRule: null },
  { group: "accommodation_wellington", officialCents: 5000, outlier: false, outlierRule: null },
];

describe("answer form", () => {
  it("asks for whole numbers instead of silently dropping what was typed", () => {
    const f = initialState(blocks);
    f.blocks.travel!.rows[0] = { ...emptyRow(), amount: "100", purpose: "party", trips: "two" };
    f.family_trips = "1.5";
    const { errors } = toAnswer(f);
    expect(errors["blocks.travel.entries.0.trips"]).toBe("A whole number, like 3");
    expect(errors.family_trips).toBe("A whole number, like 3");
  });

  it("answers Wellington accommodation with the arrangement only", () => {
    const f = initialState(blocks);
    f.blocks.accommodation_wellington!.arrangement = "other";
    expect(toAnswer(f).errors["blocks.accommodation_wellington.arrangement_detail"]).toBeTruthy();
    f.blocks.accommodation_wellington!.arrangement_detail = "Shared with another MP";
    const { answer, errors } = toAnswer(f);
    expect(errors).toEqual({});
    expect(answer.blocks.accommodation_wellington).toEqual({
      entries: [],
      arrangement: "other",
      arrangement_detail: "Shared with another MP",
    });
  });

  it("opens drafts saved before a field was added", () => {
    const old = {
      blocks: {
        travel: {
          rows: [{ amount: "5", purpose: "party", trips: "", nights: "", regions: "", detail: "" }],
          arrangement: "",
          outlier_reason: "",
          outlier_detail: "",
        },
      },
      family_trips: "",
      note: "",
    } as unknown as FormState;
    const f = initialState(blocks, old);
    expect(f.blocks.travel!.rows[0]!.arrangement).toBe("");
    expect(f.blocks.accommodation_wellington!.arrangement_detail).toBe("");
  });

  it("keeps refund notes apart from lines, and leaves blank ones out", () => {
    const f = initialState(blocks);
    f.refunds = {
      accommodation_other: "Repaid after an audit.",
      "travel:domestic": "  ",
    };
    const { answer, errors } = toAnswer(f);
    expect(errors).toEqual({});
    expect(answer.refunds).toEqual([
      { group: "accommodation_other", note: "Repaid after an audit." },
    ]);
    expect(answer.blocks.accommodation_other).toBeUndefined();
  });

  it("reads refund notes back into the form, and drafts saved before them", () => {
    const f = initialState(blocks, {
      blocks: {},
      refunds: [{ group: "travel", part: "domestic", note: "A cancelled booking." }],
    });
    expect(f.refunds).toEqual({ "travel:domestic": "A cancelled booking." });
    const old = { blocks: {}, family_trips: "", note: "" } as unknown as FormState;
    expect(initialState(blocks, old).refunds).toEqual({});
  });

  it("says when a refund note is too long", () => {
    const f = initialState(blocks);
    f.refunds = { accommodation_other: "x".repeat(501) };
    expect(toAnswer(f).errors["refunds.accommodation_other"]).toBe(
      "Up to 500 characters are allowed here, and this has 501. Shorten it",
    );
  });
});

describe("negative line amounts", () => {
  it("are spotted however they're typed", () => {
    for (const s of ["-50", " -50", "-$50", "$-50", "$ -1,250"])
      expect(isNegativeAmount(s)).toBe(true);
    for (const s of ["50", "$50", "1,250.50", ""]) expect(isNegativeAmount(s)).toBe(false);
  });

  it("get their own message, not the generic one", () => {
    expect(amountError("-50")).toBe(NEGATIVE_AMOUNT);
    expect(amountError("abc")).toBe("Enter an amount, like 1,250");
    expect(amountError("1,250")).toBeNull();
  });
});
