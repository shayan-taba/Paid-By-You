/**
 * How long an office has to answer, and when the one reminder goes out, counted in New Zealand
 * days from the day the invitations are sent.
 *
 * These are the only place the numbers live on the TypeScript side: the How it works page and
 * the disclosure script's previews read them from here. The database works out the real
 * deadline in public.set_round_deadline(), from public.response_days(). A unit test
 * (response-window.test.ts) fails if that SQL function and RESPONSE_DAYS disagree, so changing
 * the window means changing RESPONSE_DAYS and adding a migration that redefines
 * public.response_days() to match.
 */

/** Offices have until the end of this day, NZ time, to answer before showing "No response". */
export const RESPONSE_DAYS = 21;

/** The day the one reminder goes to offices that haven't answered or declined. */
export const REMINDER_DAY = 14;
