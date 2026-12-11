import Link from "next/link";
import Typography from "@mui/material/Typography";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { ExplainedBar } from "@/components/disclosure/ExplainedBar";
import { currentAnswer } from "@/components/disclosure/remainderTotal";
import { StatusLine } from "@/components/disclosure/StatusLine";
import type { InvitationView } from "@/lib/data/disclosure";
import { explainedShare, highlights, latestAsked, lineCount } from "@/lib/data/own-words-model";
import { quarterKey } from "@/lib/data/public-model";
import { formatDollars, formatPeriod } from "@/lib/format";

const NOTE_PREVIEW = 280;

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text;

/**
 * Near the top of an MP's page: the latest quarter they were asked about, with a preview of
 * what they said. The explanations are what this site adds to the official figures, so they
 * come before the tables, not behind a link.
 */
export function InTheirWords({
  invitations,
  slug,
}: {
  invitations: InvitationView[];
  slug: string;
}) {
  const inv = latestAsked(invitations);
  if (!inv) return null;
  const period = formatPeriod(inv.round.periodStart, inv.round.periodEnd);
  const href = `/mps/${slug}/${quarterKey(inv.round.periodEnd)}#answer-parliament`;
  const v = currentAnswer(inv);

  let body;
  if (v) {
    const share = explainedShare(inv, v.answer);
    const shown = highlights(v.answer);
    const more = lineCount(v.answer) - shown.length;
    body = (
      <>
        <p className="mt-0 mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <strong className="text-[1.125rem] text-[#5B3A84]">{share.percent}% explained</strong>
          <span className="text-[0.875rem] text-[#4A525C] tabular-nums">
            {formatDollars(share.explained)} of {formatDollars(share.official)} asked about
          </span>
        </p>
        <ExplainedBar parts={[share.explained]} officialCents={share.official} numbered={false} />
        {v.answer.note && (
          <blockquote className="mx-0 mt-4 mb-0 border-l-4 border-[#5B3A84] bg-white px-4 py-3 text-[1rem]">
            {clip(v.answer.note, NOTE_PREVIEW)}
          </blockquote>
        )}
        {shown.length > 0 && (
          <ul className="mt-4 mb-0 flex list-none flex-col gap-2 p-0">
            {shown.map((h, i) => (
              <li key={i} className="rounded border border-[#E3E6EA] bg-white px-3 py-2">
                <p className="m-0 flex items-baseline justify-between gap-4">
                  <span className="font-semibold">{h.kind}</span>
                  {h.cents != null && (
                    <span className="font-semibold whitespace-nowrap tabular-nums">
                      {formatDollars(h.cents)}
                    </span>
                  )}
                </p>
                <p className="m-0 text-[0.8125rem] text-[#4A525C]">{h.category}</p>
                {h.words && <p className="mt-1 mb-0 text-[0.9375rem]">{h.words}</p>}
              </li>
            ))}
          </ul>
        )}
        {more > 0 && (
          <p className="mt-2 mb-0 text-[0.875rem] text-[#4A525C]">
            And {more} more {more === 1 ? "line" : "lines"}.
          </p>
        )}
      </>
    );
  } else if (inv.status === "invited") {
    body = (
      <p className="m-0">
        The questions about these figures have been sent. Nothing has been published yet.
      </p>
    );
  } else if (inv.status === "declined") {
    body = <p className="m-0">They chose not to explain these figures.</p>;
  } else if (inv.status === "no_response") {
    body = <p className="m-0">No answer was given, so the figures are shown without one.</p>;
  } else {
    body = <p className="m-0">Their answer was withdrawn, so the figures stand on their own.</p>;
  }

  return (
    <section id="own-words" aria-labelledby="own-words-heading" className="mb-10 scroll-mt-6">
      <Typography variant="h2" id="own-words-heading" gutterBottom>
        In their own words
      </Typography>
      <DisclosurePanel label={`Questions about ${period}`}>
        <p className="mt-0 mb-4 text-[0.9375rem]">
          <StatusLine inv={inv} />
        </p>
        {body}
        <p className="mt-5 mb-0">
          <Link
            href={href}
            className="inline-flex min-h-11 items-center rounded-md bg-[#5B3A84] px-4 font-semibold text-white no-underline hover:bg-[#4A2F6C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B3A84]"
          >
            {v ? "Read the full explanation" : `See the figures for ${period}`}
          </Link>
        </p>
      </DisclosurePanel>
    </section>
  );
}
