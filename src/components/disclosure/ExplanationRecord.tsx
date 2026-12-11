import { AppLink } from "@/components/AppLink";
import { DisclosurePanel } from "@/components/disclosure/DisclosurePanel";
import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { STATES } from "@/components/disclosure/identity";
import { StatusBadge } from "@/components/disclosure/StatusBadge";
import type { InvitationView } from "@/lib/data/disclosure";
import { FIRST_ROUND, FIRST_ROUND_END, quarterKey } from "@/lib/data/public-model";
import { RESPONDED } from "@/lib/data/responses-model";
import { formatPeriod } from "@/lib/format";

/** Under the MP's name: every quarter they were asked about, and how they responded. */
export function ExplanationRecord({
  invitations,
  slug,
  current,
}: {
  invitations: InvitationView[];
  slug: string;
  current: boolean;
}) {
  const asked = invitations
    .filter((i) => i.round.source === "parliament")
    .sort((a, b) => b.round.periodEnd.localeCompare(a.round.periodEnd));
  if (!asked.length) {
    if (!current) return null;
    return (
      <p className="mt-3 mb-0 flex items-center gap-2 text-[0.9375rem] text-[#4A525C]">
        <DisclosureIcon glyph="invited" size={22} className="text-[#5B3A84]" />
        Not asked yet. Every MP is asked to explain their figures from{" "}
        {formatPeriod(FIRST_ROUND, FIRST_ROUND_END)}.
      </p>
    );
  }
  const answered = asked.filter((i) => RESPONDED.includes(i.status)).length;
  return (
    <DisclosurePanel
      className="mt-4"
      label={`Explained ${answered} of ${asked.length} ${asked.length === 1 ? "quarter" : "quarters"} asked`}
      aside={
        <AppLink href="/responses" color="inherit">
          Who answered
        </AppLink>
      }
    >
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {asked.slice(0, 8).map((i) => {
          const period = formatPeriod(i.round.periodStart, i.round.periodEnd);
          return (
            <li key={i.invitationId}>
              <AppLink
                href={`/mps/${slug}/${quarterKey(i.round.periodEnd)}#answer-parliament`}
                underline="none"
                aria-label={`${period}: ${STATES[i.status].label}`}
              >
                <StatusBadge state={i.status} label={`${period}: ${STATES[i.status].label}`} />
              </AppLink>
            </li>
          );
        })}
      </ul>
    </DisclosurePanel>
  );
}
