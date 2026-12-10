/**
 * Where MP photos may come from. next.config.ts allows these for next/image, and MpPhoto
 * checks against them so an unexpected URL shows initials instead of breaking the page.
 */
export const PHOTO_HOSTS = ["www.parliament.nz", "parliament.nz"] as const;
export const PHOTO_PATH_PREFIX = "/media/";

export function isAllowedPhotoUrl(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      (PHOTO_HOSTS as readonly string[]).includes(url.hostname) &&
      url.pathname.startsWith(PHOTO_PATH_PREFIX)
    );
  } catch {
    return false;
  }
}

/**
 * The photo to load at a given size. Parliament's image server crops each photo to a square
 * around the face ("cc") and scales it to "width" and "height" (200 by default). Keeps the crop
 * and the version, and asks for the size needed, so the photo stays sharp on high-density
 * screens. Also undoes "&amp;" left over from HTML. Returns null for anything not allowed.
 * With px 0, the URL as stored (with "&amp;" undone).
 */
export function photoSrc(raw: string | null | undefined, px: number): string | null {
  const fixed = raw?.replace(/&amp;/g, "&");
  if (!isAllowedPhotoUrl(fixed)) return null;
  const url = new URL(fixed);
  if (px > 0 && (url.searchParams.has("width") || url.searchParams.has("height"))) {
    const size = String(Math.min(Math.max(Math.round(px), 40), 800));
    url.searchParams.set("width", size);
    url.searchParams.set("height", size);
  }
  return url.toString();
}
