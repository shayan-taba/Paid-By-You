// Daily (Vercel cron, see vercel.json). The weekly checks run on the spare PC, so this makes
// sure they're still running: if either hasn't reported successfully for 8 days, I get one
// email (and another a week later if it's still quiet).
import { isAuthorised } from "@/lib/data/cron-auth";
import { lastCheck, lastOkAt, recordCheck, type CheckSource } from "@/lib/data/checks";
import { createAdminClient } from "@/lib/supabase/admin";

const WATCHED: CheckSource[] = ["parliament_nz_current", "member_terms"];
const STALE_DAYS = 8;
const DAY = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const db = createAdminClient();
  const now = Date.now();

  const stale: string[] = [];
  for (const source of WATCHED) {
    const at = await lastOkAt(db, source);
    if (!at || now - at.getTime() > STALE_DAYS * DAY) {
      stale.push(`${source}: last good run ${at ? at.toISOString().slice(0, 10) : "never"}`);
    }
  }

  // Email when the checks first go quiet, then weekly while they stay quiet.
  const previous = await lastCheck(db, "heartbeat");
  const { data: lastEmail } = await db
    .from("source_checks")
    .select("checked_at")
    .eq("source", "heartbeat")
    .eq("notified", true)
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const emailedRecently =
    lastEmail && now - new Date(lastEmail.checked_at as string).getTime() < 7 * DAY;

  const ok = stale.length === 0;
  const { notified } = await recordCheck(
    db,
    "heartbeat",
    {
      ok,
      summary: { stale },
      report: emailedRecently
        ? undefined
        : {
            subject: "Weekly checks have gone quiet",
            text:
              `${stale.join("\n")}\n\n` +
              "Is the spare PC on, and is its scheduled task still there? You can also run " +
              "`pnpm job:weekly` from the laptop.",
          },
    },
    // Treat every quiet day as a "first failure" so the weekly rule above decides.
    ok ? previous : { ok: true },
  );
  return Response.json({ ok, stale, notified });
}
