"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n-provider";

type Props = { pagePath: string };

export function FeedbackForm({ pagePath }: Props) {
  const { locale } = useI18n();
  const [category, setCategory] = useState("idea");
  const [rating, setRating] = useState("");
  const [message, setMessage] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          rating: rating || null,
          message,
          display_name: displayName,
          contact_email: email,
          page_path: pagePath,
          locale,
          website,
        }),
      });
      const result = await response.json() as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) {
        setNotice({ tone: "error", text: result.message || "Your feedback could not be sent. Please try again." });
        return;
      }
      setMessage("");
      setDisplayName("");
      setEmail("");
      setRating("");
      setWebsite("");
      setNotice({ tone: "success", text: result.message || "Thank you. Your feedback has been received." });
    } catch {
      setNotice({ tone: "error", text: "Your feedback could not be sent. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="feedback-form" onSubmit={submit}>
      <label className="field">
        <span>What would you like to tell us?</span>
        <select value={category} onChange={(event) => setCategory(event.target.value)} required>
          <option value="idea">An idea or improvement</option>
          <option value="bug">Something is not working</option>
          <option value="question">I have a question</option>
          <option value="other">Something else</option>
        </select>
      </label>

      <label className="field">
        <span>Your feedback</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          minLength={20}
          maxLength={3000}
          rows={6}
          placeholder="Tell us what you expected, what happened, or what would make XiAV more useful..."
          required
        />
        <small className="field-help">At least 20 characters. Please do not include passwords, payment details or other sensitive information.</small>
      </label>

      <fieldset className="feedback-rating">
        <legend>How was your experience? <span>(optional)</span></legend>
        <div className="feedback-rating-options">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className={rating === String(value) ? "feedback-rating-choice is-selected" : "feedback-rating-choice"}>
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === String(value)}
                onChange={(event) => setRating(event.target.value)}
              />
              <span>{value}</span>
            </label>
          ))}
        </div>
        <small className="field-help">1 = very poor, 5 = excellent</small>
      </fieldset>

      <div className="feedback-contact-grid">
        <label className="field">
          <span>Your name <small>(optional)</small></span>
          <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={80} autoComplete="name" placeholder="Name" />
        </label>
        <label className="field">
          <span>Email for a reply <small>(optional)</small></span>
          <input value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} type="email" autoComplete="email" placeholder="you@example.com" />
        </label>
      </div>
      <p className="feedback-privacy-note">You can send feedback without an account. Leave your email blank to remain anonymous. We will use it only if we need to respond.</p>

      <div className="feedback-honeypot" aria-hidden="true">
        <label>
          Leave this field empty
          <input
            tabIndex={-1}
            autoComplete="off"
            name="website"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
      </div>

      {notice ? (
        <p className={notice.tone === "success" ? "feedback-notice feedback-notice-success" : "feedback-notice feedback-notice-error"} role="status">
          {notice.text}
        </p>
      ) : null}

      <button className="button button-primary button-full" type="submit" disabled={busy}>
        {busy ? "Sending feedback…" : "Send feedback"}
      </button>
    </form>
  );
}
