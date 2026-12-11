import { describe, expect, it } from "vitest";
import {
  byParty,
  countStatuses,
  readSort,
  sortByName,
  sortRows,
  type ResponseRow,
} from "./responses-model";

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

describe("sorting who answered", () => {
  const row = (name: string, party: string | null, status: ResponseRow["status"]): ResponseRow => ({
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
    row("Chris Bishop", "National", "declined"),
    row("Ginny Andersen", "Labour", "no_response"),
    row("Laura Trask", "ACT", "answered"),
    row("Ana van Velden", "ACT", "answered"),
  ];
  const names = (rs: ResponseRow[]) => rs.map((r) => r.name);
  const party = (p: string | null) => p ?? "Independent";

  it("defaults to surname A–Z", () => {
    expect(names(sortByName(rows))).toEqual([
      "Ginny Andersen",
      "Chris Bishop",
      "Laura Trask",
      "Ana van Velden",
    ]);
    expect(readSort("nonsense", "sideways")).toEqual({ key: "mp", dir: "asc" });
  });

  it("sorts statuses in a fixed order, ties by surname, and reverses", () => {
    expect(names(sortRows(rows, "status", "asc", party))).toEqual([
      "Laura Trask",
      "Ana van Velden",
      "Chris Bishop",
      "Ginny Andersen",
    ]);
    expect(names(sortRows(rows, "status", "desc", party))[0]).toBe("Ginny Andersen");
  });

  it("sorts by party name", () => {
    expect(names(sortRows(rows, "party", "asc", party))).toEqual([
      "Laura Trask",
      "Ana van Velden",
      "Ginny Andersen",
      "Chris Bishop",
    ]);
  });
});
