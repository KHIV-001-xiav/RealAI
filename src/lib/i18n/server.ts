import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getDictionary, type Messages } from "./dictionaries";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  PUBLIC_LOCALE_COOKIE,
  parseLocale,
  type Locale,
} from "./locales";

export async function readLocaleCookie(): Promise<Locale | null> {
  const store = await cookies();
  const value = store.get(LOCALE_COOKIE)?.value;
  return value ? parseLocale(value) : null;
}

export async function readPublicLocaleCookie(): Promise<Locale | null> {
  const store = await cookies();
  const value = store.get(PUBLIC_LOCALE_COOKIE)?.value;
  return value ? parseLocale(value) : null;
}

async function readProfileLocale(): Promise<Locale | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createClient();
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (error || typeof userId !== "string") return null;
    const { data, error: profileError } = await supabase
      .from("profiles")
      .select("preferred_locale")
      .eq("id", userId)
      .maybeSingle();
    if (profileError || !data) return null;
    const locale = (data as { preferred_locale?: string | null }).preferred_locale;
    return locale ? parseLocale(locale) : null;
  } catch {
    return null;
  }
}

export async function getRequestLocale(): Promise<Locale> {
  const cookieLocale = await readLocaleCookie();
  if (cookieLocale) return cookieLocale;
  const profileLocale = await readProfileLocale();
  return profileLocale ?? DEFAULT_LOCALE;
}

export async function getPublicPageLocale(shopLocale?: string | null): Promise<Locale> {
  const visitor = await readPublicLocaleCookie();
  if (visitor) return visitor;
  if (shopLocale) return parseLocale(shopLocale);
  const cookieLocale = await readLocaleCookie();
  return cookieLocale ?? DEFAULT_LOCALE;
}

export async function getRequestMessages(): Promise<{ locale: Locale; messages: Messages }> {
  const locale = await getRequestLocale();
  return { locale, messages: getDictionary(locale) };
}

export async function getPublicPageMessages(shopLocale?: string | null): Promise<{ locale: Locale; messages: Messages }> {
  const locale = await getPublicPageLocale(shopLocale);
  return { locale, messages: getDictionary(locale) };
}
