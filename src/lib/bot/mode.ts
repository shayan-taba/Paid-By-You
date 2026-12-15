/**
 * Live or test. The answer bot runs live only where ANSWER_BOT_MODE=live is set (production).
 * Everywhere else it is in test mode, where:
 *
 * - only test rounds and testing addresses count: the MP named in a block may answer only
 *   from <slug>@mailpit.test, never from an official or staff address, and no DMARC result
 *   is needed (Mailpit and test messages have none);
 * - replies go only to @mailpit.test addresses, so a real office is never emailed;
 * - staff changes are checked and confirmed but not stored, because staff addresses must be
 *   on parliament.govt.nz.
 *
 * Live, the reverse: testing addresses are refused, test rounds don't exist to the bot, and
 * no reply goes to a testing address.
 */
import { FIRST_ROUND } from "@/lib/data/public-model";

export const TEST_DOMAIN = "mailpit.test";

export const testAddress = (slug: string) => `${slug}@${TEST_DOMAIN}`;

export const isTestAddress = (address: string) =>
  address.trim().toLowerCase().endsWith(`@${TEST_DOMAIN}`);

export type BotMode = "live" | "test";

export function botMode(env: Record<string, string | undefined> = process.env): BotMode {
  return env.ANSWER_BOT_MODE === "live" ? "live" : "test";
}

/** Quarters before the first real round are test rounds (sent only to Mailpit). */
export const isTestRound = (periodStart: string) => periodStart < FIRST_ROUND;

/** Whether the bot may email this address in this mode. */
export function mayReplyTo(address: string, mode: BotMode): boolean {
  return mode === "test" ? isTestAddress(address) : !isTestAddress(address);
}
