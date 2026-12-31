import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [setup, en, lg, sw] = await Promise.all([
  readFile(new URL("../src/components/first-run-setup.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/lib/i18n/dictionaries/en.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/lib/i18n/dictionaries/lg.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/lib/i18n/dictionaries/sw.ts", import.meta.url), "utf8"),
]);

test("first-run product setup saves the entered category and selling unit", () => {
  assert.match(setup, /const \[productCategory, setProductCategory\] = useState\(""?\);/);
  assert.match(setup, /const \[unit, setUnit\] = useState\("piece"\);/);
  assert.match(setup, /category: productCategory\.trim\(\)/);
  assert.match(setup, /unit: unit\.trim\(\) \|\| "piece"/);
  assert.doesNotMatch(setup, /category: whatYouSell/);
  assert.doesNotMatch(setup, /unit: "piece"/);
});

test("first-run setup accepts safe numeric price and opening stock values", () => {
  assert.match(setup, /type="number" inputMode="decimal" min=\{0\} step="0\.01"/);
  assert.match(setup, /type="number" inputMode="decimal" min=\{0\} max=\{1000000000\} step="0\.001"/);
});

test("first-run category and unit prompts are clear in supported languages", () => {
  assert.match(en, /whatSell: "Product category"/);
  assert.match(en, /unit: "Selling unit"/);
  assert.match(lg, /whatSell: "Ekika ky’ekintu"/);
  assert.match(lg, /unit: "Ekipimo ky’okutunda"/);
  assert.match(sw, /whatSell: "Aina ya bidhaa"/);
  assert.match(sw, /unit: "Kipimo cha kuuza"/);
});
