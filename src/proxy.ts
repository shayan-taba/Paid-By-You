import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { siteUrl } from "@/lib/site";

export async function proxy(request: NextRequest) {
  const redirect = vercelAppRedirect(request);
  if (redirect) return NextResponse.redirect(redirect, 308);
  return updateSession(request);
}

/**
 * The production deployment's own *.vercel.app address goes to the real domain, so search
 * engines only ever see one copy of the site. Previews keep their addresses (they're noindex),
 * and /api stays put because Vercel's scheduled jobs don't follow redirects.
 */
function vercelAppRedirect({ nextUrl }: NextRequest): URL | null {
  if (process.env.VERCEL_ENV !== "production") return null;
  if (!nextUrl.hostname.endsWith(".vercel.app") || nextUrl.pathname.startsWith("/api/")) {
    return null;
  }
  if (!process.env.NEXT_PUBLIC_SITE_URL && !process.env.SITE_URL) return null;
  const url = new URL(nextUrl.pathname + nextUrl.search, siteUrl());
  return url.hostname === nextUrl.hostname ? null : url;
}

export const config = {
  matcher: [
    // Skip static files, images, and the robots, sitemap, manifest and share-image routes.
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|.*opengraph-image.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
