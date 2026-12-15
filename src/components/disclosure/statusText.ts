import { SITE_REASONS, type InvitationView } from "@/lib/data/disclosure";
import { formatNzDate as day } from "@/lib/format";

/** The public status of an invitation, in plain words (ADR-006). */
export function statusText(v: InvitationView): string {
  const latest = v.versions[0];
  switch (v.status) {
    case "answered":
      return `Answered on ${day(latest!.submittedAt)}`;
    case "answered_late":
      return `Answered on ${day(latest!.submittedAt)}, after the deadline`;
    case "declined":
      return `Declined to answer on ${day(latest!.submittedAt)}`;
    case "withdrawn":
    case "withdrawn_by_site":
      return `${v.status === "withdrawn" ? "Answer withdrawn" : "Answer withdrawn by the site"} ${withdrawnDetail(v)}`;
    case "no_response":
      return `No response by the deadline, ${day(v.round.deadlineAt!)}`;
    default:
      return `Invited. Answers are due by ${day(v.round.deadlineAt!)}`;
  }
}

/**
 * The same, for beside a status badge: the badge already says "Answered", "Declined" and so on,
 * so this gives only the date and any detail.
 */
export function statusDetail(v: InvitationView): string {
  const latest = v.versions[0];
  switch (v.status) {
    case "answered":
    case "declined":
      return `On ${day(latest!.submittedAt)}`;
    case "answered_late":
      return `On ${day(latest!.submittedAt)}, after the deadline`;
    case "withdrawn":
    case "withdrawn_by_site":
      return capitalise(withdrawnDetail(v));
    case "no_response":
      return `Nothing by the deadline, ${day(v.round.deadlineAt!)}`;
    default:
      return `Answers are due by ${day(v.round.deadlineAt!)}`;
  }
}

/** "on 5 May 2027: the office's note", or the site's reason category (ADR-010). */
function withdrawnDetail(v: InvitationView): string {
  const w = v.withdrawal;
  const at = w?.at ?? v.versions[0]?.withdrawnAt;
  const when = at ? `on ${day(at)}` : "";
  if (w?.bySite && w.siteReason) {
    return `${when}, for ${SITE_REASONS[w.siteReason]}${w.note ? `: ${w.note}` : ""}`;
  }
  const note = w ? w.note : (v.versions[0]?.withdrawnReason ?? null);
  return note ? `${when}: ${note}` : when;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
