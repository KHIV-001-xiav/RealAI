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
- [x] Let a buyer select a supplier quotation and request a trade agreement.
- [x] Let supplier owners, admins or managers accept or decline a selected quotation.
- [x] Revalidate inventory and reserve the quoted quantity when the supplier accepts.
- [x] Require buyer confirmation before the agreement is confirmed.
- [x] Let the supplier mark dispatch and require the buyer to confirm physical receipt.
- [x] Deduct stock from the supplier ledger only after buyer-confirmed receipt; reduce or pause the supply listing.
- [x] Release a reservation when a permitted pre-dispatch cancellation occurs.
- [x] Notify the buyer and supplier workspace members about trade-agreement state changes.
- [x] Test the complete workflow under the authenticated database role with separate buyer/supplier identities in a rolled-back transaction.
- [x] Create a linked supplier-side sales order when the buyer confirms a quotation; show it in the normal Orders register.
- [x] Mark the linked supplier order fulfilled only after buyer-confirmed receipt; keep payment status separate and unpaid.
- [x] Preserve buyer contact privacy by avoiding an automatic supplier customer record; scope order reads to supplier workspace members.
- [x] Verify supplier order creation, order-row privacy, generated line totals, fulfilment and stock deduction in a rolled-back two-identity integration test.
- [ ] Complete a full interactive browser test with two real signed-in buyer and supplier accounts.
- [ ] Add automatic expiry/release for stale supplier or buyer approvals.
- [ ] Add explicit buyer contact-sharing consent and external messaging integrations.
- [ ] Add payments, MoMo/bank settlement and courier/delivery integrations only after trust and approval controls are proven.
- [ ] Research and validate the first wholesale/agricultural product categories with real Ugandan businesses.

## Working rule

Each milestone should be small enough to test. Do not mark a task complete until its implementation and verification evidence exist.
