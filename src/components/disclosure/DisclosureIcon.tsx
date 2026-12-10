import type { Glyph } from "@/components/disclosure/identity";

/**
 * The disclosure's icon: a speech bubble, the MP speaking for themselves. Each status draws
 * it differently, so statuses differ by shape as well as by words.
 */
export function DisclosureIcon({
  glyph = "answered",
  size = 16,
  className,
}: {
  glyph?: Glyph;
  size?: number;
  className?: string;
}) {
  const bubble =
    "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H10l-5 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {glyph === "not_asked" ? (
        <path d="M6 12h12" />
      ) : (
        <path
          d={bubble}
          fill={glyph === "answered" ? "currentColor" : "none"}
          strokeDasharray={glyph === "no_response" ? "3 3" : undefined}
        />
      )}
      {glyph === "answered" && <path d="M8 10.5h8" stroke="white" />}
      {glyph === "invited" && (
        <>
          <circle cx="8.5" cy="10.5" r="0.6" fill="currentColor" />
          <circle cx="12" cy="10.5" r="0.6" fill="currentColor" />
          <circle cx="15.5" cy="10.5" r="0.6" fill="currentColor" />
        </>
      )}
      {(glyph === "declined" || glyph === "withdrawn") && <path d="M7 7l10 7" />}
    </svg>
  );
}
