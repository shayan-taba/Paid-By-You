/**
 * Reads the parliament.nz "Members of Parliament" list page (all current MPs on one page).
 *
 * The page isn't an open-data feed, so the reader is deliberately strict: it finds rows by
 * their profile links rather than by position, and callers must refuse to act on a result
 * that looks too small (see MIN_EXPECTED_MPS). A redesign then fails loudly instead of
 * flagging every MP as gone.
 *
 * Photos on this page are excluded from Parliament's CC BY licence, so only the URL is
 * recorded here. Whether it is shown is decided by mps.photo_permission.
 */
import { toFirstLast } from "./names";

export const CURRENT_MPS_URL =
  "https://www.parliament.nz/en/mps-and-electorates/members-of-parliament/";

/** Fewer rows than this means the page didn't load properly or has changed. */
export const MIN_EXPECTED_MPS = 100;

export type CurrentMp = {
  nameAsListed: string; // "Surname, Firstname", as on the page
  fullName: string; // "Firstname Surname"
  party: string | null;
  electorate: string | null; // null for list MPs
  otherNames: string[]; // other forms on the row, e.g. the photo's "Andersen, Virginia"
  profileUrl: string;
  photoUrl: string | null;
};

const PROFILE_PATH = /\/en\/mps-and-electorates\/members-of-parliament\/[^/?#]+\/?$/;

const text = (el: Element | null | undefined) =>
  (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * Makes the photo URL absolute, or null for the placeholder shown when there's no photo. The query string is kept: it holds the crop and size, and
 * its "v" value changes when Parliament replaces the photo.
 */
export function cleanPhotoUrl(src: string | null | undefined, base: string): string | null {
  if (!src) return null;
  const url = new URL(src.replace(/&amp;/g, "&"), base);
  // MPs without a photo get the lazy-load placeholder; only real photos live under /media/.
  if (!url.pathname.startsWith("/media/") || /placeholder/i.test(url.pathname)) return null;
  return url.toString();
}

export function cleanProfileUrl(href: string, base: string): string {
  const url = new URL(href, base);
  url.search = "";
  url.hash = "";
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.toString();
}

/**
 * Pulls one entry per MP row. A row is the nearest table row (or list item) holding a
 * profile link whose text is "Surname, Firstname". Party and electorate are the row's
 * cells after the name cell, in that order.
 */
export function extractCurrentMps(doc: Document, base = CURRENT_MPS_URL): CurrentMp[] {
  const seen = new Set<string>();
  const mps: CurrentMp[] = [];

  for (const link of Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    const href = link.getAttribute("href") ?? "";
    const name = text(link);
    if (!PROFILE_PATH.test(new URL(href, base).pathname) || !name.includes(",")) continue;

    const profileUrl = cleanProfileUrl(href, base);
    if (seen.has(profileUrl)) continue;
    seen.add(profileUrl);

    const row = link.closest("tr, li");
    const cells = row ? Array.from(row.querySelectorAll(":scope > td, :scope > div")) : [];
    const nameCell = cells.findIndex((c) => c.contains(link));
    const after = nameCell === -1 ? [] : cells.slice(nameCell + 1).map((c) => text(c));
    const electorate = after[1] ?? "";
    const img = row?.querySelector("img[src]");
    const otherNames = [img?.getAttribute("title"), img?.getAttribute("alt")]
      .map((n) => (n ?? "").replace(/\s+/g, " ").trim())
      .filter((n) => n && n !== name && toFirstLast(n) !== toFirstLast(name));

    mps.push({
      nameAsListed: name,
      fullName: toFirstLast(name),
      party: after[0] || null,
      electorate: electorate && !/^list$/i.test(electorate) ? electorate : null,
      otherNames: [...new Set(otherNames)],
      profileUrl,
      photoUrl: cleanPhotoUrl(img?.getAttribute("src"), base),
    });
  }
  return mps;
}

/** Throws unless the result looks like a whole, healthy page. */
export function assertPlausible(mps: CurrentMp[]): void {
  if (mps.length < MIN_EXPECTED_MPS) {
    throw new Error(
      `Only ${mps.length} MPs found on the current MPs page (expected at least ${MIN_EXPECTED_MPS}). ` +
        "The page may have been blocked or redesigned.",
    );
  }
  const withoutParty = mps.filter((m) => !m.party).length;
  if (withoutParty > mps.length / 10) {
    throw new Error(`${withoutParty} MPs have no party. The table layout has probably changed.`);
  }
}
