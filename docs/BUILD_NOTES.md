# XiAV Build Notes

## Application foundation
- Next.js App Router, TypeScript and Supabase SSR authentication.
- Authenticated workspaces use the existing organisation membership and RLS policies.
- The default workspace is the most recently created organisation the signed-in user belongs to.
- The application shell includes responsive navigation and a floating voice-first XiAV launcher. The voice window no longer takes up permanent space over the dashboard.
- Dashboard, Customers, Orders and Inventory read tenant-scoped Supabase records. Product, customer, order and incoming-stock forms use server-side actions and role checks.

## Executive Agent and specialist workers
- Added a server-side Executive Agent route with tool-calling support through Groq or Vercel AI Gateway.
- Added a read-only Inventory Agent. It calculates stock from the movement ledger, accounts for confirmed/processing order demand, reports reorder gaps and warns when scan limits are reached.
- The voice interface can listen, submit a spoken request, display the answer, speak replies aloud and continue a hands-free conversation.
- Before a model key is configured, the assistant still supports deterministic, authenticated read operations: business overview, today's orders, latest orders, product catalogue, customer directory and inventory review.
- Model-driven planning and tool selection require a server-only GROQ_API_KEY or an authorised Vercel AI Gateway connection. No provider key is stored in the repository or exposed to the browser.
- Customer creation and already-received stock recording are the only AI write tools in this preview. The signed-in user's role and workspace are checked server-side. Payments, purchases, supplier orders, external messages, lending decisions and stock reservations are not automated.

## Brand identity
- Added a vector identity system based on the approved blue/cyan X, orbital path and African-continent motif.
- Added primary logo, compact wordmark, app mark, monochrome logo and a full identity board.
- Brand line: **Intelligence • Innovation • Impact**; **Africa | And Beyond**.
- Brand statement: **Smart Technology. A Stronger Africa.**
- Brand colours and logo usage are documented in docs/BRAND_GUIDELINES.md.

## Supabase data and security
- The connected Supabase project contains nine core public tables: profiles, organisations, memberships, customers, products, orders, order items, stock movements and audit events.
- Row Level Security is enabled on the nine tables. Tenant-scoped policies and same-organisation foreign keys protect customer, order, product and stock references.
- Stock movements remain append-only for client roles; audit-event writes remain server-side.
- This application work does not create, drop or alter Supabase tables. Keep using the existing schema and policies.
- Remote migration history contains xiav_core_schema and xiav_foreign_key_indexes. Reconcile CLI-generated migration files into the repository before the next schema change.

## Current limitations
- The Sales pipeline, Finance dashboard, Business Intelligence charts and Trade Network concept contain illustrative/sample information. They are labelled as preview/sample data and must not be treated as live financial records.
- The Inventory Agent is read-only. It does not reserve stock, place purchases or silently alter quantities.
- General conversational planning and model-selected tools remain unavailable until a model provider key is configured for the Preview environment.
- Two-user/two-organisation isolation and full end-to-end tests for sign-up, email confirmation, sign-in, sign-out and all write operations still need to be completed before production use.
- No payment gateway, bank/mobile-money statement connection, supplier marketplace or outbound messaging provider is integrated.

## Verification
- GitHub Actions checks lint, TypeScript, static database security rules and the Next.js production build.
- Vercel Preview builds use the connected Supabase URL and publishable key. The service-role key is not exposed to the browser.
- A successful build does not replace authenticated browser testing or two-user/two-organisation isolation tests.

## Next engineering milestone
Connect a model provider using a server-only key, verify the provider's privacy controls, then run authenticated tests for voice conversations, customer creation and stock receipt recording. Afterward complete two-user/two-organisation isolation tests before a production release.
