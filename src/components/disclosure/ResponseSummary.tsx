import { StatusBadge } from "@/components/disclosure/StatusBadge";
import type { Counts } from "@/lib/data/responses-model";

/** A round in one line of numbers, then one badge per status that has any MPs. */
export function ResponseSummary({ counts }: { counts: Counts }) {
  const parts = [
    ["answered", counts.answered],
    ["answered_late", counts.answered_late],
    ["invited", counts.invited],
    ["declined", counts.declined],
    ["no_response", counts.no_response],
    ["withdrawn", counts.withdrawn],
    ["withdrawn_by_site", counts.withdrawn_by_site],
  ] as const;
  return (
    <div>
      <p className="mt-0 mb-3 text-[1.125rem]">
        <strong className="text-[1.75rem] text-[#5B3A84] tabular-nums">{counts.responded}</strong>{" "}
        of {counts.total} MPs asked have answered.
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {parts
          .filter(([, n]) => n > 0)
          .map(([state, n]) => (
            <li key={state}>
              <StatusBadge state={state} label={`${n} ${labelFor(state)}`} />
            </li>
          ))}
      </ul>
    </div>
  );
}

function labelFor(state: string) {
  switch (state) {
    case "answered":
      return "answered";
    case "answered_late":
      return "answered late";
    case "invited":
      return "invited, not yet answered";
    case "declined":
      return "declined";
    case "no_response":
      return "no response";
    case "withdrawn_by_site":
      return "withdrawn by the site";
    default:
      return "withdrawn";
  }
}
