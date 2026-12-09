import { describe, expect, it } from "vitest";
import type { CurrentMp } from "../../src/lib/data/parliament-nz";
import { planIncoming, type KnownMp, type KnownTerm } from "./incoming";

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
const mp = (id: string, fullName: string, extra: Partial<KnownMp> = {}): KnownMp => ({
  id,
  slug: id,
  fullName,
  profileUrl: null,
  manualOverride: false,
  names: [],
  ...extra,
});
const term = (mpId: string, parliamentNo: number, extra: Partial<KnownTerm> = {}): KnownTerm => ({
  id: Math.floor(Math.random() * 1e9),
  mpId,
  parliamentNo,
  endedOn: null,
  status: "sworn_in",
  manualOverride: false,
  ...extra,
});

describe("planIncoming", () => {
  const known = [
    mp("ann", "Ann Smith"),
    mp("ginny", "Virginia Andersen"),
    mp("gone", "Gone Member"),
    mp("left", "Left Earlier"),
    mp("twin1", "Sam Lee"),
    mp("twin2", "Sam Lee"),
  ];
  const terms = [
    term("ann", 54),
    term("ginny", 54),
    term("gone", 54),
    term("left", 54, { endedOn: "2025-05-01", status: "ended" }),
  ];
  const plan = planIncoming(
    [
      page("Smith, Ann"),
      page("Andersen, Ginny", { otherNames: ["Andersen, Virginia"] }),
      page("New, Person"),
      page("Lee, Sam"),
    ],
    known,
    terms,
    55,
  );

  it("matches returning MPs, including by another form of their name", () => {
    expect(plan.returning.map((r) => r.known.id)).toEqual(["ann", "ginny"]);
    expect(plan.returning.every((r) => !r.hasTerm)).toBe(true);
  });

  it("creates new MPs and holds back ambiguous names", () => {
    expect(plan.newMps.map((m) => m.fullName)).toEqual(["Person New"]);
    expect(plan.ambiguous[0]!.candidates.map((c) => c.id)).toEqual(["twin1", "twin2"]);
  });

  it("flags only open earlier terms of MPs who aren't back", () => {
    expect(plan.notReturned.map((n) => n.known.id)).toEqual(["gone"]);
  });

  it("is idempotent once the new terms exist", () => {
    const again = planIncoming([page("Smith, Ann")], known, [...terms, term("ann", 55)], 55);
    expect(again.returning[0]!.hasTerm).toBe(true);
  });

  it("holds back new MPs whose names clash with each other", () => {
    const p = planIncoming(
      [
        page("Lee, Sam", { profileUrl: "https://x/a/" }),
        page("Lee, Samuel", { otherNames: ["Lee, Sam"], profileUrl: "https://x/b/" }),
      ],
      [],
      [],
      55,
    );
    expect(p.newMps).toEqual([]);
    expect(p.ambiguous).toHaveLength(2);
  });

  it("allows an MP whose own name forms repeat", () => {
    const p = planIncoming(
      [page("Andersen, Ginny", { otherNames: ["Andersen, Virginia", "Virginia Andersen"] })],
      [],
      [],
      55,
    );
    expect(p.newMps).toHaveLength(1);
  });

  it("matches a renamed MP by their profile address", () => {
    const p = planIncoming(
      [
        page("McClure, Laura", {
          profileUrl:
            "https://www.parliament.nz/en/mps-and-electorates/members-of-parliament/trask-laura/",
        }),
      ],
      [mp("laura", "Laura Trask", { names: ["trask, laura", "laura trask"] })],
      [term("laura", 54)],
      55,
    );
    expect(p.returning.map((r) => [r.known.id, r.how])).toEqual([["laura", "profile address"]]);
    expect(p.newMps).toEqual([]);
    expect(p.notReturned).toEqual([]);
  });

  it("matches a full legal name in the CSV to the shorter name on the page", () => {
    const p = planIncoming(
      [page("Sepuloni, Carmel")],
      [
        mp("carmel", "Carmel Jean Sepuloni", {
          names: ["sepuloni, carmel jean", "carmel jean sepuloni"],
        }),
      ],
      [term("carmel", 54)],
      55,
    );
    expect(p.returning.map((r) => [r.known.id, r.how])).toEqual([["carmel", "short name"]]);
    expect(p.notReturned).toEqual([]);
  });

  it("holds back a short-name match that fits two MPs", () => {
    const p = planIncoming(
      [page("Lee, Sam")],
      [
        mp("a", "Sam Alan Lee", { names: ["lee, sam alan"] }),
        mp("b", "Sam Bo Lee", { names: ["lee, sam bo"] }),
      ],
      [],
      55,
    );
    expect(p.ambiguous[0]!.candidates.map((c) => c.id)).toEqual(["a", "b"]);
  });
});
