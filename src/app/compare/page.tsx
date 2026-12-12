import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { ExternalLink } from "@/components/ExternalLink";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DownloadLinks } from "@/components/DownloadLinks";
import { CompareCategory } from "@/components/compare/CompareCategory";
import { CompareHistory } from "@/components/compare/CompareHistory";
import { ComparePicker, type PickerOption } from "@/components/compare/ComparePicker";
import { getCompareData } from "@/lib/data/compare";
import {
  buildColumns,
  compareHref,
  COMPARED_GROUPS,
  groupName,
  groupsFor,
  history,
  MIN_PEERS,
  parseCompare,
  PEER_NAMES,
  quartersOf,
  type CompareColumn,
} from "@/lib/data/compare-model";
import { DATASETS, downloadHref } from "@/lib/data/downloads-model";
import type { ExpenseSource } from "@/lib/data/expense-columns";
import { getDirectory } from "@/lib/data/public-data";
import { sortName } from "@/lib/data/public-model";
import { partyName } from "@/lib/parties";
import { ordinal } from "@/lib/format";
import { pageMeta } from "@/lib/seo/meta";

const COMPARE_DESCRIPTION =
  "An MP's expenses beside the median for MPs like them, with their office's own explanation beside each figure.";

/**
 * The empty page is indexed. A chosen set of MPs can still be shared, with their names in
 * the title, but isn't indexed: there are too many combinations and they repeat the MP pages.
 */
export async function generateMetadata(props: PageProps<"/compare">): Promise<Metadata> {
  const params = await props.searchParams;
  if (!Object.keys(params).length) {
    return pageMeta({ title: "Compare", description: COMPARE_DESCRIPTION, path: "/compare" });
  }
  const { slugs, quarter } = parseCompare(params);
  const names = slugs.length
    ? (await getDirectory()).filter((m) => slugs.includes(m.slug)).map((m) => m.full_name)
    : [];
  return pageMeta({
    title: names.length ? `Compare ${listNames(names)}` : "Compare",
    description: COMPARE_DESCRIPTION,
    path: "/compare",
    noindex: true,
    shareUrl: compareHref(slugs, quarter),
  });
}

function listNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

const SOURCES: { source: ExpenseSource; heading: string; intro: string }[] = [
  {
    source: "parliament",
    heading: "Parliamentary Service figures",
    intro:
      "Each MP is compared with MPs who held the same kind of seat that quarter: electorate MPs with electorate MPs, list MPs with list MPs.",
  },
  {
    source: "executive",
    heading: "Ministerial figures (DIA)",
    intro:
      "Ministers' costs met by the Department of Internal Affairs, compared with other ministers only. They're never added to the Parliamentary Service figures.",
  },
];

async function Compare({ searchParams }: { searchParams: PageProps<"/compare">["searchParams"] }) {
  await connection();
  const { slugs, quarter: asked } = parseCompare(await searchParams);
  const [{ rows, mps }, directory] = await Promise.all([getCompareData(), getDirectory()]);
  const quarters = quartersOf(rows);
  const quarter =
    asked && quarters.some((q) => q.key === asked) ? asked : (quarters[0]?.key ?? null);
  const quarterLabel = quarters.find((q) => q.key === quarter)?.label ?? "";

  const current = new Map(directory.map((d) => [d.slug, d.current]));
  const options: PickerOption[] = mps
    .map(({ mp }) => ({
      slug: mp.slug,
      name: mp.full_name,
      detail: `${partyName(mp.party)} · ${mp.electorate ?? "List MP"}`,
      former: !current.get(mp.slug),
    }))
    .sort(
      (a, b) =>
        Number(a.former) - Number(b.former) || sortName(a.name).localeCompare(sortName(b.name)),
    );

  const bySlug = new Map(mps.map((m) => [m.mp.slug, m]));
  const chosen = slugs.map((s) => bySlug.get(s)).filter((m) => m !== undefined);
  const columns = quarter ? buildColumns(chosen, rows, quarter) : [];

  return (
    // While the picker is loading a new choice (data-pending), the figures below are dimmed.
    <div className="group/compare">
      <div className="mb-2">
        <ComparePicker
          options={options}
          chosen={chosen.map((c) => c.mp.slug)}
          quarter={asked && quarter === asked ? quarter : null}
          quarters={quarters}
        />
      </div>

      <div className="transition-opacity duration-150 group-has-[[data-pending]]/compare:opacity-50 motion-reduce:transition-none">
        {!chosen.length ? (
          <HowItWorks />
        ) : (
          <>
            <Typography variant="h2" className="mb-1">
              {quarterLabel}
            </Typography>
            <SpansElection columns={columns} />
            {SOURCES.map((s) => (
              <SourceBlock key={s.source} {...s} columns={columns} />
            ))}
            <OverTime chosen={chosen} rows={rows} />
            <DownloadLinks
              className="mt-10"
              lead="Download these MPs' figures as CSV:"
              links={[
                {
                  href: downloadHref(DATASETS.expenses.file, {
                    mps: chosen.map((c) => c.mp.slug),
                    quarters: quarter ? [quarter] : null,
                  }),
                  label: quarterLabel || "This quarter",
                },
                {
                  href: downloadHref(DATASETS.expenses.file, { mps: chosen.map((c) => c.mp.slug) }),
                  label: "Every quarter",
                },
                { href: "/data", label: "More downloads", page: true },
              ]}
            />
          </>
        )}
      </div>
    </div>
  );
}

function SpansElection({ columns }: { columns: CompareColumn[] }) {
  const q = columns.map((c) => c.bySource.parliament?.q).find((x) => x?.spansElection);
  if (!q) return null;
  return (
    <Typography className="mb-4 max-w-3xl text-[0.9375rem]" color="text.secondary">
      This quarter spans the election, so some figures cover time in the{" "}
      {q.parliaments.map(ordinal).join(" and ")} Parliaments. Each MP is compared using the seat
      they held at the end of the quarter.
    </Typography>
  );
}

function SourceBlock({
  source,
  heading,
  intro,
  columns,
}: {
  source: ExpenseSource;
  heading: string;
  intro: string;
  columns: CompareColumn[];
}) {
  const groups = groupsFor(columns, source);
  if (!groups.length) {
    if (source === "executive") return null;
    return (
      <Typography className="mt-6">No published figures for these MPs in this quarter.</Typography>
    );
  }
  const peerLine = columns
    .filter((c) => c.bySource[source])
    .map(
      (c) =>
        `${c.mp.full_name}: ${source === "executive" ? PEER_NAMES.minister : (PEER_NAMES[c.peerGroup ?? "list"] ?? "")}`,
    )
    .join(" · ");
  return (
    <section aria-labelledby={`${source}-heading`} className="mt-8">
      <Typography variant="h3" component="h3" id={`${source}-heading`} className="mb-1 text-xl">
        {heading}
      </Typography>
      <Typography className="mb-1 max-w-3xl text-[0.9375rem]" color="text.secondary">
        {intro}
      </Typography>
      <Typography className="mb-4 max-w-3xl text-[0.9375rem]" color="text.secondary">
        Compared with {peerLine}.
      </Typography>
      <Legend />
      <SourceLinks columns={columns} source={source} />
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <CompareCategory
            key={g}
            label={groupName(g)}
            group={g}
            source={source}
            columns={columns}
          />
        ))}
      </div>
    </section>
  );
}

/** Every figure traces to the official file it came from (charter P2). */
function SourceLinks({ columns, source }: { columns: CompareColumn[]; source: ExpenseSource }) {
  const files = new Map<string, { url: string; version: number }>();
  for (const c of columns) {
    const q = c.bySource[source]?.q;
    if (q?.xlsxUrl) files.set(q.xlsxUrl, { url: q.xlsxUrl, version: q.version });
  }
  if (!files.size) return null;
  return (
    <p className="mt-0 mb-4 text-[0.875rem]">
      {[...files.values()].map((f, i) => (
        <span key={f.url}>
          {i > 0 && " · "}
          <ExternalLink href={f.url}>
            Official spreadsheet{f.version > 1 ? ` (corrected, version ${f.version})` : ""}
          </ExternalLink>
        </span>
      ))}
      {" · "}
      Each MP&apos;s name opens their page, with every column as published.
    </p>
  );
}

function Legend() {
  return (
    <p className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.8125rem] text-[#4A525C]">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="inline-block h-3 w-6 rounded-sm bg-[#4A525C]" />
        The MP&apos;s figure
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-4 border-l-2 border-dashed border-[#1B1F24]"
        />
        Median for MPs like them
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-block h-4 border-l-2 border-dotted border-[#8A929C]"
        />
        Twice the median
      </span>
    </p>
  );
}

function OverTime({
  chosen,
  rows,
}: {
  chosen: Awaited<ReturnType<typeof getCompareData>>["mps"];
  rows: Awaited<ReturnType<typeof getCompareData>>["rows"];
}) {
  const charts = chosen
    .map((c) => ({
      name: c.mp.full_name,
      slug: c.mp.slug,
      groups: COMPARED_GROUPS.map((g) => ({
        group: g,
        label: groupName(g),
        points: history(c.spending, rows, c.mp.id, "parliament", g),
      })).filter((g) => g.points.length > 0),
    }))
    .filter((c) => c.groups.length > 0);
  if (!charts.length) return null;
  return (
    <section aria-labelledby="over-time-heading" className="mt-12">
      <Typography variant="h2" id="over-time-heading" gutterBottom>
        Over time
      </Typography>
      <Typography className="mb-4 max-w-3xl" color="text.secondary">
        Each quarter of Parliamentary Service figures beside the median for MPs like them that
        quarter, so a one-off is easy to tell from a pattern.
      </Typography>
      <div className="grid gap-4 lg:grid-cols-2">
        {charts.map((c) => (
          <CompareHistory key={c.slug} name={c.name} groups={c.groups} />
        ))}
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="max-w-3xl rounded-lg bg-[#F4F5F7] p-5">
      <Typography variant="h2" id="how-heading" className="mb-3 text-xl">
        How the comparison works
      </Typography>
      <ul className="m-0 flex flex-col gap-2 pl-5">
        <li>
          Each figure is shown beside the median for MPs like them that quarter: electorate MPs with
          electorate MPs, list MPs with list MPs, and ministers&apos; DIA figures with other
          ministers. The median is the middle figure, among MPs with a figure above zero.
        </li>
        <li>
          A figure more than twice its median is marked &ldquo;Over 2× the peer median&rdquo;, when
          at least {MIN_PEERS} MPs are in the group. That&apos;s a comparison, not a finding that
          anything is wrong.
        </li>
        <li>
          Where the MP&apos;s office has explained its figures, what it said is shown beside each
          one, in its own words.
        </li>
      </ul>
      <p className="mt-4 mb-0">
        <AppLink href="/method#flags">The full method</AppLink>
      </p>
    </section>
  );
}

export default function ComparePage(props: PageProps<"/compare">) {
  return (
    <article>
      <Typography variant="h1" gutterBottom>
        Compare
      </Typography>
      <Typography className="mb-6 max-w-3xl" color="text.secondary">
        See what an MP spent beside the median for MPs like them, with their office&apos;s own
        explanation beside each figure. Pick up to 4 MPs.
      </Typography>
      <Suspense fallback={<p>Loading…</p>}>
        <Compare searchParams={props.searchParams} />
      </Suspense>
    </article>
  );
}
