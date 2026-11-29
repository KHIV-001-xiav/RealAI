"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/icon";

type Message = { role: "user" | "assistant"; content: string };
type ActionStatus = { name: string; agent?: string; ok: boolean; summary: string };
type SpeechRecognitionResultLike = { 0: { transcript: string }; isFinal: boolean };
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type BrowserWithSpeech = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

const suggestions = [
  "Give me a summary of my business.",
  "Which products are running low?",
  "Find a customer in my records.",
  "Help me add a new customer."
];

export function AssistantConsole({ currency }: { currency: string }) {
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hello. I’m XiAV. Ask me about your business, or tell me what you need done. You can type or use the microphone." }
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceReplies, setVoiceReplies] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [actions, setActions] = useState<ActionStatus[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, []);

  function startListening() {
    setVoiceError("");
    const speechWindow = window as BrowserWithSpeech;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError("Voice input is not supported in this browser. Try Chrome, or type your instruction.");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "en-UG";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) transcript += event.results[index][0].transcript;
      if (transcript.trim()) setInput((current) => current ? current.replace(/\s+$/, "") + " " + transcript.trim() : transcript.trim());
    };
    recognition.onerror = (event) => {
      setVoiceError(event.error === "not-allowed" ? "Microphone permission was blocked. Allow microphone access in your browser settings." : "I couldn't hear that clearly. Please try again or type your instruction.");
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError("The microphone could not start. Please try again.");
    }
  }

  function speak(text: string) {
    if (!voiceReplies || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-UG";
    window.speechSynthesis.speak(utterance);
  }

  async function sendMessage(event?: FormEvent<HTMLFormElement>, override?: string) {
    event?.preventDefault();
    const content = (override ?? input).trim();
    if (!content || busy) return;
    const nextMessages: Message[] = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    setInput("");
    setActions([]);
    setBusy(true);
    setVoiceError("");

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages.slice(-12) })
      });
      const payload = await response.json() as { message?: string; error?: string; actions?: ActionStatus[] };
      if (!response.ok) throw new Error(payload.error || "XiAV couldn't process that request.");
      const reply = payload.message || "I couldn't produce a response. Please try again.";
      setMessages((current) => [...current, { role: "assistant", content: reply }]);
      setActions(payload.actions ?? []);
      speak(reply);
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", content: error instanceof Error ? error.message : "Something went wrong. Please try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="assistant-workspace" aria-label="XiAV business agent">
      <header className="assistant-toolbar">
        <div className="assistant-avatar"><Icon name="diamond" size={20} /></div>
        <div className="assistant-toolbar-copy"><strong>XiAV Executive Agent</strong><span>Connected to your {currency} business workspace</span></div>
        <button type="button" className={`assistant-voice-toggle ${voiceReplies ? "is-enabled" : ""}`} onClick={() => setVoiceReplies((value) => !value)} aria-pressed={voiceReplies}>
          {voiceReplies ? "Voice replies on" : "Voice replies off"}
        </button>
      </header>

      <div className="assistant-conversation" ref={scrollRef} aria-live="polite">
        <div className="assistant-date-label">YOUR BUSINESS CONVERSATION</div>
        {messages.map((message, index) => (
          <div className={`assistant-message-row assistant-message-row--${message.role}`} key={`${message.role}-${index}`}>
            {message.role === "assistant" && <div className="assistant-message-avatar"><Icon name="diamond" size={14} /></div>}
            <div className={`assistant-message assistant-message--${message.role}`}>
              <span className="assistant-message-author">{message.role === "user" ? "YOU" : "XIAV EXECUTIVE AGENT"}</span>
              <p>{message.content}</p>
            </div>
          </div>
        ))}
        {busy && <div className="assistant-message-row assistant-message-row--assistant"><div className="assistant-message-avatar"><Icon name="diamond" size={14} /></div><div className="assistant-message assistant-message--assistant"><span className="assistant-message-author">XIAV</span><p className="assistant-thinking">Reviewing your instruction<span>.</span><span>.</span><span>.</span></p></div></div>}
      </div>

      {actions.length > 0 && <div className="assistant-action-strip">{actions.map((action, index) => <span key={`${action.name}-${index}`} className={action.ok ? "assistant-action assistant-action--success" : "assistant-action assistant-action--error"}><Icon name={action.ok ? "check" : "info"} size={13} />{action.agent ? `${action.agent} · ` : ""}{action.ok ? "completed" : "needs attention"}</span>)}</div>}

      <div className="assistant-compose-area">
        {messages.length <= 1 && <div className="assistant-suggestions">{suggestions.map((suggestion) => <button type="button" key={suggestion} disabled={busy} onClick={() => void sendMessage(undefined, suggestion)}>{suggestion}</button>)}</div>}
        {voiceError && <p className="assistant-voice-error" role="status">{voiceError}</p>}
        <form className="assistant-composer" onSubmit={(event) => void sendMessage(event)}>
          <button type="button" className={`assistant-mic-button ${listening ? "is-listening" : ""}`} onClick={startListening} aria-label={listening ? "Stop microphone" : "Start voice input"} title={listening ? "Stop recording" : "Speak to XiAV"}>
            <span className="assistant-mic-glyph">●</span>
          </button>
          <label className="assistant-input-label">
            <span className="sr-only">Message XiAV</span>
            <textarea value={input} onChange={(event) => setInput(event.target.value.slice(0, 2000))} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Tell XiAV what you need..." rows={1} maxLength={2000} />
          </label>
          <button type="submit" className="assistant-send-button" disabled={busy || !input.trim()} aria-label="Send message"><Icon name="arrow-right" size={18} /></button>
        </form>
        <div className="assistant-compose-footer"><span>Speak naturally · English voice input · UGX-aware workspace</span><span>Enter to send · Shift + Enter for a new line</span></div>
      </div>
      <p className="assistant-safety-note">XiAV Executive Agent can delegate read-only inventory reviews to the Inventory Agent. Customer creation and recording already-received stock are limited actions; purchasing, payments, stock reservation and external messages are not automated.</p>
    </section>
  );
}
