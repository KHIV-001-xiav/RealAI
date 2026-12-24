export type XiAVAIProvider = "groq" | "gateway";

/**
 * Groq is the documented low-cost default. Gateway remains available when
 * XIAV_AI_PROVIDER=gateway is set explicitly.
 */
export function resolveXiAVAIProvider(
  value: string | undefined = process.env.XIAV_AI_PROVIDER,
): XiAVAIProvider {
  const provider = value?.trim().toLowerCase() || "groq";
  if (provider !== "gateway" && provider !== "groq") {
    throw new Error("UnsupportedXiAVAIProvider");
  }
  return provider;
}
