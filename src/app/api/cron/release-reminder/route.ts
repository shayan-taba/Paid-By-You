// Vercel cron (see vercel.json): on the day a new members' expense disclosure is expected
// (src/lib/data/release-schedule.ts), emails REPORT_EMAIL a reminder to check and ingest it.
// The cron only fires on the 21st-28th UTC of Feb, May, Aug and Nov, at 19:00 UTC (8am NZDT,
// 7am NZST); every other run returns without sending.
import { isAuthorised } from "@/lib/data/cron-auth";
import { sendReport } from "@/lib/data/notify";
import { nextExpectedRelease, nzDate, releaseExpectedOn } from "@/lib/data/release-schedule";

const RELEASES_PAGE = "https://www.parliament.nz/en/mps-and-electorates/mps-expenses/";

export async function GET(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const today = nzDate();
  const release = releaseExpectedOn(today);
  if (!release) {
    return Response.json({ today, sent: false, next: nextExpectedRelease(today).date });
  }

  const sent = await sendReport({
    subject: `Expense disclosure expected today (${release.quarter})`,
    text:
      `Parliamentary Service usually publishes the members' expense disclosure for ` +
      `${release.quarter} today (${release.date}, NZ time).\n\n` +
      `Check: ${RELEASES_PAGE}\n\n` +
      `When it's up, follow "Each quarter: new releases" in docs/data-runbook.md:\n` +
      `  pnpm ingest --dir data/parliamentary-disclosure\n` +
      `  pnpm ingest --dir data/parliamentary-disclosure --commit\n` +
      `  pnpm releases publish --all\n\n` +
      `After an election or the summer break it can come a few weeks late. If it isn't ` +
      `there yet, check again next week.`,
  });
  return Response.json({ today, sent, quarter: release.quarter });
}
