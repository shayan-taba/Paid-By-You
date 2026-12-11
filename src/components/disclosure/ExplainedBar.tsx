import { NOT_DESCRIBED_FILL, VOICE_SHADES } from "@/components/disclosure/identity";

/**
 * A figure as one full-width bar: the parts the office explained, in line order, then what's
 * not described. Decorative: the list beside it carries the same numbers in words.
 */
export function ExplainedBar({
  parts,
  officialCents,
  numbered = true,
}: {
  parts: number[];
  officialCents: number;
  /** Number each part to match a list of lines; off when the bar is a single total. */
  numbered?: boolean;
}) {
  const total = Math.max(
    officialCents,
    parts.reduce((s, p) => s + p, 0),
  );
  const rest = Math.max(officialCents - parts.reduce((s, p) => s + p, 0), 0);
  const pct = (c: number) => (total > 0 ? (c / total) * 100 : 0);
  return (
    <div
      aria-hidden="true"
      className="flex h-7 w-full overflow-hidden rounded-md border border-[#D5D9DE] bg-white"
    >
      {parts.map((c, i) =>
        c > 0 ? (
          <div
            key={i}
            className="flex h-full items-center justify-center border-r-2 border-white text-xs font-semibold text-white"
            style={{ width: `${pct(c)}%`, backgroundColor: VOICE_SHADES[i % VOICE_SHADES.length] }}
          >
            {numbered && pct(c) > 4 ? i + 1 : ""}
          </div>
        ) : null,
      )}
      {rest > 0 && (
        <div
          className="h-full"
          style={{ width: `${pct(rest)}%`, background: NOT_DESCRIBED_FILL }}
        />
      )}
    </div>
  );
}
