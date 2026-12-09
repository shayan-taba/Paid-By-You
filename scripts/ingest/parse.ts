/**
 * Parser for expense releases: Parliament's "Members Expense Disclosure" xlsx (ADR-009)
 * and DIA's "Members of the Executive Expenses" xlsx (ADR-016).
 *
 * Layouts move around: the table can start in column A or D, Parliament added cost centre
 * and name columns and swapped "Air"/"Surface" for "International"/"Domestic", and DIA has
 * its own columns, party heading rows and letter footnotes. So the header row is found by
 * content and every column is looked up in the mappings (config/expense-columns.json).
 * Nothing is mapped by position, and a label the mappings don't know is returned as
 * unknown, never guessed.
 *
 * Pure functions only, so they can be unit-tested without a file.
 */
import {
  isAmount,
  normaliseLabel,
  type AmountMapping,
  type ColumnMapping,
  type ExpenseSource,
  type MappingIndex,
} from "../../src/lib/data/expense-columns";
import { normaliseName, shortNameKeys } from "../../src/lib/data/names";

export { normaliseName };

export type Cell = string | number | boolean | Date | null | undefined;

export type FoundColumn = { index: number; label: string; mapping: ColumnMapping | null };

export type ExpenseRow = {
  rowNumber: number; // 1-based row in the sheet, for traceability
  party: string;
  reportedName: string; // as printed, footnote markers removed
  displayName: string | null; // "First Last" lookup column, when present
  costCentre: string | null;
  footnotes: string[]; // "4" in Parliament's files, "C" in DIA's
  amountsCents: Record<string, number>; // by column label
};

export type ParseResult = {
  source: ExpenseSource;
  columns: FoundColumn[];
  /** Labelled columns the mappings don't cover, with a few values to help decide. */
  unknown: { label: string; column: number; samples: string[] }[];
  rows: ExpenseRow[];
  footnotes: Record<string, string>;
  notes: string[];
  warnings: string[];
};

// Rounding in the source means row and party totals can be off by a dollar or two.
const ROW_TOLERANCE_CENTS = 200;

const text = (v: Cell) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();
const isBlank = (v: Cell) => text(v) === "";

/** Same name in any order: "Georgie Dansey" and "Dansey, Georgie". One may have extra given names. */
function sameWords(a: string, b: string): boolean {
  const words = (s: string) =>
    new Set(
      normaliseName(s)
        .split(/[^a-z]+/)
        .filter((w) => w.length > 1),
    );
  const x = words(a);
  const y = words(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  return small.size > 0 && [...small].every((w) => big.has(w));
}

/** Column letter for messages: 0 -> "A". */
export const columnLetter = (i: number): string =>
  (i >= 26 ? columnLetter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Split "Brownlee, Gerry (1) (2)" into the clean name and footnote markers. */
export function splitFootnotes(raw: string): { name: string; footnotes: string[] } {
  const footnotes = [...raw.matchAll(/\(\s*(\d+|[A-Z])\s*\)/g)].map((m) => m[1]!);
  const name = raw
    .replace(/\(\s*(\d+|[A-Z])\s*\)/g, "")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  return { name, footnotes };
}

/** Dollar cell to cents. Dashes and blanks are zero. Throws on anything else. */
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

const NOTE = /^(?:(\d+)\)|\(\s*([A-Z])\s*\))\s*(.*)$/;
const TOTAL = /^(?:grand )?total\b|\btotal$/i;
const GRAND_TOTAL = /^grand total$|^total\b/i;

function findHeader(rows: Cell[][], mappings: MappingIndex, only?: ExpenseSource) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i] ?? [];
    for (let c = 0; c < r.length; c++) {
      const sources = mappings
        .sourcesForMemberLabel(normaliseLabel(r[c]))
        .filter((s) => !only || s === only);
      if (sources.length === 1) return { row: i, memberCol: c, source: sources[0]! };
    }
  }
  throw new Error(
    "Header row not found: no cell matches a member column in config/expense-columns.json",
  );
}

export function parseDisclosure(
  rows: Cell[][],
  mappings: MappingIndex,
  only?: ExpenseSource,
): ParseResult {
  const warnings: string[] = [];
  const footnotes: Record<string, string> = {};
  const notes: string[] = [];
  const { row: h, memberCol, source } = findHeader(rows, mappings, only);
  const top = rows[h] ?? [];
  const partyCol = top.findIndex((c) => {
    const m = mappings.lookup(source, normaliseLabel(c));
    return !!m && "role" in m && m.role === "party";
  });

  // A second header row ("Wellington", "Non Wellington") has labels away from the name
  // columns and no figures. DIA's single header is followed by a party heading instead.
  const next = rows[h + 1] ?? [];
  const hasSub =
    !next.some((c) => typeof c === "number") &&
    next.some((c, i) => !isBlank(c) && i !== memberCol && i !== partyCol);
  const sub = hasSub ? next : [];

  const columns: FoundColumn[] = [];
  const width = Math.max(top.length, sub.length);
  let parent = "";
  for (let c = 0; c < width; c++) {
    const t = normaliseLabel(top[c]);
    // A top label spans sub-labels only if the next column continues it (empty on top,
    // labelled below). Otherwise it's a one-column header merged down, and anything in the
    // hidden cell under it is ignored: the April-June 2025 file has "Grand Total" there.
    const spans = !!t && !normaliseLabel(top[c + 1]) && !!normaliseLabel(sub[c + 1]);
    const s = t && !spans ? "" : normaliseLabel(sub[c]);
    if (t) parent = t;
    else if (!s) parent = "";
    const label = t && s ? `${t}|${s}` : t ? t : parent && s ? `${parent}|${s}` : s;
    if (!label) continue;
    columns.push({ index: c, label, mapping: mappings.lookup(source, label) ?? null });
  }

  const first = h + (hasSub ? 2 : 1);
  const unknown = columns
    .filter((c) => !c.mapping)
    .map((c) => ({
      label: c.label,
      column: c.index,
      samples: rows
        .slice(first)
        .map((r) => text(r[c.index]))
        .filter(Boolean)
        .slice(0, 3),
    }));

  const amountCols = columns.filter(
    (c): c is FoundColumn & { mapping: AmountMapping } => !!c.mapping && isAmount(c.mapping),
  );
  if (!amountCols.length) throw new Error("No amount columns recognised in the header");
  const roleCol = (role: string) =>
    columns.find((c) => c.mapping && "role" in c.mapping && c.mapping.role === role)?.index;
  const ccCol = roleCol("cost_centre");
  const nameCol = roleCol("display_name");
  const totalCol = amountCols.find((c) => c.mapping.group === "total");
  const labelled = new Set(columns.map((c) => c.index));

  const out: ExpenseRow[] = [];
  let party = "";
  let block: ExpenseRow[] = [];
  let finished = false;

  const checkTotals = (label: string, members: ExpenseRow[], r: Cell[], rowNumber: number) => {
    for (const col of amountCols) {
      const expected = toCents(r[col.index]);
      const actual = members.reduce((sum, m) => sum + (m.amountsCents[col.label] ?? 0), 0);
      if (Math.abs(expected - actual) > ROW_TOLERANCE_CENTS * Math.max(1, members.length)) {
        warnings.push(
          `Row ${rowNumber} ${label}, ${col.mapping.name}: reported ${expected / 100}, rows sum to ${actual / 100}`,
        );
      }
    }
  };

  for (let i = first; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const rowNumber = i + 1;
    const memberCell = text(r[memberCol]);
    const partyCell = partyCol >= 0 ? text(r[partyCol]) : "";
    const label = memberCell || partyCell;
    const hasAmounts = amountCols.some((c) => !isBlank(r[c.index]));

    // Footnotes and notes: anything below the grand total, or a numbered/lettered line.
    const lineText = r.map(text).find(Boolean) ?? "";
    const note = lineText.match(NOTE);
    if (finished || (note && !hasAmounts)) {
      if (note) footnotes[note[1] ?? note[2]!] = note[3]!;
      else if (lineText && !/^notes?:?$/i.test(lineText)) notes.push(lineText);
      continue;
    }
    if (!label) continue;

    if (TOTAL.test(label) && hasAmounts) {
      if (GRAND_TOTAL.test(label)) {
        checkTotals(label, out, r, rowNumber);
        finished = true;
      } else {
        checkTotals(label, block, r, rowNumber);
        block = [];
      }
      continue;
    }

    if (!hasAmounts) {
      // DIA puts the party on its own row above its members.
      if (partyCol < 0 && memberCell) {
        party = memberCell;
        block = [];
      } else warnings.push(`Row ${rowNumber} "${label}" has no figures and was skipped`);
      continue;
    }
    if (!memberCell) {
      warnings.push(`Row ${rowNumber} "${label}" has figures but no member and was skipped`);
      continue;
    }

    // A party name starts a new block. Independents each get their own one-row block
    // with no total row, so a missing total is not an error (the grand total still checks them).
    if (partyCell) {
      party = partyCell;
      block = [];
    }
    if (!party) throw new Error(`Row ${rowNumber}: member "${memberCell}" has no party`);

    const { name, footnotes: marks } = splitFootnotes(memberCell);
    // DIA puts footnote letters in a column of their own: "(C)".
    for (let c = 0; c < r.length; c++) {
      if (labelled.has(c) || isBlank(r[c])) continue;
      const mark = text(r[c]).match(/^\(\s*(\d+|[A-Z])\s*\)$/);
      if (mark) marks.push(mark[1]!);
      else if (typeof r[c] === "number")
        warnings.push(`Row ${rowNumber} ${name}: a figure in unlabelled column ${columnLetter(c)}`);
    }

    const amountsCents: Record<string, number> = {};
    for (const col of amountCols) {
      try {
        amountsCents[col.label] = toCents(r[col.index]);
      } catch (err) {
        throw new Error(`Row ${rowNumber} ${name}, ${col.mapping.name}: ${(err as Error).message}`);
      }
    }
    if (totalCol) {
      const sum = amountCols
        .filter((c) => c.mapping.inTotal)
        .reduce((s, c) => s + amountsCents[c.label]!, 0);
      const total = amountsCents[totalCol.label]!;
      if (Math.abs(sum - total) > ROW_TOLERANCE_CENTS) {
        warnings.push(
          `Row ${rowNumber} ${name}: columns sum to ${sum / 100}, ${totalCol.mapping.name} is ${total / 100}`,
        );
      }
    }

    // The cost centre and "Name" columns sit apart from the table (often hidden) and have
    // been seen out of line with it. If "Name" isn't the same person as "Member", neither
    // lookup column is trusted for that row.
    let displayName = nameCol !== undefined && text(r[nameCol]) ? text(r[nameCol]) : null;
    let costCentre = ccCol !== undefined && text(r[ccCol]) ? text(r[ccCol]) : null;
    if (displayName && !sameWords(displayName, name)) {
      warnings.push(
        `Row ${rowNumber} ${name}: the Name column says "${displayName}", so its cost centre and name columns were ignored`,
      );
      displayName = null;
      costCentre = null;
    }
    const row: ExpenseRow = {
      rowNumber,
      party,
      reportedName: name,
      displayName,
      costCentre,
      footnotes: [...new Set(marks)],
      amountsCents,
    };
    out.push(row);
    block.push(row);
  }

  if (!out.length) throw new Error("No member rows found below the header");
  if (!finished) warnings.push("No grand total row found, so the column totals weren't checked");
  return { source, columns, unknown, rows: out, footnotes, notes, warnings };
}

export type MpIdentity = { mpId: string; kind: "name" | "cost_centre"; value: string };

/**
 * Match parsed rows to MPs (ADR-013). Cost centre first, then any known name variant.
 * Never guesses: anything unmatched is returned for a person to resolve.
 */
export function matchRows(rows: ExpenseRow[], identities: MpIdentity[]) {
  const byCostCentre = new Map<string, string>();
  const byShort = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  for (const id of identities) {
    if (id.kind === "cost_centre") byCostCentre.set(id.value.trim(), id.mpId);
    else {
      const n = normaliseName(id.value);
      byName.set(n, (byName.get(n) ?? new Set()).add(id.mpId));
      // Surname + first given name, for "Sepuloni, Carmel" vs "Sepuloni, Carmel Jean".
      for (const key of shortNameKeys(id.value))
        byShort.set(key, (byShort.get(key) ?? new Set()).add(id.mpId));
    }
  }
  const unique = (set: Set<string> | undefined) => (set?.size === 1 ? [...set][0] : undefined);
  // DIA prints "Hon Brooke van Velden", so the surname could start at any word: try every
  // split, and only accept the result when exactly one MP fits.
  const viaShort = (name: string) => {
    const hits = new Set<string>();
    for (const key of shortNameKeys(name)) byShort.get(key)?.forEach((id) => hits.add(id));
    return unique(hits);
  };
  const matched: { row: ExpenseRow; mpId: string; via: "cost centre" | "name" }[] = [];
  const unmatched: ExpenseRow[] = [];
  // The cost centre points to one MP and the name to another. Names win: they're checked
  // against the Member Terms file, while cost centre columns have been seen out of line
  // with the names in a release. Each one is listed for review, and its cost centre isn't learned.
  const conflicts: { row: ExpenseRow; mpId: string; message: string }[] = [];
  for (const row of rows) {
    const viaCc = row.costCentre ? byCostCentre.get(row.costCentre) : undefined;
    const viaName =
      unique(byName.get(normaliseName(row.reportedName))) ??
      (row.displayName ? unique(byName.get(normaliseName(row.displayName))) : undefined) ??
      viaShort(row.reportedName);
    if (viaCc && viaName && viaCc !== viaName) {
      conflicts.push({
        row,
        mpId: viaName,
        message: `Row ${row.rowNumber} ${row.reportedName}: cost centre ${row.costCentre} belongs to another MP; matched by name`,
      });
      continue;
    }
    if (viaName) matched.push({ row, mpId: viaName, via: "name" });
    else if (viaCc) matched.push({ row, mpId: viaCc, via: "cost centre" });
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

const ABBREVIATIONS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/** Edit distance, capped: enough to catch one typo ("apil", "septmber"). */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
      }
    }
  }
  return d[a.length]![b.length]!;
}

export type MonthMention = { month: number; at: number; day: number | null; typo: string | null };

/**
 * Months named in a title or link, in order, with the day before each if there is one
 * ("1 July", "27 November"). Full names, short forms ("Sep", "Sept") and full names with one
 * typo ("APIL", which a real DIA title has) all count; a typo is reported so it can be checked.
 */
export function findMonths(raw: string): MonthMention[] {
  const t = decodeURIComponent(raw).toLowerCase();
  const tokens = [...t.matchAll(/[a-z]+|\d+/g)];
  const out: MonthMention[] = [];
  tokens.forEach((m, k) => {
    const w = m[0];
    if (/\d/.test(w)) return;
    let month = MONTHS.indexOf(w);
    let typo: string | null = null;
    if (month === -1 && w in ABBREVIATIONS) month = ABBREVIATIONS[w]!;
    if (month === -1 && w.length >= 4) {
      const close = MONTHS.map((name, i) => ({ i, d: editDistance(w, name) })).filter(
        (c) => c.d === 1,
      );
      if (close.length === 1) {
        month = close[0]!.i;
        typo = w;
      }
    }
    if (month === -1) return;
    const prev = tokens[k - 1]?.[0];
    const day =
      prev && /^\d{1,2}$/.test(prev) && Number(prev) >= 1 && Number(prev) <= 31
        ? Number(prev)
        : null;
    out.push({ month, at: m.index!, day, typo });
  });
  return out;
}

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

  const months = [...new Set(findMonths(t).map((m) => m.month))];
  const wantedStart = start.getUTCMonth();
  const wantedEnd = end.getUTCMonth();
  if (months.length && !(months.includes(wantedStart) && months.includes(wantedEnd))) {
    problems.push(
      `months ${months.map((m) => MONTHS[m]).join("/")} instead of ${MONTHS[wantedStart]} to ${MONTHS[wantedEnd]}`,
    );
  }

  return problems.length ? problems.join("; ") : null;
}

/** First non-empty text cell above the header, e.g. "Members Expense Disclosure - July to September 2026". */
export function findTitle(rows: Cell[][]): string | null {
  for (const r of rows.slice(0, 10)) {
    const cell = r.find((c) => typeof c === "string" && /disclosure|expenses/i.test(c));
    if (cell) return text(cell);
  }
  return null;
}

/**
 * The period a title names: "Members Expense Disclosure - April to June 2025" or
 * "MEMBERS OF THE EXECUTIVE EXPENSES FROM 1 JULY TO 30 SEPTEMBER 2026". Days are used when
 * the title gives them (DIA's first file after the 2023 election starts on 27 November),
 * otherwise whole months. Null when the title doesn't name two months and a year.
 */
export function periodFromTitle(
  title: string,
): { from: string; to: string; typos: string[] } | null {
  const found = findMonths(title);
  const years = [...title.matchAll(/(?<!\d)(20\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  if (found.length < 2 || !years.length) return null;
  const start = found[0]!;
  const end = found.at(-1)!;
  const endYear = years.at(-1)!;
  const startYear = years.length > 1 ? years[0]! : start.month > end.month ? endYear - 1 : endYear;
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(Date.UTC(endYear, end.month + 1, 0)).getUTCDate();
  const startLast = new Date(Date.UTC(startYear, start.month + 1, 0)).getUTCDate();
  const startDay = start.day && start.day <= startLast ? start.day : 1;
  const endDay = end.day && end.day <= lastDay ? end.day : lastDay;
  return {
    from: `${startYear}-${pad(start.month + 1)}-${pad(startDay)}`,
    to: `${endYear}-${pad(end.month + 1)}-${pad(endDay)}`,
    typos: found.flatMap((m) => (m.typo ? [`"${m.typo}" read as ${MONTHS[m.month]}`] : [])),
  };
}
