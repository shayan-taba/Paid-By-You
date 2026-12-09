import { z } from "zod";
import { normaliseParty } from "@/lib/data/names";
import config from "../../config/parties.json";

/**
 * Party display names and colours, from config/parties.json. A new party only needs an
 * entry there. Colours are only ever a small marker next to the name, never the only cue.
 * A party with no entry shows its name as published and the fallback grey.
 */
const schema = z.object({
  fallbackColour: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  parties: z.array(
    z.object({
      name: z.string().min(1),
      colour: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      matches: z.array(z.string().min(1)).min(1),
    }),
  ),
});

export const partyConfig = schema.parse(config);

const byKey = new Map<string, { name: string; colour: string }>();
for (const p of partyConfig.parties) {
  for (const m of p.matches) byKey.set(normaliseParty(m), { name: p.name, colour: p.colour });
}

export function findParty(party: string | null | undefined) {
  return party ? byKey.get(normaliseParty(party)) : undefined;
}

export function partyColour(party: string | null | undefined): string {
  return findParty(party)?.colour ?? partyConfig.fallbackColour;
}

/** Shorter display names: "New Zealand National Party" -> "National". */
export function partyName(party: string | null | undefined): string {
  if (!party) return "No party";
  return findParty(party)?.name ?? party;
}
