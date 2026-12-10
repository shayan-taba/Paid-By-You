/**
 * The corrections log for /corrections (story J3). Public reads only.
 */
import { cacheLife, cacheTag } from "next/cache";
import { dbError } from "@/lib/data/db-error";
import { buildCorrections, type CorrectionRow } from "@/lib/data/corrections-model";
import { createPublicClient } from "@/lib/supabase/public";

export async function getCorrections() {
  "use cache";
  cacheLife("hours");
  cacheTag("answers", "expenses");
  const db = createPublicClient();
  const { data, error } = await db
    .from("corrections_log")
    .select(
      "made_at, kind, reason, mp_id, source, period_start, period_end, version, xlsx_url, previous_version, previous_xlsx_url",
    )
    .order("made_at", { ascending: false })
    .limit(500);
  if (error) throw dbError(error, "corrections_log");
  const rows = (data ?? []) as CorrectionRow[];
  const ids = [...new Set(rows.map((r) => r.mp_id).filter((id): id is string => !!id))];
  const mps = new Map<string, { slug: string; name: string }>();
  if (ids.length) {
    const { data: found, error: mErr } = await db
      .from("mps_public")
      .select("id, slug, full_name")
      .in("id", ids);
    if (mErr) throw dbError(mErr, "mps_public");
    for (const m of found ?? [])
      mps.set(m.id as string, { slug: m.slug as string, name: m.full_name as string });
  }
  return buildCorrections(rows, mps);
}
