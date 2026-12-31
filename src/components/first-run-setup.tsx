"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { createProductWithApproval } from "@/app/dashboard/agent-actions";
import { useI18n } from "@/components/i18n-provider";

function makeProductCode(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 8) || "ITEM";
  return base + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
}

export function FirstRunSetup({
  hasBusiness,
  hasProduct,
  workspaceId,
}: {
  hasBusiness: boolean;
  hasProduct: boolean;
  workspaceId: string;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const step = !hasBusiness ? 1 : !hasProduct ? 2 : 3;
  const [productCategory, setProductCategory] = useState("");
  const [productName, setProductName] = useState("");
  const [unit, setUnit] = useState("piece");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  if (step === 3) return null;

  async function saveFirstProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || saving) return;
    setSaving(true);
    setNotice(t("firstRun.savingFirst"));
    try {
      const result = await createProductWithApproval({
        organizationId: workspaceId,
        name: productName,
        sku: makeProductCode(productName),
        category: productCategory.trim(),
        unit: unit.trim() || "piece",
        sellingPrice: Number(price),
        reorderLevel: 2,
        initialQuantity: Number(stock || 0),
      });
      setNotice(result.ok ? t("firstRun.firstSaved") : result.message);
      if (result.ok) router.refresh();
    } catch {
      setNotice(t("firstRun.firstFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="first-run-setup" aria-labelledby="first-run-title">
      <p className="eyebrow">{t("firstRun.eyebrow")}</p>
      <h2 id="first-run-title">{t("firstRun.title")}</h2>
      <ol className="first-run-progress">
        <li className={step >= 1 ? "is-current" : ""}>{t("firstRun.stepBusiness")}</li>
        <li className={step >= 2 ? "is-current" : ""}>{t("firstRun.stepSell")}</li>
        <li>{t("firstRun.stepProduct")}</li>
      </ol>

      {step === 1 && (
        <form action={createWorkspaceAction} className="workspace-form">
          <p className="muted">{t("firstRun.businessHelp")}</p>
          <label className="field">
            <span>{t("firstRun.businessName")}</span>
            <input name="name" type="text" minLength={2} maxLength={120} placeholder={t("firstRun.businessPlaceholder")} required />
          </label>
          <button className="button button-primary" type="submit">{t("firstRun.saveBusiness")}</button>
        </form>
      )}

      {step === 2 && (
        <form className="workspace-form" onSubmit={saveFirstProduct}>
          <p className="muted">{t("firstRun.sellHelp")}</p>
          <label className="field">
            <span>{t("firstRun.whatSell")}</span>
            <input value={productCategory} onChange={(event) => setProductCategory(event.target.value)} maxLength={100} placeholder={t("firstRun.whatSellPlaceholder")} required />
          </label>
          <label className="field">
            <span>{t("firstRun.firstProduct")}</span>
            <input value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={160} placeholder={t("firstRun.firstProductPlaceholder")} required />
          </label>
          <label className="field">
            <span>{t("firstRun.unit")}</span>
            <input value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={24} placeholder={t("firstRun.unitPlaceholder")} required />
          </label>
          <label className="field">
            <span>{t("firstRun.sellingPrice")}</span>
            <input type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} placeholder={t("firstRun.pricePlaceholder")} required />
          </label>
          <label className="field">
            <span>{t("firstRun.howMany")}</span>
            <input type="number" inputMode="decimal" min={0} max={1000000000} step="0.001" value={stock} onChange={(event) => setStock(event.target.value)} placeholder={t("firstRun.stockPlaceholder")} />
          </label>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? t("common.saving") : t("firstRun.saveFirstProduct")}</button>
        </form>
      )}
    </section>
  );
}
