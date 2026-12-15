/**
 * Who an invitation or reminder is addressed to. Test rounds (quarters before FIRST_ROUND,
 * sent only to Mailpit locally) never use an MP's real address: every MP gets a made-up
 * <slug>@mailpit.test one, so a real office address never appears in a test email, its
 * sign-in or the saved sent_to. The answer bot accepts answers for test rounds only from the
 * same addresses (src/lib/bot/mode.ts).
 */
import { TEST_DOMAIN, testAddress } from "../../src/lib/bot/mode";

export { TEST_DOMAIN, testAddress };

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
