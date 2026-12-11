import { shareCard, SHARE_SIZE, SHARE_TYPE } from "@/lib/seo/share-card";

export const alt = "Paid By You: what New Zealand MPs spend, and what they say about it";
export const size = SHARE_SIZE;
export const contentType = SHARE_TYPE;

/** The share picture for every page that doesn't have its own. */
export default function Image() {
  return shareCard({
    eyebrow: "New Zealand MPs' expenses",
    title: "As published, and in their own words",
  });
}
