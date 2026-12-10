import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/data/disclosure";
import { emptyRow, initialState, toAnswer, type FormState } from "./answer-form";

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
});
