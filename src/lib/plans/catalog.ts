export type PlanId = "free" | "start" | "pro" | "business" | "enterprise";
export type BillingCycle = "monthly" | "annual";

export type PlanLimits = {
  teamMembers: number | null;
  products: number | null;
  customers: number | null;
  ordersPerMonth: number | null;
  cashBookEntriesPerMonth: number | null;
  aiQuestionsPerDay: number | null;
  marketingDraftsPerDay: number | null;
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  priceMonthlyUGX: number | null;
  priceAnnualUGX: number | null;
  priceLabel: string;
  annualPriceLabel: string;
  summary: string;
  benefits: string[];
  limits: PlanLimits;
  featured?: boolean;
  customQuote?: boolean;
};

const unlimited = null;

export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthlyUGX: 0,
    priceAnnualUGX: 0,
    priceLabel: "Free",
    annualPriceLabel: "Free",
    summary: "A clear, dependable starting point for one small business.",
    benefits: [
      "Sales, expenses, stock, orders and customer records",
      "One team member",
      "Up to 80 active products and 150 customers",
      "20 XiAV AI questions per day",
      "3 saved AI marketing drafts per day",
    ],
    limits: {
      teamMembers: 1,
      products: 80,
      customers: 150,
      ordersPerMonth: 500,
      cashBookEntriesPerMonth: 1000,
      aiQuestionsPerDay: 20,
      marketingDraftsPerDay: 3,
    },
  },
  start: {
    id: "start",
    name: "Start",
    priceMonthlyUGX: 20000,
    priceAnnualUGX: 200000,
    priceLabel: "UGX 20,000 / month",
    annualPriceLabel: "UGX 200,000 / year",
    summary: "For a shop ready to organise more of its daily work.",
    benefits: [
      "Everything in Free",
      "2 team members",
      "Up to 500 active products and 500 customers",
      "35 XiAV AI questions per day",
      "8 saved AI marketing drafts per day",
      "Monthly order and cash-book activity allowances",
    ],
    limits: {
      teamMembers: 2,
      products: 500,
      customers: 500,
      ordersPerMonth: 1500,
      cashBookEntriesPerMonth: 3000,
      aiQuestionsPerDay: 35,
      marketingDraftsPerDay: 8,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthlyUGX: 59000,
    priceAnnualUGX: 590000,
    priceLabel: "UGX 59,000 / month",
    annualPriceLabel: "UGX 590,000 / year",
    summary: "For growing retailers and wholesalers that need more control.",
    benefits: [
      "Everything in Start",
      "5 team members",
      "Up to 2,500 active products and 5,000 customers",
      "100 XiAV AI questions per day",
      "25 saved AI marketing drafts per day",
      "Larger daily AI allowance and higher activity limits",
    ],
    limits: {
      teamMembers: 5,
      products: 2500,
      customers: 5000,
      ordersPerMonth: 5000,
      cashBookEntriesPerMonth: 10000,
      aiQuestionsPerDay: 100,
      marketingDraftsPerDay: 25,
    },
    featured: true,
  },
  business: {
    id: "business",
    name: "Business",
    priceMonthlyUGX: 149000,
    priceAnnualUGX: 1490000,
    priceLabel: "UGX 149,000 / month",
    annualPriceLabel: "UGX 1,490,000 / year",
    summary: "For established businesses with larger teams and heavier activity.",
    benefits: [
      "Everything in Pro",
      "20 team members",
      "Up to 20,000 active products and 50,000 customers",
      "300 XiAV AI questions per day",
      "80 saved AI marketing drafts per day",
      "Higher operating capacity for busier teams",
    ],
    limits: {
      teamMembers: 20,
      products: 20000,
      customers: 50000,
      ordersPerMonth: 20000,
      cashBookEntriesPerMonth: 50000,
      aiQuestionsPerDay: 300,
      marketingDraftsPerDay: 80,
    },
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    priceMonthlyUGX: unlimited,
    priceAnnualUGX: unlimited,
    priceLabel: "Custom pricing",
    annualPriceLabel: "Custom pricing",
    summary: "A scoped agreement for organisations with specialised requirements.",
    benefits: [
      "Capacity and service scope agreed after discovery",
      "Custom commercial proposal",
      "Scope and service commitments written into an agreed contract",
    ],
    limits: {
      teamMembers: unlimited,
      products: unlimited,
      customers: unlimited,
      ordersPerMonth: unlimited,
      cashBookEntriesPerMonth: unlimited,
      aiQuestionsPerDay: unlimited,
      marketingDraftsPerDay: unlimited,
    },
    customQuote: true,
  },
};

export const DEFAULT_PLAN_ID: PlanId = "free";

export function getPlan(planId: string | null | undefined): PlanDefinition {
  return planId && Object.prototype.hasOwnProperty.call(PLAN_CATALOG, planId)
    ? PLAN_CATALOG[planId as PlanId]
    : PLAN_CATALOG[DEFAULT_PLAN_ID];
}

export function isWithinPlanLimit(used: number, limit: number | null): boolean {
  return limit === null || used < limit;
}

export function formatUGX(amount: number): string {
  return "UGX " + new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(amount);
}

export function annualSavingUGX(plan: PlanDefinition): number {
  if (plan.priceMonthlyUGX === null || plan.priceAnnualUGX === null) return 0;
  return Math.max(0, plan.priceMonthlyUGX * 12 - plan.priceAnnualUGX);
}
