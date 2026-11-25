# Supabase setup status

## Connected project

- Project: `khisaivanug-crypto's Project`
- Project reference: `adlgvulrhwemvzwvhpbk`
- Region: `eu-central-1`
- PostgreSQL: 17.12
- Status at verification: `ACTIVE_HEALTHY`

## Applied database foundation

The initial XiAV schema is now applied to the confirmed project. Supabase migration history reports:

- `20261125133255` — `xiav_core_schema`
- `20261125133327` — `xiav_foreign_key_indexes`

The public schema contains all nine expected tables: profiles, organizations, organization_members, customers, products, orders, order_items, stock_movements and audit_events.

All nine tables have Row Level Security enabled and 22 tenant/user-scoped policies are installed. The database is currently empty; every table reports zero rows.

## Verification completed

- Security advisor: no findings.
- Health advisor: no findings.
- Performance advisor: no unindexed foreign keys remain after adding six child-side FK indexes.
- The performance advisor still reports newly created indexes as unused. This is expected on an empty database with no workload; reassess after representative queries rather than removing them now.
- Creator-to-owner trigger is installed. Its function is in the non-exposed `private` schema, uses a fixed empty search path, verifies `auth.uid()`, and has no direct EXECUTE grant to anon or authenticated.
- Column-level grants were inspected: authenticated users can write only specified columns; audit-event inserts and stock-movement updates are not granted.

## Important remaining boundary

The live schema is installed, but two-user/two-organisation integration tests have **not** yet been run. Authentication, profile lifecycle, organisation onboarding, membership invitations, and application database persistence are not connected to the XiAV UI yet.

Do not enter real customer or business records until the application is connected and cross-tenant tests prove that one organisation cannot read or modify another organisation's records.

## Migration source-of-truth note

The SQL snapshot in `schema.sql` has been updated to include the full schema and the FK performance indexes. The two migrations were applied through the Supabase management connection and are present in remote migration history. The repository does not yet contain CLI-generated migration files for those two remote migration versions. Reconcile the remote history into the repository with the current Supabase CLI workflow before the next database schema change; do not blindly reapply the full snapshot as a new migration.

## Security notes

- Use a Supabase publishable key in browser code with the signed-in user's session.
- Never expose a Supabase secret or service-role key in `NEXT_PUBLIC_*` variables or client components.
- Do not rely on frontend organisation filters as a security boundary; Postgres RLS is the enforcement layer.
- The current schema bootstraps only the creating user as the initial owner. Membership invitations and role changes are not implemented.
- Audit-event writes are reserved for trusted server-side code.
- AI workers must remain read-only and approval-gated until explicit authority, audit logging and rollback behavior are designed.
