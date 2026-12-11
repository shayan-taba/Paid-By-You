/**
 * Data for the compare page (ADR-019). The figures come from the same cached reads as the MP
 * pages and downloads; medians and flags from the figure_comparisons view.
 */
import { cacheLife, cacheTag } from "next/cache";
import type { ComparisonRow } from "@/lib/data/compare-model";
import { getAllInvitations } from "@/lib/data/disclosure";
import { all } from "@/lib/data/paged";
import { getAllSpending } from "@/lib/data/public-data";
import { createPublicClient } from "@/lib/supabase/public";

const COLUMNS =
  "release_id, source, period_start, period_end, mp_id, comparison_group, amount_cents, peer_group, peer_median_cents, peer_count, flagged";

/** Every published figure beside its peer median. Changes only when a release is published. */
export async function getComparisons(): Promise<ComparisonRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("expenses", "mps");
  const db = createPublicClient();
  return all<ComparisonRow>((a, b) =>
    db
      .from("figure_comparisons")
      .select(COLUMNS)
      .order("release_id")
      .order("mp_id")
      .order("comparison_group")
      .range(a, b),
  );
}

/** Everything the compare page needs, from cached reads. */
export async function getCompareData() {
  const [spending, invitations, rows] = await Promise.all([
    getAllSpending(),
    getAllInvitations(),
    getComparisons(),
  ]);
  const byMp = Map.groupBy(invitations, (i) => i.mpId);
  return {
    rows,
    mps: spending.map((s) => ({ ...s, invitations: byMp.get(s.mp.id) ?? [] })),
  };
}
