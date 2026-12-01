"use client";

import { useState, type FormEvent } from "react";
import { runBusinessCommand } from "@/app/dashboard/agent-actions";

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

const agents = [
  {
    name: "Sales agent",
    symbol: "↗",
    description: "Customer enquiries, quotations and follow-ups.",
    tasks: ["Lead follow-up", "Quotations", "Sales summaries"],
  },
  {
    name: "Inventory agent",
    symbol: "▦",
    description: "Stock levels, low-stock alerts and movements.",
    tasks: ["Stock tracking", "Reorder alerts", "Stock reports"],
  },
  {
    name: "Finance agent",
    symbol: "◈",
    description: "Income, expenses, cash flow and reconciliation.",
    tasks: ["Cash summaries", "Expense tracking", "Reconciliation"],
  },
  {
    name: "Customer care agent",
    symbol: "◎",
    description: "Customer questions, order updates and service.",
    tasks: ["Customer replies", "Order updates", "Issue summaries"],
  },
  {
    name: "Operations agent",
    symbol: "⌘",
    description: "Daily tasks, order coordination and business insights.",
    tasks: ["Daily briefings", "Order coordination", "Business insights"],
  },
];

export function CommandCentre() {
  const [command, setCommand] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState("");
  const [running, setRunning] = useState(false);

  function startListening() {
    if (typeof window === "undefined") return;

    const speechWindow = window as SpeechWindow;
    const SpeechRecognitionApi =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      setNotice(
        "Voice capture is not supported in this browser. Type your request instead.",
      );
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const spokenText = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();

      if (spokenText) setCommand(spokenText);
    };
    recognition.onerror = (event) => {
      setListening(false);
      const message =
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "Microphone access is blocked. Allow microphone access for this site in your browser settings."
          : event.error === "no-speech"
            ? "I did not hear anything. Tap the microphone and try again."
            : "Voice capture stopped. You can type your request instead.";
      setNotice(message);
    };
    recognition.onend = () => setListening(false);

    setNotice("Listening… Speak clearly.");
    setListening(true);

    try {
      recognition.start();
    } catch {
      setListening(false);
      setNotice("The microphone could not start. Please try again.");
    }
  }

  async function reviewCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!command.trim() || running) return;
    setRunning(true);
    setReply("");
    setNotice("XiAV is checking your business workspace…");
    try {
      const result = await runBusinessCommand(command);
      setReply(result.message);
      setNotice(result.ok ? "Request completed." : "I couldn't complete that request.");
    } catch {
      setNotice("Something went wrong while processing that request. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="ai-team-section" aria-labelledby="ai-team-title">
      <div className="ai-team-heading">
        <div>
          <p className="eyebrow">YOUR AI WORKFORCE</p>
          <h2 id="ai-team-title">Your AI team</h2>
          <p className="muted">
            Specialist agents for the work that keeps your business moving.
          </p>
        </div>
        <span className="agent-count">5 specialist roles</span>
      </div>

      <div className="agent-grid">
        {agents.map((agent) => (
          <article className="agent-card" key={agent.name}>
            <div className="agent-card-top">
              <span className="agent-symbol" aria-hidden="true">
                {agent.symbol}
              </span>
              <span className="agent-status">{agent.name === "Inventory agent" || agent.name === "Operations agent" ? "Read-only active" : "In development"}</span>
            </div>
            <h3>{agent.name}</h3>
            <p>{agent.description}</p>
            <div className="agent-task-list">
              {agent.tasks.map((task) => (
                <span key={task}>{task}</span>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="agent-readiness-note">
        <span className="readiness-indicator" />
        <div>
          <strong>XiAV can now read your live business records</strong>
          <p>
            Inventory, customer, order and business-summary requests are connected
            to your signed-in workspace. Changes to records are not enabled yet.
          </p>
        </div>
      </div>

      <section className="voice-panel" aria-labelledby="voice-panel-title">
        <div className="voice-panel-copy">
          <p className="eyebrow">VOICE-FIRST CONTROL</p>
          <h2 id="voice-panel-title">Talk to XiAV</h2>
          <p className="muted">
            Speak naturally or type a request. XiAV will check your authorised business records and report back.
          </p>
        </div>

        <form className="voice-command-form" onSubmit={reviewCommand}>
          <label className="sr-only" htmlFor="xiav-command">
            Your request for XiAV
          </label>
          <input
            id="xiav-command"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder="e.g. Check which products are running low…"
            maxLength={1000}
            disabled={running}
          />
          <button
            className={listening ? "mic-button mic-button-active" : "mic-button"}
            type="button"
            onClick={startListening}
            aria-label={listening ? "Listening to your voice" : "Start voice input"}
            aria-pressed={listening}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="2.5" width="6" height="12" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5M8.5 21.5h7" />
            </svg>
          </button>
          <button className="button button-primary command-review-button" type="submit" disabled={!command.trim() || running}>
            {running ? "Working…" : "Run request"}
          </button>
        </form>
        <p className="voice-status" aria-live="polite">
          {notice || (listening ? "Listening…" : "Tap the microphone to speak.")}
        </p>
        {reply && <pre className="agent-reply" role="status">{reply}</pre>}
        <p className="voice-permission-hint">
          Your browser may ask for microphone permission the first time.
        </p>
      </section>
    </section>
  );
}
