import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DataTable } from "@/components/data-table";
import { createProduct, recordStockReceipt } from "@/app/inventory/actions";
import { formatCurrency } from "@/lib/format";
import { getWorkspaceContext } from "@/lib/supabase/workspace";

export const metadata: Metadata = { title: "Inventory" };

type InventoryPageProps = {
  searchParams: Promise<{ productCreated?: string; stockRecorded?: string; error?: string }>;
};

const errorMessages: Record<string, string> = {
  details: "Check the product details and enter valid non-negative prices and reorder levels.",
  permission: "Your workspace role does not allow this inventory action.",
  save: "XiAV could not save the product. Check that the SKU is unique and try again.",
  stockDetails: "Choose a product and enter a stock quantity greater than zero.",
  product: "That product could not be found in this workspace.",
  stockSave: "XiAV could not record the stock receipt. Please try again."
};

const productColumns = [
  { key: "name", label: "Product", display: "product" },
  { key: "category", label: "Category" },
  { key: "stock", label: "On hand" },
  { key: "reorderAt", label: "Reorder at" },
  { key: "unitPrice", label: "Selling price", display: "currency" },
  { key: "stock", label: "Stock health", display: "stock-health" }
] as const;

export default async function InventoryPage({ searchParams }: InventoryPageProps) {
  const params = await searchParams;
  const { supabase, userId, workspace } = await getWorkspaceContext();

  if (!userId) redirect("/login");
  if (!workspace) redirect("/onboarding");

  const [{ data: products, error: productsError }, { data: movements, error: movementsError }] = await Promise.all([
    supabase.from("products")
      .select("id, sku, name, category, unit, selling_price, reorder_level, is_active")
      .eq("organization_id", workspace.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(500),
    supabase.from("stock_movements")
      .select("product_id, quantity_delta, movement_type, created_at")
      .eq("organization_id", workspace.id)
      .order("created_at", { ascending: false })
      .limit(5000)
  ]);

  const stockByProduct = new Map<string, number>();
  for (const movement of movements ?? []) {
    stockByProduct.set(
      movement.product_id,
      (stockByProduct.get(movement.product_id) ?? 0) + Number(movement.quantity_delta)
    );
  }

  const rows = (products ?? []).map((product) => {
    const stock = stockByProduct.get(product.id) ?? 0;
    return {
      ...product,
      initials: product.name.split(/\\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase(),
      stock,
      reorderAt: Number(product.reorder_level),
      unitPrice: Number(product.selling_price),
      category: product.category ?? "Uncategorised"
    };
  });

  const lowStock = rows.filter((product) => product.stock <= product.reorderAt);
  const totalStockUnits = rows.reduce((total, product) => total + product.stock, 0);

  return (
    <div className="page-stack">
      <section className="page-heading-row">
        <div><p className="eyebrow">STOCK VISIBILITY</p><h1>Inventory</h1><p className="page-lede">A live product catalogue and stock ledger for {workspace.name}.</p></div>
        <span className="count-chip">{rows.length} products</span>
      </section>

      {params.productCreated && <p className="auth-message auth-message--success" role="status">Product added. Record its opening stock below when ready.</p>}
      {params.stockRecorded && <p className="auth-message auth-message--success" role="status">Stock movement recorded successfully.</p>}
      {params.error && <p className="auth-message auth-message--error" role="alert">{errorMessages[params.error] ?? "Something went wrong. Please try again."}</p>}
      {(productsError || movementsError) && <p className="auth-message auth-message--error" role="alert">Some inventory records could not be loaded. Refresh the page to try again.</p>}

      <section className="inventory-summary">
        <div className="inventory-summary-card"><span className="summary-label">Products tracked</span><strong>{rows.length}</strong></div>
        <div className="inventory-summary-card"><span className="summary-label">Units on hand</span><strong>{totalStockUnits.toLocaleString("en-UG")}</strong></div>
        <div className="inventory-summary-card"><span className="summary-label">At or below reorder level</span><strong className="summary-warning">{lowStock.length}</strong></div>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>Add a product</h2></div><span className="panel-kicker">OWNER / ADMIN / MANAGER</span></div>
        <form className="auth-form operations-form" action={createProduct}>
          <div className="operations-form-grid operations-form-grid--three">
            <div><label htmlFor="product-sku">SKU / product code *</label><input id="product-sku" name="sku" required maxLength={80} placeholder="e.g. MAIZE-001" /></div>
            <div><label htmlFor="product-name">Product name *</label><input id="product-name" name="name" required maxLength={180} placeholder="e.g. Maize flour 50kg" /></div>
            <div><label htmlFor="product-category">Category</label><input id="product-category" name="category" maxLength={100} placeholder="e.g. Grains" /></div>
            <div><label htmlFor="product-unit">Unit</label><input id="product-unit" name="unit" defaultValue="bag" maxLength={24} required placeholder="e.g. bag, kg, box" /></div>
            <div><label htmlFor="product-cost">Cost price ({workspace.default_currency})</label><input id="product-cost" name="costPrice" type="number" min="0" step="0.01" placeholder="Optional" /></div>
            <div><label htmlFor="product-selling">Selling price ({workspace.default_currency}) *</label><input id="product-selling" name="sellingPrice" type="number" min="0" step="0.01" defaultValue="0" required /></div>
            <div><label htmlFor="product-reorder">Reorder level *</label><input id="product-reorder" name="reorderLevel" type="number" min="0" step="0.001" defaultValue="0" required /></div>
          </div>
          <div className="operations-form-footer"><span>Product prices and reorder levels are stored in {workspace.default_currency}.</span><button className="button button--primary" type="submit">Add product</button></div>
        </form>
      </section>

      {rows.length > 0 && (
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">STOCK LEDGER</p><h2>Receive stock</h2></div><span className="panel-kicker">APPENDS A STOCK MOVEMENT</span></div>
          <form className="auth-form operations-form" action={recordStockReceipt}>
            <div className="operations-form-grid">
              <div><label htmlFor="receipt-product">Product *</label><select id="receipt-product" name="productId" required defaultValue=""><option value="" disabled>Select a product</option>{rows.map((product) => <option value={product.id} key={product.id}>{product.name} ({product.sku})</option>)}</select></div>
              <div><label htmlFor="receipt-type">Movement type *</label><select id="receipt-type" name="movementType" defaultValue="purchase"><option value="opening_balance">Opening balance</option><option value="purchase">Purchase / restock</option><option value="return">Customer return</option><option value="transfer_in">Transfer in</option></select></div>
              <div><label htmlFor="receipt-quantity">Quantity received *</label><input id="receipt-quantity" name="quantity" type="number" min="0.001" step="0.001" required placeholder="e.g. 25" /></div>
              <div><label htmlFor="receipt-note">Reference / note</label><input id="receipt-note" name="note" maxLength={1000} placeholder="Supplier, invoice or delivery note" /></div>
            </div>
            <div className="operations-form-footer"><span>Stock receipts are recorded as individual ledger entries, not edits to a balance.</span><button className="button button--primary" type="submit">Record stock</button></div>
          </form>
        </section>
      )}

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">LIVE PRODUCT RECORDS</p><h2>Stock overview</h2></div><span className="panel-kicker">DATABASE CONNECTED</span></div>
        {rows.length > 0
          ? <DataTable rows={rows} columns={productColumns} rowKey="id" currency={workspace.default_currency} searchPlaceholder="Search product, SKU or category..." />
          : <div className="operations-empty"><strong>No products yet</strong><span>Add your first product above. Then record its opening stock to begin tracking available quantities.</span></div>}
      </section>
    </div>
  );
}
