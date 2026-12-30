import test from "node:test";
import assert from "node:assert/strict";
import { parsePaymentStatementCsv } from "../src/lib/payments/reconciliation.ts";

test("rejects unquoted comma-thousands because CSV field boundaries are ambiguous", () => {
  const result = parsePaymentStatementCsv(
    'transaction_date,reference,amount,currency,payer,note\n2026-12-30,AB123,45,000,UGX,"Mary, customer","Rice order"',
    "UGX",
  );
  assert.equal(result.errors.length, 1);
  assert.equal(result.rows.length, 0);
});

test("parses quoted amounts containing thousands separators", () => {
  const result = parsePaymentStatementCsv(
    'date,transaction_id,amount,currency,payer,description\n30/12/2026,AB123,"45,000",UGX,"Mary, customer","Rice order"',
    "UGX",
  );
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0]?.providerReference, "AB123");
  assert.equal(result.rows[0]?.amount, 45000);
  assert.equal(result.rows[0]?.currency, "UGX");
  assert.equal(result.rows[0]?.payerLabel, "Mary, customer");
  assert.equal(result.rows[0]?.note, "Rice order");
  assert.ok(result.rows[0]?.transactionAt);
});

test("supports common provider statement header aliases and workspace currency fallback", () => {
  const result = parsePaymentStatementCsv(
    "timestamp,financial_transaction_id,paid_in,from\n2026-12-30T10:15:00+03:00,FT998,12500,John",
    "UGX",
  );
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows[0]?.providerReference, "FT998");
  assert.equal(result.rows[0]?.amount, 12500);
  assert.equal(result.rows[0]?.currency, "UGX");
  assert.equal(result.rows[0]?.payerLabel, "John");
});

test("rejects missing references, invalid amounts, invalid dates and excessive rows", () => {
  const invalid = parsePaymentStatementCsv(
    "date,reference,amount\nnot-a-date,,0",
    "UGX",
  );
  assert.equal(invalid.rows.length, 0);
  assert.equal(invalid.errors.length, 3);

  const tooMany = "date,reference,amount\n" + Array.from({ length: 101 }, (_, i) => "2026-12-30,REF" + i + ",100").join("\n");
  assert.match(parsePaymentStatementCsv(tooMany, "UGX").errors[0] ?? "", /100 transactions/);
});

test("rejects malformed quotes and oversized files", () => {
  assert.match(parsePaymentStatementCsv('date,reference,amount\n2026-12-30,AB1,"100', "UGX").errors[0] ?? "", /quoted field/);
  assert.match(parsePaymentStatementCsv("x".repeat(1_000_001), "UGX").errors[0] ?? "", /1 MB/);
});
