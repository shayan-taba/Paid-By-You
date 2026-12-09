/**
 * Parser for the Parliamentary Service "Members Expense Disclosure" xlsx (ADR-009).
 *
 * The sheet layout is stable but not fixed: the table can start in a different column,
 * and extra lookup columns (cost centre, name) sometimes sit beside it. So the header
 * row is located by content and columns are mapped by their labels, never by position.
 *
 * Pure functions only, so they can be unit-tested without a file.
 */
import { normaliseName, shortNameKey } from "../../src/lib/data/names";

export { normaliseName };

export type Cell = string | number | boolean | Date | null | undefined;

export const CATEGORIES = [
  "accommodation_wellington",
  "accommodation_other",
  "travel_international",
  "travel_domestic",
  "vip_transport",
  "inter_parliamentary",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Categories that make up the release's "Grand Total" (Inter-Parliamentary is reported separately). */
const GRAND_TOTAL_PARTS: Category[] = [
  "accommodation_wellington",
  "accommodation_other",
  "travel_international",
  "travel_domestic",
  "vip_transport",
];

type Field = Category | "party" | "member" | "grand_total" | "cost_centre" | "display_name";

const LABELS: Record<string, Field> = {
  party: "party",
  member: "member",
  "accommodation|wellington": "accommodation_wellington",
  "accommodation|non wellington": "accommodation_other",
  "travel|international": "travel_international",
  "travel|domestic": "travel_domestic",
  "travel|vip transport": "vip_transport",
  "grand total": "grand_total",
  "new cost centre": "cost_centre",
  "cost centre": "cost_centre",
  name: "display_name",
};

const REQUIRED: Field[] = ["party", "member", "grand_total", ...GRAND_TOTAL_PARTS];

export type ExpenseRow = {
  rowNumber: number; // 1-based row in the sheet, for traceability
  party: string;
  reportedName: string; // as printed, footnote markers removed
  displayName: string | null; // "First Last" lookup column, when present
  costCentre: string | null;
  footnotes: number[];
  amountsCents: Record<Category, number>;
  grandTotalCents: number;
};

export type ParseResult = {
  rows: ExpenseRow[];
  footnotes: Record<number, string>;
  warnings: string[];
};

// Rounding in the source means row and party totals can be off by a dollar or two.
const ROW_TOLERANCE_CENTS = 200;

const norm = (v: Cell) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Split "Brownlee, Gerry (1) (2)" into the clean name and footnote numbers. */
export function splitFootnotes(raw: string): { name: string; footnotes: number[] } {
  const footnotes = [...raw.matchAll(/\((\d+)\)/g)].map((m) => Number(m[1]));
  const name = raw
    .replace(/\(\d+\)/g, "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  return { name, footnotes };
}

/** Whole-dollar cell to cents. Dashes and blanks are zero. Throws on anything else. */
export function toCents(v: Cell): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return Math.round(v * 100);
  const s = String(v).replace(/[$,\s]/g, "");
  if (s === "" || /^-+$/.test(s)) return 0;
  const neg = /^\(.*\)$/.test(s);
  const n = Number(s.replace(/[()]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`Not a money value: ${JSON.stringify(v)}`);
  return Math.round((neg ? -n : n) * 100);
}

function findHeader(rows: Cell[][]): number {
  const i = rows.findIndex(
    (r) => r.some((c) => norm(c) === "party") && r.some((c) => norm(c) === "member"),
  );
  if (i === -1) throw new Error('Header row not found (looking for "Party" and "Member")');
  return i;
}

function mapColumns(top: Cell[], sub: Cell[], warnings: string[]): Map<Field, number> {
  const map = new Map<Field, number>();
  const width = Math.max(top.length, sub.length);
  let parent = "";
  for (let c = 0; c < width; c++) {
    const t = norm(top[c]);
    const s = norm(sub[c]);
    if (t) parent = t;
    else if (!s) parent = "";
    const label = t && s ? `${t}|${s}` : t ? t : parent && s ? `${parent}|${s}` : s;
    if (!label) continue;
    const field =
      LABELS[label] ??
      (label.startsWith("inter-parliamentary") ? "inter_parliamentary" : undefined);
    if (field) map.set(field, c);
    else warnings.push(`Unrecognised column ${c + 1}: "${label}"`);
  }
  const missing = REQUIRED.filter((f) => !map.has(f));
  if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}`);
  return map;
}

export function parseDisclosure(rows: Cell[][]): ParseResult {
  const warnings: string[] = [];
  const footnotes: Record<number, string> = {};
  const h = findHeader(rows);
  const col = mapColumns(rows[h] ?? [], rows[h + 1] ?? [], warnings);
  const get = (r: Cell[], f: Field) => (col.has(f) ? r[col.get(f)!] : undefined);

  const out: ExpenseRow[] = [];
  let party = "";
  let block: ExpenseRow[] = [];

  const checkTotal = (label: string, members: ExpenseRow[], r: Cell[], rowNumber: number) => {
    for (const cat of [...GRAND_TOTAL_PARTS, "inter_parliamentary" as Category]) {
      if (!col.has(cat)) continue;
      const expected = toCents(get(r, cat));
      const actual = members.reduce((sum, m) => sum + m.amountsCents[cat], 0);
      if (Math.abs(expected - actual) > ROW_TOLERANCE_CENTS * Math.max(1, members.length)) {
        warnings.push(
          `Row ${rowNumber} ${label} ${cat}: reported ${expected / 100}, rows sum to ${actual / 100}`,
        );
      }
    }
  };

  for (let i = h + 2; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const rowNumber = i + 1;
    const partyCell = String(get(r, "party") ?? "").trim();
    const memberCell = String(get(r, "member") ?? "").trim();

    if (!memberCell) {
      if (/^grand total$/i.test(partyCell)) checkTotal("Grand Total", out, r, rowNumber);
      else if (/ total$/i.test(partyCell)) {
        checkTotal(partyCell, block, r, rowNumber);
        block = [];
      } else {
        const note = r.map((c) => String(c ?? "").trim()).find((t) => /^\d+\)/.test(t));
        if (note) footnotes[Number(note.match(/^(\d+)\)/)![1])] = note.replace(/^\d+\)\s*/, "");
      }
      continue;
    }

    // A party name starts a new block. Independents each get their own one-row block
    // with no total row, so a missing total is not an error (Grand Total still checks them).
    if (partyCell) {
      party = partyCell;
      block = [];
    }
    if (!party) throw new Error(`Row ${rowNumber}: member "${memberCell}" has no party`);

    const { name, footnotes: notes } = splitFootnotes(memberCell);
    const amountsCents = Object.fromEntries(
      CATEGORIES.map((cat) => [cat, col.has(cat) ? toCents(get(r, cat)) : 0]),
    ) as Record<Category, number>;
    const grandTotalCents = toCents(get(r, "grand_total"));
    const sum = GRAND_TOTAL_PARTS.reduce((s, cat) => s + amountsCents[cat], 0);
    if (Math.abs(sum - grandTotalCents) > ROW_TOLERANCE_CENTS) {
      warnings.push(
        `Row ${rowNumber} ${name}: categories sum to ${sum / 100}, Grand Total is ${grandTotalCents / 100}`,
      );
    }

    const cc = get(r, "cost_centre");
    const dn = get(r, "display_name");
    const row: ExpenseRow = {
      rowNumber,
      party,
      reportedName: name,
      displayName: dn ? String(dn).replace(/\s+/g, " ").trim() : null,
      costCentre: cc ? String(cc).trim() : null,
      footnotes: notes,
      amountsCents,
      grandTotalCents,
    };
    out.push(row);
    block.push(row);
  }

  if (!out.length) throw new Error("No member rows found below the header");
  return { rows: out, footnotes, warnings };
}

export type MpIdentity = { mpId: string; kind: "name" | "cost_centre"; value: string };

/**
 * Match parsed rows to MPs (ADR-013). Cost centre first, then any known name variant.
 * Never guesses: anything unmatched is returned for a person to resolve.
 */
export function matchRows(rows: ExpenseRow[], identities: MpIdentity[]) {
  const byCostCentre = new Map<string, string>();
  const byName = new Map<string, string>();
  const byShort = new Map<string, Set<string>>();
  for (const id of identities) {
    if (id.kind === "cost_centre") byCostCentre.set(id.value.trim(), id.mpId);
    else {
      byName.set(normaliseName(id.value), id.mpId);
      // Surname + first given name, for "Sepuloni, Carmel" vs "Sepuloni, Carmel Jean".
      const key = shortNameKey(id.value);
      if (key) byShort.set(key, (byShort.get(key) ?? new Set()).add(id.mpId));
    }
  }
  const viaShort = (name: string) => {
    const hits = byShort.get(shortNameKey(name) ?? "");
    return hits?.size === 1 ? [...hits][0] : undefined;
  };
  const matched: { row: ExpenseRow; mpId: string }[] = [];
  const unmatched: ExpenseRow[] = [];
  const conflicts: string[] = [];
  for (const row of rows) {
    const viaCc = row.costCentre ? byCostCentre.get(row.costCentre) : undefined;
    const viaName =
      byName.get(normaliseName(row.reportedName)) ??
      (row.displayName ? byName.get(normaliseName(row.displayName)) : undefined) ??
      viaShort(row.reportedName);
    if (viaCc && viaName && viaCc !== viaName) {
      conflicts.push(
        `Row ${row.rowNumber} ${row.reportedName}: cost centre and name point to different MPs`,
      );
      continue;
    }
    const mpId = viaCc ?? viaName;
    if (mpId) matched.push({ row, mpId });
    else unmatched.push(row);
  }
  return { matched, unmatched, conflicts };
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/**
 * Check that a title or URL mentioning months/years agrees with the --from/--to period.
 * Returns a problem description, or null when it agrees or says nothing checkable.
 */
export function checkPeriod(text: string, from: string, to: string): string | null {
  const t = decodeURIComponent(text).toLowerCase();
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const problems: string[] = [];

  const years = [...t.matchAll(/(?<!\d)(20\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  const wantedYears = [start.getUTCFullYear(), end.getUTCFullYear()];
  if (years.length && !years.some((y) => wantedYears.includes(y))) {
    problems.push(`year ${years.join("/")} instead of ${[...new Set(wantedYears)].join("/")}`);
  }

  const months = MONTHS.filter((m) => new RegExp(`(?<![a-z])${m}(?![a-z])`).test(t));
  const wantedStart = MONTHS[start.getUTCMonth()]!;
  const wantedEnd = MONTHS[end.getUTCMonth()]!;
  if (months.length && !(months.includes(wantedStart) && months.includes(wantedEnd))) {
    problems.push(`months ${months.join("/")} instead of ${wantedStart} to ${wantedEnd}`);
  }

  return problems.length ? problems.join("; ") : null;
}

/** First non-empty text cell above the header, e.g. "Members Expense Disclosure - July to September 2026". */
export function findTitle(rows: Cell[][]): string | null {
  for (const r of rows.slice(0, 10)) {
    const cell = r.find((c) => typeof c === "string" && /disclosure/i.test(c));
    if (cell) return String(cell);
  }
  return null;
}
