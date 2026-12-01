import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { InventoryMovementForm } from "@/components/inventory-movement-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Inventory | XiAV",
  description: "Track stock levels through an organisation-scoped inventory movement ledger."
};

type StockBalanceRow = { product_id: string; quantity_on_hand: number | string };
type MovementRow = {
  id: string;
  product_id: string;
  movement_type: string;
  quantity_delta: number | string;
  reference: string | null;
  note: string | null;
  actor_id: string | null;
  created_at: string;
};

const movementLabels: Record<string, string> = {
  opening: "Opening balance",
  purchase: "Purchase received",
  sale: "Sale or issue",
  return: "Customer return",
  correction: "Stock correction",
  transfer_in: "Transfer received",
  transfer_out: "Transfer sent"
};

function formatQuantity(value: number | string): string {
  return Number(value).toLocaleString("en-UG", { maximumFractionDigits: 3 });
}

export default async function InventoryPage() {
  if (!isSupabaseConfigured()) redirect("/");

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) redirect("/login");
  if (!membership.workspace) redirect("/onboarding");

  const supabase = await createClient();
  const [productsResult, balancesResult, movementsResult] = await Promise.all([
    supabase.from("products")
      .select("id, sku, name, unit, reorder_level, is_active")
      .eq("organisation_id", membership.workspace.id)
      .order("name", { ascending: true })
      .limit(500),
    supabase.from("product_stock_balances")
      .select("product_id, quantity_on_hand")
      .eq("organisation_id", membership.workspace.id),
    supabase.from("stock_movements")
      .select("id, product_id, movement_type, quantity_delta, reference, note, actor_id, created_at")
      .eq("organisation_id", membership.workspace.id)
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  const products = productsResult.data ?? [];
  const activeProducts = products.filter((product) => product.is_active);
  const balanceRows = (balancesResult.data ?? []) as unknown as StockBalanceRow[];
  const movementRows = (movementsResult.data ?? []) as unknown as MovementRow[];
  const balanceByProduct = new Map(balanceRows.map((row) => [row.product_id, Number(row.quantity_on_hand)]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const stockFor = (productId: string) => balanceByProduct.get(productId) ?? 0;
  const lowStockCount = activeProducts.filter((product) => {
    const threshold = Number(product.reorder_level);
    return threshold > 0 && stockFor(product.id) <= threshold;
  }).length;
  const negativeStockCount = activeProducts.filter((product) => stockFor(product.id) < 0).length;
  const canRecordMovements = ["owner", "admin", "manager", "staff"].includes(membership.workspace.role);
  const hasLoadError = Boolean(productsResult.error || balancesResult.error || movementsResult.error);

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      workspaceSubtitle={`${membership.workspace.base_currency} · ${membership.workspace.role}`}
      isPreview={false}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPERATIONS · STOCK CONTROL</p>
          <h1>Inventory</h1>
          <p className="page-subtitle">Record every stock increase and decrease. Current balances are calculated from the movement history.</p>
        </div>
        <span className="status-badge status-foundation">Ledger foundation</span>
      </div>

      <div className="inventory-metric-grid">
        <div className="inventory-metric"><span>Active products</span><strong>{activeProducts.length}</strong><small>Products available for stock movements</small></div>
        <div className="inventory-metric inventory-metric-warning"><span>Low stock</span><strong>{lowStockCount}</strong><small>At or below each product&apos;s reorder threshold</small></div>
        <div className="inventory-metric inventory-metric-danger"><span>Negative balances</span><strong>{negativeStockCount}</strong><small>Review sales, receipts, or stock corrections</small></div>
      </div>

      {hasLoadError ? (
        <div className="auth-setup" role="alert">
          Some inventory records could not be loaded. Confirm that the reviewed XiAV schema, including the stock-balance view, is installed in the development database.
        </div>
      ) : null}

      <div className="inventory-layout">
        <section className="panel inventory-section">
          <div className="panel-heading"><div><p className="eyebrow">LIVE WORKSPACE RECORDS</p><h2>Stock overview</h2></div><span className="customer-count">{activeProducts.length} active</span></div>
          {activeProducts.length > 0 ? (
            <div className="inventory-table-wrap">
              <table className="inventory-table">
                <thead><tr><th>PRODUCT</th><th>ON HAND</th><th>REORDER AT</th><th>INDICATOR</th></tr></thead>
                <tbody>
                  {activeProducts.map((product) => {
                    const quantity = stockFor(product.id);
                    const threshold = Number(product.reorder_level);
                    const isNegative = quantity < 0;
                    const isLow = !isNegative && threshold > 0 && quantity <= threshold;
                    return (
                      <tr key={product.id}>
                        <td><strong>{product.name}</strong><small>{product.sku || "No SKU"} · {product.unit}</small></td>
                        <td className={isNegative ? "stock-negative" : isLow ? "stock-low" : "stock-positive"}>{formatQuantity(quantity)} {product.unit}</td>
                        <td>{formatQuantity(product.reorder_level)} {product.unit}</td>
                        <td>{isNegative ? <span className="inventory-badge inventory-badge-danger">NEGATIVE</span> : isLow ? <span className="inventory-badge inventory-badge-warning">LOW STOCK</span> : <span className="inventory-badge">IN RANGE</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="product-limit-note">Balances equal the sum of all recorded movements. A negative balance is shown for review, not silently hidden.</p>
            </div>
          ) : (
            <div className="inventory-empty">No active products yet. <Link className="inventory-link" href="/products">Create your first product →</Link></div>
          )}
        </section>

        <section className="panel inventory-form-panel">
          <div className="panel-heading"><div><p className="eyebrow">LEDGER ENTRY</p><h2>Record a movement</h2></div></div>
          {canRecordMovements ? (
            <InventoryMovementForm products={activeProducts.map((product) => ({ id: product.id, name: product.name, unit: product.unit, sku: product.sku }))} />
          ) : (
            <div className="auth-setup" role="status">Your current workspace role is read-only for stock movements. Ask an owner, admin, manager, or staff member to record this change.</div>
          )}
        </section>
      </div>

      <section className="panel inventory-section">
        <div className="panel-heading"><div><p className="eyebrow">AUDITABLE HISTORY</p><h2>Recent stock movements</h2></div><span className="customer-count">{movementRows.length} shown</span></div>
        {movementRows.length > 0 ? (
          <div className="inventory-table-wrap">
            <table className="inventory-table">
              <thead><tr><th>DATE</th><th>PRODUCT</th><th>MOVEMENT</th><th>QUANTITY CHANGE</th><th>REFERENCE / NOTE</th><th>RECORDED BY</th></tr></thead>
              <tbody>
                {movementRows.map((movement) => {
                  const product = productById.get(movement.product_id);
                  const delta = Number(movement.quantity_delta);
                  return (
                    <tr key={movement.id}>
                      <td>{new Date(movement.created_at).toLocaleDateString("en-UG", { day: "2-digit", month: "short", year: "numeric" })}</td>
                      <td><strong>{product?.name ?? "Product unavailable"}</strong><small>{product?.sku || "—"}</small></td>
                      <td className="inventory-type">{movementLabels[movement.movement_type] ?? movement.movement_type}</td>
                      <td className={delta < 0 ? "stock-negative" : "stock-positive"}>{delta > 0 ? "+" : ""}{formatQuantity(delta)} {product?.unit ?? ""}</td>
                      <td>{movement.reference || "—"}{movement.note ? <small>{movement.note}</small> : null}</td>
                      <td>{movement.actor_id === membership.user_id ? "You" : movement.actor_id ? "Workspace member" : "System / unknown"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="product-limit-note">Showing the latest 100 movements. Older records remain in the database.</p>
          </div>
        ) : (
          <div className="inventory-empty">The movement ledger is empty. Record an opening balance or your first stock receipt to begin.</div>
        )}
      </section>
    </AppShell>
  );
}
