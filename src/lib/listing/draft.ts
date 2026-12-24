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

export function parseListingInstruction(instruction: string, locale: "en" | "lg" | "sw" = "en"): ListingDraft | null {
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

  const priceLabel = sellingPrice.toLocaleString("en-UG");
  const description = locale === "lg"
    ? name + " kyawandiikiddwa okuva mu kifaananyi. Kakasa nga abaguzi tebannakiraba."
    : locale === "sw"
      ? name + " imeandikwa kutoka picha. Thibitisha kabla wateja hawajaiona."
      : name + " listed from a shop photo. Confirm the details before customers see it.";
  const adCaption = locale === "lg"
    ? name + " kati kiriwo ku " + priceLabel + " ssente. Gulira mu dduuka lyaffe erya XiAV."
    : locale === "sw"
      ? name + " sasa inapatikana kwa shilingi " + priceLabel + ". Agiza kutoka duka letu la XiAV."
      : name + " now available at " + priceLabel + " shillings. Order from our XiAV shop.";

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
  locale?: "en" | "lg" | "sw";
}): string {
  const amount = input.currency + " " + Math.round(input.price).toLocaleString("en-UG");
  if (input.locale === "lg") {
    return input.name + " ku " + amount + ". Laba wano: " + input.shopUrl;
  }
  if (input.locale === "sw") {
    return input.name + " kwa " + amount + ". Angalia hapa: " + input.shopUrl;
  }
  return input.name + " — " + amount + ". See it here: " + input.shopUrl;
}
