export type VoicePaymentEnvironment = "sandbox" | "live";

export function resolveVoicePaymentEnvironment(
  prompt: string,
  requested?: VoicePaymentEnvironment,
): { ok: true; environment: VoicePaymentEnvironment } | { ok: false; message: string } {
  const text = prompt.trim().toLowerCase();
  const asksToCreateLink = /\b(create|make|prepare|generate|request|use|switch)\b/i.test(text);
  const mentionsLiveMode =
    /\b(?:live|real|production)\s+(?:(?:pesapal)\s+)?(?:payment|checkout)(?:\s+link)?\b/i.test(text) ||
    /\b(?:payment|checkout|pesapal)(?:\s+link)?\s+(?:in|using)\s+(?:live|real|production)(?:\s+mode)?\b/i.test(text) ||
    /\b(?:use|switch\s+to)\s+(?:live|real|production)(?:\s+payment)?\s+mode\b/i.test(text);
  const explicitlyRequestsLive = asksToCreateLink && mentionsLiveMode;

  if (requested === "live" && !explicitlyRequestsLive) {
    return {
      ok: false,
      message: "Live checkout needs an explicit live-payment instruction. Ask for a sandbox link or clearly say you want a live payment link.",
    };
  }

  return { ok: true, environment: explicitlyRequestsLive ? "live" : "sandbox" };
}
