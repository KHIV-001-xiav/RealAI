# XiAV Implementation Roadmap

## Phase 0 — Foundation
- [x] Record product direction, principles and initial architecture.
- [x] Create a Next.js and TypeScript application scaffold.
- [x] Add lint, type-check and build scripts.
- [x] Add a GitHub Actions quality workflow.
- [ ] Confirm the first clean CI run.

## Phase 1 — Business workspace
- [x] Responsive application shell and navigation.
- [x] Dashboard with clearly labelled sample-data states.
- [x] Initial customer, order and inventory read-only views.
- [x] Draft tenant-scoped core schema and initial RLS policy set in `supabase/schema.sql`.
- [ ] Apply the reviewed schema to the confirmed active Supabase project and verify with database advisors.
- [ ] Workspace profile and membership model, including secure invitation and role-management flows.
- [ ] Authentication and protected routes.

## Phase 2 — Core operations
- [ ] Customer management backed by a database.
- [ ] Product catalogue backed by a database.
- [ ] Inventory movements and low-stock alerts.
- [ ] Order creation and status tracking.
- [ ] Search, filtering and export.
- [ ] Audit trail for business-critical changes.

## Phase 3 — Trusted AI agents
- [x] Server-side model integration with secrets kept outside browser code.
- [x] Workspace-scoped business retrieval through the authenticated Supabase session.
- [x] Executive Agent orchestration through a restricted tool allowlist.
- [x] Read-only Inventory Agent for stock ledger, confirmed-order demand and reorder-gap analysis.
- [x] Return data-coverage warnings when inventory scans reach configured limits.
- [ ] Add durable agent runs, scheduled monitoring and persistent agent memory.
- [ ] Add approval workflow and audit events for consequential AI-proposed writes.

## Phase 4 — Integrations and field validation
- [ ] Interview and test with real businesses.
- [ ] Prioritise integrations based on evidence.
- [ ] Add messaging and payment reconciliation only with safeguards.
- [ ] Prototype supplier and buyer trade workflows.
- [ ] Measure reliability, usefulness and willingness to pay.

Each milestone must be tested before being marked complete. The current UI is a prototype, not a production system.
