-- Make matching work in both directions and keep listed supply grounded
-- in the business's recorded stock ledger.

create or replace function private.match_demand_to_listing(
  p_demand_id uuid,
  p_listing_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_demand public.demand_requests%rowtype;
  v_listing record;
  v_score integer;
  v_reasons text[];
  v_match_count integer;
begin
  select *
    into v_demand
  from public.demand_requests dr
  where dr.id = p_demand_id
    and dr.status = 'open';

  if not found then
    return;
  end if;

  select
    l.id as listing_id,
    l.organization_id,
    l.product_name,
    l.product_category,
    l.product_unit,
    l.available_quantity,
    l.minimum_order_quantity,
    l.asking_price,
    l.currency,
    l.lead_time_days,
    bp.public_name,
    bp.country_code,
    bp.district,
    bp.city,
    bp.about
  into v_listing
  from public.business_supply_listings l
  join public.business_network_profiles bp
    on bp.organization_id = l.organization_id
  where l.id = p_listing_id
    and l.is_active is true
    and bp.is_published is true
    and bp.accepts_demand is true
    and l.currency = v_demand.currency
    and lower(btrim(l.product_unit)) = lower(btrim(v_demand.unit))
    and (
      (
        nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(l.product_category)) = lower(btrim(v_demand.category))
      )
      or lower(l.product_name) like '%' || lower(v_demand.title) || '%'
      or lower(v_demand.title) like '%' || lower(l.product_name) || '%'
      or (
        nullif(btrim(v_demand.category), '') is not null
        and lower(l.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
      )
    )
    and not exists (
      select 1
      from public.organization_members own_member
      where own_member.organization_id = l.organization_id
        and own_member.user_id = v_demand.user_id
    );

  if not found then
    return;
  end if;

  v_score := least(100,
    (case
      when nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(v_listing.product_category)) = lower(btrim(v_demand.category))
        then 30 else 0 end)
    +
    (case
      when lower(v_listing.product_name) like '%' || lower(v_demand.title) || '%'
        or lower(v_demand.title) like '%' || lower(v_listing.product_name) || '%'
        or (
          nullif(btrim(v_demand.category), '') is not null
          and lower(v_listing.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
        )
        then 20 else 0 end)
    +
    (case when v_listing.available_quantity >= v_demand.quantity then 20 else 5 end)
    +
    (case when v_listing.minimum_order_quantity <= v_demand.quantity then 5 else 0 end)
    +
    (case
      when v_demand.max_unit_price is null
        or v_listing.asking_price <= v_demand.max_unit_price
        then 15 else 0 end)
    +
    (case when lower(v_listing.city) = lower(v_demand.city) then 10 else 0 end)
    +
    (case when lower(v_listing.district) = lower(v_demand.district) then 7 else 0 end)
    +
    (case when v_listing.country_code = v_demand.country_code then 3 else 0 end)
  );

  if v_score < 25 then
    return;
  end if;

  select count(*)::integer
    into v_match_count
  from public.demand_matches dm
  where dm.demand_id = v_demand.id;

  if v_match_count >= 15 then
    return;
  end if;

  v_reasons := array_remove(array[
    case
      when nullif(btrim(v_demand.category), '') is not null
        and lower(btrim(v_listing.product_category)) = lower(btrim(v_demand.category))
        then 'Product category matches'
    end,
    case
      when lower(v_listing.product_name) like '%' || lower(v_demand.title) || '%'
        or lower(v_demand.title) like '%' || lower(v_listing.product_name) || '%'
        or (
          nullif(btrim(v_demand.category), '') is not null
          and lower(v_listing.product_name) like '%' || lower(btrim(v_demand.category)) || '%'
        )
        then 'Product name matches your request'
    end,
    'Unit matches your request',
    case
      when v_listing.available_quantity >= v_demand.quantity
        then 'Listed quantity covers your request'
      else 'Supplier may be able to fulfil part of your quantity'
    end,
    case
      when v_listing.minimum_order_quantity <= v_demand.quantity
        then 'Your requested quantity meets the supplier minimum'
      else 'Supplier minimum order is higher than your requested quantity'
    end,
    case
      when v_demand.max_unit_price is null
        or v_listing.asking_price <= v_demand.max_unit_price
        then 'Listed price is within your budget'
      else 'Listed price is above your budget'
    end,
    case when lower(v_listing.city) = lower(v_demand.city) then 'Same city' end,
    case when lower(v_listing.district) = lower(v_demand.district) then 'Same district' end,
    case when v_listing.country_code = v_demand.country_code then 'Same country' end
  ]::text[], null);

  insert into public.demand_matches (
    demand_id,
    listing_id,
    organization_id,
    match_score,
    match_reasons
  )
  values (
    v_demand.id,
    v_listing.listing_id,
    v_listing.organization_id,
    v_score,
    v_reasons
  )
  on conflict (demand_id, listing_id) do nothing;
end;
$function$;

revoke all on function private.match_demand_to_listing(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.create_demand_matches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_listing_id uuid;
begin
  for v_listing_id in
    select l.id
    from public.business_supply_listings l
    join public.business_network_profiles bp
      on bp.organization_id = l.organization_id
    where l.is_active is true
      and bp.is_published is true
      and bp.accepts_demand is true
    order by l.created_at asc, l.id
  loop
    perform private.match_demand_to_listing(new.id, v_listing_id);
  end loop;

  return new;
end;
$function$;

revoke all on function private.create_demand_matches()
  from public, anon, authenticated;

create or replace function private.match_open_demands_after_listing_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_demand_id uuid;
begin
  if new.is_active is true then
    for v_demand_id in
      select dr.id
      from public.demand_requests dr
      where dr.status = 'open'
      order by dr.created_at desc, dr.id
    loop
      perform private.match_demand_to_listing(v_demand_id, new.id);
    end loop;
  end if;

  return new;
end;
$function$;

revoke all on function private.match_open_demands_after_listing_change()
  from public, anon, authenticated;

drop trigger if exists business_supply_listing_match_open_demands
  on public.business_supply_listings;

create trigger business_supply_listing_match_open_demands
after insert or update on public.business_supply_listings
for each row execute function private.match_open_demands_after_listing_change();

create or replace function private.match_open_demands_after_profile_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_listing_id uuid;
begin
  if new.is_published is true and new.accepts_demand is true then
    for v_listing_id in
      select l.id
      from public.business_supply_listings l
      where l.organization_id = new.organization_id
        and l.is_active is true
      order by l.created_at asc, l.id
    loop
      perform private.match_open_demands_after_profile_publish_match(v_listing_id);
    end loop;
  end if;

  return new;
end;
$function$;

-- A small wrapper is used so the profile trigger can request all current
-- open buyer needs for each newly published supply listing.
create or replace function private.match_open_demands_after_profile_publish_match(
  p_listing_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_demand_id uuid;
begin
  for v_demand_id in
    select dr.id
    from public.demand_requests dr
    where dr.status = 'open'
    order by dr.created_at desc, dr.id
  loop
    perform private.match_demand_to_listing(v_demand_id, p_listing_id);
  end loop;
end;
$function$;

revoke all on function private.match_open_demands_after_profile_publish_match(uuid)
  from public, anon, authenticated;

revoke all on function private.match_open_demands_after_profile_publish()
  from public, anon, authenticated;

drop trigger if exists business_network_profile_match_open_demands
  on public.business_network_profiles;

create trigger business_network_profile_match_open_demands
after insert or update on public.business_network_profiles
for each row execute function private.match_open_demands_after_profile_publish();

create or replace function private.guard_supplier_offer_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_available_quantity numeric(14,3);
  v_minimum_order_quantity numeric(14,3);
  v_currency character(3);
begin
  select
    l.available_quantity,
    l.minimum_order_quantity,
    l.currency
  into
    v_available_quantity,
    v_minimum_order_quantity,
    v_currency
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
    raise exception 'This supplier match is no longer available.'
      using errcode = '22023';
  end if;

  if new.offered_quantity > v_available_quantity then
    raise exception 'The offer quantity exceeds the quantity listed as available.'
      using errcode = '22023';
  end if;

  if new.offered_quantity < v_minimum_order_quantity then
    raise exception 'The offer quantity is below the supplier minimum order quantity.'
      using errcode = '22023';
  end if;

  if new.currency <> v_currency then
    raise exception 'The offer currency must match the supply listing currency.'
      using errcode = '22023';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_supplier_offer_insert()
  from public, anon, authenticated;

create or replace function private.guard_business_supply_listing_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recorded_stock numeric(14,3);
begin
  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = new.organization_id
    and sm.product_id = new.product_id;

  if new.available_quantity > greatest(v_recorded_stock, 0) then
    raise exception
      'Listed supply cannot exceed recorded inventory. Record received stock in Inventory first.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.guard_business_supply_listing_stock()
  from public, anon, authenticated;

drop trigger if exists business_supply_listing_guard_stock
  on public.business_supply_listings;

create trigger business_supply_listing_guard_stock
before insert or update of organization_id, product_id, available_quantity, is_active
on public.business_supply_listings
for each row execute function private.guard_business_supply_listing_stock();

create or replace function private.reconcile_network_listing_stock(
  p_organization_id uuid,
  p_product_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_recorded_stock numeric(14,3);
begin
  select coalesce(sum(sm.quantity_delta), 0)::numeric(14,3)
    into v_recorded_stock
  from public.stock_movements sm
  where sm.organization_id = p_organization_id
    and sm.product_id = p_product_id;

  if v_recorded_stock <= 0 then
    update public.business_supply_listings l
      set is_active = false,
          updated_at = now()
    where l.organization_id = p_organization_id
      and l.product_id = p_product_id
      and l.is_active is true;
  else
    update public.business_supply_listings l
      set available_quantity = least(l.available_quantity, v_recorded_stock),
          minimum_order_quantity = least(l.minimum_order_quantity, v_recorded_stock),
          updated_at = now()
    where l.organization_id = p_organization_id
      and l.product_id = p_product_id
      and l.available_quantity > v_recorded_stock;
  end if;
end;
$function$;

revoke all on function private.reconcile_network_listing_stock(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.reconcile_network_listing_after_stock_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    perform private.reconcile_network_listing_stock(old.organization_id, old.product_id);
    return old;
  end if;

  perform private.reconcile_network_listing_stock(new.organization_id, new.product_id);

  if tg_op = 'UPDATE'
     and (
       old.organization_id is distinct from new.organization_id
       or old.product_id is distinct from new.product_id
     ) then
    perform private.reconcile_network_listing_stock(old.organization_id, old.product_id);
  end if;

  return new;
end;
$function$;

revoke all on function private.reconcile_network_listing_after_stock_change()
  from public, anon, authenticated;

drop trigger if exists stock_movements_reconcile_network_listing
  on public.stock_movements;

create trigger stock_movements_reconcile_network_listing
after insert or update or delete on public.stock_movements
for each row execute function private.reconcile_network_listing_after_stock_change();
