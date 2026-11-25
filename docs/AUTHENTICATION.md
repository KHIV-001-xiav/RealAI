# XiAV Authentication and Workspace Onboarding

## Scope

This branch adds the first account and workspace lifecycle:

1. Create an account with email and password.
2. Confirm the email when Supabase requires it.
3. Sign in with email and password.
4. Create one business workspace.
5. Become the first owner of that workspace.
6. Sign out of the current browser session.

It does not yet connect the sample dashboard records to Postgres.

## Supabase setup

The app uses `@supabase/ssr` for cookie-based browser/server clients and `@supabase/supabase-js` for Auth and database requests. The app uses the project's publishable key only. Never add a secret or service-role key to a browser environment variable.

Required environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Copy `.env.example` to `.env.local` for local development. On Vercel, set these variables for the `feat/xiav-auth-onboarding` Preview deployment only until production is explicitly approved.

## Auth redirect URLs

In Supabase Dashboard → Authentication → URL Configuration, add the exact callback addresses used for testing:

- Local: `http://localhost:3000/auth/callback`
- Vercel preview: `https://realai-git-feat-xiav-auth-onboarding-khisaivanug-crypto.vercel.app/auth/callback`

The branch preview is also available at `https://realai-git-feat-xiav-auth-onboarding-khisaivanug-crypto.vercel.app`. This hostname is the branch alias; a one-off deployment URL is not a substitute for it. Add the exact callback URL to the allow-list. Do not add a wildcard covering every preview deployment.

The Supabase Site URL should be the intended application URL, not a one-off deployment URL. Keep the redirect allow-list narrow; do not use a broad wildcard for all Vercel deployments.

## Session handling

- Browser and server clients share the Supabase Auth cookies through `@supabase/ssr`.
- `proxy.ts` calls `auth.getClaims()` to validate the JWT before allowing protected routes.
- Unauthenticated users are redirected to `/login`.
- Authenticated users without a visible organisation are redirected to `/onboarding`.
- The auth callback exchanges the PKCE code for a session and accepts only same-origin relative return paths.
- The service-role/secret key is never used by browser or server application code.

## Organisation creation

The onboarding Server Action obtains the signed JWT claims, reads the authenticated user's own profile, creates or updates that profile, then inserts an organisation with `created_by = auth.uid()`.

The database trigger `organizations_add_creator_owner` adds the creator to `organization_members` with role `owner` in the same database transaction. The client cannot directly insert or edit membership rows.

## Verification still required

1. Set preview and local environment variables.
2. Add the exact preview callback to Supabase Auth URL Configuration.
3. Sign up a new test user and complete email confirmation.
4. Sign in and create a test workspace.
5. Confirm `profiles`, `organizations` and `organization_members` contain the expected test rows.
6. Sign out and verify protected routes return to `/login`.
7. Create a second test user and organisation; verify neither user can read or mutate the other's records through the publishable client.

Do not enter real business data until the two-organisation tests pass.
