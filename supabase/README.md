# Supabase setup status

## Schema source

- `schema.sql` is the reviewed source draft for XiAV's first tenant-scoped data model.
- It defines profiles, organisations, memberships, customers, products, orders, order items, stock movements and audit events.
- RLS is enabled on every public table. Public/anonymous table access is not granted. Authenticated writes are limited by both RLS and column-level privileges.
- Stock movements are append-only. Audit events are readable by organisation members but reserved for trusted server-side writes.
- The organisation creator is added as the first owner by a private trigger function with a fixed search path and no direct execute grant.

## Important: not applied yet

The schema is committed to GitHub as source code only. It has **not** been applied to any hosted database.

The Supabase connection currently exposes a project named `xiav-dev`, but its status is `INACTIVE`. Do not apply the schema to that project until its identity and active status are confirmed. Restoring a paused project may have billing implications.

## Safe application sequence

1. Confirm the intended XiAV Supabase project and ensure it is `ACTIVE_HEALTHY`.
2. Use the current Supabase CLI documentation and `supabase --help` to check the installed CLI version and migration workflow.
3. Create the migration with `supabase migration new xiav_core_schema`; copy the reviewed contents of `schema.sql` into the CLI-generated migration file rather than inventing a migration filename.
4. Apply the migration to the confirmed project.
5. Inspect the created tables and columns, then run Supabase security and performance advisors.
6. Test with at least two separate users and two organisations: each user must be unable to read or mutate the other organisation's customers, products, orders, items, stock movements or audit events.
7. Only after these checks should the application receive real business data.

## Security notes

- Use a Supabase publishable key in browser code with the signed-in user's session.
- Never expose a Supabase secret or service-role key in `NEXT_PUBLIC_*` variables or client components.
- Do not rely on frontend organisation filters as a security boundary; Postgres RLS is the enforcement layer.
- Membership invitations and role changes are not implemented. The current schema only bootstraps the creating user as the initial owner.
- No live Supabase client, login flow or business-record persistence is connected to the XiAV UI yet.
