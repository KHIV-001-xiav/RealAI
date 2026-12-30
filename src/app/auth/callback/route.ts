import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { recordPlatformEvent } from "@/lib/platform/telemetry";

function safeNextPath(value: string | null, origin: string): string {
  if (!value) return "/dashboard";

  try {
    const target = new URL(value, origin);
    if (target.origin !== origin) return "/dashboard";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/dashboard";
  }
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin);

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=confirmation", request.url));
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL("/login?error=confirmation", request.url));
  }

  // Create the profile after the user has a verified session. The RLS policy
  // on profiles restricts this upsert to the signed-in user's own row.
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;

  if (user) {
    const displayName =
      typeof user.user_metadata?.display_name === "string"
        ? user.user_metadata.display_name
        : null;

    const { data: existingProfile, error: profileLookupError } = await supabase
      .from("profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    await supabase.from("profiles").upsert(
      { id: user.id, display_name: displayName },
      { onConflict: "id" },
    );

    const visitorId = request.cookies.get("xiav_visitor_id")?.value ?? null;
    const countryCode = request.headers.get("x-vercel-ip-country");

    await recordPlatformEvent({
      eventName: "login_completed",
      userId: user.id,
      visitorId,
      countryCode,
      route: "/login",
    });

    if (!profileLookupError && !existingProfile) {
      await recordPlatformEvent({
        eventName: "signup_completed",
        userId: user.id,
        visitorId,
        countryCode,
        route: "/signup",
      });
    }
  }

  return NextResponse.redirect(new URL(nextPath, request.url));
}