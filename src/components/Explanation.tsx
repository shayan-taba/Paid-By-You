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
  invitationFor,
  ministerDuring,
  quarterKey,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatPeriod } from "@/lib/format";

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
        {q.periodStart < FIRST_ROUND
          ? ` Questions start with ${formatPeriod(FIRST_ROUND, FIRST_ROUND_END)}.`
          : ministerDuring(q, all) && " A minister during this quarter."}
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
