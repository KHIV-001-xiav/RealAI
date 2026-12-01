# XiAV — The operating system for African business

XiAV is the product and platform being built. This codebase lives in the GitHub repository named **RealAI**; the repository name is intentionally unchanged.

XiAV is an intelligent operating system that connects business information, people, workflows, and specialised AI workers in one practical workspace.

## First product: Business Command Centre

Start with a focused workspace for businesses selling physical goods:
- Daily operating dashboard.
- Customer and product records (customer create/list and product catalogue create/list code are scaffolded; database validation is pending).
- Inventory movement history and ledger-derived stock balances (runtime validation pending).
- Draft order creation, detailed line-item review, and a database-enforced fulfilment status sequence (runtime validation pending).
- Read-only AI assistance grounded in authorised business data.
- Human approval before consequential actions.

## Long-term operating system

The platform is designed to grow into coordinated Sales, Marketing, Finance, Inventory, Procurement, Customer Support, Analytics, and Executive AI workers; a structured buyer-supplier trade engine; mobile-money and banking reconciliation; local-language assistance; and lightweight experiences for affordable devices and unreliable connectivity.

## Current status

Foundation stage. The default dashboard is a labelled sample-data preview. Supabase authentication and workspace onboarding are scaffolded, but the connected development project is currently inactive and the database schema remains unapplied. No live AI, WhatsApp, mobile-money, or production business connection is active. Do not enter real business data into the sample preview.

## Technology

- Next.js App Router, React, and TypeScript.
- Modular monolith first; split services only when justified.
- Supabase Auth and PostgreSQL, with cookie-based server-side sessions.
- First-organisation onboarding with an atomic owner-membership function (requires applying the reviewed schema draft).
- PostgreSQL Row Level Security for organisation-level data isolation.
- Server-side AI provider adapter with allowlisted tools.
- Responsive, lightweight web application with a path to an installable PWA.

## Run locally

Requirements: Node.js 22+ and npm.

1. Run `npm install`.
2. Run `npm run dev`.
3. Open `http://localhost:3000`.

Checks: `npm run lint`, `npm run typecheck`, and `npm run build`.

The initial UI works without environment variables because it uses sample data. To enable sign-in, configure the Supabase project URL and publishable key from `.env.example` in your local environment or hosting provider. The linked development project must be active before authentication can be tested. Never expose a Supabase secret key through a `NEXT_PUBLIC_` variable.

## Repository map

- `src/app` — routes and global styles.
- `src/components` — shared interface components.
- `src/lib` — product module definitions, sample data, and organisation-scoped workspace lookup.
- `src/app/customers` — authenticated customer directory (runtime validation pending).
- `src/app/products` — authenticated product catalogue (runtime validation pending).
- `src/app/inventory` — authenticated stock overview, movement entry, and recent ledger (runtime validation pending).
- `src/app/orders` — authenticated order list, order detail, and controlled fulfilment status actions (runtime validation pending).
- `supabase/schema.sql` — reviewed schema draft; not yet applied to a project.
- `docs/PRODUCT_VISION.md` — users, purpose, and first wedge.
- `docs/ARCHITECTURE.md` — platform design and trust boundaries.
- `docs/ROADMAP.md` — staged delivery plan.
- `docs/AI_WORKERS.md` — worker roles and permissions.
- `docs/TRADE_ENGINE.md` — longer-term trade workflow.
- `docs/AFRICA_PLATFORM_STRATEGY.md` — access, localisation, and expansion.
- `docs/SECURITY_MODEL.md` — security requirements and release gates.

Build in small verifiable stages. Do not connect real business data until authentication, authorisation, tenant isolation, and audit behaviour have been tested.
