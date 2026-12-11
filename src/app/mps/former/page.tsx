import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { MpDirectory } from "@/components/MpDirectory";
import { readDirectorySort } from "@/lib/data/directory-sort";
import { getDirectory, getFirstParliament } from "@/lib/data/public-data";
import { ordinal } from "@/lib/format";
import { pageMeta } from "@/lib/seo/meta";

export const metadata: Metadata = pageMeta({
  title: "Former MPs",
  description:
    "New Zealand MPs who have left Parliament, with when they left and their expenses as published while they were MPs.",
  path: "/mps/former",
});

async function FormerMpsPageContent({ searchParams }: PageProps<"/mps/former">) {
  await connection();
  const { sort, dir } = await searchParams;
  const [directory, first] = await Promise.all([getDirectory(), getFirstParliament()]);
  const former = directory.filter((m) => !m.current);
  return (
    <>
      <Typography variant="h1" gutterBottom>
        Former MPs
      </Typography>
      <Typography className="mb-6 max-w-2xl" color="text.secondary">
        {first
          ? `MPs who served from the ${ordinal(first)} Parliament on and are no longer in Parliament. Earlier MPs aren't listed.`
          : "MPs who are no longer in Parliament."}{" "}
        Their published expenses stay on their pages. See also{" "}
        <AppLink href="/mps">current MPs</AppLink>.
      </Typography>
      <MpDirectory mps={former} former sort={readDirectorySort(sort, dir, true)} />
    </>
  );
}

// Reads the database at request time, not at build, so the build needs no database.
export default function FormerMpsPage(props: PageProps<"/mps/former">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <FormerMpsPageContent {...props} />
    </Suspense>
  );
}
