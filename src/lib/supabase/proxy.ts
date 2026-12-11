import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

// Refreshes the Supabase session cookie and guards private areas.
// Public pages are never redirected: only /office (except sign-in and the terms) and /admin.
const PRIVATE_PREFIXES = ["/office", "/admin"];
const PUBLIC_EXCEPTIONS = ["/office/sign-in", "/office/terms"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // getClaims() verifies the JWT signature. Never trust getSession() on the server.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const path = request.nextUrl.pathname;
  const isPrivate =
    PRIVATE_PREFIXES.some((p) => path.startsWith(p)) &&
    !PUBLIC_EXCEPTIONS.some((p) => path.startsWith(p));

  if (!user && isPrivate) {
    const url = request.nextUrl.clone();
    url.pathname = "/office/sign-in";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  return response;
}
