/**
 * Records each scheduled check in source_checks and decides when to email me:
 * on any change, and on the first failure in a row (not every day it stays broken).
 */
import { dbError } from "@/lib/data/db-error";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendReport, type Report } from "./notify";

export type CheckSource =
  "member_terms" | "parliament_nz_current" | "release" | "ministerial" | "heartbeat";

export type CheckResult = {
  ok: boolean;
  fingerprint?: string | null;
  changed?: boolean;
  summary?: Record<string, unknown>;
  report?: Report; // sent when changed, or on a first failure
};

export async function lastCheck(db: SupabaseClient, source: CheckSource) {
  const { data, error } = await db
    .from("source_checks")
    .select("ok, fingerprint, checked_at")
    .eq("source", source)
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dbError(error);
  return data as { ok: boolean; fingerprint: string | null; checked_at: string } | null;
}

export function shouldNotify(result: CheckResult, previous: { ok: boolean } | null): boolean {
  if (!result.report) return false;
  if (!result.ok) return previous?.ok !== false;
  return Boolean(result.changed);
}

export async function recordCheck(
  db: SupabaseClient,
  source: CheckSource,
  result: CheckResult,
  previous: { ok: boolean } | null,
) {
  const notified = shouldNotify(result, previous) && (await sendReport(result.report!));
  const { error } = await db.from("source_checks").insert({
    source,
    ok: result.ok,
    fingerprint: result.fingerprint ?? null,
    changed: result.changed ?? false,
    summary: result.summary ?? {},
    notified,
  });
  if (error) throw dbError(error);
  return { notified };
}

/** When the source was last read successfully, or null if never. */
export async function lastOkAt(db: SupabaseClient, source: CheckSource): Promise<Date | null> {
  const { data, error } = await db
    .from("source_checks")
    .select("checked_at")
    .eq("source", source)
    .eq("ok", true)
    .order("checked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? new Date(data.checked_at as string) : null;
}
