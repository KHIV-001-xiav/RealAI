import test from "node:test";
import assert from "node:assert/strict";
import { shouldDraftReorder, pickNextSupplier, reorderQuantityFor, isLeadTimeElapsed, draftedPurchaseOrderCount } from "../src/lib/reorder/logic.ts";
import { isPublicToken, toPublicDeliveryView, toPublicReceiptView, toPublicTrackView, publicViewLeaksPrivateFields } from "../src/lib/tokens/public-access.ts";
import { canBuyerConfirm, shouldAutoComplete, moneyInAlreadyRecorded } from "../src/lib/orders/completion.ts";
import { haversineKm, formatAboutKm, googleMapsDirectionsUrl } from "../src/lib/maps/geo.ts";
import { suggestRider } from "../src/lib/delivery/suggest-rider.ts";
import { parseListingInstruction } from "../src/lib/listing/draft.ts";

test("reorder drafts only when stock is low, a supplier is linked, and no open order exists", () => {
  const product = {
    id: "p1",
    name: "Maize flour",
    onHand: 3,
    reorderLevel: 5,
    reorderQuantity: 12,
    preferredSupplierId: "s1",
  };
  assert.equal(shouldDraftReorder(product, []), true);
  assert.equal(shouldDraftReorder({ ...product, onHand: 9 }, []), false);
  assert.equal(shouldDraftReorder({ ...product, preferredSupplierId: null }, []), false);
  assert.equal(shouldDraftReorder(product, [{ productId: "p1", status: "sent" }]), false);
  assert.equal(reorderQuantityFor(product), 12);
  assert.equal(pickNextSupplier([
    { id: "s1", rank: 1, name: "A" },
    { id: "s2", rank: 2, name: "B" },
  ], "s1")?.id, "s2");
  assert.equal(isLeadTimeElapsed({ sentAt: "2026-12-20T00:00:00.000Z", leadTimeDays: 3, now: new Date("2026-12-24T00:00:00.000Z") }), true);
});

test("supplier reorder RPC counts are accepted only when they are valid non-negative integers", () => {
  assert.equal(draftedPurchaseOrderCount({ drafted: 3 }), 3);
  assert.equal(draftedPurchaseOrderCount({ drafted: 0 }), 0);
  assert.equal(draftedPurchaseOrderCount({ drafted: -1 }), null);
  assert.equal(draftedPurchaseOrderCount({ drafted: 1.5 }), null);
  assert.equal(draftedPurchaseOrderCount({ drafted: "3" }), null);
  assert.equal(draftedPurchaseOrderCount(null), null);
});

test("public tokens must be unguessable hex and views drop private fields", () => {
  assert.equal(isPublicToken("abc"), false);
  assert.equal(isPublicToken("a".repeat(64)), true);
  const receipt = toPublicReceiptView({
    receipt_number: "R-1",
    business_name: "Shop",
    order_number: "SO-1",
    payment_status: "unpaid",
    currency: "UGX",
    total_amount: 1000,
    created_at: "2026-12-24",
    items: [],
    organization_id: "secret",
    customer_phone: "0700000000",
  });
  assert.equal(receipt?.business_name, "Shop");
  assert.equal("organization_id" in (receipt ?? {}), false);
  const delivery = toPublicDeliveryView({
    business_name: "Shop",
    order_number: "SO-1",
    status: "waiting_for_rider",
    pickup_landmark: "Shop",
    dropoff_landmark: "Gate",
    item_count: 2,
    customer_phone: "0700000000",
    pickup_latitude: 0.3,
    pickup_longitude: 32.5,
  });
  assert.equal("customer_phone" in (delivery ?? {}), false);
  const track = toPublicTrackView({
    business_name: "Shop",
    order_number: "SO-1",
    status: "confirmed",
    payment_status: "unpaid",
    needs_delivery: false,
    receipt_sent: true,
    buyer_confirmed: false,
    disputed: false,
    delivery_status: null,
    items: [],
    shop_latitude: 0.3,
    shop_longitude: 32.5,
    customer_email: "hidden@example.com",
  });
  assert.equal(track?.order_number, "SO-1");
  assert.equal(publicViewLeaksPrivateFields({ organization_id: "x" }), true);
});

test("buyer confirmation and auto-complete follow delivery rules", () => {
  assert.equal(canBuyerConfirm({ status: "draft", buyerConfirmedAt: null, autoCompletedAt: null, disputedAt: null }).ok, false);
  assert.equal(canBuyerConfirm({ status: "confirmed", buyerConfirmedAt: null, autoCompletedAt: null, disputedAt: null }).ok, true);
  assert.equal(canBuyerConfirm({ status: "confirmed", buyerConfirmedAt: null, autoCompletedAt: null, disputedAt: "2026-12-24" }).ok, false);
  assert.equal(shouldAutoComplete({
    order: { status: "confirmed", buyerConfirmedAt: null, autoCompletedAt: null, disputedAt: null },
    delivery: { status: "delivered", deliveredAt: "2026-12-20T00:00:00.000Z" },
    confirmDays: 3,
    now: new Date("2026-12-24T00:00:00.000Z"),
  }), true);
  assert.equal(shouldAutoComplete({
    order: { status: "confirmed", buyerConfirmedAt: null, autoCompletedAt: null, disputedAt: "2026-12-21" },
    delivery: { status: "delivered", deliveredAt: "2026-12-20T00:00:00.000Z" },
    confirmDays: 3,
    now: new Date("2026-12-24T00:00:00.000Z"),
  }), false);
  assert.equal(moneyInAlreadyRecorded("confirmed"), true);
  assert.equal(moneyInAlreadyRecorded("draft"), false);
});

test("nearest rider uses straight-line distance and never claims road travel", () => {
  const km = haversineKm(
    { latitude: 0.3476, longitude: 32.5825 },
    { latitude: 0.3136, longitude: 32.5811 },
  );
  assert.ok(km > 3 && km < 5);
  assert.match(formatAboutKm(km), /about .* km away/);
  const suggestion = suggestRider({
    riders: [
      { id: "far", name: "Far", phone: "0700", areaLandmark: "Ntinda", latitude: 0.36, longitude: 32.61, isActive: true },
      { id: "near", name: "Near", phone: "0701", areaLandmark: "Kampala", latitude: 0.348, longitude: 32.583, isActive: true },
    ],
    dropoffLatitude: 0.3476,
    dropoffLongitude: 32.5825,
  });
  assert.equal(suggestion?.rider.id, "near");
  assert.match(suggestion?.reason ?? "", /straight line/);
  assert.doesNotMatch(suggestion?.reason ?? "", /minutes|road distance of/i);
  assert.match(googleMapsDirectionsUrl(
    { latitude: 0.3, longitude: 32.5 },
    { latitude: 0.31, longitude: 32.51 },
  ), /google.com\/maps\/dir/);
});

test("photo listing instruction reads a name and price", () => {
  const draft = parseListingInstruction("post these shoes at 45,000");
  assert.equal(draft?.name.toLowerCase().includes("shoes"), true);
  assert.equal(draft?.sellingPrice, 45000);
});
