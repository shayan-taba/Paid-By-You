/**
 * Expense column mappings (ADR-009, ADR-016).
 *
 * Each source file has a header; each header label maps either to a role (party, member,
 * cost centre, name, ignore) or to an amount: a fine category (key), one of the fixed
 * comparison groups, and whether it counts towards the file's own total. The mappings are
 * data in config/expense-columns.json, so a new layout needs a new entry there, not code.
 */
import { z } from "zod";

export const EXPENSE_SOURCES = ["parliament", "executive"] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

/** Fixed on purpose: charts and sums only ever use these. Matches the expense_group enum. */
export const EXPENSE_GROUPS = [
  "accommodation_wellington",
  "accommodation_other",
  "travel",
  "total",
  "reported_separately",
] as const;
export type ExpenseGroup = (typeof EXPENSE_GROUPS)[number];

export const GROUP_NAMES: Record<ExpenseGroup, string> = {
  accommodation_wellington: "Wellington accommodation",
  accommodation_other: "Other accommodation",
  travel: "Travel",
  total: "Total",
  reported_separately: "Reported separately",
};

export const COLUMN_ROLES = ["party", "member", "cost_centre", "display_name", "ignore"] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

const base = {
  source: z.enum(EXPENSE_SOURCES),
  label: z.string().min(1),
  note: z.string().optional(),
};

export const columnMappingSchema = z.union([
  z.object({ ...base, role: z.enum(COLUMN_ROLES) }).strict(),
  z
    .object({
      ...base,
      key: z.string().regex(/^[a-z0-9_]+$/),
      group: z.enum(EXPENSE_GROUPS),
      name: z.string().min(1),
      inTotal: z.boolean(),
    })
    .strict()
    .refine((m) => !(m.inTotal && (m.group === "total" || m.group === "reported_separately")), {
      message: "total and reported_separately columns can't count towards the total",
    }),
]);
export type ColumnMapping = z.infer<typeof columnMappingSchema>;
export type AmountMapping = Extract<ColumnMapping, { key: string }>;

export const mappingFileSchema = z.object({ columns: z.array(columnMappingSchema) });

export const isAmount = (m: ColumnMapping): m is AmountMapping => "key" in m;

/**
 * Header labels for comparison: lower case, one line, single spaces, and without the
 * reference markers DIA adds ("( A )", "(B)"). Two-row headers are joined with "|":
 * "travel|domestic".
 */
export function normaliseLabel(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\(\s*[a-z0-9]\s*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export type MappingIndex = {
  lookup(source: ExpenseSource, label: string): ColumnMapping | undefined;
  /** Sources whose member column has this label, to tell the files apart. */
  sourcesForMemberLabel(label: string): ExpenseSource[];
  all: ColumnMapping[];
};

export function indexMappings(all: ColumnMapping[]): MappingIndex {
  const map = new Map<string, ColumnMapping>();
  for (const m of all) {
    const k = `${m.source}\u0000${normaliseLabel(m.label)}`;
    if (map.has(k)) throw new Error(`Duplicate mapping for ${m.source} "${m.label}"`);
    map.set(k, m);
  }
  return {
    lookup: (source, label) => map.get(`${source}\u0000${normaliseLabel(label)}`),
    sourcesForMemberLabel: (label) =>
      all
        .filter(
          (m) =>
            "role" in m && m.role === "member" && normaliseLabel(m.label) === normaliseLabel(label),
        )
        .map((m) => m.source),
    all,
  };
}

/** "travel|ferry" -> "travel_ferry". */
export const keyFromLabel = (label: string) =>
  normaliseLabel(label)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60);

/** "travel|ferry" -> "Travel: ferry". */
export const nameFromLabel = (label: string) => {
  const s = normaliseLabel(label).replace("|", ": ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
