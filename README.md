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
- Supabase Auth for email/password accounts, cookie-based SSR sessions and Postgres.
- Tenant-scoped Row Level Security for business records.
- GitHub Actions for lint, type-check, schema checks and production build.

## Run locally

Requirements: Node.js 22.x (pinned in `package.json` and `.nvmrc`).

1. Copy `.env.example` to `.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the XiAV Supabase project.
3. Install packages and start the app:

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Before deployment, run `npm run lint`, `npm run typecheck` and `npm run build`.

## Authentication status

The authentication foundation is implemented on the `feat/xiav-auth-onboarding` branch:
- Email/password sign-up and sign-in.
- Supabase cookie-based SSR clients and JWT claim verification in Next.js Proxy.
- Email confirmation callback handling.
- Business workspace onboarding with the creator made first owner by the database trigger.
- Local sign-out.

The Vercel preview requires the two public Supabase environment variables. Supabase Auth's URL Configuration must allow the exact preview callback URL and the local callback URL for local testing.

## Important status

The dashboard's visible business records and charts are still fictional sample data. The application does not yet persist real customers, products or orders. Authentication and workspace creation must pass runtime checks and two-user/two-organisation RLS isolation tests before real business information is entered.

No live AI workers, WhatsApp, payment, lending or external trade actions are connected.

See `docs/PRODUCT_VISION.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/BUILD_NOTES.md` and `docs/AUTHENTICATION.md` for the product direction and delivery sequence.
