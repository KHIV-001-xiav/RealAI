"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type FeedbackInboxItem = {
  id: string;
  category: "idea" | "bug" | "question" | "other";
  rating: number | null;
  message: string;
  display_name: string | null;
  contact_email: string | null;
  page_path: string;
  locale: "en" | "lg" | "sw";
  status: "new" | "reviewing" | "planned" | "resolved";
  created_at: string;
};

const STATUS_LABELS: Record<FeedbackInboxItem["status"], string> = {
  new: "New",
  reviewing: "Reviewing",
  planned: "Planned",
  resolved: "Resolved",
};

const CATEGORY_LABELS: Record<FeedbackInboxItem["category"], string> = {
  idea: "Idea",
  bug: "Problem",
  question: "Question",
  other: "Other",
};

export function FeedbackInbox({ initialItems }: { initialItems: FeedbackInboxItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [pendingStatuses, setPendingStatuses] = useState<Record<string, FeedbackInboxItem["status"]>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function saveStatus(id: string) {
    const status = pendingStatuses[id];
    if (!status || savingId) return;
    setSavingId(id);
    setNotice("");
    try {
      const response = await fetch("/api/feedback", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const result = await response.json() as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) {
        setNotice(result.message || "The feedback status could not be updated.");
        return;
      }
      setItems((current) => current.map((item) => item.id === id ? { ...item, status } : item));
      setPendingStatuses((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setNotice("Feedback status updated.");
      router.refresh();
    } catch {
      setNotice("The feedback status could not be updated. Check your connection.");
    } finally {
      setSavingId(null);
    }
  }

  if (items.length === 0) {
    return (
      <div className="feedback-inbox-empty">
        <span aria-hidden="true">◇</span>
        <h2>No feedback yet</h2>
        <p>New visitor feedback will appear here when someone submits the form.</p>
      </div>
    );
  }

  return (
    <div className="feedback-inbox-list">
      {notice ? <p className="feedback-inbox-notice" role="status">{notice}</p> : null}
      {items.map((item) => {
        const selectedStatus = pendingStatuses[item.id] ?? item.status;
        return (
          <article className="feedback-inbox-item" key={item.id}>
            <div className="feedback-inbox-item-top">
              <div className="feedback-inbox-tags">
                <span className="feedback-category-tag">{CATEGORY_LABELS[item.category]}</span>
                <span className={"feedback-status-tag feedback-status-" + item.status}>{STATUS_LABELS[item.status]}</span>
              </div>
              <time dateTime={item.created_at}>
                {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}
              </time>
            </div>
            <p className="feedback-inbox-message">{item.message}</p>
            <div className="feedback-inbox-meta">
              <span>{item.display_name || "Anonymous visitor"}</span>
              {item.contact_email ? <a href={"mailto:" + item.contact_email}>{item.contact_email}</a> : <span>No reply address</span>}
              {item.rating ? <span>Experience: {item.rating}/5</span> : null}
            </div>
            <p className="feedback-inbox-source">Page: <code>{item.page_path}</code> · Language: {item.locale.toUpperCase()}</p>
            <div className="feedback-inbox-actions">
              <label>
                <span>Status</span>
                <select
                  value={selectedStatus}
                  onChange={(event) => setPendingStatuses((current) => ({
                    ...current,
                    [item.id]: event.target.value as FeedbackInboxItem["status"],
                  }))}
                >
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </label>
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => void saveStatus(item.id)}
                disabled={!pendingStatuses[item.id] || savingId === item.id}
              >
                {savingId === item.id ? "Saving…" : "Save status"}
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
