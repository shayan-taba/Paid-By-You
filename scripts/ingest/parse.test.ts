import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { indexMappings, mappingFileSchema } from "../../src/lib/data/expense-columns";
import {
  checkPeriod,
  periodFromTitle,
  findTitle,
  matchRows,
  normaliseName,
  parseDisclosure,
  splitFootnotes,
  toCents,
  type Cell,
  type ExpenseRow,
} from "./parse";

// The real mappings file, so these tests also catch a broken edit to it.
const mappings = indexMappings(
  mappingFileSchema.parse(
    JSON.parse(readFileSync(join(__dirname, "../../config/expense-columns.json"), "utf8")),
  ).columns,
);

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
  const result = parseDisclosure(sheet, mappings);

  it("finds every member row and carries the party down", () => {
    expect(result.rows.map((r) => [r.reportedName, r.party])).toEqual([
      ["Tāne, Aroha", "Example"],
      ["Smith, Ben", "Example"],
    ]);
  });

  it("maps columns by label, not position", () => {
    const [first, second] = result.rows;
    expect(first!.amountsCents["accommodation|wellington"]).toBe(980000);
    expect(first!.amountsCents["travel|international"]).toBe(0);
    expect(second!.amountsCents["travel|international"]).toBe(-100000);
    expect(second!.amountsCents["inter-parliamentary office of the clerk"]).toBe(3000000);
    expect(result.source).toBe("parliament");
    expect(result.unknown).toEqual([]);
    expect(first!.costCentre).toBe("1001");
    expect(first!.displayName).toBe("Aroha Tāne");
  });

  it("keeps footnote markers and their text", () => {
    expect(result.rows[0]!.footnotes).toEqual(["3"]);
    expect(result.footnotes["3"]).toMatch(/previous quarter/);
  });

  it("reports no warnings when totals agree", () => {
    expect(result.warnings).toEqual([]);
  });

  it("warns when a party total disagrees with its rows", () => {
    const bad = sheet.map((r) => [...r]);
    bad[6]![8] = 99999;
    expect(parseDisclosure(bad, mappings).warnings.join("\n")).toMatch(
      /Example Total, Domestic travel/,
    );
  });

  it("works when the table starts in column A with no lookup columns", () => {
    const shifted = sheet.map((r) => r.slice(3));
    const rows = parseDisclosure(shifted, mappings).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.costCentre).toBeNull();
  });

  it("returns a column it doesn't know as unknown, with sample values", () => {
    const broken = sheet.map((r) => [...r]);
    broken[3]![8] = "Ferry";
    const result = parseDisclosure(broken, mappings);
    expect(result.unknown).toEqual([
      { label: "travel|ferry", column: 8, samples: ["15000", "2000", "17000"] },
    ]);
    expect(result.rows[0]!.amountsCents["travel|ferry"]).toBeUndefined();
  });

  it("ignores a hidden value under a header merged down", () => {
    const hidden = sheet.map((r) => [...r]);
    hidden[3]![10] = "Grand Total";
    hidden[3]![11] = "Grand Total";
    expect(parseDisclosure(hidden, mappings).unknown).toEqual([]);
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
      footnotes: ["1", "2"],
    });
  });
});

describe("matchRows", () => {
  const { rows } = parseDisclosure(sheet, mappings);

  it("matches DIA names with titles and post-nominals", () => {
    const r = matchRows(
      [
        "Rt Hon Christopher Luxon",
        "Hon Judith Collins, KC",
        "Simon Court MP",
        "Hon Brooke van Velden",
      ].map(
        (reportedName, i) =>
          ({
            reportedName,
            rowNumber: i,
            costCentre: null,
            displayName: null,
          }) as unknown as ExpenseRow,
      ),
      [
        { mpId: "luxon", kind: "name", value: "luxon, christopher mark" },
        { mpId: "collins", kind: "name", value: "collins, judith" },
        { mpId: "court", kind: "name", value: "simon court" },
        { mpId: "vv", kind: "name", value: "van velden, brooke" },
      ],
    );
    expect(r.matched.map((m) => m.mpId)).toEqual(["luxon", "collins", "court", "vv"]);
  });

  it("matches on cost centre first, then name variants, and never guesses", () => {
    const result = matchRows(rows, [
      { mpId: "mp-a", kind: "cost_centre", value: "1001" },
      { mpId: "mp-b", kind: "name", value: "Smith, Ben" },
    ]);
    expect(result.matched.map((m) => m.mpId)).toEqual(["mp-a", "mp-b"]);
    expect(matchRows(rows, []).unmatched).toHaveLength(2);
  });

  it("matches by name when the cost centre points elsewhere, and lists it", () => {
    const result = matchRows(rows, [
      { mpId: "mp-a", kind: "cost_centre", value: "1001" },
      { mpId: "mp-z", kind: "name", value: "Tane, Aroha" },
    ]);
    expect(result.conflicts.map((c) => c.mpId)).toEqual(["mp-z"]);
    expect(result.matched.map((m) => m.row.reportedName)).not.toContain("Tāne, Aroha");
  });

  it("ignores lookup columns that are out of line with the member", () => {
    const shifted = sheet.map((r) => [...r]);
    shifted[4]![1] = "Ben Smith";
    const parsed = parseDisclosure(shifted, mappings);
    expect(parsed.rows[0]!.costCentre).toBeNull();
    expect(parsed.rows[0]!.displayName).toBeNull();
    expect(parsed.warnings.join("\n")).toMatch(/Name column says "Ben Smith"/);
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

// DIA's executive layout: one header row, party heading rows, cents, letter footnotes in
// their own column, notes below the total.
const dia: Cell[][] = [
  [null, "MEMBERS OF THE EXECUTIVE EXPENSES FROM 1 JULY TO 30 SEPTEMBER 2026"],
  [
    null,
    "Member of the Executive\n\n",
    null,
    "Wellington Accommodation \n\n",
    "Out of Wellington Accommodation\n\n",
    " Domestic Air Travel \n\n",
    " Surface Travel (Ministers, Spouse and staff (B)\n",
    "Sub Total Internal Costs\n ",
    "Official Cabinet Approved International Travel ( A ) ",
  ],
  [null, "Example"],
  [null, "Rt Hon Aroha Tāne", null, 0, 2416.19, 10564.03, 38803.46, 51783.68, 35655.82000000001],
  [
    null,
    "Hon Ben Smith",
    "(C) ",
    12142.857142857143,
    207.83,
    8299.89,
    16449.4,
    37099.97714285714,
    0,
  ],
  [
    null,
    "Example Total",
    null,
    12142.857142857143,
    2624.02,
    18863.92,
    55252.86,
    88883.65714285714,
    35655.82,
  ],
  [
    null,
    "Total Example",
    null,
    12142.857142857143,
    2624.02,
    18863.92,
    55252.86,
    88883.65714285714,
    35655.82,
  ],
  [],
  [null, "Notes"],
  [null, "Excludes GST, Fringe Benefit Tax & depreciation as applicable"],
  [null, "(C) Figures were expenses for the period up to 13 August 2026."],
];

describe("parseDisclosure, DIA executive layout", () => {
  const result = parseDisclosure(dia, mappings);

  it("detects the source and takes the party from heading rows", () => {
    expect(result.source).toBe("executive");
    expect(result.rows.map((r) => [r.reportedName, r.party])).toEqual([
      ["Rt Hon Aroha Tāne", "Example"],
      ["Hon Ben Smith", "Example"],
    ]);
  });

  it("maps DIA's labels, rounds to cents and reads letter footnotes", () => {
    expect(result.unknown).toEqual([]);
    expect(result.rows[1]!.amountsCents["wellington accommodation"]).toBe(1214286);
    expect(result.rows[1]!.footnotes).toEqual(["C"]);
    expect(result.footnotes.C).toMatch(/13 August/);
    expect(result.notes).toEqual(["Excludes GST, Fringe Benefit Tax & depreciation as applicable"]);
    expect(result.warnings).toEqual([]);
  });
});

describe("periodFromTitle", () => {
  it.each([
    ["Members Expense Disclosure - April to June 2025", "2025-04-01", "2025-06-30"],
    ["Members Expense Disclosure - October to December 2023", "2023-10-01", "2023-12-31"],
    [
      "MEMBERS OF THE EXECUTIVE EXPENSES FROM 1 JANUARY TO 31 MARCH 2024",
      "2024-01-01",
      "2024-03-31",
    ],
    ["Expenses from 1 December 2023 to 29 February 2024", "2023-12-01", "2024-02-29"],
    [
      "54th GOVERNMENT - MEMBERS OF THE EXECUTIVE EXPENSES FROM 27 NOVEMBER TO 31 DECEMBER 2023",
      "2023-11-27",
      "2023-12-31",
    ],
    ["Executive expenses Jul to Sept 2024", "2024-07-01", "2024-09-30"],
  ])("%s", (title, from, to) => {
    expect(periodFromTitle(title)).toEqual({ from, to, typos: [] });
  });

  it("reads a misspelt month and reports it", () => {
    expect(
      periodFromTitle(
        "54th GOVERNMENT - MEMBERS OF THE EXECUTIVE EXPENSES FROM 1 APIL TO 30 JUNE 2024",
      ),
    ).toEqual({ from: "2024-04-01", to: "2024-06-30", typos: ['"apil" read as april'] });
  });

  it("doesn't take ordinary words for months", () => {
    expect(periodFromTitle("Members Expense Disclosure - Members of Parliament 2024")).toBeNull();
  });

  it("returns null without two months and a year", () => {
    expect(periodFromTitle("Members Expense Disclosure")).toBeNull();
  });
});
