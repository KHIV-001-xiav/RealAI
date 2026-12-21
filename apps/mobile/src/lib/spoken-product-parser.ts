export type SpokenProductDraft = {
  name: string;
  sku: string;
  category: string;
  unit: string;
  costPrice: string;
  sellingPrice: string;
  reorderLevel: string;
  initialQuantity: string;
  generatedSku: boolean;
};

const spokenCounts: Record<string, number> = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
  fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, dozen: 12,
};

const numberWordPattern =
  "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|dozen)";
const countPhrasePattern =
  "(?:(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|a|an|" +
  numberWordPattern +
  "(?:[ -](?:and[ -])?" +
  numberWordPattern +
  ")*)";

function parseSpokenNumber(value: string): number {
  const cleaned = value
    .replace(/,/g, "")
    .replace(/\b(?:ugx|shillings?|shs)\b/gi, " ")
    .trim()
    .toLowerCase();

  const abbreviated = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*k$/i);
  if (abbreviated) return Number(abbreviated[1]) * 1000;

  const numericScale = cleaned.match(/^(-?\d+(?:\.\d+)?)\s+(hundred|thousand|million)$/i);
  if (numericScale) {
    const scale = numericScale[2] === "hundred" ? 100 : numericScale[2] === "thousand" ? 1000 : 1_000_000;
    return Number(numericScale[1]) * scale;
  }

  const firstNumeric = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (firstNumeric) return Number(firstNumeric[0]);

  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  let total = 0;
  let current = 0;

  for (const word of words) {
    if (word === "and") continue;
    if (word === "hundred") {
      current = (current || 1) * 100;
      continue;
    }
    if (word === "thousand" || word === "million") {
      total += (current || 1) * (word === "thousand" ? 1000 : 1_000_000);
      current = 0;
      continue;
    }

    const number = spokenCounts[word];
    if (number === undefined) return Number.NaN;

    if (number >= 20 && number % 10 === 0) current += number;
    else if (number < 10 && current >= 20 && current % 10 === 0) current += number;
    else current += number;
  }

  return words.length ? total + current : Number.NaN;
}

const productUnitPattern =
  "books?|boxes|bags?|bottles?|pieces?|packs?|cartons?|cases?|pairs?|units?|items?|phones?|shirts?|shoes?|tablets?|laptops?|computers?|chairs?|tables?|jars?|cans?|tins?|packets?|sachets?|rolls?|bundles?|bunch(?:es)?|stems?|heads?|sacks?|crates?|trays?|bales?|loaves?|kilograms?|kgs?|grams?|grammes?|litres?|liters?|metres?|meters?|tonnes?|tons?";
const productUnitWords = new RegExp("^(?:" + productUnitPattern + ")$", "i");

function singularUnit(value: string): string {
  const units: Record<string, string> = {
    books: "book", boxes: "box", bags: "bag", bottles: "bottle", pieces: "piece",
    packs: "pack", cartons: "carton", cases: "case", pairs: "pair", units: "unit",
    items: "item", phones: "phone", shirts: "shirt", shoes: "shoe", tablets: "tablet",
    laptops: "laptop", computers: "computer", chairs: "chair", tables: "table",
    jars: "jar", cans: "can", tins: "tin", packets: "packet", sachets: "sachet",
    rolls: "roll", bundles: "bundle", bunches: "bunch", stems: "stem", heads: "head",
    sacks: "sack", crates: "crate", trays: "tray", bales: "bale", loaves: "loaf",
    kilograms: "kg", kgs: "kg", grams: "gram", grammes: "gram",
    litres: "litre", liters: "litre", metres: "metre", meters: "metre",
    tonnes: "tonne", tons: "ton",
  };
  const key = value.toLowerCase();
  if (units[key]) return units[key];
  if (key.endsWith("ies")) return key.slice(0, -3) + "y";
  return key.endsWith("s") ? key.slice(0, -1) : key;
}

export function isProductCreationCommand(commandText: string): boolean {
  const command = commandText.trim();
  const explicit =
    /^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?product\b|^(?:(?:i\s+)?(?:want|need)\s+you\s+to\s+)(?:add|create)\s+(?:a\s+)?product\b/i;
  if (explicit.test(command)) return true;

  const countFirst = new RegExp(
    "^(?:please\\s+)?(?:add|create|register)\\s+(" + countPhrasePattern + ")\\s+(.+)$",
    "i",
  );
  const natural = command.match(countFirst);
  if (!natural) return false;

  const description = natural[2].trim();
  return !/^(?:customer|customers|client|clients|order|orders|supplier|suppliers|stock|money|expense|expenses|product|products)\b/i.test(description);
}

export function parseProductDraft(commandText: string): SpokenProductDraft | null {
  const command = commandText.trim().replace(/[.!?]+$/, "");
  const explicitPrefix = command.match(
    /^(?:please\s+)?(?:add|create|register)\s+(?:a\s+)?product(?:\s+(?:called|named))?\s+|^(?:(?:i\s+)?(?:want|need)\s+you\s+to\s+)(?:add|create)\s+(?:a\s+)?product(?:\s+(?:called|named))?\s+/i,
  );

  let details = "";
  let initialQuantity = 0;
  let inferredUnit = "";

  if (explicitPrefix) {
    details = command.slice(explicitPrefix[0].length).trim();
  } else {
    const naturalPrefix = command.match(
      new RegExp("^(?:please\\s+)?(?:add|create|register)\\s+(" + countPhrasePattern + ")\\s+(.+)$", "i"),
    );
    if (!naturalPrefix) return null;

    initialQuantity = parseSpokenNumber(naturalPrefix[1]);
    details = naturalPrefix[2].trim()
      .replace(/^(?:new|more)\s+/i, "")
      .replace(/\s+(?:to|into)\s+(?:my\s+)?(?:inventory|stock|shop|store)\.?$/i, "");

    const ofPattern = details.match(new RegExp("^(" + productUnitPattern + ")\\s+of\\s+(.+)$", "i"));
    if (ofPattern) {
      inferredUnit = singularUnit(ofPattern[1]);
      details = ofPattern[2].trim();
    } else {
      const singleUnit = productUnitWords.exec(details);
      if (singleUnit) {
        inferredUnit = singularUnit(singleUnit[0]);
        details = singleUnit[0].charAt(0).toUpperCase() + singleUnit[0].slice(1);
      } else {
        const trailingUnit = details.match(new RegExp("^(.+?)\\s+(" + productUnitPattern + ")$", "i"));
        if (trailingUnit) {
          inferredUnit = singularUnit(trailingUnit[2]);
          details = trailingUnit[1].trim();
        }
      }
    }
  }

  const priceSuffix = details.match(/\s+(?:selling\s+)?(?:at|for|worth)\s+(.+)$/i);
  if (priceSuffix) {
    const price = parseSpokenNumber(priceSuffix[1]);
    if (Number.isFinite(price)) {
      details = details.slice(0, priceSuffix.index).trim() + " selling price " + priceSuffix[1].trim();
    }
  }

  const labelPattern =
    /\b(sku|product\s+code|category|unit|cost\s+price|buying\s+price|purchase\s+price|selling\s+price|sale\s+price|price|reorder\s+level|low[ -]stock\s+(?:alert\s+)?level|opening\s+stock|initial\s+stock|initial\s+quantity|quantity)\b/gi;
  const labels = Array.from(details.matchAll(labelPattern));
  let name = (labels.length ? details.slice(0, labels[0].index) : details)
    .replace(/[,;\s]+$/, "")
    .replace(/\s+with$/i, "")
    .trim();

  if (!name || name.length > 160) return null;

  if (!inferredUnit) {
    const singleNameUnit = productUnitWords.exec(name);
    if (singleNameUnit) {
      inferredUnit = singularUnit(singleNameUnit[0]);
      name = name.charAt(0).toUpperCase() + name.slice(1);
    } else {
      const nameWithUnit = name.match(new RegExp("^(.+?)\\s+(" + productUnitPattern + ")$", "i"));
      if (nameWithUnit) {
        inferredUnit = singularUnit(nameWithUnit[2]);
        name = nameWithUnit[1].trim();
      }
    }
  }

  const values: Record<string, string> = {};
  labels.forEach((match, index) => {
    const label = match[0].toLowerCase().replace(/\s+/g, " ");
    const valueStart = (match.index ?? 0) + match[0].length;
    const valueEnd = index + 1 < labels.length ? (labels[index + 1].index ?? details.length) : details.length;
    values[label] = details.slice(valueStart, valueEnd)
      .replace(/^[\s:=,;]+|[\s,;]+$/g, "")
      .replace(/^(?:is|of|at)\s+/i, "")
      .trim();
  });

  const spokenSku = values["sku"] || values["product code"] || "";
  const generatedSku = !spokenSku;
  const skuName = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "PRODUCT";
  const suffix = Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join("").toUpperCase();

  const costValue = values["cost price"] || values["buying price"] || values["purchase price"] || "";
  const sellingValue = values["selling price"] || values["sale price"] || values["price"] || "";
  const reorderValue = values["reorder level"] || values["low-stock level"] || values["low stock level"] || values["low-stock alert level"] || values["low stock alert level"] || "";
  const quantityValue = values["opening stock"] || values["initial stock"] || values["initial quantity"] || values["quantity"] || "";

  const costPrice = costValue ? parseSpokenNumber(costValue) : null;
  const sellingPrice = sellingValue ? parseSpokenNumber(sellingValue) : null;
  const reorderLevel = reorderValue ? parseSpokenNumber(reorderValue) : 0;
  const parsedInitialQuantity = quantityValue ? parseSpokenNumber(quantityValue) : initialQuantity;
  const draft: SpokenProductDraft = {
    name,
    sku: (spokenSku || "XIAV-" + skuName + "-" + suffix).slice(0, 80),
    category: values["category"] || "",
    unit: singularUnit(values["unit"] || inferredUnit || "unit"),
    costPrice: costPrice === null ? "" : String(costPrice),
    sellingPrice: sellingPrice === null ? "" : String(sellingPrice),
    reorderLevel: String(reorderLevel),
    initialQuantity: String(parsedInitialQuantity),
    generatedSku,
  };

  if (
    draft.category.length > 100 ||
    draft.unit.length < 1 ||
    draft.unit.length > 24 ||
    (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) ||
    (sellingPrice !== null && (!Number.isFinite(sellingPrice) || sellingPrice < 0)) ||
    !Number.isFinite(reorderLevel) || reorderLevel < 0 ||
    !Number.isFinite(parsedInitialQuantity) || parsedInitialQuantity < 0 || parsedInitialQuantity > 1_000_000_000
  ) return null;

  return draft;
}
