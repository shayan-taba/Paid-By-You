/**
 * Works out what importing the incoming Parliament from parliament.nz would change.
 * Pure function, so it can be tested without a database.
 */
import {
  nameForms,
  profileLetters,
  shortNameKey,
  shortNameLetters,
} from "../../src/lib/data/names";
import type { CurrentMp } from "../../src/lib/data/parliament-nz";

export type KnownMp = {
  id: string;
  slug: string;
  fullName: string;
  profileUrl: string | null;
  manualOverride: boolean;
  names: string[]; // normalised name identifiers
};

export type KnownTerm = {
  id: number;
  mpId: string;
  parliamentNo: number;
  endedOn: string | null;
  status: string;
  manualOverride: boolean;
};

export type IncomingPlan = {
  /** On the page and already known: add a term for the new Parliament if missing. */
  returning: {
    mp: CurrentMp;
    known: KnownMp;
    how: "profile" | "name" | "short name" | "profile address";
    hasTerm: boolean;
  }[];
  /** On the page, not known: create a provisional MP (no MemberID until the CSV has them). */
  newMps: CurrentMp[];
  /** Name matches more than one known MP: needs me. Nothing is written for these. */
  ambiguous: { mp: CurrentMp; candidates: KnownMp[] }[];
  /** Open terms in earlier Parliaments whose MP isn't on the page: flag as not returned. */
  notReturned: { term: KnownTerm; known: KnownMp }[];
};

export function planIncoming(
  page: CurrentMp[],
  known: KnownMp[],
  terms: KnownTerm[],
  parliament: number,
): IncomingPlan {
  const byProfile = new Map(known.filter((k) => k.profileUrl).map((k) => [k.profileUrl!, k]));
  const byName = new Map<string, Set<KnownMp>>();
  for (const k of known) {
    for (const n of new Set([...k.names, ...nameForms(k.fullName)])) {
      byName.set(n, (byName.get(n) ?? new Set()).add(k));
    }
  }
  // Fallbacks when no exact name form matches:
  // - surname plus first given name, because the Member Terms CSV uses full legal names
  //   ("Sepuloni, Carmel Jean") where parliament.nz has "Sepuloni, Carmel";
  // - the profile address, which keeps the original "surname-firstname" after a name change
  //   (Laura McClure is still /trask-laura/).
  const byShort = new Map<string, Set<KnownMp>>();
  const byLetters = new Map<string, Set<KnownMp>>();
  const add = (map: Map<string, Set<KnownMp>>, key: string | null, k: KnownMp) => {
    if (key) map.set(key, (map.get(key) ?? new Set()).add(k));
  };
  for (const k of known) {
    for (const n of k.names) {
      add(byShort, shortNameKey(n), k);
      add(byLetters, shortNameLetters(n), k);
      add(byLetters, n.includes(",") ? lettersOf(n) : null, k);
    }
  }

  const hasTerm = new Set(terms.filter((t) => t.parliamentNo === parliament).map((t) => t.mpId));

  const plan: IncomingPlan = { returning: [], newMps: [], ambiguous: [], notReturned: [] };
  const onPage = new Set<string>();

  for (const mp of page) {
    const viaProfile = byProfile.get(mp.profileUrl);
    if (viaProfile) {
      onPage.add(viaProfile.id);
      plan.returning.push({
        mp,
        known: viaProfile,
        how: "profile",
        hasTerm: hasTerm.has(viaProfile.id),
      });
      continue;
    }
    const candidates = new Set<KnownMp>();
    for (const n of [mp.nameAsListed, ...mp.otherNames].flatMap(nameForms))
      byName.get(n)?.forEach((k) => candidates.add(k));
    const list = [...candidates];
    if (list.length === 1) {
      onPage.add(list[0]!.id);
      plan.returning.push({ mp, known: list[0]!, how: "name", hasTerm: hasTerm.has(list[0]!.id) });
    } else if (list.length > 1) {
      list.forEach((k) => onPage.add(k.id));
      plan.ambiguous.push({ mp, candidates: list });
    } else {
      const fallback = (
        [
          [
            "short name",
            [mp.nameAsListed, ...mp.otherNames].map((n) => byShort.get(shortNameKey(n) ?? "")),
          ],
          ["profile address", [byLetters.get(profileLetters(mp.profileUrl))]],
        ] as const
      )
        .map(([how, sets]) => {
          const hits = new Set<KnownMp>();
          sets.forEach((set) => set?.forEach((k) => hits.add(k)));
          return { how, hits: [...hits] };
        })
        .find(({ hits }) => hits.length > 0);
      if (fallback && fallback.hits.length === 1) {
        const k = fallback.hits[0]!;
        onPage.add(k.id);
        plan.returning.push({ mp, known: k, how: fallback.how, hasTerm: hasTerm.has(k.id) });
      } else if (fallback) {
        fallback.hits.forEach((k) => onPage.add(k.id));
        plan.ambiguous.push({ mp, candidates: fallback.hits });
      } else {
        plan.newMps.push(mp);
      }
    }
  }

  // Two new MPs sharing a name form can't both be recorded under it: hold both back.
  const formCount = new Map<string, number>();
  for (const mp of plan.newMps) {
    for (const f of new Set([mp.nameAsListed, ...mp.otherNames].flatMap(nameForms))) {
      formCount.set(f, (formCount.get(f) ?? 0) + 1);
    }
  }
  const clash = (mp: CurrentMp) =>
    [mp.nameAsListed, ...mp.otherNames].flatMap(nameForms).some((f) => formCount.get(f)! > 1);
  for (const mp of plan.newMps.filter(clash)) plan.ambiguous.push({ mp, candidates: [] });
  plan.newMps = plan.newMps.filter((mp) => !clash(mp));

  const knownById = new Map(known.map((k) => [k.id, k]));
  for (const term of terms) {
    if (term.parliamentNo >= parliament || term.endedOn || term.status === "ended") continue;
    if (onPage.has(term.mpId)) continue;
    const k = knownById.get(term.mpId);
    if (k) plan.notReturned.push({ term, known: k });
  }
  return plan;
}

const lettersOf = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
