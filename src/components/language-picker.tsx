"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { saveLocaleAction } from "@/lib/i18n/actions";
import {
  LOCALE_ENGLISH_HINTS,
  LOCALE_STORAGE_KEY,
  LOCALES,
  LOCALE_NATIVE_NAMES,
  type Locale,
} from "@/lib/i18n/locales";
import { useI18n } from "@/components/i18n-provider";

const MOBILE_QUERY = "(max-width: 640px)";

function persistLocal(locale: Locale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Private mode can block storage. Cookie still keeps the choice.
  }
}

function CheckMark() {
  return (
    <svg className="language-choice-check" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5 10 17.5 19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LanguageGlobe({ publicPage = false }: { publicPage?: boolean }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const menuId = useId();
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [menuStyle, setMenuStyle] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    persistLocal(locale);
  }, [locale]);

  useEffect(() => {
    setMounted(true);
    const media = window.matchMedia(MOBILE_QUERY);
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useLayoutEffect(() => {
    if (!open || mobile) {
      setMenuStyle(null);
      return;
    }
    function place() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = 220;
      const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12);
      const below = rect.bottom + 8;
      const estimatedHeight = 168;
      const top = below + estimatedHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - estimatedHeight - 8)
        : below;
      setMenuStyle({ top, left });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, mobile]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: MouseEvent) {
      if (mobile) return;
      const target = event.target as Node | null;
      if (buttonRef.current?.contains(target)) return;
      const menu = document.getElementById(menuId);
      if (menu?.contains(target)) return;
      setOpen(false);
    }
    const previousOverflow = document.body.style.overflow;
    if (mobile) document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [open, mobile, menuId]);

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

  const choices = LOCALES.map((item) => (
    <button
      key={item}
      className={item === locale ? "language-choice-row is-active" : "language-choice-row"}
      type="button"
      role={mobile ? "option" : "menuitem"}
      aria-selected={mobile ? item === locale : undefined}
      disabled={busy}
      onClick={() => void choose(item)}
    >
      <span className="language-choice-copy">
        <strong>{LOCALE_NATIVE_NAMES[item]}</strong>
        <small>{LOCALE_ENGLISH_HINTS[item]}</small>
      </span>
      {item === locale ? <CheckMark /> : <span className="language-choice-check-slot" aria-hidden="true" />}
    </button>
  ));

  const overlay = open && mounted && typeof document !== "undefined"
    ? createPortal(
        mobile ? (
          <div className="language-sheet-root">
            <button
              className="language-sheet-backdrop"
              type="button"
              aria-label={t("common.close")}
              onClick={() => setOpen(false)}
            />
            <div
              className="language-sheet"
              id={menuId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <div className="language-sheet-handle" aria-hidden="true" />
              <h2 id={titleId}>{t("language.choose")}</h2>
              <div className="language-sheet-list" role="listbox" aria-label={t("language.choose")}>
                {choices}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="language-menu language-menu-portal"
            id={menuId}
            role="menu"
            aria-label={t("language.choose")}
            style={menuStyle ? { top: menuStyle.top, left: menuStyle.left } : { visibility: "hidden" }}
          >
            {choices}
          </div>
        ),
        document.body,
      )
    : null;

  return (
    <div className="language-globe">
      <button
        ref={buttonRef}
        className="icon-button language-globe-button"
        type="button"
        aria-label={t("language.choose")}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup={mobile ? "dialog" : "menu"}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M3 12h18M12 3c2.6 2.8 4 6 4 9s-1.4 6.2-4 9c-2.6-2.8-4-6-4-9s1.4-6.2 4-9z" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </button>
      {overlay}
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
    try {
      const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (stored && stored !== locale && (stored === "en" || stored === "lg" || stored === "sw")) {
        void saveLocaleAction({ locale: stored }).then(() => router.refresh());
        return;
      }
    } catch {
      // Ignore storage errors.
    }
    persistLocal(locale);
  }, [locale, router]);

  return null;
}
