"use client";

import { useEffect, useRef, useState } from "react";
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
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeStopRef = useRef<(() => void) | null>(null);
  const listeningRef = useRef(false);
  const manualStopRef = useRef(false);
  const finalTranscriptRef = useRef<string[]>([]);
  const restartTimerRef = useRef<number | null>(null);
  const maxListenTimerRef = useRef<number | null>(null);

  function openTalk(spoken?: string) {
    const query = spoken?.trim() ? "?say=" + encodeURIComponent(spoken.trim()) : "";
    router.push("/dashboard/ai-team" + query);
  }

  function clearListeningTimers() {
    if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
    if (maxListenTimerRef.current !== null) window.clearTimeout(maxListenTimerRef.current);
    restartTimerRef.current = null;
    maxListenTimerRef.current = null;
  }

  useEffect(() => () => {
    listeningRef.current = false;
    manualStopRef.current = true;
    clearListeningTimers();
    try { activeStopRef.current?.(); } catch { /* The capture may already have ended. */ }
    recognitionRef.current = null;
  }, []);

  async function startTalk() {
    if (typeof window === "undefined") return;

    if (listeningRef.current) {
      manualStopRef.current = true;
      listeningRef.current = false;
      if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
      activeStopRef.current?.();
      return;
    }

    finalTranscriptRef.current = [];
    manualStopRef.current = false;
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
          clearListeningTimers();
          activeStopRef.current = null;
          listeningRef.current = false;
          setListening(false);
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          setNotice(t("talk.transcribing"));
          void transcribeRecordedSpeech(blob, locale).then((text) => {
            if (text) openTalk(text);
            else {
              setNotice(t("talk.lugandaVoice"));
              openTalk();
            }
          }).catch(() => {
            setNotice(t("talk.lugandaVoice"));
            openTalk();
          });
        };
        setNotice(t("talk.recording"));
        listeningRef.current = true;
        setListening(true);
        recorder.start();
        activeStopRef.current = () => {
          if (recorder.state === "recording") recorder.stop();
        };
        maxListenTimerRef.current = window.setTimeout(() => {
          setNotice("The voice session reached its time limit. Processing what XiAV heard…");
          activeStopRef.current?.();
        }, 90_000);
      } catch {
        listeningRef.current = false;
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
    let usedEnglishFallback = false;
    recognitionRef.current = recognition;
    recognition.lang = speechRecognitionLang(locale);
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result?.isFinal) continue;
        const phrase = result[0]?.transcript?.trim();
        if (phrase && finalTranscriptRef.current[finalTranscriptRef.current.length - 1] !== phrase) {
          finalTranscriptRef.current.push(phrase);
        }
      }
      if (finalTranscriptRef.current.length > 0) setNotice(t("talkHero.listeningNotice"));
    };
    recognition.onerror = (event) => {
      if (event.error === "language-not-supported" && locale === "en" && !usedEnglishFallback) {
        usedEnglishFallback = true;
        recognition.lang = "en-US";
        setNotice("Switching to standard English speech recognition for this phone…");
        return;
      }
      if (event.error === "language-not-supported") {
        manualStopRef.current = true;
        listeningRef.current = false;
        clearListeningTimers();
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        setNotice(t("talk.voiceUnsupported"));
      } else if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        manualStopRef.current = true;
        listeningRef.current = false;
        clearListeningTimers();
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        setNotice(t("talkHero.micBlocked"));
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setNotice(t("talk.voiceStopped"));
      }
    };
    recognition.onend = () => {
      if (listeningRef.current && !manualStopRef.current) {
        if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          if (!listeningRef.current || manualStopRef.current) return;
          try {
            recognition.start();
          } catch {
            restartTimerRef.current = window.setTimeout(() => {
              if (!listeningRef.current || manualStopRef.current) return;
              try { recognition.start(); } catch {
                manualStopRef.current = true;
                listeningRef.current = false;
                clearListeningTimers();
                activeStopRef.current = null;
                recognitionRef.current = null;
                setListening(false);
                setNotice(t("talk.voiceStopped"));
              }
            }, 500);
          }
        }, 300);
        return;
      }

      const spokenText = finalTranscriptRef.current.join(" ").trim();
      clearListeningTimers();
      activeStopRef.current = null;
      recognitionRef.current = null;
      listeningRef.current = false;
      setListening(false);
      if (spokenText) openTalk(spokenText);
      else setNotice(t("talk.noHear"));
    };

    setNotice(t("talkHero.listeningNotice"));
    listeningRef.current = true;
    setListening(true);
    activeStopRef.current = () => {
      try { recognition.stop(); } catch {
        const spokenText = finalTranscriptRef.current.join(" ").trim();
        clearListeningTimers();
        activeStopRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        if (spokenText) openTalk(spokenText);
        else setNotice(t("talk.noHear"));
      }
    };
    try {
      recognition.start();
      maxListenTimerRef.current = window.setTimeout(() => {
        setNotice("The voice session reached its time limit. Processing what XiAV heard…");
        manualStopRef.current = true;
        listeningRef.current = false;
        activeStopRef.current?.();
      }, 90_000);
    } catch {
      manualStopRef.current = true;
      listeningRef.current = false;
      clearListeningTimers();
      activeStopRef.current = null;
      recognitionRef.current = null;
      setListening(false);
      setNotice(t("talkHero.micBlocked"));
    }
  }

  return (
    <section className="talk-hero" aria-labelledby="talk-hero-title">
      <span className="talk-hero-streak" aria-hidden="true" />
      <button
        type="button"
        className={listening ? "talk-hero-mic talk-hero-mic-active" : "talk-hero-mic"}
        onClick={() => void startTalk()}
        aria-label={listening ? "Finish speaking to XiAV" : t("talkHero.tap")}
        aria-pressed={listening}
      >
        <TalkIcon />
      </button>
      <h1 id="talk-hero-title">{listening ? "Listening — tap again when finished" : t("talkHero.tap")}</h1>
      {notice ? <p className="talk-hero-notice" aria-live="polite">{notice}</p> : null}
    </section>
  );
}
