-- XiAV demand-driven business network, phase 1.
-- Businesses opt in and publish supply listings. Buyers post a need.
-- A private trigger ranks eligible suppliers and records limited matches.
-- No customer phone/email is disclosed to a matched business.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.business_network_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  public_name text not null check (char_length(public_name) between 2 and 120),
  about text not null default '' check (char_length(about) <= 700),
  country_code character(2) not null default 'UG' check (country_code ~ '^[A-Z]{2}$'),
  district text not null check (char_length(district) between 2 and 100),
  city text not null check (char_length(city) between 2 and 100),
  operating_areas text[] not null default '{}'::text[],
  is_published boolean not null default false,
  accepts_demand boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_supply_listings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  available_quantity numeric(14,3) not null check (available_quantity > 0),
  minimum_order_quantity numeric(14,3) not null check (minimum_order_quantity > 0),
  asking_price numeric(14,2) not null check (asking_price >= 0),
  currency character(3) not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  lead_time_days integer not null default 0 check (lead_time_days between 0 and 365),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_supply_listings_minimum_available
    check (minimum_order_quantity <= available_quantity),
  constraint business_supply_listings_one_product_per_business
    unique (organization_id, product_id)
);

create index business_supply_listings_active_currency
  on public.business_supply_listings (currency, is_active, organization_id);
create index business_supply_listings_product
  on public.business_supply_listings (product_id, organization_id);

create table public.demand_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 160),
  description text not null default '' check (char_length(description) <= 1200),
  category text not null default '' check (char_length(category) <= 100),
  quantity numeric(14,3) not null check (quantity > 0),
  unit text not null check (char_length(unit) between 1 and 24),
  max_unit_price numeric(14,2) check (max_unit_price is null or max_unit_price >= 0),
  currency character(3) not null default 'UGX' check (currency ~ '^[A-Z]{3}$'),
  country_code character(2) not null default 'UG' check (country_code ~ '^[A-Z]{2}$'),
  district text not null check (char_length(district) between 2 and 100),
  city text not null check (char_length(city) between 2 and 100),
  needed_by date,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index demand_requests_owner_created
  on public.demand_requests (user_id, created_at desc);
create index demand_requests_open_location
  on public.demand_requests (status, country_code, district, city);

create table public.demand_matches (
  id uuid primary key default gen_random_uuid(),
  demand_id uuid not null references public.demand_requests(id) on delete cascade,
  listing_id uuid not null references public.business_supply_listings(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  match_score integer not null check (match_score between 0 and 100),
  match_reasons text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  constraint demand_matches_unique_listing unique (demand_id, listing_id)
);

create index demand_matches_supplier_created
  on public.demand_matches (organization_id, created_at desc);
create index demand_matches_demand_score
  on public.demand_matches (demand_id, match_score desc);

create table public.supplier_offers (
  id uuid primary key default gen_random_uuid(),
  demand_match_id uuid not null references public.demand_matches(id) on delete cascade,
  demand_id uuid not null references public.demand_requests(id) on delete cascade,
  listing_id uuid not null references public.business_supply_listings(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  offered_quantity numeric(14,3) not null check (offered_quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  currency character(3) not null check (currency ~ '^[A-Z]{3}$'),
  lead_time_days integer not null check (lead_time_days between 0 and 365),
  notes text not null default '' check (char_length(notes) <= 1000),
  status text not null default 'sent' check (status in ('sent', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_offers_one_per_match unique (demand_match_id)
);

create index supplier_offers_demand_created
  on public.supplier_offers (demand_id, created_at desc);
create index supplier_offers_supplier_created
  on public.supplier_offers (organization_id, created_at desc);

alter table public.business_network_profiles enable row level security;
alter table public.business_supply_listings enable row level security;
alter table public.demand_requests enable row level security;
alter table public.demand_matches enable row level security;
alter table public.supplier_offers enable row level security;

revoke all on table public.business_network_profiles from public, anon, authenticated;
grant select (
  organization_id, public_name, about, country_code, district, city,
  operating_areas, is_published, accepts_demand, created_at, updated_at
) on public.business_network_profiles to anon;
grant select, insert, update on public.business_network_profiles to authenticated;

create policy business_network_profiles_public_read
on public.business_network_profiles
for select to anon, authenticated
using (is_published is true);

create policy business_network_profiles_members_read
on public.business_network_profiles
for select to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy business_network_profiles_managers_insert
on public.business_network_profiles
for insert to authenticated
with check (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

create policy business_network_profiles_managers_update
on public.business_network_profiles
for update to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
)
with check (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_network_profiles.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
);

revoke all on table public.business_supply_listings from public, anon, authenticated;
grant select, insert, update on public.business_supply_listings to authenticated;

create policy business_supply_listings_network_read
on public.business_supply_listings
for select to authenticated
using (
  is_active is true
  and exists (
    select 1 from public.business_network_profiles bp
    where bp.organization_id = business_supply_listings.organization_id
      and bp.is_published is true
      and bp.accepts_demand is true
  )
);

create policy business_supply_listings_members_read
on public.business_supply_listings
for select to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
  )
);

create policy business_supply_listings_managers_insert
on public.business_supply_listings
for insert to authenticated
with check (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
  and exists (
    select 1 from public.products p
    where p.id = business_supply_listings.product_id
      and p.organization_id = business_supply_listings.organization_id
      and p.is_active is true
  )
);

create policy business_supply_listings_managers_update
on public.business_supply_listings
for update to authenticated
using (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
)
with check (
  exists (
    select 1 from public.organization_members om
    where om.organization_id = business_supply_listings.organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager')
  )
  and exists (
    select 1 from public.products p
    where p.id = business_supply_listings.product_id
      and p.organization_id = business_supply_listings.organization_id
      and p.is_active is true
  )
);

create or replace function private.is_network_workspace_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff', 'viewer')
  );
$function$;

create or replace function private.can_view_demand(p_demand_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.demand_requests dr
    where dr.id = p_demand_id
      and dr.user_id = (select auth.uid())
  ) or exists (
    select 1
    from public.demand_matches dm
    join public.organization_members om
      on om.organization_id = dm.organization_id
    where dm.demand_id = p_demand_id
      and om.user_id = (select auth.uid())
  );
$function$;

revoke all on function private.is_network_workspace_member(uuid) from public, anon, authenticated;
revoke all on function private.can_view_demand(uuid) from public, anon, authenticated;
grant execute on function private.is_network_workspace_member(uuid) to authenticated;
grant execute on function private.can_view_demand(uuid) to authenticated;
create or replace function private.is_demand_owner(p_demand_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.demand_requests dr
    where dr.id = p_demand_id
      and dr.user_id = (select auth.uid())
  );
$function$;

revoke all on function private.is_demand_owner(uuid) from public, anon, authenticated;
grant execute on function private.is_demand_owner(uuid) to authenticated;

create or replace function private.can_manage_network_workspace(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = (select auth.uid())
      and om.role in ('owner', 'admin', 'manager', 'staff')
  );
$function$;

revoke all on function private.can_manage_network_workspace(uuid) from public, anon, authenticated;
grant execute on function private.can_manage_network_workspace(uuid) to authenticated;

revoke all on table public.demand_requests from public, anon, authenticated;
grant select (
  id, title, description, category, quantity, unit, max_unit_price,
  currency, country_code, district, city, needed_by, status, created_at, updated_at
) on public.demand_requests to authenticated;
grant insert (
  title, description, category, quantity, unit, max_unit_price,
  currency, country_code, district, city, needed_by
) on public.demand_requests to authenticated;

create policy demand_requests_owner_or_matched_supplier_read
on public.demand_requests
for select to authenticated
using (private.can_view_demand(id));

create policy demand_requests_owner_insert
on public.demand_requests
for insert to authenticated
with check ((select auth.uid()) = user_id);

revoke all on table public.demand_matches from public, anon, authenticated;
grant select on public.demand_matches to authenticated;

create policy demand_matches_buyer_or_supplier_read
on public.demand_matches
for select to authenticated
using (
  private.is_demand_owner(demand_id)
  or private.is_network_workspace_member(organization_id)
);

revoke all on table public.supplier_offers from public, anon, authenticated;
grant select, insert on public.supplier_offers to authenticated;

create policy supplier_offers_buyer_or_supplier_read
on public.supplier_offers
for select to authenticated
using (
  private.is_demand_owner(demand_id)
  or private.is_network_workspace_member(organization_id)
);


create or replace function private.guard_supplier_offer_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_available_quantity numeric(14,3);
  v_currency character(3);
begin
  select l.available_quantity, l.currency
    into v_available_quantity, v_currency
  from public.demand_matches dm
  join public.business_supply_listings l
    on l.id = dm.listing_id
   and l.organization_id = dm.organization_id
  join public.demand_requests dr
    on dr.id = dm.demand_id
  where dm.id = new.demand_match_id
    and dm.demand_id = new.demand_id
    and dm.listing_id = new.listing_id
    and dm.organization_id = new.organization_id
    and l.is_active is true
    and dr.status = 'open';

  if not found then
    raise exception 'This supplier match is no longer available.' using errcode = '22023';
  end if;

  if new.offered_quantity > v_available_quantity then
    raise exception 'The offer quantity exceeds the quantity listed as available.' using errcode = '22023';
  end if;

  if new.currency <> v_currency then
    raise exception 'The offer currency must match the supply listing currency.' using errcode = '22023';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_supplier_offer_insert() from public, anon, authenticated;

create trigger supplier_offers_validate_insert
before insert on public.supplier_offers
for each row execute function private.guard_supplier_offer_insert();

create policy supplier_offers_matched_supplier_insert
on public.supplier_offers
for insert to authenticated
with check (
  private.can_manage_network_workspace(organization_id)
  and exists (
    select 1
    from public.demand_matches dm
    join public.business_supply_listings l on l.id = dm.listing_id
    join public.demand_requests dr on dr.id = dm.demand_id
    where dm.id = supplier_offers.demand_match_id
      and dm.demand_id = supplier_offers.demand_id
      and dm.listing_id = supplier_offers.listing_id
      and dm.organization_id = supplier_offers.organization_id
      and l.organization_id = supplier_offers.organization_id
      and l.is_active is true
      and dr.status = 'open'
  )
);

create or replace function private.create_demand_matches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  with candidates as (
    select
      l.id as listing_id,
      l.organization_id,
      least(100,
        (case
          when nullif(btrim(new.category), '') is not null
            and lower(btrim(coalesce(p.category, ''))) = lower(btrim(new.category))
            then 30 else 0 end)
        +
        (case
          when lower(p.name) like '%' || lower(new.title) || '%'
            or lower(new.title) like '%' || lower(p.name) || '%'
            or (nullif(btrim(new.category), '') is not null
                and lower(p.name) like '%' || lower(btrim(new.category)) || '%')
            then 20 else 0 end)
        +
        (case when l.available_quantity >= new.quantity then 20 else 5 end)
        +
        (case when new.max_unit_price is null or l.asking_price <= new.max_unit_price then 15 else 0 end)
        +
        (case when lower(bp.city) = lower(new.city) then 10 else 0 end)
        +
        (case when lower(bp.district) = lower(new.district) then 7 else 0 end)
        +
        (case when bp.country_code = new.country_code then 3 else 0 end)
      )::integer as score,
      array_remove(array[
        case when nullif(btrim(new.category), '') is not null
          and lower(btrim(coalesce(p.category, ''))) = lower(btrim(new.category))
          then 'Product category matches' end,
        case when lower(p.name) like '%' || lower(new.title) || '%'
          or lower(new.title) like '%' || lower(p.name) || '%'
          or (nullif(btrim(new.category), '') is not null
              and lower(p.name) like '%' || lower(btrim(new.category)) || '%')
          then 'Product name matches your request' end,
        case when l.available_quantity >= new.quantity
          then 'Listed quantity covers your request'
          else 'Supplier may be able to fulfil part of your quantity' end,
        case when new.max_unit_price is null or l.asking_price <= new.max_unit_price
          then 'Listed price is within your budget' else 'Listed price is above your budget' end,
        case when lower(bp.city) = lower(new.city) then 'Same city' end,
        case when lower(bp.district) = lower(new.district) then 'Same district' end,
        case when bp.country_code = new.country_code then 'Same country' end
      ]::text[], null) as reasons
    from public.business_supply_listings l
    join public.products p
      on p.id = l.product_id
     and p.organization_id = l.organization_id
    join public.business_network_profiles bp
      on bp.organization_id = l.organization_id
    where l.is_active is true
      and p.is_active is true
      and l.currency = new.currency
      and bp.is_published is true
      and bp.accepts_demand is true
      and (
        (nullif(btrim(new.category), '') is not null
          and lower(btrim(coalesce(p.category, ''))) = lower(btrim(new.category)))
        or lower(p.name) like '%' || lower(new.title) || '%'
        or lower(new.title) like '%' || lower(p.name) || '%'
        or (nullif(btrim(new.category), '') is not null
            and lower(p.name) like '%' || lower(btrim(new.category)) || '%')
      )
      and not exists (
        select 1 from public.organization_members own_member
        where own_member.organization_id = l.organization_id
          and own_member.user_id = new.user_id
      )
  )
  insert into public.demand_matches (
    demand_id, listing_id, organization_id, match_score, match_reasons
  )
  select new.id, c.listing_id, c.organization_id, c.score, c.reasons
  from candidates c
  where c.score >= 25
  order by c.score desc, c.listing_id
  limit 15
  on conflict (demand_id, listing_id) do nothing;

  return new;
end;
$function$;

revoke all on function private.create_demand_matches() from public, anon, authenticated;

create trigger demand_requests_create_matches
after insert on public.demand_requests
for each row execute function private.create_demand_matches();
