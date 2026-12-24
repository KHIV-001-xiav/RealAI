-- Signed-in visitors who are not members of a store must still see its
-- published catalogue. The earlier policy optimization limited the dedicated
-- public-read policies to the anon role.

drop policy if exists "storefront_public_read_published" on public.storefront_settings;
create policy "storefront_public_read_published"
on public.storefront_settings
for select
to anon, authenticated
using (is_published is true);

drop policy if exists "products_public_read_published_storefront" on public.products;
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

-- Public product photos are stored in a public bucket. Allow reads so
-- inventory, marketing and video generation can load owner-uploaded images.
drop policy if exists "Public read product photos" on storage.objects;
create policy "Public read product photos"
on storage.objects
for select
to public
using (bucket_id = 'product-images');
