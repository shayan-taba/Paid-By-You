import { getProfile } from "@/lib/data/public-data";
import { mpRole } from "@/lib/seo/descriptions";
import { shareCard, SHARE_SIZE, SHARE_TYPE } from "@/lib/seo/share-card";

export const alt = "An MP's expenses on Paid By You";
export const size = SHARE_SIZE;
export const contentType = SHARE_TYPE;

/**
 * The share picture for an MP and each of their quarters: name, party and seat only, the
 * same for every MP.
 */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const profile = await getProfile((await params).slug);
  if (!profile) {
    return shareCard({ eyebrow: "New Zealand MPs' expenses", title: "Paid By You" });
  }
  const { mp, current } = profile;
  const role = mpRole(mp, current);
  return shareCard({
    eyebrow: "Expenses as published, and in their own words",
    title: mp.full_name,
    subtitle: role.charAt(0).toUpperCase() + role.slice(1),
  });
}
