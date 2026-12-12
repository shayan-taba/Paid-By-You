/**
 * When Parliamentary Service is expected to publish the next members' expense disclosure.
 *
 * From the release history (2018 onward): each quarter is published on a Thursday in the
 * second month after the quarter ends (late Feb, May, Aug and Nov), usually the 4th Thursday.
 * After an election or the summer break it can slip (e.g. Mar 2020, Dec 2020, Mar 2023,
 * Dec 2023), and no rule predicts that, so this is a reminder to look, not a promise.
 *
 * All dates are New Zealand dates ("YYYY-MM-DD" in Pacific/Auckland).
 */

const RELEASE_MONTHS = [2, 5, 8, 11] as const; // Feb, May, Aug, Nov
const THURSDAY = 4;

/** Today's date in New Zealand, as "YYYY-MM-DD". */
export function nzDate(now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The 4th Thursday of a month (1-12), as "YYYY-MM-DD". */
export function fourthThursday(year: number, month: number): string {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const firstThursday = 1 + ((THURSDAY - firstWeekday + 7) % 7);
  const day = firstThursday + 21;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type ExpectedRelease = {
  /** NZ date the release is expected, "YYYY-MM-DD". */
  date: string;
  /** The quarter it covers, e.g. "October to December 2026". */
  quarter: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The quarter published in a given release month: it ended the month before last. */
function quarterFor(year: number, releaseMonth: number): string {
  const endMonth = releaseMonth - 2; // 0 for Feb means December of last year
  const endYear = endMonth <= 0 ? year - 1 : year;
  const end = ((endMonth + 11) % 12) + 1;
  const start = end - 2;
  return `${MONTH_NAMES[start - 1]} to ${MONTH_NAMES[end - 1]} ${endYear}`;
}

/** Every expected release in a year, in date order. */
export function expectedReleases(year: number): ExpectedRelease[] {
  return RELEASE_MONTHS.map((m) => ({
    date: fourthThursday(year, m),
    quarter: quarterFor(year, m),
  }));
}

/** The release expected on this NZ date, or null on any other day. */
export function releaseExpectedOn(date: string): ExpectedRelease | null {
  const year = Number(date.slice(0, 4));
  return expectedReleases(year).find((r) => r.date === date) ?? null;
}

/** The next expected release on or after this NZ date. */
export function nextExpectedRelease(date: string): ExpectedRelease {
  const year = Number(date.slice(0, 4));
  return [...expectedReleases(year), ...expectedReleases(year + 1)].find((r) => r.date >= date)!;
}
