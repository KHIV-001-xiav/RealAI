export function flutterwavePaymentOptions(currency: string): string {
  switch (currency.trim().toUpperCase()) {
    case "UGX":
      return "card, mobilemoneyuganda";
    case "KES":
      return "card, mpesa";
    case "TZS":
      return "card, mobilemoneytanzania";
    case "RWF":
      return "card, mobilemoneyrwanda";
    default:
      return "card";
  }
}
