# XiAV development database

## Projects and separation

- **Production:** existing XiAV Supabase project. Do not use it for local tests, preview deployments, or test data.
- **Development:** `xiav-development`, project ref `yqfgqitwsrvvujdykeem`, region `ap-south-1` (Mumbai).
- The development database is a schema-only copy. No production organisations, users, customers, products, orders, audit-event rows, supplier information, secrets, or Storage objects were copied.
- The public `product-images` Storage bucket was recreated with its public-read setting and image MIME/size limits. It contains no production images.

## Baseline contents

The clean development project was reconstructed from production's database catalog and verified against it:

- 18 public business tables and 199 columns.
- Row Level Security enabled on all 18 public business tables.
- 48 policies across the public schema and `storage.objects`.
- 39 application functions (28 private helpers and 11 public RPC functions), including `create_product_with_opening_stock`.
- 15 application triggers on public business tables.
- Production table grants, function grants, and PostgreSQL default privileges reproduced. The live production project was later found to lack the authenticated profile INSERT/UPDATE grants needed by XiAV's profile upsert; the clean development baseline and the additive migration in PR #12 include the required grants.
- No public views or custom enum types were present in the inspected application schemas.

The snapshot is stored at `supabase/baselines/20261218_xiav_schema_baseline.sql`. It is intentionally outside `supabase/migrations`: it is a clean-project reference baseline, not a new production migration and must not be replayed against the existing production schema.

## Current migration-history caveat

As inspected on 2026-12-18, production had 25 migration records, while the repository's `supabase/migrations` directory contained only four SQL files. The historical migration source is therefore incomplete in Git. Do not assume `supabase db reset`, automatic migration replay, or a direct Supabase-GitHub database sync is safe until the missing migration history has been recovered or reconciled.

The development project currently records these setup migrations in its Supabase migration history:

- `xiav_schema_baseline`
- `xiav_align_table_and_function_privileges`
- `xiav_align_default_maintain_privilege`
- `xiav_create_product_with_opening_stock`
- `xiav_profile_write_permissions`
- `xiav_workspace_customer_stock_permissions`

The SQL baseline file is the consolidated schema-only snapshot for rebuilding a fresh development project. It includes the atomic product/opening-stock function and its execute grants, plus the authenticated profile/workspace/customer/stock write grants. The setup migrations were applied and recorded in development in a separate, explicit sequence; the snapshot is not a one-to-one representation of those individual history entries.

## Preview environment rules

- Configure Vercel **Preview** with the development project URL and its publishable key only.
- Keep Vercel **Production** on the existing production project.
- Never place a Supabase secret/service-role key in a `NEXT_PUBLIC_*` variable, browser bundle, or Git repository.
- Keep AI provider keys server-side only.
- Test with synthetic accounts and business records created only in development.

## Before production releases

1. Add each future schema change as a timestamped SQL migration in `supabase/migrations`.
2. Apply and verify it against `xiav-development` first.
3. Review RLS policies, function execute grants, storage policies, triggers, and Supabase advisors.
4. Reconcile the missing historical migration files before relying on full local migration replay or automatic production migration sync.
5. Apply an approved production migration separately; never point Preview at Production.

## Verification and remaining observations

The initial structure comparison on 2026-12-18 confirmed matching table definitions, constraints, indexes, RLS flags, policies, function definitions and grants. The later additions in the development project are the six recorded setup migrations listed above, including the atomic product/opening-stock RPC and explicit direct-write grants. The current Supabase security advisor reports one warning: leaked-password protection is disabled. The connected Supabase organization is on the Free plan; Supabase documents leaked-password protection as available on Pro plans and above. On Free, configure a suitable minimum password length and required character types under Authentication → Sign In / Providers → Email instead. Do not treat the Pro-only warning as a reason to upgrade without weighing the cost and product need.

The performance advisor reports six foreign keys without covering indexes and 32 indexes unused by the new empty development project's workload. Unused-index notices are expected before traffic exists; do not remove indexes based on an empty development database. The six foreign-key findings should be assessed separately and tested before changing production.
