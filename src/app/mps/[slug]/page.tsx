import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExternalLink } from "@/components/ExternalLink";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DownloadLinks } from "@/components/DownloadLinks";
import { MpPhoto } from "@/components/MpPhoto";
import { PartyTag } from "@/components/PartyTag";
import { LatestQuarter } from "@/components/LatestQuarter";
import { OnThisPage } from "@/components/OnThisPage";
import { SOURCE, SourceSpending } from "@/components/SourceSpending";
import { ExplanationRecord } from "@/components/disclosure/ExplanationRecord";
import { InTheirWords } from "@/components/disclosure/InTheirWords";
import { compareHref } from "@/lib/data/compare-model";
import { DATASETS, downloadHref } from "@/lib/data/downloads-model";
import { latestAsked } from "@/lib/data/own-words-model";
import { allNil, latestQuarter } from "@/lib/data/public-model";
import { getMpInvitations } from "@/lib/data/disclosure";
import { getProfile } from "@/lib/data/public-data";
import { formatDate, ordinal } from "@/lib/format";
import { JsonLd } from "@/components/JsonLd";
import { mpDescription } from "@/lib/seo/descriptions";
import { pageMeta } from "@/lib/seo/meta";
import { breadcrumbs } from "@/lib/seo/structured-data";

export async function generateMetadata({ params }: PageProps<"/mps/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getProfile(slug);
  // Here as well as in the page, so the head carries the not-found title and noindex.
  if (!profile) notFound();
  return pageMeta({
    title: profile.mp.full_name,
    description: mpDescription(profile.mp, profile.current),
    path: `/mps/${slug}`,
    image: `/mps/${slug}/opengraph-image`,
  });
}

async function Profile({ slug }: { slug: string }) {
  const profile = await getProfile(slug);
  if (!profile) notFound();
  const { mp, terms, current, currentParliament, firstParliament, spending } = profile;
  const last = terms.at(-1);
  // One block per source, a source that is nil every quarter last (usually a minister's
  // Parliament figures).
  const sources = (["parliament", "executive"] as const)
    .map((source) => ({ source, quarters: spending.filter((q) => q.source === source) }))
    .filter((s) => s.quarters.length > 0)
    .sort((a, b) => Number(allNil(a.quarters)) - Number(allNil(b.quarters)));
  const latest = latestQuarter(spending);
  const invitations = await getMpInvitations(mp.id);
  const contents = [
    ...(latestAsked(invitations) ? [{ id: "own-words", label: "In their own words" }] : []),
    ...(latest.length ? [{ id: "latest", label: "Latest quarter" }] : []),
    ...(sources.length
      ? sources.map((s) => ({ id: s.source, label: SOURCE[s.source].heading }))
      : [{ id: "expenses", label: "Expenses" }]),
    { id: "terms", label: "Terms" },
  ];

  return (
    <article>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          current ? { name: "MPs", path: "/mps" } : { name: "Former MPs", path: "/mps/former" },
          { name: mp.full_name, path: `/mps/${mp.slug}` },
        ])}
      />
      {/* The overview sits on a grey band that runs the full width of the window, so the page
          reads as a header (who they are, how they've answered) and then the detail. */}
      <div className="-mt-8 mb-10 bg-[#F4F5F7] pt-6 pb-8 shadow-[0_0_0_100vmax_#F4F5F7] [clip-path:inset(0_-100vmax)]">
        <p className="mt-0 mb-4 text-sm">
          <AppLink href={current ? "/mps" : "/mps/former"}>
            {current ? "All current MPs" : "All former MPs"}
          </AppLink>
        </p>
        <header className="flex gap-4">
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
                <ExternalLink href={mp.profile_url}>Official profile on parliament.nz</ExternalLink>
              </p>
            )}
            {spending.length > 0 && (
              <p className="mt-1 text-sm">
                <AppLink href={compareHref([mp.slug])}>Compare with similar MPs</AppLink>
              </p>
            )}
            <ExplanationRecord invitations={invitations} slug={mp.slug} current={current} />
          </div>
        </header>
      </div>

      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
        <div>
          <OnThisPage items={contents} />
        </div>
        <div className="min-w-0">
          <InTheirWords invitations={invitations} slug={mp.slug} />
          {latest.length > 0 && (
            <LatestQuarter
              quarters={latest}
              all={spending}
              slug={mp.slug}
              invitations={invitations}
            />
          )}
          <section id="expenses" aria-labelledby="expenses-heading" className="scroll-mt-6">
            <Typography variant="h2" id="expenses-heading" gutterBottom>
              Expenses
            </Typography>
            <Typography className="max-w-3xl" color="text.secondary">
              Figures as published each quarter, in New Zealand dollars rounded to the dollar. They
              cover the period costs were processed, which can include costs from earlier quarters.
            </Typography>
            {!spending.length && (
              <Typography className="mt-4">
                No published expense figures for this MP yet.
              </Typography>
            )}
            {sources.map((s) => (
              <SourceSpending
                key={s.source}
                source={s.source}
                quarters={s.quarters}
                all={spending}
                slug={mp.slug}
                invitations={invitations}
              />
            ))}
            {spending.length > 0 && (
              <DownloadLinks
                className="mt-8"
                lead={`Download ${mp.full_name}'s figures as CSV:`}
                links={[
                  {
                    href: downloadHref(DATASETS.expenses.file, { mps: [mp.slug] }),
                    label: "Expenses",
                  },
                  {
                    href: downloadHref(DATASETS.columns.file, { mps: [mp.slug] }),
                    label: "Every column",
                  },
                  ...(invitations.length
                    ? [
                        {
                          href: downloadHref(DATASETS.explanations.file, { mps: [mp.slug] }),
                          label: "Explanations",
                          voice: true,
                        },
                      ]
                    : []),
                  { href: "/data", label: "All MPs", page: true as const },
                ]}
              />
            )}
          </section>
          <section id="terms" aria-labelledby="terms-heading" className="mt-12 scroll-mt-6">
            <Typography variant="h2" id="terms-heading" gutterBottom>
              {firstParliament
                ? `Terms since the ${ordinal(firstParliament)} Parliament`
                : "Terms in Parliament"}
            </Typography>
            {firstParliament && (
              <Typography className="mb-2 max-w-3xl" color="text.secondary">
                Records on this site start with the {ordinal(firstParliament)} Parliament, so
                earlier terms aren&apos;t listed.
                {mp.profile_url && (
                  <>
                    {" "}
                    The <ExternalLink href={mp.profile_url}>official profile</ExternalLink> has
                    their full history.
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
                      <TableCell className="whitespace-nowrap">
                        {formatDate(t.started_on)}
                      </TableCell>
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
        </div>
      </div>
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
