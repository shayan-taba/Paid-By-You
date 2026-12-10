/**
 * The review queue (review_items). Importers and checks raise items for anything they
 * shouldn't decide alone; I decide with `pnpm review`; the next import acts on accepted
 * items and marks them done. Raising the same problem again only refreshes last_seen_at.
 */
import { dbError } from "@/lib/data/db-error";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ReviewKind =
  | "suggested_link"
  | "loose_match"
  | "ambiguous_match"
  | "new_mp"
  | "not_returned"
  | "departure"
  | "new_on_page"
  | "details_changed"
  | "unmatched_release_name"
  | "release_warning"
  | "unknown_column"
  | "check_failed";

export type NewReviewItem = {
  kind: ReviewKind;
  source: string;
  batch: string;
  dedupeKey: string;
  title: string;
  detail?: string;
  mpId?: string | null;
  candidateMpIds?: string[];
  payload?: Record<string, unknown>;
};

export type Decision = {
  id: number;
  status: "accepted" | "rejected";
  decision: Record<string, unknown> | null;
  payload: Record<string, unknown>;
};

const LIVE = "status.eq.open,and(status.in.(accepted,rejected),applied_at.is.null)";

/** Kinds that only need acknowledging: accepting them closes them. */
export const INFO_KINDS: ReviewKind[] = [
  "new_mp",
  "new_on_page",
  "details_changed",
  "check_failed",
];

/** Inserts new items and refreshes live ones (open, or decided and waiting to be applied). */
export async function raiseReviewItems(db: SupabaseClient, items: NewReviewItem[]) {
  if (!items.length) return { created: 0, seen: 0 };
  const unique = [...new Map(items.map((i) => [i.dedupeKey, i])).values()];
  const keys = unique.map((i) => i.dedupeKey);

  const live = new Set<string>();
  for (let i = 0; i < keys.length; i += 200) {
    const { data, error } = await db
      .from("review_items")
      .select("dedupe_key")
      .in("dedupe_key", keys.slice(i, i + 200))
      .or(LIVE);
    if (error) throw dbError(error);
    data.forEach((r) => live.add(r.dedupe_key as string));
  }

  // Live items are refreshed with the latest title, detail and candidates, so an item
  // raised by an older run shows what this run found.
  for (const item of unique.filter((i) => live.has(i.dedupeKey))) {
    const { error } = await db
      .from("review_items")
      .update({
        last_seen_at: new Date().toISOString(),
        title: item.title,
        detail: item.detail ?? null,
        candidate_mp_ids: item.candidateMpIds ?? [],
        payload: item.payload ?? {},
      })
      .eq("dedupe_key", item.dedupeKey)
      .or(LIVE);
    if (error) throw dbError(error);
  }

  const fresh = unique.filter((i) => !live.has(i.dedupeKey));
  if (fresh.length) {
    const { error } = await db.from("review_items").insert(
      fresh.map((i) => ({
        kind: i.kind,
        source: i.source,
        batch: i.batch,
        dedupe_key: i.dedupeKey,
        title: i.title,
        detail: i.detail ?? null,
        mp_id: i.mpId ?? null,
        candidate_mp_ids: i.candidateMpIds ?? [],
        payload: i.payload ?? {},
      })),
    );
    if (error) throw dbError(error);
  }
  return { created: fresh.length, seen: live.size };
}

/**
 * Decisions waiting to be applied for some kinds, keyed by dedupe_key. Rejections are
 * included (status "rejected") so importers can take the other path.
 */
export async function pendingDecisions(
  db: SupabaseClient,
  kinds: ReviewKind[],
): Promise<Map<string, Decision>> {
  const { data, error } = await db
    .from("review_items")
    .select("id, dedupe_key, status, decision, payload")
    .in("kind", kinds)
    .in("status", ["accepted", "rejected"])
    .is("applied_at", null);
  if (error) throw dbError(error);
  return new Map(
    data.map((r) => [
      r.dedupe_key as string,
      {
        id: r.id as number,
        status: r.status as Decision["status"],
        decision: r.decision as Decision["decision"],
        payload: (r.payload ?? {}) as Decision["payload"],
      },
    ]),
  );
}

/** Marks decisions as acted on. */
export async function markApplied(db: SupabaseClient, ids: number[]) {
  if (!ids.length) return;
  const { error } = await db
    .from("review_items")
    .update({ applied_at: new Date().toISOString(), status: "done" })
    .in("id", ids)
    .eq("status", "accepted");
  if (error) throw dbError(error);
  const { error: rejErr } = await db
    .from("review_items")
    .update({ applied_at: new Date().toISOString() })
    .in("id", ids)
    .eq("status", "rejected");
  if (rejErr) throw rejErr;
}

export async function openReviewCount(db: SupabaseClient): Promise<number> {
  const { count, error } = await db
    .from("review_items")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");
  if (error) throw dbError(error);
  return count ?? 0;
}

export const reviewFooter = (open: number) =>
  open ? `\n\n${open} item${open === 1 ? "" : "s"} waiting for review: run \`pnpm review\`.` : "";
