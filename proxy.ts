import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function copyCookies(source: NextResponse, destination: NextResponse) {
  source.cookies.getAll().forEach((cookie) => destination.cookies.set(cookie));
  for (const header of ["Cache-Control", "Expires", "Pragma"]) {
    const value = source.headers.get(header);
    if (value) destination.headers.set(header, value);
  }
  return destination;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    // Fail closed rather than displaying a misleading, unauthenticated workspace.
    if (request.nextUrl.pathname === "/login" || request.nextUrl.pathname === "/signup") {
      return response;
    }
    return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  }

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
      }
    }
  });

  // getClaims validates the JWT signature. Do not authorize from a raw session cookie.
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const pathname = request.nextUrl.pathname;
  const isAuthPage = pathname === "/login" || pathname === "/signup";
  const isPublicCallback = pathname.startsWith("/auth/");

  if (error || !claims) {
    if (isAuthPage || isPublicCallback) return response;

    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  if (isAuthPage) {
    return copyCookies(response, NextResponse.redirect(new URL("/", request.url)));
  }

  if (pathname !== "/onboarding" && !isPublicCallback) {
    const { data: organizations, error: organizationError } = await supabase
      .from("organizations")
      .select("id")
      .limit(1);

    // If the lookup succeeds and the account has no workspace, require onboarding.
    if (!organizationError && (!organizations || organizations.length === 0)) {
      return copyCookies(response, NextResponse.redirect(new URL("/onboarding", request.url)));
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"
  ]
};
