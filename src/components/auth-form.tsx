"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  signInAction,
  signUpAction,
  type AuthActionState,
} from "@/app/auth/actions";

const initialState: AuthActionState = { error: null, message: null };

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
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
          <span>Your name</span>
          <input
            name="name"
            type="text"
            autoComplete="name"
            placeholder="How should XiAV address you?"
            maxLength={80}
          />
        </label>
      )}

      <label className="field">
        <span>Email address</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
      </label>

      <label className="field">
        <span>Password</span>
        <input
          name="password"
          type="password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          placeholder={isLogin ? "Your password" : "At least 8 characters"}
          minLength={8}
          required
        />
      </label>

      {isLogin ? (
        <p className="auth-forgot-link">
          <Link href="/forgot-password">Forgot password?</Link>
        </p>
      ) : null}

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
          ? "Please wait..."
          : isLogin
            ? "Sign in to XiAV"
            : "Create my account"}
      </button>

      <p className="auth-switch">
        {isLogin ? "New to XiAV?" : "Already have an account?"}{" "}
        <Link href={isLogin ? "/signup" : "/login"}>
          {isLogin ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </form>
  );
}