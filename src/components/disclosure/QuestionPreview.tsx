import type { Block } from "@/lib/data/disclosure";
import { ASKED_GROUPS, QUESTION_NAMES } from "@/lib/validation/answer";
import { formatDollars } from "@/lib/format";

const ASKED: Partial<Record<Block["group"], string>> = {
  travel: "Up to 5 lines: amount, purpose, number of trips, where in NZ and a short description.",
  accommodation_wellington:
    "Is it owned, rented, a hotel or other? That covers the whole figure. Anything else worth knowing is optional.",
  accommodation_other:
    "Up to 5 lines: amount, purpose, nights, hotel/rented/owned, NZ region and a short description.",
  reported_separately:
    "One line per overseas trip: amount, purpose, country or region, and the outcome.",
};

/** The questions an invitation asks, read-only, as the office sees them before signing in. */
export function QuestionPreview({ blocks, parliament }: { blocks: Block[]; parliament: boolean }) {
  const nil = ASKED_GROUPS.filter((g) => !blocks.some((b) => b.group === g));
  return (
    <>
      <ol className="m-0 flex flex-col gap-4 pl-5">
        {blocks.map((b) => (
          <li key={b.group}>
            <p className="m-0 font-semibold">
              {QUESTION_NAMES[b.group]}: {formatDollars(b.officialCents)}
            </p>
            <p className="m-0 text-[0.9375rem] text-[#4A525C]">{ASKED[b.group]}</p>
            {b.outlier && b.outlierRule && (
              <p className="m-0 text-[0.9375rem]">
                This figure is above the published comparison rule (
                {b.outlierRule.charAt(0).toLowerCase() + b.outlierRule.slice(1)}). You can give the
                main reason.
              </p>
            )}
          </li>
        ))}
        {parliament && <li>Family travel: how many trips did family members take this quarter?</li>}
        <li>Anything you&apos;d like readers to know about these figures? (optional)</li>
      </ol>
      {nil.length > 0 && (
        <p className="mt-4 mb-0 text-[0.9375rem] text-[#4A525C]">
          Nil this quarter, so nothing to explain: {nil.map((g) => QUESTION_NAMES[g]).join(", ")}.
        </p>
      )}
    </>
  );
}
