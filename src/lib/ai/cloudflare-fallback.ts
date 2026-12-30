type CloudflareFallbackOptions = {
  accountId?: string;
  apiToken?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  onFallback?: (primaryStatus: number) => void;
};

const FALLBACK_STATUSES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_CLOUDFLARE_MODEL = "@cf/zai-org/glm-4.7-flash";

/**
 * Keeps Groq as the primary OpenAI-compatible endpoint and retries transient
 * provider failures through Cloudflare Workers AI when both credentials exist.
 * The fallback request uses the same messages/tools but replaces the model id.
 */
export function createCloudflareFallbackFetch(
  options: CloudflareFallbackOptions,
): typeof fetch {
  const fetchImpl = options.fetchImpl ?? fetch;
  const accountId = options.accountId?.trim();
  const apiToken = options.apiToken?.trim();
  const model = options.model?.trim() || DEFAULT_CLOUDFLARE_MODEL;
  const fallbackConfigured = Boolean(accountId && apiToken);

  return async (input, init) => {
    const originalRequest = new Request(input, init);
    let primaryResponse: Response;

    try {
      primaryResponse = await fetchImpl(originalRequest.clone());
    } catch (error) {
      if (originalRequest.signal.aborted || !fallbackConfigured) throw error;
      return sendFallback(originalRequest, 0, error);
    }

    if (!FALLBACK_STATUSES.has(primaryResponse.status) || !fallbackConfigured) {
      return primaryResponse;
    }

    return sendFallback(originalRequest, primaryResponse.status);
  };

  async function sendFallback(
    originalRequest: Request,
    primaryStatus: number,
    primaryError?: unknown,
  ): Promise<Response> {
    if (!accountId || !apiToken) {
      if (primaryError) throw primaryError;
      return new Response(null, { status: primaryStatus || 503 });
    }

    try {
      const contentType = originalRequest.headers.get("content-type") ?? "";
      if (!contentType.toLowerCase().includes("application/json")) {
        if (primaryError) throw primaryError;
        return new Response(null, { status: primaryStatus });
      }

      const rawBody = await originalRequest.clone().text();
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        if (primaryError) throw primaryError;
        return new Response(null, { status: primaryStatus });
      }

      const payload = { ...(parsed as Record<string, unknown>), model };
      const headers = new Headers(originalRequest.headers);
      headers.set("authorization", `Bearer ${apiToken}`);
      headers.set("content-type", "application/json");
      headers.delete("content-length");
      headers.delete("host");

      const fallbackUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
      const response = await fetchImpl(fallbackUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: originalRequest.signal,
      });

      if (response.ok) {
        options.onFallback?.(primaryStatus);
      } else {
        console.warn("[XiAV Cloudflare AI fallback failed]", {
          statusCode: response.status,
          primaryStatus,
        });
      }

      return response;
    } catch (fallbackError) {
      console.error("[XiAV Cloudflare AI fallback error]", {
        name: fallbackError instanceof Error ? fallbackError.name : "UnknownError",
        primaryStatus,
      });
      if (primaryError) throw primaryError;
      return new Response(null, { status: primaryStatus });
    }
  }
}
