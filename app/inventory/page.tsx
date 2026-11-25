import type { Metadata } from "next";
import { DataTable } from "@/components/data-table";
import { inventory } from "@/lib/demo-data";
import { formatCurrency } from "@/lib/format";

export const metadata: Metadata = { title: "Inventory" };

const columns = [
  { key: "name", label: "Product", render: (row: (typeof inventory)[number]) => <div className="product-cell"><span className="product-avatar">{row.initials}</span><span><strong>{row.name}</strong><small>{row.sku}</small></span></div> },
  { key: "category", label: "Category" },
  { key: "stock", label: "Available" },
  { key: "reorderAt", label: "Reorder point" },
  { key: "unitPrice", label: "Unit price", render: (row: (typeof inventory)[number]) => <span className="table-amount">{formatCurrency(row.unitPrice)}</span> },
  { key: "stock", label: "Stock health", render: (row: (typeof inventory)[number]) => { const low = row.stock <= row.reorderAt; return <span className={`status-badge status-badge--${low ? "warning" : "success"}`}><span className="status-dot" />{low ? "Low stock" : "Healthy"}</span>; } }
] as const;

export default function InventoryPage() {
  const lowStock = inventory.filter((item) => item.stock <= item.reorderAt).length;
  return (
    <div className="page-stack">
      <section className="page-heading-row"><div><p className="eyebrow">STOCK VISIBILITY</p><h1>Inventory</h1><p className="page-lede">Know what is available, what is moving and what may need reordering.</p></div><span className="count-chip">{inventory.length} sample products</span></section>
      <div className="inventory-summary">
        <div className="inventory-summary-card"><span className="summary-label">Products tracked</span><strong>{inventory.length}</strong></div>
        <div className="inventory-summary-card"><span className="summary-label">Need reorder review</span><strong className="summary-warning">{lowStock}</strong></div>
        <div className="inventory-summary-card"><span className="summary-label">Stock movement ledger</span><strong className="summary-muted">Planned</strong></div>
      </div>
      <div className="demo-notice"><span className="demo-dot" /><span>Preview only — this catalogue uses fictional records. Stock movements will be immutable and audited in the data layer.</span></div>
      <section className="panel"><div className="panel-heading"><div><p className="eyebrow">PRODUCT CATALOGUE</p><h2>Stock overview</h2></div><span className="panel-kicker">SAMPLE DATA</span></div><DataTable rows={inventory} columns={columns} rowKey={(row) => row.sku} searchPlaceholder="Search product or category..." /></section>
    </div>
  );
}
