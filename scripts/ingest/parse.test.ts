import { describe, expect, it } from "vitest";
import {
  checkPeriod,
  findTitle,
  matchRows,
  normaliseName,
  parseDisclosure,
  splitFootnotes,
  toCents,
  type Cell,
  type ExpenseRow,
} from "./parse";

// Same shape as a real release: title row, two-row merged header, lookup columns on the left,
// table starting in column D, party only on the first row of each block, dashes for zero.
const sheet: Cell[][] = [
  [null, null, null, "Members Expense Disclosure - July to September 2026"],
  [],
  [
    null,
    null,
    null,
    "Party",
    "Member",
    "Accommodation",
    null,
    "Travel",
    null,
    null,
    "Grand Total",
    "Inter-Parliamentary Office of the Clerk",
  ],
  [
    "New Cost Centre",
    "Name",
    null,
    null,
    null,
    "Wellington",
    "Non Wellington",
    "International",
    "Domestic",
    "VIP Transport",
  ],
  [
    "1001",
    "Aroha Tāne",
    null,
    "Example",
    "Tāne, Aroha (3)",
    9800,
    1200,
    "-",
    15000,
    "-",
    26000,
    "-",
  ],
  ["1002", "Ben Smith", null, null, "Smith,Ben ", "-", 500, -1000, 2000, " -   ", 1500, 30000],
  [null, null, null, "Example Total", null, 9800, 1700, -1000, 17000, "-", 27500, 30000],
  [],
  [null, null, null, "Grand Total", null, 9800, 1700, -1000, 17000, "-", 27500, 30000],
  [],
  [null, null, null, "3) Wellington accommodation total includes costs from a previous quarter."],
];

describe("parseDisclosure", () => {
  const result = parseDisclosure(sheet);

  it("finds every member row and carries the party down", () => {
    expect(result.rows.map((r) => [r.reportedName, r.party])).toEqual([
      ["Tāne, Aroha", "Example"],
      ["Smith, Ben", "Example"],
    ]);
  });

  it("maps columns by label, not position", () => {
    const [first, second] = result.rows;
    expect(first!.amountsCents.accommodation_wellington).toBe(980000);
    expect(first!.amountsCents.travel_international).toBe(0);
    expect(second!.amountsCents.travel_international).toBe(-100000);
    expect(second!.amountsCents.inter_parliamentary).toBe(3000000);
    expect(first!.costCentre).toBe("1001");
    expect(first!.displayName).toBe("Aroha Tāne");
  });

  it("keeps footnote markers and their text", () => {
    expect(result.rows[0]!.footnotes).toEqual([3]);
    expect(result.footnotes[3]).toMatch(/previous quarter/);
  });

  it("reports no warnings when totals agree", () => {
    expect(result.warnings).toEqual([]);
  });

  it("warns when a party total disagrees with its rows", () => {
    const bad = sheet.map((r) => [...r]);
    bad[6]![8] = 99999;
    expect(parseDisclosure(bad).warnings.join("\n")).toMatch(/Example Total travel_domestic/);
  });

  it("works when the table starts in column A with no lookup columns", () => {
    const shifted = sheet.map((r) => r.slice(3));
    const rows = parseDisclosure(shifted).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.costCentre).toBeNull();
  });

  it("fails clearly when a required column is missing", () => {
    const broken = sheet.map((r) => [...r]);
    broken[3]![8] = "Ferry";
    expect(() => parseDisclosure(broken)).toThrow(/Missing columns: travel_domestic/);
  });
});

describe("helpers", () => {
  it.each([
    [9800, 980000],
    ["-", 0],
    [" -   ", 0],
    [null, 0],
    ["1,234", 123400],
    ["(50)", -5000],
    [-10632, -1063200],
  ])("toCents(%j) = %d", (v, cents) => {
    expect(toCents(v)).toBe(cents);
  });

  it("rejects text that is not money", () => {
    expect(() => toCents("n/a")).toThrow();
  });

  it("normalises macrons, spacing and footnotes", () => {
    expect(normaliseName("Swarbrick, Chlöe ")).toBe(normaliseName("Swarbrick,Chloe"));
    expect(normaliseName("Lyndon, Hūhana (2)")).toBe("lyndon, huhana");
  });

  it("splits footnotes", () => {
    expect(splitFootnotes("Brownlee, Gerry (1) (2)")).toEqual({
      name: "Brownlee, Gerry",
      footnotes: [1, 2],
    });
  });
});

describe("matchRows", () => {
  const { rows } = parseDisclosure(sheet);

  it("matches on cost centre first, then name variants, and never guesses", () => {
    const result = matchRows(rows, [
      { mpId: "mp-a", kind: "cost_centre", value: "1001" },
      { mpId: "mp-b", kind: "name", value: "Smith, Ben" },
    ]);
    expect(result.matched.map((m) => m.mpId)).toEqual(["mp-a", "mp-b"]);
    expect(matchRows(rows, []).unmatched).toHaveLength(2);
  });

  it("flags a cost centre and name that disagree", () => {
    const result = matchRows(rows, [
      { mpId: "mp-a", kind: "cost_centre", value: "1001" },
      { mpId: "mp-z", kind: "name", value: "Tane, Aroha" },
    ]);
    expect(result.conflicts).toHaveLength(1);
  });
});

describe("checkPeriod", () => {
  it("accepts a matching title and URL", () => {
    expect(
      checkPeriod(
        "Members Expense Disclosure - July to September 2026",
        "2026-07-01",
        "2026-09-30",
      ),
    ).toBeNull();
    expect(
      checkPeriod(
        "https://www.parliament.nz/media/1/disclosure-of-members-expenses-from-1-july-to-30-september-2026-xlsx.xlsx",
        "2026-07-01",
        "2026-09-30",
      ),
    ).toBeNull();
  });

  it("flags a URL for a different quarter", () => {
    const problem = checkPeriod(
      "https://www.parliament.nz/media/9584/disclosure-of-members-expenses-from-1-april-to-30-june-2022-xlsx.xlsx",
      "2026-07-01",
      "2026-09-30",
    );
    expect(problem).toMatch(/year 2022/);
    expect(problem).toMatch(/months april\/june/);
  });

  it("says nothing when the text has no dates", () => {
    expect(checkPeriod("https://example.org/file.xlsx", "2026-07-01", "2026-09-30")).toBeNull();
  });
});

describe("findTitle", () => {
  it("finds the disclosure title above the header", () => {
    expect(findTitle(sheet)).toBe("Members Expense Disclosure - July to September 2026");
  });
});

describe("matchRows short-name fallback", () => {
  const row = (reportedName: string) =>
    ({ reportedName, rowNumber: 5, costCentre: null, displayName: null }) as unknown as ExpenseRow;

  it("matches a full legal name to the printed name when only one MP fits", () => {
    const r = matchRows(
      [row("Sepuloni, Carmel")],
      [{ mpId: "c", kind: "name", value: "sepuloni, carmel jean" }],
    );
    expect(r.matched.map((m) => m.mpId)).toEqual(["c"]);
  });

  it("refuses when two MPs share surname and first name", () => {
    const r = matchRows(
      [row("Lee, Sam")],
      [
        { mpId: "a", kind: "name", value: "lee, sam alan" },
        { mpId: "b", kind: "name", value: "lee, sam bo" },
      ],
    );
    expect(r.unmatched).toHaveLength(1);
  });
});
