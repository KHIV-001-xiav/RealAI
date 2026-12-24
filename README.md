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

The application includes:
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

The connected Supabase project has baseline tables for profiles, organisations, memberships, customers, products, orders, inventory movements, order items and audit events. Row Level Security is enabled on those tables. The video-studio migration is separate and must be applied to the target Supabase project before its save/load library can be used.

**AI reasoning foundation:** the web command centre has a server-side AI agent with workspace-scoped, read-only tools for business overview, inventory, product lookup, sales summaries and customer-name lookup. The current low-cost route uses Groq directly (`openai/gpt-oss-120b`) through the AI SDK; the server-side `GROQ_API_KEY` is required and must never be exposed to browser or mobile clients. The alternative Vercel AI Gateway path remains available with `XIAV_AI_PROVIDER=gateway` and `AI_GATEWAY_MODEL=spacexai/grok-4.7`. The mobile app can use the same endpoint when an externally reachable XiAV API origin is configured. This is an initial reasoning layer, not yet autonomous business workers.

**Still in development:** public customer checkout, customer accounts and order tracking; autonomous or approval-queued agent actions; purchase orders and supplier workflows, order fulfilment and stock reservation, customer messaging, MoMo/bank reconciliation, payments and finance automation. No model call is made until a valid server-side provider credential is configured.

## Marketing Agent and Video Studio

The AI Team workspace includes a human-reviewed marketing workflow:
- Generate copy drafts from a selected workspace and optional active product.
- Review, edit and save campaign drafts in a workspace-scoped campaign library.
- Plan connected video campaigns with 3–7 episodes, a selected 3–45 second duration per episode, platform, aspect ratio, release cadence, tone and language.
- The series planner creates episode scripts, hooks, shot lists, on-screen text, calls to action and a campaign-wide visual guide. Planning does not generate videos, spend video credits, schedule content or publish posts.

XiAV Video Studio is an in-app multi-track editor:
- Add owner-uploaded photos, video clips, voice recordings and music.
- Capture a photo or video from a supported device camera.
- Set the default display duration for still photos, add editable text overlays and choose vertical, landscape or square output.
- Save and reopen video timelines within the selected business workspace. Uploaded editor media is stored in a private Supabase Storage bucket with workspace-scoped access policies.
- Export an MP4 locally in the browser. Keep XiAV open while the browser renders; this local export does not use cloud-rendering credits.

The separate product-photo motion preview uses the fal.ai Kling 4.5 Preview endpoint. It is optional, uses paid provider credits, requires a server-side `FAL_KEY`, and asks the workspace owner to confirm the estimated cost before starting. It uses an owner-uploaded product photo and does not publish the result. A generated preview should be checked against the real product because AI motion can alter small details.

The root web application requires Node.js 24.x for the Shotstack Studio editor dependency. The mobile app build remains on its Expo-compatible Node 22.13.0 runtime in CI.

## Demand-driven XiAV Trade Network

XiAV is being extended from a business operating system into a demand-driven commerce network. Customers describe the goods or services they need; businesses opt in by publishing what they can supply; XiAV ranks possible matches and routes matched demand into the supplier's workspace.

The first Trade Network implementation includes:
- Business network profiles with public name and supply location.
- Supply listings connected to a business's existing product catalogue, with seller-entered available quantity, minimum order, asking price, currency and lead time.
- Buyer demand requests with product/category, quantity, unit, budget, destination and requested date.
- Automatic database-side matching using product/category similarity, listed quantity, budget and location signals.
- Supplier request inbox and quotation submission.
- Buyer match results and quotation comparison.

The matching engine is deterministic at this stage; it is not a trained AI model. Matches and offers remain inside XiAV. Suppliers do not see buyer email or phone number. This release does not send WhatsApp/SMS messages, collect payments, verify businesses, reserve stock, book delivery or create confirmed orders. Those capabilities require separate integrations, consent flows and transaction safeguards.

## Getting started

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for Node.js requirements, Supabase environment variables, email callback configuration, local development, and deployment steps. See [.env.example](.env.example) for the server-side variables, including optional AI video generation.

## Repository map

- `docs/PRODUCT_VISION.md` — target users, problem, first use case, and scope.
- `docs/ARCHITECTURE.md` — technical structure and security boundaries.
- `docs/ROADMAP.md` — phased implementation plan.
- `docs/DEVELOPMENT.md` — application setup and authentication flow.
- `src/` — Next.js application source.

## Status

Core operations, a read-only AI reasoning layer, human-reviewed marketing drafts, a campaign-series planner and the video editor are implemented in the current feature branch. Before production rollout, apply and verify the new video-project/storage migration on the intended Supabase project, run CI, confirm the Vercel Node runtime, and test editing/export on real target devices. No test customers, orders or stock movements are created by this feature.
