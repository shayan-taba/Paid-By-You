/**
 * The questions, in words, for the email and the page offices see before signing in. One
 * place, so the email, the preview and the form always ask the same thing (ADR-017).
 */
import type { ExpenseGroup } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";
import { QUESTION_NAMES, TRAVEL_PARTS, type TravelPart } from "@/lib/validation/answer";

export type QuestionBlock = {
  group: ExpenseGroup;
  officialCents: number;
  parts?: { part: TravelPart; officialCents: number; vipCents: number }[];
};

export function questionHeading(b: QuestionBlock): string {
  return `${QUESTION_NAMES[b.group]}: ${formatDollars(b.officialCents)}`;
}

/** What's asked about one figure, a sentence a line. */
export function questionLines(b: QuestionBlock): string[] {
  switch (b.group) {
    case "accommodation_wellington":
      return [
        "Is it owned, rented, a hotel or other? That covers the whole figure.",
        'Anything else worth knowing is optional, and needed if you answer "other".',
      ];
    case "accommodation_other":
      return [
        "Up to 5 lines, each with: amount, purpose, number of nights, hotel/rented/owned, where in NZ, and what it was for.",
      ];
    case "travel":
      if (b.parts?.length) {
        return [
          ...b.parts.map(
            (p) =>
              `${TRAVEL_PARTS[p.part]}: ${
                p.officialCents === 0
                  ? "nil, so nothing to explain"
                  : `${formatDollars(p.officialCents)}${
                      p.vipCents > 0
                        ? ` (includes ${formatDollars(p.vipCents)} of VIP transport)`
                        : ""
                    }`
              }.`,
          ),
          "Up to 5 lines for each, each with: amount, purpose, number of trips, where, and what it was for.",
        ];
      }
      return [
        "Up to 5 lines, each with: amount, purpose, number of trips, where (NZ regions or countries), and what it was for.",
      ];
    default:
      return [];
  }
}

/** A figure shown but not asked about. */
export function infoLine(b: QuestionBlock): string {
  return `${QUESTION_NAMES[b.group]}: ${formatDollars(b.officialCents)}. These are official delegations, already published by Parliament, so we don't ask about them.`;
}
