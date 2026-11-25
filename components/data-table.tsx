"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { formatCurrency } from "@/lib/format";

type CellDisplay = "currency" | "status" | "customer" | "product" | "stock-health";
type Column<T extends object> = {
  key: keyof T;
  label: string;
  display?: CellDisplay;
  className?: string;
};

type DataTableProps<T extends object> = {
  rows: T[];
  columns: readonly Column<T>[];
  rowKey: keyof T;
  searchPlaceholder?: string;
  compact?: boolean;
  currency?: string;
};

function renderCell<T extends object>(row: T, column: Column<T>, currency: string): ReactNode {
  const record = row as unknown as Record<string, unknown>;
  const value = record[String(column.key)];

  if (column.display === "currency") {
    return <span className="table-amount">{formatCurrency(Number(value ?? 0), currency)}</span>;
  }

  if (column.display === "status") {
    const allowedTones = ["success", "warning", "info", "neutral"];
    const toneKey = `${String(column.key)}Tone`;
    const rawTone = String(record[toneKey] ?? record.statusTone ?? "neutral");
    const tone = allowedTones.includes(rawTone) ? rawTone : "neutral";
    return <span className={`status-badge status-badge--${tone}`}><span className="status-dot" />{String(value ?? "—")}</span>;
  }

  if (column.display === "customer") {
    return (
      <div className="customer-cell">
        <span className="customer-avatar">{String(record.initials ?? "?")}</span>
        <span><strong>{String(record.name ?? "Unknown customer")}</strong><small>{String(record.email ?? "")}</small></span>
      </div>
    );
  }

  if (column.display === "product") {
    return (
      <div className="product-cell">
        <span className="product-avatar">{String(record.initials ?? "?")}</span>
        <span><strong>{String(record.name ?? "Unnamed product")}</strong><small>{String(record.sku ?? "")}</small></span>
      </div>
    );
  }

  if (column.display === "stock-health") {
    const reorderAt = Number(record.reorderAt ?? 0);
    const hasThreshold = reorderAt > 0;
    const isLow = hasThreshold && Number(record.stock ?? 0) <= reorderAt;
    const tone = !hasThreshold ? "neutral" : isLow ? "warning" : "success";
    const label = !hasThreshold ? "Set reorder point" : isLow ? "Low stock" : "Healthy";
    return <span className={`status-badge status-badge--${tone}`}><span className="status-dot" />{label}</span>;
  }

  return String(value ?? "—");
}

export function DataTable<T extends object>({
  rows,
  columns,
  rowKey,
  searchPlaceholder = "Search records...",
  compact = false,
  currency = "UGX"
}: DataTableProps<T>) {
  const [query, setQuery] = useState("");

  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) =>
      Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(term))
    );
  }, [query, rows]);

  return (
    <div className={`data-table-wrap ${compact ? "data-table-wrap--compact" : ""}`}>
      <div className="table-toolbar">
        <label className="table-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Search table records"
          />
        </label>
        <span className="table-result-count">{filteredRows.length} of {rows.length}</span>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>{columns.map((column) => <th className={column.className} key={`${String(column.key)}-${column.display ?? "text"}`} scope="col">{column.label}</th>)}</tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => (
              <tr key={String(row[rowKey])}>
                {columns.map((column) => (
                  <td className={column.className} key={`${String(column.key)}-${column.display ?? "text"}`}>
                    {renderCell(row, column, currency)}
                  </td>
                ))}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr><td className="table-empty" colSpan={columns.length}>No matching records. Try a different search.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
