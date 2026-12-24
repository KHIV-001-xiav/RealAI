"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createWorkspaceAction } from "@/app/dashboard/actions";
import { createProductWithApproval } from "@/app/dashboard/agent-actions";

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
  const step = !hasBusiness ? 1 : !hasProduct ? 2 : 3;
  const [whatYouSell, setWhatYouSell] = useState("");
  const [productName, setProductName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  if (step === 3) return null;

  async function saveFirstProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || saving) return;
    setSaving(true);
    setNotice("Saving your first product…");
    try {
      const result = await createProductWithApproval({
        organizationId: workspaceId,
        name: productName,
        sku: makeProductCode(productName),
        category: whatYouSell,
        unit: "piece",
        sellingPrice: Number(price),
        reorderLevel: 2,
        initialQuantity: Number(stock || 0),
      });
      setNotice(result.ok ? "Your first product is saved. You can now record sales." : result.message);
      if (result.ok) router.refresh();
    } catch {
      setNotice("XiAV could not save that product. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="first-run-setup" aria-labelledby="first-run-title">
      <p className="eyebrow">SET UP XIAV</p>
      <h2 id="first-run-title">Let’s get your shop ready</h2>
      <ol className="first-run-progress">
        <li className={step >= 1 ? "is-current" : ""}>1. Business name</li>
        <li className={step >= 2 ? "is-current" : ""}>2. What you sell</li>
        <li>3. First product</li>
      </ol>

      {step === 1 && (
        <form action={createWorkspaceAction} className="workspace-form">
          <p className="muted">Write the name customers know you by. You can add products next.</p>
          <label className="field">
            <span>Business name</span>
            <input name="name" type="text" minLength={2} maxLength={120} placeholder="e.g. Nakato Shop" required />
          </label>
          <button className="button button-primary" type="submit">Save my business</button>
        </form>
      )}

      {step === 2 && (
        <form className="workspace-form" onSubmit={saveFirstProduct}>
          <p className="muted">Tell XiAV what you sell, then add one product with its price.</p>
          <label className="field">
            <span>What do you sell?</span>
            <input value={whatYouSell} onChange={(event) => setWhatYouSell(event.target.value)} maxLength={100} placeholder="e.g. maize flour, soap, clothes" required />
          </label>
          <label className="field">
            <span>First product name</span>
            <input value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={160} placeholder="e.g. Maize flour 2kg" required />
          </label>
          <label className="field">
            <span>Selling price (UGX)</span>
            <input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="e.g. 5000" required />
          </label>
          <label className="field">
            <span>How many do you have now?</span>
            <input inputMode="decimal" value={stock} onChange={(event) => setStock(event.target.value)} placeholder="e.g. 20" />
          </label>
          {notice && <p className="inline-notice" role="status">{notice}</p>}
          <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save first product"}</button>
        </form>
      )}
    </section>
  );
}
