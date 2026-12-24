"use client";

import { useState } from "react";
import { speakXiavText, stopXiavSpeech } from "@/lib/speech/play-xiav-speech";
import { useI18n } from "@/components/i18n-provider";

export function DailySummaryCard({ spokenSummary }: { spokenSummary: string }) {
  const { locale, t } = useI18n();
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");

  async function speak() {
    if (speaking) {
      stopXiavSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const result = await speakXiavText(spokenSummary, locale);
    if (!result.spoken) {
      setNotice(t("today.cannotSpeak"));
      setSpeaking(false);
      return;
    }
    if (result.fallbackNote) {
      setNotice(locale === "lg" ? t("talk.lugandaVoice") : t("talk.swahiliVoiceMissing"));
    }
    setSpeaking(false);
  }

  return (
    <section className="daily-summary-card" aria-labelledby="daily-summary-title">
      <p className="eyebrow">{t("today.summaryEyebrow")}</p>
      <h2 id="daily-summary-title">{t("today.summaryTitle")}</h2>
      <p>{spokenSummary}</p>
      <button className="button button-primary" type="button" onClick={speak}>
        {speaking ? t("today.stopSpeaking") : t("today.hearSummary")}
      </button>
      {notice && <p className="muted">{notice}</p>}
    </section>
  );
}
