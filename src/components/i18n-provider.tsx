"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { getDictionary, type Messages } from "@/lib/i18n/dictionaries";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locales";

type I18nValue = {
  locale: Locale;
  messages: Messages;
  t: (path: string, vars?: Record<string, string | number>) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const value = useMemo<I18nValue>(() => {
    const messages = getDictionary(locale);
    return {
      locale,
      messages,
      t: (path, vars) => translate(messages as never, path, vars),
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) {
    const messages = getDictionary("en");
    return {
      locale: "en",
      messages,
      t: (path, vars) => translate(messages as never, path, vars),
    };
  }
  return value;
}
