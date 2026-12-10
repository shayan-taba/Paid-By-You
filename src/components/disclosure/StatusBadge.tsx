import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { STATES, TONE_CLASSES, type DisclosureState } from "@/components/disclosure/identity";

/** One status, the same everywhere: icon and words, in the disclosure colour or neutral grey. */
export function StatusBadge({ state, label }: { state: DisclosureState; label?: string }) {
  const s = STATES[state];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.875rem] leading-5 font-medium whitespace-nowrap ${TONE_CLASSES[s.tone]}`}
    >
      <DisclosureIcon glyph={s.glyph} size={16} />
      {label ?? s.label}
    </span>
  );
}
