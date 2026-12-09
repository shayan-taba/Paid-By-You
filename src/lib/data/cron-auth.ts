import { timingSafeEqual } from "node:crypto";

/**
 * Vercel sends "Authorization: Bearer $CRON_SECRET" with each cron call, and my own
 * scheduled jobs send the same header. Anything else is refused.
 */
export function isAuthorised(header: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || secret.length < 32 || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
