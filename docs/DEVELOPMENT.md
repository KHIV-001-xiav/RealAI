# XiAV application setup

This repository is the application foundation for XiAV. The Next.js app lives in `src/`; the existing product, architecture and roadmap documents remain in place.

## Stack

- Next.js 16 App Router and React 19
- TypeScript
- Supabase Auth and PostgreSQL
- `@supabase/ssr` for cookie-based sessions
- Tailwind CSS 4

Node.js 20.9 or newer is required by the selected Next.js release.

## Supabase environment

Copy `.env.example` to `.env.local` and provide:

- `NEXT_PUBLIC_SUPABASE_URL`: the project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: the project's publishable key
- `NEXT_PUBLIC_SITE_URL`: the public origin of this app; use `http://localhost:3000` locally

Only the Supabase publishable key belongs in browser-visible configuration. Never add a Supabase secret key, legacy service-role key, database password, AI provider key, or other private credential to this file or to Git.

The Supabase project used for the current foundation already contains `profiles`, `organizations`, `organization_members`, `customers`, `products`, `orders`, `order_items`, `stock_movements`, and `audit_events`. These tables have Row Level Security enabled. This app work does not recreate or modify those tables.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Run `npm run typecheck` and `npm run build` before deploying.

## Authentication flow

1. The user submits an email and password to a Next.js Server Action.
2. The server action calls Supabase Auth. The browser never receives a Supabase secret key.
3. Supabase SSR stores the session in cookies. The Next.js Proxy calls `auth.getClaims()` so expired sessions can be refreshed.
4. Protected server pages call `auth.getClaims()` again before rendering private data. A cookie by itself is not treated as proof of identity.
5. The dashboard queries `organization_members` and `organizations` through the signed-in user's Supabase client. Postgres Row Level Security remains the final data-access boundary.
6. Creating an organization uses the existing database policy and the existing `organizations_add_creator_owner` trigger to add the creator as owner.

Email confirmation redirects to `/auth/callback`. In Supabase Auth URL Configuration, add the local callback URL `http://localhost:3000/auth/callback` and the deployed callback URL for the production domain.

## Deployment

In Vercel, add the three environment variables above to the Preview and Production environments. Set `NEXT_PUBLIC_SITE_URL` to the exact deployed origin in each environment, then redeploy. Add the matching callback URLs in Supabase Auth URL Configuration.

## Security boundaries

- Do not use user-editable profile metadata to make authorization decisions.
- Verify users with `getClaims()` on protected server routes and actions.
- Keep organization membership checks in the database and enforce isolation with RLS.
- Never expose secret/service-role keys in `NEXT_PUBLIC_*` variables.
- AI tools must access business data through allowlisted server-side operations. Consequential actions should require human approval.
