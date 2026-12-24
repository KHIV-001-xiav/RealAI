"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getRequestMessages } from "@/lib/i18n/server";
import {
  canEditShopBrand,
  parseAccent,
  parseBusinessType,
  parseFavouriteApps,
  parseNotificationPrefs,
  parseTextSize,
  parseVoicePreference,
  isPublicStorageUrl,
  type Accent,
  type BusinessType,
  type NotificationPrefs,
  type TextSize,
  type VoicePreference,
} from "@/lib/profile/prefs";

type ActionResult = { ok: boolean; message: string };

async function requireUser() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") return null;
  return { supabase, userId };
}

function refreshProfile() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/settings");
}

export async function saveDisplayNameAction(name: string): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const displayName = name.trim().slice(0, 80);
  if (displayName.length < 1) return { ok: false, message: messages.profile.nameNeeded };
  const { error } = await auth.supabase.from("profiles").update({ display_name: displayName }).eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveAvatarUrlAction(avatarUrl: string | null): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  if (avatarUrl && !isPublicStorageUrl(avatarUrl, "avatars")) {
    return { ok: false, message: messages.profile.photoFailed };
  }
  const { error } = await auth.supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.photoFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveShopBrandAction(input: {
  organizationId: string;
  logoUrl?: string | null;
  businessType?: string | null;
}): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const { data: membership } = await auth.supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organizationId)
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (!canEditShopBrand(membership?.role)) {
    return { ok: false, message: messages.profile.logoDenied };
  }
  const patch: { logo_url?: string | null; business_type?: BusinessType | null } = {};
  if ("logoUrl" in input) {
    if (input.logoUrl && !isPublicStorageUrl(input.logoUrl, "shop-logos")) {
      return { ok: false, message: messages.profile.photoFailed };
    }
    patch.logo_url = input.logoUrl ?? null;
  }
  if ("businessType" in input) patch.business_type = parseBusinessType(input.businessType);
  const { error } = await auth.supabase.from("organizations").update(patch).eq("id", input.organizationId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveFavouriteAppsAction(apps: string[]): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const favourite_apps = parseFavouriteApps(apps);
  const { error } = await auth.supabase.from("profiles").update({ favourite_apps }).eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveVoicePreferenceAction(prefs: VoicePreference): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const voice_preference = parseVoicePreference(prefs);
  const { error } = await auth.supabase.from("profiles").update({ voice_preference }).eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveAppearanceAction(input: { accent?: string; textSize?: string }): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const patch: { accent?: Accent; text_size?: TextSize } = {};
  if (input.accent) patch.accent = parseAccent(input.accent);
  if (input.textSize) patch.text_size = parseTextSize(input.textSize);
  const { error } = await auth.supabase.from("profiles").update(patch).eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function saveNotificationPrefsAction(prefs: NotificationPrefs): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const notification_prefs = parseNotificationPrefs(prefs);
  const { error } = await auth.supabase.from("profiles").update({ notification_prefs }).eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}

export async function dismissPersonalisationCardAction(): Promise<ActionResult> {
  const { messages } = await getRequestMessages();
  const auth = await requireUser();
  if (!auth) return { ok: false, message: messages.errors.signIn };
  const { error } = await auth.supabase
    .from("profiles")
    .update({ personalisation_card_dismissed: true })
    .eq("id", auth.userId);
  if (error) return { ok: false, message: messages.profile.saveFailed };
  refreshProfile();
  return { ok: true, message: messages.profile.saved };
}
