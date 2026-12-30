export type ReconciliationProvider = "mtn_momo" | "airtel_money" | "bank" | "cash" | "other";

export type PaymentReportDraft = {
  providerReference: string;
  amount: number;
  currency: string;
  transactionAt: string;
  payerLabel?: string;
  note?: string;
};

export type CsvParseResult = {
  rows: PaymentReportDraft[];
  errors: string[];
};

function parseCsvRecords(source: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (char === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) records.push(row);
      row = [];
      cell = "";
      continue;
    }

    cell += char;
  }

  if (quoted) throw new Error("The CSV contains an unfinished quoted field.");
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) records.push(row);
  return records;
}

function headerKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findColumn(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const index = headers.findIndex((header) => headerKey(header) === alias);
    if (index >= 0) return index;
  }
  return -1;
}

function parseTransactionDate(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoDate) {
    const date = new Date(Number(isoDate[1]), Number(isoDate[2]) - 1, Number(isoDate[3]), 12, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  const localDate = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  if (localDate) {
    const day = Number(localDate[1]);
    const month = Number(localDate[2]);
    const year = Number(localDate[3]);
    const hour = Number(localDate[4] ?? 12);
    const minute = Number(localDate[5] ?? 0);
    const second = Number(localDate[6] ?? 0);
    const date = new Date(year, month - 1, day, hour, minute, second);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date.toISOString();
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function parseAmount(value: string): number | null {
  const cleaned = value
    .replace(/UGX|KSH|KES|USD|TZS/gi, "")
    .replace(/[\s,]/g, "")
    .replace(/[^0-9.-]/g, "");
  if (!cleaned || !/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) && amount > 0 && amount <= 999_999_999_999.99 ? amount : null;
}

/**
 * Reads a deliberately small, standardised CSV export. The provider is chosen
 * separately by the business; this parser never treats imported rows as verified.
 */
export function parsePaymentStatementCsv(source: string, defaultCurrency: string): CsvParseResult {
  if (source.length > 1_000_000) return { rows: [], errors: ["The CSV is larger than 1 MB. Split it into smaller files."] };

  let records: string[][];
  try {
    records = parseCsvRecords(source.replace(/^\uFEFF/, ""));
  } catch (error) {
    return { rows: [], errors: [error instanceof Error ? error.message : "The CSV could not be read."] };
  }

  if (records.length < 2) {
    return { rows: [], errors: ["Add a header row and at least one transaction."] };
  }

  const headers = records[0];
  const dateIndex = findColumn(headers, ["date", "transactiondate", "transactiondatetime", "datetime", "timestamp", "valuedate"]);
  const referenceIndex = findColumn(headers, ["reference", "transactionid", "transactionreference", "receiptnumber", "receipt", "financialtransactionid", "txnid", "txnreference", "externalreference"]);
  const amountIndex = findColumn(headers, ["paidin", "credit", "creditamount", "deposit", "creditedamount", "amountreceived", "transactionamount", "amount"]);
  const currencyIndex = findColumn(headers, ["currency", "ccy"]);
  const payerIndex = findColumn(headers, ["payer", "sender", "from", "customer", "counterparty", "party"]);
  const noteIndex = findColumn(headers, ["note", "description", "details", "remarks"]);

  if (dateIndex < 0 || referenceIndex < 0 || amountIndex < 0) {
    return {
      rows: [],
      errors: ["The CSV needs date, reference and amount columns. Use the XiAV template to standardise the statement first."],
    };
  }

  const currencyFallback = defaultCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyFallback)) {
    return { rows: [], errors: ["Choose a valid three-letter workspace currency before importing."] };
  }

  if (records.length - 1 > 100) {
    return { rows: [], errors: ["Import up to 100 transactions at a time. Split larger statements into smaller CSV files."] };
  }

  const rows: PaymentReportDraft[] = [];
  const errors: string[] = [];

  for (let index = 1; index < records.length; index += 1) {
    const cells = records[index];
    const valueAt = (column: number) => (column >= 0 ? (cells[column] ?? "").trim() : "");
    const line = index + 1;
    const providerReference = valueAt(referenceIndex).slice(0, 120).toUpperCase();
    const amount = parseAmount(valueAt(amountIndex));
    const transactionAt = parseTransactionDate(valueAt(dateIndex));
    const currency = (valueAt(currencyIndex) || currencyFallback).toUpperCase();

    if (!providerReference) errors.push("Row " + line + ": transaction reference is required.");
    if (amount === null) errors.push("Row " + line + ": enter a valid positive amount.");
    if (!transactionAt) errors.push("Row " + line + ": enter a valid transaction date.");
    if (!/^[A-Z]{3}$/.test(currency)) errors.push("Row " + line + ": currency must be a three-letter code.");

    if (providerReference && amount !== null && transactionAt && /^[A-Z]{3}$/.test(currency)) {
      rows.push({
        providerReference,
        amount: Math.round(amount * 100) / 100,
        currency,
        transactionAt,
        payerLabel: valueAt(payerIndex).slice(0, 120) || undefined,
        note: valueAt(noteIndex).slice(0, 280) || undefined,
      });
    }
  }

  return errors.length ? { rows: [], errors } : { rows, errors: [] };
}
