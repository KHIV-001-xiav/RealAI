"use client";

import { useRef, useState, type FormEvent } from "react";

type SpeechAlternative = { transcript: string };
type SpeechResult = { 0?: SpeechAlternative; length?: number };
type SpeechEvent = { results: ArrayLike<SpeechResult> };
type SpeechError = { error?: string };

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechError) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

export function MarketplaceSearchForm({ initialQuery = "" }: { initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  function startVoiceSearch() {
    const speechWindow = window as SpeechWindow;
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      setNotice("Voice search is not supported in this browser. You can type your search instead.");
      return;
    }

    try {
      recognition.current?.stop();
      const instance = new Constructor();
      recognition.current = instance;
      instance.lang = "en-UG";
      instance.continuous = false;
      instance.interimResults = false;
      instance.maxAlternatives = 1;
      instance.onresult = (event) => {
        const spoken = Array.from(event.results)
          .map((result) => result[0]?.transcript ?? "")
          .join(" ")
          .trim();
        if (spoken) {
          setQuery(spoken);
          setNotice("We heard: " + spoken + ". Tap Search to find matching products.");
        }
      };
      instance.onerror = (event) => {
        const messages: Record<string, string> = {
          "not-allowed": "Microphone permission was denied. Allow microphone access or type your search.",
          "no-speech": "No speech was detected. Try again or type your search.",
          "audio-capture": "No microphone was available. You can type your search instead.",
          "network": "Voice recognition could not connect. Please type your search.",
        };
        setNotice(messages[event.error ?? ""] ?? "Voice search stopped. Please try again or type your search.");
        setListening(false);
      };
      instance.onend = () => setListening(false);
      setNotice("Listening. Say the product or business you want.");
      setListening(true);
      instance.start();
    } catch {
      setListening(false);
      setNotice("Voice search could not start. Please type your search instead.");
    }
  }

  function stopVoiceSearch() {
    recognition.current?.stop();
    setListening(false);
    setNotice("Voice search stopped.");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    if (!query.trim()) {
      event.preventDefault();
      setNotice("Enter or say what you are looking for.");
    }
  }

  return (
    <form className="marketplace-search" action="/marketplace" method="get" onSubmit={submit}>
      <label className="sr-only" htmlFor="marketplace-query">Search products or businesses</label>
      <input
        id="marketplace-query"
        name="q"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Say or type what you need…"
        maxLength={100}
      />
      <button className="marketplace-mic-button" type="button" onClick={listening ? stopVoiceSearch : startVoiceSearch} aria-pressed={listening}>
        <span aria-hidden="true">{listening ? "■" : "🎙"}</span>
        {listening ? "Stop" : "Speak"}
      </button>
      <button className="button button-primary" type="submit">Search</button>
      {notice && <p className="marketplace-search-notice" role="status">{notice}</p>}
    </form>
  );
}
