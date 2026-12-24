export type DashboardOrder = {
  status: string;
  payment_status: string;
  total_amount: number;
  currency: string;
  created_at: string;
};

export type DashboardProduct = {
  quantity: number;
  reorder_level: number;
};

export type DashboardCustomer = {
  id: string;
  is_active: boolean;
};

export type CurrencyTotal = {
  currency: string;
  amount: number;
};

export type DailySales = {
  date: string;
  totals: CurrencyTotal[];
};

export type DashboardMetrics = {
  customerCount: number;
  orderCount: number;
  openOrderCount: number;
  unpaidOrderCount: number;
  productCount: number;
  lowStockCount: number;
  recordedSales: CurrencyTotal[];
  paidSales: CurrencyTotal[];
  salesByDay: DailySales[];
};

function addCurrency(map: Map<string, number>, currency: string, amount: number) {
  const key = currency.trim() || "UGX";
  map.set(key, (map.get(key) ?? 0) + amount);
}

function toTotals(map: Map<string, number>): CurrencyTotal[] {
  return Array.from(map.entries())
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((left, right) => left.currency.localeCompare(right.currency));
}

function utcDateKey(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

export function summarizeDashboard(input: {
  orders: DashboardOrder[];
  products: DashboardProduct[];
  customers: DashboardCustomer[];
  stockComplete: boolean;
  now?: Date;
}): DashboardMetrics {
  const now = input.now ?? new Date();
  const recorded = new Map<string, number>();
  const paid = new Map<string, number>();
  const byDay = new Map<string, Map<string, number>>();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    byDay.set(day.toISOString().slice(0, 10), new Map());
  }

  let openOrderCount = 0;
  let unpaidOrderCount = 0;

  for (const order of input.orders) {
    const cancelled = order.status === "cancelled";
    if (!cancelled) {
      addCurrency(recorded, order.currency, Number(order.total_amount) || 0);
      if (order.payment_status === "paid") {
        addCurrency(paid, order.currency, Number(order.total_amount) || 0);
      }
      const dayKey = utcDateKey(order.created_at);
      if (dayKey && byDay.has(dayKey)) {
        addCurrency(byDay.get(dayKey)!, order.currency, Number(order.total_amount) || 0);
      }
    }
    if (order.status === "draft" || order.status === "processing" || order.status === "confirmed") {
      openOrderCount += 1;
    }
    if (!cancelled && order.payment_status !== "paid" && order.payment_status !== "refunded") {
      unpaidOrderCount += 1;
    }
  }

  return {
    customerCount: input.customers.filter((customer) => customer.is_active).length,
    orderCount: input.orders.length,
    openOrderCount,
    unpaidOrderCount,
    productCount: input.products.length,
    lowStockCount: input.stockComplete
      ? input.products.filter((product) => product.quantity <= product.reorder_level).length
      : 0,
    recordedSales: toTotals(recorded),
    paidSales: toTotals(paid),
    salesByDay: Array.from(byDay.entries()).map(([date, totals]) => ({
      date,
      totals: toTotals(totals),
    })),
  };
}

export function formatCurrencyTotals(totals: CurrencyTotal[]): string {
  if (totals.length === 0) return "0";
  return totals
    .map((item) => {
      try {
        return new Intl.NumberFormat("en-UG", {
          style: "currency",
          currency: item.currency,
          maximumFractionDigits: 0,
        }).format(item.amount);
      } catch {
        return item.currency + " " + Math.round(item.amount).toLocaleString("en-UG");
      }
    })
    .join(" · ");
}
