import { AppLink } from "@/components/AppLink";
import { NotDescribed } from "@/components/disclosure/NotDescribed";
import { remainderTotal } from "@/components/disclosure/remainderTotal";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import { StatusLine } from "@/components/disclosure/StatusLine";
import type { InvitationView } from "@/lib/data/disclosure";
import {
  coveredByDia,
  FIRST_ROUND,
  FIRST_ROUND_END,
  quarterKey,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatPeriod } from "@/lib/format";

/** The invitation that asked about this quarter's figures, if any. */
export function invitationFor(q: QuarterFigures, invitations: InvitationView[]) {
  return invitations.find(
    (i) =>
      i.round.source === q.source &&
      i.round.periodStart === q.periodStart &&
      i.round.periodEnd === q.periodEnd,
  );
}

/** Where a quarter's figures stand on explanations, in one line. */
export function Explanation({
  q,
  all,
  slug,
  invitations,
}: {
  q: QuarterFigures;
  all: QuarterFigures[];
  slug: string;
  invitations: InvitationView[];
}) {
  if (q.source === "executive") {
    return (
      <>
        <StatusBadge state="not_asked" /> <AppLink href={`/mps/${slug}#executive`}>Why</AppLink>
      </>
    );
  }
  if ((q.groups.total ?? 0) === 0) {
    return coveredByDia(q, all) ? (
      <>Costs met by DIA while a minister.</>
    ) : (
      <>Nil, so nothing to explain.</>
    );
  }
  const inv = invitationFor(q, invitations);
  if (!inv) {
    return (
      <>
        <StatusBadge state="not_asked" />
        {q.periodStart < FIRST_ROUND &&
          ` Questions start with ${formatPeriod(FIRST_ROUND, FIRST_ROUND_END)}.`}
      </>
    );
  }
  const left = remainderTotal(inv);
  return (
    <>
      <StatusLine inv={inv}>
        {left != null && (
          <>
            {" "}
            <NotDescribed cents={left} />.
          </>
        )}
        {inv.versions.length > 0 && (
          <>
            {" "}
            <AppLink href={`/mps/${slug}/${quarterKey(q.periodEnd)}#answer-${q.source}`}>
              Read the answer
            </AppLink>
          </>
        )}
      </StatusLine>
    </>
  );
}
