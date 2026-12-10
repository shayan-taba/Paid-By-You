import { z } from "zod";
import type { ExpenseGroup } from "@/lib/data/expense-columns";

/**
 * An office's answer, as the form edits it and submit_answer stores it (ADR-017). Amounts
 * are in cents. The database checks the same rules again; these give the form plain messages.
 */

export const PURPOSES = {
  electorate: "Electorate or constituency work",
  select_committee: "Select committee",
  party: "Party or caucus",
  parliamentary_other: "Other parliamentary business",
  other: "Other",
} as const;
export type Purpose = keyof typeof PURPOSES;

export const ARRANGEMENTS = {
  owned: "Owned",
  rented: "Rented",
  hotel: "Hotel",
  other: "Other",
} as const;

export const OUTLIER_REASONS = {
  large_or_remote_electorate: "Large or remote electorate",
  committee_or_electorate_travel: "Committee or electorate travel",
  one_off_event: "A one-off event",
  late_processed_costs: "Costs from an earlier quarter processed late",
  other: "Other",
} as const;

/** The groups an office can be asked about, in the order the form asks them. */
export const ASKED_GROUPS: ExpenseGroup[] = [
  "travel",
  "accommodation_wellington",
  "accommodation_other",
  "reported_separately",
];

/**
 * Names for the form and the questions. "Reported separately" is Parliament's
 * inter-parliamentary travel, which is overseas, so the form says so.
 */
export const QUESTION_NAMES: Record<ExpenseGroup, string> = {
  travel: "Travel",
  accommodation_wellington: "Wellington accommodation",
  accommodation_other: "Other accommodation",
  reported_separately: "Overseas travel (reported separately)",
  total: "Total",
};

/**
 * Wellington accommodation is always for being at Parliament, so it isn't split into lines:
 * the office gives the arrangement, and that describes the whole figure (ADR-017).
 */
export const ARRANGEMENT_ONLY: ExpenseGroup = "accommodation_wellington";

/** What each line asks for, by group. */
export const ENTRY_FIELDS: Record<
  ExpenseGroup,
  { trips?: true; nights?: true; arrangement?: true; regions?: string }
> = {
  travel: { trips: true, regions: "Where in NZ (main regions)" },
  accommodation_other: { nights: true, arrangement: true, regions: "Where in NZ (region)" },
  accommodation_wellington: {},
  reported_separately: { regions: "Country or region" },
  total: {},
};

/** A worked example for each question, shown until the office starts typing. */
export const EXAMPLES: Partial<Record<ExpenseGroup, string>> = {
  travel:
    "$1,240 · Electorate or constituency work · 6 trips · Northland · Flights to Kaitaia for electorate clinics",
  accommodation_wellington:
    'Rented. Anything else: "Moved from renting to owning in May" or "Shared with another MP"',
  accommodation_other:
    "$860 · Select committee · 4 nights · Hotel · Otago · Finance and Expenditure Committee hearings in Dunedin",
  reported_separately:
    "$7,900 · Other parliamentary business · Australia · Delegation to the Australian Parliament on trade",
};

export const MAX_ENTRIES = 5;

const count = z.number().int("Whole numbers only").min(0, "Can't be negative").nullable();

export const entrySchema = z
  .object({
    amount_cents: z.number().int().min(0, "Can't be negative"),
    purpose: z.enum(Object.keys(PURPOSES) as [Purpose, ...Purpose[]], "Choose a purpose"),
    trips: count.optional(),
    nights: count.optional(),
    regions: z.string().trim().max(100, "Up to 100 characters").optional(),
    detail: z.string().trim().max(200, "Up to 200 characters").optional(),
    arrangement: z.enum(["owned", "rented", "hotel", "other"]).optional(),
  })
  .refine((e) => e.purpose !== "other" || (e.detail ?? "").length > 0, {
    message: 'Say what it was for when the purpose is "Other"',
    path: ["detail"],
  });

export const blockSchema = z
  .object({
    entries: z.array(entrySchema).max(MAX_ENTRIES, `Up to ${MAX_ENTRIES} lines`),
    arrangement: z.enum(["owned", "rented", "hotel", "other"]).optional(),
    arrangement_detail: z.string().trim().max(300, "Up to 300 characters").optional(),
    outlier_reason: z
      .enum([
        "large_or_remote_electorate",
        "committee_or_electorate_travel",
        "one_off_event",
        "late_processed_costs",
        "other",
      ])
      .optional(),
    outlier_detail: z.string().trim().max(300, "Up to 300 characters").optional(),
  })
  .refine((b) => b.arrangement !== "other" || (b.arrangement_detail ?? "").length > 0, {
    message: 'Say what the arrangement is when it\'s "Other"',
    path: ["arrangement_detail"],
  });

export const answerSchema = z.object({
  blocks: z.record(z.string(), blockSchema).refine((b) => !b[ARRANGEMENT_ONLY]?.entries.length, {
    message: "Wellington accommodation is answered with the arrangement, not lines",
  }),
  family_trips: count.optional(),
  note: z.string().trim().max(500, "Up to 500 characters").optional(),
});

export type Entry = z.infer<typeof entrySchema>;
export type BlockAnswer = z.infer<typeof blockSchema>;
export type Answer = z.infer<typeof answerSchema>;

/** "1,234.50" or "$1234" -> 123450 cents; null if it isn't an amount. */
export function parseDollars(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/** Drops empty optional fields and empty blocks, so the stored answer is only what was said. */
export function tidyAnswer(a: Answer): Answer {
  const blocks: Answer["blocks"] = {};
  for (const [group, b] of Object.entries(a.blocks)) {
    const entries = b.entries.map((e) => {
      const out: Entry = { amount_cents: e.amount_cents, purpose: e.purpose };
      if (e.trips != null) out.trips = e.trips;
      if (e.nights != null) out.nights = e.nights;
      if (e.regions) out.regions = e.regions;
      if (e.detail) out.detail = e.detail;
      if (e.arrangement) out.arrangement = e.arrangement;
      return out;
    });
    const block: BlockAnswer = { entries };
    if (b.arrangement) block.arrangement = b.arrangement;
    if (b.arrangement_detail) block.arrangement_detail = b.arrangement_detail;
    if (b.outlier_reason) block.outlier_reason = b.outlier_reason;
    if (b.outlier_detail) block.outlier_detail = b.outlier_detail;
    if (entries.length || Object.keys(block).length > 1) blocks[group] = block;
  }
  const out: Answer = { blocks };
  if (a.family_trips != null) out.family_trips = a.family_trips;
  if (a.note) out.note = a.note;
  return out;
}

/** What each block's official figure leaves undescribed, as the form shows it live. */
export function remainders(
  official: { group: string; officialCents: number }[],
  a: Answer,
): Record<string, { described: number; notDescribed: number; over: number }> {
  const out: Record<string, { described: number; notDescribed: number; over: number }> = {};
  for (const b of official) {
    const block = a.blocks[b.group];
    const described =
      b.group === ARRANGEMENT_ONLY
        ? block?.arrangement
          ? b.officialCents
          : 0
        : (block?.entries ?? []).reduce(
            (s, e) => s + (Number.isFinite(e.amount_cents) ? e.amount_cents : 0),
            0,
          );
    out[b.group] = {
      described,
      notDescribed: Math.max(b.officialCents - described, 0),
      over: Math.max(described - b.officialCents, 0),
    };
  }
  return out;
}
