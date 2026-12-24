"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recordCashBookEntry } from "@/app/dashboard/cash-book-actions";
import {
  CASH_BOOK_EXPENSE_CATEGORIES,
  CASH_BOOK_SALE_CATEGORIES,
  formatMoney,
  resolveCurrency,
  type CashBookKind,
  type CashBookTotals,
} from "@/lib/cash-book/totals";

type WorkspaceChoice = { id: string; name: string; default_currency: string; role: string };
type EntryRow = {
  id: string;
  kind: CashBookKind;
  amount: number;
  currency: string;
  description: string;
  category: string | null;
  occurred_on: string;
};

export function CashBookPanel({
  workspaces,
  today,
  week,
  entries,
  unavailable,
}: {
  workspaces: WorkspaceChoice[];
  today: CashBookTotals;
  week: CashBookTotals;
  entries: EntryRow[];
  unavailable: boolean;
}) {
  const router = useRouter();
  const writable = workspaces.filter((workspace) => ["owner", "admin", "manager", "staff"].includes(workspace.role));
  const [kind, setKind] = useState<CashBookKind | null>(null);
  const [workspaceId, setWorkspaceId] = useState(writable.length === 1 ? writable[0].id : "");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const currency = resolveCurrency(workspaces[0]?.default_currency || today.currency);
  const categories = kind === "expense" ? CASH_BOOK_EXPENSE_CATEGORIES : CASH_BOOK_SALE_CATEGORIES;

  const recent = useMemo(() => entries.slice(0, 8), [entries]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!kind || saving) return;
    setSaving(true);
    setNotice("Saving…");
    try {
      const result = await recordCashBookEntry({
        organizationId: workspaceId,
        kind,
        amount: Number(amount),
        description,
        category,
      });
      setNotice(result.message);
      if (result.ok) {
        setAmount("");
        setDescription("");
        setCategory("");
        setKind(null);
        router.refresh();
      }
    } catch {
      setNotice("XiAV could not save that money record. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="cash-book-panel" aria-labelledby="cash-book-title">
      <div className="cash-book-heading">
        <div>
          <p className="eyebrow">TODAY'S MONEY</p>
          <h2 id="cash-book-title">Money in, money out, what you kept</h2>
          <p className="muted">Tap Sale or Expense. Confirmed orders already count as money in. XiAV only shows real records.</p>
        </div>
      </div>

      <div className="cash-book-totals">
        <article>
          <span>Today · Money in</span>
          <strong>{formatMoney(today.moneyIn, currency)}</strong>
        </article>
        <article>
          <span>Today · Money out</span>
          <strong>{formatMoney(today.moneyOut, currency)}</strong>
        </article>
        <article>
          <span>Today · What you kept</span>
          <strong>{formatMoney(today.kept, currency)}</strong>
        </article>
        <article>
          <span>This week · What you kept</span>
          <strong>{formatMoney(week.kept, currency)}</strong>
          <small>Money in {formatMoney(week.moneyIn, currency)} · Money out {formatMoney(week.moneyOut, currency)}</small>
        </article>
      </div>

      {unavailable ? (
        <p className="inline-notice" role="status">
          Extra sales and expenses need a small database update. Confirmed orders still count as money in.
        </p>
      ) : (
        <>
          <div className="cash-book-taps">
            <button className="button button-primary cash-book-tap" type="button" onClick={() => setKind("sale")}>
              Sale · money in
            </button>
            <button className="button button-secondary cash-book-tap" type="button" onClick={() => setKind("expense")}>
              Expense · money out
            </button>
          </div>

          {kind && (
            <form className="module-form-card" onSubmit={save}>
              <h3>{kind === "sale" ? "Record a sale" : "Record an expense"}</h3>
              {writable.length > 1 && (
                <label className="field">
                  <span>My business</span>
                  <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} required>
                    <option value="">Choose your business</option>
                    {writable.map((workspace) => (
                      <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span>Amount ({currency})</span>
                <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="e.g. 15000" required />
              </label>
              <label className="field">
                <span>What was it for?</span>
                <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder={kind === "sale" ? "e.g. 2 bags of maize flour" : "e.g. boda to the market"} required />
              </label>
              <label className="field">
                <span>Category (optional)</span>
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">No category</option>
                  {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <div className="module-form-actions">
                <button className="button button-secondary" type="button" onClick={() => setKind(null)} disabled={saving}>Cancel</button>
                <button className="button button-primary" type="submit" disabled={saving || !workspaceId}>{saving ? "Saving…" : "Save"}</button>
              </div>
            </form>
          )}
        </>
      )}

      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <div className="cash-book-recent">
        <h3>Latest money records</h3>
        {recent.length === 0 ? (
          <p className="muted">No extra sales or expenses yet. Tap Sale or Expense to write the first one. Confirmed orders still show in Money in.</p>
        ) : (
          <ul>
            {recent.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.kind === "sale" ? "Money in" : "Money out"} · {formatMoney(Number(entry.amount), entry.currency)}</strong>
                <span>{entry.description}{entry.category ? " · " + entry.category : ""}</span>
                <small>{entry.occurred_on}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
