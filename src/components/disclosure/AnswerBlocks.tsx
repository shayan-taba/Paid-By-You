import type { Block } from "@/lib/data/disclosure";
import { GROUP_NAMES } from "@/lib/data/expense-columns";
import { formatDollars } from "@/lib/format";
import {
  ARRANGEMENTS,
  OUTLIER_REASONS,
  PURPOSES,
  remainders,
  type Answer,
  type Entry,
} from "@/lib/validation/answer";

function entryLine(e: Entry): string {
  const parts = [formatDollars(e.amount_cents), PURPOSES[e.purpose]];
  if (e.trips != null) parts.push(`${e.trips} ${e.trips === 1 ? "trip" : "trips"}`);
  if (e.nights != null) parts.push(`${e.nights} ${e.nights === 1 ? "night" : "nights"}`);
  if (e.arrangement) parts.push(ARRANGEMENTS[e.arrangement]);
  if (e.regions) parts.push(e.regions);
  return parts.join(" · ");
}

/** One answered version, figure by figure, with what each figure leaves undescribed. */
export function AnswerBlocks({ blocks, answer }: { blocks: Block[]; answer: Answer }) {
  const left = remainders(
    blocks.map((b) => ({ group: b.group, officialCents: b.officialCents })),
    answer,
  );
  return (
    <div className="flex flex-col gap-5">
      {blocks.map((b) => {
        const a = answer.blocks[b.group];
        const r = left[b.group]!;
        return (
          <div key={b.group}>
            <p className="m-0 flex justify-between gap-4 font-semibold">
              <span>{GROUP_NAMES[b.group]}</span>
              <span className="tabular-nums">{formatDollars(b.officialCents)}</span>
            </p>
            {a?.entries.length ? (
              <ul className="my-1 pl-5 text-[0.9375rem]">
                {a.entries.map((e, i) => (
                  <li key={i}>
                    {entryLine(e)}
                    {e.detail && <span className="text-[#4A525C]">: {e.detail}</span>}
                  </li>
                ))}
              </ul>
            ) : null}
            {a?.arrangement && (
              <p className="my-1 text-[0.9375rem]">
                Arrangement: {ARRANGEMENTS[a.arrangement]}
                {a.arrangement_detail && (
                  <span className="text-[#4A525C]">. {a.arrangement_detail}</span>
                )}
              </p>
            )}
            {a?.outlier_reason && (
              <p className="my-1 text-[0.9375rem]">
                Reason given for the flagged figure: {OUTLIER_REASONS[a.outlier_reason]}
                {a.outlier_detail && `. ${a.outlier_detail}`}
              </p>
            )}
            <p className="my-1 text-[0.9375rem]">
              Not described by the office: <strong>{formatDollars(r.notDescribed)}</strong>
              {r.over > 0 && ` (lines add up to ${formatDollars(r.over)} more than the figure)`}
            </p>
          </div>
        );
      })}
      {answer.family_trips != null && (
        <p className="m-0 text-[0.9375rem]">Family travel: {answer.family_trips} trips</p>
      )}
      {answer.note && (
        <blockquote className="m-0 border-0 bg-[#F4F5F7] px-4 py-3 text-[0.9375rem]">
          {answer.note}
        </blockquote>
      )}
    </div>
  );
}
