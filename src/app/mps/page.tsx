import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { MpDirectory } from "@/components/MpDirectory";
import { getDirectory } from "@/lib/data/public-data";
import { ordinal } from "@/lib/format";

export const metadata: Metadata = { title: "MPs" };

async function MpsPageContent() {
  await connection();
  const all = await getDirectory();
  const current = all.filter((m) => m.current);
  const parliament = current.reduce((n, m) => Math.max(n, m.lastParliament ?? 0), 0);
  return (
    <>
      <Typography variant="h1" gutterBottom>
        Members of Parliament
      </Typography>
      <Typography className="mb-6 max-w-2xl" color="text.secondary">
        {current.length} members of the {parliament ? ordinal(parliament) : "current"} Parliament.
        Choose an MP to see their terms and the expenses published for them each quarter.{" "}
        <AppLink href="/mps/former">Former MPs</AppLink> are listed separately.
      </Typography>
      <MpDirectory mps={current} />
    </>
  );
}

// Reads the database at request time, not at build, so the build needs no database.
export default function MpsPage() {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <MpsPageContent />
    </Suspense>
  );
}
