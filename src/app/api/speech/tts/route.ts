import { NextResponse, type NextRequest } from "next/server";
import { parseLocale } from "@/lib/i18n/locales";
import { isSameOriginRequest, requireSpeechUser } from "@/lib/speech/auth-user";
import {
  allowSunbirdRequest,
  cleanSpeechText,
  isSunbirdConfigured,
  SUNBIRD_TEXT_CAP,
  sunbirdLanguageForLocale,
  synthesizeSunbirdSpeech,
} from "@/lib/speech/sunbird";
import { parseVoicePreference } from "@/lib/profile/prefs";
import { sunbirdVoiceForPreference } from "@/lib/speech/voice-preference";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 30;

function jsonError(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const auth = await requireSpeechUser();
  if (!auth.ok) return jsonError(auth.error, auth.status);
  return NextResponse.json(
    { ok: true, configured: isSunbirdConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return jsonError("Please refresh XiAV and try again.", 403);
  }

  const auth = await requireSpeechUser();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  if (!allowSunbirdRequest(auth.userId)) {
    return jsonError("Please wait a moment before asking XiAV to speak again.", 429);
  }

  let body: { text?: unknown; locale?: unknown };
  try {
    body = await request.json() as { text?: unknown; locale?: unknown };
  } catch {
    return jsonError("XiAV could not read that speech request.", 400);
  }

  const locale = parseLocale(body.locale);
  const text = typeof body.text === "string" ? cleanSpeechText(body.text) : "";
  if (!text) return jsonError("There is nothing to speak.", 400);
  if (text.length > SUNBIRD_TEXT_CAP) return jsonError("That speech request is too long.", 413);

  if (!isSunbirdConfigured()) {
    return NextResponse.json(
      { ok: false, fallback: true, error: "Sunbird speech is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let voice: string | undefined;
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("profiles")
      .select("voice_preference")
      .eq("id", auth.userId)
      .maybeSingle();
    const language = sunbirdLanguageForLocale(locale);
    if (language) {
      voice = sunbirdVoiceForPreference(language, parseVoicePreference(data?.voice_preference));
    }
  } catch {
    voice = undefined;
  }

  const result = await synthesizeSunbirdSpeech({ text, locale, voice });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, fallback: true, error: "XiAV could not speak just now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return new NextResponse(Buffer.from(result.bytes), {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Cache-Control": "no-store",
    },
  });
}
