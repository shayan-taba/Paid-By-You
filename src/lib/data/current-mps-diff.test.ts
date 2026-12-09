import { describe, expect, it } from "vitest";
import { describeDiff, diffCurrentMps, hasDifferences, type OpenTerm } from "./current-mps-diff";
import type { CurrentMp } from "./parliament-nz";

const page = (name: string, extra: Partial<CurrentMp> = {}): CurrentMp => ({
  nameAsListed: name,
  fullName: name.split(", ").reverse().join(" "),
  party: "Labour Party",
  electorate: null,
  otherNames: [],
  profileUrl: `https://www.parliament.nz/mp/${name.split(",")[0]!.toLowerCase()}/`,
  photoUrl: null,
  ...extra,
});
let nextId = 1;
const term = (fullName: string, extra: Partial<OpenTerm> = {}): OpenTerm => ({
  termId: nextId++,
  mpId: `mp-${fullName}`,
  fullName,
  names: [],
  profileUrl: null,
  party: "Labour",
  electorate: null,
  parliamentNo: 55,
  status: "sworn_in",
  ...extra,
});

describe("diffCurrentMps", () => {
  it("matches by name or other names, ignoring party spelling", () => {
    const d = diffCurrentMps(
      [page("Smith, Ann"), page("Andersen, Ginny", { otherNames: ["Andersen, Virginia"] })],
      [term("Ann Smith"), term("Virginia Andersen")],
    );
    expect(hasDifferences(d)).toBe(false);
  });

  it("matches by profile URL even after a name change", () => {
    const t = term("Laura Trask", { profileUrl: "https://www.parliament.nz/mp/mcclure/" });
    expect(hasDifferences(diffCurrentMps([page("McClure, Laura")], [t]))).toBe(false);
  });

  it("reports departures, newcomers, changes and reappearances", () => {
    const gone = term("Gone Member");
    const flagged = term("Back Again", { status: "flagged" });
    const d = diffCurrentMps(
      [page("Smith, Ann", { party: "National Party" }), page("New, Person"), page("Again, Back")],
      [term("Ann Smith"), gone, flagged],
    );
    expect(d.missing).toEqual([gone]);
    expect(d.unknown.map((m) => m.fullName)).toEqual(["Person New"]);
    expect(d.changed[0]!.fields).toEqual(["party"]);
    expect(d.reappeared).toEqual([flagged]);
    expect(describeDiff(d)).toContain("Gone Member");
  });

  it("doesn't flag a term that's already flagged, or terms from an earlier Parliament", () => {
    const d = diffCurrentMps(
      [page("Smith, Ann")],
      [
        term("Ann Smith"),
        term("Old Member", { parliamentNo: 54 }),
        term("Still Gone", { status: "flagged" }),
      ],
    );
    expect(d.missing).toEqual([]);
  });
});
