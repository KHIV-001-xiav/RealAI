import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createCookieClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";
import { resolveXiAVAIProvider } from "@/lib/ai/provider";
import { runXiAVAgent } from "@/lib/ai/xiav-agent";
import { resolveCurrency } from "@/lib/money/currency";
import { getRequestLocale } from "@/lib/i18n/server";
import { parseLocale } from "@/lib/i18n/locales";
import { recordPlatformAIRequest, recordPlatformError } from "@/lib/platform/telemetry";

export const runtime = "nodejs";
export const maxDuration = 30;

type AgentRequestBody = {
  message?: unknown;
  workspaceId?: unknown;
  voiceMode?: unknown;
  locale?: unknown;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonError("XiAV is not connected yet. Please try again later.", 503);
  }

  const authorization = request.headers.get("authorization");
  const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  const isNativeBearerRequest = bearerToken.length > 0;

  // Browser requests must be same-origin. Native clients use a verified
  // Supabase access token instead of relying on browser cookies.
  if (!isNativeBearerRequest) {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return jsonError("Please refresh XiAV and try again.", 403);
    }
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return jsonError("This request is too large. Keep it under 2,000 characters.", 413);
  }

  let body: AgentRequestBody;
  try {
    const rawBody = await request.text();
    if (rawBody.length > 16_384) {
      return jsonError("That request is too long. Please shorten it and try again.", 413);
    }
    body = JSON.parse(rawBody) as AgentRequestBody;
  } catch {
    return jsonError("XiAV could not read that request. Please try again.", 400);
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
  const requestStartedAt = Date.now();
  const voiceMode = body.voiceMode === true;
  let activeWorkspaceId: string | null = null;

  if (!message || message.length > 2000) {
    return jsonError("Enter a request between 1 and 2,000 characters.", 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
    return jsonError("Choose your business before asking XiAV.", 400);
  }

  let supabase: SupabaseClient | null = null;
  let userId: string | null = null;

  try {
    if (isNativeBearerRequest) {
      if (bearerToken.length > 4096) {
        return jsonError("Your sign-in session is invalid. Sign in again.", 401);
      }

      const { url, publishableKey } = getSupabasePublicConfig();
      supabase = createSupabaseClient(url, publishableKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
        global: {
          headers: { Authorization: "Bearer " + bearerToken },
        },
      });

      const { data, error } = await supabase.auth.getUser(bearerToken);
      if (!error) userId = data.user?.id ?? null;
    } else {
      supabase = await createCookieClient();
      const { data, error } = await supabase.auth.getClaims();
      if (!error && typeof data?.claims?.sub === "string") {
        userId = data.claims.sub;
      }
    }

    if (!supabase || !userId) {
      return jsonError("Your XiAV session has expired. Sign in again.", 401);
    }

    const { data: membership, error: membershipError } = await supabase
      .from("organization_members")
      .select("organization_id,role")
      .eq("organization_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();

    if (membershipError || !membership) {
      return jsonError("You cannot open that business.", 403);
    }

    const { data: organization, error: organizationError } = await supabase
      .from("organizations")
      .select("id,name,slug,default_currency")
      .eq("id", workspaceId)
      .eq("is_archived", false)
      .maybeSingle();

    if (organizationError || !organization) {
      return jsonError("That business could not be opened. Please try again.", 403);
    }

    activeWorkspaceId = organization.id;

    // Meter AI work before invoking the provider. Marketing generation consumes
    // both the AI allowance and the separate marketing-draft allowance.
    const isMarketingDraftRequest = new URL(request.url).pathname === "/api/marketing/draft";
    const usageResult = await supabase.rpc("consume_xiav_agent_usage", {
      p_organization_id: organization.id,
      p_is_marketing: isMarketingDraftRequest,
    });
    const usage = usageResult.data as { allowed?: unknown; metric?: unknown } | null;
    if (usageResult.error) {
      console.error("[XiAV plan usage check failed]", usageResult.error.code ?? "UsageMeterError");
      return jsonError("XiAV could not check this business's plan allowance. Please try again.", 503);
    }
    if (!usage || usage.allowed !== true) {
      const marketingLimit = usage?.metric === "marketing_drafts";
      return jsonError(
        marketingLimit
          ? "This business has reached today's marketing-draft allowance. It refreshes at midnight East Africa Time."
          : "This business has reached today's XiAV AI allowance. It refreshes at midnight East Africa Time.",
        429,
      );
    }

    const locale = typeof body.locale === "string" ? parseLocale(body.locale) : await getRequestLocale();
    const result = await runXiAVAgent({
      supabase,
      workspace: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        currency: resolveCurrency(organization.default_currency),
      },
      prompt: message,
      userId,
      voiceMode,
      locale,
      abortSignal: request.signal,
    });

    await recordPlatformAIRequest({
      userId,
      workspaceId: organization.id,
      provider: result.model.startsWith("cloudflare/") ? "cloudflare" : resolveXiAVAIProvider(),
      model: result.model,
      latencyMs: Date.now() - requestStartedAt,
      succeeded: true,
      voiceMode,
      countryCode: request.headers.get("x-vercel-ip-country"),
    });

    return NextResponse.json(
      {
        ok: true,
        message: result.message,
        toolsUsed: result.toolsUsed,
        model: result.model,
        pendingApprovals: result.pendingApprovals,
        readOnly: result.pendingApprovals.length === 0,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";

    let provider = "groq";
    try {
      provider = resolveXiAVAIProvider();
    } catch {
      provider = "unsupported";
    }

    const model = provider === "groq"
      ? process.env.XIAV_AI_MODEL?.trim() || "openai/gpt-oss-120b"
      : process.env.AI_GATEWAY_MODEL?.trim() || "spacexai/grok-4.7";

    // Log only non-sensitive diagnostic fields. Never log prompts, business
    // records, access tokens, API keys, provider headers, or response bodies.
    const errorRecord = error && typeof error === "object"
      ? error as Record<string, unknown>
      : {};
    const cause = errorRecord.cause;
    const causeRecord = cause && typeof cause === "object"
      ? cause as Record<string, unknown>
      : {};
    const rawCauseCode = causeRecord.code ?? errorRecord.code;
    const causeCode = typeof rawCauseCode === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(rawCauseCode)
      ? rawCauseCode
      : undefined;

    console.error("[XiAV agent request failed]", {
      name: errorName,
      provider,
      model,
      statusCode: typeof errorRecord.statusCode === "number" ? errorRecord.statusCode : undefined,
      retryable: typeof errorRecord.isRetryable === "boolean" ? errorRecord.isRetryable : undefined,
      causeName: cause instanceof Error
        ? cause.name
        : typeof causeRecord.name === "string" ? causeRecord.name : undefined,
      causeCode,
    });

    if (userId && activeWorkspaceId) {
      const metricProvider: "groq" | "gateway" | "unknown" = provider === "groq" || provider === "gateway" ? provider : "unknown";
      await recordPlatformAIRequest({
        userId,
        workspaceId: activeWorkspaceId,
        provider: metricProvider,
        model,
        latencyMs: Date.now() - requestStartedAt,
        succeeded: false,
        failureCode: causeCode || errorName,
        voiceMode,
        countryCode: request.headers.get("x-vercel-ip-country"),
      });
    }

    await recordPlatformError({
      source: "ai",
      route: "/api/agent",
      errorName,
      errorCode: causeCode,
      statusCode: typeof errorRecord.statusCode === "number" ? errorRecord.statusCode : 503,
      userId,
    });

    const providerMessage = errorName === "GroqApiKeyNotConfigured"
      ? "XiAV's AI service is not connected yet. The account owner needs to finish the server-side AI setup before requests can be answered. No business records were changed."
      : "XiAV cannot answer right now. Please try again in a little while.";
    return jsonError(providerMessage, 503);
  }
}
