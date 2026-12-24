"use client";

import { useState } from "react";
import {
  linkProductSupplier,
  receiveSupplyOrder,
  saveBuyerConfirmDays,
  saveDeliveryRider,
  saveShopPickupLocation,
  saveShopSupplier,
} from "@/app/dashboard/loop-actions";
import { LocationPicker, type PickedLocation } from "@/components/maps/location-picker";
import { supplyTimeline } from "@/lib/timeline/steps";
import { useI18n } from "@/components/i18n-provider";

type Workspace = { id: string; name: string; role: string };
type Product = { id: string; name: string; organization_id: string; reorder_level: number };
type Supplier = {
  id: string; organization_id: string; name: string; phone: string | null; whatsapp: string | null;
  email: string | null; supplies_what: string | null; usual_price: number | null; lead_time_days: number; kind: string;
};
type Rider = {
  id: string; organization_id: string; name: string; phone: string; area_landmark: string | null;
  latitude: number | null; longitude: number | null;
};
type PurchaseOrder = {
  id: string; organization_id: string; po_number: string; status: string; product_name_snapshot: string;
  quantity: number; unit_snapshot: string; public_token: string | null;
};

export function ShopLoopManager({
  mode,
  workspaces,
  products,
  suppliers,
  riders,
  purchaseOrders,
}: {
  mode: "suppliers" | "riders" | "supplies";
  workspaces: Workspace[];
  products: Product[];
  suppliers: Supplier[];
  riders: Rider[];
  purchaseOrders: PurchaseOrder[];
}) {
  const { t, messages } = useI18n();
  const workspace = workspaces[0];
  const [notice, setNotice] = useState("");
  const [pickup, setPickup] = useState<PickedLocation>({ landmark: "", latitude: null, longitude: null });
  const [riderBase, setRiderBase] = useState<PickedLocation>({ landmark: "", latitude: null, longitude: null });

  if (!workspace) return <p className="muted">{t("riders.saveBusiness")}</p>;

  async function onSupplier(formData: FormData) {
    const result = await saveShopSupplier({
      organizationId: workspace.id,
      name: String(formData.get("name") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      whatsapp: String(formData.get("whatsapp") ?? ""),
      email: String(formData.get("email") ?? ""),
      suppliesWhat: String(formData.get("supplies") ?? ""),
      usualPrice: formData.get("price") ? Number(formData.get("price")) : null,
      leadTimeDays: Number(formData.get("lead") ?? 3),
      kind: String(formData.get("kind") ?? "finished_goods") as "raw_material" | "finished_goods" | "both",
    });
    setNotice(result.message);
  }

  async function onLink(formData: FormData) {
    const result = await linkProductSupplier({
      productId: String(formData.get("productId") ?? ""),
      supplierId: String(formData.get("supplierId") ?? ""),
      reorderLevel: Number(formData.get("reorderLevel") ?? 0),
      reorderQuantity: Number(formData.get("reorderQuantity") ?? 0),
    });
    setNotice(result.message);
  }

  async function onRider(formData: FormData) {
    const result = await saveDeliveryRider({
      organizationId: workspace.id,
      name: String(formData.get("name") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      areaLandmark: riderBase.landmark,
      latitude: riderBase.latitude,
      longitude: riderBase.longitude,
    });
    setNotice(result.message);
  }

  return (
    <section className="module-page">
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      {mode === "riders" && (
        <>
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">{t("riders.eyebrow")}</p>
              <h1>{t("riders.title")}</h1>
              <p className="muted">{t("riders.help")}</p>
            </div>
          </div>
          <div className="loop-card">
            <h2>{t("riders.pickupLocation")}</h2>
            <LocationPicker label={t("riders.pickupLandmark")} value={pickup} onChange={setPickup} />
            <button className="button button-primary" type="button" onClick={() => void saveShopPickupLocation({
              organizationId: workspace.id,
              landmark: pickup.landmark,
              latitude: pickup.latitude,
              longitude: pickup.longitude,
            }).then((result) => setNotice(result.message))}>{t("riders.saveShop")}</button>
          </div>
          <form className="loop-card loop-form" action={(formData) => void onRider(formData)}>
            <h2>{t("riders.addRider")}</h2>
            <label className="field"><span>{t("riders.name")}</span><input name="name" required /></label>
            <label className="field"><span>{t("riders.phone")}</span><input name="phone" required /></label>
            <LocationPicker label={t("riders.riderBase")} value={riderBase} onChange={setRiderBase} />
            <button className="button button-primary" type="submit">{t("riders.saveRider")}</button>
          </form>
          <div className="loop-list">
            {riders.map((rider) => (
              <article key={rider.id} className="loop-card">
                <strong>{rider.name}</strong>
                <p>{rider.phone}</p>
                <p className="muted">{rider.area_landmark || t("riders.noLandmark")}</p>
              </article>
            ))}
          </div>
        </>
      )}
      {mode === "suppliers" && (
        <>
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">{t("suppliers.eyebrow")}</p>
              <h1>{t("suppliers.title")}</h1>
              <p className="muted">{t("suppliers.help")}</p>
            </div>
          </div>
          <form className="loop-card loop-form" action={(formData) => void onSupplier(formData)}>
            <label className="field"><span>{t("suppliers.name")}</span><input name="name" required /></label>
            <label className="field"><span>{t("suppliers.phone")}</span><input name="phone" /></label>
            <label className="field"><span>{t("suppliers.whatsapp")}</span><input name="whatsapp" /></label>
            <label className="field"><span>{t("suppliers.email")}</span><input name="email" type="email" /></label>
            <label className="field"><span>{t("suppliers.suppliesWhat")}</span><input name="supplies" /></label>
            <label className="field"><span>{t("suppliers.usualPrice")}</span><input name="price" type="number" min="0" /></label>
            <label className="field"><span>{t("suppliers.leadDays")}</span><input name="lead" type="number" min="0" defaultValue={3} /></label>
            <label className="field"><span>{t("suppliers.kind")}</span>
              <select name="kind" defaultValue="finished_goods">
                <option value="raw_material">{t("suppliers.raw")}</option>
                <option value="finished_goods">{t("suppliers.finished")}</option>
                <option value="both">{t("suppliers.both")}</option>
              </select>
            </label>
            <button className="button button-primary" type="submit">{t("suppliers.save")}</button>
          </form>
          <form className="loop-card loop-form" action={(formData) => void onLink(formData)}>
            <h2>{t("suppliers.linkTitle")}</h2>
            <label className="field"><span>{t("suppliers.product")}</span>
              <select name="productId">{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            </label>
            <label className="field"><span>{t("suppliers.supplier")}</span>
              <select name="supplierId">{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            </label>
            <label className="field"><span>{t("suppliers.reorderWhen")}</span><input name="reorderLevel" type="number" min="0" defaultValue={5} /></label>
            <label className="field"><span>{t("suppliers.reorderQty")}</span><input name="reorderQuantity" type="number" min="0" defaultValue={10} /></label>
            <button className="button button-primary" type="submit">{t("suppliers.saveLink")}</button>
          </form>
          <div className="loop-list">
            {suppliers.map((supplier) => (
              <article key={supplier.id} className="loop-card">
                <strong>{supplier.name}</strong>
                <p className="muted">{supplier.supplies_what || t("suppliers.notListed")} · {t("suppliers.days", { count: supplier.lead_time_days })}</p>
              </article>
            ))}
          </div>
        </>
      )}
      {mode === "supplies" && (
        <>
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">{t("supplies.eyebrow")}</p>
              <h1>{t("supplies.title")}</h1>
              <p className="muted">{t("supplies.help")}</p>
            </div>
          </div>
          <form className="loop-card loop-form" action={(formData) => void saveBuyerConfirmDays(workspace.id, Number(formData.get("days") ?? 3)).then((result) => setNotice(result.message))}>
            <label className="field"><span>{t("supplies.waitDays")}</span><input name="days" type="number" min="1" max="30" defaultValue={3} /></label>
            <button className="button button-secondary" type="submit">{t("supplies.saveDays")}</button>
          </form>
          {purchaseOrders.length === 0 ? <p className="muted">{t("supplies.empty")}</p> : purchaseOrders.map((order) => (
            <article key={order.id} className="loop-card">
              <strong>{order.po_number}</strong>
              <p>{order.product_name_snapshot} × {order.quantity} {order.unit_snapshot}</p>
              <ol className="loop-timeline">
                {supplyTimeline(order.status, {
                  drafted: messages.supplies.drafted,
                  approved: messages.supplies.approved,
                  sent: messages.supplies.sent,
                  accepted: messages.supplies.accepted,
                  received: messages.supplies.received,
                }).map((step) => <li key={step.id} className={step.done ? "done" : ""}>{step.label}</li>)}
              </ol>
              {order.public_token && <p><a href={"/supply/" + order.public_token}>{t("supplies.supplierLink")}</a></p>}
              {["sent", "accepted"].includes(order.status) && (
                <button className="button button-primary" type="button" onClick={() => void receiveSupplyOrder(order.id).then((result) => setNotice(result.message))}>{t("supplies.received")}</button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
