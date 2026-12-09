import { describe, expect, it } from "vitest";
import { findMemberTermsResource, parsePackage } from "./member-terms-watch";

describe("findMemberTermsResource", () => {
  it("picks the Member Terms CSV and its modified date", () => {
    expect(
      findMemberTermsResource([
        { name: "Data dictionary", format: "PDF", url: "https://example.org/dict.pdf" },
        {
          name: "Member Terms",
          format: "CSV",
          url: "https://example.org/terms.csv",
          last_modified: "2026-09-15T00:00:00",
        },
      ]),
    ).toEqual({ url: "https://example.org/terms.csv", modified: "2026-09-15T00:00:00" });
  });

  it("fails clearly when the resource has gone", () => {
    expect(() => findMemberTermsResource([{ name: "Other", format: "CSV", url: "x.csv" }])).toThrow(
      /No Member Terms CSV/,
    );
    expect(() => parsePackage({ success: false })).toThrow(/Unexpected/);
  });
});
