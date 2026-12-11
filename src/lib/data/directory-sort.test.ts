import { describe, expect, it } from "vitest";
import { readDirectorySort, sortDirectory } from "./directory-sort";
import type { DirectoryEntry } from "./public-model";

const mp = (
  full_name: string,
  party: string,
  electorate: string | null,
  extra: Partial<DirectoryEntry> = {},
): DirectoryEntry => ({
  id: full_name,
  slug: full_name,
  full_name,
  party,
  electorate,
  profile_url: null,
  photo_url: null,
  current: true,
  lastParliament: 54,
  leftOn: null,
  leftReason: null,
  ...extra,
});

const party = (p: string | null) => p ?? "Independent";
const names = (rows: DirectoryEntry[]) => rows.map((r) => r.full_name);

const current = [
  mp("Chris Bishop", "National", "Hutt South"),
  mp("Ginny Andersen", "Labour", null),
  mp("Brooke van Velden", "ACT", "Tāmaki"),
  mp("Chlöe Swarbrick", "Green", "Auckland Central"),
];

describe("MP directory sort", () => {
  it("falls back to surname A to Z, and ignores columns the table doesn't have", () => {
    expect(readDirectorySort(undefined, undefined)).toEqual({ key: "mp", dir: "asc" });
    expect(readDirectorySort("left", "desc")).toEqual({ key: "mp", dir: "desc" });
    expect(readDirectorySort("electorate", "up", true)).toEqual({ key: "mp", dir: "asc" });
    expect(readDirectorySort("left", "desc", true)).toEqual({ key: "left", dir: "desc" });
  });

  it("sorts by surname, keeping van Velden under V", () => {
    expect(names(sortDirectory(current, { key: "mp", dir: "asc" }, party))).toEqual([
      "Ginny Andersen",
      "Chris Bishop",
      "Chlöe Swarbrick",
      "Brooke van Velden",
    ]);
    expect(names(sortDirectory(current, { key: "mp", dir: "desc" }, party))[0]).toBe(
      "Brooke van Velden",
    );
  });

  it("sorts by party name, then surname", () => {
    const rows = [...current, mp("Nicola Willis", "National", null)];
    expect(names(sortDirectory(rows, { key: "party", dir: "asc" }, party))).toEqual([
      "Brooke van Velden",
      "Chlöe Swarbrick",
      "Ginny Andersen",
      "Chris Bishop",
      "Nicola Willis",
    ]);
  });

  it("puts list MPs after electorates either way", () => {
    expect(names(sortDirectory(current, { key: "electorate", dir: "asc" }, party))).toEqual([
      "Chlöe Swarbrick",
      "Chris Bishop",
      "Brooke van Velden",
      "Ginny Andersen",
    ]);
    expect(names(sortDirectory(current, { key: "electorate", dir: "desc" }, party))).toEqual([
      "Brooke van Velden",
      "Chris Bishop",
      "Chlöe Swarbrick",
      "Ginny Andersen",
    ]);
  });

  it("sorts former MPs by when they left, with no date last", () => {
    const former = [
      mp("A One", "Labour", null, { current: false, leftOn: "2023-10-14", lastParliament: 53 }),
      mp("B Two", "Labour", null, { current: false, leftOn: null, lastParliament: 52 }),
      mp("C Three", "Labour", null, { current: false, leftOn: "2020-10-17", lastParliament: 52 }),
    ];
    expect(names(sortDirectory(former, { key: "left", dir: "desc" }, party))).toEqual([
      "A One",
      "C Three",
      "B Two",
    ]);
    expect(names(sortDirectory(former, { key: "parliament", dir: "asc" }, party))).toEqual([
      "C Three",
      "B Two",
      "A One",
    ]);
  });
});
