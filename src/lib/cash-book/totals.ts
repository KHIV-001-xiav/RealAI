export type CashBookKind = "sale" | "expense";

export type CashBookEntry = {
  kind: CashBookKind;
  amount: number;
  currency: string;
  occurred_on: string;
};

export type CashBookOrder = {
  status: string;
  total_amount: number;
  currency: string;
  created_at: string;
};

export type CashBookTotals = {
  moneyIn: number;
  moneyOut: number;
  kept: number;
  currency: string;
  saleCount: number;
  expenseCount: number;
  confirmedOrderCount: number;
};

const CONFIRMED_SALE_STATUSES = new Set(["confirmed", "processing", "fulfilled"]);

export function isConfirmedSale(status: string): boolean {
  return CONFIRMED_SALE_STATUSES.has(status);
}

export function dateKeyInZone(value: string | Date, timeZone = "Africa/Kampala"): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function startOfWeekKey(todayKey: string): string {
  const [year, month, day] = todayKey.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = utc.getUTCDay();
  const mondayOffset = weekday === 0 ? 6 : weekday - 1;
  utc.setUTCDate(utc.getUTCDate() - mondayOffset);
  return utc.toISOString().slice(0, 10);
}

export function inDateRange(dayKey: string, startKey: string, endKey: string): boolean {
  return dayKey >= startKey && dayKey <= endKey;
}

function addAmount(current: number, amount: number): number {
  const next = current + (Number.isFinite(amount) ? amount : 0);
  return Math.round(next * 100) / 100;
}

export function summarizeCashBook(input: {
  entries: CashBookEntry[];
  orders: CashBookOrder[];
  currency: string;
  startKey: string;
  endKey: string;
  timeZone?: string;
}): CashBookTotals {
  const currency = (input.currency || "UGX").toUpperCase();
  const timeZone = input.timeZone ?? "Africa/Kampala";
  let moneyIn = 0;
  let moneyOut = 0;
  let saleCount = 0;
  let expenseCount = 0;
  let confirmedOrderCount = 0;

  for (const entry of input.entries) {
    if ((entry.currency || currency).toUpperCase() !== currency) continue;
    if (!inDateRange(entry.occurred_on, input.startKey, input.endKey)) continue;
    const amount = Number(entry.amount) || 0;
    if (amount <= 0) continue;
    if (entry.kind === "sale") {
      moneyIn = addAmount(moneyIn, amount);
      saleCount += 1;
    } else if (entry.kind === "expense") {
      moneyOut = addAmount(moneyOut, amount);
      expenseCount += 1;
    }
  }

  for (const order of input.orders) {
    if (!isConfirmedSale(order.status)) continue;
    if ((order.currency || currency).toUpperCase() !== currency) continue;
    const dayKey = dateKeyInZone(order.created_at, timeZone);
    if (!dayKey || !inDateRange(dayKey, input.startKey, input.endKey)) continue;
    moneyIn = addAmount(moneyIn, Number(order.total_amount) || 0);
    confirmedOrderCount += 1;
  }

  return {
    moneyIn,
    moneyOut,
    kept: addAmount(moneyIn, -moneyOut),
    currency,
    saleCount,
    expenseCount,
    confirmedOrderCount,
  };
}

export function formatMoney(amount: number, currency = "UGX"): string {
  const code = (currency || "UGX").toUpperCase();
  try {
    return new Intl.NumberFormat("en-UG", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return code + " " + Math.round(amount).toLocaleString("en-UG");
  }
}

export const CASH_BOOK_SALE_CATEGORIES = [
  "Shop sales",
  "Market sales",
  "Customer paid later",
  "Other money in",
] as const;

export const CASH_BOOK_EXPENSE_CATEGORIES = [
  "Stock to sell",
  "Transport",
  "Rent",
  "Airtime and data",
  "Wages",
  "Food",
  "Other money out",
] as const;
