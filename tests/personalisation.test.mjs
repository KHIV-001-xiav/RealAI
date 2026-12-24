import test from "node:test";
import assert from "node:assert/strict";
import {
  chosenDisplayName,
  orderAppsForHome,
  orderHelpersForBusiness,
  parseFavouriteApps,
  parseVoicePreference,
  preferredPersonName,
} from "../src/lib/profile/prefs.ts";
import { cropSourceRect } from "../src/lib/profile/crop-image.ts";
import { firstNameFrom } from "../src/lib/copy/plain.ts";
import { pickNaturalVoice } from "../src/lib/speech/pick-voice.ts";
import { sunbirdVoiceForPreference } from "../src/lib/speech/voice-preference.ts";
import { toPublicReceiptView } from "../src/lib/tokens/public-access.ts";

test("greeting prefers the chosen name and ignores Shop", () => {
  assert.equal(chosenDisplayName("Shop"), null);
  assert.equal(preferredPersonName("Khisa Nakato", "owner@shop.test"), "Khisa Nakato");
  assert.equal(preferredPersonName("Shop", "khisa@shop.test"), "khisa");
  assert.equal(firstNameFrom("Khisa Nakato"), "Khisa");
  assert.equal(firstNameFrom("Shop", "there"), "there");
});

test("favourite apps stay first and business type reorders the rest", () => {
  assert.deepEqual(parseFavouriteApps(["orders", "orders", "nope", "sell", "money", "inventory", "customers", "riders", "supplies", "plans", "ai-team"]), [
    "orders", "sell", "money", "inventory", "customers", "riders", "supplies", "plans",
  ]);
  const ordered = orderAppsForHome({ favouriteApps: ["plans", "orders"], businessType: "pharmacy" });
  assert.equal(ordered[0], "plans");
  assert.equal(ordered[1], "orders");
  assert.equal(ordered[2], "inventory");
  const helpers = orderHelpersForBusiness(
    [{ id: "sales" }, { id: "stock" }, { id: "supplies" }],
    "farm",
  );
  assert.deepEqual(helpers.map((item) => item.id), ["stock", "supplies", "sales"]);
});

test("voice preference maps Luganda speakers and Swahili gender", () => {
  assert.equal(sunbirdVoiceForPreference("lug", parseVoicePreference({ lg: "Kato" })), "Kato");
  assert.equal(sunbirdVoiceForPreference("swa", parseVoicePreference({ sw: "male" })), "Salim");
  assert.equal(sunbirdVoiceForPreference("swa", {}), "Rehema");
  const picked = pickNaturalVoice([
    { name: "Google UK English Female", lang: "en-GB" },
    { name: "Google UK English Male", lang: "en-GB" },
  ], "en", "male");
  assert.match(picked?.name ?? "", /Male/);
});

test("circle crop stays inside the photo and public receipts keep shop logos", () => {
  const rect = cropSourceRect({
    imageWidth: 800,
    imageHeight: 600,
    viewSize: 240,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
  });
  assert.equal(rect.size, 600);
  assert.ok(rect.sx >= 0 && rect.sy >= 0);
  const receipt = toPublicReceiptView({
    receipt_number: "R-1",
    business_name: "Nakato Shop",
    order_number: "SO-1",
    payment_status: "paid",
    currency: "UGX",
    total_amount: 1000,
    created_at: "2026-12-24",
    items: [],
    shop_logo_url: "https://example.test/logo.jpg",
    organization_id: "secret",
  });
  assert.equal(receipt?.shop_logo_url, "https://example.test/logo.jpg");
  assert.equal("organization_id" in (receipt ?? {}), false);
});
