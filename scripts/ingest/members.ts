/**
 * Parser for the Parliamentary Service "Members of Parliament - Member Terms" CSV on
 * data.govt.nz (CC BY 4.0). One row per term; MemberID is stable across terms (ADR-013).
 * Pure functions only, so they can be unit-tested without a file.
 */
import { listedName, normaliseName, toFirstLast } from "../../src/lib/data/names";

export { toFirstLast };

export type TermRow = {
  memberId: string;
  name: string; // "Surname, Given names", no titles
  nameInFile: string; // exactly as printed
  parliament: number;
  party: string | null;
  electedOn: string; // ISO date
  method: string | null;
  vacatedOn: string | null; // ISO date; null while sitting
  reasonForLeaving: string | null;
  electorate: string | null; // null for list MPs
};

export type Member = {
  memberId: string;
  fullName: string; // "First Last", no titles
  nameAsListed: string; // "Surname, Given names", no titles (the file has "Hon Shane JONES")
  party: string | null; // from the latest term
  electorate: string | null; // from the latest term
  terms: TermRow[];
};

/** Minimal RFC 4180 CSV parser: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

/** Accepts ISO dates (with or without time) and day/month/year. Returns YYYY-MM-DD or null. */
export function parseDate(raw: string | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  throw new Error(`Unrecognised date: ${JSON.stringify(raw)}`);
}

const COLUMNS = {
  memberId: "memberid",
  name: "name",
  parliament: "parliament",
  party: "party",
  electedOn: "date_elected",
  method: "method_of_election",
  vacatedOn: "date_vacated",
  reasonForLeaving: "reason_for_leaving",
  electorate: "electorate_list",
} as const;

export function parseTerms(text: string): TermRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error("Empty file");
  const index = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, label]) => {
      const i = header.findIndex((h) => h.trim().toLowerCase().replace(/\s+/g, "_") === label);
      if (i === -1) throw new Error(`Missing column ${label}`);
      return [key, i];
    }),
  ) as Record<keyof typeof COLUMNS, number>;
  const cell = (r: string[], k: keyof typeof COLUMNS) => (r[index[k]] ?? "").trim() || null;

  return rows.map((r, n) => {
    const memberId = cell(r, "memberId");
    const name = cell(r, "name");
    const parliament = Number(cell(r, "parliament"));
    const electedOn = parseDate(cell(r, "electedOn") ?? "");
    if (!memberId || !name || !Number.isInteger(parliament) || !electedOn) {
      throw new Error(`Row ${n + 2}: missing MemberID, Name, Parliament or Date_Elected`);
    }
    const electorate = cell(r, "electorate");
    return {
      memberId,
      name: listedName(name),
      nameInFile: name,
      parliament,
      party: cell(r, "party"),
      electedOn,
      method: cell(r, "method"),
      vacatedOn: parseDate(cell(r, "vacatedOn") ?? ""),
      reasonForLeaving: cell(r, "reasonForLeaving"),
      electorate: electorate && !/^list$/i.test(electorate) ? electorate : null,
    };
  });
}

/** Group terms by MemberID, keeping members with any term in `sinceParliament` or later. */
export function buildMembers(terms: TermRow[], sinceParliament: number): Member[] {
  const byId = new Map<string, TermRow[]>();
  for (const t of terms) byId.set(t.memberId, [...(byId.get(t.memberId) ?? []), t]);
  const members: Member[] = [];
  for (const [memberId, all] of byId) {
    const kept = all
      .filter((t) => t.parliament >= sinceParliament)
      .sort((a, b) => a.electedOn.localeCompare(b.electedOn));
    const latest = kept.at(-1);
    if (!latest) continue;
    members.push({
      memberId,
      fullName: toFirstLast(latest.name),
      nameAsListed: latest.name,
      party: latest.party,
      electorate: latest.electorate,
      terms: kept,
    });
  }
  return members.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/** Name variants to register for matching expense releases ("last, first" and "first last"). */
export function nameVariants(m: Member): string[] {
  const variants = new Set<string>();
  for (const t of m.terms) {
    variants.add(normaliseName(t.name));
    variants.add(normaliseName(toFirstLast(t.name)));
  }
  return [...variants];
}

/** Terms that overlap a period, e.g. an expense quarter. Open terms run to today. */
export function termsOverlapping(terms: TermRow[], from: string, to: string): TermRow[] {
  return terms.filter((t) => t.electedOn <= to && (t.vacatedOn ?? "9999-12-31") >= from);
}

export type ExistingTermState = {
  status: string;
  ended_on: string | null;
  reason_for_leaving: string | null;
  flagged_reason: string | null;
  flagged_at: string | null;
};

/**
 * How a term from the file is saved over what's already in the database.
 *
 * The file wins when it has a vacated date, so an official end date replaces one entered
 * through review. When the file still shows the term as open, an end or flag that was added
 * since (by review or a check) is kept, so re-running an older file doesn't undo decisions.
 */
export function mergeTermState(
  t: Pick<TermRow, "vacatedOn" | "reasonForLeaving">,
  existing: ExistingTermState | undefined,
): ExistingTermState {
  if (t.vacatedOn) {
    return {
      status: "ended",
      ended_on: t.vacatedOn,
      // The file's reason wins; if it gives none, keep the one entered through review.
      reason_for_leaving: t.reasonForLeaving || existing?.reason_for_leaving || null,
      flagged_reason: null,
      flagged_at: null,
    };
  }
  if (existing?.status === "ended" && existing.ended_on) {
    return {
      status: "ended",
      ended_on: existing.ended_on,
      reason_for_leaving: existing.reason_for_leaving,
      flagged_reason: null,
      flagged_at: null,
    };
  }
  if (existing?.status === "flagged") {
    return {
      status: "flagged",
      ended_on: null,
      reason_for_leaving: t.reasonForLeaving,
      flagged_reason: existing.flagged_reason,
      flagged_at: existing.flagged_at,
    };
  }
  return {
    status: "sworn_in",
    ended_on: null,
    reason_for_leaving: t.reasonForLeaving,
    flagged_reason: null,
    flagged_at: null,
  };
}
