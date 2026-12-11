/**
 * The public site's address and whether search engines may index it. Shared by the page
 * metadata, robots.txt, the sitemap and the domain redirects.
 */

/** The one address the site is published at. Every other domain redirects here. */
export const CANONICAL_HOST = "paidbyyou.nz";

/** Domains we hold that only redirect to the canonical one (with or without www). */
export const REDIRECT_HOSTS = [
  `www.${CANONICAL_HOST}`,
  "paidbyou.nz",
  "www.paidbyou.nz",
  "paidbyyou.co.nz",
  "www.paidbyyou.co.nz",
  "paid-by-you.nz",
  "www.paid-by-you.nz",
] as const;

export const SITE_NAME = "Paid By You";
export const SITE_TAGLINE = "What New Zealand MPs spend, and what they say about it.";

/**
 * The site's origin with no trailing slash. NEXT_PUBLIC_SITE_URL in production; SITE_URL
 * (used by the emails) is the fallback, then the local dev server.
 */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.NEXT_PUBLIC_SITE_URL || env.SITE_URL || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

/**
 * Search engines may index the site only on the production deployment and only once
 * SITE_INDEXABLE=true is set (launch day). Local, preview and staging builds stay hidden.
 */
export function indexable(env: Record<string, string | undefined> = process.env): boolean {
  if (env.SITE_INDEXABLE !== "true") return false;
  return !env.VERCEL_ENV || env.VERCEL_ENV === "production";
}

/** An absolute address on the site, for structured data and the sitemap. */
export function absoluteUrl(path: string, env?: Record<string, string | undefined>): string {
  return `${siteUrl(env)}${path.startsWith("/") ? path : `/${path}`}`;
}
