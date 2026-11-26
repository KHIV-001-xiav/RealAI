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

export function QuickCommand() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [command, setCommand] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const recognitionRef = useRef<Recognition | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        recognitionRef.current?.stop();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy]);

  if (pathname === "/assistant" || pathname === "/login" || pathname === "/signup" || pathname === "/onboarding") return null;

  function startListening() {
    setOpen(true);
    setError("");
    setReply("");
    const speechWindow = window as SpeechWindow;
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input is not supported in this browser. You can type your instruction below, or open XiAV in Chrome.");
      window.setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }
    recognitionRef.current?.stop();
    const recognition = new SpeechRecognition();
    recognition.lang = "en-UG";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        transcript += event.results[index][0].transcript;
      }
      if (transcript.trim()) setCommand(transcript.trim());
    };
    recognition.onerror = (event) => {
      setListening(false);
      setError(event.error === "not-allowed"
        ? "Microphone access is blocked. Allow microphone permission for this XiAV website in your browser settings, then try again."
        : "I couldn't hear that clearly. Try speaking again or type your instruction.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setError("The microphone could not start. Try again or type your instruction.");
    }
  }

  async function sendCommand() {
    const content = command.trim();
    if (!content || busy) return;
    setBusy(true);
    setError("");
    setReply("");
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content }] })
      });
      const payload = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(payload.error || "XiAV could not process that instruction.");
      setReply(payload.message || "XiAV did not return a response. Please try again.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="quick-command-launcher" onClick={startListening} aria-haspopup="dialog" aria-expanded={open}>
        <span className="quick-command-launcher-mark"><Icon name="diamond" size={17} /></span>
        <span>Speak to XiAV</span>
        <span className="quick-command-launcher-hint">VOICE</span>
      </button>

      {open && (
        <div className="quick-command-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) {
            recognitionRef.current?.stop();
            setOpen(false);
          }
        }}>
          <section className="quick-command-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-command-title">
            <div className="quick-command-heading">
              <div className="quick-command-heading-mark"><Icon name="diamond" size={20} /></div>
              <div>
                <p className="eyebrow">XIAV BUSINESS ASSISTANT</p>
                <h2 id="quick-command-title">What should XiAV do?</h2>
                <p>Speak an instruction or type it below.</p>
              </div>
              <button type="button" className="quick-command-close" onClick={() => { recognitionRef.current?.stop(); setOpen(false); }} disabled={busy} aria-label="Close">×</button>
            </div>

            <button type="button" className={`quick-command-listen ${listening ? "is-listening" : ""}`} onClick={startListening} disabled={busy}>
              <span className="quick-command-listen-mic" aria-hidden="true" />
              <strong>{listening ? "Listening…" : command ? "Speak again" : "Tap to speak"}</strong>
              <small>{listening ? "Say your instruction clearly" : "Microphone permission may be requested by your browser"}</small>
            </button>

            <label className="quick-command-label" htmlFor="quick-command-input">YOUR INSTRUCTION</label>
            <textarea
              id="quick-command-input"
              ref={inputRef}
              className="quick-command-input"
              rows={3}
              maxLength={2000}
              value={command}
              onChange={(event) => setCommand(event.target.value.slice(0, 2000))}
              placeholder="For example: Show me today's sales, or add a customer…"
              disabled={busy}
            />

            {error && <p className="quick-command-error" role="alert">{error}</p>}
            {reply && <div className="quick-command-reply" role="status"><strong>XIAV</strong><p>{reply}</p></div>}

            <div className="quick-command-footer">
              <span>Review the words before sending.</span>
              <button type="button" className="button button--primary" onClick={() => void sendCommand()} disabled={busy || !command.trim()}>
                {busy ? "Working…" : "Send instruction"} <Icon name="arrow-right" size={15} />
              </button>
            </div>
            <a className="quick-command-full-link" href="/assistant">Open full XiAV conversation</a>
          </section>
        </div>
      )}
    </>
  );
}
