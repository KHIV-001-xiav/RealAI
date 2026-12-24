import { toSpokenText } from "./to-spoken-text";
import type { Locale } from "../i18n/locales";

export const SUNBIRD_TTS_URL = "https://api.sunbird.ai/tasks/audio/speech";
export const SUNBIRD_STT_URL = "https://api.sunbird.ai/tasks/audio/transcriptions";
export const SUNBIRD_TEXT_CAP = 2000;
export const SUNBIRD_AUDIO_CAP_BYTES = 8 * 1024 * 1024;
export const SUNBIRD_RATE_LIMIT = 20;
export const SUNBIRD_RATE_WINDOW_MS = 60_000;
export const SUNBIRD_CACHE_TTL_MS = 25 * 60_000;

export type SunbirdSpeechLanguage = "lug" | "swa";

type CacheEntry = {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
};

const phraseCache = new Map<string, CacheEntry>();
const rateBuckets = new Map<string, number[]>();

export function sunbirdApiKey(): string {
  return process.env.SUNBIRD_API_KEY?.trim() ?? "";
}

export function isSunbirdConfigured(): boolean {
  return sunbirdApiKey().length > 0;
}

export function sunbirdLanguageForLocale(locale: Locale): SunbirdSpeechLanguage | null {
  if (locale === "lg") return "lug";
  if (locale === "sw") return "swa";
  return null;
}

export function sunbirdVoiceForLanguage(language: SunbirdSpeechLanguage): string {
  return language === "swa" ? "Rehema" : "Namuli";
}

export function cleanSpeechText(text: string): string {
  return toSpokenText(text).slice(0, SUNBIRD_TEXT_CAP);
}

export function resetSunbirdTestState() {
  phraseCache.clear();
  rateBuckets.clear();
}

export function allowSunbirdRequest(userId: string, now = Date.now()): boolean {
  const recent = (rateBuckets.get(userId) ?? []).filter((stamp) => now - stamp < SUNBIRD_RATE_WINDOW_MS);
  if (recent.length >= SUNBIRD_RATE_LIMIT) {
    rateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  return true;
}

function cacheKey(language: SunbirdSpeechLanguage, voice: string, text: string): string {
  return language + "|" + voice + "|" + text;
}

export function readCachedSpeech(language: SunbirdSpeechLanguage, voice: string, text: string, now = Date.now()): CacheEntry | null {
  const key = cacheKey(language, voice, text);
  const entry = phraseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    phraseCache.delete(key);
    return null;
  }
  return entry;
}

export function writeCachedSpeech(
  language: SunbirdSpeechLanguage,
  voice: string,
  text: string,
  bytes: Uint8Array,
  contentType: string,
  now = Date.now(),
) {
  phraseCache.set(cacheKey(language, voice, text), {
    bytes,
    contentType,
    expiresAt: now + SUNBIRD_CACHE_TTL_MS,
  });
}

type FetchLike = typeof fetch;

export async function synthesizeSunbirdSpeech(input: {
  text: string;
  locale: Locale;
  voice?: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true; bytes: Uint8Array; contentType: string } | { ok: false; reason: string }> {
  const language = sunbirdLanguageForLocale(input.locale);
  if (!language) return { ok: false, reason: "unsupported" };
  const key = sunbirdApiKey();
  if (!key) return { ok: false, reason: "missing_key" };

  const text = cleanSpeechText(input.text);
  if (!text) return { ok: false, reason: "empty" };

  const voice = input.voice?.trim() || sunbirdVoiceForLanguage(language);
  const cached = readCachedSpeech(language, voice, text);
  if (cached) return { ok: true, bytes: cached.bytes, contentType: cached.contentType };

  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(SUNBIRD_TTS_URL, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        text,
        language,
        voice,
        response_mode: "url",
      }),
    });
    if (!response.ok) return { ok: false, reason: "tts_failed" };
    const payload = await response.json().catch(() => null) as { audio_url?: unknown } | null;
    const audioUrl = typeof payload?.audio_url === "string" ? payload.audio_url : "";
    if (!audioUrl.startsWith("https://")) return { ok: false, reason: "tts_failed" };

    const audioResponse = await fetchImpl(audioUrl);
    if (!audioResponse.ok) return { ok: false, reason: "tts_failed" };
    const buffer = new Uint8Array(await audioResponse.arrayBuffer());
    if (!buffer.byteLength) return { ok: false, reason: "tts_failed" };
    const contentType = audioResponse.headers.get("content-type") || "audio/wav";
    writeCachedSpeech(language, voice, text, buffer, contentType);
    return { ok: true, bytes: buffer, contentType };
  } catch {
    return { ok: false, reason: "tts_failed" };
  }
}

export async function transcribeSunbirdSpeech(input: {
  audio: Blob;
  filename: string;
  locale: Locale;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const language = sunbirdLanguageForLocale(input.locale);
  if (!language) return { ok: false, reason: "unsupported" };
  const key = sunbirdApiKey();
  if (!key) return { ok: false, reason: "missing_key" };
  if (!input.audio || input.audio.size <= 0) return { ok: false, reason: "empty" };
  if (input.audio.size > SUNBIRD_AUDIO_CAP_BYTES) return { ok: false, reason: "too_large" };

  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const form = new FormData();
    form.append("audio", input.audio, input.filename || "speech.webm");
    form.append("language", language);
    const response = await fetchImpl(SUNBIRD_STT_URL, {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body: form,
    });
    if (!response.ok) return { ok: false, reason: "stt_failed" };
    const payload = await response.json().catch(() => null) as { audio_transcription?: unknown } | null;
    const text = typeof payload?.audio_transcription === "string" ? payload.audio_transcription.trim() : "";
    if (!text) return { ok: false, reason: "stt_failed" };
    return { ok: true, text };
  } catch {
    return { ok: false, reason: "stt_failed" };
  }
}
