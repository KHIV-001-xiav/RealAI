export function getCurrencyFractionDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency
    }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export function formatMinorCurrency(
  amount: number | string | null,
  currency: string
): string {
  if (amount === null) return "Not set";
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return "Not set";

  const fractionDigits = getCurrencyFractionDigits(currency);
  return new Intl.NumberFormat("en-UG", {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  }).format(numericAmount / (10 ** fractionDigits));
}
