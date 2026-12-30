import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Let the app render its setup guidance before Supabase environment variables exist.
  if (!url || !publishableKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });

        Object.entries(headers).forEach(([name, value]) => {
          response.headers.set(name, value);
        });
      },
    },
  });

  // Verify and refresh the session before applying role-aware route boundaries.
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;
  const pathname = request.nextUrl.pathname;
  const isDashboardRoute = pathname.startsWith("/dashboard");
  const isFounderRoute = pathname.startsWith("/founder");

  // Only query the platform-admin allowlist on protected workspace/console routes.
  if (userId && (isDashboardRoute || isFounderRoute)) {
    const { data: founder } = await supabase
      .from("xiav_platform_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    const isFounder = Boolean(founder);

    // Founder identities use a separate platform console, never the business workspace.
    if (isFounder && isDashboardRoute) {
      const destination = new URL(
        pathname === "/dashboard/feedback" ? "/founder/feedback" : "/founder",
        request.url,
      );
      const redirected = NextResponse.redirect(destination);
      response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
      return redirected;
    }

    // A normal XiAV account cannot enter the founder control room.
    if (!isFounder && isFounderRoute) {
      const redirected = NextResponse.redirect(new URL("/dashboard", request.url));
      response.cookies.getAll().forEach((cookie) => redirected.cookies.set(cookie));
      return redirected;
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
