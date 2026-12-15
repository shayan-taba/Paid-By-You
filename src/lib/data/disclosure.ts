/**
 * Voluntary disclosure data for the site: invitations, questions and published answers
 * (ADR-001 to ADR-006, ADR-017). Public reads use the publishable key and see only what row
 * level security allows: sent invitations, their questions, and every submitted version.
 */
import { dbError } from "@/lib/data/db-error";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExpenseGroup, ExpenseSource } from "@/lib/data/expense-columns";
import { all, allIn } from "@/lib/data/paged";
import { createPublicClient } from "@/lib/supabase/public";
import {
  ASKED_GROUPS,
  INFO_GROUPS,
  PART_KEYS,
  type Answer,
  type BlockAnswer,
  type Entry,
  type TravelPart,
} from "@/lib/validation/answer";
import type { Adjustment } from "@/lib/validation/questions";

export type BlockPart = { part: TravelPart; officialCents: number; vipCents: number };

export type Block = {
  group: ExpenseGroup;
  officialCents: number;
  outlier: boolean;
  outlierRule: string | null;
  /** Travel's published parts, where the release splits it (ADR-017). */
  parts?: BlockPart[];
};

export type Round = {
  id: string;
  source: ExpenseSource;
  periodStart: string;
  periodEnd: string;
  invitedAt: string | null;
  deadlineAt: string | null;
  closesAt: string | null;
};

export type Status =
  | "invited"
  | "answered"
  | "answered_late"
  | "declined"
  | "no_response"
  | "withdrawn"
  | "withdrawn_by_site";

/** The site's reason categories for taking an answer down (ADR-010). */
export const SITE_REASONS = {
  third_party_privacy: "a third party's private information",
  safety: "safety",
  legal: "legal",
} as const;
export type SiteReason = keyof typeof SITE_REASONS;

/** How the current position was withdrawn, from the public status (ADR-005, ADR-010). */
export type Withdrawal = {
  at: string;
  note: string | null;
  bySite: boolean;
  siteReason: SiteReason | null;
};

export type AnswerVersion = {
  id: number;
  version: number;
  kind: "answered" | "declined";
  channel: "form" | "email";
  submittedAt: string;
  afterDeadline: boolean;
  withdrawnAt: string | null;
  withdrawnReason: string | null;
  answer: Answer;
};

export type InvitationView = {
  invitationId: string;
  mpId: string;
  round: Round;
  status: Status;
  isOpen: boolean;
  /** The figures the office is asked to explain. */
  blocks: Block[];
  /** Figures shown for completeness but not asked about (inter-parliamentary travel). */
  info: Block[];
  /** Asked-about categories below zero this quarter (refunds or adjustments): not asked. */
  adjustments: Adjustment[];
  /**
   * Newest first. Only the current answer is public (ADR-005), so this holds at most one
   * version for readers; a withdrawn answer leaves it empty and sets `withdrawal`.
   */
  versions: AnswerVersion[];
  withdrawal?: Withdrawal | null;
};

type Db = SupabaseClient;

function check<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw dbError(r.error as never);
  return r.data as T;
}

async function loadBlocks(db: Db, invitationIds: string[]) {
  if (!invitationIds.length) return new Map<string, Block[]>();
  const [rows, partRows] = await Promise.all([
    allIn<unknown>(invitationIds, (ids, a, b) =>
      db
        .from("disclosure_blocks")
        .select("invitation_id, comparison_group, official_cents, outlier, outlier_rule")
        .in("invitation_id", ids)
        .order("id")
        .range(a, b),
    ),
    allIn<unknown>(invitationIds, (ids, a, b) =>
      db
        .from("disclosure_block_parts")
        .select("invitation_id, comparison_group, part, official_cents, vip_cents")
        .in("invitation_id", ids)
        .order("invitation_id")
        .order("comparison_group")
        .order("part")
        .range(a, b),
    ),
  ]);
  const parts = partRows as {
    invitation_id: string;
    comparison_group: ExpenseGroup;
    part: TravelPart;
    official_cents: number;
    vip_cents: number;
  }[];
  const out = new Map<string, Block[]>();
  for (const r of rows as {
    invitation_id: string;
    comparison_group: ExpenseGroup;
    official_cents: number;
    outlier: boolean;
    outlier_rule: string | null;
  }[]) {
    const list = out.get(r.invitation_id) ?? [];
    const mine = parts
      .filter(
        (p) => p.invitation_id === r.invitation_id && p.comparison_group === r.comparison_group,
      )
      .sort((x, y) => PART_KEYS.indexOf(x.part) - PART_KEYS.indexOf(y.part))
      .map((p) => ({
        part: p.part,
        officialCents: Number(p.official_cents),
        vipCents: Number(p.vip_cents),
      }));
    list.push({
      group: r.comparison_group,
      officialCents: Number(r.official_cents),
      outlier: r.outlier,
      outlierRule: r.outlier_rule,
      ...(mine.length ? { parts: mine } : {}),
    });
    out.set(r.invitation_id, list);
  }
  const order = [...ASKED_GROUPS, ...INFO_GROUPS];
  for (const list of out.values()) {
    list.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  }
  return out;
}

async function loadVersions(db: Db, invitationIds: string[]) {
  const out = new Map<string, AnswerVersion[]>();
  if (!invitationIds.length) return out;
  const answers = (
    await allIn<unknown>(invitationIds, (ids, a, b) =>
      db
        .from("answers")
        .select(
          "id, invitation_id, version, kind, channel, note, family_trips, submitted_at, after_deadline",
        )
        .in("invitation_id", ids)
        .order("id")
        .range(a, b),
    )
  ).sort((x, y) => (y as { version: number }).version - (x as { version: number }).version) as {
    id: number;
    invitation_id: string;
    version: number;
    kind: "answered" | "declined";
    channel: "form" | "email";
    note: string | null;
    family_trips: number | null;
    submitted_at: string;
    after_deadline: boolean;
  }[];
  if (!answers.length) return out;
  const ids = answers.map((a) => a.id);
  const [entries, notes, withdrawals, refunds] = await Promise.all([
    allIn<unknown>(ids, (chunk, a, b) =>
      db
        .from("answer_entries")
        .select(
          "answer_id, comparison_group, position, amount_cents, refund, purpose, trips, nights, regions, detail, arrangement, part",
        )
        .in("answer_id", chunk)
        .order("answer_id")
        .order("comparison_group")
        .order("position")
        .range(a, b),
    ),
    allIn<unknown>(ids, (chunk, a, b) =>
      db
        .from("answer_block_notes")
        .select(
          "answer_id, comparison_group, outlier_reason, outlier_detail, arrangement, arrangement_detail, vip_detail",
        )
        .in("answer_id", chunk)
        .order("answer_id")
        .order("comparison_group")
        .range(a, b),
    ),
    allIn<unknown>(ids, (chunk, a, b) =>
      db
        .from("answer_withdrawals")
        .select("answer_id, withdrawn_at, reason")
        .in("answer_id", chunk)
        .order("answer_id")
        .range(a, b),
    ),
    allIn<unknown>(ids, (chunk, a, b) =>
      db
        .from("answer_refund_notes")
        .select("answer_id, comparison_group, part, note")
        .in("answer_id", chunk)
        .order("id")
        .range(a, b),
    ),
  ]);
  const refundRows = refunds as {
    answer_id: number;
    comparison_group: string;
    part: TravelPart | null;
    note: string;
  }[];
  const entryRows = entries as ({ answer_id: number; comparison_group: string } & Entry)[];
  const noteRows = notes as ({ answer_id: number; comparison_group: string } & Omit<
    BlockAnswer,
    "entries"
  >)[];
  const wRows = withdrawals as { answer_id: number; withdrawn_at: string; reason: string }[];

  for (const a of answers) {
    const blocks: Answer["blocks"] = {};
    const block = (g: string) => (blocks[g] ??= { entries: [] });
    for (const e of entryRows.filter((x) => x.answer_id === a.id)) {
      block(e.comparison_group).entries.push({
        amount_cents: Number(e.amount_cents),
        ...(e.refund ? { refund: true } : {}),
        purpose: e.purpose ?? undefined,
        trips: e.trips,
        nights: e.nights,
        regions: e.regions ?? undefined,
        detail: e.detail ?? undefined,
        arrangement: e.arrangement ?? undefined,
        part: e.part ?? undefined,
      });
    }
    for (const n of noteRows.filter((x) => x.answer_id === a.id)) {
      const b = block(n.comparison_group);
      if (n.arrangement) b.arrangement = n.arrangement;
      if (n.arrangement_detail) b.arrangement_detail = n.arrangement_detail;
      if (n.vip_detail) b.vip_detail = n.vip_detail;
      if (n.outlier_reason) b.outlier_reason = n.outlier_reason;
      if (n.outlier_detail) b.outlier_detail = n.outlier_detail;
    }
    const mine = refundRows.filter((x) => x.answer_id === a.id);
    const refundNotes = mine.map((r) => ({
      group: r.comparison_group,
      ...(r.part ? { part: r.part } : {}),
      note: r.note,
    }));
    const w = wRows.find((x) => x.answer_id === a.id);
    const list = out.get(a.invitation_id) ?? [];
    list.push({
      id: a.id,
      version: a.version,
      kind: a.kind,
      channel: a.channel,
      submittedAt: a.submitted_at,
      afterDeadline: a.after_deadline,
      withdrawnAt: w?.withdrawn_at ?? null,
      withdrawnReason: w?.reason ?? null,
      answer: {
        blocks,
        family_trips: a.family_trips,
        note: a.note ?? undefined,
        ...(refundNotes.length ? { refunds: refundNotes } : {}),
      },
    });
    out.set(a.invitation_id, list);
  }
  return out;
}

type StatusRow = {
  invitation_id: string;
  round_id: string;
  mp_id: string;
  source: ExpenseSource;
  period_start: string;
  period_end: string;
  invited_at: string | null;
  deadline_at: string | null;
  closes_at: string | null;
  status: Status;
  is_open: boolean;
  withdrawn_at: string | null;
  withdrawn_note: string | null;
  site_reason: SiteReason | null;
};

async function loadAdjustments(db: Db, invitationIds: string[]) {
  const out = new Map<string, Adjustment[]>();
  if (!invitationIds.length) return out;
  const rows = (await allIn<unknown>(invitationIds, (ids, a, b) =>
    db
      .from("invitation_adjustments")
      .select("invitation_id, comparison_group, official_cents")
      .in("invitation_id", ids)
      .order("invitation_id")
      .order("comparison_group")
      .range(a, b),
  )) as {
    invitation_id: string;
    comparison_group: ExpenseGroup;
    official_cents: number;
  }[];
  for (const r of rows) {
    out.set(r.invitation_id, [
      ...(out.get(r.invitation_id) ?? []),
      { group: r.comparison_group, officialCents: Number(r.official_cents) },
    ]);
  }
  return out;
}

async function buildViews(db: Db, rows: StatusRow[]): Promise<InvitationView[]> {
  const ids = rows.map((r) => r.invitation_id);
  const [blocks, versions, adjustments] = await Promise.all([
    loadBlocks(db, ids),
    loadVersions(db, ids),
    loadAdjustments(db, ids),
  ]);
  return rows.map((r) => ({
    invitationId: r.invitation_id,
    mpId: r.mp_id,
    round: {
      id: r.round_id,
      source: r.source,
      periodStart: r.period_start,
      periodEnd: r.period_end,
      invitedAt: r.invited_at,
      deadlineAt: r.deadline_at,
      closesAt: r.closes_at,
    },
    status: r.status,
    isOpen: r.is_open,
    blocks: (blocks.get(r.invitation_id) ?? []).filter((b) => ASKED_GROUPS.includes(b.group)),
    info: (blocks.get(r.invitation_id) ?? []).filter((b) => INFO_GROUPS.includes(b.group)),
    adjustments: adjustments.get(r.invitation_id) ?? [],
    versions: versions.get(r.invitation_id) ?? [],
    withdrawal: r.withdrawn_at
      ? {
          at: r.withdrawn_at,
          note: r.withdrawn_note,
          bySite: r.status === "withdrawn_by_site",
          siteReason: r.site_reason,
        }
      : null,
  }));
}

const STATUS_COLUMNS =
  "invitation_id, round_id, mp_id, source, period_start, period_end, invited_at, deadline_at, closes_at, status, is_open, withdrawn_at, withdrawn_note, site_reason";

/** Every invitation an MP has been sent, with its answers. Public. */
export async function getMpInvitations(mpId: string): Promise<InvitationView[]> {
  "use cache";
  // Short: a submission is published at once (ADR-006), and actions also clear this tag.
  cacheLife("minutes");
  cacheTag("answers", `answers:${mpId}`);
  const db = createPublicClient();
  const rows = check(
    await db.from("invitation_status").select(STATUS_COLUMNS).eq("mp_id", mpId),
  ) as StatusRow[];
  return buildViews(db, rows);
}

/** Every invitation that has been sent, with its answers, for the data downloads. Public. */
export async function getAllInvitations(): Promise<InvitationView[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("answers");
  const db = createPublicClient();
  const rows = await all<StatusRow>((a, b) =>
    db.from("invitation_status").select(STATUS_COLUMNS).order("invitation_id").range(a, b),
  );
  return buildViews(db, rows);
}

/** One invitation, read with the caller's own client (an office member's session). */
export async function getInvitation(db: Db, invitationId: string) {
  const rows = check(
    await db.from("invitation_status").select(STATUS_COLUMNS).eq("invitation_id", invitationId),
  ) as StatusRow[];
  if (!rows.length) return null;
  return (await buildViews(db, rows))[0]!;
}

/** The invitation a link token opens, or null once the link no longer works. */
export async function getInvitationForToken(token: string) {
  // Per request, never prerendered: the Supabase client reads the clock.
  await connection();
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const db = createPublicClient();
  const hit = check(await db.rpc("invitation_for_token", { token })) as {
    invitation_id: string;
    mp_id: string;
  }[];
  if (!hit.length) return null;
  const view = await getInvitation(db, hit[0]!.invitation_id);
  if (!view) return null;
  const mp = check(
    await db.from("mps_public").select("slug, full_name").eq("id", view.mpId).single(),
  ) as { slug: string; full_name: string };
  return { ...view, mp };
}
