"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export type AuthActionState = {
  error: string | null;
  message: string | null;
};

const emptyState: AuthActionState = { error: null, message: null };

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function signInAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) {
    return {
      ...emptyState,
      error: "Authentication is not configured yet. Add the Supabase environment variables.",
    };
  }

  const email = readText(formData, "email").toLowerCase();
  const passwordValue = formData.get("password");
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (!email || !password) {
    return { ...emptyState, error: "Enter both your email and password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return {
      ...emptyState,
      error: "We could not sign you in. Check your email and password, then try again.",
    };
  }

  redirect("/dashboard");
}

export async function signUpAction(
  _previousState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  if (!isSupabaseConfigured()) {
    return {
      ...emptyState,
      error: "Authentication is not configured yet. Add the Supabase environment variables.",
    };
  }

  const displayName = readText(formData, "name");
  const email = readText(formData, "email").toLowerCase();
  const passwordValue = formData.get("password");
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (!email || !password) {
    return { ...emptyState, error: "Enter your email and create a password." };
  }

  if (displayName.length > 80) {
    return { ...emptyState, error: "Keep your name under 80 characters." };
  }

  if (password.length < 8) {
    return { ...emptyState, error: "Use a password with at least 8 characters." };
  }

  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const deploymentHost = process.env.VERCEL_URL?.trim();
  const siteUrl = (
    configuredSiteUrl ||
    (deploymentHost ? `https://${deploymentHost}` : "http://localhost:3000")
  ).replace(/\/+$/, "");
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
      error: "We could not create your account. Check your details and try again.",
    };
  }

  if (data.session) {
    if (data.user) {
      await supabase.from("profiles").upsert(
        { id: data.user.id, display_name: displayName || null },
        { onConflict: "id" },
      );
    }
    redirect("/dashboard");
  }

  return {
    ...emptyState,
    message: "Your account request is ready. Check your email for the confirmation link, then return here to sign in.",
  };
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }

  redirect("/");
}