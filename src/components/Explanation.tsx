import { AppLink } from "@/components/AppLink";
import { coveredByDia, FIRST_ROUND, type QuarterFigures } from "@/lib/data/public-model";
import { formatPeriod } from "@/lib/format";

/**
 * Where a quarter's figures stand on explanations. Answers aren't shown on the site yet, so a
 * quarter that was asked about gets a placeholder.
 */
export function Explanation({
  q,
  all,
  slug,
}: {
  q: QuarterFigures;
  all: QuarterFigures[];
  slug: string;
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
  if (q.periodStart < FIRST_ROUND) {
    return (
      <>
        <strong>Explanation:</strong> Not asked. Questions start with{" "}
        {formatPeriod(FIRST_ROUND, "2027-03-31")}.
      </>
    );
  }
  return (
    <>
      <strong>Explanation:</strong> The office&apos;s explanation will show here.
    </>
  );
}
