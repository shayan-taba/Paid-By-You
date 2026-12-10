import type { Block } from "@/lib/data/disclosure";
import { ASKED_GROUPS, QUESTION_NAMES } from "@/lib/validation/answer";
import { infoLine, questionHeading, questionLines } from "@/lib/validation/questions";

/** The questions an invitation asks, read-only, as the office sees them before signing in. */
export function QuestionPreview({
  blocks,
  info,
  parliament,
}: {
  blocks: Block[];
  info: Block[];
  parliament: boolean;
}) {
  const nil = ASKED_GROUPS.filter((g) => !blocks.some((b) => b.group === g));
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
      {(nil.length > 0 || info.length > 0) && (
        <div className="mt-4 text-[0.9375rem] text-[#4A525C]">
          {nil.length > 0 && (
            <p className="m-0">
              Nil this quarter, so nothing to explain:{" "}
              {nil.map((g) => QUESTION_NAMES[g]).join(", ")}.
            </p>
          )}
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
