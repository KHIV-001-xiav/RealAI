import { NextResponse } from "next/server";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const checkedAt = new Date().toISOString();

  try {
    const admin = createPlatformAdminClient();

    // Check every data family required by the Founder Console. This catches
    // missing service_role grants rather than only proving that telemetry works.
    const readabilityChecks = await Promise.all([
      admin.from("profiles").select("id", { head: true }).limit(1),
      admin.from("organizations").select("id", { head: true }).limit(1),
      admin.from("products").select("id", { head: true }).limit(1),
      admin.from("orders").select("id", { head: true }).limit(1),
      admin.from("site_feedback").select("id", { head: true }).limit(1),
      admin.from("xiav_platform_admins").select("user_id", { head: true }).limit(1),
      admin.from("platform_events").select("id", { head: true }).limit(1),
      admin.from("platform_ai_requests").select("id", { head: true }).limit(1),
      admin.from("platform_error_events").select("id", { head: true }).limit(1),
      admin.from("site_feedback_replies").select("id", { head: true }).limit(1),
      admin.from("founder_account_notes").select("id", { head: true }).limit(1),
      admin.from("founder_account_actions").select("id", { head: true }).limit(1),
    ]);

    const hasReadFailure = readabilityChecks.some((result) => result.error);

    if (hasReadFailure) {
      return NextResponse.json(
        {
          ok: false,
          service: "xiav",
          checks: {
            application: "ok",
            database: "unavailable",
            founderData: "unavailable",
          },
          checkedAt,
        },
        { status: 503, headers: NO_STORE },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        service: "xiav",
        checks: {
          application: "ok",
          database: "ok",
          founderData: "ok",
        },
        checkedAt,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        service: "xiav",
        checks: {
          application: "ok",
          database: "unavailable",
          founderData: "unavailable",
        },
        checkedAt,
      },
      { status: 503, headers: NO_STORE },
    );
  }
}
