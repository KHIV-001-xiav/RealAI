"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { decideApprovalRequest } from "@/app/dashboard/approval-actions";
import { useI18n } from "@/components/i18n-provider";

export type ApprovalInboxItem = {
  id: string;
  organization_id: string;
  action_type: string;
  status: string;
  title: string;
  explanation: string;
  created_at: string;
  decided_at: string | null;
  result: { message?: string; paymentUrl?: string } | null;
  workspace_name: string;
  can_decide: boolean;
};

export function ApprovalsInbox({
  pending,
  history,
  unavailable,
}: {
  pending: ApprovalInboxItem[];
  history: ApprovalInboxItem[];
  unavailable: boolean;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  async function decide(id: string, decision: "approved" | "rejected" | "cancelled") {
    if (busyId) return;
    setBusyId(id);
    setNotice(decision === "approved" ? t("approvals.approving") : t("approvals.recording"));
    try {
      const result = await decideApprovalRequest({ approvalId: id, decision });
      setNotice(result.message);
      router.refresh();
    } catch {
      setNotice(t("approvals.decideFailed"));
    } finally {
      setBusyId("");
    }
  }

  async function copyPaymentUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Payment link copied. You can share it with your customer.");
    } catch {
      setNotice("Copy was blocked. Select the payment link and copy it manually.");
    }
  }

  if (unavailable) {
    return (
      <div className="approval-explainer">
        <div className="approval-explainer-icon">◷</div>
        <div>
          <h2>{t("approvals.needsUpdate")}</h2>
          <p>{t("approvals.needsUpdateHelp")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="approvals-inbox">
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <section>
        <h2>{t("approvals.title")}</h2>
        {pending.length === 0 ? (
          <p className="muted">{t("approvals.nothing")}</p>
        ) : (
          <div className="approval-request-list">
            {pending.map((item) => (
              <article className="approval-request-card" key={item.id}>
                <span className="module-status module-status-warning">{t("approvals.waiting")}</span>
                <h3>{item.title}</h3>
                <p>{item.explanation}</p>
                <small>{item.workspace_name} · {item.action_type.replaceAll("_", " ")}</small>
                <div className="customer-approval-actions">
                  <button className="button button-secondary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "cancelled")}>{t("common.cancel")}</button>
                  {item.can_decide && (
                    <>
                      <button className="button button-secondary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "rejected")}>{t("approvals.reject")}</button>
                      <button className="button button-primary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "approved")}>
                        {busyId === item.id ? t("common.working") : item.action_type === "publish_listing" ? t("approvals.postIt") : t("approvals.doIt")}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2>{t("approvals.history")}</h2>
        {history.length === 0 ? (
          <p className="muted">{t("approvals.historyEmpty")}</p>
        ) : (
          <div className="approval-request-list">
            {history.map((item) => (
              <article className="approval-request-card" key={item.id}>
                <span className={item.status === "executed" ? "module-status module-status-active" : "module-status"}>{item.status}</span>
                <h3>{item.title}</h3>
                <p>{item.result?.message || item.explanation}</p>
                {item.result?.paymentUrl ? (
                  <div className="public-store-result public-store-result-success" style={{ marginTop: 12 }}>
                    <strong>Payment link ready</strong>
                    <input aria-label="Customer payment link" readOnly value={item.result.paymentUrl} onFocus={(event) => event.currentTarget.select()} />
                    <button className="button button-primary" type="button" onClick={() => void copyPaymentUrl(item.result!.paymentUrl!)}>
                      Copy payment link
                    </button>
                  </div>
                ) : null}
                <small>{item.workspace_name}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
