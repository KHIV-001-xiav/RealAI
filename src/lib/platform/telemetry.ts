import "server-only";

import { cookies } from "next/headers";
import { createPlatformAdminClient } from "@/lib/supabase/platform-admin";

const VISITOR_COOKIE = "xiav_visitor_id";
const VISITOR_COOKIE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function ensurePlatformVisitorId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(VISITOR_COOKIE)?.value;
  if (existing && VISITOR_COOKIE_PATTERN.test(existing)) return existing;

  const visitorId = crypto.randomUUID();
  store.set(VISITOR_COOKIE, visitorId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return visitorId;
}

export type PlatformEventName =
  | "page_view"
  | "signup_started"
  | "signup_completed"
  | "login_completed"
  | "business_created"
  | "product_created"
  | "order_created";

function cleanToken(value: string | null | undefined, maxLength = 100): string | null {
  if (!value) return null;
  const clean = value.trim();
  return /^[A-Za-z0-9_.:/-]{1,}$/.test(clean) ? clean.slice(0, maxLength) : null;
}

export function normalizePlatformRoute(value: string | null | undefined): string {
  if (!value) return "/";
  let pathname = "/";
  try {
    pathname = new URL(value, "https://xiav.business").pathname;
  } catch {
    return "/";
  }

  pathname = pathname
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi, "/[id]")
    .replace(/\/(pay|receipt|track|delivery|supply)\/[^/]+(?=\/|$)/i, "/$1/[token]")
    .replace(/\/[A-Za-z0-9_-]{36,}(?=\/|$)/g, "/[token]");

  return pathname.slice(0, 180) || "/";
}

export function normalizeCountryCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export async function recordPlatformEvent(input: {
  eventName: PlatformEventName;
  visitorId?: string | null;
  userId?: string | null;
  workspaceId?: string | null;
  countryCode?: string | null;
  route?: string | null;
  referrerHost?: string | null;
}): Promise<void> {
  try {
    const admin = createPlatformAdminClient();
    const referrerHost = input.referrerHost?.trim().toLowerCase();
    const { error } = await admin.from("platform_events").insert({
      event_name: input.eventName,
      visitor_id: input.visitorId || null,
      user_id: input.userId || null,
      workspace_id: input.workspaceId || null,
      country_code: normalizeCountryCode(input.countryCode),
      route: normalizePlatformRoute(input.route),
      referrer_host: referrerHost && /^[a-z0-9.-]{1,180}$/.test(referrerHost) ? referrerHost : null,
    });

    if (error) {
      console.error("[XiAV platform event write failed]", error.code ?? "DatabaseError");
    }
  } catch {
    // Observability must never interrupt sign-in, signup, or business operations.
  }
}

export async function recordPlatformAIRequest(input: {
  userId: string;
  workspaceId: string;
  provider: "groq" | "gateway" | "cloudflare" | "unknown";
  model: string;
  latencyMs: number;
  succeeded: boolean;
  failureCode?: string | null;
  voiceMode: boolean;
  countryCode?: string | null;
}): Promise<void> {
  try {
    const admin = createPlatformAdminClient();
    const model = input.model.trim().slice(0, 120) || "unknown";
    const failureCode = cleanToken(input.failureCode, 100);
    const { error } = await admin.from("platform_ai_requests").insert({
      user_id: input.userId,
      workspace_id: input.workspaceId,
      provider: input.provider,
      model,
      latency_ms: Math.max(0, Math.min(600000, Math.round(input.latencyMs))),
      succeeded: input.succeeded,
      failure_code: input.succeeded ? null : failureCode || "AIRequestFailed",
      voice_mode: input.voiceMode,
      country_code: normalizeCountryCode(input.countryCode),
    });

    if (error) {
      console.error("[XiAV AI metric write failed]", error.code ?? "DatabaseError");
    }
  } catch {
    // Metrics are best effort and must not alter the user's AI response.
  }
}

export async function recordPlatformError(input: {
  source: "server" | "client" | "ai";
  route?: string | null;
  errorName?: string | null;
  errorCode?: string | null;
  statusCode?: number | null;
  userId?: string | null;
}): Promise<void> {
  try {
    const route = normalizePlatformRoute(input.route);
    const errorName = cleanToken(input.errorName, 120) ?? "UnknownError";
    const errorCode = cleanToken(input.errorCode, 100);
    const fingerprintInput = new TextEncoder().encode(
      [input.source, route, errorName, errorCode ?? ""].join("|"),
    );
    const fingerprintDigest = await crypto.subtle.digest("SHA-256", fingerprintInput);
    const fingerprint = Array.from(new Uint8Array(fingerprintDigest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    const admin = createPlatformAdminClient();
    const { error } = await admin.from("platform_error_events").insert({
      fingerprint,
      source: input.source,
      route,
      error_name: errorName,
      error_code: errorCode,
      status_code: Number.isInteger(input.statusCode) && input.statusCode! >= 100 && input.statusCode! <= 599
        ? input.statusCode
        : null,
      user_id: input.userId || null,
    });

    if (error) {
      console.error("[XiAV error metric write failed]", error.code ?? "DatabaseError");
    }
  } catch {
    // Error reporting must never cause a second application error.
  }
}
