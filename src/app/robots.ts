import type { MetadataRoute } from "next";
import { buildRobots } from "@/lib/seo/robots-model";
import { indexable, siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return buildRobots(siteUrl(), indexable());
}
