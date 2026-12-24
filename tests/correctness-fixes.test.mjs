import test from "node:test";
import assert from "node:assert/strict";
import { buildFalVideoQueueBody } from "../src/lib/marketing/video-config.ts";
import { resolveXiAVAIProvider } from "../src/lib/ai/provider.ts";
import { readPassword } from "../src/lib/auth/password.ts";
import { sumStockMovements } from "../src/lib/inventory/stock-quantities.ts";

test("fal queue payload keeps Kling fields at the top level", () => {
  const body = buildFalVideoQueueBody({
    imageUrl: "https://example.supabase.co/storage/v1/object/public/product-images/ws/photo.jpg",
    prompt: "Keep @image_1 unchanged.",
    durationSeconds: 15,
  });

  assert.equal("input" in body, false);
  assert.equal(body.start_image_url.startsWith("https://"), true);
  assert.equal(body.duration, 15);
  assert.equal(body.resolution, "1080p");
  assert.equal(body.enable_safety_checker, true);
});

test("unset AI provider defaults to Groq", () => {
  assert.equal(resolveXiAVAIProvider(undefined), "groq");
  assert.equal(resolveXiAVAIProvider(""), "groq");
  assert.equal(resolveXiAVAIProvider("gateway"), "gateway");
  assert.equal(resolveXiAVAIProvider("GROQ"), "groq");
  assert.throws(() => resolveXiAVAIProvider("openai"), /UnsupportedXiAVAIProvider/);
});

test("sign-up passwords are preserved exactly", () => {
  const formData = new FormData();
  formData.set("password", "  secret with spaces  ");
  assert.equal(readPassword(formData), "  secret with spaces  ");
});

test("stock totals include every movement, including more than 1,000 rows", () => {
  const movements = Array.from({ length: 1005 }, (_, index) => ({
    product_id: index % 2 === 0 ? "maize" : "beans",
    quantity_delta: 1,
  }));
  const quantities = sumStockMovements(movements);
  assert.equal(quantities.get("maize"), 503);
  assert.equal(quantities.get("beans"), 502);
});
