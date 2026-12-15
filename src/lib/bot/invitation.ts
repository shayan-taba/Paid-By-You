/**
 * The MP and quarter a block names, looked up with the server key: the MP, the round, the
 * invitation, and the BlockSpec to read the block against (ADR-020).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BlockSpec } from "@/lib/answer-block/fields";
import { quarterLabel } from "@/lib/answer-block/fields";
import type { QuestionSetId } from "@/lib/answer-block/question-sets";
import type { ExpenseGroup } from "@/lib/data/expense-columns";
import type { TravelPart } from "@/lib/validation/answer";

export type Mp = { id: string; slug: string; name: string };

export type FoundInvitation = {
  invitationId: string;
  roundId: string;
  periodStart: string;
  periodEnd: string;
  isOpen: boolean;
  spec: BlockSpec;
};

const GROUP_ORDER: ExpenseGroup[] = [
  "travel",
  "accommodation_wellington",
  "accommodation_other",
  "reported_separately",
];
const PART_ORDER: TravelPart[] = ["domestic", "international", "vip"];

/** By the slug in brackets after the name, or else the name exactly (ignoring case). */
export async function findMp(
  db: SupabaseClient,
  header: { slug?: string; mp?: string },
): Promise<Mp | null> {
  if (header.slug) {
    const { data, error } = await db
      .from("mps")
      .select("id, slug, full_name")
      .eq("slug", header.slug)
      .maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, slug: data.slug, name: data.full_name } : null;
  }
  if (!header.mp) return null;
  const { data, error } = await db
    .from("mps")
    .select("id, slug, full_name")
    .ilike("full_name", header.mp.trim().replace(/[%_]/g, ""));
  if (error) throw error;
  return data?.length === 1
    ? { id: data[0]!.id, slug: data[0]!.slug, name: data[0]!.full_name }
    : null;
}

/** The MP's sent invitation for the quarter ("2027 Q1"), with what the block asks. */
export async function findInvitation(
  db: SupabaseClient,
  mp: Mp,
  quarter: string,
): Promise<FoundInvitation | null> {
  const { data: rounds, error } = await db
    .from("disclosure_rounds")
    .select("id, source, period_start, period_end, invited_at, question_set")
    .eq("source", "parliament")
    .not("invited_at", "is", null);
  if (error) throw error;
  const round = (rounds ?? []).find((r) => quarterLabel(r.period_end as string) === quarter);
  if (!round) return null;

  const { data: inv, error: invErr } = await db
    .from("invitations")
    .select(
      "id, sent_at, revoked_at, disclosure_blocks(comparison_group, official_cents, disclosure_block_parts(part, official_cents))",
    )
    .eq("round_id", round.id)
    .eq("mp_id", mp.id)
    .not("sent_at", "is", null)
    .is("revoked_at", null)
    .maybeSingle();
  if (invErr) throw invErr;
  if (!inv) return null;

  const [{ data: adj, error: adjErr }, { data: status, error: stErr }] = await Promise.all([
    db
      .from("invitation_adjustments")
      .select("comparison_group, official_cents")
      .eq("invitation_id", inv.id),
    db.from("invitation_status").select("is_open").eq("invitation_id", inv.id).maybeSingle(),
  ]);
  if (adjErr) throw adjErr;
  if (stErr) throw stErr;

  type BlockRow = {
    comparison_group: ExpenseGroup;
    official_cents: number;
    disclosure_block_parts: { part: TravelPart; official_cents: number }[] | null;
  };
  const blocks = (inv.disclosure_blocks as unknown as BlockRow[])
    .map((b) => ({
      group: b.comparison_group,
      officialCents: Number(b.official_cents),
      ...(b.disclosure_block_parts?.length
        ? {
            parts: [...b.disclosure_block_parts]
              .sort((x, y) => PART_ORDER.indexOf(x.part) - PART_ORDER.indexOf(y.part))
              .map((p) => ({ part: p.part, officialCents: Number(p.official_cents) })),
          }
        : {}),
    }))
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));

  return {
    invitationId: inv.id as string,
    roundId: round.id as string,
    periodStart: round.period_start as string,
    periodEnd: round.period_end as string,
    isOpen: Boolean(status?.is_open),
    spec: {
      slug: mp.slug,
      mpName: mp.name,
      periodEnd: round.period_end as string,
      blocks,
      adjustments: (adj ?? []).map((a) => ({
        group: a.comparison_group as ExpenseGroup,
        officialCents: Number(a.official_cents),
      })),
      familyAsked: round.source === "parliament",
      questionSet: round.question_set as QuestionSetId,
    },
  };
}
