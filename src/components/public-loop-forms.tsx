"use client";

import { useState } from "react";
import { confirmBuyerReceived, reportBuyerProblem, riderMarkDelivery, supplierAnswerOrder } from "@/app/public-loop-actions";

export function TrackActions({ token, canConfirm, disputed }: { token: string; canConfirm: boolean; disputed: boolean }) {
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");

  async function confirm() {
    const result = await confirmBuyerReceived(token);
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }

  async function report() {
    const result = await reportBuyerProblem(token, note);
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }

  return (
    <div className="loop-form">
      {canConfirm && !disputed && (
        <button className="button button-primary" type="button" onClick={() => void confirm()}>I received it</button>
      )}
      {!disputed && (
        <>
          <label className="field">
            <span>Report a problem</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What went wrong?" />
          </label>
          <button className="button button-secondary" type="button" onClick={() => void report()}>Send problem report</button>
        </>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function DeliveryActions({ token, status }: { token: string; status: string }) {
  const [notice, setNotice] = useState("");
  async function mark(next: "picked_up" | "delivered") {
    const result = await riderMarkDelivery(token, next);
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }
  return (
    <div className="loop-actions">
      {status === "waiting_for_rider" && (
        <button className="button button-primary" type="button" onClick={() => void mark("picked_up")}>Picked up</button>
      )}
      {status !== "delivered" && (
        <button className="button button-primary" type="button" onClick={() => void mark("delivered")}>Delivered</button>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function SupplyActions({ token, status }: { token: string; status: string }) {
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  async function answer(action: "accept" | "decline") {
    const result = await supplierAnswerOrder({ token, action, deliveryDate: date, note });
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }
  if (status !== "sent") {
    return <p className="muted">This supply order is already {status.replace("_", " ")}.</p>;
  }
  return (
    <div className="loop-form">
      <label className="field">
        <span>Delivery date</span>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="loop-actions">
        <button className="button button-primary" type="button" onClick={() => void answer("accept")}>Accept</button>
        <button className="button button-secondary" type="button" onClick={() => void answer("decline")}>Decline</button>
      </div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function PrintReceiptButton() {
  return (
    <button className="button button-primary no-print" type="button" onClick={() => window.print()}>
      Print or save PDF
    </button>
  );
}
