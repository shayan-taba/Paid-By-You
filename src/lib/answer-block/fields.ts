/**
 * The answer block's sections, labels and choices, built from one MP's invitation (ADR-020).
 * The renderer, the parser and later the helper page all read this, and the limits come from
 * the answer schema, so the email can't ask for something the database would refuse.
 */
import type { ExpenseGroup } from "../data/expense-columns";
import { formatDollars } from "../format";
import {
  MAX_DETAIL,
  MAX_ENTRIES,
  QUESTION_NAMES,
  REFUND_NOTE_MAX,
  TRAVEL_PARTS,
  VIP_DETAIL_MAX,
  VIP_PART,
  type TravelPart,
} from "../validation/answer";
import { questionSet, type QuestionSetId, type RowDef } from "./question-sets";

/** One figure as the invitation holds it. */
export type BlockFigure = {
  group: ExpenseGroup;
  officialCents: number;
  parts?: { part: TravelPart; officialCents: number }[];
};

/** Everything needed to write or read one MP's block for one quarter. */
export type BlockSpec = {
  slug: string;
  mpName: string;
  /** The quarter's last day, "2027-03-31". */
  periodEnd: string;
  blocks: BlockFigure[];
  /** Figures below zero (refunds or adjustments), which get an optional note only. */
  adjustments?: { group: ExpenseGroup; officialCents: number }[];
  /** Parliament rounds ask the number of family trips. */
  familyAsked: boolean;
  /** The round's question set. Only sets answered by email have a block. */
  questionSet?: QuestionSetId;
};

export const START_MARKER = "--- START OF ANSWER FORM ---";
export const END_MARKER = "--- END OF ANSWER FORM ---";

export const ACTIONS = ["explain", "decline", "withdraw"] as const;
export type Action = (typeof ACTIONS)[number];

/** Every label the block uses, as written. Matching ignores case and spacing. */
export const LABELS = {
  mp: "MP",
  quarter: "Quarter",
  action: "Action",
  withdrawNote: "Withdrawal note",
  arrangement: "Where the MP stayed",
  arrangementDetail: "Anything else worth knowing",
  amount: "Amount",
  purpose: "Type of work",
  trips: "One-way trips",
  nights: "Nights",
  where: "Where",
  words: "In your own words",
  vip: "What the VIP transport was for",
  refundNote: "Anything worth knowing about this refund",
  familyTrips: "Family trips",
  note: "Note for readers",
} as const;
export type LabelKey = keyof typeof LABELS;

/** Other ways a label may be written, read the same. */
export const LABEL_ALIASES: Partial<Record<LabelKey, string[]>> = {
  trips: ["Trips", "Number of trips", "One way trips"],
  words: ["Own words", "In your words"],
};

/** Each row starts with one of these. Numbers are for people and the parser ignores them. */
export const rowMarker = (r: RowDef, n: number) =>
  r.numbered ? `--- ${r.numbered} ${n} ---` : `--- ${r.title} ---`;

export const LIMITS = {
  words: MAX_DETAIL,
  where: 100,
  arrangementDetail: MAX_DETAIL,
  vip: VIP_DETAIL_MAX,
  refundNote: REFUND_NOTE_MAX,
  note: 500,
  withdrawNote: MAX_DETAIL,
  lines: MAX_ENTRIES,
};

/** A section of the block, in the order it's written. */
export type Section =
  | { kind: "wellington"; title: string; group: ExpenseGroup; officialCents: number }
  | {
      kind: "lines";
      title: string;
      group: ExpenseGroup;
      part?: TravelPart;
      officialCents: number;
      /** The fixed rows offered, by kind of cost. */
      rows: RowDef[];
    }
  | { kind: "vip"; title: string; group: ExpenseGroup; officialCents: number }
  | {
      kind: "refund";
      title: string;
      group: ExpenseGroup;
      part?: TravelPart;
      officialCents: number;
    }
  | { kind: "quarter"; title: string; familyAsked: boolean };

/** Shown in the block for reference only: nil figures and inter-parliamentary travel. */
export type InfoLine = { title: string; officialCents: number };

const partTitle = (part: TravelPart) => TRAVEL_PARTS[part];

/** "2027-03-31" -> "2027 Q1" */
export function quarterLabel(periodEnd: string): string {
  const [y, m] = periodEnd.split("-").map(Number);
  return `${y} Q${Math.ceil(m! / 3)}`;
}

/** The section's heading as written, with the published figure. */
export function sectionHeading(s: Section): string {
  if (s.kind === "quarter") return `=== ${s.title} ===`;
  if (s.kind === "refund") {
    return `=== ${s.title}: ${formatDollars(s.officialCents)} (a refund or adjustment) ===`;
  }
  return `=== ${s.title}: ${formatDollars(s.officialCents)} ===`;
}

/** Sections to answer, and figures shown for reference, in the email's order. */
export function sections(spec: BlockSpec): { sections: Section[]; info: InfoLine[] } {
  const set = questionSet(spec.questionSet);
  if (!set.byEmail) {
    throw new Error(`Question set ${set.id} was answered on the web form and has no answer block`);
  }
  const out: Section[] = [];
  const info: InfoLine[] = [];
  const order: ExpenseGroup[] = [
    "accommodation_wellington",
    "accommodation_other",
    "travel",
    "reported_separately",
  ];
  const blocks = [...spec.blocks].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  for (const b of blocks) {
    const title = QUESTION_NAMES[b.group];
    if (b.group === "reported_separately" || b.group === "total") {
      info.push({ title, officialCents: b.officialCents });
      continue;
    }
    if (b.group === "accommodation_wellington") {
      out.push({ kind: "wellington", title, group: b.group, officialCents: b.officialCents });
      continue;
    }
    const lines = (part?: TravelPart): Section => ({
      kind: "lines",
      title: part ? partTitle(part) : title,
      group: b.group,
      ...(part ? { part } : {}),
      officialCents: part
        ? (b.parts!.find((p) => p.part === part)?.officialCents ?? 0)
        : b.officialCents,
      rows: set.rows[part ? `${b.group}:${part}` : b.group] ?? [],
    });
    if (b.group === "travel" && b.parts?.length) {
      // Each published part on its own: lines for domestic and international, one description
      // for VIP transport (placed last), a note for a part below zero, nil parts for reference.
      const parts = [...b.parts].sort(
        (x, y) => Number(x.part === VIP_PART) - Number(y.part === VIP_PART),
      );
      for (const p of parts) {
        if (p.officialCents === 0) {
          info.push({ title: partTitle(p.part), officialCents: 0 });
        } else if (p.officialCents < 0) {
          out.push({
            kind: "refund",
            title: partTitle(p.part),
            group: b.group,
            part: p.part,
            officialCents: p.officialCents,
          });
        } else if (p.part === VIP_PART) {
          out.push({
            kind: "vip",
            title: partTitle(p.part),
            group: b.group,
            officialCents: p.officialCents,
          });
        } else {
          out.push(lines(p.part));
        }
      }
    } else {
      out.push(lines());
    }
  }
  for (const a of spec.adjustments ?? []) {
    out.push({
      kind: "refund",
      title: QUESTION_NAMES[a.group],
      group: a.group,
      officialCents: a.officialCents,
    });
  }
  out.push({ kind: "quarter", title: "Whole quarter", familyAsked: spec.familyAsked });
  return { sections: out, info };
}

/** The fixed row a heading names, in this section: by title, short name or "Trip 3". */
export function rowFor(s: Extract<Section, { kind: "lines" }>, heading: string): RowDef | null {
  const t = normWords(heading).replace(/\s*\d+$/, "");
  return (
    s.rows.find(
      (r) =>
        normWords(r.title) === t ||
        (r.numbered != null && normWords(r.numbered) === t) ||
        (r.aliases ?? []).some((a) => normWords(a) === t),
    ) ?? null
  );
}

export const normWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** "1 a, 2 b, 3 c" */
export const numberedChoices = (choices: { words: string }[]) =>
  choices.map((c, i) => `${i + 1} ${c.words}`).join(", ");
