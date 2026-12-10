import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { SpendingChart } from "@/components/SpendingChart";
import { coveredByDia, type QuarterFigures } from "@/lib/data/public-model";
import { formatDollars, formatPeriod, ordinal } from "@/lib/format";

const SOURCE = {
  parliament: {
    heading: "Parliamentary Service",
    intro:
      "Travel and accommodation paid by the Parliamentary Service, from its quarterly members' expenses disclosure.",
    separate: "Inter-parliamentary travel",
    notAsked: null,
  },
  executive: {
    heading: "As a minister (Department of Internal Affairs)",
    intro:
      "Costs paid by the Department of Internal Affairs while the MP was a minister. These include spouse and staff costs where relevant and exclude GST, so they are shown separately and never added to Parliamentary Service figures.",
    separate: "International travel (Cabinet-approved)",
    // v1 decision (ADR-016, 10 December 2026): ministers aren't invited to explain these.
    notAsked:
      "While an MP is a Minister, the Department of Internal Affairs pays their travel and accommodation. We don't currently invite Ministers to explain these figures. Records about them may be requestable under the Official Information Act.",
  },
} as const;

function notes(q: QuarterFigures, all: QuarterFigures[]): string[] {
  const out: string[] = [];
  if (q.spansElection) {
    out.push(
      `Covers time in the ${q.parliaments.map(ordinal).join(" and ")} Parliaments; the figure can't be split.`,
    );
  }
  if (q.afterLeaving) out.push("Processed after the MP left Parliament.");
  if (coveredByDia(q, all)) out.push("Nil here: costs were met by DIA while a minister.");
  for (const f of q.footnotes) out.push(f.text ? `Note ${f.mark}: ${f.text}` : `Note ${f.mark}.`);
  return out;
}

/** One source's quarters for an MP: chart, table by comparison group, and each file as published. */
export function SourceSpending({
  source,
  quarters,
  all,
}: {
  source: keyof typeof SOURCE;
  quarters: QuarterFigures[];
  all: QuarterFigures[];
}) {
  const text = SOURCE[source];
  const g = (q: QuarterFigures, k: keyof QuarterFigures["groups"]) => q.groups[k] ?? 0;
  const separateName =
    quarters.flatMap((q) => q.columns).find((c) => c.group === "reported_separately")?.name ??
    text.separate;
  const headingId = `${source}-heading`;

  return (
    <section aria-labelledby={headingId} className="mt-10">
      <Typography variant="h3" component="h3" id={headingId} gutterBottom>
        {text.heading}
      </Typography>
      <Typography variant="body2" color="text.secondary" className="mb-4 max-w-3xl">
        {text.intro}
      </Typography>
      {text.notAsked && (
        <Typography variant="body2" className="mb-4 max-w-3xl" data-testid="not-asked">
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

      <div
        className="overflow-x-auto"
        role="region"
        aria-label={`${text.heading} figures`}
        tabIndex={0}
      >
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Quarter</TableCell>
              <TableCell align="right">Wellington accommodation</TableCell>
              <TableCell align="right">Other accommodation</TableCell>
              <TableCell align="right">Travel</TableCell>
              <TableCell align="right">Total</TableCell>
              <TableCell align="right">{separateName}</TableCell>
              <TableCell>Notes</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {quarters.map((q) => (
              <TableRow key={q.releaseId}>
                <TableCell className="whitespace-nowrap">
                  {formatPeriod(q.periodStart, q.periodEnd)}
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

      <details className="mt-4">
        <summary className="cursor-pointer text-[0.9375rem] font-medium">
          Each quarter as published, column by column
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {quarters.map((q) => (
            <div key={q.releaseId} className="border border-[#D5D9DE] p-3">
              <p className="mb-2 font-medium">
                {formatPeriod(q.periodStart, q.periodEnd)}
                {q.version > 1 && ` (corrected, version ${q.version})`}
              </p>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                {q.columns.map((c) => (
                  <div key={c.name} className="contents">
                    <dt>{c.name}</dt>
                    <dd className="m-0 text-right tabular-nums">{formatDollars(c.amountCents)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-sm">
                {q.xlsxUrl && <Link href={q.xlsxUrl}>Source spreadsheet</Link>}
                {q.xlsxUrl && q.pdfUrl && " · "}
                {q.pdfUrl && <Link href={q.pdfUrl}>PDF</Link>}
              </p>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
