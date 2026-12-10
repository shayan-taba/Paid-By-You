import { describe, expect, it } from "vitest";
import { byParty, countStatuses, sortByName, type ResponseRow } from "./responses-model";

const row = (name: string, party: string, status: ResponseRow["status"]): ResponseRow => ({
  invitationId: name,
  mpId: name,
  slug: name,
  name,
  party,
  electorate: null,
  status,
  answeredAt: null,
});

const rows = [
  row("Zed", "National", "answered"),
  row("Amy", "Labour", "declined"),
  row("Bo", "Labour", "answered_late"),
  row("Cy", "ACT", "no_response"),
  row("Di", "National", "invited"),
];

describe("responses", () => {
  it("counts answers that stand, late or not", () => {
    const c = countStatuses(rows);
    expect(c.total).toBe(5);
    expect(c.responded).toBe(2);
    expect(c.declined).toBe(1);
    expect(c.invited).toBe(1);
  });

  it("groups by party alphabetically, never by how many answered", () => {
    expect(byParty(rows, (p) => p ?? "None").map((p) => p.party)).toEqual([
      "ACT",
      "Labour",
      "National",
    ]);
  });

  it("lists MPs by name", () => {
    expect(sortByName(rows).map((r) => r.name)).toEqual(["Amy", "Bo", "Cy", "Di", "Zed"]);
  });
});
