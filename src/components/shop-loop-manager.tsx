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
  const workspace = workspaces[0];
  const [notice, setNotice] = useState("");
  const [pickup, setPickup] = useState<PickedLocation>({ landmark: "", latitude: null, longitude: null });
  const [riderBase, setRiderBase] = useState<PickedLocation>({ landmark: "", latitude: null, longitude: null });

  if (!workspace) return <p className="muted">Save a business first.</p>;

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
              <p className="eyebrow">DELIVERY</p>
              <h1>My delivery riders and partners</h1>
              <p className="muted">Save the shop pickup pin and each rider’s base. XiAV uses those pins to suggest the nearest rider.</p>
            </div>
          </div>
          <div className="loop-card">
            <h2>Shop pickup location</h2>
            <LocationPicker label="Pickup landmark" value={pickup} onChange={setPickup} />
            <button className="button button-primary" type="button" onClick={() => void saveShopPickupLocation({
              organizationId: workspace.id,
              landmark: pickup.landmark,
              latitude: pickup.latitude,
              longitude: pickup.longitude,
            }).then((result) => setNotice(result.message))}>Save shop location</button>
          </div>
          <form className="loop-card loop-form" action={(formData) => void onRider(formData)}>
            <h2>Add a rider</h2>
            <label className="field"><span>Name</span><input name="name" required /></label>
            <label className="field"><span>Phone or WhatsApp</span><input name="phone" required /></label>
            <LocationPicker label="Rider base or area" value={riderBase} onChange={setRiderBase} />
            <button className="button button-primary" type="submit">Save rider</button>
          </form>
          <div className="loop-list">
            {riders.map((rider) => (
              <article key={rider.id} className="loop-card">
                <strong>{rider.name}</strong>
                <p>{rider.phone}</p>
                <p className="muted">{rider.area_landmark || "No landmark saved"}</p>
              </article>
            ))}
          </div>
        </>
      )}
      {mode === "suppliers" && (
        <>
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">SUPPLIES</p>
              <h1>My suppliers</h1>
              <p className="muted">Save the people who bring raw materials or finished goods. Link a product so XiAV can draft a refill when stock is low.</p>
            </div>
          </div>
          <form className="loop-card loop-form" action={(formData) => void onSupplier(formData)}>
            <label className="field"><span>Supplier name</span><input name="name" required /></label>
            <label className="field"><span>Phone</span><input name="phone" /></label>
            <label className="field"><span>WhatsApp</span><input name="whatsapp" /></label>
            <label className="field"><span>Email</span><input name="email" type="email" /></label>
            <label className="field"><span>What they supply</span><input name="supplies" /></label>
            <label className="field"><span>Usual price</span><input name="price" type="number" min="0" /></label>
            <label className="field"><span>Lead time in days</span><input name="lead" type="number" min="0" defaultValue={3} /></label>
            <label className="field"><span>Kind</span>
              <select name="kind" defaultValue="finished_goods">
                <option value="raw_material">Raw materials</option>
                <option value="finished_goods">Finished goods from the maker</option>
                <option value="both">Both</option>
              </select>
            </label>
            <button className="button button-primary" type="submit">Save supplier</button>
          </form>
          <form className="loop-card loop-form" action={(formData) => void onLink(formData)}>
            <h2>Link a product to a supplier</h2>
            <label className="field"><span>Product</span>
              <select name="productId">{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select>
            </label>
            <label className="field"><span>Supplier</span>
              <select name="supplierId">{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
            </label>
            <label className="field"><span>Reorder when stock falls to</span><input name="reorderLevel" type="number" min="0" defaultValue={5} /></label>
            <label className="field"><span>Reorder quantity</span><input name="reorderQuantity" type="number" min="0" defaultValue={10} /></label>
            <button className="button button-primary" type="submit">Save reorder link</button>
          </form>
          <div className="loop-list">
            {suppliers.map((supplier) => (
              <article key={supplier.id} className="loop-card">
                <strong>{supplier.name}</strong>
                <p className="muted">{supplier.supplies_what || "Supplies not listed"} · {supplier.lead_time_days} days</p>
              </article>
            ))}
          </div>
        </>
      )}
      {mode === "supplies" && (
        <>
          <div className="module-page-heading">
            <div>
              <p className="eyebrow">REFILLS</p>
              <h1>Supply orders</h1>
              <p className="muted">When goods arrive, tap Received. Stock goes up and money out is recorded.</p>
            </div>
          </div>
          <form className="loop-card loop-form" action={(formData) => void saveBuyerConfirmDays(workspace.id, Number(formData.get("days") ?? 3)).then((result) => setNotice(result.message))}>
            <label className="field"><span>Days to wait after delivery before closing an order</span><input name="days" type="number" min="1" max="30" defaultValue={3} /></label>
            <button className="button button-secondary" type="submit">Save waiting days</button>
          </form>
          {purchaseOrders.length === 0 ? <p className="muted">No supply orders yet. Link a product to a supplier and XiAV will draft one when stock is low.</p> : purchaseOrders.map((order) => (
            <article key={order.id} className="loop-card">
              <strong>{order.po_number}</strong>
              <p>{order.product_name_snapshot} × {order.quantity} {order.unit_snapshot}</p>
              <ol className="loop-timeline">
                {supplyTimeline(order.status).map((step) => <li key={step.id} className={step.done ? "done" : ""}>{step.label}</li>)}
              </ol>
              {order.public_token && <p><a href={"/supply/" + order.public_token}>Supplier link</a></p>}
              {["sent", "accepted"].includes(order.status) && (
                <button className="button button-primary" type="button" onClick={() => void receiveSupplyOrder(order.id).then((result) => setNotice(result.message))}>Received</button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
