import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import type { AnswerVersion, InvitationView } from "@/lib/data/disclosure";
import {
  ALL,
  COLUMN_COLUMNS,
  columnRows,
  downloadHref,
  EXPENSE_COLUMNS,
  expenseRows,
  EXPLANATION_COLUMNS,
  explanationItems,
  explanationRows,
  fileName,
  parseFilter,
  type Filter,
  type MpData,
} from "./downloads-model";
import { buildSpending, type ColumnRow, type MpRow, type ReleaseRow } from "./public-model";

const ORIGIN = "https://paidbyyou.nz";

const mp = (slug: string, full_name: string): MpRow => ({
  id: slug,
  slug,
  full_name,
  party: "Current Party",
  electorate: null,
  profile_url: null,
  photo_url: null,
});

const release = (
  id: string,
  source: ReleaseRow["source"],
  start: string,
  end: string,
  extra: Partial<ReleaseRow> = {},
): ReleaseRow => ({
  id,
  source,
  period_start: start,
  period_end: end,
  version: 1,
  title: null,
  footnotes: {},
  xlsx_url: `https://www.parliament.nz/${id}.xlsx`,
  pdf_url: null,
  published_at: "2026-12-01T20:00:00Z",
  ...extra,
});

const releases = [
  release("q2", "parliament", "2026-04-01", "2026-06-30"),
  release("q3", "parliament", "2026-07-01", "2026-09-30", { footnotes: { "4": "Late costs." } }),
  release("q3v2", "parliament", "2026-07-01", "2026-09-30", {
    version: 2,
    footnotes: { "4": "Late costs." },
    published_at: "2026-12-08T22:30:00Z",
  }),
  release("dia3", "executive", "2026-07-01", "2026-09-30", {
    xlsx_url: "https://www.dia.govt.nz/dia3.xlsx",
  }),
  release("q1-27", "parliament", "2027-01-01", "2027-03-31"),
];

const columns: ColumnRow[] = [
  [
    1,
    "parliament",
    "accommodation_wellington",
    "accommodation_wellington",
    "Wellington accommodation",
    true,
  ],
  [2, "parliament", "travel_domestic", "travel", "Domestic travel", true],
  [3, "parliament", "travel_international", "travel", "International travel", true],
  [4, "parliament", "total", "total", "Total", false],
  [
    5,
    "parliament",
    "inter_parliamentary",
    "reported_separately",
    "Inter-parliamentary travel",
    false,
  ],
  [6, "executive", "travel_domestic", "travel", "Domestic travel", true],
  [7, "executive", "total", "total", "Total", false],
].map(([id, source, key, comparison_group, name, in_total]) => ({
  id,
  source,
  key,
  comparison_group,
  name,
  in_total,
})) as ColumnRow[];

let lineId = 0;
const lines = (release_id: string, amounts: Record<number, number>, footnotes: string[] = []) =>
  Object.entries(amounts).map(([column, cents]) => ({
    id: ++lineId,
    release_id,
    column_id: Number(column),
    amount_cents: cents,
    footnotes,
    reported_name: "Name",
    reported_party: "Party As Printed",
  }));

const jane = mp("jane-smith", "Jane Smith");
const aroha = mp("aroha-ngata", "Aroha Ngāta");

const janeLines = [
  ...lines("q2", { 1: 500000, 2: 100000, 3: 0, 4: 600000, 5: 0 }),
  ...lines("q3", { 1: 1, 2: 1, 3: 1, 4: 3, 5: 0 }),
  // Version 2 replaces version 1 of the same quarter.
  ...lines("q3v2", { 1: 520050, 2: 250000, 3: 400000, 4: 1170050, 5: 99900 }, ["4"]),
  ...lines("q1-27", { 1: 600000, 2: 300000, 3: 500000, 4: 1400000, 5: 0 }),
];
const arohaLines = [
  ...lines("q3v2", { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }),
  ...lines("dia3", { 6: 812345, 7: 812345 }),
];

const spending = (ls: typeof janeLines) =>
  buildSpending(
    releases,
    columns,
    ls,
    ls.map((l) => ({ expense_line_id: l.id, parliaments: [55], spans_election: false })),
  );

const version = (v: Partial<AnswerVersion> & Pick<AnswerVersion, "answer">): AnswerVersion => ({
  id: 1,
  version: 1,
  kind: "answered",
  channel: "form",
  submittedAt: "2027-05-02T21:00:00Z",
  afterDeadline: false,
  withdrawnAt: null,
  withdrawnReason: null,
  ...v,
});

const invitation = (
  status: InvitationView["status"],
  versions: AnswerVersion[] = [],
): InvitationView => ({
  invitationId: "inv",
  mpId: jane.id,
  round: {
    id: "round",
    source: "parliament",
    periodStart: "2027-01-01",
    periodEnd: "2027-03-31",
    invitedAt: "2027-04-20T00:00:00Z",
    deadlineAt: "2027-05-11T00:00:00Z",
    closesAt: null,
  },
  status,
  isOpen: true,
  blocks: [
    {
      group: "travel",
      officialCents: 800000,
      outlier: true,
      outlierRule: "More than twice the median",
      parts: [
        { part: "domestic", officialCents: 300000, vipCents: 0 },
        { part: "international", officialCents: 500000, vipCents: 0 },
      ],
    },
    { group: "accommodation_wellington", officialCents: 600000, outlier: false, outlierRule: null },
  ],
  info: [],
  adjustments: [],
  versions,
});

const answered = invitation("answered", [
  version({
    answer: {
      blocks: {
        travel: {
          entries: [
            {
              amount_cents: 200000,
              purpose: "electorate",
              trips: 6,
              regions: "Northland",
              part: "domestic",
              detail: "Flights to Kaitaia, for clinics",
            },
            { amount_cents: 30000, refund: true, part: "domestic", detail: "=A cancelled flight" },
            {
              amount_cents: 500000,
              purpose: "select_committee",
              trips: 1,
              regions: "Australia",
              part: "international",
            },
          ],
          outlier_reason: "one_off_event",
          outlier_detail: "Committee visit",
        },
        accommodation_wellington: { entries: [], arrangement: "rented" },
      },
      family_trips: 2,
      note: "Happy to answer questions.",
    },
  }),
]);

const cmp = (
  comparison_group: "accommodation_wellington" | "accommodation_other" | "travel" | "total",
  peer_median_cents: number | null,
  flagged = false,
) => ({
  release_id: "q1-27",
  source: "parliament" as const,
  period_start: "2027-01-01",
  period_end: "2027-03-31",
  mp_id: jane.id,
  comparison_group,
  amount_cents: 0,
  peer_group: "list" as const,
  peer_median_cents,
  peer_count: 48,
  flagged,
});

const data: MpData[] = [
  {
    mp: jane,
    spending: spending(janeLines),
    invitations: [answered],
    comparisons: [
      cmp("accommodation_wellington", 610000),
      cmp("travel", 350000, true),
      cmp("total", 1200000),
    ],
  },
  { mp: aroha, spending: spending(arohaLines), invitations: [] },
];

const parsed = (qs: string): Filter => {
  const r = parseFilter(new URLSearchParams(qs));
  if (!r.ok) throw new Error(r.error);
  return r.filter;
};

describe("parseFilter", () => {
  it("takes lists either comma separated or repeated", () => {
    expect(parsed("mp=jane-smith,Aroha-Ngata&mp=jane-smith&quarter=2026-q3")).toMatchObject({
      mps: ["jane-smith", "aroha-ngata"],
      quarters: ["2026-q3"],
    });
    expect(parsed("")).toEqual(ALL);
  });

  it("says plainly what's wrong", () => {
    const err = (qs: string) => {
      const r = parseFilter(new URLSearchParams(qs));
      return r.ok ? null : r.error;
    };
    expect(err("quarter=Q3-2026")).toMatch(/like 2026-q3/);
    expect(err("from=2026-q4&to=2026-q1")).toMatch(/from must not be after to/);
    expect(err("source=mp")).toMatch(/parliament or executive/);
    expect(err("mp=jane smith")).toMatch(/page address/);
    expect(err("quater=2026-q3")).toMatch(/Unknown parameter quater/);
  });
});

describe("expenseRows", () => {
  const rows = expenseRows(data, ALL, ORIGIN);
  const csv = toCsv(EXPENSE_COLUMNS, rows).split("\r\n");
  const header = csv[0]!.replace("﻿", "").split(",");
  const field = (line: string, name: string) => line.split(",")[header.indexOf(name)];

  it("has one row per MP, quarter and source, newest first, then by surname", () => {
    expect(rows.map((r) => [r.mp.slug, r.q.periodEnd, r.q.source])).toEqual([
      ["jane-smith", "2027-03-31", "parliament"],
      ["aroha-ngata", "2026-09-30", "parliament"],
      ["aroha-ngata", "2026-09-30", "executive"],
      ["jane-smith", "2026-09-30", "parliament"],
      ["jane-smith", "2026-06-30", "parliament"],
    ]);
  });

  it("uses the latest version of a release, with its version, date and source", () => {
    const line = csv[4]!;
    expect(field(line, "accommodation_wellington_nzd")).toBe("5200.50");
    expect(field(line, "travel_nzd")).toBe("6500.00");
    expect(field(line, "total_nzd")).toBe("11700.50");
    expect(field(line, "reported_separately_nzd")).toBe("999.00");
    expect(field(line, "data_version")).toBe("2");
    expect(field(line, "published_on")).toBe("2026-12-09");
    expect(field(line, "source_url")).toBe("https://www.parliament.nz/q3v2.xlsx");
    expect(field(line, "page_url")).toBe(`${ORIGIN}/mps/jane-smith/2026-q3`);
    expect(field(line, "party")).toBe("Party As Printed");
  });

  it("carries the notes and explanation status the MP's table shows", () => {
    expect(rows[3]!.notes).toEqual(["Note 4: Late costs."]);
    expect(rows[0]!.state).toBe("answered");
    expect(rows[4]!.state).toBe("not_asked");
    // Nil while DIA paid: nothing to explain, and the note says why.
    expect(rows[1]!.state).toBeNull();
    expect(rows[1]!.notes).toContain("Nil here: costs were met by DIA while a minister.");
    expect(rows[2]!.state).toBe("not_asked");
  });

  it("carries the peer group, medians and flags of the compare page", () => {
    const line = csv[1]!;
    expect(field(line, "peer_group")).toBe("list MPs");
    expect(field(line, "accommodation_wellington_peer_median_nzd")).toBe("6100.00");
    expect(field(line, "travel_peer_median_nzd")).toBe("3500.00");
    expect(field(line, "total_peer_median_nzd")).toBe("12000.00");
    expect(field(line, "accommodation_other_peer_median_nzd")).toBe("");
    expect(field(line, "travel_over_2x_peer_median")).toBe("yes");
    expect(field(line, "accommodation_wellington_over_2x_peer_median")).toBe("no");
    expect(field(line, "accommodation_other_over_2x_peer_median")).toBe("");
    expect(header).not.toContain("total_over_2x_peer_median");
    // No comparison for a quarter without one.
    expect(field(csv[4]!, "peer_group")).toBe("");
  });

  it("keeps macrons", () => {
    expect(csv.some((l) => l.startsWith("Aroha Ngāta,"))).toBe(true);
  });

  it("chooses MPs, quarters and sources", () => {
    const pick = (qs: string) =>
      expenseRows(data, parsed(qs), ORIGIN).map(
        (r) => `${r.mp.slug} ${r.q.periodEnd} ${r.q.source}`,
      );
    expect(pick("mp=aroha-ngata&source=executive")).toEqual(["aroha-ngata 2026-09-30 executive"]);
    expect(pick("quarter=2026-q2,2027-q1")).toEqual([
      "jane-smith 2027-03-31 parliament",
      "jane-smith 2026-06-30 parliament",
    ]);
    expect(pick("mp=jane-smith&from=2026-q3")).toHaveLength(2);
    expect(pick("to=2026-q2")).toEqual(["jane-smith 2026-06-30 parliament"]);
  });
});

describe("columnRows", () => {
  it("has every column as published, and they add up to the groups", () => {
    const rows = columnRows(data, parsed("mp=jane-smith&quarter=2026-q3"), ORIGIN);
    expect(rows.map((r) => [r.column.name, r.column.amountCents])).toEqual([
      ["Wellington accommodation", 520050],
      ["Domestic travel", 250000],
      ["International travel", 400000],
      ["Total", 1170050],
      ["Inter-parliamentary travel", 99900],
    ]);
    const csv = toCsv(COLUMN_COLUMNS, rows);
    expect(csv).toContain(
      "Jane Smith,Party As Printed,2026-q3,2026-07-01,2026-09-30,Parliamentary Service,International travel,Travel,4000.00,2,2026-12-09",
    );
  });
});

describe("explanationItems", () => {
  const items = explanationItems(answered);

  it("lists what the office said, figure by figure, as the page does", () => {
    expect(items.map((i) => [i.item, i.figure, i.lineNo, i.amountCents])).toEqual([
      ["Expense", "Domestic travel", 1, 200000],
      ["Refund or adjustment", "Domestic travel", 2, -30000],
      ["Not described", "Domestic travel", undefined, 130000],
      ["Expense", "International travel", 1, 500000],
      ["Reason given", "Travel", undefined, undefined],
      ["Where they stayed", "Wellington accommodation", undefined, 600000],
      ["Family travel", undefined, undefined, undefined],
      ["Note for readers", undefined, undefined, undefined],
    ]);
  });

  it("accounts for each figure exactly: lines less refunds plus not described", () => {
    const sum = (figure: string) =>
      items.filter((i) => i.figure === figure).reduce((s, i) => s + (i.amountCents ?? 0), 0);
    expect(sum("Domestic travel")).toBe(300000);
    expect(sum("International travel")).toBe(500000);
    expect(sum("Wellington accommodation")).toBe(600000);
  });

  it("gives an office with no answer to show one row with its status", () => {
    expect(
      explanationItems(
        invitation("declined", [version({ kind: "declined", answer: { blocks: {} } })]),
      ),
    ).toEqual([{ item: null }]);
    expect(
      explanationItems(
        invitation("withdrawn", [
          version({
            withdrawnAt: "2027-05-05T00:00:00Z",
            withdrawnReason: "Named a third party.",
            answer: answered.versions[0]!.answer,
          }),
        ]),
      ),
    ).toEqual([{ item: null }]);
    expect(explanationItems(invitation("no_response"))).toEqual([{ item: null }]);
  });
});

describe("explanationRows", () => {
  it("writes the office's words safely, with the answer's version, date and address", () => {
    const csv = toCsv(EXPLANATION_COLUMNS, explanationRows(data, ALL, ORIGIN));
    expect(csv).toContain('"Flights to Kaitaia, for clinics",1,2027-05-03,Online form,');
    expect(csv).toContain("'=A cancelled flight");
    expect(csv).toContain(`${ORIGIN}/mps/jane-smith/2027-q1#answer-parliament`);
    expect(csv).toContain(
      "Jane Smith,Party As Printed,2027-q1,2027-01-01,2027-03-31,Answered,Expense,Domestic travel,3000.00,1,2000.00,Electorate or constituency work,6,,,Northland",
    );
  });

  it("only has offices that were asked", () => {
    expect(explanationRows(data, parsed("mp=aroha-ngata"), ORIGIN)).toEqual([]);
  });
});

describe("downloadHref and fileName", () => {
  it("builds readable addresses and names", () => {
    expect(downloadHref("expenses.csv")).toBe("/data/expenses.csv");
    expect(
      downloadHref("expenses.csv", { mps: ["jane-smith"], quarters: ["2026-q3", "2026-q4"] }),
    ).toBe("/data/expenses.csv?mp=jane-smith&quarter=2026-q3,2026-q4");
    expect(fileName("expenses", parsed("mp=jane-smith&quarter=2026-q3"))).toBe(
      "paid-by-you-expenses-jane-smith-2026-q3.csv",
    );
    expect(fileName("explanations", parsed("from=2027-q1"))).toBe(
      "paid-by-you-explanations-2027-q1-to-latest.csv",
    );
    expect(fileName("expenses", ALL)).toBe("paid-by-you-expenses.csv");
  });
});
