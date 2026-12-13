/**
 * Who an invitation or reminder is addressed to. Test rounds (quarters before FIRST_ROUND,
 * sent only to Mailpit locally) never use an MP's real address: every MP gets a made-up
 * <slug>@mailpit.test one, so a real office address never appears in a test email, its
 * sign-in or the saved sent_to.
 */

export const TEST_DOMAIN = "mailpit.test";

export const testAddress = (slug: string) => `${slug}@${TEST_DOMAIN}`;

export function recipientFor(i: {
  slug: string;
  officialEmail: string | null;
  testRound: boolean;
  mailpit: boolean;
}): string | null {
  if (i.testRound) return testAddress(i.slug);
  if (i.officialEmail) return i.officialEmail;
  // Local tests of a real quarter: MPs without an address get a made-up one too.
  return i.mailpit ? testAddress(i.slug) : null;
}
