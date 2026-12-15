/**
 * Writes the answer block (ADR-020): blank for the invitation, or filled in from an answer,
 * for the helper page, the plain-words fallback and tests. Plain text only: the email's HTML
 * version shows the same lines in a monospaced box, so what's copied is what's parsed.
 *
 * The block holds lines and nothing else. Labels carry only what must sit beside a line: a
 * choice's range, "needed" where a line is needed, and the length of a text line. Everything
 * else is in the guide: a short part in the email (emailGuide) and the full guide on the site's
 * "How to answer by email" page (blockGuide). Offices see "entries" and "lines"; the code says
 * rows and fields.
 */
import type { Answer, Entry } from "../validation/answer";
import {
  END_MARKER,
  LABELS,
  LIMITS,
  quarterLabel,
  rowMarker,
  sectionHeading,
  sections,
  START_MARKER,
  type Action,
  type BlockSpec,
  type InfoLine,
  type Section,
} from "./fields";
import { questionSet, type QuestionSet, type RowDef } from "./question-sets";

const field = (label: string, value?: string | number | null) =>
  value == null || value === "" ? `${label}:` : `${label}: ${value}`;

const dollars = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

const choiceNumber = <K extends string>(choices: { key: K }[], key?: K | null) =>
  key ? choices.findIndex((c) => c.key === key) + 1 : undefined;

const otherNumber = (choices: { key: string }[]) => choices.findIndex((c) => c.key === "other") + 1;

const upTo = `up to ${LIMITS.words} characters`;

/** Labels as the block writes them. The parser reads them with or without the brackets. */
export function blockLabels(set: QuestionSet) {
  return {
    purpose: `${LABELS.purpose} (1-${set.purposes.length})`,
    arrangement: `${LABELS.arrangement} (1-${set.wellington.length})`,
    arrangementDetail: `${LABELS.arrangementDetail} (needed for ${otherNumber(set.wellington)}; ${upTo})`,
    words: (r: RowDef) =>
      r.wordsRequired
        ? `${LABELS.words} (needed; ${upTo})`
        : `${LABELS.words} (needed for ${otherNumber(set.purposes)}; ${upTo})`,
    vip: `${LABELS.vip} (${upTo})`,
    refundNote: `${LABELS.refundNote} (${upTo})`,
    note: `${LABELS.note} (${upTo})`,
    withdrawNote: `${LABELS.withdrawNote} (shown to readers; ${upTo})`,
  };
}

// ---------------------------------------------------------------------------------------------
// The guide

/** A part of the guide: a heading, then lines, a table or a short example in a box. */
export type GuidePart = {
  heading: string;
  items?: string[];
  table?: { term: string; text: string; group?: string }[];
  example?: string[];
};

/** Choice lists, numbered, as the block asks them. */
function choiceParts(spec: BlockSpec): GuidePart[] {
  const set = questionSet(spec.questionSet);
  const { sections: secs } = sections(spec);
  const labels = blockLabels(set);
  const other = otherNumber(set.purposes);
  const out: GuidePart[] = [];
  if (secs.some((s) => s.kind === "lines")) {
    out.push({
      heading: labels.purpose,
      table: set.purposes.map((p, i) => ({
        term: String(i + 1),
        text: `${cap(p.words)}${i + 1 === other ? " (your own words needed)" : ""}`,
      })),
    });
  }
  if (secs.some((s) => s.kind === "wellington")) {
    out.push({
      heading: labels.arrangement,
      table: set.wellington.map((w, i) => ({
        term: String(i + 1),
        text: `${cap(w.words)}${w.key === "other" ? " (say what on the next line)" : ""}`,
      })),
    });
  }
  return out;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The text lines of the block, by label, for the rule about --- and ===. */
const TEXT_LINES = [
  LABELS.words,
  LABELS.arrangementDetail,
  LABELS.vip,
  LABELS.refundNote,
  LABELS.note,
  LABELS.withdrawNote,
];

/**
 * The short part of the guide for the email: the key rules and the two choice lists, which
 * are needed to fill in the answer form. The rest is on the guide page.
 */
export function emailGuide(spec: BlockSpec, guideUrl: string): GuidePart[] {
  return [
    {
      heading: "Key rules",
      items: [
        "Every line is optional unless its label says needed. Leave anything you don't use blank.",
        "Your rows don't have to add up to the published figure. Under or over, your answer is still published, with a note saying so.",
        "Don't change the lines starting with --- or ===, except to copy a row.",
      ],
    },
    ...choiceParts(spec),
    { heading: "Full guide", items: [`Everything else about the answer form is at ${guideUrl}.`] },
  ];
}

/** The full guide, for the "How to answer by email" page. */
export function blockGuide(spec: BlockSpec): GuidePart[] {
  const set = questionSet(spec.questionSet);
  const { sections: secs } = sections(spec);
  const lines = secs.filter((s): s is Extract<Section, { kind: "lines" }> => s.kind === "lines");
  const has = (k: Section["kind"]) => secs.some((s) => s.kind === k);
  return [
    {
      heading: "How the answer form is laid out",
      items: [
        "The answer form has a heading for each figure, starting ===. Under it are rows, one for each kind of cost, each starting with a --- line. Each row has lines: write your answer after the colon.",
      ],
      example: [
        "=== Domestic travel: $12,340 ===    <- a figure",
        "",
        "--- Own car ---                     <- a row",
        "Amount: 180                         <- a line",
        `${blockLabels(set).purpose}: 2`,
      ],
    },
    {
      heading: "Filling in",
      items: [
        "Every line is optional unless its label says needed. Leave anything you don't use blank.",
        `In a row you use, ${LABELS.amount} and ${LABELS.purpose} are needed.`,
        "For a choice, type its number from the lists below.",
        "If a row covers more than one type of work, copy it from its --- line down to its last line, paste it underneath, and split the amount between the copies.",
        `Use up to ${LIMITS.lines} rows a figure.`,
      ],
    },
    {
      heading: "Amounts",
      items: [
        "Write amounts in dollars, like 1240.50.",
        `For money paid back or a correction, put a minus sign in front, like -200. ${LABELS.purpose} is optional on it; say in your own words what it was.`,
        "Your rows don't have to add up to the published figure. Under or over, your answer is still published, with a note saying so.",
      ],
    },
    {
      heading: "Your own words",
      items: [
        `Each text line takes up to ${LIMITS.words} characters, about 80 words: ${TEXT_LINES.map((l) => `"${l}"`).join(", ")}. "${LABELS.where}" takes up to ${LIMITS.where}.`,
        `Your words can run over several lines. Keep "${LABELS.words}" as the last line of its row, and don't write another line's label (such as "${LABELS.nights}:") after it.`,
        "Don't start a line of your words with --- or ===. Those mark where rows and figures begin, so your words would stop there.",
      ],
    },
    ...choiceParts(spec),
    ...(lines.length
      ? [
          {
            heading: "What each row covers",
            table: lines.flatMap((s) =>
              s.rows.map((r) => ({ group: s.title, term: r.title, text: r.hint ?? "" })),
            ),
          },
        ]
      : []),
    {
      heading: "Notes",
      items: [
        ...(set.purposes.some((p) => p.key === "personal") && lines.length
          ? [
              "Personal is only for flights and other scheduled travel in New Zealand, the one cost the Speaker's rules allow without a parliamentary purpose. Travel between Wellington and home is only for travel in New Zealand.",
            ]
          : []),
        ...(lines.some((s) => s.group === "accommodation_other")
          ? [
              "Other accommodation: stays in Wellington, Hutt, Upper Hutt or Porirua are Wellington accommodation, not this. Include family members who stayed with the MP.",
            ]
          : []),
        ...(has("vip")
          ? [
              "VIP transport is the chauffeur-driven car service. One answer covers the whole amount.",
            ]
          : []),
        ...(has("refund")
          ? [
              "A figure marked as a refund or adjustment is below zero, so there's nothing to explain. Anything worth knowing about it is optional.",
            ]
          : []),
        ...(spec.familyAsked
          ? [
              `${LABELS.familyTrips}: one-way trips by the MP's spouse, partner or children under the travel entitlement, as a whole number.`,
            ]
          : []),
      ],
    },
    {
      heading: "What's published",
      items: [
        "Everything between START OF ANSWER FORM and END OF ANSWER FORM, exactly as you send it. Readers see the answer on the MP's page, and the whole answer form in the raw view.",
        "Your confirmation email has a withdraw link and a withdraw form. Either takes the answer down at once. If you write to us instead, we take it down within 2 working days.",
        "We only remove an answer without your consent for the reasons in our withdrawal policy, such as a court order or someone's private information.",
      ],
    },
  ];
}

/** Figures shown for reference, with nothing to answer. */
export function nothingToAnswer(spec: BlockSpec): InfoLine[] {
  return sections(spec).info;
}

/** The guide as plain text, for the plain-text email and the admin command. */
export function guideText(parts: GuidePart[]): string {
  const out: string[] = [];
  for (const p of parts) {
    out.push("", p.heading.toUpperCase());
    for (const i of p.items ?? []) out.push(`* ${i}`);
    let group: string | undefined;
    for (const t of p.table ?? []) {
      if (t.group && t.group !== group) out.push(`  ${(group = t.group)}:`);
      out.push(t.group ? `    ${t.term}: ${t.text}` : `  ${t.term} ${t.text}`);
    }
    if (p.example) out.push("", ...p.example.map((l) => `    ${l}`));
  }
  return out.join("\n").trim();
}

// ---------------------------------------------------------------------------------------------
// The block

function rowLines(set: QuestionSet, r: RowDef, e?: Entry): string[] {
  const labels = blockLabels(set);
  const amount = e ? `${e.refund ? "-" : ""}${dollars(e.amount_cents)}` : undefined;
  return [
    field(LABELS.amount, amount),
    field(labels.purpose, choiceNumber(set.purposes, e?.purpose)),
    ...(r.trips ? [field(LABELS.trips, e?.trips)] : []),
    ...(r.nights ? [field(LABELS.nights, e?.nights)] : []),
    field(LABELS.where, e?.regions),
    field(labels.words(r), e?.detail),
  ];
}

function sectionLines(s: Section, set: QuestionSet, a?: Answer): string[] {
  const out = [sectionHeading(s)];
  const block = s.kind === "quarter" ? undefined : a?.blocks[s.group];
  const labels = blockLabels(set);
  switch (s.kind) {
    case "wellington":
      out.push(
        field(labels.arrangement, choiceNumber(set.wellington, block?.arrangement)),
        field(labels.arrangementDetail, block?.arrangement_detail),
      );
      break;
    case "lines": {
      const entries = (block?.entries ?? []).filter((e) => (e.part ?? undefined) === s.part);
      const counts = new Map<string, number>();
      const marker = (r: RowDef) => {
        const n = (counts.get(r.kind) ?? 0) + 1;
        counts.set(r.kind, n);
        return rowMarker(r, n);
      };
      if (entries.length) {
        for (const e of entries) {
          const r = s.rows.find((x) => x.kind === e.row_kind) ?? s.rows[0]!;
          out.push("", marker(r), ...rowLines(set, r, e));
        }
      } else {
        for (const r of s.rows) {
          for (let i = 0; i < (r.prefill ?? 1); i++) out.push("", marker(r), ...rowLines(set, r));
        }
      }
      break;
    }
    case "vip":
      out.push(field(labels.vip, block?.vip_detail));
      break;
    case "refund": {
      const note = a?.refunds?.find(
        (r) => r.group === s.group && (r.part ?? undefined) === s.part,
      )?.note;
      out.push(field(labels.refundNote, note));
      break;
    }
    case "quarter":
      if (s.familyAsked) out.push(field(LABELS.familyTrips, a?.family_trips));
      out.push(field(labels.note, a?.note));
      break;
  }
  return out;
}

const header = (spec: BlockSpec, action: Action) => [
  START_MARKER,
  field(LABELS.mp, `${spec.mpName} (${spec.slug})`),
  field(LABELS.quarter, quarterLabel(spec.periodEnd)),
  field(LABELS.action, action),
];

/** The explain block, from START to END: blank, or filled in from an answer. */
export function renderBlock(spec: BlockSpec, answer?: Answer): string {
  const set = questionSet(spec.questionSet);
  const { sections: secs } = sections(spec);
  const lines = header(spec, "explain");
  for (const s of secs) lines.push("", ...sectionLines(s, set, answer));
  lines.push(END_MARKER);
  return lines.join("\n");
}

/**
 * The short block for decline (in the invitation) or withdraw (in the confirmation email),
 * so an office never edits the explain block to do something else.
 */
export function renderActionBlock(
  spec: BlockSpec,
  action: Exclude<Action, "explain">,
  withdrawNote?: string,
): string {
  const set = questionSet(spec.questionSet);
  return [
    ...header(spec, action),
    ...(action === "withdraw" ? [field(blockLabels(set).withdrawNote, withdrawNote)] : []),
    END_MARKER,
  ].join("\n");
}
