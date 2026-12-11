import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoundResponses } from "@/components/disclosure/RoundResponses";
import { getRoundResponses, getSentRounds } from "@/lib/data/responses";
import { readSort } from "@/lib/data/responses-model";
import { formatPeriod } from "@/lib/format";

export async function generateMetadata({
  params,
}: PageProps<"/responses/[quarter]">): Promise<Metadata> {
  const { quarter } = await params;
  const round = (await getSentRounds()).find((r) => r.key === quarter);
  return {
    title: round
      ? `Who answered: ${formatPeriod(round.periodStart, round.periodEnd)}`
      : "Not found",
  };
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
