import type { Locale } from "../i18n/locales";
import { LUGANDA_SPEAKERS, parseVoicePreference, type VoicePreference } from "../profile/prefs";
type SunbirdSpeechLanguage = "lug" | "swa";

export type SpeechGender = "female" | "male";

const FEMALE_HINTS = ["female", "woman", "samantha", "karen", "moira", "tessa", "victoria", "zira", "susan", "linda", "heather", "fiona", "serena", "salli", "joanna", "kendra", "kimberly", "ivy", "emma", "amy", "nicole"];
const MALE_HINTS = ["male", "man", "daniel", "david", "alex", "fred", "tom", "george", "james", "thomas", "ravi", "brian", "russell", "justin", "matthew", "joey"];

export function genderFromVoicePreference(prefs: VoicePreference, locale: Locale): SpeechGender | null {
  if (locale === "en") return prefs.en ?? null;
  if (locale === "sw") return prefs.sw ?? null;
  if (locale === "lg" && prefs.lg) {
    const speaker = LUGANDA_SPEAKERS.find((item) => item.name === prefs.lg);
    return speaker?.gender ?? null;
  }
  return null;
}

export function sunbirdVoiceForPreference(
  language: SunbirdSpeechLanguage,
  prefs: VoicePreference,
): string {
  if (language === "lug") {
    const chosen = prefs.lg?.trim();
    if (chosen && LUGANDA_SPEAKERS.some((item) => item.name === chosen)) return chosen;
    return "Namuli";
  }
  return prefs.sw === "male" ? "Salim" : "Rehema";
}

export function voiceLooksLikeGender(name: string, gender: SpeechGender): boolean {
  const value = name.toLowerCase();
  const hints = gender === "female" ? FEMALE_HINTS : MALE_HINTS;
  return hints.some((hint) => value.includes(hint));
}

export function parseStoredVoicePreference(value: unknown): VoicePreference {
  return parseVoicePreference(value);
}
