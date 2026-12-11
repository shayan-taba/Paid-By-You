import { getSentRounds } from "@/lib/data/responses";
import { formatPeriod } from "@/lib/format";
import { shareCard, SHARE_SIZE, SHARE_TYPE } from "@/lib/seo/share-card";

export const alt = "Which MPs answered questions about their expenses, on Paid By You";
export const size = SHARE_SIZE;
export const contentType = SHARE_TYPE;

/** The share picture for a round: which quarter it asked about. No counts or names. */
export default async function Image({ params }: { params: Promise<{ quarter: string }> }) {
  const { quarter } = await params;
  const round = (await getSentRounds()).find((r) => r.key === quarter);
  return shareCard({
    eyebrow: "Who answered",
    title: round ? formatPeriod(round.periodStart, round.periodEnd) : "Who answered",
    subtitle: "Questions to MPs about their own Parliamentary Service expenses",
  });
}
