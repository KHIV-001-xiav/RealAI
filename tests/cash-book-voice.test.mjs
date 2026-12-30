import test from "node:test";
import assert from "node:assert/strict";
import { parseCashBookVoiceEntry } from "../src/lib/cash-book/voice-entry.ts";

test("parses a sale stated as a natural sentence with numeric UGX", () => {
  assert.deepEqual(parseCashBookVoiceEntry("I sold maize flour for UGX 45,000"), {
    kind: "sale",
    amount: 45000,
    description: "maize flour",
  });
});

test("parses explicit sale capture in amount-first order", () => {
  assert.deepEqual(parseCashBookVoiceEntry("record sale 32,000 for 2 bags of rice"), {
    kind: "sale",
    amount: 32000,
    description: "2 bags of rice",
  });
});

test("parses an expense spoken with a number in words", () => {
  assert.deepEqual(parseCashBookVoiceEntry("I spent twenty five thousand on transport"), {
    kind: "expense",
    amount: 25000,
    description: "transport",
  });
});

test("parses abbreviated amounts and optional categories are left for review", () => {
  assert.deepEqual(parseCashBookVoiceEntry("record expense of airtime for 12.5k"), {
    kind: "expense",
    amount: 12500,
    description: "airtime",
  });
});

test("does not treat an ambiguous payment message as a sale or expense", () => {
  assert.equal(parseCashBookVoiceEntry("customer paid 45,000 for order 104"), null);
  assert.equal(parseCashBookVoiceEntry("I received 20,000 by mobile money"), null);
  assert.equal(parseCashBookVoiceEntry("check my cash book"), null);
});

test("rejects invalid, missing, and excessive amounts", () => {
  assert.equal(parseCashBookVoiceEntry("I sold maize flour for nothing"), null);
  assert.equal(parseCashBookVoiceEntry("I spent on transport"), null);
  assert.equal(parseCashBookVoiceEntry("record sale 2 billion for rice"), null);
});
