export const demoMetrics = [
  { label: "Sales today", value: "UGX 2.4M", change: "+8.2%", tone: "positive", note: "Illustrative sample" },
  { label: "Open orders", value: "18", change: "5 need attention", tone: "neutral", note: "Illustrative sample" },
  { label: "Low-stock items", value: "6", change: "2 urgent", tone: "warning", note: "Illustrative sample" },
  { label: "Active customers", value: "124", change: "+12 this week", tone: "positive", note: "Illustrative sample" }
] as const;

export const demoSales = [
  { day: "Mon", height: 42, amount: "1.2M" },
  { day: "Tue", height: 58, amount: "1.7M" },
  { day: "Wed", height: 49, amount: "1.4M" },
  { day: "Thu", height: 72, amount: "2.1M" },
  { day: "Fri", height: 63, amount: "1.9M" },
  { day: "Sat", height: 88, amount: "2.6M" },
  { day: "Sun", height: 34, amount: "1.0M" }
] as const;

export const demoOrders = [
  { id: "ORD-1048", customer: "Kampala Fresh Stores", items: "Maize flour · 40 bags", amount: "UGX 1,840,000", status: "Awaiting payment", tone: "warning" },
  { id: "ORD-1047", customer: "Eastline Distributors", items: "Cooking oil · 24 cartons", amount: "UGX 2,160,000", status: "Processing", tone: "info" },
  { id: "ORD-1046", customer: "Green Basket Market", items: "Beans · 12 bags", amount: "UGX 960,000", status: "Ready for dispatch", tone: "success" },
  { id: "ORD-1045", customer: "Nakasero Retail Hub", items: "Sugar · 30 bags", amount: "UGX 3,450,000", status: "Delivered", tone: "muted" }
] as const;

export const demoStock = [
  { name: "Maize flour · 50kg", detail: "SKU MF-050", quantity: "8 bags", threshold: "15 bags", level: 24 },
  { name: "Cooking oil · 20L", detail: "SKU CO-020", quantity: "4 jerrycans", threshold: "10 jerrycans", level: 17 },
  { name: "Beans · 100kg", detail: "SKU BE-100", quantity: "11 bags", threshold: "20 bags", level: 42 }
] as const;

export const demoActivity = [
  { time: "10:42 AM", title: "New order recorded", detail: "ORD-1048 · Kampala Fresh Stores", icon: "＋" },
  { time: "09:58 AM", title: "Stock movement logged", detail: "Cooking oil · 6 jerrycans received", icon: "↗" },
  { time: "09:20 AM", title: "Customer record updated", detail: "Eastline Distributors", icon: "◎" },
  { time: "Yesterday", title: "Order marked as delivered", detail: "ORD-1045 · Nakasero Retail Hub", icon: "✓" }
] as const;

export const demoWorkers = [
  { name: "Sales worker", detail: "Follow-ups and order drafts", state: "Planned", icon: "↗" },
  { name: "Inventory worker", detail: "Stock health and reorder suggestions", state: "Planned", icon: "▦" },
  { name: "Finance worker", detail: "Payment matching and summaries", state: "Planned", icon: "◫" },
  { name: "Support worker", detail: "Customer replies and case summaries", state: "Planned", icon: "✧" }
] as const;