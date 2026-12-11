import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getAllSpending } from "@/lib/data/public-data";
import { getSentRounds } from "@/lib/data/responses";
import { buildSitemap } from "@/lib/seo/sitemap-model";
import { siteUrl } from "@/lib/site";

// Built on request (the data is cached), so the build never needs the database.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const [mps, rounds] = await Promise.all([getAllSpending(), getSentRounds()]);
  return buildSitemap(
    siteUrl(),
    mps.map((m) => ({ slug: m.mp.slug, spending: m.spending })),
    rounds,
  );
}
