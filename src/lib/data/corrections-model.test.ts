import { describe, expect, it } from "vitest";
import { buildCorrections, type CorrectionRow } from "./corrections-model";

const base: CorrectionRow = {
  made_at: "2027-05-01T00:00:00Z",
  kind: "site",
  reason: "A quarter was shown under the wrong MP.",
  mp_id: null,
  source: null,
  period_start: null,
  period_end: null,
  version: null,
  xlsx_url: null,
  previous_version: null,
  previous_xlsx_url: null,
};

describe("buildCorrections", () => {
  it("puts the newest first and titles each kind", () => {
    const out = buildCorrections(
      [
        base,
        {
          ...base,
          made_at: "2027-06-01T00:00:00Z",
          kind: "figures",
          reason: "Reissued",
          source: "parliament",
          period_start: "2027-01-01",
          period_end: "2027-03-31",
          version: 2,
          xlsx_url: "https://example.org/v2.xlsx",
          previous_version: 1,
          previous_xlsx_url: "https://example.org/v1.xlsx",
        },
      ],
      new Map(),
    );
    expect(out.map((c) => c.kind)).toEqual(["figures", "site"]);
    expect(out[0]!.title).toMatch(
      /^Parliamentary Service figures for .*version 2 replaces version 1$/,
    );
    expect(out[0]!.links.map((l) => l.label)).toEqual(["Version 2 file", "Version 1 file"]);
    expect(out[1]!.title).toBe("Something the site showed was wrong");
  });

  it("names the MP when there is one", () => {
    const out = buildCorrections(
      [
        {
          ...base,
          kind: "answer_withdrawn",
          mp_id: "m1",
          period_start: "2027-01-01",
          period_end: "2027-03-31",
          version: 1,
        },
      ],
      new Map([["m1", { slug: "jane-doe", name: "Jane Doe" }]]),
    );
    expect(out[0]!.mp).toEqual({ slug: "jane-doe", name: "Jane Doe" });
    expect(out[0]!.title).toMatch(/withdrawn by the office$/);
  });
});
