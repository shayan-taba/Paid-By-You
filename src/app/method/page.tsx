import type { Metadata } from "next";
import { ExternalLink } from "@/components/ExternalLink";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import { NotDescribed } from "@/components/disclosure/NotDescribed";
import { MIN_PEERS } from "@/lib/data/compare-model";
import { formatDollars } from "@/lib/format";
import { pageMeta } from "@/lib/seo/meta";
import { CC_BY_URL } from "@/components/SiteFooter";

export const metadata: Metadata = pageMeta({
  title: "Method",
  description:
    "Where the figures come from, how they're checked, how figures are flagged against comparable MPs, and how corrections work.",
  path: "/method",
});

const SECTIONS = [
  ["sources", "Sources"],
  ["loading", "How figures are loaded"],
  ["categories", "Categories"],
  ["flags", "How figures are flagged"],
  ["explained", "Explained and not described"],
  ["responses", "Response figures"],
  ["elections", "Quarters that span an election"],
  ["corrections", "Corrections"],
] as const;

const SOURCES = [
  {
    name: "Members' expenses disclosures",
    by: "Parliamentary Service",
    what: "Each MP's travel and accommodation spending, every quarter, as an xlsx file and a PDF.",
    href: "https://www.parliament.nz/en/mps-and-electorates/mps-expenses/",
  },
  {
    name: "Ministerial expenses releases",
    by: "Department of Internal Affairs",
    what: "Ministers' travel and accommodation as ministers, every quarter. Shown, but not asked about yet.",
    href: "https://www.dia.govt.nz/Ministers-expense-releases",
  },
  {
    name: "Members of Parliament: Member Terms",
    by: "Parliamentary Service, on data.govt.nz",
    what: "Who was an MP, when, for which party, and whether they held an electorate or a list seat.",
    licence: true,
    href: "https://catalogue.data.govt.nz/",
  },
];

const CATEGORIES: [string, string][] = [
  [
    "Travel",
    "Domestic travel, international travel and VIP transport (counted as domestic). Releases up to 2024 split travel into air and surface instead.",
  ],
  ["Wellington accommodation", "Accommodation in Wellington, as published."],
  ["Other accommodation", "Accommodation outside Wellington, as published."],
  [
    "Inter-parliamentary travel",
    "Official delegations. Parliament reports it separately and leaves it out of the total, so the site does too.",
  ],
];

/** A worked example of the comparison rule, with made-up figures. */
const FLAG_EXAMPLE = { median: 420000, figure: 1010000 };

export default function MethodPage() {
  const max = FLAG_EXAMPLE.figure * 1.1;
  const at = (c: number) => `${(c / max) * 100}%`;
  return (
    <div className="flex flex-col gap-14">
      <header className="max-w-3xl">
        <Typography variant="h1" gutterBottom>
          Method
        </Typography>
        <Typography className="mb-6 text-[1.125rem]">
          How the figures get here, what the site works out from them, and how mistakes are
          corrected. Every derived figure on the site follows the rules on this page, and nothing
          else.
        </Typography>
        <nav aria-label="On this page">
          <p className="mt-0 mb-2 text-[0.875rem] font-semibold text-[#4A525C]">On this page</p>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {SECTIONS.map(([id, name]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="inline-block rounded-full border border-[#D5D9DE] px-3 py-1 text-[0.9375rem] text-[#1B1F24] no-underline hover:border-[#8E79B0] hover:bg-[#F5F1FA]"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <section id="sources" aria-labelledby="sources-heading" className="scroll-mt-6">
        <Typography variant="h2" id="sources-heading" gutterBottom>
          Sources
        </Typography>
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
          {SOURCES.map((s) => (
            <li key={s.name} className="flex flex-col rounded border border-[#D5D9DE] p-4">
              <p className="mt-0 mb-1 font-semibold">
                <ExternalLink href={s.href}>{s.name}</ExternalLink>
              </p>
              <p className="mt-0 mb-2 text-[0.875rem] text-[#4A525C]">
                {s.by}
                {"licence" in s && (
                  <>
                    {" "}
                    (<ExternalLink href={CC_BY_URL}>CC BY 4.0</ExternalLink>)
                  </>
                )}
              </p>
              <p className="m-0 text-[0.9375rem]">{s.what}</p>
            </li>
          ))}
        </ul>
        <Typography className="mt-4 max-w-3xl">
          The Member Terms data is used under the Creative Commons Attribution 4.0 licence. The site
          reshapes it into MP records (names, parties, seats and dates) and doesn&apos;t change what
          it says. The expense figures are shown exactly as the Parliamentary Service and the
          Department of Internal Affairs publish them, each with a link to its file.
        </Typography>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section id="loading" aria-labelledby="loading-heading" className="scroll-mt-6">
          <Typography variant="h2" id="loading-heading" gutterBottom>
            How figures are loaded
          </Typography>
          <ul className="m-0 flex list-disc flex-col gap-2 pl-5">
            <li>
              Figures are read from the official xlsx file, column by column, using the file&apos;s
              own headings. Nothing is typed in by hand.
            </li>
            <li>
              Each MP&apos;s categories are checked against their grand total, and each party block
              against the party and release totals, allowing a dollar or two for rounding.
            </li>
            <li>
              Names are matched to MPs through Parliament&apos;s Member Terms records, never by
              guessing. Any name that doesn&apos;t match exactly is checked by a person.
            </li>
            <li>
              Every figure keeps the file it came from, that file&apos;s fingerprint (a SHA-256
              hash) and the row. Nothing appears on the site until a person has checked the import
              and published it.
            </li>
            <li>
              Figures are shown exactly as published, including credits (negative amounts) and the
              release&apos;s footnotes.
            </li>
          </ul>
        </section>

        <section id="categories" aria-labelledby="categories-heading" className="scroll-mt-6">
          <Typography variant="h2" id="categories-heading" gutterBottom>
            Categories
          </Typography>
          <Typography className="mb-3">
            Parliament&apos;s columns are grouped into three categories, so quarters can be compared
            even when the columns change.
          </Typography>
          <dl className="m-0 flex flex-col gap-3">
            {CATEGORIES.map(([name, text]) => (
              <div key={name}>
                <dt className="font-semibold">{name}</dt>
                <dd className="m-0 text-[0.9375rem]">{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section id="flags" aria-labelledby="flags-heading" className="scroll-mt-6">
        <Typography variant="h2" id="flags-heading" gutterBottom>
          How figures are flagged
        </Typography>
        <Typography className="mb-4 max-w-3xl">
          Every figure on the <AppLink href="/compare">compare page</AppLink> is shown beside the
          median for comparable MPs that quarter. A flag marks a figure that is well above that
          median, so it&apos;s easy to find. It isn&apos;t a finding that anything is wrong: an MP
          with a far-flung electorate, or a busy select committee, can have good reasons. Where the
          office has explained its figures, what it said is shown beside the flag.
        </Typography>
        <div className="max-w-3xl rounded border border-[#D5D9DE] p-5">
          <p className="mt-0 mb-2 font-semibold">
            Flagged: more than twice the median for comparable MPs that quarter
          </p>
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-[0.9375rem]">
            <li>
              Comparable means the same category and the same source. Electorate MPs are compared
              with electorate MPs and list MPs with list MPs, by the seat they held that quarter,
              not the one they hold now. Ministers&apos; DIA figures are compared with other
              ministers only.
            </li>
            <li>
              The median is the middle figure among MPs with a figure above zero, from the latest
              version of each release. MPs with nil are left out, so, for example, MPs who live near
              Wellington and claim no Wellington accommodation don&apos;t pull the median down.
            </li>
            <li>
              A group needs at least {MIN_PEERS} MPs with a figure above zero before anything is
              flagged. Smaller groups still show their median, labelled as a small group.
            </li>
            <li>Totals aren&apos;t flagged, only the categories that make them up.</li>
          </ul>
        </div>

        <figure className="m-0 mt-6 max-w-3xl rounded border border-[#D5D9DE] p-5">
          <figcaption className="mb-4 text-[0.9375rem]">
            <strong>Example</strong> (made-up figures): electorate MPs&apos; median for domestic
            travel is {formatDollars(FLAG_EXAMPLE.median)}, so anything over{" "}
            {formatDollars(FLAG_EXAMPLE.median * 2)} is flagged. This MP&apos;s{" "}
            {formatDollars(FLAG_EXAMPLE.figure)} is.
          </figcaption>
          <div aria-hidden="true" className="relative h-24">
            <div
              className="absolute top-8 left-0 h-7 rounded-md bg-[#4A525C]"
              style={{ width: at(FLAG_EXAMPLE.figure) }}
            />
            {[
              [FLAG_EXAMPLE.median, "Median"],
              [FLAG_EXAMPLE.median * 2, "Twice the median"],
            ].map(([c, label]) => (
              <div
                key={label}
                className="absolute top-0 bottom-0 border-l-2 border-dashed border-[#1B1F24]"
                style={{ left: at(c as number) }}
              >
                <span className="absolute top-0 left-1.5 text-[0.8125rem] whitespace-nowrap">
                  {label}
                </span>
              </div>
            ))}
            <span className="absolute bottom-0 left-0 text-[0.8125rem] text-[#4A525C]">
              This MP&apos;s figure
            </span>
          </div>
        </figure>

        <Typography className="mt-4 max-w-3xl">
          Flags are worked out by the database, the same way for the compare page, the data
          downloads and the questions sent to offices. Offices aren&apos;t asked about flags: every
          line of an answer already says what the money was for. The threshold is a starting point
          and may change. Any change will be dated on this page.
        </Typography>
        <Typography className="mt-3 max-w-3xl text-[0.9375rem]" color="text.secondary">
          Changed 11 December 2026: flags are now shown, on the compare page. A second rule (more
          than twice the MP&apos;s own median over their previous 4 quarters) was dropped, because
          it marked changes of role rather than any comparison with other MPs; the compare
          page&apos;s chart over time shows an MP&apos;s own history instead. Peer groups now use
          the seat held that quarter, and groups of fewer than {MIN_PEERS} raise no flag.
        </Typography>
      </section>

      <section id="explained" aria-labelledby="explained-heading" className="scroll-mt-6">
        <Typography variant="h2" id="explained-heading" gutterBottom>
          Explained and not described
        </Typography>
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <Typography className="mb-3">
              When an office answers, each line it gives has an amount. The amount{" "}
              <strong>not described</strong> is the official figure minus those lines, and never
              less than zero. Travel that Parliament splits into domestic and international is
              measured part by part, so lines in one part can&apos;t cover the other.
            </Typography>
            <Typography className="mb-3">
              For Wellington accommodation, saying what the arrangement is (owned, rented, hotel or
              other) describes the whole figure.
            </Typography>
            <Typography>
              Answers are never folded into the official figures. They sit beside them, labelled as
              the office&apos;s own words, and the site doesn&apos;t check or score them.
            </Typography>
          </div>
          <DisclosurePanel label="Example: other accommodation">
            <p className="mt-0 mb-2 font-semibold">Official figure: {formatDollars(98000)}</p>
            <ExplainedBar parts={[86000]} officialCents={98000} />
            <p className="mt-3 mb-1 text-[0.9375rem]">
              Lines given: <strong className="tabular-nums">{formatDollars(86000)}</strong>
            </p>
            <p className="m-0 text-[0.9375rem]">
              <NotDescribed cents={12000} />
            </p>
            <p className="mt-3 mb-0 text-[0.875rem] text-[#4A525C]">
              {formatDollars(98000)} − {formatDollars(86000)} = {formatDollars(12000)}. Made-up
              figures.
            </p>
          </DisclosurePanel>
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section id="responses" aria-labelledby="responses-heading" className="scroll-mt-6">
          <Typography variant="h2" id="responses-heading" gutterBottom>
            Response figures
          </Typography>
          <Typography className="mb-3">
            A quarter&apos;s response rate is the MPs who answered (on time or late) out of the MPs
            asked. Party figures use the same count within each party. Lists are in alphabetical
            order, and the site never ranks MPs or parties by response.
          </Typography>
          <Typography>
            What each status means is on <AppLink href="/about#statuses">How it works</AppLink>.
          </Typography>
        </section>

        <section id="elections" aria-labelledby="elections-heading" className="scroll-mt-6">
          <Typography variant="h2" id="elections-heading" gutterBottom>
            Quarters that span an election
          </Typography>
          <Typography>
            Parliament publishes one figure per MP per quarter. A quarter with an election in it,
            such as October to December 2026, covers two Parliaments and can&apos;t be split between
            them, so it&apos;s shown whole and labelled as spanning the election. For comparisons,
            an MP who changed seat at the election counts by the seat they held at the end of the
            quarter.
          </Typography>
        </section>
      </div>

      <section id="corrections" aria-labelledby="corrections-heading" className="scroll-mt-6">
        <Typography variant="h2" id="corrections-heading" gutterBottom>
          Corrections
        </Typography>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded border border-[#D5D9DE] p-5">
            <p className="mt-0 mb-2 font-semibold">Figures</p>
            <p className="m-0 text-[0.9375rem]">
              A figure is never overwritten. When a source reissues a file, the new version is
              loaded alongside the old one and replaces it on the site. Both files stay linked, and
              the log says what changed and why. The database won&apos;t publish a new version
              without that reason.
            </p>
          </div>
          <div className="rounded border border-[#8E79B0] bg-[#F5F1FA] p-5">
            <p className="mt-0 mb-2 font-semibold text-[#5B3A84]">Answers</p>
            <p className="m-0 text-[0.9375rem]">
              An office can update its answer, and every earlier version stays visible, dated. If an
              office withdraws an answer, the date and its reason stay public. The site never edits
              an office&apos;s words.
            </p>
          </div>
          <div className="rounded border border-[#D5D9DE] p-5">
            <p className="mt-0 mb-2 font-semibold">The site&apos;s own mistakes</p>
            <p className="m-0 text-[0.9375rem]">
              If the site gets something wrong, such as a figure under the wrong MP, it&apos;s fixed
              and logged with the date and what was wrong.
            </p>
          </div>
        </div>
        <Typography className="mt-4">
          <AppLink href="/corrections">See every correction</AppLink>
        </Typography>
      </section>
    </div>
  );
}
