import { partyColour, partyName } from "@/lib/parties";

/** Party name with a small colour marker. The name is always shown; colour is never the only cue. */
export function PartyTag({ party }: { party: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-black/20"
        style={{ backgroundColor: partyColour(party) }}
      />
      {partyName(party)}
    </span>
  );
}
