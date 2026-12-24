export const PLAIN = {
  moneyIn: "Money in",
  moneyOut: "Money out",
  kept: "What you kept",
  stock: "My stock",
  productCode: "Product code",
  deliver: "Deliver",
  business: "My business",
  waitingOk: "Waiting for your OK",
  history: "History",
  customers: "Customers",
  orders: "Orders",
  talk: "Talk to XiAV",
  shop: "My shop",
  plans: "Plans",
  today: "Today",
} as const;

export const NAV_ITEMS = [
  { id: "overview", label: "Today", href: "/dashboard", symbol: "⌂" },
  { id: "money", label: "Money", href: "/dashboard/money", symbol: "◈" },
  { id: "customers", label: "Customers", href: "/dashboard/customers", symbol: "▤" },
  { id: "inventory", label: "My stock", href: "/dashboard/inventory", symbol: "▦" },
  { id: "orders", label: "Orders", href: "/dashboard/orders", symbol: "↗" },
  { id: "ai-team", label: "Talk to XiAV", href: "/dashboard/ai-team", symbol: "◇" },
  { id: "approvals", label: "Waiting for your OK", href: "/dashboard/approvals", symbol: "◷" },
  { id: "storefront", label: "My shop", href: "/dashboard/storefront", symbol: "▣" },
  { id: "plans", label: "Plans", href: "/dashboard/plans", symbol: "★" },
] as const;
