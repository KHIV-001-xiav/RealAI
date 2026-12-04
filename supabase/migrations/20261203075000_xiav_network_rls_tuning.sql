-- Tune network table policies to avoid redundant permissive policies.
-- The buyer list function is SECURITY INVOKER; its only privileged check is
-- the narrow, private-schema is_demand_owner helper.

create or replace function public.list_my_demand_requests()
returns table (
  id uuid,
  title text,
  description text,
  category text,
  quantity numeric,
  unit text,
  max_unit_price numeric,
  currency character(3),
  country_code character(2),
  district text,
  city text,
  needed_by date,
  status text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    dr.id,
    dr.title,
    dr.description,
    dr.category,
    dr.quantity,
    dr.unit,
    dr.max_unit_price,
    dr.currency,
    dr.country_code,
    dr.district,
    dr.city,
    dr.needed_by,
    dr.status,
    dr.created_at
  from public.demand_requests dr
  where private.is_demand_owner(dr.id)
  order by dr.created_at desc
  limit 50;
$function$;

drop policy if exists business_network_profiles_public_read
  on public.business_network_profiles;
drop policy if exists business_network_profiles_members_read
  on public.business_network_profiles;

create policy business_network_profiles_public_read
on public.business_network_profiles
for select to anon
using (is_published is true);

create policy business_network_profiles_authenticated_read
on public.business_network_profiles
for select to authenticated
using (
  is_published is true
  or exists (
    select 1 from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
  )
);

drop policy if exists business_supply_listings_network_read
  on public.business_supply_listings;
drop policy if exists business_supply_listings_members_read
  on public.business_supply_listings;

create policy business_supply_listings_authenticated_read
on public.business_supply_listings
for select to authenticated
using (
  (
    is_active is true
    and exists (
      select 1 from public.business_network_profiles bp
      where bp.organization_id = business_supply_listings.organization_id
        and bp.is_published is true
        and bp.accepts_demand is true
    )
  )
  or exists (
    select 1 from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
  )
);
