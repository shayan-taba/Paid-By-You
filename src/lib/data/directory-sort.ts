import { sortName, type DirectoryEntry } from "@/lib/data/public-model";

/** Columns the MPs tables sort by. Current MPs use the first three, former MPs drop electorate. */
export const DIRECTORY_SORT_KEYS = ["mp", "party", "electorate", "parliament", "left"] as const;
export type DirectorySortKey = (typeof DIRECTORY_SORT_KEYS)[number];
export type DirectorySort = { key: DirectorySortKey; dir: "asc" | "desc" };

const CURRENT: DirectorySortKey[] = ["mp", "party", "electorate"];
const FORMER: DirectorySortKey[] = ["mp", "party", "parliament", "left"];

/** Reads ?sort=&dir= from the address. Anything unknown falls back to surname A to Z. */
export function readDirectorySort(sort: unknown, dir: unknown, former = false): DirectorySort {
  const keys = former ? FORMER : CURRENT;
  const key = keys.includes(sort as DirectorySortKey) ? (sort as DirectorySortKey) : "mp";
  return { key, dir: dir === "desc" ? "desc" : "asc" };
}

/**
 * Sorts by one column, then by surname, so ties are always in the same order. List MPs sort
 * after electorates, and an MP with no recorded leaving date sorts last, in either direction.
 */
export function sortDirectory(
  mps: DirectoryEntry[],
  { key, dir }: DirectorySort,
  partyName: (p: string | null) => string,
): DirectoryEntry[] {
  const byName = (a: DirectoryEntry, b: DirectoryEntry) =>
    sortName(a.full_name).localeCompare(sortName(b.full_name), "en-NZ");
  const sign = dir === "desc" ? -1 : 1;
  const missingLast = <T>(x: T | null, y: T | null, cmp: (x: T, y: T) => number) =>
    x == null ? (y == null ? 0 : 1) : y == null ? -1 : sign * cmp(x, y);
  const primary = (a: DirectoryEntry, b: DirectoryEntry): number => {
    switch (key) {
      case "party":
        return sign * partyName(a.party).localeCompare(partyName(b.party), "en-NZ");
      case "electorate":
        return missingLast(a.electorate, b.electorate, (x, y) => x.localeCompare(y, "en-NZ"));
      case "parliament":
        return missingLast(a.lastParliament, b.lastParliament, (x, y) => x - y);
      case "left":
        return missingLast(a.leftOn, b.leftOn, (x, y) => x.localeCompare(y));
      default:
        return sign * byName(a, b);
    }
  };
  return [...mps].sort((a, b) => primary(a, b) || byName(a, b));
}
