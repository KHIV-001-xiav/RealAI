import { en, type Messages } from "./en";
import { lg } from "./lg";
import { sw } from "./sw";
import type { Locale } from "../locales";

export type { Messages };

const DICTIONARIES: Record<Locale, Messages> = { en, lg, sw };

export function getDictionary(locale: Locale): Messages {
  return DICTIONARIES[locale] ?? en;
}
