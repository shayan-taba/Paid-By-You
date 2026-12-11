import Typography from "@mui/material/Typography";
import { AppLink } from "@/components/AppLink";
import { Explanation } from "@/components/Explanation";
import { SOURCE } from "@/components/SourceSpending";
import type { InvitationView } from "@/lib/data/disclosure";
import {
  hasNegative,
  NEGATIVE_FIGURE_NOTE,
  quarterKey,
  type QuarterFigures,
} from "@/lib/data/public-model";
import { formatDollars, formatPeriod } from "@/lib/format";

/** The newest quarter as one card per source, before the full history. */
export function LatestQuarter({
  quarters,
  all,
  slug,
  invitations,
}: {
  quarters: QuarterFigures[];
  all: QuarterFigures[];
  slug: string;
  invitations: InvitationView[];
}) {
  const first = quarters[0]!;
  const period = formatPeriod(first.periodStart, first.periodEnd);
  // Sources with spending first, so a minister's DIA card leads.
  const cards = [...quarters].sort(
    (a, b) => Number((b.groups.total ?? 0) > 0) - Number((a.groups.total ?? 0) > 0),
  );
  return (
    <section id="latest" aria-labelledby="latest-heading" className="mb-10 scroll-mt-6">
      <Typography variant="h2" id="latest-heading" gutterBottom>
        Latest quarter: {period}
      </Typography>
      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((q) => {
          const g = (k: keyof QuarterFigures["groups"]) => q.groups[k] ?? 0;
          const total = g("total");
          return (
            <div key={q.releaseId} className="overflow-hidden rounded border border-[#D5D9DE] p-5">
              <p className="m-0 text-sm text-[#4A525C]">{SOURCE[q.source].heading}</p>
              <p className="mt-1 mb-2 text-[1.75rem] font-semibold">
                {total === 0 ? "Nil" : formatDollars(total)}
              </p>
              {total > 0 && (
                <p className="m-0 text-sm text-[#4A525C]">
                  Travel {formatDollars(g("travel"))} · Accommodation{" "}
                  {formatDollars(g("accommodation_wellington") + g("accommodation_other"))}
                  {g("reported_separately") > 0 &&
                    ` · ${formatDollars(g("reported_separately"))} reported separately`}
                </p>
              )}
              {hasNegative(q) && (
                <p className="mt-1 mb-0 text-sm text-[#4A525C]">{NEGATIVE_FIGURE_NOTE}</p>
              )}
              <p className="-mx-5 mt-4 -mb-5 border-t border-[#8E79B0] bg-[#F5F1FA] px-5 py-3 text-sm">
                <Explanation q={q} all={all} slug={slug} invitations={invitations} />
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm">
        <AppLink href={`/mps/${slug}/${quarterKey(first.periodEnd)}`}>
          Every figure for {period}
        </AppLink>
      </p>
    </section>
  );
}
