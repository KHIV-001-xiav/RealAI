# XiAV Build Notes

## Workspace foundation
- Next.js App Router and TypeScript scaffold.
- Responsive XiAV navigation and workspace shell.
- Overview dashboard with sample operational indicators.
- Read-only Orders, Customers and Inventory views.
- AI worker capability map.
- Shared icons, currency formatter and searchable data table.
- Basic browser security headers and GitHub Actions quality workflow.

## Dashboard expansion
- Added Sales opportunity pipeline and follow-up priorities.
- Added Finance transaction preview and reconciliation status.
- Added Business Intelligence sample revenue chart and operating signals.
- Added Trade Network concept view for buyer requests and trade workflow stages.
- Added Settings overview for workspace, team permissions, integrations and security.
- Expanded sidebar navigation to cover all ten dashboard areas.

## Backend foundation — applied to Supabase
- Applied the nine-table XiAV schema to the confirmed, healthy Supabase project `adlgvulrhwemvzwvhpbk` in `eu-central-1`.
- Enabled RLS on all nine public tables and installed 22 policies scoped to authenticated users and organisation membership.
- Added composite same-organisation foreign keys, column-level grants and a private creator-to-owner trigger.
- Added six child-side foreign-key indexes after the first performance-advisor run identified missing coverage.
- Security and health advisors report no findings. The performance advisor no longer reports unindexed foreign keys; it reports unused indexes because the database is still empty and has no representative workload.
- Remote migration history contains `xiav_core_schema` and `xiav_foreign_key_indexes`. CLI-generated migration files still need to be reconciled into the repository before the next database schema change.

## Authentication foundation — implementation in progress
- Added pinned `@supabase/ssr` and `@supabase/supabase-js` dependencies.
- Added browser/server Supabase clients using the publishable key only.
- Added Next.js Proxy session refresh and JWT claim verification.
- Added email/password sign-up and sign-in screens, the email confirmation callback and local sign-out.
- Added workspace onboarding. The authenticated creator is assigned owner by the database trigger.
- Runtime checks still require the Vercel preview environment variables and Supabase Auth redirect allow-list configuration.

## Current limitations
- All visible dashboard business records and analytics remain fictional sample data.
- Authentication code is under review; end-to-end browser verification is still pending.
- The application does not yet persist customer, product or order records.
- Two-user/two-organisation isolation tests are still pending. Do not enter real business or customer information.
- No AI provider is connected; worker cards describe future modules.
- No messages, payments, lending decisions, supplier matching or third-party actions are executed.

## Verification
- The backend foundation previously passed GitHub Actions dependency installation, ESLint, TypeScript, static schema checks and Next.js build.
- Supabase confirms nine public tables with RLS enabled and 22 policies. Security and health advisors are clean.
- Authentication changes must pass the branch CI workflow and Vercel preview build before runtime testing.
- These checks do not replace authenticated end-to-end tenant-isolation tests.

## Next engineering milestone
Finish CI/build validation, configure the Supabase Auth redirect allow-list for the preview, then test sign-up, email confirmation, sign-in, workspace creation and sign-out. Afterward run two-user/two-organisation RLS tests before connecting real business records.
