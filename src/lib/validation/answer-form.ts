/**
 * The answer form's state: text as typed, row by row. Shared by the form (client) and the
 * page that builds its starting point (server), so it must not be a client module.
 */
import type { Block } from "@/lib/data/disclosure";
import { ARRANGEMENT_ONLY, answerSchema, parseDollars, type Answer } from "@/lib/validation/answer";

export type Row = {
  amount: string;
  purpose: string;
  trips: string;
  nights: string;
  regions: string;
  detail: string;
  arrangement: string;
  /** "domestic" or "international" for split travel, else "". */
  part: string;
};
export type BlockForm = {
  rows: Row[];
  arrangement: string;
  arrangement_detail: string;
  outlier_reason: string;
  outlier_detail: string;
};
export type FormState = { blocks: Record<string, BlockForm>; family_trips: string; note: string };

export const emptyRow = (part = ""): Row => ({
  amount: "",
  purpose: "",
  trips: "",
  nights: "",
  regions: "",
  detail: "",
  arrangement: "",
  part,
});

/** One empty line per part for split travel, else one empty line. */
const startRows = (b: Block): Row[] =>
  b.parts?.length ? b.parts.map((p) => emptyRow(p.part)) : [emptyRow()];
const emptyBlock = (): BlockForm => ({
  rows: [emptyRow()],
  arrangement: "",
  arrangement_detail: "",
  outlier_reason: "",
  outlier_detail: "",
});
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

/** The form's starting point: a saved draft, else the latest answer, else blank. */
export function initialState(blocks: Block[], from?: Answer | FormState | null): FormState {
  if (from && "family_trips" in from && typeof from.family_trips === "string") {
    return fromDraft(blocks, from as FormState);
  }
  const a = from as Answer | undefined;
  const out: FormState = {
    blocks: {},
    family_trips: str(a?.family_trips),
    note: a?.note ?? "",
  };
  for (const b of blocks) {
    const prev = a?.blocks[b.group];
    out.blocks[b.group] = {
      ...emptyBlock(),
      rows: prev?.entries.length
        ? prev.entries.map((e) => ({
            amount: (e.amount_cents / 100).toFixed(2).replace(/\.00$/, ""),
            purpose: e.purpose,
            trips: str(e.trips),
            nights: str(e.nights),
            regions: e.regions ?? "",
            detail: e.detail ?? "",
            arrangement: e.arrangement ?? "",
            part: e.part ?? "",
          }))
        : startRows(b),
      arrangement: prev?.arrangement ?? "",
      arrangement_detail: prev?.arrangement_detail ?? "",
      outlier_reason: prev?.outlier_reason ?? "",
      outlier_detail: prev?.outlier_detail ?? "",
    };
  }
  return out;
}

/** A saved draft, filled out to the form's current shape (fields added since it was saved). */
function fromDraft(blocks: Block[], d: FormState): FormState {
  const out: FormState = { blocks: {}, family_trips: d.family_trips ?? "", note: d.note ?? "" };
  for (const b of blocks) {
    const saved = d.blocks?.[b.group];
    out.blocks[b.group] = {
      ...emptyBlock(),
      ...saved,
      rows: saved?.rows?.length
        ? saved.rows.map((r) => {
            const row = { ...emptyRow(), ...r };
            // A draft saved before travel was split: put its lines under the first part.
            if (b.parts?.length && !b.parts.some((p) => p.part === row.part)) {
              row.part = b.parts[0]!.part;
            }
            return row;
          })
        : startRows(b),
    };
  }
  return out;
}

export const isBlank = (r: Row): boolean =>
  !r.amount.trim() &&
  !r.purpose &&
  !r.detail.trim() &&
  !r.regions.trim() &&
  !r.trips.trim() &&
  !r.nights.trim() &&
  !r.arrangement;
const int = (s: string) => (s.trim() === "" ? null : Number(s.trim()));
const isCount = (s: string) => s.trim() === "" || /^\d+$/.test(s.trim());
const COUNT_ERROR = "A whole number, like 3";

/** Form text to the stored shape. Unreadable amounts are reported rather than guessed. */
export function toAnswer(f: FormState): { answer: Answer; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const blocks: Answer["blocks"] = {};
  for (const [group, b] of Object.entries(f.blocks)) {
    const entries: Answer["blocks"][string]["entries"] = [];
    b.rows.forEach((r, i) => {
      if (group === ARRANGEMENT_ONLY || isBlank(r)) return;
      if (!isCount(r.trips)) errors[`blocks.${group}.entries.${i}.trips`] = COUNT_ERROR;
      if (!isCount(r.nights)) errors[`blocks.${group}.entries.${i}.nights`] = COUNT_ERROR;
      const cents = parseDollars(r.amount);
      if (cents == null)
        errors[`blocks.${group}.entries.${i}.amount_cents`] = "Enter an amount, like 1,250";
      if (!r.purpose) errors[`blocks.${group}.entries.${i}.purpose`] = "Choose a purpose";
      entries.push({
        amount_cents: cents ?? 0,
        purpose: (r.purpose || "other") as Answer["blocks"][string]["entries"][number]["purpose"],
        trips: isCount(r.trips) ? int(r.trips) : null,
        nights: isCount(r.nights) ? int(r.nights) : null,
        regions: r.regions,
        detail: r.detail,
        ...(r.arrangement ? { arrangement: r.arrangement as never } : {}),
        ...(r.part ? { part: r.part as never } : {}),
      });
    });
    blocks[group] = {
      entries,
      ...(b.arrangement ? { arrangement: b.arrangement as never } : {}),
      ...(b.arrangement_detail.trim() ? { arrangement_detail: b.arrangement_detail } : {}),
      ...(b.outlier_reason ? { outlier_reason: b.outlier_reason as never } : {}),
      ...(b.outlier_detail.trim() ? { outlier_detail: b.outlier_detail } : {}),
    };
  }
  if (!isCount(f.family_trips)) errors.family_trips = COUNT_ERROR;
  const answer: Answer = {
    blocks,
    family_trips: isCount(f.family_trips) ? int(f.family_trips) : null,
    note: f.note,
  };
  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      // Entry indexes count only filled rows; map them back to the rows on screen.
      const [, group, , filled, field] = issue.path.map(String);
      if (group && filled !== undefined && field) {
        const rows = f.blocks[group]!.rows;
        const onScreen = rows.map((r, i) => (isBlank(r) ? -1 : i)).filter((i) => i >= 0)[
          Number(filled)
        ];
        errors[`blocks.${group}.entries.${onScreen}.${field}`] ??= issue.message;
      } else {
        errors[issue.path.join(".")] ??= issue.message;
      }
    }
  }
  return { answer, errors };
}
