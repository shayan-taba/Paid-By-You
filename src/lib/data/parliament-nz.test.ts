import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assertPlausible, extractCurrentMps, type CurrentMp } from "./parliament-nz";

const html = readFileSync(join(__dirname, "__fixtures__", "current-mps.html"), "utf8");
const doc = () => new DOMParser().parseFromString(html, "text/html");

describe("extractCurrentMps", () => {
  const mps = extractCurrentMps(doc());

  it("reads one entry per MP, ignoring the duplicate mobile list", () => {
    expect(mps.map((m) => m.nameAsListed)).toEqual([
      "Abel, Steve",
      "Andersen, Ginny",
      "Anderson, Miles",
    ]);
  });

  it("reads party, electorate (null for list MPs) and absolute URLs", () => {
    expect(mps[0]).toMatchObject({
      fullName: "Steve Abel",
      party: "Green Party",
      electorate: null,
      profileUrl:
        "https://www.parliament.nz/en/mps-and-electorates/members-of-parliament/abel-steve/",
    });
    expect(mps[0]!.photoUrl).toMatch(
      /^https:\/\/www\.parliament\.nz\/media\/10607\/abel-steve\.jpg\?/,
    );
    expect(mps[1]!.electorate).toBe("Hutt South");
  });

  it("keeps other forms of the name from the photo", () => {
    expect(mps[1]!.otherNames).toContain("Andersen, Virginia");
    expect(mps[0]!.otherNames).toEqual([]);
  });
});

describe("assertPlausible", () => {
  const mp: CurrentMp = {
    nameAsListed: "A, B",
    fullName: "B A",
    party: "P",
    electorate: null,
    otherNames: [],
    profileUrl: "https://example.org/",
    photoUrl: null,
  };

  it("rejects a page with too few MPs", () => {
    expect(() => assertPlausible([mp, mp])).toThrow(/Only 2 MPs/);
  });

  it("rejects a page where parties are missing", () => {
    expect(() => assertPlausible(Array(120).fill({ ...mp, party: null }))).toThrow(/no party/);
  });

  it("accepts a full page", () => {
    expect(() => assertPlausible(Array(123).fill(mp))).not.toThrow();
  });
});
