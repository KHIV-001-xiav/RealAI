export type PlanId = "free" | "pro";

export type PlanLimits = {
  businesses: number;
  products: number;
  customers: number;
  cashBookEntriesPerDay: number;
  aiQuestionsPerDay: number;
  marketingDraftsPerDay: number;
};

export type PlanDefinition = {
  id: PlanId;
  name: string;
  priceLabel: string;
  summary: string;
  benefits: string[];
  limits: PlanLimits;
};

/**
 * Founder-controlled plan catalogue.
 * Prices stay as placeholders until the founder decides amounts and a payment provider.
 */
export const PLAN_CATALOG: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    priceLabel: "Price coming soon",
    summary: "Start tracking money, stock and customers for one business.",
    benefits: [
      "Record sales and expenses in a few taps",
      "See money in, money out and what you kept",
      "Keep a simple list of stock and customers",
      "Ask XiAV for a short daily summary",
    ],
    limits: {
      businesses: 1,
      products: 80,
      customers: 150,
      cashBookEntriesPerDay: 40,
      aiQuestionsPerDay: 20,
      marketingDraftsPerDay: 3,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceLabel: "Price coming soon",
    summary: "For shops that want more room, more questions and more businesses.",
    benefits: [
      "Everything in Free",
      "More products, customers and daily money records",
      "More XiAV questions each day",
      "More than one business on the same account",
    ],
    limits: {
      businesses: 5,
      products: 2000,
      customers: 5000,
      cashBookEntriesPerDay: 400,
      aiQuestionsPerDay: 200,
      marketingDraftsPerDay: 30,
    },
  },
};

export const DEFAULT_PLAN_ID: PlanId = "free";

export function getPlan(planId: string | null | undefined): PlanDefinition {
  return planId === "pro" ? PLAN_CATALOG.pro : PLAN_CATALOG.free;
}

export function isWithinPlanLimit(used: number, limit: number): boolean {
  return used < limit;
}
