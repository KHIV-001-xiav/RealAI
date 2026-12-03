-- Consolidate authenticated SELECT policies to avoid duplicate permissive checks.
-- Anonymous access remains limited to explicitly published storefront records.

drop policy if exists "storefront_public_read_published" on public.storefront_settings;
create policy "storefront_public_read_published"
on public.storefront_settings
for select
to anon
using (is_published is true);

drop policy if exists "storefront_members_read" on public.storefront_settings;
create policy "storefront_members_read"
on public.storefront_settings
for select
to authenticated
using (
  is_published is true
  or exists (
    select 1
    from public.organization_members om
    where om.organization_id = storefront_settings.organization_id
      and om.user_id = (select auth.uid())
  )
);

drop policy if exists "products_public_read_published_storefront" on public.products;
create policy "products_public_read_published_storefront"
on public.products
for select
to anon
using (
  is_active is true
  and exists (
    select 1
    from public.storefront_settings sf
    where sf.organization_id = products.organization_id
      and sf.is_published is true
  )
);

drop policy if exists "products_select_member" on public.products;
create policy "products_select_member"
on public.products
for select
to authenticated
using (
  exists (
    select 1
    from public.organization_members om
    where om.organization_id = products.organization_id
      and om.user_id = (select auth.uid())
  )
  or (
    is_active is true
    and exists (
      select 1
      from public.storefront_settings sf
      where sf.organization_id = products.organization_id
        and sf.is_published is true
    )
  )
);
