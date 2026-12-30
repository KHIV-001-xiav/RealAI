import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261230210000_xiav_marketplace_foundation.sql", import.meta.url),
  "utf8",
);
const marketplacePage = await readFile(
  new URL("../src/app/marketplace/page.tsx", import.meta.url),
  "utf8",
);
const sellerActions = await readFile(
  new URL("../src/app/dashboard/marketplace-actions.ts", import.meta.url),
  "utf8",
);
const founderActions = await readFile(
  new URL("../src/app/founder/marketplace-verification-actions.ts", import.meta.url),
  "utf8",
);
const retailOrderActions = await readFile(
  new URL("../src/app/store/order-actions.ts", import.meta.url),
  "utf8",
);

test("marketplace discovery exposes only published, verified seller supply", () => {
  assert.match(migration, /verification_status text not null default 'unverified'/);
  assert.match(migration, /is_published is true and verification_status = 'verified'/);
  assert.match(migration, /bp\.verification_status = 'verified'/);
  assert.match(migration, /business_supply_listings_public_marketplace_read/);
  assert.match(marketplacePage, /\.eq\("verification_status", "verified"\)/);
});

test("verification evidence stays private and tied to the submitting workspace user", () => {
  assert.match(migration, /values \(\s*'marketplace-verification-documents',\s*'marketplace-verification-documents',\s*false,/);
  assert.match(migration, /marketplace-verification-document-missing/);
  assert.match(migration, /\(storage\.foldername\(name\)\)\[2\] = \(select auth\.uid\(\)\)::text/);
  assert.match(sellerActions, /marketplace-verification-documents/);
  assert.match(sellerActions, /maxFileBytes = 8 \* 1024 \* 1024/);
});

test("only the founder review action can approve and set a seller as verified", () => {
  assert.match(migration, /grant execute on function public\.review_marketplace_seller_verification[\s\S]*to service_role/);
  assert.match(migration, /from public\.xiav_platform_admins pa/);
  assert.match(founderActions, /requireFounder\(\)/);
  assert.match(founderActions, /review_marketplace_seller_verification/);
  assert.match(migration, /verification_status = case when p_status = 'approved' then 'verified'/);
});

test("supplier offers, selected agreements and demand matches require verified sellers", () => {
  assert.match(migration, /supplier_offers_require_verified_marketplace_seller/);
  assert.match(migration, /trade_agreements_require_verified_marketplace_seller/);
  assert.match(migration, /demand_matches_verified_supplier_only/);
  assert.match(migration, /demand_matches_buyer_or_supplier_read/);
  assert.match(migration, /supplier_offers_buyer_or_supplier_read/);
});


test("retail storefront orders are also restricted to verified and published sellers", () => {
  assert.match(migration, /drop policy if exists storefront_public_read_published/);
  assert.match(migration, /storefront_order_requests_verified_seller_insert/);
  assert.match(migration, /storefront_order_requests_verified_seller_conversion/);
  assert.match(migration, /require_verified_storefront_seller/);
  assert.match(retailOrderActions, /marketplace-seller-verification-required/);
});

test("marketplace uses catalogue-linked product images rather than generated imagery", () => {
  assert.match(migration, /sync_network_listing_product_image/);
  assert.match(migration, /refresh_network_listing_product_image/);
  assert.match(marketplacePage, /getPublicUrl\(row\.product_image_path\)/);
  assert.doesNotMatch(marketplacePage, /AsyncImage|image_gen|generate.*image/i);
});
