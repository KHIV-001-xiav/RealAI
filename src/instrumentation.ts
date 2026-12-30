import type { Instrumentation } from "next";
import { recordPlatformError, normalizePlatformRoute } from "@/lib/platform/telemetry";

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const errorRecord = error && typeof error === "object"
    ? error as Record<string, unknown>
    : {};
  const errorName = error instanceof Error ? error.name : "UnknownServerError";
  const digest = typeof errorRecord.digest === "string"
    ? errorRecord.digest.slice(0, 100)
    : null;

  // Route templates are stored, not the full URL or query string.
  await recordPlatformError({
    source: "server",
    route: normalizePlatformRoute(context.routePath || new URL(request.url).pathname),
    errorName,
    errorCode: digest,
  });
};
