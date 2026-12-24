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
  { id: "today", label: "Today", shortLabel: "Today", href: "/dashboard/today", color: "#2F80ED" },
  { id: "money", label: "Money", shortLabel: "Money", href: "/dashboard/money", color: "#12B886" },
  { id: "customers", label: "Customers", shortLabel: "Customers", href: "/dashboard/customers", color: "#F08C00" },
  { id: "inventory", label: "My stock", shortLabel: "Stock", href: "/dashboard/inventory", color: "#7048E8" },
  { id: "orders", label: "Orders", shortLabel: "Orders", href: "/dashboard/orders", color: "#E03131" },
  { id: "ai-team", label: "Talk to XiAV", shortLabel: "Talk to XiAV", href: "/dashboard/ai-team", color: "#0CA678" },
  { id: "approvals", label: "Waiting for your OK", shortLabel: "Needs OK", href: "/dashboard/approvals", color: "#F59F00" },
  { id: "storefront", label: "My shop", shortLabel: "My shop", href: "/dashboard/storefront", color: "#1C7ED6" },
  { id: "riders", label: "Riders", shortLabel: "Riders", href: "/dashboard/riders", color: "#1098AD" },
  { id: "suppliers", label: "My suppliers", shortLabel: "Suppliers", href: "/dashboard/suppliers", color: "#D6336C" },
  { id: "supplies", label: "Supplies", shortLabel: "Supplies", href: "/dashboard/supplies", color: "#5C7CFA" },
  { id: "plans", label: "Plans", shortLabel: "Plans", href: "/dashboard/plans", color: "#845EF7" },
] as const;

export type NavItemId = (typeof NAV_ITEMS)[number]["id"];

export function navItemById(id: string) {
  return NAV_ITEMS.find((item) => item.id === id) ?? null;
}
