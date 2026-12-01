export type ProductModule = {
  slug: string;
  label: string;
  icon: string;
  group: "workspace" | "operations" | "intelligence";
  description: string;
  status: "foundation" | "planned" | "research";
  capabilities: string[];
  nextStep: string;
};

export const productModules: ProductModule[] = [
  {
    slug: "customers", label: "Customers", icon: "◎", group: "operations",
    description: "Keep customer profiles, contact history, and account activity together.",
    status: "planned",
    capabilities: ["Search customer records", "Track recent interactions", "See related orders"],
    nextStep: "Connect authenticated organisation records and build customer create, edit, and search flows."
  },
  {
    slug: "orders", label: "Orders", icon: "▤", group: "operations",
    description: "Create and track orders from enquiry through fulfilment.",
    status: "planned",
    capabilities: ["Order drafts and line items", "Clear order statuses", "Outstanding-order visibility"],
    nextStep: "Implement order creation, validation, status transitions, and permission tests."
  },
  {
    slug: "inventory", label: "Inventory", icon: "▦", group: "operations",
    description: "Understand stock levels through a traceable record of stock movements.",
    status: "planned",
    capabilities: ["Product catalogue and units", "Stock movement ledger", "Low-stock thresholds"],
    nextStep: "Build product management and ledger-based stock calculations before adding reorder automation."
  },
  {
    slug: "procurement", label: "Procurement", icon: "⇄", group: "operations",
    description: "Organise replenishment needs, supplier records, and quote comparisons.",
    status: "planned",
    capabilities: ["Purchase-request drafts", "Supplier quote comparison", "Reorder suggestions"],
    nextStep: "Start with human-reviewed purchase requests after inventory records are reliable."
  },
  {
    slug: "trade", label: "Trade network", icon: "⌘", group: "operations",
    description: "Coordinate structured buyer requests, supplier offers, fulfilment, and verification.",
    status: "research",
    capabilities: ["Structured demand specifications", "Supplier matching and offers", "Delivery evidence and dispute records"],
    nextStep: "Validate one buyer-supplier workflow in one market before building a multi-party trade network."
  },
  {
    slug: "workers", label: "AI workers", icon: "✳", group: "intelligence",
    description: "Coordinate specialised AI workers through bounded tools and human approval.",
    status: "planned",
    capabilities: ["Sales and Customer Support", "Inventory and Procurement", "Finance, Marketing, Analytics, and Executive briefs"],
    nextStep: "Introduce read-only Inventory and Analytics assistance after authentication and tenant isolation are verified."
  },
  {
    slug: "assistant", label: "AI assistant", icon: "✧", group: "intelligence",
    description: "Ask questions about authorised business records and receive grounded explanations.",
    status: "planned",
    capabilities: ["Workspace-scoped answers", "Source-aware explanations", "Suggested next actions"],
    nextStep: "Add a server-side model adapter and read-only retrieval over tested workspace data."
  },
  {
    slug: "finance", label: "Finance", icon: "◫", group: "intelligence",
    description: "Review recorded sales, receivables, and payment references without moving money.",
    status: "planned",
    capabilities: ["Payment-reference capture", "Reconciliation suggestions", "Cash-flow summaries"],
    nextStep: "Validate a safe payment-reconciliation workflow; RealAI is not a bank or lending service."
  },
  {
    slug: "settings", label: "Workspace settings", icon: "⚙", group: "workspace",
    description: "Manage organisation details, members, roles, and regional preferences.",
    status: "foundation",
    capabilities: ["Organisation profile", "Member and role management", "Currency, timezone, and language preferences"],
    nextStep: "Implement Supabase authentication and organisation membership with tested Row Level Security."
  }
];

export function getModuleBySlug(slug: string): ProductModule | undefined {
  return productModules.find((item) => item.slug === slug);
}