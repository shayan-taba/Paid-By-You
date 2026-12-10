import type { InvitationView } from "@/lib/data/disclosure";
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
      return `Answer withdrawn on ${day(latest!.withdrawnAt!)}: ${latest!.withdrawnReason}`;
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
      return `On ${day(latest!.withdrawnAt!)}: ${latest!.withdrawnReason}`;
    case "no_response":
      return `Nothing by the deadline, ${day(v.round.deadlineAt!)}`;
    default:
      return `Answers are due by ${day(v.round.deadlineAt!)}`;
  }
}
