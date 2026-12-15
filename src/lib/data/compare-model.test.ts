import { describe, expect, it } from "vitest";
import type { InvitationView } from "@/lib/data/disclosure";
import { formatDollars } from "@/lib/format";
import {
  buildColumns,
  compareHref,
  flagWords,
  groupsFor,
  history,
  lineSummary,
  MAX_MPS,
  medianWords,
  parseCompare,
  quartersOf,
  stripMax,
  type ComparisonRow,
} from "./compare-model";
import { buildSpending, type ColumnRow, type MpRow, type ReleaseRow } from "./public-model";

const mp = (slug: string, electorate: string | null = null): MpRow => ({
  id: slug,
  slug,
  full_name: slug.toUpperCase(),
  party: "Party",
  electorate,
  profile_url: null,
  photo_url: null,
});

const release = (id: string, source: ReleaseRow["source"], start: string, end: string) =>
  ({
    id,
    source,
    period_start: start,
    period_end: end,
    version: 1,
    title: null,
    footnotes: {},
    xlsx_url: null,
    pdf_url: null,
    published_at: "2027-05-01T00:00:00Z",
  }) satisfies ReleaseRow;

const releases = [
  release("q4", "parliament", "2026-10-01", "2026-12-31"),
  release("q1", "parliament", "2027-01-01", "2027-03-31"),
  release("dia1", "executive", "2027-01-01", "2027-03-31"),
];

const columns: ColumnRow[] = [
  {
    id: 1,
    source: "parliament",
    key: "wgtn",
    comparison_group: "accommodation_wellington",
    name: "Wellington",
    in_total: true,
  },
  {
    id: 2,
    source: "parliament",
    key: "travel_domestic",
    comparison_group: "travel",
    name: "Domestic travel",
    in_total: true,
  },
  {
    id: 3,
    source: "parliament",
    key: "total",
    comparison_group: "total",
    name: "Total",
    in_total: false,
  },
  {
    id: 4,
    source: "executive",
    key: "travel_domestic",
    comparison_group: "travel",
    name: "Domestic travel",
    in_total: true,
  },
];

let lineId = 0;
const lines = (release_id: string, amounts: Record<number, number>) =>
  Object.entries(amounts).map(([column, cents]) => ({
    id: ++lineId,
    release_id,
    column_id: Number(column),
    amount_cents: cents,
    footnotes: [],
    reported_name: "x",
  }));

const spending = (ls: ReturnType<typeof lines>) =>
  buildSpending(
    releases,
    columns,
    ls,
    ls.map((l) => ({ expense_line_id: l.id, parliaments: [55], spans_election: false })),
  );

const row = (
  release_id: string,
  mp_id: string,
  comparison_group: ComparisonRow["comparison_group"],
  amount_cents: number,
  extra: Partial<ComparisonRow> = {},
): ComparisonRow => {
  const r = releases.find((x) => x.id === release_id)!;
  return {
    release_id,
    source: r.source,
    period_start: r.period_start,
    period_end: r.period_end,
    mp_id,
    comparison_group,
    amount_cents,
    peer_group: "electorate",
    peer_median_cents: 400000,
    peer_count: 68,
    flagged: false,
    ...extra,
  };
};

const ana = mp("ana", "Seat");
const ben = mp("ben");
const anaSpending = spending([
  ...lines("q4", { 1: 500000, 2: 300000, 3: 800000 }),
  ...lines("q1", { 1: 600000, 2: 1000000, 3: 1600000 }),
  ...lines("dia1", { 4: 250000 }),
]);
const benSpending = spending(lines("q1", { 1: 0, 2: 200000, 3: 200000 }));

const rows: ComparisonRow[] = [
  row("q4", "ana", "accommodation_wellington", 500000),
  row("q4", "ana", "travel", 300000),
  row("q4", "ana", "total", 800000),
  row("q1", "ana", "accommodation_wellington", 600000),
  row("q1", "ana", "travel", 1000000, { flagged: true }),
  row("q1", "ana", "total", 1600000),
  row("dia1", "ana", "travel", 250000, {
    peer_group: "minister",
    peer_count: 22,
    peer_median_cents: 300000,
  }),
  row("q1", "ben", "accommodation_wellington", 0, { peer_group: "list", peer_count: 6 }),
  row("q1", "ben", "travel", 200000, { peer_group: "list", peer_count: 6 }),
  row("q1", "ben", "total", 200000, { peer_group: "list", peer_count: 6 }),
];

const answered: InvitationView = {
  invitationId: "inv",
  mpId: "ana",
  round: {
    id: "r",
    source: "parliament",
    periodStart: "2027-01-01",
    periodEnd: "2027-03-31",
    invitedAt: "2027-04-20T00:00:00Z",
    deadlineAt: "2027-05-11T00:00:00Z",
    closesAt: null,
  },
  status: "answered",
  isOpen: true,
  blocks: [
    { group: "travel", officialCents: 1000000, outlier: true, outlierRule: "x" },
    { group: "accommodation_wellington", officialCents: 600000, outlier: false, outlierRule: null },
  ],
  info: [],
  adjustments: [],
  versions: [
    {
      id: 1,
      version: 1,
      kind: "answered",
      channel: "form",
      submittedAt: "2027-05-02T00:00:00Z",
      afterDeadline: false,
      withdrawnAt: null,
      withdrawnReason: null,
      answer: {
        blocks: {
          travel: {
            entries: [
              { amount_cents: 700000, purpose: "select_committee", detail: "Hearings in Nelson" },
              { amount_cents: 100000, purpose: "electorate" },
              { amount_cents: 50000, refund: true },
            ],
          },
          accommodation_wellington: { entries: [], arrangement: "rented" },
        },
      },
    },
  ],
};
const invited: InvitationView = { ...answered, mpId: "ben", status: "invited", versions: [] };

describe("parseCompare and compareHref", () => {
  it("keeps up to 4 distinct, well-formed slugs and a valid quarter", () => {
    expect(
      parseCompare({ mp: ["a", "b", "a", "BAD slug!", "c", "d", "e"], quarter: "2027-q1" }),
    ).toEqual({ slugs: ["a", "b", "c", "d"].slice(0, MAX_MPS), quarter: "2027-q1" });
    expect(parseCompare({ mp: "a,b", quarter: "2027-Q9" })).toEqual({
      slugs: ["a", "b"],
      quarter: null,
    });
    expect(parseCompare({})).toEqual({ slugs: [], quarter: null });
  });

  it("round-trips through the address", () => {
    const href = compareHref(["a", "b"], "2027-q1");
    expect(href).toBe("/compare?mp=a&mp=b&quarter=2027-q1");
    const params = Object.fromEntries(
      [...new URLSearchParams(href.split("?")[1]).entries()].reduce(
        (m, [k, v]) => m.set(k, [...(m.get(k) ?? []), v]),
        new Map<string, string[]>(),
      ),
    );
    expect(parseCompare(params)).toEqual({ slugs: ["a", "b"], quarter: "2027-q1" });
    expect(compareHref([])).toBe("/compare");
  });
});

describe("quartersOf", () => {
  it("lists Parliament quarters newest first", () => {
    expect(quartersOf(rows)).toEqual([
      { key: "2027-q1", label: "Jan–Mar 2027" },
      { key: "2026-q4", label: "Oct–Dec 2026" },
    ]);
  });
});

describe("buildColumns", () => {
  const cols = buildColumns(
    [
      { mp: ana, spending: anaSpending, invitations: [answered] },
      { mp: ben, spending: benSpending, invitations: [invited] },
    ],
    rows,
    "2027-q1",
  );

  it("keeps the order the MPs were chosen in, each against their own peer group", () => {
    expect(cols.map((c) => [c.mp.slug, c.peerGroup])).toEqual([
      ["ana", "electorate"],
      ["ben", "list"],
    ]);
  });

  it("takes figures, medians and flags from the comparison rows", () => {
    const travel = cols[0]!.bySource.parliament!.cells.travel!;
    expect(travel).toMatchObject({ amountCents: 1000000, medianCents: 400000, flagged: true });
    expect(cols[1]!.bySource.parliament!.cells.travel!.small).toBe(true);
  });

  it("shows the office's words beside each figure, net of refunds", () => {
    const said = cols[0]!.bySource.parliament!.said;
    expect(said.travel).toEqual({
      kind: "answered",
      describedCents: 750000,
      officialCents: 1000000,
      lines: ["Select committee: Hearings in Nelson", "Electorate or constituency work"],
    });
    expect(said.accommodation_wellington).toMatchObject({
      kind: "answered",
      describedCents: 600000,
      lines: ["Stayed in: Rented"],
    });
    expect(said.total).toMatchObject({
      kind: "answered",
      describedCents: 1350000,
      officialCents: 1600000,
    });
    expect(cols[0]!.bySource.parliament!.answerHref).toBe("/mps/ana/2027-q1#answer-parliament");
  });

  it("shows a status where there's no answer, and nothing for a nil figure", () => {
    const said = cols[1]!.bySource.parliament!.said;
    expect(said.travel).toEqual({ kind: "status", state: "invited", label: "Invited" });
    expect(said.accommodation_wellington).toEqual({ kind: "none" });
  });

  it("keeps DIA figures apart, compared with ministers, and never asked about", () => {
    const dia = cols[0]!.bySource.executive!;
    expect(dia.cells.travel!.peerGroup).toBe("minister");
    expect(dia.said.travel).toEqual({ kind: "status", state: "not_asked", label: "Not asked" });
    expect(groupsFor(cols, "executive")).toEqual(["travel"]);
    expect(groupsFor(cols, "parliament")).toEqual(["accommodation_wellington", "travel", "total"]);
  });
});

describe("history", () => {
  it("gives the MP's figure and peer median each quarter, oldest first", () => {
    expect(
      history(anaSpending, rows, "ana", "parliament", "travel").map((p) => [
        p.key,
        p.amountCents,
        p.medianCents,
      ]),
    ).toEqual([
      ["2026-q4", 300000, 400000],
      ["2027-q1", 1000000, 400000],
    ]);
  });
});

describe("words", () => {
  const cell = {
    amountCents: 1420000,
    medianCents: 610000,
    peerCount: 68,
    peerGroup: "electorate" as const,
    flagged: true,
    small: false,
  };

  it("states the arithmetic and nothing more", () => {
    expect(medianWords(cell, formatDollars)).toBe("Median of 68 electorate MPs: $6,100");
    expect(flagWords(cell, formatDollars)).toBe(
      "$14,200 is more than twice the median for electorate MPs this quarter ($6,100).",
    );
    const words = `${medianWords(cell, formatDollars)} ${flagWords(cell, formatDollars)}`;
    expect(words).not.toMatch(/outlier|excess|unusual|high spend|suspicious|question/i);
  });

  it("says when nobody in the group had a figure", () => {
    expect(medianWords({ ...cell, medianCents: null, peerCount: 0 }, formatDollars)).toBe(
      "No electorate MPs had a figure above zero",
    );
  });

  it("summarises an answer line in a few words", () => {
    expect(lineSummary({ amount_cents: 1, purpose: "party", regions: "Auckland" })).toBe(
      "Party work in Parliament (such as caucus): Auckland",
    );
    expect(
      lineSummary({ amount_cents: 1, purpose: "other", detail: "x".repeat(200) }),
    ).toHaveLength(90);
  });

  it("scales strips to twice the largest median", () => {
    expect(stripMax([cell, undefined])).toBe(1420000);
    expect(stripMax([{ ...cell, amountCents: 1 }])).toBe(1220000);
  });
});
