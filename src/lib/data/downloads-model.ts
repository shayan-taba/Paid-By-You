/**
 * The data downloads (charter J1, ADR-018): which rows each file holds and what each column
 * means. Pure functions over the same shapes the pages use (QuarterFigures, InvitationView),
 * so a download matches what the site shows. The data page lists these same column
 * definitions, so the documentation can't drift from the files.
 */
import { z } from "zod";
import { STATES, type DisclosureState } from "@/components/disclosure/identity";
import { currentAnswer } from "@/components/disclosure/remainderTotal";
import { centsToDollars, type CsvColumn } from "@/lib/csv";
import type { AnswerVersion, InvitationView } from "@/lib/data/disclosure";
import { EXPENSE_SOURCES, GROUP_NAMES, type ExpenseSource } from "@/lib/data/expense-columns";
import {
  explanationState,
  invitationFor,
  notes,
  quarterKey,
  sortName,
  type MpRow,
  type QuarterFigures,
} from "@/lib/data/public-model";
import {
  COMPARED_GROUPS,
  MIN_PEERS,
  PEER_NAMES,
  type ComparedGroup,
  type ComparisonRow,
} from "@/lib/data/compare-model";
import { nzIsoDate } from "@/lib/format";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  OUTLIER_REASONS,
  PURPOSES,
  remainders,
  TRAVEL_PARTS,
  VIP_PART,
  type Entry,
  type Remainder,
} from "@/lib/validation/answer";

export const SOURCE_NAMES: Record<ExpenseSource, string> = {
  parliament: "Parliamentary Service",
  executive: "Department of Internal Affairs",
};

/* ------------------------------------------------------------------------------------------
 * Choosing MPs and quarters
 * ---------------------------------------------------------------------------------------- */

const SLUG = /^[a-z0-9-]+$/;
const QUARTER = /^\d{4}-q[1-4]$/;

/** Which rows a download holds. Null means "all". */
export type Filter = {
  mps: string[] | null;
  quarters: string[] | null;
  from: string | null;
  to: string | null;
  source: ExpenseSource | null;
};

export const ALL: Filter = { mps: null, quarters: null, from: null, to: null, source: null };

/** "a,b" and repeated parameters both work: ?mp=a&mp=b or ?mp=a,b. */
const list = (params: URLSearchParams, name: string) => {
  const values = params
    .getAll(name)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return values.length ? [...new Set(values)] : null;
};

const filterSchema = z
  .object({
    mps: z
      .array(z.string().regex(SLUG, "An MP is named by their page address, like jane-smith"))
      .nullable(),
    quarters: z.array(z.string().regex(QUARTER, "A quarter is written like 2026-q3")).nullable(),
    from: z.string().regex(QUARTER, "from is a quarter, like 2026-q1").nullable(),
    to: z.string().regex(QUARTER, "to is a quarter, like 2026-q4").nullable(),
    source: z.enum(EXPENSE_SOURCES, "source is parliament or executive").nullable(),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, "from must not be after to");

export const FILTER_PARAMS = ["mp", "quarter", "from", "to", "source"] as const;

/** Reads the query string. Unknown parameters are an error, so a typo never goes unnoticed. */
export function parseFilter(
  params: URLSearchParams,
): { ok: true; filter: Filter } | { ok: false; error: string } {
  const unknown = [...new Set(params.keys())].filter(
    (k) => !(FILTER_PARAMS as readonly string[]).includes(k),
  );
  if (unknown.length) {
    return {
      ok: false,
      error: `Unknown parameter ${unknown.join(", ")}. Use ${FILTER_PARAMS.join(", ")}.`,
    };
  }
  const one = (name: string) => list(params, name)?.at(-1) ?? null;
  const parsed = filterSchema.safeParse({
    mps: list(params, "mp"),
    quarters: list(params, "quarter"),
    from: one("from"),
    to: one("to"),
    source: one("source"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  return { ok: true, filter: parsed.data };
}

export function matchesQuarter(f: Filter, key: string): boolean {
  return (
    (!f.quarters || f.quarters.includes(key)) &&
    (!f.from || key >= f.from) &&
    (!f.to || key <= f.to)
  );
}

const matchesFigures = (f: Filter, mp: MpRow, q: QuarterFigures) =>
  (!f.mps || f.mps.includes(mp.slug)) &&
  (!f.source || f.source === q.source) &&
  matchesQuarter(f, quarterKey(q.periodEnd));

/** The download's address with these choices, for links: /data/expenses.csv?mp=jane-smith. */
export function downloadHref(file: string, f: Partial<Filter> = {}): string {
  const params = new URLSearchParams();
  if (f.mps?.length) params.set("mp", f.mps.join(","));
  if (f.quarters?.length) params.set("quarter", f.quarters.join(","));
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  if (f.source) params.set("source", f.source);
  const q = params.toString().replace(/%2C/g, ",");
  return `/data/${file}${q ? `?${q}` : ""}`;
}

/** paid-by-you-expenses-jane-smith-2026-q3.csv: says what's in it, safe on every system. */
export function fileName(dataset: string, f: Filter): string {
  const parts = ["paid-by-you", dataset];
  if (f.mps?.length === 1) parts.push(f.mps[0]!);
  if (f.quarters?.length === 1) parts.push(f.quarters[0]!);
  else if (f.from || f.to) parts.push(`${f.from ?? "start"}-to-${f.to ?? "latest"}`);
  if (f.source) parts.push(f.source);
  return `${parts.join("-")}.csv`;
}

/* ------------------------------------------------------------------------------------------
 * Columns shared by the expense files
 * ---------------------------------------------------------------------------------------- */

type FigureRow = { mp: MpRow; q: QuarterFigures; origin: string };

const who = <R extends FigureRow>(): CsvColumn<R>[] => [
  {
    name: "mp",
    description: "The MP's name as the site shows it.",
    text: true,
    value: (r) => r.mp.full_name,
  },
  {
    name: "party",
    description: "Party as printed in the release for that quarter.",
    text: true,
    value: (r) => r.q.reportedParty ?? r.mp.party,
  },
  {
    name: "quarter",
    description:
      "The calendar quarter the period ends in, like 2026-q3. Also the quarter's page address.",
    value: (r) => quarterKey(r.q.periodEnd),
  },
  {
    name: "period_start",
    description: "First day of the period the release covers.",
    value: (r) => r.q.periodStart,
  },
  {
    name: "period_end",
    description: "Last day of the period the release covers.",
    value: (r) => r.q.periodEnd,
  },
  {
    name: "source",
    description:
      "Who paid and published the figures: Parliamentary Service, or Department of Internal Affairs while a minister. Never add the two together: they cover different things.",
    value: (r) => SOURCE_NAMES[r.q.source],
  },
];

const provenance = <R extends FigureRow>(): CsvColumn<R>[] => [
  {
    name: "data_version",
    description: "Version of the release: 1 when first published, 2 or more after a correction.",
    value: (r) => r.q.version,
  },
  {
    name: "published_on",
    description: "Date (New Zealand time) this version of the release was published on this site.",
    value: (r) => nzIsoDate(r.q.publishedAt),
  },
  {
    name: "source_url",
    description: "The official spreadsheet these figures come from.",
    value: (r) => r.q.xlsxUrl,
  },
  {
    name: "source_pdf_url",
    description: "The official PDF of the same release, where there is one.",
    value: (r) => r.q.pdfUrl,
  },
  {
    name: "page_url",
    description: "The quarter's page on this site.",
    value: (r) => `${r.origin}/mps/${r.mp.slug}/${quarterKey(r.q.periodEnd)}`,
  },
];

const byNewest = (a: FigureRow, b: FigureRow) =>
  b.q.periodEnd.localeCompare(a.q.periodEnd) ||
  sortName(a.mp.full_name).localeCompare(sortName(b.mp.full_name)) ||
  EXPENSE_SOURCES.indexOf(a.q.source) - EXPENSE_SOURCES.indexOf(b.q.source);

export type MpData = {
  mp: MpRow;
  spending: QuarterFigures[];
  invitations: InvitationView[];
  /** This MP's rows of the figure_comparisons view: peer medians and flags (ADR-019). */
  comparisons?: ComparisonRow[];
};

/* ------------------------------------------------------------------------------------------
 * expenses.csv: one row per MP, quarter and source, as in the MP's table
 * ---------------------------------------------------------------------------------------- */

export type ExpenseRow = FigureRow & {
  notes: string[];
  state: DisclosureState | null;
  /** The comparison for each group, where the figure has one. */
  cmp: Partial<Record<ComparedGroup, ComparisonRow>>;
};

const CATEGORY_NAMES: Record<ComparedGroup, string> = {
  accommodation_wellington: "Wellington accommodation",
  accommodation_other: "other accommodation",
  travel: "travel",
  total: "the total",
};

/** Peer group, medians and flags, as on the compare page (ADR-019). */
const comparisonColumns: CsvColumn<ExpenseRow>[] = [
  {
    name: "peer_group",
    description:
      "Who this MP is compared with that quarter: electorate MPs or list MPs (by the seat held that quarter), or ministers for DIA figures.",
    value: (r) => {
      const c = Object.values(r.cmp)[0];
      return c ? PEER_NAMES[c.peer_group] : null;
    },
  },
  ...COMPARED_GROUPS.map((g): CsvColumn<ExpenseRow> => ({
    name: `${g}_peer_median_nzd`,
    description: `Median of ${CATEGORY_NAMES[g]} for the peer group that quarter, among MPs with a figure above zero, from the latest version of the release. Blank when nobody in the group had one.`,
    value: (r) => centsToDollars(r.cmp[g]?.peer_median_cents ?? null),
  })),
  ...COMPARED_GROUPS.filter((g) => g !== "total").map((g): CsvColumn<ExpenseRow> => ({
    name: `${g}_over_2x_peer_median`,
    description: `yes when ${CATEGORY_NAMES[g]} is more than twice the peer median and at least ${MIN_PEERS} MPs in the group have a figure above zero; otherwise no. A comparison, not a finding either way.`,
    value: (r) => (r.cmp[g] ? (r.cmp[g]!.flagged ? "yes" : "no") : null),
  })),
];

const group =
  (g: keyof QuarterFigures["groups"]) =>
  (r: ExpenseRow): string =>
    centsToDollars(r.q.groups[g] ?? 0);

export const EXPENSE_COLUMNS: CsvColumn<ExpenseRow>[] = [
  ...who<ExpenseRow>(),
  {
    name: "accommodation_wellington_nzd",
    description: "Wellington accommodation, in New Zealand dollars to the cent.",
    value: group("accommodation_wellington"),
  },
  {
    name: "accommodation_other_nzd",
    description: "Other accommodation.",
    value: group("accommodation_other"),
  },
  {
    name: "travel_nzd",
    description: "Travel: every travel column added together.",
    value: group("travel"),
  },
  { name: "total_nzd", description: "The release's own total.", value: group("total") },
  {
    name: "reported_separately_nzd",
    description:
      "Shown beside the total but not part of it: inter-parliamentary travel (Parliamentary Service) or Cabinet-approved international travel (DIA).",
    value: group("reported_separately"),
  },
  ...comparisonColumns,
  {
    name: "explanation",
    description:
      "Where the office's explanation stands: Answered, Answered late, Invited, Declined, No response, Withdrawn or Not asked. Blank when the figures are nil and nobody was asked. The words are in explanations.csv.",
    value: (r) => (r.state ? STATES[r.state].label : null),
  },
  {
    name: "notes",
    description:
      "The notes the site shows beside the figures, including the release's footnotes, separated by a vertical bar.",
    text: true,
    value: (r) => r.notes.join(" | "),
  },
  ...provenance<ExpenseRow>(),
];

export function expenseRows(data: MpData[], f: Filter, origin: string): ExpenseRow[] {
  return data
    .flatMap(({ mp, spending, invitations, comparisons = [] }) => {
      const byRelease = Map.groupBy(comparisons, (c) => c.release_id);
      return spending
        .filter((q) => matchesFigures(f, mp, q))
        .map((q) => ({
          mp,
          q,
          origin,
          notes: notes(q, spending),
          state: explanationState(q, invitations),
          cmp: Object.fromEntries(
            (byRelease.get(q.releaseId) ?? []).map((c) => [c.comparison_group, c]),
          ) as ExpenseRow["cmp"],
        }));
    })
    .sort(byNewest);
}

/* ------------------------------------------------------------------------------------------
 * expense-columns.csv: every column as published, one row each
 * ---------------------------------------------------------------------------------------- */

export type ColumnRow = FigureRow & { column: QuarterFigures["columns"][number] };

export const COLUMN_COLUMNS: CsvColumn<ColumnRow>[] = [
  ...who<ColumnRow>(),
  {
    name: "column",
    description: "The column's name, as on the quarter's page.",
    value: (r) => r.column.name,
  },
  {
    name: "group",
    description:
      "Which figure in expenses.csv it is part of: Wellington accommodation, Other accommodation, Travel, Total or Reported separately.",
    value: (r) => GROUP_NAMES[r.column.group],
  },
  {
    name: "amount_nzd",
    description: "The amount as published, to the cent.",
    value: (r) => centsToDollars(r.column.amountCents),
  },
  ...provenance<ColumnRow>(),
];

export function columnRows(data: MpData[], f: Filter, origin: string): ColumnRow[] {
  return data
    .flatMap(({ mp, spending }) =>
      spending.filter((q) => matchesFigures(f, mp, q)).map((q) => ({ mp, q, origin })),
    )
    .sort(byNewest)
    .flatMap((r) => r.q.columns.map((column) => ({ ...r, column })));
}

/* ------------------------------------------------------------------------------------------
 * explanations.csv: what each office said, one row per thing said
 * ---------------------------------------------------------------------------------------- */

/** One thing an office said about one figure, or a single row when there's no answer. */
export type ExplanationItem = {
  item: string | null;
  figure?: string;
  figureCents?: number | null;
  lineNo?: number;
  amountCents?: number;
  typeOfWork?: string;
  trips?: number | null;
  nights?: number | null;
  stay?: string;
  where?: string;
  reason?: string;
  words?: string;
};

export type ExplanationRow = ExplanationItem & {
  mp: MpRow;
  party: string | null;
  inv: InvitationView;
  answer: AnswerVersion | undefined;
  origin: string;
};

/** Labels match the published answer's, so a row reads the same as the page. */
export const ITEMS = {
  expense: "Expense",
  refund: "Refund or adjustment",
  notDescribed: "Not described",
  stayed: "Where they stayed",
  vip: "What the VIP transport was for",
  reason: "Reason given",
  aboutRefund: "About the refund",
  family: "Family travel",
  note: "Note for readers",
} as const;

function lines(
  entries: Entry[],
  figure: string,
  figureCents: number,
  r: Remainder,
): ExplanationItem[] {
  const out: ExplanationItem[] = entries.map((e, i) => ({
    item: e.refund ? ITEMS.refund : ITEMS.expense,
    figure,
    figureCents,
    lineNo: i + 1,
    amountCents: e.refund ? -e.amount_cents : e.amount_cents,
    typeOfWork: e.purpose ? PURPOSES[e.purpose] : undefined,
    trips: e.trips,
    nights: e.nights,
    stay: e.arrangement ? ARRANGEMENTS[e.arrangement] : undefined,
    where: e.regions,
    words: e.detail,
  }));
  if (r.notDescribed > 0) {
    out.push({ item: ITEMS.notDescribed, figure, figureCents, amountCents: r.notDescribed });
  }
  return out;
}

/**
 * Everything the current answer says, figure by figure in the order the page shows it.
 * For each figure, the expenses less refunds plus "Not described" add up to the figure
 * (unless the expenses go past it). An invitation with no answer to show is one row, with
 * its status and nothing else; withdrawn and earlier versions are left out, as on the page.
 */
export function explanationItems(inv: InvitationView): ExplanationItem[] {
  const v = currentAnswer(inv);
  if (!v) return [{ item: null }];
  const answer = v.answer;
  const left = remainders(
    inv.blocks.map((b) => ({ group: b.group, officialCents: b.officialCents, parts: b.parts })),
    answer,
  );
  const refundNote = (group: string, part?: string) =>
    (answer.refunds ?? []).find((x) => x.group === group && (x.part ?? "") === (part ?? ""));
  const out: ExplanationItem[] = [];

  for (const b of inv.blocks) {
    const a = answer.blocks[b.group];
    const name = GROUP_NAMES[b.group];
    const r = left[b.group]!;
    if (b.group === ARRANGEMENT_ONLY) {
      if (a?.arrangement) {
        out.push({
          item: ITEMS.stayed,
          figure: name,
          figureCents: b.officialCents,
          amountCents: r.described,
          stay: ARRANGEMENTS[a.arrangement],
          words: a.arrangement_detail,
        });
      }
      if (r.notDescribed > 0) {
        out.push({
          item: ITEMS.notDescribed,
          figure: name,
          figureCents: b.officialCents,
          amountCents: r.notDescribed,
        });
      }
    } else if (b.parts?.length) {
      for (const p of b.parts.filter((x) => x.officialCents !== 0)) {
        const figure = TRAVEL_PARTS[p.part];
        if (p.officialCents < 0) {
          const note = refundNote(b.group, p.part);
          if (note)
            out.push({
              item: ITEMS.aboutRefund,
              figure,
              figureCents: p.officialCents,
              words: note.note,
            });
        } else if (p.part === VIP_PART) {
          // One description covers the whole VIP amount, like the Wellington arrangement.
          const pr = r.parts![p.part]!;
          if (a?.vip_detail) {
            out.push({
              item: ITEMS.vip,
              figure,
              figureCents: p.officialCents,
              amountCents: pr.described,
              words: a.vip_detail,
            });
          }
          if (pr.notDescribed > 0) {
            out.push({
              item: ITEMS.notDescribed,
              figure,
              figureCents: p.officialCents,
              amountCents: pr.notDescribed,
            });
          }
        } else {
          const own = (a?.entries ?? []).filter((e) => e.part === p.part);
          out.push(...lines(own, figure, p.officialCents, r.parts![p.part]!));
        }
      }
    } else {
      out.push(...lines(a?.entries ?? [], name, b.officialCents, r));
    }
    if (a?.outlier_reason) {
      out.push({
        item: ITEMS.reason,
        figure: name,
        figureCents: b.officialCents,
        reason: OUTLIER_REASONS[a.outlier_reason],
        words: a.outlier_detail,
      });
    }
  }

  // Words about a figure below zero that wasn't asked about.
  for (const x of answer.refunds ?? []) {
    if (x.part || inv.blocks.some((b) => b.group === x.group)) continue;
    out.push({
      item: ITEMS.aboutRefund,
      figure: GROUP_NAMES[x.group as keyof typeof GROUP_NAMES] ?? x.group,
      figureCents: inv.adjustments.find((adj) => adj.group === x.group)?.officialCents ?? null,
      words: x.note,
    });
  }
  if (answer.family_trips != null) out.push({ item: ITEMS.family, trips: answer.family_trips });
  if (answer.note) out.push({ item: ITEMS.note, words: answer.note });
  return out;
}

export const EXPLANATION_COLUMNS: CsvColumn<ExplanationRow>[] = [
  {
    name: "mp",
    description: "The MP's name as the site shows it.",
    text: true,
    value: (r) => r.mp.full_name,
  },
  {
    name: "party",
    description: "Party as printed in the release for that quarter.",
    text: true,
    value: (r) => r.party,
  },
  {
    name: "quarter",
    description: "The quarter asked about, like 2027-q1.",
    value: (r) => quarterKey(r.inv.round.periodEnd),
  },
  {
    name: "period_start",
    description: "First day of the period asked about.",
    value: (r) => r.inv.round.periodStart,
  },
  {
    name: "period_end",
    description: "Last day of the period asked about.",
    value: (r) => r.inv.round.periodEnd,
  },
  {
    name: "status",
    description:
      "Answered, Answered late, Invited, Declined, No response or Withdrawn. Offices without an answer to show have one row with only their status.",
    value: (r) => STATES[r.inv.status].label,
  },
  {
    name: "item",
    description:
      "What the row is: Expense, Refund or adjustment, Not described (the part of the figure the office didn't describe), Where they stayed, What the VIP transport was for, Reason given, About the refund, Family travel or Note for readers.",
    value: (r) => r.item,
  },
  {
    name: "figure",
    description:
      "The official figure the row is about, like Travel, Domestic travel or Wellington accommodation.",
    value: (r) => r.figure,
  },
  {
    name: "figure_nzd",
    description: "That official figure as the office was shown it, to the cent.",
    value: (r) => centsToDollars(r.figureCents),
  },
  {
    name: "line",
    description: "The expense or refund or adjustment's number within its figure, as on the page.",
    value: (r) => r.lineNo,
  },
  {
    name: "amount_nzd",
    description:
      "The amount the row accounts for. Refunds and adjustments are negative. For each figure, the rows' amounts add up to the figure.",
    value: (r) => centsToDollars(r.amountCents),
  },
  {
    name: "type_of_work",
    description: "The type of work the office chose.",
    value: (r) => r.typeOfWork,
  },
  { name: "trips", description: "Number of trips, where given.", value: (r) => r.trips },
  { name: "nights", description: "Number of nights, where given.", value: (r) => r.nights },
  {
    name: "stay",
    description: "Type of stay, or where the MP stayed in Wellington.",
    value: (r) => r.stay,
  },
  {
    name: "where",
    description: "Where, in the office's words (regions or countries).",
    text: true,
    value: (r) => r.where,
  },
  {
    name: "reason",
    description: "The reason the office chose for a figure flagged as unusual.",
    value: (r) => r.reason,
  },
  {
    name: "in_their_words",
    description: "The office's own words, exactly as published.",
    text: true,
    value: (r) => r.words,
  },
  {
    name: "answer_version",
    description:
      "Version of the answer: 2 or more after the office edited it. Earlier versions are on the page.",
    value: (r) => r.answer?.version,
  },
  {
    name: "answered_on",
    description: "Date (New Zealand time) this version was submitted.",
    value: (r) => (r.answer ? nzIsoDate(r.answer.submittedAt) : null),
  },
  {
    name: "sent_by",
    description: "Online form, or Email (a reply entered by us).",
    value: (r) => (r.answer ? (r.answer.channel === "email" ? "Email" : "Online form") : null),
  },
  {
    name: "answer_url",
    description: "Where the answer is published on this site.",
    value: (r) =>
      `${r.origin}/mps/${r.mp.slug}/${quarterKey(r.inv.round.periodEnd)}#answer-${r.inv.round.source}`,
  },
];

export function explanationRows(data: MpData[], f: Filter, origin: string): ExplanationRow[] {
  return data
    .flatMap(({ mp, spending, invitations }) =>
      invitations
        .filter(
          (inv) =>
            (!f.mps || f.mps.includes(mp.slug)) &&
            (!f.source || f.source === inv.round.source) &&
            matchesQuarter(f, quarterKey(inv.round.periodEnd)),
        )
        .map((inv) => {
          const q = spending.find((s) => invitationFor(s, [inv]));
          return { mp, inv, party: q?.reportedParty ?? mp.party };
        }),
    )
    .sort(
      (a, b) =>
        b.inv.round.periodEnd.localeCompare(a.inv.round.periodEnd) ||
        sortName(a.mp.full_name).localeCompare(sortName(b.mp.full_name)),
    )
    .flatMap(({ mp, inv, party }) =>
      explanationItems(inv).map((item) => ({
        ...item,
        mp,
        party,
        inv,
        answer: currentAnswer(inv),
        origin,
      })),
    );
}

/* ------------------------------------------------------------------------------------------
 * The three files
 * ---------------------------------------------------------------------------------------- */

export const DATASETS = {
  expenses: {
    file: "expenses.csv",
    name: "expenses",
    title: "Expenses",
    summary: "One row per MP, quarter and source: the figures in each MP's table.",
  },
  columns: {
    file: "expense-columns.csv",
    name: "expense-columns",
    title: "Every column as published",
    summary:
      "One row per column of each release, such as domestic and international travel, as on each quarter's page.",
  },
  explanations: {
    file: "explanations.csv",
    name: "explanations",
    title: "Explanations",
    summary:
      "What each office said, one row per expense, refund or adjustment, or answer, as published.",
  },
} as const;

export type DatasetKey = keyof typeof DATASETS;
