import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { MpDirectory } from "@/components/MpDirectory";
import { getDirectory, getFirstParliament } from "@/lib/data/public-data";
import { ordinal } from "@/lib/format";

export const metadata: Metadata = { title: "Former MPs" };

export default async function FormerMpsPage() {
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
      <MpDirectory mps={former} former />
    </>
  );
}
