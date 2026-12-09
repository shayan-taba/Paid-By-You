import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { MpPhoto } from "@/components/MpPhoto";
import { PartyTag } from "@/components/PartyTag";
import { SourceSpending } from "@/components/SourceSpending";
import { getProfile } from "@/lib/data/public-data";
import { formatDate, ordinal } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/mps/[slug]">): Promise<Metadata> {
  const profile = await getProfile((await params).slug);
  return { title: profile?.mp.full_name ?? "MP not found" };
}

async function Profile({ slug }: { slug: string }) {
  const profile = await getProfile(slug);
  if (!profile) notFound();
  const { mp, terms, current, currentParliament, firstParliament, spending } = profile;
  const last = terms.at(-1);
  const parliament = spending.filter((q) => q.source === "parliament");
  const executive = spending.filter((q) => q.source === "executive");

  return (
    <article>
      <p className="mb-4 text-sm">
        <AppLink href={current ? "/mps" : "/mps/former"}>
          {current ? "All current MPs" : "All former MPs"}
        </AppLink>
      </p>
      <header className="mb-8 flex gap-4">
        <MpPhoto name={mp.full_name} url={mp.photo_url} size={88} />
        <div>
          <Typography variant="h1">{mp.full_name}</Typography>
          <p className="mt-1">
            <PartyTag party={mp.party} />
            <span className="text-[#4A525C]"> · {mp.electorate ?? "List MP"}</span>
          </p>
          <p className="mt-1 text-[#4A525C]">
            {current
              ? `Member of the ${ordinal(currentParliament ?? 0)} Parliament`
              : last?.ended_on || last?.effective_end
                ? `Former MP. Left ${formatDate((last.ended_on ?? last.effective_end)!)}${last.reason_for_leaving ? ` (${last.reason_for_leaving.toLowerCase()})` : ""}.`
                : "Former MP"}
          </p>
          {mp.profile_url && (
            <p className="mt-1 text-sm">
              <Link href={mp.profile_url}>Official profile on parliament.nz</Link>
            </p>
          )}
        </div>
      </header>

      <section aria-labelledby="terms-heading" className="mb-10">
        <Typography variant="h2" id="terms-heading" gutterBottom>
          {firstParliament
            ? `Terms since the ${ordinal(firstParliament)} Parliament`
            : "Terms in Parliament"}
        </Typography>
        {firstParliament && (
          <Typography className="mb-2 max-w-3xl" color="text.secondary">
            Records on this site start with the {ordinal(firstParliament)} Parliament, so earlier
            terms aren&apos;t listed.
            {mp.profile_url && (
              <>
                {" "}
                The <Link href={mp.profile_url}>official profile</Link> has their full history.
              </>
            )}
          </Typography>
        )}
        <div className="overflow-x-auto" role="region" aria-label="Terms" tabIndex={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Parliament</TableCell>
                <TableCell>Party</TableCell>
                <TableCell>Seat</TableCell>
                <TableCell>From</TableCell>
                <TableCell>To</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {terms.map((t) => (
                <TableRow key={`${t.parliament_no}-${t.started_on}`}>
                  <TableCell>{ordinal(t.parliament_no)}</TableCell>
                  <TableCell>
                    <PartyTag party={t.party} />
                  </TableCell>
                  <TableCell>{t.electorate ?? "List"}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(t.started_on)}</TableCell>
                  <TableCell>
                    {t.ended_on
                      ? `${formatDate(t.ended_on)}${t.reason_for_leaving ? ` (${t.reason_for_leaving})` : ""}`
                      : t.effective_end
                        ? `${formatDate(t.effective_end)} (end of Parliament)`
                        : "Sitting"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section aria-labelledby="expenses-heading">
        <Typography variant="h2" id="expenses-heading" gutterBottom>
          Expenses
        </Typography>
        <Typography className="max-w-3xl" color="text.secondary">
          Figures as published each quarter, in New Zealand dollars rounded to the dollar. They
          cover the period costs were processed, which can include costs from earlier quarters.
        </Typography>
        {!spending.length && (
          <Typography className="mt-4">No published expense figures for this MP yet.</Typography>
        )}
        {parliament.length > 0 && (
          <SourceSpending source="parliament" quarters={parliament} all={spending} />
        )}
        {executive.length > 0 && (
          <SourceSpending source="executive" quarters={executive} all={spending} />
        )}
      </section>
    </article>
  );
}

export default function MpPage({ params }: PageProps<"/mps/[slug]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ slug }) => (
        <Profile slug={slug} />
      ))}
    </Suspense>
  );
}
