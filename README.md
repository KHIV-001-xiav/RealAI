# XiAV — AI Operating System for African Businesses

**XiAV is the product name.** Development is taking place in the existing `RealAI` GitHub repository; the repository name has not been changed.

XiAV is an AI-powered operating system designed to help African businesses understand, coordinate and improve their operations from one workspace.

## Dashboard modules

- **Overview:** operational summary, orders, low-stock items and activity.
- **Sales:** sample opportunity pipeline and follow-up priorities.
- **Orders:** order register and status tracking.
- **Customers:** customer directory.
- **Inventory:** product catalogue and low-stock visibility.
- **Finance:** transaction visibility and reconciliation review.
- **AI workers:** map of specialised worker capabilities.
- **Intelligence:** sample business signals and revenue trend.
- **Trade network:** concept view for buyer requests and trade coordination.
- **Settings:** planned workspace, team, integration and security configuration.

## Technology

- Next.js App Router and TypeScript.
- React and responsive CSS.
- GitHub Actions for lint, type-check and production build.

## Run locally

Requirements: Node.js 20.9 or later (Node.js 22 is recommended).

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, run `npm run lint`, `npm run typecheck` and `npm run build`.

## Important status

The dashboard is a front-end prototype. Every visible business record and chart is demonstration data. Authentication, Supabase storage, multi-tenant isolation, live AI, WhatsApp, payment and trade integrations are not connected. Do not enter real customer or business information until those security controls are implemented and tested.

See `docs/PRODUCT_VISION.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md` and `docs/BUILD_NOTES.md` for the product direction and delivery sequence.
