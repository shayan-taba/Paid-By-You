import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { RoundResponses } from "@/components/disclosure/RoundResponses";
import { FIRST_ROUND } from "@/lib/data/public-model";
import { getRoundResponses, getSentRounds } from "@/lib/data/responses";
import { readSort } from "@/lib/data/responses-model";
import { formatPeriod } from "@/lib/format";
import { pageMeta } from "@/lib/seo/meta";

export const metadata: Metadata = pageMeta({
  title: "Who answered",
  description: "Which MPs explained their expenses each quarter, by MP and by party.",
  path: "/responses",
});

async function ResponsesPageContent({ searchParams }: PageProps<"/responses">) {
  await connection();
  const { sort, dir, quarter } = await searchParams;
  const rounds = await getSentRounds();
  const latest = rounds[0];
  // The quarter form's fallback, used before scripts run: /responses?quarter=2026-q4.
  if (typeof quarter === "string") {
    const chosen = rounds.find((r) => r.key === quarter);
    redirect(chosen && chosen !== latest ? `/responses/${chosen.key}` : "/responses");
  }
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
