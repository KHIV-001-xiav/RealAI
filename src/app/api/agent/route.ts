import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createCookieClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/supabase/env";
import { resolveXiAVAIProvider } from "@/lib/ai/provider";
import { runXiAVAgent } from "@/lib/ai/xiav-agent";

export const runtime = "nodejs";
export const maxDuration = 30;

type AgentRequestBody = {
  message?: unknown;
  workspaceId?: unknown;
};

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { ok: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return jsonError("XiAV is not connected to its business database.", 503);
  }

  const authorization = request.headers.get("authorization");
  const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  const isNativeBearerRequest = bearerToken.length > 0;

  // Browser requests must be same-origin. Native clients use a verified
  // Supabase access token instead of relying on browser cookies.
  if (!isNativeBearerRequest) {
    const origin = request.headers.get("origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return jsonError("This request could not be verified. Refresh XiAV and try again.", 403);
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
      return jsonError("This request is too large. Keep it under 2,000 characters.", 413);
    }
    body = JSON.parse(rawBody) as AgentRequestBody;
  } catch {
    return jsonError("Send your request as valid JSON.", 400);
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";

  if (!message || message.length > 2000) {
    return jsonError("Enter a request between 1 and 2,000 characters.", 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceId)) {
    return jsonError("Choose a valid business workspace before asking XiAV.", 400);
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
      return jsonError("You do not have access to that business workspace.", 403);
    }

    const { data: organization, error: organizationError } = await supabase
      .from("organizations")
      .select("id,name,slug,default_currency")
      .eq("id", workspaceId)
      .eq("is_archived", false)
      .maybeSingle();

    if (organizationError || !organization) {
      return jsonError("That business workspace could not be loaded.", 403);
    }

    const result = await runXiAVAgent({
      supabase,
      workspace: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        currency: organization.default_currency || "UGX",
      },
      prompt: message,
      userId,
      abortSignal: request.signal,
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
    // Do not log prompts, business records, access tokens, or provider headers.
    console.error("[XiAV agent request failed]", errorName);

    let provider = "groq";
    try {
      provider = resolveXiAVAIProvider();
    } catch {
      provider = "unsupported";
    }
    const providerMessage = provider === "unsupported" || errorName === "UnsupportedXiAVAIProvider"
      ? "XiAV's AI provider setting is not supported. Set XIAV_AI_PROVIDER to groq or gateway, then redeploy."
      : provider === "groq" && errorName === "GroqApiKeyNotConfigured"
        ? "XiAV is prepared to use Groq, but its server-side GROQ_API_KEY has not been added in Vercel yet. Add the key under Project Settings → Environment Variables, then redeploy. Never put the key in this chat or in mobile code."
        : provider === "gateway" && errorName === "GatewayInternalServerError"
          ? "XiAV's Vercel AI Gateway needs a valid payment method before it can use the free AI Gateway credits. No business records were changed."
          : "XiAV could not reach its AI reasoning service. Check the selected provider configuration and try again.";

    return jsonError(providerMessage, 503);
  }
}
