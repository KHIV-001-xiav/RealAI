# XiAV Initial Architecture

## Architecture approach
Begin with a modular monolith: one deployable application with clearly separated domain modules. This is easier to build, test and operate at the beginning than a network of microservices. Modules can be separated later if scale or team boundaries justify it.

## Current application foundation
- Web application: Next.js App Router with TypeScript and React.
- Runtime: Node.js 22.
- Authentication and workspace sessions: Supabase Auth with server-side membership resolution.
- Core operations: tenant-scoped customer, product, inventory movement and draft-order flows.
- AI entry point: voice-first assistant UI backed by a server-side model endpoint.
- Quality checks: ESLint, TypeScript, schema checks and a GitHub Actions workflow.
- Some Sales, Finance, Intelligence and Trade views still contain sample or conceptual data; those figures are not live business records.
- Database schema and additive migrations are versioned under `supabase/`; hosted database state and policies must still be verified before production use.

## Current and planned service stack
- Database: Supabase PostgreSQL with Row Level Security.
- AI layer: server-side model integration through Groq or Vercel AI Gateway; keep provider details behind server code.
- Agent tools: restricted, typed-by-contract business operations with workspace scoping and validation.
- Hosting: Vercel previews, with production promotion kept separate from feature work.
- Testing: unit tests for pure domain logic and integration tests for data access, permissions and cross-tenant isolation are still needed.

## Logical modules
identity (users, sessions, organisation membership and roles); workspaces (business profiles and tenant boundaries); customers; catalog; inventory; orders; assistant; approvals; audit; and later trade orchestration.

## Initial core data model
The staged schema defines profiles, organisations and memberships, customers, products, orders and order items, append-only stock movements, and tenant-readable audit events. Each business-owned row carries `organization_id`. Composite foreign keys prevent an order item or stock movement from referring to another organisation's product or order. The organisation creator is inserted as the first owner by a private, restricted trigger function. Membership invitation and role-management workflows are deliberately not exposed yet.

## Data isolation and security
- Every business-owned record must be associated with an organisation/workspace.
- Keep RLS enabled on every table in the exposed `public` schema; grant only the table and column operations the application needs.
- Do not grant anonymous access to private business records.
- Enforce organisation membership on the server and with PostgreSQL Row Level Security (RLS).
- Never trust an organisation ID supplied by the browser without checking membership.
- Keep Supabase service-role keys and AI provider keys on the server only.
- Validate and authorise every write operation.
- Use least-privilege roles and deny access by default.
- Record important changes in an audit trail.
- Do not log passwords, access tokens or unnecessary personal data.
- Do not allow the model to execute arbitrary SQL or unrestricted code.

## AI and agent execution model
1. Authenticate the user and resolve the active workspace from verified membership.
2. Retrieve only data that the user is allowed to access.
3. Send the minimum necessary context to the configured server-side model.
4. The Executive Agent interprets the owner's objective and selects from an allowlist of business tools.
5. For inventory and replenishment questions, it delegates to the read-only Inventory Agent.
6. Validate every proposed write against server-side workspace and role checks.
7. Keep payments, purchases, supplier commitments, stock reservations and external messages unavailable until a dedicated approval workflow exists.

### Executive Agent
The Executive Agent is the top-level, on-demand orchestrator. It coordinates business tools and specialist agents, then reports verified results. It is not a background scheduler and does not yet have durable run state or persistent agent memory.

### Inventory Agent
The Inventory Agent reads active products, the append-only stock movement ledger, confirmed/processing orders and their line items. It sums stock movements, estimates unfulfilled order demand, identifies out-of-stock and below-reorder products, and reports the minimum quantity needed to restore a configured reorder level. Draft orders are excluded. Sale movements already linked to an order are accounted for so fulfilled quantities are not subtracted from projected availability twice.

The Inventory Agent never modifies records, reserves stock or places purchases. It returns scan-limit warnings whenever product, movement or order scans may be incomplete. A report with warnings must be treated as an estimate, not a complete stock audit.

The model is not the authority for permissions. The application is.

## Initial database concepts
profiles, organisations, organisation_members, customers, products, stock_movements, orders, order_items, approvals and audit_events. Use foreign keys, indexes, constraints and RLS policies. Financial amounts must use integer minor units or exact decimals, never floating-point arithmetic.

## Delivery sequence
Build and verify the application shell first, then authentication and tenant isolation, then core business records, and only then AI retrieval and controlled actions. Do not connect real customer data until access controls have been tested.
