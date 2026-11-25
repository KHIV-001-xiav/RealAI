"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";

type Column<T extends object> = { key: keyof T; label: string; render?: (row: T) => ReactNode; className?: string };
type DataTableProps<T extends object> = {
  rows: T[];
  columns: readonly Column<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  compact?: boolean;
};

export function DataTable<T extends object>({ rows, columns, rowKey, searchPlaceholder = "Search records...", compact = false }: DataTableProps<T>) {
  const [query, setQuery] = useState("");
  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(term)));
  }, [query, rows]);

  return (
    <div className={`data-table-wrap ${compact ? "data-table-wrap--compact" : ""}`}>
      <div className="table-toolbar">
        <label className="table-search"><Icon name="search" size={15} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchPlaceholder} aria-label="Search table records" /></label>
        <span className="table-result-count">{filteredRows.length} of {rows.length}</span>
      </div>
      <div className="table-scroll"><table className="data-table">
        <thead><tr>{columns.map((column) => <th className={column.className} key={String(column.key)} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>
          {filteredRows.map((row) => <tr key={rowKey(row)}>{columns.map((column) => <td className={column.className} key={String(column.key)}>{column.render ? column.render(row) : String(row[column.key] ?? "—")}</td>)}</tr>)}
          {filteredRows.length === 0 && <tr><td className="table-empty" colSpan={columns.length}>No matching records. Try a different search.</td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}
