import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  normalizeCountryCode,
  normalizePlatformRoute,
  recordPlatformError,
  recordPlatformEvent,
  type PlatformEventName,
} from "@/lib/platform/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_LENGTH = 3_000;
const VISITOR_COOKIE = "xiav_visitor_id";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_EVENTS = new Set<PlatformEventName>([
  "page_view",
  "signup_started",
]);

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

function json(message: string, status: number, visitorId?: string) {
  const response = NextResponse.json(
    { ok: status >= 200 && status < 300, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );

  if (visitorId) {
    response.cookies.set(VISITOR_COOKIE, visitorId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });
  }

  return response;
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) return json("Analytics is temporarily unavailable.", 503);
  if (!isSameOrigin(request)) return json("Refresh XiAV and try again.", 403);

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_LENGTH) {
    return json("Event payload too large.", 413);
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_LENGTH) return json("Event payload too large.", 413);
    body = JSON.parse(raw) as unknown;
  } catch {
    return json("Send a valid analytics event.", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json("Send a valid analytics event.", 400);
  }

  const data = body as Record<string, unknown>;
  const visitorCandidate = request.cookies.get(VISITOR_COOKIE)?.value ?? "";
  const visitorId = UUID_PATTERN.test(visitorCandidate) ? visitorCandidate : crypto.randomUUID();
  const countryCode = normalizeCountryCode(request.headers.get("x-vercel-ip-country"));
  const route = normalizePlatformRoute(typeof data.route === "string" ? data.route : "/");

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const { data: claimsData, error } = await supabase.auth.getClaims();
    if (!error && typeof claimsData?.claims?.sub === "string") {
      userId = claimsData.claims.sub;
    }
  } catch {
    // Anonymous visitor events are still useful when no authenticated session exists.
  }

  if (data.eventName === "client_error") {
    const errorName = typeof data.errorName === "string" && /^[A-Za-z0-9_.-]{1,120}$/.test(data.errorName)
      ? data.errorName
      : "ClientError";
    const errorCode = typeof data.errorCode === "string" && /^[A-Za-z0-9_.-]{1,100}$/.test(data.errorCode)
      ? data.errorCode
      : null;

    await recordPlatformError({
      source: "client",
      route,
      errorName,
      errorCode,
      userId,
    });

    return json("Event recorded.", 202, visitorId);
  }

  if (typeof data.eventName !== "string" || !ALLOWED_EVENTS.has(data.eventName as PlatformEventName)) {
    return json("This analytics event is not supported.", 400);
  }

  let referrerHost: string | null = null;
  if (typeof data.referrerHost === "string") {
    const candidate = data.referrerHost.trim().toLowerCase();
    if (/^[a-z0-9.-]{1,180}$/.test(candidate)) referrerHost = candidate;
  }

  await recordPlatformEvent({
    eventName: data.eventName as PlatformEventName,
    visitorId,
    userId,
    countryCode,
    route,
    referrerHost,
  });

  return json("Event recorded.", 202, visitorId);
}
