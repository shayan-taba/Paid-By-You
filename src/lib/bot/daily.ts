/**
 * The answer bot's daily job (ADR-005, ADR-020): finish any message whose handling stopped
 * part way, purge private records on ADR-005's schedule, and email admin one summary of the
 * day's refusals, failed sender checks and failed replies.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Report } from "@/lib/data/notify";
import { handleInbound, type BotDeps, type Outcome } from "./handle";

export type DayRow = {
  id: number;
  received_at: string;
  from_address: string | null;
  subject: string | null;
  outcome: Outcome;
  problems: { message: string }[];
};

const STUCK_AFTER = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

/** The summary, or null when there's nothing admin needs to look at. */
export function summaryReport(rows: DayRow[]): Report | null {
  const counts = new Map<Outcome, number>();
  for (const r of rows) counts.set(r.outcome, (counts.get(r.outcome) ?? 0) + 1);
  const notable = rows.filter(
    (r) =>
      !["accepted", "ignored"].includes(r.outcome) ||
      r.problems.some((p) => /^Reply to .* failed/.test(p.message)),
  );
  if (!notable.length) return null;
  const flagged = notable.filter((r) =>
    r.problems.some((p) => p.message.includes("failed the mail check")),
  );
  const line = (r: DayRow) =>
    `#${r.id} ${r.received_at.slice(0, 16).replace("T", " ")} ${r.outcome} from ${r.from_address ?? "(none)"}: ${
      r.problems.map((p) => p.message).join(" | ") || "(no detail)"
    }`;
  return {
    subject: flagged.length
      ? `Answer bot: ${flagged.length} allowed sender(s) failed the mail check`
      : `Answer bot: ${notable.length} message(s) to look at`,
    text: [
      `Last 24 hours: ${[...counts].map(([k, v]) => `${k} ${v}`).join(", ")}.`,
      "",
      ...(flagged.length
        ? [
            "Allowed senders that failed the mail check (Parliament's gateway may have changed; ADR-003):",
            ...flagged.map(line),
            "",
          ]
        : []),
      "Refused, not read, or not replied to:",
      ...notable.filter((r) => !flagged.includes(r)).map(line),
      "",
      "Details: pnpm disclosure messages",
    ].join("\n"),
  };
}

export async function dailyRun(
  db: SupabaseClient,
  deps: BotDeps,
  send: (r: Report) => Promise<boolean>,
  now = new Date(),
) {
  // 1. Messages whose handling stopped part way.
  const { data: stuck, error } = await db
    .from("inbound_messages")
    .select("id, raw")
    .eq("outcome", "received")
    .is("purged_at", null)
    .lt("received_at", new Date(now.getTime() - STUCK_AFTER).toISOString())
    .gte("received_at", new Date(now.getTime() - 3 * DAY).toISOString());
  if (error) throw error;
  let retried = 0;
  for (const m of stuck ?? []) {
    try {
      await handleInbound(m.raw as string, deps);
      retried++;
    } catch (err) {
      console.error(`answer bot: message ${m.id} still fails`, err);
    }
  }

  // 2. ADR-005's periods.
  const { data: purged, error: purgeErr } = await db.rpc("purge_private_records");
  if (purgeErr) throw purgeErr;

  // 3. The day's summary.
  const { data: day, error: dayErr } = await db
    .from("inbound_messages")
    .select("id, received_at, from_address, subject, outcome, problems")
    .gte("received_at", new Date(now.getTime() - DAY).toISOString())
    .order("id");
  if (dayErr) throw dayErr;
  const report = summaryReport((day ?? []) as DayRow[]);
  const emailed = report ? await send(report) : false;
  return { retried, purged, emailed };
}
