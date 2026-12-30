export type VoiceSaleProduct = {
  id: string;
  name: string;
  sku: string;
};

export type ParsedVoiceSale<TProduct extends VoiceSaleProduct = VoiceSaleProduct> = {
  quantity: number;
  matches: TProduct[];
  productPhrase: string;
  spokenAmount?: number;
};

function normalise(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\\s+/g, " ");
}

/**
 * Recognises an explicit sale command against the signed-in workspace's
 * existing catalogue. It never invents a product or interprets an arbitrary
 * payment statement as a sale.
 *
 * The generic product type preserves the caller's catalogue metadata (price,
 * unit, stock, currency, workspace) in every match for the review interface.
 */
export function parseVoiceSaleCommand<TProduct extends VoiceSaleProduct>(
  command: string,
  products: TProduct[],
): ParsedVoiceSale<TProduct> | null {
  const commandText = command.trim();
  const start = commandText.match(
    /^(?:please\\s+)?(?:(?:i\\s+)?(?:just\\s+)?)?(?:sold|sell|record|log|capture)(?:\\s+(?:a\\s+)?sale(?:\\s+of)?)?\\s+(.+)$/i,
  );
  if (!start || commandText.length > 300) return null;

  let productPhrase = start[1].trim();
  let quantity = 1;

  const quantityMatch = productPhrase.match(
    /^(\\d+(?:\\.\\d{1,3})?)\\s+(?:(?:units?|pieces?|pcs?|bags?|boxes?|bottles?|crates?|kg|kgs|litres?|liters?)\\s+)?(?:of\\s+)?(.+)$/i,
  );
  if (quantityMatch) {
    quantity = Number(quantityMatch[1]);
    productPhrase = quantityMatch[2].trim();
  }
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) {
    return { quantity, matches: [], productPhrase };
  }

  // Capture a spoken amount for comparison during review. The server still
  // calculates the sale from the authoritative catalogue price.
  let spokenAmount: number | undefined;
  const amountMatch = productPhrase.match(
    /\\s+(?:for|at)\\s+(?:(?:ugx|shs?)\\s*)?([\\d,]+(?:\\.\\d{1,2})?)\\s*(k|m)?$/i,
  );
  if (amountMatch) {
    const base = Number(amountMatch[1].replace(/,/g, ""));
    const multiplier = amountMatch[2]?.toLowerCase();
    const amount = base * (multiplier === "k" ? 1_000 : multiplier === "m" ? 1_000_000 : 1);
    if (Number.isFinite(amount) && amount > 0 && amount <= 1_000_000_000) spokenAmount = amount;
    productPhrase = productPhrase.slice(0, amountMatch.index).trim();
  }

  const phrase = normalise(productPhrase);
  const matches = products
    .filter((product) => {
      const name = normalise(product.name);
      const sku = normalise(product.sku);
      return Boolean(phrase && (phrase.includes(name) || name.includes(phrase) || phrase === sku));
    })
    .sort((a, b) => normalise(b.name).length - normalise(a.name).length);

  return { quantity, matches, productPhrase, ...(spokenAmount === undefined ? {} : { spokenAmount }) };
}
