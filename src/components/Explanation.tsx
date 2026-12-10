import { AppLink } from "@/components/AppLink";
import { remainderTotal } from "@/components/disclosure/remainderTotal";
import { statusText } from "@/components/disclosure/statusText";
import type { InvitationView } from "@/lib/data/disclosure";
import {
  coveredByDia,
  FIRST_ROUND,
  quarterKey,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatDollars, formatPeriod } from "@/lib/format";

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
        <strong>Explanation:</strong> Not asked.{" "}
        <AppLink href={`/mps/${slug}#executive`}>Why</AppLink>
      </>
    );
  }
  if ((q.groups.total ?? 0) === 0) {
    return coveredByDia(q, all) ? (
      <>Costs met by DIA while a minister.</>
    ) : (
      <>Nothing to explain.</>
    );
  }
  const inv = invitationFor(q, invitations);
  if (!inv) {
    return (
      <>
        <strong>Explanation:</strong> Not asked
        {q.periodStart < FIRST_ROUND
          ? `. Questions start with ${formatPeriod(FIRST_ROUND, "2027-03-31")}.`
          : "."}
      </>
    );
  }
  const left = remainderTotal(inv);
  return (
    <>
      <strong>Explanation:</strong> {statusText(inv)}.
      {left != null && (
        <>
          {" "}
          Not described by the office: <strong>{formatDollars(left)}</strong>.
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
    </>
  );
}
