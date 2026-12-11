import type { MetadataRoute } from "next";
import type { QuarterFigures } from "@/lib/data/public-model";
import { quarterKey } from "@/lib/data/public-model";

/** Public pages that don't come from the database. */
export const STATIC_PATHS = [
  "/",
  "/mps",
  "/mps/former",
  "/responses",
  "/compare",
  "/about",
  "/method",
  "/corrections",
  "/data",
  "/office/terms",
] as const;

type MpForSitemap = { slug: string; spending: Pick<QuarterFigures, "periodEnd" | "publishedAt">[] };
type RoundForSitemap = { key: string };

const newest = (dates: string[]): Date | undefined => {
  const top = dates.filter(Boolean).sort().at(-1);
  return top ? new Date(top) : undefined;
};

/**
 * Every public page: the fixed pages, each MP, each quarter on an MP's page and each round of
 * questions. An MP's date is when their newest figures were published; a quarter's is when
 * that quarter's newest version was. A few thousand entries, well under the 50,000 limit.
 */
export function buildSitemap(
  origin: string,
  mps: MpForSitemap[],
  rounds: RoundForSitemap[],
): MetadataRoute.Sitemap {
  const at = (path: string) => `${origin}${path === "/" ? "" : path}`;
  const entries: MetadataRoute.Sitemap = STATIC_PATHS.map((path) => ({ url: at(path) }));

  for (const { slug, spending } of [...mps].sort((a, b) => a.slug.localeCompare(b.slug))) {
    entries.push({
      url: at(`/mps/${slug}`),
      lastModified: newest(spending.map((q) => q.publishedAt)),
    });
    const byQuarter = new Map<string, string[]>();
    for (const q of spending) {
      const key = quarterKey(q.periodEnd);
      byQuarter.set(key, [...(byQuarter.get(key) ?? []), q.publishedAt]);
    }
    for (const [key, dates] of [...byQuarter].sort(([a], [b]) => b.localeCompare(a))) {
      entries.push({ url: at(`/mps/${slug}/${key}`), lastModified: newest(dates) });
    }
  }

  for (const r of rounds) {
    // No date: answers keep arriving after a round goes out.
    entries.push({ url: at(`/responses/${r.key}`) });
  }
  return entries;
}
