export type MarketplacePaymentProvider = "pesapal" | "flutterwave";

/**
 * Prefer Flutterwave where its configured local wallet rails are useful.
 * The caller supplies only active, enabled LIVE merchant connections.
 */
export function chooseMarketplacePaymentProvider(
  currency: string,
  availableProviders: readonly string[],
): MarketplacePaymentProvider | null {
  const available = new Set(
    availableProviders.filter(
      (provider): provider is MarketplacePaymentProvider =>
        provider === "pesapal" || provider === "flutterwave",
    ),
  );
  const code = currency.trim().toUpperCase();
  const preferred: MarketplacePaymentProvider[] =
    ["UGX", "KES", "TZS", "RWF"].includes(code)
      ? ["flutterwave", "pesapal"]
      : ["pesapal", "flutterwave"];

  return preferred.find((provider) => available.has(provider)) ?? null;
}
