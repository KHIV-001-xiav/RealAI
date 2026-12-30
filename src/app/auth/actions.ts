"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { readPassword } from "@/lib/auth/password";
import { getRequestMessages } from "@/lib/i18n/server";
import { recordPlatformEvent } from "@/lib/platform/telemetry";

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

  const cookieStore = await cookies();
  const requestHeaders = await headers();
  await recordPlatformEvent({
    eventName: "login_completed",
    userId: data.user?.id ?? null,
    visitorId: cookieStore.get("xiav_visitor_id")?.value ?? null,
    countryCode: requestHeaders.get("x-vercel-ip-country"),
    route: "/login",
  });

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

  const cookieStore = await cookies();
  const requestHeaders = await headers();
  await recordPlatformEvent({
    eventName: "signup_started",
    visitorId: cookieStore.get("xiav_visitor_id")?.value ?? null,
    countryCode: requestHeaders.get("x-vercel-ip-country"),
    route: "/signup",
  });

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
      await supabase.from("profiles").upsert(
        { id: data.user.id, display_name: displayName || null },
        { onConflict: "id" },
      );
      const cookieStore = await cookies();
      const requestHeaders = await headers();
      await recordPlatformEvent({
        eventName: "signup_completed",
        userId: data.user.id,
        visitorId: cookieStore.get("xiav_visitor_id")?.value ?? null,
        countryCode: requestHeaders.get("x-vercel-ip-country"),
        route: "/signup",
      });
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