import test from "node:test";
import assert from "node:assert/strict";
import { toSpokenText } from "../src/lib/speech/to-spoken-text.ts";
import { pickNaturalVoice } from "../src/lib/speech/pick-voice.ts";

test("speech cleaner strips markdown, dashes and keeps list meaning", () => {
  const spoken = toSpokenText(`
# Today
---
- Maize flour is low
- Sugar is fine
**UGX 15,000** came in.
See [your stock](https://xiav.business/dashboard/inventory)
`);
  assert.equal(spoken.includes("#"), false);
  assert.equal(spoken.includes("---"), false);
  assert.equal(spoken.includes("**"), false);
  assert.equal(spoken.includes("https://"), false);
  assert.match(spoken, /Maize flour is low/);
  assert.match(spoken, /Sugar is fine/);
  assert.match(spoken, /your stock/);
  assert.match(spoken, /15,000 shillings/);
});

test("speech cleaner says currency naturally and drops ids and emojis", () => {
  const spoken = toSpokenText("You kept UGX 15,000 today. Order 11111111-1111-4111-8111-111111111111 ✅");
  assert.match(spoken, /15,000 shillings/);
  assert.equal(spoken.includes("UGX"), false);
  assert.equal(spoken.includes("11111111-1111-4111-8111-111111111111"), false);
  assert.equal(spoken.includes("✅"), false);
});

test("speech cleaner turns tables and pipes into plain words", () => {
  const spoken = toSpokenText("| Item | Amount |\n| --- | --- |\n| Sugar | 2000 |");
  assert.equal(spoken.includes("|"), false);
  assert.match(spoken, /Sugar/);
  assert.match(spoken, /2000/);
});


test("speech cleaner removes escaped Markdown, arrows, icon glyphs and spoken dash names", () => {
  const spoken = toSpokenText(String.raw\`\*\*Luxur\*\* → ↗Coming later
- Bottles – 0 in stock
◇Drafts for you to check
⌘Can answer now\`);
  assert.match(spoken, /Luxur/);
  assert.match(spoken, /Coming later/);
  assert.match(spoken, /Bottles 0 in stock/);
  assert.match(spoken, /Drafts for you to check/);
  assert.match(spoken, /Can answer now/);
  for (const symbol of ["\\\\", "*", "→", "↗", "–", "◇", "⌘", "dash", "arrow"]) {
    assert.equal(spoken.includes(symbol), false, \`spoken output retained \${symbol}\`);
  }
});

test("natural voice picker prefers East African or natural English voices", () => {
  const picked = pickNaturalVoice([
    { name: "Compact", lang: "en-US" },
    { name: "Google UK English", lang: "en-GB" },
    { name: "Natural Uganda", lang: "en-UG" },
  ]);
  assert.equal(picked?.lang, "en-UG");
});
