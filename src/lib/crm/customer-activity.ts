export type CustomerOrderActivity = {
  customer_id: string | null;
  created_at: string;
  status: string;
};

export type CustomerActivity = {
  orderCount: number;
  lastOrderAt: string | null;
  repeatCustomer: boolean;
  inactiveCustomer: boolean;
};

const INACTIVE_AFTER_DAYS = 60;

export function summarizeCustomerActivity(
  customerId: string,
  orders: CustomerOrderActivity[],
  now: Date = new Date(),
): CustomerActivity {
  const related = orders.filter(
    (order) => order.customer_id === customerId && order.status !== "cancelled",
  );
  const lastOrderAt = related
    .map((order) => order.created_at)
    .sort()
    .at(-1) ?? null;

  const inactiveCustomer = lastOrderAt
    ? now.getTime() - new Date(lastOrderAt).getTime() > INACTIVE_AFTER_DAYS * 24 * 60 * 60 * 1000
    : related.length === 0;

  return {
    orderCount: related.length,
    lastOrderAt,
    repeatCustomer: related.length >= 2,
    inactiveCustomer,
  };
}

export function followUpDraft(input: {
  customerName: string;
  businessName: string;
  lastOrderAt: string | null;
}): string {
  const greeting = "Hello " + input.customerName + ",";
  if (!input.lastOrderAt) {
    return greeting + " this is " + input.businessName + ". We would like to help with your next order. Reply when you are ready.";
  }
  const date = new Date(input.lastOrderAt);
  const when = Number.isNaN(date.getTime())
    ? "your last order"
    : date.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
  return greeting + " this is " + input.businessName + ". We noticed it has been a while since " + when + ". Let us know if you need anything restocked.";
}
