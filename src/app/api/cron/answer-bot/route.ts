// Daily (Vercel cron, see vercel.json): finishes stalled messages, purges private records on
// ADR-005's schedule, and emails admin the day's refusals (src/lib/bot/daily.ts).
import { isAuthorised } from "@/lib/data/cron-auth";
import { sendReport } from "@/lib/data/notify";
import { dailyRun } from "@/lib/bot/daily";
import { botDeps } from "@/lib/bot/deps";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const db = createAdminClient();
  const result = await dailyRun(db, botDeps(db), sendReport);
  return Response.json(result);
}
