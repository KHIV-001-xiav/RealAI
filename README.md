# XiAV — AI Operating System for African Businesses

The GitHub repository is named **RealAI**; the product we are building is **XiAV**.

XiAV is an AI-powered operating system designed to help African businesses run, coordinate, and grow their operations from one workspace.

The long-term vision is a modular system of AI workers that can assist with sales, customer support, inventory, finance, procurement, and business intelligence. We will build and validate the core workflows before allowing agents to perform consequential actions.

## Product direction

**Initial users:** small and growing African businesses that manage customers, orders, stock, and payments across disconnected tools and conversations.

**Initial product:** a business command centre that brings together:
- A clear view of daily business activity.
- Customer and order records.
- Inventory visibility.
- An AI assistant grounded in authorised business information.
- Human approval before consequential actions.

## Development principles

1. Solve one painful workflow well before expanding.
2. Keep business data private and isolated between organisations.
3. Require human approval for payments, external messages, and other consequential actions.
4. Never expose API keys or secrets in browser code or source control.
5. Build modularly, test important behaviour, and document decisions.
6. Design for unreliable connectivity, affordable devices, and practical African business workflows.

## Current application foundation

The `feat/xiav-app-foundation` branch currently includes:
- A responsive Next.js App Router application with the founder-approved XiAV logo.
- Email/password sign-up, sign-in and sign-out through Supabase Auth.
- Cookie-based server sessions using `@supabase/ssr`.
- A protected dashboard and private business workspace listing.
- A voice-first command centre with typed-input fallback.
- Dedicated Customers, Inventory, Orders, AI Team, Approvals and Storefront routes in the signed-in dashboard.
- A business owner, admin or manager can publish a public, mobile-friendly product catalogue at `/store/[slug]`; only explicitly published active product information is visible.
- Customer records can be searched and created in a selected workspace.
- Product records can be added by workspace owners, admins or managers; stock receipts can be recorded after review.
- Orders can be created as drafts with product lines, optional customer and notes; the database validates and calculates totals in one transaction. Saved orders can be searched and reviewed with their line items.
- Authenticated, organisation-scoped business summaries, customer counts, order summaries and inventory reads.
- An approval-gated customer creation action.
- An approval-gated stock receipt action that records only stock already physically received.

### Supported command examples

- `Check my inventory` — read active products and current stock movements.
- `Show my orders` — read recent order records.
- `How many customers do I have?` — count active customer records.
- `Give me a business summary` — summarise available business records.
- Orders are created from the Orders module; choose a workspace, optional customer and one or more product lines, then submit a draft order.
- `Add customer Jane Doe, phone 0700000000, email jane@example.com` — prepare an editable customer proposal. Choose a workspace if needed, then press **Confirm & create customer**.
- `Receive stock 12 for Maize Flour` — find matching active products and prepare a receipt proposal. Review the product and quantity, then press **Confirm stock receipt**.

The customer and stock receipt operations are allowed only to workspace owners, admins, managers and staff. Viewers can read records but cannot perform those writes. The stock receipt action appends a positive stock movement for goods that have already arrived; it does not place an order or pay a supplier.

The connected Supabase project already has baseline tables for profiles, organisations, memberships, customers, products, orders, inventory movements, order items and audit events. Row Level Security is enabled on those tables. This work does not recreate or overwrite that schema.

**Still in development:** public customer checkout, customer accounts and order tracking; general-purpose AI reasoning/provider integration; WhatsApp/SMS or email messaging; MoMo/bank reconciliation and payments; courier booking, delivery verification and logistics integrations; and automated expiry for stale trade reservations. The current command routing and Trade Network matching are deterministic; no AI provider key is connected yet.

## Demand-driven XiAV Trade Network

XiAV is being extended from a business operating system into a demand-driven commerce network. Buyers describe what they need; businesses opt in by publishing what they can supply; XiAV ranks relevant matches and routes each match into the supplier workspace.

The first Trade Network implementation includes:
- Business network profiles with explicit opt-in publication, location and operating areas.
- Supply listings connected to the business product catalogue, with available quantity, minimum order, asking price, currency and lead time.
- Buyer demand requests with product/category, quantity, exact unit, budget, destination and requested date.
- Bidirectional matching: new buyer requests are matched against existing supply, and newly published/updated supply is matched against existing open requests.
- Deterministic ranking using product/category similarity, exact unit and currency, quantity, minimum order, budget and location signals.
- Supply quantities capped by the business's recorded inventory movements. New stock can be advertised after it is recorded in Inventory; reductions in recorded stock trim advertised availability, and zero stock pauses an active listing.
- Supplier notifications when new customer demand matches their supply, and buyer notifications when a supplier submits a quotation.
- A matched supplier inbox, in-app notifications and buyer quotation comparison.

The matching engine is deterministic; it is not a trained AI model. Unit names must match exactly in this first version (for example, `bags` matches `bags`, not `tonnes`). A buyer does not match their own business workspace. Buyer email and phone details are not disclosed to suppliers.

Notifications are in-app only. XiAV does not send WhatsApp/SMS/email messages, collect or settle payments, verify businesses, book transport or arrange delivery. These require separate integrations, explicit consent and transaction safeguards.

### Buyer/supplier trade agreements

A buyer can select a supplier quotation to open a trade agreement. The supplier's owner, admin or manager can accept or decline it. On acceptance, XiAV rechecks recorded inventory and reserves the quoted quantity; the buyer then confirms the agreement. The supplier can mark dispatch, and the buyer must confirm physical receipt. Only after receipt confirmation does XiAV record a sale movement in the supplier's inventory ledger and reduce or pause the listing. Cancellations before final confirmation release the reservation.

Trade agreements are visible only to the buyer and members of the supplying business. State changes generate recipient-only in-app notifications. The database enforces participant and role checks, stock reservation checks, and the allowed state transitions.

When the buyer confirms the supplier's accepted quotation, XiAV creates one linked sales order in that supplier's normal Orders register. The order uses the agreed quotation quantity and price, starts as **confirmed / unpaid**, and is linked to the trade agreement. Buyer contact details are not copied into the supplier's customer records; the supplier sees a private network-buyer reference instead. When the buyer confirms physical receipt, XiAV marks the supplier order **fulfilled**, records the sale in the supplier's inventory ledger, and reduces or pauses the supply listing. Payment remains a separate business record: this workflow does not move money, and dispatch marking is not proof of delivery.

The live database has the network schema and policies applied. A rollback-only integration test used separate buyer and supplier identities under the authenticated database role and completed quotation selection, supplier acceptance, buyer confirmation, supplier order creation, dispatch and receipt. It verified that the buyer could not read the supplier's Orders row, the supplier could read the linked order, the order was confirmed/unpaid then fulfilled, the generated order line total was correct, notifications were recipient-scoped, and the inventory ledger/listing both decreased by the agreed quantity. The test rolled back all records. A full interactive browser test using two real signed-in accounts remains outstanding.
## Getting started

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for Node.js requirements, Supabase environment variables, email callback configuration, local development, and deployment steps.

## Repository map

- `docs/PRODUCT_VISION.md` — target users, problem, first use case, and scope.
- `docs/ARCHITECTURE.md` — technical structure and security boundaries.
- `docs/ROADMAP.md` — phased implementation plan.
- `docs/DEVELOPMENT.md` — application setup and authentication flow.
- `src/` — Next.js application source.

## Status

The feat/xiav-demand-matching branch includes the business workspace, voice-first assistant foundation, storefront/order requests, bidirectional demand matching, quotations, supplier/buyer trade agreements, and supplier-side Orders register integration. The branch has a successful GitHub Actions check and a READY Vercel Preview deployment. It remains under review and has not been merged into the production branch.


## Seller-owned product photographs

Business owners and managers can photograph actual stock from a phone or select an existing real image. Product photos are original seller uploads stored in Supabase Storage; XiAV does not generate replacement product pictures. The inventory form and the existing-product photo editor both support camera capture and gallery selection. Owners, admins and managers can add or replace photos without recreating the product, and the public storefront displays the same real product image. Exact-image fingerprints prevent the same file from being attached to multiple products within one business. Similar-but-edited images are not yet covered by that exact-match check. Photo upload and product-photo replacement rely on workspace-scoped Storage policies and the products table's manager RLS policies.
