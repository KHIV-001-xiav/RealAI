const CURRENCY_CODE = /^[A-Z]{3}$/;

export const DEFAULT_CURRENCY = "UGX";

export function resolveCurrency(value?: string | null): string {
  const code = (value ?? "").trim().toUpperCase();
  return CURRENCY_CODE.test(code) ? code : DEFAULT_CURRENCY;
}

export function formatMoney(amount: number, currency?: string | null): string {
  const code = resolveCurrency(currency);
  const rounded = Math.round(Number(amount) || 0);
  return code + " " + rounded.toLocaleString("en-UG");
}
