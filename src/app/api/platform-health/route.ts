import { NextResponse } from "next/server";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const checkedAt = new Date().toISOString();

  try {
    const admin = createPlatformAdminClient();
    const { error } = await admin
      .from("platform_events")
      .select("id", { count: "exact", head: true });

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          service: "xiav",
          checks: { application: "ok", database: "unavailable" },
          checkedAt,
        },
        { status: 503, headers: NO_STORE },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        service: "xiav",
        checks: { application: "ok", database: "ok" },
        checkedAt,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        service: "xiav",
        checks: { application: "ok", database: "unavailable" },
        checkedAt,
      },
      { status: 503, headers: NO_STORE },
    );
  }
}
