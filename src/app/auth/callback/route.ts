import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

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

  // Create the profile only after the verified session is established.
  // The database RLS policy restricts this upsert to the signed-in user's row.
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;

  if (userError || !user) {
    return NextResponse.redirect(new URL("/login?error=confirmation", request.url));
  }

  const displayName =
    typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name.trim()
      : null;

  const { error: profileError } = await supabase.from("profiles").upsert(
    { id: user.id, display_name: displayName || null },
    { onConflict: "id" },
  );

  if (profileError) {
    console.error("XiAV could not create the profile after email confirmation.", {
      code: profileError.code,
    });
    return NextResponse.redirect(new URL("/dashboard?issue=profile", request.url));
  }

  return NextResponse.redirect(new URL(nextPath, request.url));
}
