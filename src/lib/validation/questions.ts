/**
 * The questions, in words, for the email and the page offices see before signing in. One
 * place, so the email, the preview and the form always ask the same thing (ADR-017).
 */
import type { ExpenseGroup } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";
import {
  ASKED_GROUPS,
  MAX_ENTRIES,
  QUESTION_NAMES,
  TRAVEL_PARTS,
  type TravelPart,
} from "@/lib/validation/answer";

export type QuestionBlock = {
  group: ExpenseGroup;
  officialCents: number;
  parts?: { part: TravelPart; officialCents: number; vipCents: number }[];
};

export function questionHeading(b: QuestionBlock): string {
  return `${QUESTION_NAMES[b.group]}: ${formatDollars(b.officialCents)}`;
}

/** Money paid back within a figure: its own entry, counted against the figure. */
export const REFUND_LINES =
  "Money paid back or corrected can be added as a refund or adjustment, which is taken off what's explained.";

/** What's asked about one figure, a sentence a line. */
export function questionLines(b: QuestionBlock): string[] {
  switch (b.group) {
    case "accommodation_wellington":
      return [
        "Where did the MP stay in Wellington: a home they own, a place they rent, hotels, or something else? One answer covers the whole figure.",
        'Anything else worth knowing is optional, and needed if you answer "something else".',
      ];
    case "accommodation_other":
      return [
        `Up to ${MAX_ENTRIES} expenses, each with: amount, type of work, number of nights, type of stay (own home, rented or hotel), where in NZ (region or city), and what it was for in your own words. ${REFUND_LINES}`,
      ];
    case "travel":
      if (b.parts?.length) {
        return [
          ...b.parts.map(
            (p) =>
              `${TRAVEL_PARTS[p.part]}: ${
                p.officialCents < 0
                  ? `${notAskedText(p.officialCents)}. ${REFUND_INVITE.replace(/\.$/, "")}`
                  : p.officialCents === 0
                    ? notAskedText(0)
                    : `${formatDollars(p.officialCents)}${
                        p.vipCents > 0
                          ? ` (includes ${formatDollars(p.vipCents)} of VIP transport)`
                          : ""
                      }`
              }.`,
          ),
          `Up to ${MAX_ENTRIES} expenses for each, each with: amount, type of work, number of trips, where (regions, cities or countries), and what it was for in your own words. ${REFUND_LINES}`,
        ];
      }
      return [
        `Up to ${MAX_ENTRIES} expenses, each with: amount, type of work, number of trips, where (NZ regions or cities, or countries), and what it was for in your own words. ${REFUND_LINES}`,
      ];
    default:
      return [];
  }
}

/** A figure shown but not asked about. */
export function infoLine(b: QuestionBlock): string {
  return `${QUESTION_NAMES[b.group]}: ${formatDollars(b.officialCents)}. These are official delegations, already published by Parliament, so we don't ask about them.`;
}

/** A negative figure, in words: Parliament prints one when money is refunded or adjusted. */
export const NEGATIVE_NOTE = "a refund or adjustment";

/** Why a figure of zero or less isn't asked about. */
export function notAskedText(cents: number): string {
  return cents < 0 ? `${formatDollars(cents)}, ${NEGATIVE_NOTE}` : "nil, so nothing to explain";
}

/** A category's figure that isn't asked about because it's below zero. */
export type Adjustment = { group: ExpenseGroup; officialCents: number };

/** The asked-about categories with no question this quarter: nil, or below zero. */
export function notAskedGroups(asked: { group: ExpenseGroup }[], adjustments: Adjustment[] = []) {
  const missing = ASKED_GROUPS.filter((g) => !asked.some((b) => b.group === g));
  const negative = adjustments.filter((a) => missing.includes(a.group) && a.officialCents < 0);
  const nil = missing.filter((g) => !negative.some((a) => a.group === g));
  return { nil, negative };
}

/** The line for nil categories, if any. */
export function nilLine(nil: ExpenseGroup[]): string | null {
  return nil.length
    ? `Nil this quarter, so nothing to explain: ${nil.map((g) => QUESTION_NAMES[g]).join(", ")}.`
    : null;
}

/** A refund note is optional, and offered with every figure below zero. */
export const REFUND_INVITE = "Anything worth knowing about this refund is optional.";

/**
 * The asked-about categories with no question this quarter: nil, or a negative figure (a
 * refund or adjustment), for the email and the preview. A sentence a line.
 */
export function notAskedLines(asked: { group: ExpenseGroup }[], adjustments: Adjustment[] = []) {
  const { nil, negative } = notAskedGroups(asked, adjustments);
  const line = nilLine(nil);
  return [
    ...(line ? [line] : []),
    ...negative.map(
      (a) => `${QUESTION_NAMES[a.group]}: ${notAskedText(a.officialCents)}. ${REFUND_INVITE}`,
    ),
  ];
}
