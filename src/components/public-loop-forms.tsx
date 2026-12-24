"use client";

import { useState } from "react";
import { confirmBuyerReceived, reportBuyerProblem, riderMarkDelivery, supplierAnswerOrder } from "@/app/public-loop-actions";
import { useI18n } from "@/components/i18n-provider";

export function TrackActions({ token, canConfirm, disputed }: { token: string; canConfirm: boolean; disputed: boolean }) {
  const { t } = useI18n();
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
        <button className="button button-primary" type="button" onClick={() => void confirm()}>{t("public.received")}</button>
      )}
      {!disputed && (
        <>
          <label className="field">
            <span>{t("public.report")}</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("public.whatWrong")} />
          </label>
          <button className="button button-secondary" type="button" onClick={() => void report()}>{t("public.sendProblem")}</button>
        </>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function DeliveryActions({ token, status }: { token: string; status: string }) {
  const { t } = useI18n();
  const [notice, setNotice] = useState("");
  async function mark(next: "picked_up" | "delivered") {
    const result = await riderMarkDelivery(token, next);
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }
  return (
    <div className="loop-actions">
      {status === "waiting_for_rider" && (
        <button className="button button-primary" type="button" onClick={() => void mark("picked_up")}>{t("public.pickedUp")}</button>
      )}
      {status !== "delivered" && (
        <button className="button button-primary" type="button" onClick={() => void mark("delivered")}>{t("public.delivered")}</button>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function SupplyActions({ token, status }: { token: string; status: string }) {
  const { t } = useI18n();
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  async function answer(action: "accept" | "decline") {
    const result = await supplierAnswerOrder({ token, action, deliveryDate: date, note });
    setNotice(result.message);
    if (result.ok) window.location.reload();
  }
  if (status !== "sent") {
    return <p className="muted">{t("public.already", { status: t("public." + status) === "public." + status ? status.replace("_", " ") : t("public." + status) })}</p>;
  }
  return (
    <div className="loop-form">
      <label className="field">
        <span>{t("public.deliveryDate")}</span>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="field">
        <span>{t("public.note")}</span>
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="loop-actions">
        <button className="button button-primary" type="button" onClick={() => void answer("accept")}>{t("public.accept")}</button>
        <button className="button button-secondary" type="button" onClick={() => void answer("decline")}>{t("public.decline")}</button>
      </div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
    </div>
  );
}

export function PrintReceiptButton() {
  const { t } = useI18n();
  return (
    <button className="button button-primary no-print" type="button" onClick={() => window.print()}>
      {t("public.print")}
    </button>
  );
}
