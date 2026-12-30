import { hasLocaleVoice, pickNaturalVoice, speechPlaybackOptions } from "./pick-voice";
import { toSpokenText } from "./to-spoken-text";
import type { Locale } from "../i18n/locales";
import { genderFromVoicePreference } from "./voice-preference";
import type { VoicePreference } from "../profile/prefs";

export type SpeakResult = {
  spoken: boolean;
  usedSunbird: boolean;
  fallbackNote: boolean;
};

let currentAudio: HTMLAudioElement | null = null;

export function stopXiavSpeech() {
  if (typeof window === "undefined") return;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

function loadBrowserVoices(synthesis: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const available = synthesis.getVoices();
  if (available.length > 0) return Promise.resolve(available);

  return new Promise((resolve) => {
    let settled = false;
    let timeoutId: number | undefined;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      synthesis.removeEventListener("voiceschanged", onVoicesChanged);
      resolve(synthesis.getVoices());
    };

    const onVoicesChanged = () => {
      if (synthesis.getVoices().length > 0) finish();
    };

    synthesis.addEventListener("voiceschanged", onVoicesChanged);
    timeoutId = window.setTimeout(finish, 1200);
    onVoicesChanged();
  });
}

async function speakInBrowserAndWait(text: string, locale: Locale, voicePreference?: VoicePreference): Promise<boolean> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;

  const synthesis = window.speechSynthesis;
  const voices = await loadBrowserVoices(synthesis);
  const options = speechPlaybackOptions(locale);
  const gender = voicePreference ? genderFromVoicePreference(voicePreference, locale) : null;
  const preferredVoice = pickNaturalVoice(voices, locale, gender);
  // Do not assign a voice from another language to an English reply.
  const voice = locale === "en" && preferredVoice && !preferredVoice.lang.toLowerCase().startsWith("en")
    ? null
    : preferredVoice;

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice?.lang || options.language;
    utterance.rate = options.rate;
    if (voice) utterance.voice = voice as SpeechSynthesisVoice;
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(false);
    synthesis.cancel();
    synthesis.speak(utterance);
  });
}

async function readVoicePreference(): Promise<VoicePreference> {
  try {
    const stored = window.localStorage.getItem("xiav_voice_preference");
    return stored ? JSON.parse(stored) as VoicePreference : {};
  } catch {
    return {};
  }
}

export function persistVoicePreference(prefs: VoicePreference) {
  try {
    window.localStorage.setItem("xiav_voice_preference", JSON.stringify(prefs));
  } catch {
    // Private mode can block storage. The saved profile still keeps the choice.
  }
}

export async function speakXiavText(text: string, locale: Locale): Promise<SpeakResult> {
  const spoken = toSpokenText(text);
  if (!spoken) return { spoken: false, usedSunbird: false, fallbackNote: false };

  stopXiavSpeech();
  const voicePreference = typeof window === "undefined" ? {} : await readVoicePreference();

  if (locale === "lg" || locale === "sw") {
    try {
      const response = await fetch("/api/speech/tts", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: spoken, locale }),
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        currentAudio = audio;
        await new Promise<void>((resolve, reject) => {
          audio.onended = () => {
            URL.revokeObjectURL(url);
            if (currentAudio === audio) currentAudio = null;
            resolve();
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            if (currentAudio === audio) currentAudio = null;
            reject(new Error("audio"));
          };
          void audio.play().catch(reject);
        });
        return { spoken: true, usedSunbird: true, fallbackNote: false };
      }
    } catch {
      // Fall through to the browser voice.
    }

    const browserSpoke = await speakInBrowserAndWait(spoken, locale, voicePreference);
    const voices = typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis.getVoices()
      : [];
    const missingLocalVoice = locale === "lg" || (locale === "sw" && !hasLocaleVoice(voices, "sw"));
    return { spoken: browserSpoke, usedSunbird: false, fallbackNote: missingLocalVoice || !browserSpoke };
  }

  return { spoken: await speakInBrowserAndWait(spoken, locale, voicePreference), usedSunbird: false, fallbackNote: false };
}

export async function sunbirdSpeechConfigured(): Promise<boolean> {
  try {
    const response = await fetch("/api/speech/tts", { method: "GET", credentials: "same-origin", cache: "no-store" });
    const payload = await response.json().catch(() => null) as { configured?: boolean } | null;
    return Boolean(response.ok && payload?.configured);
  } catch {
    return false;
  }
}

export async function transcribeRecordedSpeech(blob: Blob, locale: Locale): Promise<string | null> {
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("ogg") ? "speech.ogg" : "speech.webm");
  form.append("locale", locale);
  const response = await fetch("/api/speech/stt", {
    method: "POST",
    credentials: "same-origin",
    body: form,
  });
  const payload = await response.json().catch(() => null) as { ok?: boolean; text?: string } | null;
  if (!response.ok || !payload?.ok || !payload.text) return null;
  return payload.text;
}
