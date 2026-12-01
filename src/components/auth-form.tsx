"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup";

function getSafeNextPath(): string {
  const requestedPath = new URL(window.location.href).searchParams.get("next");
  if (!requestedPath) return "/";

  try {
    const target = new URL(requestedPath, window.location.origin);
    return target.origin === window.location.origin
      ? target.pathname + target.search + target.hash
      : "/";
  } catch {
    return "/";
  }
}

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");

    try {
      const supabase = createClient();

      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(getSafeNextPath());
        router.refresh();
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2F`
        }
      });

      if (error) throw error;

      if (data.session) {
        router.replace("/");
        router.refresh();
      } else {
        setMessage("Your account request was received. Check your email for the confirmation link before signing in.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication could not be completed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="auth-switch" aria-label="Authentication option">
        <button type="button" aria-pressed={mode === "signin"} onClick={() => { setMode("signin"); setMessage(""); }}>Sign in</button>
        <button type="button" aria-pressed={mode === "signup"} onClick={() => { setMode("signup"); setMessage(""); }}>Create account</button>
      </div>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="auth-field">
          Email address
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="auth-field">
          Password
          <input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {message ? <p className="auth-message" role="status">{message}</p> : null}
        <button className="auth-submit" type="submit" disabled={pending}>
          {pending ? "Please wait…" : mode === "signin" ? "Sign in to XiAV" : "Create XiAV account"}
        </button>
      </form>
    </>
  );
}
