// Posted by `pnpm job:weekly` on the spare PC: what the data.govt.nz Member Terms CSV looks
// like now (data.govt.nz blocks data-centre requests, so it's read there). Emails me when a
// new version appears. Importing it stays a reviewed run of `pnpm import:members`.
import { z } from "zod";
import { lastCheck, recordCheck } from "@/lib/data/checks";
import { isAuthorised } from "@/lib/data/cron-auth";
import { raiseReviewItems } from "@/lib/data/review";
import { createAdminClient } from "@/lib/supabase/admin";

const body = z.union([
  z.object({
    ok: z.literal(true),
    version: z.object({ url: z.url(), modified: z.string().min(4).max(40) }),
  }),
  z.object({ ok: z.literal(false), error: z.string().max(500) }),
]);

export async function POST(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });

  const db = createAdminClient();
  const previous = await lastCheck(db, "member_terms");
  const input = parsed.data;

  if (!input.ok) {
    await raiseReviewItems(db, [
      {
        kind: "check_failed",
        source: "check:member_terms",
        batch: "weekly",
        dedupeKey: "check:member_terms",
        title: "The weekly data.govt.nz check couldn't read the Member Terms dataset",
        detail: `${input.error} Check the dataset page by hand this month. Accept once it's working again.`,
      },
    ]);
    const { notified } = await recordCheck(
      db,
      "member_terms",
      {
        ok: false,
        summary: { error: input.error },
        report: {
          subject: "Member Terms check failing",
          text:
            `The weekly data.govt.nz check failed: ${input.error}\n\n` +
            "Check the dataset page by hand this month. You'll only get this email once until it recovers.",
        },
      },
      previous,
    );
    return Response.json({ ok: false, notified });
  }

  const { version } = input;
  const fingerprint = `${version.modified} ${version.url}`;
  const changed = previous?.fingerprint != null && previous.fingerprint !== fingerprint;
  const { notified } = await recordCheck(
    db,
    "member_terms",
    {
      ok: true,
      fingerprint,
      changed,
      summary: { ...version },
      report: {
        subject: "New Member Terms CSV on data.govt.nz",
        text:
          `data.govt.nz has a new Member Terms file (modified ${version.modified}).\n\n` +
          `Download: ${version.url}\n` +
          "Save it as data/member-terms.csv, then: pnpm import:members --terms data/member-terms.csv\n" +
          "Check the review file, and add --commit.",
      },
    },
    previous,
  );
  return Response.json({ ok: true, changed, notified });
}
