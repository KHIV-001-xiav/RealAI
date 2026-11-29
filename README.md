# XiAV — AI Operating System for African Businesses

**XiAV is the product name.** Development continues in the existing private GitHub repository, `khisaivanug-crypto/RealAI`; the repository name has not been changed.

XiAV is an AI-powered operating system for African businesses. It brings business records and day-to-day operations into one workspace, with conversation as the intended primary interface.

## Product direction

Business owners should be able to open XiAV and give an instruction immediately by voice, rather than navigate several menus or type. The system will coordinate sales, customers, inventory, finance and trade workflows while keeping sensitive actions permissioned and traceable.

## Implemented foundations

- **Authentication and workspaces:** Supabase email/password authentication, cookie-based server sessions and business onboarding.
- **Tenant security:** organisation-scoped Postgres tables, composite same-organisation foreign keys and Row Level Security.
- **Customers:** create and view real customer records inside the signed-in workspace.
- **Inventory:** create products, receive stock and calculate stock-on-hand from an append-only movement ledger.
- **Dashboard:** live customer, product, order and stock metrics.
- **Voice-only entry point:** a persistent Talk to XiAV control starts microphone listening from one tap. Speech is submitted automatically after the user pauses; XiAV speaks the answer aloud and resumes listening for the next instruction. The Talk to XiAV page no longer asks users to type or press Send. The security header explicitly permits microphone access on XiAV's own origin while keeping camera and geolocation disabled. A build-time regression check protects this setting.
- **Executive Agent:** a server-side model orchestrator that interprets owner objectives and calls workspace-scoped business tools. It can delegate inventory analysis to the specialist Inventory Agent, then explain verified findings to the owner. This is on-demand tool orchestration, not continuous background autonomy.\n- **Inventory Agent:** read-only analysis of active products, the append-only stock movement ledger and confirmed/processing order demand. It identifies products at risk, estimates stock after committed demand and calculates the additional quantity needed to reach a configured reorder level. Draft orders are excluded. It never reserves stock or creates purchases. Scan limits and incomplete-coverage warnings are returned with the analysis.\n- **AI provider connection:** when `GROQ_API_KEY` is configured, XiAV uses Groq directly (`openai/gpt-oss-20b`) and bypasses Vercel AI Gateway billing verification; Vercel AI Gateway remains an optional fallback. The route refuses to send business data to Groq until Global Zero Data Retention is confirmed by the deployment configuration.
- **Orders:** create real draft orders with multiple items. A Postgres function calculates prices from the active product catalogue and writes the order and its line items in one transaction. Request keys prevent accidental duplicate submissions.

## Important order behaviour

Creating a draft order does **not** deduct or reserve stock. It does not collect payment, place a supplier purchase, send a customer message or confirm fulfilment. Those operations need a separate authorised workflow with stock checks, audit history and explicit approval.

## Not yet implemented

- Confirming orders and atomically deducting available inventory.
- Payment recording, mobile-money reconciliation and refunds.
- A live sales-lead CRM and outbound customer communication.
- Finance reconciliation and reporting.
- Durable background agent runs, scheduled monitoring and multi-agent memory.\n- Approval-enabled workflows for purchases, payments, stock reservations and external messages.
- Trade-network matching, procurement and transport coordination.
- Local-language speech and low-bandwidth/offline operation.

Some Sales, Finance, Intelligence, AI Worker and Trade Network screens are still conceptual or use sample content. Do not treat sample figures as real business data.

## Technology

- Next.js App Router, TypeScript and React.
- Supabase Auth and PostgreSQL.
- Server-side Supabase SSR clients with publishable keys.
- Tenant-scoped Row Level Security.
- Vercel previews and GitHub Actions for lint, type-check, schema checks and production builds.

## Run locally

Requirements: Node.js 22.x (pinned in `package.json` and `.nvmrc`).

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the XiAV Supabase project.
3. For direct AI access, set the server-only `GROQ_API_KEY` and optionally `GROQ_MODEL` (default `openai/gpt-oss-20b`). Before using business data, enable Groq Global Zero Data Retention in Settings → Data Controls and set `GROQ_ZERO_DATA_RETENTION_CONFIRMED=true`. Never expose this key in browser code or commit it to GitHub.
4. Install packages and start the app:

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, run `npm run lint`, `npm run typecheck`, `npm run permissions:check`, `npm run ai-provider:check` and `npm run build`.

## Development safety

- Product name remains XiAV; the repo name remains RealAI.
- Feature work is developed on draft pull requests and preview deployments.
- Do not merge to production until authenticated browser tests and two-user/two-organisation tenant-isolation tests pass.
- Never place Supabase service-role keys, Groq API keys or AI Gateway credentials in browser code.
- Do not perform payments, purchases, external messages, stock deductions or fulfilment without an explicit, tested approval workflow.
