import test from "node:test";
import assert from "node:assert/strict";
import { parseVoiceSaleCommand } from "../src/lib/sales/voice-sale.ts";

const products = [
  { id: "maize", name: "Maize Flour", sku: "MF-01" },
  { id: "oil", name: "Cooking Oil", sku: "OIL-01" },
];

test("parses a spoken sale with a quantity and product unit", () => {
  const result = parseVoiceSaleCommand("I sold 3 bags of Maize Flour", products);
  assert.equal(result?.quantity, 3);
  assert.equal(result?.matches[0]?.id, "maize");
});

test("defaults a sale without a stated quantity to one", () => {
  const result = parseVoiceSaleCommand("sell Cooking Oil", products);
  assert.equal(result?.quantity, 1);
  assert.equal(result?.matches[0]?.id, "oil");
});

test("matches the longest catalogue product phrase and captures the spoken amount for review", () => {
  const result = parseVoiceSaleCommand("record sale of Maize Flour for UGX 45,000", products);
  assert.equal(result?.matches[0]?.id, "maize");
  assert.equal(result?.spokenAmount, 45000);
});

test("does not invent a match for a product outside the catalogue", () => {
  const result = parseVoiceSaleCommand("I sold 2 bags of rice", products);
  assert.equal(result?.quantity, 2);
  assert.equal(result?.matches.length, 0);
});

test("does not treat payment or generic conversation as a sale", () => {
  assert.equal(parseVoiceSaleCommand("customer paid 45,000 for order 104", products), null);
  assert.equal(parseVoiceSaleCommand("check my inventory", products), null);
});
