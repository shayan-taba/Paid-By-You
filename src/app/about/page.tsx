import type { Metadata } from "next";
import Link from "@mui/material/Link";
import { ExternalLink } from "@/components/ExternalLink";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { FiguresIcon } from "@/components/FiguresIcon";
import { LinkButton } from "@/components/LinkButton";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import { NotDescribed } from "@/components/disclosure/NotDescribed";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import { VOICE_SHADES, type DisclosureState, type Glyph } from "@/components/disclosure/identity";
import { formatDollars } from "@/lib/format";
import { donateUrl, sourceCodeUrl } from "@/lib/source-url";
import { pageMeta } from "@/lib/seo/meta";
import { REMINDER_DAY, RESPONSE_DAYS } from "@/lib/data/response-window";

export const metadata: Metadata = pageMeta({
  title: "How it works",
  description:
    "How Paid By You asks MPs to explain their own expense figures, how answers are published, and who runs the site.",
  path: "/about",
});

const SECTIONS = [
  ["quarter", "A quarter, step by step"],
  ["questions", "What MPs are asked"],
  ["appear", "How an answer appears"],
  ["statuses", "What each status means"],
  ["rules", "What we never do"],
  ["figures", "Where the figures come from"],
  ["offices", "For MPs' offices"],
  ["privacy", "Privacy and what we keep"],
  ["who", "Who runs it"],
  ["funding", "How it's funded"],
  ["common-questions", "Common questions"],
] as const;

const TIMELINE: { when: string; title: string; text: string; glyph?: Glyph }[] = [
  {
    when: "Each quarter",
    title: "Parliament publishes the figures",
    text: "The Parliamentary Service releases every MP's travel and accommodation spending for the quarter. We load it as published, with a link to the file.",
  },
  {
    when: "Day 1",
    title: "Every sitting MP is asked",
    text: "Each office gets an email with its own figures and a few short questions. It can answer online, or simply reply to the email.",
    glyph: "invited",
  },
  {
    when: `Day ${REMINDER_DAY}`,
    title: "One reminder",
    text: "Only offices that haven't answered or declined get a reminder. There are no others.",
    glyph: "invited",
  },
  {
    when: `Day ${RESPONSE_DAYS}`,
    title: "The deadline",
    text: 'An MP who hasn\'t answered by now is shown as "No response". An answer that comes later is still published, marked "Answered late".',
    glyph: "no_response",
  },
  {
    when: "Until next quarter",
    title: "Answers can be updated",
    text: "An office can update its answer until the next quarter's questions go out. Every earlier version stays visible, dated.",
    glyph: "answered",
  },
];

const QUESTIONS: [string, string][] = [
  [
    "Travel",
    "Split into domestic and international where Parliament splits it. For each, up to eight expenses (and any refunds): an amount, the type of work, what it was for in their own words, how many trips and where.",
  ],
  [
    "Wellington accommodation",
    "Whether the MP owns, rents, uses a hotel or something else. That one answer describes the whole figure.",
  ],
  [
    "Other accommodation",
    "Up to eight expenses (and any refunds): an amount, the type of work, what it was for in their own words, how many nights, the kind of stay and where.",
  ],
  ["Family travel", "The number of trips family members took, if the office wants to say."],
  ["Anything else", "A short note for readers about the quarter's figures."],
];

const STATUS_MEANINGS: [DisclosureState, string][] = [
  ["invited", `The office has been asked, and the ${RESPONSE_DAYS} days haven't passed.`],
  [
    "answered",
    `The office answered within ${RESPONSE_DAYS} days. Its answer is beside the figures.`,
  ],
  [
    "answered_late",
    `The office answered after the ${RESPONSE_DAYS} days. The answer is published all the same.`,
  ],
  ["declined", "The office said it won't answer this quarter."],
  ["no_response", `${RESPONSE_DAYS} days passed with no answer and no decline.`],
  ["withdrawn", "The office took its answer down. The date and its note, if any, stay visible."],
  [
    "withdrawn_by_site",
    "The site took the answer down for a legal risk, someone's safety or a third party's private information. The date and reason stay visible, and the office can send a corrected answer.",
  ],
  [
    "not_asked",
    "There was nothing to ask about, the MP wasn't sitting, or the figures aren't asked about yet (such as ministers' DIA figures).",
  ],
];

const NEVER = [
  "Rank MPs, score them, or call anyone good or bad.",
  "Change an official figure. Corrections are added, dated, and the old version stays.",
  "Edit an office's words. They appear exactly as submitted.",
  "Fold an answer into a figure. The official numbers always stand on their own.",
  "Hold an answer back. It's published the moment it's submitted.",
  "Name staff. Answers are shown as the office's, never a staffer's.",
];

const EXAMPLE = {
  official: 1012300,
  lines: [
    { cents: 624000, text: "Electorate or constituency work: 9 trips, Northland" },
    { cents: 238000, text: "Select committee: 3 trips, Wellington" },
  ],
};

const COMMON_QUESTIONS: { q: string; a: React.ReactNode }[] = [
  {
    q: "How is this different from Parliament's release, or other expense sites?",
    a: (
      <>
        Parliament publishes totals, and other sites chart those same totals. Paid By You also asks
        each MP&apos;s office what the money was for, shows the answer beside the figures, and lets
        you <AppLink href="/compare">compare an MP with similar MPs</AppLink>.
      </>
    ),
  },
  {
    q: "Does a high figure mean an MP did something wrong?",
    a: (
      <>
        Not on its own, and the site doesn&apos;t decide either way. Distance from Wellington, the
        size of an electorate and an MP&apos;s roles can all raise costs, which is why each office
        is asked what the money was for. A flag marks a figure well above similar MPs&apos;, so
        it&apos;s easy to find. <AppLink href="/method#flags">How figures are flagged</AppLink>
      </>
    ),
  },
  {
    q: "Why aren't ministers asked about their spending as ministers?",
    a: (
      <>
        While someone is a minister, the Department of Internal Affairs pays their travel and
        accommodation, whether it was for ministerial, parliamentary or caucus work, so there&apos;s
        no single office to ask about it. Those figures are still shown, marked &quot;Not
        asked&quot;, and this may change. <AppLink href="/method#sources">Sources</AppLink>
      </>
    ),
  },
  {
    q: "Can I use the data?",
    a: (
      <>
        Yes. Every figure and every published answer can be downloaded as a CSV file, with the
        official source of each row. <AppLink href="/data">Download the data</AppLink>
      </>
    ),
  },
];

export default function HowItWorksPage() {
  const contact = process.env.DISCLOSURE_CONTACT;
  const source = sourceCodeUrl();
  const donate = donateUrl();
  const described = EXAMPLE.lines.reduce((s, l) => s + l.cents, 0);
  return (
    <div className="flex flex-col gap-14">
      <header className="max-w-3xl">
        <Typography variant="h1" gutterBottom>
          How it works
        </Typography>
        <Typography className="mb-6 text-[1.125rem]">
          Parliament publishes each MP&apos;s spending only as quarterly totals in a few categories,
          with no itemised details or explanation. Each quarter, Paid By You asks every sitting
          MP&apos;s office to explain its own figures, and publishes the explanation beside them, in
          the office&apos;s own words. Offices can answer or decline, and each page shows which. The
          site is independent of Parliament, every party and every MP.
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

      <section id="quarter" aria-labelledby="quarter-heading" className="scroll-mt-6">
        <Typography variant="h2" id="quarter-heading" gutterBottom>
          A quarter, step by step
        </Typography>
        <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-5">
          {TIMELINE.map((t, i) => (
            <li
              key={t.title}
              className={`flex flex-col rounded border p-4 ${i === 0 ? "border-[#D5D9DE]" : "border-t-4 border-[#8E79B0] border-t-[#5B3A84] bg-[#F5F1FA]"}`}
            >
              <span
                aria-hidden="true"
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-full ${t.glyph ? "bg-white text-[#5B3A84] ring-1 ring-[#8E79B0]" : "bg-[#F4F5F7] text-[#4A525C]"}`}
              >
                {t.glyph ? <DisclosureIcon glyph={t.glyph} size={28} /> : <FiguresIcon />}
              </span>
              <p className="mt-0 mb-1 text-[0.8125rem] font-semibold tracking-wide text-[#5B3A84] uppercase">
                {t.when}
              </p>
              <p className="mt-0 mb-2 font-semibold">{t.title}</p>
              <p className="m-0 text-[0.9375rem]">{t.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section id="questions" aria-labelledby="questions-heading" className="scroll-mt-6">
          <Typography variant="h2" id="questions-heading" gutterBottom>
            What MPs are asked
          </Typography>
          <Typography className="mb-4">
            The questions are about the MP&apos;s own Parliamentary Service figures for the quarter,
            and nothing else. Every question is optional.
          </Typography>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {QUESTIONS.map(([q, a], i) => (
              <li key={q} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#5B3A84] text-[0.875rem] font-semibold text-white"
                >
                  {i + 1}
                </span>
                <span>
                  <strong>{q}.</strong> {a}
                </span>
              </li>
            ))}
          </ol>
          <Typography className="mt-4" color="text.secondary">
            Inter-parliamentary travel (official delegations) is shown, but not asked about.
          </Typography>
        </section>

        <section id="appear" aria-labelledby="appear-heading" className="scroll-mt-6">
          <Typography variant="h2" id="appear-heading" gutterBottom>
            How an answer appears
          </Typography>
          <Typography className="mb-4">
            Each figure is drawn as a bar. The parts the office explained are numbered, and anything
            it didn&apos;t describe is shown plainly as grey stripes.
          </Typography>
          <DisclosurePanel label="Example: domestic travel">
            <p className="mt-0 mb-2 font-semibold">
              Official figure: {formatDollars(EXAMPLE.official)}
            </p>
            <ExplainedBar
              parts={EXAMPLE.lines.map((l) => l.cents)}
              officialCents={EXAMPLE.official}
            />
            <ol className="mt-3 mb-3 flex list-none flex-col gap-1.5 p-0 text-[0.9375rem]">
              {EXAMPLE.lines.map((l, i) => (
                <li key={l.text} className="flex gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-semibold text-white"
                    style={{ backgroundColor: VOICE_SHADES[i] }}
                  >
                    {i + 1}
                  </span>
                  <span>
                    <strong className="tabular-nums">{formatDollars(l.cents)}</strong>: {l.text}
                  </span>
                </li>
              ))}
            </ol>
            <p className="m-0 text-[0.9375rem]">
              <NotDescribed cents={EXAMPLE.official - described} />
            </p>
          </DisclosurePanel>
          <Typography className="mt-3 text-[0.875rem]" color="text.secondary">
            A made-up example, not a real MP.
          </Typography>
          <Typography className="mt-2">
            <AppLink href="/method#explained">Full method</AppLink>
          </Typography>
        </section>
      </div>

      <section id="statuses" aria-labelledby="statuses-heading" className="scroll-mt-6">
        <Typography variant="h2" id="statuses-heading" gutterBottom>
          What each status means
        </Typography>
        <Typography className="mb-4 max-w-3xl">
          Statuses are facts about replying, never about what the reply says. None of them uses red,
          green or any colour that passes judgement.
        </Typography>
        <dl className="m-0 grid gap-3 sm:grid-cols-2">
          {STATUS_MEANINGS.map(([state, meaning]) => (
            <div key={state} className="flex flex-col gap-1 rounded border border-[#D5D9DE] p-4">
              <dt>
                <StatusBadge state={state} />
              </dt>
              <dd className="m-0 text-[0.9375rem]">{meaning}</dd>
            </div>
          ))}
        </dl>
        <Typography className="mt-4">
          <AppLink href="/responses">See who answered the latest quarter</AppLink> ·{" "}
          <AppLink href="/method#responses">How response figures are counted</AppLink>
        </Typography>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section id="rules" aria-labelledby="rules-heading" className="scroll-mt-6">
          <Typography variant="h2" id="rules-heading" gutterBottom>
            What we never do
          </Typography>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {NEVER.map((n) => (
              <li key={n} className="flex gap-3">
                <span aria-hidden="true" className="mt-[0.7rem] h-0.5 w-3 shrink-0 bg-[#5B3A84]" />
                <span>{n}</span>
              </li>
            ))}
          </ul>
          <Typography className="mt-3">
            <AppLink href="/corrections">Corrections log</AppLink>
          </Typography>
        </section>

        <section id="figures" aria-labelledby="figures-heading" className="scroll-mt-6">
          <Typography variant="h2" id="figures-heading" gutterBottom>
            Where the figures come from
          </Typography>
          <Typography className="mb-3">
            The Parliamentary Service publishes each MP&apos;s expenses every quarter, and the
            Department of Internal Affairs publishes ministers&apos;. Every figure here links to the
            file it came from, and is shown exactly as published.
          </Typography>
          <Typography>
            The official figures are already months old when they&apos;re released, so a quarter
            here is always a past quarter.
          </Typography>
          <Typography className="mt-3">
            <AppLink href="/method">Full method</AppLink>: how figures are checked, compared and
            flagged. <AppLink href="/corrections">Corrections log</AppLink>: every change, dated.
          </Typography>
        </section>
      </div>

      <section id="offices" aria-labelledby="offices-heading" className="scroll-mt-6">
        <h2 id="offices-heading" className="sr-only">
          For MPs&apos; offices
        </h2>
        <DisclosurePanel label="For MPs' offices">
          <div className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="mt-0 mb-1 font-semibold">Answer in a few minutes</p>
              <p className="m-0 text-[0.9375rem]">
                The invitation link opens your figures and questions straight away. Answer online,
                save a draft and come back, or just reply to the email.
              </p>
            </div>
            <div>
              <p className="mt-0 mb-1 font-semibold">Signing in</p>
              <p className="m-0 text-[0.9375rem]">
                Use the MP&apos;s official address, or a staff address the MP has added, and a
                6-digit code. Invitations always come from the same sender, with no attachments. We
                never ask for a password, payment or bank details.
              </p>
            </div>
            <div>
              <p className="mt-0 mb-1 font-semibold">Your answer stays yours</p>
              <p className="m-0 text-[0.9375rem]">
                It&apos;s labelled as your office&apos;s own words. You can update it until the next
                quarter&apos;s questions go out, or withdraw it with a reason.
              </p>
            </div>
          </div>
          <div className="mt-5">
            <LinkButton href="/office" variant="contained" className="min-h-11">
              Go to your office page
            </LinkButton>
            <LinkButton href="/office/terms" variant="outlined" className="ml-3 min-h-11">
              Terms for offices
            </LinkButton>
          </div>
        </DisclosurePanel>
      </section>

      <section id="privacy" aria-labelledby="privacy-heading" className="max-w-3xl scroll-mt-6">
        <Typography variant="h2" id="privacy-heading" gutterBottom>
          Privacy and what we keep
        </Typography>
        <Typography className="mb-3">
          The public record is kept permanently: the official figures, each office&apos;s current
          answer, and the history of who was asked and how they responded. Former MPs&apos; pages
          stay, marked as former.
        </Typography>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          <li>
            Earlier and withdrawn answers are kept privately, to settle any dispute, and are never
            shown. A withdrawal&apos;s date and note stay visible.
          </li>
          <li>
            Answer emails are kept privately while the answer they made is the current one, then for
            12 months after it is replaced or withdrawn.
          </li>
          <li>Emails that were refused are deleted after 90 days.</li>
          <li>
            Staff email addresses are deleted 90 days after their access or the MP&apos;s term ends.
          </li>
        </ul>
      </section>

      <section id="who" aria-labelledby="who-heading" className="max-w-3xl scroll-mt-6">
        <Typography variant="h2" id="who-heading" gutterBottom>
          Who runs it
        </Typography>
        <Typography className="mb-3">
          Paid By You is built and run by Shayan Ardekani, a New Zealander and university student.
          It&apos;s an independent, nonpartisan project to make MPs&apos; expenses easier to find
          and understand. It isn&apos;t connected to Parliament, the Parliamentary Service, any
          party or any MP, and it doesn&apos;t take sides.
        </Typography>
        <Typography>
          {contact && (
            <>
              Questions, corrections or concerns: <Link href={`mailto:${contact}`}>{contact}</Link>
              .{" "}
            </>
          )}
          The site&apos;s code is public to read, so anyone can see how it works
          {source && (
            <>
              {" "}
              (<ExternalLink href={source}>source code</ExternalLink>)
            </>
          )}
          . Reusing it needs permission.
        </Typography>
      </section>

      <section id="funding" aria-labelledby="funding-heading" className="max-w-3xl scroll-mt-6">
        <Typography variant="h2" id="funding-heading" gutterBottom>
          How it&apos;s funded
        </Typography>
        <Typography className="mb-3">
          Running the site costs money for hosting, email and the domain. I pay for it myself
          {donate ? ", and donations help cover the costs" : ""}. Paid By You takes no money from
          political parties, MPs or their staff.
        </Typography>
        {donate && (
          <Typography>
            Donations don&apos;t affect what the site shows, who is asked, or how answers appear. If
            you find it useful, you can <ExternalLink href={donate}>buy me a coffee</ExternalLink>.
          </Typography>
        )}
      </section>

      <section
        id="common-questions"
        aria-labelledby="common-questions-heading"
        className="max-w-3xl scroll-mt-6"
      >
        <Typography variant="h2" id="common-questions-heading" gutterBottom>
          Common questions
        </Typography>
        <dl className="m-0 flex flex-col gap-5">
          {COMMON_QUESTIONS.map(({ q, a }) => (
            <div key={q}>
              <dt className="mb-1 font-semibold">{q}</dt>
              <dd className="m-0">{a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
