"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addReportedPayment,
  importReportedPayments,
  linkReportedPaymentToOrder,
} from "@/app/dashboard/payment-reconciliation-actions";
import {
  parsePaymentStatementCsv,
  type PaymentReportDraft,
  type ReconciliationProvider,
} from "@/lib/payments/reconciliation";

type Workspace = { id: string; name: string; role: string; currency: string };
type Order = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  total_amount: number;
  currency: string;
  customer_name: string;
};
type PaymentReport = {
  id: string;
  provider: ReconciliationProvider;
  provider_reference: string | null;
  amount: number;
  currency: string;
  transaction_at: string;
  payer_label: string | null;
  note: string | null;
  source: "manual" | "csv";
  match_status: "reported" | "matched";
  matched_order_id: string | null;
  created_at: string;
};

const PROVIDERS: Array<{ value: ReconciliationProvider; label: string }> = [
  { value: "mtn_momo", label: "MTN MoMo" },
  { value: "airtel_money", label: "Airtel Money" },
  { value: "bank", label: "Bank transfer" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

function money(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return currency + " " + value.toLocaleString("en-UG");
  }
}

function localDateTimeValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function providerLabel(provider: ReconciliationProvider): string {
  return PROVIDERS.find((item) => item.value === provider)?.label ?? "Other";
}

function downloadTemplate() {
  const content = [
    "transaction_date,reference,amount,currency,payer,note",
    "2026-12-30T09:15:00+03:00,TXN123456,\"45,000\",UGX,Customer,\"Rice order\"",
    "",
  ].join("\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "xiav-payment-statement-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function PaymentReconciliationPanel({
  workspace,
  orders,
  reports,
  serviceAvailable,
  reportsAvailable,
}: {
  workspace?: Workspace;
  orders: Order[];
  reports: PaymentReport[];
  serviceAvailable: boolean;
  reportsAvailable: boolean;
}) {
  const router = useRouter();
  const [provider, setProvider] = useState<ReconciliationProvider>("mtn_momo");
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(workspace?.currency ?? "UGX");
  const [transactionAt, setTransactionAt] = useState(() => localDateTimeValue(new Date()));
  const [payer, setPayer] = useState("");
  const [note, setNote] = useState("");
  const [csvRows, setCsvRows] = useState<PaymentReportDraft[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [csvFileName, setCsvFileName] = useState("");
  const [selectedOrders, setSelectedOrders] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [busyReport, setBusyReport] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (workspace?.currency) setCurrency(workspace.currency);
  }, [workspace?.id, workspace?.currency]);

  const canWrite = ["owner", "admin", "manager", "staff"].includes(workspace?.role ?? "");
  const orderById = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);
  const reportedCount = reports.filter((report) => report.match_status === "reported").length;
  const linkedCount = reports.filter((report) => report.match_status === "matched").length;

  function showMessage(message: string, failed = false) {
    setNotice(message);
    setNoticeError(failed);
  }

  function finishSuccessfulAction() {
    router.refresh();
    setCsvRows([]);
    setCsvErrors([]);
    setCsvFileName("");
  }

  function saveManualEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !canWrite || isPending) return;
    const parsedAmount = Number(amount);
    const parsedDate = new Date(transactionAt);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || Number.isNaN(parsedDate.getTime())) {
      showMessage("Enter a valid amount and transaction date.", true);
      return;
    }

    startTransition(async () => {
      const result = await addReportedPayment({
        organizationId: workspace.id,
        provider,
        row: {
          providerReference: reference.trim(),
          amount: parsedAmount,
          currency,
          transactionAt: parsedDate.toISOString(),
          payerLabel: payer.trim(),
          note: note.trim(),
        },
      });
      showMessage(result.message, !result.ok);
      if (result.ok) {
        setReference("");
        setAmount("");
        setPayer("");
        setNote("");
        finishSuccessfulAction();
      }
    });
  }

  async function readCsv(file: File | undefined) {
    setCsvRows([]);
    setCsvErrors([]);
    setCsvFileName("");
    if (!file) return;
    if (!workspace) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setCsvErrors(["Choose a CSV file exported from your bank or mobile-money statement."]);
      return;
    }
    if (file.size > 1_000_000) {
      setCsvErrors(["The CSV is larger than 1 MB. Split it into smaller files."]);
      return;
    }

    try {
      const text = await file.text();
      const parsed = parsePaymentStatementCsv(text, workspace.currency);
      setCsvFileName(file.name);
      setCsvErrors(parsed.errors);
      setCsvRows(parsed.rows);
      if (parsed.errors.length) showMessage("The statement needs corrections before import.", true);
      else showMessage(parsed.rows.length + " transaction(s) ready to review. They are not verified.");
    } catch {
      setCsvErrors(["XiAV could not read this CSV file."]);
    }
  }

  function importCsv() {
    if (!workspace || !canWrite || isPending || csvRows.length === 0) return;
    startTransition(async () => {
      const result = await importReportedPayments({
        organizationId: workspace.id,
        provider,
        rows: csvRows,
      });
      showMessage(result.message, !result.ok);
      if (result.ok) finishSuccessfulAction();
    });
  }

  function linkReport(report: PaymentReport) {
    if (!workspace || !canWrite || isPending) return;
    const candidates = orders.filter((order) =>
      order.status !== "cancelled" &&
      order.payment_status === "unpaid" &&
      Math.round(order.total_amount * 100) === Math.round(report.amount * 100) &&
      order.currency.toUpperCase() === report.currency.toUpperCase()
    );
    const orderId = selectedOrders[report.id] || candidates[0]?.id;
    if (!orderId) {
      showMessage("No unpaid order has the same amount and currency.", true);
      return;
    }
    setBusyReport(report.id);
    startTransition(async () => {
      const result = await linkReportedPaymentToOrder({ reportId: report.id, orderId });
      setBusyReport("");
      showMessage(result.message, !result.ok);
      if (result.ok) finishSuccessfulAction();
    });
  }

  if (!workspace) return null;

  return (
    <section className="module-card" style={{ marginTop: 16 }}>
      <p className="eyebrow">MOBILE MONEY & BANK RECONCILIATION</p>
      <h2>Match payments to orders</h2>
      <p className="muted">
        Bring in the transactions already recorded by your business. XiAV checks for duplicate references and matching order totals.
      </p>

      <div className="module-stats" style={{ margin: "14px 0" }}>
        <article className="module-stat">
          <span>REPORTED · NOT LINKED</span>
          <strong>{reportedCount}</strong>
        </article>
        <article className="module-stat">
          <span>LINKED · NOT VERIFIED</span>
          <strong>{linkedCount}</strong>
        </article>
      </div>

      <div className="module-empty" style={{ marginBottom: 16 }}>
        <strong>Important: reported is not verified.</strong>
        <p>
          A manual entry or uploaded statement is evidence reported by your business. Linking it to an order only associates the records. It does not confirm that funds settled and it never marks an order as paid. Only an authoritative provider confirmation can do that.
        </p>
      </div>

      {!serviceAvailable || !reportsAvailable ? (
        <div className="module-empty">
          <h3>Reconciliation setup is not ready</h3>
          <p>
            The secure payment-report database is not available yet. Existing Pesapal checkout and payment verification are unchanged.
          </p>
        </div>
      ) : (
        <>
          {canWrite ? (
            <>
              <div className="payments-connect-form">
                <h3>Record a payment you received</h3>
                <form onSubmit={saveManualEntry}>
                  <label className="field">
                    Payment channel
                    <select value={provider} onChange={(event) => setProvider(event.target.value as ReconciliationProvider)} disabled={isPending}>
                      {PROVIDERS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    Transaction reference <span className="muted">(optional for cash)</span>
                    <input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} autoComplete="off" disabled={isPending} placeholder="e.g. MTN receipt number" />
                  </label>
                  <label className="field">
                    Amount
                    <input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required disabled={isPending} placeholder="45000" />
                  </label>
                  <label className="field">
                    Currency
                    <input value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} maxLength={3} required disabled={isPending} />
                  </label>
                  <label className="field">
                    Date and time received
                    <input type="datetime-local" value={transactionAt} onChange={(event) => setTransactionAt(event.target.value)} required disabled={isPending} />
                  </label>
                  <label className="field">
                    Sender or payer <span className="muted">(optional)</span>
                    <input value={payer} onChange={(event) => setPayer(event.target.value)} maxLength={120} disabled={isPending} placeholder="Customer name or phone label" />
                  </label>
                  <label className="field">
                    Note <span className="muted">(optional)</span>
                    <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} disabled={isPending} placeholder="What was this payment for?" />
                  </label>
                  <button className="button button-primary" type="submit" disabled={isPending || !amount.trim() || !/^[A-Z]{3}$/.test(currency)}>
                    {isPending ? "Saving…" : "Save as reported"}
                  </button>
                </form>
              </div>

              <div className="payments-connect-form" style={{ marginTop: 18 }}>
                <h3>Import a mobile-money or bank statement</h3>
                <p className="module-helper">Select the payment channel, download the CSV template, then choose a statement file. Up to 100 rows per import.</p>
                <button className="button button-secondary" type="button" onClick={downloadTemplate} disabled={isPending}>Download CSV template</button>
                <label className="field" style={{ marginTop: 12 }}>
                  CSV statement
                  <input type="file" accept=".csv,text/csv" disabled={isPending} onChange={(event) => void readCsv(event.target.files?.[0])} />
                </label>
                {csvFileName ? <p className="module-helper">Selected: {csvFileName}</p> : null}
                {csvErrors.length ? (
                  <ul className="module-helper">{csvErrors.map((error, index) => <li key={index}>{error}</li>)}</ul>
                ) : null}
                {csvRows.length ? (
                  <>
                    <p><strong>{csvRows.length} transaction(s) ready to import.</strong> All will be saved as reported, not verified.</p>
                    <button className="button button-primary" type="button" disabled={isPending} onClick={importCsv}>
                      {isPending ? "Importing…" : "Import reported transactions"}
                    </button>
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <p className="module-helper">Your role can view payment reconciliation, but only workspace owners, admins, managers or staff can add or link records.</p>
          )}

          {notice ? (
            <p className={noticeError ? "inline-notice error-notice" : "inline-notice success-notice"} role="status" style={{ marginTop: 14 }}>
              {notice}
            </p>
          ) : null}

          <div style={{ marginTop: 22 }}>
            <h3>Reported transactions</h3>
            {reports.length ? (
              <div className="payments-order-list">
                {reports.map((report) => {
                  const linkedOrder = report.matched_order_id ? orderById.get(report.matched_order_id) : undefined;
                  const candidates = orders.filter((order) =>
                    order.status !== "cancelled" &&
                    order.payment_status === "unpaid" &&
                    Math.round(order.total_amount * 100) === Math.round(report.amount * 100) &&
                    order.currency.toUpperCase() === report.currency.toUpperCase()
                  );
                  const selectedOrderId = selectedOrders[report.id] || candidates[0]?.id || "";
                  return (
                    <article className="payments-order-row" key={report.id}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>{providerLabel(report.provider)} · {money(report.amount, report.currency)}</strong>
                        <p>{report.provider_reference || "No reference"} · {report.payer_label || "Payer not named"}</p>
                        <span className="module-status module-status-warning">
                          {report.match_status === "matched" ? "Linked · not verified" : "Reported · not verified"}
                        </span>
                        {linkedOrder ? <p className="module-helper">Linked to {linkedOrder.order_number}. Order still shows unpaid until provider verification.</p> : null}
                        <p className="module-helper">
                          {new Date(report.transaction_at).toLocaleString("en-UG")} · {report.source === "csv" ? "Statement import" : "Manual entry"}
                        </p>
                        {report.note ? <p className="module-helper">{report.note}</p> : null}
                      </div>
                      {report.match_status === "reported" && canWrite ? (
                        <div style={{ minWidth: 180 }}>
                          {candidates.length ? (
                            <>
                              <label className="field">
                                Possible order
                                <select
                                  value={selectedOrderId}
                                  onChange={(event) => setSelectedOrders((current) => ({ ...current, [report.id]: event.target.value }))}
                                  disabled={isPending}
                                >
                                  {candidates.map((order) => (
                                    <option key={order.id} value={order.id}>{order.order_number} · {order.customer_name}</option>
                                  ))}
                                </select>
                              </label>
                              <button className="button button-secondary" type="button" onClick={() => linkReport(report)} disabled={isPending || busyReport === report.id}>
                                {busyReport === report.id ? "Linking…" : "Link to order"}
                              </button>
                            </>
                          ) : (
                            <p className="module-helper">No exact unpaid order match yet. Check the amount or keep this transaction unlinked.</p>
                          )}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="module-helper">No reported payments yet. Start by adding one manually or importing a statement.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
