import { describe, expect, it } from "vitest";
import {
  hasNegative,
  buildDirectory,
  buildSpending,
  allNil,
  coveredByDia,
  ministerDuring,
  latestQuarter,
  quarterByKey,
  quarterKey,
  sortName,
  type ColumnRow,
  type QuarterFigures,
  type ReleaseRow,
  type TermRow,
} from "./public-model";

const term = (
  mp_id: string,
  parliament_no: number,
  ended_on: string | null,
  extra: Partial<TermRow> = {},
): TermRow => ({
  mp_id,
  parliament_no,
  party: null,
  electorate: null,
  started_on: parliament_no === 55 ? "2026-11-07" : "2023-10-14",
  ended_on,
  effective_end: ended_on,
  reason_for_leaving: ended_on ? "Retired" : null,
  status: ended_on ? "ended" : "sworn_in",
  ...extra,
});
const mp = (id: string, full_name: string) => ({
  id,
  slug: id,
  full_name,
  party: null,
  electorate: null,
  profile_url: null,
  photo_url: null,
});

describe("buildDirectory", () => {
  it("splits current and former MPs and sorts by surname", () => {
    const list = buildDirectory(
      [
        mp("a", "Brooke van Velden"),
        mp("b", "Shane Jones"),
        mp("c", "Grant Robertson"),
        mp("x", "No Terms"),
      ],
      [
        term("a", 54, null, { effective_end: "2026-11-06" }),
        term("a", 55, null),
        term("b", 55, null),
        term("c", 54, "2025-03-31"),
      ],
    );
    expect(list.map((m) => [m.full_name, m.current])).toEqual([
      ["Shane Jones", true],
      ["Grant Robertson", false],
      ["Brooke van Velden", true],
    ]);
    expect(list[1]!.leftOn).toBe("2025-03-31");
  });

  it("sorts names without macrons getting in the way", () => {
    expect(sortName("Tākuta Ferris")).toBe("ferris takuta");
  });
});

describe("buildSpending", () => {
  const releases: ReleaseRow[] = [
    {
      id: "r1",
      source: "parliament",
      period_start: "2026-07-01",
      period_end: "2026-09-30",
      version: 1,
      title: null,
      footnotes: { "4": "Late costs." },
      xlsx_url: "u",
      pdf_url: null,
      published_at: "2026-12-01",
    },
    {
      id: "r2",
      source: "parliament",
      period_start: "2026-07-01",
      period_end: "2026-09-30",
      version: 2,
      title: null,
      footnotes: {},
      xlsx_url: "u",
      pdf_url: null,
      published_at: "2026-12-02",
    },
    {
      id: "r3",
      source: "executive",
      period_start: "2026-07-01",
      period_end: "2026-09-30",
      version: 1,
      title: null,
      footnotes: {},
      xlsx_url: "u",
      pdf_url: null,
      published_at: "2026-12-01",
    },
    {
      id: "r4",
      source: "parliament",
      period_start: "2026-04-01",
      period_end: "2026-06-30",
      version: 1,
      title: null,
      footnotes: {},
      xlsx_url: "u",
      pdf_url: null,
      published_at: null,
    },
  ];
  const columns: ColumnRow[] = [
    {
      id: 1,
      source: "parliament",
      key: "travel_domestic",
      comparison_group: "travel",
      name: "Domestic travel",
      in_total: true,
    },
    {
      id: 2,
      source: "parliament",
      key: "grand_total",
      comparison_group: "total",
      name: "Grand total",
      in_total: false,
    },
    {
      id: 3,
      source: "executive",
      key: "domestic_air",
      comparison_group: "travel",
      name: "Domestic air travel",
      in_total: true,
    },
  ];
  const lines = [
    {
      id: 1,
      release_id: "r1",
      column_id: 1,
      amount_cents: 100,
      footnotes: ["4"],
      reported_name: "x",
    },
    { id: 2, release_id: "r2", column_id: 1, amount_cents: 0, footnotes: [], reported_name: "x" },
    { id: 3, release_id: "r2", column_id: 2, amount_cents: 0, footnotes: [], reported_name: "x" },
    {
      id: 4,
      release_id: "r3",
      column_id: 3,
      amount_cents: 5000,
      footnotes: [],
      reported_name: "x",
    },
    { id: 5, release_id: "r4", column_id: 1, amount_cents: 999, footnotes: [], reported_name: "x" },
  ];
  const parl = [
    { expense_line_id: 2, parliaments: [54, 55], spans_election: true },
    { expense_line_id: 4, parliaments: null, spans_election: false },
  ];
  const result = buildSpending(releases, columns, lines, parl);

  it("uses only the latest published version, and never unpublished releases", () => {
    expect(result.map((q) => q.releaseId)).toEqual(["r3", "r2"]);
  });

  it("keeps sources apart and labels election and after-leaving quarters", () => {
    const p = result.find((q) => q.source === "parliament")!;
    expect(p.spansElection).toBe(true);
    expect(p.parliaments).toEqual([54, 55]);
    expect(result.find((q) => q.source === "executive")!.afterLeaving).toBe(true);
  });

  it("explains a nil parliamentary quarter when DIA paid", () => {
    const p = result.find((q) => q.source === "parliament")!;
    expect(coveredByDia(p, result)).toBe(true);
  });
});

describe("ministerDuring", () => {
  const q = (source: QuarterFigures["source"], start: string, end: string, total: number) =>
    ({ source, periodStart: start, periodEnd: end, groups: { total } }) as QuarterFigures;
  const left = q("parliament", "2027-01-01", "2027-03-31", 900000);

  it("is true for a Parliament quarter with DIA figures that aren't nil", () => {
    expect(ministerDuring(left, [left, q("executive", "2027-01-01", "2027-03-31", 1)])).toBe(true);
  });

  it("is false with nil DIA figures, DIA figures for another quarter, or for DIA itself", () => {
    const dia = q("executive", "2026-10-01", "2026-12-31", 500);
    expect(ministerDuring(left, [left, q("executive", "2027-01-01", "2027-03-31", 0)])).toBe(false);
    expect(ministerDuring(left, [left, dia])).toBe(false);
    expect(ministerDuring(dia, [dia])).toBe(false);
  });
});

describe("quarters on the page", () => {
  const q = (source: QuarterFigures["source"], start: string, end: string, total: number) =>
    ({ source, periodStart: start, periodEnd: end, groups: { total } }) as QuarterFigures;
  const spending = [
    q("executive", "2026-07-01", "2026-09-30", 4346000),
    q("parliament", "2026-07-01", "2026-09-30", 0),
    q("parliament", "2026-04-01", "2026-06-30", 0),
    q("executive", "2023-11-27", "2023-12-31", 120000),
  ];

  it("names a quarter by the calendar quarter it ends in, partial quarters too", () => {
    expect(quarterKey("2026-09-30")).toBe("2026-q3");
    expect(quarterKey("2023-12-31")).toBe("2023-q4");
    expect(quarterByKey(spending, "2023-q4")).toHaveLength(1);
    expect(quarterByKey(spending, "2023-Q4")).toEqual([]);
    expect(quarterByKey(spending, "../x")).toEqual([]);
  });

  it("finds the latest quarter across sources", () => {
    expect(latestQuarter(spending).map((x) => x.source)).toEqual(["executive", "parliament"]);
    expect(latestQuarter([])).toEqual([]);
  });

  it("spots a source that is nil every quarter", () => {
    expect(allNil(spending.filter((x) => x.source === "parliament"))).toBe(true);
    expect(allNil(spending.filter((x) => x.source === "executive"))).toBe(false);
    expect(allNil([])).toBe(false);
  });
});

describe("hasNegative", () => {
  it("spots a refund or adjustment in a group or a column", () => {
    expect(hasNegative({ groups: { travel: 100 }, columns: [] })).toBe(false);
    expect(hasNegative({ groups: { accommodation_wellington: -1980000 }, columns: [] })).toBe(true);
    expect(
      hasNegative({
        groups: { reported_separately: 0 },
        columns: [{ name: "Inter-parliamentary", group: "reported_separately", amountCents: -5 }],
      }),
    ).toBe(true);
  });
});
