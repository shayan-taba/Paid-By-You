/**
 * Search and share text for the MP and round pages. Plain facts in the same words for every
 * MP: who they are, what the page holds. No figures, rankings or judgements, so a snippet
 * or a shared card never reads as a claim about one MP.
 */
import { findParty } from "@/lib/parties";

type Who = { full_name: string; party: string | null; electorate: string | null };

/** "National MP for Epsom" or "former Labour list MP". */
export function mpRole(mp: Who, current: boolean): string {
  const party = mp.party ? (findParty(mp.party)?.name ?? mp.party) : null;
  const seat = mp.electorate ? `MP for ${mp.electorate}` : "list MP";
  return [current ? null : "former", party, seat].filter(Boolean).join(" ");
}

/** "Jane Smith, National MP for Epsom". */
export function mpLine(mp: Who, current: boolean): string {
  return `${mp.full_name}, ${mpRole(mp, current)}`;
}

export function mpDescription(mp: Who, current: boolean): string {
  return `${mpLine(mp, current)}. Travel and accommodation expenses as officially published each quarter, with the office's own explanations where given.`;
}

export function quarterDescription(mp: Who, period: string): string {
  return `${mp.full_name}'s travel and accommodation expenses for ${period}, as officially published, with the office's own explanation where given.`;
}

export function roundDescription(period: string): string {
  return `Which MPs answered questions about their own Parliamentary Service expenses for ${period}, by MP and by party.`;
}
