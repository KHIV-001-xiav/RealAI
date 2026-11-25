# XiAV Implementation Status

Updated: 25 November 2026

## Foundation delivered in this change

- The XiAV product vision and staged roadmap establish the product direction and staged delivery plan.
- A Next.js, React, and TypeScript application scaffold has been added.
- A responsive Business Command Centre preview and module information pages are in place.
- The module map covers customers, orders, inventory, procurement, finance, AI assistance, AI workers, trade coordination, and workspace settings.
- Architecture, security, AI-worker, trade-engine, and African platform strategy documents are recorded.
- A Supabase schema draft covers organisation membership, customers, products, stock movements, orders, order items, and audit events with initial RLS policies.
- First-workspace onboarding code and an atomic organisation-and-owner creation RPC have been added to the schema draft; runtime validation is pending.
- A GitHub Actions workflow runs lint, TypeScript, and production-build checks.

## Not yet implemented

- Active Supabase project connection and end-to-end authentication/workspace validation. The existing `xiav-dev` project is currently inactive.
- Customer creation and listing code is present but not yet validated against an active development database.
- Product catalogue creation and listing code is present, including currency-aware selling-price storage and manager-level write checks; runtime validation is pending.
- Inventory movement entry, a recent movement ledger, low-stock/negative-balance indicators, and a `security_invoker` stock-balance view are scaffolded; runtime validation is pending.
- Draft-order creation/listing code and a transaction-scoped RPC that validates workspace customer/products, snapshots catalogue prices, inserts all lines, computes totals, and appends an audit event; runtime validation is pending.
- Controlled order status transitions with a database-enforced state machine, manager-only cancellation, status audit events, order-detail pages, fulfilment actions, and an owner/admin-only order activity timeline; runtime validation is pending.
- Shipment tracking, proof of delivery, and payment recording. The current audit timeline records order creation and status changes only; it is not shipment or payment evidence.
- Live AI model calls, retrieval, or worker execution.
- Approval queue and auditable action execution.
- WhatsApp, SMS, mobile-money, banking, POS, or logistics integrations.
- Trade matching, negotiation, fulfilment, or settlement.
- Offline synchronisation and local-language voice workflows.

## Important safeguards

The dashboard figures are illustrative sample data. Do not use this preview to record real business information.

The SQL file is a schema draft committed for review; it has not been applied to any Supabase project. Review it, run it only in a dedicated development project, check Supabase advisors, and test cross-organisation access before using live data.

Do not mark a roadmap item complete until code, tests, and verification evidence exist. The next milestone is to activate `xiav-dev` when authorised, verify authentication and session refresh, apply the reviewed schema in development, and run cross-tenant and role-permission tests before using real business records.
