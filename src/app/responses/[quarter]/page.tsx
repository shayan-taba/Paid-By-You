import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoundResponses } from "@/components/disclosure/RoundResponses";
import { getRoundResponses, getSentRounds } from "@/lib/data/responses";
import { readSort } from "@/lib/data/responses-model";
import { formatPeriod } from "@/lib/format";
import { roundDescription } from "@/lib/seo/descriptions";
import { pageMeta } from "@/lib/seo/meta";

export async function generateMetadata({
  params,
}: PageProps<"/responses/[quarter]">): Promise<Metadata> {
  const { quarter } = await params;
  const round = (await getSentRounds()).find((r) => r.key === quarter);
  // Here as well as in the page, so the head carries the not-found title and noindex.
  if (!round) notFound();
  const period = formatPeriod(round.periodStart, round.periodEnd);
  // Sorted views (?sort=…) all point at the plain address.
  return pageMeta({
    title: `Who answered: ${period}`,
    description: roundDescription(period),
    path: `/responses/${quarter}`,
    image: `/responses/${quarter}/opengraph-image`,
  });
}

async function Round({
  quarter,
  searchParams,
}: {
  quarter: string;
  searchParams: PageProps<"/responses/[quarter]">["searchParams"];
}) {
  const { sort, dir } = await searchParams;
  const rounds = await getSentRounds();
  const round = rounds.find((r) => r.key === quarter);
  if (!round) notFound();
  return (
    <RoundResponses
      round={round}
      rounds={rounds}
      rows={await getRoundResponses(round.id)}
      sort={readSort(sort, dir)}
    />
  );
}

export default function RoundPage({ params, searchParams }: PageProps<"/responses/[quarter]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ quarter }) => (
        <Round quarter={quarter} searchParams={searchParams} />
      ))}
    </Suspense>
  );
}
