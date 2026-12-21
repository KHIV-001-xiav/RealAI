import test from "node:test";
import assert from "node:assert/strict";
import { isProductCreationCommand, parseProductDraft } from "../src/lib/spoken-product-parser.ts";

test("parses a natural matooke listing with price, unit and opening quantity", () => {
  const draft = parseProductDraft("Add 100 bunches of matooke at UGX 40,000");
  assert.ok(draft);
  assert.equal(draft.name.toLowerCase(), "matooke");
  assert.equal(draft.unit, "bunch");
  assert.equal(draft.initialQuantity, "100");
  assert.equal(draft.sellingPrice, "40000");
  assert.equal(draft.costPrice, "");
  assert.equal(draft.generatedSku, true);
  assert.match(draft.sku, /^XIAV-MATOOKE-/);
});

test("parses a structured product instruction", () => {
  const draft = parseProductDraft(
    "Add product maize flour, SKU MF-01, category food, unit kg, cost price 2,400, selling price 3,000, reorder level 5, opening stock 20",
  );
  assert.ok(draft);
  assert.equal(draft.name.toLowerCase(), "maize flour");
  assert.equal(draft.sku, "MF-01");
  assert.equal(draft.generatedSku, false);
  assert.equal(draft.category, "food");
  assert.equal(draft.unit, "kg");
  assert.equal(draft.costPrice, "2400");
  assert.equal(draft.sellingPrice, "3000");
  assert.equal(draft.reorderLevel, "5");
  assert.equal(draft.initialQuantity, "20");
});

test("parses comma-separated spoken quantities", () => {
  const draft = parseProductDraft("Add 1,000 units of cooking oil at UGX 6,500");
  assert.ok(draft);
  assert.equal(draft.name.toLowerCase(), "cooking oil");
  assert.equal(draft.initialQuantity, "1000");
  assert.equal(draft.unit, "unit");
  assert.equal(draft.sellingPrice, "6500");
});

test("parses a number of bags and a shorthand price", () => {
  const draft = parseProductDraft("Create 25 bags of cement at 30k");
  assert.ok(draft);
  assert.equal(draft.name.toLowerCase(), "cement");
  assert.equal(draft.initialQuantity, "25");
  assert.equal(draft.unit, "bag");
  assert.equal(draft.sellingPrice, "30000");
});

test("parses spoken number words and common Ugandan product units", () => {
  const draft = parseProductDraft("Add one hundred bunches of gonja, selling price 2,500");
  assert.ok(draft);
  assert.equal(draft.initialQuantity, "100");
  assert.equal(draft.unit, "bunch");
  assert.equal(draft.sellingPrice, "2500");
  assert.equal(draft.name.toLowerCase(), "gonja");
});

test("keeps missing price editable instead of inventing one", () => {
  const draft = parseProductDraft("Add product groundnuts, category food, unit kg");
  assert.ok(draft);
  assert.equal(draft.name.toLowerCase(), "groundnuts");
  assert.equal(draft.sellingPrice, "");
  assert.equal(draft.category, "food");
  assert.equal(draft.unit, "kg");
});

test("rejects invalid negative opening quantities", () => {
  assert.equal(
    parseProductDraft("Add 5 bags of rice, opening stock -3, selling price 10,000"),
    null,
  );
});

test("recognises product creation but not customer or stock commands", () => {
  assert.equal(isProductCreationCommand("Add 10 bags of rice"), true);
  assert.equal(isProductCreationCommand("Add product beans"), true);
  assert.equal(isProductCreationCommand("Add customer Jane Doe"), false);
  assert.equal(isProductCreationCommand("Receive stock 10 for rice"), false);
});
