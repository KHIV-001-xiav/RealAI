export type OrderStatusTone = "success" | "warning" | "info" | "neutral";

export const orders = [
  { reference: "#OR-1048", customer: "Greenline Stores", date: "25 Nov 2026", channel: "WhatsApp", total: 840000, status: "Processing", statusTone: "info" as OrderStatusTone },
  { reference: "#OR-1047", customer: "Kampala Wholesale", date: "25 Nov 2026", channel: "Phone", total: 1260000, status: "Awaiting payment", statusTone: "warning" as OrderStatusTone },
  { reference: "#OR-1046", customer: "Mirembe Traders", date: "24 Nov 2026", channel: "Walk-in", total: 475000, status: "Completed", statusTone: "success" as OrderStatusTone },
  { reference: "#OR-1045", customer: "Eastgate Supplies", date: "24 Nov 2026", channel: "WhatsApp", total: 2180000, status: "Processing", statusTone: "info" as OrderStatusTone },
  { reference: "#OR-1044", customer: "Nakasero Market Hub", date: "23 Nov 2026", channel: "Phone", total: 320000, status: "Completed", statusTone: "success" as OrderStatusTone },
  { reference: "#OR-1043", customer: "Prime Retail Ltd", date: "22 Nov 2026", channel: "WhatsApp", total: 910000, status: "Needs review", statusTone: "warning" as OrderStatusTone },
  { reference: "#OR-1042", customer: "Lakeside Distributors", date: "21 Nov 2026", channel: "Walk-in", total: 1520000, status: "Completed", statusTone: "success" as OrderStatusTone },
  { reference: "#OR-1041", customer: "City Corner Shop", date: "20 Nov 2026", channel: "Phone", total: 285000, status: "Cancelled", statusTone: "neutral" as OrderStatusTone }
];

export const customers = [
  { id: "CUS-001", name: "Greenline Stores", initials: "GS", email: "orders@greenline.example", segment: "Retailer", orders: 18, spend: 6840000, lastOrder: "25 Nov 2026" },
  { id: "CUS-002", name: "Kampala Wholesale", initials: "KW", email: "procurement@kampala.example", segment: "Wholesaler", orders: 31, spend: 12850000, lastOrder: "25 Nov 2026" },
  { id: "CUS-003", name: "Mirembe Traders", initials: "MT", email: "hello@mirembe.example", segment: "Retailer", orders: 12, spend: 3260000, lastOrder: "24 Nov 2026" },
  { id: "CUS-004", name: "Eastgate Supplies", initials: "ES", email: "sales@eastgate.example", segment: "Distributor", orders: 24, spend: 17400000, lastOrder: "24 Nov 2026" },
  { id: "CUS-005", name: "Nakasero Market Hub", initials: "NH", email: "trade@nakasero.example", segment: "Wholesaler", orders: 9, spend: 2890000, lastOrder: "23 Nov 2026" },
  { id: "CUS-006", name: "Prime Retail Ltd", initials: "PR", email: "buying@prime.example", segment: "Retailer", orders: 15, spend: 5920000, lastOrder: "22 Nov 2026" },
  { id: "CUS-007", name: "Lakeside Distributors", initials: "LD", email: "supply@lakeside.example", segment: "Distributor", orders: 27, spend: 21300000, lastOrder: "21 Nov 2026" }
];

export const inventory = [
  { sku: "PRD-001", name: "Maize flour · 25 kg", initials: "MF", category: "Grain products", stock: 8, reorderAt: 20, unitPrice: 78000 },
  { sku: "PRD-002", name: "Beans · 50 kg", initials: "BN", category: "Grain products", stock: 34, reorderAt: 15, unitPrice: 165000 },
  { sku: "PRD-003", name: "Cooking oil · 20 L", initials: "CO", category: "Household", stock: 6, reorderAt: 12, unitPrice: 148000 },
  { sku: "PRD-004", name: "Sugar · 50 kg", initials: "SG", category: "Food staples", stock: 42, reorderAt: 18, unitPrice: 210000 },
  { sku: "PRD-005", name: "Rice · 25 kg", initials: "RC", category: "Grain products", stock: 11, reorderAt: 16, unitPrice: 92000 },
  { sku: "PRD-006", name: "Cassava flour · 10 kg", initials: "CF", category: "Food staples", stock: 29, reorderAt: 12, unitPrice: 46000 },
  { sku: "PRD-007", name: "Groundnuts · 20 kg", initials: "GN", category: "Agricultural produce", stock: 17, reorderAt: 10, unitPrice: 112000 }
];
