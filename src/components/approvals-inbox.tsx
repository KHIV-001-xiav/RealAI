"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { decideApprovalRequest } from "@/app/dashboard/approval-actions";

export type ApprovalInboxItem = {
  id: string;
  organization_id: string;
  action_type: string;
  status: string;
  title: string;
  explanation: string;
  created_at: string;
  decided_at: string | null;
  result: { message?: string } | null;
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
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  async function decide(id: string, decision: "approved" | "rejected" | "cancelled") {
    if (busyId) return;
    setBusyId(id);
    setNotice(decision === "approved" ? "Approving and carrying out the action…" : "Recording your decision…");
    try {
      const result = await decideApprovalRequest({ approvalId: id, decision });
      setNotice(result.message);
      router.refresh();
    } catch {
      setNotice("XiAV could not confirm that decision. No completion was assumed.");
    } finally {
      setBusyId("");
    }
  }

  if (unavailable) {
    return (
      <div className="approval-explainer">
        <div className="approval-explainer-icon">◷</div>
        <div>
          <h2>Waiting for your OK needs a small update</h2>
          <p>Until that update is applied, confirm customer, stock, product and sale actions on their own screens. XiAV will not pretend a waiting change exists.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="approvals-inbox">
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <section>
        <h2>Waiting for your OK</h2>
        {pending.length === 0 ? (
          <p className="muted">Nothing is waiting. When XiAV prepares a change, it will appear here for your OK.</p>
        ) : (
          <div className="approval-request-list">
            {pending.map((item) => (
              <article className="approval-request-card" key={item.id}>
                <span className="module-status module-status-warning">Waiting</span>
                <h3>{item.title}</h3>
                <p>{item.explanation}</p>
                <small>{item.workspace_name} · {item.action_type.replaceAll("_", " ")}</small>
                <div className="customer-approval-actions">
                  <button className="button button-secondary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "cancelled")}>Cancel</button>
                  {item.can_decide && (
                    <>
                      <button className="button button-secondary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "rejected")}>Reject</button>
                      <button className="button button-primary" type="button" disabled={Boolean(busyId)} onClick={() => decide(item.id, "approved")}>
                        {busyId === item.id ? "Working…" : item.action_type === "publish_listing" ? "OK, post it" : "Yes, do it"}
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
        <h2>History</h2>
        {history.length === 0 ? (
          <p className="muted">Decisions you already made will be listed here.</p>
        ) : (
          <div className="approval-request-list">
            {history.map((item) => (
              <article className="approval-request-card" key={item.id}>
                <span className={item.status === "executed" ? "module-status module-status-active" : "module-status"}>{item.status}</span>
                <h3>{item.title}</h3>
                <p>{item.result?.message || item.explanation}</p>
                <small>{item.workspace_name}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
