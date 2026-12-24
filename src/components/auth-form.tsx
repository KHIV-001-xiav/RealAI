"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  signInAction,
  signUpAction,
  type AuthActionState,
} from "@/app/auth/actions";
import { useI18n } from "@/components/i18n-provider";

const initialState: AuthActionState = { error: null, message: null };

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { t } = useI18n();
  const action = mode === "login" ? signInAction : signUpAction;
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(
    action,
    initialState,
  );
  const isLogin = mode === "login";

  return (
    <form action={formAction} className="auth-form">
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

      <button className="button button-primary button-full" disabled={pending}>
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
