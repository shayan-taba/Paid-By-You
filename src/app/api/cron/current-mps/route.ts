// Weekly, posted by `pnpm job:current-mps` on the spare PC (parliament.nz blocks data-centre
// requests, so the page is read there and the rows are sent here).
//
// Compares the rows with the open terms in the database, flags terms whose MP has left the
// page, and emails me any differences. It never ends a term or creates an MP: I confirm a
// departure by hand, or the next Member Terms CSV does.
import { dbError } from "@/lib/data/db-error";
import { z } from "zod";
import { lastCheck, recordCheck } from "@/lib/data/checks";
import { isAuthorised } from "@/lib/data/cron-auth";
import {
  describeDiff,
  diffCurrentMps,
  hasDifferences,
  type OpenTerm,
} from "@/lib/data/current-mps-diff";
import { assertPlausible } from "@/lib/data/parliament-nz";
import { openReviewCount, raiseReviewItems, reviewFooter } from "@/lib/data/review";
import { createAdminClient } from "@/lib/supabase/admin";

const body = z.object({
  mps: z
    .array(
      z.object({
        nameAsListed: z.string().min(3),
        fullName: z.string().min(3),
        party: z.string().nullable(),
        electorate: z.string().nullable(),
        otherNames: z.array(z.string()).max(5).default([]),
        profileUrl: z.url(),
        photoUrl: z.url().nullable(),
      }),
    )
    .max(400),
});

type TermRow = {
  id: number;
  mp_id: string;
  parliament_no: number;
  party: string | null;
  electorate: string | null;
  status: OpenTerm["status"];
  manual_override: boolean;
  mps: { full_name: string; profile_url: string | null } | null;
};

export async function POST(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"))) {
    return new Response("Unauthorised", { status: 401 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });

  const db = createAdminClient();
  const previous = await lastCheck(db, "parliament_nz_current");
  const page = parsed.data.mps;

  try {
    assertPlausible(page);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await raiseReviewItems(db, [
      {
        kind: "check_failed",
        source: "check:parliament_nz_current",
        batch: "weekly",
        dedupeKey: "check:parliament_nz_current",
        title: "The weekly current MPs check couldn't read parliament.nz",
        detail: `${message} Nothing was flagged. Accept once it's working again.`,
      },
    ]);
    const { notified } = await recordCheck(
      db,
      "parliament_nz_current",
      {
        ok: false,
        summary: { error: message, rows: page.length },
        report: {
          subject: "Current MPs check failing",
          text: `${message}\n\nNothing was flagged.`,
        },
      },
      previous,
    );
    return Response.json({ ok: false, error: message, notified }, { status: 422 });
  }

  const { data: terms, error } = await db
    .from("mp_terms")
    .select(
      "id, mp_id, parliament_no, party, electorate, status, manual_override, mps(full_name, profile_url)",
    )
    .is("ended_on", null)
    .in("status", ["elected", "sworn_in", "flagged"]);
  if (error) throw dbError(error);
  const { data: ids, error: idErr } = await db
    .from("mp_identifiers")
    .select("mp_id, value")
    .eq("kind", "name");
  if (idErr) throw idErr;

  const names = new Map<string, string[]>();
  for (const i of ids) names.set(i.mp_id, [...(names.get(i.mp_id) ?? []), i.value]);

  const rows = terms as unknown as TermRow[];
  const open: OpenTerm[] = rows.map((t) => ({
    termId: t.id,
    mpId: t.mp_id,
    fullName: t.mps?.full_name ?? "(unknown)",
    names: names.get(t.mp_id) ?? [],
    profileUrl: t.mps?.profile_url ?? null,
    party: t.party,
    electorate: t.electorate,
    parliamentNo: t.parliament_no,
    status: t.status,
  }));
  const diff = diffCurrentMps(page, open);

  const today = new Date().toISOString().slice(0, 10);

  // Flag possible departures, leaving anything I've overridden by hand alone.
  const locked = new Set(rows.filter((t) => t.manual_override).map((t) => t.id));
  const toFlag = diff.missing.filter((t) => !locked.has(t.termId)).map((t) => t.termId);
  if (toFlag.length) {
    const { error: flagErr } = await db
      .from("mp_terms")
      .update({
        status: "flagged",
        flagged_reason: `Not on the parliament.nz current MPs page on ${today}`,
        flagged_at: new Date().toISOString(),
      })
      .in("id", toFlag);
    if (flagErr) throw flagErr;
  }

  await raiseReviewItems(db, [
    ...diff.missing
      .filter((t) => !locked.has(t.termId))
      .map((t) => ({
        kind: "departure" as const,
        source: "parliament_nz",
        batch: "weekly",
        dedupeKey: `departure:${t.termId}`,
        title: `${t.fullName} is no longer on the current MPs page`,
        detail: `Noticed ${today}. The term is flagged, not ended. Accept with --ended-on and --reason once you know, or reject if it was a false alarm.`,
        mpId: t.mpId,
        payload: { termId: t.termId },
      })),
    ...diff.unknown.map((m) => ({
      kind: "new_on_page" as const,
      source: "parliament_nz",
      batch: "weekly",
      dedupeKey: `new_on_page:${m.profileUrl}`,
      title: `${m.fullName} (${m.party ?? "no party"}, ${m.electorate ?? "List"}) is on the page but not in the database`,
      detail: `A by-election winner, list replacement or a name change. Add them with pnpm mps:import-current. Profile: ${m.profileUrl}`,
      payload: { profileUrl: m.profileUrl },
    })),
    ...diff.changed.map(({ term, mp, fields }) => ({
      kind: "details_changed" as const,
      source: "parliament_nz",
      batch: "weekly",
      dedupeKey: `details:${term.termId}:${fields.map((f) => `${f}=${mp[f] ?? ""}`).join(";")}`,
      title: `${term.fullName}: ${fields.map((f) => `${f} now ${mp[f] ?? "List"}`).join(", ")}`,
      detail: fields
        .map((f) => `${f}: database ${term[f] ?? "List"}, parliament.nz ${mp[f] ?? "List"}`)
        .join("; "),
      mpId: term.mpId,
    })),
  ]);
  const waiting = await openReviewCount(db);

  const changed = hasDifferences(diff);
  const { notified } = await recordCheck(
    db,
    "parliament_nz_current",
    {
      ok: true,
      changed,
      summary: {
        rows: page.length,
        missing: diff.missing.map((t) => t.fullName),
        unknown: diff.unknown.map((m) => m.fullName),
        changed: diff.changed.map((c) => c.term.fullName),
        reappeared: diff.reappeared.map((t) => t.fullName),
      },
      report: {
        subject: "Current MPs have changed",
        text:
          describeDiff(diff) +
          "\n\nFlagged terms are not ended. Each change is in the review queue: confirm or " +
          "dismiss it there, or wait for the next Member Terms CSV." +
          reviewFooter(waiting),
      },
    },
    previous,
  );
  return Response.json({ ok: true, flagged: toFlag.length, changed, notified });
}
