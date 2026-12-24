import test from "node:test";
import assert from "node:assert/strict";
import { toSpokenText } from "../../../src/lib/speech/to-spoken-text.ts";

test("mobile uses the shared speech cleaner", () => {
  const spoken = toSpokenText("---\n**UGX 15,000** from https://xiav.business");
  assert.equal(spoken.includes("---"), false);
  assert.equal(spoken.includes("https://"), false);
  assert.match(spoken, /15,000 shillings/);
});
