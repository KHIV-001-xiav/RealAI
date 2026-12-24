"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { saveLocaleAction } from "@/lib/i18n/actions";
import {
  LOCALE_STORAGE_KEY,
  LOCALES,
  LOCALE_NATIVE_NAMES,
  type Locale,
} from "@/lib/i18n/locales";
import { useI18n } from "@/components/i18n-provider";

function persistLocal(locale: Locale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Private mode can block storage. Cookie still keeps the choice.
  }
}

export function LanguageGlobe({ publicPage = false }: { publicPage?: boolean }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    persistLocal(locale);
  }, [locale]);

  async function choose(next: Locale) {
    if (busy || next === locale) {
      setOpen(false);
      return;
    }
    setBusy(true);
    persistLocal(next);
    await saveLocaleAction({ locale: next, publicPage });
    setOpen(false);
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="language-globe">
      <button
        className="icon-button language-globe-button"
        type="button"
        aria-label={t("language.choose")}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M3 12h18M12 3c2.6 2.8 4 6 4 9s-1.4 6.2-4 9c-2.6-2.8-4-6-4-9s1.4-6.2 4-9z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      {open ? (
        <div className="language-menu" id={menuId} role="menu" aria-label={t("language.choose")}>
          {LOCALES.map((item) => (
            <button
              key={item}
              className={item === locale ? "language-menu-item is-active" : "language-menu-item"}
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => void choose(item)}
            >
              {LOCALE_NATIVE_NAMES[item]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function LanguageSettings({ publicPage = false }: { publicPage?: boolean }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function choose(next: Locale) {
    if (busy) return;
    setBusy(true);
    persistLocal(next);
    const result = await saveLocaleAction({ locale: next, publicPage });
    setNotice(result.message);
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="language-settings glass-card" aria-labelledby="language-settings-title">
      <h2 id="language-settings-title">{t("language.settingsTitle")}</h2>
      <p className="muted">{t("language.settingsHelp")}</p>
      <div className="language-settings-options" role="radiogroup" aria-label={t("language.choose")}>
        {LOCALES.map((item) => (
          <button
            key={item}
            className={item === locale ? "button button-primary" : "button button-secondary"}
            type="button"
            role="radio"
            aria-checked={item === locale}
            disabled={busy}
            onClick={() => void choose(item)}
          >
            {LOCALE_NATIVE_NAMES[item]}
          </button>
        ))}
      </div>
      <p className="muted">{t("language.shopLanguageHelp")}</p>
      {notice ? <p className="inline-notice" role="status">{notice}</p> : null}
    </section>
  );
}

export function LocaleBootstrap() {
  const { locale } = useI18n();
  const router = useRouter();

  useEffect(() => {
    persistLocal(locale);
    try {
      const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (stored && stored !== locale && (stored === "en" || stored === "lg" || stored === "sw")) {
        void saveLocaleAction({ locale: stored }).then(() => router.refresh());
      }
    } catch {
      // Ignore storage errors.
    }
  }, [locale, router]);

  return null;
}
