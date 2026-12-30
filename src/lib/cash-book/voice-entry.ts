import type { CashBookKind } from "./totals";

export type ParsedCashBookVoiceEntry = {
  kind: CashBookKind;
  amount: number;
  description: string;
};

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseNumberWords(value: string): number | null {
  const words = value.toLowerCase().trim().split(/[\s-]+/).filter((word) => word && word !== "and");
  if (!words.length) return null;

  let current = 0;
  let total = 0;
  for (const word of words) {
    if (word in SMALL_NUMBERS) {
      current += SMALL_NUMBERS[word];
    } else if (word in TENS) {
      current += TENS[word];
    } else if (word === "hundred") {
      current = (current || 1) * 100;
    } else if (word === "thousand") {
      total += (current || 1) * 1_000;
      current = 0;
    } else if (word === "million") {
      total += (current || 1) * 1_000_000;
      current = 0;
    } else {
      return null;
    }
  }
  const result = total + current;
  return Number.isSafeInteger(result) && result > 0 ? result : null;
}

function parseAmount(value: string): number | null {
  const amountText = value
    .toLowerCase()
    .replace(/\b(?:ugx|shillings?|shs)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const numeric = amountText.match(/^(\d[\d,]*(?:\.\d{1,2})?)\s*(k|m|thousand|million)?$/i);
  if (numeric) {
    const base = Number(numeric[1].replace(/,/g, ""));
    const multiplier = numeric[2]?.toLowerCase();
    const factor = multiplier === "k" || multiplier === "thousand"
      ? 1_000
      : multiplier === "m" || multiplier === "million"
        ? 1_000_000
        : 1;
    const amount = base * factor;
    return Number.isFinite(amount) && amount > 0 && amount <= 1_000_000_000 ? amount : null;
  }

  const wordAmount = parseNumberWords(amountText);
  return wordAmount !== null && wordAmount <= 1_000_000_000 ? wordAmount : null;
}

function cleanDescription(value: string): string {
  return value
    .replace(/^(?:of|for|on|the)\s+/i, "")
    .replace(/[.,;!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fromSplit(kind: CashBookKind, remainder: string): ParsedCashBookVoiceEntry | null {
  const split = remainder.match(/^(.+)\s+(?:for|on|at|worth)\s+(.+)$/i);
  if (!split) return null;

  const left = split[1].trim();
  const right = split[2].trim();
  const leftAmount = parseAmount(left);
  const rightAmount = parseAmount(right);

  // Accept either "sale rice for 45,000" or "sale 45,000 for rice".
  if (leftAmount !== null && rightAmount === null) {
    const description = cleanDescription(right);
    return description ? { kind, amount: leftAmount, description } : null;
  }
  if (rightAmount !== null && leftAmount === null) {
    const description = cleanDescription(left);
    return description ? { kind, amount: rightAmount, description } : null;
  }
  return null;
}

/**
 * Parse deliberately explicit spoken cash-book phrases.
 * Ambiguous payments and order references are not treated as verified payments.
 */
export function parseCashBookVoiceEntry(command: string): ParsedCashBookVoiceEntry | null {
  const text = command.trim().replace(/[.!?]+$/g, "");
  if (!text || text.length > 300) return null;

  const patterns: Array<{ kind: CashBookKind; prefix: RegExp }> = [
    {
      kind: "sale",
      prefix: /^(?:please\s+)?(?:record|add|log|save|capture)\s+(?:a\s+)?sale\s+(?:of\s+)?(.+)$/i,
    },
    {
      kind: "sale",
      prefix: /^(?:please\s+)?(?:i\s+)?sold\s+(.+)$/i,
    },
    {
      kind: "expense",
      prefix: /^(?:please\s+)?(?:record|add|log|save|capture)\s+(?:an?\s+)?expense\s+(?:of\s+)?(.+)$/i,
    },
    {
      kind: "expense",
      prefix: /^(?:please\s+)?(?:i\s+)?spent\s+(.+)$/i,
    },
    {
      kind: "expense",
      prefix: /^(?:please\s+)?(?:i\s+)?paid\s+(.+)$/i,
    },
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern.prefix);
    if (!match) continue;
    const result = fromSplit(pattern.kind, match[1]);
    if (result && result.description.length <= 180) return result;
  }

  return null;
}
