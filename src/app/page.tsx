import { Suspense } from "react";
import { connection } from "next/server";
import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { LinkButton } from "@/components/LinkButton";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { FiguresIcon } from "@/components/FiguresIcon";
import { OwnWords } from "@/components/disclosure/OwnWords";
import { ResponseSummary } from "@/components/disclosure/ResponseSummary";
import { FIRST_ROUND, FIRST_ROUND_END, quarterKey } from "@/lib/data/public-model";
import { getRecentAnswers, getRoundResponses, getSentRounds } from "@/lib/data/responses";
import { countStatuses } from "@/lib/data/responses-model";
import { formatNzDate, formatPeriod } from "@/lib/format";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { pageMeta } from "@/lib/seo/meta";
import { organization, website } from "@/lib/seo/structured-data";

const STEPS = [
  {
    title: "Parliament publishes the figures",
    text: "Every quarter, the Parliamentary Service publishes each MP's travel and accommodation costs. We show them per MP, as published.",
  },
  {
    title: "Every MP is asked the same questions",
    text: "We send each MP a few short questions about their own figures: what the money was for, and anything readers should know. Each MP's page shows whether they answered.",
  },
  {
    title: "Their answers sit beside the figures",
    text: "Answers are published next to the official numbers, in the office's own words. Who answered, and who didn't, is public too.",
  },
];

async function HomeContent() {
  await connection();
  const [rounds, recent] = await Promise.all([getSentRounds(), getRecentAnswers(5)]);
  const latest = rounds[0];
  const counts = latest ? countStatuses(await getRoundResponses(latest.id)) : null;

  return (
    <div className="flex flex-col gap-12">
      <section className="max-w-3xl">
        <Typography variant="h1" gutterBottom>
          What MPs spend, and what they say about it
        </Typography>
        <Typography className="mb-6 text-[1.125rem]">
          Parliament publishes each MP&apos;s spending only as quarterly totals in a few categories,
          with no itemised details or explanation. Paid By You asks every MP&apos;s office to
          explain its own figures each quarter, and publishes the explanation beside them.
        </Typography>
        <div className="flex flex-wrap gap-3">
          <LinkButton href="/mps" variant="contained" className="min-h-11">
            Find your MP
          </LinkButton>
          <LinkButton href="/responses" variant="outlined" className="min-h-11">
            See who answered
          </LinkButton>
        </div>
      </section>

      <section aria-labelledby="how-heading">
        <Typography variant="h2" id="how-heading" gutterBottom>
          How it works
        </Typography>
        <ol className="m-0 grid list-none gap-4 p-0 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={`rounded border p-5 ${i === 0 ? "border-[#D5D9DE]" : "border-t-4 border-[#8E79B0] border-t-[#5B3A84] bg-[#F5F1FA]"}`}
            >
              <span
                aria-hidden="true"
                className={`mb-3 flex h-12 w-12 items-center justify-center rounded-full ${i === 0 ? "bg-[#F4F5F7] text-[#4A525C]" : "bg-white text-[#5B3A84] ring-1 ring-[#8E79B0]"}`}
              >
                {i === 0 ? (
                  <FiguresIcon />
                ) : (
                  <DisclosureIcon glyph={i === 1 ? "invited" : "answered"} size={28} />
                )}
              </span>
              <p className="mt-0 mb-2 font-semibold">
                {i + 1}. {s.title}
              </p>
              <p className="m-0 text-[0.9375rem]">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[0.9375rem]">
          <AppLink href="/about">More about how it works and who runs it</AppLink>
        </p>
      </section>

      <section aria-labelledby="latest-heading" className="max-w-3xl">
        <Typography variant="h2" id="latest-heading" gutterBottom>
          {latest
            ? `Latest quarter: ${formatPeriod(latest.periodStart, latest.periodEnd)}`
            : "The first questions"}
        </Typography>
        <DisclosurePanel
          label="Who answered"
          aside={
            latest ? (
              <AppLink href="/responses" color="inherit">
                Every MP and party
              </AppLink>
            ) : undefined
          }
        >
          {latest && counts ? (
            <ResponseSummary counts={counts} />
          ) : (
            <Typography className="m-0">
              The first questions go to MPs once Parliament publishes the{" "}
              {formatPeriod(FIRST_ROUND, FIRST_ROUND_END)} figures. Until then, you can browse every
              MP&apos;s published expenses.
            </Typography>
          )}
        </DisclosurePanel>
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="recent-heading" className="max-w-3xl">
          <Typography variant="h2" id="recent-heading" gutterBottom>
            Recent answers
          </Typography>
          <OwnWords label="Latest explanations from MPs' offices">
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {recent.map((r) => (
                <li key={`${r.slug}-${r.periodEnd}`}>
                  <AppLink href={`/mps/${r.slug}/${quarterKey(r.periodEnd)}#answer-parliament`}>
                    {r.name}
                  </AppLink>
                  <span className="text-[#4A525C]">
                    {" "}
                    · {formatPeriod(r.periodStart, r.periodEnd)} · answered{" "}
                    {formatNzDate(r.answeredAt)}
                  </span>
                </li>
              ))}
            </ul>
          </OwnWords>
        </section>
      )}

      <section aria-labelledby="offices-heading" className="max-w-3xl">
        <Typography variant="h2" id="offices-heading" gutterBottom>
          For MPs&apos; offices
        </Typography>
        <Typography className="mb-2">
          Your figures are already public. Answering puts the context next to them, in your words.
          Online answers are published the moment you submit them.
        </Typography>
        <AppLink href="/office/sign-in">Sign in to answer</AppLink>
      </section>
    </div>
  );
}

export const metadata: Metadata = pageMeta({
  title: "Paid By You: what New Zealand MPs spend, and what they say about it",
  absoluteTitle: true,
  description:
    "Parliament publishes New Zealand MPs' expenses only as quarterly totals. See every MP's official figures, with their office's own explanation beside them.",
  path: "/",
});

// Reads the database at request time, not at build, so the build needs no database.
export default function Home() {
  return (
    <>
      <JsonLd data={[website(), organization()]} />
      <Suspense fallback={<p>Loading…</p>}>
        <HomeContent />
      </Suspense>
    </>
  );
}
