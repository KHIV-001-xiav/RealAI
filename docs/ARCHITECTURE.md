# XiAV Platform Architecture

## Approach
Start as a modular monolith: one deployable application with separated business domains. This is easier to build, test, and operate at the beginning. Extract services only when workload, reliability, or team boundaries justify it.

## Initial stack
- Next.js App Router, React, and TypeScript.
- Responsive server-rendered interface.
- Supabase Auth and PostgreSQL.
- `@supabase/ssr` cookie-based sessions for Next.js server rendering, with JWT claim verification in the request proxy.
- PostgreSQL Row Level Security (RLS), server-side membership checks, and explicit role permissions.
- Schema validation at external input boundaries.
- Provider-independent server-side AI adapter with allowlisted domain tools.
- Unit, integration, permission, and end-to-end tests as layers are introduced.

## Domain modules
- **identity:** users, sessions, membership, roles.
- **workspaces:** business profiles, currency, timezone, and tenant boundaries.
- **customers:** records and contact history.
- **catalog:** products, units, categories, and prices.
- **inventory:** immutable stock movements and reorder thresholds.
- **orders:** lifecycle, line items, and fulfilment.
- **procurement:** purchase requests, supplier records, quotes, replenishment.
- **finance:** payment records, reconciliation, and summaries; not banking.
- **communications:** approved messaging channels and history.
- **assistant:** conversations, retrieval, model routing, and explanations.
- **workers:** agent definitions, tasks, state, and tool permissions.
- **orchestration:** workflow state, retries, human hand-offs, idempotency.
- **approvals:** human review of consequential actions.
- **trade:** buyer requests, offers, fulfilment, evidence, disputes.
- **integrations:** messaging, mobile money, banks, POS, logistics.
- **audit:** security-sensitive and business-critical activity history.

## Authentication boundary

Use separate browser and request-scoped server clients. Store SSR session tokens in cookies through `@supabase/ssr`; refresh them in `src/proxy.ts`. Use `auth.getClaims()` to validate JWT claims in server request handling. Never treat a browser-provided session object or user-editable metadata as authorisation.

## Data boundaries
Every business-owned record must carry an organisation identifier or be reachable only through a record that carries one. Resolve the active organisation from verified membership; never trust an organisation ID supplied by the browser alone. Enforce RLS and repeat membership and role checks in server actions and route handlers. Test cross-tenant access explicitly.

Use integer minor units or exact decimals for money, never floating-point arithmetic. Store quantities with explicit units and appropriate precision.

## AI execution flow
1. Authenticate the user and resolve organisation membership.
2. Load only authorised records.
3. Retrieve minimum necessary context.
4. Call a server-side model adapter.
5. Validate tool calls against an allowlist, schema, organisation scope, and role.
6. Return read-only answers with source references where possible.
7. Put consequential proposals in an approval queue.
8. Execute approved work through normal domain services and idempotency checks.
9. Record approval, execution, and relevant audit events.
10. Handle timeouts and retries without duplicating orders, messages, or payments.

The model is never the authority for permissions. The application is.

## Trade and retrieval
A trade is a stateful workflow with participants, specifications, offers, approvals, fulfilment evidence, and settlement status—not just a conversation. Retrieval must apply organisation and role filters before content reaches a model. Prompt instructions alone are not access control.

## Reliability and affordability
Keep screens light, avoid unnecessary model calls, make network status visible, and add offline sync only with conflict handling. Use provider routing and usage budgets to control model costs. Keep integration adapters replaceable.

## Secrets and deployment
Keep secrets in server-side environment variables or a managed secret store. Never put service-role keys or AI credentials in browser bundles or source control. Use separate development, test, and production environments. Do not connect live business records until RLS, authorisation, audit, backup, and restore procedures are verified.


## Workspace provisioning

A new business workspace is provisioned through the single `create_organisation_with_owner` database function. It runs as SECURITY INVOKER, uses the authenticated JWT subject, and inserts the organisation and initial active owner membership in one transaction. The function is executable only by the authenticated role; underlying RLS policies remain in force. Do not replace it with a service-role client or accept an owner ID from a browser form.
