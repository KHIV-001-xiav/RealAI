# RealAI Implementation Roadmap

## Phase 0 — Foundation
- [x] Identify the initial product direction.
- [x] Record product principles and initial architecture.
- [ ] Create the application scaffold.
- [ ] Add formatting, linting, and type-check scripts.
- [ ] Add a basic test setup and contribution notes.

## Phase 1 — Business workspace
- [ ] Responsive application shell and navigation.
- [ ] Dashboard with clearly labelled empty states.
- [ ] Workspace profile and membership model.
- [ ] Authentication and protected routes.

## Phase 2 — Core operations
- [ ] Customer management.
- [ ] Product catalogue.
- [ ] Inventory movements and low-stock alerts.
- [ ] Order creation and status tracking.
- [ ] Search, filtering, and export.

## Phase 3 — Trusted AI assistant
- [ ] Server-side model-provider adapter.
- [ ] Workspace-scoped retrieval.
- [ ] Read-only questions over authorised business data.
- [ ] Suggested actions with explanations.
- [ ] Approval workflow and audit events for writes.

## Phase 4 — Integrations and field validation
- [ ] Interview and test with real businesses.
- [ ] Prioritise integrations based on evidence.
- [ ] Add messaging and payment reconciliation only with appropriate permissions and safeguards.
- [ ] Measure reliability, usefulness, and willingness to pay.

## Phase 5 — Demand-driven Trade Network
- [x] Business network profiles with explicit opt-in publication.
- [x] Supply listings linked to business product records.
- [x] Customer demand requests with quantity, budget and destination.
- [x] Deterministic matching based on product/category, quantity, price and location.
- [x] Matched supplier inbox and quotation submission.
- [x] Buyer match results and quotation comparison.
- [ ] Add a live end-to-end test with separate buyer and supplier accounts.
- [ ] Add explicit contact-sharing consent and in-platform notifications.
- [ ] Validate supplier stock and quotation freshness before order creation.
- [ ] Add transaction, delivery and payment integrations only after trust and approval controls are proven.
- [ ] Research and validate the first wholesale/agricultural product categories with real Ugandan businesses.

## Phase 6 — Secure Merchant Payments (Uganda first)
- [ ] Confirm Pesapal merchant onboarding, supported payment methods, settlement terms and fees with pilot businesses.
- [ ] Build a provider adapter with Pesapal as the first hosted-checkout integration; keep the design extensible for future gateways.
- [ ] Let each eligible business connect and test its own merchant account. Never pool business funds into a XiAV-owned account.
- [ ] Store merchant credentials encrypted server-side; expose neither credentials nor encryption keys to browsers or mobile clients.
- [ ] Add tenant-scoped payment attempts, payment-link tokens, provider references and immutable verification records.
- [ ] Let a business review a customer request, confirm the final amount and stock, then create a time-limited payment link for that order.
- [ ] Give customers a secure, mobile-first hosted checkout for MTN MoMo, Airtel Money and Visa/Mastercard when enabled for that merchant account.
- [ ] Verify payment status server-to-server with the gateway. Do not trust browser redirects or webhook/IPN payloads as proof of payment.
- [ ] Update order payment status only after verifying merchant reference, order reference, exact amount, currency and a completed provider transaction.
- [ ] Make callbacks and retries idempotent; safely handle pending, failed, reversed, duplicate and late notifications.
- [ ] Add a payment receipt, business transaction history and audit trail; keep cash-on-delivery/collection as an explicitly manual option.
- [ ] Test sandbox success, failure, pending, duplicate callback, spoofed callback, amount/currency mismatch, expired link, tenant isolation and order cancellation.
- [ ] Pilot with separate merchant accounts and real business owners before enabling production checkout broadly.
- [ ] Publish live payments only after production credentials, webhook verification, merchant settlement and end-to-end tests are confirmed.

Payment milestone scope and safeguards: `docs/PAYMENTS_MILESTONE.md`.

## Working rule

Each milestone should be small enough to test. Do not mark a task complete until its implementation and verification evidence exist.
