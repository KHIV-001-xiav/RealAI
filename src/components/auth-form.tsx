"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  signInAction,
  signUpAction,
  type AuthActionState,
} from "@/app/auth/actions";
import { useI18n } from "@/components/i18n-provider";
import { createClient as createBrowserSupabaseClient } from "@/lib/supabase/client";

const initialState: AuthActionState = { error: null, message: null };

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { t } = useI18n();
  const action = mode === "login" ? signInAction : signUpAction;
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(
    action,
    initialState,
  );
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const isLogin = mode === "login";

  async function handleGoogleSignIn() {
    setGooglePending(true);
    setGoogleError(null);

    try {
      if (!isLogin) {
        void fetch("/api/platform-events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventName: "signup_started", route: "/signup" }),
          credentials: "same-origin",
          keepalive: true,
        }).catch(() => undefined);
      }
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
          queryParams: { prompt: "select_account" },
        },
      });

      if (error) {
        setGoogleError(t("auth.googleSignInFailed"));
        setGooglePending(false);
      }
    } catch {
      setGoogleError(t("auth.googleSignInFailed"));
      setGooglePending(false);
    }
  }

  return (
    <form
      action={formAction}
      className="auth-form"
      onSubmit={() => {
        if (!isLogin) {
          void fetch("/api/platform-events", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ eventName: "signup_started", route: "/signup" }),
            credentials: "same-origin",
            keepalive: true,
          }).catch(() => undefined);
        }
      }}
    >
      <button
        type="button"
        className="button button-secondary button-full"
        onClick={() => void handleGoogleSignIn()}
        disabled={googlePending || pending}
      >
        <span className="google-mark" aria-hidden="true">G</span>
        {googlePending ? t("common.loading") : t("auth.continueWithGoogle")}
      </button>

      <div className="auth-provider-divider" aria-hidden="true">
        <span>{t("auth.orContinueWithEmail")}</span>
      </div>

      {googleError && (
        <p className="form-message form-error" role="alert">
          {googleError}
        </p>
      )}

      {!isLogin && (
        <label className="field">
          <span>{t("auth.yourName")}</span>
          <input
            name="name"
            type="text"
            autoComplete="name"
            placeholder={t("auth.namePlaceholder")}
            maxLength={80}
          />
        </label>
      )}

      <label className="field">
        <span>{t("auth.email")}</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
      </label>

      <label className="field">
        <span>{t("auth.password")}</span>
        <input
          name="password"
          type="password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          placeholder={isLogin ? t("auth.yourPassword") : t("auth.passwordMin")}
          minLength={8}
          required
        />
      </label>

      {state.error && (
        <p className="form-message form-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && (
        <p className="form-message form-success" role="status">
          {state.message}
        </p>
      )}

      <button className="button button-primary button-full" disabled={pending || googlePending}>
        {pending
          ? t("common.loading")
          : isLogin
            ? t("auth.signInButton")
            : t("auth.createButton")}
      </button>

      <p className="auth-switch">
        {isLogin ? t("auth.newToXiav") : t("auth.haveAccount")}{" "}
        <Link href={isLogin ? "/signup" : "/login"}>
          {isLogin ? t("auth.createLink") : t("auth.signInLink")}
        </Link>
      </p>
    </form>
  );
}
