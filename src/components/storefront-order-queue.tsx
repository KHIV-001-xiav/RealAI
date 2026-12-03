"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { manageStorefrontOrderRequest } from "@/app/dashboard/storefront-order-actions";

type RequestLine = {
  product_id: string;
  product_name: string;
  unit: string;
  quantity: number | string;
  unit_price: number | string;
  line_total: number | string;
};

export type StorefrontOrderRequest = {
  id: string;
  organization_id: string;
  request_number: string;
  customer_name: string;
  customer_phone: string;
  customer_note: string;
  items: RequestLine[];
  estimated_total: number | string;
  currency: string;
  status: "new" | "converted" | "declined";
  order_id: string | null;
  created_at: string;
  workspace_name: string;
};

function formatPrice(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: currency.trim(),
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return currency.trim() + " " + value.toLocaleString("en-UG");
  }
}

export function StorefrontOrderQueue({
  requests,
  loadError = false,
}: {
  requests: StorefrontOrderRequest[];
  loadError?: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  async function handleAction(requestId: string, action: "accept" | "decline") {
    if (busyId) return;
    const confirmation = action === "accept"
      ? "Accept this request and create a draft order? XiAV will not deduct stock or record payment."
      : "Decline this customer request?";
    if (!window.confirm(confirmation)) return;

    setBusyId(requestId);
    setNotice(action === "accept" ? "Creating draft order…" : "Declining request…");
    try {
      const result = await manageStorefrontOrderRequest(requestId, action);
      setNotice(result.message);
      if (result.ok) router.refresh();
    } catch {
      setNotice("XiAV could not confirm the result. Refresh the page before retrying.");
    } finally {
      setBusyId("");
    }
  }

  const pending = requests.filter((request) => request.status === "new");
  const completed = requests.filter((request) => request.status !== "new");

  return (
    <section className="storefront-request-queue">
      <div className="module-page-heading storefront-queue-heading">
        <div>
          <p className="eyebrow">CUSTOMER CHANNEL</p>
          <h2>Online storefront requests</h2>
          <p className="muted">Review customer selections and decide whether to create a draft order.</p>
        </div>
        <span className="storefront-queue-count">{pending.length} awaiting review</span>
      </div>

      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {loadError && (
        <p className="inline-notice error-notice">
          XiAV could not load online customer requests. Refresh the page or check your workspace access.
        </p>
      )}

      {!loadError && requests.length === 0 ? (
        <div className="module-empty storefront-queue-empty">
          <h3>No online requests yet</h3>
          <p>When a customer places a request through a published storefront, it will appear here for review.</p>
          <a href="/dashboard/storefront">Manage your storefront →</a>
        </div>
      ) : (
        <>
          {pending.length > 0 && (
            <div className="storefront-request-list">
              {pending.map((request) => (
                <article className="storefront-request-card" key={request.id}>
                  <header className="storefront-request-card-heading">
                    <div>
                      <span className="eyebrow">{request.request_number} · {request.workspace_name}</span>
                      <h3>{request.customer_name}</h3>
                      <a href={"tel:" + request.customer_phone}>{request.customer_phone}</a>
                    </div>
                    <span className="module-status module-status-warning">Awaiting review</span>
                  </header>

                  <div className="storefront-request-lines">
                    {request.items.map((line) => (
                      <div className="storefront-request-line" key={line.product_id}>
                        <span>{line.product_name} · {Number(line.quantity).toLocaleString("en-UG")} {line.unit}</span>
                        <strong>{formatPrice(Number(line.line_total), request.currency)}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="storefront-request-estimate">
                    <span>Customer's estimated total</span>
                    <strong>{formatPrice(Number(request.estimated_total), request.currency)}</strong>
                  </div>
                  {request.customer_note && (
                    <p className="storefront-request-note"><strong>Customer note:</strong> {request.customer_note}</p>
                  )}
                  <p className="storefront-request-date">Received {new Date(request.created_at).toLocaleString("en-UG")}</p>
                  <div className="storefront-request-actions">
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => handleAction(request.id, "decline")}
                      disabled={Boolean(busyId)}
                    >
                      Decline
                    </button>
                    <button
                      className="button button-primary"
                      type="button"
                      onClick={() => handleAction(request.id, "accept")}
                      disabled={Boolean(busyId)}
                    >
                      {busyId === request.id ? "Processing…" : "Accept & create draft"}
                    </button>
                  </div>
                  <p className="module-helper">Acceptance creates a draft order using current product prices. XiAV does not reserve stock, deduct inventory or mark payment as received.</p>
                </article>
              ))}
            </div>
          )}

          {completed.length > 0 && (
            <details className="storefront-request-history">
              <summary>Previous requests ({completed.length})</summary>
              <div className="storefront-request-history-list">
                {completed.map((request) => (
                  <article key={request.id}>
                    <div>
                      <strong>{request.request_number} · {request.customer_name}</strong>
                      <span>{request.workspace_name} · {new Date(request.created_at).toLocaleDateString("en-UG")}</span>
                    </div>
                    <span className={request.status === "converted" ? "module-status module-status-active" : "module-status"}>
                      {request.status === "converted" ? "Draft order created" : "Declined"}
                    </span>
                  </article>
                ))}
              </div>
            </details>
          )}

          {pending.length === 0 && completed.length > 0 && (
            <div className="module-empty storefront-queue-empty">
              <h3>All requests have been reviewed</h3>
              <p>New online requests will appear here.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
