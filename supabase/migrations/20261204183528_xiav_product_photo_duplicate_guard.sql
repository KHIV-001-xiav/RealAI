alter table public.products add column if not exists image_hash text;
create unique index if not exists products_org_image_hash_uidx
  on public.products (organization_id, image_hash)
  where image_hash is not null;
