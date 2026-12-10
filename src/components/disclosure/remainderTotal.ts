import type { InvitationView } from "@/lib/data/disclosure";
import { remainders } from "@/lib/validation/answer";

/** The latest published answer, unless it was withdrawn or declined. */
export function currentAnswer(inv: InvitationView) {
  const v = inv.versions[0];
  return v && v.kind === "answered" && !v.withdrawnAt ? v : undefined;
}

/** Total not described by the latest answer, or null when there's no answer to measure. */
export function remainderTotal(inv: InvitationView): number | null {
  const v = currentAnswer(inv);
  if (!v) return null;
  const r = remainders(
    inv.blocks.map((b) => ({ group: b.group, officialCents: b.officialCents, parts: b.parts })),
    v.answer,
  );
  return Object.values(r).reduce((s, x) => s + x.notDescribed, 0);
}
