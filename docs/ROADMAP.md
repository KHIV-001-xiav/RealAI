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
- [x] Match new demand to existing supply and newly published supply to existing demand.
- [x] Require exact unit and currency matches.
- [x] Cap advertised supply by recorded Inventory stock and reconcile availability after stock movements.
- [x] Notify supplier workspace members when a match is created.
- [x] Notify buyers when a supplier quotation arrives; show recipient-only in-app notifications.
- [ ] Add a full interactive end-to-end test with separate real buyer and supplier accounts.
- [ ] Add explicit buyer contact-sharing consent and external messaging integrations.
- [ ] Add quotation selection, order agreement and buyer/supplier transaction workflow.
- [ ] Validate supplier stock and quotation freshness again before any order creation.
- [ ] Add transaction, delivery and payment integrations only after trust and approval controls are proven.
- [ ] Research and validate the first wholesale/agricultural product categories with real Ugandan businesses.

## Working rule

Each milestone should be small enough to test. Do not mark a task complete until its implementation and verification evidence exist.
