import { SPEECH_RATE } from "./to-spoken-text";
import type { Locale } from "../i18n/locales";

export type SpeechVoiceLike = {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
};

const PREFERRED_LANGS: Record<Locale, string[]> = {
  en: ["en-ug", "en-ke", "en-tz", "en-za", "en-gb", "en-us", "en"],
  sw: ["sw-ke", "sw-tz", "sw-ug", "sw"],
  lg: ["lg-ug", "lg"],
};

const NATURAL_HINTS = [
  "natural",
  "neural",
  "enhanced",
  "premium",
  "google",
  "samantha",
  "karen",
  "daniel",
  "moira",
  "tessa",
  "ravi",
];

function preferredLangs(locale: Locale = "en"): string[] {
  return PREFERRED_LANGS[locale] ?? PREFERRED_LANGS.en;
}

function langScore(lang: string, locale: Locale): number {
  const value = lang.toLowerCase().replace("_", "-");
  const preferred = preferredLangs(locale);
  const index = preferred.findIndex((item) => value === item || value.startsWith(item + "-") || value.startsWith(item));
  return index === -1 ? 0 : preferred.length - index;
}

function nameScore(name: string): number {
  const value = name.toLowerCase();
  return NATURAL_HINTS.reduce((score, hint) => score + (value.includes(hint) ? 2 : 0), 0);
}

export function speechLocaleTag(locale: Locale): string {
  if (locale === "sw") return "sw-KE";
  if (locale === "lg") return "lg-UG";
  return "en-UG";
}

function genderScore(name: string, gender?: "female" | "male" | null): number {
  if (!gender) return 0;
  const value = name.toLowerCase();
  const female = ["female", "woman", "samantha", "karen", "moira", "tessa", "victoria", "zira", "susan", "fiona", "emma", "amy"];
  const male = ["male", "daniel", "david", "alex", "fred", "tom", "george", "james", "thomas", "ravi", "brian"];
  const looksFemale = female.some((hint) => value.includes(hint));
  const looksMale = !looksFemale && male.some((hint) => value.includes(hint));
  if (gender === "female" && looksFemale) return 8;
  if (gender === "male" && looksMale) return 8;
  if (gender === "female" && looksMale) return -6;
  if (gender === "male" && looksFemale) return -6;
  return 0;
}

export function pickNaturalVoice<T extends SpeechVoiceLike>(
  voices: T[],
  locale: Locale = "en",
  gender?: "female" | "male" | null,
): T | null {
  if (!voices.length) return null;
  const ranked = [...voices].sort((left, right) => {
    const rightScore = langScore(right.lang, locale) * 10 + nameScore(right.name) + genderScore(right.name, gender) + (right.localService ? 1 : 0);
    const leftScore = langScore(left.lang, locale) * 10 + nameScore(left.name) + genderScore(left.name, gender) + (left.localService ? 1 : 0);
    return rightScore - leftScore;
  });
  const best = ranked[0] ?? null;
  if (!best) return null;
  if (locale !== "en" && langScore(best.lang, locale) === 0) {
    return locale === "lg" ? pickNaturalVoice(voices, "en", gender) : best;
  }
  return best;
}

export function hasLocaleVoice(voices: SpeechVoiceLike[], locale: Locale): boolean {
  if (locale === "en") return voices.length > 0;
  return voices.some((voice) => langScore(voice.lang, locale) > 0);
}

export function speechPlaybackOptions(locale: Locale = "en") {
  // en-UG is not installed on many Android TTS engines. Use a widely available
  // English voice by default, then prefer the actual installed voice language.
  const language = locale === "en" ? "en-US" : speechLocaleTag(locale);
  return { language, rate: SPEECH_RATE };
}

export function speechRecognitionLang(locale: Locale): string {
  return speechLocaleTag(locale);
}
