/**
 * Reading Parliament's "Member contact details" CSV for MPs' official addresses
 * (`pnpm disclosure import-emails <csv>`). Pure functions, so they can be tested without a
 * database.
 *
 * The file Parliament publishes is Windows-1252, which can't hold macrons: "Ōtaki" arrives as
 * "?taki" and "Tākuta" as "T?kuta". A "?" in a name therefore matches any one letter, and a
 * match is only used when exactly one MP fits.
 *
 * Addresses don't follow one pattern (Dan.Bidois, David.WilsonMP, Nancy.Lu for "Lu, Nan"), so
 * nothing is guessed: an address is only ever taken from the file, or typed with set-email.
 */
import { normaliseName, shortNameKeys } from "../../src/lib/data/names";
import { parseCsv } from "../ingest/members";

export const OFFICIAL_ADDRESS = /^[^@\s]+@parliament\.govt\.nz$/i;

/** UTF-8 if the bytes are valid UTF-8, otherwise Windows-1252 (how Parliament saves it). */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export type ContactRow = { line: number; name: string; email: string };

/** The rows of the CSV with a name, by the "Contact" and "Parliament Email" headers. */
export function readContacts(text: string): ContactRow[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error("The file is empty.");
  const col = (want: RegExp) => header.findIndex((h) => want.test(h.trim()));
  const nameCol = col(/^contact$/i);
  const emailCol = col(/email/i);
  if (nameCol < 0 || emailCol < 0) {
    throw new Error('Expected "Contact" and "Parliament Email" columns in the first row.');
  }
  return rows
    .map((r, i) => ({
      line: i + 2,
      name: (r[nameCol] ?? "").trim(),
      email: (r[emailCol] ?? "").trim(),
    }))
    .filter((r) => r.name);
}

export type Identity = { mpId: string; value: string };

/** Finds the one MP a contact name belongs to, or why there isn't one. */
export function matchContact(
  name: string,
  names: Identity[],
): { mpId: string } | { problem: "no match" | "more than one MP" } {
  const unique = (ids: Iterable<string>) => {
    const set = new Set(ids);
    return set.size === 1 ? [...set][0]! : set.size > 1 ? "many" : null;
  };
  const wanted = normaliseName(name);
  const exact = unique(names.filter((n) => normaliseName(n.value) === wanted).map((n) => n.mpId));
  if (exact === "many") return { problem: "more than one MP" };
  if (exact) return { mpId: exact };

  // A "?" stands for a letter the file couldn't hold (a macron).
  if (wanted.includes("?")) {
    const pattern = new RegExp(
      `^${wanted.replace(/[.*+^${}()|[\]\\]/g, "\\$&").replace(/\?/g, "\\p{L}")}$`,
      "u",
    );
    const hit = unique(
      names.filter((n) => pattern.test(normaliseName(n.value))).map((n) => n.mpId),
    );
    if (hit === "many") return { problem: "more than one MP" };
    if (hit) return { mpId: hit };
  }

  // Surname and first given name, as the expense import does ("Lu, Nan" for "Lu, Nancy Nan").
  const keys = new Set(shortNameKeys(name.replace(/\?/g, "")));
  if (!name.includes("?") && keys.size) {
    const hit = unique(
      names.filter((n) => shortNameKeys(n.value).some((k) => keys.has(k))).map((n) => n.mpId),
    );
    if (hit === "many") return { problem: "more than one MP" };
    if (hit) return { mpId: hit };
  }
  return { problem: "no match" };
}

export type Mp = { id: string; slug: string; email: string | null; sitting: boolean };

export type EmailPlan = {
  set: { slug: string; email: string; name: string }[];
  same: string[];
  differs: { slug: string; current: string; file: string }[];
  notSitting: { slug: string; name: string }[];
  unmatched: { name: string; why: string }[];
  badAddress: { name: string; email: string }[];
  stillMissing: string[];
};

/** What an import would do. Only blank addresses are filled; a different one is never replaced. */
export function planEmails(contacts: ContactRow[], names: Identity[], mps: Mp[]): EmailPlan {
  const byId = new Map(mps.map((m) => [m.id, m]));
  const plan: EmailPlan = {
    set: [],
    same: [],
    differs: [],
    notSitting: [],
    unmatched: [],
    badAddress: [],
    stillMissing: [],
  };
  const taken = new Map<string, string>();
  for (const c of contacts) {
    const email = c.email.toLowerCase();
    if (!OFFICIAL_ADDRESS.test(email)) {
      plan.badAddress.push({ name: c.name, email: c.email });
      continue;
    }
    const hit = matchContact(c.name, names);
    if ("problem" in hit) {
      plan.unmatched.push({ name: c.name, why: hit.problem });
      continue;
    }
    const mp = byId.get(hit.mpId);
    if (!mp) {
      plan.unmatched.push({ name: c.name, why: "no match" });
      continue;
    }
    // The same MP in two files (or twice in one): fine if the address agrees.
    if (taken.has(mp.id)) {
      if (taken.get(mp.id) !== email) {
        plan.unmatched.push({
          name: c.name,
          why: `a second row for ${mp.slug} with another address (${taken.get(mp.id)}, ${email})`,
        });
      }
      continue;
    }
    taken.set(mp.id, email);
    if (!mp.sitting) plan.notSitting.push({ slug: mp.slug, name: c.name });
    else if (!mp.email) plan.set.push({ slug: mp.slug, email, name: c.name });
    else if (mp.email.toLowerCase() === email) plan.same.push(mp.slug);
    else plan.differs.push({ slug: mp.slug, current: mp.email, file: email });
  }
  const covered = new Set(plan.set.map((s) => s.slug));
  plan.stillMissing = mps
    .filter((m) => m.sitting && !m.email && !covered.has(m.slug))
    .map((m) => m.slug)
    .sort();
  return plan;
}
