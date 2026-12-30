"use client";

import { useEffect, useRef, useState } from "react";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { LOCALE_COOKIE, LOCALE_STORAGE_KEY, parseLocale, type Locale } from "@/lib/i18n/locales";
import {
  clearRetryAttempt,
  isDeploymentSkewError,
  takeRetryAttempt,
} from "@/lib/errors/reload-guard";

function readClientLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored) return parseLocale(stored);
  } catch {
    // Ignore storage errors.
  }
  const match = document.cookie.match(new RegExp("(?:^|; )" + LOCALE_COOKIE + "=([^;]+)"));
  return parseLocale(match?.[1] ?? "en");
}

export function AppErrorScreen({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  const [showScreen, setShowScreen] = useState(false);
  const errorReported = useRef(false);
  const [locale, setLocale] = useState<Locale>("en");
  const messages = getDictionary(locale);
  const recover = retry ?? reset;

  useEffect(() => {
    setLocale(readClientLocale());
  }, []);

  useEffect(() => {
    if (errorReported.current) return;
    errorReported.current = true;

    const value = error && typeof error === "object" ? error as Record<string, unknown> : {};
    const rawName = error instanceof Error ? error.name : "ClientError";
    const errorName = /^[A-Za-z0-9_.-]{1,120}$/.test(rawName) ? rawName : "ClientError";
    const errorCode = typeof value.digest === "string" && /^[A-Za-z0-9_.-]{1,100}$/.test(value.digest)
      ? value.digest
      : undefined;

    void fetch("/api/platform-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventName: "client_error",
        route: window.location.pathname,
        errorName,
        errorCode,
      }),
      credentials: "same-origin",
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);

  useEffect(() => {
    const firstAttempt = takeRetryAttempt(window.sessionStorage);
    if (!firstAttempt) {
      setShowScreen(true);
      return;
    }
    if (isDeploymentSkewError(error)) {
      window.location.reload();
      return;
    }
    recover?.();
    const timer = window.setTimeout(() => setShowScreen(true), 1200);
    return () => window.clearTimeout(timer);
  }, [error, recover]);

  if (!showScreen) {
    return (
      <main className="setup-page">
        <div className="setup-card">
          <img src="/xiav-app-icon.webp" alt="" width={42} height={42} />
          <p className="eyebrow">XiAV</p>
          <h1>{messages.errorPage.updating}</h1>
        </div>
      </main>
    );
  }

  return (
    <main className="setup-page">
      <div className="setup-card">
        <img src="/xiav-app-icon.webp" alt="" width={42} height={42} />
        <p className="eyebrow">XiAV</p>
        <h1>{messages.errorPage.title}</h1>
        <p>{messages.errorPage.help}</p>
        <button
          className="button button-primary"
          type="button"
          onClick={() => {
            clearRetryAttempt(window.sessionStorage);
            if (isDeploymentSkewError(error)) {
              window.location.reload();
              return;
            }
            recover?.();
          }}
        >
          {messages.errorPage.retry}
        </button>
        <a className="button button-secondary" href="/dashboard">
          {messages.errorPage.home}
        </a>
      </div>
    </main>
  );
}

export function ClearErrorRetryFlag() {
  useEffect(() => {
    clearRetryAttempt(window.sessionStorage);
  }, []);
  return null;
}
