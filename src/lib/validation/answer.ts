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

/** The groups an office is asked to explain, in the order the form asks them. */
export const ASKED_GROUPS: ExpenseGroup[] = [
  "travel",
  "accommodation_wellington",
  "accommodation_other",
];

/**
 * Shown on the invitation but not asked about: Parliament's "reported separately" column is
 * inter-parliamentary travel, official delegations already published by Parliament and the
 * Office of the Clerk (ADR-017). An MP's own international travel is part of travel.
 */
export const INFO_GROUPS: ExpenseGroup[] = ["reported_separately"];

export const QUESTION_NAMES: Record<ExpenseGroup, string> = {
  travel: "Travel",
  accommodation_wellington: "Wellington accommodation",
  accommodation_other: "Other accommodation",
  reported_separately: "Inter-parliamentary travel",
  total: "Total",
};

/** Travel's published parts, where the release splits it. VIP transport counts as domestic. */
export const TRAVEL_PARTS = {
  domestic: "Domestic travel",
  international: "International travel",
} as const;
export type TravelPart = keyof typeof TRAVEL_PARTS;
export const PART_KEYS = Object.keys(TRAVEL_PARTS) as TravelPart[];

/**
 * Wellington accommodation is always for being at Parliament, so it isn't split into lines:
 * the office gives the arrangement, and that describes the whole figure (ADR-017).
 */
export const ARRANGEMENT_ONLY: ExpenseGroup = "accommodation_wellington";

/** What each line asks for, by group. */
export const ENTRY_FIELDS: Record<
  ExpenseGroup,
  { trips?: true; nights?: true; arrangement?: true; regions?: true }
> = {
  travel: { trips: true, regions: true },
  accommodation_other: { nights: true, arrangement: true, regions: true },
  accommodation_wellington: {},
  reported_separately: {},
  total: {},
};

/** The "where" field's label, which depends on what's being explained. */
export function regionsLabel(group: ExpenseGroup, part?: TravelPart | ""): string {
  if (group === "accommodation_other") return "Where in NZ (region)";
  if (part === "domestic") return "Where in NZ (main regions)";
  if (part === "international") return "Where (countries)";
  return "Where (NZ regions or countries)";
}

export type ExampleField = { label: string; value: string };

/**
 * A worked example for each section, field by field in the form's order, shown until the
 * office starts typing. Keyed by group, or "travel:domestic" for a part.
 */
export const EXAMPLES: Record<string, ExampleField[]> = {
  travel: [
    { label: "Amount", value: "$1,240" },
    { label: "Purpose", value: "Electorate or constituency work" },
    { label: "Trips", value: "6" },
    { label: "Where", value: "Northland" },
    { label: "What it was for", value: "Flights to Kaitaia for electorate clinics" },
  ],
  "travel:domestic": [
    { label: "Amount", value: "$1,240" },
    { label: "Purpose", value: "Electorate or constituency work" },
    { label: "Trips", value: "6" },
    { label: "Where", value: "Northland" },
    { label: "What it was for", value: "Flights to Kaitaia for electorate clinics" },
  ],
  "travel:international": [
    { label: "Amount", value: "$4,800" },
    { label: "Purpose", value: "Select committee" },
    { label: "Trips", value: "1" },
    { label: "Where", value: "Australia" },
    { label: "What it was for", value: "Foreign Affairs Committee visit to Canberra" },
  ],
  accommodation_wellington: [
    { label: "Arrangement", value: "Rented" },
    { label: "Anything else", value: "Moved from renting to owning in May" },
  ],
  accommodation_other: [
    { label: "Amount", value: "$860" },
    { label: "Purpose", value: "Select committee" },
    { label: "Nights", value: "4" },
    { label: "Stay", value: "Hotel" },
    { label: "Where", value: "Otago" },
    { label: "What it was for", value: "Committee hearings in Dunedin" },
  ],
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
    part: z.enum(["domestic", "international"]).optional(),
  })
  .refine((e) => e.purpose !== "other" || (e.detail ?? "").length > 0, {
    message: 'Say what it was for when the purpose is "Other"',
    path: ["detail"],
  });

export const blockSchema = z
  .object({
    // Up to 5 lines, or 5 for each part of split travel.
    entries: z
      .array(entrySchema)
      .max(MAX_ENTRIES * PART_KEYS.length, `Up to ${MAX_ENTRIES} lines`)
      .refine(
        (es) =>
          ["", ...PART_KEYS].every(
            (p) => es.filter((e) => (e.part ?? "") === p).length <= MAX_ENTRIES,
          ),
        `Up to ${MAX_ENTRIES} lines`,
      ),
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
      if (e.part) out.part = e.part;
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

export type Official = {
  group: string;
  officialCents: number;
  parts?: { part: TravelPart; officialCents: number }[];
};
export type Remainder = { described: number; notDescribed: number; over: number };

const sumLines = (es: Entry[]) =>
  es.reduce((s, e) => s + (Number.isFinite(e.amount_cents) ? e.amount_cents : 0), 0);

/**
 * What each block's official figure leaves undescribed, as the form shows it live and the
 * database works it out. Split travel is measured part by part, so extra domestic lines
 * can't cover missing international ones.
 */
export function remainders(
  official: Official[],
  a: Answer,
): Record<string, Remainder & { parts?: Partial<Record<TravelPart, Remainder>> }> {
  const out: Record<string, Remainder & { parts?: Partial<Record<TravelPart, Remainder>> }> = {};
  for (const b of official) {
    const block = a.blocks[b.group];
    const entries = block?.entries ?? [];
    if (b.group === ARRANGEMENT_ONLY) {
      const d = block?.arrangement ? b.officialCents : 0;
      out[b.group] = { described: d, notDescribed: b.officialCents - d, over: 0 };
    } else if (b.parts?.length) {
      const parts: Partial<Record<TravelPart, Remainder>> = {};
      for (const p of b.parts) {
        const d = sumLines(entries.filter((e) => e.part === p.part));
        parts[p.part] = {
          described: d,
          notDescribed: Math.max(p.officialCents - d, 0),
          over: Math.max(d - p.officialCents, 0),
        };
      }
      const all = Object.values(parts);
      out[b.group] = {
        described: sumLines(entries),
        notDescribed: all.reduce((s, r) => s + r.notDescribed, 0),
        over: all.reduce((s, r) => s + r.over, 0),
        parts,
      };
    } else {
      const d = sumLines(entries);
      out[b.group] = {
        described: d,
        notDescribed: Math.max(b.officialCents - d, 0),
        over: Math.max(d - b.officialCents, 0),
      };
    }
  }
  return out;
}
