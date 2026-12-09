/**
 * Compares the parliament.nz current MPs page with the open terms in the database.
 * Used by the weekly departure check. The result is only ever reported or used to flag a
 * term; it never ends a term or creates an MP.
 */
import type { CurrentMp } from "./parliament-nz";
import { nameForms, normaliseElectorate, normaliseParty } from "./names";

export type OpenTerm = {
  termId: number;
  mpId: string;
  fullName: string;
  names: string[]; // normalised identifiers known for this MP
  profileUrl: string | null;
  party: string | null;
  electorate: string | null;
  parliamentNo: number;
  status: "elected" | "sworn_in" | "flagged";
};

export type CurrentMpsDiff = {
  /** Open terms whose MP is no longer on the page: possible departures. */
  missing: OpenTerm[];
  /** MPs on the page with no open term: by-election winners, list replacements, or a name change. */
  unknown: CurrentMp[];
  /** Same MP, different party or electorate. */
  changed: { term: OpenTerm; mp: CurrentMp; fields: ("party" | "electorate")[] }[];
  /** Flagged terms whose MP is back on the page. I clear these by hand. */
  reappeared: OpenTerm[];
};

export function diffCurrentMps(page: CurrentMp[], open: OpenTerm[]): CurrentMpsDiff {
  // Only compare against the newest Parliament that has open terms.
  const latest = Math.max(...open.map((t) => t.parliamentNo));
  const terms = open.filter((t) => t.parliamentNo === latest);

  const byProfile = new Map(terms.filter((t) => t.profileUrl).map((t) => [t.profileUrl!, t]));
  const byName = new Map<string, OpenTerm>();
  for (const t of terms) for (const n of [...t.names, ...nameForms(t.fullName)]) byName.set(n, t);

  const matched = new Set<number>();
  const unknown: CurrentMp[] = [];
  const changed: CurrentMpsDiff["changed"] = [];

  for (const mp of page) {
    const term =
      byProfile.get(mp.profileUrl) ??
      [mp.nameAsListed, ...mp.otherNames]
        .flatMap(nameForms)
        .map((n) => byName.get(n))
        .find(Boolean);
    if (!term) {
      unknown.push(mp);
      continue;
    }
    matched.add(term.termId);
    const fields: ("party" | "electorate")[] = [];
    if (term.party && mp.party && normaliseParty(term.party) !== normaliseParty(mp.party)) {
      fields.push("party");
    }
    if (normaliseElectorate(term.electorate) !== normaliseElectorate(mp.electorate)) {
      fields.push("electorate");
    }
    if (fields.length) changed.push({ term, mp, fields });
  }

  const missing = terms.filter((t) => !matched.has(t.termId) && t.status !== "flagged");
  const reappeared = terms.filter((t) => matched.has(t.termId) && t.status === "flagged");
  return { missing, unknown, changed, reappeared };
}

export function hasDifferences(d: CurrentMpsDiff): boolean {
  return d.missing.length + d.unknown.length + d.changed.length + d.reappeared.length > 0;
}

export function describeDiff(d: CurrentMpsDiff): string {
  const lines: string[] = [];
  if (d.missing.length) {
    lines.push("No longer on the current MPs page (term flagged, not ended):");
    d.missing.forEach((t) => lines.push(`  - ${t.fullName} (${t.party ?? "no party"})`));
  }
  if (d.unknown.length) {
    lines.push("On the page but not in the database (new MP or name change?):");
    d.unknown.forEach((m) =>
      lines.push(`  - ${m.fullName}, ${m.party ?? "no party"}, ${m.electorate ?? "List"}`),
    );
  }
  if (d.changed.length) {
    lines.push("Details differ:");
    d.changed.forEach(({ term, mp, fields }) =>
      lines.push(
        `  - ${term.fullName}: ` +
          fields
            .map(
              (f) =>
                `${f} ${JSON.stringify(term[f] ?? "List")} -> ${JSON.stringify(mp[f] ?? "List")}`,
            )
            .join(", "),
      ),
    );
  }
  if (d.reappeared.length) {
    lines.push("Flagged but back on the page (clear the flag by hand if it was a false alarm):");
    d.reappeared.forEach((t) => lines.push(`  - ${t.fullName}`));
  }
  return lines.join("\n");
}
