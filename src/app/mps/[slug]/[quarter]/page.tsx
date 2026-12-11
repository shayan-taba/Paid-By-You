import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExternalLink } from "@/components/ExternalLink";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DownloadLinks } from "@/components/DownloadLinks";
import { StatusLine } from "@/components/disclosure/StatusLine";
import { RulesLink } from "@/components/RulesLink";
import { AnswerBlocks } from "@/components/disclosure/AnswerBlocks";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { OwnWords } from "@/components/disclosure/OwnWords";
import { currentAnswer } from "@/components/disclosure/remainderTotal";
import { Explanation } from "@/components/Explanation";
import { getMpInvitations, type InvitationView } from "@/lib/data/disclosure";
import { DATASETS, downloadHref } from "@/lib/data/downloads-model";
import { SOURCE } from "@/components/SourceSpending";
import { invitationFor, notes, quarterByKey, type QuarterFigures } from "@/lib/data/public-model";
import { getProfile } from "@/lib/data/public-data";
import { formatDollars, formatNzDate, formatPeriod } from "@/lib/format";
import { JsonLd } from "@/components/JsonLd";
import { quarterDescription } from "@/lib/seo/descriptions";
import { pageMeta } from "@/lib/seo/meta";
import { breadcrumbs } from "@/lib/seo/structured-data";

const GROUPS = [
  ["accommodation_wellington", "Wellington accommodation"],
  ["accommodation_other", "Other accommodation"],
  ["travel", "Travel"],
  ["total", "Total"],
] as const;

export async function generateMetadata({
  params,
}: PageProps<"/mps/[slug]/[quarter]">): Promise<Metadata> {
  const { slug, quarter } = await params;
  const profile = await getProfile(slug);
  const q = profile ? quarterByKey(profile.spending, quarter)[0] : undefined;
  // Here as well as in the page, so the head carries the not-found title and noindex.
  if (!profile || !q) notFound();
  const period = formatPeriod(q.periodStart, q.periodEnd);
  return pageMeta({
    title: `${profile.mp.full_name}, ${period}`,
    description: quarterDescription(profile.mp, period),
    path: `/mps/${slug}/${quarter}`,
    image: `/mps/${slug}/opengraph-image`,
  });
}

async function Quarter({ slug, quarter }: { slug: string; quarter: string }) {
  const profile = await getProfile(slug);
  if (!profile) notFound();
  const quarters = quarterByKey(profile.spending, quarter);
  if (!quarters.length) notFound();
  const { mp, spending } = profile;
  const invitations = await getMpInvitations(mp.id);
  const first = quarters[0]!;

  return (
    <article>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          profile.current
            ? { name: "MPs", path: "/mps" }
            : { name: "Former MPs", path: "/mps/former" },
          { name: mp.full_name, path: `/mps/${slug}` },
          {
            name: formatPeriod(first.periodStart, first.periodEnd),
            path: `/mps/${slug}/${quarter}`,
          },
        ])}
      />
      <p className="mb-4 text-sm">
        <AppLink href={`/mps/${slug}`}>{mp.full_name}</AppLink>
      </p>
      <Typography variant="h1" gutterBottom>
        {formatPeriod(first.periodStart, first.periodEnd)}
      </Typography>
      <Typography className="mb-8 max-w-3xl" color="text.secondary">
        {mp.full_name}&apos;s figures for the quarter as published, in New Zealand dollars rounded
        to the dollar. They cover the period costs were processed, which can include costs from
        earlier quarters.
      </Typography>
      {quarters.map((q) => (
        <SourceQuarter
          key={q.releaseId}
          q={q}
          all={spending}
          slug={slug}
          invitations={invitations}
        />
      ))}
      <DownloadLinks
        lead="Download this quarter as CSV:"
        links={[
          {
            href: downloadHref(DATASETS.expenses.file, { mps: [slug], quarters: [quarter] }),
            label: mp.full_name,
          },
          {
            href: downloadHref(DATASETS.expenses.file, { quarters: [quarter] }),
            label: "Every MP",
          },
          { href: "/data", label: "More downloads", page: true },
        ]}
      />
    </article>
  );
}

function SourceQuarter({
  q,
  all,
  slug,
  invitations,
}: {
  q: QuarterFigures;
  all: QuarterFigures[];
  slug: string;
  invitations: InvitationView[];
}) {
  const text = SOURCE[q.source];
  const headingId = `${q.source}-heading`;
  const separate = q.columns.find((c) => c.group === "reported_separately")?.name ?? text.separate;
  const n = notes(q, all);
  return (
    <section aria-labelledby={headingId} className="mb-12">
      <Typography variant="h2" id={headingId} gutterBottom>
        {text.heading}
      </Typography>
      <Typography variant="body2" color="text.secondary" className="mb-4 max-w-3xl">
        {text.intro}
      </Typography>
      {text.rules && (
        <p className="-mt-2 mb-4">
          <RulesLink rules={text.rules} />
        </p>
      )}

      <dl className="m-0 mb-4 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-2">
        {[...GROUPS, ["reported_separately", separate] as const].map(([group, label]) => (
          <div key={group} className="contents">
            <dt className={group === "total" ? "font-semibold" : undefined}>{label}</dt>
            <dd
              className={`m-0 text-right tabular-nums ${group === "total" ? "font-semibold" : ""}`}
            >
              {formatDollars(q.groups[group] ?? 0)}
            </dd>
          </div>
        ))}
      </dl>
      {n.length > 0 && (
        <ul className="mb-4 max-w-3xl text-[0.9375rem]">
          {n.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}

      {invitationFor(q, invitations)?.versions.length ? (
        <OfficeAnswer inv={invitationFor(q, invitations)!} source={q.source} />
      ) : (
        <DisclosurePanel
          id={`answer-${q.source}`}
          label="The office's explanation"
          className="mb-8 max-w-3xl scroll-mt-6"
        >
          <p className="m-0 text-[0.9375rem]">
            <Explanation q={q} all={all} slug={slug} invitations={invitations} />
          </p>
          {text.notAsked && <p className="mt-2 mb-0 text-[0.9375rem]">{text.notAsked}</p>}
        </DisclosurePanel>
      )}

      <Typography variant="h3" component="h3" gutterBottom>
        Every column as published
        {q.version > 1 && ` (corrected, version ${q.version})`}
      </Typography>
      <dl className="m-0 mb-4 grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-[0.9375rem]">
        {q.columns.map((c) => (
          <div key={c.name} className="contents">
            <dt>{c.name}</dt>
            <dd className="m-0 text-right tabular-nums">{formatDollars(c.amountCents)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[0.9375rem]">
        {q.xlsxUrl && <ExternalLink href={q.xlsxUrl}>Source spreadsheet</ExternalLink>}
        {q.xlsxUrl && q.pdfUrl && " · "}
        {q.pdfUrl && <ExternalLink href={q.pdfUrl}>PDF</ExternalLink>}
      </p>
    </section>
  );
}

export default function QuarterPage({ params }: PageProps<"/mps/[slug]/[quarter]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      {params.then(({ slug, quarter }) => (
        <Quarter slug={slug} quarter={quarter} />
      ))}
    </Suspense>
  );
}

/** The office's own statement, with every earlier version (charter P3, M5). */
function OfficeAnswer({ inv, source }: { inv: InvitationView; source: string }) {
  const current = currentAnswer(inv);
  const earlier = inv.versions.filter((v) => v !== current && v.kind === "answered");
  return (
    <section
      id={`answer-${source}`}
      aria-labelledby={`answer-${source}-heading`}
      className="mb-8 max-w-3xl scroll-mt-6"
    >
      <h3 id={`answer-${source}-heading`} className="sr-only">
        The office&apos;s explanation
      </h3>
      <OwnWords
        label="The office's explanation, in its own words"
        meta={
          <>
            <StatusLine inv={inv}>
              {current?.channel === "email" && " Sent by email and entered by us."}
              {current && current.version > 1 && ` Version ${current.version}.`}
            </StatusLine>
          </>
        }
      >
        {current && (
          <>
            <AnswerBlocks
              blocks={inv.blocks}
              answer={current.answer}
              adjustments={inv.adjustments}
            />
          </>
        )}
      </OwnWords>
      {earlier.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-[0.9375rem] font-medium">
            Earlier versions ({earlier.length})
          </summary>
          <ol className="m-0 mt-3 flex list-none flex-col gap-5 p-0">
            {earlier.map((v) => (
              <li key={v.id} className="rounded border border-[#D5D9DE] p-4">
                <p className="mt-0 font-semibold">
                  Version {v.version}, {formatNzDate(v.submittedAt)}
                  {v.withdrawnAt &&
                    `: withdrawn ${formatNzDate(v.withdrawnAt)}. ${v.withdrawnReason}`}
                </p>
                {!v.withdrawnAt && (
                  <AnswerBlocks
                    blocks={inv.blocks}
                    answer={v.answer}
                    adjustments={inv.adjustments}
                  />
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
