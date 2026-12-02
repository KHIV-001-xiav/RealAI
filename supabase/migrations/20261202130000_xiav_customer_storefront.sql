-- Public XiAV storefront foundation.
-- A storefront is private until its owner explicitly publishes it.
-- This migration only adds a new table and narrowly-scoped public read access.

create table public.storefront_settings (
  organization_id uuid primary key
    references public.organizations(id) on delete cascade,
  store_slug text not null unique,
  store_name text not null
    check (char_length(store_name) between 2 and 120),
  description text not null default ''
    check (char_length(description) <= 500),
  whatsapp_phone text
    check (whatsapp_phone is null or whatsapp_phone ~ '^[0-9]{8,15}$'),
  currency character(3) not null default 'UGX'
    check (currency ~ '^[A-Z]{3}$'),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint storefront_settings_slug_format
    check (
      store_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and char_length(store_slug) between 2 and 80
    )
);

alter table public.storefront_settings enable row level security;

revoke all on table public.storefront_settings from public, anon, authenticated;
grant select on table public.storefront_settings to anon;
grant select, insert, update on table public.storefront_settings to authenticated;

create policy "storefront_public_read_published"
on public.storefront_settings
for select
to anon, authenticated
using (is_published is true);

create policy "storefront_members_read"
on public.storefront_settings
for select
to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy "storefront_managers_insert"
on public.storefront_settings
for insert
to authenticated
with check (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

create policy "storefront_managers_update"
on public.storefront_settings
for update
to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
)
with check (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

-- Anonymous visitors can read only the public catalogue fields.
-- The row policy exposes active products only for explicitly published stores.
grant select (organization_id, name, category, unit, selling_price)
on table public.products to anon;

create policy "products_public_read_published_storefront"
on public.products
for select
to anon, authenticated
using (
  is_active is true
  and exists (
    select 1
    from public.storefront_settings sf
    where sf.organization_id = products.organization_id
      and sf.is_published is true
  )
);
