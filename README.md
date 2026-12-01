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

The `feat/xiav-app-foundation` branch adds:
- A Next.js App Router application shell and responsive landing page.
- Email/password sign-up and sign-in through Supabase Auth.
- Cookie-based server sessions using `@supabase/ssr`.
- A protected dashboard that verifies identity server-side.
- Business workspace listing and workspace creation using the existing database model.
- Setup instructions and a build/type-check workflow.

The connected Supabase project already has baseline tables for profiles, organisations, memberships, customers, products, orders, inventory movements, order items, and audit events. Row Level Security is enabled on those tables. This scaffold does not recreate or overwrite that schema.

**Not yet complete:** the app has not been built in CI, configured with deployment environment variables, or deployed from this branch. AI agents and operational workflows are not yet connected by this scaffold.

## Getting started

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for Node.js requirements, Supabase environment variables, email callback configuration, local development, and deployment steps.

## Repository map

- `docs/PRODUCT_VISION.md` — target users, problem, first use case, and scope.
- `docs/ARCHITECTURE.md` — technical structure and security boundaries.
- `docs/ROADMAP.md` — phased implementation plan.
- `docs/DEVELOPMENT.md` — application setup and authentication flow.
- `src/` — Next.js application source.

## Status

Initial application and authentication foundation staged for review. No customer or production business records were created by this scaffold.
