"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createCustomerWithApproval,
  createProductWithApproval,
  recordReceivedStockWithApproval,
} from "@/app/dashboard/agent-actions";

type Workspace = { id: string; name: string; default_currency: string; role: string };
type Customer = {
  id: string; organization_id: string; name: string; business_name: string | null;
  phone: string | null; email: string | null; is_active: boolean; created_at: string;
};
type Product = {
  id: string; organization_id: string; name: string; sku: string; category: string | null;
  unit: string; cost_price: number | null; selling_price: number; reorder_level: number;
  quantity: number; is_active: boolean; workspace_name: string; currency: string;
};
type Order = {
  id: string; organization_id: string; order_number: string; status: string;
  payment_status: string; total_amount: number; currency: string; created_at: string;
  customer_name: string;
};

const currencyFormat = (value: number, currency: string) =>
  new Intl.NumberFormat("en-UG", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);

export function BusinessModuleView({
  section, workspaces, customers, products, orders,
}: {
  section: "customers" | "inventory" | "orders";
  workspaces: Workspace[];
  customers: Customer[];
  products: Product[];
  orders: Order[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [receiptFormOpen, setReceiptFormOpen] = useState(false);
  const [workspaceId, setWorkspaceId] = useState(workspaces.find((w) => ["owner", "admin", "manager"].includes(w.role))?.id ?? workspaces[0]?.id ?? "");
  const [customerName, setCustomerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [sku, setSku] = useState("");
  const [productName, setProductName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("unit");
  const [costPrice, setCostPrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [reorderLevel, setReorderLevel] = useState("0");
  const [productId, setProductId] = useState("");
  const [receiptQuantity, setReceiptQuantity] = useState("1");
  const [receiptNote, setReceiptNote] = useState("");

  const filteredCustomers = useMemo(() => customers.filter((item) =>
    [item.name, item.business_name, item.phone, item.email].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [customers, query]);
  const filteredProducts = useMemo(() => products.filter((item) =>
    [item.name, item.sku, item.category].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [products, query]);
  const productWorkspaceAllowed = ["owner", "admin", "manager"].includes(workspaces.find((w) => w.id === workspaceId)?.role ?? "");
  const filteredOrders = useMemo(() => orders.filter((item) =>
    [item.order_number, item.status, item.payment_status, item.customer_name].join(" ").toLowerCase().includes(query.toLowerCase())
  ), [orders, query]);

  async function submitCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || !customerName.trim() || saving) return;
    setSaving(true);
    setNotice("Saving customer record…");
    try {
      const result = await createCustomerWithApproval({ organizationId: workspaceId, name: customerName, businessName, phone, email });
      setNotice(result.message);
      if (result.ok) {
        setCustomerName(""); setBusinessName(""); setPhone(""); setEmail("");
        setCustomerFormOpen(false); router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the customer was saved. Please try again.");
    } finally { setSaving(false); }
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || !productName.trim() || !sku.trim() || saving) return;
    setSaving(true);
    setNotice("Saving product…");
    try {
      const result = await createProductWithApproval({
        organizationId: workspaceId, sku, name: productName, category, unit,
        costPrice: costPrice.trim() ? Number(costPrice) : null,
        sellingPrice: Number(sellingPrice), reorderLevel: Number(reorderLevel),
      });
      setNotice(result.message);
      if (result.ok) {
        setSku(""); setProductName(""); setCategory(""); setUnit("unit");
        setCostPrice(""); setSellingPrice("0"); setReorderLevel("0");
        setProductFormOpen(false); router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the product was saved. Please try again.");
    } finally { setSaving(false); }
  }

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || !(Number(receiptQuantity) > 0) || saving) return;
    setSaving(true);
    setNotice("Recording stock receipt…");
    try {
      const result = await recordReceivedStockWithApproval({
        productId, quantity: Number(receiptQuantity), note: receiptNote,
      });
      setNotice(result.message);
      if (result.ok) {
        setReceiptQuantity("1"); setReceiptNote(""); setReceiptFormOpen(false); router.refresh();
      }
    } catch {
      setNotice("XiAV could not confirm the stock receipt was saved.");
    } finally { setSaving(false); }
  }

  const title = section === "customers" ? "Customers" : section === "inventory" ? "Inventory" : "Orders";
  const description = section === "customers"
    ? "Manage customer relationships and contact records across your businesses."
    : section === "inventory"
      ? "Track products, stock quantities and reorder thresholds in each business."
      : "Review orders, payment states and sales values across your workspaces.";

  return (
    <section className="module-page">
      <div className="module-page-heading">
        <div>
          <p className="eyebrow">BUSINESS OPERATIONS</p>
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        {section === "customers" && (
          <button className="button button-primary" type="button" onClick={() => setCustomerFormOpen((open) => !open)}>＋ Add customer</button>
        )}
        {section === "inventory" && (
          <div className="module-action-pair">
            <button className="button button-secondary" type="button" onClick={() => setReceiptFormOpen((open) => !open)}>Receive stock</button>
            <button className="button button-primary" type="button" onClick={() => setProductFormOpen((open) => !open)}>＋ Add product</button>
          </div>
        )}
      </div>

      <div className="module-stats">
        {section === "customers" ? (
          <>
            <article className="module-stat"><span>Active customers</span><strong>{customers.filter((x) => x.is_active).length}</strong></article>
            <article className="module-stat"><span>Businesses</span><strong>{workspaces.length}</strong></article>
            <article className="module-stat"><span>Contact details</span><strong>{customers.filter((x) => x.phone || x.email).length}</strong></article>
          </>
        ) : section === "inventory" ? (
          <>
            <article className="module-stat"><span>Active products</span><strong>{products.length}</strong></article>
            <article className="module-stat"><span>Low / out of stock</span><strong>{products.filter((x) => x.quantity <= x.reorder_level).length}</strong></article>
            <article className="module-stat"><span>Units on hand*</span><strong>{products.reduce((total, item) => total + item.quantity, 0).toLocaleString("en-UG")}</strong></article>
          </>
        ) : (
          <>
            <article className="module-stat"><span>Orders</span><strong>{orders.length}</strong></article>
            <article className="module-stat"><span>Unpaid / pending</span><strong>{orders.filter((x) => !["paid", "refunded"].includes(x.payment_status.toLowerCase())).length}</strong></article>
            <article className="module-stat"><span>Order value shown</span><strong>{currencyFormat(orders.reduce((total, item) => total + Number(item.total_amount), 0), workspaces[0]?.default_currency ?? "UGX")}</strong></article>
          </>
        )}
      </div>

      {notice && <p className="inline-notice" role="status">{notice}</p>}

      {customerFormOpen && section === "customers" && (
        <form className="module-form-card" onSubmit={submitCustomer}>
          <div><p className="eyebrow">CUSTOMER RECORD</p><h2>Add a customer</h2></div>
          <label className="field"><span>Business workspace</span><select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} required>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label className="field"><span>Customer name</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={160} required /></label>
          <label className="field"><span>Business name (optional)</span><input value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={160} /></label>
          <label className="field"><span>Phone (optional)</span><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} inputMode="tel" /></label>
          <label className="field"><span>Email (optional)</span><input value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} type="email" /></label>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setCustomerFormOpen(false)} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving || !workspaceId}>{saving ? "Saving…" : "Save customer"}</button></div>
        </form>
      )}

      {productFormOpen && section === "inventory" && (
        <form className="module-form-card" onSubmit={submitProduct}>
          <div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>Add a product</h2></div>
          <label className="field"><span>Business workspace</span><select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} required>{workspaces.filter((w) => ["owner","admin","manager"].includes(w.role)).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <div className="module-form-grid">
            <label className="field"><span>Product name</span><input value={productName} onChange={(e) => setProductName(e.target.value)} maxLength={160} required /></label>
            <label className="field"><span>SKU / product code</span><input value={sku} onChange={(e) => setSku(e.target.value)} maxLength={80} required /></label>
            <label className="field"><span>Category (optional)</span><input value={category} onChange={(e) => setCategory(e.target.value)} maxLength={100} /></label>
            <label className="field"><span>Unit</span><input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={40} required placeholder="kg, bag, box, unit…" /></label>
            <label className="field"><span>Cost price</span><input type="number" min="0" step="any" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} /></label>
            <label className="field"><span>Selling price</span><input type="number" min="0" step="any" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} required /></label>
            <label className="field"><span>Low-stock alert level</span><input type="number" min="0" step="any" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} /></label>
          </div>
          <p className="module-helper">Adding a product creates its catalogue record. To enter its opening quantity, use Receive stock after saving. Only workspace owners, admins and managers can add products.</p>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setProductFormOpen(false)} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving || !workspaceId || !productWorkspaceAllowed}>{saving ? "Saving…" : "Save product"}</button></div>
        </form>
      )}

      {receiptFormOpen && section === "inventory" && (
        <form className="module-form-card" onSubmit={submitReceipt}>
          <div><p className="eyebrow">INVENTORY MOVEMENT</p><h2>Record received stock</h2><p className="module-helper">Use this only for goods that have already arrived. It will increase the stock ledger.</p></div>
          <label className="field"><span>Product</span><select value={productId} onChange={(e) => setProductId(e.target.value)} required><option value="">Choose a product</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku} · {p.workspace_name}</option>)}</select></label>
          <label className="field"><span>Quantity received</span><input type="number" min="0.000001" step="any" value={receiptQuantity} onChange={(e) => setReceiptQuantity(e.target.value)} required /></label>
          <label className="field"><span>Note (optional)</span><input value={receiptNote} onChange={(e) => setReceiptNote(e.target.value)} maxLength={1000} placeholder="Delivery note or supplier reference" /></label>
          <div className="module-form-actions"><button className="button button-secondary" type="button" onClick={() => setReceiptFormOpen(false)} disabled={saving}>Cancel</button><button className="button button-primary" type="submit" disabled={saving || !productId}>{saving ? "Recording…" : "Confirm stock receipt"}</button></div>
        </form>
      )}

      <div className="module-table-toolbar">
        <label className="module-search"><span className="sr-only">Search {title.toLowerCase()}</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} /></label>
        <span className="module-result-count">{section === "customers" ? filteredCustomers.length : section === "inventory" ? filteredProducts.length : filteredOrders.length} records</span>
      </div>

      {section === "customers" && (
        customers.length === 0 ? <div className="module-empty"><h2>No customers yet</h2><p>Add your first customer to start building your customer book.</p><button type="button" className="button button-primary" onClick={() => setCustomerFormOpen(true)}>Add first customer</button></div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Customer</th><th>Business</th><th>Phone / email</th><th>Workspace</th><th>Status</th></tr></thead><tbody>{filteredCustomers.map((row) => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.business_name || "—"}</td><td>{row.phone || row.email || "—"}{row.phone && row.email && <small>{row.email}</small>}</td><td>{workspaces.find((w) => w.id === row.organization_id)?.name || "Workspace"}</td><td><span className={row.is_active ? "module-status module-status-active" : "module-status"}>{row.is_active ? "Active" : "Inactive"}</span></td></tr>)}</tbody></table></div>
      )}

      {section === "inventory" && (
        products.length === 0 ? <div className="module-empty"><h2>Your product catalogue is empty</h2><p>Add a product, then record its opening stock or a delivery that has arrived.</p><button type="button" className="button button-primary" onClick={() => setProductFormOpen(true)}>Add first product</button></div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Product</th><th>SKU</th><th>Workspace</th><th>On hand</th><th>Reorder at</th><th>Price</th><th>Status</th></tr></thead><tbody>{filteredProducts.map((row) => { const low = row.quantity <= row.reorder_level; return <tr key={row.id}><td><strong>{row.name}</strong><small>{row.category || row.unit}</small></td><td>{row.sku}</td><td>{row.workspace_name}</td><td><strong>{row.quantity.toLocaleString("en-UG")} {row.unit}</strong></td><td>{row.reorder_level} {row.unit}</td><td>{currencyFormat(Number(row.selling_price),row.currency)}</td><td><span className={low ? "module-status module-status-warning" : "module-status module-status-active"}>{low ? "Low stock" : "In stock"}</span></td></tr>; })}</tbody></table><p className="module-helper">*Total units combines quantities across products; different units may not be directly comparable.</p></div>
      )}

      {section === "orders" && (
        orders.length === 0 ? <div className="module-empty"><h2>No orders recorded yet</h2><p>Customer orders will appear here when order-entry is available through the workspace workflow.</p></div> :
        <div className="module-table-wrap"><table className="module-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Order status</th><th>Payment</th><th>Total</th></tr></thead><tbody>{filteredOrders.map((row) => <tr key={row.id}><td><strong>{row.order_number}</strong></td><td>{row.customer_name || "—"}</td><td>{new Date(row.created_at).toLocaleDateString("en-UG")}</td><td><span className="module-status">{row.status}</span></td><td><span className={row.payment_status.toLowerCase() === "paid" ? "module-status module-status-active" : "module-status module-status-warning"}>{row.payment_status}</span></td><td><strong>{currencyFormat(Number(row.total_amount),row.currency)}</strong></td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
