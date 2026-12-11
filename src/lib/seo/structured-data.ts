/**
 * schema.org structured data (JSON-LD). Plain facts only: who runs the site, what the
 * datasets are, where a page sits. Nothing that rates or describes an MP.
 */
import { absoluteUrl, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

const ORG_ID = () => absoluteUrl("/#organization");

/** JSON for a <script type="application/ld+json">, with "<" escaped. */
export function jsonLdString(data: object | object[]): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function organization() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID(),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/icons/icon-512.png"),
    description: SITE_TAGLINE,
  };
}

export function website() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": absoluteUrl("/#website"),
    name: SITE_NAME,
    url: absoluteUrl("/"),
    description: SITE_TAGLINE,
    inLanguage: "en-NZ",
    publisher: { "@id": ORG_ID() },
  };
}

/** Where a page sits, as "Home › MPs › Jane Smith". */
export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export type DatasetFile = { title: string; summary: string; file: string };

/** The downloads page, so the CSVs can show up in Google Dataset Search. */
export function dataset(files: DatasetFile[], dateModified?: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "New Zealand MPs' expenses and their own explanations",
    description:
      "Travel and accommodation expenses for New Zealand MPs as published each quarter by the Parliamentary Service and the Department of Internal Affairs, with each office's published explanation of its own figures. One row per MP, quarter and source, with a link to the source file.",
    url: absoluteUrl("/data"),
    inLanguage: "en-NZ",
    isAccessibleForFree: true,
    keywords: ["New Zealand", "Parliament", "MP expenses", "travel", "accommodation", "open data"],
    spatialCoverage: { "@type": "Place", name: "New Zealand" },
    creator: { "@id": ORG_ID(), "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/") },
    ...(dateModified ? { dateModified } : {}),
    distribution: files.map((f) => ({
      "@type": "DataDownload",
      name: f.title,
      description: f.summary,
      encodingFormat: "text/csv",
      contentUrl: absoluteUrl(`/data/${f.file}`),
    })),
  };
}
