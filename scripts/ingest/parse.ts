export type ExpenseRow = {
  page: number;
  mp: string;
  category: string;
  amountCents: number;
};

/** Parse "$1,234.56" or "1234.56" into integer cents. Returns null if not a money value. */
export function toCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return cleaned.startsWith("-") ? -cents : cents;
}

/**
 * Parse one page of extracted text into rows.
 * TODO: fit this to the layout of the real release PDFs.
 * Kept pure so it can be unit-tested against saved page text.
 */
export function parseExpenseRows(pageText: string, page: number): ExpenseRow[] {
  void pageText;
  void page;
  return [];
}
