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

## AI provider fallback

Groq remains XiAV's primary AI provider. When Groq returns a temporary capacity or server error (HTTP 429, 500, 502, 503, or 504), the server can retry the same OpenAI-compatible chat request through Cloudflare Workers AI using the default model `@cf/zai-org/glm-4.7-flash`.

Configure these server-side Vercel environment variables to enable the fallback:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` (Workers AI Read permission only)
- `CLOUDFLARE_AI_MODEL` (optional; defaults to `@cf/zai-org/glm-4.7-flash`)

If the Cloudflare credentials are absent, XiAV keeps the existing Groq-only behaviour. Provider credentials must never be exposed in browser code or committed to Git.

Cloudflare's free Workers AI allocation is limited to 10,000 Neurons per day and is not unlimited. The fallback is intended to provide a second free allowance, not a guarantee of uninterrupted service.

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
- Voice-first cash-book capture for explicit sale and expense phrases. XiAV shows an editable draft and saves it only after the user confirms.

### Supported command examples

- `Check my inventory` — read active products and current stock movements.
- `Show my orders` — read recent order records.
- `How many customers do I have?` — count active customer records.
- `Give me a business summary` — summarise available business records.
- Orders are created from the Orders module; choose a workspace, optional customer and one or more product lines, then submit a draft order.
- `Add customer Jane Doe, phone 0700000000, email jane@example.com` — prepare an editable customer proposal. Choose a workspace if needed, then press **Confirm & create customer**.
- `Receive stock 12 for Maize Flour` — find matching active products and prepare a receipt proposal. Review the product and quantity, then press **Confirm stock receipt**.
- `I sold maize flour for 45,000` — prepare an extra cash-book sale entry. Review the amount and description, then press **Confirm & save money record**.
- `I spent 12,000 on transport` — prepare an expense entry for review and confirmation.
- `Prepare supplier orders for low stock` — check the reorder levels and preferred suppliers, then prepare purchase-order drafts for the owner or manager to review in **Approvals**. XiAV does not contact suppliers or send purchase orders until an authorised person approves them.

The customer and stock receipt operations are allowed only to workspace owners, admins, managers and staff. Viewers can read records but cannot perform those writes. The stock receipt action appends a positive stock movement for goods that have already arrived; it does not place an order or pay a supplier. Voice cash-book capture uses the same workspace permission boundary and requires an explicit confirmation before saving. It records reported income or expenditure only; it does not create or confirm an order, mark an order paid, verify a Mobile Money transfer or change stock.

The connected Supabase project already has baseline tables for profiles, organisations, memberships, customers, products, orders, inventory movements, order items and audit events. Row Level Security is enabled on those tables. This work does not recreate or overwrite that schema.

**AI reasoning foundation:** the web command centre has a server-side AI agent with workspace-scoped, read-only tools for business overview, inventory, product lookup, sales summaries and customer-name lookup. The current low-cost route uses Groq directly (`openai/gpt-oss-120b`) through the AI SDK; the server-side `GROQ_API_KEY` is required and must never be exposed to browser or mobile clients. The alternative Vercel AI Gateway path remains available with `XIAV_AI_PROVIDER=gateway` and `AI_GATEWAY_MODEL=spacexai/grok-4.7`. The mobile app can use the same endpoint when an externally reachable XiAV API origin is configured. This is an initial reasoning layer, not yet autonomous business workers.

The signed-in dashboard now shows sales, orders, customers, stock alerts and recent activity from live workspace records only. Customers and products can be edited. Confirming an order updates stock; cancelling a confirmed order restores it. AI agents can prepare write actions as approval requests. Those actions do not run until an owner, admin or manager approves them.

**Still in development:** public customer checkout, customer accounts and order tracking; purchase orders and supplier workflows, customer messaging, MoMo/bank reconciliation, payments and finance automation. Paid fal.ai video rendering stays unavailable until `FAL_KEY` is configured. The current Groq Free plan has provider-enforced request and token limits; account-specific limits can change. No model call is made until a valid server-side provider credential is configured.

## Demand-driven XiAV Trade Network

XiAV is now being extended from a business operating system into a demand-driven commerce network. Customers describe the goods or services they need; businesses opt in by publishing what they can supply; XiAV ranks possible matches and routes matched demand into the supplier's workspace.

The first Trade Network implementation includes:
- Business network profiles with public name and supply location.
- Supply listings connected to a business's existing product catalogue, with seller-entered available quantity, minimum order, asking price, currency and lead time.
- Buyer demand requests with product/category, quantity, unit, budget, destination and requested date.
- Automatic database-side matching using product/category similarity, listed quantity, budget and location signals.
- Supplier request inbox and quotation submission.
- Buyer match results and quotation comparison.

The matching engine is deterministic at this stage; it is not a trained AI model. Matches and offers remain inside XiAV. Suppliers do not see buyer email or phone number. This release does not send WhatsApp/SMS messages, collect payments, verify businesses, reserve stock, book delivery or create confirmed orders. Those capabilities require separate integrations, consent flows and transaction safeguards.

## Getting started

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for Node.js requirements, Supabase environment variables, email callback configuration, local development, and deployment steps.

## Repository map

- `docs/PRODUCT_VISION.md` — target users, problem, first use case, and scope.
- `docs/ARCHITECTURE.md` — technical structure and security boundaries.
- `docs/ROADMAP.md` — phased implementation plan.
- `docs/DEVELOPMENT.md` — application setup and authentication flow.
- `src/` — Next.js application source.

## Status

Application foundation and first approval-gated operations staged for review. The implementation does not create test customers or stock movements in the user's live business data.
