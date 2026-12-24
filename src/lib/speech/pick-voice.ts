import { SPEECH_LANGUAGE, SPEECH_RATE } from "./to-spoken-text";

export type SpeechVoiceLike = {
  name: string;
  lang: string;
  default?: boolean;
  localService?: boolean;
};

const PREFERRED_LANGS = ["en-ug", "en-ke", "en-tz", "en-za", "en-gb", "en-us", "en"];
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

function langScore(lang: string): number {
  const value = lang.toLowerCase().replace("_", "-");
  const index = PREFERRED_LANGS.findIndex((item) => value === item || value.startsWith(item + "-") || value.startsWith(item));
  return index === -1 ? 0 : PREFERRED_LANGS.length - index;
}

function nameScore(name: string): number {
  const value = name.toLowerCase();
  return NATURAL_HINTS.reduce((score, hint) => score + (value.includes(hint) ? 2 : 0), 0);
}

export function pickNaturalVoice<T extends SpeechVoiceLike>(voices: T[]): T | null {
  if (!voices.length) return null;
  const ranked = [...voices].sort((left, right) => {
    const rightScore = langScore(right.lang) * 10 + nameScore(right.name) + (right.localService ? 1 : 0);
    const leftScore = langScore(left.lang) * 10 + nameScore(left.name) + (left.localService ? 1 : 0);
    return rightScore - leftScore;
  });
  return ranked[0] ?? null;
}

export function speechPlaybackOptions() {
  return { language: SPEECH_LANGUAGE, rate: SPEECH_RATE };
}
