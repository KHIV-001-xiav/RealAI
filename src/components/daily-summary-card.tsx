"use client";

import { useState } from "react";
import { pickNaturalVoice, speechPlaybackOptions } from "@/lib/speech/pick-voice";
import { toSpokenText } from "@/lib/speech/to-spoken-text";

export function DailySummaryCard({ spokenSummary }: { spokenSummary: string }) {
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState("");

  function speak() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setNotice("This phone or browser cannot speak. You can read the summary instead.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = toSpokenText(spokenSummary);
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    const options = speechPlaybackOptions();
    utterance.lang = options.language;
    utterance.rate = options.rate;
    const voice = pickNaturalVoice(window.speechSynthesis.getVoices());
    if (voice) utterance.voice = voice as SpeechSynthesisVoice;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setNotice("XiAV could not speak just now. You can still read the summary.");
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <section className="daily-summary-card" aria-labelledby="daily-summary-title">
      <p className="eyebrow">TODAY IN PLAIN WORDS</p>
      <h2 id="daily-summary-title">Daily summary</h2>
      <p>{spokenSummary}</p>
      <button className="button button-primary" type="button" onClick={speak}>
        {speaking ? "Stop speaking" : "Hear today’s summary"}
      </button>
      {notice && <p className="muted">{notice}</p>}
    </section>
  );
}
