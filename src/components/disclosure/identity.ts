/**
 * The look of the voluntary disclosure, defined once (ADR-007, change of 10 December 2026).
 *
 * The disclosure is the site's main feature, so anything that is the MP's own words, or is
 * about asking for them, carries one colour and one icon wherever it appears. The colour is
 * a plum that no major New Zealand party uses. Statuses never use red or green or any other
 * judgement colour: "answered" and "invited" use the disclosure colour because they're about
 * the MP's words; every other status is the same neutral grey. Colour is never the only cue,
 * as every status also has its own icon and its words.
 *
 * Contrast on white: VOICE 8.8:1, VOICE on VOICE_TINT 7.9:1, VOICE_LINE 3.8:1 (for borders).
 */
import type { Status } from "@/lib/data/disclosure";

export const VOICE = "#5B3A84";
export const VOICE_TINT = "#F5F1FA";
export const VOICE_LINE = "#8E79B0";

/** Every state a quarter's figures can be in, as far as explanations go. */
export type DisclosureState = Status | "not_asked";

export type Glyph = "answered" | "invited" | "declined" | "no_response" | "withdrawn" | "not_asked";

export const STATES: Record<
  DisclosureState,
  { label: string; glyph: Glyph; tone: "voice" | "neutral" }
> = {
  answered: { label: "Answered", glyph: "answered", tone: "voice" },
  answered_late: { label: "Answered late", glyph: "answered", tone: "voice" },
  invited: { label: "Invited", glyph: "invited", tone: "voice" },
  declined: { label: "Declined", glyph: "declined", tone: "neutral" },
  no_response: { label: "No response", glyph: "no_response", tone: "neutral" },
  withdrawn: { label: "Withdrawn", glyph: "withdrawn", tone: "neutral" },
  withdrawn_by_site: { label: "Withdrawn by the site", glyph: "withdrawn", tone: "neutral" },
  not_asked: { label: "Not asked", glyph: "not_asked", tone: "neutral" },
};

/** Tailwind classes for each tone. Kept as whole strings so Tailwind finds them. */
export const TONE_CLASSES = {
  voice: "border-[#8E79B0] bg-[#F5F1FA] text-[#5B3A84]",
  neutral: "border-[#D5D9DE] bg-white text-[#4A525C]",
} as const;

/** The panel that holds the MP's own words. */
export const OWN_WORDS_CLASSES = "border-l-4 border-[#5B3A84] bg-[#F5F1FA]";

/**
 * Shades for the explained parts of a figure, in line order. Each is told apart by its
 * number in the list below the bar too, so the shades never carry meaning on their own.
 */
export const VOICE_SHADES = ["#5B3A84", "#8461AE", "#A58CC8", "#6E4C99", "#977CBE"] as const;

/** The unexplained remainder: neutral grey stripes, never a warning colour. */
export const NOT_DESCRIBED_FILL =
  "repeating-linear-gradient(135deg, #E3E6EA 0 6px, #F4F5F7 6px 12px)";
