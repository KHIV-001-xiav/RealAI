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

## Current limitations
- All visible dashboard business records and analytics remain fictional sample data.
- The Supabase schema is live, but authentication, organisation onboarding, app database integration and persistent UI writes are not connected yet.
- Cross-tenant tests using two real test users and two organisations are still pending. Do not enter real business or customer information yet.
- No AI provider is connected; worker cards describe future modules.
- No messages, payments, lending decisions, supplier matching or third-party actions are executed.

## Verification
- GitHub Actions previously passed dependency installation, ESLint, TypeScript checking, schema static checks and production build for the backend foundation branch.
- Supabase schema inspection confirms nine public tables with RLS enabled and 22 policies.
- Supabase security and health advisors are clean; performance advisor has no unindexed foreign keys.
- These checks do not replace authenticated end-to-end tenant-isolation tests.

## Next engineering milestone
Reconcile remote migration history with repository migration files, then implement Supabase Auth and organisation onboarding. Test two separate users across two organisations before connecting real business records or enabling AI workers to act.
