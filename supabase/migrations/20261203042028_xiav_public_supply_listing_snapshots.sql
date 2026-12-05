-- Store public product details on opt-in supply listings.
-- This avoids granting network visitors broader access to private product rows.

alter table public.business_supply_listings
  add column product_name text not null default '',
  add column product_category text not null default '',
  add column product_unit text not null default 'unit';

create or replace function private.sync_network_listing_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
  v_category text;
  v_unit text;
begin
  select p.name, coalesce(p.category, ''), p.unit
    into v_name, v_category, v_unit
  from public.products p
  where p.id = new.product_id
    and p.organization_id = new.organization_id
    and p.is_active is true;

  if not found then
    raise exception 'Choose an active product from this business.' using errcode = '22023';
  end if;

  new.product_name := v_name;
  new.product_category := v_category;
  new.product_unit := v_unit;
  return new;
end;
$function$;

revoke all on function private.sync_network_listing_product() from public, anon, authenticated;

create trigger business_supply_listing_sync_product
before insert or update of organization_id, product_id
on public.business_supply_listings
for each row execute function private.sync_network_listing_product();

create or replace function private.refresh_network_listing_product()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.name is distinct from old.name
     or new.category is distinct from old.category
     or new.unit is distinct from old.unit
     or new.is_active is distinct from old.is_active then
    update public.business_supply_listings l
      set product_name = new.name,
          product_category = coalesce(new.category, ''),
          product_unit = new.unit,
          is_active = l.is_active and new.is_active,
          updated_at = now()
    where l.product_id = new.id
      and l.organization_id = new.organization_id;
  end if;
  return new;
end;
$function$;

revoke all on function private.refresh_network_listing_product() from public, anon, authenticated;

create trigger products_refresh_network_listing
after update of name, category, unit, is_active
on public.products
for each row execute function private.refresh_network_listing_product();
