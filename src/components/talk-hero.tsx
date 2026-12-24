"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TalkIcon } from "@/components/app-icons";
import { useI18n } from "@/components/i18n-provider";
import { speechRecognitionLang } from "@/lib/speech/pick-voice";
import { sunbirdSpeechConfigured, transcribeRecordedSpeech } from "@/lib/speech/play-xiav-speech";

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
  const { locale, t } = useI18n();
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");

  function openTalk(spoken?: string) {
    const query = spoken?.trim() ? "?say=" + encodeURIComponent(spoken.trim()) : "";
    router.push("/dashboard/ai-team" + query);
  }

  async function startTalk() {
    if (typeof window === "undefined") return;

    const useSunbird = (locale === "lg" || locale === "sw") && await sunbirdSpeechConfigured();
    if (useSunbird && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          setNotice(t("talk.transcribing"));
          void transcribeRecordedSpeech(blob, locale).then((text) => {
            setListening(false);
            if (text) openTalk(text);
            else {
              setNotice(t("talk.lugandaVoice"));
              openTalk();
            }
          });
        };
        setNotice(t("talk.recording"));
        setListening(true);
        recorder.start();
        window.setTimeout(() => {
          if (recorder.state === "recording") recorder.stop();
        }, 8000);
      } catch {
        setListening(false);
        setNotice(t("talkHero.micBlocked"));
      }
      return;
    }

    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      openTalk();
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognition.lang = speechRecognitionLang(locale);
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
        setNotice(t("talkHero.micBlocked"));
        return;
      }
      if (locale === "lg") {
        setNotice(t("talk.lugandaVoice"));
        openTalk();
        return;
      }
      openTalk();
    };
    recognition.onend = () => setListening(false);

    setNotice(t("talkHero.listeningNotice"));
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      if (locale === "lg") setNotice(t("talk.lugandaVoice"));
      openTalk();
    }
  }

  return (
    <section className="talk-hero" aria-labelledby="talk-hero-title">
      <span className="talk-hero-streak" aria-hidden="true" />
      <button
        type="button"
        className={listening ? "talk-hero-mic talk-hero-mic-active" : "talk-hero-mic"}
        onClick={() => void startTalk()}
        aria-label={listening ? t("talkHero.listening") : t("talkHero.tap")}
        aria-pressed={listening}
      >
        <TalkIcon />
      </button>
      <h1 id="talk-hero-title">{t("talkHero.tap")}</h1>
      {notice ? <p className="talk-hero-notice" aria-live="polite">{notice}</p> : null}
    </section>
  );
}
