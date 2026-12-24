export type ListingDraft = {
  name: string;
  sellingPrice: number;
  description: string;
  sku: string;
  unit: string;
  adCaption: string;
};

function generatedSku(name: string): string {
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 8) || "ITEM";
  return base + "-" + crypto.randomUUID().slice(0, 4).toUpperCase();
}

export function parseListingInstruction(instruction: string): ListingDraft | null {
  const text = instruction.trim();
  if (!text) return null;

  const priceMatch = text.match(/(?:at|for|price)?\s*(?:ugx|ush|shs)?\s*([0-9][0-9,]*(?:\.\d+)?)\s*(?:ugx|shillings?)?/i);
  const sellingPrice = priceMatch ? Number(priceMatch[1].replace(/,/g, "")) : NaN;
  if (!Number.isFinite(sellingPrice) || sellingPrice < 0) return null;

  let name = text
    .replace(/^(please\s+)?(post|list|sell|add|put)\s+(these|this|the)?\s*/i, "")
    .replace(/\s+(at|for)\s+(ugx|ush|shs)?\s*[0-9][0-9,]*.*$/i, "")
    .replace(/[0-9][0-9,]*(?:\.\d+)?\s*(ugx|shillings?)?/gi, "")
    .trim();

  if (!name) name = "New product";
  name = name.slice(0, 180);

  const description = name + " listed from a shop photo. Confirm the details before customers see it.";
  const adCaption = name + " now available at " + sellingPrice.toLocaleString("en-UG") + " shillings. Order from our XiAV shop.";

  return {
    name,
    sellingPrice,
    description,
    sku: generatedSku(name),
    unit: "piece",
    adCaption,
  };
}

export function buildAdCaption(input: {
  name: string;
  price: number;
  currency: string;
  shopUrl: string;
}): string {
  return input.name + " — " + input.currency + " " + Math.round(input.price).toLocaleString("en-UG") +
    ". See it here: " + input.shopUrl;
}
