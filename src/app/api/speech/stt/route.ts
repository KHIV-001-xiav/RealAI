import { NextResponse, type NextRequest } from "next/server";
import { parseLocale } from "@/lib/i18n/locales";
import { isSameOriginRequest, requireSpeechUser } from "@/lib/speech/auth-user";
import {
  allowSunbirdRequest,
  isSunbirdConfigured,
  SUNBIRD_AUDIO_CAP_BYTES,
  transcribeSunbirdSpeech,
} from "@/lib/speech/sunbird";

export const runtime = "nodejs";
export const maxDuration = 30;

function jsonError(message: string, status: number) {
  return NextResponse.json({ ok: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return jsonError("Please refresh XiAV and try again.", 403);
  }

  const auth = await requireSpeechUser();
  if (!auth.ok) return jsonError(auth.error, auth.status);

  if (!allowSunbirdRequest(auth.userId)) {
    return jsonError("Please wait a moment before speaking again.", 429);
  }

  if (!isSunbirdConfigured()) {
    return NextResponse.json(
      { ok: false, fallback: true, error: "Sunbird speech is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("XiAV could not read that recording.", 400);
  }

  const locale = parseLocale(form.get("locale"));
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) return jsonError("Please record your voice and try again.", 400);
  if (audio.size > SUNBIRD_AUDIO_CAP_BYTES) return jsonError("That recording is too long. Please say a shorter request.", 413);

  const filename = audio instanceof File && audio.name ? audio.name : "speech.webm";
  const result = await transcribeSunbirdSpeech({ audio, filename, locale });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, fallback: true, error: "XiAV could not hear that just now. You can type instead." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, text: result.text },
    { headers: { "Cache-Control": "no-store" } },
  );
}
