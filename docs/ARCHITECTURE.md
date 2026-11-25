# XiAV Initial Architecture

## Architecture approach
Begin with a modular monolith: one deployable application with clearly separated domain modules. This is easier to build, test and operate at the beginning than a network of microservices. Modules can be separated later if scale or team boundaries justify it.

## Current application foundation
- Web application: Next.js App Router with TypeScript.
- UI: React and a responsive design system in CSS.
- Runtime: Node.js 22 recommended.
- Quality checks: ESLint, TypeScript and a GitHub Actions workflow.
- Current UI data: explicitly fictional in-memory sample records only.
- Backend schema draft: `supabase/schema.sql`; not yet applied to a hosted database.

## Planned data and service stack
- Database and authentication: Supabase (PostgreSQL and Supabase Auth).
- AI layer: server-side provider adapter so model providers can be changed without rewriting business logic.
- Validation: schema validation at all external input boundaries.
- Testing: unit tests for domain logic and integration tests for data access and permissions.
- Hosting: decide after the application skeleton is verified.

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

## AI execution model
1. Authenticate the user.
2. Resolve the active workspace from verified membership.
3. Retrieve only data that user is allowed to access.
4. Send the minimum necessary context to the configured AI provider.
5. Validate proposed tool calls against a server-side allowlist and role permissions.
6. Require explicit human approval for consequential actions.
7. Execute approved actions through normal domain services.
8. Record the result in the audit log.

The model is not the authority for permissions. The application is.

## Initial database concepts
profiles, organisations, organisation_members, customers, products, stock_movements, orders, order_items, approvals and audit_events. Use foreign keys, indexes, constraints and RLS policies. Financial amounts must use integer minor units or exact decimals, never floating-point arithmetic.

## Delivery sequence
Build and verify the application shell first, then authentication and tenant isolation, then core business records, and only then AI retrieval and controlled actions. Do not connect real customer data until access controls have been tested.
