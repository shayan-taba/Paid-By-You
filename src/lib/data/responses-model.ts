/**
 * Who answered a round, worked out from each invitation's status (ADR-006). Pure, so it's
 * tested without a database. Counts only, never a ranking: rows default to surname order
 * (readers can sort by a column), and parties are in alphabetical order.
 */
import type { Status } from "@/lib/data/disclosure";
import { sortName } from "@/lib/data/public-model";

export type ResponseRow = {
  invitationId: string;
  mpId: string;
  slug: string;
  name: string;
  party: string | null;
  electorate: string | null;
  status: Status;
  answeredAt: string | null;
};

export type Counts = Record<Status, number> & { total: number; responded: number };

const empty = (): Counts => ({
  invited: 0,
  answered: 0,
  answered_late: 0,
  declined: 0,
  no_response: 0,
  withdrawn: 0,
  withdrawn_by_site: 0,
  total: 0,
  responded: 0,
});

/** "Responded" is any answer that still stands, on time or late. */
export const RESPONDED: Status[] = ["answered", "answered_late"];

export function countStatuses(rows: Pick<ResponseRow, "status">[]): Counts {
  const c = empty();
  for (const r of rows) {
    c[r.status] += 1;
    c.total += 1;
    if (RESPONDED.includes(r.status)) c.responded += 1;
  }
  return c;
}

export function byParty(
  rows: ResponseRow[],
  partyName: (p: string | null) => string,
): { party: string; counts: Counts }[] {
  const groups = new Map<string, ResponseRow[]>();
  for (const r of rows) {
    const key = partyName(r.party);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en-NZ"))
    .map(([party, list]) => ({ party, counts: countStatuses(list) }));
}

/** Surname A–Z, the default order (no ranking). */
export function sortByName(rows: ResponseRow[]): ResponseRow[] {
  return [...rows].sort((a, b) => sortName(a.name).localeCompare(sortName(b.name), "en-NZ"));
}

export const SORT_KEYS = ["mp", "party", "status"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";

/** A fixed, plain order for statuses: answers first, then declined, then no answer. */
export const STATUS_ORDER: Status[] = [
  "answered",
  "answered_late",
  "declined",
  "no_response",
  "withdrawn",
  "withdrawn_by_site",
  "invited",
];

/** Reads ?sort= and ?dir= safely: anything unknown falls back to surname A–Z. */
export function readSort(sort: unknown, dir: unknown): { key: SortKey; dir: SortDir } {
  const key = SORT_KEYS.includes(sort as SortKey) ? (sort as SortKey) : "mp";
  return { key, dir: dir === "desc" ? "desc" : "asc" };
}

/** Sorts by one column, then by surname, so ties are always in the same order. */
export function sortRows(
  rows: ResponseRow[],
  key: SortKey,
  dir: SortDir,
  partyName: (p: string | null) => string,
): ResponseRow[] {
  const byName = (a: ResponseRow, b: ResponseRow) =>
    sortName(a.name).localeCompare(sortName(b.name), "en-NZ");
  const primary = (a: ResponseRow, b: ResponseRow): number => {
    if (key === "party") return partyName(a.party).localeCompare(partyName(b.party), "en-NZ");
    if (key === "status") return STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
    return byName(a, b);
  };
  const sign = dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => sign * primary(a, b) || byName(a, b));
}
