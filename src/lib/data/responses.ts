/**
 * Rounds and who answered them, for the response tracker and the home page (ADR-006,
 * ADR-007). Public reads only: sent rounds and the status of sent invitations.
 */
import { cacheLife, cacheTag } from "next/cache";
import { dbError } from "@/lib/data/db-error";
import type { Status } from "@/lib/data/disclosure";
import type { ExpenseSource } from "@/lib/data/expense-columns";
import { getDirectory } from "@/lib/data/public-data";
import { quarterKey } from "@/lib/data/public-model";
import type { ResponseRow } from "@/lib/data/responses-model";
import { createPublicClient } from "@/lib/supabase/public";

export type SentRound = {
  id: string;
  source: ExpenseSource;
  periodStart: string;
  periodEnd: string;
  invitedAt: string;
  deadlineAt: string | null;
  key: string;
};

/** Every round that has gone out, newest first. Only Parliament's figures are asked about. */
export async function getSentRounds(): Promise<SentRound[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("answers");
  const db = createPublicClient();
  const { data, error } = await db
    .from("disclosure_rounds")
    .select("id, source, period_start, period_end, invited_at, deadline_at")
    .not("invited_at", "is", null)
    .eq("source", "parliament")
    .order("period_end", { ascending: false });
  if (error) throw dbError(error, "disclosure_rounds");
  return (data ?? []).map((r) => ({
    id: r.id as string,
    source: r.source as ExpenseSource,
    periodStart: r.period_start as string,
    periodEnd: r.period_end as string,
    invitedAt: r.invited_at as string,
    deadlineAt: r.deadline_at as string | null,
    key: quarterKey(r.period_end as string),
  }));
}

/** Each invited MP's status for one round, with the name and party shown on the site. */
export async function getRoundResponses(roundId: string): Promise<ResponseRow[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("answers");
  const db = createPublicClient();
  const [{ data, error }, directory] = await Promise.all([
    db
      .from("invitation_status")
      .select("invitation_id, mp_id, status, answered_at")
      .eq("round_id", roundId),
    getDirectory(),
  ]);
  if (error) throw dbError(error, "invitation_status");
  const mps = new Map(directory.map((m) => [m.id, m]));
  return (data ?? []).flatMap((r) => {
    const mp = mps.get(r.mp_id as string);
    if (!mp) return [];
    return [
      {
        invitationId: r.invitation_id as string,
        mpId: mp.id,
        slug: mp.slug,
        name: mp.full_name,
        party: mp.party,
        electorate: mp.electorate,
        status: r.status as Status,
        answeredAt: (r.answered_at as string | null) ?? null,
      },
    ];
  });
}

/** The most recent answers that still stand, across all rounds, newest first. */
export async function getRecentAnswers(limit = 5) {
  "use cache";
  cacheLife("minutes");
  cacheTag("answers");
  const db = createPublicClient();
  const [{ data, error }, directory] = await Promise.all([
    db
      .from("invitation_status")
      .select("mp_id, period_start, period_end, status, answered_at")
      .eq("source", "parliament")
      .in("status", ["answered", "answered_late"])
      .order("answered_at", { ascending: false })
      .limit(limit),
    getDirectory(),
  ]);
  if (error) throw dbError(error, "invitation_status");
  const mps = new Map(directory.map((m) => [m.id, m]));
  return (data ?? []).flatMap((r) => {
    const mp = mps.get(r.mp_id as string);
    if (!mp) return [];
    return [
      {
        slug: mp.slug,
        name: mp.full_name,
        party: mp.party,
        periodStart: r.period_start as string,
        periodEnd: r.period_end as string,
        answeredAt: r.answered_at as string,
      },
    ];
  });
}
