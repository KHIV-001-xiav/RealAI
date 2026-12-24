"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getDictionary } from "./dictionaries";
import { getRequestLocale } from "./server";
import {
  LOCALE_COOKIE,
  PUBLIC_LOCALE_COOKIE,
  parseLocale,
  type Locale,
} from "./locales";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

async function writeLocaleCookies(locale: Locale, publicPage: boolean) {
  const store = await cookies();
  const options = {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    sameSite: "lax" as const,
  };
  store.set(LOCALE_COOKIE, locale, options);
  if (publicPage) store.set(PUBLIC_LOCALE_COOKIE, locale, options);
}

export async function saveLocaleAction(input: {
  locale: string;
  publicPage?: boolean;
}): Promise<{ ok: boolean; message: string; locale: Locale }> {
  const locale = parseLocale(input.locale);
  const messages = getDictionary(locale);
  await writeLocaleCookies(locale, input.publicPage === true);

  if (!isSupabaseConfigured()) {
    return { ok: true, message: messages.language.saved, locale };
  }

  try {
    const supabase = await createClient();
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (error || typeof userId !== "string") {
      return { ok: true, message: messages.language.saved, locale };
    }

    const { error: profileError } = await supabase
      .from("profiles")
      .update({ preferred_locale: locale })
      .eq("id", userId);

    const { data: memberships } = await supabase
      .from("organization_members")
      .select("organization_id, role")
      .eq("user_id", userId);

    const writableIds = (memberships ?? [])
      .filter((row) => ["owner", "admin", "manager"].includes(row.role))
      .map((row) => row.organization_id);

    if (writableIds.length > 0) {
      await supabase
        .from("organizations")
        .update({ default_locale: locale })
        .in("id", writableIds);
    }

    if (profileError) {
      return { ok: true, message: messages.language.saveFailed, locale };
    }
    return { ok: true, message: messages.language.saved, locale };
  } catch {
    const fallback = getDictionary(await getRequestLocale());
    return { ok: true, message: fallback.language.saveFailed, locale };
  }
}
