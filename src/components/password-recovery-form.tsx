"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  requestPasswordResetAction,
  updatePasswordAction,
  type AuthActionState,
} from "@/app/auth/actions";

const initialState: AuthActionState = { error: null, message: null };

export function PasswordResetRequestForm() {
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(
    requestPasswordResetAction,
    initialState,
  );

  return (
    <form action={formAction} className="auth-form">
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

      {state.error ? (
        <p className="form-message form-error" role="alert">{state.error}</p>
      ) : null}
      {state.message ? (
        <p className="form-message form-success" role="status">{state.message}</p>
      ) : null}

      <button className="button button-primary button-full" disabled={pending}>
        {pending ? "Sending..." : "Send password reset link"}
      </button>

      <p className="auth-switch">
        Remembered your password? <Link href="/login">Back to sign in</Link>
      </p>
    </form>
  );
}

export function PasswordUpdateForm() {
  const [state, formAction, pending] = useActionState<AuthActionState, FormData>(
    updatePasswordAction,
    initialState,
  );

  return (
    <form action={formAction} className="auth-form">
      <label className="field">
        <span>New password</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          minLength={8}
          required
        />
      </label>

      <label className="field">
        <span>Confirm new password</span>
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          placeholder="Enter the new password again"
          minLength={8}
          required
        />
      </label>

      {state.error ? (
        <p className="form-message form-error" role="alert">{state.error}</p>
      ) : null}

      <button className="button button-primary button-full" disabled={pending}>
        {pending ? "Updating..." : "Update password"}
      </button>
    </form>
  );
}
