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
