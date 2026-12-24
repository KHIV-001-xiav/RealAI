export const LOCALES = ["en", "lg", "sw"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "xiav_locale";
export const PUBLIC_LOCALE_COOKIE = "xiav_public_locale";
export const LOCALE_STORAGE_KEY = "xiav_locale";

export const LOCALE_NATIVE_NAMES: Record<Locale, string> = {
  en: "English",
  lg: "Luganda",
  sw: "Kiswahili",
};

export const LOCALE_ENGLISH_HINTS: Record<Locale, string> = {
  en: "English",
  lg: "Luganda",
  sw: "Kiswahili - Swahili",
};

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "lg" || value === "sw";
}

export function parseLocale(value: unknown): Locale {
  if (typeof value !== "string") return DEFAULT_LOCALE;
  const normalized = value.trim().toLowerCase();
  if (normalized === "lg" || normalized === "luganda") return "lg";
  if (normalized === "sw" || normalized === "swahili" || normalized === "kiswahili") return "sw";
  if (normalized === "en" || normalized === "english") return "en";
  return DEFAULT_LOCALE;
}

export function localeNativeName(locale: Locale): string {
  return LOCALE_NATIVE_NAMES[locale];
}

export function marketingLanguageForLocale(locale: Locale): "English" | "Luganda" | "Swahili" {
  if (locale === "lg") return "Luganda";
  if (locale === "sw") return "Swahili";
  return "English";
}

export function htmlLang(locale: Locale): string {
  if (locale === "lg") return "lg";
  if (locale === "sw") return "sw";
  return "en";
}
