# XiAV Implementation Roadmap

This roadmap turns the full XiAV vision into staged, testable releases. The destination is broad; each release must solve a small problem that can be tested with real businesses.

## Phase 0 — Foundation
- [ ] Create the Next.js and TypeScript scaffold.
- [ ] Add responsive workspace shell, dashboard, and module landing pages.
- [ ] Label all sample data clearly.
- [ ] Add lint, type-check, and production-build scripts.
- [ ] Verify the scaffold in a real build environment.
- [ ] Add environment and contribution guidance.

## Phase 1 — Secure business workspace
- [ ] Restore and connect the existing `xiav-dev` development project.
- [ ] Configure its URL and publishable key in local and hosting environments.
- [ ] Verify sign-up, sign-in, sign-out, and protected routes against the active project.
- [ ] Validate first-organisation onboarding and atomic owner membership provisioning in an active development database.
- [ ] Implement controlled membership invitations and acceptance.
- [ ] Verify RLS using cross-tenant tests.
- [ ] Verify customer, product, inventory, and order flows against the active development database.
- [ ] Replace sample data with authenticated database queries.
- [ ] Add audit events for important changes.

## Phase 2 — Core operations
- [ ] Verify customer creation and listing against active development data and role permissions.
- [ ] Product catalogue, categories, and units.
- [ ] Inventory movement ledger and stock-on-hand calculations.
- [ ] Low-stock thresholds and alerts.
- [ ] Draft order creation, line items, detailed review, and database-enforced fulfilment status changes (runtime validation pending).
- [ ] Verify the owner/admin-only order activity timeline and audit-event RLS against an active development database.
- [ ] Search, filtering, CSV export, and import validation.
- [ ] Mobile usability and safe handling of weak connectivity.

## Phase 3 — Trusted AI assistant
- [ ] Server-side provider adapter.
- [ ] Workspace-scoped retrieval with permission checks.
- [ ] Read-only questions about customers, orders, and inventory.
- [ ] Evidence and explanations for answers.
- [ ] Usage limits, cost visibility, and error handling.
- [ ] Suggested actions without automatic execution.

## Phase 4 — Approval system and AI workers
- [ ] Auditable approval queue.
- [ ] Inventory and Sales workers for bounded tasks.
- [ ] Customer Support and Procurement suggestions.
- [ ] Task state, retries, idempotency, and human hand-off.
- [ ] Explicit worker tool and data permissions.
- [ ] Prompt-injection, cross-tenant, and unsafe-tool tests.

## Phase 5 — Field integrations
- [ ] Interview real businesses and observe the first workflow.
- [ ] Prioritise WhatsApp Business, SMS, email, or POS from evidence.
- [ ] Add payment references and reconciliation for the first validated provider.
- [ ] Add consent, retention, dispute, and disconnect procedures.
- [ ] Measure time saved, accuracy, retention, and willingness to pay.

## Phase 6 — Procurement and trade orchestration
- [ ] Model buyer demand and product specifications.
- [ ] Create supplier profiles and verified offers.
- [ ] Match quantity, quality, price, location, availability, and reliability.
- [ ] Add negotiation support with user-defined limits and approval.
- [ ] Coordinate transport, delivery evidence, exceptions, and disputes.
- [ ] Add settlement preparation and reconciliation; never release funds autonomously.

## Phase 7 — African intelligence and ecosystem
- [ ] Localisation and priority-language validation.
- [ ] Offline-friendly workflows and low-bandwidth performance.
- [ ] Evaluate compressed models for cost-sensitive tasks and supported devices.
- [ ] Add mobile-money, banking, logistics, and cross-border adapters after compliance review.
- [ ] Evaluate explainable stock, demand, and cash-flow assistance.
- [ ] Explore credit-risk insights only with consent, governance, legal review, and human decision-makers.

## Long-term direction
A dependable operating system and trade network that lets businesses across African markets coordinate information, people, AI workers, suppliers, and services through one trusted layer.

## Working rule
Do not mark a task complete because a file or mock screen exists. Mark it complete only after implementation, review, and evidence from tests or field validation.
