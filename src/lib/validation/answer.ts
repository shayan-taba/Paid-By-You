import { z } from "zod";
import type { ExpenseGroup } from "@/lib/data/expense-columns";

/**
 * An office's answer, as the form edits it and submit_answer stores it (ADR-017). Amounts
 * are in cents. The database checks the same rules again; these give the form plain messages.
 */

/**
 * Every type of work ever asked, as readers see it. A key keeps its meaning for good: a choice
 * that's dropped stays here so older answers still read correctly, and a changed meaning gets a
 * new key (question sets, ADR-020). Which ones an office is offered depends on the round's
 * question set (src/lib/answer-block/question-sets.ts).
 */
export const PURPOSES = {
  travel_home: "Travel between Wellington and home",
  electorate: "Electorate or constituency work",
  house: "House and select committee business",
  portfolio: "Portfolio or spokesperson work",
  select_committee: "Select committee",
  party: "Party work in Parliament (such as caucus)",
  functions: "Official functions, events and conferences",
  parliamentary_other: "Other parliamentary business",
  personal: "Personal (scheduled domestic travel)",
  other: "Other",
} as const;
export type Purpose = keyof typeof PURPOSES;

/** The web form's choices: question set 1, which the form was built for. */
export const FORM_PURPOSES: Purpose[] = [
  "electorate",
  "select_committee",
  "party",
  "parliamentary_other",
  "other",
];

/**
 * The fixed rows each figure is explained in, by kind of cost (question set 2). They follow the
 * kinds of cost the Speaker's rules have funded since 2014, not clause wording: scheduled
 * travel, taxis and rental cars, and private cars (Speaker's Determination 2026 cl 37(1)(a)-(c));
 * commercial and non-commercial stays (cl 28). An international row is one trip.
 */
export const ROW_KINDS = {
  scheduled: "Flights and other scheduled travel",
  taxi_rental: "Taxis and rental cars",
  own_car: "Own car",
  commercial: "Hotels and motels",
  private: "Non-commercial (such as staying in a private home)",
  trip: "International trip",
} as const;
export type RowKind = keyof typeof ROW_KINDS;
export const ROW_KIND_KEYS = Object.keys(ROW_KINDS) as [RowKind, ...RowKind[]];

/** Rows for travel in New Zealand: the only ones where travel home or Personal can apply. */
export const DOMESTIC_ROWS: RowKind[] = ["scheduled", "taxi_rental", "own_car"];

/** Where the MP stayed, as shown to readers. */
export const ARRANGEMENTS = {
  owned: "Own home",
  rented: "Rented",
  hotel: "Hotels or serviced apartments",
  private: "Non-commercial, such as a private home",
  other: "Other",
} as const;
export type Arrangement = keyof typeof ARRANGEMENTS;
const ARRANGEMENT_KEYS = Object.keys(ARRANGEMENTS) as [Arrangement, ...Arrangement[]];

/** The same choices as the form and email ask them, so it's clear what's being asked. */
export const ARRANGEMENT_CHOICES: Partial<Record<Arrangement, string>> = {
  owned: "A home the MP owns",
  rented: "A place the MP rents",
  hotel: "Hotels",
  other: "Something else",
};

/** The Wellington accommodation question, in the form and the email. */
export const WELLINGTON_QUESTION = "Where did the MP stay in Wellington?";
export const WELLINGTON_HINT =
  "The figure is what the Parliamentary Service paid towards it. One answer covers the whole figure.";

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

/**
 * Travel's published parts, where the release splits it. VIP transport is its own part when
 * it isn't nil (ADR-017, change of 12 December 2026); rounds prepared before then count it in
 * domestic travel and say how much.
 */
export const TRAVEL_PARTS = {
  domestic: "Domestic travel",
  international: "International travel",
  vip: "VIP transport",
} as const;
export type TravelPart = keyof typeof TRAVEL_PARTS;
export const PART_KEYS = Object.keys(TRAVEL_PARTS) as TravelPart[];

/** The parts explained with lines. VIP transport is answered in one description instead. */
export const LINE_PARTS = ["domestic", "international"] as const satisfies TravelPart[];
export type LinePart = (typeof LINE_PARTS)[number];
export const VIP_PART = "vip" satisfies TravelPart;

/** The VIP transport question: one description covers the whole amount, like Wellington. */
export const VIP_QUESTION = "What was the VIP transport for?";
export const VIP_HINT =
  "VIP transport is the chauffeured car service. One answer covers the whole amount.";
export const VIP_DETAIL_MAX = 500;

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
  if (group === "accommodation_other") return "Where in NZ (region or city)";
  if (part === "domestic") return "Where in NZ (main regions or cities)";
  if (part === "international") return "Where (countries or cities)";
  return "Where (NZ regions or cities, or countries)";
}

export type ExampleField = { label: string; value: string };

/**
 * A worked example for each section, field by field in the form's order, shown until the
 * office starts typing. Keyed by group, or "travel:domestic" for a part.
 */
export const EXAMPLES: Record<string, ExampleField[]> = {
  travel: [
    { label: "Amount", value: "$1,240" },
    { label: "Type of work", value: "Electorate or constituency work" },
    { label: "Trips", value: "6" },
    { label: "Where", value: "Northland" },
    { label: "In your own words", value: "Flights to Kaitaia for electorate clinics" },
  ],
  "travel:domestic": [
    { label: "Amount", value: "$1,240" },
    { label: "Type of work", value: "Electorate or constituency work" },
    { label: "Trips", value: "6" },
    { label: "Where", value: "Northland" },
    { label: "In your own words", value: "Flights to Kaitaia for electorate clinics" },
  ],
  "travel:international": [
    { label: "Amount", value: "$4,800" },
    { label: "Type of work", value: "Select committee" },
    { label: "Trips", value: "1" },
    { label: "Where", value: "Australia" },
    { label: "In your own words", value: "Foreign Affairs Committee visit to Canberra" },
  ],
  accommodation_wellington: [
    { label: "Where they stayed", value: "A place the MP rents" },
    { label: "Anything else", value: "Moved from renting to owning in May" },
  ],
  accommodation_other: [
    { label: "Amount", value: "$860" },
    { label: "Type of work", value: "Select committee" },
    { label: "Nights", value: "4" },
    { label: "Type of stay", value: "Hotel" },
    { label: "Where", value: "Otago" },
    { label: "In your own words", value: "Committee hearings in Dunedin" },
  ],
};

export const MAX_ENTRIES = 8;

/**
 * One limit for every free-text answer (ADR-020, change of 15 December 2026): "in your own
 * words", the notes and descriptions. The database checks the same limit.
 */
export const TEXT_MAX = 500;
export const MAX_DETAIL = TEXT_MAX;

/**
 * Messages say the rule and the fix, as full sentences without the final full stop (the block
 * reader adds it, after the field's label). They're shared by the answer bot and the helper.
 */
const tooLong = (max: number) => ({
  error: (issue: { input?: unknown }) =>
    `Up to ${max} characters are allowed here, and this has ${typeof issue.input === "string" ? issue.input.length : "more"}. Shorten it`,
});

const count = z
  .number()
  .int("Give a whole number, such as 3")
  .min(0, "Give a number of 0 or more")
  .nullable();

export const entrySchema = z
  .object({
    // Always zero or more. A refund line is entered as a positive amount and counts against
    // the figure (ADR-017, change of 11 December 2026).
    amount_cents: z.number().int().min(0, "Give an amount of $0 or more"),
    refund: z.boolean().optional(),
    // Optional on a refund line, required on every other line.
    purpose: z
      .enum(
        Object.keys(PURPOSES) as [Purpose, ...Purpose[]],
        "Choose one of the listed types of work, by its number or its name",
      )
      .optional(),
    trips: count.optional(),
    nights: count.optional(),
    regions: z.string().trim().max(100, tooLong(100)).optional(),
    detail: z.string().trim().max(MAX_DETAIL, tooLong(MAX_DETAIL)).optional(),
    /** Question set 1 only: the type of stay on an other-accommodation line. */
    arrangement: z.enum(["owned", "rented", "hotel", "other"]).optional(),
    /** Question set 2: which fixed row this is. Refund rows have none. */
    row_kind: z.enum(ROW_KIND_KEYS).optional(),
    part: z
      .enum(
        LINE_PARTS,
        "VIP transport is answered with one description of the whole amount, not with rows",
      )
      .optional(),
  })
  .refine((e) => e.refund || e.purpose, {
    message:
      "Every expense row needs a type of work, so readers know what it was for. Choose one from the list, by its number or its name",
    path: ["purpose"],
  })
  // Scheduled domestic travel is the only spending that needn't have a parliamentary purpose
  // (Speaker's Determination 2026 cl 37(2)).
  .refine((e) => e.purpose !== "personal" || e.row_kind === "scheduled", {
    message:
      "Personal can only be chosen for flights and other scheduled travel, the one kind of spending the rules allow without a parliamentary purpose. Choose another type of work, or Other and explain in your own words",
    path: ["purpose"],
  })
  .refine((e) => e.purpose !== "travel_home" || DOMESTIC_ROWS.includes(e.row_kind!), {
    message:
      "Travel between Wellington and home can only be chosen for travel within New Zealand. Choose another type of work",
    path: ["purpose"],
  })
  .refine((e) => e.purpose !== "other" || (e.detail ?? "").length > 0, {
    message:
      'You chose "Other" as the type of work, so say in your own words what it was for, or readers won\'t know',
    path: ["detail"],
  })
  // International trips are few and draw attention, so a choice alone says too little
  // (decided 13 December 2026).
  .refine((e) => e.refund || e.part !== "international" || (e.detail ?? "").length > 0, {
    message:
      "Every international trip needs a few words on what it was for, because a type of work alone says too little about travel overseas",
    path: ["detail"],
  });

export const blockSchema = z
  .object({
    // Up to MAX_ENTRIES lines, or that many for each part of split travel.
    entries: z
      .array(entrySchema)
      .max(
        MAX_ENTRIES * LINE_PARTS.length,
        `Up to ${MAX_ENTRIES} rows are allowed. Combine similar trips into one row`,
      )
      .refine(
        (es) =>
          ["", ...LINE_PARTS].every(
            (p) => es.filter((e) => (e.part ?? "") === p).length <= MAX_ENTRIES,
          ),
        `Up to ${MAX_ENTRIES} rows, expenses and refunds together, are allowed for each figure. Combine similar trips into one row`,
      ),
    arrangement: z.enum(ARRANGEMENT_KEYS).optional(),
    arrangement_detail: z.string().trim().max(TEXT_MAX, tooLong(TEXT_MAX)).optional(),
    /** Travel only, when there's VIP transport: covers the whole VIP amount. */
    vip_detail: z.string().trim().max(VIP_DETAIL_MAX, tooLong(VIP_DETAIL_MAX)).optional(),
    outlier_reason: z
      .enum([
        "large_or_remote_electorate",
        "committee_or_electorate_travel",
        "one_off_event",
        "late_processed_costs",
        "other",
      ])
      .optional(),
    outlier_detail: z.string().trim().max(300, tooLong(300)).optional(),
  })
  .refine((b) => b.arrangement !== "other" || (b.arrangement_detail ?? "").length > 0, {
    message:
      'You chose "Other" for where the MP stayed, so add a few words saying what it was, or readers won\'t know',
    path: ["arrangement_detail"],
  });

/** Characters allowed in a refund note. */
export const REFUND_NOTE_MAX = 500;

export const answerSchema = z.object({
  blocks: z.record(z.string(), blockSchema).refine((b) => !b[ARRANGEMENT_ONLY]?.entries.length, {
    message:
      "Wellington accommodation is answered by choosing where the MP stayed, not with rows. Remove the rows",
  }),
  family_trips: count.optional(),
  note: z.string().trim().max(500, tooLong(500)).optional(),
  /** Optional words about a figure below zero (a refund or adjustment). Not lines. */
  refunds: z
    .array(
      z.object({
        group: z.string(),
        part: z.enum(PART_KEYS).optional(),
        note: z
          .string()
          .trim()
          .min(1, "Say in a few words what was paid back or corrected")
          .max(REFUND_NOTE_MAX, tooLong(REFUND_NOTE_MAX)),
      }),
    )
    .max(6, "Up to 6 refund notes are allowed, one for each figure")
    .optional(),
});

export type RefundNote = NonNullable<z.infer<typeof answerSchema>["refunds"]>[number];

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
      const out: Entry = { amount_cents: e.amount_cents };
      if (e.purpose) out.purpose = e.purpose;
      if (e.refund) {
        // A refund line is an amount, optionally a type of work, and the office's words.
        out.refund = true;
      } else {
        if (e.trips != null) out.trips = e.trips;
        if (e.nights != null) out.nights = e.nights;
        if (e.regions) out.regions = e.regions;
        if (e.arrangement) out.arrangement = e.arrangement;
      }
      if (e.row_kind) out.row_kind = e.row_kind;
      if (e.detail) out.detail = e.detail;
      if (e.part) out.part = e.part;
      return out;
    });
    const block: BlockAnswer = { entries };
    if (b.arrangement) block.arrangement = b.arrangement;
    if (b.arrangement_detail) block.arrangement_detail = b.arrangement_detail;
    if (b.vip_detail?.trim()) block.vip_detail = b.vip_detail.trim();
    if (b.outlier_reason) block.outlier_reason = b.outlier_reason;
    if (b.outlier_detail) block.outlier_detail = b.outlier_detail;
    if (entries.length || Object.keys(block).length > 1) blocks[group] = block;
  }
  const out: Answer = { blocks };
  if (a.family_trips != null) out.family_trips = a.family_trips;
  if (a.note) out.note = a.note;
  const refunds = (a.refunds ?? [])
    .filter((r) => r.note.trim())
    .map((r) => ({ group: r.group, ...(r.part ? { part: r.part } : {}), note: r.note.trim() }));
  if (refunds.length) out.refunds = refunds;
  return out;
}

export type Official = {
  group: string;
  officialCents: number;
  parts?: { part: TravelPart; officialCents: number }[];
};
export type Remainder = { described: number; notDescribed: number; over: number };

/** A line's effect on the figure: refunds count against it. */
export const signedCents = (e: Pick<Entry, "amount_cents" | "refund">): number =>
  (Number.isFinite(e.amount_cents) ? e.amount_cents : 0) * (e.refund ? -1 : 1);

/** The lines' net total, never below zero: refunds can cancel spending, not go past it. */
export const sumLines = (es: Pick<Entry, "amount_cents" | "refund">[]) =>
  Math.max(
    es.reduce((s, e) => s + signedCents(e), 0),
    0,
  );

/**
 * Each line's share of the explained bar, in line order. Refunds take nothing of their own:
 * they trim the expenses from the last one back, so the bar shows the net amount explained.
 */
export function barParts(es: Pick<Entry, "amount_cents" | "refund">[]): number[] {
  const out = es.map((e) => (e.refund ? 0 : Math.max(signedCents(e), 0)));
  let back = es.reduce((s, e) => s + (e.refund ? Math.max(e.amount_cents || 0, 0) : 0), 0);
  for (let i = out.length - 1; i >= 0 && back > 0; i--) {
    const take = Math.min(out[i]!, back);
    out[i] = out[i]! - take;
    back -= take;
  }
  return out;
}

/** "−$500": a refund line's amount, with a true minus sign. */
export const refundDollars = (cents: number, format: (c: number) => string) =>
  `−${format(Math.abs(cents))}`;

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
      const figure = Math.max(b.officialCents, 0);
      const d = block?.arrangement ? figure : 0;
      out[b.group] = { described: d, notDescribed: figure - d, over: 0 };
    } else if (b.parts?.length) {
      const parts: Partial<Record<TravelPart, Remainder>> = {};
      let vip = 0;
      for (const p of b.parts) {
        // A negative part (a net refund or adjustment) has nothing to describe.
        const figure = Math.max(p.officialCents, 0);
        if (p.part === VIP_PART) {
          // One description covers the whole VIP amount; it has no lines.
          vip = block?.vip_detail?.trim() ? figure : 0;
          parts[p.part] = { described: vip, notDescribed: figure - vip, over: 0 };
          continue;
        }
        const d = sumLines(entries.filter((e) => e.part === p.part));
        parts[p.part] = {
          described: d,
          notDescribed: Math.max(figure - d, 0),
          over: Math.max(d - figure, 0),
        };
      }
      const all = Object.values(parts);
      out[b.group] = {
        described: sumLines(entries) + vip,
        notDescribed: all.reduce((s, r) => s + r.notDescribed, 0),
        over: all.reduce((s, r) => s + r.over, 0),
        parts,
      };
    } else {
      const d = sumLines(entries);
      const figure = Math.max(b.officialCents, 0);
      out[b.group] = {
        described: d,
        notDescribed: Math.max(figure - d, 0),
        over: Math.max(d - figure, 0),
      };
    }
  }
  return out;
}
