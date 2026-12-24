"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TalkIcon } from "@/components/app-icons";

type SpeechAlternative = { transcript: string };
type SpeechResult = { [index: number]: SpeechAlternative; isFinal: boolean };
type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
};
type SpeechErrorEvent = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function TalkHero() {
  const router = useRouter();
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");

  function openTalk(spoken?: string) {
    const query = spoken?.trim() ? "?say=" + encodeURIComponent(spoken.trim()) : "";
    router.push("/dashboard/ai-team" + query);
  }

  function startTalk() {
    if (typeof window === "undefined") return;
    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      openTalk();
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-UG";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const spokenText = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      openTalk(spokenText);
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setNotice("Microphone access is blocked. You can still type on the Talk page.");
        return;
      }
      openTalk();
    };
    recognition.onend = () => setListening(false);

    setNotice("Listening… Tell XiAV what you need.");
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      openTalk();
    }
  }

  return (
    <section className="talk-hero" aria-labelledby="talk-hero-title">
      <button
        type="button"
        className={listening ? "talk-hero-mic talk-hero-mic-active" : "talk-hero-mic"}
        onClick={startTalk}
        aria-label={listening ? "Listening. Tell XiAV what you need" : "Tap and tell XiAV what you need"}
        aria-pressed={listening}
      >
        <TalkIcon />
      </button>
      <h1 id="talk-hero-title">Tap and tell XiAV what you need</h1>
      <p className="talk-hero-copy">Speaking is the easiest way. You can also tap an app below.</p>
      {notice ? <p className="talk-hero-notice" aria-live="polite">{notice}</p> : null}
    </section>
  );
}
