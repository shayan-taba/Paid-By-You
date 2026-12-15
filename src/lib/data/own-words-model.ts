import type { InvitationView } from "@/lib/data/disclosure";
import { GROUP_NAMES } from "@/lib/data/expense-columns";
import {
  ARRANGEMENT_ONLY,
  ARRANGEMENTS,
  PURPOSES,
  remainders,
  type Answer,
} from "@/lib/validation/answer";

/** The newest Parliament quarter this MP was asked about, if any. */
export function latestAsked(invitations: InvitationView[]): InvitationView | undefined {
  return invitations
    .filter((i) => i.round.source === "parliament")
    .sort((a, b) => b.round.periodEnd.localeCompare(a.round.periodEnd))[0];
}

/** How much of the asked-about figures an answer explains, in cents. */
export function explainedShare(inv: InvitationView, answer: Answer) {
  const blocks = inv.blocks.map((b) => ({
    group: b.group,
    officialCents: b.officialCents,
    parts: b.parts,
  }));
  const official = blocks.reduce((s, b) => s + Math.max(b.officialCents, 0), 0);
  const notDescribed = Object.values(remainders(blocks, answer)).reduce(
    (s, r) => s + r.notDescribed,
    0,
  );
  const explained = Math.max(official - notDescribed, 0);
  return {
    official,
    explained,
    percent: official > 0 ? Math.min(100, Math.round((explained / official) * 100)) : 0,
  };
}

export type Highlight = {
  category: string;
  kind: string;
  cents: number | null;
  words: string | null;
};

/**
 * A few of the office's lines for a short preview: the ones in their own words first, then
 * the largest. Wellington accommodation is answered with the arrangement, so it counts too.
 */
export function highlights(answer: Answer, max = 3): Highlight[] {
  const all: Highlight[] = [];
  for (const [group, block] of Object.entries(answer.blocks)) {
    const category = GROUP_NAMES[group as keyof typeof GROUP_NAMES] ?? group;
    if (group === ARRANGEMENT_ONLY && block.arrangement) {
      all.push({
        category,
        kind: ARRANGEMENTS[block.arrangement],
        cents: null,
        words: block.arrangement_detail || null,
      });
    }
    if (block.vip_detail) {
      all.push({ category, kind: "VIP transport", cents: null, words: block.vip_detail });
    }
    for (const e of block.entries) {
      all.push({
        category,
        kind: e.refund
          ? `Refund or adjustment${e.purpose ? `: ${PURPOSES[e.purpose]}` : ""}`
          : PURPOSES[e.purpose!],
        cents: e.refund ? -e.amount_cents : e.amount_cents,
        words: e.detail || null,
      });
    }
  }
  return all
    .sort((a, b) => Number(!!b.words) - Number(!!a.words) || (b.cents ?? 0) - (a.cents ?? 0))
    .slice(0, max);
}

/** How many lines there are beyond the preview. */
export function lineCount(answer: Answer): number {
  return Object.entries(answer.blocks).reduce(
    (n, [group, b]) => n + b.entries.length + (group === ARRANGEMENT_ONLY && b.arrangement ? 1 : 0),
    0,
  );
}
