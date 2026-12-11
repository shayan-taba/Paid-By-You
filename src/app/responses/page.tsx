import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { RoundResponses } from "@/components/disclosure/RoundResponses";
import { FIRST_ROUND } from "@/lib/data/public-model";
import { getRoundResponses, getSentRounds } from "@/lib/data/responses";
import { readSort } from "@/lib/data/responses-model";
import { formatPeriod } from "@/lib/format";

export const metadata: Metadata = {
  title: "Who answered",
  description: "Which MPs explained their expenses each quarter, by MP and by party.",
};

async function ResponsesPageContent({ searchParams }: PageProps<"/responses">) {
  await connection();
  const { sort, dir } = await searchParams;
  const rounds = await getSentRounds();
  const latest = rounds[0];
  if (!latest) {
    return (
      <div className="max-w-2xl">
        <Typography variant="h1" gutterBottom>
          Who answered
        </Typography>
        <Typography className="mb-4">
          Each quarter, every MP is asked the same short questions about their own published
          figures, and this page shows who answered. The first questions go out once Parliament
          publishes the {formatPeriod(FIRST_ROUND, "2027-03-31")} figures.
        </Typography>
        <AppLink href="/about">How it works</AppLink>
      </div>
    );
  }
  const rows = await getRoundResponses(latest.id);
  return <RoundResponses round={latest} rounds={rounds} rows={rows} sort={readSort(sort, dir)} />;
}

// Reads the database at request time, not at build, so the build needs no database.
export default function ResponsesPage(props: PageProps<"/responses">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <ResponsesPageContent {...props} />
    </Suspense>
  );
}
