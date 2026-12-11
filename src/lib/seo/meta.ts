import type { Metadata } from "next";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

const DEFAULT_IMAGE = "/opengraph-image";

/** The share pictures' size (share-card.tsx draws them). Kept here so pages don't load next/og. */
export const SHARE_SIZE = { width: 1200, height: 630 };

type PageMetaInput = {
  /** The page's own title. The layout adds " · Paid By You" to the <title>. */
  title: string;
  description?: string;
  /** The clean address of the page, with no query string. Becomes the canonical URL. */
  path: string;
  /** Hide from search engines but let them follow the links (sorted or filtered views). */
  noindex?: boolean;
  /** Use the title as given, with no " · Paid By You" after it. */
  absoluteTitle?: boolean;
  /**
   * The address a shared link should keep, when it differs from the canonical path (a chosen
   * set of MPs on Compare). Social sites re-read og:url, so it must be the view being shared.
   */
  shareUrl?: string;
  /**
   * The share picture's route. Defaults to the site-wide one. Setting openGraph in a page
   * hides any opengraph-image file, its own segment's included, so pages with their own
   * picture (an MP and their quarters, a round) name it here.
   */
  image?: string;
};

/**
 * Metadata for a public page: title, description, canonical address, and the Open Graph and
 * X card text. Next.js replaces a parent's openGraph object rather than merging it, so the
 * site-wide parts are repeated here, and so is the share picture.
 */
export function pageMeta({
  title,
  description,
  path,
  noindex,
  absoluteTitle,
  shareUrl,
  image = DEFAULT_IMAGE,
}: PageMetaInput): Metadata {
  const alt = image === DEFAULT_IMAGE ? `${SITE_NAME}: ${SITE_TAGLINE}` : title;
  const images = [{ url: image, ...SHARE_SIZE, alt }];
  return {
    title: absoluteTitle ? { absolute: title } : title,
    ...(description ? { description } : {}),
    alternates: noindex ? undefined : { canonical: path },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_NZ",
      url: shareUrl ?? path,
      title,
      ...(description ? { description } : {}),
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      ...(description ? { description } : {}),
      images,
    },
  };
}

/** For pages behind sign-in or a secret link: never indexed, links not followed. */
export const PRIVATE_ROBOTS: Metadata["robots"] = { index: false, follow: false };
