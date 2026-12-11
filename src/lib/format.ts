/** Formatting shared by the public pages. New Zealand English, whole dollars. */

const dollars = new Intl.NumberFormat("en-NZ", {
  style: "currency",
  currency: "NZD",
  currencyDisplay: "narrowSymbol",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/** 1234567 cents -> "$12,346". Zero shows as "$0", never a dash, so nothing reads as missing. */
export const formatDollars = (cents: number) => dollars.format(Math.round(cents / 100));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y: y!, m: m! - 1, d: d! };
};

/** "14 Oct 2023". */
export function formatDate(iso: string): string {
  const { y, m, d } = parse(iso);
  return `${d} ${MONTHS[m]} ${y}`;
}

/** "Jul–Sep 2026" for a whole quarter, otherwise "27 Nov – 31 Dec 2023". */
export function formatPeriod(start: string, end: string): string {
  const s = parse(start);
  const e = parse(end);
  const lastDay = new Date(Date.UTC(e.y, e.m + 1, 0)).getUTCDate();
  if (s.d === 1 && e.d === lastDay) {
    return s.y === e.y
      ? `${MONTHS[s.m]}–${MONTHS[e.m]} ${e.y}`
      : `${MONTHS[s.m]} ${s.y} – ${MONTHS[e.m]} ${e.y}`;
  }
  return `${formatDate(start)} – ${formatDate(end)}`;
}

/** 55 -> "55th". */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

const nzDay = new Intl.DateTimeFormat("en-NZ", {
  timeZone: "Pacific/Auckland",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** A timestamp as its New Zealand date: "3 May 2027". */
export function formatNzDate(timestamp: string): string {
  const parts = Object.fromEntries(
    nzDay.formatToParts(new Date(timestamp)).map((p) => [p.type, p.value]),
  );
  return `${parts.day} ${parts.month} ${parts.year}`;
}

const nzIso = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Pacific/Auckland",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** A timestamp as its New Zealand date in ISO form, for data files: "2027-05-03". */
export function nzIsoDate(timestamp: string): string {
  return nzIso.format(new Date(timestamp));
}
