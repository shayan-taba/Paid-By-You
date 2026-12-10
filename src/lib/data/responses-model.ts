/**
 * Who answered a round, worked out from each invitation's status (ADR-006). Pure, so it's
 * tested without a database. Counts only, never a ranking: rows stay in name order and
 * parties in alphabetical order.
 */
import type { Status } from "@/lib/data/disclosure";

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

export function sortByName(rows: ResponseRow[]): ResponseRow[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name, "en-NZ"));
}
