# XiAV — AI Operating System for African Businesses

**XiAV is the product name.** Development is taking place in the existing `RealAI` GitHub repository; the repository name has not been changed.

XiAV is an AI-powered operating system designed to help African businesses understand, coordinate and improve their operations from one workspace.

The long-term direction is a modular system of specialised AI workers for sales, customer support, inventory, finance, procurement and business intelligence. The first release focuses on a practical business command centre rather than attempting to automate an entire company at once.

## First product: Business Command Centre

- **Overview:** a clear view of business activity.
- **Customers:** searchable customer records and relationship history.
- **Orders:** order records, status and follow-up visibility.
- **Inventory:** product catalogue and low-stock awareness.
- **AI workers:** specialised capabilities introduced gradually.
- **Human approvals:** people remain in control of consequential actions.

The current web interface is a front-end prototype. It uses fictional sample data. Authentication, persistent database storage, live AI, payment connections and messaging integrations are not connected.

## Development principles

1. Solve one painful workflow well before expanding.
2. Keep business data private and isolated between organisations.
3. Require human approval for payments, external messages and other consequential actions.
4. Never expose API keys or secrets in browser code or source control.
5. Build modularly, test important behaviour and document decisions.
6. Design for unreliable connectivity, affordable devices and practical African business workflows.

## Technology

- Next.js App Router and TypeScript.
- React for the interface.
- GitHub Actions for lint, type-check and build verification.

## Run locally

Requirements: Node.js 20.9 or later (Node.js 22 is recommended).

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, run `npm run lint`, `npm run typecheck` and `npm run build`.

## Repository map

- `app/` — application routes and global styles.
- `components/` — shared workspace shell, icons and searchable table.
- `lib/` — sample records and formatting helpers.
- `docs/PRODUCT_VISION.md` — product scope and target user.
- `docs/ARCHITECTURE.md` — technical structure and security boundaries.
- `docs/ROADMAP.md` — phased delivery plan.
- `docs/BUILD_NOTES.md` — implementation status and verification boundaries.

## Current status

The initial XiAV workspace interface has been scaffolded. It is not production-ready and must not be used to store real customer or business information until authentication, tenant isolation, database policies and tests are implemented and verified.
