import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "@mui/material/Link";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DownloadIcon } from "@/components/DownloadLinks";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { LATEST_COUNT, SHOW_ALL_HIDDEN } from "@/components/showAll";
import { ShowAllQuarters } from "@/components/ShowAllQuarters";
import type { CsvColumn } from "@/lib/csv";
import { getDownloadData } from "@/lib/data/downloads";
import {
  COLUMN_COLUMNS,
  DATASETS,
  downloadHref,
  EXPENSE_COLUMNS,
  EXPLANATION_COLUMNS,
  type DatasetKey,
} from "@/lib/data/downloads-model";
import { quarterKey } from "@/lib/data/public-model";
import { formatPeriod } from "@/lib/format";
import { JsonLd } from "@/components/JsonLd";
import { dataset } from "@/lib/seo/structured-data";
import { pageMeta } from "@/lib/seo/meta";

export const metadata: Metadata = pageMeta({
  title: "Download the data",
  description:
    "Every MP's expense figures and every office's published explanation, as CSV files, with the source of each row.",
  path: "/data",
});

const COLUMNS: Record<DatasetKey, CsvColumn<never>[]> = {
  expenses: EXPENSE_COLUMNS as CsvColumn<never>[],
  columns: COLUMN_COLUMNS as CsvColumn<never>[],
  explanations: EXPLANATION_COLUMNS as CsvColumn<never>[],
};

const ORDER: DatasetKey[] = ["expenses", "columns", "explanations"];

/** A file's link: the explanations carry the disclosure's icon and colour (ADR-007). */
function FileLink({
  dataset,
  href,
  children,
}: {
  dataset: DatasetKey;
  href: string;
  children: React.ReactNode;
}) {
  const voice = dataset === "explanations";
  return (
    <Link
      href={href}
      download
      className="inline-flex items-center gap-1.5 font-medium"
      sx={voice ? { color: "#5B3A84" } : undefined}
    >
      {voice ? <DisclosureIcon size={16} /> : <DownloadIcon />}
      {children}
    </Link>
  );
}

async function Downloads() {
  await connection();
  const data = await getDownloadData();
  // Each quarter with figures, newest first, labelled by Parliament's period where there is one.
  const quarters = new Map<string, { label: string; asked: boolean }>();
  for (const { spending, invitations } of data) {
    for (const q of [...spending].sort((a, b) => a.source.localeCompare(b.source)).reverse()) {
      const key = quarterKey(q.periodEnd);
      const label = formatPeriod(q.periodStart, q.periodEnd);
      const asked = invitations.some((i) => quarterKey(i.round.periodEnd) === key);
      const seen = quarters.get(key);
      quarters.set(key, {
        label: q.source === "parliament" || !seen ? label : seen.label,
        asked: asked || (seen?.asked ?? false),
      });
    }
  }
  const rows = [...quarters.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const anyAsked = rows.some(([, q]) => q.asked);

  return (
    <>
      <section aria-labelledby="everything-heading">
        <Typography variant="h2" id="everything-heading" gutterBottom>
          Everything
        </Typography>
        <Typography className="mb-4 max-w-3xl" color="text.secondary">
          Every MP and every quarter on the site, {data.length} MPs in all. Updated whenever a
          release is published or corrected, and whenever an office answers.
        </Typography>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
          {ORDER.map((k) => (
            <li
              key={k}
              className={`rounded-lg border p-4 ${k === "explanations" ? "border-[#8E79B0] bg-[#F5F1FA]" : "border-[#D5D9DE] bg-white"}`}
            >
              <FileLink dataset={k} href={downloadHref(DATASETS[k].file)}>
                {DATASETS[k].file}
              </FileLink>
              <p className="mt-1 mb-0 text-[0.9375rem]">{DATASETS[k].summary}</p>
              {k === "explanations" && !anyAsked && (
                <p className="mt-2 mb-0 text-[0.875rem] text-[#4A525C]">
                  Offices are first asked about January to March 2027, so this file has only its
                  header row until then.
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section id="by-quarter" aria-labelledby="quarter-heading" className="scroll-mt-6">
        <Typography variant="h2" id="quarter-heading" gutterBottom>
          By quarter
        </Typography>
        <Typography className="mb-4 max-w-3xl" color="text.secondary">
          Every MP for one quarter. For one MP, use the download on their page.
        </Typography>
        <ShowAllQuarters total={rows.length}>
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Downloads by quarter"
            tabIndex={0}
          >
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Quarter</TableCell>
                  <TableCell>Expenses</TableCell>
                  <TableCell>Every column</TableCell>
                  <TableCell>Explanations</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map(([key, q], i) => (
                  <TableRow
                    key={key}
                    id={key}
                    className={i >= LATEST_COUNT ? SHOW_ALL_HIDDEN : undefined}
                  >
                    <TableCell className="whitespace-nowrap">{q.label}</TableCell>
                    {ORDER.map((k) => (
                      <TableCell key={k} className="whitespace-nowrap">
                        {k === "explanations" && !q.asked ? (
                          <span className="text-[#4A525C]">Not asked</span>
                        ) : (
                          <FileLink
                            dataset={k}
                            href={downloadHref(DATASETS[k].file, { quarters: [key] })}
                          >
                            <span className="sr-only">
                              {DATASETS[k].title}, {q.label},{" "}
                            </span>
                            CSV
                          </FileLink>
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </ShowAllQuarters>
      </section>
    </>
  );
}

const PARAMS: [string, string, string][] = [
  ["mp", "One or more MPs, by the last part of their page's address.", "mp=jane-smith,john-doe"],
  ["quarter", "One or more quarters.", "quarter=2026-q2,2026-q3"],
  [
    "from, to",
    "A range of quarters, inclusive. Either can be left out.",
    "from=2025-q1&to=2025-q4",
  ],
  ["source", "Only one source: parliament or executive (DIA).", "source=parliament"],
];

export default function DataPage() {
  return (
    <div className="flex flex-col gap-14">
      <JsonLd data={dataset(Object.values(DATASETS))} />
      <header className="max-w-3xl">
        <Typography variant="h1" gutterBottom>
          Download the data
        </Typography>
        <Typography className="text-[1.125rem]">
          Every figure on the site and every published explanation, as CSV files that open in Excel,
          Google Sheets, R or Python. The files hold exactly what the pages show. Every row says
          which official release it comes from, when that release was published here, and which
          version it is, so each figure can be traced and cited.
        </Typography>
      </header>

      <Suspense fallback={<p>Loading…</p>}>
        <Downloads />
      </Suspense>

      <section id="choose" aria-labelledby="choose-heading" className="max-w-3xl scroll-mt-6">
        <Typography variant="h2" id="choose-heading" gutterBottom>
          Any MPs and quarters
        </Typography>
        <Typography className="mb-4">
          Add these to any file&apos;s address to choose the rows, and combine them as you like.
          Each MP&apos;s page has a download for their own figures.
        </Typography>
        <div className="overflow-x-auto" role="region" aria-label="Choosing rows" tabIndex={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Add</TableCell>
                <TableCell>To choose</TableCell>
                <TableCell>Example</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {PARAMS.map(([name, what, example]) => (
                <TableRow key={name}>
                  <TableCell className="font-mono text-[0.875rem] whitespace-nowrap">
                    {name}
                  </TableCell>
                  <TableCell>{what}</TableCell>
                  <TableCell className="font-mono text-[0.875rem] whitespace-nowrap">
                    {example}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="mt-4 mb-0 rounded bg-[#F4F5F7] px-4 py-3 font-mono text-[0.875rem] break-all">
          /data/expenses.csv?mp=jane-smith&amp;from=2025-q1
        </p>
      </section>

      <section id="using" aria-labelledby="using-heading" className="max-w-3xl scroll-mt-6">
        <Typography variant="h2" id="using-heading" gutterBottom>
          Before you use it
        </Typography>
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5">
          <li>
            Amounts are New Zealand dollars to the cent, as published. The pages round them to the
            dollar.
          </li>
          <li>
            Figures are mirrored exactly as Parliament and DIA publish them. They cover the period
            costs were processed, which can include costs from earlier quarters.
          </li>
          <li>
            Parliamentary Service and DIA figures cover different things (DIA&apos;s include spouse
            and staff costs and exclude GST), so never add them together.
          </li>
          <li>Explanations are the offices&apos; own words, published as given.</li>
          <li>
            When a release is corrected, its new version replaces the old one and{" "}
            <code>data_version</code> goes up. Each change is listed on the{" "}
            <AppLink href="/corrections">corrections page</AppLink>. How the site works out its
            figures is on the <AppLink href="/method">method page</AppLink>.
          </li>
          <li>
            When you publish, please cite the official release (<code>source_url</code>) and this
            site.
          </li>
        </ul>
      </section>

      <section id="columns" aria-labelledby="columns-heading" className="scroll-mt-6">
        <Typography variant="h2" id="columns-heading" gutterBottom>
          What&apos;s in each file
        </Typography>
        <div className="flex flex-col gap-4">
          {ORDER.map((k) => (
            <details key={k} className="rounded-lg border border-[#D5D9DE] bg-white p-4">
              <summary className="cursor-pointer font-semibold">
                {DATASETS[k].file}{" "}
                <span className="font-normal text-[#4A525C]">({COLUMNS[k].length} columns)</span>
              </summary>
              <p className="mt-2 text-[0.9375rem]">{DATASETS[k].summary}</p>
              <div
                className="overflow-x-auto"
                role="region"
                aria-label={`Columns of ${DATASETS[k].file}`}
                tabIndex={0}
              >
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Column</TableCell>
                      <TableCell>Meaning</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {COLUMNS[k].map((c) => (
                      <TableRow key={c.name}>
                        <TableCell className="align-top font-mono text-[0.875rem] whitespace-nowrap">
                          {c.name}
                        </TableCell>
                        <TableCell className="text-[0.9375rem]">{c.description}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
