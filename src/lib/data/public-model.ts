/**
 * Shapes the public pages use, built from database rows by pure functions so they can be
 * tested without a database. Fetching lives in public-data.ts.
 */
import type { ExpenseGroup, ExpenseSource } from "@/lib/data/expense-columns";

export type MpRow = {
  id: string;
  slug: string;
  full_name: string;
  party: string | null;
  electorate: string | null;
  profile_url: string | null;
  photo_url: string | null;
};

export type TermRow = {
  mp_id: string;
  parliament_no: number;
  party: string | null;
  electorate: string | null;
  started_on: string;
  ended_on: string | null;
  effective_end: string | null;
  reason_for_leaving: string | null;
  status: string;
};

export type DirectoryEntry = MpRow & {
  current: boolean;
  lastParliament: number | null;
  leftOn: string | null;
  leftReason: string | null;
};

/** The current Parliament is the newest one with any term. */
export function currentParliament(terms: TermRow[]): number | null {
  return terms.reduce<number | null>((max, t) => Math.max(max ?? 0, t.parliament_no), null);
}

/**
 * Current MPs hold an open term in the newest Parliament; everyone else with a term is a
 * former MP, with when and why they left.
 */
export function buildDirectory(mps: MpRow[], terms: TermRow[]): DirectoryEntry[] {
  const latest = currentParliament(terms);
  const byMp = new Map<string, TermRow[]>();
  for (const t of terms) byMp.set(t.mp_id, [...(byMp.get(t.mp_id) ?? []), t]);
  return mps
    .filter((m) => byMp.has(m.id))
    .map((m) => {
      const own = byMp.get(m.id)!.sort((a, b) => a.started_on.localeCompare(b.started_on));
      const last = own.at(-1)!;
      const current = own.some(
        (t) => t.parliament_no === latest && t.ended_on === null && t.status !== "ended",
      );
      return {
        ...m,
        current,
        lastParliament: last.parliament_no,
        leftOn: current ? null : (last.ended_on ?? last.effective_end),
        leftReason: current ? null : last.reason_for_leaving,
      };
    })
    .sort((a, b) => sortName(a.full_name).localeCompare(sortName(b.full_name)));
}

/** Sort by surname: the last word of "Shane Jones", or "van Velden" kept together. */
export function sortName(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  let i = words.length - 1;
  while (i > 1 && /^(van|von|de|der|den|du|te)$/i.test(words[i - 1]!)) i--;
  return `${words.slice(i).join(" ")} ${words.slice(0, i).join(" ")}`
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export type ReleaseRow = {
  id: string;
  source: ExpenseSource;
  period_start: string;
  period_end: string;
  version: number;
  title: string | null;
  footnotes: Record<string, string>;
  xlsx_url: string | null;
  pdf_url: string | null;
  published_at: string | null;
};

export type ColumnRow = {
  id: number;
  source: ExpenseSource;
  key: string;
  comparison_group: ExpenseGroup;
  name: string;
  in_total: boolean;
};

export type LineRow = {
  id: number;
  release_id: string;
  column_id: number;
  amount_cents: number;
  footnotes: string[];
  reported_name: string;
};

export type LineParliamentRow = {
  expense_line_id: number;
  parliaments: number[] | null;
  spans_election: boolean;
};

export type QuarterFigures = {
  releaseId: string;
  source: ExpenseSource;
  periodStart: string;
  periodEnd: string;
  version: number;
  xlsxUrl: string | null;
  pdfUrl: string | null;
  /** Sums by comparison group. "total" is the file's own total column. */
  groups: Partial<Record<ExpenseGroup, number>>;
  /** Every column as published, in the file's order. */
  columns: { name: string; group: ExpenseGroup; amountCents: number }[];
  footnotes: { mark: string; text: string | null }[];
  parliaments: number[];
  spansElection: boolean;
  /** No term overlaps the quarter: costs processed after the MP left. */
  afterLeaving: boolean;
};

/** Shown wherever a quarter has a figure below zero. Plain fact, no judgement. */
export const NEGATIVE_FIGURE_NOTE =
  "A figure below zero is a refund or adjustment, as published by the source.";

/** Whether any of a quarter's figures, by group or by column, is below zero. */
export function hasNegative(q: Pick<QuarterFigures, "groups" | "columns">): boolean {
  return (
    Object.values(q.groups).some((c) => (c ?? 0) < 0) || q.columns.some((c) => c.amountCents < 0)
  );
}

/**
 * One entry per source and quarter, newest first. Only the latest published version of a
 * release counts; older versions are corrections that were replaced.
 */
export function buildSpending(
  releases: ReleaseRow[],
  columns: ColumnRow[],
  lines: LineRow[],
  lineParliaments: LineParliamentRow[],
): QuarterFigures[] {
  const published = releases.filter((r) => r.published_at);
  const latest = new Map<string, ReleaseRow>();
  for (const r of published) {
    const k = `${r.source}|${r.period_start}|${r.period_end}`;
    if ((latest.get(k)?.version ?? 0) < r.version) latest.set(k, r);
  }
  const keep = new Map([...latest.values()].map((r) => [r.id, r]));
  const colById = new Map(columns.map((c) => [c.id, c]));
  const parlById = new Map(lineParliaments.map((p) => [p.expense_line_id, p]));

  const out = new Map<string, QuarterFigures>();
  for (const line of lines.sort((a, b) => a.id - b.id)) {
    const r = keep.get(line.release_id);
    const col = colById.get(line.column_id);
    if (!r || !col) continue;
    let q = out.get(r.id);
    if (!q) {
      const p = parlById.get(line.id);
      q = {
        releaseId: r.id,
        source: r.source,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        version: r.version,
        xlsxUrl: r.xlsx_url,
        pdfUrl: r.pdf_url,
        groups: {},
        columns: [],
        footnotes: [],
        parliaments: p?.parliaments ?? [],
        spansElection: p?.spans_election ?? false,
        afterLeaving: !p?.parliaments?.length,
      };
      out.set(r.id, q);
    }
    q.groups[col.comparison_group] = (q.groups[col.comparison_group] ?? 0) + line.amount_cents;
    q.columns.push({ name: col.name, group: col.comparison_group, amountCents: line.amount_cents });
    for (const mark of line.footnotes) {
      if (!q.footnotes.some((f) => f.mark === mark)) {
        q.footnotes.push({ mark, text: r.footnotes?.[mark] ?? null });
      }
    }
  }
  return [...out.values()].sort(
    (a, b) => b.periodStart.localeCompare(a.periodStart) || a.source.localeCompare(b.source),
  );
}

/** A quarter of zeros in Parliament's file while DIA has figures: the MP was a minister. */
export function coveredByDia(q: QuarterFigures, all: QuarterFigures[]): boolean {
  if (q.source !== "parliament" || (q.groups.total ?? 0) !== 0) return false;
  return all.some(
    (o) =>
      o.source === "executive" &&
      o.periodStart <= q.periodEnd &&
      o.periodEnd >= q.periodStart &&
      Object.values(o.groups).some((v) => (v ?? 0) !== 0),
  );
}

/** First quarter MPs are asked about: the 55th Parliament's first full quarter (ADR-004). */
export const FIRST_ROUND = "2027-01-01";
export const FIRST_ROUND_END = "2027-03-31";

/** A quarter's address on an MP's page: the calendar quarter it ends in, "2026-q3". */
export function quarterKey(periodEnd: string): string {
  const [y, m] = periodEnd.split("-").map(Number);
  return `${y}-q${Math.ceil(m! / 3)}`;
}

/** The quarters of one MP's spending that a key names, one per source. */
export function quarterByKey(spending: QuarterFigures[], key: string): QuarterFigures[] {
  if (!/^\d{4}-q[1-4]$/.test(key)) return [];
  return spending.filter((q) => quarterKey(q.periodEnd) === key);
}

/** Every quarter from a source is nil, so the page can say so in one line. */
export function allNil(quarters: QuarterFigures[]): boolean {
  return quarters.length > 0 && quarters.every((q) => (q.groups.total ?? 0) === 0);
}

/** The newest quarter the MP has figures for, one entry per source. */
export function latestQuarter(spending: QuarterFigures[]): QuarterFigures[] {
  if (!spending.length) return [];
  const key = spending
    .map((q) => quarterKey(q.periodEnd))
    .sort()
    .at(-1)!;
  return quarterByKey(spending, key);
}
