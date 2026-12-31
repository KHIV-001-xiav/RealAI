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
- [x] Add spoken sale/expense capture that prepares an editable cash-book entry and saves only after confirmation.
- [ ] Pilot WhatsApp Business inbound messaging with approved business accounts, explicit contact consent, webhook verification, duplicate protection and a human handoff.
- [x] Add manual payment capture and CSV statement imports for MTN MoMo, Airtel Money, banks and cash; check duplicate references and exact amount/currency order matches without changing order payment state. Reports remain "reported" until separately verified through an authoritative provider record.
- [ ] Add offline-tolerant capture and safe sync states for interrupted connections.
- [ ] Prioritise integrations based on evidence from wholesalers and retailers.
- [ ] Measure time saved, record accuracy, unresolved payment differences, reliability, repeat usage and willingness to pay.

## Phase 5 — Demand-driven Trade Network
- [x] Business network profiles with explicit opt-in publication.
- [x] Supply listings linked to business product records.
- [x] Customer demand requests with quantity, budget and destination.
- [x] Deterministic matching based on product/category, quantity, price and location.
- [x] Matched supplier inbox and quotation submission.
- [x] Buyer match results and quotation comparison.
- [x] Responsive web Trade Desk using the existing demand, supply, quotation, agreement, order and seller-checkout records.
- [ ] Add a live end-to-end test with separate buyer and supplier accounts.
- [ ] Add explicit contact-sharing consent and in-platform notifications.
- [ ] Validate supplier stock and quotation freshness before order creation.
- [ ] Add an in-marketplace buyer payment action on confirmed trade agreements, with buyer identity checks and seller-owned settlement; keep payment status separate from dispatch/receipt and fulfilment.
- [ ] Research and validate the first wholesale/agricultural product categories with real Ugandan businesses.

## Phase 6 — Secure Merchant Payments (Uganda first)
- [ ] Confirm Pesapal and Flutterwave merchant onboarding, supported methods by currency, settlement terms and fees with pilot businesses.
- [x] Implement the Pesapal API v3 adapter for authentication, IPN registration, hosted checkout and transaction-status lookups.
- [x] Add Flutterwave V3 hosted checkout, seller-owned encrypted merchant connections, webhook Secret Hash validation and server-side transaction verification.
- [x] Route hosted-checkout payment methods by currency: Uganda UGX mobile money/cards; Kenya KES M-Pesa/cards; other East African local wallets only when documented and enabled.
- [x] Add a per-business Payments workspace to connect, disable and separate sandbox/live merchant accounts. End-to-end merchant onboarding is still pending.
- [x] Encrypt merchant credentials server-side; keep encryption and Supabase secret keys out of browsers and mobile clients.
- [x] Add workspace-scoped payment attempts, hashed high-entropy payment-link tokens, provider references and an immutable event/audit trail.
- [x] Let authorised staff create a time-limited payment link only for a confirmed, unpaid order with a fixed database amount and currency.
- [x] Add a mobile-first, provider-neutral customer payment page that redirects to the seller's selected hosted checkout. Actual methods depend on merchant approval, country, currency and enabled account.
- [x] Verify payment status server-to-server; never trust browser redirects or IPN payloads as proof of payment.
- [x] Update an order to paid only after provider reference, tracking ID, amount and currency checks pass; preserve newer order states when late or duplicate notifications arrive.
- [x] Make callbacks and retries idempotent; handle pending, failed, reversed, duplicate and late notifications without allowing a second active charge attempt.
- [x] Add business payment activity, verified status refresh and recovery/re-sharing for unused or in-flight payment links.
- [x] Add amount-based business-recorded partial payments and customer-refund ledger entries with remaining-balance checks, request idempotency, duplicate mobile-money/bank-reference checks, audit events and web/Android controls.
- [ ] Add provider-initiated customer refunds and verified online payment links for remaining balances after offline instalments.
- [ ] Run Pesapal and Flutterwave sandbox tests for cards, mobile money pending/failure/success, duplicate/spoofed callbacks, amount/currency mismatch, expired links, tenant isolation and cancellation.
- [ ] Pilot with separate merchant accounts and real business owners before enabling production checkout broadly.
- [ ] Publish live payments only after production migrations, merchant credentials, webhook verification, merchant settlement and end-to-end tests are confirmed.

Payment milestone scope and safeguards: `docs/PAYMENTS_MILESTONE.md`.
Payment environment setup: `docs/PAYMENTS_SETUP.md`.

Payment milestone scope and safeguards: `docs/PAYMENTS_MILESTONE.md`.

## Working rule

Each milestone should be small enough to test. Do not mark a task complete until its implementation and verification evidence exist.
