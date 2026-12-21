# RealAI Initial Architecture

## 1. Architecture approach

Begin with a modular monolith: one deployable application with clearly separated domain modules. This is easier to build, test, and operate at the beginning than a network of microservices. Modules can be separated later if real scale or team boundaries justify it.

## 2. Proposed stack

- **Web application:** Next.js with TypeScript and the App Router.
- **UI:** React and Tailwind CSS; accessible, responsive components.
- **Database and authentication:** Supabase (PostgreSQL and Supabase Auth).
- **AI layer:** server-side provider adapter so model providers can be changed without rewriting business logic.
- **Validation:** schema validation at all external input boundaries.
- **Testing:** unit tests for domain logic and integration tests for data access and permissions.
- **Hosting:** choose deployment platform after the application skeleton is verified.

Exact dependency versions and deployment choices will be confirmed when the app scaffold is created.

## 3. Logical modules

- `identity`: users, sessions, organisation membership, roles.
- `workspaces`: business profiles and tenant boundaries.
- `customers`: customer records and contact details.
- `catalog`: products and units.
- `inventory`: stock levels and immutable stock movements.
- `orders`: order lifecycle and line items.
- `assistant`: AI conversations, context retrieval, tool permissions.
- `approvals`: human review of proposed consequential actions.
- `audit`: security-sensitive and business-critical activity history.

## 4. Data isolation and security

- Every business-owned record must be associated with an organisation/workspace.
- Enforce organisation membership on the server and, where applicable, with PostgreSQL Row Level Security (RLS).
- Never trust an organisation ID supplied by the browser without checking membership.
- Keep Supabase service-role keys and AI provider keys on the server only.
- Validate and authorise every write operation.
- Use least-privilege roles and deny access by default.
- Record important changes in an audit trail.
- Do not log passwords, access tokens, or unnecessary personal data.
- Do not allow the AI model to execute arbitrary SQL or unrestricted code.

## 5. AI execution model

The assistant should follow a controlled flow:

1. Authenticate the user.
2. Resolve the active workspace from verified membership.
3. Retrieve only data that user is allowed to access.
4. Send the minimum necessary context to the configured AI provider.
5. Validate any proposed tool call against a server-side allowlist and role permissions.
6. Require explicit human approval for consequential actions.
7. Execute the approved action through normal domain services.
8. Record the result in the audit log.

The model is not the authority for permissions. The application is.

## 6. Initial database concepts

The first schema is expected to include:
- `profiles`
- `organisations`
- `organisation_members`
- `customers`
- `products`
- `stock_movements`
- `orders`
- `order_items`
- `audit_events`

Schema changes must include appropriate foreign keys, indexes, constraints, and RLS policies. Financial amounts should use integer minor units or an exact decimal representation, never floating-point arithmetic.

## 7. Delivery sequence

Build and verify the application shell first, then authentication and tenant isolation, then the core business records, and only then AI retrieval and controlled actions. Do not connect real customer data until access controls have been tested.


## 8. First AI reasoning service

The first AI reasoning implementation lives in `src/lib/ai/xiav-agent.ts` and is invoked through `POST /api/agent`. It uses the Vercel AI SDK with a server-selected provider. The current low-cost option is Groq direct (`XIAV_AI_PROVIDER=groq`, `XIAV_AI_MODEL=openai/gpt-oss-120b`); Vercel AI Gateway remains available (`XIAV_AI_PROVIDER=gateway`, `AI_GATEWAY_MODEL=spacexai/grok-4.7`).

The API authenticates browser sessions with Supabase SSR cookies and native requests with a verified Supabase access token. It then checks membership for the requested organisation before loading data. Every tool captures the verified organisation ID on the server; a model-supplied organisation ID is never accepted.

The initial tool allowlist is read-only: business overview, inventory summary, product lookup, sales summary and customer-name lookup. Tool results deliberately omit customer contact details. Stock totals are marked incomplete rather than guessed when the ledger is too large to calculate within the endpoint's bounded read. The model is instructed to treat database text as untrusted data and cannot call the existing write functions.

The AI route is not a substitute for RLS. Supabase queries use the authenticated user context and each query is additionally filtered by the verified organisation. Native API access requires an HTTPS API origin reachable without interactive browser SSO protection. Provider keys remain server-side. Groq direct requires `GROQ_API_KEY` in the Vercel server environment and uses the provider account's plan limits. Vercel AI Gateway may authenticate with deployment OIDC but this team must add a valid payment method to unlock its free AI Gateway credits. Local development uses the selected provider key in the server environment.
