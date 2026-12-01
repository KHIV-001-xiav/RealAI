import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ProductForm } from "@/components/product-form";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getActiveWorkspace } from "@/lib/supabase/workspaces";
import { formatMinorCurrency, getCurrencyFractionDigits } from "@/lib/currency";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Products | XiAV",
  description: "Manage the products and items your business sells in XiAV."
};

export default async function ProductsPage() {
  if (!isSupabaseConfigured()) redirect("/");

  const membership = await getActiveWorkspace();
  if (!membership.authenticated) redirect("/login");
  if (!membership.workspace) redirect("/onboarding");

  const supabase = await createClient();
  const { data: products, error } = await supabase
    .from("products")
    .select("id, sku, name, description, unit, selling_price_minor, reorder_level, is_active, created_at")
    .eq("organisation_id", membership.workspace.id)
    .order("name", { ascending: true })
    .limit(100);

  const canAddProducts = ["owner", "admin", "manager"].includes(membership.workspace.role);
  const currency = membership.workspace.base_currency;
  const fractionDigits = getCurrencyFractionDigits(currency);

  return (
    <AppShell
      workspaceName={membership.workspace.name}
      workspaceSubtitle={`${currency} · ${membership.workspace.role}`}
      isPreview={false}
    >
      <div className="page-heading">
        <div>
          <p className="eyebrow">BUSINESS RECORDS · CATALOGUE</p>
          <h1>Products</h1>
          <p className="page-subtitle">Keep product names, codes, units, selling prices, and reorder thresholds in one workspace.</p>
        </div>
        <span className="status-badge status-foundation">Catalogue foundation</span>
      </div>

      <div className="product-layout">
        <section className="panel product-list-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">YOUR WORKSPACE</p><h2>Product catalogue</h2></div>
            <span className="customer-count">{products?.length ?? 0} shown</span>
          </div>
          {error ? (
            <div className="auth-setup" role="alert">
              Product records could not be loaded. Confirm that the reviewed XiAV schema is installed in the development database.
            </div>
          ) : products && products.length > 0 ? (
            <div className="product-table-wrap">
              <table className="product-table">
                <thead><tr><th>PRODUCT</th><th>SKU</th><th>UNIT</th><th>SELLING PRICE</th><th>REORDER LEVEL</th><th>STATUS</th></tr></thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id}>
                      <td><strong>{product.name}</strong>{product.description ? <small>{product.description}</small> : null}</td>
                      <td>{product.sku || "—"}</td>
                      <td className="product-unit">{product.unit}</td>
                      <td className="product-price">{formatMinorCurrency(product.selling_price_minor, currency)}</td>
                      <td>{Number(product.reorder_level).toLocaleString("en-UG", { maximumFractionDigits: 3 })} {product.unit}</td>
                      <td><span className="product-state">{product.is_active ? "ACTIVE" : "INACTIVE"}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="product-limit-note">Showing the first 100 products. Stock on hand will appear when the movement-ledger module is implemented; this catalogue currently stores product definitions only.</p>
            </div>
          ) : (
            <div className="product-empty">
              <span className="product-empty-icon">▧</span>
              <h3>Your product catalogue is ready.</h3>
              <p>Add the products your business buys or sells. Inventory balances will be calculated from recorded stock movements in a later milestone.</p>
            </div>
          )}
        </section>

        <section className="panel product-create-panel" id="add-product">
          <div className="panel-heading"><div><p className="eyebrow">NEW RECORD</p><h2>Add a product</h2></div></div>
          {canAddProducts ? (
            <ProductForm currency={currency} fractionDigits={fractionDigits} />
          ) : (
            <div className="auth-setup" role="status">
              Your current workspace role is read-only for product creation. Ask an owner, admin, or manager to add this record.
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
