import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { SpendingChart } from "@/components/SpendingChart";
import { AppLink } from "@/components/AppLink";
import { ColumnInfo } from "@/components/ColumnInfo";
import { RulesLink } from "@/components/RulesLink";
import { LATEST_COUNT, SHOW_ALL_HIDDEN } from "@/components/showAll";
import { ShowAllQuarters } from "@/components/ShowAllQuarters";
import { invitationFor } from "@/components/Explanation";
import { STATES } from "@/components/disclosure/identity";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import type { InvitationView } from "@/lib/data/disclosure";
import {
  allNil,
  coveredByDia,
  FIRST_ROUND,
  FIRST_ROUND_END,
  hasNegative,
  NEGATIVE_FIGURE_NOTE,
  quarterKey,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatDollars, formatPeriod, ordinal } from "@/lib/format";

export const SOURCE = {
  parliament: {
    heading: "Parliamentary Service",
    intro:
      "Travel and accommodation paid by the Parliamentary Service, from its quarterly members' expenses disclosure.",
    separate: "Inter-parliamentary travel",
    separateShort: "Inter-parliament",
    notAsked: null,
    // What MPs can claim from the Parliamentary Service is set by the Speaker's Directions.
    rules: {
      href: "https://www.parliament.nz/en/pb/parliamentary-rules/ps-and-oc-administered-secondary-legislation/speaker-s-directions-2023/",
      label: "What MPs can claim: the Speaker's Directions (parliament.nz)",
    },
  },
  executive: {
    heading: "As a minister (Department of Internal Affairs)",
    intro:
      "Costs paid by the Department of Internal Affairs while the MP was a minister. These include spouse and staff costs where relevant and exclude GST, so they are shown separately and never added to Parliamentary Service figures.",
    separate: "International travel (Cabinet-approved)",
    separateShort: "International",
    // v1 decision (ADR-016, 10 December 2026): ministers aren't invited to explain these.
    notAsked:
      "While an MP is a Minister, the Department of Internal Affairs pays their travel and accommodation. We don't currently invite Ministers to explain these figures. Records about them may be requestable under the Official Information Act.",
    rules: null,
  },
} as const;

export function notes(q: QuarterFigures, all: QuarterFigures[]): string[] {
  const out: string[] = [];
  if (q.spansElection) {
    out.push(
      `Covers time in the ${q.parliaments.map(ordinal).join(" and ")} Parliaments; the figure can't be split.`,
    );
  }
  if (q.afterLeaving) out.push("Processed after the MP left Parliament.");
  if (hasNegative(q)) out.push(NEGATIVE_FIGURE_NOTE);
  if (coveredByDia(q, all)) out.push("Nil here: costs were met by DIA while a minister.");
  for (const f of q.footnotes) out.push(f.text ? `Note ${f.mark}: ${f.text}` : `Note ${f.mark}.`);
  return out;
}

/**
 * One source's quarters for an MP: chart, the latest quarters by comparison group (all on
 * request), each linking to its quarter page. A source that is nil every quarter is one line.
 */
export function SourceSpending({
  source,
  quarters,
  all,
  slug,
  invitations,
}: {
  source: keyof typeof SOURCE;
  quarters: QuarterFigures[];
  all: QuarterFigures[];
  slug: string;
  invitations: InvitationView[];
}) {
  const asked = source === "parliament";
  const text = SOURCE[source];
  const g = (q: QuarterFigures, k: keyof QuarterFigures["groups"]) => q.groups[k] ?? 0;
  const separateName =
    quarters.flatMap((q) => q.columns).find((c) => c.group === "reported_separately")?.name ??
    text.separate;
  const headingId = `${source}-heading`;
  const oldest = quarters.at(-1)!;
  const newest = quarters[0]!;

  if (allNil(quarters)) {
    const dia = quarters.every((q) => coveredByDia(q, all));
    return (
      <section id={source} aria-labelledby={headingId} className="mt-10 scroll-mt-6">
        <Typography variant="h3" component="h3" id={headingId} gutterBottom>
          {text.heading}
        </Typography>
        <Typography className="max-w-3xl">
          Nil every quarter on record, {formatPeriod(oldest.periodStart, oldest.periodEnd)} to{" "}
          {formatPeriod(newest.periodStart, newest.periodEnd)}
          {dia ? ": costs were met by DIA while a minister." : "."}
        </Typography>
      </section>
    );
  }

  return (
    <section id={source} aria-labelledby={headingId} className="mt-10 scroll-mt-6">
      <Typography variant="h3" component="h3" id={headingId} gutterBottom>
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
      {text.notAsked && (
        <Typography
          variant="body2"
          className="mb-4 max-w-3xl rounded bg-[#F4F5F7] px-4 py-3"
          data-testid="not-asked"
        >
          <strong>Explanations: Not asked.</strong> {text.notAsked}
        </Typography>
      )}

      <figure className="m-0 mb-6">
        <figcaption className="mb-2 text-sm text-[#4A525C]">
          Quarterly spending by type, oldest first. The table below has the same figures.
        </figcaption>
        <div aria-hidden="true">
          <SpendingChart
            separateLabel={separateName}
            quarters={[...quarters].reverse().map((q) => ({
              label: formatPeriod(q.periodStart, q.periodEnd),
              accommodationWellington: g(q, "accommodation_wellington") / 100,
              accommodationOther: g(q, "accommodation_other") / 100,
              travel: g(q, "travel") / 100,
              reportedSeparately: g(q, "reported_separately") / 100,
            }))}
          />
        </div>
      </figure>

      <ShowAllQuarters total={quarters.length}>
        <div
          className="overflow-x-auto"
          role="region"
          aria-label={`${text.heading} figures`}
          tabIndex={0}
        >
          <Table size="small">
            <TableHead>
              {/* Accommodation spans its two columns, so "accommodation" isn't printed twice. */}
              <TableRow>
                <TableCell rowSpan={2} className="align-bottom">
                  Quarter
                </TableCell>
                <TableCell
                  colSpan={2}
                  align="center"
                  scope="colgroup"
                  className="border-b border-[#D5D9DE] pb-1"
                >
                  Accommodation
                </TableCell>
                <TableCell rowSpan={2} align="right" className="align-bottom">
                  Travel
                </TableCell>
                <TableCell rowSpan={2} align="right" className="align-bottom">
                  Total
                </TableCell>
                <TableCell rowSpan={2} align="right" className="align-bottom">
                  <ColumnInfo short={text.separateShort} full={separateName} />
                </TableCell>
                {asked && (
                  <TableCell rowSpan={2} className="align-bottom">
                    Explanation
                  </TableCell>
                )}
                <TableCell rowSpan={2} className="align-bottom">
                  Notes
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell align="right" className="pt-1">
                  Wellington
                </TableCell>
                <TableCell align="right" className="pt-1">
                  Other
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {quarters.map((q, i) => (
                <TableRow
                  key={q.releaseId}
                  className={i >= LATEST_COUNT ? SHOW_ALL_HIDDEN : undefined}
                >
                  <TableCell className="whitespace-nowrap">
                    <AppLink href={`/mps/${slug}/${quarterKey(q.periodEnd)}`}>
                      {formatPeriod(q.periodStart, q.periodEnd)}
                    </AppLink>
                  </TableCell>
                  <TableCell align="right">
                    {formatDollars(g(q, "accommodation_wellington"))}
                  </TableCell>
                  <TableCell align="right">{formatDollars(g(q, "accommodation_other"))}</TableCell>
                  <TableCell align="right">{formatDollars(g(q, "travel"))}</TableCell>
                  <TableCell align="right" className="font-semibold">
                    {formatDollars(g(q, "total"))}
                  </TableCell>
                  <TableCell align="right">{formatDollars(g(q, "reported_separately"))}</TableCell>
                  {asked && (
                    <TableCell className="whitespace-nowrap">
                      <QuarterStatus q={q} slug={slug} invitations={invitations} />
                    </TableCell>
                  )}
                  <TableCell className="min-w-56 text-sm">
                    {notes(q, all).map((n) => (
                      <span key={n} className="block">
                        {n}
                      </span>
                    ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </ShowAllQuarters>
      <Typography variant="body2" color="text.secondary" className="mt-2">
        Each quarter opens its own page, with every column as published and the source files.
        {asked &&
          quarters.some((q) => q.periodStart < FIRST_ROUND) &&
          ` Quarters before ${formatPeriod(FIRST_ROUND, FIRST_ROUND_END)} came before MPs were asked to explain their figures, so they're marked Not asked.`}
      </Typography>
    </section>
  );
}

/** The explanation column: a status badge, linked to the answer when there is one. */
function QuarterStatus({
  q,
  slug,
  invitations,
}: {
  q: QuarterFigures;
  slug: string;
  invitations: InvitationView[];
}) {
  const inv = invitationFor(q, invitations);
  if (!inv) {
    // Quarters before the first round are marked too, so a blank never reads as ignored.
    return (q.groups.total ?? 0) > 0 ? (
      <StatusBadge state="not_asked" />
    ) : (
      <span className="text-[#4A525C]">–</span>
    );
  }
  if (!inv.versions.length) return <StatusBadge state={inv.status} />;
  return (
    <AppLink
      href={`/mps/${slug}/${quarterKey(q.periodEnd)}#answer-parliament`}
      underline="none"
      aria-label={`${formatPeriod(q.periodStart, q.periodEnd)}: ${STATES[inv.status].label}. Read the answer`}
    >
      <StatusBadge state={inv.status} />
    </AppLink>
  );
}
