import type { Block } from "@/lib/data/disclosure";
import {
  infoLine,
  notAskedLines,
  questionHeading,
  questionLines,
  type Adjustment,
} from "@/lib/validation/questions";

/** The questions an invitation asks, read-only, as the office sees them before signing in. */
export function QuestionPreview({
  blocks,
  info,
  adjustments = [],
  parliament,
}: {
  blocks: Block[];
  info: Block[];
  adjustments?: Adjustment[];
  parliament: boolean;
}) {
  const notAsked = notAskedLines(blocks, adjustments);
  return (
    <>
      <ol className="m-0 flex flex-col gap-4 pl-5">
        {blocks.map((b) => (
          <li key={b.group}>
            <p className="m-0 font-semibold">{questionHeading(b)}</p>
            {questionLines(b).map((l) => (
              <p key={l} className="m-0 text-[0.9375rem] text-[#4A525C]">
                {l}
              </p>
            ))}
          </li>
        ))}
        {parliament && <li>Family travel: how many trips did family members take this quarter?</li>}
        <li>Anything you&apos;d like readers to know about these figures? (optional)</li>
      </ol>
      {(notAsked.length > 0 || info.length > 0) && (
        <div className="mt-4 text-[0.9375rem] text-[#4A525C]">
          {notAsked.map((l) => (
            <p key={l} className="m-0">
              {l}
            </p>
          ))}
          {info.map((b) => (
            <p key={b.group} className="m-0">
              {infoLine(b)}
            </p>
          ))}
        </div>
      )}
    </>
  );
}
