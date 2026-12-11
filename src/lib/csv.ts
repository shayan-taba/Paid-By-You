/**
 * CSV for the data downloads (charter J1): RFC 4180, so Excel, Google Sheets, R and pandas
 * all read it the same way. Comma separated, CRLF line ends, and a field is quoted only when
 * it has a comma, a quote or a line break. The file starts with a byte order mark so Excel
 * opens it as UTF-8 and macrons in names (Māori, Whangārei) survive.
 */

export type Cell = string | number | null | undefined;

/** A column of a download: its header, what it means (shown on the data page), its value. */
export type CsvColumn<Row> = {
  name: string;
  description: string;
  /** Text written by people (names, notes, an office's words), so guarded against formulas. */
  text?: true;
  value: (row: Row) => Cell;
};

export const BOM = "﻿";

/**
 * Spreadsheets run a cell that starts with = + - @ (or a tab or carriage return) as a
 * formula. Offices' own words go into these files, so any such text cell gets a leading
 * apostrophe, which spreadsheets treat as "this is text" (OWASP's advice on CSV injection).
 * Numbers are never changed, so negative amounts stay numbers.
 */
export function guardText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function csvField(value: Cell, text = false): string {
  if (value == null) return "";
  let s = typeof value === "number" ? String(value) : value;
  if (text) s = guardText(s);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A whole file: header row, then one line per row, each ending in CRLF. */
export function toCsv<Row>(columns: CsvColumn<Row>[], rows: Row[]): string {
  const lines = [columns.map((c) => csvField(c.name)).join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => csvField(c.value(row), c.text)).join(","));
  }
  return `${BOM}${lines.join("\r\n")}\r\n`;
}

/** Cents as plain dollars with two decimals: 123456 -> "1234.56", -5000 -> "-50.00". */
export function centsToDollars(cents: number | null | undefined): string {
  if (cents == null) return "";
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
