import type { MetadataRoute } from "next";

/**
 * robots.txt. Before launch (or on a preview) everything is closed. After launch, crawlers
 * stay out of the offices' private pages, the secret answer links and the scheduled jobs.
 * The offices' terms stay open: they're public reference.
 */
export function buildRobots(origin: string, open: boolean): MetadataRoute.Robots {
  if (!open) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/office/terms"],
        disallow: ["/office/", "/respond/", "/api/", "/admin/"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
