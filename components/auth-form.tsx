"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type AuthFormProps = {
  mode: "login" | "signup";
};

function safeNextPath(value: string | null) {
  if (!value) return "/";
  try {
    const destination = new URL(value, window.location.origin);
    if (destination.origin !== window.location.origin) return "/";
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return "/";
  }
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get("error");
    if (authError === "configuration") {
      setErrorMessage("XiAV authentication is not configured for this deployment yet.");
    } else if (authError === "confirmation") {
      setErrorMessage("We could not complete email confirmation. Request a new confirmation link and try again.");
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setErrorMessage("Enter your email address and password.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Use a password with at least 8 characters.");
      return;
    }

    if (isSignup && password !== confirmPassword) {
      setErrorMessage("The passwords do not match.");
      return;
    }

    setBusy(true);

    try {
      const supabase = createClient();

      if (isSignup) {
        const callbackUrl = new URL("/auth/callback", window.location.origin);
        callbackUrl.searchParams.set("next", "/onboarding");

        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: { emailRedirectTo: callbackUrl.toString() }
        });

        if (error) throw error;

        if (data.session) {
          router.replace("/onboarding");
          router.refresh();
          return;
        }

        setNotice("Account request received. Check your email and follow the confirmation link to finish creating your account.");
        setPassword("");
        setConfirmPassword("");
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password
      });

      if (error) throw error;

      const params = new URLSearchParams(window.location.search);
      router.replace(safeNextPath(params.get("next")));
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Authentication failed. Please try again.";
      setErrorMessage(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <Link className="auth-brand" href="/" aria-label="XiAV home">
          <span className="auth-brand-mark">X</span>
          <span>XiAV<span className="auth-brand-period">.</span></span>
        </Link>

        <p className="auth-eyebrow">{isSignup ? "START YOUR WORKSPACE" : "WELCOME BACK"}</p>
        <h1 id="auth-title">{isSignup ? "Create your account." : "Sign in to XiAV."}</h1>
        <p className="auth-description">
          {isSignup
            ? "Create a secure account first. You will set up your business workspace next."
            : "Access your business workspace with your email and password."}
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@business.com"
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
          />

          {isSignup && (
            <>
              <label htmlFor="confirm-password">Confirm password</label>
              <input
                id="confirm-password"
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Enter the password again"
              />
            </>
          )}

          {errorMessage && <p className="auth-message auth-message--error" role="alert">{errorMessage}</p>}
          {notice && <p className="auth-message auth-message--success" role="status">{notice}</p>}

          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="auth-switch">
          {isSignup ? "Already have an account?" : "New to XiAV?"}{" "}
          <Link href={isSignup ? "/login" : "/signup"}>{isSignup ? "Sign in" : "Create an account"}</Link>
        </p>

        <p className="auth-security-note">
          Your business data is protected by organisation-level database access rules.
        </p>
      </section>
    </main>
  );
}
