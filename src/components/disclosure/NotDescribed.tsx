import { formatDollars } from "@/lib/format";

/**
 * What an answer leaves unexplained. Plain words and the neutral grey: it's a fact about the
 * answer, not a judgement.
 */
export function NotDescribed({ cents }: { cents: number }) {
  return (
    <span className="text-[#4A525C]">
      Not described by the office:{" "}
      <strong className="text-[#1B1F24] tabular-nums">{formatDollars(cents)}</strong>
    </span>
  );
}
