import { describe, expect, it } from "vitest";
import {
  buildMembers,
  mergeTermState,
  nameVariants,
  parseCsv,
  parseDate,
  parseTerms,
  termsOverlapping,
  toFirstLast,
} from "./members";

// Fictional rows in the shape of the data.govt.nz Member Terms file.
const csv = [
  "MemberID,Name,Parliament,Party,Date_Elected,Method_of_Election,Date_Vacated,Reason_for_Leaving,Electorate_List",
  '101,"Tāne, Aroha",53,Example,17/10/2020,General Election,14/10/2023,Defeated,List',
  '101,"Tāne, Aroha",54,Example,14/10/2023,General Election,7/11/2026,,Ōtaki',
  '101,"Tāne, Aroha",55,Example,7/11/2026,General Election,,,Ōtaki',
  '102,"Smith, Ben",54,Other,2024-03-01,List Replacement,2026-11-07T00:00:00,Retired,List',
  '103,"Old, Member",52,Example,23/09/2017,General Election,17/10/2020,Retired,Somewhere',
].join("\r\n");

describe("parseCsv", () => {
  it("handles quotes, doubled quotes and CRLF", () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\n')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });
});

describe("parseDate", () => {
  it.each([
    ["14/10/2023", "2023-10-14"],
    ["7/11/2026", "2026-11-07"],
    ["2026-11-07T00:00:00", "2026-11-07"],
    ["", null],
  ])("%j -> %j", (raw, iso) => {
    expect(parseDate(raw)).toBe(iso);
  });

  it("rejects nonsense", () => {
    expect(() => parseDate("soon")).toThrow();
  });
});

describe("parseTerms and buildMembers", () => {
  const terms = parseTerms(csv);

  it("reads every term and treats List as no electorate", () => {
    expect(terms).toHaveLength(5);
    expect(terms[0]!.electorate).toBeNull();
    expect(terms[1]!.electorate).toBe("Ōtaki");
    expect(terms[2]!.vacatedOn).toBeNull();
  });

  it("keeps members with a term in the 54th Parliament or later", () => {
    const members = buildMembers(terms, 54);
    expect(members.map((m) => m.memberId)).toEqual(["101", "102"]);
    const aroha = members.find((m) => m.memberId === "101")!;
    expect(aroha.fullName).toBe("Aroha Tāne");
    expect(aroha.terms.map((t) => t.parliament)).toEqual([54, 55]);
    expect(aroha.electorate).toBe("Ōtaki");
  });

  it("registers both name orders, without macrons", () => {
    const [aroha] = buildMembers(terms, 54);
    expect(nameVariants(aroha!)).toEqual(["tane, aroha", "aroha tane"]);
  });

  it("finds the terms overlapping a quarter that spans an election", () => {
    const [aroha] = buildMembers(terms, 54);
    const overlap = termsOverlapping(aroha!.terms, "2026-10-01", "2026-12-31");
    expect(overlap.map((t) => t.parliament)).toEqual([54, 55]);
    expect(
      termsOverlapping(aroha!.terms, "2026-07-01", "2026-09-30").map((t) => t.parliament),
    ).toEqual([54]);
  });

  it("fails clearly on a missing column", () => {
    expect(() => parseTerms("MemberID,Name\n1,A")).toThrow(/Missing column parliament/);
  });
});

describe("toFirstLast", () => {
  it("reorders 'Last, First'", () => {
    expect(toFirstLast("van Velden,  Brooke")).toBe("Brooke van Velden");
    expect(toFirstLast("Teanau Tuiono")).toBe("Teanau Tuiono");
  });
});

describe("Member Terms CSV names", () => {
  const file = [
    "MemberID,Name,Parliament,Party,Date_Elected,Method_of_Election,Date_Vacated,Reason_for_Leaving,Electorate_List",
    "9001,Rt Hon Winston PETERS,54,New Zealand First,2023-10-14,List,,,List",
    "9002,Hon Dr Ayesha VERRALL,54,Labour Party,2023-10-14,List,,,List",
  ].join("\n");

  it("stores names without titles and with the surname in normal case", () => {
    const members = buildMembers(parseTerms(file), 54);
    expect(members.map((m) => m.fullName)).toEqual(["Ayesha Verrall", "Winston Peters"]);
    expect(members.map((m) => m.nameAsListed)).toEqual(["Verrall, Ayesha", "Peters, Winston"]);
    expect(members[1]!.terms[0]!.nameInFile).toBe("Rt Hon Winston PETERS");
    expect(nameVariants(members[1]!)).toEqual(["peters, winston", "winston peters"]);
  });
});

describe("mergeTermState", () => {
  const ended = {
    status: "ended",
    ended_on: "2026-11-06",
    reason_for_leaving: "Not returned at 2026 election",
    flagged_reason: null,
    flagged_at: null,
  };
  const flagged = {
    status: "flagged",
    ended_on: null,
    reason_for_leaving: null,
    flagged_reason: "Not on the current MPs page",
    flagged_at: "2026-11-20T00:00:00Z",
  };

  it("keeps an end date from review when the file still shows the term open", () => {
    expect(mergeTermState({ vacatedOn: null, reasonForLeaving: null }, ended)).toEqual(ended);
  });

  it("replaces a review end date with the file's official one", () => {
    expect(
      mergeTermState({ vacatedOn: "2026-11-07", reasonForLeaving: "Defeated" }, ended),
    ).toMatchObject({ status: "ended", ended_on: "2026-11-07", reason_for_leaving: "Defeated" });
  });

  it("keeps the review reason when the file gives a date but no reason", () => {
    expect(
      mergeTermState({ vacatedOn: "2026-11-07", reasonForLeaving: null }, ended),
    ).toMatchObject({
      ended_on: "2026-11-07",
      reason_for_leaving: "Not returned at 2026 election",
    });
  });

  it("keeps a flag while the file shows the term open, and clears it once vacated", () => {
    expect(mergeTermState({ vacatedOn: null, reasonForLeaving: null }, flagged)).toEqual(flagged);
    expect(
      mergeTermState({ vacatedOn: "2026-11-07", reasonForLeaving: "Retired" }, flagged),
    ).toMatchObject({ status: "ended", flagged_reason: null, flagged_at: null });
  });

  it("treats a new open term as sitting", () => {
    expect(mergeTermState({ vacatedOn: null, reasonForLeaving: null }, undefined)).toMatchObject({
      status: "sworn_in",
      ended_on: null,
    });
  });
});
