"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { readPassword } from "@/lib/auth/password";
import { getRequestMessages } from "@/lib/i18n/server";

export type AuthActionState = {
  error: string | null;
  message: string | null;
};

const emptyState: AuthActionState = { error: null, message: null };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function ensureProfileExists(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: { id: string; user_metadata?: Record<string, unknown> | null },
): Promise<void> {
  const { data: existingProfile, error: lookupError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (lookupError) {
    console.error("[XiAV auth] profile lookup failed:", lookupError.code ?? "unknown");
    return;
  }

  // Do not overwrite an existing profile or erase a name/preferences during login.
  if (existingProfile) return;

  const metadata = user.user_metadata ?? {};
  const nameValue = [metadata.display_name, metadata.full_name, metadata.name].find(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
  const displayName = typeof nameValue === "string" ? nameValue.trim().slice(0, 80) : null;

  const { error: insertError } = await supabase
    .from("profiles")
    .insert({ id: user.id, display_name: displayName });

  // A concurrent sign-in may have created the same profile after our lookup.
  if (insertError && insertError.code !== "23505") {
    console.error("[XiAV auth] profile creation failed:", insertError.code ?? "unknown");
  }
}

export async function signInAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { messages } = await getRequestMessages();
  if (!isSupabaseConfigured()) {
    return {
      ...emptyState,
      error: messages.auth.notConfigured,
    };
  }

  const email = readText(formData, "email").toLowerCase();
  const password = readPassword(formData);

  if (!email || !password) {
    return { ...emptyState, error: messages.auth.needEmailPassword };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return {
      ...emptyState,
      error: messages.auth.signInFailed,
    };
  }

  if (data.user) {
    await ensureProfileExists(supabase, data.user);
  }

  redirect("/dashboard");
}

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { messages } = await getRequestMessages();
  if (!isSupabaseConfigured()) {
    return {
      ...emptyState,
      error: messages.auth.notConfigured,
    };
  }

  const displayName = readText(formData, "name");
  const email = readText(formData, "email").toLowerCase();
  // Passwords must be preserved exactly as entered. Trimming them here would
  // make sign-up inconsistent with sign-in.
  const password = readPassword(formData);

  if (!email || !password) {
    return { ...emptyState, error: messages.auth.needEmailCreate };
  }

  if (displayName.length > 80) {
    return { ...emptyState, error: messages.auth.nameTooLong };
  }

  if (password.length < 8) {
    return { ...emptyState, error: messages.auth.passwordShort };
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: siteUrl + "/auth/callback?next=/dashboard",
      data: displayName ? { display_name: displayName } : {},
    },
  });

  if (error) {
    return {
      ...emptyState,
      error: messages.auth.signUpFailed,
    };
  }

  if (data.session) {
    if (data.user) {
      await ensureProfileExists(supabase, data.user);
    }
    redirect("/dashboard");
  }

  return {
    ...emptyState,
    message: messages.auth.confirmEmail,
  };
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  redirect("/");
}
