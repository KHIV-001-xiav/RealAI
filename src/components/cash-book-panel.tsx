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
import { useI18n } from "@/components/i18n-provider";

type WorkspaceChoice = { id: string; name: string; default_currency: string; role: string };
type EntryRow = {
  id: string;
  kind: CashBookKind;
  amount: number;
  currency: string;
  description: string;
  category: string | null;
  occurred_on: string;
  receipt_status?: "recorded" | "reversed";
};

const CATEGORY_KEYS: Record<string, string> = {
  "Customer payment": "cash.catCustomerPayment",
  "Customer refund": "cash.catCustomerRefund",
  "Shop sales": "cash.catShopSales",
  "Market sales": "cash.catMarketSales",
  "Customer paid later": "cash.catPaidLater",
  "Other money in": "cash.catOtherIn",
  "Stock to sell": "cash.catStock",
  Transport: "cash.catTransport",
  Rent: "cash.catRent",
  "Airtime and data": "cash.catAirtime",
  Wages: "cash.catWages",
  Food: "cash.catFood",
  "Other money out": "cash.catOtherOut",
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
  const { t } = useI18n();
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
    setNotice(t("cash.saving"));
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
      setNotice(t("cash.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="cash-book-panel" aria-labelledby="cash-book-title">
      <div className="cash-book-heading">
        <div>
          <p className="eyebrow">{t("cash.todayEyebrow")}</p>
          <h2 id="cash-book-title">{t("cash.heading")}</h2>
          <p className="muted">{t("cash.tapHelp")}</p>
        </div>
      </div>

      <div className="cash-book-totals">
        <article>
          <span>{t("cash.todayIn")}</span>
          <strong>{formatMoney(today.moneyIn, currency)}</strong>
        </article>
        <article>
          <span>{t("cash.todayOut")}</span>
          <strong>{formatMoney(today.moneyOut, currency)}</strong>
        </article>
        <article>
          <span>{t("cash.todayKept")}</span>
          <strong>{formatMoney(today.kept, currency)}</strong>
        </article>
        <article>
          <span>{t("cash.weekKept")}</span>
          <strong>{formatMoney(week.kept, currency)}</strong>
          <small>{t("cash.weekLine", { in: formatMoney(week.moneyIn, currency), out: formatMoney(week.moneyOut, currency) })}</small>
        </article>
      </div>

      {unavailable ? (
        <p className="inline-notice" role="status">{t("cash.needsUpdate")}</p>
      ) : (
        <>
          <div className="cash-book-taps">
            <button className="button button-primary cash-book-tap" type="button" onClick={() => setKind("sale")}>
              {t("cash.saleTap")}
            </button>
            <button className="button button-secondary cash-book-tap" type="button" onClick={() => setKind("expense")}>
              {t("cash.expenseTap")}
            </button>
          </div>

          {kind && (
            <form className="module-form-card" onSubmit={save}>
              <h3>{kind === "sale" ? t("cash.recordSale") : t("cash.recordExpense")}</h3>
              {writable.length > 1 && (
                <label className="field">
                  <span>{t("cash.myBusiness")}</span>
                  <select value={workspaceId} onChange={(event) => setWorkspaceId(event.target.value)} required>
                    <option value="">{t("cash.chooseBusiness")}</option>
                    {writable.map((workspace) => (
                      <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span>{t("cash.amount", { currency })}</span>
                <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={t("cash.amountPlaceholder")} required />
              </label>
              <label className="field">
                <span>{t("cash.whatFor")}</span>
                <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={180} placeholder={kind === "sale" ? t("cash.salePlaceholder") : t("cash.expensePlaceholder")} required />
              </label>
              <label className="field">
                <span>{t("cash.category")}</span>
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">{t("cash.noCategory")}</option>
                  {categories.map((item) => <option key={item} value={item}>{t(CATEGORY_KEYS[item] ?? item)}</option>)}
                </select>
              </label>
              <div className="module-form-actions">
                <button className="button button-secondary" type="button" onClick={() => setKind(null)} disabled={saving}>{t("common.cancel")}</button>
                <button className="button button-primary" type="submit" disabled={saving || !workspaceId}>{saving ? t("cash.saving") : t("common.save")}</button>
              </div>
            </form>
          )}
        </>
      )}

      {notice && <p className="inline-notice" role="status">{notice}</p>}

      <div className="cash-book-recent">
        <h3>{t("cash.latest")}</h3>
        {recent.length === 0 ? (
          <p className="muted">{t("cash.empty")}</p>
        ) : (
          <ul>
            {recent.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.receipt_status === "reversed" ? "Reversed" : entry.kind === "sale" ? t("home.moneyIn") : t("home.moneyOut")} · {formatMoney(Number(entry.amount), entry.currency)}</strong>
                <span>{entry.receipt_status === "reversed" ? t("cash.paymentReversed") + " · " : ""}{entry.description}{entry.category ? " · " + t(CATEGORY_KEYS[entry.category] ?? entry.category) : ""}</span>
                <small>{entry.occurred_on}</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
