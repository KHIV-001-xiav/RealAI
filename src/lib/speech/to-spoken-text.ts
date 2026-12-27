const CURRENCY_SPOKEN: Record<string, { one: string; many: string }> = {
  UGX: { one: "shilling", many: "shillings" },
  KES: { one: "shilling", many: "shillings" },
  TZS: { one: "shilling", many: "shillings" },
  RWF: { one: "franc", many: "francs" },
  BIF: { one: "franc", many: "francs" },
  USD: { one: "dollar", many: "dollars" },
  EUR: { one: "euro", many: "euros" },
  GBP: { one: "pound", many: "pounds" },
  NGN: { one: "naira", many: "naira" },
  GHS: { one: "cedi", many: "cedis" },
  ZAR: { one: "rand", many: "rand" },
  SSP: { one: "pound", many: "pounds" },
};

const CURRENCY_CODES = Object.keys(CURRENCY_SPOKEN).join("|");

const EMOJI_PATTERN =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu;

function spokenCurrency(amountRaw: string, code: string): string {
  const amount = amountRaw.replace(/,/g, "").trim();
  const numeric = Number(amount);
  const names = CURRENCY_SPOKEN[code.toUpperCase()] ?? { one: code, many: code };
  const label = numeric === 1 ? names.one : names.many;
  const pretty = Number.isFinite(numeric)
    ? numeric.toLocaleString("en-UG", { maximumFractionDigits: 2 })
    : amountRaw;
  return pretty + " " + label;
}

function stripMarkdown(text: string): string {
  let value = text.replace(/\r\n/g, "\n");

  // Undo escaped Markdown characters before stripping formatting. Model output
  // sometimes escapes asterisks and underscores, which otherwise leak into TTS.
  value = value.replace(/\\([^\p{L}\p{N}\s])/gu, "$1");

  value = value.replace(/```[\s\S]*?```/g, " ");
  value = value.replace(/`([^`]+)`/g, "$1");
  value = value.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
  value = value.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  value = value.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  value = value.replace(/^\s{0,3}(?:[-*_]\s*){3,}$/gm, " ");
  value = value.replace(/^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/gm, " ");
  value = value.replace(/\|/g, " ");
  value = value.replace(/^\s{0,3}>\s?/gm, "");
  value = value.replace(/(\*\*|__)(.*?)\1/g, "$2");
  value = value.replace(/(\*|_)(.*?)\1/g, "$2");
  value = value.replace(/~~(.*?)~~/g, "$1");
  value = value.replace(/[*_~`#]+/g, " ");

  const lines = value.split("\n").map((line) => {
    const bullet = line.match(/^\s*(?:[-*+•·▪▫◦‣⁃]|\d+[.)])\s+(.*)$/);
    if (!bullet) return line.trim();
    const item = bullet[1].trim().replace(/[.;:]+$/, "");
    return item ? item + "." : "";
  });

  return lines.filter(Boolean).join(" ");
}

function stripUrlsAndIds(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
      " ",
    )
    .replace(/\b(?:id|uuid|sku|ref)[:#]?\s*[A-Z0-9_-]{6,}\b/gi, " ");
}

function speakCurrencies(text: string): string {
  const codeThenAmount = new RegExp(
    "\\b(" + CURRENCY_CODES + "|USh|KSh|TSh)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)",
    "gi",
  );
  const amountThenCode = new RegExp(
    "\\b([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(" + CURRENCY_CODES + ")\\b",
    "gi",
  );

  return text
    .replace(codeThenAmount, (_match, code: string, amount: string) => {
      const mapped = code.toUpperCase() === "USH"
        ? "UGX"
        : code.toUpperCase() === "KSH"
          ? "KES"
          : code.toUpperCase() === "TSH"
            ? "TZS"
            : code.toUpperCase();
      return spokenCurrency(amount, mapped);
    })
    .replace(amountThenCode, (_match, amount: string, code: string) =>
      spokenCurrency(amount, code),
    );
}

export function toSpokenText(input: string): string {
  if (!input || !input.trim()) return "";

  let text = stripMarkdown(input);
  text = stripUrlsAndIds(text);
  text = text.replace(EMOJI_PATTERN, " ");
  text = speakCurrencies(text);
  // Keep the words and figures, but never ask the voice to announce visual
  // decoration such as arrows, diamonds, icon glyphs or mathematical signs.
  text = text.replace(/[\u2022\u00b7\u2190-\u21ff\u2200-\u23ff\u25a0-\u25ff\u2600-\u26ff\u2700-\u27bf]/gu, " ");
  // Convert visible dash variants and hyphenated compounds into natural pauses.
  text = text.replace(/[\u2010-\u2015\u2212-]/gu, " ");
  text = text.replace(/\s+/g, " ").trim();
  text = text.replace(/\s+([,.!?])/g, "$1");
  return text;
}

export const SPEECH_RATE = 0.92;
export const SPEECH_LANGUAGE = "en-UG";

export function spokenCurrencyWords(locale: "en" | "lg" | "sw" = "en"): { one: string; many: string } {
  if (locale === "lg") return { one: "ssente", many: "ssente" };
  if (locale === "sw") return { one: "shilingi", many: "shilingi" };
  return { one: "shilling", many: "shillings" };
}
