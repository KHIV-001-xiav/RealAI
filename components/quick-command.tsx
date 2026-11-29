"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";

type SpeechResult = { 0: { transcript: string }; isFinal: boolean };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type RecognitionConstructor = new () => Recognition;
type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};
type ConversationMessage = { role: "user" | "assistant"; content: string };
type VoiceStatus = "ready" | "listening" | "thinking" | "speaking" | "error";

const greetings = "Hello. I’m XiAV. Speak naturally and tell me what your business needs. I’ll reply aloud and keep listening until you end the conversation.";

export function QuickCommand() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<VoiceStatus>("ready");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [lastAction, setLastAction] = useState("");
  const recognitionRef = useRef<Recognition | null>(null);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const finalTranscriptRef = useRef("");
  const timerRef = useRef<number | null>(null);
  const historyRef = useRef<ConversationMessage[]>([
    { role: "assistant", content: greetings }
  ]);

  useEffect(() => () => {
    activeRef.current = false;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    recognitionRef.current?.stop();
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        activeRef.current = false;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = null;
        recognitionRef.current?.stop();
        recognitionRef.current = null;
        window.speechSynthesis?.cancel();
        setStatus("ready");
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (pathname === "/login" || pathname === "/signup" || pathname === "/onboarding") return null;

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function stopVoice() {
    activeRef.current = false;
    clearTimer();
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    window.speechSynthesis?.cancel();
    setStatus("ready");
  }

  function closeConversation() {
    stopVoice();
    setOpen(false);
  }

  function restartListeningSoon() {
    clearTimer();
    if (!activeRef.current) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      startRecognition();
    }, 450);
  }

  function speak(text: string, continueConversation: boolean, failed = false) {
    if (!("speechSynthesis" in window)) {
      setStatus(failed ? "error" : "ready");
      if (continueConversation) restartListeningSoon();
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-UG";
    const voices = window.speechSynthesis.getVoices();
    utterance.voice =
      voices.find((voice) => /^en-UG$/i.test(voice.lang)) ??
      voices.find((voice) => /^en-GB/i.test(voice.lang)) ??
      voices.find((voice) => /^en-US/i.test(voice.lang)) ??
      null;
    utterance.onend = () => {
      if (continueConversation && activeRef.current) {
        setStatus("listening");
        restartListeningSoon();
      } else {
        setStatus(failed ? "error" : "ready");
      }
    };
    utterance.onerror = () => {
      if (continueConversation && activeRef.current) restartListeningSoon();
      else setStatus(failed ? "error" : "ready");
    };
    setStatus("speaking");
    window.speechSynthesis.speak(utterance);
  }

  async function sendSpeech(spokenText: string) {
    const content = spokenText.trim();
    if (!content || busyRef.current || !activeRef.current) return;

    busyRef.current = true;
    setStatus("thinking");
    setError("");
    setTranscript(content);
    setReply("");
    setLastAction("");

    const userMessage: ConversationMessage = { role: "user", content };
    const messages: ConversationMessage[] = [...historyRef.current, userMessage].slice(-11);
    historyRef.current = messages;

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages })
      });
      const payload = await response.json() as {
        message?: string;
        error?: string;
        actions?: Array<{ name: string; ok: boolean; summary?: string }>;
      };
      if (!response.ok) throw new Error(payload.error || "XiAV could not process that instruction.");

      const answer = payload.message?.trim() || "I couldn't produce a response. Please try again.";
      const assistantMessage: ConversationMessage = { role: "assistant", content: answer };
      const updatedHistory: ConversationMessage[] = [...messages, assistantMessage].slice(-12);
      historyRef.current = updatedHistory;
      setReply(answer);
      const successfulActions = (payload.actions ?? []).filter((action) => action.ok);
      if (successfulActions.length) {
        setLastAction("Business record updated successfully.");
      }
      speak(answer, true);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Something went wrong. Please try again.";
      setError(message);
      speak(message, false, true);
      activeRef.current = false;
    } finally {
      busyRef.current = false;
    }
  }

  function startRecognition() {
    if (!activeRef.current || busyRef.current) return;

    const speechWindow = window as SpeechWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      activeRef.current = false;
      setStatus("error");
      setError("Voice recognition is not available in this browser. Open XiAV in Google Chrome on Android and allow microphone access.");
      return;
    }

    clearTimer();
    finalTranscriptRef.current = "";
    const recognition = new SpeechRecognition();
    recognition.lang = "en-UG";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      finalTranscriptRef.current = finalText.trim();
      setTranscript((finalText + interimText).trim());
    };
    recognition.onerror = (event) => {
      const code = event.error ?? "unknown";
      if (code === "no-speech" || code === "aborted") return;
      activeRef.current = false;
      setStatus("error");
      setError(code === "not-allowed" || code === "service-not-allowed"
        ? "Microphone access is blocked. In Chrome, open this website's permissions, set Microphone to Allow, then return to XiAV and tap Talk to XiAV again."
        : code === "audio-capture"
          ? "Your phone's microphone could not be found. Check that Android has allowed Chrome to use the microphone."
          : "XiAV could not hear you. Check your connection and microphone, then try again.");
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!activeRef.current) return;
      const finalText = finalTranscriptRef.current.trim();
      if (finalText) {
        void sendSpeech(finalText);
      } else {
        setStatus("listening");
        restartListeningSoon();
      }
    };
    recognitionRef.current = recognition;

    try {
      recognition.start();
      setStatus("listening");
    } catch {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      activeRef.current = false;
      setStatus("error");
      setError("The microphone could not start. Check Chrome's microphone permission and tap Talk to XiAV again.");
    }
  }

  function beginConversation() {
    if (activeRef.current) return;
    activeRef.current = true;
    busyRef.current = false;
    historyRef.current = [{ role: "assistant", content: greetings }];
    setOpen(true);
    setTranscript("");
    setReply("");
    setError("");
    setLastAction("");
    startRecognition();
  }

  return (
    <>
      <button
        type="button"
        className="quick-command-launcher"
        onClick={beginConversation}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="quick-command-launcher-mark"><Icon name="diamond" size={17} /></span>
        <span>Talk to XiAV</span>
        <span className="quick-command-launcher-hint">VOICE</span>
      </button>

      {open && (
        <div className="quick-command-backdrop">
          <section className="quick-command-dialog quick-command-dialog--voice" role="dialog" aria-modal="true" aria-labelledby="quick-command-title">
            <div className="quick-command-heading">
              <div className="quick-command-heading-mark"><Icon name="diamond" size={20} /></div>
              <div>
                <p className="eyebrow">XIAV BUSINESS ASSISTANT</p>
                <h2 id="quick-command-title">Talk to your business.</h2>
                <p>Speak naturally. XiAV replies aloud and listens for your next instruction.</p>
              </div>
              <button type="button" className="quick-command-close" onClick={closeConversation} aria-label="Close conversation">×</button>
            </div>

            <div className={`quick-command-voice-orb quick-command-voice-orb--${status}`} aria-hidden="true">
              <span><Icon name="diamond" size={33} /></span>
            </div>
            <div className={`quick-command-voice-status quick-command-voice-status--${status}`} role="status" aria-live="polite">
              {status === "listening" && "I'm listening. Go ahead."}
              {status === "thinking" && "I'm thinking about that…"}
              {status === "speaking" && "XiAV is speaking…"}
              {status === "ready" && "Conversation paused."}
              {status === "error" && "Conversation stopped."}
            </div>

            <div className="quick-command-voice-transcript">
              <span className="eyebrow">YOUR LAST INSTRUCTION</span>
              <p>{transcript || "Your spoken words will appear here."}</p>
            </div>

            {reply && (
              <div className="quick-command-reply quick-command-reply--voice">
                <strong>XIAV</strong>
                <p>{reply}</p>
              </div>
            )}
            {lastAction && <p className="quick-command-action-success" role="status">{lastAction}</p>}
            {error && <p className="quick-command-error" role="alert">{error}</p>}

            {status === "error" ? (
              <button type="button" className="button button--primary quick-command-main-action" onClick={beginConversation}>
                Try speaking again
              </button>
            ) : (
              <button type="button" className="button button--secondary quick-command-main-action" onClick={closeConversation}>
                End conversation
              </button>
            )}
            <p className="quick-command-voice-footnote">Tap Talk to XiAV once to begin. You do not need to type or press Send. Keep this window open while talking.</p>
          </section>
        </div>
      )}
    </>
  );
}
