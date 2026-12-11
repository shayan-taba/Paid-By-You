import NextLink from "next/link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DownloadLinks } from "@/components/DownloadLinks";
import { PartyTag } from "@/components/PartyTag";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { ResponseSummary } from "@/components/disclosure/ResponseSummary";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import { formatNzDate, formatPeriod } from "@/lib/format";
import { partyName } from "@/lib/parties";
import { DATASETS, downloadHref } from "@/lib/data/downloads-model";
import type { SentRound } from "@/lib/data/responses";
import {
  byParty,
  countStatuses,
  sortRows,
  type ResponseRow,
  type SortDir,
  type SortKey,
} from "@/lib/data/responses-model";
import { QuarterSelect } from "@/components/disclosure/QuarterSelect";

/**
 * A column header that sorts the table. A link, so the order is in the address and works
 * without JavaScript; aria-sort tells screen readers which column is sorted and how.
 */
function SortHeader({
  label,
  column,
  sort,
  base,
}: {
  label: string;
  column: SortKey;
  sort: { key: SortKey; dir: SortDir };
  base: string;
}) {
  const active = sort.key === column;
  const next: SortDir = active && sort.dir === "asc" ? "desc" : "asc";
  const href =
    column === "mp" && next === "asc"
      ? base
      : `${base}?sort=${column}${next === "desc" ? "&dir=desc" : ""}`;
  return (
    <TableCell aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <NextLink
        href={href}
        scroll={false}
        className="inline-flex items-center gap-1 font-semibold text-inherit no-underline hover:underline"
      >
        {label}
        <span aria-hidden="true" className={active ? "text-[#1F2328]" : "text-[#A0A7AF]"}>
          {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
        <span className="sr-only">
          {active
            ? `, sorted ${sort.dir === "asc" ? "ascending" : "descending"}. Select to reverse.`
            : ", select to sort"}
        </span>
      </NextLink>
    </TableCell>
  );
}

/** One round: the summary, a table by party, and every invited MP. Surname order by default. */
export function RoundResponses({
  round,
  rounds,
  rows,
  sort = { key: "mp", dir: "asc" },
}: {
  round: SentRound;
  rounds: SentRound[];
  rows: ResponseRow[];
  sort?: { key: SortKey; dir: SortDir };
}) {
  const base = round.id === rounds[0]?.id ? "/responses" : `/responses/${round.key}`;
  const period = formatPeriod(round.periodStart, round.periodEnd);
  const counts = countStatuses(rows);
  const parties = byParty(rows, partyName);
  return (
    <>
      <div className="mb-2 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <Typography variant="h1" className="m-0">
          Who answered: {period}
        </Typography>
        {rounds.length > 1 && (
          <nav aria-label="Other quarters" className="shrink-0">
            <QuarterSelect
              current={round.key}
              quarters={rounds.map((r) => ({
                key: r.key,
                label: formatPeriod(r.periodStart, r.periodEnd),
              }))}
            />
          </nav>
        )}
      </div>
      <Typography className="mb-6 max-w-3xl" color="text.secondary">
        Every MP with Parliamentary Service spending this quarter was sent the same questions about
        their own figures on {formatNzDate(round.invitedAt)}
        {round.deadlineAt && `, with answers due by ${formatNzDate(round.deadlineAt)}`}. MPs with no
        spending that quarter, including most ministers, weren&apos;t asked.
      </Typography>

      <section aria-labelledby="summary-heading" className="mb-10">
        <h2 id="summary-heading" className="sr-only">
          Summary
        </h2>
        <DisclosurePanel label="Who answered">
          <ResponseSummary counts={counts} />
        </DisclosurePanel>
        <DownloadLinks
          className="mt-3"
          lead="Download this quarter as CSV:"
          links={[
            {
              href: downloadHref(DATASETS.explanations.file, { quarters: [round.key] }),
              label: "Every answer",
              voice: true,
            },
            {
              href: downloadHref(DATASETS.expenses.file, { quarters: [round.key] }),
              label: "Every MP's figures",
            },
          ]}
        />
      </section>

      <section aria-labelledby="party-heading" className="mb-10">
        <Typography variant="h2" id="party-heading" gutterBottom>
          By party
        </Typography>
        <div className="overflow-x-auto" role="region" aria-label="Responses by party" tabIndex={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Party</TableCell>
                <TableCell align="right">Asked</TableCell>
                <TableCell align="right">Answered</TableCell>
                <TableCell align="right">Declined</TableCell>
                <TableCell align="right">No response</TableCell>
                <TableCell align="right">Not yet answered</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {parties.map(({ party, counts: c }) => (
                <TableRow key={party}>
                  <TableCell>{party}</TableCell>
                  <TableCell align="right">{c.total}</TableCell>
                  <TableCell align="right">{c.responded}</TableCell>
                  <TableCell align="right">{c.declined}</TableCell>
                  <TableCell align="right">{c.no_response}</TableCell>
                  <TableCell align="right">{c.invited}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Typography variant="body2" color="text.secondary" className="mt-2">
          Parties in alphabetical order. Party is each MP&apos;s current party.
        </Typography>
      </section>

      <section aria-labelledby="mps-heading" className="mb-10">
        <Typography variant="h2" id="mps-heading" gutterBottom>
          Every MP asked
        </Typography>
        <div className="overflow-x-auto" role="region" aria-label="Responses by MP" tabIndex={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <SortHeader label="MP" column="mp" sort={sort} base={base} />
                <SortHeader label="Party" column="party" sort={sort} base={base} />
                <SortHeader label="Status" column="status" sort={sort} base={base} />
                <TableCell>Answer</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortRows(rows, sort.key, sort.dir, partyName).map((r) => (
                <TableRow key={r.invitationId}>
                  <TableCell>
                    <AppLink href={`/mps/${r.slug}`}>{r.name}</AppLink>
                    <span className="block text-sm text-[#4A525C]">{r.electorate ?? "List"}</span>
                  </TableCell>
                  <TableCell>
                    <PartyTag party={r.party} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge state={r.status} />
                    {r.answeredAt && r.status !== "withdrawn" && (
                      <span className="block text-sm text-[#4A525C]">
                        {formatNzDate(r.answeredAt)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {r.status === "answered" || r.status === "answered_late" ? (
                      <AppLink href={`/mps/${r.slug}/${round.key}#answer-parliament`}>
                        Read it
                      </AppLink>
                    ) : (
                      <span className="text-[#4A525C]">None</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </>
  );
}
