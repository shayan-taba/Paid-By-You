/**
 * The compare page (charter P2 and J2, ADR-019): each chosen MP's figures for one quarter,
 * beside the median for comparable MPs, with the office's explanation beside each figure.
 *
 * Medians, group sizes and flags come from the database's figure_comparisons view, so they
 * are the same numbers the invitation step uses. The figures themselves come from the same
 * QuarterFigures the MP pages and downloads use. Pure functions, tested without a database.
 */
import { STATES, type DisclosureState } from "@/components/disclosure/identity";
import { currentAnswer } from "@/components/disclosure/remainderTotal";
import type { InvitationView } from "@/lib/data/disclosure";
import { GROUP_NAMES, type ExpenseGroup, type ExpenseSource } from "@/lib/data/expense-columns";
import {
  explanationState,
  invitationFor,
  quarterKey,
  type MpRow,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatPeriod } from "@/lib/format";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  PURPOSES,
  remainders,
  type Entry,
} from "@/lib/validation/answer";

/** How many MPs fit side by side, phones included. */
export const MAX_MPS = 4;

/** A peer group needs this many MPs with a figure above zero before a flag is raised. */
export const MIN_PEERS = 10;

export const COMPARED_GROUPS = [
  "accommodation_wellington",
  "accommodation_other",
  "travel",
  "total",
] as const satisfies readonly ExpenseGroup[];
export type ComparedGroup = (typeof COMPARED_GROUPS)[number];

export type PeerGroup = "electorate" | "list" | "minister";

export const PEER_NAMES: Record<PeerGroup, string> = {
  electorate: "electorate MPs",
  list: "list MPs",
  minister: "ministers",
};

/** The words on a flag. A fact about the arithmetic, never a judgement (ADR-010). */
export const FLAG_LABEL = "Over 2× the peer median";
export const FLAG_NOTE = "This is a comparison, not a finding that anything is wrong.";

/** One row of the figure_comparisons view. */
export type ComparisonRow = {
  release_id: string;
  source: ExpenseSource;
  period_start: string;
  period_end: string;
  mp_id: string;
  comparison_group: ExpenseGroup;
  amount_cents: number;
  peer_group: PeerGroup;
  peer_median_cents: number | null;
  peer_count: number;
  flagged: boolean;
};

export type CompareMp = { mp: MpRow; spending: QuarterFigures[]; invitations: InvitationView[] };

/** Chosen MPs and quarter from the address: `?mp=a&mp=b&quarter=2027-q1`. */
export function parseCompare(params: Record<string, string | string[] | undefined>): {
  slugs: string[];
  quarter: string | null;
} {
  const raw = params.mp;
  const list = (Array.isArray(raw) ? raw : raw ? [raw] : [])
    .flatMap((s) => s.split(","))
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9-]{1,80}$/.test(s));
  const q = Array.isArray(params.quarter) ? params.quarter[0] : params.quarter;
  return {
    slugs: [...new Set(list)].slice(0, MAX_MPS),
    quarter: q && /^\d{4}-q[1-4]$/.test(q) ? q : null,
  };
}

/** The address for a set of MPs and a quarter. No quarter means the latest. */
export function compareHref(slugs: string[], quarter?: string | null): string {
  const p = new URLSearchParams();
  for (const s of slugs) p.append("mp", s);
  if (quarter) p.set("quarter", quarter);
  const qs = p.toString();
  return qs ? `/compare?${qs}` : "/compare";
}

/** Every quarter with published Parliament figures, newest first, as keys and labels. */
export function quartersOf(rows: ComparisonRow[]): { key: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const r of rows) {
    if (r.source !== "parliament") continue;
    const key = quarterKey(r.period_end);
    if (!seen.has(key)) seen.set(key, formatPeriod(r.period_start, r.period_end));
  }
  return [...seen].sort((a, b) => b[0].localeCompare(a[0])).map(([key, label]) => ({ key, label }));
}

export type Cell = {
  amountCents: number;
  medianCents: number | null;
  peerCount: number;
  peerGroup: PeerGroup;
  flagged: boolean;
  /** Too few MPs with a figure for the median to mean much, so never flagged. */
  small: boolean;
};

/** What the office said about one figure. */
export type Said =
  | { kind: "answered"; describedCents: number; officialCents: number; lines: string[] }
  | { kind: "status"; state: DisclosureState; label: string }
  | { kind: "none" };

export type MpQuarter = {
  q: QuarterFigures;
  cells: Partial<Record<ComparedGroup, Cell>>;
  said: Partial<Record<ComparedGroup, Said>>;
  /** Where the office's full answer is, when there is one. */
  answerHref: string | null;
};

export type CompareColumn = {
  mp: MpRow;
  /** The seat the MP held that quarter, as the comparison uses it. */
  peerGroup: PeerGroup | null;
  bySource: Partial<Record<ExpenseSource, MpQuarter>>;
};

export type HistoryPoint = {
  key: string;
  label: string;
  amountCents: number;
  medianCents: number | null;
  spansElection: boolean;
};

const key = (r: Pick<ComparisonRow, "release_id" | "mp_id" | "comparison_group">) =>
  `${r.release_id}|${r.mp_id}|${r.comparison_group}`;

export function indexRows(rows: ComparisonRow[]) {
  return new Map(rows.map((r) => [key(r), r]));
}

function cellFor(row: ComparisonRow | undefined): Cell | undefined {
  if (!row) return undefined;
  return {
    amountCents: Number(row.amount_cents),
    medianCents: row.peer_median_cents == null ? null : Number(row.peer_median_cents),
    peerCount: row.peer_count,
    peerGroup: row.peer_group,
    flagged: row.flagged,
    small: row.peer_count < MIN_PEERS,
  };
}

const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** One answer line in a few words: "Select committee: hearings in Nelson". */
export function lineSummary(e: Entry): string {
  if (e.refund) return short(`Refund${e.detail ? `: ${e.detail}` : ""}`);
  const what = e.purpose ? PURPOSES[e.purpose] : "Other";
  const more = e.detail || e.regions;
  return short(more ? `${what}: ${more}` : what);
}

/** What the office said about each compared figure in one quarter. */
export function saidFor(
  q: QuarterFigures,
  all: QuarterFigures[],
  invitations: InvitationView[],
): Partial<Record<ComparedGroup, Said>> {
  const out: Partial<Record<ComparedGroup, Said>> = {};
  const state = explanationState(q, invitations);
  const inv = invitationFor(q, invitations);
  const answer = inv ? currentAnswer(inv) : undefined;
  const r = answer && inv ? remainders(inv.blocks, answer.answer) : null;
  for (const g of COMPARED_GROUPS) {
    const figure = q.groups[g] ?? 0;
    if (figure <= 0 || state === null) {
      out[g] = { kind: "none" };
    } else if (g === "total" && r && inv) {
      const official = inv.blocks.reduce((s, b) => s + Math.max(b.officialCents, 0), 0);
      const notDescribed = Object.values(r).reduce((s, x) => s + x.notDescribed, 0);
      out[g] = {
        kind: "answered",
        describedCents: Math.max(official - notDescribed, 0),
        officialCents: official,
        lines: [],
      };
    } else if (r && answer && r[g]) {
      const block = answer.answer.blocks[g];
      const lines =
        g === ARRANGEMENT_ONLY && block?.arrangement
          ? [`Stayed in: ${ARRANGEMENTS[block.arrangement]}`]
          : (block?.entries ?? []).filter((e) => !e.refund).map(lineSummary);
      out[g] = {
        kind: "answered",
        describedCents: Math.max(figure - r[g].notDescribed, 0),
        officialCents: figure,
        lines: lines.slice(0, 2),
      };
    } else {
      const s = state === "answered" || state === "answered_late" ? "not_asked" : state;
      out[g] = { kind: "status", state: s, label: STATES[s].label };
    }
  }
  return out;
}

/** The chosen MPs for one quarter, each against their own peer group. */
export function buildColumns(
  chosen: CompareMp[],
  rows: ComparisonRow[],
  quarter: string,
): CompareColumn[] {
  const index = indexRows(rows);
  return chosen.map(({ mp, spending, invitations }) => {
    const bySource: CompareColumn["bySource"] = {};
    let peerGroup: PeerGroup | null = null;
    for (const q of spending.filter((s) => quarterKey(s.periodEnd) === quarter)) {
      const cells: MpQuarter["cells"] = {};
      for (const g of COMPARED_GROUPS) {
        const c = cellFor(
          index.get(key({ release_id: q.releaseId, mp_id: mp.id, comparison_group: g })),
        );
        if (c) cells[g] = c;
      }
      if (q.source === "parliament") {
        peerGroup = Object.values(cells)[0]?.peerGroup ?? null;
      }
      const inv = invitationFor(q, invitations);
      bySource[q.source] = {
        q,
        cells,
        said: saidFor(q, spending, invitations),
        answerHref:
          inv && currentAnswer(inv)
            ? `/mps/${mp.slug}/${quarterKey(q.periodEnd)}#answer-${q.source}`
            : null,
      };
    }
    return { mp, peerGroup, bySource };
  });
}

/** One MP's figure and peer median for a category, every quarter, oldest first. */
export function history(
  spending: QuarterFigures[],
  rows: ComparisonRow[],
  mpId: string,
  source: ExpenseSource,
  group: ComparedGroup,
): HistoryPoint[] {
  const index = indexRows(rows);
  return spending
    .filter((q) => q.source === source)
    .map((q) => {
      const row = index.get(key({ release_id: q.releaseId, mp_id: mpId, comparison_group: group }));
      return {
        key: quarterKey(q.periodEnd),
        label: formatPeriod(q.periodStart, q.periodEnd),
        amountCents: q.groups[group] ?? 0,
        medianCents: row?.peer_median_cents == null ? null : Number(row.peer_median_cents),
        spansElection: q.spansElection,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** The groups shown for a source: DIA has no Wellington accommodation split to compare. */
export function groupsFor(columns: CompareColumn[], source: ExpenseSource): ComparedGroup[] {
  return COMPARED_GROUPS.filter((g) =>
    columns.some((c) => c.bySource[source]?.cells[g] !== undefined),
  );
}

export const groupName = (g: ComparedGroup) => GROUP_NAMES[g];

/** "Median of 68 electorate MPs: $6,100", or why there isn't one. */
export function medianWords(cell: Cell, format: (c: number) => string): string {
  if (cell.medianCents == null || cell.peerCount === 0) {
    return `No ${PEER_NAMES[cell.peerGroup]} had a figure above zero`;
  }
  const n = cell.peerCount;
  return `Median of ${n} ${n === 1 ? PEER_NAMES[cell.peerGroup].replace(/s$/, "") : PEER_NAMES[cell.peerGroup]}: ${format(cell.medianCents)}`;
}

/** The flag in a sentence, with both numbers, for screen readers and the flag's tooltip. */
export function flagWords(cell: Cell, format: (c: number) => string): string {
  return `${format(cell.amountCents)} is more than twice the median for ${PEER_NAMES[cell.peerGroup]} this quarter (${format(cell.medianCents ?? 0)}).`;
}

/** Scale for the strips: the largest figure, median or twice-median among the chosen MPs. */
export function stripMax(cells: (Cell | undefined)[]): number {
  let max = 0;
  for (const c of cells) {
    if (!c) continue;
    max = Math.max(max, c.amountCents, (c.medianCents ?? 0) * 2);
  }
  return max;
}
